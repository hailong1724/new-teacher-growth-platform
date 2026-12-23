import type {
  RubricGradeBand,
  RubricGradeMode,
  RubricItemDef,
  RubricSectionDef,
  RubricTemplateSpec,
} from "./rubric-template";
import type { CapabilityObservationSample } from "./capability-taxonomy";

export type RubricScoreableTemplate = Pick<
  RubricTemplateSpec,
  "sections" | "items" | "gradeBands" | "gradeMode" | "alertThresholdPct"
>;

export interface SectionScoreSummary {
  key: string;
  label: string;
  score: number;
  max: number;
  pct: number | null;
  isBonus?: boolean;
}

export interface ComputedRubricResult {
  totalScore: number;
  /** 有效满分（不含未启用的可选分块，也不含附加分项）。 */
  effectiveMaxScore: number;
  /** 含附加分的实际得分率（封顶 100）。 */
  scorePct: number;
  sectionSummaries: Record<string, SectionScoreSummary>;
  gradeBand: RubricGradeBand | null;
  isAlert: boolean;
  itemScores: Record<string, number>;
  capabilitySamples: CapabilityObservationSample[];
}

export type ValidateTemplateScoresResult =
  | { ok: true; computed: ComputedRubricResult; itemScoresJson: string; sectionScoresJson: string }
  | { ok: false; error: string };

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function resolveGradeBand(
  template: Pick<RubricScoreableTemplate, "gradeMode" | "gradeBands">,
  totalScore: number,
  scorePct: number
): RubricGradeBand | null {
  if (!template.gradeBands.length) return null;
  const metric = template.gradeMode === "absolute_total" ? totalScore : scorePct;
  const ordered = [...template.gradeBands].sort((a, b) => b.min - a.min);
  return ordered.find((band) => metric >= band.min) ?? ordered[ordered.length - 1];
}

/**
 * 判断某项得分是否触发模板级预警（严格使用模板自身 alertThresholdPct，不再全站写死 <75）。
 */
export function isScoreBelowAlertThreshold(
  template: Pick<RubricScoreableTemplate, "alertThresholdPct">,
  scorePct: number | null | undefined
): boolean {
  if (scorePct === null || scorePct === undefined || !Number.isFinite(scorePct)) return false;
  return scorePct < template.alertThresholdPct;
}

function parseStrictFiniteScore(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * 根据模板定义校验并计算分块得分、总分、有效满分、得分率、档位、预警标记与 10 维能力映射样本。
 * - 支持按人启用/关闭可选分块（如 T3 磨服部分）。
 * - 显式传入 enabledSectionKeys 时严格遵守，不会被未启用分块的 0 分重新激活。
 * - 附加分项（isBonus: true）只计入自身分块满分与总分，不增加整体 effectiveMaxScore 分母。
 */
export function scoreTemplateItems(
  template: RubricScoreableTemplate,
  rawScores: unknown,
  enabledSectionKeys?: readonly string[]
): ValidateTemplateScoresResult {
  if (!rawScores || typeof rawScores !== "object" || Array.isArray(rawScores)) {
    return { ok: false, error: "分项评分格式不正确。" };
  }
  const input = rawScores as Record<string, unknown>;
  const sectionMap = new Map<string, RubricSectionDef>(template.sections.map((s) => [s.key, s]));
  const itemMap = new Map<string, RubricItemDef>(template.items.map((it) => [it.key, it]));

  for (const key of Object.keys(input)) {
    if (!itemMap.has(key)) {
      return { ok: false, error: `包含未知评分项：${key}。` };
    }
  }

  const hasExplicitSelection = Array.isArray(enabledSectionKeys);
  const activeSections = new Set<string>(
    hasExplicitSelection
      ? enabledSectionKeys.filter((k) => sectionMap.has(k))
      : template.sections.filter((s) => !s.optional).map((s) => s.key)
  );
  // 必选分块始终强制启用
  for (const s of template.sections) {
    if (!s.optional) activeSections.add(s.key);
  }
  // 仅当未显式指定 enabledSectionKeys 时，根据已填非空值推断启用哪些可选分块
  if (!hasExplicitSelection) {
    for (const item of template.items) {
      const val = input[item.key];
      if (Object.hasOwn(input, item.key) && parseStrictFiniteScore(val) !== null) {
        activeSections.add(item.section);
      }
    }
  }

  const itemScores: Record<string, number> = {};
  const sectionTotals = new Map<string, { score: number; max: number }>();
  for (const sKey of activeSections) {
    sectionTotals.set(sKey, { score: 0, max: 0 });
  }

  const capabilitySamples: CapabilityObservationSample[] = [];

  for (const item of template.items) {
    if (!activeSections.has(item.section)) continue;
    const raw = input[item.key];
    const isEmpty =
      raw === undefined ||
      raw === null ||
      (typeof raw === "string" && raw.trim() === "");
    if (isEmpty) {
      if (item.isBonus) {
        itemScores[item.key] = 0;
        const sec = sectionTotals.get(item.section)!;
        sec.max = round1(sec.max + item.max);
        continue;
      }
      return { ok: false, error: `请完整填写「${item.label}」。` };
    }
    const num = parseStrictFiniteScore(raw);
    if (num === null || num < 0 || num > item.max) {
      return { ok: false, error: `「${item.label}」须为 0–${item.max} 之间的数字。` };
    }
    if (item.options && item.options.length > 0) {
      const allowed = item.options.some((opt) => Math.abs(opt.score - num) <= 0.01);
      if (!allowed) {
        const listText = item.options.map((o) => `${o.label}(${o.score})`).join(" / ");
        return { ok: false, error: `「${item.label}」分值须为模板允许档位：${listText}。` };
      }
    }
    const clean = round1(num);
    itemScores[item.key] = clean;

    const sec = sectionTotals.get(item.section)!;
    sec.score = round1(sec.score + clean);
    sec.max = round1(sec.max + item.max);

    if (item.capabilityCodes.length > 0 && item.max > 0) {
      capabilitySamples.push({
        capabilityCodes: item.capabilityCodes,
        scorePct: round1((clean / item.max) * 100),
        weight: item.isBonus ? 0.5 : 1,
      });
    }
  }

  let totalScore = 0;
  let effectiveMaxScore = 0;
  const sectionSummaries: Record<string, SectionScoreSummary> = {};
  for (const s of template.sections) {
    const totals = sectionTotals.get(s.key);
    if (!totals) continue;
    totalScore = round1(totalScore + totals.score);
    if (!s.isBonus) {
      effectiveMaxScore = round1(effectiveMaxScore + totals.max);
    }
    sectionSummaries[s.key] = {
      key: s.key,
      label: s.label,
      score: totals.score,
      max: totals.max,
      pct: totals.max > 0 ? round1((totals.score / totals.max) * 100) : null,
      isBonus: s.isBonus,
    };
  }

  if (effectiveMaxScore <= 0) {
    return { ok: false, error: "当前启用的评分分块满分必须大于 0。" };
  }

  const scorePct = Math.min(100, round1((totalScore / effectiveMaxScore) * 100));
  const gradeBand = resolveGradeBand(template, totalScore, scorePct);
  const isAlert = isScoreBelowAlertThreshold(template, scorePct);

  return {
    ok: true,
    computed: {
      totalScore,
      effectiveMaxScore,
      scorePct,
      sectionSummaries,
      gradeBand,
      isAlert,
      itemScores,
      capabilitySamples,
    },
    itemScoresJson: JSON.stringify(itemScores),
    sectionScoresJson: JSON.stringify(sectionSummaries),
  };
}

/**
 * 兼容解析历史下拉等级文本，如「优秀(20)」「合格 (14)」「待提升(8)」。
 */
export function parseDropdownLevelScore(raw: unknown): { label: string; score: number } | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return { label: "", score: raw };
  }
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const match = text.match(/^([^\d()（）]+?)\s*[（(]\s*(-?\d+(?:\.\d+)?)\s*(?:分)?\s*[)）]$/);
  if (match) {
    const score = Number(match[2]);
    if (Number.isFinite(score)) {
      return { label: match[1].trim(), score };
    }
  }
  if (/^-?\d+(?:\.\d+)?$/.test(text)) {
    return { label: "", score: Number(text) };
  }
  return null;
}

/**
 * 根据模板得分率（或历史 0–100 总分）换算回统一得分率 scorePct。
 */
export function normalizeScorePct(
  score: number | null | undefined,
  explicitScorePct?: number | null,
  effectiveMaxScore = 100
): number | null {
  if (typeof explicitScorePct === "number" && Number.isFinite(explicitScorePct)) {
    return Math.max(0, Math.min(100, round1(explicitScorePct)));
  }
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  if (!Number.isFinite(effectiveMaxScore) || effectiveMaxScore <= 0) return null;
  return Math.max(0, Math.min(100, round1((score / effectiveMaxScore) * 100)));
}
