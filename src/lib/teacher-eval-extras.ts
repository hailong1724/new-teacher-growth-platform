// 候选人内部补充评估：AI 面试机评、终试视频三环节书签、录用前核实清单。
// 仅做纯数据解析与归一化，不直接访问数据库；持久化由接口路由负责。

export interface AiInterviewEval {
  englishScore?: number | null; // 0–100
  mandarinScore?: number | null; // 0–100
  behaviorScore?: number | null; // 0–100
  communicationScore?: number | null; // 0–100
  logicScore?: number | null; // 0–100
  resilienceScore?: number | null; // 0–100
  recommendation?: string; // 推荐 | 谨慎推荐 | 不推荐 | ""
  stabilityFlag?: boolean;
  stabilityNote?: string;
  strengths?: string;
  watchSummary?: string;
  updatedAt?: string;
}

export type VideoSegmentKind = "朗诵环节" | "展课环节" | "答辩环节";

export interface VideoReviewSegment {
  kind: VideoSegmentKind;
  startTime: string; // e.g. "00:00"
  endTime: string; // e.g. "01:10"
  clipUrl?: string; // http/https only
  missingSegment?: boolean; // 本场视频未呈现此环节
  contentSummary?: string;
  strengths?: string;
  focusWatch?: string;
}

export interface TrialVideoReview {
  videoUrl?: string; // http/https only
  durationText?: string; // e.g. "15:28"
  lessonTitle?: string;
  overallSummary?: string;
  segments: VideoReviewSegment[]; // 固定顺序: 朗诵环节 / 展课环节 / 答辩环节
}

export type PreOfferCheckCategory = "稳定性" | "学科功底" | "资质核验" | "课堂试讲" | "其他";

export interface PreOfferCheckItem {
  id: string;
  category: PreOfferCheckCategory;
  title: string;
  done: boolean;
  note?: string;
}

export const dossierAxes = ["发音标准", "稳定性", "课堂掌控性", "逻辑清晰", "家长沟通", "大童适配"] as const;
export type DossierScores = Partial<Record<typeof dossierAxes[number], number>>;

export interface TeacherEvalExtras {
  degree?: string;
  personalityTag?: string;
  dossierScores?: DossierScores;
  aiInterview?: AiInterviewEval | null;
  videoReview?: TrialVideoReview | null;
  preOfferChecks: PreOfferCheckItem[];
  updatedAt?: string;
  updatedBy?: string;
}

export const PRE_OFFER_CATEGORIES = ["稳定性", "学科功底", "资质核验", "课堂试讲", "其他"] as const;

export const VIDEO_SEGMENT_KINDS = ["朗诵环节", "展课环节", "答辩环节"] as const;

export const DEFAULT_VIDEO_SEGMENTS: VideoReviewSegment[] = VIDEO_SEGMENT_KINDS.map((kind) => ({
  kind,
  startTime: "",
  endTime: "",
  clipUrl: "",
  missingSegment: false,
  contentSummary: "",
  strengths: "",
  focusWatch: "",
}));

export const EMPTY_TEACHER_EVAL_EXTRAS: TeacherEvalExtras = {
  aiInterview: null,
  videoReview: null,
  preOfferChecks: [],
};

export type ScoreFieldKey =
  | "englishScore"
  | "mandarinScore"
  | "behaviorScore"
  | "communicationScore"
  | "logicScore"
  | "resilienceScore";

export const AI_INTERVIEW_SCORE_FIELDS: ReadonlyArray<{ key: ScoreFieldKey; label: string }> = [
  { key: "englishScore", label: "英语" },
  { key: "mandarinScore", label: "普通话" },
  { key: "behaviorScore", label: "行为能力" },
  { key: "communicationScore", label: "沟通" },
  { key: "logicScore", label: "逻辑" },
  { key: "resilienceScore", label: "坚韧抗压" },
];

const RECOMMENDATION_OPTIONS = ["推荐", "谨慎推荐", "不推荐"] as const;

const STABILITY_HINTS = ["稳定性低", "无法兼顾", "读博", "出国", "考研", "离职"] as const;

const LIMITS = {
  url: 2000,
  scoreText: 40,
  recommendation: 20,
  stabilityNote: 600,
  summary: 1200,
  segmentTime: 16,
  segmentText: 1200,
  checkTitle: 200,
  checkNote: 1000,
  checkId: 80,
  checkCount: 50,
  durationText: 40,
  lessonTitle: 200,
  overallSummary: 3000,
} as const;

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function cleanScore(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(100, Math.max(0, Math.round(parsed * 10) / 10));
}

function cleanRecommendation(value: unknown): string {
  const text = cleanText(value, LIMITS.recommendation);
  return (RECOMMENDATION_OPTIONS as readonly string[]).includes(text) ? text : "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    if (!value.trim()) return null;
    try {
      return asRecord(JSON.parse(value));
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function normalizeAiInterview(value: unknown): AiInterviewEval | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const result: AiInterviewEval = {
    englishScore: cleanScore(raw.englishScore),
    mandarinScore: cleanScore(raw.mandarinScore),
    behaviorScore: cleanScore(raw.behaviorScore),
    communicationScore: cleanScore(raw.communicationScore),
    logicScore: cleanScore(raw.logicScore),
    resilienceScore: cleanScore(raw.resilienceScore),
    recommendation: cleanRecommendation(raw.recommendation),
    stabilityFlag: raw.stabilityFlag === true,
    stabilityNote: cleanText(raw.stabilityNote, LIMITS.stabilityNote),
    strengths: cleanText(raw.strengths, LIMITS.summary),
    watchSummary: cleanText(raw.watchSummary, LIMITS.summary),
  };
  const hasAnyContent =
    result.englishScore !== null ||
    result.mandarinScore !== null ||
    result.behaviorScore !== null ||
    result.communicationScore !== null ||
    result.logicScore !== null ||
    result.resilienceScore !== null ||
    Boolean(result.recommendation) ||
    Boolean(result.stabilityFlag) ||
    Boolean(result.stabilityNote) ||
    Boolean(result.strengths) ||
    Boolean(result.watchSummary);
  if (!hasAnyContent) return null;
  const updatedAt = cleanText(raw.updatedAt, LIMITS.scoreText);
  if (updatedAt) result.updatedAt = updatedAt;
  return result;
}

function normalizeSegment(value: unknown, kind: VideoSegmentKind): VideoReviewSegment {
  const raw = asRecord(value) ?? {};
  const clipped = validateSafeVideoUrl(cleanText(raw.clipUrl, LIMITS.url));
  return {
    kind,
    startTime: cleanText(raw.startTime, LIMITS.segmentTime),
    endTime: cleanText(raw.endTime, LIMITS.segmentTime),
    clipUrl: clipped.ok ? clipped.value : "",
    missingSegment: raw.missingSegment === true,
    contentSummary: cleanText(raw.contentSummary, LIMITS.segmentText),
    strengths: cleanText(raw.strengths, LIMITS.segmentText),
    focusWatch: cleanText(raw.focusWatch, LIMITS.segmentText),
  };
}

function normalizeVideoReview(value: unknown): TrialVideoReview | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const byKind = new Map<VideoSegmentKind, unknown>();
  if (Array.isArray(raw.segments)) {
    for (const segment of raw.segments) {
      const segmentRaw = asRecord(segment);
      const kind = segmentRaw?.kind;
      if (
        typeof kind === "string" &&
        (VIDEO_SEGMENT_KINDS as readonly string[]).includes(kind) &&
        !byKind.has(kind as VideoSegmentKind)
      ) {
        byKind.set(kind as VideoSegmentKind, segment);
      }
    }
  }
  const checkedUrl = validateSafeVideoUrl(cleanText(raw.videoUrl, LIMITS.url));
  const videoUrl = checkedUrl.ok ? checkedUrl.value : "";
  const durationText = cleanText(raw.durationText, LIMITS.durationText);
  const lessonTitle = cleanText(raw.lessonTitle, LIMITS.lessonTitle);
  const overallSummary = cleanText(raw.overallSummary, LIMITS.overallSummary);
  const segments = VIDEO_SEGMENT_KINDS.map((kind) =>
    normalizeSegment(byKind.get(kind), kind)
  );
  const hasAnyVideo =
    Boolean(videoUrl || durationText || lessonTitle || overallSummary) ||
    segments.some((seg) =>
      Boolean(
        seg.missingSegment ||
          seg.startTime ||
          seg.endTime ||
          seg.clipUrl ||
          seg.contentSummary ||
          seg.strengths ||
          seg.focusWatch
      )
    );
  if (!hasAnyVideo) return null;
  return {
    videoUrl,
    durationText,
    lessonTitle,
    overallSummary,
    segments,
  };
}

function normalizePreOfferChecks(value: unknown): PreOfferCheckItem[] {
  if (!Array.isArray(value)) return [];
  const checks: PreOfferCheckItem[] = [];
  const usedIds = new Set<string>();
  value.slice(0, LIMITS.checkCount).forEach((entry, index) => {
    const raw = asRecord(entry);
    if (!raw) return;
    const title = cleanText(raw.title, LIMITS.checkTitle);
    if (!title) return;
    const baseId = cleanText(raw.id, LIMITS.checkId) || `check-${index + 1}`;
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    const category = cleanText(raw.category, 20);
    checks.push({
      id,
      category: (PRE_OFFER_CATEGORIES as readonly string[]).includes(category)
        ? (category as PreOfferCheckCategory)
        : "其他",
      title,
      done: raw.done === true,
      note: cleanText(raw.note, LIMITS.checkNote),
    });
  });
  return checks;
}

export function normalizeTeacherEvalExtras(input: unknown): TeacherEvalExtras {
  const raw = asRecord(input) ?? {};
  const result: TeacherEvalExtras = {
    aiInterview: raw.aiInterview == null ? null : normalizeAiInterview(raw.aiInterview),
    videoReview: raw.videoReview == null ? null : normalizeVideoReview(raw.videoReview),
    preOfferChecks: normalizePreOfferChecks(raw.preOfferChecks),
  };
  const updatedAt = cleanText(raw.updatedAt, LIMITS.scoreText);
  if (updatedAt) result.updatedAt = updatedAt;
  const personalityTag = cleanText(raw.personalityTag, 30);
  if (personalityTag) result.personalityTag = personalityTag;
  const degree = cleanText(raw.degree, 60);
  if (degree) result.degree = degree;
  const scores = asRecord(raw.dossierScores);
  if (scores) {
    const valid: DossierScores = {};
    for (const axis of dossierAxes) {
      const value = scores[axis];
      if (typeof value === "number" && value >= 0 && value <= 5) valid[axis] = value;
    }
    if (Object.keys(valid).length) result.dossierScores = valid;
  }
  const updatedBy = cleanText(raw.updatedBy, LIMITS.checkId);
  if (updatedBy) result.updatedBy = updatedBy;
  return result;
}

export function parseTeacherEvalExtras(rawJson?: string | null): TeacherEvalExtras {
  return normalizeTeacherEvalExtras(rawJson ?? null);
}

export function validateSafeVideoUrl(
  url: string
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof url !== "string") {
    return { ok: false, error: "视频链接格式无效" };
  }
  const value = url.trim();
  if (!value) return { ok: true, value: "" };
  if (/[\u0000-\u001F\u007F\s]/.test(value)) {
    return { ok: false, error: "视频链接不能包含空格或换行等无效字符" };
  }
  if (!/^https?:\/\//i.test(value)) {
    return { ok: false, error: "请填写完整有效的视频网址（需以 https:// 或 http:// 开头）" };
  }
  if (value.length > LIMITS.url) {
    return { ok: false, error: "视频链接过长，请使用 2000 字以内的完整地址" };
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: "请填写完整有效的视频网址（需以 https:// 或 http:// 开头）" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "仅支持以 https:// 或 http:// 开头的视频网址" };
  }
  if (!parsed.hostname) {
    return { ok: false, error: "视频链接缺少有效的网站地址" };
  }
  return { ok: true, value: parsed.toString() };
}

export function parseTimecodeToSeconds(tc: string): number | null {
  if (typeof tc !== "string") return null;
  const value = tc.trim();
  if (!value) return null;
  const parts = value.split(":");
  if (parts.length !== 2 && parts.length !== 3) return null;
  if (!parts.every((part) => /^\d{1,2}$/.test(part))) return null;
  const numbers = parts.map(Number);
  if (!numbers.every((n) => Number.isSafeInteger(n))) return null;
  if (parts.length === 2) {
    const [minutes, seconds] = numbers;
    if (minutes >= 60 || seconds >= 60) return null;
    return minutes * 60 + seconds;
  }
  const [hours, minutes, seconds] = numbers;
  if (minutes >= 60 || seconds >= 60) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const SCORE_LABEL_ENTRIES: ReadonlyArray<{ label: string; key: ScoreFieldKey }> = [
  { label: "坚韧抗压", key: "resilienceScore" },
  { label: "抗压能力", key: "resilienceScore" },
  { label: "沟通表达", key: "communicationScore" },
  { label: "逻辑思维", key: "logicScore" },
  { label: "普通话", key: "mandarinScore" },
  { label: "行为能力", key: "behaviorScore" },
  { label: "英语口语", key: "englishScore" },
  { label: "英语", key: "englishScore" },
  { label: "沟通", key: "communicationScore" },
  { label: "逻辑", key: "logicScore" },
  { label: "抗压", key: "resilienceScore" },
  { label: "行为", key: "behaviorScore" },
];

const SCORE_LABEL_TO_KEY = new Map(SCORE_LABEL_ENTRIES.map((entry) => [entry.label, entry.key]));
const SORTED_SCORE_LABELS = [...SCORE_LABEL_TO_KEY.keys()].sort((a, b) => b.length - a.length);
const SCORE_LABEL_PATTERN = new RegExp(SORTED_SCORE_LABELS.map(escapeRegExp).join("|"), "g");

function extractScores(text: string): Partial<Record<ScoreFieldKey, number>> {
  const scores: Partial<Record<ScoreFieldKey, number>> = {};
  const matches = [...text.matchAll(SCORE_LABEL_PATTERN)];
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    if (match.index == null) continue;
    const key = SCORE_LABEL_TO_KEY.get(match[0]);
    if (!key || scores[key] !== undefined) continue;
    const start = match.index + match[0].length;
    const nextStart = matches[index + 1]?.index ?? text.length;
    const windowText = text.slice(start, Math.min(nextStart, start + LIMITS.scoreText));
    const numberMatch = windowText.match(/(-?\d{1,3}(?:\.\d+)?)/);
    if (!numberMatch) continue;
    const parsed = cleanScore(numberMatch[1]);
    if (parsed !== null) scores[key] = parsed;
  }
  return scores;
}

const RECOMMENDATION_PATTERN = /谨慎推荐|不推荐|推荐/g;

function labelsInLine(line: string): string[] {
  return [...new Set([...line.matchAll(RECOMMENDATION_PATTERN)].map((match) => match[0]))];
}

function extractRecommendation(text: string): string | undefined {
  const explicit =
    text.match(
      /(?:推荐结论|推荐结果|录用结论|录用建议|面试结论|面试结果|综合结论|综合建议|综合评定)\s*[:：]?\s*(谨慎推荐|不推荐|推荐)/
    ) ??
    text.match(/推荐\s*[:：]\s*(谨慎推荐|不推荐|推荐)/);
  if (explicit) return explicit[1];
  const allLabels = labelsInLine(text);
  if (allLabels.length === 1) return allLabels[0];
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    const labels = labelsInLine(line);
    if (labels.length === 1 && /(结论|建议|结果|评定)/.test(line)) return labels[0];
  }
  return undefined;
}

function extractStabilityNote(text: string): string {
  const sentences = text
    .split(/[\n。；;]+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const hits = sentences.filter((sentence) =>
    STABILITY_HINTS.some((hint) => sentence.includes(hint))
  );
  return hits.slice(0, 3).join("；").slice(0, LIMITS.stabilityNote);
}

function extractLabeledText(text: string, labels: readonly string[]): string {
  const found: string[] = [];
  for (const label of labels) {
    const bracket = new RegExp(
      `${escapeRegExp(label)}\\s*[「『【\\[]([^」』】\\]]{1,300})[」』】\\]]`,
      "g"
    );
    for (const match of text.matchAll(bracket)) {
      if (match[1]) found.push(match[1].trim());
    }
    const colon = new RegExp(
      `${escapeRegExp(label)}\\s*[:：]\\s*([^\\n。；;]{1,300})`,
      "g"
    );
    for (const match of text.matchAll(colon)) {
      if (match[1]) found.push(match[1].trim());
    }
  }
  return [...new Set(found.filter(Boolean))].slice(0, 3).join("；").slice(0, LIMITS.summary);
}

export function parseAiInterviewText(rawText: string): Partial<AiInterviewEval> {
  if (typeof rawText !== "string" || !rawText.trim()) return {};
  const text = rawText.replace(/\r\n?/g, "\n");
  const result: Partial<AiInterviewEval> = {};
  const scores = extractScores(text);
  for (const field of AI_INTERVIEW_SCORE_FIELDS) {
    const score = scores[field.key];
    if (score !== undefined) result[field.key] = score;
  }
  const recommendation = extractRecommendation(text);
  if (recommendation) result.recommendation = recommendation;
  if (STABILITY_HINTS.some((hint) => text.includes(hint))) {
    result.stabilityFlag = true;
    const note = extractStabilityNote(text);
    if (note) result.stabilityNote = note;
  }
  const strengths = extractLabeledText(text, ["优势", "亮点", "长处", "优点"]);
  if (strengths) result.strengths = strengths;
  const watchSummary = extractLabeledText(text, ["不足", "短板", "待关注", "待核实"]);
  if (watchSummary) result.watchSummary = watchSummary;
  return result;
}
