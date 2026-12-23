import { COHORT_SCOPES, type CohortScopeKey } from "./analytics-engine";
import { businessDate, isCalendarDate } from "./retention";

/**
 * 统一分析人群与隐私阈值：
 * 目标组人数 ≥ 5 且对照补集人数（total - group）≥ 5 时才允许输出比率/差值。
 */
export const MIN_GROUP_SIZE = 5;

export function checkDualSideSample(groupCount: number, totalCount: number): boolean {
  if (!Number.isFinite(groupCount) || !Number.isFinite(totalCount)) return false;
  const group = Math.trunc(groupCount);
  const total = Math.trunc(totalCount);
  if (group < 0 || total < 0 || group > total) return false;
  return group >= MIN_GROUP_SIZE && total - group >= MIN_GROUP_SIZE;
}

/**
 * 对实际指标分子/分母应用双边样本保护；任一侧不足 5 人时隐藏比率。
 */
export function dualSideRate(
  numerator: number,
  denominator: number,
  rate: number | null
): number | null {
  if (rate === null || !Number.isFinite(rate)) return null;
  return checkDualSideSample(numerator, denominator) ? rate : null;
}

/** 均值类指标至少需要 5 个有效样本才展示。 */
export function dualSideAverage(sampleSize: number, value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Number.isFinite(sampleSize) && Math.trunc(sampleSize) >= MIN_GROUP_SIZE ? value : null;
}

export type SafeDimensionKey =
  | "project"
  | "education"
  | "schoolTag"
  | "channel"
  | "onboardQuarter";

export interface SafeAnalyticsDimensionDef {
  key: SafeDimensionKey;
  label: string;
  extract: (teacher: AnalyticsPopulationTeacher) => string;
}

export interface AnalyticsPopulationTeacher {
  id?: string;
  project?: string | null;
  cohortId?: string | null;
  stage?: string | null;
  onboardDate?: string | null;
  createdAt?: Date | string | null;
  education?: string | null;
  schoolTag?: string | null;
  channel?: string | null;
  enrollments?: ReadonlyArray<{
    cohortId?: string | null;
    actualArrivalDate?: string | null;
    createdAt?: Date | string | null;
    [key: string]: unknown;
  }> | null;
  churnRecord?: { leaveDate?: string | null; [key: string]: unknown } | null;
  [key: string]: unknown;
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function dateOnly(value: unknown): string | null {
  if (typeof value === "string") {
    const text = value.trim().slice(0, 10);
    if (isCalendarDate(text)) return text;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : businessDate(parsed);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return businessDate(value);
  }
  return null;
}

export function resolveOnboardQuarter(teacher: AnalyticsPopulationTeacher): string {
  const date = dateOnly(teacher.onboardDate);
  if (!date) return "未入职";
  const month = Number(date.slice(5, 7));
  const quarter = Math.floor((month - 1) / 3) + 1;
  return `${date.slice(0, 4)} Q${quarter}`;
}

/**
 * 安全维度白名单仅限 5 类有限枚举：项目、学历、学校标签、招聘渠道、入职季度。
 * 自由文本、评语、GPI 细项与任何可反查个人身份的字段都不在允许范围内。
 */
export const SAFE_ANALYTICS_DIMENSIONS: readonly SafeAnalyticsDimensionDef[] = [
  {
    key: "project",
    label: "项目",
    extract: (t) => clean(t.project) || "未分配",
  },
  {
    key: "education",
    label: "学历",
    extract: (t) => clean(t.education) || "待补录",
  },
  {
    key: "schoolTag",
    label: "学校标签",
    extract: (t) => clean(t.schoolTag) || "待补录",
  },
  {
    key: "channel",
    label: "招聘渠道",
    extract: (t) => clean(t.channel) || "未注明",
  },
  {
    key: "onboardQuarter",
    label: "入职季度",
    extract: resolveOnboardQuarter,
  },
] as const;

export const SAFE_DIMENSION_WHITELIST: readonly SafeDimensionKey[] =
  SAFE_ANALYTICS_DIMENSIONS.map((d) => d.key);

export const SAFE_DIMENSION_LABELS: Record<SafeDimensionKey, string> = Object.fromEntries(
  SAFE_ANALYTICS_DIMENSIONS.map((d) => [d.key, d.label])
) as Record<SafeDimensionKey, string>;

const DIMENSION_ALIASES: Record<string, SafeDimensionKey> = {
  project: "project",
  education: "education",
  schoolTag: "schoolTag",
  school_tag: "schoolTag",
  channel: "channel",
  onboardQuarter: "onboardQuarter",
  onboard_quarter: "onboardQuarter",
};

export function isSafeAnalyticsDimension(key: unknown): key is SafeDimensionKey {
  return typeof key === "string" && Object.hasOwn(DIMENSION_ALIASES, key);
}

export function resolveSafeDimension(key: unknown): SafeAnalyticsDimensionDef | null {
  if (typeof key !== "string") return null;
  const canonical = DIMENSION_ALIASES[key];
  if (!canonical) return null;
  return SAFE_ANALYTICS_DIMENSIONS.find((d) => d.key === canonical) ?? null;
}

export function extractSafeDimension(
  teacher: AnalyticsPopulationTeacher,
  key: string
): string | null {
  const dim = resolveSafeDimension(key);
  if (!dim) return null;
  const value = dim.extract(teacher);
  return value || null;
}

export type AnalyticsScopeKey = CohortScopeKey;

export interface AnalyticsPopulationFilters {
  project?: string | null;
  cohortId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  scope?: string | null;
  today?: string | null;
}

export interface NormalizedAnalyticsPopulationFilters {
  project: string | null;
  cohortId: string | null;
  startDate: string | null;
  endDate: string | null;
  scope: AnalyticsScopeKey | null;
}

export type AnalyticsPopulationResult<T> = T[] & {
  teachers: T[];
  population: T[];
  totalCount: number;
  count: number;
  excluded: T[];
  scope: AnalyticsScopeKey | null;
  filters: NormalizedAnalyticsPopulationFilters;
};

function normalizeOptionFilter(value: unknown): string | null {
  const text = clean(value);
  if (!text || text === "全部" || text.toLowerCase() === "all") return null;
  return text;
}

function normalizeScope(value: unknown): AnalyticsScopeKey | null {
  if (value === "all_onboarded" || value === "closed_only" || value === "full_lifecycle") {
    return value;
  }
  return null;
}

/**
 * 统一解析分析人群：所有分析 / AI 洞察 / 成长助手共用同一套 project / cohortId / 日期 / scope 规则，
 * 避免不同接口各自过滤导致同一问题出现不同分母。
 */
export function resolveAnalyticsPopulation<T extends AnalyticsPopulationTeacher>(
  teachers: readonly T[],
  filters: AnalyticsPopulationFilters = {}
): AnalyticsPopulationResult<T> {
  const normalized: NormalizedAnalyticsPopulationFilters = {
    project: normalizeOptionFilter(filters.project),
    cohortId: normalizeOptionFilter(filters.cohortId),
    startDate: isCalendarDate(filters.startDate) ? filters.startDate : null,
    endDate: isCalendarDate(filters.endDate) ? filters.endDate : null,
    scope: normalizeScope(filters.scope),
  };
  const scopeMeta = normalized.scope ? COHORT_SCOPES[normalized.scope] : null;
  const rows = Array.isArray(teachers) ? teachers : [];
  const filtered: T[] = [];
  const excluded: T[] = [];

  for (const teacher of rows) {
    if (!teacher || typeof teacher !== "object") continue;
    let keep = true;

    if (normalized.project && clean(teacher.project) !== normalized.project) {
      keep = false;
    }
    if (keep && normalized.cohortId) {
      const teacherCohort = clean(teacher.cohortId);
      const cohortMatch =
        teacherCohort === normalized.cohortId ||
        (Array.isArray(teacher.enrollments) &&
          teacher.enrollments.some(
            (row: { cohortId?: string | null }) => clean(row?.cohortId) === normalized.cohortId
          ));
      if (!cohortMatch) keep = false;
    }
    if (keep && (normalized.startDate || normalized.endDate)) {
      const candidateDates = [
        dateOnly(teacher.onboardDate),
        dateOnly(teacher.createdAt),
        ...(Array.isArray(teacher.enrollments)
          ? teacher.enrollments.flatMap(
              (row: { actualArrivalDate?: string | null; createdAt?: Date | string | null }) => [
                dateOnly(row?.actualArrivalDate),
                dateOnly(row?.createdAt),
              ]
            )
          : []),
      ].filter((date): date is string => date !== null);
      const inRange = candidateDates.some((date) => {
        if (normalized.startDate && date < normalized.startDate) return false;
        if (normalized.endDate && date > normalized.endDate) return false;
        return true;
      });
      if (!inRange) keep = false;
    }
    if (keep && scopeMeta) {
      const stage = clean(teacher.stage);
      if (!scopeMeta.stages.includes(stage)) keep = false;
    }

    if (keep) filtered.push(teacher);
    else excluded.push(teacher);
  }

  const result = filtered as AnalyticsPopulationResult<T>;
  result.teachers = result;
  result.population = result;
  result.totalCount = rows.length;
  result.count = filtered.length;
  result.excluded = excluded;
  result.scope = normalized.scope;
  result.filters = normalized;
  return result;
}
