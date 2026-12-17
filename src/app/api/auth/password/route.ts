import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, TEACHER_PASSWORD_ERROR, validTeacherPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeRoles } from "@/lib/domain";
import { setPasswordSession } from "@/lib/password-session";
import { IdentityError, recordStaffPasswordChange, staffSessionTags } from "@/lib/staff-identity-service";
import { credentialTag, hashPassword, verifyPassword } from "@/lib/security";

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

    const learner = normalizeRoles(dbUser.rolesJson, dbUser.role).includes("new_teacher");
    if (learner !== sessionUser.roles.includes("new_teacher")) {
      return NextResponse.json({ error: "账号已变化，请重新登录。" }, { status: 409 });
    }
    const password = hashPassword(newPassword);
    const tag = await prisma.$transaction(async tx => {
      const updated = await tx.user.updateMany({
        where: { id: dbUser.id, password: dbUser.password, isActive: true, role: dbUser.role, rolesJson: dbUser.rolesJson },
        data: { password },
      });
      if (updated.count !== 1) return null;
      if (!learner) await recordStaffPasswordChange(tx, dbUser.id, sessionUser, "password_changed");
      await tx.configAuditLog.create({ data: {
        operatorName: sessionUser.name, operatorRole: sessionUser.role, summary: "本人修改登录密码，账号 ID " + dbUser.id,
      } });
      return learner ? credentialTag(password) : (await staffSessionTags(tx, { id: dbUser.id, password })).current;
    });
    if (!tag) return NextResponse.json({ error: "账号已变化，请重新登录。" }, { status: 409 });
    const response = NextResponse.json({ ok: true, message: "登录密码已更新" });
    if (sessionUser.authSource === "password") setPasswordSession(req, response, dbUser.id, tag);
    return response;
  } catch (err) {
    if (err instanceof IdentityError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: "修改密码失败" }, { status: 500 });
  }
}
