import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { RoleKey, canViewSensitiveRisk } from "@/lib/domain";
import { PermissionKey, parseRolePermissions } from "@/lib/rbac";

export const SESSION_COOKIE = "kt_session";

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: RoleKey;
  project: string;
  department: string;
  teacherProfileId: string | null;
  mentorProfileId: string | null;
  permissions: PermissionKey[];
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(SESSION_COOKIE)?.value;
    if (!raw) return null;
    const [user, config] = await Promise.all([
      prisma.user.findUnique({ where: { id: raw } }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
    ]);
    if (!user) return null;
    const role = user.role as RoleKey;
    const matrix = parseRolePermissions(config?.rolePermissionsJson);
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      role,
      project: user.project,
      department: user.department,
      teacherProfileId: user.teacherProfileId,
      mentorProfileId: user.mentorProfileId,
      permissions: matrix[role] || [],
    };
  } catch {
    return null;
  }
}

export function userHasPermission(
  user: { permissions?: PermissionKey[] } | null | undefined,
  perm: PermissionKey
): boolean {
  return Boolean(user?.permissions?.includes(perm));
}

/**
 * 服务端敏感字段脱敏：确保无权限角色无法通过 API 拿到不该看的 GPI 心理风险原稿。
 */
export function sanitizeTeacherForRole<T extends Record<string, unknown>>(
  teacher: T,
  role: RoleKey,
  permissions?: PermissionKey[]
): T {
  const allowed = permissions
    ? permissions.includes("view_sensitive_gpi")
    : canViewSensitiveRisk(role);
  if (allowed) return teacher;
  return {
    ...teacher,
    assessment: null,
  };
}
