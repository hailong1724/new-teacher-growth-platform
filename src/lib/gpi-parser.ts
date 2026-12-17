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

function matchScoreForLabel(text: string, label: string): number | undefined {
  const esc = escapeRegExp(label);
  const re = new RegExp(`${esc}\\s*[:：]?\\s*([0-9]+(?:\\.[0-9]+)?)`, "i");
  const m = re.exec(text);
  if (!m) return undefined;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val < 0 || val > 10) return undefined;
  return Number(val.toFixed(1));
}

/**
 * 解析北森 GPI 测评报告文本，提取推荐等级、心理风险等级、核心 5 维及 34 项扩展明细。
 */
export function parseBeisenGpiText(text: string): ParsedGpiResult {
  const normalized = text.replace(/\r/g, "\n");
  const warnings: string[] = [];

  // A blank scan or a legend listing all grades is not a recommendation.
  const grades = new Set(Array.from(normalized.matchAll(/(?:推荐等级|推荐程度|推荐结论|综合建议)\s*[:：]?\s*(强烈推荐|比较推荐|谨慎推荐|不推荐)/g), m => m[1]));
  const recommendation = grades.size === 1 ? [...grades][0] : "";
  const risks = new Set(Array.from(normalized.matchAll(/(?:心理风险等级|心理风险|风险等级)\s*[:：]?\s*(高|中|低)/gi), m => m[1]));
  const riskLevel = risks.size === 1 ? [...risks][0] : "";

  const baseScore =
    matchScoreForLabel(normalized, "教师基础分") ??
    matchScoreForLabel(normalized, "基础分");
  const stressScore = matchScoreForLabel(normalized, "抗压性");
  const willpowerScore = matchScoreForLabel(normalized, "意志力");
  const empathyScore = matchScoreForLabel(normalized, "同理心");
  const learningScore = matchScoreForLabel(normalized, "敏锐学习");

  const riskDetails: Record<string, number> = {};
  for (const k of RISK_KEYS) {
    const val =
      matchScoreForLabel(normalized, k) ??
      matchScoreForLabel(normalized, k.replace("*", ""));
    if (val !== undefined) riskDetails[k] = val;
  }

  const competency: Record<string, number> = {};
  for (const k of COMP_KEYS) {
    const val = matchScoreForLabel(normalized, k);
    if (val !== undefined) competency[k] = val;
  }

  const values: Record<string, number> = {};
  for (const k of VALUE_KEYS) {
    const val = matchScoreForLabel(normalized, k);
    if (val !== undefined) values[k] = val;
  }

  const matchedCount =
    [baseScore, stressScore, willpowerScore, empathyScore, learningScore].filter(
      (x) => x !== undefined
    ).length +
    Object.keys(riskDetails).length +
    Object.keys(competency).length +
    Object.keys(values).length;

  if (matchedCount === 0) {
    warnings.push(
      "未能从该 PDF 提取到可识别的 GPI 数值指标（可能为扫描版图片 PDF 或非标准文本排版），已保留原件文件，请手动核对录入关键分数。"
    );
  } else if (baseScore === undefined || stressScore === undefined) {
    warnings.push("已提取部分指标，建议人工核对核心分值（教师基础分 / 抗压性）是否准确。");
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
