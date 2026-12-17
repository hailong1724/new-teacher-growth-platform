import zlib from "node:zlib";

export interface ParsedGpiResult {
  recommendation: string;
  riskLevel: string;
  baseScore?: number;
  stressScore?: number;
  willpowerScore?: number;
  empathyScore?: number;
  learningScore?: number;
  riskDetails: Record<string, number>;
  competency: Record<string, number>;
  values: Record<string, number>;
  matchedCount: number;
  warnings: string[];
}

const RISK_KEYS = [
  "*抑郁",
  "*焦虑",
  "*反传统",
  "*标新立异",
  "*敏感多疑",
  "*过度情绪化",
  "过度自信",
  "过度表现",
  "苛刻强迫",
  "孤僻冷漠",
];

const COMP_KEYS = [
  "清晰化展示",
  "洞察的",
  "同理心",
  "责任感",
  "结果驱动",
  "成功愿望",
  "抗压性",
  "意志力",
  "积极期望",
  "乐观的",
  "支持性",
  "敏锐学习",
  "乐群性",
];

const VALUE_KEYS = [
  "经济",
  "安全",
  "舒适生活",
  "同事关系",
  "传统",
  "利他",
  "认可",
  "成就",
  "权力",
  "自主",
  "专业",
  "挑战",
];

function decodePdfLiteralString(raw: string): string {
  // Handle basic PDF escapes
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

function decodeHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (clean.length < 2) return "";
  const buf = Buffer.from(clean.length % 2 === 0 ? clean : `${clean}0`, "hex");
  // UTF-16BE BOM (FEFF)
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString("utf8");
}

function extractTextOperators(chunk: string): string[] {
  const tokens: string[] = [];
  // Match literal text operators: (text) Tj or [(a) -10 (b)] TJ
  const litRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")/g;
  let m: RegExpExecArray | null;
  while ((m = litRegex.exec(chunk)) !== null) {
    tokens.push(decodePdfLiteralString(m[1]));
  }
  const tjArrRegex = /\[([^\]]+)\]\s*TJ/g;
  while ((m = tjArrRegex.exec(chunk)) !== null) {
    const inner = m[1];
    const parts: string[] = [];
    const innerLit = /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9a-fA-F\s]+)>/g;
    let im: RegExpExecArray | null;
    while ((im = innerLit.exec(inner)) !== null) {
      if (im[1] !== undefined) parts.push(decodePdfLiteralString(im[1]));
      else if (im[2] !== undefined) parts.push(decodeHexString(im[2]));
    }
    if (parts.length > 0) tokens.push(parts.join(""));
  }
  // Match <hex> Tj
  const hexTjRegex = /<([0-9a-fA-F\s]+)>\s*Tj/g;
  while ((m = hexTjRegex.exec(chunk)) !== null) {
    tokens.push(decodeHexString(m[1]));
  }
  return tokens;
}

const MAX_PDF_TEXT_CHARS = 250_000;

function isPrintableOrCjkChar(code: number): boolean {
  return (
    code === 9 ||
    code === 10 ||
    code === 13 ||
    (code >= 32 && code <= 126) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

function printableRatio(text: string): number {
  if (!text) return 0;
  let good = 0;
  for (let i = 0; i < text.length; i++) {
    if (isPrintableOrCjkChar(text.charCodeAt(i))) good++;
  }
  return good / text.length;
}

/**
 * 零外部原生依赖提取 PDF 文本（跳过图片与字库二进制流，支持压缩文本流及 UTF-8/UTF-16BE 片段）。
 */
export function extractTextFromPdfBuffer(buffer: Buffer): string {
  const chunks: string[] = [];
  const latin = buffer.toString("latin1");
  let totalLen = 0;

  const pushChunk = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed || printableRatio(trimmed) < 0.35) return;
    if (totalLen >= MAX_PDF_TEXT_CHARS) return;
    const slice = trimmed.slice(0, MAX_PDF_TEXT_CHARS - totalLen);
    chunks.push(slice);
    totalLen += slice.length;
  };

  // 1. 解析 PDF stream ... endstream 块，先检查前序字典跳过图像与嵌入字体流
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(latin)) !== null) {
    if (totalLen >= MAX_PDF_TEXT_CHARS) break;
    const dictWindow = latin.slice(Math.max(0, match.index - 240), match.index);
    if (/\/Subtype\s*\/Image|\/FontFile\d?|\/DCTDecode|\/JPXDecode/i.test(dictWindow)) {
      continue;
    }

    const rawStream = Buffer.from(match[1], "latin1");
    let decodedText = "";
    try {
      const inflated = zlib.inflateSync(rawStream);
      decodedText = inflated.toString("utf8");
    } catch {
      try {
        const inflatedRaw = zlib.inflateRawSync(rawStream);
        decodedText = inflatedRaw.toString("utf8");
      } catch {
        decodedText = rawStream.toString("utf8");
      }
    }
    const ops = extractTextOperators(decodedText);
    if (ops.length > 0) {
      pushChunk(ops.join("\n"));
    } else if (/[\u4e00-\u9fa5]/.test(decodedText)) {
      pushChunk(decodedText);
    }
  }

  // 2. 兜底提取全文中直接可读文本操作符与 UTF-8 片段
  if (totalLen < MAX_PDF_TEXT_CHARS) {
    const utf8Whole = buffer.toString("utf8");
    const topOps = extractTextOperators(utf8Whole);
    if (topOps.length > 0) {
      pushChunk(topOps.join("\n"));
    }
    if (chunks.length === 0) {
      const cleaned = utf8Whole.replace(/[^\u4e00-\u9fa5a-zA-Z0-9*.:：\-/%\s\n]/g, " ");
      pushChunk(cleaned);
    }
  }

  return chunks.join("\n");
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseBoundedScore(raw: string): number | undefined {
  const val = Number(raw);
  if (!Number.isFinite(val) || val < 0 || val > 10) return undefined;
  return Number(val.toFixed(1));
}

/**
 * 解析紧贴在维度名称前面的分值：
 * - `9.5同理心` 按正常 0–10 区间读取；
 * - `98支持性` 这类两位整数（10–99）视为 OCR 漏掉小数点，还原为 9.8；
 * - 已带小数点的 `10.0支持性` 保持 10。
 */
function parsePrecedingScore(raw: string): number | undefined {
  if (raw.includes(".")) return parseBoundedScore(raw);
  const val = Number(raw);
  if (!Number.isFinite(val)) return undefined;
  if (/^[0-9]{2}$/.test(raw) && val > 10 && val <= 99) {
    return Number((val / 10).toFixed(1));
  }
  return parseBoundedScore(raw);
}

function matchScoreForLabel(
  text: string,
  label: string,
  options: { allowPrecedingScore?: boolean } = {}
): number | undefined {
  const esc = escapeRegExp(label);
  const trailingOk = "(?=$|[\\s|｜,，;；分。])(?![ \\t]*[年月天日倍/%％\\-－次人页名项条万千])";
  // 1) 维度名与分值在同一行：如 "抗压性 | 7.9"、"教师基础分：5.9"（拒绝 -3 等负数，以及日期/百分比/比率误匹配）
  const labelSameLine = new RegExp(
    `(?:^|[\\n\\r|｜,，;； \\t])${esc}[ \\t]*[:：|｜]?[ \\t]*([0-9]+(?:\\.[0-9]+)?)${trailingOk}`,
    "i"
  );
  const m1 = labelSameLine.exec(text);
  if (m1) {
    const val = parseBoundedScore(m1[1]);
    if (val !== undefined) return val;
  }

  // 1b) PDF 文本流里标签与纯分值分处相邻两行：如 "抗压性\n7.5"
  const labelNextLine = new RegExp(
    `${esc}[ \\t]*(?:[:：|｜][ \\t]*)?\\n[ \\t]*[|｜:：]?[ \\t]*([0-9]+(?:\\.[0-9]+)?)(?=$|[\\s|｜,，;；。])(?![ \\t]*[年月天日倍/%％\\-－次人页名项条万千])`,
    "i"
  );
  const m1b = labelNextLine.exec(text);
  if (m1b) {
    const val = parseBoundedScore(m1b[1]);
    if (val !== undefined) return val;
  }

  if (!options.allowPrecedingScore) {
    return undefined;
  }

  // 2) 分值在前（同一行）：如 macOS Vision OCR 常见的 "9.5同理心"、"98支持性"、"10抗压性"（排除 "1| 教师基础" 目录编号）
  const scoreSameLine = new RegExp(
    `(?:^|[\\n\\r|｜,，;； \\t])([0-9]+(?:\\.[0-9]+)?)[ \\t]*(?:分[ \\t]*)?(?:[:：]|(?<!^[0-9])[|｜])?[ \\t]*(?:[*＊])?${esc}(?=$|[\\s|｜,，;；\\n。])`,
    "im"
  );
  const m2 = scoreSameLine.exec(text);
  if (m2) {
    const sepTail = m2[0].slice(m2[0].indexOf(m2[1]) + m2[1].length);
    const isSingleDigitSectionNum = /^[0-9]$/.test(m2[1]) && /^[ \t]*[|｜]/.test(sepTail);
    if (!isSingleDigitSectionNum) {
      const val = parsePrecedingScore(m2[1]);
      if (val !== undefined) return val;
    }
  }

  // 2b) 分值独立成行、维度名在下一行：如 "9.5\n同理心"
  const scoreAboveLine = new RegExp(
    `(?:^|\\n)[ \\t]*([0-9]+(?:\\.[0-9]+)?)[ \\t]*\\n[ \\t]*(?:[*＊])?${esc}(?=$|[\\s|｜,，;；\\n。])`,
    "i"
  );
  const m2b = scoreAboveLine.exec(text);
  if (m2b) {
    const val = parsePrecedingScore(m2b[1]);
    if (val !== undefined) return val;
  }
  return undefined;
}

const RECOMMENDATION_LABEL_RE =
  /(?:推荐等级|推荐程度|推荐结论|综合建议|教师岗推荐建议|推荐建议)[ \t]*[:：|｜]?[ \t]*\n?[ \t]*(强烈推荐|比较推荐|一般推荐|谨慎推荐|不推荐)/g;
const RECOMMENDATION_GRADE_RE = /(强烈推荐|比较推荐|一般推荐|谨慎推荐|不推荐)/g;
const RISK_PATTERNS: RegExp[] = [
  /(?:心理风险等级|风险等级)[ \t]*[:：|｜]?[ \t]*\n?[ \t]*(较高|中等|较低|高|中|低)(?=$|[\s|｜/／、,，。；;])/g,
  /心理风险(?:测验)?[ \t]*[|｜]?[ \t]*(?:整体风险等级[ \t]*[:：|｜]?[ \t]*)?\n?[ \t]*(较高|中等|较低|高|中|低)(?=$|[\s|｜/／、,，。；;])/g,
  /整体风险等级(?:为)?[ \t]*[:：|｜]?[ \t]*\n?[ \t]*(较高|中等|较低|高|中|低)(?=$|[\s|｜/／、,，。；;])/g,
];
const RISK_LEVEL_TOKEN_RE = /(?:^|[\s|｜/／、,，:：])(较高|中等|较低|[高中低])(?=$|[\s|｜/／、,，。；;])/g;

function normalizeRecommendationGrade(raw: string): string {
  return raw === "一般推荐" ? "谨慎推荐" : raw;
}

function normalizeRiskGrade(raw: string): string {
  if (raw === "较高") return "高";
  if (raw === "中等") return "中";
  if (raw === "较低") return "低";
  return raw;
}

function sliceLineSpan(text: string, matchStart: number, matchEnd: number): string {
  const prevNl = text.lastIndexOf("\n", matchStart);
  const blockStart = prevNl === -1 ? 0 : prevNl + 1;
  const nextNl = text.indexOf("\n", Math.max(matchStart, matchEnd));
  return text.slice(blockStart, nextNl === -1 ? undefined : nextNl);
}

function extractRecommendation(normalized: string): string {
  // 空白模板或把四个等级并列写成图例的行不视为已作答结论
  const candidates = new Set<string>();
  let ambiguous = false;
  for (const m of normalized.matchAll(RECOMMENDATION_LABEL_RE)) {
    const start = m.index ?? 0;
    const span = sliceLineSpan(normalized, start, start + m[0].length);
    const spanGrades = new Set(
      Array.from(span.matchAll(RECOMMENDATION_GRADE_RE), (x) =>
        normalizeRecommendationGrade(x[1])
      )
    );
    if (spanGrades.size > 1) ambiguous = true;
    candidates.add(normalizeRecommendationGrade(m[1]));
  }
  return !ambiguous && candidates.size === 1 ? [...candidates][0] : "";
}

function extractRiskLevel(normalized: string): string {
  const candidates = new Set<string>();
  let ambiguous = false;
  for (const re of RISK_PATTERNS) {
    for (const m of normalized.matchAll(re)) {
      const value = normalizeRiskGrade(m[1]);
      const start = m.index ?? 0;
      const span = sliceLineSpan(normalized, start, start + m[0].length);
      const spanTokens = new Set<string>([value]);
      for (const tm of span.matchAll(RISK_LEVEL_TOKEN_RE)) {
        spanTokens.add(normalizeRiskGrade(tm[1]));
      }
      if (spanTokens.size > 1) ambiguous = true;
      candidates.add(value);
    }
  }
  return !ambiguous && candidates.size === 1 ? [...candidates][0] : "";
}

function extractVerticalRiskTable(normalized: string): Record<string, number> {
  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const expected = RISK_KEYS.map((key) => key.replace(/^[*＊]/, ""));
  const out: Record<string, number> = {};

  for (let i = 0; i + RISK_KEYS.length * 2 <= lines.length; i += 1) {
    let labelsMatch = true;
    for (let k = 0; k < RISK_KEYS.length; k += 1) {
      if (lines[i + k].replace(/^[*＊]/, "") !== expected[k]) {
        labelsMatch = false;
        break;
      }
    }
    if (!labelsMatch) continue;

    const scores: number[] = [];
    for (let k = 0; k < RISK_KEYS.length; k += 1) {
      const scoreLine = lines[i + RISK_KEYS.length + k];
      if (!/^[0-9]+(?:\.[0-9]+)?$/.test(scoreLine)) break;
      const parsed = parseBoundedScore(scoreLine);
      if (parsed === undefined) break;
      scores.push(parsed);
    }
    if (scores.length === RISK_KEYS.length) {
      for (let k = 0; k < RISK_KEYS.length; k += 1) {
        out[RISK_KEYS[k]] = scores[k];
      }
      break;
    }
  }
  return out;
}

function buildGpiWarnings(
  matchedCount: number,
  baseScore: number | undefined,
  stressScore: number | undefined
): string[] {
  const warnings: string[] = [];
  if (matchedCount === 0) {
    warnings.push(
      "未能从该 PDF 提取到可识别的 GPI 数值指标（可能为扫描版图片 PDF 或非标准文本排版），已保留原件文件，请手动核对录入关键分数。"
    );
  } else if (baseScore === undefined || stressScore === undefined) {
    warnings.push("已提取部分指标，建议人工核对核心分值（教师基础分 / 抗压性）是否准确。");
  }
  return warnings;
}

function countMatchedGpi(input: {
  baseScore?: number;
  stressScore?: number;
  willpowerScore?: number;
  empathyScore?: number;
  learningScore?: number;
  riskDetails: Record<string, number>;
  competency: Record<string, number>;
  values: Record<string, number>;
}): number {
  return (
    [
      input.baseScore,
      input.stressScore,
      input.willpowerScore,
      input.empathyScore,
      input.learningScore,
    ].filter((x) => x !== undefined).length +
    Object.keys(input.riskDetails).length +
    Object.keys(input.competency).length +
    Object.keys(input.values).length
  );
}

/**
 * 解析北森 GPI 测评报告文本（含 macOS Vision OCR 的简版/升级版输出），提取推荐等级、心理风险等级、核心 5 维及 34 项扩展明细。
 */
export function parseBeisenGpiText(text: string): ParsedGpiResult {
  const normalized = text.replace(/\r/g, "\n");

  const recommendation = extractRecommendation(normalized);
  const riskLevel = extractRiskLevel(normalized);

  const baseScore =
    matchScoreForLabel(normalized, "教师基础分", { allowPrecedingScore: true }) ??
    matchScoreForLabel(normalized, "教师基础", { allowPrecedingScore: true }) ??
    matchScoreForLabel(normalized, "基础分", { allowPrecedingScore: true });
  const stressScore = matchScoreForLabel(normalized, "抗压性", { allowPrecedingScore: true });
  const willpowerScore = matchScoreForLabel(normalized, "意志力", { allowPrecedingScore: true });
  const empathyScore = matchScoreForLabel(normalized, "同理心", { allowPrecedingScore: true });
  const learningScore = matchScoreForLabel(normalized, "敏锐学习", { allowPrecedingScore: true });

  const riskDetails: Record<string, number> = extractVerticalRiskTable(normalized);
  for (const k of RISK_KEYS) {
    if (riskDetails[k] !== undefined) continue;
    const val =
      matchScoreForLabel(normalized, k, { allowPrecedingScore: true }) ??
      matchScoreForLabel(normalized, k.replace("*", ""), { allowPrecedingScore: true });
    if (val !== undefined) riskDetails[k] = val;
  }

  const competency: Record<string, number> = {};
  for (const k of COMP_KEYS) {
    const val = matchScoreForLabel(normalized, k, { allowPrecedingScore: true });
    if (val !== undefined) competency[k] = val;
  }

  const values: Record<string, number> = {};
  for (const k of VALUE_KEYS) {
    const val = matchScoreForLabel(normalized, k, { allowPrecedingScore: false });
    if (val !== undefined) values[k] = val;
  }

  const matchedCount = countMatchedGpi({
    baseScore,
    stressScore,
    willpowerScore,
    empathyScore,
    learningScore,
    riskDetails,
    competency,
    values,
  });

  return {
    recommendation,
    riskLevel,
    baseScore,
    stressScore,
    willpowerScore,
    empathyScore,
    learningScore,
    riskDetails,
    competency,
    values,
    matchedCount,
    warnings: buildGpiWarnings(matchedCount, baseScore, stressScore),
  };
}

function mergeScoreMap(
  primary: Record<string, number>,
  fallback: Record<string, number>
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const source of [fallback, primary]) {
    for (const [key, value] of Object.entries(source || {})) {
      if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    }
  }
  return out;
}

/**
 * 合并简版报告（2 页）与升级版报告（18 页）的解析结果：
 * 简版优先提供推荐等级/风险等级/基础分，升级版补齐缺失维度与扩展明细。
 */
export function mergeParsedGpiResults(
  brief: ParsedGpiResult,
  full: ParsedGpiResult
): ParsedGpiResult {
  const recommendation = brief.recommendation || full.recommendation;
  const riskLevel = brief.riskLevel || full.riskLevel;
  const baseScore = brief.baseScore ?? full.baseScore;
  const stressScore = brief.stressScore ?? full.stressScore;
  const willpowerScore = brief.willpowerScore ?? full.willpowerScore;
  const empathyScore = brief.empathyScore ?? full.empathyScore;
  const learningScore = brief.learningScore ?? full.learningScore;

  const riskDetails = mergeScoreMap(brief.riskDetails, full.riskDetails);
  const competency = mergeScoreMap(brief.competency, full.competency);
  const values = mergeScoreMap(brief.values, full.values);

  const matchedCount = countMatchedGpi({
    baseScore,
    stressScore,
    willpowerScore,
    empathyScore,
    learningScore,
    riskDetails,
    competency,
    values,
  });

  const conflicts: string[] = [];
  if (brief.recommendation && full.recommendation && brief.recommendation !== full.recommendation) {
    conflicts.push(`推荐等级（简版「${brief.recommendation}」vs 升级版「${full.recommendation}」）`);
  }
  if (brief.riskLevel && full.riskLevel && brief.riskLevel !== full.riskLevel) {
    conflicts.push(`风险等级（简版「${brief.riskLevel}」vs 升级版「${full.riskLevel}」）`);
  }
  const corePairs: Array<[string, number | undefined, number | undefined]> = [
    ["教师基础分", brief.baseScore, full.baseScore],
    ["抗压性", brief.stressScore, full.stressScore],
    ["意志力", brief.willpowerScore, full.willpowerScore],
    ["同理心", brief.empathyScore, full.empathyScore],
    ["敏锐学习", brief.learningScore, full.learningScore],
  ];
  for (const [label, bVal, fVal] of corePairs) {
    if (bVal !== undefined && fVal !== undefined && Math.abs(bVal - fVal) > 0.1) {
      conflicts.push(`${label}（简版 ${bVal} vs 升级版 ${fVal}）`);
    }
  }

  const warnings = buildGpiWarnings(matchedCount, baseScore, stressScore);
  if (conflicts.length > 0) {
    warnings.push(`简版与升级版报告以下指标存在差异，已以简版为主，建议人工核对：${conflicts.join("、")}`);
  }

  return {
    recommendation,
    riskLevel,
    baseScore,
    stressScore,
    willpowerScore,
    empathyScore,
    learningScore,
    riskDetails,
    competency,
    values,
    matchedCount,
    warnings,
  };
}

/**
 * 从北森 GPI 文本中提取主要行为特点与工作表现摘要，供非数字字体报告留存文字参考。
 */
export function extractGpiNarrativeSummary(text: string): string {
  const normalized = text.replace(/\r/g, "\n").replace(/[ \t]+/g, " ");
  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const segments: string[] = [];
  const validityMatch = normalized.match(/作答有效性[:：]\s*(高|中|低)/);
  if (validityMatch) {
    segments.push(`作答有效性：${validityMatch[1]}`);
  }

  const sectionKeys = ["工作执行", "解决问题", "协同合作", "压力应对"];
  for (const key of sectionKeys) {
    const idx = lines.findIndex((l) => l === key || l.startsWith(`${key} `));
    if (idx >= 0) {
      const detail =
        lines[idx].length > key.length + 2
          ? lines[idx].slice(key.length).trim()
          : (lines[idx + 1] || "").trim();
      if (detail && /[\u4e00-\u9fa5]/.test(detail)) {
        segments.push(`${key}：${detail.slice(0, 80)}`);
      }
    }
  }

  return segments.join("；");
}
