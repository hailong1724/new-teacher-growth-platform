import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission, type SessionUser } from "@/lib/auth";
import { normalizeRoles, parseStringListJson } from "@/lib/domain";
import { roleProjectStorageReady, withRoleProjects } from "@/lib/role-project-store";
import { prisma } from "@/lib/prisma";
import { reconcileTrainerAccount } from "@/lib/preservice-trainer-service";
import { confirmedScope, isRoleProjects, splitRoles, type RoleProjects } from "@/lib/role-projects";
import type { Prisma } from "@prisma/client";

const select = {
  id:true, name:true, username:true, role:true, rolesJson:true, project:true, projectsJson:true,
  isActive:true, teacherProfileId:true, mentorProfileId:true,
} as const;
type Account = Prisma.UserGetPayload<{select:typeof select}> & {roleProjectsJson:string|null};

function describe(row: Account) {
  const scope = confirmedScope(row);
  return {
    id:row.id, name:row.name, username:row.username,
    roles:normalizeRoles(row.rolesJson,row.role).filter(r => r === "trainer" || r === "mentor"),
    projects:parseStringListJson(row.projectsJson,row.project).filter(p => p !== "待分配" && p !== "全部"),
    version:createHash("sha256").update(JSON.stringify(row)).digest("hex"),
    configured:scope !== null, needsRepair:scope?.revision === 0, mentorLinked:!!row.mentorProfileId,
    trainer:scope?.trainer ?? [], mentor:scope?.mentor ?? [],
  };
}

const reply = (data: object, status = 200) => NextResponse.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});
const denied = () => reply({error:"请由其他系统管理员核对在岗员工的培训或带教项目。"},403);
const unavailable = () => reply({error:"当前数据库尚未完成岗位项目升级，原分工未变。"},503);
const stale = () => reply({error:"人员资料或项目分工已更新，请重新打开后核对。"},409);

function allowed(user: SessionUser | null, id: string): user is SessionUser {
  return !!id && !!user && user.id !== id && user.roles.includes("sys_admin") && userHasPermission(user,"manage_users");
}

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  const id = req.nextUrl.searchParams.get("id")?.trim() ?? "";
  if (!allowed(user,id)) return denied();
  if (!await roleProjectStorageReady(prisma)) return unavailable();
  const row = await withRoleProjects(prisma,await prisma.user.findUnique({where:{id},select}));
  if (!row?.isActive) return denied();
  const view = describe(row);
  return view.roles.length ? reply(view) : denied();
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  const body = await req.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  if (!allowed(user,id)) return denied();
  const version = body?.version;
  if (body.confirmed !== true || typeof body.version !== "string" || !isRoleProjects(body))
    return reply({error:"请核对两个岗位的项目范围并确认保存。"},400);
  const selection: RoleProjects = {trainer: body.trainer, mentor: body.mentor};
  try {
    return await prisma.$transaction(async tx => {
      if (!await roleProjectStorageReady(tx)) return unavailable();
      if (/^postgres(ql)?:/.test(process.env.DATABASE_URL ?? "")) {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" IN (${user.id},${id}) ORDER BY "id" FOR UPDATE`;
      }
      const actor = await tx.user.findUnique({where:{id:user.id},select:{role:true,rolesJson:true,isActive:true}});
      // 系统管理员的人员管理权限在权限配置中固定开启。
      if (!actor?.isActive || !normalizeRoles(actor.rolesJson,actor.role).includes("sys_admin")) return denied();
      const row = await withRoleProjects(tx,await tx.user.findUnique({where:{id},select}));
      if (!row?.isActive) return denied();
      const view = describe(row);
      if (!view.roles.length) return denied();
      if (view.version !== version) return stale();
      if (splitRoles.some(role => selection[role].some(p => !view.roles.includes(role) || !view.projects.includes(p))) ||
          (selection.mentor.length && !view.mentorLinked))
        return reply({error:"只能选择该员工已有的岗位和项目。请先核对带教导师档案。"},400);
      const previous = confirmedScope(row);
      const trainer = view.projects.filter(p => selection.trainer.includes(p));
      const mentor = view.projects.filter(p => selection.mentor.includes(p));
      if (previous?.revision && JSON.stringify([trainer,mentor]) === JSON.stringify([previous.trainer,previous.mentor]))
        return reply(view);
      const roleProjectsJson = JSON.stringify({revision:(previous?.revision ?? 0) + 1,trainer,mentor});
      if (row.roleProjectsJson === null) {
        await tx.roleProjectPolicy.create({data:{userId:id,roleProjectsJson}});
      } else {
        await tx.roleProjectPolicy.update({
          where:{userId:id,roleProjectsJson:row.roleProjectsJson},data:{roleProjectsJson},
        });
      }
      const next = {...row,roleProjectsJson};
      await reconcileTrainerAccount(tx,row,next,user);
      const summary = (t:string[],m:string[]) => "培训：" + (t.join("、") || "无") + "；带教：" + (m.join("、") || "无");
      await tx.configAuditLog.create({data:{
        operatorName:user.name,operatorRole:"sys_admin",
        summary:"调整员工岗位项目 " + id + "（操作人 " + user.id + "）："
          + (previous ? summary(previous.trainer,previous.mentor) : "尚未分开核对") + " → " + summary(trainer,mentor),
      }});
      return reply(describe(next));
    },{isolationLevel:"Serializable"});
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && ["P2025","P2034","P2002"].includes(String(err.code)))
      return stale();
    return reply({error:"未能保存岗位项目，请刷新核对后再试。"},500);
  }
}
