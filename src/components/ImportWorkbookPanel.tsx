"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { downloadSheetsAsXlsx } from "@/lib/excel-download";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { BentoCard, SelectField, SmoothDisclosure, StatusBadge, TactileCheckbox } from "@/components/ui/Primitives";
import { importedExamResult, type ParsedWorkbookResult } from "@/lib/import-parser-types";
import {
  candidatePreviewInput,
  candidatePreviewMessages,
  CANDIDATE_PREVIEW_LIMIT,
  type CandidatePreviewReport,
} from "@/lib/candidate-preview";
import { formatCohortMeta } from "@/lib/project-cohort";
import {
  candidateBatchMessages,
  planCandidateRow,
  summarizeCandidateBatches,
} from "@/lib/candidate-import-batch";
import { type ImportKind, type PermissionKey } from "@/lib/rbac";
import { useAuth } from "@/components/AuthContext";
import {
  displayInspectionConclusionLabel,
  displayInspectionRowStatusLabel,
} from "@/lib/ui-copy";

interface CohortOption {
  id: string;
  name: string;
  mode: string;
  status: string;
  startDate: string;
}

export const IMPORT_LABELS: Record<ImportKind, string> = {
  candidates: "候选人与测评",
  metrics: "带班转化月报",
  churn: "离职名单",
  draw: "终试抽签表",
  judge: "评委打分表",
};

const V4_KINDS = [
  "t1_rehearsal",
  "t2_parent_meeting",
  "t3_inspection",
  "monthly",
] as const;

type V4Kind = (typeof V4_KINDS)[number];

const V4_KIND_LABELS: Record<V4Kind, string> = {
  t1_rehearsal: "批磨课互评",
  t2_parent_meeting: "家长会课检",
  t3_inspection: "新教师课检",
  monthly: "新版月报",
};

const V4_TEMPLATE_FILENAMES: Record<V4Kind, string> = {
  t1_rehearsal: "批磨课互评表模板.xlsx",
  t2_parent_meeting: "家长会课检评分表模板.xlsx",
  t3_inspection: "新教师课检工作簿模板.xlsx",
  monthly: "月报导入模板.xlsx",
};

const V4_KIND_PERMISSIONS: Record<V4Kind, PermissionKey[]> = {
  monthly: ["manage_metrics", "import_data"],
  t1_rehearsal: ["import_rehearsal_delegate", "import_data"],
  t2_parent_meeting: ["import_quality_inspection", "import_data"],
  t3_inspection: ["import_quality_inspection", "import_data"],
};

const V4_KIND_HINTS: Record<V4Kind, string> = {
  t1_rehearsal:
    "批磨课互评表：每位教师的 5 项评分由系统重新计算并校验；表级共同学习心得单独保存在场次，不复制到个人记录。",
  t2_parent_meeting:
    "家长会课检评分表：支持下拉档位与总分核对；表格只写「10.22 周四」这类日期时，需在下方确认 4 位年份。",
  t3_inspection:
    "新教师课检工作簿：含考核顺序、多评委打分页签与导师反馈；仅填部分分项会标为分项未填齐，需确认是否保留待补。",
  monthly:
    "新版月报：标准样表含带班课头数、跑校区数、通勤校区、长续短率、短续长率 5 列，请按标准样表填写后上传。",
};

const INSPECTION_CONCLUSION_OPTIONS = ["通过", "待复检", "暂未通过", "请假"] as const;

interface V4PreviewRow {
  sheetName?: string;
  rowNumber?: number;
  teacherName?: string;
  name?: string;
  judgeName?: string;
  project?: string;
  matchedTeacherName?: string;
  matchedProject?: string;
  matchedMentorName?: string;
  matchStatus?: "matched" | "unmatched" | "ambiguous" | "conflict";
  unmatched?: boolean;
  matchError?: string;
  rowStatus?: string;
  errors?: string[];
  warnings?: string[];
  hardErrors?: string[];
  totalScore?: number | null;
  scorePct?: number | null;
  period?: string;
}

interface V4PreviewResponse {
  kind: V4Kind;
  title?: string;
  sessionDate?: string;
  inspectionDate?: string;
  dateRaw?: string;
  dateText?: string;
  monthDay?: string;
  needsYearConfirmation?: boolean;
  project?: string;
  reviewerName?: string;
  campus?: string;
  venue?: string;
  organizerName?: string;
  sessionReflection?: string;
  rows: V4PreviewRow[];
  matchedCount: number;
  unmatchedNames?: string[];
  ambiguousNames?: string[];
  conflictNames?: string[];
  errors?: string[];
  warnings?: string[];
  skippedBlankSheets: number;
  skippedSheets?: string[];
  duplicateSession?: unknown;
  sessionMatchHint?: string;
  duplicate?: boolean;
  sheetName?: string;
}

type V4RowOverride = {
  conclusion?: string;
  isPotentialModel?: boolean;
};

const CORE_PROJECTS = ["双语故事", "宝贝素养", "科学素养", "人文素养"] as const;

const TEMPLATE_EXAMPLES: Record<
  ImportKind,
  { filename: string; sheet: string; rows: Array<Record<string, unknown>> }
> = {
  candidates: {
    filename: "候选人与测评导入模板.xlsx",
    sheet: "候选人建档",
    rows: [
      {
        职前批次: "FY27Q2-一期",
        候选人编号: "C20261201",
        姓名: "王小雨",
        性别: "女",
        年龄: 24,
        电话: "13800138000",
        户籍: "北京海淀",
        居住区域: "海淀中关村",
        目标校区: "海淀中关村校区",
        毕业院校: "北京师范大学",
        学校标签: "指定师范类",
        学历: "本科",
        专业: "小学教育",
        专业类别: "教育师范",
        毕业年份: 2026,
        教资状态: "已持证",
        招聘渠道: "BOSS直聘",
        期望薪资: "10K-12K",
        考公考研意向: "否",
        报考项目: "宝贝素养",
        定岗: "主班",
        当前阶段: "待入营",
        测评推荐等级: "强烈推荐",
        情绪适应评估: "低",
        GPI基础分: 7.6,
        GPI抗压性: 7.2,
        GPI意志力: 7.5,
        GPI同理心: 8.6,
        GPI敏锐学习: 8.0,
        过往背景: "小学教育实习1年，擅长课堂游戏互动",
        沟通风格摘要: "积极热情，需注意前两周节奏把控（新师不可见）",
        初复试备注: "表达自然，亲和力强",
      },
    ],
  },
  churn: {
    filename: "历史离职名单导入模板.xlsx",
    sheet: "离职记录",
    rows: [
      {
        历史记录编号: "FY27-H001",
        姓名: "张示例",
        岗位: "宝贝素养",
        性别: "女",
        毕业院校: "北京语言大学",
        学校标签: "指定语言类",
        最高学历: "本科",
        是否优质学历: "是",
        毕业年份: 2026,
        持证情况: "无教资",
        入职日期: "2026-07-01",
        离职日期: "2026-07-25",
        在职天数: "25天",
        离职类别: "主动离职",
        一级离职原因: "通勤与地域因素",
        二级离职原因: "通勤距离较远",
        备注: "租房变动导致单程通勤超90分钟",
      },
    ],
  },
  metrics: {
    filename: "带班与转化月报导入模板.xlsx",
    sheet: "月度转化",
    rows: [
      {
        候选人编号: "C04523092",
        姓名: "林晓晴",
        月份: "2026-12",
        S1学员: 20,
        S2学员: 14,
        L1学员: 8,
        实到人次: 195,
        应到人次: 200,
        成交人数: 97,
        体验到课人数: 200,
        续班人数: 41,
        应续班人数: 50,
        退班人数: 3,
        可退班在读人数: 200,
        出勤率: 97.5,
        体验课转化率: 48.5,
        续班率: 82.0,
        退班率: 1.5,
        教学客诉: 0,
        服务客诉: 0,
        客诉摘要: "",
        家长反馈: "课堂节奏稳健，续班意愿提升",
      },
    ],
  },
  draw: {
    filename: "终试抽签名单导入模板.xlsx",
    sheet: "终试抽签",
    rows: [
      {
        职前批次: "FY27Q2-一期",
        序号: 1,
        候选人编号: "C20261201",
        姓名: "王小雨",
        性别: "女",
        年龄: 24,
        报考项目: "宝贝素养",
        岗位: "主班",
        分组: "双语故事+宝贝素养",
        毕业院校: "北京师范大学",
        学校标签: "指定师范类",
        最高学历: "本科",
        专业: "小学教育",
        毕业年份: 2026,
      },
    ],
  },
  judge: {
    filename: "终试评委打分导入模板.xlsx",
    sheet: "评委打分",
    rows: [
      {
        职前批次: "FY27Q2-一期",
        候选人编号: "C04523092",
        姓名: "林晓晴",
        分组: "双语故事+宝贝素养",
        序号: 1,
        评委: "杜伊婷",
        岗位: "主班",
        教学内容: "优秀",
        教学形式: "合格",
        教学状态: "合格",
        等级: "B+",
        结果: "通过",
        综合评价: "互动自然，注意结尾总结",
      },
    ],
  },
};

export interface ImportWorkbookPanelProps {
  allowedKinds: ImportKind[];
  defaultKind?: ImportKind;
  compact?: boolean;
  onImported?: () => void;
}

export function ImportWorkbookPanel({
  allowedKinds,
  defaultKind,
  compact = false,
  onImported,
}: ImportWorkbookPanelProps) {
  const initialKind =
    defaultKind && allowedKinds.includes(defaultKind) ? defaultKind : allowedKinds[0];
  const [importType, setImportType] = useState<ImportKind>(initialKind);
  const [cohorts, setCohorts] = useState<CohortOption[]>([]);
  const [cohortMode, setCohortMode] = useState<"auto" | "custom" | string>("auto");
  const [customCohortName, setCustomCohortName] = useState("");
  const [defaultProject, setDefaultProject] = useState("");
  const [historicalArchive, setHistoricalArchive] = useState(false);

  const [previewRows, setPreviewRows] = useState<Array<Record<string, unknown>>>([]);
  const [fileName, setFileName] = useState("");
  const [selectedFiles, setSelectedFiles] = useState(0);
  const [candidateOrigins, setCandidateOrigins] = useState<
    Array<{ file: string; sheet: string; row: number; inferredCohort: string }>
  >([]);
  const [candidateCheck, setCandidateCheck] = useState<{
    report: CandidatePreviewReport;
    rows: typeof previewRows;
    selected: string;
  } | null>(null);
  const [candidateConfirmOpen, setCandidateConfirmOpen] = useState(false);
  const [candidateReceipt, setCandidateReceipt] = useState<{ cohortName: string; count: number }[]>([]);
  const [candidateRejected, setCandidateRejected] = useState<{ row: number; reason: string }[]>([]);
  const [candidateReviewError, setCandidateReviewError] = useState("");
  const [candidateChecking, setCandidateChecking] = useState(false);
  const reviewRequest = useRef<AbortController | null>(null);
  const fileReadId = useRef(0);
  const importInFlight = useRef(false);
  const [parseSummary, setParseSummary] = useState<{
    formatLabel: string;
    detectedCohort: string;
    detectedProject: string;
    skippedBlankSheets: number;
  } | null>(null);
  const [examReviewRows, setExamReviewRows] = useState<Array<{ row: number; reason: string }>>([]);
  const [importMsg, setImportMsg] = useState("");
  const [importErr, setImportErr] = useState("");
  const [importing, setImporting] = useState(false);

  const { can } = useAuth();
  const v4AllowedKinds = useMemo(
    () =>
      V4_KINDS.filter((kind) =>
        V4_KIND_PERMISSIONS[kind].some((permission) => can(permission))
      ),
    [can]
  );
  const [v4Kind, setV4Kind] = useState<V4Kind>(() => v4AllowedKinds[0] ?? "t1_rehearsal");
  const [v4File, setV4File] = useState<File | null>(null);
  const [v4Preview, setV4Preview] = useState<V4PreviewResponse | null>(null);
  const [v4PreviewLoading, setV4PreviewLoading] = useState(false);
  const [v4TemplateLoading, setV4TemplateLoading] = useState(false);
  const [v4Error, setV4Error] = useState("");
  const [v4Success, setV4Success] = useState("");
  const [v4ConfirmedYear, setV4ConfirmedYear] = useState("");
  const [v4PartialDecision, setV4PartialDecision] = useState<"" | "skip" | "keep">("");
  const [v4RowOverrides, setV4RowOverrides] = useState<Record<string, V4RowOverride>>({});
  const [v4ConfirmOpen, setV4ConfirmOpen] = useState(false);
  const [v4Committing, setV4Committing] = useState(false);
  const [v4InputKey, setV4InputKey] = useState(0);
  const v4PreviewSeq = useRef(0);
  const v4CommitInFlight = useRef(false);

  useEffect(() => {
    if (v4AllowedKinds.length > 0 && !v4AllowedKinds.includes(v4Kind)) {
      setV4Kind(v4AllowedKinds[0]);
    }
  }, [v4AllowedKinds, v4Kind]);

  useEffect(
    () => () => {
      v4PreviewSeq.current += 1;
    },
    []
  );

  useEffect(() => {
    let active = true;
    fetch("/api/cohorts")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.cohorts)) {
          setCohorts(data.cohorts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const showCohortOptions =
    importType === "candidates" || importType === "draw" || importType === "judge";
  const resolvedTargetCohort =
    cohortMode === "auto"
      ? ""
      : cohortMode === "custom"
        ? customCohortName.trim()
        : cohortMode;
  const chosenCohortId =
    cohortMode !== "auto" && cohortMode !== "custom"
      ? cohorts.find((cohort) => cohort.name === resolvedTargetCohort)?.id
      : undefined;
  const candidateReview =
    candidateCheck?.rows === previewRows && candidateCheck.selected === resolvedTargetCohort
      ? candidateCheck.report
      : null;
  const candidatePlans = useMemo(
    () =>
      importType === "candidates"
        ? previewRows.map((row, index) =>
            planCandidateRow(row, resolvedTargetCohort, candidateOrigins[index]?.inferredCohort)
          )
        : [],
    [importType, previewRows, resolvedTargetCohort, candidateOrigins]
  );
  const possibleBatches = useMemo(() => summarizeCandidateBatches(candidatePlans), [candidatePlans]);
  const blockedBatchRows = useMemo(
    () => candidatePlans.flatMap((plan, index) => (plan.issue ? [{ index, issue: plan.issue }] : [])),
    [candidatePlans]
  );
  const eligibleBatchRows = candidatePlans.length - blockedBatchRows.length;
  const formatCandidateOrigin = (index: number) => {
    const origin = candidateOrigins[index];
    return origin ? `${origin.file} / ${origin.sheet} / 第 ${origin.row} 行` : `预览第 ${index + 1} 行`;
  };

  useEffect(() => {
    setCandidateCheck(null);
    setCandidateReviewError("");
    setCandidateChecking(false);
    setCandidateConfirmOpen(false);
    setCandidateReceipt([]);
    setCandidateRejected([]);
    if (importType === "candidates") {
      setImportMsg("");
    }
    return () => reviewRequest.current?.abort();
  }, [importType, previewRows, resolvedTargetCohort]);

  const handleCandidatePreview = async () => {
    if (candidateChecking || importing || importType !== "candidates" || !previewRows.length) return;
    if (previewRows.length > CANDIDATE_PREVIEW_LIMIT) {
      setCandidateReviewError(`每次最多检查 ${CANDIDATE_PREVIEW_LIMIT} 行，请分成几批再选。`);
      return;
    }
    reviewRequest.current?.abort();
    const controller = new AbortController();
    reviewRequest.current = controller;
    setCandidateChecking(true);
    setCandidateCheck(null);
    setCandidateReviewError("");
    try {
      const response = await fetch("/api/import/candidate-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: previewRows.map((row, index) =>
            candidatePreviewInput(row, candidateOrigins[index]?.inferredCohort)
          ),
          selectedCohort: resolvedTargetCohort,
        }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) setCandidateReviewError(data.error || "暂时没能完成检查，未写入资料。");
      else setCandidateCheck({ report: data, rows: previewRows, selected: resolvedTargetCohort });
    } catch {
      if (!controller.signal.aborted) {
        setCandidateReviewError("未收到检查结果，请重试。检查不会写入资料。");
      }
    } finally {
      if (!controller.signal.aborted) setCandidateChecking(false);
    }
  };

  const handleDownloadTemplate = async () => {
    const meta = TEMPLATE_EXAMPLES[importType];
    try {
      await downloadSheetsAsXlsx(meta.filename, [{ name: meta.sheet, rows: meta.rows }], {
        isTemplate: true,
      });
    } catch (err) {
      setImportErr(err instanceof Error ? err.message : "模板下载失败，请稍后重试。");
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const files = input.files ? Array.from(input.files) : [];
    if (!files.length) return;
    const readId = ++fileReadId.current;
    reviewRequest.current?.abort();
    setFileName(files.length === 1 ? files[0].name : `${files[0].name} 等 ${files.length} 份文件`);
    setSelectedFiles(files.length);
    setCandidateOrigins([]);
    setPreviewRows([]);
    setParseSummary(null);
    setExamReviewRows([]);
    setImportMsg("");
    setImportErr("");

    try {
      const mergedRows: Array<Record<string, unknown>> = [];
      const origins: typeof candidateOrigins = [];
      const formats = new Set<string>();
      const detectedCohorts = new Set<string>();
      const detectedProjects = new Set<string>();
      const warnings: string[] = [];
      let totalSkippedBlank = 0;

      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("importType", importType);
        if (importType !== "candidates" && resolvedTargetCohort) {
          formData.append("defaultCohortName", resolvedTargetCohort);
        }
        if (defaultProject) {
          formData.append("defaultProject", defaultProject);
        }
        const parseRes = await fetch("/api/import/parse", { method: "POST", body: formData });
        if (fileReadId.current !== readId || !input.isConnected) return;
        const parsedPayload = (await parseRes.json().catch(() => null)) as
          | (ParsedWorkbookResult & { error?: string })
          | null;
        if (!parseRes.ok || !parsedPayload) {
          setImportErr(parsedPayload?.error || "无法读取这份表格，请检查文件格式或重新下载模板。");
          return;
        }
        const parsed = parsedPayload;
        mergedRows.push(...parsed.rows);
        if (importType === "candidates") {
          for (const origin of parsed.rowOrigins ?? []) {
            origins.push({ file: file.name, inferredCohort: parsed.detectedCohort, ...origin });
          }
        }
        formats.add(parsed.formatLabel);
        if (parsed.detectedCohort) detectedCohorts.add(parsed.detectedCohort);
        if (parsed.detectedProject) detectedProjects.add(parsed.detectedProject);
        totalSkippedBlank += parsed.skippedBlankSheets;
        warnings.push(...parsed.warnings);
      }

      if (!mergedRows.length) {
        setImportErr(
          warnings[0] || "表格中没有可导入的资料，请检查工作表内容或核对归属批次设置。"
        );
      }
      setParseSummary({
        formatLabel: Array.from(formats).join("、"),
        detectedCohort: Array.from(detectedCohorts).join("、"),
        detectedProject: Array.from(detectedProjects).join("、"),
        skippedBlankSheets: totalSkippedBlank,
      });
      setCandidateOrigins(origins);
      setPreviewRows(mergedRows);
    } catch {
      if (fileReadId.current === readId && input.isConnected) {
        setImportErr("无法读取这份表格，请检查文件格式或重新下载模板。");
      }
    }
  };

  const handleImport = async () => {
    if (
      importInFlight.current ||
      !previewRows.length ||
      (importType === "candidates" && (!candidateConfirmOpen || selectedFiles !== 1 || !eligibleBatchRows))
    ) {
      return;
    }
    importInFlight.current = true;
    setImporting(true);
    setCandidateReceipt([]);
    setCandidateRejected([]);
    setExamReviewRows([]);
    setImportMsg("");
    setImportErr("");
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          importType,
          rows: previewRows,
          ...(importType === "candidates"
            ? {
                candidateCohortHints: previewRows.map(
                  (_, index) => candidateOrigins[index]?.inferredCohort ?? ""
                ),
              }
            : {}),
          options: showCohortOptions
            ? {
                cohortName: resolvedTargetCohort || undefined,
                cohortId: importType === "candidates" ? chosenCohortId : undefined,
                cohortStatus: historicalArchive ? "已结营" : undefined,
                defaultProject: defaultProject || undefined,
                allowHistoricalJudge: historicalArchive || undefined,
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (
        (importType === "draw" || importType === "judge" || importType === "metrics") &&
        Array.isArray(data.reviewDetails)
      ) {
        setExamReviewRows(data.reviewDetails);
      }
      if (importType === "candidates" && res.ok) {
        if (Array.isArray(data.reviewDetails)) setCandidateRejected(data.reviewDetails);
        if (Array.isArray(data.importedBatches)) setCandidateReceipt(data.importedBatches);
      }
      if (!res.ok || data.error || data.success === false) {
        setImportErr(data.error || data.message || "导入失败，请核对表格后重试。");
      } else if (data.inserted === 0 && data.skippedInvalid > 0 && data.skipped === 0) {
        setImportErr(data.message || "本次没有导入任何有效记录，请核对期次、人名或资料完整性。");
      } else {
        setImportMsg(data.message || "导入完成");
        onImported?.();
      }
    } catch {
      setImportErr("未收到导入结果，请先核对已有资料，再决定是否重试。");
    } finally {
      importInFlight.current = false;
      setImporting(false);
      setCandidateConfirmOpen(false);
    }
  };

  const resetV4State = () => {
    v4PreviewSeq.current += 1;
    setV4File(null);
    setV4Preview(null);
    setV4PreviewLoading(false);
    setV4Error("");
    setV4Success("");
    setV4ConfirmedYear("");
    setV4PartialDecision("");
    setV4RowOverrides({});
    setV4ConfirmOpen(false);
    setV4InputKey((prev) => prev + 1);
  };

  const handleV4KindChange = (next: V4Kind) => {
    if (next === v4Kind || v4Committing) return;
    resetV4State();
    setV4Kind(next);
  };

  const handleV4DownloadTemplate = async () => {
    if (v4TemplateLoading || v4Committing) return;
    setV4Error("");
    setV4TemplateLoading(true);
    try {
      const response = await fetch(
        `/api/import/templates?type=${encodeURIComponent(v4Kind)}`,
        { method: "GET", cache: "no-store" }
      );
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setV4Error(
          (data && typeof data.error === "string" && data.error) ||
            "模板下载失败，请稍后重试。"
        );
        return;
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const matchedName = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
      const downloadName = matchedName
        ? decodeURIComponent(matchedName[1])
        : V4_TEMPLATE_FILENAMES[v4Kind];
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = downloadName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setV4Error("模板下载失败，请检查网络后重试。");
    } finally {
      setV4TemplateLoading(false);
    }
  };

  const runV4Preview = async (file: File, year?: string) => {
    const seq = ++v4PreviewSeq.current;
    setV4PreviewLoading(true);
    setV4Error("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("kind", v4Kind);
      if (defaultProject) formData.append("defaultProject", defaultProject);
      if (year && /^\d{4}$/.test(year.trim())) {
        formData.append("confirmedYear", year.trim());
      }
      const response = await fetch("/api/import/workbooks/preview", {
        method: "POST",
        body: formData,
      });
      const data = await response.json().catch(() => null);
      if (seq !== v4PreviewSeq.current) return;
      if (!response.ok || !data) {
        setV4Preview(null);
        setV4Error(
          (data && typeof data.error === "string" && data.error) ||
            "无法读取这份表格，请检查文件格式或重新下载模板。"
        );
        return;
      }
      setV4Preview(data as V4PreviewResponse);
    } catch {
      if (seq !== v4PreviewSeq.current) return;
      setV4Preview(null);
      setV4Error("无法读取这份表格，请检查网络后重试。");
    } finally {
      if (seq === v4PreviewSeq.current) setV4PreviewLoading(false);
    }
  };

  const handleV4FileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    setV4File(file);
    setV4Preview(null);
    setV4Error("");
    setV4Success("");
    setV4ConfirmedYear("");
    setV4PartialDecision("");
    setV4RowOverrides({});
    setV4ConfirmOpen(false);
    await runV4Preview(file);
  };

  const handleV4YearRefresh = async () => {
    if (!v4File || !v4YearReady || v4PreviewLoading || v4Committing) return;
    await runV4Preview(v4File, v4ConfirmedYear);
  };

  const v4Rows = v4Preview?.rows ?? [];
  const v4Warnings = v4Preview?.warnings ?? [];
  const v4Errors = v4Preview?.errors ?? [];
  const v4UnmatchedNames = v4Preview?.unmatchedNames ?? [];
  const v4AmbiguousNames = v4Preview?.ambiguousNames ?? [];
  const v4ConflictNames = v4Preview?.conflictNames ?? [];
  const v4NeedsYear = Boolean(v4Preview?.needsYearConfirmation);
  const v4YearReady = /^\d{4}$/.test(v4ConfirmedYear.trim());
  const v4PartialRows =
    v4Kind === "t3_inspection"
      ? v4Rows.filter((row) => row.rowStatus === "partial_scored")
      : [];
  const v4HardErrors = v4Rows.flatMap((row) => row.hardErrors ?? []);
  const v4RowErrorItems = v4Rows.flatMap((row) => {
    const messages = [...(row.hardErrors ?? []), ...(row.errors ?? [])];
    if (messages.length === 0) return [];
    const label = `${row.sheetName ?? "表格"}:${row.rowNumber ?? "?"} ${
      row.matchedTeacherName || row.teacherName || row.name || ""
    }`.trim();
    return [{ label, messages }];
  });
  const v4UnmatchedTotal =
    v4UnmatchedNames.length + v4AmbiguousNames.length + v4ConflictNames.length;
  const v4HasBlockingErrors =
    v4Kind === "t1_rehearsal" || v4Kind === "t2_parent_meeting"
      ? v4Errors.length > 0
      : v4Kind === "t3_inspection"
        ? v4HardErrors.length > 0 || (v4Errors.length > 0 && v4Rows.length === 0)
        : false;
  const v4OverrideCount = Object.values(v4RowOverrides).filter(
    (item) => Boolean(item.conclusion) || Boolean(item.isPotentialModel)
  ).length;

  let v4BlockingReason = "";
  if (!v4Preview || v4Rows.length === 0) {
    v4BlockingReason = "预览中没有可导入的评分行。";
  } else if (v4NeedsYear && !v4YearReady) {
    v4BlockingReason = "表格日期缺少 4 位年份，请先填写年份并确认。";
  } else if (v4Kind !== "monthly" && v4UnmatchedTotal > 0) {
    v4BlockingReason = "存在未匹配或需核对的新师姓名，请核对后再提交。";
  } else if (v4HasBlockingErrors) {
    v4BlockingReason = "表格存在需要修正的校验错误，请修正后重新上传。";
  } else if (v4PartialRows.length > 0 && v4PartialDecision === "") {
    v4BlockingReason = "请先选择分项未填齐行的处理方式。";
  } else if (v4PartialRows.length > 0 && v4PartialDecision === "skip") {
    v4BlockingReason =
      "已选择跳过未填齐行：请先补全分项后重新上传，或改为允许保留待补。";
  }

  const openV4Confirm = () => {
    if (v4BlockingReason || v4Committing || !v4Preview) return;
    setV4Error("");
    setV4ConfirmOpen(true);
  };

  const handleV4Commit = async () => {
    if (!v4Preview || !v4File || v4CommitInFlight.current) return;
    v4CommitInFlight.current = true;
    setV4Committing(true);
    setV4Error("");
    setV4Success("");
    try {
      const formData = new FormData();
      formData.append("file", v4File);
      formData.append("kind", v4Kind);
      if (defaultProject) formData.append("defaultProject", defaultProject);
      if (v4YearReady) formData.append("confirmedYear", v4ConfirmedYear.trim());
      formData.append("allowPartialRows", v4PartialDecision === "keep" ? "true" : "false");
      const overridesPayload: Record<string, V4RowOverride> = {};
      if (v4Kind === "t2_parent_meeting" || v4Kind === "t3_inspection") {
        for (const [key, value] of Object.entries(v4RowOverrides)) {
          const entry: V4RowOverride = {};
          if (value.conclusion) entry.conclusion = value.conclusion;
          if (value.isPotentialModel) entry.isPotentialModel = true;
          if (Object.keys(entry).length > 0) overridesPayload[key] = entry;
        }
      }
      formData.append("rowOverrides", JSON.stringify(overridesPayload));
      const response = await fetch("/api/import/workbooks/commit", {
        method: "POST",
        body: formData,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.success === false) {
        setV4Error(
          (data && typeof data.error === "string" && data.error) ||
            (data && typeof data.message === "string" && data.message) ||
            "导入失败，请核对表格后重试。"
        );
        return;
      }
      setV4Success(
        (data && typeof data.message === "string" && data.message) || "导入完成。"
      );
      setV4ConfirmOpen(false);
      setV4Preview(null);
      setV4File(null);
      setV4ConfirmedYear("");
      setV4PartialDecision("");
      setV4RowOverrides({});
      setV4InputKey((prev) => prev + 1);
      onImported?.();
    } catch {
      setV4Error("未收到导入结果，请先核对已有资料，再决定是否重试。");
    } finally {
      v4CommitInFlight.current = false;
      setV4Committing(false);
    }
  };

  const previewKeys = importType === "judge"
    ? ["姓名", "结果", "评委", "教学内容", "教学形式", "教学状态", "等级"]
    : previewRows.length > 0 ? Object.keys(previewRows[0]).slice(0, 7) : [];
  const missingResults = useMemo(() => importType === "judge"
    ? previewRows.flatMap((row, index) => importedExamResult(row) ? [] : [index + 1])
    : [], [importType, previewRows]);

  const confirmBody = (
    <div className="space-y-3">
      <div className="text-base font-extrabold text-(--page-text)">确认候选人导入的期次</div>
      <ul className="space-y-1 text-sm" aria-label="本次将写入的期次">
        {possibleBatches.map(({ cohortName, count }) => (
          <li key={cohortName} className="break-words">
            {cohortName || "待入营，暂不分期"}：{count} 行
          </li>
        ))}
      </ul>
      <p className="text-xs text-secondary">
        {blockedBatchRows.length ? `${blockedBatchRows.length} 行期次有疑问，将跳过。` : ""}
        {" "}重复资料和其他不符合导入要求的行也不会写入。
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className="btn-secondary text-xs font-semibold"
          disabled={importing}
          onClick={() => setCandidateConfirmOpen(false)}
        >
          返回核对
        </button>
        <button
          type="button"
          className="btn-primary-glow rounded-xl px-4 py-2 text-xs font-semibold"
          disabled={importing}
          onClick={handleImport}
        >
          {importing ? "正在导入…" : "确认写入"}
        </button>
      </div>
    </div>
  );

  const v4ConfirmBody = (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="v4-import-confirm-title"
      className="space-y-3"
    >
      <h2 id="v4-import-confirm-title" className="text-base font-extrabold text-(--page-text)">
        确认导入{V4_KIND_LABELS[v4Kind]}？
      </h2>
      <div className="surface-subtle space-y-1 rounded-xl border p-3 text-xs">
        <div className="break-words">文件：{v4File?.name || "已选文件"}</div>
        <div>
          将写入：{v4Rows.length} 行，匹配成功 {v4Preview?.matchedCount ?? 0} 人
        </div>
        <div>跳过空白页：{v4Preview?.skippedBlankSheets ?? 0} 个</div>
        {v4NeedsYear && <div>已确认年份：{v4ConfirmedYear.trim()} 年</div>}
        {v4Kind === "t3_inspection" && v4PartialRows.length > 0 && (
          <div>
            分项未填齐 {v4PartialRows.length} 行：
            {v4PartialDecision === "keep" ? "允许保留待补" : "本次暂不导入"}
          </div>
        )}
        {v4OverrideCount > 0 && <div>已补充逐行设置：{v4OverrideCount} 行</div>}
        {v4Warnings.length > 0 && <div>提醒：{v4Warnings.length} 条</div>}
      </div>
      <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-secondary">
        <li>确认后按当前文件与设置写入；重复提交同一份文件不会重复生成场次。</li>
        {v4Kind === "t1_rehearsal" && (
          <li>表级共同学习心得只保存在场次，不会复制到新师个人记录。</li>
        )}
        {v4Kind === "t3_inspection" && v4PartialRows.length > 0 && v4PartialDecision === "keep" && (
          <li>分项未填齐的行会标记为待补，不计入均分对比。</li>
        )}
        <li>导入后请到对应页面核对记录，如有出入可在页面内更正。</li>
      </ul>
      {v4Error && (
        <div
          role="alert"
          className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold"
        >
          {v4Error}
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className="btn-secondary text-xs font-semibold"
          disabled={v4Committing}
          onClick={() => setV4ConfirmOpen(false)}
        >
          返回核对
        </button>
        <button
          type="button"
          className="btn-primary-glow rounded-xl px-4 py-2 text-xs font-semibold"
          disabled={v4Committing}
          onClick={() => void handleV4Commit()}
        >
          {v4Committing ? "正在导入…" : "确认导入"}
        </button>
      </div>
    </div>
  );

  const v4Panel = (
    <section className="min-w-0 space-y-4" aria-label="V4 专项评分表导入">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-extrabold text-(--page-text)">
            <ClipboardList className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
            <span>V4 专项评分表导入</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            用于批磨课互评、家长会课检、新教师课检与新版月报的标准样表导入：先下载样表填写，上传后预览核对，再确认写入。
          </p>
        </div>
        {v4AllowedKinds.length > 0 && (
          <button
            type="button"
            onClick={() => void handleV4DownloadTemplate()}
            disabled={v4TemplateLoading || v4Committing}
            className="btn-secondary cursor-pointer whitespace-nowrap text-xs font-semibold disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {v4TemplateLoading
              ? "正在生成样表…"
              : `下载${V4_KIND_LABELS[v4Kind]}标准样表 (.xlsx)`}
          </button>
        )}
      </div>

      {v4AllowedKinds.length === 0 ? (
        <p className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
          当前账号暂无专项评分表导入权限。
        </p>
      ) : (
        <>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="选择专项评分表类型"
          >
            {v4AllowedKinds.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={v4Kind === kind}
                disabled={v4Committing}
                onClick={() => handleV4KindChange(kind)}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  v4Kind === kind
                    ? "surface-brand-soft border-(--brand-color) text-brand"
                    : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                }`}
              >
                {V4_KIND_LABELS[kind]}
              </button>
            ))}
          </div>

          <p className="text-xs leading-relaxed text-secondary">{V4_KIND_HINTS[v4Kind]}</p>

          <label className="surface-brand-soft block cursor-pointer rounded-2xl border-2 border-dashed border-(--brand-color) p-4 text-center transition-colors hover:bg-(--surface-hover) focus-within:ring-2 focus-within:ring-(--brand-color)">
            <Upload className="mx-auto mb-1.5 h-5 w-5 text-brand" aria-hidden="true" />
            <div className="break-words text-sm font-bold text-(--page-text)">
              {v4File
                ? `已选择：${v4File.name}`
                : `点击选择${V4_KIND_LABELS[v4Kind]}表格 (.xlsx)`}
            </div>
            <div className="mt-1 text-xs text-secondary">
              支持 .xlsx / .xls，单个文件不超过 10MB。
            </div>
            <input
              key={`v4-${v4Kind}-${v4InputKey}`}
              type="file"
              accept=".xlsx,.xls"
              disabled={v4PreviewLoading || v4Committing}
              onChange={(event) => void handleV4FileChange(event)}
              className="sr-only"
            />
          </label>

          {v4PreviewLoading && (
            <p role="status" className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
              正在读取并核对表格，请稍候…
            </p>
          )}

          {v4Preview && (
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge tone="brand" label={`匹配成功 ${v4Preview.matchedCount} 人`} />
                <StatusBadge tone="neutral" label={`共 ${v4Rows.length} 行`} />
                <StatusBadge
                  tone="neutral"
                  label={`跳过空白页 ${v4Preview.skippedBlankSheets} 个`}
                />
                {(v4Preview.sessionDate || v4Preview.inspectionDate) && (
                  <StatusBadge
                    tone="neutral"
                    label={`日期：${v4Preview.sessionDate || v4Preview.inspectionDate}`}
                  />
                )}
                {v4Preview.project && (
                  <StatusBadge tone="neutral" label={`项目：${v4Preview.project}`} />
                )}
              </div>

              {(v4Preview.title || v4Preview.sessionMatchHint) && (
                <div className="surface-subtle space-y-1 rounded-xl border p-3 text-xs text-secondary">
                  {v4Preview.title && (
                    <div className="break-words font-semibold text-(--page-text)">
                      {v4Preview.title}
                    </div>
                  )}
                  {v4Preview.sessionMatchHint && (
                    <div className="break-words text-(--warm-text)">
                      {v4Preview.sessionMatchHint}
                    </div>
                  )}
                </div>
              )}

              {v4UnmatchedNames.length > 0 && (
                <div className="surface-warm-soft space-y-1 rounded-xl border p-3 text-xs" role="status">
                  <div className="font-bold">
                    未匹配到新师档案的姓名（{v4UnmatchedNames.length} 个）
                  </div>
                  <div className="break-words">{v4UnmatchedNames.join("、")}</div>
                  {v4Kind !== "monthly" && (
                    <div>请核对姓名或补充编号后重新上传；存在未匹配姓名时不会写入。</div>
                  )}
                </div>
              )}

              {(v4AmbiguousNames.length > 0 || v4ConflictNames.length > 0) && (
                <div className="surface-danger-soft space-y-1 rounded-xl border p-3 text-xs" role="alert">
                  {v4AmbiguousNames.length > 0 && (
                    <div className="break-words">
                      重名待核对：{v4AmbiguousNames.join("、")}
                    </div>
                  )}
                  {v4ConflictNames.length > 0 && (
                    <div className="break-words">
                      编号与姓名不一致：{v4ConflictNames.join("、")}
                    </div>
                  )}
                </div>
              )}

              {v4Kind === "t1_rehearsal" && v4Preview.sessionReflection && (
                <div className="surface-brand-soft space-y-1 rounded-xl border p-3 text-xs">
                  <div className="font-bold">
                    表级共同学习心得（仅保存在场次，不复制到个人记录）
                  </div>
                  <p className="whitespace-pre-wrap break-words text-secondary">
                    {v4Preview.sessionReflection}
                  </p>
                </div>
              )}

              {v4Warnings.length > 0 && (
                <div className="surface-warm-soft space-y-1 rounded-xl border p-3 text-xs" role="status">
                  <div className="font-bold">提醒（{v4Warnings.length} 条）</div>
                  <ul className="list-disc space-y-1 pl-4 text-secondary">
                    {v4Warnings.map((message, idx) => (
                      <li key={idx} className="break-words">
                        {message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(v4Errors.length > 0 || v4RowErrorItems.length > 0) && (
                <div className="surface-danger-soft space-y-1 rounded-xl border p-3 text-xs" role="alert">
                  <div className="font-bold">需要修正的错误</div>
                  {v4Errors.length > 0 && (
                    <ul className="list-disc space-y-1 pl-4">
                      {v4Errors.slice(0, 20).map((message, idx) => (
                        <li key={idx} className="break-words">
                          {message}
                        </li>
                      ))}
                      {v4Errors.length > 20 && (
                        <li>另有 {v4Errors.length - 20} 条未显示。</li>
                      )}
                    </ul>
                  )}
                  {v4RowErrorItems.length > 0 && (
                    <ul className="space-y-1">
                      {v4RowErrorItems.slice(0, 20).map((item, idx) => (
                        <li key={idx} className="break-words">
                          <strong>{item.label}</strong>：{item.messages.join("；")}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {v4NeedsYear && (
                <div className="surface-warm-soft space-y-2 rounded-xl border p-3 text-xs">
                  <div className="break-words font-bold">
                    表格日期「
                    {v4Preview.dateText || v4Preview.dateRaw || v4Preview.monthDay || "未识别"}
                    」缺少 4 位年份，请确认后再导入
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <label
                        htmlFor="v4-confirmed-year"
                        className="mb-1 block font-semibold text-secondary"
                      >
                        4 位年份
                      </label>
                      <input
                        id="v4-confirmed-year"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={v4ConfirmedYear}
                        disabled={v4Committing}
                        onChange={(event) => setV4ConfirmedYear(event.target.value)}
                        placeholder="例如 2026"
                        className="input-refined w-28 px-3 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      className="btn-secondary text-xs font-semibold"
                      disabled={!v4YearReady || v4PreviewLoading || v4Committing || !v4File}
                      onClick={() => void handleV4YearRefresh()}
                    >
                      按此年份刷新预览
                    </button>
                  </div>
                  {!v4YearReady && (
                    <p className="text-secondary">请填写 4 位年份（如 2026）；未确认前不会写入。</p>
                  )}
                </div>
              )}

              {v4Kind === "t3_inspection" && v4PartialRows.length > 0 && (
                <div className="surface-warm-soft space-y-2 rounded-xl border p-3 text-xs">
                  <div className="font-bold">
                    发现 {v4PartialRows.length} 行仅填写部分分项评分（分项未填齐）
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-secondary">
                    {v4PartialRows.slice(0, 20).map((row) => (
                      <li
                        key={`${row.sheetName}:${row.rowNumber}`}
                        className="break-words"
                      >
                        {row.sheetName}:{row.rowNumber}{" "}
                        {row.matchedTeacherName || row.teacherName || row.name || ""}
                      </li>
                    ))}
                    {v4PartialRows.length > 20 && (
                      <li>另有 {v4PartialRows.length - 20} 行未显示。</li>
                    )}
                  </ul>
                  <div
                    role="group"
                    aria-label="分项未填齐行的处理方式"
                    className="flex flex-wrap gap-2"
                  >
                    <button
                      type="button"
                      aria-pressed={v4PartialDecision === "keep"}
                      disabled={v4Committing}
                      onClick={() => setV4PartialDecision("keep")}
                      className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        v4PartialDecision === "keep"
                          ? "surface-brand-soft border-(--brand-color) text-brand"
                          : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                      }`}
                    >
                      允许保留待补并继续导入
                    </button>
                    <button
                      type="button"
                      aria-pressed={v4PartialDecision === "skip"}
                      disabled={v4Committing}
                      onClick={() => setV4PartialDecision("skip")}
                      className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        v4PartialDecision === "skip"
                          ? "surface-brand-soft border-(--brand-color) text-brand"
                          : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                      }`}
                    >
                      跳过未填齐行（补全后再传）
                    </button>
                  </div>
                  <p className="text-secondary">
                    保留待补后，这些行会标记为分项未填齐，不计入均分对比；选择跳过则本次暂不导入。
                  </p>
                </div>
              )}

              {(v4Kind === "t2_parent_meeting" || v4Kind === "t3_inspection") &&
                v4Rows.length > 0 && (
                  <div className="surface-subtle space-y-2 rounded-xl border p-3">
                    <div className="text-sm font-bold text-(--page-text)">
                      逐行补充结论与潜力标杆（可选）
                    </div>
                    <p className="text-xs text-secondary">
                      按「页签:行号」为每行补选结构化结论或标记潜力标杆；不选择时保持表格原始内容。
                    </p>
                    <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
                      {v4Rows.map((row) => {
                        const key = `${row.sheetName}:${row.rowNumber}`;
                        const override = v4RowOverrides[key] ?? {};
                        return (
                          <li
                            key={key}
                            className="min-w-0 space-y-2 rounded-xl border border-(--border-subtle) bg-(--surface-card) p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                              <span className="min-w-0 break-words font-bold text-(--page-text)">
                                {row.matchedTeacherName || row.teacherName || row.name || "未命名"}
                                {row.judgeName ? ` · 评委 ${row.judgeName}` : ""}
                              </span>
                              <span className="flex flex-wrap items-center gap-1">
                                <StatusBadge tone="neutral" label={key} />
                                <StatusBadge
                                  tone={row.rowStatus === "partial_scored" ? "warm" : "neutral"}
                                  label={displayInspectionRowStatusLabel(row.rowStatus)}
                                />
                              </span>
                            </div>
                            {row.matchError && (
                              <p className="break-words text-xs text-(--warm-text)">
                                {row.matchError}
                              </p>
                            )}
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <SelectField
                                label="课检结论"
                                value={override.conclusion ?? ""}
                                disabled={v4Committing}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  setV4RowOverrides((prev) => ({
                                    ...prev,
                                    [key]: { ...prev[key], conclusion: value },
                                  }));
                                }}
                                className="text-xs font-semibold"
                              >
                                <option value="">不设置</option>
                                {INSPECTION_CONCLUSION_OPTIONS.map((option) => (
                                  <option key={option} value={option}>
                                    {displayInspectionConclusionLabel(option)}
                                  </option>
                                ))}
                              </SelectField>
                              <label className="flex cursor-pointer items-center gap-2 self-end rounded-xl border border-(--border-subtle) bg-(--surface-subtle) px-3 py-2 text-xs font-semibold">
                                <input
                                  type="checkbox"
                                  checked={Boolean(override.isPotentialModel)}
                                  disabled={v4Committing}
                                  onChange={(event) => {
                                    const checked = event.target.checked;
                                    setV4RowOverrides((prev) => ({
                                      ...prev,
                                      [key]: { ...prev[key], isPotentialModel: checked },
                                    }));
                                  }}
                                  className="size-4 accent-(--brand-color)"
                                />
                                <span>潜力标杆</span>
                              </label>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

              {v4BlockingReason && (
                <p
                  role="status"
                  className="surface-warm-soft rounded-xl border p-3 text-xs font-semibold"
                >
                  {v4BlockingReason}
                </p>
              )}

              <button
                type="button"
                onClick={openV4Confirm}
                disabled={Boolean(v4BlockingReason) || v4PreviewLoading || v4Committing}
                className="btn-primary-glow cursor-pointer rounded-xl px-5 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {v4Committing ? "正在导入…" : `确认导入（${v4Rows.length} 行）`}
              </button>
            </div>
          )}
        </>
      )}

      {v4Error && !v4ConfirmOpen && (
        <div
          role="alert"
          className="surface-danger-soft flex items-center gap-2 rounded-xl border p-3 text-sm"
        >
          <AlertCircle aria-hidden className="size-4 shrink-0" /> {v4Error}
        </div>
      )}
      {v4Success && (
        <div
          role="status"
          className="surface-growth-soft flex items-center gap-2 rounded-xl border p-3 text-xs font-bold"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> {v4Success}
        </div>
      )}
    </section>
  );

  const mainPanel = (
    <div className="space-y-4">
      {v4Panel}
      <div className="border-t border-(--border-subtle)" aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-extrabold text-(--page-text)">
          <FileSpreadsheet className="h-5 w-5 text-(--growth-text)" />
          <span>{allowedKinds.length > 1 ? "选择表格类型与模板" : `${IMPORT_LABELS[importType]}模板与上传`}</span>
        </div>
        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="btn-secondary cursor-pointer whitespace-nowrap text-xs font-semibold disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" /> 下载{IMPORT_LABELS[importType]}模板 (.xlsx)
        </button>
      </div>

      {allowedKinds.length > 1 && (
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
          {allowedKinds.map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={importType === kind}
              disabled={importing}
              onClick={() => {
                if (kind === importType) return;
                ++fileReadId.current;
                reviewRequest.current?.abort();
                setImportType(kind);
                setFileName("");
                setSelectedFiles(0);
                setCandidateOrigins([]);
                setPreviewRows([]);
                setParseSummary(null);
                setExamReviewRows([]);
                setImportMsg("");
                setImportErr("");
              }}
              className={`cursor-pointer rounded-xl border p-3 font-bold transition-colors ${
                importType === kind
                  ? "surface-brand-soft border-(--brand-color) text-brand"
                  : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
              }`}
            >
              {IMPORT_LABELS[kind]}
            </button>
          ))}
        </div>
      )}

      {showCohortOptions && (
        <div className="surface-subtle space-y-3 rounded-2xl border border-(--border-subtle) p-4">
          <div className="text-sm font-bold text-(--page-text)">归属期次与历史归档设置</div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SelectField
              label="目标职前批次"
              value={cohortMode}
              disabled={importing}
              onChange={(e) => setCohortMode(e.target.value)}
            >
              <option value="auto">自动识别（优先读取表格列或文件名）</option>
              {cohorts.map((c) => (
                <option key={c.id} value={c.name}>
                  {formatCohortMeta(c).optionLabel}
                </option>
              ))}
              <option value="custom">手动输入新期次名称</option>
            </SelectField>

            <SelectField
              label="默认学科项目（仅无项目列时兜底）"
              value={defaultProject}
              disabled={importing}
              onChange={(e) => setDefaultProject(e.target.value)}
            >
              <option value="">自动识别（按文件名或姓名标签）</option>
              {CORE_PROJECTS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </SelectField>
          </div>

          {cohortMode === "custom" && (
            <div>
              <label
                htmlFor="new-import-cohort"
                className="mb-1 block text-xs font-semibold text-secondary"
              >
                新职前批次名称（不存在时会自动建期）
              </label>
              <input
                id="new-import-cohort"
                type="text"
                disabled={importing}
                value={customCohortName}
                onChange={(e) => setCustomCohortName(e.target.value)}
                placeholder="例如：FY27Q1-九期-科学素养"
                className="input-refined w-full"
              />
            </div>
          )}

          <TactileCheckbox
            checked={historicalArchive}
            onChange={(checked) => setHistoricalArchive(checked)}
            label="按往期已结营期次归档导入"
            description="勾选后，新建期次会标记为已结营，同时允许补录往期评委打分表。"
          />
        </div>
      )}

      <label className="surface-brand-soft block cursor-pointer rounded-2xl border-2 border-dashed border-(--brand-color) p-5 text-center transition-colors hover:bg-(--surface-hover) focus-within:ring-2 focus-within:ring-(--brand-color)">
        <Upload className="mx-auto mb-2 h-6 w-6 text-brand" />
        <div className="text-sm font-bold text-(--page-text)">
          {fileName ? `已选择：${fileName}（读取到 ${previewRows.length} 行）` : "点击选择本地 Excel 文件"}
        </div>
        <div className="mt-1 text-xs leading-relaxed text-secondary sm:text-sm">
          {importType === "churn"
            ? "仅导入历史统计，不关联在职档案或停号。请使用唯一且固定的历史记录编号，缺编号时按姓名、项目和入离职日去重。入职当天算第 1 天，离职日不得晚于今天。"
            : importType === "judge"
              ? "支持多页签竖版和标准平铺表。三项评分各选一项，结果请按原表填写通过、不通过或跨项目转岗推荐。二培或调过期的学员请用标准模板填写期次和当前轮次。"
              : importType === "draw"
                ? "支持抽签助手原表或标准模板。请核对期次与人名；二培或调过期的学员请用标准模板填写当前轮次。已锁定的期次不补写顺位。"
                : importType === "candidates"
                  ? "支持 .xlsx / .xls / .csv，只读取每份文件的首个页签。可多选做只读检查，正式导入仍需逐份选择。"
                  : "支持 .xlsx / .xls / .csv 格式。"}
        </div>
        {importType === "metrics" && (
          <span className="mt-2 block text-xs text-secondary">
            按月填写实际人数和应统计人数，百分比可留空。空白保留旧值，填 0 表示当月没有相应机会。
          </span>
        )}
        <input
          disabled={importing}
          key={importType}
          type="file"
          multiple={importType === "candidates" || importType === "draw" || importType === "judge"}
          accept=".xlsx,.xls,.csv"
          onChange={handleFileChange}
          className="sr-only"
        />
      </label>

      {parseSummary && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <StatusBadge tone="brand" label={`识别格式：${parseSummary.formatLabel}`} />
          {parseSummary.detectedCohort && importType !== "candidates" && (
            <StatusBadge tone="neutral" label={`识别期次：${parseSummary.detectedCohort}`} />
          )}
          {parseSummary.detectedProject && (
            <StatusBadge tone="neutral" label={`识别项目：${parseSummary.detectedProject}`} />
          )}
          {parseSummary.skippedBlankSheets > 0 && (
            <StatusBadge tone="neutral" label={`已自动忽略空白页签 ${parseSummary.skippedBlankSheets} 个`} />
          )}
        </div>
      )}

      {previewRows.length > 0 && (
        <div className="space-y-3">
          {missingResults.length > 0 && (
            <p className="surface-warm-soft rounded-xl p-3 text-xs" role="status">
              有 {missingResults.length} 条评分的结果为空或不明确，本次会跳过预览第 {missingResults.slice(0, 20).join("、")}{missingResults.length > 20 ? " 等" : ""} 条。请核对原表后再导入，系统不会根据评分推算结果。
            </p>
          )}
          <div className="max-h-60 overflow-x-auto rounded-xl border border-(--border-subtle)">
            <table className="w-full text-left text-xs">
              <caption className="p-2 text-left text-secondary">
                预览前 {Math.min(previewRows.length, 5)} 条（共 {previewRows.length} 条）
              </caption>
              <thead className="surface-subtle border-b border-(--border-subtle)">
                <tr>
                  {previewKeys.map((col) => (
                    <th key={col} className="whitespace-nowrap px-2 py-1.5 font-bold text-secondary">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {previewRows.slice(0, 5).map((r, i) => (
                  <tr key={i}>
                    {previewKeys.map((col) => (
                      <td key={col} className="max-w-[160px] truncate px-2 py-1.5 text-secondary">
                        {importType === "judge" && col === "结果"
                          ? importedExamResult(r) || "待核对"
                          : String(r[col] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {importType === "candidates" && (
            <div className="surface-subtle space-y-2 rounded-xl border border-(--border-subtle) p-3">
              <div className="text-sm font-bold">候选人将归属的期次</div>
              <p className="text-xs text-secondary">
                未填写期次的行会使用此处所选期次；自动识别时才参考文件名。表内写明的期次不会被覆盖。
              </p>
              {possibleBatches.length > 0 && (
                <ul aria-label="预计导入归属" className="space-y-1 text-sm">
                  {possibleBatches.map(({ cohortName, count }) => (
                    <li key={cohortName} className="break-words">
                      {cohortName || "待入营，暂不分期"}：{count} 行
                    </li>
                  ))}
                </ul>
              )}
              {blockedBatchRows.length > 0 && (
                <div className="surface-danger-soft space-y-2 rounded-lg border p-3 text-xs">
                  <p role="alert" className="font-bold">
                    {blockedBatchRows.length} 行的期次需要核对，不会导入。
                  </p>
                  <ul aria-label="期次需要核对的候选人行" className="max-h-56 space-y-1 overflow-y-auto">
                    {blockedBatchRows.map(({ index, issue }) => (
                      <li key={index} className="break-words">
                        {formatCandidateOrigin(index)}：{candidateBatchMessages[issue]}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                type="button"
                onClick={handleCandidatePreview}
                disabled={candidateChecking || importing}
                className="btn-secondary text-sm font-semibold"
              >
                {candidateChecking ? "正在检查…" : "只检查候选人，不导入"}
              </button>
              <p className="text-xs text-secondary">
                检查表内编号、批次和你可查看的档案。不会建档、建期、上传附件或修改任何资料。
              </p>
              {candidateReviewError && (
                <div role="alert" className="surface-danger-soft rounded-lg border p-2 text-sm">
                  {candidateReviewError}
                </div>
              )}
              {candidateReview && (
                <div className="space-y-2">
                  <p role="status" className="text-sm font-semibold">
                    已检查 {candidateReview.total} 行，{candidateReview.rows.length} 行需要核对。 未提示异常也不等于身份已确认。
                  </p>
                  {candidateReview.rows.length > 0 && (
                    <ol aria-label="需要核对的候选人行" className="max-h-80 space-y-2 overflow-y-auto pr-1">
                      {candidateReview.rows.map((finding) => (
                        <li
                          key={finding.index}
                          className="min-w-0 rounded-lg border border-(--border-subtle) p-2 text-xs"
                        >
                          <p className="break-all font-semibold">{formatCandidateOrigin(finding.index)}</p>
                          <ul className="mt-1 list-disc space-y-1 pl-4 text-secondary">
                            {finding.issues.map((issue) => (
                              <li key={issue}>{candidatePreviewMessages[issue]}</li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          )}

          {compact && candidateConfirmOpen ? (
            <div className="surface-warm-soft rounded-xl border p-4">{confirmBody}</div>
          ) : (
            <button
              type="button"
              onClick={importType === "candidates" ? () => setCandidateConfirmOpen(true) : handleImport}
              disabled={
                importing ||
                candidateChecking ||
                missingResults.length === previewRows.length ||
                (importType === "candidates" && (selectedFiles !== 1 || !eligibleBatchRows))
              }
              className="btn-primary-glow cursor-pointer rounded-xl px-5 py-2 text-sm font-semibold"
            >
              {importing
                ? "正在导入…"
                : importType === "candidates"
                  ? `核对归属并导入（${eligibleBatchRows} 行）`
                  : missingResults.length === previewRows.length
                    ? "请先核对评委结果"
                    : `确认导入（${previewRows.length - missingResults.length} 条）`}
            </button>
          )}
          {importType === "candidates" && selectedFiles > 1 && (
            <p className="text-xs text-secondary">已选多份表格，仅可一起检查；正式导入请改为单选。</p>
          )}
        </div>
      )}

      {!compact && (
        <ModalPortal
          open={candidateConfirmOpen}
          onClose={() => {
            if (!importInFlight.current) setCandidateConfirmOpen(false);
          }}
        >
          {confirmBody}
        </ModalPortal>
      )}

      {compact && v4ConfirmOpen ? (
        <div className="surface-warm-soft rounded-xl border p-4">{v4ConfirmBody}</div>
      ) : (
        <ModalPortal
          open={v4ConfirmOpen}
          onClose={() => {
            if (!v4CommitInFlight.current) setV4ConfirmOpen(false);
          }}
          maxWidth="max-w-lg"
        >
          {v4ConfirmBody}
        </ModalPortal>
      )}

      {candidateReceipt.length > 0 && (
        <ul className="space-y-1 text-sm" aria-label="本次实际写入的期次">
          {candidateReceipt.map(({ cohortName, count }) => (
            <li key={cohortName} className="break-words">
              {cohortName || "待入营，暂不分期"}：已写入 {count} 行
            </li>
          ))}
        </ul>
      )}
      {candidateRejected.length > 0 && (
        <ul className="space-y-1 text-sm" aria-label="本次未写入的候选人行">
          {candidateRejected.map(({ row, reason }) => (
            <li key={row} className="break-words">
              {formatCandidateOrigin(row - 1)}：{reason}
            </li>
          ))}
        </ul>
      )}
      {importMsg && (
        <div role="status" className="surface-growth-soft flex items-center gap-2 rounded-xl border p-3 text-xs font-bold">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {importMsg}
        </div>
      )}
      {examReviewRows.length > 0 && (
        <div className="surface-subtle space-y-2 rounded-xl border border-(--border-subtle) p-3 text-xs">
          <p className="font-semibold">待核对的记录没有写入。下列序号与预览顺序一致。</p>
          <ul
            aria-label={importType === "metrics" ? "待核对的月报" : "待核对的终试资料"}
            className="max-h-64 space-y-1 overflow-y-auto text-secondary"
          >
            {examReviewRows.map(({ row, reason }) => (
              <li key={row}>
                预览第 {row} 条：{reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {importErr && (
        <div role="alert" className="surface-danger-soft flex items-center gap-2 rounded-xl border p-3 text-sm">
          <AlertCircle aria-hidden className="size-4 shrink-0" /> {importErr}
        </div>
      )}
    </div>
  );

  if (compact) return mainPanel;

  return (
    <div className="space-y-6">
      <BentoCard>{mainPanel}</BentoCard>
      <SmoothDisclosure defaultOpen={false} summary="外部企业系统同步（规划中）" className="card-surface p-5">
        <p className="mt-3 text-sm leading-relaxed text-secondary">
          计划从人事、招聘和教务系统同步候选人与入职信息、测评资料和排课记录。目前请使用上方模板或真实评分表导入。
        </p>
      </SmoothDisclosure>
    </div>
  );
}
