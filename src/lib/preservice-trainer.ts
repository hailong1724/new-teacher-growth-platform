import { permitsAccountProject } from "./role-projects";
import type { PreServiceTrainerChange } from "@prisma/client";
import { normalizeRoles, parseStringListJson, type RoleKey } from "./domain";
import { computeEffectivePermissions, type PermissionKey } from "./rbac";

export type StaffAccount = {
  id: string; name: string; isActive: boolean; teacherProfileId: string | null;
  roleProjectsJson?: string | null;
  role: string; rolesJson: string; project: string; projectsJson: string;
};
type Actor = { roles: RoleKey[]; permissions: PermissionKey[] };
export type PermissionMatrix = Record<RoleKey, PermissionKey[]>;
export type Scope = {
  enrollmentId: string; cohortId: string; round: number; project: string; classRole: string;
};
export type Assignment = Scope & { teacherId: string };
export type Selection = Scope & { expectedRevision: number };
export type TrainerRequest = { trainerUserId: string | null; reason: string; items: Selection[] };

export function canAssignTrainer(user: Actor) {
  return user.roles.includes("training_lead") && user.permissions.includes("manage_cohorts");
}

export function canReviewAsTrainer(user: Actor) {
  return user.roles.includes("trainer") &&
    (user.permissions.includes("score_preservice") || user.permissions.includes("approve_preservice_exception"));
}

export function canManageRoster(user: Actor) {
  return user.permissions.includes("manage_cohorts") &&
    user.roles.some(r => ["training_lead", "training_specialist", "teaching_center_mgr", "director"].includes(r));
}

export function canReadTrainerRoster(user: Actor) {
  return canReviewAsTrainer(user) || canManageRoster(user);
}

// 运营联系人是可编辑的旧文本。只展示简短姓名，不把号码、链接、备注等透传给学员。
export function safeStaffLabel(value: string): string | null {
  const name = value.trim();
  return /^[\p{L}\p{M}][\p{L}\p{M} .·'’\-]{0,39}$/u.test(name) ? name : null;
}

// 兼岗可以，但不能借另一身份的全局视野、导师关联或本人权限跨项目担任培训师。
export function eligibleTrainer(account: StaffAccount | undefined, scope: Pick<Assignment, "project" | "teacherId">,
                                matrix: PermissionMatrix): account is StaffAccount {
  if (!account?.isActive || !account.name.trim() || !scope.project.trim() || scope.project === "待分配" ||
      account.teacherProfileId === scope.teacherId ||
      !parseStringListJson(account.projectsJson, account.project).includes(scope.project)) return false;
  if (account.roleProjectsJson != null) {
    return permitsAccountProject(account, matrix, "score_preservice", scope.project, "trainer") ||
      permitsAccountProject(account, matrix, "approve_preservice_exception", scope.project, "trainer");
  }
  const roles = normalizeRoles(account.rolesJson, account.role);
  return canReviewAsTrainer({ roles, permissions: computeEffectivePermissions(roles, matrix) });
}

type Enrollment = {
  id: string; uniqueKey: string; teacherId: string; cohortId: string; round: number; status: string;
  cohort: { status: string };
  teacher: { id: string; stage: string; cohortId: string | null; trainingRound: number;
    project: string; classRole: string; admissionGate: string; pendingTransferProject: string };
};

export function activeAssignmentScope(e: Enrollment, closedReview = false): Assignment | null {
  const t = e.teacher;
  if (t.id !== e.teacherId || e.status !== "已入营" || t.stage !== "职前培训中" ||
      e.cohort.status !== (closedReview ? "已结营" : "进行中") || t.pendingTransferProject || t.admissionGate === "rejected" ||
      e.round < 1 || e.round !== t.trainingRound || t.cohortId !== e.cohortId ||
      e.uniqueKey !== t.id + "_" + e.cohortId + "_" + e.round) return null;
  return { enrollmentId: e.id, cohortId: e.cohortId, round: e.round, teacherId: t.id,
    project: t.project, classRole: t.classRole };
}

export function sameScope(a: Scope, b: Scope) {
  return a.enrollmentId === b.enrollmentId && a.cohortId === b.cohortId && a.round === b.round &&
    a.project === b.project && a.classRole === b.classRole;
}

export function currentTrainer(scope: Assignment, last: PreServiceTrainerChange | undefined,
                               account: StaffAccount | undefined, matrix: PermissionMatrix) {
  if (!last?.trainerUserId || last.trainerUserId !== account?.id || last.teacherId !== scope.teacherId ||
      !sameScope(scope, last) || !eligibleTrainer(account, scope, matrix)) return null;
  return { id: account.id, name: safeStaffLabel(account.name) ?? "培训师（请核对姓名）" };
}

function key(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= 160 && v.trim() === v;
}

function isSelection(v: unknown): v is Selection {
  if (!v || typeof v !== "object") return false;
  const row = v as Partial<Selection>;
  return key(row.enrollmentId) && key(row.cohortId) && key(row.project) && key(row.classRole) &&
    Number.isSafeInteger(row.round) && Number(row.round) > 0 &&
    Number.isSafeInteger(row.expectedRevision) && Number(row.expectedRevision) >= 0;
}

export function parseTrainerRequest(body: unknown): TrainerRequest | null {
  if (!body || typeof body !== "object") return null;
  const { trainerUserId, items, reason = "" } = body as Partial<TrainerRequest>;
  if ((trainerUserId !== null && !key(trainerUserId)) || typeof reason !== "string" || reason.trim().length > 300 ||
      !Array.isArray(items) || !items.length || items.length > 200 || !items.every(isSelection)) return null;
  const first = items[0];
  if (new Set(items.map(i => i.enrollmentId)).size !== items.length ||
      items.some(i => i.cohortId !== first.cohortId || i.project !== first.project || i.classRole !== first.classRole)) return null;
  return { trainerUserId, items, reason: reason.trim() };
}

// 只接受同一操作人的上次同请求重放；两次改派再回到同一人也不能吞掉旧窗口冲突。
export function editDecision(scope: Assignment, last: PreServiceTrainerChange | undefined,
                             item: Selection, actorId: string, trainerId: string | null, reason: string,
                             currentId: string | null) {
  if (!sameScope(scope, item)) return "stale";
  const unchanged = currentId === trainerId && (last?.trainerUserId ?? null) === trainerId;
  if ((last?.revision ?? 0) !== item.expectedRevision) {
    return unchanged && last && last.revision === item.expectedRevision + 1 && last.actorUserId === actorId &&
      last.teacherId === scope.teacherId && sameScope(scope, last) && last.reason === reason ? "unchanged" : "stale";
  }
  if (unchanged) return "unchanged";
  if (last?.trainerUserId && !reason) return "reason";
  return "change";
}
