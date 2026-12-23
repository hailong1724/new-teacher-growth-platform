import { CHURN_STAGES, ONBOARDED_STAGES } from "./domain";
import { businessDate, hasStarted, isCalendarDate } from "./retention";

/**
 * 漏斗三口径单位：
 * - unique_teachers：按 teacher.id 去重的教师数（请假调期 / 二培不重复计人）
 * - active_enrollments：有效批次报名数（每条有效报名记录计 1）
 * - training_rounds：培训轮次数（按 教师 + 批次 + 轮次 去重）
 */
export type FunnelUnit = "unique_teachers" | "active_enrollments" | "training_rounds";

export const FUNNEL_UNITS: readonly FunnelUnit[] = [
  "unique_teachers",
  "active_enrollments",
  "training_rounds",
] as const;

export const FUNNEL_UNIT_LABELS: Record<FunnelUnit, string> = {
  unique_teachers: "去重教师数",
  active_enrollments: "有效批次报名数",
  training_rounds: "培训轮次数",
};

export type FunnelStageKey = "sign" | "enroll" | "pool_exit" | "onboard" | "stable";

export const FUNNEL_STAGE_LABELS: Record<FunnelStageKey, string> = {
  sign: "签培",
  enroll: "入培",
  pool_exit: "出池",
  onboard: "入职",
  stable: "稳定",
};

export const FUNNEL_STAGE_KEYS: readonly FunnelStageKey[] = [
  "sign",
  "enroll",
  "pool_exit",
  "onboard",
  "stable",
] as const;

export interface FunnelEnrollmentInput {
  id?: string;
  cohortId?: string | null;
  round?: number | null;
  status?: string | null;
  actualArrivalDate?: string | null;
  arrivalSource?: string | null;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
  [key: string]: unknown;
}

export interface FunnelTeacherInput {
  id?: string;
  stage?: string | null;
  project?: string | null;
  cohortId?: string | null;
  trainingRound?: number | null;
  onboardDate?: string | null;
  poolExitDate?: string | null;
  finalDecisionStatus?: string | null;
  finalDecisionAt?: string | null;
  createdAt?: Date | string | null;
  campStatus?: string | null;
  churnRecord?: { leaveDate?: string | null; [key: string]: unknown } | null;
  probationReview?: {
    status?: string | null;
    supervisorDecision?: string | null;
    approvedAt?: string | null;
    reviewedAt?: string | null;
    [key: string]: unknown;
  } | null;
  enrollments?: readonly FunnelEnrollmentInput[] | null;
  onboardingEnrollments?: ReadonlyArray<{ status?: string | null; [key: string]: unknown }> | null;
  [key: string]: unknown;
}

export interface FunnelMetricsOptions {
  today?: string;
  asOf?: string;
  unit?: FunnelUnit;
  project?: string | null;
  cohortId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  /** 允许调用方传入其它业务筛选字段；未识别字段不参与过滤。 */
  [key: string]: unknown;
}

export interface FunnelStageCount {
  key: FunnelStageKey;
  label: string;
  count: number;
  byUnit: Record<FunnelUnit, number>;
}

export interface FunnelConversionMetric {
  key: string;
  label: string;
  rate: number | null;
  numerator: number;
  denominator: number;
  byUnit: Record<FunnelUnit, number | null>;
}

export interface FunnelUnitBreakdown {
  unit: FunnelUnit;
  unitLabel: string;
  stages: Array<{ key: FunnelStageKey; label: string; count: number }>;
  stageCounts: Record<FunnelStageKey, number>;
  conversions: Array<{
    key: string;
    label: string;
    rate: number | null;
    numerator: number;
    denominator: number;
  }>;
  rates: Record<string, number | null>;
  withdrawn: number;
}

export interface FunnelMetricsSummary {
  asOf: string;
  unit: FunnelUnit;
  unitLabel: string;
  stages: FunnelStageCount[];
  conversions: FunnelConversionMetric[];
  withdrawn: {
    key: "withdrawn";
    label: "已放弃入职";
    count: number;
    byUnit: Record<FunnelUnit, number>;
  };
  withdrawnCount: number;
  abandonedCount: number;
  stageMap: Record<FunnelStageKey, FunnelStageCount>;
  stageCounts: Record<FunnelStageKey, number>;
  conversionRates: FunnelConversionMetric[];
  noShow: {
    count: number;
    byUnit: Record<FunnelUnit, number>;
  };
  counts: Record<FunnelUnit, Record<FunnelStageKey | "withdrawn", number>>;
  rates: Record<FunnelUnit, Record<string, number | null>>;
  byUnit: Record<FunnelUnit, FunnelUnitBreakdown>;
  selected: FunnelUnitBreakdown;
}

const WITHDRAWN_STAGE = "已放弃入职";
const PRE_SERVICE_OR_BEYOND_STAGES = new Set<string>([
  "待入营",
  "职前培训中",
  "二培待分班",
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
  WITHDRAWN_STAGE,
  "职前淘汰",
  ...ONBOARDED_STAGES,
  ...CHURN_STAGES,
]);
const ARRIVED_STAGE_HINTS = new Set<string>([
  "二培待分班",
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
  "职前淘汰",
  ...ONBOARDED_STAGES,
  ...CHURN_STAGES,
]);
const OUT_OF_POOL_STAGES = new Set<string>([
  "待入职",
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  ...CHURN_STAGES,
]);
const ATTENDED_ENROLLMENT_STATUSES = new Set<string>(["已入营", "完成", "退营"]);
const NO_SHOW_STATUSES = new Set<string>(["爽约", "爽约未到", "未到"]);
const CANCELLED_ENROLLMENT_STATUSES = new Set<string>(["已取消", "已取消预排", "取消", "已撤销"]);

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function validDate(value: unknown): string | null {
  const text = clean(value).slice(0, 10);
  return isCalendarDate(text) ? text : null;
}

function dateOnly(value: unknown): string | null {
  if (typeof value === "string") {
    const direct = validDate(value);
    if (direct) return direct;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : businessDate(parsed);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return businessDate(value);
  }
  return null;
}

function inDateRange(
  date: string | null,
  startDate?: string | null,
  endDate?: string | null
): boolean {
  const start = validDate(startDate);
  const end = validDate(endDate);
  if (!start && !end) return true;
  if (!date) return false;
  if (start && date < start) return false;
  if (end && date > end) return false;
  return true;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function rateOf(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return round1((numerator / denominator) * 100);
}

function safeEnrollments(teacher: FunnelTeacherInput): FunnelEnrollmentInput[] {
  const rows = Array.isArray(teacher.enrollments) ? [...teacher.enrollments] : [];
  return rows.filter((row) => {
    if (!row || typeof row !== "object") return false;
    const status = clean(row.status);
    return !CANCELLED_ENROLLMENT_STATUSES.has(status);
  });
}

function signedEnrollmentRows(teacher: FunnelTeacherInput): FunnelEnrollmentInput[] {
  const rows = safeEnrollments(teacher);
  if (rows.length > 0) return rows;
  const stage = clean(teacher.stage);
  if (!stage || PRE_SERVICE_OR_BEYOND_STAGES.has(stage) || stage === "已放弃入职") {
    return [
      {
        cohortId: teacher.cohortId ?? null,
        round: teacher.trainingRound ?? 1,
        status: teacher.campStatus === "爽约未到" ? "爽约" : "已入营",
        actualArrivalDate: null,
        createdAt: teacher.createdAt ?? null,
      },
    ];
  }
  return [];
}

function enrollmentHasArrived(row: FunnelEnrollmentInput): boolean {
  if (validDate(row.actualArrivalDate)) return true;
  const status = clean(row.status);
  return ATTENDED_ENROLLMENT_STATUSES.has(status);
}

function arrivedEnrollmentRows(teacher: FunnelTeacherInput): FunnelEnrollmentInput[] {
  const rows = safeEnrollments(teacher);
  if (rows.length > 0) return rows.filter(enrollmentHasArrived);
  const stage = clean(teacher.stage);
  const decision = clean(teacher.finalDecisionStatus);
  if (
    ARRIVED_STAGE_HINTS.has(stage) ||
    (stage === WITHDRAWN_STAGE && ["通过", "二培"].includes(decision)) ||
    ["通过", "二培"].includes(decision)
  ) {
    return [
      {
        cohortId: teacher.cohortId ?? null,
        round: teacher.trainingRound ?? 1,
        status: "已入营",
        actualArrivalDate: null,
        createdAt: teacher.createdAt ?? null,
      },
    ];
  }
  return [];
}

function distinctRoundCount(
  rows: readonly FunnelEnrollmentInput[],
  fallbackRound?: number | null
): number {
  if (!rows.length) return 0;
  const keys = new Set<string>();
  for (const row of rows) {
    const round = Number.isFinite(Number(row.round))
      ? Math.trunc(Number(row.round))
      : Math.trunc(Number(fallbackRound ?? 1)) || 1;
    const cohort = clean(row.cohortId);
    keys.add(`${cohort}::${round}`);
  }
  return keys.size;
}

function isWithdrawn(teacher: FunnelTeacherInput): boolean {
  return clean(teacher.stage) === WITHDRAWN_STAGE;
}

function isOutOfPool(teacher: FunnelTeacherInput): boolean {
  if (isWithdrawn(teacher)) return false;
  const stage = clean(teacher.stage);
  if (OUT_OF_POOL_STAGES.has(stage)) return true;
  if (validDate(teacher.poolExitDate)) return true;
  // 已通过职前培训终审并进入录用流转，也视为已离开培训池；但不把放弃入职混入。
  return clean(teacher.finalDecisionStatus) === "通过" && stage !== "职前淘汰";
}

function isStable(teacher: FunnelTeacherInput, today: string): boolean {
  if (!hasStarted(teacher as Parameters<typeof hasStarted>[0], today)) return false;
  const stage = clean(teacher.stage);
  if (stage === "独立阶段") return true;
  const review = teacher.probationReview;
  if (!review) return false;
  if (clean(review.status) === "已锁定") return true;
  return Boolean(validDate(review.approvedAt) || validDate(review.reviewedAt));
}

function isNoShow(teacher: FunnelTeacherInput): boolean {
  const rows = safeEnrollments(teacher);
  if (rows.some((row) => NO_SHOW_STATUSES.has(clean(row.status)))) return true;
  return teacher.campStatus === "爽约未到";
}

function eventDateFor(
  teacher: FunnelTeacherInput,
  stage: FunnelStageKey
): string | null {
  if (stage === "sign") {
    const rows = signedEnrollmentRows(teacher);
    const dates = rows
      .map((row) => dateOnly(row.createdAt))
      .filter((d): d is string => d !== null)
      .sort();
    return dates[0] ?? dateOnly(teacher.createdAt);
  }
  if (stage === "enroll") {
    const rows = arrivedEnrollmentRows(teacher);
    // 入培只采用真实报到日期 actualArrivalDate，绝不回退 createdAt/updatedAt 伪造历史日期。
    const dates = rows
      .map((row) => validDate(row.actualArrivalDate))
      .filter((d): d is string => d !== null)
      .sort();
    return dates[0] ?? null;
  }
  if (stage === "pool_exit") {
    return (
      validDate(teacher.poolExitDate) ||
      validDate(teacher.finalDecisionAt) ||
      validDate(teacher.onboardDate)
    );
  }
  if (stage === "onboard") return validDate(teacher.onboardDate);
  if (stage === "stable") {
    return (
      validDate(teacher.probationReview?.approvedAt) ||
      validDate(teacher.probationReview?.reviewedAt) ||
      validDate(teacher.onboardDate)
    );
  }
  return null;
}

/**
 * 漏斗三口径汇总：
 * - 5 个阶段严格分离：签培（含爽约）→ 入培（实际报到）→ 出池（通过职前培训，不以岗前培训为前置）→ 入职 → 稳定；
 * - 「已放弃入职」单独列出，不计入出池与入职；
 * - 任一转化率分母为 0 时返回 null，绝不写成 0%。
 */
export function summarizeFunnelMetrics(
  teachers: readonly FunnelTeacherInput[],
  options: FunnelMetricsOptions = {}
): FunnelMetricsSummary {
  const today = validDate(options.today) ?? validDate(options.asOf) ?? businessDate();
  const requestedUnit: FunnelUnit = FUNNEL_UNITS.includes(options.unit as FunnelUnit)
    ? (options.unit as FunnelUnit)
    : "unique_teachers";
  const projectFilter = clean(options.project);
  const cohortFilter = clean(options.cohortId);
  const startDate = validDate(options.startDate);
  const endDate = validDate(options.endDate);

  const filtered = (Array.isArray(teachers) ? teachers : []).filter((teacher) => {
    if (!teacher || typeof teacher !== "object") return false;
    if (projectFilter && projectFilter !== "全部" && clean(teacher.project) !== projectFilter) {
      return false;
    }
    if (cohortFilter && cohortFilter !== "全部") {
      const cohortMatch =
        clean(teacher.cohortId) === cohortFilter ||
        safeEnrollments(teacher).some((row) => clean(row.cohortId) === cohortFilter);
      if (!cohortMatch) return false;
    }
    return true;
  });

  const zeroByUnit = (): Record<FunnelUnit, number> => ({
    unique_teachers: 0,
    active_enrollments: 0,
    training_rounds: 0,
  });
  const stageTotals: Record<FunnelStageKey, Record<FunnelUnit, number>> = {
    sign: zeroByUnit(),
    enroll: zeroByUnit(),
    pool_exit: zeroByUnit(),
    onboard: zeroByUnit(),
    stable: zeroByUnit(),
  };
  const withdrawnByUnit = zeroByUnit();
  const noShowByUnit = zeroByUnit();

  filtered.forEach((teacher, index) => {
    const teacherKey = clean(teacher.id) || `__idx_${index}`;
    void teacherKey;
    const signedRows = signedEnrollmentRows(teacher);
    const arrivedRows = arrivedEnrollmentRows(teacher);
    const stage = clean(teacher.stage);
    const signed = Boolean(stage) || signedRows.length > 0;
    const hasArrived = arrivedRows.length > 0;
    const outOfPool = isOutOfPool(teacher);
    const onboarded = hasStarted(
      {
        stage,
        onboardDate: validDate(teacher.onboardDate),
        churnRecord: teacher.churnRecord
          ? { leaveDate: clean(teacher.churnRecord.leaveDate) }
          : null,
      },
      today
    );
    const stable = isStable(teacher, today);
    const withdrawn = isWithdrawn(teacher);
    const noShow = isNoShow(teacher);

    const passDate = (stageKey: FunnelStageKey): boolean => {
      if (!startDate && !endDate) return true;
      return inDateRange(eventDateFor(teacher, stageKey), startDate, endDate);
    };

    if (signed && passDate("sign")) {
      stageTotals.sign.unique_teachers += 1;
      stageTotals.sign.active_enrollments += Math.max(signedRows.length, 1);
      stageTotals.sign.training_rounds += Math.max(
        distinctRoundCount(signedRows, teacher.trainingRound),
        1
      );
    }
    if (hasArrived && passDate("enroll")) {
      stageTotals.enroll.unique_teachers += 1;
      stageTotals.enroll.active_enrollments += Math.max(arrivedRows.length, 1);
      stageTotals.enroll.training_rounds += Math.max(
        distinctRoundCount(arrivedRows, teacher.trainingRound),
        1
      );
    }
    if (outOfPool && passDate("pool_exit")) {
      stageTotals.pool_exit.unique_teachers += 1;
      stageTotals.pool_exit.active_enrollments += 1;
      stageTotals.pool_exit.training_rounds += 1;
    }
    if (onboarded && passDate("onboard")) {
      stageTotals.onboard.unique_teachers += 1;
      stageTotals.onboard.active_enrollments += 1;
      stageTotals.onboard.training_rounds += 1;
    }
    if (stable && passDate("stable")) {
      stageTotals.stable.unique_teachers += 1;
      stageTotals.stable.active_enrollments += 1;
      stageTotals.stable.training_rounds += 1;
    }
    if (withdrawn) {
      withdrawnByUnit.unique_teachers += 1;
      withdrawnByUnit.active_enrollments += Math.max(signedRows.length, 1);
      withdrawnByUnit.training_rounds += Math.max(
        distinctRoundCount(signedRows, teacher.trainingRound),
        1
      );
    }
    if (noShow) {
      noShowByUnit.unique_teachers += 1;
      noShowByUnit.active_enrollments += Math.max(
        signedRows.filter((row) => NO_SHOW_STATUSES.has(clean(row.status))).length,
        1
      );
      noShowByUnit.training_rounds += 1;
    }
  });

  const conversionDefinitions: Array<{
    key: string;
    label: string;
    from: FunnelStageKey;
    to: FunnelStageKey;
  }> = [
    { key: "sign_to_enroll", label: "签培→入培", from: "sign", to: "enroll" },
    { key: "enroll_to_pool_exit", label: "入培→出池", from: "enroll", to: "pool_exit" },
    { key: "pool_exit_to_onboard", label: "出池→入职", from: "pool_exit", to: "onboard" },
    { key: "onboard_to_stable", label: "入职→稳定", from: "onboard", to: "stable" },
    { key: "sign_to_pool_exit", label: "签培→出池", from: "sign", to: "pool_exit" },
    { key: "sign_to_onboard", label: "签培→入职", from: "sign", to: "onboard" },
    { key: "sign_to_stable", label: "签培→稳定", from: "sign", to: "stable" },
  ];
  const conversionAliases: Record<string, string> = {
    signToEnroll: "sign_to_enroll",
    enrollToPoolExit: "enroll_to_pool_exit",
    poolExitToOnboard: "pool_exit_to_onboard",
    onboardToStable: "onboard_to_stable",
    signToPoolExit: "sign_to_pool_exit",
    signToOnboard: "sign_to_onboard",
    signToStable: "sign_to_stable",
  };

  const counts = {} as Record<FunnelUnit, Record<FunnelStageKey | "withdrawn", number>>;
  const rates = {} as Record<FunnelUnit, Record<string, number | null>>;
  const byUnit = {} as Record<FunnelUnit, FunnelUnitBreakdown>;

  for (const unit of FUNNEL_UNITS) {
    const stageCounts = {} as Record<FunnelStageKey, number>;
    for (const key of FUNNEL_STAGE_KEYS) stageCounts[key] = stageTotals[key][unit];
    const unitRates: Record<string, number | null> = {};
    const unitConversions = conversionDefinitions.map((def) => {
      const numerator = stageCounts[def.to];
      const denominator = stageCounts[def.from];
      const rate = rateOf(numerator, denominator);
      unitRates[def.key] = rate;
      return { key: def.key, label: def.label, rate, numerator, denominator };
    });
    for (const [alias, key] of Object.entries(conversionAliases)) {
      unitRates[alias] = unitRates[key];
    }
    rates[unit] = unitRates;
    counts[unit] = { ...stageCounts, withdrawn: withdrawnByUnit[unit] };
    byUnit[unit] = {
      unit,
      unitLabel: FUNNEL_UNIT_LABELS[unit],
      stages: FUNNEL_STAGE_KEYS.map((key) => ({
        key,
        label: FUNNEL_STAGE_LABELS[key],
        count: stageCounts[key],
      })),
      stageCounts,
      conversions: unitConversions,
      rates: unitRates,
      withdrawn: withdrawnByUnit[unit],
    };
  }

  const selectedUnit = requestedUnit;
  const stages: FunnelStageCount[] = FUNNEL_STAGE_KEYS.map((key) => ({
    key,
    label: FUNNEL_STAGE_LABELS[key],
    count: stageTotals[key][selectedUnit],
    byUnit: {
      unique_teachers: stageTotals[key].unique_teachers,
      active_enrollments: stageTotals[key].active_enrollments,
      training_rounds: stageTotals[key].training_rounds,
    },
  }));
  const conversions: FunnelConversionMetric[] = conversionDefinitions.map((def) => {
    const byUnitRates = {} as Record<FunnelUnit, number | null>;
    for (const unit of FUNNEL_UNITS) {
      byUnitRates[unit] = rates[unit][def.key] ?? null;
    }
    const numerator = stageTotals[def.to][selectedUnit];
    const denominator = stageTotals[def.from][selectedUnit];
    return {
      key: def.key,
      label: def.label,
      rate: rateOf(numerator, denominator),
      numerator,
      denominator,
      byUnit: byUnitRates,
    };
  });

  const stageMap = Object.fromEntries(
    stages.map((stage) => [stage.key, stage])
  ) as Record<FunnelStageKey, FunnelStageCount>;

  return {
    asOf: today,
    unit: selectedUnit,
    unitLabel: FUNNEL_UNIT_LABELS[selectedUnit],
    stages,
    conversions,
    conversionRates: conversions,
    stageMap,
    stageCounts: { ...byUnit[selectedUnit].stageCounts },
    withdrawn: {
      key: "withdrawn",
      label: WITHDRAWN_STAGE,
      count: withdrawnByUnit[selectedUnit],
      byUnit: withdrawnByUnit,
    },
    withdrawnCount: withdrawnByUnit[selectedUnit],
    abandonedCount: withdrawnByUnit[selectedUnit],
    noShow: {
      count: noShowByUnit[selectedUnit],
      byUnit: noShowByUnit,
    },
    counts,
    rates,
    byUnit,
    selected: byUnit[selectedUnit],
  };
}
