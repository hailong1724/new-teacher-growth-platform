import { cohortStatusAuditPrefix } from "./preservice-rule-lock";
import { createHash } from "node:crypto";
import type { Cohort, Prisma } from "@prisma/client";
import { canAccessTeacher, getScopedProjects, hasGlobalTeacherScope, type SessionUser } from "./auth";
import { parseStringListJson } from "./domain";
import { isCalendarDate } from "./retention";
import { permitsProject } from "./role-projects";

type DB = Prisma.TransactionClient;
type Status = "进行中" | "已结营";
type StatusChange = {
  id: string;
  status: Status;
  expectedStatus: Status;
  version: string;
  reason: string;
  confirmed: true;
};

export function validCohortDates(start: unknown, end: unknown, original?: Pick<Cohort,"startDate"|"endDate">) {
  if (original && original.startDate === start && original.endDate === end) return true;
  return isCalendarDate(start) && isCalendarDate(end) && start <= end;
}

export function parseStatusChange(body: Record<string, unknown>): StatusChange | null {
  const { id, status, expectedStatus, version, reason, confirmed } = body;
  if (typeof id !== "string" || !id.trim() ||
      (status !== "已结营" && status !== "进行中") ||
      (expectedStatus !== "进行中" && expectedStatus !== "已结营") || expectedStatus === status ||
      typeof version !== "string" || !/^[0-9a-f]{64}$/.test(version) ||
      confirmed !== true || typeof reason !== "string" || !reason.trim() || reason.trim().length > 200 ||
      Object.keys(body).some(k => !["id","status","expectedStatus","version","reason","confirmed"].includes(k))) return null;
  return { id:id.trim(), status, expectedStatus, version, reason:reason.trim(), confirmed };
}

// Take the same row lock as close, metadata edits and enrollment. Only use in a write transaction.
// After waiting, PostgreSQL rechecks the predicate; SQLite serializes writes to its candidate file.
export async function claimOpenCohort(tx: DB, id: string) {
  const claimed = await tx.cohort.updateMany({ where:{id,status:"进行中"}, data:{status:"进行中"} });
  return claimed.count === 1;
}

export function canChangeStatus(user: SessionUser) {
  return user.permissions.includes("manage_cohorts") && user.permissions.includes("approve_preservice_exception");
}

export { cohortStatusAuditPrefix as statusAuditPrefix } from "./preservice-rule-lock";

export type CohortImpact = {
  id: string; name: string; status: string; startDate: string; endDate: string;
  inTraining: number; undecided: number; pendingReflections: number; pendingLeaves: number;
  version: string;
};

export async function readCohortImpact(tx: DB, cohort: Cohort, user: SessionUser): Promise<CohortImpact | null> {
  if (!canChangeStatus(user)) return null;
  const id = cohort.id;
  const declared = parseStringListJson(cohort.projectsJson);
  const global = hasGlobalTeacherScope(user);
  const projects = getScopedProjects(user) ?? [];
  const allowed = (project: string) => (global || projects.includes(project)) &&
    permitsProject(user,"manage_cohorts",project) && permitsProject(user,"approve_preservice_exception",project);
  if ((!global && !declared.length) || !declared.every(allowed)) return null;

  // Count the original linked submissions, not a page of "recent" activity or the
  // teacher's new cohort after transfer. Return no partial summary for a mixed scope.
  const teacher = {id:true, project:true} as const;
  const [roster, reflections, leaves, revision] = await Promise.all([
    tx.teacherProfile.findMany({
      where:{cohortId:id}, orderBy:{id:"asc"},
      select:{...teacher, trainingRound:true, stage:true, finalDecisionStatus:true, pendingTransferProject:true,
        admissionGate:true, updatedAt:true},
    }),
    tx.preServiceSubmission.findMany({
      where:{enrollment:{cohortId:id},reviewedAt:null,reviewerComment:""}, orderBy:{id:"asc"},
      select:{id:true, enrollmentId:true,teacher:{select:teacher}},
    }),
    tx.leaveRequest.findMany({
      where:{enrollment:{cohortId:id},status:"待审批"}, orderBy:{id:"asc"},
      select:{id:true, enrollmentId:true,teacher:{select:teacher}},
    }),
    tx.configAuditLog.count({where:{summary:{startsWith:cohortStatusAuditPrefix(id)}}}),
  ]);
  const visible = (t:{id:string;project:string}) => allowed(t.project) && canAccessTeacher(user,t);
  if (!roster.every(visible) || !reflections.every(r => visible(r.teacher)) || !leaves.every(r => visible(r.teacher))) {
    return null;
  }
  const current = roster.filter(t => t.stage === "职前培训中");
  // Bind the precise records as well as counts. Revision rejects an old preview even
  // after closing and reopening return the same cohort to an identical visible state.
  const version = createHash("sha256").update(JSON.stringify([
    user.id, cohort, roster, reflections, leaves, revision,
  ])).digest("hex");
  return {
    id, name:cohort.name, status:cohort.status, startDate:cohort.startDate, endDate:cohort.endDate,
    inTraining:current.length,
    undecided:current.filter(t => t.finalDecisionStatus === "待定" && !t.pendingTransferProject &&
      (t.admissionGate === "" || t.admissionGate === "trainer")).length,
    pendingReflections:reflections.length, pendingLeaves:leaves.length, version,
  };
}

