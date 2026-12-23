export interface ParsedWorkbookResult {
  rows: Array<Record<string, unknown>>;
  rowOrigins?: Array<{ sheet: string; row: number }>;
  formatLabel: string;
  detectedCohort: string;
  detectedProject: string;
  skippedBlankSheets: number;
  warnings: string[];
}

/**
 * 将终试结论文字统一为系统标准结果枚举（浏览器与服务端共用纯函数，无 Node 依赖）。
 */
export function normalizeExamResult(raw: unknown): "通过" | "跨项目转岗推荐" | "不通过" | "" {
  if (typeof raw !== "string") return "";
  switch (raw.trim()) {
    case "通过":
      return "通过";
    case "未通过":
    case "不通过":
    case "淘汰":
      return "不通过";
    case "建议跨项目转岗":
    case "跨项目转岗推荐":
    case "建议转岗":
    case "转岗推荐":
      return "跨项目转岗推荐";
    default:
      return "";
  }
}

export function importedExamResult(row: Record<string, unknown>) {
  // 重名表头会添加 _1、_2 后缀；多列结果必须由填表人核对。
  const fields = Object.keys(row).filter((key) => /^结果(?:_\d+)?$/.test(key.trim()));
  return fields.length === 1 && fields[0].trim() === "结果" ? normalizeExamResult(row[fields[0]]) : "";
}
