import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { ROLES } from "@/lib/domain";
import { encodeRbacMatrix, rbacRevision } from "@/lib/rbac-revision";
import {
  DEFAULT_ROLE_PERMISSIONS,
  LOCKED_OFF,
  LOCKED_ON,
  PERMISSIONS,
  type PermissionKey,
  parseRolePermissions,
} from "@/lib/rbac";

// 只记录服务端校验并套用锁定规则后的实际增减，不记录请求里的未知字段或整份权限配置。
const names: Partial<Record<PermissionKey, string>> = {
  manage_rbac: "角色可见与操作权限",
  manage_config: "业务规则与提醒配置",
  manage_users: "员工与新师账号",
  view_audit_logs: "隐私资料查看与操作记录",
  manage_preservice_templates: "管理职前培养方案",
  approve_preservice_exception: "职前特批、退营与删班",
  decide_final_exam: "培训师确认终试结果",
  approve_admission_director: "总监录用审批",
  submit_admission_hr: "人力核验入职资料",
  approve_admission_principal: "校长录用终审",
  manage_mentors: "导师维护与配对",
  unlock_locked_records: "重新开放转正审批",
};

function changeSummary(previous: string | null | undefined, next: ReturnType<typeof parseRolePermissions>, reset: boolean) {
  const before = parseRolePermissions(previous);
  const changes: string[] = [];
  for (const role of Object.values(ROLES)) {
    const added: string[] = [], removed: string[] = [];
    for (const { key, label } of PERMISSIONS) {
      const had = before[role.key].includes(key), has = next[role.key].includes(key);
      if (had !== has) (has ? added : removed).push(names[key] ?? label);
    }
    const diff = [added.length && "新增：" + added.join("、"), removed.length && "移除：" + removed.join("、")]
      .filter(Boolean).join("，");
    if (diff) changes.push(role.label + " " + diff);
  }
  const action = reset ? "将全部角色权限恢复为系统默认设置" : "更新了角色权限";
  return action + "。" + (changes.join("；") || "实际权限没有变化");
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "manage_rbac")) {
      return NextResponse.json({ error: "仅系统管理员可查看角色权限矩阵" }, { status: 403 });
    }
    const config = await prisma.systemConfig.findUnique({ where: { id: "default" } });
    const rolePermissions = parseRolePermissions(config?.rolePermissionsJson);

    return NextResponse.json({
      permissionsCatalog: PERMISSIONS,
      rolePermissions,
      revision: rbacRevision(config?.rolePermissionsJson ?? null),
      lockedOn: LOCKED_ON,
      lockedOff: LOCKED_OFF,
      canEdit: true,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("GET /api/rbac error:", err);
    return NextResponse.json({ error: "加载权限配置失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_rbac")) {
      return NextResponse.json({ error: "仅系统管理员可修改角色权限矩阵" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const stale = () => NextResponse.json(
      { error: "权限已更新，或当前页面没有最新版本。请先读取最新权限，与草稿核对后再决定是否保存。" }, { status: 409 }
    );
    if (typeof body?.revision !== "string" || !body.revision) return stale();
    const resetting = body.reset === true;
    if ((!resetting && (!body.rolePermissions || typeof body.rolePermissions !== "object" ||
        Array.isArray(body.rolePermissions) ||
        Object.keys(ROLES).some(role => !Array.isArray(body.rolePermissions[role]) ||
          body.rolePermissions[role].some((value: unknown) => typeof value !== "string")))) ||
        (body.reset !== undefined && typeof body.reset !== "boolean") ||
        (resetting && body.rolePermissions !== undefined)) {
      return NextResponse.json({ error: "请核对需要保存的角色权限。" }, { status: 400 });
    }
    const normalized = parseRolePermissions(JSON.stringify(resetting ? DEFAULT_ROLE_PERMISSIONS : body.rolePermissions));
    const next = encodeRbacMatrix(normalized);

    try {
      const committed = await prisma.$transaction(async tx => {
        const current = await tx.systemConfig.findUnique({
          where: { id: "default" }, select: { rolePermissionsJson: true },
        });
        if (rbacRevision(current?.rolePermissionsJson ?? null) !== body.revision) return false;
        if (current) {
          const claimed = await tx.systemConfig.updateMany({
            where: { id: "default", rolePermissionsJson: current.rolePermissionsJson },
            data: { rolePermissionsJson: next.raw },
          });
          if (claimed.count !== 1) return false;
        } else {
          await tx.systemConfig.create({ data: { id: "default", rolePermissionsJson: next.raw } });
        }
        await tx.configAuditLog.create({
          data: {
            operatorName: user.name,
            operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
            summary: changeSummary(current?.rolePermissionsJson, normalized, resetting),
          },
        });
        return true;
      });
      return committed ? NextResponse.json({ rolePermissions: normalized, revision: next.revision }) : stale();
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && ["P2002", "P2034"].includes(String(err.code))) {
        return stale();
      }
      throw err;
    }
  } catch (err) {
    console.error("PATCH /api/rbac error:", err);
    return NextResponse.json({ error: "保存权限失败" }, { status: 500 });
  }
}
