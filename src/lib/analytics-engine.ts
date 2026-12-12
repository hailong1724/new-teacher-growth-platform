export interface TeacherAnalyticsInput {
  id: string;
  name: string;
  stage: string;
  project: string;
  schoolTag: string;
  education: string;
  majorCategory: string;
  isUngraduated: boolean;
  certStatus: string;
  channel: string;
  isLocal: boolean;
  mentorName: string;
  isExcellent: boolean;
  assessment: {
    gpiRecommendation: string;
    gpiRiskLevel: string;
    gpiBaseScore: number;
    gpiStressScore: number;
    gpiWillpowerScore: number;
    gpiEmpathyScore: number;
    gpiLearningScore: number;
    gpiRiskDetailsJson: string;
    gpiCompetencyJson: string;
    gpiValuesJson: string;
  } | null;
  preService: {
    totalPoints: number;
    subjectTestScore: number | null;
  } | null;
  finalExams: Array<{
    grade: string;
  }>;
  teachingMetrics: Array<{
    trialConversionRate: number;
  }>;
}

export type CohortScopeKey = "all_onboarded" | "closed_only" | "full_lifecycle";

export interface CohortScopeMeta {
  key: CohortScopeKey;
  label: string;
  shortLabel: string;
  description: string;
  stages: string[];
  isNegativeOutcome: (stage: string) => boolean;
}

export const COHORT_SCOPES: Record<CohortScopeKey, CohortScopeMeta> = {
  all_onboarded: {
    key: "all_onboarded",
    label: "全部已入职新师（含试用期）",
    shortLabel: "全部已入职",
    description: "统计所有已办入职的新师（含试用期、已转正、已离职及试用期淘汰）",
    stages: ["岗前培训中", "项目试用期", "独立阶段", "短期离职", "常规离职", "试用期淘汰"],
    isNegativeOutcome: (stage) => ["短期离职", "常规离职", "试用期淘汰"].includes(stage),
  },
  closed_only: {
    key: "closed_only",
    label: "只看已有结果的新师（不含试用期）",
    shortLabel: "只看已有结果",
    description: "只算已转正和已离职/淘汰的新师，不算还在试用期的人，转正率更准确",
    stages: ["独立阶段", "短期离职", "常规离职", "试用期淘汰"],
    isNegativeOutcome: (stage) => ["短期离职", "常规离职", "试用期淘汰"].includes(stage),
  },
  full_lifecycle: {
    key: "full_lifecycle",
    label: "算上职前淘汰的全部新师",
    shortLabel: "含职前淘汰",
    description: "把职前培训淘汰和入职后离职/淘汰合在一起看，方便对比招录筛选效果",
    stages: ["职前淘汰", "岗前培训中", "项目试用期", "独立阶段", "短期离职", "常规离职", "试用期淘汰"],
    isNegativeOutcome: (stage) =>
      ["职前淘汰", "短期离职", "常规离职", "试用期淘汰"].includes(stage),
  },
};

export interface AnalyticsDimensionDef {
  key: string;
  label: string;
  group: "background" | "gpi" | "preservice" | "mentorship";
  groupLabel: string;
  extract: (t: TeacherAnalyticsInput, pointsThreshold?: number) => string;
}

export function safeParseScoreMap(jsonStr?: string | null): Record<string, number> {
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

const MISSING_BUCKET_VALUES = new Set(["未录入", "暂无数据", "未分配", "未参评", "未填"]);

function getTopValueLabel(jsonStr?: string | null): string {
  const map = safeParseScoreMap(jsonStr);
  const entries = Object.entries(map);
  if (entries.length === 0) return "未录入";
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

export const ANALYTICS_DIMENSIONS: AnalyticsDimensionDef[] = [
  // 1. 基础背景与招聘
  {
    key: "school_tag",
    label: "学校标签",
    group: "background",
    groupLabel: "基础背景与招聘",
    extract: (t) => t.schoolTag || "未填",
  },
  {
    key: "education",
    label: "学历层次",
    group: "background",
    groupLabel: "基础背景与招聘",
    extract: (t) => t.education || "未填",
  },
  {
    key: "major_category",
    label: "专业类别",
    group: "background",
    groupLabel: "基础背景与招聘",
    extract: (t) => t.majorCategory || "未填",
  },
  {
    key: "ungraduated",
    label: "毕业状态",
    group: "background",
    groupLabel: "基础背景与招聘",
    extract: (t) => (t.isUngraduated ? "在校未毕业" : "已毕业"),
  },
  {
    key: "cert_status",
    label: "教资状态",
    group: "background",
    groupLabel: "基础背景与招聘",
    extract: (t) => t.certStatus || "未填",
  },
  {
    key: "channel",
    label: "招聘渠道",
    group: "background",
    groupLabel: "基础背景与招聘",
    extract: (t) => t.channel || "未填",
  },
  {
    key: "is_local",
    label: "生源地",
    group: "background",
    groupLabel: "基础背景与招聘",
    extract: (t) => (t.isLocal ? "本地常住" : "外地来京"),
  },
  {
    key: "project",
    label: "归属项目",
    group: "background",
    groupLabel: "基础背景与招聘",
    extract: (t) => t.project || "未填",
  },

  // 2. GPI 测评报告
  {
    key: "gpi_recommendation",
    label: "GPI 综合推荐等级",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => t.assessment?.gpiRecommendation || "未录入",
  },
  {
    key: "gpi_risk_level",
    label: "GPI 心理风险等级",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => (t.assessment?.gpiRiskLevel ? `${t.assessment.gpiRiskLevel}风险` : "未录入"),
  },
  {
    key: "gpi_base_band",
    label: "GPI 教师基础分",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      const s = t.assessment?.gpiBaseScore;
      if (typeof s !== "number") return "未录入";
      if (s < 6.0) return "< 6.0";
      if (s < 7.5) return "6.0–7.4";
      return "≥ 7.5";
    },
  },
  {
    key: "gpi_stress_band",
    label: "GPI 抗压性",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      const s = t.assessment?.gpiStressScore;
      if (typeof s !== "number") return "未录入";
      if (s < 4.5) return "< 4.5 偏弱";
      if (s < 7.0) return "4.5–6.9 适中";
      return "≥ 7.0 强";
    },
  },
  {
    key: "gpi_willpower_band",
    label: "GPI 意志力",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      const s = t.assessment?.gpiWillpowerScore;
      if (typeof s !== "number") return "未录入";
      if (s < 4.5) return "< 4.5 偏弱";
      if (s < 7.0) return "4.5–6.9 适中";
      return "≥ 7.0 强";
    },
  },
  {
    key: "gpi_empathy_band",
    label: "GPI 同理心",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      const s = t.assessment?.gpiEmpathyScore;
      if (typeof s !== "number") return "未录入";
      if (s < 7.0) return "< 7.0";
      if (s < 8.5) return "7.0–8.4";
      return "≥ 8.5";
    },
  },
  {
    key: "gpi_learning_band",
    label: "GPI 敏锐学习",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      const s = t.assessment?.gpiLearningScore;
      if (typeof s !== "number") return "未录入";
      if (s < 6.0) return "< 6.0";
      if (s < 7.5) return "6.0–7.4";
      return "≥ 7.5";
    },
  },
  {
    key: "gpi_anxiety_band",
    label: "GPI 风险项·*焦虑",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      if (!t.assessment) return "未录入";
      const val = safeParseScoreMap(t.assessment.gpiRiskDetailsJson)["*焦虑"];
      if (typeof val !== "number") return "未录入";
      if (val >= 4.5) return "≥ 4.5 偏高";
      if (val >= 2.5) return "2.5–4.4 中等";
      return "< 2.5 平稳";
    },
  },
  {
    key: "gpi_emotion_band",
    label: "GPI 风险项·*过度情绪化",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      if (!t.assessment) return "未录入";
      const val = safeParseScoreMap(t.assessment.gpiRiskDetailsJson)["*过度情绪化"];
      if (typeof val !== "number") return "未录入";
      return val >= 3.0 ? "≥ 3.0 偏高" : "< 3.0 平稳";
    },
  },
  {
    key: "gpi_result_drive_band",
    label: "GPI 胜任力·结果驱动",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      if (!t.assessment) return "未录入";
      const val = safeParseScoreMap(t.assessment.gpiCompetencyJson)["结果驱动"];
      if (typeof val !== "number") return "未录入";
      if (val < 5.0) return "< 5.0 偏弱";
      if (val < 7.0) return "5.0–6.9 适中";
      return "≥ 7.0 强";
    },
  },
  {
    key: "gpi_value_top",
    label: "GPI 第一主导价值观",
    group: "gpi",
    groupLabel: "GPI 测评报告",
    extract: (t) => {
      if (!t.assessment) return "未录入";
      return getTopValueLabel(t.assessment.gpiValuesJson);
    },
  },

  // 3. 职前培训与终试
  {
    key: "preservice_points_band",
    label: "职前 3 日积分",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: (t, pointsThreshold = 50) => {
      const pts = t.preService?.totalPoints;
      if (typeof pts !== "number") return "未录入";
      if (pts < pointsThreshold) return `< ${pointsThreshold} 未达线`;
      if (pts <= pointsThreshold + 2) return `${pointsThreshold}–${pointsThreshold + 2} 达线`;
      return `≥ ${pointsThreshold + 3} 优秀`;
    },
  },
  {
    key: "subject_test_band",
    label: "学科功底测",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: (t) => {
      const score = t.preService?.subjectTestScore;
      if (typeof score !== "number") return "未录入";
      if (score < 80) return "< 80 分";
      if (score < 88) return "80–87 分";
      return "≥ 88 分";
    },
  },
  {
    key: "final_exam_grade",
    label: "终试等级",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: (t) => {
      const g = t.finalExams[0]?.grade?.trim();
      if (!g) return "未参评";
      if (g === "A" || g === "A-") return "A档(A/A-)";
      if (g === "B+" || g === "B" || g === "B-") return "B档(B+/B/B-)";
      return "C档及以下";
    },
  },

  // 4. 入职带教与业务转化
  {
    key: "mentor_name",
    label: "带教导师",
    group: "mentorship",
    groupLabel: "入职带教与业务转化",
    extract: (t) => t.mentorName || "未分配",
  },
  {
    key: "trial_conv_band",
    label: "体验课转化率",
    group: "mentorship",
    groupLabel: "入职带教与业务转化",
    extract: (t) => {
      const conv = t.teachingMetrics[0]?.trialConversionRate;
      if (typeof conv !== "number") return "暂无数据";
      if (conv < 35) return "< 35%";
      if (conv < 50) return "35%–49%";
      return "≥ 50%";
    },
  },
];

export function getDimensionCatalog() {
  return ANALYTICS_DIMENSIONS.map(({ key, label, group, groupLabel }) => ({
    key,
    label,
    group,
    groupLabel,
  }));
}

export function resolveCohortScope(scope?: string | null): CohortScopeMeta {
  if (scope === "closed_only") return COHORT_SCOPES.closed_only;
  if (scope === "full_lifecycle") return COHORT_SCOPES.full_lifecycle;
  return COHORT_SCOPES.all_onboarded;
}

export function resolveDimension(key: string): AnalyticsDimensionDef {
  return ANALYTICS_DIMENSIONS.find((d) => d.key === key) || ANALYTICS_DIMENSIONS[0];
}

export interface PivotRow {
  key1: string;
  key2: string;
  label: string;
  total: number;
  inProbation: number;
  regularized: number;
  excellent: number;
  churned: number;
  eliminated: number;
  negativeCount: number;
  negativeRate: number;
  regRate: number;
  avgConversion: number;
  lift: number;
  lowSample: boolean;
}

export interface PivotResult {
  scope: CohortScopeKey;
  scopeLabel: string;
  scopeDescription: string;
  dim1: { key: string; label: string; groupLabel: string };
  dim2: { key: string; label: string; groupLabel: string } | null;
  baseline: {
    total: number;
    inProbation: number;
    regularized: number;
    excellent: number;
    negativeCount: number;
    negativeRate: number;
    regRate: number;
  };
  rows: PivotRow[];
}

export function computePivotTable(
  teachers: TeacherAnalyticsInput[],
  dim1Key: string,
  dim2Key: string,
  cohortScope: string,
  pointsThreshold = 50
): PivotResult {
  const scopeMeta = resolveCohortScope(cohortScope);
  const dim1 = resolveDimension(dim1Key);
  const effectiveDim2 = dim2Key && dim2Key !== dim1.key ? ANALYTICS_DIMENSIONS.find((d) => d.key === dim2Key) || null : null;

  const pool = teachers.filter((t) => scopeMeta.stages.includes(t.stage));
  const baseInProbation = pool.filter((t) => t.stage === "项目试用期").length;
  const baseRegularized = pool.filter((t) => t.stage === "独立阶段").length;
  const baseExcellent = pool.filter((t) => t.isExcellent).length;
  const baseNegCount = pool.filter((t) => scopeMeta.isNegativeOutcome(t.stage)).length;
  const baseNegRate = pool.length ? Math.round((baseNegCount / pool.length) * 100) : 0;
  const baseRegRate = pool.length ? Math.round((baseRegularized / pool.length) * 100) : 0;

  const bucketMap = new Map<string, { key1: string; key2: string; items: TeacherAnalyticsInput[] }>();
  for (const t of pool) {
    const k1 = dim1.extract(t, pointsThreshold);
    const k2 = effectiveDim2 ? effectiveDim2.extract(t, pointsThreshold) : "";
    const mapKey = effectiveDim2 ? `${k1}__${k2}` : k1;
    const existing = bucketMap.get(mapKey);
    if (existing) {
      existing.items.push(t);
    } else {
      bucketMap.set(mapKey, { key1: k1, key2: k2, items: [t] });
    }
  }

  const rows: PivotRow[] = Array.from(bucketMap.values())
    .map(({ key1, key2, items }) => {
      const total = items.length;
      const inProbation = items.filter((t) => t.stage === "项目试用期").length;
      const regularized = items.filter((t) => t.stage === "独立阶段").length;
      const excellent = items.filter((t) => t.isExcellent).length;
      const churned = items.filter((t) =>
        ["短期离职", "常规离职", "试用期淘汰"].includes(t.stage)
      ).length;
      const eliminated = items.filter((t) => t.stage === "职前淘汰").length;
      const negativeCount = items.filter((t) => scopeMeta.isNegativeOutcome(t.stage)).length;
      const negativeRate = total ? Math.round((negativeCount / total) * 100) : 0;
      const regRate = total ? Math.round((regularized / total) * 100) : 0;
      const convs = items
        .map((t) => t.teachingMetrics[0]?.trialConversionRate)
        .filter((v): v is number => typeof v === "number" && v > 0);
      const avgConversion = convs.length
        ? Number((convs.reduce((a, b) => a + b, 0) / convs.length).toFixed(1))
        : 0;
      const lift =
        baseNegRate > 0
          ? Number((negativeRate / baseNegRate).toFixed(2))
          : negativeRate > 0
            ? 2
            : 0;

      return {
        key1,
        key2,
        label: effectiveDim2 ? `${key1} × ${key2}` : key1,
        total,
        inProbation,
        regularized,
        excellent,
        churned,
        eliminated,
        negativeCount,
        negativeRate,
        regRate,
        avgConversion,
        lift,
        lowSample: total < 5,
      };
    })
    .sort((a, b) => b.negativeRate - a.negativeRate || b.total - a.total);

  return {
    scope: scopeMeta.key,
    scopeLabel: scopeMeta.label,
    scopeDescription: scopeMeta.description,
    dim1: { key: dim1.key, label: dim1.label, groupLabel: dim1.groupLabel },
    dim2: effectiveDim2
      ? { key: effectiveDim2.key, label: effectiveDim2.label, groupLabel: effectiveDim2.groupLabel }
      : null,
    baseline: {
      total: pool.length,
      inProbation: baseInProbation,
      regularized: baseRegularized,
      excellent: baseExcellent,
      negativeCount: baseNegCount,
      negativeRate: baseNegRate,
      regRate: baseRegRate,
    },
    rows,
  };
}

export interface DiscoveredSignal {
  id: string;
  label: string;
  categoryLabel: string;
  dimension1: string;
  dimension2: string;
  targetValue1: string;
  targetValue2: string;
  total: number;
  negativeCount: number;
  regularized: number;
  rate: number;
  baselineRate: number;
  lift: number;
  lowSample: boolean;
}

const KEY_PAIR_SCANS: Array<[string, string]> = [
  ["major_category", "ungraduated"],
  ["gpi_stress_band", "ungraduated"],
  ["gpi_risk_level", "subject_test_band"],
  ["school_tag", "ungraduated"],
  ["gpi_anxiety_band", "gpi_stress_band"],
];

export function discoverSignificantFactors(
  teachers: TeacherAnalyticsInput[],
  cohortScope: string,
  pointsThreshold = 50
): {
  scope: CohortScopeKey;
  baselineNegativeRate: number;
  baselineRegRate: number;
  riskSignals: DiscoveredSignal[];
  strengthSignals: DiscoveredSignal[];
} {
  const scopeMeta = resolveCohortScope(cohortScope);
  const pool = teachers.filter((t) => scopeMeta.stages.includes(t.stage));
  const baseNegCount = pool.filter((t) => scopeMeta.isNegativeOutcome(t.stage)).length;
  const baseRegCount = pool.filter((t) => t.stage === "独立阶段").length;
  const baseNegRate = pool.length ? Math.round((baseNegCount / pool.length) * 100) : 0;
  const baseRegRate = pool.length ? Math.round((baseRegCount / pool.length) * 100) : 0;

  const candidates: Array<
    DiscoveredSignal & { negativeRate: number; regRate: number; regLift: number }
  > = [];
  const seen = new Set<string>();

  const scanBucketList = (dim1Key: string, dim2Key: string) => {
    const res = computePivotTable(teachers, dim1Key, dim2Key, scopeMeta.key, pointsThreshold);
    const dim1Def = resolveDimension(dim1Key);
    const dim2Def = dim2Key ? resolveDimension(dim2Key) : null;
    for (const row of res.rows) {
      if (MISSING_BUCKET_VALUES.has(row.key1)) continue;
      if (dim2Def && MISSING_BUCKET_VALUES.has(row.key2)) continue;
      if (row.total === 0) continue;

      const sigId = `${dim1Key}::${row.key1}__${dim2Key}::${row.key2}`;
      if (seen.has(sigId)) continue;
      seen.add(sigId);

      const categoryLabel = dim2Def
        ? `${dim1Def.label} × ${dim2Def.label}`
        : `${dim1Def.groupLabel} · ${dim1Def.label}`;
      const regLift =
        baseRegRate > 0 ? Number((row.regRate / baseRegRate).toFixed(2)) : row.regRate > 0 ? 2 : 0;

      candidates.push({
        id: sigId,
        label: dim2Def ? `${dim1Def.label}:${row.key1} × ${dim2Def.label}:${row.key2}` : `${dim1Def.label}：${row.key1}`,
        categoryLabel,
        dimension1: dim1Key,
        dimension2: dim2Key,
        targetValue1: row.key1,
        targetValue2: row.key2,
        total: row.total,
        negativeCount: row.negativeCount,
        regularized: row.regularized,
        rate: row.negativeRate,
        baselineRate: baseNegRate,
        lift: row.lift,
        lowSample: row.lowSample,
        negativeRate: row.negativeRate,
        regRate: row.regRate,
        regLift,
      });
    }
  };

  for (const dim of ANALYTICS_DIMENSIONS) {
    scanBucketList(dim.key, "");
  }
  for (const [d1, d2] of KEY_PAIR_SCANS) {
    scanBucketList(d1, d2);
  }

  const riskSignals = candidates
    .filter((c) => c.negativeCount > 0 && c.negativeRate > baseNegRate)
    .sort((a, b) => b.lift - a.lift || b.negativeCount - a.negativeCount || b.total - a.total)
    .slice(0, 6)
    .map(({ negativeRate: _nr, regRate: _rr, regLift: _rl, ...rest }) => rest);

  const strengthSignals = candidates
    .filter((c) => c.regularized > 0 && c.regRate >= baseRegRate)
    .sort((a, b) => b.regRate - a.regRate || b.regularized - a.regularized || b.total - a.total)
    .slice(0, 6)
    .map(({ negativeRate: _nr, regRate, regLift, ...rest }) => ({
      ...rest,
      rate: regRate,
      baselineRate: baseRegRate,
      lift: regLift,
    }));

  return {
    scope: scopeMeta.key,
    baselineNegativeRate: baseNegRate,
    baselineRegRate: baseRegRate,
    riskSignals,
    strengthSignals,
  };
}

export interface GpiDimensionStat {
  dimension: string;
  category: "core" | "risk" | "competency" | "values";
  retainedAvg: number;
  probationAvg: number;
  lostAvg: number;
  diff: number;
  absDiff: number;
  pivotDimKey: string | null;
}

export interface GpiCategoryBreakdown {
  label: string;
  total: number;
  regularized: number;
  probation: number;
  lost: number;
  regRate: number;
  lostRate: number;
}

export interface GpiDeepAnalysis {
  assessedCount: number;
  retainedCount: number;
  probationCount: number;
  lostCount: number;
  core: GpiDimensionStat[];
  riskItems: GpiDimensionStat[];
  competencies: GpiDimensionStat[];
  values: GpiDimensionStat[];
  topPredictors: GpiDimensionStat[];
  byRecommendation: GpiCategoryBreakdown[];
  byRiskLevel: GpiCategoryBreakdown[];
}

const GPI_PIVOT_LINK: Record<string, string> = {
  教师基础分: "gpi_base_band",
  抗压性: "gpi_stress_band",
  意志力: "gpi_willpower_band",
  同理心: "gpi_empathy_band",
  敏锐学习: "gpi_learning_band",
  "*焦虑": "gpi_anxiety_band",
  "*过度情绪化": "gpi_emotion_band",
  结果驱动: "gpi_result_drive_band",
};

function avgNums(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
}

export function computeGpiDeepAnalysis(teachers: TeacherAnalyticsInput[]): GpiDeepAnalysis {
  const assessed = teachers.filter((t) => t.assessment !== null);
  const retained = assessed.filter((t) => t.stage === "独立阶段" || t.isExcellent);
  const probation = assessed.filter((t) => t.stage === "项目试用期");
  const lost = assessed.filter((t) =>
    ["短期离职", "常规离职", "试用期淘汰", "职前淘汰"].includes(t.stage)
  );

  const coreDefs: Array<{ label: string; pick: (a: NonNullable<TeacherAnalyticsInput["assessment"]>) => number }> = [
    { label: "教师基础分", pick: (a) => a.gpiBaseScore },
    { label: "抗压性", pick: (a) => a.gpiStressScore },
    { label: "意志力", pick: (a) => a.gpiWillpowerScore },
    { label: "同理心", pick: (a) => a.gpiEmpathyScore },
    { label: "敏锐学习", pick: (a) => a.gpiLearningScore },
  ];

  const core: GpiDimensionStat[] = coreDefs.map((d) => {
    const rAvg = avgNums(retained.map((t) => d.pick(t.assessment!)));
    const pAvg = avgNums(probation.map((t) => d.pick(t.assessment!)));
    const lAvg = avgNums(lost.map((t) => d.pick(t.assessment!)));
    const diff = Number((rAvg - lAvg).toFixed(2));
    return {
      dimension: d.label,
      category: "core",
      retainedAvg: rAvg,
      probationAvg: pAvg,
      lostAvg: lAvg,
      diff,
      absDiff: Number(Math.abs(diff).toFixed(2)),
      pivotDimKey: GPI_PIVOT_LINK[d.label] || null,
    };
  });

  const buildJsonStats = (
    category: "risk" | "competency" | "values",
    pickJson: (a: NonNullable<TeacherAnalyticsInput["assessment"]>) => string,
    higherIsRisk: boolean
  ): GpiDimensionStat[] => {
    const keySet = new Set<string>();
    const parsedByTeacher = new Map<string, Record<string, number>>();
    for (const t of assessed) {
      const m = safeParseScoreMap(pickJson(t.assessment!));
      parsedByTeacher.set(t.id, m);
      for (const k of Object.keys(m)) keySet.add(k);
    }
    const pickVals = (list: TeacherAnalyticsInput[], key: string) =>
      list
        .map((t) => parsedByTeacher.get(t.id)?.[key])
        .filter((v): v is number => typeof v === "number");

    return Array.from(keySet)
      .map((dimKey) => {
        const rAvg = avgNums(pickVals(retained, dimKey));
        const pAvg = avgNums(pickVals(probation, dimKey));
        const lAvg = avgNums(pickVals(lost, dimKey));
        const diff = higherIsRisk
          ? Number((lAvg - rAvg).toFixed(2))
          : Number((rAvg - lAvg).toFixed(2));
        return {
          dimension: dimKey,
          category,
          retainedAvg: rAvg,
          probationAvg: pAvg,
          lostAvg: lAvg,
          diff,
          absDiff: Number(Math.abs(diff).toFixed(2)),
          pivotDimKey:
            category === "values" ? "gpi_value_top" : GPI_PIVOT_LINK[dimKey] || null,
        };
      })
      .sort((a, b) => (higherIsRisk ? b.diff - a.diff : b.absDiff - a.absDiff));
  };

  const riskItems = buildJsonStats("risk", (a) => a.gpiRiskDetailsJson, true);
  const competencies = buildJsonStats("competency", (a) => a.gpiCompetencyJson, false);
  const values = buildJsonStats("values", (a) => a.gpiValuesJson, false);

  const topPredictors = [...riskItems, ...competencies, ...values]
    .filter((s) => s.absDiff > 0)
    .sort((a, b) => b.absDiff - a.absDiff)
    .slice(0, 6);

  const makeBreakdown = (labels: string[], pick: (a: NonNullable<TeacherAnalyticsInput["assessment"]>) => string): GpiCategoryBreakdown[] =>
    labels.map((label) => {
      const sub = assessed.filter((t) => pick(t.assessment!) === label);
      const regCount = sub.filter((t) => t.stage === "独立阶段").length;
      const probCount = sub.filter((t) => t.stage === "项目试用期").length;
      const lostCount = sub.filter((t) =>
        ["短期离职", "常规离职", "试用期淘汰", "职前淘汰"].includes(t.stage)
      ).length;
      const total = sub.length;
      return {
        label,
        total,
        regularized: regCount,
        probation: probCount,
        lost: lostCount,
        regRate: total ? Math.round((regCount / total) * 100) : 0,
        lostRate: total ? Math.round((lostCount / total) * 100) : 0,
      };
    });

  return {
    assessedCount: assessed.length,
    retainedCount: retained.length,
    probationCount: probation.length,
    lostCount: lost.length,
    core,
    riskItems,
    competencies,
    values,
    topPredictors,
    byRecommendation: makeBreakdown(["强烈推荐", "比较推荐", "谨慎推荐", "不推荐"], (a) => a.gpiRecommendation),
    byRiskLevel: makeBreakdown(["低", "中", "高"], (a) => a.gpiRiskLevel),
  };
}

export interface SavedMetricRuleInput {
  id: string;
  name: string;
  dimension1: string;
  dimension2: string;
  targetValue1: string;
  targetValue2: string;
  cohortScope: string;
  focusTarget: string;
  scope?: string;
  ownerId?: string;
  note: string;
  createdBy: string;
  createdAt: Date | string;
}

export interface EvaluatedSavedMetric {
  id: string;
  name: string;
  dimension1: string;
  dimension2: string;
  dim1Label: string;
  dim2Label: string;
  targetValue1: string;
  targetValue2: string;
  cohortScope: CohortScopeKey;
  cohortScopeLabel: string;
  focusTarget: string;
  scope: string;
  ownerId: string;
  note: string;
  createdBy: string;
  total: number;
  inProbation: number;
  regularized: number;
  negativeCount: number;
  negativeRate: number;
  regRate: number;
  baselineNegativeRate: number;
  baselineRegRate: number;
  lift: number;
  lowSample: boolean;
  matchedTeachers: Array<{ id: string; name: string; stage: string; project: string }>;
}

export function evaluateSavedMetrics(
  teachers: TeacherAnalyticsInput[],
  savedRules: SavedMetricRuleInput[],
  pointsThreshold = 50
): EvaluatedSavedMetric[] {
  return savedRules.map((rule) => {
    const scopeMeta = resolveCohortScope(rule.cohortScope);
    const dim1 = resolveDimension(rule.dimension1);
    const dim2 = rule.dimension2 ? ANALYTICS_DIMENSIONS.find((d) => d.key === rule.dimension2) || null : null;

    const pool = teachers.filter((t) => scopeMeta.stages.includes(t.stage));
    const baseNegCount = pool.filter((t) => scopeMeta.isNegativeOutcome(t.stage)).length;
    const baseRegCount = pool.filter((t) => t.stage === "独立阶段").length;
    const baseNegRate = pool.length ? Math.round((baseNegCount / pool.length) * 100) : 0;
    const baseRegRate = pool.length ? Math.round((baseRegCount / pool.length) * 100) : 0;

    const matched = pool.filter((t) => {
      if (dim1.extract(t, pointsThreshold) !== rule.targetValue1) return false;
      if (dim2 && rule.targetValue2 && dim2.extract(t, pointsThreshold) !== rule.targetValue2) return false;
      return true;
    });

    const total = matched.length;
    const inProbation = matched.filter((t) => t.stage === "项目试用期").length;
    const regularized = matched.filter((t) => t.stage === "独立阶段").length;
    const negativeCount = matched.filter((t) => scopeMeta.isNegativeOutcome(t.stage)).length;
    const negativeRate = total ? Math.round((negativeCount / total) * 100) : 0;
    const regRate = total ? Math.round((regularized / total) * 100) : 0;

    const lift =
      rule.focusTarget === "retention"
        ? baseRegRate > 0
          ? Number((regRate / baseRegRate).toFixed(2))
          : regRate > 0
            ? 2
            : 0
        : baseNegRate > 0
          ? Number((negativeRate / baseNegRate).toFixed(2))
          : negativeRate > 0
            ? 2
            : 0;

    return {
      id: rule.id,
      name: rule.name,
      dimension1: rule.dimension1,
      dimension2: rule.dimension2,
      dim1Label: dim1.label,
      dim2Label: dim2?.label || "",
      targetValue1: rule.targetValue1,
      targetValue2: rule.targetValue2,
      cohortScope: scopeMeta.key,
      cohortScopeLabel: scopeMeta.shortLabel,
      focusTarget: rule.focusTarget,
      scope: rule.scope || "official",
      ownerId: rule.ownerId || "",
      note: rule.note,
      createdBy: rule.createdBy,
      total,
      inProbation,
      regularized,
      negativeCount,
      negativeRate,
      regRate,
      baselineNegativeRate: baseNegRate,
      baselineRegRate: baseRegRate,
      lift,
      lowSample: total < 5,
      matchedTeachers: matched.map((t) => ({
        id: t.id,
        name: t.name,
        stage: t.stage,
        project: t.project,
      })),
    };
  });
}

export interface DynamicTrackingBadge {
  ruleId: string;
  label: string;
  focusTarget: "churn" | "retention";
  severity: "high" | "positive";
}

export function getTeacherMatchedTrackingBadges(
  teacher: TeacherAnalyticsInput,
  savedRules: SavedMetricRuleInput[],
  pointsThreshold = 50
): DynamicTrackingBadge[] {
  const badges: DynamicTrackingBadge[] = [];
  for (const rule of savedRules) {
    // 仅官方全局追踪指标可反写至新师档案标签；个人收藏指标绝不污染全局档案
    if (rule.scope && rule.scope !== "official") continue;
    const dim1 = resolveDimension(rule.dimension1);
    if (dim1.extract(teacher, pointsThreshold) !== rule.targetValue1) continue;

    if (rule.dimension2 && rule.targetValue2) {
      const dim2 = ANALYTICS_DIMENSIONS.find((d) => d.key === rule.dimension2);
      if (!dim2 || dim2.extract(teacher, pointsThreshold) !== rule.targetValue2) continue;
    }

    if (rule.focusTarget === "retention") {
      badges.push({
        ruleId: rule.id,
        label: `高留存特征：${rule.name}`,
        focusTarget: "retention",
        severity: "positive",
      });
    } else {
      badges.push({
        ruleId: rule.id,
        label: `重点关注：${rule.name}`,
        focusTarget: "churn",
        severity: "high",
      });
    }
  }
  return badges;
}
