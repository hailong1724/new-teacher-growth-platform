import { ONBOARDED_STAGES } from "./domain";

export const MIN_PORTRAIT_SAMPLE = 5;
export const DEFAULT_PORTRAIT_SHORT_CHURN_DAYS = 90;

export interface HiringPortraitTeacherInput {
  id: string;
  project: string;
  stage: string;
  education: string;
  schoolTag: string;
  majorCategory: string;
  isUngraduated: boolean;
  isLocal: boolean | null;
  certStatus: string;
  channel: string;
  isExcellent: boolean;
  onboardDate: string | null;
  churnRecord: {
    onboardDate: string;
    leaveDate: string;
    tenureDays: number;
    churnWindow: string;
  } | null;
  assessment: {
    gpiRecommendation: string;
    gpiRiskLevel: string;
    gpiBaseScore: number | null;
    gpiStressScore: number | null;
    gpiWillpowerScore: number | null;
    gpiEmpathyScore: number | null;
    gpiLearningScore: number | null;
  } | null;
}

export interface HiringPortraitChurnInput {
  id: string;
  teacherId: string | null;
  project: string;
  schoolTag: string;
  education: string;
  isUngraduated: boolean;
  certStatus: string;
  tenureDays: number;
  churnWindow: string;
  leaveReasonPrimary: string;
}

export interface HiringPortraitInput {
  teachers: HiringPortraitTeacherInput[];
  churnRecords: HiringPortraitChurnInput[];
  showSensitiveGpi: boolean;
  shortChurnDays?: number;
}

export type HiringPortraitMaturityLevel = "initial" | "developing" | "ready";

export interface HiringPortraitSampleSummary {
  totalTeachers: number;
  onboardedCount: number;
  regularizedCount: number;
  shortChurnCount: number;
  regularChurnCount: number;
  closedLoopCount: number;
  gpiAssessedCount: number;
  gpiScoredCount: number;
  gpiCoveragePct: number;
  unlinkedChurnCount: number;
  maturityLevel: HiringPortraitMaturityLevel;
  maturityLabel: string;
}

export interface PatternRow {
  key: string;
  categoryLabel: string;
  label: string;
  total: number;
  shortChurnCount: number;
  regularizedCount: number;
  shortChurnRate: number;
  regularizedRate: number;
  lowSample: boolean;
}

export interface ChurnBreakdownItem {
  label: string;
  count: number;
  pct: number;
}

export interface UnlinkedChurnBreakdown {
  total: number;
  schoolTags: ChurnBreakdownItem[];
  graduateStatus: ChurnBreakdownItem[];
  leaveReasons: ChurnBreakdownItem[];
}

export interface HiringPortraitTakeaways {
  watchOut: string[];
  prefer: string[];
  dataNextSteps: string[];
}

export interface HiringPortraitResult {
  sampleSummary: HiringPortraitSampleSummary;
  patterns: PatternRow[];
  suppressedPatternCount: number;
  churnSignals: PatternRow[];
  successSignals: PatternRow[];
  unlinkedChurnBreakdown: UnlinkedChurnBreakdown;
  hrTakeaways: HiringPortraitTakeaways;
  showSensitiveGpi: boolean;
  shortChurnDays: number;
}

const PLACEHOLDER_VALUES = new Set([
  "",
  "待补录",
  "未知",
  "未录入",
  "暂无数据",
  "未填",
  "待核验",
]);

const ONBOARDED_SET = new Set<string>(ONBOARDED_STAGES);
const CLOSED_OUTCOME_SET = new Set<string>(["独立阶段", "短期离职", "常规离职", "试用期淘汰"]);

function cleanText(value: string | null | undefined): string {
  const trimmed = (value || "").trim();
  return PLACEHOLDER_VALUES.has(trimmed) ? "" : trimmed;
}

function pct(part: number, total: number): number {
  if (!total) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

function isOnboarded(teacher: HiringPortraitTeacherInput): boolean {
  return ONBOARDED_SET.has(teacher.stage);
}

function isSuccess(teacher: HiringPortraitTeacherInput): boolean {
  return teacher.stage === "独立阶段";
}

function hasMeaningfulAssessment(teacher: HiringPortraitTeacherInput): boolean {
  const a = teacher.assessment;
  if (!a) return false;
  if (cleanText(a.gpiRecommendation) || cleanText(a.gpiRiskLevel)) return true;
  return [
    a.gpiBaseScore,
    a.gpiStressScore,
    a.gpiWillpowerScore,
    a.gpiEmpathyScore,
    a.gpiLearningScore,
  ].some((v) => typeof v === "number" && Number.isFinite(v));
}

function hasNumericGpiScore(a: HiringPortraitTeacherInput["assessment"]): boolean {
  if (!a) return false;
  return (
    (typeof a.gpiBaseScore === "number" && Number.isFinite(a.gpiBaseScore) && a.gpiBaseScore > 0) ||
    (typeof a.gpiStressScore === "number" &&
      Number.isFinite(a.gpiStressScore) &&
      a.gpiStressScore > 0)
  );
}

function formatRiskTendency(level: string | null | undefined): string | null {
  const raw = cleanText(level);
  if (!raw) return null;
  if (raw === "高" || raw === "高风险") return "情绪与适应需重点关注";
  if (raw === "中" || raw === "中风险") return "情绪与适应需关注";
  if (raw === "低" || raw === "低风险") return "适应状态平稳";
  return raw;
}

function formatScoreBand(score: number | null | undefined): string | null {
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  if (score < 5) return "<5 分";
  if (score < 7) return "5–6.9 分";
  return "≥7 分";
}

interface DimensionDef {
  key: string;
  categoryLabel: string;
  extract: (teacher: HiringPortraitTeacherInput) => string | null;
}

function buildDimensions(showSensitiveGpi: boolean): DimensionDef[] {
  const dims: DimensionDef[] = [
    {
      key: "major_ungraduated",
      categoryLabel: "专业 × 毕业状态",
      extract: (t) =>
        `${cleanText(t.majorCategory) || "未填"} × ${t.isUngraduated ? "在校未毕业" : "已毕业"}`,
    },
    {
      key: "education_school",
      categoryLabel: "学历 × 院校层次",
      extract: (t) => `${cleanText(t.education) || "未填"} × ${cleanText(t.schoolTag) || "未填"}`,
    },
    {
      key: "is_local",
      categoryLabel: "生源地",
      extract: (t) => {
        if (t.isLocal === null || t.isLocal === undefined) return null;
        return t.isLocal ? "本地" : "外地";
      },
    },
    {
      key: "cert_status",
      categoryLabel: "教资情况",
      extract: (t) => cleanText(t.certStatus) || null,
    },
    {
      key: "channel",
      categoryLabel: "招聘渠道",
      extract: (t) => cleanText(t.channel) || null,
    },
  ];

  if (!showSensitiveGpi) return dims;

  dims.push(
    {
      key: "gpi_recommendation",
      categoryLabel: "测评推荐等级",
      extract: (t) => cleanText(t.assessment?.gpiRecommendation) || null,
    },
    {
      key: "gpi_risk_level",
      categoryLabel: "心理与适应倾向",
      extract: (t) => formatRiskTendency(t.assessment?.gpiRiskLevel),
    },
    {
      key: "gpi_stress_band",
      categoryLabel: "抗压能力分段",
      extract: (t) => formatScoreBand(t.assessment?.gpiStressScore),
    },
    {
      key: "gpi_base_band",
      categoryLabel: "教师基础分分段",
      extract: (t) => formatScoreBand(t.assessment?.gpiBaseScore),
    }
  );
  return dims;
}

function buildPatternRows(
  pool: HiringPortraitTeacherInput[],
  dimensions: DimensionDef[]
): { rows: PatternRow[]; suppressedPatternCount: number } {
  const rows: PatternRow[] = [];
  let suppressedPatternCount = 0;
  for (const dim of dimensions) {
    const buckets = new Map<
      string,
      {
        label: string;
        total: number;
        shortChurnCount: number;
        regularizedCount: number;
      }
    >();
    for (const teacher of pool) {
      const label = dim.extract(teacher);
      if (!label) continue;
      const bucket = buckets.get(label) || {
        label,
        total: 0,
        shortChurnCount: 0,
        regularizedCount: 0,
      };
      bucket.total += 1;
      if (teacher.stage === "短期离职") bucket.shortChurnCount += 1;
      if (isSuccess(teacher)) bucket.regularizedCount += 1;
      buckets.set(label, bucket);
    }
    const eligibleBuckets: Array<{
      label: string;
      total: number;
      shortChurnCount: number;
      regularizedCount: number;
    }> = [];
    for (const bucket of buckets.values()) {
      if (bucket.total < MIN_PORTRAIT_SAMPLE) {
        suppressedPatternCount += 1;
      } else {
        eligibleBuckets.push(bucket);
      }
    }
    const dimRows: PatternRow[] = eligibleBuckets
      .map((bucket) => ({
        key: `${dim.key}::${bucket.label}`,
        categoryLabel: dim.categoryLabel,
        label: bucket.label,
        total: bucket.total,
        shortChurnCount: bucket.shortChurnCount,
        regularizedCount: bucket.regularizedCount,
        shortChurnRate: pct(bucket.shortChurnCount, bucket.total),
        regularizedRate: pct(bucket.regularizedCount, bucket.total),
        lowSample: false,
      }))
      .sort(
        (a, b) =>
          b.total - a.total ||
          b.shortChurnCount - a.shortChurnCount ||
          a.label.localeCompare(b.label, "zh-CN")
      );
    rows.push(...dimRows);
  }
  return { rows, suppressedPatternCount };
}

function breakdownItems(values: string[], limit = 5): ChurnBreakdownItem[] {
  const total = values.length;
  if (total < MIN_PORTRAIT_SAMPLE) return [];
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);

  const aboveThreshold: Array<[string, number]> = [];
  let smallSum = 0;
  for (const [label, count] of counts.entries()) {
    if (count < MIN_PORTRAIT_SAMPLE) {
      smallSum += count;
    } else {
      aboveThreshold.push([label, count]);
    }
  }
  aboveThreshold.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"));

  const topItems = aboveThreshold.slice(0, limit);
  const droppedSum = aboveThreshold.slice(limit).reduce((acc, [, c]) => acc + c, 0);
  const remainder = smallSum + droppedSum;

  const out: ChurnBreakdownItem[] = topItems.map(([label, count]) => ({
    label,
    count,
    pct: pct(count, total),
  }));
  if (remainder >= MIN_PORTRAIT_SAMPLE) {
    out.push({
      label: "其他（不足 5 人的细分项已合并）",
      count: remainder,
      pct: pct(remainder, total),
    });
  }
  return out;
}

function buildUnlinkedBreakdown(
  churnRecords: HiringPortraitChurnInput[]
): UnlinkedChurnBreakdown {
  const unlinked = churnRecords.filter((c) => c.teacherId == null);
  return {
    total: unlinked.length,
    schoolTags: breakdownItems(unlinked.map((c) => cleanText(c.schoolTag) || "未注明")),
    graduateStatus: breakdownItems(
      unlinked.map((c) => (c.isUngraduated ? "在校未毕业" : "已毕业"))
    ),
    leaveReasons: breakdownItems(
      unlinked.map((c) => cleanText(c.leaveReasonPrimary) || "未注明")
    ),
  };
}

function buildHrTakeaways(params: {
  sampleSummary: HiringPortraitSampleSummary;
  suppressedPatternCount: number;
  churnSignals: PatternRow[];
  successSignals: PatternRow[];
  showSensitiveGpi: boolean;
  shortChurnDays: number;
}): HiringPortraitTakeaways {
  const {
    sampleSummary,
    suppressedPatternCount,
    churnSignals,
    successSignals,
    showSensitiveGpi,
    shortChurnDays,
  } = params;

  const watchOut: string[] = [];
  const topChurn = churnSignals[0];
  if (topChurn) {
    watchOut.push(
      `「${topChurn.label}」共 ${topChurn.total} 人，其中 ${topChurn.shortChurnCount} 人在 ${shortChurnDays} 天内离开（${topChurn.shortChurnRate}%），面试与入职初期可多了解对方的适应和支持需求。`
    );
    const secondChurn = churnSignals.find(
      (row) => row.key !== topChurn.key && row.categoryLabel !== topChurn.categoryLabel
    );
    if (secondChurn) {
      watchOut.push(
        `「${secondChurn.label}」也有 ${secondChurn.shortChurnCount} 人在 ${shortChurnDays} 天内离开（${secondChurn.shortChurnRate}%），可一并留意。`
      );
    }
  } else {
    watchOut.push(
      `当前还没有人数达到 ${MIN_PORTRAIT_SAMPLE} 人以上的 ${shortChurnDays} 天内离职集中特征，继续保持面谈记录和入职后的关心跟进即可。`
    );
  }

  const prefer: string[] = [];
  const topSuccess = successSignals[0];
  if (topSuccess) {
    prefer.push(
      `「${topSuccess.label}」共 ${topSuccess.total} 人，已有 ${topSuccess.regularizedCount} 人顺利转正（${topSuccess.regularizedRate}%），可继续重点关注这类背景的候选人。`
    );
    const secondSuccess = successSignals.find(
      (row) => row.key !== topSuccess.key && row.categoryLabel !== topSuccess.categoryLabel
    );
    if (secondSuccess) {
      prefer.push(
        `「${secondSuccess.label}」的转正表现也不错（${secondSuccess.regularizedCount}/${secondSuccess.total} 人），可作为补充参考。`
      );
    }
  } else {
    prefer.push(
      "目前还没有足够完整的转正记录，先把这批新师跟好，等结果积累起来再形成招聘偏好更稳妥。"
    );
  }

  const dataNextSteps: string[] = [];
  if (showSensitiveGpi) {
    if (sampleSummary.gpiAssessedCount === 0) {
      dataNextSteps.push("当前还没有录入测评报告，可先补录候选人的测评关键结果。");
    } else if (sampleSummary.gpiScoredCount === 0) {
      dataNextSteps.push(
        "已有测评记录但缺少可比较的分数，建议通过报告识别或手动补录教师基础分、抗压性等关键分值。"
      );
    } else if (sampleSummary.gpiAssessedCount > sampleSummary.gpiScoredCount) {
      dataNextSteps.push(
        `有 ${sampleSummary.gpiAssessedCount - sampleSummary.gpiScoredCount} 人的测评缺少关键分值，补齐后画像会更完整。`
      );
    }
  }
  if (suppressedPatternCount > 0) {
    dataNextSteps.push(
      `已有 ${suppressedPatternCount} 组特征因人数少于 ${MIN_PORTRAIT_SAMPLE} 人而自动隐去，等人多一点后再一并展示参考规律。`
    );
  }
  if (sampleSummary.unlinkedChurnCount > 0) {
    dataNextSteps.push(
      `有 ${sampleSummary.unlinkedChurnCount} 条历史离职记录尚未关联到具体档案，补全关联后画像会更准确。`
    );
  }
  if (sampleSummary.closedLoopCount < MIN_PORTRAIT_SAMPLE) {
    dataNextSteps.push(
      `目前只有 ${sampleSummary.closedLoopCount} 位新师已有转正或离职结果，建议累计到 5 人以上再参考规律。`
    );
  }
  if (dataNextSteps.length === 0) {
    dataNextSteps.push("数据积累已经比较完整，建议每月结合最新入职结果回看一次这份画像。");
  }

  return { watchOut, prefer, dataNextSteps };
}

export function buildHiringPortrait(input: HiringPortraitInput): HiringPortraitResult {
  const teachers = Array.isArray(input.teachers) ? input.teachers : [];
  const churnRecords = Array.isArray(input.churnRecords) ? input.churnRecords : [];
  const showSensitiveGpi = input.showSensitiveGpi === true;
  const shortChurnDays =
    typeof input.shortChurnDays === "number" && Number.isFinite(input.shortChurnDays)
      ? input.shortChurnDays
      : DEFAULT_PORTRAIT_SHORT_CHURN_DAYS;

  const pool = teachers.filter(isOnboarded);
  const totalTeachers = teachers.length;
  const onboardedCount = pool.length;
  const regularizedCount = pool.filter(isSuccess).length;
  const shortChurnCount = pool.filter((t) => t.stage === "短期离职").length;
  const regularChurnCount = pool.filter((t) => t.stage === "常规离职").length;
  const closedLoopCount = pool.filter((t) => CLOSED_OUTCOME_SET.has(t.stage)).length;
  const gpiAssessedCount = teachers.filter(hasMeaningfulAssessment).length;
  const gpiScoredCount = teachers.filter((t) => hasNumericGpiScore(t.assessment)).length;
  const gpiCoveragePct = pct(gpiScoredCount, totalTeachers);
  const unlinkedChurnCount = churnRecords.filter((c) => c.teacherId == null).length;

  let maturityLevel: HiringPortraitMaturityLevel;
  let maturityLabel: string;
  if (closedLoopCount < MIN_PORTRAIT_SAMPLE) {
    maturityLevel = "initial";
    maturityLabel = "起步积累中";
  } else if (closedLoopCount < 20) {
    maturityLevel = "developing";
    maturityLabel = "正在积累，可初步参考";
  } else {
    maturityLevel = "ready";
    maturityLabel = "积累较充分，可定期参考";
  }

  const sampleSummary: HiringPortraitSampleSummary = {
    totalTeachers,
    onboardedCount,
    regularizedCount,
    shortChurnCount,
    regularChurnCount,
    closedLoopCount,
    gpiAssessedCount,
    gpiScoredCount,
    gpiCoveragePct,
    unlinkedChurnCount,
    maturityLevel,
    maturityLabel,
  };

  const dimensions = buildDimensions(showSensitiveGpi);
  const { rows: patterns, suppressedPatternCount } = buildPatternRows(pool, dimensions);

  const churnSignals = patterns
    .filter((row) => row.shortChurnCount > 0)
    .sort(
      (a, b) =>
        b.shortChurnCount - a.shortChurnCount ||
        b.shortChurnRate - a.shortChurnRate ||
        b.total - a.total
    )
    .slice(0, 6);

  const successSignals = patterns
    .filter((row) => row.regularizedCount > 0)
    .sort(
      (a, b) =>
        b.regularizedCount - a.regularizedCount ||
        b.regularizedRate - a.regularizedRate ||
        b.total - a.total
    )
    .slice(0, 6);

  const unlinkedChurnBreakdown = buildUnlinkedBreakdown(churnRecords);
  const hrTakeaways = buildHrTakeaways({
    sampleSummary,
    suppressedPatternCount,
    churnSignals,
    successSignals,
    showSensitiveGpi,
    shortChurnDays,
  });

  return {
    sampleSummary,
    patterns,
    suppressedPatternCount,
    churnSignals,
    successSignals,
    unlinkedChurnBreakdown,
    hrTakeaways,
    showSensitiveGpi,
    shortChurnDays,
  };
}
