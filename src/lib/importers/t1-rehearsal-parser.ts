import {
  getSheetCell,
  type SafeSheetData,
  type SafeWorkbookData,
} from "../excel-safe";
import {
  DEFAULT_RUBRIC_T1_REHEARSAL,
  type RubricGradeMode,
} from "../rubric-template";
import { resolveGradeBand } from "../rubric-scoring";
import { cleanCandidateName, normalizeProjectName } from "../import-parser";

export interface ParsedDateInfo {
  raw: string;
  /** 已带年份的标准日期 YYYY-MM-DD；缺少年份时为空字符串。 */
  sessionDate: string;
  /** 缺少年份时的 MM-DD，用于前端确认框展示。 */
  monthDay: string;
  needsYearConfirmation: boolean;
}

export interface EvaluationCommentParts {
  raw: string;
  strengths: string;
  improvements: string;
}

export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value).replace(/\r\n?/g, "\n").trim();
}

/**
 * 严格解析分数数字：空白、布尔、数组与带非数字后缀的文本均返回 null，避免把空值当 0 分。
 */
export function parseScoreNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(/\s+/g, "");
  if (!text) return null;
  const cleaned = text.replace(/分$/, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function roundScore(value: number): number {
  return Math.round(value * 10) / 10;
}

const DOT_VARIANTS = /[・•‧∙⋅．･]/g;

/** 统一姓名中的中间点（· 与 ・ 等均规范为 ·），用于展示与匹配。 */
export function normalizeDotName(raw: unknown): string {
  let text = cellText(raw)
    .replace(/[​-‍﻿]/g, "")
    .replace(DOT_VARIANTS, "·");
  text = text.replace(/\s*·\s*/g, "·").replace(/\s+/g, " ");
  return text.trim();
}

/** 教师姓名标准化：同时去除常见项目/角色前缀并规范中间点。 */
export function normalizeTeacherName(raw: unknown): string {
  const normalized = normalizeDotName(raw);
  if (!normalized) return "";
  let cleaned = normalized;
  try {
    const parsed = cleanCandidateName(normalized);
    if (parsed.name) cleaned = parsed.name;
  } catch {
    cleaned = normalized;
  }
  return normalizeDotName(cleaned);
}

/** 姓名匹配键：忽略空白与大小写差异。 */
export function teacherNameKey(raw: unknown): string {
  return normalizeTeacherName(raw).replace(/\s+/g, "").toLowerCase();
}

/**
 * 拆分裂评价记录中的「优势」与「建议」，兼容 ❤️优势：/优势： 与 ❤️建议：/建议：。
 */
export function splitEvaluationText(raw: unknown): EvaluationCommentParts {
  const text = cellText(raw);
  if (!text) return { raw: "", strengths: "", improvements: "" };

  const markerRegex =
    /(?:❤️?|♥️?\s*)?(优势|优点|建议|改进建议|待改进|不足之处)\s*[:：]/g;
  const matches = [...text.matchAll(markerRegex)];
  if (matches.length === 0) {
    return { raw: text, strengths: text, improvements: "" };
  }

  const strengthsParts: string[] = [];
  const improvementsParts: string[] = [];
  matches.forEach((match, idx) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = idx + 1 < matches.length ? matches[idx + 1].index ?? text.length : text.length;
    const content = text.slice(start, end).trim();
    if (!content) return;
    const label = match[1];
    if (label === "优势" || label === "优点") strengthsParts.push(content);
    else improvementsParts.push(content);
  });

  return {
    raw: text,
    strengths: strengthsParts.join("\n").trim(),
    improvements: improvementsParts.join("\n").trim(),
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function validMonthDay(month: number, day: number, year?: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  // 未确认年份时按闰年探针判断 02-29 是否存在，确认年份后必须使用实际年份校验。
  const probeYear = typeof year === "number" && Number.isInteger(year) ? year : 2000;
  const probe = new Date(Date.UTC(probeYear, month - 1, day));
  return probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

/**
 * 解析中文/数字日期文本。缺少 4 位年份时（如「10.22 周四」）标记 needsYearConfirmation。
 */
export function parseDateTextValue(
  raw: unknown,
  confirmedYear?: number | null
): ParsedDateInfo | null {
  const text = cellText(raw);
  if (!text) return null;

  const full = text.match(/(\d{4})\s*[年./\-]\s*(\d{1,2})\s*[月./\-]\s*(\d{1,2})\s*日?/);
  if (full) {
    const year = Number(full[1]);
    const month = Number(full[2]);
    const day = Number(full[3]);
    if (year >= 1900 && year <= 2200 && validMonthDay(month, day, year)) {
      return {
        raw: text,
        sessionDate: `${year}-${pad2(month)}-${pad2(day)}`,
        monthDay: `${pad2(month)}-${pad2(day)}`,
        needsYearConfirmation: false,
      };
    }
    // 已带 4 位年份但日期非法（如 2026-02-29），不得降级当成无年份日期继续解析。
    return null;
  }

  const monthDay = text.match(/(?<!\d)(\d{1,2})\s*[月./\-]\s*(\d{1,2})\s*日?/);
  if (monthDay) {
    const month = Number(monthDay[1]);
    const day = Number(monthDay[2]);
    const confirmed =
      typeof confirmedYear === "number" &&
      Number.isInteger(confirmedYear) &&
      confirmedYear >= 1900 &&
      confirmedYear <= 2200;
    if (validMonthDay(month, day, confirmed ? confirmedYear : undefined)) {
      const md = `${pad2(month)}-${pad2(day)}`;
      return {
        raw: text,
        sessionDate: confirmed ? `${confirmedYear}-${md}` : "",
        monthDay: md,
        needsYearConfirmation: !confirmed,
      };
    }
  }

  return null;
}

const DATE_LABELS = ["课检日期", "磨课日期", "日期", "时间"];
const REVIEWER_LABELS = ["评课人", "评委", "评分人", "打分人", "评价人", "评审人"];

/**
 * 在元信息单元格中查找「标签：值」或以相邻单元格承载的值。
 */
export function findLabeledValue(
  sheet: SafeSheetData,
  labels: readonly string[],
  options?: { maxRow?: number; excludeRow?: number }
): string {
  const maxRow = Math.min(options?.maxRow ?? sheet.rows.length, sheet.rows.length);
  for (let r = 1; r <= maxRow; r++) {
    if (options?.excludeRow === r) continue;
    const row = sheet.rows[r - 1] ?? [];
    for (let c = 0; c < row.length; c++) {
      const text = cellText(row[c]);
      if (!text) continue;
      for (const label of labels) {
        const idx = text.indexOf(label);
        if (idx < 0) continue;
        const after = text
          .slice(idx + label.length)
          .replace(/^[\s:：\-—]+/, "")
          .trim();
        if (after && !/^[:：]?$/.test(after)) {
          return after;
        }
        // 标签在单元格内，值在右侧或下方相邻单元格
        for (let offset = 1; offset <= 3; offset++) {
          const right = cellText(row[c + offset]);
          if (right && !right.includes(label)) return right;
        }
        if (r < sheet.rows.length) {
          const belowRow = sheet.rows[r] ?? [];
          const below = cellText(belowRow[c]);
          if (below && !labels.some((l) => below.includes(l))) return below;
        }
      }
    }
  }
  return "";
}

export function findDateInSheet(
  sheet: SafeSheetData,
  options?: {
    maxRow?: number;
    excludeHeaderRow?: number;
    confirmedYear?: number | null;
    onInvalid?: (raw: string) => void;
  }
): ParsedDateInfo | null {
  const maxRow = Math.min(options?.maxRow ?? sheet.rows.length, sheet.rows.length);
  // 优先读取带日期标签的单元格
  for (let r = 1; r <= maxRow; r++) {
    if (options?.excludeHeaderRow === r) continue;
    const row = sheet.rows[r - 1] ?? [];
    for (let c = 0; c < row.length; c++) {
      const text = cellText(row[c]);
      if (!text) continue;
      if (DATE_LABELS.some((label) => text.includes(label))) {
        const parsed = parseDateTextValue(text, options?.confirmedYear);
        if (parsed) return parsed;
        if (looksLikeInvalidDateText(text)) options?.onInvalid?.(text);
        for (let offset = 1; offset <= 3; offset++) {
          const neighbor = parseDateTextValue(row[c + offset], options?.confirmedYear);
          if (neighbor) return neighbor;
          const neighborText = cellText(row[c + offset]);
          if (neighborText && looksLikeInvalidDateText(neighborText)) {
            options?.onInvalid?.(neighborText);
          }
        }
      }
    }
  }
  // 再扫描表头前区域任意日期文本
  for (let r = 1; r <= maxRow; r++) {
    if (options?.excludeHeaderRow === r) continue;
    const row = sheet.rows[r - 1] ?? [];
    for (const cell of row) {
      const text = cellText(cell);
      if (!text) continue;
      if (!/[年月日./\-]/.test(text)) continue;
      const parsed = parseDateTextValue(text, options?.confirmedYear);
      if (parsed) return parsed;
      if (looksLikeInvalidDateText(text)) options?.onInvalid?.(text);
    }
  }
  return null;
}

const FULL_DATE_PATTERN = /(\d{4})\s*[年./\-]\s*(\d{1,2})\s*[月./\-]\s*(\d{1,2})\s*日?/;
const MONTH_DAY_PATTERN = /(?<!\d)(\d{1,2})\s*[月./\-]\s*(\d{1,2})\s*日?/;

/** 判断文本是否像日期，用于在解析失败时报出非法日期，而不是静默忽略。 */
export function looksLikeInvalidDateText(text: string): boolean {
  if (!text) return false;
  if (FULL_DATE_PATTERN.test(text)) return true;
  return /(日期|时间|月|日)/.test(text) && MONTH_DAY_PATTERN.test(text);
}

export const ABSENCE_MARKER_RE = /(没听到|未听到|不打分|请假|缺席|去厕所)/;

/**
 * 独立短文本缺席标记：仅匹配「请假」「没听到」「去厕所」等短标记，
 * 避免把长评语里的「没听到家长提问」「学生请假流程清晰」误判为缺席。
 */
export function isStandaloneAbsenceMarker(raw: unknown): boolean {
  const text = cellText(raw).replace(/\s+/g, "");
  if (!text) return false;
  if (/[，。；;,.!?！？\n]/.test(text)) return false;
  if (text.length > 8) return false;
  if (/^(?:没听到|未听到|不打分|请假|缺席|去厕所|生病请假|事假|病假|未参加|未出席|未到)$/.test(text)) {
    return true;
  }
  return ABSENCE_MARKER_RE.test(text) && text.length <= 6;
}

export function findSheetTitle(
  sheet: SafeSheetData,
  maxRow: number,
  fallback = ""
): string {
  const limit = Math.min(maxRow, sheet.rows.length);
  for (let r = 1; r <= limit; r++) {
    const row = sheet.rows[r - 1] ?? [];
    for (const cell of row) {
      const text = cellText(cell);
      if (!text) continue;
      if (DATE_LABELS.some((l) => text.startsWith(l) || text.includes(`${l}：`) || text.includes(`${l}:`))) {
        continue;
      }
      if (REVIEWER_LABELS.some((l) => text.startsWith(l) || text.includes(`${l}：`) || text.includes(`${l}:`))) {
        continue;
      }
      if (/^项目\s*[:：]/.test(text) || /^校区\s*[:：]/.test(text)) continue;
      return text;
    }
  }
  return fallback;
}

export function detectProjectFromText(...texts: string[]): string {
  for (const text of texts) {
    if (!text) continue;
    const normalized = normalizeProjectName(text);
    if (normalized.project) return normalized.project;
  }
  return "";
}

export interface T1RehearsalItemScores {
  teachingGoal: number | null;
  contentDesign: number | null;
  materialsBoard: number | null;
  languageAccuracy: number | null;
  interactionMgmt: number | null;
}

export interface T1RehearsalRow {
  sheetName: string;
  rowNumber: number;
  teacherName: string;
  name: string;
  normalizedName: string;
  scores: T1RehearsalItemScores;
  itemScores: T1RehearsalItemScores;
  evaluationRecord: string;
  strengths: string;
  improvements: string;
  /** 表级共同学习心得绝不复制到个人记录。 */
  studyReflection: "";
  declaredTotal: number | null;
  calculatedTotal: number | null;
  totalScore: number | null;
  scorePct: number | null;
  gradeBand: string | null;
  errors: string[];
  warnings: string[];
  hardErrors: string[];
  valid: boolean;
  blocking: boolean;
  /** 服务端匹配到的教师档案信息（预览阶段补全）。 */
  teacherId?: string;
  matchedTeacherName?: string;
  matchedProject?: string;
  matchedMentorName?: string;
  matchStatus?: "matched" | "unmatched" | "ambiguous" | "conflict";
  unmatched?: boolean;
}

export interface T1RehearsalSessionPreview {
  title: string;
  sessionDate: string;
  project: string;
  reviewerName: string;
  importedBy?: string;
  templateCode: string;
  templateVersionId?: string | null;
  sessionReflection: string;
  sourceFileHash: string;
}

export interface T1RehearsalParseResult {
  kind: "t1_rehearsal";
  templateCode: string;
  gradeMode: RubricGradeMode;
  effectiveMaxScore: number;
  title: string;
  sessionDate: string;
  dateRaw: string;
  monthDay: string;
  needsYearConfirmation: boolean;
  dateError?: string;
  project: string;
  reviewerName: string;
  sessionReflection: string;
  session: T1RehearsalSessionPreview;
  rows: T1RehearsalRow[];
  errors: string[];
  warnings: string[];
  fileHash: string;
  skippedBlankSheets: number;
  skippedSheets: string[];
  identifiedSheets: string[];
}

export interface T1RehearsalParseOptions {
  fileName?: string;
  defaultProject?: string;
  today?: string;
  confirmedYear?: number | null;
  reviewerName?: string;
}

interface T1HeaderMap {
  headerRow: number; // 1-indexed
  teacherCol: number;
  itemCols: Record<keyof T1RehearsalItemScores, number | null>;
  totalCol: number | null;
  recordCol: number | null;
}

function normalizedHeader(text: string): string {
  return cellText(text)
    .replace(/\r?\n/g, "")
    .replace(/\s+/g, "")
    .replace(/[（(].*?[）)]/g, "")
    .trim();
}

function matchItemCol(header: string, aliases: readonly string[]): boolean {
  const norm = normalizedHeader(header);
  if (!norm) return false;
  return aliases.some((alias) => norm.includes(alias));
}

function findT1Header(sheet: SafeSheetData): T1HeaderMap | null {
  const aliases: Record<keyof T1RehearsalItemScores, string[]> = {
    teachingGoal: ["教学目标"],
    contentDesign: ["教学内容设计", "教学内容与设计"],
    materialsBoard: ["教具与板书设计", "教具与板书"],
    languageAccuracy: ["教师语言准确性", "教师语言"],
    interactionMgmt: ["互动与课堂管理", "互动与课堂"],
  };
  const keys = Object.keys(aliases) as Array<keyof T1RehearsalItemScores>;

  let best: T1HeaderMap | null = null;
  let bestScore = 0;
  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] ?? [];
    const itemCols: Record<keyof T1RehearsalItemScores, number | null> = {
      teachingGoal: null,
      contentDesign: null,
      materialsBoard: null,
      languageAccuracy: null,
      interactionMgmt: null,
    };
    let matched = 0;
    let teacherCol: number | null = null;
    let totalCol: number | null = null;
    let recordCol: number | null = null;
    for (let c = 0; c < row.length; c++) {
      const text = cellText(row[c]);
      if (!text) continue;
      if (
        teacherCol === null &&
        (/^(磨课教师|教师姓名|新师姓名|姓名|学员|教师)$/.test(normalizedHeader(text)) ||
          /(磨课教师|教师姓名|新师姓名)/.test(normalizedHeader(text))) &&
        !/(评课|评委|评分|打分|总分)/.test(normalizedHeader(text))
      ) {
        teacherCol = c + 1;
      }
      if (totalCol === null && /总分|合计/.test(normalizedHeader(text))) {
        totalCol = c + 1;
      }
      if (
        recordCol === null &&
        /(评价记录|评语|评价|建议|优势|改进)/.test(normalizedHeader(text)) &&
        !/(教师|姓名|总分)/.test(normalizedHeader(text))
      ) {
        recordCol = c + 1;
      }
      for (const key of keys) {
        if (itemCols[key] === null && matchItemCol(text, aliases[key])) {
          itemCols[key] = c + 1;
          matched++;
          break;
        }
      }
    }
    if (teacherCol !== null && matched > bestScore) {
      bestScore = matched;
      best = { headerRow: r + 1, teacherCol, itemCols, totalCol, recordCol };
    }
  }
  if (!best || bestScore < 4) return null;
  return best;
}

function extractSessionReflection(sheet: SafeSheetData): string {
  for (let r = 1; r <= sheet.rows.length; r++) {
    const row = sheet.rows[r - 1] ?? [];
    const width = Math.max(row.length, 1);
    for (let c = 1; c <= width; c++) {
      const text = cellText(getSheetCell(sheet, r, c, false));
      if (!text || !text.includes("学习心得")) continue;
      const after = text
        .replace(/^.*?学习心得\s*[:：]?\s*/, "")
        .trim();
      if (after) return after;
      // 检查合并区或相邻右侧/下方的内容
      const mergedText = cellText(getSheetCell(sheet, r, c, true));
      if (mergedText && mergedText !== text && mergedText.includes("学习心得")) {
        const stripped = mergedText.replace(/^.*?学习心得\s*[:：]?\s*/, "").trim();
        if (stripped) return stripped;
      }
      for (let offset = 1; offset <= 3; offset++) {
        const right = cellText(getSheetCell(sheet, r, c + offset, true));
        if (right && !right.includes("学习心得")) return right;
      }
      if (r < sheet.rows.length) {
        const below = cellText(getSheetCell(sheet, r + 1, c, true));
        if (below && !below.includes("学习心得")) return below;
      }
    }
  }
  return "";
}

function rowContainsReflectionLabel(sheet: SafeSheetData, row1: number): boolean {
  const row = sheet.rows[row1 - 1] ?? [];
  return row.some((cell) => cellText(cell).includes("学习心得"));
}

function rowContainsAbsenceOrReflection(sheet: SafeSheetData, row1: number): string {
  const row = sheet.rows[row1 - 1] ?? [];
  for (const cell of row) {
    const t = cellText(cell);
    if (t.includes("学习心得")) return "reflection";
    if (/缺席|请假/.test(t)) return "absent";
  }
  return "";
}

function parseT1TeacherRow(
  sheet: SafeSheetData,
  row1: number,
  header: T1HeaderMap,
  sheetName: string
): T1RehearsalRow | null {
  const rawName = cellText(getSheetCell(sheet, row1, header.teacherCol, true));
  if (!rawName) return null;
  if (rowContainsReflectionLabel(sheet, row1)) return null;
  if (/^(合计|平均|备注|说明|学习心得)/.test(rawName)) return null;

  const teacherName = normalizeTeacherName(rawName);
  if (!teacherName) return null;

  const errors: string[] = [];
  const warnings: string[] = [];
  const hardErrors: string[] = [];
  const scores: T1RehearsalItemScores = {
    teachingGoal: null,
    contentDesign: null,
    materialsBoard: null,
    languageAccuracy: null,
    interactionMgmt: null,
  };

  const itemDefs = DEFAULT_RUBRIC_T1_REHEARSAL.items;
  for (const item of itemDefs) {
    const key = item.key as keyof T1RehearsalItemScores;
    const col = header.itemCols[key];
    if (!col) {
      const msg = `第 ${row1} 行缺少「${item.label}」列或单元格。`;
      errors.push(msg);
      hardErrors.push(msg);
      continue;
    }
    const raw = getSheetCell(sheet, row1, col, false);
    const parsed = parseScoreNumber(raw);
    if (parsed === null) {
      const text = cellText(raw);
      const msg = text
        ? `第 ${row1} 行「${item.label}」得分「${text}」不是有效数字。`
        : `第 ${row1} 行「${item.label}」缺少分数。`;
      errors.push(msg);
      hardErrors.push(msg);
      continue;
    }
    if (parsed < 0 || parsed > item.max) {
      const msg = `第 ${row1} 行「${item.label}」得分 ${parsed} 超出满分 ${item.max} 分。`;
      errors.push(msg);
      hardErrors.push(msg);
      continue;
    }
    scores[key] = parsed;
  }

  const allValid = itemDefs.every(
    (item) => scores[item.key as keyof T1RehearsalItemScores] !== null
  );
  const calculatedTotal = allValid
    ? roundScore(
        itemDefs.reduce(
          (sum, item) => sum + Number(scores[item.key as keyof T1RehearsalItemScores]),
          0
        )
      )
    : null;

  let declaredTotal: number | null = null;
  if (header.totalCol) {
    const rawTotal = getSheetCell(sheet, row1, header.totalCol, false);
    declaredTotal = parseScoreNumber(rawTotal);
    if (declaredTotal === null && cellText(rawTotal)) {
      warnings.push(`第 ${row1} 行总分栏「${cellText(rawTotal)}」无法识别为数字，已按分项合计重算。`);
    }
  }
  if (
    allValid &&
    calculatedTotal !== null &&
    declaredTotal !== null &&
    Math.abs(declaredTotal - calculatedTotal) > 0.01
  ) {
    const msg = `第 ${row1} 行总分 ${declaredTotal} 与 5 项分项合计 ${calculatedTotal} 不一致（总分与公式不符）。`;
    errors.push(msg);
    hardErrors.push(msg);
  }

  let recordParts: EvaluationCommentParts = { raw: "", strengths: "", improvements: "" };
  if (header.recordCol) {
    recordParts = splitEvaluationText(getSheetCell(sheet, row1, header.recordCol, false));
  } else {
    // 兜底：在行内寻找含「优势/建议」文本的单元格
    const row = sheet.rows[row1 - 1] ?? [];
    for (const cell of row) {
      const text = cellText(cell);
      if (/(优势|建议)\s*[:：]/.test(text)) {
        recordParts = splitEvaluationText(text);
        break;
      }
    }
  }

  const totalScore = allValid ? calculatedTotal : null;
  const scorePct =
    totalScore !== null ? roundScore((totalScore / 100) * 100) : null;
  const gradeBand =
    scorePct !== null
      ? resolveGradeBand(DEFAULT_RUBRIC_T1_REHEARSAL, totalScore ?? 0, scorePct)?.label ?? null
      : null;

  // 即使存在硬错误，也保留分项数值与服务端重算结果，便于预览核对。
  const valid = errors.length === 0;
  return {
    sheetName,
    rowNumber: row1,
    teacherName,
    name: teacherName,
    normalizedName: normalizeDotName(teacherName),
    scores,
    itemScores: { ...scores },
    evaluationRecord: recordParts.raw,
    strengths: recordParts.strengths,
    improvements: recordParts.improvements,
    studyReflection: "",
    declaredTotal,
    calculatedTotal,
    totalScore,
    scorePct,
    gradeBand,
    errors,
    warnings,
    hardErrors,
    valid,
    blocking: !valid,
  };
}

/**
 * 解析 T1 批磨课互评表工作簿（可在服务端预览与提交复用）。
 */
export function parseT1RehearsalWorkbook(
  wb: SafeWorkbookData,
  options?: T1RehearsalParseOptions
): T1RehearsalParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rows: T1RehearsalRow[] = [];
  const identifiedSheets: string[] = [];
  const skippedSheets: string[] = [];

  let title = "";
  let sessionDate = "";
  let dateRaw = "";
  let monthDay = "";
  let needsYearConfirmation = false;
  let dateError = "";
  let reviewerName = "";
  let project = options?.defaultProject
    ? normalizeProjectName(options.defaultProject).project
    : "";
  let sessionReflection = "";

  for (const sheet of wb.sheets) {
    const header = findT1Header(sheet);
    if (!header) {
      if (sheet.rows.some((r) => r.some((c) => cellText(c) !== ""))) {
        skippedSheets.push(sheet.name);
      }
      continue;
    }
    identifiedSheets.push(sheet.name);

    if (!title) {
      title = findSheetTitle(sheet, header.headerRow - 1, "");
    }
    if (!reviewerName) {
      reviewerName = findLabeledValue(sheet, REVIEWER_LABELS, {
        maxRow: header.headerRow - 1,
      });
    }
    if (!project) {
      const projectLabel = findLabeledValue(sheet, ["项目", "学科", "报考项目"], {
        maxRow: header.headerRow - 1,
      });
      project =
        detectProjectFromText(projectLabel, title, sheet.name) || "";
    }
    if (!dateRaw) {
      const dateInfo = findDateInSheet(sheet, {
        maxRow: header.headerRow - 1,
        confirmedYear: options?.confirmedYear,
        onInvalid: (raw) => {
          if (!dateError) dateError = `日期「${raw}」不是合法日期，请核对后重新上传。`;
        },
      });
      if (dateInfo) {
        sessionDate = dateInfo.sessionDate;
        dateRaw = dateInfo.raw;
        monthDay = dateInfo.monthDay;
        needsYearConfirmation = dateInfo.needsYearConfirmation;
        dateError = "";
      }
    }
    if (!sessionReflection) {
      sessionReflection = extractSessionReflection(sheet);
    }

    for (let r = header.headerRow + 1; r <= sheet.rows.length; r++) {
      const rawRow = sheet.rows[r - 1];
      if (!rawRow || rawRow.every((cell) => cellText(cell) === "")) continue;
      if (rowContainsReflectionLabel(sheet, r)) continue;
      const parsed = parseT1TeacherRow(sheet, r, header, sheet.name);
      if (parsed) {
        if (identifiedSheets.length > 1) {
          parsed.errors = parsed.errors.map((m) => `「${sheet.name}」${m}`);
          parsed.hardErrors = parsed.hardErrors.map((m) => `「${sheet.name}」${m}`);
        }
        rows.push(parsed);
      }
    }
  }

  const allErrors: string[] = [];
  if (dateError) allErrors.push(dateError);
  for (const row of rows) {
    allErrors.push(...row.errors);
  }
  if (identifiedSheets.length === 0) {
    allErrors.push("未识别到批磨课互评表表头（需包含磨课教师、教学目标、教学内容设计、教具与板书设计、教师语言准确性、互动与课堂管理、总分等列）。");
  } else if (rows.length === 0 && allErrors.length === 0) {
    warnings.push("已识别批磨课互评表表头，但未找到可导入的教师评分行。");
  }

  if (needsYearConfirmation && dateRaw) {
    warnings.push(`日期「${dateRaw}」缺少年份，导入前请确认年份。`);
  }

  if (options?.reviewerName && !reviewerName) reviewerName = options.reviewerName;
  const resolvedTitle = title || "批磨课互评表";
  if (!dateRaw && identifiedSheets.length > 0) {
    warnings.push("未识别到磨课日期，请核对场次日期后再提交。");
  }

  const session: T1RehearsalSessionPreview = {
    title: resolvedTitle,
    sessionDate,
    project,
    reviewerName,
    templateCode: DEFAULT_RUBRIC_T1_REHEARSAL.code,
    sessionReflection,
    sourceFileHash: wb.fileHash,
  };

  return {
    kind: "t1_rehearsal",
    templateCode: DEFAULT_RUBRIC_T1_REHEARSAL.code,
    gradeMode: DEFAULT_RUBRIC_T1_REHEARSAL.gradeMode,
    effectiveMaxScore: 100,
    title: resolvedTitle,
    sessionDate,
    dateRaw,
    monthDay,
    needsYearConfirmation,
    ...(dateError ? { dateError } : {}),
    project,
    reviewerName,
    sessionReflection,
    session,
    rows,
    errors: allErrors,
    warnings,
    fileHash: wb.fileHash,
    skippedBlankSheets: 0,
    skippedSheets,
    identifiedSheets,
  };
}

export const parseT1Rehearsal = parseT1RehearsalWorkbook;
export const parseRehearsalWorkbook = parseT1RehearsalWorkbook;
export const parseT1RehearsalSheet = parseT1RehearsalWorkbook;
export const parseRehearsalSheet = parseT1RehearsalWorkbook;

export default parseT1RehearsalWorkbook;
