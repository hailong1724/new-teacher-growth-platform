import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { retiredPassword } from "@/lib/activation";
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

    if (sessionUser.roles.includes("new_teacher") && (newPassword.trim().length<12 || newPassword.length>128 || retiredPassword(newPassword)))
      return NextResponse.json({error:"请使用 12 至 128 位个人密码，不可使用旧统一口令"},{status:400});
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
