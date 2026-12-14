import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  GLOBAL_SCOPE_ROLES,
  PROJECT_LEAD_ROLES,
  RoleKey,
  canViewSensitiveRisk,
  normalizeRoles,
  parseStringListJson,
} from "@/lib/domain";
import {
  allowedImportKinds,
  isImportKind,
  PermissionKey,
  computeEffectivePermissions,
  parseRolePermissions,
} from "@/lib/rbac";
import { credentialTag, verifySessionToken } from "@/lib/security";
import { retiredPassword } from "@/lib/activation";

export const SESSION_COOKIE = "kt_session";

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: RoleKey; // 主角色（向后兼容）
  roles: RoleKey[]; // 多角色集合
  project: string; // 主项目（向后兼容）
  projects: string[]; // 多项目管辖集合
  employeeCode: string;
  email: string;
  isActive: boolean;
  department: string;
  teacherProfileId: string | null;
  teacherStage?: string | null;
  mentorProfileId: string | null;
  permissions: PermissionKey[];
  authSource: "sso" | "password";
}

async function hydrateSessionUser(
  user: {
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
  },
  rolePermissionsJson: string | null | undefined,
  authSource: "sso" | "password"
): Promise<SessionUser> {
  const teacher = user.teacherProfileId
    ? await prisma.teacherProfile.findUnique({
        where: { id: user.teacherProfileId },
        select: { stage: true },
      })
    : null;
  const roles = normalizeRoles(user.rolesJson, user.role);
  const projects = parseStringListJson(user.projectsJson, user.project);
  const matrix = parseRolePermissions(rolePermissionsJson);
  const permissions = computeEffectivePermissions(roles, matrix);
  return {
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
    teacherStage: teacher?.stage ?? null,
    mentorProfileId: user.mentorProfileId,
    permissions,
    authSource,
  };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const [cookieStore, reqHeaders, config] = await Promise.all([
      cookies(),
      headers(),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
    ]);

    // 1. 优先校验本地签名 Session Cookie
    const rawCookie = cookieStore.get(SESSION_COOKIE)?.value;
    if (rawCookie) {
      const parsed = verifySessionToken(rawCookie);
      if (parsed?.uid) {
        const user = await prisma.user.findUnique({ where: { id: parsed.uid } });
        if (user && user.isActive && (!normalizeRoles(user.rolesJson,user.role).includes("new_teacher") ||
            (user.password.startsWith("scrypt$") && parsed.tag===credentialTag(user.password)))) {
          return await hydrateSessionUser(user, config?.rolePermissionsJson, "password");
        }
      }
    }

    // 2. 双轨兼容：读取网关 E2 OAuth SSO 透传身份头自动免密认领
    if (process.env.SSO_ENABLED !== "false") {
      const userHeaderName = (process.env.SSO_USER_HEADER || "x-sso-user").toLowerCase();
      const emailHeaderName = (process.env.SSO_EMAIL_HEADER || "x-sso-email").toLowerCase();
      const ssoIdentity =
        reqHeaders.get(userHeaderName) ||
        reqHeaders.get("x-auth-user") ||
        reqHeaders.get("x-forwarded-user") ||
        "";
      const ssoEmail = reqHeaders.get(emailHeaderName) || "";
      const cleanId = ssoIdentity.trim();
      const cleanEmail = ssoEmail.trim().toLowerCase();

      if (cleanId || cleanEmail) {
        const candidates = await prisma.user.findMany({
          where: {
            isActive: true,
            OR: [
              ...(cleanId ? [{ username: cleanId }, { employeeCode: cleanId }] : []),
              ...(cleanEmail ? [{ email: cleanEmail }] : []),
            ],
          },
          take: 1,
        });
        if (candidates[0]) {
          return await hydrateSessionUser(candidates[0], config?.rolePermissionsJson, "sso");
        }
      }
    }

    return null;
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

export function canImportType(user: SessionUser, importType: string): boolean {
  return isImportKind(importType) &&
    allowedImportKinds(permission => userHasPermission(user, permission)).includes(importType);
}

export const TEACHER_PASSWORD_ERROR =
  "请使用 8 至 128 位个人密码（12 位以下需包含字母和数字），不可使用激活码或旧统一口令";

export function validTeacherPassword(
  password: unknown,
  code?: string,
  isRetired = retiredPassword
): password is string {
  return typeof password === "string" && password.trim() === password &&
    password.length >= 8 && password.length <= 128 &&
    (password.length >= 12 || (/[A-Za-z]/.test(password) && /\d/.test(password))) &&
    password !== code?.trim() && !isRetired(password);
}

export function userHasRole(
  user: { role?: RoleKey; roles?: RoleKey[] } | null | undefined,
  ...targetRoles: RoleKey[]
): boolean {
  if (!user) return false;
  const list = user.roles && user.roles.length > 0 ? user.roles : user.role ? [user.role] : [];
  return targetRoles.some((r) => list.includes(r));
}

/**
 * 判断用户是否拥有跨项目全机构档案视角。
 */
export function hasGlobalTeacherScope(
  user: { role?: RoleKey; roles?: RoleKey[] } | null | undefined
): boolean {
  return userHasRole(user, ...GLOBAL_SCOPE_ROLES);
}

/**
 * 若用户受限于项目级管辖（项目经理 / 项目主管 / 分项目培训师），返回其管辖的项目列表；全局角色返回 null。
 */
export function getScopedProjects(
  user: { role?: RoleKey; roles?: RoleKey[]; project?: string; projects?: string[] } | null | undefined
): string[] | null {
  if (!user || hasGlobalTeacherScope(user)) return null;
  if (userHasRole(user, ...PROJECT_LEAD_ROLES, "trainer")) {
    const projs =
      user.projects && user.projects.length > 0
        ? user.projects
        : user.project
          ? [user.project]
          : [];
    return projs;
  }
  return null;
}

/**
 * 为 /api/teachers 列表构建严格的多角色并集行级 Prisma Where 条件。
 */
export function buildTeacherWhereForUser(user: SessionUser): Record<string, unknown> {
  if (hasGlobalTeacherScope(user)) {
    return {};
  }

  const orClauses: Array<Record<string, unknown>> = [];

  if (userHasRole(user, ...PROJECT_LEAD_ROLES, "trainer")) {
    const scoped = getScopedProjects(user);
    if (scoped && scoped.length > 0) {
      orClauses.push({ project: { in: scoped } });
      if (userHasRole(user, ...PROJECT_LEAD_ROLES)) {
        orClauses.push({ pendingTransferProject: { in: scoped } });
      }
    } else if (!userHasRole(user, "mentor")) {
      orClauses.push({ id: "__no_project_assigned__" });
    }
  }

  if (userHasRole(user, "mentor")) {
    if (user.mentorProfileId) {
      orClauses.push({ mentorId: user.mentorProfileId });
    }
    orClauses.push({ mentorName: user.name });
  }

  if (userHasRole(user, "new_teacher") && user.teacherProfileId) {
    orClauses.push({ id: user.teacherProfileId });
  }

  if (orClauses.length === 0) {
    return { id: "__no_access__" };
  }
  if (orClauses.length === 1) {
    return orClauses[0];
  }
  return { OR: orClauses };
}

/**
 * 校验用户是否有权查看/操作指定新师档案。
 */
export function canAccessTeacher(
  user: SessionUser | null | undefined,
  teacher: {
    id: string;
    project: string;
    pendingTransferProject?: string | null;
    mentorId?: string | null;
    mentorName?: string;
  }
): boolean {
  if (!user) return false;
  if (hasGlobalTeacherScope(user)) return true;

  if (userHasRole(user, ...PROJECT_LEAD_ROLES, "trainer")) {
    const scoped = getScopedProjects(user);
    if (
      scoped &&
      (scoped.includes(teacher.project) ||
        (userHasRole(user, ...PROJECT_LEAD_ROLES) &&
          teacher.pendingTransferProject &&
          scoped.includes(teacher.pendingTransferProject)))
    ) {
      return true;
    }
  }

  if (userHasRole(user, "mentor")) {
    if (
      (user.mentorProfileId && teacher.mentorId === user.mentorProfileId) ||
      (teacher.mentorName && teacher.mentorName === user.name)
    ) {
      return true;
    }
  }

  if (userHasRole(user, "new_teacher") && user.teacherProfileId === teacher.id) {
    return true;
  }

  return false;
}

/**
 * 校验导师写操作归属：全局角色或该新师本人带教导师。
 */
export function canMentorTeacher(
  user: SessionUser | null | undefined,
  teacher: { mentorId?: string | null; mentorName?: string }
): boolean {
  if (!user) return false;
  if (hasGlobalTeacherScope(user)) return true;
  if (!userHasRole(user, "mentor")) return false;
  return Boolean(
    (user.mentorProfileId && teacher.mentorId === user.mentorProfileId) ||
      (teacher.mentorName && teacher.mentorName === user.name)
  );
}

/**
 * 校验项目主管/项目经理拍板/审批写操作归属：全局角色或覆盖该项目管辖范围。
 */
export function canSuperviseTeacherProject(
  user: SessionUser | null | undefined,
  teacher: { project: string }
): boolean {
  if (!user) return false;
  if (hasGlobalTeacherScope(user)) return true;
  if (!userHasRole(user, ...PROJECT_LEAD_ROLES)) return false;
  const scoped = getScopedProjects(user);
  return Boolean(scoped && scoped.includes(teacher.project));
}

/**
 * 校验培训师对自己所负责项目的终试拍板与职前评价归属。
 */
export function canTrainTeacherProject(
  user: SessionUser | null | undefined,
  teacher: { project: string }
): boolean {
  if (!user) return false;
  if (hasGlobalTeacherScope(user)) return true;
  if (!userHasRole(user, "trainer")) return false;
  const scoped = getScopedProjects(user);
  return Boolean(scoped && scoped.includes(teacher.project));
}

/**
 * 服务端敏感字段脱敏：确保无权限角色无法通过 API 拿到不该看的 GPI 心理风险原稿。
 */
export function sanitizeTeacherForRole<T extends Record<string, unknown>>(
  teacher: T,
  roleOrRoles: RoleKey | RoleKey[],
  permissions?: PermissionKey[]
): T {
  const allowed = permissions
    ? permissions.includes("view_sensitive_gpi")
    : canViewSensitiveRisk(roleOrRoles);
  if (allowed) return teacher;
  return {
    ...teacher,
    assessment: null,
  };
}

// 新师本人通过档案、职前培训或录用历史查看同一份资料时，统一隐藏内部交接备注。
export function hideOwnHandoffNotes<T extends { id: string }>(user: SessionUser, teacher: T): T {
  if (user.teacherProfileId !== teacher.id || !userHasRole(user, "new_teacher")) return teacher;
  return { ...teacher, priorBackground: "", commStyleSummary: "" };
}
