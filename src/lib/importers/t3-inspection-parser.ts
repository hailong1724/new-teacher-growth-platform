import {
  getSheetCell,
  type SafeSheetData,
  type SafeWorkbookData,
} from "../excel-safe";
import {
  DEFAULT_RUBRIC_T3_INSPECTION,
  type RubricGradeMode,
  type RubricItemDef,
} from "../rubric-template";
import { scoreTemplateItems } from "../rubric-scoring";
import { normalizeProjectName } from "../import-parser";
import {
  ABSENCE_MARKER_RE,
  cellText,
  detectProjectFromText,
  findDateInSheet,
  findLabeledValue,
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

const T3_ITEM_ALIASES: Record<string, string[]> = {
  c1_goal: ["教学目标"],
  c2_design: ["教学内容与设计", "教学内容设计", "教学内容"],
  c3_flow: ["教学流程"],
  c4_language: ["教学语言"],
  c5_tools: ["教学工具"],
  c6_management: ["课堂管理"],
  c7_interaction: ["教学互动"],
  c8_empathy: ["情感表达能力", "情感表达"],
  c9_problem_solving: ["解决问题能力", "解决问题"],
  c10_actionable_advice: ["建议可操作性", "建议操作性"],
};

const CLASSROOM_KEYS = [
  "c1_goal",
  "c2_design",
  "c3_flow",
  "c4_language",
  "c5_tools",
  "c6_management",
  "c7_interaction",
] as const;
const SERVICE_KEYS = [
  "c8_empathy",
  "c9_problem_solving",
  "c10_actionable_advice",
] as const;

const SKIP_SHEET_NAME =
  /(使用说明|填写说明|说明|评分标准|标准说明|注意事项|模板|示例)/;

export type T3InspectionRowStatus =
  | "scored"
  | "partial_scored"
  | "comment_only"
  | "absent";

export interface T3InspectionRow {
  sheetName: string;
  rowNumber: number;
  teacherName: string;
  name: string;
  normalizedName: string;
  rawTeacherName: string;
  judgeName: string;
  project: string;
  mentorName: string;
  stageLabel: string;
  serial: string | number | null;
  orderIndex: number | null;
  startTime: string;
  endTime: string;
  hasServiceSection: boolean;
  effectiveMaxScore: number;
  rowStatus: T3InspectionRowStatus;
  status: T3InspectionRowStatus;
  absentReason: string;
  scores: Record<string, number>;
  itemScores: Record<string, number>;
  sectionScores: Record<string, { score: number; max: number; pct: number | null }>;
  classroomScore: number | null;
  classroomMax: number;
  serviceScore: number | null;
  serviceMax: number | null;
  totalScore: number | null;
  scorePct: number | null;
  gradeMode: RubricGradeMode;
  gradeBand: string | null;
  isAlert: boolean;
  classroomStrengths: string;
  classroomImprovements: string;
  serviceStrengths: string;
  serviceImprovements: string;
  comment: string;
  mentorSummaryFeedback: string;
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

export interface T3OrderRow {
  sheetName: string;
  rowNumber: number;
  orderIndex: number;
  serial: string | number | null;
  project: string;
  teacherName: string;
  name: string;
  rawTeacherName: string;
  normalizedName: string;
  mentorName: string;
  mentor: string;
  stageLabel: string;
  stage: string;
  startTime: string;
  endTime: string;
  startTimeRaw: string;
  endTimeRaw: string;
}

export interface T3FeedbackRow {
  sheetName: string;
  rowNumber: number;
  teacherName: string;
  normalizedName: string;
  mentorName: string;
  feedback: string;
}

export interface T3InspectionParseResult {
  kind: "t3_inspection";
  templateCode: string;
  gradeMode: RubricGradeMode;
  title: string;
  inspectionDate: string;
  dateRaw: string;
  needsYearConfirmation: boolean;
  dateError?: string;
  project: string;
  campus: string;
  venue: string;
  organizerName: string;
  rows: T3InspectionRow[];
  orderRows: T3OrderRow[];
  order: T3OrderRow[];
  schedule: T3OrderRow[];
  feedbackRows: T3FeedbackRow[];
  feedback: Record<string, string>;
  skippedBlankSheets: number;
  skippedSheets: string[];
  identifiedSheets: string[];
  errors: string[];
  warnings: string[];
  fileHash: string;
  sourceFileHash: string;
}

export interface T3InspectionParseOptions {
  fileName?: string;
  defaultProject?: string;
  today?: string;
  confirmedYear?: number | null;
}

interface T3HeaderMap {
  headerRow: number;
  teacherCol: number;
  judgeCol: number | null;
  mentorCol: number | null;
  projectCol: number | null;
  stageCol: number | null;
  serialCol: number | null;
  totalCol: number | null;
  classroomStrengthsCol: number | null;
  classroomImprovementsCol: number | null;
  serviceStrengthsCol: number | null;
  serviceImprovementsCol: number | null;
  serviceCommentCol: number | null;
  commentCol: number | null;
  mentorFeedbackCol: number | null;
  itemCols: Record<string, number | null>;
  matchedCount: number;
}

function normHeader(text: string): string {
  return cellText(text)
    .replace(/\r?\n/g, "")
    .replace(/\s+/g, "")
    .replace(/^[0-9０-９]+\s*[.、．)）:：]?\s*/, "")
    .replace(/[（(].*?[）)]/g, "")
    .trim();
}

function findT3Header(sheet: SafeSheetData): T3HeaderMap | null {
  let best: T3HeaderMap | null = null;
  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] ?? [];
    const itemCols: Record<string, number | null> = {};
    for (const key of Object.keys(T3_ITEM_ALIASES)) itemCols[key] = null;
    let matchedCount = 0;
    let teacherCol: number | null = null;
    let judgeCol: number | null = null;
    let mentorCol: number | null = null;
    let projectCol: number | null = null;
    let stageCol: number | null = null;
    let serialCol: number | null = null;
    let totalCol: number | null = null;
    let classroomStrengthsCol: number | null = null;
    let classroomImprovementsCol: number | null = null;
    let serviceStrengthsCol: number | null = null;
    let serviceImprovementsCol: number | null = null;
    let serviceCommentCol: number | null = null;
    let commentCol: number | null = null;
    let mentorFeedbackCol: number | null = null;

    for (let c = 0; c < row.length; c++) {
      const rawText = cellText(row[c]);
      const h = normHeader(rawText);
      if (!h) continue;

      let itemMatched = false;
      for (const [key, aliases] of Object.entries(T3_ITEM_ALIASES)) {
        if (itemCols[key] === null && aliases.some((alias) => h.includes(alias))) {
          itemCols[key] = c + 1;
          matchedCount++;
          itemMatched = true;
          break;
        }
      }
      if (itemMatched) continue;

      if (
        teacherCol === null &&
        (/(教师姓名|新师姓名|上课教师|学员姓名|磨课教师)/.test(h) ||
          h === "姓名" ||
          h === "教师" ||
          h === "新师" ||
          h === "学员") &&
        !/(评委|评分|打分|评课|导师|家长)/.test(h)
      ) {
        teacherCol = c + 1;
      }
      if (
        judgeCol === null &&
        /(评委|评课人|评分人|打分人|评价人|评审人)/.test(h) &&
        !/(姓名|导师|教师)/.test(h)
      ) {
        judgeCol = c + 1;
      }
      if (mentorCol === null && /导师/.test(h) && !/(反馈|评语|建议)/.test(h)) {
        mentorCol = c + 1;
      }
      if (projectCol === null && /^(项目|项目名称|报考项目|学科|所属学科|所属项目)$/.test(h)) {
        projectCol = c + 1;
      }
      if (stageCol === null && /(课检阶段|阶段|课检轮次)/.test(h)) {
        stageCol = c + 1;
      }
      if (serialCol === null && /^(序号|编号)$/.test(h)) {
        serialCol = c + 1;
      }
      if (totalCol === null && /(总分|合计)/.test(h)) {
        totalCol = c + 1;
      }
      if (
        mentorFeedbackCol === null &&
        /(导师反馈|反馈摘要|反馈总结|预填反馈|总结反馈)/.test(h)
      ) {
        mentorFeedbackCol = c + 1;
      }
      if (
        classroomStrengthsCol === null &&
        /(优势|优点|亮点)/.test(h) &&
        !/(建议|改进|待提升|磨服|服务)/.test(h)
      ) {
        classroomStrengthsCol = c + 1;
      }
      if (
        classroomImprovementsCol === null &&
        /(建议|改进|待提升)/.test(h) &&
        !/(优势|优点|磨服|服务)/.test(h)
      ) {
        classroomImprovementsCol = c + 1;
      }
      if (
        serviceStrengthsCol === null &&
        /(优势|优点|亮点)/.test(h) &&
        /(磨服|服务)/.test(h)
      ) {
        serviceStrengthsCol = c + 1;
      }
      if (
        serviceImprovementsCol === null &&
        /(建议|改进|待提升)/.test(h) &&
        /(磨服|服务)/.test(h)
      ) {
        serviceImprovementsCol = c + 1;
      }
      if (
        serviceCommentCol === null &&
        /(评语|评价记录|综合评价|评价|评课意见|备注|意见)/.test(h) &&
        /(磨服|服务)/.test(h) &&
        !/(优势|优点|亮点|建议|改进|待提升)/.test(h)
      ) {
        serviceCommentCol = c + 1;
      }
      if (
        commentCol === null &&
        /(评语|评价记录|综合评价|评价|评课意见|备注|意见|建议)/.test(h) &&
        !/(磨服|服务)/.test(h) &&
        !/(导师反馈|反馈摘要|反馈总结|优势|优点|亮点|教师|姓名|总分)/.test(h) &&
        !/^(建议|改进)/.test(h)
      ) {
        commentCol = c + 1;
      }
    }

    if (teacherCol === null) {
      for (let c = 1; c <= row.length; c++) {
        const h = normHeader(cellText(row[c - 1]));
        if (!h) continue;
        if (/(序号|编号|项目|导师|阶段|总分|合计|评委|评分|打分)/.test(h)) continue;
        if (Object.values(itemCols).includes(c)) continue;
        teacherCol = c;
        break;
      }
    }

    if (matchedCount < 5 || teacherCol === null) continue;
    const candidate: T3HeaderMap = {
      headerRow: r + 1,
      teacherCol,
      judgeCol,
      mentorCol,
      projectCol,
      stageCol,
      serialCol,
      totalCol,
      classroomStrengthsCol,
      classroomImprovementsCol,
      serviceStrengthsCol,
      serviceImprovementsCol,
      serviceCommentCol,
      commentCol,
      mentorFeedbackCol,
      itemCols,
      matchedCount,
    };
    if (!best || matchedCount > best.matchedCount) best = candidate;
  }
  return best;
}

function itemDefByKey(key: string): RubricItemDef | undefined {
  return DEFAULT_RUBRIC_T3_INSPECTION.items.find((item) => item.key === key);
}

/** 规范时间文本，兼容 14:4500 / 14：45 / 14:45:00 / Excel 小数时间等笔误。 */
export function normalizeTimeText(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw < 1) {
    const totalMinutes = Math.round(raw * 24 * 60);
    const h = Math.floor(totalMinutes / 60) % 24;
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
  let text = cellText(raw).replace(/：/g, ":").replace(/　/g, " ").trim();
  if (!text) return "";
  // 完整日期时间只取时间部分
  const dateTime = text.match(/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?\s*(\d{1,2}:\d{1,4}(?::\d{2})?)/);
  if (dateTime) text = dateTime[1];
  const spaceTokens = text.split(/\s+/).filter(Boolean);
  if (spaceTokens.length > 1 && /\d/.test(spaceTokens[spaceTokens.length - 1])) {
    text = spaceTokens[spaceTokens.length - 1];
  }

  // 14:4500（漏写冒号）或 14:45:00
  let match = text.match(/^(\d{1,2}):(\d{2})(\d{2})$/);
  if (match) return `${pad2Hour(Number(match[1]))}:${match[2]}`;
  match = text.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (match) return `${pad2Hour(Number(match[1]))}:${match[2]}`;
  match = text.match(/^(\d{1,2}):(\d{1,2})$/);
  if (match) return `${pad2Hour(Number(match[1]))}:${String(Number(match[2])).padStart(2, "0")}`;
  match = text.match(/^(\d{1,2})[时点](\d{1,2})?分?$/);
  if (match) {
    return `${pad2Hour(Number(match[1]))}:${String(Number(match[2] ?? "0")).padStart(2, "0")}`;
  }
  match = text.match(/^(\d{3,4})$/);
  if (match) {
    const s = match[1].padStart(4, "0");
    const h = Number(s.slice(0, 2));
    const m = Number(s.slice(2, 4));
    if (h <= 23 && m <= 59) return `${pad2Hour(h)}:${String(m).padStart(2, "0")}`;
  }
  return text;
}

function pad2Hour(h: number): string {
  return Number.isFinite(h) ? String(h).padStart(2, "0") : "00";
}

function extractJudgeFromSheetName(sheetName: string): string {
  const name = cellText(sheetName);
  if (!name) return "";
  if (/^(sheet|工作表|评委打分|课检评分|评分表|考核顺序|导师反馈|使用说明)/i.test(name)) {
    return "";
  }
  if (/(使用说明|填写说明|说明|模板|示例|考核顺序|反馈)/.test(name)) return "";
  const stripped = name
    .replace(/^(评委|评课人|评分人|打分人|评价人)[-_—\s:：]+/, "")
    .replace(/(老师)?(的打分表|评分表|打分|评分)$/, "")
    .trim();
  return stripped || name;
}

interface OrderHeaderMap {
  headerRow: number;
  serialCol: number | null;
  projectCol: number | null;
  nameCol: number;
  mentorCol: number | null;
  stageCol: number | null;
  startCol: number | null;
  endCol: number | null;
}

function findOrderHeader(sheet: SafeSheetData): OrderHeaderMap | null {
  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] ?? [];
    let serialCol: number | null = null;
    let projectCol: number | null = null;
    let nameCol: number | null = null;
    let mentorCol: number | null = null;
    let stageCol: number | null = null;
    let startCol: number | null = null;
    let endCol: number | null = null;
    for (let c = 0; c < row.length; c++) {
      const h = normHeader(cellText(row[c]));
      if (!h) continue;
      if (serialCol === null && /^(序号|编号)$/.test(h)) serialCol = c + 1;
      if (projectCol === null && /^(项目|项目名称|报考项目|学科|所属学科|所属项目)$/.test(h)) projectCol = c + 1;
      if (nameCol === null && /^(姓名|教师姓名|新师姓名|新师|教师|学员)$/.test(h)) nameCol = c + 1;
      if (mentorCol === null && /^(导师|带教导师|导师姓名)$/.test(h)) mentorCol = c + 1;
      if (stageCol === null && /(课检阶段|阶段|课检轮次)/.test(h)) stageCol = c + 1;
      if (startCol === null && /(开始时间|开始)/.test(h)) startCol = c + 1;
      if (endCol === null && /(结束时间|结束)/.test(h)) endCol = c + 1;
    }
    const hasScheduleSignal =
      stageCol !== null ||
      (startCol !== null && endCol !== null) ||
      (projectCol !== null && mentorCol !== null);
    if (nameCol !== null && hasScheduleSignal) {
      return {
        headerRow: r + 1,
        serialCol,
        projectCol,
        nameCol,
        mentorCol,
        stageCol,
        startCol,
        endCol,
      };
    }
  }
  return null;
}

function parseOrderSheet(sheet: SafeSheetData): T3OrderRow[] {
  const header = findOrderHeader(sheet);
  if (!header) return [];
  const rows: T3OrderRow[] = [];
  for (let r = header.headerRow + 1; r <= sheet.rows.length; r++) {
    const rawRow = sheet.rows[r - 1];
    if (!rawRow || rawRow.every((cell) => cellText(cell) === "")) continue;
    if (rawRow.some((cell) => cellText(cell).includes("午休"))) continue;
    const rawName = cellText(getSheetCell(sheet, r, header.nameCol, true));
    if (!rawName) continue;
    const teacherName = normalizeTeacherName(rawName);
    if (!teacherName) continue;
    if (/^(合计|平均|小计|备注|说明)$/.test(teacherName)) continue;

    const serialRaw = header.serialCol
      ? getSheetCell(sheet, r, header.serialCol, false)
      : null;
    const serial =
      typeof serialRaw === "number"
        ? serialRaw
        : cellText(serialRaw) || null;
    const rawProject = header.projectCol
      ? cellText(getSheetCell(sheet, r, header.projectCol, true))
      : "";
    const project = normalizeProjectName(rawProject).project || rawProject;
    const mentorName = header.mentorCol
      ? cellText(getSheetCell(sheet, r, header.mentorCol, true))
      : "";
    const stageLabel = header.stageCol
      ? cellText(getSheetCell(sheet, r, header.stageCol, true))
      : "";
    const startRaw = header.startCol ? getSheetCell(sheet, r, header.startCol, true) : "";
    const endRaw = header.endCol ? getSheetCell(sheet, r, header.endCol, true) : "";
    rows.push({
      sheetName: sheet.name,
      rowNumber: r,
      orderIndex: rows.length + 1,
      serial,
      project,
      teacherName,
      name: teacherName,
      rawTeacherName: cellText(rawName),
      normalizedName: normalizeDotName(teacherName),
      mentorName,
      mentor: mentorName,
      stageLabel,
      stage: stageLabel,
      startTime: normalizeTimeText(startRaw),
      endTime: normalizeTimeText(endRaw),
      startTimeRaw: cellText(startRaw),
      endTimeRaw: cellText(endRaw),
    });
  }
  return rows;
}

interface FeedbackHeaderMap {
  headerRow: number;
  nameCol: number;
  mentorCol: number | null;
  feedbackCols: number[];
}

function findFeedbackHeader(sheet: SafeSheetData): FeedbackHeaderMap | null {
  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] ?? [];
    let nameCol: number | null = null;
    let mentorCol: number | null = null;
    const feedbackCols: number[] = [];
    for (let c = 0; c < row.length; c++) {
      const h = normHeader(cellText(row[c]));
      if (!h) continue;
      if (nameCol === null && /^(姓名|教师姓名|新师姓名|教师|新师|学员)$/.test(h)) {
        nameCol = c + 1;
      } else if (mentorCol === null && /^(导师|带教导师|导师姓名)$/.test(h)) {
        mentorCol = c + 1;
      } else if (
        /(反馈|评语|评价|建议|总结|摘要|优势|改进)/.test(h) &&
        !/(姓名|导师)$/.test(h)
      ) {
        feedbackCols.push(c + 1);
      }
    }
    if (nameCol !== null && feedbackCols.length > 0) {
      return { headerRow: r + 1, nameCol, mentorCol, feedbackCols };
    }
  }
  return null;
}

function parseFeedbackSheet(sheet: SafeSheetData): T3FeedbackRow[] {
  const header = findFeedbackHeader(sheet);
  if (!header) return [];
  const rows: T3FeedbackRow[] = [];
  for (let r = header.headerRow + 1; r <= sheet.rows.length; r++) {
    const rawRow = sheet.rows[r - 1];
    if (!rawRow || rawRow.every((cell) => cellText(cell) === "")) continue;
    const rawName = cellText(getSheetCell(sheet, r, header.nameCol, true));
    if (!rawName) continue;
    const teacherName = normalizeTeacherName(rawName);
    if (!teacherName) continue;
    const mentorName = header.mentorCol
      ? cellText(getSheetCell(sheet, r, header.mentorCol, true))
      : "";
    const feedbackParts: string[] = [];
    for (const col of header.feedbackCols) {
      const text = cellText(getSheetCell(sheet, r, col, true));
      if (text && !feedbackParts.includes(text)) feedbackParts.push(text);
    }
    const feedback = feedbackParts.join("\n").trim();
    if (!feedback) continue;
    rows.push({
      sheetName: sheet.name,
      rowNumber: r,
      teacherName,
      normalizedName: normalizeDotName(teacherName),
      mentorName,
      feedback,
    });
  }
  return rows;
}

function findSheetDate(
  sheet: SafeSheetData,
  maxRow: number,
  confirmedYear?: number | null,
  onInvalid?: (raw: string) => void
): ReturnType<typeof parseDateTextValue> {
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

function findT3Title(sheet: SafeSheetData, maxRow: number): string {
  for (let r = 1; r <= Math.min(maxRow, sheet.rows.length); r++) {
    const row = sheet.rows[r - 1] ?? [];
    for (const cell of row) {
      const text = cellText(cell);
      if (!text) continue;
      if (/日期|时间|评课人|评委|项目|校区/.test(text)) continue;
      if (/^(磨课部分|磨服部分|考核顺序|导师反馈)$/.test(text)) continue;
      if (/课检|评分表|工作簿|磨课/.test(text)) return text;
    }
  }
  return "";
}

function parseT3Row(
  sheet: SafeSheetData,
  row1: number,
  header: T3HeaderMap,
  sheetMeta: { judgeName: string; project: string },
  knownColumns: Set<number>,
  feedbackMap: Map<string, string>
): { row: T3InspectionRow | null; hasNonZeroScore: boolean; hasComment: boolean; hasAbsent: boolean } {
  const rawName = cellText(getSheetCell(sheet, row1, header.teacherCol, false));
  const teacherName = normalizeTeacherName(rawName);
  if (!teacherName) {
    return { row: null, hasNonZeroScore: false, hasComment: false, hasAbsent: false };
  }
  if (/^(合计|平均|小计|备注|说明|序号|教师姓名|姓名)$/.test(teacherName)) {
    return { row: null, hasNonZeroScore: false, hasComment: false, hasAbsent: false };
  }

  const rawRow = sheet.rows[row1 - 1] ?? [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const hardErrors: string[] = [];
  const nameKey = teacherNameKey(teacherName);

  const judgeName =
    (header.judgeCol ? cellText(getSheetCell(sheet, row1, header.judgeCol, true)) : "") ||
    sheetMeta.judgeName;
  const rowProjectRaw =
    (header.projectCol ? cellText(getSheetCell(sheet, row1, header.projectCol, true)) : "") ||
    sheetMeta.project;
  const rowProject = normalizeProjectName(rowProjectRaw).project || rowProjectRaw;
  const mentorName = header.mentorCol
    ? cellText(getSheetCell(sheet, row1, header.mentorCol, true))
    : "";
  const stageLabel = header.stageCol
    ? cellText(getSheetCell(sheet, row1, header.stageCol, true))
    : "";
  const serialRaw = header.serialCol ? getSheetCell(sheet, row1, header.serialCol, false) : null;
  const serial = typeof serialRaw === "number" ? serialRaw : cellText(serialRaw) || null;

  // 磨服区 N:R（第 14–18 列）展开合并单元格检查「无磨服」
  let hasServiceSection = true;
  for (let c = 14; c <= 18; c++) {
    const marker = cellText(getSheetCell(sheet, row1, c, true));
    if (marker.includes("无磨服")) {
      hasServiceSection = false;
      break;
    }
  }
  const effectiveMaxScore = hasServiceSection ? 100 : 70;

  // 缺席识别：仅检查分值单元格或独立短文本标记，避免长评语误判
  let absentReason = "";
  const scoreCols = new Set<number>();
  for (const col of Object.values(header.itemCols)) {
    if (col) scoreCols.add(col);
  }
  if (header.totalCol) scoreCols.add(header.totalCol);
  for (const col of scoreCols) {
    const text = cellText(getSheetCell(sheet, row1, col, false));
    if (!text) continue;
    const match = text.match(ABSENCE_MARKER_RE);
    if (match) {
      absentReason = match[0];
      break;
    }
  }
  if (!absentReason) {
    for (const cell of rawRow) {
      const text = cellText(cell);
      if (!text) continue;
      if (isStandaloneAbsenceMarker(text)) {
        absentReason = text.trim();
        break;
      }
    }
  }

  // 评语列解析
  const classStrengthCol = header.classroomStrengthsCol
    ? cellText(getSheetCell(sheet, row1, header.classroomStrengthsCol, true))
    : "";
  const classImproveCol = header.classroomImprovementsCol
    ? cellText(getSheetCell(sheet, row1, header.classroomImprovementsCol, true))
    : "";
  const serviceStrengthCol = header.serviceStrengthsCol
    ? cellText(getSheetCell(sheet, row1, header.serviceStrengthsCol, true))
    : "";
  const serviceImproveCol = header.serviceImprovementsCol
    ? cellText(getSheetCell(sheet, row1, header.serviceImprovementsCol, true))
    : "";
  const genericCommentCol = header.commentCol
    ? cellText(getSheetCell(sheet, row1, header.commentCol, true))
    : "";
  const serviceCommentRaw = header.serviceCommentCol
    ? cellText(getSheetCell(sheet, row1, header.serviceCommentCol, true))
    : "";
  const mentorFeedbackCol = header.mentorFeedbackCol
    ? cellText(getSheetCell(sheet, row1, header.mentorFeedbackCol, true))
    : "";

  let genericComment = genericCommentCol;
  let fallbackStrengths = "";
  let fallbackImprovements = "";
  if (!genericComment && !classStrengthCol && !classImproveCol) {
    // 兜底扫描非评分/非元信息列中的文本评语
    const extras: string[] = [];
    for (let c = 1; c <= Math.max(rawRow.length, 1); c++) {
      if (knownColumns.has(c)) continue;
      const text = cellText(getSheetCell(sheet, row1, c, true));
      if (!text) continue;
      if (text.includes("无磨服")) continue;
      if (isStandaloneAbsenceMarker(text)) continue;
      if (c === header.teacherCol || c === header.judgeCol || c === header.projectCol) continue;
      if (c === header.mentorCol || c === header.stageCol || c === header.serialCol) continue;
      if (c === header.totalCol) continue;
      if (Object.values(header.itemCols).includes(c)) continue;
      extras.push(text);
    }
    if (extras.length) genericComment = extras.join("\n");
  }
  const parts = splitEvaluationText(genericComment);
  if (parts.strengths && !parts.improvements && !/(优势|建议)\s*[:：]/.test(genericComment)) {
    fallbackStrengths = parts.strengths;
  }
  const cleanServiceText = (text: string) =>
    hasServiceSection ? text : text.replace(/^\s*无磨服\s*$/, "").trim();
  const serviceCommentParts = splitEvaluationText(cleanServiceText(serviceCommentRaw));
  const classroomStrengths = classStrengthCol || fallbackStrengths || parts.strengths;
  const classroomImprovements = classImproveCol || fallbackImprovements || parts.improvements;
  const serviceStrengths = cleanServiceText(serviceStrengthCol) || serviceCommentParts.strengths;
  const serviceImprovements = cleanServiceText(serviceImproveCol) || serviceCommentParts.improvements;
  const comment =
    genericComment ||
    [
      classStrengthCol,
      classImproveCol,
      cleanServiceText(serviceCommentRaw),
      cleanServiceText(serviceStrengthCol),
      cleanServiceText(serviceImproveCol),
    ]
      .filter(Boolean)
      .join("\n");
  const mentorSummaryFeedback =
    mentorFeedbackCol || feedbackMap.get(nameKey) || "";
  const hasAnyComment = Boolean(
    comment.trim() || classroomStrengths.trim() || classroomImprovements.trim() ||
    serviceStrengths.trim() || serviceImprovements.trim()
  );

  const emptySectionScores = (): Record<
    string,
    { score: number; max: number; pct: number | null }
  > => ({
    classroom: { score: 0, max: 70, pct: null },
    ...(hasServiceSection
      ? { service: { score: 0, max: 30, pct: null } }
      : {}),
  });

  if (absentReason) {
    const row: T3InspectionRow = {
      sheetName: sheet.name,
      rowNumber: row1,
      teacherName,
      name: teacherName,
      normalizedName: normalizeDotName(teacherName),
      rawTeacherName: cellText(rawName),
      judgeName,
      project: rowProject,
      mentorName,
      stageLabel,
      serial,
      orderIndex: null,
      startTime: "",
      endTime: "",
      hasServiceSection,
      effectiveMaxScore,
      rowStatus: "absent",
      status: "absent",
      absentReason,
      scores: {},
      itemScores: {},
      sectionScores: {},
      classroomScore: null,
      classroomMax: 70,
      serviceScore: null,
      serviceMax: hasServiceSection ? 30 : null,
      totalScore: null,
      scorePct: null,
      gradeMode: DEFAULT_RUBRIC_T3_INSPECTION.gradeMode,
      gradeBand: null,
      isAlert: false,
      classroomStrengths,
      classroomImprovements,
      serviceStrengths,
      serviceImprovements,
      comment,
      mentorSummaryFeedback,
      errors: [],
      warnings,
      hardErrors: [],
      valid: true,
      blocking: false,
    };
    return { row, hasNonZeroScore: false, hasComment: hasAnyComment, hasAbsent: true };
  }

  const classroomDefs = CLASSROOM_KEYS.map((key) => itemDefByKey(key)).filter(
    (x): x is RubricItemDef => Boolean(x)
  );
  const serviceDefs = SERVICE_KEYS.map((key) => itemDefByKey(key)).filter(
    (x): x is RubricItemDef => Boolean(x)
  );
  const enabledDefs = hasServiceSection
    ? [...classroomDefs, ...serviceDefs]
    : [...classroomDefs];

  const validScores: Record<string, number> = {};
  const missingItems: string[] = [];
  const invalidItems: string[] = [];
  let hasNonZeroScore = false;

  for (const item of enabledDefs) {
    const col = header.itemCols[item.key];
    if (!col) {
      const msg = `第 ${row1} 行缺少「${item.label}」评分列。`;
      errors.push(msg);
      hardErrors.push(msg);
      invalidItems.push(item.label);
      continue;
    }
    const raw = getSheetCell(sheet, row1, col, false);
    const text = cellText(raw);
    if (!text) {
      missingItems.push(item.label);
      continue;
    }
    const num = parseScoreNumber(raw);
    if (num === null) {
      const msg = `第 ${row1} 行「${item.label}」评分「${text}」不是有效数字。`;
      errors.push(msg);
      hardErrors.push(msg);
      invalidItems.push(item.label);
      continue;
    }
    if (num < 0 || num > item.max) {
      const msg = `第 ${row1} 行「${item.label}」得分 ${num} 超出 0–${item.max} 分范围。`;
      errors.push(msg);
      hardErrors.push(msg);
      invalidItems.push(item.label);
      continue;
    }
    validScores[item.key] = num;
    if (num !== 0) hasNonZeroScore = true;
  }

  const validCount = Object.keys(validScores).length;
  const totalCount = enabledDefs.length;
  const hasInvalid = invalidItems.length > 0;
  const allZeroValid =
    validCount > 0 &&
    validCount === totalCount &&
    Object.values(validScores).every((value) => value === 0);
  if (allZeroValid && !hasAnyComment) {
    // 模板预填全 0 但无任何评语/分数，视为未填写行
    return { row: null, hasNonZeroScore: false, hasComment: false, hasAbsent: false };
  }

  const sectionScores = emptySectionScores();
  let rowStatus: T3InspectionRowStatus;
  let classroomScore: number | null = null;
  let serviceScore: number | null = null;
  let totalScore: number | null = null;
  let scorePct: number | null = null;
  let gradeBand: string | null = null;
  let isAlert = false;
  let itemScores: Record<string, number> = { ...validScores };

  if (validCount === totalCount && !hasInvalid && !allZeroValid) {
    rowStatus = "scored";
    const computedResult = scoreTemplateItems(
      DEFAULT_RUBRIC_T3_INSPECTION,
      validScores,
      hasServiceSection ? ["classroom", "service"] : ["classroom"]
    );
    if (!computedResult.ok) {
      const msg = `第 ${row1} 行评分计算失败：${computedResult.error}`;
      errors.push(msg);
      hardErrors.push(msg);
      rowStatus = "partial_scored";
    } else {
      const computed = computedResult.computed;
      classroomScore = computed.sectionSummaries.classroom?.score ?? null;
      if (hasServiceSection) {
        serviceScore = computed.sectionSummaries.service?.score ?? null;
      }
      totalScore = computed.totalScore;
      scorePct = roundScore(computed.scorePct);
      gradeBand = computed.gradeBand?.label ?? null;
      isAlert = computed.isAlert;
      itemScores = { ...computed.itemScores };
      for (const [key, summary] of Object.entries(computed.sectionSummaries)) {
        sectionScores[key] = {
          score: summary.score,
          max: summary.max,
          pct: summary.pct,
        };
      }
    }
  } else if (allZeroValid && hasAnyComment) {
    rowStatus = "comment_only";
    itemScores = {};
  } else if (validCount > 0) {
    rowStatus = "partial_scored";
    for (const label of missingItems) {
      errors.push(`第 ${row1} 行「${label}」缺少分数。`);
    }
    let classSum = 0;
    let classFilled = 0;
    let serviceSum = 0;
    let serviceFilled = 0;
    for (const def of classroomDefs) {
      if (validScores[def.key] !== undefined) {
        classSum += validScores[def.key];
        classFilled++;
      }
    }
    for (const def of serviceDefs) {
      if (validScores[def.key] !== undefined) {
        serviceSum += validScores[def.key];
        serviceFilled++;
      }
    }
    classroomScore = classFilled > 0 ? roundScore(classSum) : null;
    serviceScore = hasServiceSection && serviceFilled > 0 ? roundScore(serviceSum) : null;
    totalScore = roundScore(classSum + (hasServiceSection ? serviceSum : 0));
    if (classFilled > 0) {
      sectionScores.classroom = {
        score: roundScore(classSum),
        max: 70,
        pct: roundScore((classSum / 70) * 100),
      };
    }
    if (hasServiceSection && serviceFilled > 0) {
      sectionScores.service = {
        score: roundScore(serviceSum),
        max: 30,
        pct: roundScore((serviceSum / 30) * 100),
      };
    }
  } else if (hasInvalid) {
    rowStatus = "partial_scored";
  } else if (hasAnyComment) {
    rowStatus = "comment_only";
    itemScores = {};
  } else {
    // 空白行（无分数、无评语、无缺席标记）不生成记录
    return { row: null, hasNonZeroScore, hasComment: false, hasAbsent: false };
  }

  if (rowStatus === "partial_scored" || rowStatus === "comment_only") {
    scorePct = null;
    gradeBand = null;
    isAlert = false;
    totalScore = rowStatus === "partial_scored" ? totalScore : null;
  }
  if (rowStatus === "comment_only") {
    classroomScore = null;
    serviceScore = null;
    totalScore = null;
  }

  let declaredTotal: number | null = null;
  if (header.totalCol) {
    const rawTotal = getSheetCell(sheet, row1, header.totalCol, false);
    declaredTotal = parseScoreNumber(rawTotal);
    if (
      rowStatus === "scored" &&
      declaredTotal !== null &&
      totalScore !== null &&
      Math.abs(declaredTotal - totalScore) > 0.01
    ) {
      warnings.push(
        `第 ${row1} 行总分栏 ${declaredTotal} 与服务端重算合计 ${totalScore} 不一致，已按分项重算。`
      );
    }
  }

  const valid = errors.length === 0;
  const row: T3InspectionRow = {
    sheetName: sheet.name,
    rowNumber: row1,
    teacherName,
    name: teacherName,
    normalizedName: normalizeDotName(teacherName),
    rawTeacherName: cellText(rawName),
    judgeName,
    project: rowProject,
    mentorName,
    stageLabel,
    serial,
    orderIndex: null,
    startTime: "",
    endTime: "",
    hasServiceSection,
    effectiveMaxScore,
    rowStatus,
    status: rowStatus,
    absentReason: "",
    scores: { ...itemScores },
    itemScores: { ...itemScores },
    sectionScores,
    classroomScore,
    classroomMax: 70,
    serviceScore,
    serviceMax: hasServiceSection ? 30 : null,
    totalScore,
    scorePct,
    gradeMode: DEFAULT_RUBRIC_T3_INSPECTION.gradeMode,
    gradeBand,
    isAlert,
    classroomStrengths,
    classroomImprovements,
    serviceStrengths,
    serviceImprovements,
    comment,
    mentorSummaryFeedback,
    errors,
    warnings,
    hardErrors,
    valid,
    blocking: !valid,
  };
  void serial;
  void declaredTotal;
  return { row, hasNonZeroScore, hasComment: hasAnyComment, hasAbsent: false };
}

/**
 * 解析 T3 新教师课检工作簿（考核顺序表 + 多评委打分表 + 可选导师反馈表）。
 */
export function parseT3InspectionWorkbook(
  wb: SafeWorkbookData,
  options?: T3InspectionParseOptions
): T3InspectionParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const scoringRows: T3InspectionRow[] = [];
  let orderRows: T3OrderRow[] = [];
  let feedbackRows: T3FeedbackRow[] = [];
  const skippedSheets: string[] = [];
  const identifiedSheets: string[] = [];
  let skippedBlankSheets = 0;
  let scoringSheetCount = 0;

  let title = "";
  let inspectionDate = "";
  let dateRaw = "";
  let needsYearConfirmation = false;
  let dateError = "";
  let project = options?.defaultProject
    ? normalizeProjectName(options.defaultProject).project
    : "";
  let campus = "";
  let venue = "";
  let organizerName = "";

  const feedbackMap = new Map<string, string>();
  let parsedOrder = false;
  let parsedFeedback = false;

  // 第一遍先读取所有反馈与顺序表，便于打分表补全导师/阶段/反馈
  for (const sheet of wb.sheets) {
    if (SKIP_SHEET_NAME.test(sheet.name)) continue;
    const header = findT3Header(sheet);
    if (header) continue;
    const feedbackHeader = findFeedbackHeader(sheet);
    const orderHeader = findOrderHeader(sheet);
    const looksFeedback = /反馈/.test(sheet.name);
    if (feedbackHeader && (looksFeedback || !orderHeader)) {
      const rows = parseFeedbackSheet(sheet);
      if (rows.length > 0) {
        parsedFeedback = true;
        feedbackRows = [...feedbackRows, ...rows];
        for (const row of rows) {
          const key = teacherNameKey(row.normalizedName);
          const prior = feedbackMap.get(key);
          feedbackMap.set(key, prior ? `${prior}\n${row.feedback}` : row.feedback);
        }
      }
    } else if (orderHeader) {
      const rows = parseOrderSheet(sheet);
      if (rows.length > 0) {
        parsedOrder = true;
        orderRows = [...orderRows, ...rows];
      }
    }
  }

  const orderMap = new Map<string, T3OrderRow>();
  for (const row of orderRows) {
    const key = teacherNameKey(row.normalizedName);
    if (!orderMap.has(key)) orderMap.set(key, row);
  }

  for (const sheet of wb.sheets) {
    if (SKIP_SHEET_NAME.test(sheet.name)) {
      if (sheet.rows.some((r) => r.some((cell) => cellText(cell) !== ""))) {
        skippedSheets.push(sheet.name);
      }
      continue;
    }
    const header = findT3Header(sheet);
    if (!header) {
      // 顺序/反馈表已在上一步处理；其余非打分页跳过
      if (sheet.rows.some((r) => r.some((cell) => cellText(cell) !== ""))) {
        const isOrder = Boolean(findOrderHeader(sheet));
        const isFeedback = /反馈/.test(sheet.name) || Boolean(findFeedbackHeader(sheet));
        if (!isOrder && !isFeedback) skippedSheets.push(sheet.name);
      } else {
        skippedBlankSheets++;
      }
      continue;
    }

    scoringSheetCount++;
    identifiedSheets.push(sheet.name);
    const maxMetaRow = header.headerRow - 1;
    const sheetTitle = findT3Title(sheet, maxMetaRow);
    if (!title && sheetTitle) title = sheetTitle;
    const metaJudge = findLabeledValue(
      sheet,
      ["评课人", "评委", "评分人", "打分人", "评价人", "评审人"],
      { maxRow: maxMetaRow, excludeRow: header.headerRow }
    );
    const sheetJudge = metaJudge || extractJudgeFromSheetName(sheet.name);
    if (!dateRaw) {
      const dateInfo = findSheetDate(sheet, maxMetaRow, options?.confirmedYear, (raw) => {
        if (!dateError) dateError = `日期「${raw}」不是合法日期，请核对后重新上传。`;
      });
      if (dateInfo) {
        inspectionDate = dateInfo.sessionDate;
        dateRaw = dateInfo.raw;
        needsYearConfirmation = dateInfo.needsYearConfirmation;
        dateError = "";
      }
    }
    if (!project) {
      const projLabel = findLabeledValue(sheet, ["项目", "报考项目", "学科"], {
        maxRow: maxMetaRow,
      });
      project = detectProjectFromText(projLabel, sheetTitle, sheet.name) || "";
    }
    if (!campus) {
      campus = findLabeledValue(sheet, ["校区", "所属校区"], { maxRow: maxMetaRow });
    }
    if (!venue) {
      venue = findLabeledValue(sheet, ["场地", "地点", "教室", "会场"], {
        maxRow: maxMetaRow,
      });
    }
    if (!organizerName) {
      organizerName = findLabeledValue(sheet, ["组织人", "组织者", "负责人"], {
        maxRow: maxMetaRow,
      });
    }

    const knownColumns = new Set<number>();
    for (const col of Object.values(header.itemCols)) {
      if (col) knownColumns.add(col);
    }
    for (const col of [
      header.teacherCol,
      header.judgeCol,
      header.mentorCol,
      header.projectCol,
      header.stageCol,
      header.serialCol,
      header.totalCol,
      header.classroomStrengthsCol,
      header.classroomImprovementsCol,
      header.serviceStrengthsCol,
      header.serviceImprovementsCol,
      header.serviceCommentCol,
      header.commentCol,
      header.mentorFeedbackCol,
    ]) {
      if (col) knownColumns.add(col);
    }

    const sheetRows: T3InspectionRow[] = [];
    let sheetHasNonZero = false;
    let sheetHasComment = false;
    let sheetHasAbsent = false;
    let sheetHasError = false;

    for (let r = header.headerRow + 1; r <= sheet.rows.length; r++) {
      const rawRow = sheet.rows[r - 1];
      if (!rawRow || rawRow.every((cell) => cellText(cell) === "")) continue;
      const { row, hasNonZeroScore, hasComment, hasAbsent } = parseT3Row(
        sheet,
        r,
        header,
        { judgeName: sheetJudge, project },
        knownColumns,
        feedbackMap
      );
      if (!row) continue;
      if (scoringSheetCount > 1) {
        row.errors = row.errors.map((m) => `「${sheet.name}」${m}`);
        row.hardErrors = row.hardErrors.map((m) => `「${sheet.name}」${m}`);
      }
      sheetRows.push(row);
      if (hasNonZeroScore) sheetHasNonZero = true;
      if (hasComment) sheetHasComment = true;
      if (hasAbsent) sheetHasAbsent = true;
      if (row.errors.length > 0 || row.hardErrors.length > 0) sheetHasError = true;
    }

    // 自动跳过空白或全 0 的评委打分表（无分数、无评语、无缺席标记、无解析错误）
    if (
      sheetRows.length === 0 ||
      (!sheetHasNonZero && !sheetHasComment && !sheetHasAbsent && !sheetHasError)
    ) {
      skippedBlankSheets++;
      continue;
    }
    scoringRows.push(...sheetRows);
  }

  // 第二个循环之外：若顺序表/反馈表日期未从打分表识别，再尝试从它们的表头前区域识别
  if (!dateRaw) {
    for (const sheet of wb.sheets) {
      if (SKIP_SHEET_NAME.test(sheet.name)) continue;
      const header = findT3Header(sheet) ?? findOrderHeader(sheet) ?? findFeedbackHeader(sheet);
      const maxRow = header ? header.headerRow - 1 : Math.min(8, sheet.rows.length);
      if (maxRow <= 0) continue;
      const dateInfo = findSheetDate(sheet, maxRow, options?.confirmedYear, (raw) => {
        if (!dateError) dateError = `日期「${raw}」不是合法日期，请核对后重新上传。`;
      });
      if (dateInfo) {
        inspectionDate = dateInfo.sessionDate;
        dateRaw = dateInfo.raw;
        needsYearConfirmation = dateInfo.needsYearConfirmation;
        dateError = "";
        break;
      }
    }
  }

  // 将考核顺序表与导师反馈合并进打分记录
  for (const row of scoringRows) {
    const key = teacherNameKey(row.normalizedName);
    const order = orderMap.get(key);
    if (order) {
      if (!row.project && order.project) row.project = order.project;
      if (!row.mentorName && order.mentorName) row.mentorName = order.mentorName;
      if (!row.stageLabel && order.stageLabel) row.stageLabel = order.stageLabel;
      row.serial = row.serial ?? order.serial;
      row.orderIndex = order.orderIndex;
      row.startTime = order.startTime;
      row.endTime = order.endTime;
    }
    if (!row.mentorSummaryFeedback) {
      row.mentorSummaryFeedback = feedbackMap.get(key) || "";
    }
  }

  if (!project) {
    const firstWithProject = orderRows.find((r) => r.project) ?? scoringRows.find((r) => r.project);
    if (firstWithProject) project = firstWithProject.project;
  }
  if (!title) title = "新教师课检";
  if (!parsedOrder) {
    warnings.push("未识别到考核顺序表，课检排序与时间将留空。");
  }
  if (!parsedFeedback && scoringRows.every((r) => !r.mentorSummaryFeedback)) {
    warnings.push("未识别到导师反馈表，导师摘要反馈需在导入后补填。");
  }
  if (needsYearConfirmation && dateRaw) {
    warnings.push(`日期「${dateRaw}」缺少年份，导入前请确认年份。`);
  }
  if (!dateRaw) {
    warnings.push("未识别到课检日期，请核对场次日期后再提交。");
  }

  for (const row of scoringRows) errors.push(...row.errors);
  if (dateError) errors.unshift(dateError);
  if (scoringSheetCount === 0) {
    errors.push(
      "未识别到新教师课检打分表（需包含磨课部分 1.教学目标…7.教学互动 等评分列）。"
    );
  } else if (scoringRows.length === 0 && errors.length === 0) {
    warnings.push("所有评委打分表均为空白或全 0 分，已跳过，没有可导入的评分记录。");
  }

  const feedbackObject: Record<string, string> = {};
  for (const [key, value] of feedbackMap.entries()) feedbackObject[key] = value;

  return {
    kind: "t3_inspection",
    templateCode: DEFAULT_RUBRIC_T3_INSPECTION.code,
    gradeMode: DEFAULT_RUBRIC_T3_INSPECTION.gradeMode,
    title,
    inspectionDate,
    dateRaw,
    needsYearConfirmation,
    ...(dateError ? { dateError } : {}),
    project,
    campus,
    venue,
    organizerName,
    rows: scoringRows,
    orderRows,
    order: orderRows,
    schedule: orderRows,
    feedbackRows,
    feedback: feedbackObject,
    skippedBlankSheets,
    skippedSheets,
    identifiedSheets,
    errors,
    warnings,
    fileHash: wb.fileHash,
    sourceFileHash: wb.fileHash,
  };
}

export const parseT3Inspection = parseT3InspectionWorkbook;
export const parseInspectionWorkbook = parseT3InspectionWorkbook;
export const parseT3InspectionSheet = parseT3InspectionWorkbook;
export const parseInspectionSheet = parseT3InspectionWorkbook;

export default parseT3InspectionWorkbook;
