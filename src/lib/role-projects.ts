import { normalizeRoles, parseStringListJson, type RoleKey } from "./domain";
import { computeEffectivePermissions, type PermissionKey } from "./rbac";

export const splitRoles = ["trainer", "mentor"] as const;
type SplitRole = typeof splitRoles[number];
export type RoleProjects = Record<SplitRole, string[]>;
export type RoleScope = RoleProjects & {
  byRole: Partial<Record<RoleKey, PermissionKey[]>>;
};
type Matrix = Record<RoleKey, PermissionKey[]>;
type Viewer = { projects?: string[]; roles: RoleKey[]; permissions: PermissionKey[]; roleProjects?: RoleScope };
type Account = {
  role: string; rolesJson: string; project: string; projectsJson: string; roleProjectsJson?: string | null;
};

function validList(list: unknown): list is string[] {
  return Array.isArray(list) && list.every(p => typeof p === "string" && p.trim() && p.trim() === p &&
    p !== "待分配" && p !== "全部") && new Set(list).size === list.length;
}

export function isRoleProjects(value: unknown): value is RoleProjects {
  const data = value as Partial<RoleProjects> | null;
  return !!data && validList(data.trainer) && validList(data.mentor);
}

// null 才代表未核对的旧账号。已核对但没有项目、数据损坏或角色撤销均不得回退到旧并集。
export function confirmedScope(account: Account) {
  const raw = account.roleProjectsJson;
  if (raw == null) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { data = null; }
  const roles = normalizeRoles(account.rolesJson, account.role);
  const projects = parseStringListJson(account.projectsJson, account.project);
  const parsed = data as (RoleProjects & { revision: number }) | null;
  if (!parsed || !isRoleProjects(parsed) || !Number.isSafeInteger(parsed.revision) || parsed.revision < 1)
    return { trainer: [] as string[], mentor: [] as string[], revision: 0 };
  return {
    revision: parsed.revision,
    trainer: roles.includes("trainer") ? parsed.trainer.filter(p => projects.includes(p)) : [],
    mentor: roles.includes("mentor") ? parsed.mentor.filter(p => projects.includes(p)) : [],
  };
}

// 改员工资料时只取交集，撤岗、停用或解除导师档案后不自动恢复旧范围。
export function retainedScope(next: Account & { isActive: boolean }, mentorChanged: boolean) {
  const scope = confirmedScope(next);
  if (!scope) return null;
  const trainer = next.isActive ? scope.trainer : [];
  const mentor = next.isActive && !mentorChanged ? scope.mentor : [];
  return JSON.stringify({ revision: scope.revision + 1, trainer, mentor });
}

export function projectSession(account: Account, matrix: Matrix) {
  const roles = normalizeRoles(account.rolesJson, account.role);
  // 兼技术岗的旧导师在核定分岗之前也必须凭实际导师关联和已分配项目读取，
  // 不允许用技术账号的姓名认领带教关系。只约束会话，不代替正式分工或回填旧库。
  const projects = parseStringListJson(account.projectsJson, account.project);
  const scope = confirmedScope(account) ?? (roles.includes("sys_admin") && roles.includes("mentor")
    ? { mentor: projects, trainer: roles.includes("trainer") ? projects : [] }
    : null);
  const active = roles.filter(r => !scope || (r !== "trainer" && r !== "mentor") || scope[r].length > 0);
  const byRole: RoleScope["byRole"] = {};
  for (const role of active) byRole[role] = matrix[role];
  return {
    permissions: computeEffectivePermissions(active, matrix),
    roleProjects: scope ? { trainer: scope.trainer, mentor: scope.mentor, byRole } : undefined,
  };
}

// 必须由同一岗位同时提供操作权限和项目范围。其他岗位仍沿用独立的业务范围检查。
// 只作附加约束，不能替代原有档案归属、评委名单、期次或导师分工校验。
export function permitsProject(user: Viewer, permission: PermissionKey, project: string, only?: RoleKey) {
  const scope = user.roleProjects;
  if (!user.permissions.includes(permission)) return false;
  if (!scope) return !only || user.roles.includes(only);
  return user.roles.some(r => (!only || only === r) && scope.byRole[r]?.includes(permission) &&
    (r === "trainer" || r === "mentor" ? scope[r].includes(project) :
      r === "project_manager" || r === "project_supervisor" ? user.projects?.includes(project) : true));
}

export function permitsAccountProject(account: Account, matrix: Matrix, permission: PermissionKey,
                                      project: string, only?: RoleKey) {
  const roles = normalizeRoles(account.rolesJson, account.role);
  if (only && (!roles.includes(only) || !matrix[only].includes(permission) ||
      !parseStringListJson(account.projectsJson, account.project).includes(project))) return false;
  return permitsProject({ roles, projects:parseStringListJson(account.projectsJson, account.project), ...projectSession(account, matrix) }, permission, project, only);
}
