import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/security";

export const DEFAULT_NEW_TEACHER_PASSWORD = "NewTeacher@2026";

/**
 * 新师入营时自动检查并开通安全账密（若已存在关联账号则确保启用）。
 */
export async function ensureNewTeacherAccount(teacher: {
  id: string;
  candidateCode: string;
  name: string;
  project: string;
  email?: string;
}): Promise<{ created: boolean; username: string; initialPassword?: string }> {
  const existing = await prisma.user.findUnique({
    where: { teacherProfileId: teacher.id },
  });
  if (existing) {
    if (!existing.isActive) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { isActive: true },
      });
    }
    return { created: false, username: existing.username };
  }

  const baseUsername = (
    teacher.candidateCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") ||
    `nt_${teacher.id.slice(-6)}`
  );
  let candidateUsername = baseUsername;
  for (let i = 1; i <= 20; i++) {
    const dup = await prisma.user.findUnique({ where: { username: candidateUsername } });
    if (!dup) break;
    candidateUsername = `${baseUsername}_${i}`;
  }

  await prisma.user.create({
    data: {
      username: candidateUsername,
      password: hashPassword(DEFAULT_NEW_TEACHER_PASSWORD),
      name: teacher.name,
      role: "new_teacher",
      rolesJson: JSON.stringify(["new_teacher"]),
      project: teacher.project,
      projectsJson: JSON.stringify(teacher.project ? [teacher.project] : []),
      employeeCode: teacher.candidateCode,
      email: (teacher.email || "").trim().toLowerCase(),
      isActive: true,
      department: `${teacher.project} · 新教师`,
      teacherProfileId: teacher.id,
    },
  });

  return {
    created: true,
    username: candidateUsername,
    initialPassword: DEFAULT_NEW_TEACHER_PASSWORD,
  };
}

/**
 * 新师离职或淘汰时自动停用其登录账号（保留全部历史数据）。
 */
export async function deactivateTeacherAccount(
  teacherId: string,
  db: Prisma.TransactionClient = prisma
): Promise<void> {
  const linked = await db.user.findUnique({
    where: { teacherProfileId: teacherId },
  });
  if (!linked || !linked.isActive) return;
  await db.user.update({
    where: { id: linked.id },
    data: { isActive: false },
  });
}
