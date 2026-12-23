import * as XLSX from "xlsx";
import { isRubricLevel } from "./domain";
import type { ImportKind } from "@/lib/rbac";

export interface NormalizedProjectResult {
  project: string;
  rawLabel: string;
}

export interface CleanedCandidateNameResult {
  name: string;
  projectHint: string;
  roleHint: string;
  rawProjectLabel: string;
}

export interface InferredCohortMeta {
  cohortName: string;
  projectHint: string;
  drawGroupHint: string;
  modeHint: "single" | "multi" | "";
}

export interface ParsedWorkbookResult {
  rows: Array<Record<string, unknown>>;
  rowOrigins?: Array<{ sheet: string; row: number }>;
  formatLabel: string;
  detectedCohort: string;
  detectedProject: string;
  skippedBlankSheets: number;
  warnings: string[];
}

const KNOWN_PREFIXES = [
  "宝贝素质全能",
  "宝贝素养全能",
  "人文素质全能",
  "人文素养全能",
  "科学素质全能",
  "科学素养全能",
  "双语一对一",
  "双语故事",
  "宝贝素养",
  "宝贝素质",
  "科学素养",
  "科学素质",
  "人文素养",
  "人文素质",
  "人文配班",
  "人文主班",
  "科学配班",
  "科学主班",
  "宝贝配班",
  "宝贝主班",
  "双语配班",
  "双语主班",
  "周中宝贝",
  "一对一",
  "素养",
  "素质",
  "双语",
  "宝贝",
  "科学",
  "人文",
];

const CN_PERIOD_MAP: Record<string, string> = {
  一: "一期",
  二: "二期",
  三: "三期",
  四: "四期",
  五: "五期",
  六: "六期",
  七: "七期",
  八: "八期",
  九: "九期",
  十: "十期",
  "1": "一期",
  "2": "二期",
  "3": "三期",
  "4": "四期",
  "5": "五期",
  "6": "六期",
  "7": "七期",
  "8": "八期",
  "9": "九期",
  "10": "十期",
};

/**
 * 将历史或变体项目名称映射到系统四大标准项目，并保留原始标签以便追溯。
 */
export function normalizeProjectName(raw: string): NormalizedProjectResult {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { project: "", rawLabel: "" };
  let canonical = trimmed;
  if (trimmed.includes("双语") || trimmed.includes("一对一")) {
    canonical = "双语故事";
  } else if (trimmed.includes("宝贝")) {
    canonical = "宝贝素养";
  } else if (trimmed.includes("科学")) {
    canonical = "科学素养";
  } else if (trimmed.includes("人文")) {
    canonical = "人文素养";
  }
  return {
    project: canonical,
    rawLabel: canonical !== trimmed ? trimmed : "",
  };
}

/**
 * 从单元格或标题文本中提取班型角色提示（主班 / 配班 / 全能）。
 */
export function extractClassRoleHint(raw: string): string {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  if (text.includes("配班")) return "配班";
  if (text.includes("全能")) return "全能";
  if (text.includes("主班")) return "主班";
  return "";
}

/**
 * 清理抽签表或评委页签中的候选人姓名，剥离项目前缀、表格后缀和英文别名。
 */
export function cleanCandidateName(raw: string): CleanedCandidateNameResult {
  let text = String(raw ?? "").trim();
  if (!text) {
    return { name: "", projectHint: "", roleHint: "", rawProjectLabel: "" };
  }

  let projectHint = "";
  let rawProjectLabel = "";
  let roleHint = extractClassRoleHint(text);

  // 先剥离前缀（循环剥离防止“人文素养 全能 XXX”这类双前缀，也支持【宝贝素养】前缀）
  let stripped = true;
  while (stripped) {
    stripped = false;
    text = text.replace(/^[\s\-_—:：()（）【】[\]]+/, "").trim();
    for (const prefix of KNOWN_PREFIXES) {
      if (text.startsWith(prefix)) {
        if (!projectHint) {
          const norm = normalizeProjectName(prefix);
          if (norm.project) {
            projectHint = norm.project;
            rawProjectLabel = prefix;
          }
        }
        const prefixRole = extractClassRoleHint(prefix);
        if (prefixRole && !roleHint) roleHint = prefixRole;
        text = text.slice(prefix.length).replace(/^[\s\-_—:：()（）【】[\]]+/, "").trim();
        stripped = true;
        break;
      }
    }
  }

  text = text
    .replace(/[-—_\s]*(?:职前培训(?:&|与)?终试|职前培训)?(?:老师评委打分表|评委打分表|终试打分表|终试评价表|终试评价|评价表|打分表)$/g, "")
    .replace(/(老师)$/g, "")
    .replace(/[（(]\s*\d+\s*[)）]/g, "")
    .trim();

  // 当至少有2个汉字后再跟英文名字或序号（如“郭慧芳Amy”、“崔梓涵1”），剥离尾部后缀，保留带间隔号的少数民族姓名
  text = text
    .replace(/^([\u4e00-\u9fa5]{2,4})\s*[A-Za-z][A-Za-z.\s]{1,20}$/, "$1")
    .replace(/^([\u4e00-\u9fa5]{2,4})\d+$/, "$1")
    .trim();

  return {
    name: text,
    projectHint,
    roleHint,
    rawProjectLabel: projectHint && rawProjectLabel !== projectHint ? rawProjectLabel : "",
  };
}

function normalizeJudgeName(raw: string): string {
  let text = String(raw ?? "").trim();
  text = text
    .replace(/^(?:[（(]已填[)）]|副本|\d{3,4})\s*/g, "")
    .replace(/(?:[-—_].*)?$/g, "")
    .replace(/(老师评委打分表|评委打分表|终试打分表|终试评价|打分|评分)$/g, "")
    .replace(/老师$/g, "")
    .replace(/[（(]\s*\d+\s*[)）]/g, "")
    .trim();
  return text;
}

/**
 * 从文件名识别期次、项目提示、抽签分组与联办/专班模式。
 */
export function inferCohortMetaFromFilename(fileName: string): InferredCohortMeta {
  const base = String(fileName ?? "").trim();
  if (!base) {
    return { cohortName: "", projectHint: "", drawGroupHint: "", modeHint: "" };
  }

  let periodLabel = "";
  const bracketMatch = base.match(/[【\[（(]?\s*([一二三四五六七八九十1-9]|10)\s*[】\]）)]?\s*期/);
  const explicitMatch = base.match(/第([一二三四五六七八九十1-9]|10)期/);
  const matchedNum = bracketMatch?.[1] || explicitMatch?.[1];
  if (matchedNum && CN_PERIOD_MAP[matchedNum]) {
    periodLabel = CN_PERIOD_MAP[matchedNum];
  } else if (/618/.test(base)) {
    periodLabel = "三期";
  }

  const detectedProjects: string[] = [];
  if (/双语|一对一/.test(base)) detectedProjects.push("双语故事");
  if (/宝贝/.test(base)) detectedProjects.push("宝贝素养");
  if (/科学/.test(base)) detectedProjects.push("科学素养");
  if (/人文/.test(base)) detectedProjects.push("人文素养");
  const uniqueProjects = Array.from(new Set(detectedProjects));

  const projectHint = uniqueProjects.length === 1 ? uniqueProjects[0] : "";
  const drawGroupHint =
    uniqueProjects.length > 1
      ? uniqueProjects.join("+")
      : uniqueProjects.length === 1
        ? uniqueProjects[0]
        : /周中/.test(base)
          ? "周中素质组"
          : "";

  let modeHint: "single" | "multi" | "" = "";
  let cohortName = "";
  if (periodLabel) {
    if (["七期", "八期", "九期"].includes(periodLabel) && uniqueProjects.length === 1) {
      modeHint = "single";
      cohortName = `FY27Q1-${periodLabel}-${uniqueProjects[0]}`;
    } else {
      modeHint = "multi";
      cohortName = `FY27Q1-${periodLabel}`;
    }
  }

  return { cohortName, projectHint, drawGroupHint, modeHint };
}

/**
 * 将终试结论文字统一为系统标准结果枚举。
 */
export function normalizeExamResult(raw: unknown): "通过" | "跨项目转岗推荐" | "不通过" | "" {
  // 只认完整结论，避免把“是否通过待定”或“不建议转岗”当成评委决定。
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
  // SheetJS 给重名表头添加 _1、_2 后缀。多列结果必须由填表人核对。
  const fields = Object.keys(row).filter(key => /^结果(?:_\d+)?$/.test(key.trim()));
  return fields.length === 1 && fields[0].trim() === "结果" ? normalizeExamResult(row[fields[0]]) : "";
}

/**
 * 拆分综合评价文本中的优点/亮点与待改进建议。
 */
export function splitEvaluationComment(raw: string): { strengths: string; improvements: string } {
  const text = String(raw ?? "").trim();
  if (!text) return { strengths: "", improvements: "" };

  const impIdx = text.search(/(?:待改进|改进建议|不足之处|需要改进|不足)[:：]?/);
  if (impIdx > 0) {
    const before = text
      .slice(0, impIdx)
      .replace(/^(?:优点|亮点|综合评价)[:：]?\s*/, "")
      .trim();
    const after = text
      .slice(impIdx)
      .replace(/^(?:待改进|改进建议|不足之处|需要改进|不足)[:：]?\s*/, "")
      .trim();
    return { strengths: before, improvements: after };
  }

  return {
    strengths: text.replace(/^(?:综合评价|优点|亮点)[:：]?\s*/, "").trim(),
    improvements: "",
  };
}

function isPositiveMark(cell: unknown): boolean {
  const s = String(cell ?? "").trim();
  if (!s) return false;
  return /^(✓|✔|✅|☑|√|1|true|v|x|是|●|★)$/i.test(s) || s.includes("✓") || s.includes("✅") || s.includes("√");
}

function isVerticalRubricSheet(rows: unknown[][]): boolean {
  // 与 parseVerticalRubricSheet 对齐，三个维度应分行出现在第一列。
  const labels = new Set(rows.slice(0, 28).map(row => String(row[0] ?? "").trim()));
  return ["教学内容", "教学形式", "教学状态"].every(label => labels.has(label));
}

function parseVerticalRubricSheet(rows: unknown[][]) {
  const marks = new Map<string, string[]>();
  let grade = "";
  let resultRaw = "";
  let comment = "";
  let currentDim = "";

  for (const row of rows.slice(0, 28)) {
    const c0 = String(row[0] ?? "").trim();
    const c1 = String(row[1] ?? "").trim();
    const c2 = String(row[2] ?? "").trim();

    if (c0 === "教学内容" || c0 === "教学形式" || c0 === "教学状态") {
      currentDim = c0;
    }

    if (currentDim && isRubricLevel(c1) && row.slice(3).some(isPositiveMark)) {
      marks.set(currentDim, [...(marks.get(currentDim) ?? []), c1]);
    }

    if (c1 === "等级" && c2 && c2 !== "评价等级标准") {
      grade = c2;
    }
    if (c1 === "结果" && c2) {
      resultRaw = resultRaw ? "多条结果待核对" : c2;
    }
    if ((c0 === "综合评价" || c0 === "评语" || c0 === "评价") && !comment) {
      const textParts = row
        .slice(1)
        .map((v) => String(v ?? "").trim())
        .filter((v) => v && v !== "评价等级标准");
      if (textParts.length > 0) {
        comment = textParts.join(" ").trim();
      }
    }
  }

  const single = (key: string) => {
    const values = marks.get(key);
    return values?.length === 1 ? values[0] : "";
  };
  return {
    content: single("教学内容"), form: single("教学形式"), state: single("教学状态"),
    hasMarks: marks.size > 0, grade, resultRaw, comment,
  };
}

function hasDrawAssistantHeader(rows: unknown[][]): boolean {
  const firstRow = rows[0] || [];
  const headerText = firstRow.map((v) => String(v ?? "").trim()).join("|");
  return headerText.includes("抽签时间") || headerText.includes("抽中选项");
}

function parsePositiveInt(val: unknown): number | null {
  const s = String(val ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/**
 * 智能识别平铺模板与实务复杂表格（抽签助手、多页签竖版评委打分表），输出统一结构行。
 */
export function parseWorkbookForImport(
  wb: XLSX.WorkBook,
  importType: ImportKind,
  fileName: string,
  options?: { defaultCohortName?: string; defaultProject?: string }
): ParsedWorkbookResult {
  const meta = inferCohortMetaFromFilename(fileName);
  const resolvedCohort = options?.defaultCohortName?.trim() || meta.cohortName;
  const resolvedDefaultProject =
    normalizeProjectName(options?.defaultProject || meta.projectHint).project;
  const warnings: string[] = [];

  if (importType === "judge") {
    const rubricRows: Array<Record<string, unknown>> = [];
    let hasRubricSheet = false;
    let skippedBlankSheets = 0;

    const baseFile = fileName.replace(/\.(xlsx|xls|csv)$/i, "").trim();
    const cleanedFromFile = cleanCandidateName(baseFile);
    const judgeFromFile = normalizeJudgeName(baseFile);

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
      if (!isVerticalRubricSheet(aoa)) continue;
      hasRubricSheet = true;

      const parsed = parseVerticalRubricSheet(aoa);
      const isFilled = Boolean(
        parsed.hasMarks || parsed.grade || parsed.resultRaw || parsed.comment
      );
      if (!isFilled) {
        skippedBlankSheets++;
        continue;
      }

      // 判断页签归属视角：以评委命名（如“鲁艺老师打分”）还是以候选人命名（如“人文素养 赵薇”）
      const sheetLooksLikeJudge = /(评分|打分|老师)$/.test(sheetName.trim());
      let candidateName = "";
      let judgeName = "";
      let rowProject = resolvedDefaultProject;
      let roleHint = "";

      if (sheetLooksLikeJudge) {
        judgeName = normalizeJudgeName(sheetName);
        candidateName = cleanedFromFile.name || baseFile;
        if (!rowProject && cleanedFromFile.projectHint) rowProject = cleanedFromFile.projectHint;
        roleHint = cleanedFromFile.roleHint;
      } else {
        const cleanedSheet = cleanCandidateName(sheetName);
        candidateName = cleanedSheet.name || sheetName.trim();
        judgeName = judgeFromFile;
        if (cleanedSheet.projectHint) rowProject = cleanedSheet.projectHint;
        roleHint = cleanedSheet.roleHint;
      }

      const split = splitEvaluationComment(parsed.comment);
      const normalizedResult = normalizeExamResult(parsed.resultRaw);

      rubricRows.push({
        职前批次: resolvedCohort,
        姓名: candidateName,
        报考项目: rowProject,
        岗位: roleHint || "主班",
        分组: meta.drawGroupHint || rowProject || "终试组",
        评委: judgeName,
        教学内容: parsed.content,
        教学形式: parsed.form,
        教学状态: parsed.state,
        等级: parsed.grade,
        结果: normalizedResult,
        综合评价: split.strengths,
        改进建议: split.improvements,
      });
    }

    if (hasRubricSheet) {
      if (rubricRows.length === 0) {
        warnings.push("已识别竖版评委评价表，但全部页签尚未填写评分。");
      }
      return {
        rows: rubricRows,
        formatLabel: `多页签竖版评委打分表（${wb.SheetNames.length} 个页签）`,
        detectedCohort: resolvedCohort,
        detectedProject: resolvedDefaultProject,
        skippedBlankSheets,
        warnings,
      };
    }
  }

  // 非竖版评价表：读取第一个有效工作表
  const firstSheetName = wb.SheetNames[0];
  const firstSheet = firstSheetName ? wb.Sheets[firstSheetName] : undefined;
  if (!firstSheet) {
    return {
      rows: [],
      formatLabel: "空工作簿",
      detectedCohort: resolvedCohort,
      detectedProject: resolvedDefaultProject,
      skippedBlankSheets: 0,
      warnings: ["未找到可读取的工作表。"],
    };
  }

  if (importType === "draw") {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, defval: "" });
    if (hasDrawAssistantHeader(aoa)) {
      const rawObjs = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });
      const rows = rawObjs
        .map((r) => {
          const rawName = String(r["姓名"] || r["昵称"] || "").trim();
          const cleaned = cleanCandidateName(rawName);
          if (!cleaned.name) return null;
          const rowProject =
            normalizeProjectName(String(r["岗位"] || r["项目"] || "")).project ||
            cleaned.projectHint ||
            resolvedDefaultProject;
          const drawOrder = parsePositiveInt(r["抽中选项"]) ?? parsePositiveInt(r["序号"]) ?? 1;
          return {
            职前批次: String(r["职前批次"] || r["期次"] || resolvedCohort || "").trim(),
            序号: drawOrder,
            抽中选项: drawOrder,
            姓名: cleaned.name,
            报考项目: rowProject,
            岗位: cleaned.roleHint || "主班",
            分组: meta.drawGroupHint || rowProject || "素养综合组",
            抽签时间: String(r["抽签时间"] || "").trim(),
            昵称: String(r["昵称"] || "").trim(),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return {
        rows,
        formatLabel: "抽签助手导出表",
        detectedCohort: resolvedCohort,
        detectedProject: resolvedDefaultProject,
        skippedBlankSheets: 0,
        warnings,
      };
    }
  }

  const flatRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });
  const enrichedRows = flatRows.map((row) => {
    const next = { ...row };
    // Candidate batch guesses are kept separate from explicit cells; the chosen batch can change after parsing.
    if ((importType === "draw" || importType === "judge") && resolvedCohort) {
      if (!next["职前批次"] && !next["期次"] && !next["批次"]) {
        next["职前批次"] = resolvedCohort;
      }
    }
    if ((importType === "draw" || importType === "judge") && resolvedDefaultProject) {
      if (!next["报考项目"] && !next["项目"] && !next["岗位"]) {
        next["报考项目"] = resolvedDefaultProject;
      }
    }
    return next;
  });

  return {
    rows: enrichedRows,
    rowOrigins: importType === "candidates" ? flatRows.map((row, index) => ({
      sheet: firstSheetName || "",
      row: typeof row.__rowNum__ === "number" ? row.__rowNum__ + 1 : index + 2,
    })) : undefined,
    formatLabel: "标准平铺模板",
    detectedCohort: resolvedCohort,
    detectedProject: resolvedDefaultProject,
    skippedBlankSheets: 0,
    warnings,
  };
}
