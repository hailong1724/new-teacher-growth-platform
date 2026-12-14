// 所有入口以本期、本轮报名为准。仅没有任何报名历史的首轮旧档可读旧汇总。
export const entryEnrollments = {
  select: { cohortId: true, round: true, totalPoints: true, overrideReason: true },
};
export const entryInclude = {
  enrollments: entryEnrollments,
  cohort: { select: { pointsThreshold: true, template: { select: { passMode: true } } } },
  preService: { select: { totalPoints: true } },
};
type Entry = {
  cohortId: string | null;
  cohort: { pointsThreshold: number; template: {passMode: string} | null } | null;
  trainingRound: number;
  preService: { totalPoints: number } | null;
  specialExamOverride: boolean;
  specialExamOverrideReason: string;
  enrollments: {cohortId: string; round: number; totalPoints: number; overrideReason: string}[];
};

export function examEntry(t: Entry) {
  const current = t.enrollments.find(e => e.cohortId === t.cohortId && e.round === t.trainingRound);
  const legacy = t.trainingRound === 1 && !t.enrollments.length;
  const points = current?.totalPoints ?? (legacy ? t.preService?.totalPoints : null) ?? 0;
  const override = t.specialExamOverride && Boolean(
    current?.overrideReason.trim() || (legacy && t.specialExamOverrideReason.trim())
  );
  const eligible = !!t.cohortId && !!t.cohort && (legacy || !!current) &&
    (t.cohort.template?.passMode === "none" || points >= t.cohort.pointsThreshold || override);
  return { eligible, points };
}

export const entryError = "本期本轮未取得终试资格，请核对报名、积分或留痕特批。";
