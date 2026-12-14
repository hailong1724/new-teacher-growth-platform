import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import {
  ROLES,
  RoleKey,
  normalizeRoles,
  parseStringListJson,
} from "@/lib/domain";
import { issueActivation, pendingActivation } from "@/lib/activation";
import { canIssueActivation, canRequestActivation } from "@/lib/rbac";
import { hashPassword } from "@/lib/security";

function formatUserRow(u: {
  id: string;
  username: string;
  name: string;
  role: string;
  rolesJson: string;
  project: string;
  projectsJson: string;
  employeeCode: string;
  email: string;
  isActive: boolean;
  department: string;
  teacherProfileId: string | null;
  mentorProfileId: string | null;
  createdAt: Date;
}) {
  const roles = normalizeRoles(u.rolesJson, u.role);
  const projects = parseStringListJson(u.projectsJson, u.project);
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: roles[0],
    roles,
    project: projects[0] || "",
    projects,
    employeeCode: u.employeeCode || "",
    email: u.email || "",
    isActive: u.isActive,
    department: u.department,
    teacherProfileId: u.teacherProfileId,
    mentorProfileId: u.mentorProfileId,
    createdAt: u.createdAt,
  };
}

const USER_SELECT = {
  id: true,
  username: true,
  name: true,
  role: true,
  rolesJson: true,
  project: true,
  projectsJson: true,
  employeeCode: true,
  email: true,
  isActive: true,
  department: true,
  teacherProfileId: true,
  mentorProfileId: true,
  createdAt: true,
} as const;

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasPermission(user, "manage_users")) {
      return NextResponse.json({ error: "无权管理员工账号" }, { status: 403 });
    }
    const [rawUsers, teachers, mentors] = await Promise.all([
      prisma.user.findMany({
        select: USER_SELECT,
        orderBy: { createdAt: "asc" },
      }),
      prisma.teacherProfile.findMany({
        select: { id: true, name: true, project: true, stage: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.mentorProfile.findMany({
        select: { id: true, name: true, project: true },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json({
      users: rawUsers.map(formatUserRow),
      teacherOptions: teachers,
      mentorOptions: mentors,
    });
  } catch (err) {
    console.error("GET /api/users error:", err);
    return NextResponse.json({ error: "加载员工账号列表失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasPermission(user, "manage_users")) {
      return NextResponse.json({ error: "无权新建员工账号" }, { status: 403 });
    }

    const body = await req.json();
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    const name = String(body.name || "").trim();
    const rawRoles = Array.isArray(body.roles) ? body.roles : [body.role];
    const validRoles = rawRoles
      .map((r: unknown) => String(r || "").trim())
      .filter((r: string): r is RoleKey => Boolean(ROLES[r as RoleKey]));
    const roles: RoleKey[] = Array.from(new Set(validRoles));

    const rawProjects = Array.isArray(body.projects)
      ? body.projects
      : body.project
        ? [body.project]
        : [];
    const projects: string[] = Array.from(
      new Set(
        rawProjects
          .map((p: unknown) => String(p || "").trim())
          .filter((p: string) => p.length > 0)
      )
    );

    const department = String(body.department || "").trim();
    const employeeCode = String(body.employeeCode || "").trim();
    const email = String(body.email || "").trim().toLowerCase();

    if (!username || !name || roles.length === 0) {
      return NextResponse.json({ error: "账号、姓名和至少一个角色不能为空" }, { status: 400 });
    }
    if (!roles.includes("new_teacher") && password.length < 6) {
      return NextResponse.json({ error: "初始密码长度至少 6 位" }, { status: 400 });
    }

    const dup = await prisma.user.findUnique({ where: { username } });
    if (dup) {
      return NextResponse.json({ error: `登录账号「${username}」已存在` }, { status: 400 });
    }

    let mentorProfileId: string | null = body.mentorProfileId
      ? String(body.mentorProfileId).trim() || null
      : null;
    if (!mentorProfileId && roles.includes("mentor")) {
      const mentor = await prisma.mentorProfile.findUnique({ where: { name } });
      if (mentor) {
        const occupied = await prisma.user.findUnique({
          where: { mentorProfileId: mentor.id },
        });
        if (!occupied) {
          mentorProfileId = mentor.id;
        }
      }
    }

    const teacherProfileId: string | null = body.teacherProfileId
      ? String(body.teacherProfileId).trim() || null
      : null;

    const created = await prisma.user.create({
      data: {
        username,
        password: roles.includes("new_teacher") ? pendingActivation : hashPassword(password),
        name,
        role: roles[0],
        rolesJson: JSON.stringify(roles),
        project: projects[0] || "",
        projectsJson: JSON.stringify(projects),
        employeeCode,
        email,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
        department,
        teacherProfileId,
        mentorProfileId,
      },
      select: USER_SELECT,
    });

    return NextResponse.json({ user: formatUserRow(created) }, { status: 201 });
  } catch (err) {
    console.error("POST /api/users error:", err);
    return NextResponse.json({ error: "新建员工账号失败（绑定的档案可能已被占用）" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    const manageUsers = userHasPermission(user, "manage_users");
    if (!canRequestActivation(permission => userHasPermission(user, permission))) {
      return NextResponse.json({ error: "无权修改员工账号" }, { status: 403 });
    }

    const body = await req.json();
    const issuing = body?.action === "issue_activation";
    if (!issuing && !manageUsers) {
      return NextResponse.json({ error: "无权修改员工账号" }, { status: 403 });
    }
    const accountId = String(body?.id || "").trim();
    const teacherProfileId = issuing ? String(body.teacherProfileId || "").trim() : "";
    if (!accountId && !teacherProfileId) {
      return NextResponse.json({ error: "缺少账号 ID" }, { status: 400 });
    }

    const target = await prisma.user.findUnique({
      where: accountId ? { id: accountId } : { teacherProfileId },
    });
    if (!target) return NextResponse.json({ error: "账号不存在" }, { status: 404 });
    const { id } = target;
    if (issuing) {
      // 保留未知角色，防止 normalizeRoles 的默认新师回退放宽签发范围。
      const targetRoles = parseStringListJson(target.rolesJson, target.role);
      if (!canIssueActivation(user, targetRoles) || (!manageUsers && target.role !== "new_teacher")) {
        return manageUsers
          ? NextResponse.json({ error: "仅可为新师账号签发激活码" }, { status: 400 })
          : NextResponse.json({ error: "仅可为单角色新师账号签发激活码" }, { status: 403 });
      }
      if (!target.isActive) {
        return NextResponse.json({ error: "仅可为已启用的新师账号签发激活码" }, { status: 400 });
      }
      const { code, stored, expiresAt } = issueActivation(id);
      const issued = await prisma.$transaction(async tx => {
        const result = await tx.user.updateMany({
          where: {
            id, isActive: true, password: target.password, role: target.role, rolesJson: target.rolesJson,
            teacherProfileId: target.teacherProfileId, username: target.username, name: target.name,
          },
          data: { password: stored },
        });
        if (!result.count) return false;
        await tx.configAuditLog.create({
          data: { operatorName: user.name, operatorRole: user.role, summary: "签发新师个人激活码，账号 ID " + id },
        });
        return true;
      });
      if (!issued) return NextResponse.json({ error: "账号已变化，请刷新后重试" }, { status: 409 });
      return NextResponse.json(
        { code, expiresAt, username: target.username, name: target.name },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    const teacher = normalizeRoles(target.rolesJson, target.role).includes("new_teacher");
    const data: Record<string, unknown> = {};
    if (body.name !== undefined && String(body.name).trim()) {
      data.name = String(body.name).trim();
    }

    if (Array.isArray(body.roles)) {
      const validRoles = Array.from(
        new Set(
          body.roles
            .map((r: unknown) => String(r || "").trim())
            .filter((r: string): r is RoleKey => Boolean(ROLES[r as RoleKey]))
        )
      );
      if (validRoles.length === 0) {
        return NextResponse.json({ error: "至少保留一个有效系统角色" }, { status: 400 });
      }
      data.role = validRoles[0];
      data.rolesJson = JSON.stringify(validRoles);
    } else if (body.role !== undefined && ROLES[String(body.role) as RoleKey]) {
      data.role = String(body.role);
      data.rolesJson = JSON.stringify([String(body.role)]);
    }

    if (Array.isArray(body.projects)) {
      const cleanProjs = Array.from(
        new Set(
          body.projects
            .map((p: unknown) => String(p || "").trim())
            .filter((p: string) => p.length > 0)
        )
      );
      data.project = cleanProjs[0] || "";
      data.projectsJson = JSON.stringify(cleanProjs);
    } else if (body.project !== undefined) {
      const p = String(body.project || "").trim();
      data.project = p;
      data.projectsJson = JSON.stringify(p ? [p] : []);
    }

    if (body.department !== undefined) {
      data.department = String(body.department || "").trim();
    }
    if (body.employeeCode !== undefined) {
      data.employeeCode = String(body.employeeCode || "").trim();
    }
    if (body.email !== undefined) {
      data.email = String(body.email || "").trim().toLowerCase();
    }
    if (body.isActive !== undefined) {
      if (id === user.id && body.isActive === false) {
        return NextResponse.json({ error: "不能停用当前登录账号" }, { status: 400 });
      }
      data.isActive = Boolean(body.isActive);
    }
    if (body.teacherProfileId !== undefined) {
      data.teacherProfileId = body.teacherProfileId
        ? String(body.teacherProfileId).trim()
        : null;
    }
    if (body.mentorProfileId !== undefined) {
      data.mentorProfileId = body.mentorProfileId
        ? String(body.mentorProfileId).trim()
        : null;
    }

    const willBeTeacher=normalizeRoles(String(data.rolesJson??target.rolesJson),String(data.role??target.role)).includes("new_teacher");
    if ((!teacher && willBeTeacher) || (target.password.startsWith("activation:") &&
        (data.isActive===false || data.rolesJson!==undefined && data.rolesJson!==target.rolesJson ||
         data.teacherProfileId!==undefined && data.teacherProfileId!==target.teacherProfileId)))
      data.password=pendingActivation;
    if (body.password !== undefined && String(body.password) !== "") {
      if (teacher || willBeTeacher)
        return NextResponse.json({error:"请为新师签发个人激活码"},{status:400});
      if (String(body.password).length < 6) {
        return NextResponse.json({ error: "新密码长度至少 6 位" }, { status: 400 });
      }
      data.password = hashPassword(String(body.password));
    }

    const updated = await prisma.user.update({
      where: { id, password:target.password, rolesJson:target.rolesJson },
      data,
      select: USER_SELECT,
    });

    return NextResponse.json({ user: formatUserRow(updated) });
  } catch (err) {
    console.error("PATCH /api/users error:", err);
    return NextResponse.json({ error: "更新员工账号失败（绑定的档案可能已被占用）" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasPermission(user, "manage_users")) {
      return NextResponse.json({ error: "无权删除员工账号" }, { status: 403 });
    }

    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "缺少账号 ID" }, { status: 400 });
    }
    if (id === user.id) {
      return NextResponse.json({ error: "不能删除当前登录账号" }, { status: 400 });
    }

    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/users error:", err);
    return NextResponse.json({ error: "删除员工账号失败" }, { status: 500 });
  }
}
