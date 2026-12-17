import { currentExamScope, isAdmissionScore } from "./final-exam-score";
import { businessDate } from "./retention";

type Profile = Parameters<typeof currentExamScope>[0];
type Mark = Parameters<typeof isAdmissionScore>[1] & {
  id: string; grade: string; result: string; strengths: string; improvements: string;
};
type Approval = { enrollmentId: string | null; round: number; gate: string; decision: string; createdAt: Date };
type Enrollment = Profile["enrollments"][number] & {
  id: string; scoresJson: string; totalPoints: number; subjectTestScore: number | null;
};
type Source = Omit<Profile, "enrollments"> & {
  enrollments: Enrollment[]; finalExams: Mark[]; admissionApprovals: Approval[];
  pendingTransferProject: string; finalDecisionStatus: string;
};
function hasPoints(json: string) {
  try {
    const value = JSON.parse(json);
    return !!value && !Array.isArray(value) && typeof value === "object" &&
      Object.values(value).some(item => typeof item === "number" && Number.isFinite(item));
  } catch {
    return false;
  }
}

export function buildTerminalDossier(t: Source, cohortName: string, lastProjectChange?: Date) {
  const current = t.enrollments.filter(e => e.round === t.trainingRound && e.cohortId === t.cohortId);
  const scope = current.length === 1 ? currentExamScope(t) : null;
  const enrollment = current[0];
  // 不沿用推进流程的首轮旧档兼容，也不把换项目以前的材料算到现归属。
  if (!scope || t.pendingTransferProject || (lastProjectChange && enrollment.createdAt <= lastProjectChange)) {
    return { status: "unverified" as const };
  }
  const marks = t.finalExams.filter(e => e.createdAt >= enrollment.createdAt && isAdmissionScore(scope, e));
  const relevant = t.admissionApprovals.filter(a => a.enrollmentId === enrollment.id && a.round === scope.round &&
    a.gate === "trainer" && a.createdAt >= enrollment.createdAt);
  const publishedAt = Math.max(...relevant.map(a => a.createdAt.getTime()));
  const latest = relevant.filter(a => a.createdAt.getTime() === publishedAt);
  const decision = latest.length === 1 ? latest[0].decision : null;
  const recorded = decision && ["通过", "二培", "不通过"].includes(decision) &&
    t.finalDecisionStatus !== "待定" && (decision !== "通过" || marks.length > 0);
  return {
    status: "current" as const, cohortName, round: scope.round,
    conclusion: recorded ? { decision, date: businessDate(latest[0].createdAt) } : null,
    conclusionUnverified: !recorded && (relevant.length > 0 || t.finalDecisionStatus !== "待定"),
    marks: marks.map(e => ({
      id: e.id, date: businessDate(e.createdAt), judgeName: e.judgeName,
      teachingContent: e.teachingContent, teachingForm: e.teachingForm, teachingState: e.teachingState,
      grade: e.grade, result: ["通过", "跨项目转岗推荐", "不通过"].includes(e.result) ? e.result : "",
      strengths: e.strengths, improvements: e.improvements,
    })),
    points: hasPoints(enrollment.scoresJson) && Number.isFinite(enrollment.totalPoints) ? enrollment.totalPoints : null,
    subjectTestScore: enrollment.subjectTestScore,
  };
}

export type TerminalDossier = ReturnType<typeof buildTerminalDossier>;
