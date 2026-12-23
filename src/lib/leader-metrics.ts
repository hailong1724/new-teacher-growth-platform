import { reportedMonths } from "./month-report";
import { hasStarted, isCalendarDate } from "./retention";

export type LeaderTeacher = {
  project?: string;
  stage: string;
  onboardDate: string | null;
  churnRecord?: { leaveDate?: string | null } | null;
  teachingMetrics?: Array<{
    period: string;
    classCount?: number | null;
    campusCount?: number | null;
    commuteCampuses?: string;
    longRenewalRate?: number | null;
    shortToLongRate?: number | null;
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
