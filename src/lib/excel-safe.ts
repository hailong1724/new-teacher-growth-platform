import ExcelJS from "exceljs";
import { createHash } from "node:crypto";

export const EXCEL_LIMITS = {
  maxBytes: 10 * 1024 * 1024, // 10 MB compressed upload
  maxUncompressedEstimateBytes: 50 * 1024 * 1024,
  maxSheets: 30,
  maxRowsPerSheet: 5000,
  maxColsPerSheet: 60,
  maxTotalCells: 100_000,
  maxExportTotalCells: 50_000,
  maxExportTotalTextChars: 2_000_000,
  maxConcurrentExports: 3,
  maxCellChars: 4000,
  parseTimeoutMs: 15_000,
} as const;

let activeExports = 0;

export interface SafeMergeRange {
  top: number; // 1-indexed
  left: number; // 1-indexed
  bottom: number; // 1-indexed
  right: number; // 1-indexed
  ref: string;
}

export interface SafeSheetData {
  name: string;
  /** 0-indexed rows of normalized cell values; row 0 corresponds to Excel row 1. */
  rows: unknown[][];
  /** 1-indexed merged cell ranges. */
  merges: SafeMergeRange[];
  /** Raw formula text keyed by "R{row}C{col}" (1-indexed) where applicable. */
  formulas?: Record<string, string>;
}

export interface SafeWorkbookData {
  sheets: SafeSheetData[];
  sheetNames: string[];
  fileHash: string;
}

export class ExcelSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExcelSafetyError";
  }
}

function clampCellText(value: string): string {
  return value.length > EXCEL_LIMITS.maxCellChars
    ? value.slice(0, EXCEL_LIMITS.maxCellChars)
    : value;
}

function parseExcelDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const hh = date.getUTCHours();
  const mm = date.getUTCMinutes();
  const ss = date.getUTCSeconds();
  if (y === 1899 && m === "12" && d === "30") {
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  }
  if (hh === 0 && mm === 0 && ss === 0) {
    return `${y}-${m}-${d}`;
  }
  return `${y}-${m}-${d} ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function normalizeExcelCellValue(raw: unknown): unknown {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : "";
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "string") return clampCellText(raw);
  if (raw instanceof Date) return parseExcelDate(raw);
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if ("richText" in obj && Array.isArray(obj.richText)) {
      return clampCellText(
        obj.richText.map((part) => String((part as { text?: unknown })?.text ?? "")).join("")
      );
    }
    if ("result" in obj) {
      if (obj.result === 0 || obj.result === false) return obj.result;
      if (obj.result === undefined || obj.result === null) return "";
      return normalizeExcelCellValue(obj.result);
    }
    if ("formula" in obj || "sharedFormula" in obj) {
      return "";
    }
    if ("text" in obj && (typeof obj.text === "string" || obj.text instanceof Date)) {
      return normalizeExcelCellValue(obj.text);
    }
    if ("error" in obj) {
      return "";
    }
  }
  return clampCellText(String(raw));
}

function parseA1Col(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n;
}

function parseMergeRef(ref: string): SafeMergeRange | null {
  const match = ref.match(/^\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/i);
  if (!match) return null;
  const left = parseA1Col(match[1]);
  const top = Number(match[2]);
  const right = parseA1Col(match[3]);
  const bottom = Number(match[4]);
  if (![left, top, right, bottom].every((v) => Number.isFinite(v) && v >= 1)) return null;
  return {
    top: Math.min(top, bottom),
    bottom: Math.max(top, bottom),
    left: Math.min(left, right),
    right: Math.max(left, right),
    ref,
  };
}

function parseCsvRecords(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(clampCellText(field));
      field = "";
      if (row.length > EXCEL_LIMITS.maxColsPerSheet) {
        throw new ExcelSafetyError(`表格列数超过上限（最多 ${EXCEL_LIMITS.maxColsPerSheet} 列）。`);
      }
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(clampCellText(field));
      rows.push(row);
      row = [];
      field = "";
      if (rows.length > EXCEL_LIMITS.maxRowsPerSheet) {
        throw new ExcelSafetyError(`表格行数超过上限（最多 ${EXCEL_LIMITS.maxRowsPerSheet} 行）。`);
      }
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(clampCellText(field));
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1].every((cell) => cell === "")) {
    rows.pop();
  }
  return rows;
}

function readCsvBuffer(buf: Buffer, fileName: string): SafeWorkbookData {
  const text = buf.toString("utf8").replace(/^\uFEFF/, "");
  const rows = parseCsvRecords(text);
  const name = fileName.replace(/\.(csv|txt)$/i, "").slice(0, 31) || "Sheet1";
  return {
    sheets: [{ name, rows, merges: [] }],
    sheetNames: [name],
    fileHash: createHash("sha256").update(buf).digest("hex"),
  };
}

function isZipHeader(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}

const MAX_ZIP_ENTRIES = 500;

/**
 * 纯 Node 扫描 ZIP Central Directory：在交给 ExcelJS 解压前拦截条目数爆炸、ZIP64 哨兵值与超大解压体积。
 */
export function assertSafeZipEntries(buf: Buffer): void {
  if (buf.length < 22) {
    throw new ExcelSafetyError("压缩表格结构不完整。");
  }
  const searchStart = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= searchStart; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new ExcelSafetyError("无法解析表格压缩目录，请重新另存为标准 .xlsx 文件。");
  }
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (
    totalEntries === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    throw new ExcelSafetyError("暂不支持 ZIP64 超大表格文件，请拆分后再上传。");
  }
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new ExcelSafetyError(`表格内部条目数超过上限（${totalEntries} > ${MAX_ZIP_ENTRIES}）。`);
  }
  if (cdOffset + cdSize > buf.length) {
    throw new ExcelSafetyError("表格压缩目录偏移异常，文件可能已损坏。");
  }

  let cursor = cdOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new ExcelSafetyError("表格压缩目录条目异常，文件可能已损坏。");
    }
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new ExcelSafetyError("暂不支持包含 ZIP64 扩展条目的表格文件。");
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > EXCEL_LIMITS.maxUncompressedEstimateBytes) {
      throw new ExcelSafetyError("表格解压后体积超过 50MB 安全上限，请拆分后再上传。");
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }
}

/**
 * 服务端安全有界读取 .xlsx 或 .csv Buffer，拒绝旧式 .xls 与超大文件。
 */
export async function readSafeWorkbook(
  input: Buffer | ArrayBuffer | Uint8Array,
  fileName = "workbook.xlsx"
): Promise<SafeWorkbookData> {
  const buf = Buffer.isBuffer(input)
    ? input
    : input instanceof ArrayBuffer
      ? Buffer.from(input)
      : Buffer.from(input.buffer, input.byteOffset, input.byteLength);

  if (buf.length === 0) {
    throw new ExcelSafetyError("文件内容为空，请重新选择表格。");
  }
  if (buf.length > EXCEL_LIMITS.maxBytes) {
    throw new ExcelSafetyError(`文件超过 10MB 上限，请拆分后再上传。`);
  }

  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv")) {
    return readCsvBuffer(buf, fileName);
  }
  if (lower.endsWith(".xls") && !isZipHeader(buf)) {
    throw new ExcelSafetyError("暂不支持旧版 .xls 二进制格式，请在 Excel/WPS 中另存为 .xlsx 后再上传。");
  }
  if (!isZipHeader(buf)) {
    throw new ExcelSafetyError("无法识别表格文件格式，请上传有效的 .xlsx 或 .csv 文件。");
  }

  assertSafeZipEntries(buf);

  const fileHash = createHash("sha256").update(buf).digest("hex");
  const workbook = new ExcelJS.Workbook();

  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      workbook.xlsx.load(buf as unknown as ExcelJS.Buffer),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new ExcelSafetyError("表格解析超时，请检查文件是否损坏或过于复杂。")),
          EXCEL_LIMITS.parseTimeoutMs
        );
      }),
    ]);
  } catch (err) {
    if (err instanceof ExcelSafetyError) throw err;
    throw new ExcelSafetyError("表格文件读取失败，请确认文件未加密且格式为标准 .xlsx。");
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (workbook.worksheets.length > EXCEL_LIMITS.maxSheets) {
    throw new ExcelSafetyError(`工作表页签超过上限（最多 ${EXCEL_LIMITS.maxSheets} 个）。`);
  }

  const sheets: SafeSheetData[] = [];
  let totalCells = 0;
  for (const ws of workbook.worksheets) {
    const rowCount = ws.rowCount;
    if (rowCount > EXCEL_LIMITS.maxRowsPerSheet) {
      throw new ExcelSafetyError(
        `页签「${ws.name}」行数超过上限（${rowCount} > ${EXCEL_LIMITS.maxRowsPerSheet}）。`
      );
    }
    const maxCol = Math.min(ws.columnCount, EXCEL_LIMITS.maxColsPerSheet + 1);
    if (ws.columnCount > EXCEL_LIMITS.maxColsPerSheet) {
      throw new ExcelSafetyError(
        `页签「${ws.name}」列数超过上限（${ws.columnCount} > ${EXCEL_LIMITS.maxColsPerSheet}）。`
      );
    }

    const mergeRefs = Array.isArray(ws.model?.merges) ? ws.model.merges : [];
    const merges: SafeMergeRange[] = [];
    for (const ref of mergeRefs) {
      const parsed = parseMergeRef(String(ref));
      if (parsed) merges.push(parsed);
    }

    const rows: unknown[][] = [];
    const formulas: Record<string, string> = {};
    for (let r = 1; r <= rowCount; r++) {
      totalCells += maxCol;
      if (totalCells > EXCEL_LIMITS.maxTotalCells) {
        throw new ExcelSafetyError(`工作簿总单元格数超过上限（最多 ${EXCEL_LIMITS.maxTotalCells} 格）。`);
      }
      const excelRow = ws.getRow(r);
      const arr: unknown[] = [];
      let rowWidth = 0;
      for (let c = 1; c <= maxCol; c++) {
        // W9: 合并区域的从属单元格置空，仅保留左上角主单元格，防止评语被重复拼接
        const anchor = resolveMergeAnchor(merges, r, c);
        if (anchor.merge && (r !== anchor.row1 || c !== anchor.col1)) {
          arr.push("");
          continue;
        }
        const cell = excelRow.getCell(c);
        const raw = cell.value;
        // W10: 显式读取公式缓存结果（兼容 0 / false / 缺失结果）
        if (cell.type === ExcelJS.ValueType.Formula) {
          if (raw && typeof raw === "object" && "formula" in raw && typeof raw.formula === "string") {
            formulas[`R${r}C${c}`] = raw.formula;
          }
          const resultVal: unknown = cell.result;
          const normalized =
            resultVal === 0 || resultVal === false
              ? resultVal
              : resultVal === undefined || resultVal === null
                ? ""
                : normalizeExcelCellValue(resultVal);
          arr.push(normalized);
          if (normalized !== "") rowWidth = c;
          continue;
        }
        const normalized = normalizeExcelCellValue(raw);
        arr.push(normalized);
        if (normalized !== "") rowWidth = c;
      }
      rows.push(rowWidth > 0 ? arr : []);
    }

    sheets.push({
      name: ws.name,
      rows,
      merges,
      formulas: Object.keys(formulas).length ? formulas : undefined,
    });
  }

  return {
    sheets,
    sheetNames: sheets.map((s) => s.name),
    fileHash,
  };
}

/**
 * 在内存中将二维数组构建为 SafeWorkbookData（便于单元测试与合成 fixture）。
 */
export function buildSafeWorkbookFromAoa(
  sheets: Array<{ name: string; rows: unknown[][]; merges?: string[] }>
): SafeWorkbookData {
  const mapped: SafeSheetData[] = sheets.map((s) => ({
    name: s.name,
    rows: s.rows.map((r) => [...r]),
    merges: (s.merges ?? [])
      .map((ref) => parseMergeRef(ref))
      .filter((m): m is SafeMergeRange => m !== null),
  }));
  return {
    sheets: mapped,
    sheetNames: mapped.map((s) => s.name),
    fileHash: createHash("sha256").update(JSON.stringify(mapped)).digest("hex"),
  };
}

/**
 * 查找包含指定 (row1, col1) 的合并单元格左上角坐标；未合并则返回自身。
 */
export function resolveMergeAnchor(
  merges: readonly SafeMergeRange[],
  row1: number,
  col1: number
): { row1: number; col1: number; merge?: SafeMergeRange } {
  for (const m of merges) {
    if (row1 >= m.top && row1 <= m.bottom && col1 >= m.left && col1 <= m.right) {
      return { row1: m.top, col1: m.left, merge: m };
    }
  }
  return { row1, col1 };
}

/**
 * 读取指定 1-indexed 单元格值，可选展开合并单元格锚点值。
 */
export function getSheetCell(
  sheet: SafeSheetData,
  row1: number,
  col1: number,
  expandMerge = false
): unknown {
  const target = expandMerge ? resolveMergeAnchor(sheet.merges, row1, col1) : { row1, col1 };
  const row = sheet.rows[target.row1 - 1];
  if (!row) return "";
  const val = row[target.col1 - 1];
  return val === undefined || val === null ? "" : val;
}

/**
 * 将对象行数组转为带原工作表行号的扁平记录，自动去重重名表头（与历史 _1/_2 行为一致）。
 */
export function sheetToObjectsWithOrigins(
  sheet: SafeSheetData
): { rows: Array<Record<string, unknown>>; origins: Array<{ sheet: string; row: number }> } {
  const headerIdx = sheet.rows.findIndex((r) => r.some((cell) => String(cell ?? "").trim() !== ""));
  if (headerIdx < 0) return { rows: [], origins: [] };

  const rawHeaders = sheet.rows[headerIdx].map((cell) => String(cell ?? "").trim());
  const used = new Map<string, number>();
  const headers = rawHeaders.map((h, idx) => {
    const base = h || `__EMPTY_${idx}`;
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    return count === 0 ? base : `${base}_${count}`;
  });

  const rows: Array<Record<string, unknown>> = [];
  const origins: Array<{ sheet: string; row: number }> = [];
  for (let i = headerIdx + 1; i < sheet.rows.length; i++) {
    const rawRow = sheet.rows[i];
    if (!rawRow || !rawRow.some((cell) => String(cell ?? "").trim() !== "")) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (key.startsWith("__EMPTY_") && (rawRow[c] === undefined || String(rawRow[c]).trim() === "")) {
        continue;
      }
      obj[key] = rawRow[c] ?? "";
    }
    rows.push(obj);
    origins.push({ sheet: sheet.name, row: i + 1 });
  }
  return { rows, origins };
}

export interface ExportSheetInput {
  name: string;
  rows: Array<Record<string, unknown>>;
  headers?: string[];
}

function sanitizeSheetName(name: string, index: number): string {
  const cleaned = String(name || `Sheet${index + 1}`)
    .replace(/[\\/?*[\]:]/g, "_")
    .trim()
    .slice(0, 31);
  return cleaned || `Sheet${index + 1}`;
}

/**
 * 防止 Excel 公式注入（以 =/+/-/@ 开头的非纯数字文本前置单引号）。
 */
function safeExportCell(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? value : "";
  if (typeof value === "boolean") return value;
  const s = clampCellText(String(value));
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s.trim())) {
    return `'${s}`;
  }
  return s;
}

/**
 * 将多个结构化对象工作表写入安全的 .xlsx Buffer。
 */
export async function buildXlsxBufferFromSheets(
  sheets: ExportSheetInput[],
  options?: { maxTotalCells?: number; maxTotalTextChars?: number }
): Promise<Buffer> {
  if (!Array.isArray(sheets) || sheets.length === 0) {
    throw new ExcelSafetyError("至少需要一个工作表才能导出。");
  }
  if (sheets.length > EXCEL_LIMITS.maxSheets) {
    throw new ExcelSafetyError(`导出工作表数量超过上限（最多 ${EXCEL_LIMITS.maxSheets} 个）。`);
  }
  if (activeExports >= EXCEL_LIMITS.maxConcurrentExports) {
    throw new ExcelSafetyError("当前导出任务较多，请稍后再试。");
  }

  const maxTotalCells = options?.maxTotalCells ?? EXCEL_LIMITS.maxExportTotalCells;
  const maxTotalTextChars = options?.maxTotalTextChars ?? EXCEL_LIMITS.maxExportTotalTextChars;

  activeExports += 1;
  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "新教师成长管理平台";
    workbook.created = new Date();

    let totalCells = 0;
    let totalTextChars = 0;
    const usedNames = new Set<string>();
    sheets.forEach((sheetInput, idx) => {
      let sheetName = sanitizeSheetName(sheetInput.name, idx);
      let suffix = 1;
      while (usedNames.has(sheetName)) {
        const tag = `_${suffix++}`;
        sheetName = sanitizeSheetName(sheetInput.name.slice(0, 31 - tag.length) + tag, idx);
      }
      usedNames.add(sheetName);

      const ws = workbook.addWorksheet(sheetName);
      const dataRows = Array.isArray(sheetInput.rows) ? sheetInput.rows : [];
      if (dataRows.length > EXCEL_LIMITS.maxRowsPerSheet) {
        throw new ExcelSafetyError(`工作表「${sheetName}」行数超过导出上限。`);
      }

      const keys = sheetInput.headers?.length
        ? sheetInput.headers
        : Array.from(
            dataRows.reduce((acc, row) => {
              Object.keys(row || {}).forEach((k) => acc.add(k));
              return acc;
            }, new Set<string>())
          );

      if (keys.length > EXCEL_LIMITS.maxColsPerSheet) {
        throw new ExcelSafetyError(`工作表「${sheetName}」列数超过导出上限。`);
      }

      totalCells += (dataRows.length + (keys.length > 0 ? 1 : 0)) * keys.length;
      if (totalCells > maxTotalCells) {
        throw new ExcelSafetyError(`导出表格总单元格数超过上限（最多 ${maxTotalCells} 格）。`);
      }

      if (keys.length > 0) {
        const headerValues = keys.map((k) => safeExportCell(k));
        totalTextChars += headerValues.reduce<number>(
          (sum, v) => sum + (typeof v === "string" ? v.length : 4),
          0
        );
        const headerRow = ws.addRow(headerValues);
        headerRow.font = { bold: true };
        headerRow.eachCell((cell) => {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFEFF6F2" },
          };
        });
        keys.forEach((k, colIdx) => {
          ws.getColumn(colIdx + 1).width = Math.min(40, Math.max(12, String(k).length * 2 + 4));
        });
      }

      for (const row of dataRows) {
        const vals = keys.map((k) => safeExportCell(row?.[k]));
        totalTextChars += vals.reduce<number>(
          (sum, v) => sum + (typeof v === "string" ? v.length : 4),
          0
        );
        if (totalTextChars > maxTotalTextChars) {
          throw new ExcelSafetyError("导出文本总量超过上限，请缩小筛选范围后再导出。");
        }
        ws.addRow(vals);
      }
    });

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  } finally {
    activeExports = Math.max(0, activeExports - 1);
  }
}
