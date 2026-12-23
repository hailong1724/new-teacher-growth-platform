export const MENTORSHIP_RUBRIC_ITEMS = [
  { key: "teachingGoal", label: "教学目标", max: 20 },
  { key: "contentDesign", label: "教学内容设计", max: 20 },
  { key: "materialsBoard", label: "教具与板书设计", max: 20 },
  { key: "languageAccuracy", label: "教师语言准确性", max: 20 },
  { key: "interactionMgmt", label: "互动与课堂管理", max: 20 },
] as const;

export type RubricKey = (typeof MENTORSHIP_RUBRIC_ITEMS)[number]["key"];
export type RubricScores = Record<RubricKey, number>;

export type RubricValidationResult =
  | { ok: true; scores: RubricScores | null; total: number | null; json: string }
  | { ok: false; error: string };

const RUBRIC_KEYS = MENTORSHIP_RUBRIC_ITEMS.map((item) => item.key);
const MAX_SCORE = MENTORSHIP_RUBRIC_ITEMS.reduce((sum, item) => sum + item.max, 0);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validItemScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 20;
}

/** 分项合计保留 1 位小数，整数直接返回整数。 */
export function sumRubricScores(scores: RubricScores): number {
  const total = RUBRIC_KEYS.reduce((sum, key) => sum + scores[key], 0);
  return Math.round(total * 10) / 10;
}

/** 解析已保存的 5 维分项，格式不完整时返回 null，不猜测缺项。 */
export function parseRubricScoresJson(raw: unknown): RubricScores | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  if (Object.keys(parsed).some((key) => !(RUBRIC_KEYS as string[]).includes(key))) return null;
  const scores = {} as RubricScores;
  for (const item of MENTORSHIP_RUBRIC_ITEMS) {
    const value = parsed[item.key];
    if (!validItemScore(value) || value > item.max) return null;
    scores[item.key] = value;
  }
  return scores;
}

/**
 * 校验 5 维分项评分。
 * - raw 为 null/undefined：允许沿用旧的总分录入方式（scores 为 null）。
 * - raw 为对象：必须 5 项全填、无未知键、每项 0–20；总分由服务端计算。
 * - 若同时传入 explicitScore，则必须与分项合计一致，避免两个总分冲突。
 */
export function validateRubricScores(
  raw: unknown,
  explicitScore?: number | string | null
): RubricValidationResult {
  if (raw == null) {
    return { ok: true, scores: null, total: null, json: "" };
  }
  if (!isPlainObject(raw)) {
    return { ok: false, error: "分项评分格式不正确，请按 5 个维度填写。" };
  }
  const keys = Object.keys(raw);
  if (keys.some((key) => !(RUBRIC_KEYS as string[]).includes(key))) {
    return { ok: false, error: "分项评分包含不支持的评分项。" };
  }
  const scores = {} as RubricScores;
  for (const item of MENTORSHIP_RUBRIC_ITEMS) {
    if (!Object.hasOwn(raw, item.key)) {
      return { ok: false, error: `请完整填写 5 项分项评分，还差「${item.label}」。` };
    }
    const value = raw[item.key];
    if (!validItemScore(value)) {
      return { ok: false, error: `「${item.label}」须为 0–20 之间的数字。` };
    }
    if (value > item.max) {
      return { ok: false, error: `「${item.label}」不能超过满分 ${item.max} 分。` };
    }
    scores[item.key] = value;
  }
  const total = sumRubricScores(scores);
  const hasExplicit =
    explicitScore !== undefined &&
    explicitScore !== null &&
    (typeof explicitScore !== "string" || explicitScore.trim() !== "");
  if (hasExplicit) {
    const explicit = Number(explicitScore);
    if (!Number.isFinite(explicit)) {
      return { ok: false, error: "总分须为数字。" };
    }
    if (Math.abs(explicit - total) > 0.01) {
      return { ok: false, error: `分项合计 ${total} 分与传入总分 ${explicit} 分不一致，请核对后再保存。` };
    }
  }
  return { ok: true, scores, total, json: JSON.stringify(scores) };
}

/**
 * 按 5 项各 20 分精确拆分一个总分，保证每项在 0–20 且合计严格等于总分。
 * 整数总分优先拆成整数分项；带小数的总分按 0.1 分精度拆分。
 */
export function splitScoreIntoRubric(total: number): RubricScores {
  const clean = Math.min(MAX_SCORE, Math.max(0, Number.isFinite(total) ? total : 0));
  const rounded = Math.round(clean * 10) / 10;
  const integer = Number.isInteger(rounded);
  const units = integer ? Math.round(rounded) : Math.round(rounded * 10);
  const divisor = integer ? 1 : 10;
  const maxUnits = 20 * divisor;
  const base = Math.min(maxUnits, Math.floor(units / RUBRIC_KEYS.length));
  let remainder = units - base * RUBRIC_KEYS.length;
  const scores = {} as RubricScores;
  RUBRIC_KEYS.forEach((key, index) => {
    const extra = remainder > 0 ? 1 : 0;
    if (extra) remainder -= 1;
    scores[key] = (base + extra) / divisor;
  });
  return scores;
}
