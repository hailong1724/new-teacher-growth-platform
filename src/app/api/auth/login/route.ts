import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/auth";
import { RoleKey } from "@/lib/domain";
import { parseRolePermissions } from "@/lib/rbac";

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
    if (!user || user.password !== String(password)) {
      return NextResponse.json({ error: "账号或密码错误" }, { status: 401 });
    }

    const role = user.role as RoleKey;
    const matrix = parseRolePermissions(config?.rolePermissionsJson);

    const res = NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role,
        project: user.project,
        department: user.department,
        teacherProfileId: user.teacherProfileId,
        mentorProfileId: user.mentorProfileId,
        permissions: matrix[role] || [],
      },
    });
    res.cookies.set(SESSION_COOKIE, user.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error("POST /api/auth/login error:", err);
    return NextResponse.json({ error: "登录失败" }, { status: 500 });
  }
}
