import { hasCompleteRubric } from "./domain";
import { entryEnrollments, entryInclude } from "./exam-entry";

export const scoreEntryInclude = {
  ...entryInclude,
  enrollments: {
    select: { ...entryEnrollments.select, status: true, createdAt: true, updatedAt: true },
  },
};
export const scoreEvidenceInclude = {
  ...scoreEntryInclude,
  finalExams: { select: {
    round: true, createdAt: true, judgeName: true, cohortId: true,
    teachingContent: true, teachingForm: true, teachingState: true,
  } },
};

type Profile = {
  cohortId: string | null;
  trainingRound: number;
  enrollments: { cohortId: string; round: number; status: string; createdAt: Date; updatedAt: Date }[];
};
type Mark = {
  round: number; createdAt: Date; judgeName: string; cohortId?: string | null;
  teachingContent: string; teachingForm: string; teachingState: string;
};

// 新评分额外校验批次。旧评分没有批次列。调期时旧报名会在同一事务标为「请假调期」，
// 只有调期之后新交的评分才属于现期；矛盾或同一时刻的记录不自动认领。
export function currentExamScope(t: Profile) {
  const round = t.trainingRound;
  if (!t.cohortId) return null;
  const same = t.enrollments.filter(e => e.round === round);
  if (round === 1 && !t.enrollments.length) return { round, cohortId: t.cohortId }; // 与 examEntry 的旧档兼容范围一致
  const current = same.find(e => e.cohortId === t.cohortId);
  if (!current || !["已入营", "完成"].includes(current.status)) return null;
  const prior = same.filter(e => e !== current);
  if (!prior.length) return { round, cohortId: t.cohortId };
  if (prior.some(e => e.status !== "请假调期")) return null;
  const leftAt = Math.max(...prior.map(e => e.updatedAt.getTime()));
  return { round, cohortId: t.cohortId, createdAt: { gte: current.createdAt, gt: new Date(leftAt) } };
}

export function inExamScope(scope: ReturnType<typeof currentExamScope>, mark: Pick<Mark, "round" | "createdAt" | "cohortId">) {
  return !!scope && mark.round === scope.round &&
    (mark.cohortId == null || mark.cohortId === scope.cohortId) && (!scope.createdAt ||
    (mark.createdAt >= scope.createdAt.gte && mark.createdAt > scope.createdAt.gt));
}

// 判断是否有可核对的评分依据，不用评委的通过/不通过建议替代审批人的结论。
// 积分特批、审批备注和客户端声称的例外均不能替代本轮评分。
export function isAdmissionScore(scope: ReturnType<typeof currentExamScope>, mark: Mark) {
  const judge = mark.judgeName.trim();
  return inExamScope(scope, mark) && !!judge && judge !== "评委" && hasCompleteRubric(mark);
}

export function hasCurrentScore(t: Profile & { finalExams: Mark[] }) {
  const scope = currentExamScope(t);
  return t.finalExams.some(e => isAdmissionScore(scope, e));
}

export const missingScore = "本期本轮缺少完整的终试评委评分，请先核对批次并补齐评分，再继续录用。";
