import {
  type SafeSheetData,
  type SafeWorkbookData,
} from "../excel-safe";
import { parseReport, type MonthData } from "../month-report";
import { cellText } from "./t1-rehearsal-parser";

export const QUALITY_SOURCE_VALUES = ["imported", "manual", "rule", ""] as const;
export type QualitySource = (typeof QUALITY_SOURCE_VALUES)[number];

export const MONTHLY_REPORT_TEMPLATE_COLUMNS = [
  "姓名",
  "编号",
  "月份",
  "S1学员",
  "S2学员",
  "L1学员",
  "教学客诉",
  "服务客诉",
  "体验课转化率",
  "成交人数",
  "体验到课人数",
  "续班率",
  "续班人数",
  "应续班人数",
  "退班率",
  "退班人数",
  "可退班在读人数",
  "出勤率",
  "实到人次",
  "应到人次",
  "带班课头数",
  "跑校区数",
  "通勤校区",
  "长续短率",
  "短续长率",
  "教学优质来源",
  "客诉摘要",
  "家长反馈",
] as const;

export interface QualitySourceAudit {
  ok: boolean;
  value: QualitySource;
  specified: boolean;
  error?: string;
}

export function normalizeTeacherNameForMatch(raw: unknown): string {
  return cellText(raw)
    .replace(/[・•‧∙⋅．･]/g, "·")
    .replace(/\s*·\s*/g, "·")
    .replace(/\s+/g, "");
}

/**
 * 校验教学优质来源白名单：imported | manual | rule | ""。
 */
export function parseQualitySourceValue(raw: unknown): QualitySourceAudit {
  if (raw === undefined || raw === null) {
    return { ok: true, value: "", specified: false };
  }
  if (typeof raw !== "string") {
    return {
      ok: false,
      value: "",
      specified: true,
      error: "教学优质来源只能填写 imported、manual、rule 或留空。",
    };
  }
  const text = raw.trim();
  if (!text) return { ok: true, value: "", specified: false };
  if ((QUALITY_SOURCE_VALUES as readonly string[]).includes(text)) {
    return { ok: true, value: text as QualitySource, specified: true };
  }
  return {
    ok: false,
    value: "",
    specified: true,
    error: "教学优质来源只能填写 imported、manual、rule 或留空。",
  };
}

function firstNonBlank(
  raw: Record<string, unknown>,
  aliases: readonly string[]
): { found: boolean; value: unknown } {
  for (const key of aliases) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    return { found: true, value };
  }
  return { found: false, value: undefined };
}

const CANONICAL_FIELD_ALIASES: Array<{ target: string; aliases: readonly string[] }> = [
  {
    target: "月份",
    aliases: ["月份", "统计周期", "period"],
  },
  {
    target: "课头数",
    aliases: ["带班课头数", "课头数", "classCount"],
  },
  {
    target: "跨校区数",
    aliases: ["跑校区数", "跨校区数", "campusCount"],
  },
  {
    target: "涉及校区",
    aliases: ["通勤校区", "涉及校区", "commuteCampuses"],
  },
  {
    target: "长续班率",
    aliases: ["长续短率", "长续班率", "longRenewalRate"],
  },
  {
    target: "短续长率",
    aliases: ["短续长率", "shortToLongRate"],
  },
];

/**
 * 将新版月报表头（带班课头数/跑校区数/通勤校区/长续短率/短续长率）映射为 parseReport 可识别的规范列，
 * 同时保持旧版列名完全兼容。
 */
export function normalizeMonthlyReportSheetRow(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out: Record<string, unknown> = { ...input };
  for (const mapping of CANONICAL_FIELD_ALIASES) {
    const picked = firstNonBlank(input, mapping.aliases);
    if (picked.found) {
      out[mapping.target] = picked.value;
    }
  }
  return out;
}

export const normalizeMonthlyInputRow = normalizeMonthlyReportSheetRow;
export const normalizeMonthlyRow = normalizeMonthlyReportSheetRow;

export interface ParsedMonthlyReportRow extends Partial<MonthData> {
  rowNumber: number;
  sheetName?: string;
  name: string;
  candidateCode: string;
  period: string;
  qualitySource: string;
  data: (Partial<Omit<MonthData, "period">> & { qualitySource?: string }) | null;
  errors: string[];
  warnings: string[];
  error?: string;
  valid: boolean;
  raw: Record<string, unknown>;
}

export interface ParseMonthlyReportRowOptions {
  rowNumber?: number;
  sheetName?: string;
  today?: string;
  defaultQualitySource?: QualitySource;
}

const NAME_ALIASES = ["姓名", "新师姓名", "教师姓名", "candidateName", "name"];
const CODE_ALIASES = ["编号", "候选人编号", "工号", "candidateCode"];
const QUALITY_SOURCE_ALIASES = ["教学优质来源", "优质来源", "qualitySource"];

export function parseMonthlyReportRow(
  raw: Record<string, unknown>,
  options?: ParseMonthlyReportRowOptions
): ParsedMonthlyReportRow {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const rowNumber = options?.rowNumber ?? 1;
  const nameVal = firstNonBlank(input, NAME_ALIASES);
  const codeVal = firstNonBlank(input, CODE_ALIASES);
  const name = nameVal.found ? cellText(nameVal.value) : "";
  const candidateCode = codeVal.found ? cellText(codeVal.value) : "";

  const errors: string[] = [];
  const warnings: string[] = [];

  const normalized = normalizeMonthlyReportSheetRow(input);
  const parsed = parseReport(normalized, true, options?.today);

  const qualityRaw = firstNonBlank(input, QUALITY_SOURCE_ALIASES);
  const quality = parseQualitySourceValue(qualityRaw.found ? qualityRaw.value : undefined);
  if (!quality.ok && quality.error) errors.push(quality.error);

  let period = "";
  if ("error" in parsed) {
    errors.push(parsed.error || "月报数据格式有误");
    const monthRaw = firstNonBlank(normalized, ["月份", "统计周期", "period"]);
    period = monthRaw.found ? cellText(monthRaw.value) : "";
  } else {
    period = parsed.period;
  }

  let data:
    | (Partial<Omit<MonthData, "period">> & { qualitySource?: string })
    | null = null;
  if (!("error" in parsed)) {
    data = { ...parsed.data };
    const qs = quality.ok
      ? quality.specified && quality.value
        ? quality.value
        : options?.defaultQualitySource || ""
      : "";
    if (qs) data.qualitySource = qs;
  }

  const valid = errors.length === 0;
  const row: ParsedMonthlyReportRow = {
    rowNumber,
    sheetName: options?.sheetName,
    name,
    candidateCode,
    period,
    qualitySource: quality.ok ? quality.value : "",
    ...(data ?? {}),
    data,
    errors,
    warnings,
    ...(errors[0] ? { error: errors[0] } : {}),
    valid,
    raw: input,
  };
  return row;
}

export const parseMonthlyReportLine = parseMonthlyReportRow;

export interface MonthlyReportParseResult {
  kind: "monthly";
  sheetName: string;
  rows: ParsedMonthlyReportRow[];
  errors: string[];
  warnings: string[];
  fileHash: string;
  skippedBlankSheets: number;
  skippedSheets: string[];
}

export interface MonthlyReportParseOptions {
  today?: string;
  defaultQualitySource?: QualitySource;
  fileName?: string;
}

function headerHasMonthColumn(row: unknown[]): boolean {
  return row.some((cell) => {
    const text = cellText(cell).replace(/\s+/g, "");
    return text === "月份" || text === "统计周期" || text === "period";
  });
}

function sheetToMonthlyObjects(sheet: SafeSheetData): {
  rows: Array<Record<string, unknown>>;
  origins: number[];
} {
  let headerIdx = -1;
  for (let i = 0; i < sheet.rows.length; i++) {
    const row = sheet.rows[i] ?? [];
    if (headerHasMonthColumn(row)) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) {
    // 兜底：第一个非空行作为表头
    headerIdx = sheet.rows.findIndex((r) =>
      r.some((cell) => cellText(cell) !== "")
    );
  }
  if (headerIdx < 0) return { rows: [], origins: [] };

  const rawHeaders = (sheet.rows[headerIdx] ?? []).map((cell) => cellText(cell));
  const used = new Map<string, number>();
  const headers = rawHeaders.map((h, idx) => {
    const base = h || `__EMPTY_${idx}`;
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    return count === 0 ? base : `${base}_${count}`;
  });

  const rows: Array<Record<string, unknown>> = [];
  const origins: number[] = [];
  for (let i = headerIdx + 1; i < sheet.rows.length; i++) {
    const rawRow = sheet.rows[i] ?? [];
    if (!rawRow.some((cell) => cellText(cell) !== "")) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (
        key.startsWith("__EMPTY_") &&
        (rawRow[c] === undefined || cellText(rawRow[c]) === "")
      ) {
        continue;
      }
      obj[key] = rawRow[c] ?? "";
    }
    rows.push(obj);
    origins.push(i + 1);
  }
  return { rows, origins };
}

/**
 * 解析新版月报工作簿，支持新增 5 列与教学优质来源（qualitySource）白名单校验。
 */
export function parseMonthlyReportWorkbook(
  wb: SafeWorkbookData,
  options?: MonthlyReportParseOptions
): MonthlyReportParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rows: ParsedMonthlyReportRow[] = [];
  const skippedSheets: string[] = [];

  let chosen: SafeSheetData | null = null;
  for (const sheet of wb.sheets) {
    if (/使用说明|填写说明|说明/.test(sheet.name)) {
      if (sheet.rows.some((r) => r.some((c) => cellText(c) !== ""))) {
        skippedSheets.push(sheet.name);
      }
      continue;
    }
    if (!chosen && sheet.rows.some((r) => headerHasMonthColumn(r))) {
      chosen = sheet;
    }
  }
  if (!chosen) {
    chosen = wb.sheets.find((s) => s.rows.some((r) => r.some((c) => cellText(c) !== ""))) ?? null;
  }

  if (!chosen) {
    errors.push("未找到可读取的月报工作表。");
    return {
      kind: "monthly",
      sheetName: "",
      rows: [],
      errors,
      warnings,
      fileHash: wb.fileHash,
      skippedBlankSheets: 0,
      skippedSheets,
    };
  }

  for (const sheet of wb.sheets) {
    if (sheet !== chosen && !skippedSheets.includes(sheet.name)) {
      if (sheet.rows.some((r) => r.some((c) => cellText(c) !== ""))) {
        skippedSheets.push(sheet.name);
      }
    }
  }

  const { rows: rawRows, origins } = sheetToMonthlyObjects(chosen);
  rawRows.forEach((rawRow, index) => {
    const rowNumber = origins[index] ?? index + 2;
    const parsed = parseMonthlyReportRow(rawRow, {
      rowNumber,
      sheetName: chosen?.name,
      today: options?.today,
      defaultQualitySource: options?.defaultQualitySource,
    });
    rows.push(parsed);
    if (parsed.errors.length > 0) {
      for (const msg of parsed.errors) {
        errors.push(`第 ${rowNumber} 行：${msg}`);
      }
    }
    if (parsed.warnings.length > 0) warnings.push(...parsed.warnings);
  });

  if (rows.length === 0) {
    warnings.push("月报工作表表头已识别，但没有可读取的数据行。");
  }

  return {
    kind: "monthly",
    sheetName: chosen.name,
    rows,
    errors,
    warnings,
    fileHash: wb.fileHash,
    skippedBlankSheets: 0,
    skippedSheets,
  };
}

export function parseMonthlyReport(
  input: SafeWorkbookData,
  options?: MonthlyReportParseOptions
): MonthlyReportParseResult;
export function parseMonthlyReport(
  input: Record<string, unknown>,
  options?: ParseMonthlyReportRowOptions
): ParsedMonthlyReportRow;
export function parseMonthlyReport(
  input: SafeWorkbookData | Record<string, unknown>,
  options?: ParseMonthlyReportRowOptions | MonthlyReportParseOptions
): ParsedMonthlyReportRow | MonthlyReportParseResult {
  if (input && typeof input === "object" && Array.isArray((input as SafeWorkbookData).sheets)) {
    return parseMonthlyReportWorkbook(input as SafeWorkbookData, options as MonthlyReportParseOptions);
  }
  return parseMonthlyReportRow(input as Record<string, unknown>, options as ParseMonthlyReportRowOptions);
}
export const parseMonthlyWorkbook = parseMonthlyReportWorkbook;
export const parseMonthlySheet = parseMonthlyReportWorkbook;
export const parseMonthlyReportRows = (
  rawRows: Array<Record<string, unknown>>,
  options?: ParseMonthlyReportRowOptions
) => rawRows.map((raw, index) => parseMonthlyReportRow(raw, { ...options, rowNumber: options?.rowNumber ?? index + 1 }));

export default parseMonthlyReportWorkbook;
