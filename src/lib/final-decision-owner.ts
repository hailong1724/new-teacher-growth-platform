import { normalizeRoles, parseStringListJson } from "./domain";
import type { StaffAccount, PermissionMatrix } from "./preservice-trainer";
import { permitsAccountProject } from "./role-projects";

export type GateStaff = StaffAccount & { roleProjectsJson?: string | null };
export type GateScope = { cohortId: string; project: string; round: number };
export type GateRow = {
  teacherId: string; teacherName: string; enrollmentId: string | null; observedAt: string;
  revision: number; ownerId: string | null; ownerName: string | null; options: {id: string; name: string}[];
  decisionVersion: string; canDecide: boolean;
};
export type GateGroup = GateScope & {
  enabled: boolean; policyRevision: number; canEnable: boolean; rows: GateRow[];
};
export type GateSummary = { canManage: boolean; groups: GateGroup[]; storageReady: boolean };
export type GateItem = Pick<GateRow,"teacherId" | "revision" | "observedAt"> & { enrollmentId: string; ownerId: string };
export type GateRequest = GateScope & {
  policyRevision: number; action: "enable" | "assign" | "disable"; reason: string; items: GateItem[];
};

export function eligibleDecisionOwner(staff: GateStaff | undefined, matrix: PermissionMatrix, project: string,
                                      teacherId: string): boolean {
  if (!staff?.isActive || !staff.name.trim() || staff.teacherProfileId === teacherId ||
      !project.trim() || ["待分配","全部"].includes(project)) return false;
  // 兼岗多项目的旧并集不能作为试点的分岗证明；未启用的旧流程仍按原规则。
  if (staff.roleProjectsJson == null && normalizeRoles(staff.rolesJson, staff.role).length > 1 &&
      parseStringListJson(staff.projectsJson, staff.project).length > 1) return false;
  return permitsAccountProject(staff, matrix, "decide_final_exam", project, "trainer");
}

export function sameGate(a: GateScope, b: GateScope) {
  return a.cohortId === b.cohortId && a.project === b.project && a.round === b.round;
}

// 首判建议转岗后报名会被标记为完成。仅目标项目退回的同一份报名允许再次使用。
export function decisionEnrollment(t: {
  id: string; cohortId: string | null; trainingRound: number; admissionGate: string;
  enrollments: { id: string; uniqueKey: string; teacherId: string; cohortId: string; round: number; status: string }[];
  admissionApprovals: { enrollmentId: string | null; round: number; suggestedTransferProject: string }[];
}) {
  const rows = t.enrollments.filter(e => e.cohortId === t.cohortId && e.round === t.trainingRound);
  if (rows.length !== 1 || !["", "trainer"].includes(t.admissionGate)) return null;
  const e = rows[0];
  if (e.teacherId !== t.id || e.uniqueKey !== [t.id, t.cohortId, t.trainingRound].join("_")) return null;
  const returned = e.status === "完成" && t.admissionGate === "trainer" && t.admissionApprovals.some(a =>
    a.enrollmentId === e.id && a.round === e.round && a.suggestedTransferProject.trim());
  return e.status === "已入营" || returned ? e.id : null;
}

export function decisionVersion(scope: GateScope, policyRevision: number, enrollmentId: string | null, revision: number) {
  return JSON.stringify([scope.cohortId, scope.project, scope.round, policyRevision, enrollmentId, revision]);
}

function key(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value.trim() === value;
}
function revision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function validItem(item: unknown): item is GateItem {
  if (!item || typeof item !== "object") return false;
  const i = item as Partial<GateItem>;
  return key(i.enrollmentId) && key(i.teacherId) && key(i.ownerId) && key(i.observedAt) && revision(i.revision);
}

export function parseGateRequest(value: unknown): GateRequest | null {
  if (!value || typeof value !== "object") return null;
  const { action, confirmed, project, cohortId, round, policyRevision, items, reason } =
    value as Partial<GateRequest> & {confirmed?: boolean};
  if (confirmed !== true || !key(project) || !key(cohortId) || !revision(round) || !round ||
      !revision(policyRevision) || (action !== "enable" && action !== "assign" && action !== "disable") ||
      typeof reason !== "string" || !reason.trim() || reason.trim().length > 300 ||
      !Array.isArray(items) || items.length > 500 || !items.every(validItem) ||
      (action === "disable" ? items.length !== 0 : !items.length) ||
      new Set(items.map(i => i.teacherId)).size !== items.length ||
      new Set(items.map(i => i.enrollmentId)).size !== items.length) return null;
  return { action, project, cohortId, round, policyRevision, items, reason: reason.trim() };
}

export function matchesGateRequest(group: GateGroup, body: GateRequest) {
  if (!sameGate(group, body) || group.policyRevision !== body.policyRevision) return false;
  if (body.action === "enable") {
    if (group.enabled || !group.canEnable || body.items.length !== group.rows.length) return false;
  } else if (!group.enabled) return false;
  return body.items.every(i => {
    const row = group.rows.find(r => r.teacherId === i.teacherId);
    return row && row.enrollmentId === i.enrollmentId && row.revision === i.revision &&
      row.observedAt === i.observedAt && row.options.some(o => o.id === i.ownerId) && i.ownerId !== row.ownerId;
  });
}

export type DecisionProof = {
  trainingRound?: number; cohortId?: string | null; observedAt?: string; decisionVersion?: string;
};
export function checkDecisionProof(g: GateGroup, r: GateRow, input: DecisionProof) {
  if ((input.decisionVersion !== undefined || g.policyRevision > 0) &&
      (input.decisionVersion !== r.decisionVersion || input.trainingRound !== g.round ||
       input.cohortId !== g.cohortId || input.observedAt !== r.observedAt)) return "stale";
  return r.canDecide ? "ok" : "forbidden";
}
