import { businessDate, hasStarted, retentionAt } from "./retention";

export const MIN_PORTRAIT_SAMPLE = 5;
export const DEFAULT_PORTRAIT_SHORT_CHURN_DAYS = 90;

export interface HiringPortraitTeacherInput {
  id: string;
  project: string;
  stage: string;
  age?: number | null;
  education: string;
  schoolTag: string;
  majorCategory: string;
  isUngraduated: boolean;
  isLocal: boolean | null;
  certStatus: string;
  channel: string;
  isExcellent: boolean;
  onboardDate: string | null;
  hasCivilServicePlan?: boolean | null;
  finalDecisionStatus?: string | null;
  finalExams?: Array<{ result: string; grade?: string | null }> | null;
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
    gpiRiskDetailsJson?: string | null;
    gpiCompetencyJson?: string | null;
    gpiValuesJson?: string | null;
  } | null;
}

export type OutcomeMode = "retention" | "exam";

export interface BackgroundContrastItem {
  key: string;
  categoryLabel: string;
  label: string;
  total: number;
  positiveCount: number;
  negativeCount: number;
  positiveSharePct: number;
  negativeSharePct: number;
  shareGapPct: number;
  positiveRate: number;
  negativeRate: number;
}

export interface GpiScoreContrastItem {
  key: string;
  label: string;
  overallAvg: number | null;
  positiveAvg: number | null;
  negativeAvg: number | null;
  delta: number | null;
  positiveCount: number;
  negativeCount: number;
}

export interface GpiTraitContrastItem {
  label: string;
  positiveAvg: number;
  negativeAvg: number;
  delta: number;
  positiveCount: number;
  negativeCount: number;
}

export interface ValueGroupSummary {
  positiveTop: Array<{ label: string; count: number; pct: number }>;
  negativeTop: Array<{ label: string; count: number; pct: number }>;
}

export interface GpiGroupComparison {
  scoredPoolCount: number;
  scoredPositiveCount: number;
  scoredNegativeCount: number;
  coreScores: GpiScoreContrastItem[];
  recommendationContrast: BackgroundContrastItem[];
  riskTraits: GpiTraitContrastItem[];
  topValues: ValueGroupSummary;
}

export interface CrossPatternRow {
  key: string;
  categoryLabel: string;
  label: string;
  total: number;
  positiveCount: number;
  negativeCount: number;
  positiveRate: number;
  negativeRate: number;
  gapVsBaseline: number;
  isGpiCross: boolean;
}

export interface OutcomeCommonalityPortrait {
  mode: OutcomeMode;
  poolCount: number;
  positiveCount: number;
  negativeCount: number;
  positiveLabel: string;
  negativeLabel: string;
  baselinePositiveRate: number;
  baselineNegativeRate: number;
  canCompareGroups: boolean;
  backgroundContrast: BackgroundContrastItem[];
  gpiComparison: GpiGroupComparison | null;
  crossCombinations: {
    positive: CrossPatternRow[];
    risk: CrossPatternRow[];
    suppressedCount: number;
  };
  actionHints: {
    screening: string[];
    interview: string[];
    onboarding: string[];
  };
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
  today?: string;
}

export type HiringPortraitMaturityLevel = "initial" | "developing" | "ready";

export interface HiringPortraitSampleSummary {
  totalTeachers: number;
  onboardedCount: number;
  observedCount: number;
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
  portraits: {
    retention: OutcomeCommonalityPortrait;
    exam: OutcomeCommonalityPortrait;
  };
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

const CLOSED_OUTCOME_SET = new Set<string>(["独立阶段", "短期离职", "常规离职", "试用期淘汰"]);

function cleanText(value: string | null | undefined): string {
  const trimmed = (value || "").trim();
  return PLACEHOLDER_VALUES.has(trimmed) ? "" : trimmed;
}

function pct(part: number, total: number): number {
  if (!total) return 0;
  return Number(((part / total) * 100).toFixed(1));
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
  earlyExits: Set<HiringPortraitTeacherInput>,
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
      if (earlyExits.has(teacher)) bucket.shortChurnCount += 1;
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

const POST_EXAM_PASS_STAGES = new Set<string>([
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  "短期离职",
  "常规离职",
  "试用期淘汰",
  "已放弃入职",
]);

function safeParseScoreMap(jsonStr?: string | null): Record<string, number> {
  if (!jsonStr) return {};
  try {
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v)) {
        out[k] = v;
      } else if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) {
        out[k] = Number(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function avgOrNull(values: number[]): number | null {
  if (values.length < MIN_PORTRAIT_SAMPLE) return null;
  return round2(values.reduce((acc, v) => acc + v, 0) / values.length);
}

function formatAgeBand(age: number | null | undefined): string | null {
  if (typeof age !== "number" || !Number.isFinite(age) || age <= 0) return null;
  if (age < 24) return "24 岁以下";
  if (age <= 27) return "24–27 岁";
  return "28 岁及以上";
}

function formatCivilServiceLabel(plan: boolean | null | undefined): string | null {
  if (plan === true) return "有考公考编计划";
  if (plan === false) return "无考公考编计划";
  return null;
}

function buildContrastRows(
  pool: HiringPortraitTeacherInput[],
  positiveSet: Set<HiringPortraitTeacherInput>,
  negativeSet: Set<HiringPortraitTeacherInput>,
  dimensions: DimensionDef[],
  maxPerDim = 2,
  maxTotal = 8
): BackgroundContrastItem[] {
  const totalPos = positiveSet.size;
  const totalNeg = negativeSet.size;
  const canCompareGroups = totalPos >= MIN_PORTRAIT_SAMPLE && totalNeg >= MIN_PORTRAIT_SAMPLE;
  const baselinePosRate = pct(totalPos, pool.length);

  const allItems: BackgroundContrastItem[] = [];
  for (const dim of dimensions) {
    const buckets = new Map<string, { label: string; total: number; pos: number; neg: number }>();
    for (const t of pool) {
      const label = dim.extract(t);
      if (!label) continue;
      const bucket = buckets.get(label) || { label, total: 0, pos: 0, neg: 0 };
      bucket.total += 1;
      if (positiveSet.has(t)) bucket.pos += 1;
      if (negativeSet.has(t)) bucket.neg += 1;
      buckets.set(label, bucket);
    }
    const dimItems: BackgroundContrastItem[] = [];
    for (const bucket of buckets.values()) {
      if (bucket.total < MIN_PORTRAIT_SAMPLE) continue;
      const positiveSharePct = pct(bucket.pos, totalPos);
      const negativeSharePct = pct(bucket.neg, totalNeg);
      dimItems.push({
        key: `${dim.key}::${bucket.label}`,
        categoryLabel: dim.categoryLabel,
        label: bucket.label,
        total: bucket.total,
        positiveCount: bucket.pos,
        negativeCount: bucket.neg,
        positiveSharePct,
        negativeSharePct,
        shareGapPct: Number((positiveSharePct - negativeSharePct).toFixed(1)),
        positiveRate: pct(bucket.pos, bucket.total),
        negativeRate: pct(bucket.neg, bucket.total),
      });
    }
    dimItems.sort((a, b) =>
      canCompareGroups
        ? Math.abs(b.shareGapPct) - Math.abs(a.shareGapPct) || b.total - a.total
        : Math.abs(b.positiveRate - baselinePosRate) -
            Math.abs(a.positiveRate - baselinePosRate) || b.total - a.total
    );
    allItems.push(...dimItems.slice(0, maxPerDim));
  }

  allItems.sort((a, b) =>
    canCompareGroups
      ? Math.abs(b.shareGapPct) - Math.abs(a.shareGapPct) || b.total - a.total
      : Math.abs(b.positiveRate - baselinePosRate) - Math.abs(a.positiveRate - baselinePosRate) ||
        b.total - a.total
  );
  return allItems.slice(0, maxTotal);
}

const CORE_GPI_METRICS: Array<{
  key: string;
  label: string;
  pick: (a: NonNullable<HiringPortraitTeacherInput["assessment"]>) => number | null | undefined;
}> = [
  { key: "base", label: "教师基础分", pick: (a) => a.gpiBaseScore },
  { key: "stress", label: "抗压性", pick: (a) => a.gpiStressScore },
  { key: "willpower", label: "意志力", pick: (a) => a.gpiWillpowerScore },
  { key: "empathy", label: "同理心", pick: (a) => a.gpiEmpathyScore },
  { key: "learning", label: "敏锐学习", pick: (a) => a.gpiLearningScore },
];

function buildTopValuesForGroup(
  group: HiringPortraitTeacherInput[]
): Array<{ label: string; count: number; pct: number }> {
  const winners: string[] = [];
  for (const t of group) {
    const map = safeParseScoreMap(t.assessment?.gpiValuesJson);
    const entries = Object.entries(map).filter(([, v]) => Number.isFinite(v));
    if (entries.length === 0) continue;
    entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"));
    winners.push(entries[0][0]);
  }
  if (winners.length < MIN_PORTRAIT_SAMPLE) return [];
  const counts = new Map<string, number>();
  for (const w of winners) counts.set(w, (counts.get(w) || 0) + 1);
  return Array.from(counts.entries())
    .filter(([, count]) => count >= MIN_PORTRAIT_SAMPLE)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .slice(0, 3)
    .map(([label, count]) => ({ label, count, pct: pct(count, winners.length) }));
}

function buildGpiComparison(
  pool: HiringPortraitTeacherInput[],
  positiveSet: Set<HiringPortraitTeacherInput>,
  negativeSet: Set<HiringPortraitTeacherInput>
): GpiGroupComparison {
  const posGroup = pool.filter((t) => positiveSet.has(t));
  const negGroup = pool.filter((t) => negativeSet.has(t));

  const scoredPoolCount = pool.filter((t) => hasNumericGpiScore(t.assessment)).length;
  const scoredPositiveCount = posGroup.filter((t) => hasNumericGpiScore(t.assessment)).length;
  const scoredNegativeCount = negGroup.filter((t) => hasNumericGpiScore(t.assessment)).length;

  const coreScores: GpiScoreContrastItem[] = CORE_GPI_METRICS.map(({ key, label, pick }) => {
    const allVals: number[] = [];
    const posVals: number[] = [];
    const negVals: number[] = [];
    for (const t of pool) {
      if (!t.assessment) continue;
      const v = pick(t.assessment);
      if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) continue;
      allVals.push(v);
      if (positiveSet.has(t)) posVals.push(v);
      if (negativeSet.has(t)) negVals.push(v);
    }
    const overallAvg = avgOrNull(allVals);
    const positiveAvg = avgOrNull(posVals);
    const negativeAvg = avgOrNull(negVals);
    const delta =
      positiveAvg !== null && negativeAvg !== null ? round2(positiveAvg - negativeAvg) : null;
    return {
      key,
      label,
      overallAvg,
      positiveAvg,
      negativeAvg,
      delta,
      positiveCount: posVals.length,
      negativeCount: negVals.length,
    };
  });

  const recDims: DimensionDef[] = [
    {
      key: "gpi_recommendation",
      categoryLabel: "测评推荐等级",
      extract: (t) => cleanText(t.assessment?.gpiRecommendation) || null,
    },
    {
      key: "gpi_risk_level",
      categoryLabel: "情绪与适应倾向",
      extract: (t) => formatRiskTendency(t.assessment?.gpiRiskLevel),
    },
  ];
  const recommendationContrast = buildContrastRows(pool, positiveSet, negativeSet, recDims, 3, 6);

  const traitBuckets = new Map<string, { pos: number[]; neg: number[] }>();
  for (const t of pool) {
    const map = safeParseScoreMap(t.assessment?.gpiRiskDetailsJson);
    const isPos = positiveSet.has(t);
    const isNeg = negativeSet.has(t);
    if (!isPos && !isNeg) continue;
    for (const [rawKey, val] of Object.entries(map)) {
      if (!Number.isFinite(val)) continue;
      const label = rawKey.replace(/^\*+/, "").trim();
      if (!label) continue;
      const entry = traitBuckets.get(label) || { pos: [], neg: [] };
      if (isPos) entry.pos.push(val);
      if (isNeg) entry.neg.push(val);
      traitBuckets.set(label, entry);
    }
  }
  const riskTraits: GpiTraitContrastItem[] = [];
  for (const [label, entry] of traitBuckets.entries()) {
    if (entry.pos.length < MIN_PORTRAIT_SAMPLE || entry.neg.length < MIN_PORTRAIT_SAMPLE) continue;
    const positiveAvg = round2(entry.pos.reduce((a, b) => a + b, 0) / entry.pos.length);
    const negativeAvg = round2(entry.neg.reduce((a, b) => a + b, 0) / entry.neg.length);
    riskTraits.push({
      label,
      positiveAvg,
      negativeAvg,
      delta: round2(negativeAvg - positiveAvg),
      positiveCount: entry.pos.length,
      negativeCount: entry.neg.length,
    });
  }
  riskTraits.sort(
    (a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.negativeCount - a.negativeCount
  );

  return {
    scoredPoolCount,
    scoredPositiveCount,
    scoredNegativeCount,
    coreScores,
    recommendationContrast,
    riskTraits: riskTraits.slice(0, 4),
    topValues: {
      positiveTop: buildTopValuesForGroup(posGroup),
      negativeTop: buildTopValuesForGroup(negGroup),
    },
  };
}

interface CrossDimensionDef extends DimensionDef {
  isGpiCross: boolean;
}

function buildCrossDimensions(showSensitiveGpi: boolean): CrossDimensionDef[] {
  const dims: CrossDimensionDef[] = [
    {
      key: "bg_major_grad",
      categoryLabel: "专业 × 毕业状态",
      isGpiCross: false,
      extract: (t) => {
        const major = cleanText(t.majorCategory);
        if (!major) return null;
        return `${major} × ${t.isUngraduated ? "在校未毕业" : "已毕业"}`;
      },
    },
    {
      key: "bg_edu_school",
      categoryLabel: "学历 × 院校层次",
      isGpiCross: false,
      extract: (t) => {
        const edu = cleanText(t.education);
        const school = cleanText(t.schoolTag);
        if (!edu || !school) return null;
        return `${edu} × ${school}`;
      },
    },
    {
      key: "bg_cert_grad",
      categoryLabel: "教资 × 毕业状态",
      isGpiCross: false,
      extract: (t) => {
        const cert = cleanText(t.certStatus);
        if (!cert) return null;
        return `${cert} × ${t.isUngraduated ? "在校未毕业" : "已毕业"}`;
      },
    },
  ];

  if (!showSensitiveGpi) return dims;

  dims.push(
    {
      key: "cross_major_stress",
      categoryLabel: "专业 × 抗压能力",
      isGpiCross: true,
      extract: (t) => {
        const major = cleanText(t.majorCategory);
        const band = formatScoreBand(t.assessment?.gpiStressScore);
        return major && band ? `${major} × 抗压 ${band}` : null;
      },
    },
    {
      key: "cross_grad_stress",
      categoryLabel: "毕业状态 × 抗压能力",
      isGpiCross: true,
      extract: (t) => {
        const band = formatScoreBand(t.assessment?.gpiStressScore);
        return band ? `${t.isUngraduated ? "在校未毕业" : "已毕业"} × 抗压 ${band}` : null;
      },
    },
    {
      key: "cross_major_base",
      categoryLabel: "专业 × 教师基础分",
      isGpiCross: true,
      extract: (t) => {
        const major = cleanText(t.majorCategory);
        const band = formatScoreBand(t.assessment?.gpiBaseScore);
        return major && band ? `${major} × 基础分 ${band}` : null;
      },
    },
    {
      key: "cross_edu_tendency",
      categoryLabel: "学历 × 情绪与适应倾向",
      isGpiCross: true,
      extract: (t) => {
        const edu = cleanText(t.education);
        const risk = formatRiskTendency(t.assessment?.gpiRiskLevel);
        return edu && risk ? `${edu} × ${risk}` : null;
      },
    },
    {
      key: "cross_cert_base",
      categoryLabel: "教资 × 教师基础分",
      isGpiCross: true,
      extract: (t) => {
        const cert = cleanText(t.certStatus);
        const band = formatScoreBand(t.assessment?.gpiBaseScore);
        return cert && band ? `${cert} × 基础分 ${band}` : null;
      },
    },
    {
      key: "cross_local_tendency",
      categoryLabel: "生源地 × 情绪与适应倾向",
      isGpiCross: true,
      extract: (t) => {
        if (t.isLocal === null || t.isLocal === undefined) return null;
        const risk = formatRiskTendency(t.assessment?.gpiRiskLevel);
        return risk ? `${t.isLocal ? "本地" : "外地"} × ${risk}` : null;
      },
    },
    {
      key: "cross_grad_rec",
      categoryLabel: "毕业状态 × 测评推荐等级",
      isGpiCross: true,
      extract: (t) => {
        const rec = cleanText(t.assessment?.gpiRecommendation);
        return rec ? `${t.isUngraduated ? "在校未毕业" : "已毕业"} × ${rec}` : null;
      },
    },
    {
      key: "cross_civil_willpower",
      categoryLabel: "考公考编意向 × 意志力",
      isGpiCross: true,
      extract: (t) => {
        const plan = formatCivilServiceLabel(t.hasCivilServicePlan);
        const band = formatScoreBand(t.assessment?.gpiWillpowerScore);
        return plan && band ? `${plan} × 意志力 ${band}` : null;
      },
    }
  );
  return dims;
}

function buildOutcomeActionHints(params: {
  mode: OutcomeMode;
  positiveLabel: string;
  negativeLabel: string;
  poolCount: number;
  backgroundContrast: BackgroundContrastItem[];
  gpiComparison: GpiGroupComparison | null;
  crossPositive: CrossPatternRow[];
  crossRisk: CrossPatternRow[];
  shortChurnDays: number;
}): { screening: string[]; interview: string[]; onboarding: string[] } {
  const {
    mode,
    positiveLabel,
    negativeLabel,
    poolCount,
    backgroundContrast,
    gpiComparison,
    crossPositive,
    crossRisk,
    shortChurnDays,
  } = params;

  const screening: string[] = [];
  if (crossPositive[0]) {
    const r = crossPositive[0];
    screening.push(
      `「${r.label}」共 ${r.total} 人，${mode === "exam" ? "终试通过率" : "转正率"}达 ${r.positiveRate}%（高出均值 ${r.gapVsBaseline.toFixed(1)} 个百分点），简历初筛可优先邀约了解。`
    );
  }
  const topPosBg = backgroundContrast.find((b) => b.shareGapPct >= 8);
  if (topPosBg) {
    screening.push(
      `${positiveLabel}中「${topPosBg.label}」占比 ${topPosBg.positiveSharePct}%，比${negativeLabel}高 ${topPosBg.shareGapPct.toFixed(1)} 个百分点，可作为同条件排序参考。`
    );
  }
  if (screening.length === 0) {
    screening.push(
      poolCount < MIN_PORTRAIT_SAMPLE
        ? "当前可对比人数不足 5 人，建议先补齐对应结果后再沉淀初筛偏好。"
        : "暂未出现明显拉开差距的背景共性，简历初筛保持现有标准并继续积累即可。"
    );
  }

  const interview: string[] = [];
  if (gpiComparison) {
    const topScoreGap = gpiComparison.coreScores
      .filter((s) => s.delta !== null && Math.abs(s.delta) >= 0.3)
      .sort((a, b) => Math.abs(b.delta!) - Math.abs(a.delta!))[0];
    if (topScoreGap && topScoreGap.delta !== null) {
      const higher = topScoreGap.delta > 0 ? positiveLabel : negativeLabel;
      interview.push(
        `测评「${topScoreGap.label}」差距最明显（${higher}平均高出 ${Math.abs(topScoreGap.delta).toFixed(2)} 分），面试时建议用真实课堂或受挫经历追问具体应对方式。`
      );
    }
    const topTrait = gpiComparison.riskTraits.find((t) => Math.abs(t.delta) >= 0.3);
    if (topTrait) {
      interview.push(
        `「${topTrait.label}」在${topTrait.delta > 0 ? negativeLabel : positiveLabel}均值偏高 ${Math.abs(topTrait.delta).toFixed(2)} 分，建议结合近期生活节奏与抗压支持情况温和了解。`
      );
    }
    const topRecRisk = gpiComparison.recommendationContrast.find((r) => r.shareGapPct <= -8);
    if (topRecRisk && interview.length < 3) {
      interview.push(
        `「${topRecRisk.label}」在${negativeLabel}更集中，建议增加试讲反馈承受度与工作期望对齐的提问。`
      );
    }
  }
  if (interview.length === 0) {
    interview.push(
      gpiComparison
        ? "当前测评维度尚未拉开明显差距，面试保持结构化提问并记录实际课堂反馈。"
        : "当前账号未含测评视角，面试可结合教学基本功、沟通稳定度与到岗稳定性开展追问。"
    );
  }

  const onboarding: string[] = [];
  if (crossRisk[0]) {
    const r = crossRisk[0];
    onboarding.push(
      `「${r.label}」在${negativeLabel}偏高（${r.negativeRate}%，高于均值 ${r.gapVsBaseline.toFixed(1)} 个百分点），若录用入职建议前 ${mode === "exam" ? "30" : shortChurnDays} 天提前安排导师结对与高频关怀。`
    );
  }
  const topNegBg = backgroundContrast.find((b) => b.shareGapPct <= -8);
  if (topNegBg) {
    onboarding.push(
      `${negativeLabel}中「${topNegBg.label}」占比偏高（差值 ${Math.abs(topNegBg.shareGapPct).toFixed(1)} 个百分点），入职首月可重点核对排班负荷与通勤/备课适应情况。`
    );
  }
  if (onboarding.length === 0) {
    onboarding.push(
      "暂未发现高风险集中人群，新师入职首月维持常规双周回访与「成长小树洞」倾听通道即可。"
    );
  }

  return {
    screening: screening.slice(0, 3),
    interview: interview.slice(0, 3),
    onboarding: onboarding.slice(0, 3),
  };
}

function buildOutcomeCommonalityPortrait(params: {
  mode: OutcomeMode;
  pool: HiringPortraitTeacherInput[];
  positiveSet: Set<HiringPortraitTeacherInput>;
  negativeSet: Set<HiringPortraitTeacherInput>;
  positiveLabel: string;
  negativeLabel: string;
  showSensitiveGpi: boolean;
  shortChurnDays: number;
}): OutcomeCommonalityPortrait {
  const {
    mode,
    pool,
    positiveSet,
    negativeSet,
    positiveLabel,
    negativeLabel,
    showSensitiveGpi,
    shortChurnDays,
  } = params;

  const poolCount = pool.length;
  const positiveCount = positiveSet.size;
  const negativeCount = negativeSet.size;
  const baselinePositiveRate = pct(positiveCount, poolCount);
  const baselineNegativeRate = pct(negativeCount, poolCount);
  const canCompareGroups =
    positiveCount >= MIN_PORTRAIT_SAMPLE && negativeCount >= MIN_PORTRAIT_SAMPLE;

  const bgDimensions: DimensionDef[] = [
    {
      key: "grad_status",
      categoryLabel: "毕业状态",
      extract: (t) => (t.isUngraduated ? "在校未毕业" : "已毕业"),
    },
    {
      key: "major_category",
      categoryLabel: "专业大类",
      extract: (t) => cleanText(t.majorCategory) || null,
    },
    {
      key: "education",
      categoryLabel: "学历层次",
      extract: (t) => cleanText(t.education) || null,
    },
    {
      key: "school_tag",
      categoryLabel: "院校层次",
      extract: (t) => cleanText(t.schoolTag) || null,
    },
    {
      key: "cert_status",
      categoryLabel: "教资状态",
      extract: (t) => cleanText(t.certStatus) || null,
    },
    {
      key: "is_local",
      categoryLabel: "生源地",
      extract: (t) =>
        t.isLocal === null || t.isLocal === undefined ? null : t.isLocal ? "本地" : "外地",
    },
    {
      key: "channel",
      categoryLabel: "招聘渠道",
      extract: (t) => cleanText(t.channel) || null,
    },
    {
      key: "civil_plan",
      categoryLabel: "考公考编意向",
      extract: (t) => formatCivilServiceLabel(t.hasCivilServicePlan),
    },
    {
      key: "age_band",
      categoryLabel: "年龄段",
      extract: (t) => formatAgeBand(t.age),
    },
  ];

  const backgroundContrast = buildContrastRows(pool, positiveSet, negativeSet, bgDimensions, 2, 8);
  const gpiComparison = showSensitiveGpi
    ? buildGpiComparison(pool, positiveSet, negativeSet)
    : null;

  const crossDims = buildCrossDimensions(showSensitiveGpi);
  const crossRows: CrossPatternRow[] = [];
  let suppressedCount = 0;
  for (const dim of crossDims) {
    const buckets = new Map<string, { label: string; total: number; pos: number; neg: number }>();
    for (const t of pool) {
      const label = dim.extract(t);
      if (!label) continue;
      const b = buckets.get(label) || { label, total: 0, pos: 0, neg: 0 };
      b.total += 1;
      if (positiveSet.has(t)) b.pos += 1;
      if (negativeSet.has(t)) b.neg += 1;
      buckets.set(label, b);
    }
    for (const b of buckets.values()) {
      if (b.total < MIN_PORTRAIT_SAMPLE) {
        suppressedCount += 1;
        continue;
      }
      crossRows.push({
        key: `${dim.key}::${b.label}`,
        categoryLabel: dim.categoryLabel,
        label: b.label,
        total: b.total,
        positiveCount: b.pos,
        negativeCount: b.neg,
        positiveRate: pct(b.pos, b.total),
        negativeRate: pct(b.neg, b.total),
        gapVsBaseline: 0,
        isGpiCross: dim.isGpiCross,
      });
    }
  }

  const risk = crossRows
    .filter(
      (r) =>
        r.negativeCount > 0 &&
        r.negativeRate > baselineNegativeRate &&
        !(r.positiveRate > baselinePositiveRate && r.positiveRate >= r.negativeRate)
    )
    .map((r) => ({ ...r, gapVsBaseline: Number((r.negativeRate - baselineNegativeRate).toFixed(1)) }))
    .sort(
      (a, b) =>
        b.gapVsBaseline - a.gapVsBaseline ||
        Number(b.isGpiCross) - Number(a.isGpiCross) ||
        b.negativeRate - a.negativeRate ||
        b.total - a.total
    )
    .slice(0, 5);

  const riskKeys = new Set(risk.map((r) => r.key));
  const positive = crossRows
    .filter((r) => !riskKeys.has(r.key) && r.positiveCount > 0 && r.positiveRate > baselinePositiveRate)
    .map((r) => ({ ...r, gapVsBaseline: Number((r.positiveRate - baselinePositiveRate).toFixed(1)) }))
    .sort(
      (a, b) =>
        b.gapVsBaseline - a.gapVsBaseline ||
        Number(b.isGpiCross) - Number(a.isGpiCross) ||
        b.positiveRate - a.positiveRate ||
        b.total - a.total
    )
    .slice(0, 5);

  const actionHints = buildOutcomeActionHints({
    mode,
    positiveLabel,
    negativeLabel,
    poolCount,
    backgroundContrast,
    gpiComparison,
    crossPositive: positive,
    crossRisk: risk,
    shortChurnDays,
  });

  return {
    mode,
    poolCount,
    positiveCount,
    negativeCount,
    positiveLabel,
    negativeLabel,
    baselinePositiveRate,
    baselineNegativeRate,
    canCompareGroups,
    backgroundContrast,
    gpiComparison,
    crossCombinations: {
      positive,
      risk,
      suppressedCount,
    },
    actionHints,
  };
}

function classifyExamOutcome(t: HiringPortraitTeacherInput): "positive" | "negative" | null {
  if (t.finalDecisionStatus === "通过" || POST_EXAM_PASS_STAGES.has(t.stage)) return "positive";
  if (
    t.stage === "职前淘汰" ||
    t.stage === "二培待分班" ||
    t.finalDecisionStatus === "不通过" ||
    t.finalDecisionStatus === "二培"
  ) {
    return "negative";
  }
  const results = (t.finalExams || []).map((e) => (e.result || "").trim()).filter(Boolean);
  if (results.length > 0) {
    if (results.some((r) => r === "不通过" || r === "二培" || r === "暂不录用")) return "negative";
    if (results.some((r) => r === "通过" || r === "跨项目转岗推荐")) return "positive";
  }
  return null;
}

// 先按账号和项目限定范围。只识别完整的财年季度前缀，不根据姓名或培训期次推断来源。
export function selectHiringBatch<T extends {candidateCode: string; finalExams: unknown[]}>(rows: T[], batch: string) {
  const prefix = (row: T) => /^(FY[0-9]{2}Q[1-4])-.+/.exec(row.candidateCode)?.[1];
  const options = Array.from(new Set(rows.map(prefix).filter((v): v is string => !!v))).sort().reverse();
  const teachers = batch ? rows.filter(row => prefix(row) === batch) : rows;
  return { options, teachers, evaluated: teachers.filter(t => t.finalExams.length > 0).length };
}

export function buildHiringPortrait(input: HiringPortraitInput): HiringPortraitResult {
  const teachers = Array.isArray(input.teachers) ? input.teachers : [];
  const churnRecords = Array.isArray(input.churnRecords) ? input.churnRecords : [];
  const showSensitiveGpi = input.showSensitiveGpi === true;
  const shortChurnDays =
    typeof input.shortChurnDays === "number" && Number.isFinite(input.shortChurnDays)
      ? input.shortChurnDays
      : DEFAULT_PORTRAIT_SHORT_CHURN_DAYS;

  const today = input.today ?? businessDate();
  const pool = teachers.filter(t => hasStarted(t, today));
  const earlyExits = new Set<HiringPortraitTeacherInput>();
  const observed = pool.filter(t => {
    const result = retentionAt([t], shortChurnDays, today);
    if (result.left) earlyExits.add(t);
    return result.sample > 0;
  });
  const totalTeachers = teachers.length;
  const onboardedCount = pool.length;
  const regularizedCount = pool.filter(isSuccess).length;
  const shortChurnCount = earlyExits.size;
  const regularChurnCount = observed.filter(t => t.churnRecord && !earlyExits.has(t)).length;
  const closedLoopCount = pool.filter((t) => CLOSED_OUTCOME_SET.has(t.stage)).length;
  const gpiAssessedCount = teachers.filter(hasMeaningfulAssessment).length;
  const gpiScoredCount = teachers.filter((t) => hasNumericGpiScore(t.assessment)).length;
  const gpiCoveragePct = pct(gpiScoredCount, totalTeachers);
  const unlinkedChurnCount = churnRecords.filter((c) => c.teacherId == null).length;

  let maturityLevel: HiringPortraitMaturityLevel;
  let maturityLabel: string;
  if (Math.min(closedLoopCount, observed.length) < MIN_PORTRAIT_SAMPLE) {
    maturityLevel = "initial";
    maturityLabel = "起步积累中";
  } else if (Math.min(closedLoopCount, observed.length) < 20) {
    maturityLevel = "developing";
    maturityLabel = "正在积累，可初步参考";
  } else {
    maturityLevel = "ready";
    maturityLabel = "积累较充分，可定期参考";
  }

  const sampleSummary: HiringPortraitSampleSummary = {
    totalTeachers,
    onboardedCount,
    observedCount: observed.length,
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
  const { rows: patterns, suppressedPatternCount } = buildPatternRows(observed, earlyExits, dimensions);

  const observedRegularizedCount = observed.filter(isSuccess).length;
  const baselineShortChurnRate = pct(shortChurnCount, observed.length);
  const baselineRegularizedRate = pct(observedRegularizedCount, observed.length);

  // 离职风险榜：仅纳入 90 天内离职率高于整体基准且非高留任主导的组，按离职率与超出基准差值排序
  const churnSignals = patterns
    .filter(
      (row) =>
        row.shortChurnCount > 0 &&
        row.shortChurnRate > baselineShortChurnRate &&
        !(row.regularizedRate > baselineRegularizedRate && row.regularizedRate >= row.shortChurnRate)
    )
    .sort((a, b) => {
      const gapA = a.shortChurnRate - baselineShortChurnRate;
      const gapB = b.shortChurnRate - baselineShortChurnRate;
      return (
        b.shortChurnRate - a.shortChurnRate ||
        gapB - gapA ||
        b.shortChurnCount - a.shortChurnCount ||
        b.total - a.total
      );
    })
    .slice(0, 6);

  // 两榜按 row.key 严格互斥，避免同一群体同时出现在红绿两榜引发矛盾建议
  const churnKeySet = new Set(churnSignals.map((row) => row.key));
  const successSignals = patterns
    .filter(
      (row) =>
        !churnKeySet.has(row.key) &&
        row.regularizedCount > 0 &&
        row.regularizedRate > baselineRegularizedRate
    )
    .sort(
      (a, b) =>
        b.regularizedRate - a.regularizedRate ||
        b.regularizedCount - a.regularizedCount ||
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

  const retentionPosSet = new Set<HiringPortraitTeacherInput>(observed.filter(isSuccess));
  const retentionNegSet = new Set<HiringPortraitTeacherInput>(
    observed.filter((t) => earlyExits.has(t) || t.stage === "试用期淘汰")
  );
  const retentionPortrait = buildOutcomeCommonalityPortrait({
    mode: "retention",
    pool: observed,
    positiveSet: retentionPosSet,
    negativeSet: retentionNegSet,
    positiveLabel: "稳定转正组",
    negativeLabel: `${shortChurnDays} 天内流失组`,
    showSensitiveGpi,
    shortChurnDays,
  });

  const examPool: HiringPortraitTeacherInput[] = [];
  const examPosSet = new Set<HiringPortraitTeacherInput>();
  const examNegSet = new Set<HiringPortraitTeacherInput>();
  for (const t of teachers) {
    const verdict = classifyExamOutcome(t);
    if (!verdict) continue;
    examPool.push(t);
    if (verdict === "positive") examPosSet.add(t);
    else examNegSet.add(t);
  }
  const examPortrait = buildOutcomeCommonalityPortrait({
    mode: "exam",
    pool: examPool,
    positiveSet: examPosSet,
    negativeSet: examNegSet,
    positiveLabel: "终试通过组",
    negativeLabel: "终试未通过/二培组",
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
    portraits: {
      retention: retentionPortrait,
      exam: examPortrait,
    },
    showSensitiveGpi,
    shortChurnDays,
  };
}
