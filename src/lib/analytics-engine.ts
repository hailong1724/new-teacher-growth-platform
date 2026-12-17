import { monthState } from "./month-report";
import { businessDate, hasStarted } from "./retention";
import { OFFER_WITHDRAWN } from "./offer-withdrawal";
import type { TrainingEvidence } from "./preservice-evidence";
import type { TerminalDossier } from "./terminal-dossier";

type AdmissionProfile = Parameters<typeof hasStarted>[0] & {
  cohortId: string | null; trainingRound: number;
  enrollments: { id: string; cohortId: string; round: number; createdAt: Date }[];
  admissionApprovals: { id: string; gate: string; decision: string; enrollmentId: string | null; round: number; createdAt: Date }[];
  careerEvents: { kind: string; source: string }[];
};

// 按人计数，批准与其生成的录用事件只算一次。仅凭状态或孤立事件不能认领旧批次。
export function admissionCounts(people: AdmissionProfile[], today: string) {
  let confirmed = 0, withdrawn = 0, pendingOrStarted = 0, unverified = 0, missingEvent = 0;
  for (const person of people) {
    const current = person.enrollments.filter(e => e.cohortId === person.cohortId && e.round === person.trainingRound);
    const decisions = person.admissionApprovals.filter(a => a.gate === "principal" && a.decision === "通过");
    const matched = current.length === 1 ? decisions.filter(a =>
      a.enrollmentId === current[0].id && a.round === person.trainingRound &&
      a.createdAt >= current[0].createdAt && businessDate(a.createdAt) <= today) : [];
    const events = person.careerEvents.filter(e => e.kind === "录用");
    const active = person.stage === "待入职" || hasStarted(person, today);
    if (active) pendingOrStarted++;
    if (person.stage === OFFER_WITHDRAWN) withdrawn++;
    if (matched.length) {
      confirmed++;
      if (!matched.some(a => events.some(e => e.source === a.id))) missingEvent++;
    } else if (active || person.stage === OFFER_WITHDRAWN || decisions.length || events.length) unverified++;
  }
  return { confirmed, withdrawn, pendingOrStarted, unverified, missingEvent };
}

// 不选最后一票、不推断平均档级。档案已经核对了现项目、本期本轮、完整评分和正式审批。
export function summarizeExam(dossier: TerminalDossier) {
  const unavailable = "待核验";
  if (dossier.status !== "current") return { decision: unavailable, grade: unavailable };
  const decision = dossier.conclusion?.decision || unavailable;
  const grades = new Set(dossier.marks.map(mark => mark.grade.trim()));
  const [g] = grades;
  const grade = !g || [...grades].some(v => !["A", "A-", "B+", "B", "B-", "C"].includes(v))
    ? unavailable : grades.size > 1 ? "评委等级有分歧"
    : g.startsWith("A") ? "A档(A/A-)" : g.startsWith("B") ? "B档(B+/B/B-)" : "C档及以下";
  return { decision, grade };
}

// 各接口按月份倒序。仅统计已结束的业务月，最新完整月份未填不退回更早的有值月份。
type ConversionMonth = {period:string; trialConversionRate:number|null};
function lastConversion(rows:ConversionMonth[]|undefined,today:string) {
  return rows?.find(m=>monthState(m.period,today)==="closed")?.trialConversionRate;
}
export function meanConversion(rows: { teachingMetrics?: ConversionMonth[] }[],today=businessDate()) {
  const values = rows.map(t => lastConversion(t.teachingMetrics,today))
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return values.length
    ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1))
    : null;
}

export interface TeacherAnalyticsInput {
  id: string;
  name: string;
  stage: string;
  project: string;
  schoolTag: string;
  education: string;
  majorCategory: string;
  isUngraduated: boolean;
  graduationYear?: number;
  certStatus: string;
  channel: string;
  isLocal: boolean | null;
  mentorName: string;
  isExcellent: boolean;
  assessment: {
    gpiRecommendation: string;
    gpiRiskLevel: string;
    gpiBaseScore: number | null;
    gpiStressScore: number | null;
    gpiWillpowerScore: number | null;
    gpiEmpathyScore: number | null;
    gpiLearningScore: number | null;
    gpiRiskDetailsJson: string;
    gpiCompetencyJson: string;
    gpiValuesJson: string;
  } | null;
  preService: {
    totalPoints: number;
    subjectTestScore: number | null;
  } | null;
  training?: TrainingEvidence;
  examSummary?: ReturnType<typeof summarizeExam>;
  finalExams: Array<{
    grade: string;
  }>;
  teachingMetrics: ConversionMonth[];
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
    description: "仅比较当前独立阶段和入职后离职或淘汰的档案，排除在培人员",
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

export const MIN_GROUP_SIZE = 5;
const MISSING_BUCKET_VALUES = new Set(["", "待补录", "未知", "未录入", "暂无数据", "未分配", "未参评", "未填", "待核验", "评委等级有分歧"]);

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
    extract: (t) => (!t.graduationYear ? "未填" : t.isUngraduated ? "在校未毕业" : "已毕业"),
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
    extract: (t) => (t.isLocal == null ? "未录入" : t.isLocal ? "本地常住" : "外地来京"),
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
    label: "本轮记录积分（可能含预填）",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: t => t.training?.points==null ? "待核验" : t.training.points+" 分",
  },
  {
    key: "preservice_threshold",
    label: "本轮积分与本期分数线",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: t => t.training?.threshold ?? "待核验",
  },
  {
    key: "preservice_exam_entry",
    label: "本期本轮终试资格（按当前规则）",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: t => t.training?.entry ?? "待核验",
  },
  {
    key: "subject_test_band",
    label: "学科功底测",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: (t) => {
      const score = t.training?.subject;
      if (typeof score !== "number") return "未录入";
      if (score < 80) return "< 80 分";
      if (score < 88) return "80–87 分";
      return "≥ 88 分";
    },
  },
  {
    key: "final_exam_decision",
    label: "本期本轮终试正式结论",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: (t) => t.examSummary?.decision ?? "待核验",
  },
  {
    key: "final_exam_grade",
    label: "本期本轮评委等级（非正式结论）",
    group: "preservice",
    groupLabel: "职前培训与终试",
    extract: (t) => t.examSummary?.grade ?? "待核验",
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
    label: "最近已结束月份的体验课转化率",
    group: "mentorship",
    groupLabel: "入职带教与业务转化",
    extract: (t) => {
      const conv = lastConversion(t.teachingMetrics,businessDate());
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

// 只在显示时取舍精度；0 次事件与没有可比基线不是一回事。
function percent(n: number, total: number) {
  return total ? Number((100 * n / total).toFixed(2)) : 0;
}

function ratio(n: number, total: number, base: number, baseTotal: number) {
  return total && base && baseTotal ? Number(((n * baseTotal) / (total * base)).toFixed(2)) : null;
}

function comparable(total: number, population: number) {
  return total >= MIN_GROUP_SIZE && population - total >= MIN_GROUP_SIZE;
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
  avgConversion: number | null;
  lift: number | null;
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

function buildPivotTable(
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
  const baseNegRate = percent(baseNegCount, pool.length);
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
      const negativeRate = percent(negativeCount, total);
      const regRate = percent(regularized, total);
      const avgConversion = meanConversion(items);
      const lift = ratio(negativeCount, total, baseNegCount, pool.length);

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
        lowSample: total < MIN_GROUP_SIZE,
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

// 探索计算在服务端用完整分组；响应不含小组的名称、成员、人数和比率。
export function computePivotTable(...args: Parameters<typeof buildPivotTable>) {
  const result = buildPivotTable(...args);
  const rows = result.rows.filter(r => comparable(r.total, result.baseline.total));
  const baseline = result.baseline.total < MIN_GROUP_SIZE
    ? { total: null, inProbation: null, regularized: null, excellent: null, negativeCount: null,
        negativeRate: null, regRate: null }
    : result.baseline;
  return { ...result, baseline, rows, suppressed: rows.length !== result.rows.length };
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
  otherTotal: number;
  otherCount: number;
  gap: number;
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
  baselineNegativeRate: number | null;
  baselineRegRate: number | null;
  riskSignals: DiscoveredSignal[];
  strengthSignals: DiscoveredSignal[];
} {
  const scopeMeta = resolveCohortScope(cohortScope);
  const pool = teachers.filter((t) => scopeMeta.stages.includes(t.stage));
  const baseNegCount = pool.filter((t) => scopeMeta.isNegativeOutcome(t.stage)).length;
  const baseRegCount = pool.filter((t) => t.stage === "独立阶段").length;
  const baseNegRate = percent(baseNegCount, pool.length);
  const baseRegRate = percent(baseRegCount, pool.length);

  // 同一维度内剔除缺失值，以其余可比较人员为对照。这里只描述现状。
  const riskSignals: DiscoveredSignal[] = [];
  const strengthSignals: DiscoveredSignal[] = [];
  function scan(dim1:string, dim2="") {
    const result = buildPivotTable(teachers,dim1,dim2,scopeMeta.key,pointsThreshold);
    const rows = result.rows.filter(r => !MISSING_BUCKET_VALUES.has(r.key1.trim()) &&
      (!dim2 || !MISSING_BUCKET_VALUES.has(r.key2.trim())));
    const sum = (key:"total"|"negativeCount"|"regularized") => rows.reduce((n,r)=>n+r[key],0);
    const total = sum("total"), negative = sum("negativeCount"), independent = sum("regularized");
    const first = resolveDimension(dim1);
    const categoryLabel = dim2 ? first.label+" × "+resolveDimension(dim2).label : first.label;
    for (const row of rows) {
      const otherTotal = total-row.total;
      if (row.lowSample || otherTotal < MIN_GROUP_SIZE) continue;
      const append = (list:DiscoveredSignal[], count:number, otherCount:number) => {
        const rate = percent(count,row.total), baselineRate = percent(otherCount,otherTotal);
        if (count * otherTotal <= otherCount * row.total) return;
        list.push({
          id:JSON.stringify([dim1,dim2,row.key1,row.key2]), label:row.label, categoryLabel,
          dimension1:dim1, dimension2:dim2, targetValue1:row.key1, targetValue2:row.key2,
          total:row.total, negativeCount:row.negativeCount, regularized:row.regularized,
          rate, otherTotal, otherCount, baselineRate, gap:Number((100 * (count / row.total - otherCount / otherTotal)).toFixed(2)),
        });
      };
      append(riskSignals,row.negativeCount,negative-row.negativeCount);
      append(strengthSignals,row.regularized,independent-row.regularized);
    }
  }
  // 预填积分、不同方案分数线和资格特批不是可以直接比较的招聘特征。
  for (const dim of ANALYTICS_DIMENSIONS) if(!dim.key.startsWith("preservice_")) scan(dim.key);
  for (const [a,b] of KEY_PAIR_SCANS) scan(a,b);
  const top = (rows:DiscoveredSignal[]) => rows.sort((a,b)=>b.gap-a.gap || b.total-a.total).slice(0,6);
  return {
    scope: scopeMeta.key,
    baselineNegativeRate: pool.length >= MIN_GROUP_SIZE ? baseNegRate : null,
    baselineRegRate: pool.length >= MIN_GROUP_SIZE ? baseRegRate : null,
    riskSignals:top(riskSignals),
    strengthSignals:top(strengthSignals),
  };
}

export interface GpiDimensionStat {
  dimension: string;
  category: "core" | "risk" | "competency" | "values";
  retainedAvg: number;
  probationAvg: number | null;
  independentN: number;
  lostN: number;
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
  scoreCoverage: { dimension: string; count: number }[];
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

type Assessment = NonNullable<TeacherAnalyticsInput["assessment"]>;
const coreDefs: { label: string; pick: (a: Assessment) => number | null }[] = [
  { label: "教师基础分", pick: (a) => a.gpiBaseScore },
  { label: "抗压性", pick: (a) => a.gpiStressScore },
  { label: "意志力", pick: (a) => a.gpiWillpowerScore },
  { label: "同理心", pick: (a) => a.gpiEmpathyScore },
  { label: "敏锐学习", pick: (a) => a.gpiLearningScore },
];

// 初试评语、附件或空测评行不是评分。保留明确录入的 0，不猜测旧版默认值。
export function hasGpiData(a: Assessment | null) {
  return !!a && (coreDefs.some(d => Number.isFinite(d.pick(a))) ||
    [a.gpiRecommendation, a.gpiRiskLevel].some(v => !MISSING_BUCKET_VALUES.has(v.trim())) ||
    [a.gpiRiskDetailsJson, a.gpiCompetencyJson, a.gpiValuesJson].some(v => Object.keys(safeParseScoreMap(v)).length > 0));
}

export function computeGpiDeepAnalysis(teachers: TeacherAnalyticsInput[]): GpiDeepAnalysis {
  const assessed = teachers.filter((t) => hasGpiData(t.assessment));
  const retained = assessed.filter((t) => t.stage === "独立阶段");
  const probation = assessed.filter((t) => t.stage === "项目试用期");
  const lost = assessed.filter((t) =>
    ["短期离职", "常规离职", "试用期淘汰", "职前淘汰"].includes(t.stage)
  );

  const core = coreDefs.flatMap<GpiDimensionStat>((d) => {
    const values = (rows: TeacherAnalyticsInput[]) => rows.map(t => d.pick(t.assessment!))
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const r = values(retained), p = values(probation), l = values(lost);
    if (Math.min(r.length, l.length) < MIN_GROUP_SIZE) return [];
    const rAvg = avgNums(r), lAvg = avgNums(l);
    const diff = Number((rAvg - lAvg).toFixed(2));
    return {
      dimension: d.label,
      category: "core",
      retainedAvg: rAvg,
      independentN: r.length, lostN: l.length,
      probationAvg: p.length >= MIN_GROUP_SIZE ? avgNums(p) : null,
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
      .flatMap<GpiDimensionStat>((dimKey) => {
        const r = pickVals(retained,dimKey), p = pickVals(probation,dimKey), l = pickVals(lost,dimKey);
        if (Math.min(r.length,l.length) < MIN_GROUP_SIZE) return [];
        const rAvg = avgNums(r), lAvg = avgNums(l);
        const diff = higherIsRisk
          ? Number((lAvg - rAvg).toFixed(2))
          : Number((rAvg - lAvg).toFixed(2));
        return {
          dimension: dimKey,
          category,
          retainedAvg: rAvg,
          independentN: r.length, lostN: l.length,
          probationAvg: p.length >= MIN_GROUP_SIZE ? avgNums(p) : null,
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
      const sub = [...retained,...probation,...lost].filter((t) => pick(t.assessment!) === label);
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
    }).filter(row=>row.total>=MIN_GROUP_SIZE);

  return {
    assessedCount: assessed.length,
    scoreCoverage: coreDefs.map(d => ({ dimension: d.label,
      count: assessed.filter(t => Number.isFinite(d.pick(t.assessment!))).length })),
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
  total: number | null;
  inProbation: number | null;
  regularized: number | null;
  negativeCount: number | null;
  negativeRate: number | null;
  regRate: number | null;
  baselineTotal: number | null;
  baselineCount: number | null;
  baselineNegativeRate: number | null;
  baselineRegRate: number | null;
  lift: number | null;
  lowSample: boolean;
  obsoletePoints: boolean;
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
    const baseNegRate = percent(baseNegCount, pool.length);
    const baseRegRate = percent(baseRegCount, pool.length);

    // 保留旧收藏供用户修订，不能将旧全局档位改写成新规则。
    const obsoletePoints = [[rule.dimension1,rule.targetValue1],[rule.dimension2,rule.targetValue2]]
      .some(([key,target])=>key==="preservice_points_band" && !/^\d+(?:\.\d+)? 分$/.test(target));
    const matched = obsoletePoints ? [] : pool.filter((t) => {
      if (dim1.extract(t, pointsThreshold) !== rule.targetValue1) return false;
      if (dim2 && rule.targetValue2 && dim2.extract(t, pointsThreshold) !== rule.targetValue2) return false;
      return true;
    });

    const total = matched.length;
    const inProbation = matched.filter((t) => t.stage === "项目试用期").length;
    const regularized = matched.filter((t) => t.stage === "独立阶段").length;
    const negativeCount = matched.filter((t) => scopeMeta.isNegativeOutcome(t.stage)).length;
    const negativeRate = percent(negativeCount, total);
    const regRate = percent(regularized, total);

    const visible = comparable(total, pool.length);
    const baselineCount = rule.focusTarget === "retention" ? baseRegCount : baseNegCount;
    const targetCount = rule.focusTarget === "retention" ? regularized : negativeCount;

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
      total: visible ? total : null,
      inProbation: visible ? inProbation : null,
      regularized: visible ? regularized : null,
      negativeCount: visible ? negativeCount : null,
      negativeRate: visible ? negativeRate : null,
      regRate: visible ? regRate : null,
      baselineTotal: visible ? pool.length : null,
      baselineCount: visible ? baselineCount : null,
      baselineNegativeRate: visible ? baseNegRate : null,
      baselineRegRate: visible ? baseRegRate : null,
      lift: visible ? ratio(targetCount, total, baselineCount, pool.length) : null,
      lowSample: !visible, obsoletePoints,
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
    if ([rule.dimension1,rule.dimension2].some(key=>key?.startsWith("preservice_") || key==="subject_test_band")) continue;
    if (!teacher.examSummary && [rule.dimension1, rule.dimension2].some(key => key?.startsWith("final_exam_"))) continue;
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
