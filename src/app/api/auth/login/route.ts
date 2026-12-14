import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/auth";
import { normalizeRoles, parseStringListJson } from "@/lib/domain";
import { computeEffectivePermissions, parseRolePermissions } from "@/lib/rbac";
import { retiredPassword } from "@/lib/activation";
import { credentialTag, signSessionToken, verifyPassword } from "@/lib/security";

export async function POST(req: NextRequest) {
  try {
    const { username, password } = await req.json();
    if (!username || !password) {
      return NextResponse.json({ error: "请输入账号和密码" }, { status: 400 });
    }
    const [user, config] = await Promise.all([
      prisma.user.findUnique({ where: { username: String(username).trim() } }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
    ]);
    if (!user || !verifyPassword(String(password), user.password)) {
      return NextResponse.json({ error: "账号或密码错误" }, { status: 401 });
    }
    if (!user.isActive) {
      return NextResponse.json(
        { error: "该账号已停用，请联系系统管理员处理" },
        { status: 403 }
      );
    }

    const roles = normalizeRoles(user.rolesJson, user.role);
    if (roles.includes("new_teacher") && retiredPassword(String(password)))
      return NextResponse.json({error:"统一初始口令已停用，请联系管理员领取个人激活码"}, {status:401});
    const projects = parseStringListJson(user.projectsJson, user.project);
    const matrix = parseRolePermissions(config?.rolePermissionsJson);
    const permissions = computeEffectivePermissions(roles, matrix);
    const token = signSessionToken(user.id,roles.includes("new_teacher") ? credentialTag(user.password) : undefined);

    const res = NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: roles[0],
        roles,
        project: projects[0] || "",
        projects,
        employeeCode: user.employeeCode || "",
        email: user.email || "",
        isActive: user.isActive,
        department: user.department,
        teacherProfileId: user.teacherProfileId,
        mentorProfileId: user.mentorProfileId,
        permissions,
        authSource: "password",
      },
    });
    const isHttps =
      req.headers.get("x-forwarded-proto") === "https" ||
      req.nextUrl.protocol === "https:";
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error("POST /api/auth/login error:", err);
    return NextResponse.json({ error: "登录失败" }, { status: 500 });
  }
}
