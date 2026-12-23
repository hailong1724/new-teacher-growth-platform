import { CHURN_STAGES, calcTenureDays } from "./domain";
import { OFFER_WITHDRAWN, PREHIRE_BOOKING_CANCELLED } from "./offer-withdrawal";
import { hasStarted, isCalendarDate } from "./retention";

export const teacherJourneySteps = [
  { key: "seed", title: "播种", subtitle: "入营准备", icon: 0 },
  { key: "sprout", title: "破土", subtitle: "职前培训", icon: 1 },
  { key: "bud", title: "含苞", subtitle: "录用与岗前", icon: 2 },
  { key: "practice", title: "扎根", subtitle: "项目试用", icon: 2 },
  { key: "bloom", title: "绽放", subtitle: "独立阶段", icon: 3 },
] as const;

/** This is the recorded organizational stage, not proof of (or a restriction on) teaching activity. */
export function getTeacherJourneyStep(stage: string): number | null {
  if (stage === "待入营" || stage === "二培待分班") return 0;
  if (stage === "职前培训中") return 1;
  if (["待总监审批", "待人力核验", "待校长终审", "待入职", "岗前培训中"].includes(stage)) return 2;
  if (stage === "项目试用期") return 3;
  if (stage === "独立阶段") return 4;
  // No current training step for a finished, withdrawn, or unrecognized stage.
  return null;
}

const ACTIVE_ONBOARDED_STAGES = ["岗前培训中", "项目试用期", "独立阶段"];
const PRE_ONBOARD_STAGES = [
  "待入营",
  "职前培训中",
  "二培待分班",
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
];

export type OnboardDaysInfo =
  | { kind: "days"; days: number; label: string }
  | { kind: "status"; label: string };

/**
 * 仅在真正已入职时返回「已入职第 X 天」；未入职、已离开、放弃入职、职前未通过与未知阶段
 * 分别给出清晰温和的状态说明，不把尚未入职的人写成入职第几天。
 */
export function computeOnboardDays(
  onboardDate: string | null | undefined,
  stage: string,
  today: string
): OnboardDaysInfo {
  if (stage === OFFER_WITHDRAWN) {
    return { kind: "status", label: "已放弃入职，感谢你认真了解过这份工作" };
  }
  if ((CHURN_STAGES as readonly string[]).includes(stage)) {
    return { kind: "status", label: "已离开岗位，这段成长记录会继续为你保留" };
  }
  if (stage === "职前淘汰") {
    return { kind: "status", label: "本轮培训已结束，感谢你付出的努力" };
  }
  if (
    ACTIVE_ONBOARDED_STAGES.includes(stage) ||
    hasStarted({ stage, onboardDate: onboardDate ?? null, churnRecord: null }, today)
  ) {
    if (isCalendarDate(onboardDate) && onboardDate <= today) {
      const days = calcTenureDays(onboardDate, today);
      return { kind: "days", days, label: `已入职第 ${days} 天` };
    }
    return { kind: "status", label: "入职日期待核实，核对后会显示入职天数" };
  }
  if (stage === "待入营") {
    return { kind: "status", label: "尚未入营，入营后开始记录成长足迹" };
  }
  if (stage === "职前培训中") {
    return { kind: "status", label: "职前培训进行中，尚未正式入职" };
  }
  if (stage === "二培待分班") {
    return { kind: "status", label: "正在等待下一轮培训安排，安心准备就好" };
  }
  if (["待总监审批", "待人力核验", "待校长终审"].includes(stage)) {
    return { kind: "status", label: "录用流程推进中，尚未正式入职" };
  }
  if (stage === "待入职") {
    return { kind: "status", label: "已确认录用，等待办理入职" };
  }
  if (PRE_ONBOARD_STAGES.includes(stage)) {
    return { kind: "status", label: "尚未正式入职，入营后会显示成长进度" };
  }
  return { kind: "status", label: "当前阶段待确认，入营后会显示你的成长进度" };
}

export const GROWTH_BADGE_DEFINITIONS = [
  { key: "seed", label: "青苗启程", unlockHint: "完成建档或入营后点亮" },
  { key: "sprout", label: "破土完成", unlockHint: "通过职前培训并进入录用或入职阶段后点亮" },
  { key: "camp", label: "岗前同行", unlockHint: "参加岗前训练营并留下有效参与记录后点亮" },
  { key: "mentor", label: "导师结对", unlockHint: "带教导师确认接棒后点亮" },
  { key: "rehearsal", label: "首次磨课", unlockHint: "完成第一次磨课记录后点亮" },
  { key: "goal", label: "目标达成", unlockHint: "完成一项成长目标后点亮" },
  { key: "firstClass", label: "初登讲台", unlockHint: "完成一次有效的首次独立授课后点亮" },
] as const;

export type GrowthBadgeKey = (typeof GROWTH_BADGE_DEFINITIONS)[number]["key"];

export type GrowthBadge = {
  key: GrowthBadgeKey;
  label: string;
  unlocked: boolean;
  unlockHint: string;
};

export type GrowthBadgeInput = {
  stage?: string | null;
  onboardDate?: string | null;
  today?: string;
  hasProfile?: boolean;
  growthEvidence?: { received?: boolean | null; taught?: boolean | null } | null;
  mentorshipLogs?: ReadonlyArray<{ logType?: string | null }> | null;
  goals?: ReadonlyArray<{ status?: string | null }> | null;
  practiceEvents?: ReadonlyArray<{
    id?: string | null;
    kind?: string | null;
    relatedId?: string | null;
  }> | null;
  campEnrollments?: ReadonlyArray<{
    status?: string | null;
    participation?: string | null;
  }> | null;
};

const PASSED_PRESERVICE_STAGES = new Set<string>([
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  ...CHURN_STAGES,
]);

function hasValidCampRecord(
  enrollments: GrowthBadgeInput["campEnrollments"]
): boolean {
  return (enrollments ?? []).some((enrollment) => {
    const status = (enrollment.status ?? "").trim();
    const participation = (enrollment.participation ?? "").trim();
    if (
      status === PREHIRE_BOOKING_CANCELLED ||
      status === "待入营" ||
      status.includes("取消") ||
      status.includes("预排") ||
      participation.includes("预排") ||
      participation.includes("取消") ||
      participation.includes("未到")
    ) {
      return false;
    }
    return Boolean(participation) || status === "在营" || status === "已结营";
  });
}

function hasLiveFirstIndependentClass(
  events: GrowthBadgeInput["practiceEvents"]
): boolean {
  const list = events ?? [];
  const revokedIds = new Set(
    list
      .filter((event) => event.kind === "撤销" && typeof event.relatedId === "string")
      .map((event) => event.relatedId as string)
  );
  return list.some(
    (event) =>
      event.kind === "首次独立授课" &&
      (!event.id || !revokedIds.has(event.id))
  );
}

/** 严格基于真实证据点亮成长徽章，不使用未核实的汇总布尔值替代。 */
export function computeGrowthBadges(input: GrowthBadgeInput): GrowthBadge[] {
  const stage = input.stage ?? "";
  const unlockedByKey: Record<GrowthBadgeKey, boolean> = {
    seed: input.hasProfile === true || Boolean(stage),
    sprout: PASSED_PRESERVICE_STAGES.has(stage),
    camp: hasValidCampRecord(input.campEnrollments),
    mentor: input.growthEvidence?.received === true,
    rehearsal: (input.mentorshipLogs ?? []).some((log) => log.logType === "磨课记录"),
    goal: (input.goals ?? []).some((goal) => goal.status === "已达成"),
    // 只认未被撤销的「首次独立授课」实践事件，不直接采用汇总的 taught 字段。
    firstClass: hasLiveFirstIndependentClass(input.practiceEvents),
  };

  return GROWTH_BADGE_DEFINITIONS.map((definition) => ({
    key: definition.key,
    label: definition.label,
    unlocked: unlockedByKey[definition.key],
    unlockHint: definition.unlockHint,
  }));
}

export type GrowthStepLevel = 1 | 2 | 3;

export type GrowthStepPoint = {
  date: string;
  step: GrowthStepLevel;
  stepLabel: string;
  badge: string;
  dimension: string;
  course: string;
};

export type GrowthHighlight = {
  date: string;
  courseLevel: string;
  unitTopic: string;
  strengths: string;
  studyReflection: string;
};

export type GrowthStepSeries = {
  points: GrowthStepPoint[];
  highlights: GrowthHighlight[];
};

export type GrowthObservationInput = {
  date?: string | null;
  level?: string | null;
  dimension?: string | null;
  course?: string | null;
  logType?: string | null;
};

export type GrowthHighlightLogInput = {
  logDate?: string | null;
  logType?: string | null;
  courseLevel?: string | null;
  unitTopic?: string | null;
  strengths?: string | null;
  studyReflection?: string | null;
};

const GROWTH_STEP_LEVEL_MAP: Record<
  string,
  { step: GrowthStepLevel; stepLabel: string; badge: string } | null
> = {
  待观察: null,
  需要示范或接手: { step: 1, stepLabel: "起步练习", badge: "" },
  提示后完成: { step: 2, stepLabel: "提示后完成", badge: "" },
  独立完成: { step: 3, stepLabel: "独立驾驭", badge: "" },
  稳定复现: { step: 3, stepLabel: "独立驾驭", badge: "稳定复现" },
};

/**
 * 将课堂观察等级映射为 1–3 档成长阶梯。
 * 只使用观察等级与公开文字，保留真实起伏；不读取任何内部评分或分项评分。
 */
export function buildGrowthStepSeries(
  observations: ReadonlyArray<GrowthObservationInput> | null | undefined,
  mentorshipLogs: ReadonlyArray<GrowthHighlightLogInput> | null | undefined
): GrowthStepSeries {
  const points = (observations ?? [])
    .map((observation, index) => {
      if (observation?.logType === "新师自打卡") return null;
      const level = typeof observation?.level === "string" ? observation.level.trim() : "";
      const mapped = level ? GROWTH_STEP_LEVEL_MAP[level] : undefined;
      if (!mapped) return null;
      const date = typeof observation?.date === "string" ? observation.date.trim() : "";
      if (!date) return null;
      return {
        index,
        point: {
          date,
          step: mapped.step,
          stepLabel: mapped.stepLabel,
          badge: mapped.badge,
          dimension: typeof observation?.dimension === "string" ? observation.dimension : "",
          course: typeof observation?.course === "string" ? observation.course : "",
        },
      };
    })
    .filter((entry): entry is { index: number; point: GrowthStepPoint } => entry !== null)
    .sort((a, b) => a.point.date.localeCompare(b.point.date) || a.index - b.index)
    .map((entry) => entry.point);

  const highlights = (mentorshipLogs ?? [])
    .map((log, index) => ({ log, index }))
    .filter(({ log }) => log?.logType === "磨课记录")
    .map(({ log, index }) => ({
      index,
      highlight: {
        date: typeof log.logDate === "string" ? log.logDate : "",
        courseLevel: typeof log.courseLevel === "string" ? log.courseLevel : "",
        unitTopic: typeof log.unitTopic === "string" ? log.unitTopic : "",
        strengths: typeof log.strengths === "string" ? log.strengths : "",
        studyReflection: typeof log.studyReflection === "string" ? log.studyReflection : "",
      },
    }))
    .sort((a, b) => b.highlight.date.localeCompare(a.highlight.date) || a.index - b.index)
    .slice(0, 2)
    .map((entry) => entry.highlight);

  return { points, highlights };
}
