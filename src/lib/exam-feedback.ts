import type { RoleKey } from "./domain";
import { currentExamScope, inExamScope, isAdmissionScore } from "./final-exam-score";

export type ExamFeedback = { strengths: string; improvements: string };

const confirmedStages = new Set([
  "待总监审批", "待人力核验", "待校长终审", "待入职", "岗前培训中", "项目试用期", "独立阶段",
]);

type Scope = Parameters<typeof currentExamScope>[0];
type Source = Omit<Scope, "enrollments"> & {
  id: string;
  stage: string;
  pendingTransferProject: string;
  finalDecisionStatus: string;
  enrollments: (Scope["enrollments"][number] & { id: string })[];
  finalExams: (Parameters<typeof isAdmissionScore>[1] & {
    judgeId: string | null; strengths: string; improvements: string;
  })[];
  admissionApprovals: {
    enrollmentId: string | null; round: number; gate: string;
    decision: string; suggestedTransferProject: string; createdAt: Date;
  }[];
  careerEvents?: { kind: string; project: string; priorProject: string; createdAt: Date }[];
};

export function personalExamFeedback(
  user: { roles: readonly RoleKey[]; teacherProfileId: string | null },
  t: Source,
): ExamFeedback[] | undefined {
  if (!user.roles.includes("new_teacher") || user.teacherProfileId !== t.id) return undefined;
  return releasedExamFeedback(t);
}

// 导师交接区和新师本人页面共用同一条公开规则。
export function releasedExamFeedback(t: Source): ExamFeedback[] {
  if (t.pendingTransferProject || t.finalDecisionStatus !== "通过" || !confirmedStages.has(t.stage)) return [];

  const scope = currentExamScope(t);
  const enrollments = t.enrollments.filter(e => e.round === t.trainingRound && e.cohortId === t.cohortId);
  if (!scope || enrollments.length !== 1 || !t.careerEvents) return [];
  const enrollment = enrollments[0];
  // We cannot reconstruct the intended audience across project transfers.
  if (t.careerEvents.some(e => e.kind === "归属变更" && e.project !== e.priorProject && e.createdAt >= enrollment.createdAt)) return [];

  const candidates = t.admissionApprovals.filter(a => a.gate === "trainer" &&
    a.createdAt >= enrollment.createdAt && inExamScope(scope, a));
  const latestAt = Math.max(...candidates.map(a => a.createdAt.getTime()));
  const latest = candidates.filter(a => a.createdAt.getTime() === latestAt);
  if (latest.length !== 1 || latest[0].enrollmentId !== enrollment.id ||
    latest[0].decision !== "通过" || latest[0].suggestedTransferProject) return [];

  // The exam form designates these two fields for the teacher. Spreadsheet
  // imports share the text columns, but are not bound to a submitting judge.
  return t.finalExams
    .filter(e => Boolean(e.judgeId?.trim()) && e.cohortId === scope.cohortId &&
      e.createdAt >= enrollment.createdAt && e.createdAt < latest[0].createdAt &&
      isAdmissionScore(scope, e))
    .map(({ strengths, improvements }) => ({ strengths: strengths.trim(), improvements: improvements.trim() }))
    .filter(e => e.strengths || e.improvements);
}
