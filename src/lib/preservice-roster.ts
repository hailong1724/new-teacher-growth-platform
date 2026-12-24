type Assessment = {
  totalPoints: number;
  trainerStageEval: string;
  trainerAttitudeEval: string;
  trainerSocialEval: string;
  first4WeeksFocus: string;
};

type Participant = {
  id: string;
  name: string;
  project: string;
  cohortId: string | null;
  trainingRound: number;
  stage: string;
  finalDecisionNote: string;
  preService: Assessment | null;
  enrollments: (Assessment & { cohortId: string; round: number; status: string })[];
};

function trainingStatus(stage: string, status: string, reason: string) {
  if (status === "爽约") return "未报到";
  if (status === "请假调期") return "已调期";
  if (status === "主动退出") return status;
  if (stage === "职前淘汰" || status === "退营") {
    if (/主动(?:申请)?(?:退出|退营|放弃)|自愿(?:退出|退营)|个人原因申请退营/.test(reason)) return "主动退出";
    return stage === "职前淘汰" ? "淘汰" : "已退营";
  }
  if (status === "完成") return "已完成";
  if (stage === "职前培训中") return "在训";
  if (stage === "待入营") return "待入营";
  return stage ? "已完成" : status || "—";
}

// The caller supplies only visible profiles, with self-assessments already redacted.
export function trainingRoster(teachers: Participant[], scope: string) {
  return teachers.flatMap(t => {
    const round = t.trainingRound || 1;
    const entries = t.enrollments.map(e => ({
      cohortId: e.cohortId, round: e.round, status: e.status, assessment: e as Assessment | null,
    }));
    if (t.cohortId && !entries.some(e => e.cohortId === t.cohortId && e.round === round)) {
      entries.push({
        cohortId: t.cohortId, round, status: "",
        assessment: !entries.length && round === 1 ? t.preService : null,
      });
    }
    return entries.filter(e => !scope || scope === "全部" || scope === e.cohortId).map(e => {
      const current = t.cohortId === e.cohortId && round === e.round;
      const reason = current && t.stage === "职前淘汰" ? t.finalDecisionNote : "";
      const a = e.assessment;
      return {
        teacherId: t.id, name: t.name, project: t.project, cohortId: e.cohortId, round: e.round,
        status: trainingStatus(current ? t.stage : "", e.status, reason),
        totalPoints: a?.totalPoints ?? null, trainerStageEval: a?.trainerStageEval ?? "",
        trainerAttitudeEval: a?.trainerAttitudeEval ?? "", trainerSocialEval: a?.trainerSocialEval ?? "",
        first4WeeksFocus: a?.first4WeeksFocus ?? "", reason,
      };
    });
  });
}

export type TrainingRosterRow = ReturnType<typeof trainingRoster>[number];
