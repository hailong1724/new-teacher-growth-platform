export type GpiLevelTone = "growth" | "brand" | "warm" | "danger";

export interface GpiParsedMetric {
  key: string;
  label: string;
  score: number;
  isCore: boolean;
}

export interface GpiCompetencyRow {
  key: string;
  label: string;
  score: number;
  level: "高" | "中" | "偏低";
  tone: GpiLevelTone;
}

export interface GpiRiskRow {
  key: string;
  label: string;
  score: number;
  isCore: boolean;
  level: "偏高" | "关注" | "平稳";
  tone: "danger" | "warm" | "growth";
}

export interface GpiCommItem {
  title: string;
  detail: string;
}

export interface GpiDisplayInput {
  gpiRecommendation?: string | null;
  gpiRiskLevel?: string | null;
  gpiBaseScore?: number | null;
  gpiStressScore?: number | null;
  gpiWillpowerScore?: number | null;
  gpiEmpathyScore?: number | null;
  gpiLearningScore?: number | null;
  gpiRiskDetailsJson?: string | null;
  gpiCompetencyJson?: string | null;
  gpiValuesJson?: string | null;
}

export interface GpiDisplayModel {
  hasAnyGpi: boolean;
  recommendation: string;
  riskLevel: string;
  coreScores: Array<{ label: string; score: number }>;
  competencies: GpiCompetencyRow[];
  riskItems: GpiRiskRow[];
  values: GpiParsedMetric[];
  radarAxes: Array<{ subject: string; score: number }>;
  topStrengthTraits: GpiCompetencyRow[];
  lowWatchTraits: GpiCompetencyRow[];
  elevatedRisks: GpiRiskRow[];
  commItems: GpiCommItem[];
}

const COMPLEMENT_ORDER = [
  "抗压性",
  "意志力",
  "同理心",
  "敏锐学习",
  "基础分",
  "责任感",
  "结果驱动",
  "支持性",
  "积极期望",
  "清晰化展示",
  "成功愿望",
  "乐观的",
  "洞察的",
];

const CORE_SCORE_FIELDS: Array<{ key: keyof GpiDisplayInput; label: string }> = [
  { key: "gpiBaseScore", label: "教师基础分" },
  { key: "gpiStressScore", label: "抗压性" },
  { key: "gpiWillpowerScore", label: "意志力" },
  { key: "gpiEmpathyScore", label: "同理心" },
  { key: "gpiLearningScore", label: "敏锐学习" },
];

const BLOCKED_TEXT_PATTERN =
  /一票否决|淘汰|口径|样本量|留痕|签发|短离|司龄|\x47\x50\x49|心理风险|Gate\s*[1-4]|视图\s*B|幂等|产能|矩阵|字典|反写档案|\b(?:API|JSON|Webhook|HTTP|RBAC|SSO)\b/i;

function finiteScore(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(value * 10) / 10;
}

function cleanLabel(raw: string): { label: string; isCore: boolean } {
  const trimmed = raw.trim();
  const isCore = trimmed.startsWith("*");
  const label = trimmed.replace(/^\*+/, "").trim();
  return { label, isCore };
}

export function parseScoreMapJson(raw?: string | null): GpiParsedMetric[] {
  const text = String(raw ?? "").trim();
  if (!text || text === "{}" || text === "[]") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [];
  }

  const rows: GpiParsedMetric[] = [];
  for (const [key, rawVal] of Object.entries(parsed as Record<string, unknown>)) {
    const score = finiteScore(typeof rawVal === "string" ? Number(rawVal) : rawVal);
    if (score === null) continue;
    const { label, isCore } = cleanLabel(key);
    if (!label) continue;
    rows.push({ key, label, score, isCore });
  }
  return rows;
}

function competencyLevel(score: number): { level: "高" | "中" | "偏低"; tone: GpiLevelTone } {
  if (score >= 7) return { level: "高", tone: "growth" };
  if (score >= 5) return { level: "中", tone: "brand" };
  return { level: "偏低", tone: "warm" };
}

function riskLevelOf(score: number): { level: "偏高" | "关注" | "平稳"; tone: "danger" | "warm" | "growth" } {
  if (score >= 5.5) return { level: "偏高", tone: "danger" };
  if (score >= 3) return { level: "关注", tone: "warm" };
  return { level: "平稳", tone: "growth" };
}

export function parseCommStyleItems(commStyleSummary?: string | null): GpiCommItem[] {
  const raw = String(commStyleSummary ?? "").trim();
  if (!raw) return [];
  const items: GpiCommItem[] = [];
  const parts = raw
    .split(/[；;\n]+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  for (const part of parts) {
    if (BLOCKED_TEXT_PATTERN.test(part)) continue;
    const colonIdx = part.search(/[：:]/);
    if (colonIdx > 0 && colonIdx <= 12) {
      const title = part.slice(0, colonIdx).trim();
      const detail = part.slice(colonIdx + 1).trim();
      if (!detail) continue;
      // 跳过纯作答有效性标签，避免重复展示空洞字典字段
      if (title === "作答有效性" && detail.length <= 4) continue;
      items.push({ title, detail });
    } else {
      items.push({ title: "带教沟通提示", detail: part });
    }
  }
  return items;
}

export function buildGpiDisplayModel(
  assessment?: GpiDisplayInput | null,
  commStyleSummary?: string | null
): GpiDisplayModel {
  const commItems = parseCommStyleItems(commStyleSummary);
  if (!assessment) {
    return {
      hasAnyGpi: false,
      recommendation: "",
      riskLevel: "",
      coreScores: [],
      competencies: [],
      riskItems: [],
      values: [],
      radarAxes: [],
      topStrengthTraits: [],
      lowWatchTraits: [],
      elevatedRisks: [],
      commItems,
    };
  }

  const recommendation = String(assessment.gpiRecommendation ?? "").trim();
  const riskLevel = String(assessment.gpiRiskLevel ?? "").trim();

  const coreScores: Array<{ label: string; score: number }> = [];
  for (const field of CORE_SCORE_FIELDS) {
    const score = finiteScore(assessment[field.key]);
    if (score !== null) {
      coreScores.push({ label: field.label, score });
    }
  }

  const competencyMap = new Map<string, GpiCompetencyRow>();
  for (const item of parseScoreMapJson(assessment.gpiCompetencyJson)) {
    const { level, tone } = competencyLevel(item.score);
    competencyMap.set(item.label, {
      key: item.key,
      label: item.label,
      score: item.score,
      level,
      tone,
    });
  }

  // 将核心 4 项胜任力（除教师基础分外的抗压性/意志力/同理心/敏锐学习）并入胜任力表
  for (const core of coreScores) {
    if (core.label === "教师基础分") continue;
    if (!competencyMap.has(core.label)) {
      const { level, tone } = competencyLevel(core.score);
      competencyMap.set(core.label, {
        key: core.label,
        label: core.label,
        score: core.score,
        level,
        tone,
      });
    }
  }

  const competencies = [...competencyMap.values()].sort(
    (a, b) => b.score - a.score || a.label.localeCompare(b.label, "zh-CN")
  );

  const riskItems: GpiRiskRow[] = parseScoreMapJson(assessment.gpiRiskDetailsJson)
    .map((item) => {
      const { level, tone } = riskLevelOf(item.score);
      return {
        key: item.key,
        label: item.label,
        score: item.score,
        isCore: item.isCore,
        level,
        tone,
      };
    })
    .sort((a, b) => b.score - a.score || Number(b.isCore) - Number(a.isCore));

  const values = parseScoreMapJson(assessment.gpiValuesJson).sort(
    (a, b) => b.score - a.score
  );

  // 动态雷达轴：优先核心 5 维（用「基础分」简短轴名），不足 5 维由高信息量胜任力自动补齐至 5~6 轴
  const axisPool = new Map<string, number>();
  const baseScore = finiteScore(assessment.gpiBaseScore);
  if (baseScore !== null) axisPool.set("基础分", baseScore);
  for (const row of competencies) {
    if (!axisPool.has(row.label)) axisPool.set(row.label, row.score);
  }

  const radarAxes: Array<{ subject: string; score: number }> = [];
  for (const preferred of COMPLEMENT_ORDER) {
    const score = axisPool.get(preferred);
    if (score !== undefined) {
      radarAxes.push({ subject: preferred, score });
      axisPool.delete(preferred);
    }
    if (radarAxes.length >= 6) break;
  }
  if (radarAxes.length < 5) {
    for (const [subject, score] of axisPool.entries()) {
      radarAxes.push({ subject, score });
      if (radarAxes.length >= 5) break;
    }
  }

  const validRadarAxes = radarAxes.length >= 3 ? radarAxes : [];

  const topStrengthTraits = competencies.filter((item) => item.score >= 6.5).slice(0, 3);
  const lowWatchTraits = competencies.filter((item) => item.score < 5).slice(0, 3);
  const elevatedRisks = riskItems.filter((item) => item.score >= 3).slice(0, 3);

  const hasAnyGpi = Boolean(
    coreScores.length > 0 ||
      competencies.length > 0 ||
      riskItems.length > 0 ||
      values.length > 0 ||
      recommendation ||
      riskLevel
  );

  return {
    hasAnyGpi,
    recommendation,
    riskLevel,
    coreScores,
    competencies,
    riskItems,
    values,
    radarAxes: validRadarAxes,
    topStrengthTraits,
    lowWatchTraits,
    elevatedRisks,
    commItems,
  };
}
