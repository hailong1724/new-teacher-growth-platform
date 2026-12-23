import { filterCohortsByProject } from "./cohort-picker";
import { calcDynamicPreServicePoints, type PreServiceTemplateItem } from "./domain";
import { displayStageLabel } from "./ui-copy";

export interface PreserviceCohortOption {
  id: string;
  name: string;
  status: string;
  mode?: string | null;
  projects?: readonly string[] | null;
  businessLine?: string | null;
  startDate?: string | null;
}

/**
 * 默认聚焦当前项目下正在进行的期次：
 * 1. 先在当前项目相关期次中找第 1 个「进行中」；
 * 2. 当前项目没有进行中期次时，回退到全站第 1 个「进行中」；
 * 3. 全站都没有进行中期次时，返回「全部」。
 */
export function pickDefaultPreserviceCohortId<T extends PreserviceCohortOption>(
  cohorts: readonly T[],
  activeProject?: string | null
): string {
  const scoped = filterCohortsByProject(cohorts, activeProject);
  const scopedActive = scoped.find((c) => c.status === "进行中");
  if (scopedActive) return scopedActive.id;
  const anyActive = cohorts.find((c) => c.status === "进行中");
  return anyActive ? anyActive.id : "全部";
}

export interface PreserviceScoreRowLike {
  teacherId: string;
  stage: string;
  scores: Record<string, number>;
  templateOnly: string[];
  totalPoints: number;
}

export interface BatchScoreFillResult<T extends PreserviceScoreRowLike> {
  nextRows: T[];
  touchedIds: string[];
}

/**
 * 批量快填满分（纯函数，不修改原数组或原对象）：
 * 仅作用于在训学员；把指定评分项改为对应模板满分，清理预置待核标记并重算累计积分。
 */
export function applyBatchScoreFill<T extends PreserviceScoreRowLike>(
  rows: readonly T[],
  targetTeacherIds: readonly string[] | ReadonlySet<string>,
  itemCodes: readonly string[],
  templateItems: readonly PreServiceTemplateItem[]
): BatchScoreFillResult<T> {
  const targetSet = new Set<string>(targetTeacherIds);
  const codeSet = new Set(itemCodes);
  const items = [...templateItems];
  const validItems = items.filter((item) => codeSet.has(item.code));
  if (validItems.length === 0) {
    return { nextRows: [...rows], touchedIds: [] };
  }
  const validCodes = new Set(validItems.map((item) => item.code));
  const touchedIds: string[] = [];

  const nextRows = rows.map((row) => {
    if (row.stage !== "职前培训中" || !targetSet.has(row.teacherId)) return row;
    const nextScores: Record<string, number> = { ...row.scores };
    for (const item of validItems) {
      nextScores[item.code] = item.maxScore;
    }
    const nextTemplateOnly = (row.templateOnly || []).filter((code) => !validCodes.has(code));
    touchedIds.push(row.teacherId);
    return {
      ...row,
      scores: nextScores,
      templateOnly: nextTemplateOnly,
      totalPoints: calcDynamicPreServicePoints(items, nextScores),
    };
  });

  return { nextRows, touchedIds };
}

export interface CohortLikeWithThreshold {
  name?: string | null;
  pointsThreshold?: number | null;
  passMode?: string | null;
  template?: {
    passMode?: string | null;
    items?: readonly PreServiceTemplateItem[] | null;
  } | null;
}

export interface PreserviceReadinessRowLike {
  stage: string;
  cohortId: string | null;
  totalPoints: number;
  specialExamOverride?: boolean;
  subjectTestScore?: number | "" | null;
  templateOnly?: readonly string[] | null;
}

export interface PreserviceReadinessSummary {
  totalInCamp: number;
  eligibleCount: number;
  belowThresholdCount: number;
  missingSubjectCount: number;
  unverifiedCount: number;
  dropoutCount: number;
}

function resolvePassMode(cohort?: CohortLikeWithThreshold | null): string {
  return cohort?.template?.passMode ?? cohort?.passMode ?? "points";
}

function resolveThreshold(cohort?: CohortLikeWithThreshold | null): number {
  const value = Number(cohort?.pointsThreshold ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function isEligibleRow(
  row: PreserviceReadinessRowLike,
  cohort?: CohortLikeWithThreshold | null
): boolean {
  const passMode = resolvePassMode(cohort);
  const threshold = resolveThreshold(cohort);
  return passMode === "none" || row.totalPoints >= threshold || Boolean(row.specialExamOverride);
}

function isBelowThresholdRow(
  row: PreserviceReadinessRowLike,
  cohort?: CohortLikeWithThreshold | null
): boolean {
  const passMode = resolvePassMode(cohort);
  const threshold = resolveThreshold(cohort);
  return (
    row.stage === "职前培训中" &&
    passMode !== "none" && !row.templateOnly?.length &&
    row.totalPoints < threshold &&
    !row.specialExamOverride
  );
}

/**
 * 汇总当前范围的终试资格准备情况：
 * 只统计「职前培训中」学员；另单独统计已结束未通过（职前淘汰）人数。
 */
export function summarizePreserviceReadiness(
  rows: readonly PreserviceReadinessRowLike[],
  cohortMap: ReadonlyMap<string, CohortLikeWithThreshold>
): PreserviceReadinessSummary {
  let totalInCamp = 0;
  let eligibleCount = 0;
  let belowThresholdCount = 0;
  let missingSubjectCount = 0;
  let unverifiedCount = 0;
  let dropoutCount = 0;

  for (const row of rows) {
    if (row.stage === "职前淘汰") {
      dropoutCount += 1;
      continue;
    }
    if (row.stage !== "职前培训中") continue;

    totalInCamp += 1;
    const cohort = cohortMap.get(row.cohortId ?? "");
    if (isEligibleRow(row, cohort)) eligibleCount += 1;
    if (isBelowThresholdRow(row, cohort)) belowThresholdCount += 1;
    if (
      row.subjectTestScore === "" ||
      row.subjectTestScore === null ||
      row.subjectTestScore === undefined
    ) {
      missingSubjectCount += 1;
    }
    if ((row.templateOnly?.length ?? 0) > 0) unverifiedCount += 1;
  }

  return {
    totalInCamp,
    eligibleCount,
    belowThresholdCount,
    missingSubjectCount,
    unverifiedCount,
    dropoutCount,
  };
}

export interface PreserviceExportRowLike {
  candidateCode: string;
  name: string;
  project: string;
  stage: string;
  trainingRound: number;
  cohortId: string | null;
  specialExamOverride?: boolean;
  scores: Record<string, number>;
  templateOnly?: readonly string[] | null;
  totalPoints: number;
  subjectTestScore?: number | "" | null;
  focusTags?: readonly string[] | null;
  first4WeeksFocus?: string | null;
}

export interface PreserviceExportRow {
  候选人编号: string;
  姓名: string;
  所属项目: string;
  职前批次: string;
  轮次: number;
  当前状态: string;
  累计积分: number;
  "模板及分项明细": string;
  功底测成绩: number | string;
  达标与终试资格: string;
  重点关注标签: string;
  "前4周带教建议": string;
}

/**
 * 生成成绩表导出数据（仅含在训成绩、达标状态与带教关注点，不含联系方式与测评原件等敏感信息）。
 */
export function buildPreserviceExportRows(
  rows: readonly PreserviceExportRowLike[],
  cohortMap: ReadonlyMap<string, CohortLikeWithThreshold>,
  templateItems: readonly PreServiceTemplateItem[]
): PreserviceExportRow[] {
  return rows.map((row) => {
    const cohort = cohortMap.get(row.cohortId ?? "");
    const passMode = resolvePassMode(cohort);
    const threshold = resolveThreshold(cohort);
    const eligible = isEligibleRow(row, cohort);
    const templateOnly = new Set(row.templateOnly || []);
    const rowItems =
      cohort?.template?.items && cohort.template.items.length > 0
        ? cohort.template.items
        : templateItems;

    const breakdown =
      rowItems.length > 0
        ? rowItems
            .map((item) => {
              const raw = Number(row.scores[item.code]);
              if (templateOnly.has(item.code) || !Number.isFinite(raw)) return `${item.label} 待评`;
              return `${item.label} ${raw}/${item.maxScore}`;
            })
            .join("；")
        : "—";

    const qualification =
      passMode === "none"
        ? "免门槛 · 可直接参试"
        : eligible
          ? row.specialExamOverride && row.totalPoints < threshold
            ? "特批 · 可参试"
            : "已达标 · 可参试"
          : templateOnly.size ? "评分未完成 · 待核对" : "未达标 · 暂不可参试";

    const subjectRaw = row.subjectTestScore;
    const subjectScore =
      subjectRaw === "" || subjectRaw === null || subjectRaw === undefined ? "待录" : subjectRaw;
    const focusTags = (row.focusTags || []).filter(Boolean);

    return {
      候选人编号: row.candidateCode || "",
      姓名: row.name || "",
      所属项目: row.project || "",
      职前批次: cohort?.name || "未分批次",
      轮次: row.trainingRound,
      当前状态: displayStageLabel(row.stage),
      累计积分: row.totalPoints,
      "模板及分项明细": breakdown,
      功底测成绩: subjectScore,
      达标与终试资格: qualification,
      重点关注标签: focusTags.length > 0 ? focusTags.join("、") : "—",
      "前4周带教建议": (row.first4WeeksFocus || "").trim() || "—",
    };
  });
}
