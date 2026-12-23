import {
  getSheetCell,
  type SafeSheetData,
  type SafeWorkbookData,
} from "../excel-safe";
import {
  DEFAULT_RUBRIC_T2_PARENT_MEETING,
  type RubricGradeMode,
  type RubricItemDef,
} from "../rubric-template";
import { parseDropdownLevelScore, scoreTemplateItems } from "../rubric-scoring";
import { normalizeProjectName } from "../import-parser";
import {
  ABSENCE_MARKER_RE,
  cellText,
  detectProjectFromText,
  findDateInSheet,
  findLabeledValue,
  findSheetTitle,
  isStandaloneAbsenceMarker,
  looksLikeInvalidDateText,
  normalizeDotName,
  normalizeTeacherName,
  parseDateTextValue,
  parseScoreNumber,
  roundScore,
  splitEvaluationText,
  teacherNameKey,
} from "./t1-rehearsal-parser";

const T2_ITEM_ALIASES: Record<string, string[]> = {
  professionalTrust: ["专业与信服", "专业信服"],
  expressionFluency: ["表达与流畅", "表达流畅"],
  contentStructure: ["内容结构"],
  interactionDesign: ["互动设计"],
  renewalComm: ["续费沟通"],
  qaAgility: ["答辩应变"],
  bonusAppeal: ["现场感染力", "感染力"],
  bonusInnovation: ["创新设计"],
};

const MAIN_ITEM_KEYS = [
  "professionalTrust",
  "expressionFluency",
  "contentStructure",
  "interactionDesign",
  "renewalComm",
  "qaAgility",
] as const;
const BONUS_ITEM_KEYS = ["bonusAppeal", "bonusInnovation"] as const;

const T2_HEADER_ANCHORS = [
  "专业与信服",
  "专业信服",
  "表达与流畅",
  "表达流畅",
  "内容结构",
  "互动设计",
  "续费沟通",
  "答辩应变",
];

const SKIP_SHEET_NAME =
  /(使用说明|评分标准说明|评分标准|标准说明|填写说明|注意事项|汇总|统计|示例|模板|说明)/;

export interface T2ParentMeetingItemScores {
  professionalTrust: number | null;
  expressionFluency: number | null;
  contentStructure: number | null;
  interactionDesign: number | null;
  renewalComm: number | null;
  qaAgility: number | null;
  bonusAppeal: number | null;
  bonusInnovation: number | null;
}

export interface T2ParentMeetingRow {
  sheetName: string;
  rowNumber: number;
  teacherName: string;
  name: string;
  normalizedName: string;
  judgeName: string;
  project: string;
  campus: string;
  rowStatus: "scored" | "partial_scored" | "comment_only" | "absent";
  status: "scored" | "partial_scored" | "comment_only" | "absent";
  absentReason: string;
  columnShifted: boolean;
  scores: Partial<T2ParentMeetingItemScores>;
  itemScores: Partial<T2ParentMeetingItemScores>;
  levels: Record<string, string>;
  sectionScores?: Record<string, { score: number; max: number; pct: number | null }>;
  declaredTotal: number | null;
  totalScore: number | null;
  effectiveMaxScore: number;
  maxScore: number;
  scorePct: number | null;
  gradeMode: RubricGradeMode;
  gradeBand: string | null;
  isAlert: boolean;
  strengths: string;
  improvements: string;
  comment: string;
  errors: string[];
  warnings: string[];
  hardErrors: string[];
  valid: boolean;
  blocking: boolean;
  teacherId?: string;
  matchedTeacherName?: string;
  matchedProject?: string;
  matchedMentorName?: string;
  matchStatus?: "matched" | "unmatched" | "ambiguous" | "conflict";
  unmatched?: boolean;
}

export interface T2ParentMeetingSessionPreview {
  title: string;
  inspectionDate: string;
  campus: string;
  venue: string;
  scene: "parent_meeting";
  project: string;
  organizerName: string;
  reviewerName: string;
  templateCode: string;
  sourceFileHash: string;
}

export interface T2ParentMeetingParseResult {
  kind: "t2_parent_meeting";
  templateCode: string;
  gradeMode: RubricGradeMode;
  effectiveMaxScore: number;
  maxScore: number;
  title: string;
  sessionDate: string;
  inspectionDate: string;
  date: string;
  rawDate: string;
  dateRaw: string;
  dateText: string;
  monthDay: string;
  needsYearConfirmation: boolean;
  dateError?: string;
  campus: string;
  venue: string;
  project: string;
  reviewerName: string;
  organizerName: string;
  sessionReflection: string;
  session: T2ParentMeetingSessionPreview;
  rows: T2ParentMeetingRow[];
  errors: string[];
  warnings: string[];
  fileHash: string;
  sourceFileHash: string;
  sessionKey: string;
  duplicateImportHint: string;
  skippedBlankSheets: number;
  skippedSheets: string[];
  identifiedSheets: string[];
}

export interface T2ParentMeetingParseOptions {
  fileName?: string;
  defaultProject?: string;
  today?: string;
  confirmedYear?: number | null;
}

interface T2HeaderMap {
  headerRow: number;
  teacherCol: number | null;
  judgeCol: number | null;
  projectCol: number | null;
  campusCol: number | null;
  totalCol: number | null;
  strengthsCol: number | null;
  improvementsCol: number | null;
  commentCol: number | null;
  itemCols: Record<string, number | null>;
  matchedAnchors: number;
}

function normHeader(text: string): string {
  return cellText(text)
    .replace(/\r?\n/g, "")
    .replace(/\s+/g, "")
    .replace(/[（(].*?[）)]/g, "")
    .trim();
}

function findT2Header(sheet: SafeSheetData): T2HeaderMap | null {
  let best: T2HeaderMap | null = null;
  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] ?? [];
    const itemCols: Record<string, number | null> = {};
    for (const key of Object.keys(T2_ITEM_ALIASES)) itemCols[key] = null;
    let teacherCol: number | null = null;
    let judgeCol: number | null = null;
    let projectCol: number | null = null;
    let campusCol: number | null = null;
    let totalCol: number | null = null;
    let strengthsCol: number | null = null;
    let improvementsCol: number | null = null;
    let commentCol: number | null = null;
    let matchedAnchors = 0;

    for (let c = 0; c < row.length; c++) {
      const rawText = cellText(row[c]);
      const h = normHeader(rawText);
      if (!h) continue;

      for (const [key, aliases] of Object.entries(T2_ITEM_ALIASES)) {
        if (itemCols[key] === null && aliases.some((alias) => h.includes(alias))) {
          itemCols[key] = c + 1;
          if (T2_HEADER_ANCHORS.some((anchor) => h.includes(anchor))) matchedAnchors++;
          break;
        }
      }

      if (
        teacherCol === null &&
        (/(教师姓名|新师姓名|上课教师|学员姓名|教师|学员)/.test(h) ||
          h === "姓名" ||
          h === "新师") &&
        !/(评委|评分|打分|评课|导师|家长)/.test(h)
      ) {
        teacherCol = c + 1;
      }
      if (
        judgeCol === null &&
        /(评课人|评委|评分人|打分人|评价人|评审人)/.test(h) &&
        !/(教师|姓名|总分)/.test(h)
      ) {
        judgeCol = c + 1;
      }
      if (projectCol === null && /^(项目|项目名称|报考项目|学科|所属学科|所属项目)$/.test(h)) {
        projectCol = c + 1;
      }
      if (campusCol === null && /校区/.test(h) && !/跨校区/.test(h)) {
        campusCol = c + 1;
      }
      if (totalCol === null && /(总分|合计)/.test(h)) {
        totalCol = c + 1;
      }
      if (
        strengthsCol === null &&
        /(优势|优点|亮点)/.test(h) &&
        !/(建议|改进|待提升)/.test(h) &&
        !/(教师|姓名|总分)/.test(h)
      ) {
        strengthsCol = c + 1;
      }
      if (
        improvementsCol === null &&
        /(建议|改进|待提升)/.test(h) &&
        !/(教师|姓名|总分|优势)/.test(h)
      ) {
        improvementsCol = c + 1;
      }
      if (
        commentCol === null &&
        /(评语|评价记录|综合评价|评价|备注|评课意见)/.test(h) &&
        !/(教师|姓名|总分|评委|评分人|评课人|优势|建议|改进)/.test(h)
      ) {
        commentCol = c + 1;
      }
    }

    // 教师列兜底：选择第一个非评分/非序号列
    if (teacherCol === null) {
      for (let c = 1; c <= row.length; c++) {
        const h = normHeader(cellText(row[c - 1]));
        if (!h) continue;
        if (/(序号|编号|项目|校区|总分|合计|评委|评分|评课|打分)/.test(h)) continue;
        if (Object.values(itemCols).includes(c)) continue;
        teacherCol = c;
        break;
      }
    }

    if (matchedAnchors < 4) continue;
    const candidate: T2HeaderMap = {
      headerRow: r + 1,
      teacherCol,
      judgeCol,
      projectCol,
      campusCol,
      totalCol,
      strengthsCol,
      improvementsCol,
      commentCol,
      itemCols,
      matchedAnchors,
    };
    if (!best || matchedAnchors > best.matchedAnchors) best = candidate;
  }
  return best;
}

function itemDefByKey(key: string): RubricItemDef | undefined {
  return DEFAULT_RUBRIC_T2_PARENT_MEETING.items.find((item) => item.key === key);
}

function scoreAllowedForItem(item: RubricItemDef, score: number): boolean {
  if (item.options && item.options.length > 0) {
    return item.options.some((opt) => Math.abs(opt.score - score) <= 0.01);
  }
  return score >= 0 && score <= item.max;
}

function allowedOptionsText(item: RubricItemDef): string {
  if (!item.options || item.options.length === 0) return `0–${item.max}`;
  return item.options.map((o) => `${o.label}(${o.score})`).join(" / ");
}

function isRowAbsent(
  sheet: SafeSheetData,
  row1: number,
  header: T2HeaderMap
): { absent: boolean; reason: string } {
  // 仅检查分值单元格（含总分列）或独立短文本标记，避免长评语误判。
  const scoreCols = new Set<number>();
  for (const col of Object.values(header.itemCols)) {
    if (col) scoreCols.add(col);
  }
  if (header.totalCol) scoreCols.add(header.totalCol);
  for (const col of scoreCols) {
    const text = cellText(getSheetCell(sheet, row1, col, false));
    if (!text) continue;
    const match = text.match(ABSENCE_MARKER_RE);
    if (match) return { absent: true, reason: match[0] };
  }
  const row = sheet.rows[row1 - 1] ?? [];
  for (const cell of row) {
    const text = cellText(cell);
    if (!text) continue;
    if (isStandaloneAbsenceMarker(text)) {
      return { absent: true, reason: text.trim() };
    }
  }
  return { absent: false, reason: "" };
}

function extractJudgeFromSheetName(sheetName: string): string {
  const name = cellText(sheetName);
  if (!name) return "";
  if (/^(sheet|工作表|家长会课检|课检评分|评分表|评分标准|使用说明)/i.test(name)) return "";
  if (/(评分表|打分表|模板|说明|汇总|统计)/.test(name)) return "";
  const stripped = name
    .replace(/^(评委|评课人|评分人|打分人|评价人)[-_—\s:：]+/, "")
    .replace(/(老师)?(的打分表|评分表|打分|评分)$/, "")
    .trim();
  return stripped || name;
}

function findT2Title(sheet: SafeSheetData, maxRow: number): string {
  const limit = Math.min(maxRow, sheet.rows.length);
  for (let r = 1; r <= limit; r++) {
    const row = sheet.rows[r - 1] ?? [];
    for (const cell of row) {
      const text = cellText(cell);
      if (!text) continue;
      if (/评分表|课检|家长会|互评/.test(text) && !/日期|时间|评课人/.test(text)) {
        return text;
      }
    }
  }
  return findSheetTitle(sheet, maxRow, "");
}

function findMetadataDate(
  sheet: SafeSheetData,
  maxRow: number,
  confirmedYear?: number | null,
  onInvalid?: (raw: string) => void
): ReturnType<typeof parseDateTextValue> {
  // 先看显式标签
  for (let r = 1; r <= Math.min(maxRow, sheet.rows.length); r++) {
    const row = sheet.rows[r - 1] ?? [];
    for (let c = 0; c < row.length; c++) {
      const text = cellText(row[c]);
      if (!text) continue;
      if (/日期|时间/.test(text)) {
        const direct = parseDateTextValue(text, confirmedYear);
        if (direct) return direct;
        if (looksLikeInvalidDateText(text)) onInvalid?.(text);
        for (let offset = 1; offset <= 3; offset++) {
          const near = parseDateTextValue(row[c + offset], confirmedYear);
          if (near) return near;
          const nearText = cellText(row[c + offset]);
          if (nearText && looksLikeInvalidDateText(nearText)) onInvalid?.(nearText);
        }
      }
    }
  }
  return findDateInSheet(sheet, { maxRow, confirmedYear, onInvalid });
}

function parseT2Row(
  sheet: SafeSheetData,
  row1: number,
  header: T2HeaderMap,
  sheetMeta: {
    judgeName: string;
    project: string;
    campus: string;
  }
): T2ParentMeetingRow | null {
  const rawName = header.teacherCol
    ? cellText(getSheetCell(sheet, row1, header.teacherCol, false))
    : "";
  const teacherName = normalizeTeacherName(rawName);
  if (!teacherName) return null;
  if (/^(合计|平均|小计|备注|说明|序号|教师姓名|姓名)$/.test(teacherName)) return null;

  const row = sheet.rows[row1 - 1] ?? [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const hardErrors: string[] = [];
  const levels: Record<string, string> = {};

  const judgeName =
    (header.judgeCol ? cellText(getSheetCell(sheet, row1, header.judgeCol, true)) : "") ||
    sheetMeta.judgeName;
  const rowProject =
    (header.projectCol ? cellText(getSheetCell(sheet, row1, header.projectCol, true)) : "") ||
    sheetMeta.project;
  const rowCampus =
    (header.campusCol ? cellText(getSheetCell(sheet, row1, header.campusCol, true)) : "") ||
    sheetMeta.campus;

  // 评语/优势/建议
  const separateStrength = header.strengthsCol
    ? cellText(getSheetCell(sheet, row1, header.strengthsCol, true))
    : "";
  const separateImprove = header.improvementsCol
    ? cellText(getSheetCell(sheet, row1, header.improvementsCol, true))
    : "";
  const genericComment = header.commentCol
    ? cellText(getSheetCell(sheet, row1, header.commentCol, true))
    : "";
  let commentRaw = genericComment;
  let parts = splitEvaluationText(commentRaw);
  if (!commentRaw) {
    // 兜底查找含「优势/建议」的文本
    for (const cell of row) {
      const t = cellText(cell);
      if (/(优势|建议)\s*[:：]/.test(t)) {
        commentRaw = t;
        parts = splitEvaluationText(t);
        break;
      }
    }
  }
  const strengths = separateStrength || parts.strengths;
  const improvements = separateImprove || parts.improvements;
  const comment =
    commentRaw ||
    [separateStrength, separateImprove].filter(Boolean).join("\n");

  const absent = isRowAbsent(sheet, row1, header);
  if (absent.absent) {
    return {
      sheetName: sheet.name,
      rowNumber: row1,
      teacherName,
      name: teacherName,
      normalizedName: normalizeDotName(teacherName),
      judgeName,
      project: normalizeProjectName(rowProject).project || rowProject,
      campus: rowCampus,
      rowStatus: "absent",
      status: "absent",
      absentReason: absent.reason,
      columnShifted: false,
      scores: {},
      itemScores: {},
      levels: {},
      declaredTotal: null,
      totalScore: null,
      effectiveMaxScore: 100,
      maxScore: 104,
      scorePct: null,
      gradeMode: DEFAULT_RUBRIC_T2_PARENT_MEETING.gradeMode,
      gradeBand: null,
      isAlert: false,
      strengths,
      improvements,
      comment,
      errors: [],
      warnings,
      hardErrors: [],
      valid: true,
      blocking: false,
    };
  }

  const mainDefs = MAIN_ITEM_KEYS.map((key) => itemDefByKey(key)).filter(
    (x): x is RubricItemDef => Boolean(x)
  );

  const parsedRaw: Record<string, { raw: unknown; text: string; parsed: { label: string; score: number } | null }> = {};
  for (const item of mainDefs) {
    const col = header.itemCols[item.key];
    if (!col) {
      parsedRaw[item.key] = { raw: "", text: "", parsed: null };
      continue;
    }
    const raw = getSheetCell(sheet, row1, col, false);
    parsedRaw[item.key] = {
      raw,
      text: cellText(raw),
      parsed: parseDropdownLevelScore(raw),
    };
  }

  // 列位移检测：评分值不属于本列档位，却属于相邻列档位；或首列空、后续列出现首列分值。
  let columnShifted = false;
  for (let i = 0; i < mainDefs.length; i++) {
    const cur = mainDefs[i];
    const entry = parsedRaw[cur.key];
    if (!entry?.parsed) continue;
    const score = entry.parsed.score;
    if (!scoreAllowedForItem(cur, score)) {
      const prev = i > 0 ? mainDefs[i - 1] : null;
      const next = i + 1 < mainDefs.length ? mainDefs[i + 1] : null;
      if (
        (prev && scoreAllowedForItem(prev, score)) ||
        (next && scoreAllowedForItem(next, score))
      ) {
        columnShifted = true;
        break;
      }
    }
  }
  if (!columnShifted) {
    const first = parsedRaw[mainDefs[0].key];
    const second = mainDefs[1] ? parsedRaw[mainDefs[1].key] : null;
    const firstText = cellText(first?.raw);
    if (
      !firstText &&
      second?.text &&
      second.parsed &&
      scoreAllowedForItem(mainDefs[0], second.parsed.score)
    ) {
      columnShifted = true;
    }
    if (!columnShifted) {
      const firstItem = mainDefs[0];
      const nextItem = mainDefs[1];
      if (
        !firstText &&
        parsedRaw[nextItem.key]?.parsed &&
        parsedRaw[nextItem.key].parsed &&
        scoreAllowedForItem(firstItem, parsedRaw[nextItem.key].parsed!.score)
      ) {
        columnShifted = true;
      }
    }
  }

  if (columnShifted) {
    const msg = `第 ${row1} 行评分列疑似整体右移或错列，请核对「${teacherName}」各评分项与表头列对齐后重新上传。`;
    errors.push(msg);
    hardErrors.push(msg);
    let declaredTotal: number | null = null;
    if (header.totalCol) {
      declaredTotal = parseScoreNumber(getSheetCell(sheet, row1, header.totalCol, false));
    }
    return {
      sheetName: sheet.name,
      rowNumber: row1,
      teacherName,
      name: teacherName,
      normalizedName: normalizeDotName(teacherName),
      judgeName,
      project: normalizeProjectName(rowProject).project || rowProject,
      campus: rowCampus,
      rowStatus: "partial_scored",
      status: "partial_scored",
      absentReason: "",
      columnShifted: true,
      scores: {},
      itemScores: {},
      levels: {},
      declaredTotal,
      totalScore: null,
      effectiveMaxScore: 100,
      maxScore: 104,
      scorePct: null,
      gradeMode: DEFAULT_RUBRIC_T2_PARENT_MEETING.gradeMode,
      gradeBand: null,
      isAlert: false,
      strengths,
      improvements,
      comment,
      errors,
      warnings,
      hardErrors,
      valid: false,
      blocking: true,
    };
  }

  const itemScoresInput: Record<string, number> = {};
  let mainMissingOrInvalid = false;

  for (const item of mainDefs) {
    const entry = parsedRaw[item.key];
    if (!entry || !entry.text) {
      const msg = `第 ${row1} 行「${item.label}」缺少分数。`;
      errors.push(msg);
      hardErrors.push(msg);
      mainMissingOrInvalid = true;
      continue;
    }
    if (!entry.parsed) {
      const msg = `第 ${row1} 行「${item.label}」评分「${entry.text}」无法识别为下拉档位（允许：${allowedOptionsText(item)}）。`;
      errors.push(msg);
      hardErrors.push(msg);
      mainMissingOrInvalid = true;
      continue;
    }
    const score = entry.parsed.score;
    if (!scoreAllowedForItem(item, score)) {
      const msg = `第 ${row1} 行「${item.label}」分值 ${score} 不属于模板允许档位：${allowedOptionsText(item)}。`;
      errors.push(msg);
      hardErrors.push(msg);
      mainMissingOrInvalid = true;
      continue;
    }
    itemScoresInput[item.key] = score;
    if (entry.parsed.label) levels[item.key] = entry.parsed.label;
  }

  for (const key of BONUS_ITEM_KEYS) {
    const item = itemDefByKey(key);
    if (!item) continue;
    const col = header.itemCols[key];
    if (!col) continue;
    const raw = getSheetCell(sheet, row1, col, false);
    const text = cellText(raw);
    if (!text) continue;
    const parsed = parseDropdownLevelScore(raw);
    if (!parsed) {
      const msg = `第 ${row1} 行「${item.label}」附加分「${text}」不是有效数字。`;
      errors.push(msg);
      hardErrors.push(msg);
      mainMissingOrInvalid = true;
      continue;
    }
    if (parsed.score < 0 || parsed.score > item.max || !scoreAllowedForItem(item, parsed.score)) {
      const msg = `第 ${row1} 行「${item.label}」附加分 ${parsed.score} 超出 0–${item.max} 分范围。`;
      errors.push(msg);
      hardErrors.push(msg);
      mainMissingOrInvalid = true;
      continue;
    }
    itemScoresInput[item.key] = parsed.score;
    if (parsed.label) levels[key] = parsed.label;
  }

  let declaredTotal: number | null = null;
  if (header.totalCol) {
    const rawTotal = getSheetCell(sheet, row1, header.totalCol, false);
    declaredTotal = parseScoreNumber(rawTotal);
    if (declaredTotal === null && cellText(rawTotal)) {
      warnings.push(`第 ${row1} 行总分栏「${cellText(rawTotal)}」无法识别为数字，已按分项重算。`);
    }
  }

  if (mainMissingOrInvalid) {
    return {
      sheetName: sheet.name,
      rowNumber: row1,
      teacherName,
      name: teacherName,
      normalizedName: normalizeDotName(teacherName),
      judgeName,
      project: normalizeProjectName(rowProject).project || rowProject,
      campus: rowCampus,
      rowStatus: "partial_scored",
      status: "partial_scored",
      absentReason: "",
      columnShifted: false,
      scores: { ...itemScoresInput } as Partial<T2ParentMeetingItemScores>,
      itemScores: { ...itemScoresInput } as Partial<T2ParentMeetingItemScores>,
      levels,
      declaredTotal,
      totalScore: null,
      effectiveMaxScore: 100,
      maxScore: 104,
      scorePct: null,
      gradeMode: DEFAULT_RUBRIC_T2_PARENT_MEETING.gradeMode,
      gradeBand: null,
      isAlert: false,
      strengths,
      improvements,
      comment,
      errors,
      warnings,
      hardErrors,
      valid: false,
      blocking: true,
    };
  }

  const computedResult = scoreTemplateItems(
    DEFAULT_RUBRIC_T2_PARENT_MEETING,
    itemScoresInput,
    ["presentation", "qa", "bonus"]
  );
  if (!computedResult.ok) {
    const msg = `第 ${row1} 行评分计算失败：${computedResult.error}`;
    errors.push(msg);
    hardErrors.push(msg);
    return {
      sheetName: sheet.name,
      rowNumber: row1,
      teacherName,
      name: teacherName,
      normalizedName: normalizeDotName(teacherName),
      judgeName,
      project: normalizeProjectName(rowProject).project || rowProject,
      campus: rowCampus,
      rowStatus: "partial_scored",
      status: "partial_scored",
      absentReason: "",
      columnShifted: false,
      scores: { ...itemScoresInput } as Partial<T2ParentMeetingItemScores>,
      itemScores: { ...itemScoresInput } as Partial<T2ParentMeetingItemScores>,
      levels,
      declaredTotal,
      totalScore: null,
      effectiveMaxScore: 100,
      maxScore: 104,
      scorePct: null,
      gradeMode: DEFAULT_RUBRIC_T2_PARENT_MEETING.gradeMode,
      gradeBand: null,
      isAlert: false,
      strengths,
      improvements,
      comment,
      errors,
      warnings,
      hardErrors,
      valid: false,
      blocking: true,
    };
  }

  const computed = computedResult.computed;
  if (
    declaredTotal !== null &&
    Math.abs(declaredTotal - computed.totalScore) > 0.01
  ) {
    const msg = `第 ${row1} 行总分栏 ${declaredTotal} 与 6 主项+2 附加项合计 ${computed.totalScore} 不一致。`;
    errors.push(msg);
    hardErrors.push(msg);
  }

  const fullScores: T2ParentMeetingItemScores = {
    professionalTrust: computed.itemScores.professionalTrust ?? null,
    expressionFluency: computed.itemScores.expressionFluency ?? null,
    contentStructure: computed.itemScores.contentStructure ?? null,
    interactionDesign: computed.itemScores.interactionDesign ?? null,
    renewalComm: computed.itemScores.renewalComm ?? null,
    qaAgility: computed.itemScores.qaAgility ?? null,
    bonusAppeal: computed.itemScores.bonusAppeal ?? null,
    bonusInnovation: computed.itemScores.bonusInnovation ?? null,
  };

  const valid = errors.length === 0;
  return {
    sheetName: sheet.name,
    rowNumber: row1,
    teacherName,
    name: teacherName,
    normalizedName: normalizeDotName(teacherName),
    judgeName,
    project: normalizeProjectName(rowProject).project || rowProject,
    campus: rowCampus,
    rowStatus: "scored",
    status: "scored",
    absentReason: "",
    columnShifted: false,
    scores: fullScores,
    itemScores: fullScores,
    levels,
    sectionScores: Object.fromEntries(
      Object.entries(computed.sectionSummaries).map(([k, v]) => [
        k,
        { score: v.score, max: v.max, pct: v.pct },
      ])
    ),
    declaredTotal,
    totalScore: computed.totalScore,
    effectiveMaxScore: computed.effectiveMaxScore,
    maxScore: DEFAULT_RUBRIC_T2_PARENT_MEETING.items.reduce((sum, it) => sum + it.max, 0),
    scorePct: roundScore(computed.scorePct),
    gradeMode: DEFAULT_RUBRIC_T2_PARENT_MEETING.gradeMode,
    gradeBand: computed.gradeBand?.label ?? null,
    isAlert: computed.isAlert,
    strengths,
    improvements,
    comment,
    errors,
    warnings,
    hardErrors,
    valid,
    blocking: !valid,
  };
}

/**
 * 解析 T2 家长会课检评分表工作簿，执行表头锚点、列位移、缺席、日期年份、下拉档位、绝对总分等校验。
 */
export function parseT2ParentMeetingWorkbook(
  wb: SafeWorkbookData,
  options?: T2ParentMeetingParseOptions | number | string
): T2ParentMeetingParseResult {
  const rawOpts: Record<string, unknown> =
    typeof options === "object" && options !== null
      ? (options as unknown as Record<string, unknown>)
      : {};
  const yearCandidate =
    rawOpts.confirmedYear ??
    rawOpts.year ??
    (typeof options === "number" || typeof options === "string" ? options : undefined);
  const yearNum =
    yearCandidate !== undefined && yearCandidate !== null && String(yearCandidate).trim() !== ""
      ? Number(yearCandidate)
      : NaN;
  const opts: T2ParentMeetingParseOptions = {
    ...(rawOpts as T2ParentMeetingParseOptions),
    confirmedYear: Number.isInteger(yearNum) ? yearNum : null,
  };
  const errors: string[] = [];
  const warnings: string[] = [];
  const rows: T2ParentMeetingRow[] = [];
  const identifiedSheets: string[] = [];
  const skippedSheets: string[] = [];
  let skippedBlankSheets = 0;

  let title = "";
  let sessionDate = "";
  let dateRaw = "";
  let monthDay = "";
  let needsYearConfirmation = false;
  let dateError = "";
  let campus = "";
  let venue = "";
  let organizerName = "";
  let reviewerName = "";
  let project = opts.defaultProject
    ? normalizeProjectName(opts.defaultProject).project
    : "";

  for (const sheet of wb.sheets) {
    if (SKIP_SHEET_NAME.test(sheet.name)) {
      if (sheet.rows.some((r) => r.some((cell) => cellText(cell) !== ""))) {
        skippedSheets.push(sheet.name);
      }
      continue;
    }
    const header = findT2Header(sheet);
    if (!header) {
      if (sheet.rows.some((r) => r.some((cell) => cellText(cell) !== ""))) {
        skippedSheets.push(sheet.name);
      }
      continue;
    }
    identifiedSheets.push(sheet.name);

    const metaMaxRow = header.headerRow - 1;
    const sheetTitle = findT2Title(sheet, metaMaxRow);
    if (!title && sheetTitle) title = sheetTitle;

    const sheetJudgeMeta = findLabeledValue(
      sheet,
      ["评课人", "评委", "评分人", "打分人", "评价人", "评审人"],
      { maxRow: metaMaxRow, excludeRow: header.headerRow }
    );
    const sheetJudge = sheetJudgeMeta || extractJudgeFromSheetName(sheet.name);
    if (!reviewerName && sheetJudge) reviewerName = sheetJudge;

    if (!dateRaw) {
      const dateInfo = findMetadataDate(sheet, metaMaxRow, opts.confirmedYear, (raw) => {
        if (!dateError) dateError = `日期「${raw}」不是合法日期，请核对后重新上传。`;
      });
      if (dateInfo) {
        sessionDate = dateInfo.sessionDate;
        dateRaw = dateInfo.raw;
        monthDay = dateInfo.monthDay;
        needsYearConfirmation = dateInfo.needsYearConfirmation;
        dateError = "";
      }
    }

    if (!project) {
      const projLabel = findLabeledValue(sheet, ["项目", "报考项目", "学科"], {
        maxRow: metaMaxRow,
      });
      project = detectProjectFromText(projLabel, sheetTitle, sheet.name) || "";
    }
    if (!campus) {
      campus = findLabeledValue(sheet, ["校区", "所属校区"], { maxRow: metaMaxRow });
    }
    if (!venue) {
      venue = findLabeledValue(sheet, ["场地", "地点", "教室", "会场"], { maxRow: metaMaxRow });
    }
    if (!organizerName) {
      organizerName = findLabeledValue(sheet, ["组织人", "组织者", "负责人"], {
        maxRow: metaMaxRow,
      });
    }

    let sheetRows = 0;
    for (let r = header.headerRow + 1; r <= sheet.rows.length; r++) {
      const rawRow = sheet.rows[r - 1];
      if (!rawRow || rawRow.every((cell) => cellText(cell) === "")) continue;
      // 跳过汇总/说明行或重复表头
      const joined = rawRow.map((c) => cellText(c)).join("|");
      if (/合计|平均分|总计/.test(joined) && !/(没听到|请假|缺席)/.test(joined)) {
        const nameText = header.teacherCol
          ? cellText(getSheetCell(sheet, r, header.teacherCol, false))
          : "";
        if (!nameText || /合计|平均|总计/.test(nameText)) continue;
      }
      const parsed = parseT2Row(sheet, r, header, {
        judgeName: sheetJudge,
        project,
        campus,
      });
      if (parsed) {
        if (identifiedSheets.length > 1) {
          // 多评委页签时带页签信息，便于精确定位
          parsed.errors = parsed.errors.map((m) => `「${sheet.name}」${m}`);
          parsed.hardErrors = parsed.hardErrors.map((m) => `「${sheet.name}」${m}`);
        }
        rows.push(parsed);
        sheetRows++;
      }
    }
    if (sheetRows === 0 && !rows.some((row) => row.sheetName === sheet.name)) {
      skippedBlankSheets++;
    }
  }

  for (const row of rows) errors.push(...row.errors);
  if (dateError) errors.unshift(dateError);

  if (identifiedSheets.length === 0) {
    errors.push(
      "未识别到家长会课检评分表表头（需包含专业与信服、表达与流畅、内容结构、互动设计、续费沟通、答辩应变等评分列）。"
    );
  } else if (rows.length === 0 && errors.length === 0) {
    warnings.push("已识别评分表表头，但未找到教师评分行。");
  }

  if (needsYearConfirmation && dateRaw) {
    warnings.push(`日期「${dateRaw}」缺少 4 位年份，导入前请先确认年份。`);
  }
  if (!dateRaw && identifiedSheets.length > 0) {
    warnings.push("未识别到课检日期，请核对场次日期后再提交。");
  }

  const resolvedTitle = title || "家长会课检评分表";
  const sessionKey = `parent_meeting|${sessionDate || monthDay || "unknown"}|${normalizeTeacherName(resolvedTitle)}`;
  const session: T2ParentMeetingSessionPreview = {
    title: resolvedTitle,
    inspectionDate: sessionDate,
    campus,
    venue,
    scene: "parent_meeting",
    project,
    organizerName,
    reviewerName,
    templateCode: DEFAULT_RUBRIC_T2_PARENT_MEETING.code,
    sourceFileHash: wb.fileHash,
  };

  return {
    kind: "t2_parent_meeting",
    templateCode: DEFAULT_RUBRIC_T2_PARENT_MEETING.code,
    gradeMode: DEFAULT_RUBRIC_T2_PARENT_MEETING.gradeMode,
    effectiveMaxScore: 100,
    maxScore: DEFAULT_RUBRIC_T2_PARENT_MEETING.items.reduce((sum, it) => sum + it.max, 0),
    title: resolvedTitle,
    sessionDate,
    inspectionDate: sessionDate,
    date: sessionDate,
    rawDate: dateRaw,
    dateRaw,
    dateText: dateRaw,
    monthDay,
    needsYearConfirmation,
    ...(dateError ? { dateError } : {}),
    campus,
    venue,
    project,
    reviewerName,
    organizerName,
    sessionReflection: "",
    session,
    rows,
    errors,
    warnings,
    fileHash: wb.fileHash,
    sourceFileHash: wb.fileHash,
    sessionKey,
    duplicateImportHint: `文件指纹 ${wb.fileHash.slice(0, 12)}；场次「${sessionDate || monthDay || "未填日期"} ${resolvedTitle}」`,
    skippedBlankSheets,
    skippedSheets,
    identifiedSheets,
  };
}

export const parseT2ParentMeeting = parseT2ParentMeetingWorkbook;
export const parseParentMeetingWorkbook = parseT2ParentMeetingWorkbook;
export const parseT2ParentMeetingSheet = parseT2ParentMeetingWorkbook;
export const parseParentMeetingSheet = parseT2ParentMeetingWorkbook;

export default parseT2ParentMeetingWorkbook;
