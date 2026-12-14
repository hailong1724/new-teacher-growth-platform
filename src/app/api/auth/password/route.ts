import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, TEACHER_PASSWORD_ERROR, validTeacherPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/security";

export async function POST(req: NextRequest) {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }

    const body = await req.json();
    const oldPassword = String(body.oldPassword || "");
    const newPassword = String(body.newPassword || "");

    if (sessionUser.roles.includes("new_teacher") && !validTeacherPassword(body.newPassword))
      return NextResponse.json({ error: TEACHER_PASSWORD_ERROR }, { status: 400 });
    if (!oldPassword || newPassword.length < 6) {
      return NextResponse.json(
        { error: "请输入原密码，且新密码长度不少于 6 位" },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({ where: { id: sessionUser.id } });
    if (!dbUser || !verifyPassword(oldPassword, dbUser.password)) {
      return NextResponse.json({ error: "原密码校验失败" }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: dbUser.id, password:dbUser.password, isActive:true },
      data: { password: hashPassword(newPassword) },
    });

    return NextResponse.json({ ok: true, message: "登录密码已更新" });
  } catch (err) {
    console.error("POST /api/auth/password error:", err);
    return NextResponse.json({ error: "修改密码失败" }, { status: 500 });
  }
}
