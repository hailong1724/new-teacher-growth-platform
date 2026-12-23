import { reportedMonths } from "./month-report";
import { businessDate, hasStarted, isCalendarDate } from "./retention";
import { aggregateCapabilityScores, type CapabilityAggregateItem, type CapabilityObservationSample, type CanonicalCapabilityCode, isCanonicalCapabilityCode } from "./capability-taxonomy";
import { DEFAULT_RUBRIC_T1_REHEARSAL, DEFAULT_RUBRIC_T3_INSPECTION } from "./rubric-template";

export type QualityInspectionRecordLike = {
  id?: string;
  teacherId?: string;
  sessionId?: string;
  scorePct?: number | null;
  totalScore?: number | null;
  effectiveMaxScore?: number | null;
  classroomScore?: number | null;
  classroomMax?: number | null;
  serviceScore?: number | null;
  serviceMax?: number | null;
  rowStatus?: string | null;
  conclusion?: string | null;
  itemScoresJson?: string | null;
  gradeMode?: string | null;
  gradeBandsJson?: string | null;
  gradeBands?: ReadonlyArray<{ min: number; label?: string; publicTier?: number }> | null;
  templateBands?: ReadonlyArray<{ min: number; label?: string; publicTier?: number }> | null;
  session?: {
    inspectionDate?: string | null;
    scene?: string | null;
    templateVersion?: {
      gradeMode?: string | null;
      gradeBandsJson?: string | null;
      itemsJson?: string | null;
      alertThresholdPct?: number | null;
      family?: { scene?: string | null } | null;
    } | null;
  } | null;
  templateVersion?: {
    gradeMode?: string | null;
    gradeBandsJson?: string | null;
    itemsJson?: string | null;
    alertThresholdPct?: number | null;
    family?: { scene?: string | null } | null;
  } | null;
  [key: string]: unknown;
};

export type LeaderTeacher = {
  id?: string;
  project?: string;
  stage: string;
  onboardDate: string | null;
  churnRecord?: { leaveDate?: string | null } | null;
  probationReview?: {
    status?: string | null;
    supervisorDecision?: string | null;
    approvedAt?: string | null;
    reviewedAt?: string | null;
    [key: string]: unknown;
  } | null;
  qualityInspectionRecords?: ReadonlyArray<QualityInspectionRecordLike> | null;
  qualityInspections?: ReadonlyArray<QualityInspectionRecordLike> | null;
  qualityRecords?: ReadonlyArray<QualityInspectionRecordLike> | null;
  teachingMetrics?: Array<{
    period: string;
    classCount?: number | null;
    campusCount?: number | null;
    commuteCampuses?: string;
    longRenewalRate?: number | null;
    shortToLongRate?: number | null;
    trialConversionRate?: number | null;
    renewalRate?: number | null;
    refundRate?: number | null;
    attendanceRate?: number | null;
    trialCount?: number | null;
    trialBase?: number | null;
    renewalCount?: number | null;
    renewalBase?: number | null;
    refundCount?: number | null;
    refundBase?: number | null;
    attendanceCount?: number | null;
    attendanceBase?: number | null;
    [key: string]: unknown;
  }>;
};

export type ProjectTargetLike = {
  project: string;
  fiscalYear?: number;
  hiringTargetCount: number;
  currentStagePlanPct?: number | null;
  targetOnboardRate?: number | null;
  targetRetention90?: number | null;
  targetChurnRate?: number | null;
  yoyOnboardCount?: number | null;
  yoyRetention90?: number | null;
  yoyRenewalRate?: number | null;
  prevMonthRetention90?: number | null;
  prevPeriodLabel?: string | null;
  updatedBy?: string | null;
  updatedAt?: Date | string | null;
};

export type HiringProjectSummary = {
  project: string;
  fiscalYear: number;
  targetCount: number;
  /** Alias kept for callers that read the stored field name directly. */
  hiringTargetCount: number;
  actualOnboarded: number;
  actual: number;
  gap: number;
  gapCount: number;
  hiringGap: number;
  achieveRate: number | null;
  hiringAchieveRate: number | null;
  planPct: number | null;
  currentStagePlanPct: number | null;
  yoyOnboardCount: number | null;
  yoyRetention90: number | null;
  yoyRenewalRate: number | null;
  prevMonthRetention90: number | null;
  prevPeriodLabel: string;
  targetOnboardRate: number | null;
  targetRetention90: number | null;
  targetChurnRate: number | null;
  updatedBy: string;
  updatedAt: Date | string | null;
};

export type HiringTargetSummary = {
  fiscalYear: number;
  project: string | null;
  projects: HiringProjectSummary[];
  totalTarget: number;
  targetCount: number;
  hiringTargetTotal: number;
  totalActualOnboarded: number;
  actualOnboarded: number;
  totalGap: number;
  gap: number;
  totalHiringGap: number;
  hiringGapCount: number;
  achieveRate: number | null;
  hiringAchieveRate: number | null;
};

export type TeachingOpsSummary = {
  avgClassCount: number | null;
  classCountSample: number;
  multiCampusCount: number;
  multiCampusSample: number;
  multiCampusRate: number | null;
  avgLongRenewalRate: number | null;
  longRenewalSample: number;
  avgShortToLongRate: number | null;
  shortToLongSample: number;
};

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function average(values: number[]): number | null {
  return values.length ? round1(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}

function isStarted(teacher: LeaderTeacher, today: string): teacher is LeaderTeacher & { onboardDate: string } {
  return hasStarted(
    {
      stage: teacher.stage,
      onboardDate: typeof teacher.onboardDate === "string" ? teacher.onboardDate : null,
      churnRecord: teacher.churnRecord
        ? { leaveDate: typeof teacher.churnRecord.leaveDate === "string" ? teacher.churnRecord.leaveDate : "" }
        : null,
    },
    today
  );
}

/** 百分点差值：current - base，保留 1 位小数；任一侧缺失返回 null。 */
export function percentagePointDelta(
  current: number | null | undefined,
  base: number | null | undefined
): number | null {
  const currentValue = finiteNumber(current);
  const baseValue = finiteNumber(base);
  if (currentValue === null || baseValue === null) return null;
  return round1(currentValue - baseValue);
}

/**
 * 年度项目招聘目标汇总。
 * - 实际入职只统计已入职、入职年份等于 fiscalYear、且属于目标项目的教师。
 * - 总缺口是各项目正缺口之和，超招项目不能抵消其他项目缺口。
 * - 0 目标时达成率返回 null（界面展示 —），不写成 0%。
 */
export function summarizeHiringTargets(
  teachers: LeaderTeacher[],
  targets: ProjectTargetLike[],
  fiscalYear: number,
  today: string,
  project?: string
): HiringTargetSummary {
  const year = String(fiscalYear);
  const teacherRows = Array.isArray(teachers) ? teachers : [];
  const requestedProject = project ?? null;
  const targetRows = (Array.isArray(targets) ? targets : []).filter(
    (target) =>
      target &&
      typeof target.project === "string" &&
      target.project.trim() !== "" &&
      (!requestedProject || target.project === requestedProject)
  );

  const seen = new Set<string>();
  const onboarded = teacherRows.filter((teacher) => {
    if (!isStarted(teacher, today)) return false;
    if (!isCalendarDate(teacher.onboardDate) || !teacher.onboardDate.startsWith(year)) return false;
    return typeof teacher.project === "string" && teacher.project.length > 0;
  });

  const projects: HiringProjectSummary[] = [];
  for (const target of targetRows) {
    const projectName = target.project.trim();
    if (seen.has(projectName)) continue;
    seen.add(projectName);
    const targetCount = Math.max(0, Math.trunc(finiteNumber(target.hiringTargetCount) ?? 0));
    const actualOnboarded = onboarded.filter((teacher) => teacher.project === projectName).length;
    const gap = Math.max(targetCount - actualOnboarded, 0);
    const achieveRate = targetCount > 0 ? round1((actualOnboarded / targetCount) * 100) : null;
    projects.push({
      project: projectName,
      fiscalYear,
      targetCount,
      hiringTargetCount: targetCount,
      actualOnboarded,
      actual: actualOnboarded,
      gap,
      gapCount: gap,
      hiringGap: gap,
      achieveRate,
      hiringAchieveRate: achieveRate,
      planPct: finiteNumber(target.currentStagePlanPct),
      currentStagePlanPct: finiteNumber(target.currentStagePlanPct),
      yoyOnboardCount: finiteNumber(target.yoyOnboardCount),
      yoyRetention90: finiteNumber(target.yoyRetention90),
      yoyRenewalRate: finiteNumber(target.yoyRenewalRate),
      prevMonthRetention90: finiteNumber(target.prevMonthRetention90),
      prevPeriodLabel: typeof target.prevPeriodLabel === "string" ? target.prevPeriodLabel : "",
      targetOnboardRate: finiteNumber(target.targetOnboardRate),
      targetRetention90: finiteNumber(target.targetRetention90),
      targetChurnRate: finiteNumber(target.targetChurnRate),
      updatedBy: typeof target.updatedBy === "string" ? target.updatedBy : "",
      updatedAt: target.updatedAt ?? null,
    });
  }

  const totalTarget = projects.reduce((sum, row) => sum + row.targetCount, 0);
  const totalActualOnboarded = projects.reduce((sum, row) => sum + row.actualOnboarded, 0);
  const totalGap = projects.reduce((sum, row) => sum + row.gap, 0);
  const achieveRate = totalTarget > 0 ? round1((totalActualOnboarded / totalTarget) * 100) : null;

  return {
    fiscalYear,
    project: requestedProject,
    projects,
    totalTarget,
    targetCount: totalTarget,
    hiringTargetTotal: totalTarget,
    totalActualOnboarded,
    actualOnboarded: totalActualOnboarded,
    totalGap,
    gap: totalGap,
    totalHiringGap: totalGap,
    hiringGapCount: totalGap,
    achieveRate,
    hiringAchieveRate: achieveRate,
  };
}

/**
 * 教学安排与续班运营汇总。
 * 每位已入职教师只取最新一条有效月报；真实 0 计入，缺失不计入。
 */
export function summarizeTeachingOps(teachers: LeaderTeacher[], today: string): TeachingOpsSummary {
  const classCounts: number[] = [];
  const longRenewals: number[] = [];
  const shortToLongs: number[] = [];
  let multiCampusCount = 0;
  let multiCampusSample = 0;

  for (const teacher of Array.isArray(teachers) ? teachers : []) {
    if (!isStarted(teacher, today)) continue;
    const reports = reportedMonths(Array.isArray(teacher.teachingMetrics) ? teacher.teachingMetrics : [], today);
    if (!reports.length) continue;
    const latest = reports.reduce((best, row) => (row.period > best.period ? row : best));
    const classCount = finiteNumber(latest.classCount);
    if (classCount !== null) classCounts.push(classCount);
    const campusCount = finiteNumber(latest.campusCount);
    if (campusCount !== null) {
      multiCampusSample += 1;
      if (campusCount >= 2) multiCampusCount += 1;
    }
    const longRenewal = finiteNumber(latest.longRenewalRate);
    if (longRenewal !== null) longRenewals.push(longRenewal);
    const shortToLong = finiteNumber(latest.shortToLongRate);
    if (shortToLong !== null) shortToLongs.push(shortToLong);
  }

  return {
    avgClassCount: average(classCounts),
    classCountSample: classCounts.length,
    multiCampusCount,
    multiCampusSample,
    multiCampusRate:
      multiCampusSample > 0 ? round1((multiCampusCount / multiCampusSample) * 100) : null,
    avgLongRenewalRate: average(longRenewals),
    longRenewalSample: longRenewals.length,
    avgShortToLongRate: average(shortToLongs),
    shortToLongSample: shortToLongs.length,
  };
}

export interface SplitRateMetric {
  key: string;
  label: string;
  /** 加权口径：分子总和 / 分母总和（百分比，0–100）。 */
  weightedRate: number | null;
  /** 教师平均口径：每位教师独立算率后再取平均（百分比，0–100）。 */
  teacherAverageRate: number | null;
  /** 该指标独立有效样本分母（有效教师数）。 */
  sampleSize: number;
  teacherSampleSize: number;
  weightedNumerator: number | null;
  weightedDenominator: number | null;
  unit: "%";
}

export interface MetricRatesSplitSummary {
  metrics: Record<string, SplitRateMetric>;
  longRenewalRate: SplitRateMetric;
  shortToLongRate: SplitRateMetric;
  trialConversionRate: SplitRateMetric;
  renewalRate: SplitRateMetric;
  refundRate: SplitRateMetric;
  attendanceRate: SplitRateMetric;
  multiCampusRate: SplitRateMetric;
}

type RateMetricDef = {
  key: string;
  label: string;
  countFields: readonly string[];
  baseFields: readonly string[];
  rateFields: readonly string[];
};

const RATE_METRIC_DEFS: readonly RateMetricDef[] = [
  {
    key: "trialConversionRate",
    label: "体验课转化率",
    countFields: ["trialCount"],
    baseFields: ["trialBase"],
    rateFields: ["trialConversionRate"],
  },
  {
    key: "renewalRate",
    label: "续班率",
    countFields: ["renewalCount"],
    baseFields: ["renewalBase"],
    rateFields: ["renewalRate"],
  },
  {
    key: "refundRate",
    label: "退班率",
    countFields: ["refundCount"],
    baseFields: ["refundBase"],
    rateFields: ["refundRate"],
  },
  {
    key: "attendanceRate",
    label: "出勤率",
    countFields: ["attendanceCount"],
    baseFields: ["attendanceBase"],
    rateFields: ["attendanceRate"],
  },
  {
    key: "longRenewalRate",
    label: "长续班率",
    countFields: ["longRenewalCount", "longRenewalHit"],
    baseFields: ["longRenewalBase", "longRenewalTotal", "longRenewalSampleBase"],
    rateFields: ["longRenewalRate"],
  },
  {
    key: "shortToLongRate",
    label: "短续长转化率",
    countFields: ["shortToLongCount", "shortToLongHit"],
    baseFields: ["shortToLongBase", "shortToLongTotal", "shortToLongSampleBase"],
    rateFields: ["shortToLongRate"],
  },
] as const;

function firstFinite(row: Record<string, unknown>, fields: readonly string[]): number | null {
  for (const field of fields) {
    const value = finiteNumber(row[field]);
    if (value !== null) return value;
  }
  return null;
}

function latestReportFor(
  teacher: LeaderTeacher,
  today: string
): Record<string, unknown> | null {
  const reports = reportedMonths(
    Array.isArray(teacher.teachingMetrics) ? teacher.teachingMetrics : [],
    today
  );
  if (!reports.length) return null;
  return reports.reduce((best, row) => (row.period > best.period ? row : best)) as unknown as Record<string, unknown>;
}

function buildSplitMetric(
  key: string,
  label: string,
  teacherRates: number[],
  weightedFractionSum: number,
  weightedDenominator: number,
  hasExplicitCounts: boolean
): SplitRateMetric {
  const weightedRate =
    weightedDenominator > 0
      ? round1((weightedFractionSum / weightedDenominator) * 100)
      : null;
  return {
    key,
    label,
    weightedRate: hasExplicitCounts || weightedDenominator > 0 ? weightedRate : null,
    teacherAverageRate: average(teacherRates),
    sampleSize: teacherRates.length,
    teacherSampleSize: teacherRates.length,
    weightedNumerator:
      weightedDenominator > 0 ? Number(weightedFractionSum.toFixed(4)) : null,
    weightedDenominator: weightedDenominator > 0 ? weightedDenominator : null,
    unit: "%",
  };
}

/**
 * 严格分离「加权口径」与「教师平均口径」：
 * - weightedRate = 分子总和 / 分母总和（对有 count/base 的指标）或按率权重汇总；
 * - teacherAverageRate = 每位教师独立算率后再平均；
 * - 每个指标返回独立有效样本分母 sampleSize，缺失月份与无机会（base=0）不参与。
 */
export function summarizeMetricRatesSplit(
  teachers: LeaderTeacher[],
  today: string = businessDate()
): MetricRatesSplitSummary {
  const rows = (Array.isArray(teachers) ? teachers : []).filter((teacher) =>
    isStarted(teacher, today)
  );

  const metricTeacherRates = new Map<string, number[]>();
  const metricWeightedFraction = new Map<string, number>();
  const metricWeightedDenominator = new Map<string, number>();
  const metricHasExplicit = new Map<string, boolean>();
  for (const def of RATE_METRIC_DEFS) {
    metricTeacherRates.set(def.key, []);
    metricWeightedFraction.set(def.key, 0);
    metricWeightedDenominator.set(def.key, 0);
    metricHasExplicit.set(def.key, false);
  }
  const multiCampusRates: number[] = [];
  let multiCampusNum = 0;
  let multiCampusDen = 0;

  for (const teacher of rows) {
    const latest = latestReportFor(teacher, today);
    if (!latest) continue;

    for (const def of RATE_METRIC_DEFS) {
      const count = firstFinite(latest, def.countFields);
      const base = firstFinite(latest, def.baseFields);
      const explicitRate = firstFinite(latest, def.rateFields);

      if (base !== null && base > 0 && count !== null) {
        const clampedCount = Math.max(0, Math.min(base, count));
        metricWeightedFraction.set(
          def.key,
          metricWeightedFraction.get(def.key)! + clampedCount
        );
        metricWeightedDenominator.set(def.key, metricWeightedDenominator.get(def.key)! + base);
        metricHasExplicit.set(def.key, true);
        const teacherRate =
          explicitRate !== null
            ? Math.max(0, Math.min(100, explicitRate))
            : round1((clampedCount / base) * 100);
        metricTeacherRates.get(def.key)!.push(teacherRate);
      } else if (base !== null && base === 0) {
        // 无机会样本，不参与分母与均值。
        continue;
      } else if (explicitRate !== null) {
        const clamped = Math.max(0, Math.min(100, explicitRate));
        metricTeacherRates.get(def.key)!.push(clamped);
        metricWeightedFraction.set(def.key, metricWeightedFraction.get(def.key)! + clamped / 100);
        metricWeightedDenominator.set(def.key, metricWeightedDenominator.get(def.key)! + 1);
      }
    }

    const campusCount = finiteNumber(latest.campusCount);
    if (campusCount !== null) {
      multiCampusDen += 1;
      const isMulti = campusCount >= 2;
      if (isMulti) multiCampusNum += 1;
      multiCampusRates.push(isMulti ? 100 : 0);
    }
  }

  const metrics: Record<string, SplitRateMetric> = {};
  for (const def of RATE_METRIC_DEFS) {
    metrics[def.key] = buildSplitMetric(
      def.key,
      def.label,
      metricTeacherRates.get(def.key)!,
      metricWeightedFraction.get(def.key)!,
      metricWeightedDenominator.get(def.key)!,
      metricHasExplicit.get(def.key)!
    );
  }
  metrics.multiCampusRate = buildSplitMetric(
    "multiCampusRate",
    "跑校区占比",
    multiCampusRates,
    multiCampusNum,
    multiCampusDen,
    true
  );

  return {
    metrics,
    longRenewalRate: metrics.longRenewalRate,
    shortToLongRate: metrics.shortToLongRate,
    trialConversionRate: metrics.trialConversionRate,
    renewalRate: metrics.renewalRate,
    refundRate: metrics.refundRate,
    attendanceRate: metrics.attendanceRate,
    multiCampusRate: metrics.multiCampusRate,
  };
}

export interface QualityDimensionStandard {
  code: string;
  label: string;
  group: "classroom" | "home_school";
  groupLabel: string;
  avgPct: number | null;
  sampleCount: number;
  metStandard: boolean | null;
  statusLabel: "达标" | "待提升" | "暂无记录";
}

export interface QualityGroupSummary {
  key: "classroom" | "home_school";
  label: string;
  dimensionCount: number;
  evaluatedDimensionCount: number;
  metCount: number;
  metRate: number | null;
  avgPct: number | null;
}

export interface QualityInspectionStandardSummary {
  recordCount: number;
  sampleSize: number;
  teacherCount: number;
  averageScorePct: number | null;
  passThresholdPct: number;
  passCount: number;
  passRate: number | null;
  excellentCount: number;
  excellentRate: number | null;
  attentionCount: number;
  attentionRate: number | null;
  bands: Array<{ label: string; count: number }>;
  dimensions: QualityDimensionStandard[];
  groupSummary: QualityGroupSummary[];
}

export interface RenewalPerformanceSummary {
  longRenewalRate: number | null;
  shortToLongRate: number | null;
  weightedLongRenewalRate: number | null;
  weightedShortToLongRate: number | null;
  teacherAverageLongRenewalRate: number | null;
  teacherAverageShortToLongRate: number | null;
  longRenewalSample: number;
  shortToLongSample: number;
  rates: MetricRatesSplitSummary;
}

export interface QualityAndRenewalSummary {
  quality: QualityInspectionStandardSummary;
  renewal: RenewalPerformanceSummary;
  qualityInspection: QualityInspectionStandardSummary;
  renewalPerformance: RenewalPerformanceSummary;
  longRenewalRate: number | null;
  shortToLongRate: number | null;
}

type ParsedBand = { min: number; label: string };

function parseBands(raw: unknown): ParsedBand[] {
  if (!Array.isArray(raw)) return [];
  const out: ParsedBand[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const min = Number(obj.min);
    const label = typeof obj.label === "string" ? obj.label.trim() : "";
    if (Number.isFinite(min) && label) out.push({ min, label });
  }
  return out.sort((a, b) => b.min - a.min);
}

function parseBandsJson(raw: unknown): ParsedBand[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    return parseBands(JSON.parse(raw));
  } catch {
    return [];
  }
}

function resolveRecordTemplate(
  record: QualityInspectionRecordLike
): {
  gradeMode: "pct" | "absolute_total";
  bands: ParsedBand[];
  itemsJson: string | null;
  scene: string;
} {
  const template =
    record.templateVersion ?? record.session?.templateVersion ?? null;
  const rawBands =
    record.templateBands ??
    record.gradeBands ??
    (record.gradeBandsJson ? parseBandsJson(record.gradeBandsJson) : null) ??
    (template?.gradeBandsJson ? parseBandsJson(template.gradeBandsJson) : null);
  const bands = parseBands(rawBands);
  const fallbackBands = parseBands(DEFAULT_RUBRIC_T3_INSPECTION.gradeBands);
  const gradeMode =
    (record.gradeMode ?? template?.gradeMode) === "absolute_total"
      ? "absolute_total"
      : "pct";
  return {
    gradeMode,
    bands: bands.length ? bands : fallbackBands,
    itemsJson: template?.itemsJson ?? null,
    scene:
      record.session?.scene ??
      template?.family?.scene ??
      (record.session?.scene === "parent_meeting" ? "parent_meeting" : "inspection"),
  };
}

function isPassingBandLabel(label: string): boolean {
  if (/不通过|未通过|暂未通过|不合格|待提升|关注|预警/.test(label)) return false;
  return /优秀|良好|合格|达标|通过/.test(label);
}

function resolvePassThreshold(bands: readonly ParsedBand[]): number {
  const passing = bands.filter((band) => isPassingBandLabel(band.label));
  if (passing.length) {
    return Math.min(...passing.map((band) => band.min));
  }
  return 60;
}

function resolveExcellentThreshold(bands: readonly ParsedBand[]): number {
  const excellent = bands.find((band) => /优秀/.test(band.label));
  if (excellent) return excellent.min;
  const pass = resolvePassThreshold(bands);
  return Math.min(100, pass + 10);
}

function normalizeQualityScorePct(record: QualityInspectionRecordLike): number | null {
  const explicit = finiteNumber(record.scorePct);
  if (explicit !== null) return Math.max(0, Math.min(100, explicit));
  const total = finiteNumber(record.totalScore);
  const effectiveMax = finiteNumber(record.effectiveMaxScore);
  if (total !== null && effectiveMax !== null && effectiveMax > 0) {
    return Math.max(0, Math.min(100, round1((total / effectiveMax) * 100)));
  }
  const classroom = finiteNumber(record.classroomScore);
  const classroomMax = finiteNumber(record.classroomMax);
  const service = finiteNumber(record.serviceScore);
  const serviceMax = finiteNumber(record.serviceMax);
  const scoreSum = (classroom ?? 0) + (service ?? 0);
  const maxSum = (classroomMax ?? 0) + (serviceMax ?? 0);
  if ((classroom !== null || service !== null) && maxSum > 0) {
    return Math.max(0, Math.min(100, round1((scoreSum / maxSum) * 100)));
  }
  return null;
}

function parseItemScores(raw: unknown): Record<string, number> {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

type RubricItemLike = {
  key: string;
  max: number;
  isBonus?: boolean;
  capabilityCodes: string[];
};

function parseItems(raw: string | null | undefined): RubricItemLike[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const obj = item as Record<string, unknown>;
      const key = typeof obj.key === "string" ? obj.key : "";
      const max = Number(obj.max);
      const codes = Array.isArray(obj.capabilityCodes)
        ? obj.capabilityCodes.filter((c): c is string => typeof c === "string")
        : [];
      if (!key || !Number.isFinite(max) || max <= 0) return [];
      return [{ key, max, isBonus: Boolean(obj.isBonus), capabilityCodes: codes }];
    });
  } catch {
    return [];
  }
}

function capabilitySamplesFromQualityRecord(
  record: QualityInspectionRecordLike,
  itemsJson: string | null
): CapabilityObservationSample[] {
  const itemScores = parseItemScores(record.itemScoresJson);
  if (!Object.keys(itemScores).length) return [];
  let items = parseItems(itemsJson);
  if (!items.length) {
    items = DEFAULT_RUBRIC_T3_INSPECTION.items
      .map((item) => ({
        key: item.key,
        max: item.max,
        isBonus: item.isBonus,
        capabilityCodes: [...item.capabilityCodes],
      }))
      .filter((item) => item.capabilityCodes.length > 0);
    if (!items.some((item) => Object.hasOwn(itemScores, item.key))) {
      items = DEFAULT_RUBRIC_T1_REHEARSAL.items
        .map((item) => ({
          key: item.key,
          max: item.max,
          isBonus: item.isBonus,
          capabilityCodes: [...item.capabilityCodes],
        }))
        .filter((item) => item.capabilityCodes.length > 0);
    }
  }
  const samples: CapabilityObservationSample[] = [];
  for (const item of items) {
    const score = itemScores[item.key];
    if (typeof score !== "number" || !Number.isFinite(score)) continue;
    const codes = item.capabilityCodes.filter(isCanonicalCapabilityCode) as CanonicalCapabilityCode[];
    if (!codes.length) continue;
    samples.push({
      capabilityCodes: codes,
      scorePct: round1(Math.max(0, Math.min(100, (score / item.max) * 100))),
      date: record.session?.inspectionDate ?? undefined,
      weight: item.isBonus ? 0.5 : 1,
    });
  }
  return samples;
}

function qualityRecordsFor(teacher: LeaderTeacher): QualityInspectionRecordLike[] {
  const source =
    teacher.qualityInspectionRecords ??
    teacher.qualityInspections ??
    teacher.qualityRecords ??
    [];
  return Array.isArray(source) ? [...source] : [];
}

/**
 * 并列返回「10 维课堂/家校评估达标统计」与「续班表现」，两者独立展示、不混为一谈。
 */
export function summarizeQualityAndRenewal(
  teachers: LeaderTeacher[],
  today: string = businessDate()
): QualityAndRenewalSummary {
  const rows = Array.isArray(teachers) ? teachers : [];
  const records: Array<{
    teacher: LeaderTeacher;
    record: QualityInspectionRecordLike;
    scorePct: number;
    bands: ParsedBand[];
    gradeMode: "pct" | "absolute_total";
    totalScore: number | null;
    passThresholdPct: number;
    excellentThresholdPct: number;
    bandLabel: string;
    samples: CapabilityObservationSample[];
  }> = [];

  for (const teacher of rows) {
    for (const record of qualityRecordsFor(teacher)) {
      if (!record || typeof record !== "object") continue;
      const status = typeof record.rowStatus === "string" ? record.rowStatus.trim() : "";
      if (status === "absent") continue;
      const scorePct = normalizeQualityScorePct(record);
      if (scorePct === null) continue;
      const template = resolveRecordTemplate(record);
      const passThresholdPct = resolvePassThreshold(template.bands);
      const excellentThresholdPct = resolveExcellentThreshold(template.bands);
      const metric =
        template.gradeMode === "absolute_total" && finiteNumber(record.totalScore) !== null
          ? finiteNumber(record.totalScore)!
          : scorePct;
      const band =
        template.bands.find((b) => metric >= b.min) ??
        template.bands[template.bands.length - 1] ??
        { min: 0, label: "未分档" };
      records.push({
        teacher,
        record,
        scorePct,
        bands: template.bands,
        gradeMode: template.gradeMode,
        totalScore: finiteNumber(record.totalScore),
        passThresholdPct,
        excellentThresholdPct,
        bandLabel: band.label,
        samples: capabilitySamplesFromQualityRecord(record, template.itemsJson),
      });
    }
  }

  const sampleSize = records.length;
  const passThresholdPct = records.length
    ? Math.min(...records.map((r) => r.passThresholdPct))
    : resolvePassThreshold(parseBands(DEFAULT_RUBRIC_T3_INSPECTION.gradeBands));
  const passCount = records.filter(
    (r) => r.scorePct >= r.passThresholdPct || isPassingBandLabel(r.bandLabel)
  ).length;
  const excellentCount = records.filter(
    (r) => r.scorePct >= r.excellentThresholdPct || /优秀/.test(r.bandLabel)
  ).length;
  const attentionCount = records.filter(
    (r) => r.scorePct < r.passThresholdPct || !isPassingBandLabel(r.bandLabel)
  ).length;
  const teacherCount = new Set(
    records.map((r) => cleanId(r.record.teacherId) || cleanId(r.teacher.id))
  ).size;
  const averageScorePct = records.length
    ? round1(records.reduce((sum, r) => sum + r.scorePct, 0) / records.length)
    : null;

  const bandMap = new Map<string, number>();
  for (const r of records) {
    bandMap.set(r.bandLabel, (bandMap.get(r.bandLabel) ?? 0) + 1);
  }
  const bands = Array.from(bandMap.entries()).map(([label, count]) => ({ label, count }));

  const allSamples = records.flatMap((r) => r.samples);
  const aggregated = aggregateCapabilityScores(allSamples);
  const dimensions: QualityDimensionStandard[] = aggregated.map((item) => {
    const metStandard =
      item.avgPct === null
        ? null
        : item.avgPct >= passThresholdPct;
    return {
      code: item.code,
      label: item.label,
      group: item.group,
      groupLabel: item.groupLabel,
      avgPct: item.avgPct,
      sampleCount: item.sampleCount,
      metStandard,
      statusLabel:
        metStandard === null ? "暂无记录" : metStandard ? "达标" : "待提升",
    };
  });

  const buildGroup = (
    key: "classroom" | "home_school",
    label: string
  ): QualityGroupSummary => {
    const dims = dimensions.filter((d) => d.group === key);
    const evaluated = dims.filter((d) => d.avgPct !== null);
    const met = evaluated.filter((d) => d.metStandard === true);
    const avgPct = evaluated.length
      ? round1(
          evaluated.reduce((sum, d) => sum + (d.avgPct ?? 0), 0) / evaluated.length
        )
      : null;
    return {
      key,
      label,
      dimensionCount: dims.length,
      evaluatedDimensionCount: evaluated.length,
      metCount: met.length,
      metRate: evaluated.length ? round1((met.length / evaluated.length) * 100) : null,
      avgPct,
    };
  };
  const groupSummary = [
    buildGroup("classroom", "优质课堂（7 维）"),
    buildGroup("home_school", "家校沟通（3 维）"),
  ];

  const quality: QualityInspectionStandardSummary = {
    recordCount: records.length,
    sampleSize,
    teacherCount,
    averageScorePct,
    passThresholdPct,
    passCount,
    passRate: sampleSize > 0 ? round1((passCount / sampleSize) * 100) : null,
    excellentCount,
    excellentRate: sampleSize > 0 ? round1((excellentCount / sampleSize) * 100) : null,
    attentionCount,
    attentionRate: sampleSize > 0 ? round1((attentionCount / sampleSize) * 100) : null,
    bands,
    dimensions,
    groupSummary,
  };

  const split = summarizeMetricRatesSplit(rows, today);
  const renewal: RenewalPerformanceSummary = {
    longRenewalRate:
      split.longRenewalRate.weightedRate ?? split.longRenewalRate.teacherAverageRate,
    shortToLongRate:
      split.shortToLongRate.weightedRate ?? split.shortToLongRate.teacherAverageRate,
    weightedLongRenewalRate: split.longRenewalRate.weightedRate,
    weightedShortToLongRate: split.shortToLongRate.weightedRate,
    teacherAverageLongRenewalRate: split.longRenewalRate.teacherAverageRate,
    teacherAverageShortToLongRate: split.shortToLongRate.teacherAverageRate,
    longRenewalSample: split.longRenewalRate.sampleSize,
    shortToLongSample: split.shortToLongRate.sampleSize,
    rates: split,
  };

  return {
    quality,
    renewal,
    qualityInspection: quality,
    renewalPerformance: renewal,
    longRenewalRate: renewal.longRenewalRate,
    shortToLongRate: renewal.shortToLongRate,
  };
}

function cleanId(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
