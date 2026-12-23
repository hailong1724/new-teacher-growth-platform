"use client";
import { RecordQuality } from "@/components/RecordQuality";
import { BentoCard, EmptyState, InfoTip, SegmentedTabs, SelectField, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";
import { ProjectBadge } from "@/components/ui/ScopeBadges";
import { CohortPicker } from "@/components/ui/CohortPicker";
import { useProjectScope } from "@/components/ProjectScopeContext";
import { LOSS_STAGES } from "@/lib/domain";
import { filterCohortsByProject } from "@/lib/cohort-picker";
import { displayStageLabel, displayRiskBadgeLabel } from "@/lib/ui-copy";
import { ResearchCenter } from "./ResearchCenter";
import { CohortComparisonPanel } from "./CohortComparisonPanel";
import { HiringPortraitPanel } from "@/components/analytics/HiringPortraitPanel";
import { AiGrowthAssistantPanel } from "@/components/analytics/AiGrowthAssistantPanel";
import type { CohortComparison } from "@/lib/cohort-comparison";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  admissionCounts, computePivotTable, DiscoveredSignal, EvaluatedSavedMetric, GpiDimensionStat,
} from "@/lib/analytics-engine";
import Link from "next/link";
import { RetentionMatrix, type RetentionRows } from "./RetentionMatrix";
import { downloadSheetsAsXlsx, type DownloadSheetSpec } from "@/lib/excel-download";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bookmark,
  Brain,
  Database,
  Download,
  Lightbulb,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AnimatedNumber,
  ModalPortal,
  PageWrapper,
  StaggerGrid,
  StaggerItem,
} from "@/components/ui/MotionPrimitives";
import { useAuth } from "@/components/AuthContext";

// 旧指标名称和统计说明也会单独使用阶段中的结果词。
const legacyOutcome = LOSS_STAGES.find((stage) => stage.startsWith("职前"))?.slice("职前".length);

interface DimensionCatalogItem {
  key: string;
  label: string;
  group: "background" | "gpi" | "preservice" | "mentorship";
  groupLabel: string;
}

interface CohortScopeItem {
  key: "all_onboarded" | "closed_only" | "full_lifecycle";
  label: string;
  shortLabel: string;
  description: string;
}

interface GpiCategoryBreakdown {
  label: string;
  total: number;
  regularized: number;
  probation: number;
  lost: number;
  regRate: number;
  lostRate: number;
}

interface AnalyticsData {
  comparison: CohortComparison;
  retentionByMonth: RetentionRows;
  summary: {
    asOf: string;
    shortChurnSample: number;
    shortChurnPending: number;
    shortChurnUnknown: number;
    shortChurnObserved: number;
    totalTeachers: number;
    onboardedCount: number;
    overallTrueShortRate: number | null;
    totalChurnRecords: number;
    unlinkedChurnRecords: number;
    invalidChurnRecords: number;
    shortChurnTotal: number;
    shortShareWithinChurn: number;
    ungradShortShare: number;
    shortChurnDays: number;
    sampleSizeWarning: boolean;
  };
  dataMaturity: {
    onboardedCount: number;
    closedLoopCount: number;
    recommendedBenchmark: number;
    progressPct: number;
    incompleteTeachers: Array<{
      id: string;
      name: string;
      candidateCode?: string;
      stage: string;
      project: string;
      missing: string[];
    }>;
  };
  dimensionCatalog: DimensionCatalogItem[];
  cohortScopes: CohortScopeItem[];
  pivotResult: ReturnType<typeof computePivotTable>;
  discoveries: {
    scope: "all_onboarded" | "closed_only" | "full_lifecycle";
    baselineNegativeRate: number | null;
    baselineRegRate: number | null;
    riskSignals: DiscoveredSignal[];
    strengthSignals: DiscoveredSignal[];
  };
  showSensitiveGpi: boolean;
  gpiDeepAnalysis: {
    assessedCount: number;
    scoreCoverage: { dimension: string; count: number }[];
    retainedCount: number;
    probationCount: number;
    lostCount: number;
    core: GpiDimensionStat[];
    riskItems: GpiDimensionStat[];
    competencies: GpiDimensionStat[];
    values: GpiDimensionStat[];
    topPredictors: GpiDimensionStat[];
    byRecommendation: GpiCategoryBreakdown[];
    byRiskLevel: GpiCategoryBreakdown[];
  };
  savedMetrics: EvaluatedSavedMetric[];
  admissions: ReturnType<typeof admissionCounts>;
  funnel: Array<{ stage: string; count: number }>;
  projectComparison: Array<{
    project: string;
    total: number;
    admissions: ReturnType<typeof admissionCounts>;
    onboarded: number;
    passRate: number | null;
    regularized: number;
    regRate: number | null;
    shortChurnCount: number;
    avgConversion: number | null;
    avgDaysToRegularize?: number | null;
  }>;
  filters?: {
    cohorts: Array<{
      id: string;
      name: string;
      status: string;
      mode?: string | null;
      startDate?: string | null;
      endDate?: string | null;
      businessLine?: string | null;
      projects?: string[] | null;
    }>;
    availableProjects: string[];
    isProjectScoped: boolean;
    scopedProjects: string[];
  };
  orgBenchmarks?: null | {
    orgTotal: number;
    orgOnboarded: number;
    orgPassRate: number | null;
    orgRegRate: number | null;
    orgShortChurnRate: number | null;
    orgAvgConversion: number | null;
    orgAvgDaysToRegularize: number | null;
  };
  channelPerformance?: Array<{
    channel: string;
    total: number;
    enrolled: number;
    onboarded: number;
    regularized: number;
    shortChurn: number;
    effectiveRegRate: number;
    avgConversion: number | null;
  }>;
  avgDaysToRegularize?: number | null;
  interventionClosure?: {
    alertTotal: number;
    alertResolved: number;
    alertClosureRate: number | null;
    ticketTotal: number | null;
    ticketHandled: number | null;
    ticketResolved: number | null;
    ticketClosureRate: number | null;
  };
  canManageOfficialMetrics?: boolean;
  quarterTrend: Array<{
    quarter: string;
    totalChurn: number;
    shortChurn: number;
    shortRate: number;
  }>;
  windowCounts: Array<{ window: string; count: number }>;
  crossBySchool: Array<{
    schoolTag: string;
    totalChurn: number;
    shortChurn: number;
    ungraduatedTotal: number;
    ungraduatedShort: number;
    shortShareWithinChurn: number;
  }>;
  topReasons: Array<{ reason: string; count: number }>;
  gpiComparison: Array<{ dimension: string; retained: number; churned: number }>;
  mentorSummary: Array<{
    name: string;
    project: string;
    active: number;
    maxCapacity: number;
    regularized: number;
  }>;
  complaintHighlights?: Array<{
    id: string;
    name: string;
    project: string;
    targetCampus: string;
    stage: string;
    period: string;
    teachingComplaints: number|null;
    serviceComplaints: number|null;
    incomplete: number;
    recent3mTotal: number;
    complaintSummary: string;
  }>;
  campusSummary?: Array<{
    campus: string;
    total: number;
    onboarded: number;
    regularized: number;
    shortChurn: number;
    shortChurnRate: number | null;
    sample: number;
  }>;
  unassignedCampusSummary?: {
    campus: string;
    total: number;
    onboarded: number;
    regularized: number;
    shortChurn: number;
    shortChurnRate: number | null;
    sample: number;
  } | null;
  dimensionOptions?: Record<string, string[]>;
  hasFollowupDetails?: boolean;
  dynamicInsights: string[];
}

interface SaveMetricModalPayload {
  name: string;
  dimension1: string;
  dimension2: string;
  targetValue1: string;
  targetValue2: string;
  cohortScope: "all_onboarded" | "closed_only" | "full_lifecycle";
  focusTarget: "churn" | "retention";
  scope: "official" | "personal";
  note: string;
  previewSummary: string;
}

const chartAxis = {
  stroke: "var(--chart-grid)",
  tick: { fontSize: 11, fill: "var(--text-secondary)" },
};
const chartTooltip = {
  contentStyle: {
    backgroundColor: "var(--surface-card)",
    border: "1px solid var(--border-subtle)",
    borderRadius: 12,
    boxShadow: "var(--card-shadow)",
  },
  labelStyle: { color: "var(--page-text)" },
  itemStyle: { color: "var(--text-secondary)" },
  cursor: { fill: "var(--brand-soft)", stroke: "var(--chart-muted)" },
};

const SHORT_WINDOW_NAMES: Record<string, string> = {
  "入职2周内": "≤14天",
  "接替班窗口(15-60天)": "15-60天",
  "试用中后期(61-120天)": "61-120天",
  "转正后(>120天)": ">120天",
};

const GROUP_ORDER: Array<{ key: DimensionCatalogItem["group"]; label: string }> = [
  { key: "gpi", label: "GPI 测评报告" },
  { key: "background", label: "基础背景与招聘" },
  { key: "preservice", label: "职前培训与终试" },
  { key: "mentorship", label: "入职带教与业务转化" },
];

export default function AnalyticsPage() {
  const { user, can, hasRole } = useAuth();
  const [data, setData] = useState<AnalyticsData | null>(null);
  type ViewKey = "overview" | "research" | "explore" | "hiring";
  const viewTabs: ReadonlyArray<{ value: ViewKey; label: string }> = [
    { value: "overview", label: "经营总览" },
    { value: "hiring", label: "人才共性与招人画像" },
  ];
  const [view, setView] = useState<ViewKey>(() => {
    if (typeof window === "undefined") return "overview";
    const param = new URLSearchParams(window.location.search).get("view");
    return param === "research" || param === "explore" || param === "overview" || param === "hiring"
      ? param
      : "overview";
  });
  const selectView = (next: ViewKey) => {
    setView(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("view", next);
      window.history.replaceState({ ...window.history.state }, "", url);
    } catch {
      // 忽略地址栏同步失败，不影响视图切换
    }
  };
  const currentRequest = useRef(0);
  const lastFetchedRef = useRef<{ filterKey: string; hasFollowup: boolean } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const exportingRef = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [dim1, setDim1] = useState("gpi_stress_band");
  const [dim2, setDim2] = useState("");
  const [scope, setScope] = useState<"all_onboarded" | "closed_only" | "full_lifecycle">(
    "all_onboarded"
  );
  const [cohortFilter, setCohortFilter] = useState("全部");
  const {
    selectedProject,
    effectiveProject,
    setSelectedProject,
    canSwitch: canSwitchGlobalProject,
  } = useProjectScope();
  const projectFilter = selectedProject;
  const [missingFilter, setMissingFilter] = useState("全部");

  useEffect(() => {
    if (cohortFilter === "全部" || !data?.filters?.cohorts?.length) return;
    const hit = data.filters.cohorts.find((c) => c.id === cohortFilter);
    if (hit && filterCohortsByProject([hit], projectFilter).length === 0) {
      setCohortFilter("全部");
    }
  }, [projectFilter, cohortFilter, data?.filters?.cohorts]);
  const [showAllIncomplete, setShowAllIncomplete] = useState(false);
  const [showAllCampuses, setShowAllCampuses] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [gpiTab, setGpiTab] = useState<"overview" | "risk" | "competency" | "values">("overview");
  const [saveModal, setSaveModal] = useState<SaveMetricModalPayload | null>(null);
  const [savingMetric, setSavingMetric] = useState(false);
  const [saveError, setSaveError] = useState("");

  // 编辑已保存追踪指标
  const [editMetricTarget, setEditMetricTarget] = useState<EvaluatedSavedMetric | null>(null);
  const [editMetricForm, setEditMetricForm] = useState({
    name: "",
    dimension1: "",
    dimension2: "",
    targetValue1: "",
    targetValue2: "",
    cohortScope: "all_onboarded" as SaveMetricModalPayload["cohortScope"],
    focusTarget: "churn" as SaveMetricModalPayload["focusTarget"],
    scope: "personal" as SaveMetricModalPayload["scope"],
    note: "",
  });
  const [editingMetric, setEditingMetric] = useState(false);
  const [editMetricError, setEditMetricError] = useState("");
  const [removeMetricTarget, setRemoveMetricTarget] = useState<EvaluatedSavedMetric | null>(null);
  const [removingMetric, setRemovingMetric] = useState(false);
  const [metricActionError, setMetricActionError] = useState("");

  const loadAnalytics = useCallback(
    async (
      nextDim1: string,
      nextDim2: string,
      nextScope: string,
      nextCohort: string,
      nextProject: string,
      nextStart: string,
      nextEnd: string,
      force = false
    ) => {
      const filterKey = [nextDim1, nextDim2, nextScope, nextCohort, nextProject, nextStart, nextEnd].join("|");
      const wantFollowup = view === "overview";
      const prev = lastFetchedRef.current;

      // 筛选条件变化时立即递增请求序号，防止旧请求回写覆盖新状态
      const request = ++currentRequest.current;

      // 切往 research / hiring 时若已有同筛选数据，不重复请求
      if (!force && prev && prev.filterKey === filterKey && (view === "research" || view === "hiring")) {
        setRefreshing(false);
        return;
      }
      // 同一筛选下若已具备所需明细（例如刚看过 overview 切去 explore），跳过重复请求
      if (!force && prev && prev.filterKey === filterKey && (!wantFollowup || prev.hasFollowup)) {
        setRefreshing(false);
        return;
      }

      setRefreshing(true);
      setLoadError("");
      try {
        const params = new URLSearchParams({
          details: wantFollowup ? "followup" : "",
          dim1: nextDim1,
          dim2: nextDim2,
          scope: nextScope,
          cohortId: nextCohort,
          project: nextProject,
          startDate: nextStart,
          endDate: nextEnd,
        });
        const res = await fetch(`/api/analytics?${params.toString()}`);
        const json = await res.json();
        if (!res.ok || json.error) throw new Error("analytics");
        if (request === currentRequest.current) {
          lastFetchedRef.current = {
            filterKey,
            hasFollowup: wantFollowup || Boolean(json.hasFollowupDetails),
          };
          setData(json);
          if (!json.showSensitiveGpi && nextDim1.startsWith("gpi_")) setDim1(json.pivotResult.dim1.key);
          if (!json.showSensitiveGpi && nextDim2.startsWith("gpi_")) setDim2("");
        }
      } catch {
        if (request === currentRequest.current) {
          lastFetchedRef.current = null;
          setData(null);
          setLoadError("未能加载当前范围的统计，请检查访问权限或重试。");
        }
      } finally {
        if (request === currentRequest.current) setRefreshing(false);
      }
    },
    [view]
  );

  useEffect(() => {
    loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate);
  }, [dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate, loadAnalytics]);

  if (loadError) {
    return (
      <div role="alert" className="py-12 text-center text-sm text-secondary">
        {loadError}
        <button className="ml-3 font-bold text-brand" onClick={() =>
          loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate, true)
        }>重试</button>
      </div>
    );
  }

  if (!data) {
    return <div className="py-12 text-center text-sm text-muted">加载经营分析数据中...</div>;
  }

  const exitLabel = `${data.summary.shortChurnDays}天内离职`;
  const historicalExitLabel = `历史${exitLabel}记录数（含未满观察期）`;
  const observedExitLabel = `${exitLabel}人数（仅已满观察期）`;
  // 仅转换展示文字，保留筛选、追踪条件和已保存的原始值。
  const displayText = (value: string) =>
    (legacyOutcome ? value.replaceAll(legacyOutcome, "未通过") : value)
      .replace(/短离/g, exitLabel)
      .replaceAll("GPI 心理风险等级", "情绪与适应评估")
      .replaceAll("GPI心理风险等级", "情绪与适应评估");
  const groupLabel = (value: string) => (value || "—").split(" × ").map(part =>
    displayRiskBadgeLabel(/^[高中低]风险$/.test(part) ? `GPI心理风险:${part[0]}` : displayText(part))
  ).join(" × ");
  const renderGroupValue = (dimension: string, value: string) =>
    dimension === "project" ? <ProjectBadge project={value} size="xs" /> : groupLabel(value);
  const metricErrorText = (message: string) => message
    .replace(/主维度/g, "主要条件").replace(/目标分组值/g, "具体选项").replace(/叠加维度/g, "补充条件");

  const handleOpenSaveModal = (payload: Omit<SaveMetricModalPayload, "scope">) => {
    setSaveError("");
    setSaveModal({
      ...payload,
      scope: data.canManageOfficialMetrics ? "official" : "personal",
    });
  };

  const handleConfirmSaveMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveModal) return;
    setSavingMetric(true);
    setSaveError("");
    try {
      const res = await fetch("/api/analytics/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: saveModal.name,
          dimension1: saveModal.dimension1,
          dimension2: saveModal.dimension2,
          targetValue1: saveModal.targetValue1,
          targetValue2: saveModal.targetValue2,
          cohortScope: saveModal.cohortScope,
          focusTarget: saveModal.focusTarget,
          scope: saveModal.scope,
          note: saveModal.note,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSaveError(metricErrorText(json.error || "保存失败"));
        return;
      }
      setSaveModal(null);
      await loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate, true);
    } finally {
      setSavingMetric(false);
    }
  };

  const closeRemoveMetric = () => {
    if (removingMetric) return;
    setRemoveMetricTarget(null);
    setMetricActionError("");
  };

  const handleDeleteMetric = async () => {
    if (!removeMetricTarget || removingMetric) return;
    const { id } = removeMetricTarget;
    setMetricActionError("");
    setRemovingMetric(true);
    try {
      const res = await fetch(`/api/analytics/metrics?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMetricActionError(data.error || "移除追踪指标失败");
        return;
      }
      setRemoveMetricTarget(null);
      await loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate, true);
    } catch {
      setMetricActionError("暂时无法确认移除结果，请刷新页面核对。");
    } finally {
      setRemovingMetric(false);
    }
  };

  const handleOpenEditMetric = (m: EvaluatedSavedMetric) => {
    setEditMetricError("");
    setEditMetricForm({
      name: m.name,
      dimension1: m.dimension1,
      dimension2: m.dimension2,
      targetValue1: m.targetValue1,
      targetValue2: m.targetValue2,
      cohortScope: m.cohortScope,
      focusTarget: m.focusTarget === "retention" ? "retention" : "churn",
      scope: m.scope === "official" ? "official" : "personal",
      note: m.note,
    });
    setEditMetricTarget(m);
  };

  const handleConfirmEditMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMetricTarget) return;
    setEditingMetric(true);
    setEditMetricError("");
    try {
      const res = await fetch("/api/analytics/metrics", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editMetricTarget.id,
          ...editMetricForm,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEditMetricError(metricErrorText(json.error || "更新失败"));
        return;
      }
      setEditMetricTarget(null);
      await loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate, true);
    } finally {
      setEditingMetric(false);
    }
  };

  const showPivot = () => {
    if (view !== "explore") selectView("explore");
    window.requestAnimationFrame(() => {
      document.getElementById("pivot-explorer-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleSwitchPivot = (nextDim1: string, nextDim2 = "") => {
    setDim1(nextDim1);
    setDim2(nextDim2 === nextDim1 ? "" : nextDim2);
    showPivot();
  };

  const buildExportSheets = (): DownloadSheetSpec[] => {
    const sheets: DownloadSheetSpec[] = [];
    const withMeta = (rows: Array<Record<string, unknown>>) =>
      (rows.length ? rows : [{ 说明: "当前条件无可展示数据" }]).map((row) => ({
        ...row,
        统计日: data.summary.asOf,
        筛选项目: projectFilter,
        培训期次: data.filters?.cohorts.find((c) => c.id === cohortFilter)?.name ?? "全部",
        起始日: startDate || "不限",
        截止日: endDate || "不限",
        日期依据: "入职日，未入职用建档日；未关联档案的离职记录缺入职日时用离职日",
        提示: "按当前归属项目筛选。分组对比双方各满5人展示，仅供核对，不代表个人结论。",
      }));
    if (data.retentionByMonth.length) {
      sheets.push({
        name: "入职月份留存",
        rows: withMeta(
          data.retentionByMonth.flatMap((row) =>
            row.windows.map((w) => ({
              入职月份: row.month,
              入职人数: row.total,
              观察天数: w.days,
              可统计人数: w.sample,
              留存人数: w.retained,
              期内离开: w.left,
              观察中: w.pending,
              日期待核对: w.unknown,
              "留存率(%)": w.retention ?? "—",
            }))
          )
        ),
      });
    }
    sheets.push({
      name: "自由组合对比结果",
      rows: withMeta(
        data.pivotResult.rows.map((r) => ({
          主条件: data.pivotResult.dim1.label,
          叠加条件: data.pivotResult.dim2?.label || "无",
          分组名称: groupLabel(r.label),
          统计范围: displayText(data.pivotResult.scopeLabel),
          总人数: r.total,
          试用期中: r.inProbation,
          当前独立阶段: r.regularized,
          离职或未通过人数: r.negativeCount,
          "独立阶段占比(%)": r.regRate,
          "离职或未通过率(%)": r.negativeRate,
          "整体人数(含本组)": data.pivotResult.baseline.total,
          整体离职或未通过人数: data.pivotResult.baseline.negativeCount,
          离职或未通过占比相对整体倍数: r.lift ?? "不比较",
          "体验课平均转化(%)": r.avgConversion,
          分组说明: data.pivotResult.suppressed ? "有分组因人数不足未列出" : "已列出所有分组",
        }))
      ),
    });

    sheets.push({
      name: "重点追踪指标",
      rows: withMeta(
        data.savedMetrics.map((m) => ({
          指标名称: displayText(m.name),
          条件: m.obsoletePoints
            ? "旧积分分组已停用，请重新选择"
            : m.dim2Label
              ? `${m.dim1Label}=${m.targetValue1} 且 ${m.dim2Label}=${m.targetValue2}`
              : `${m.dim1Label}=${m.targetValue1}`,
          统计范围: displayText(m.cohortScopeLabel),
          关注方向: m.focusTarget === "retention" ? "独立阶段占比" : "离职或未通过占比",
          符合条件人数: m.total,
          当前独立阶段: m.regularized,
          离职或未通过: m.negativeCount,
          "独立阶段占比(%)": m.regRate,
          "离职或未通过占比(%)": m.negativeRate,
          "整体人数(含本组)": m.baselineTotal,
          整体关注事件数: m.baselineCount,
          相对整体倍数: m.lift ?? "不比较",
          人数提示: m.obsoletePoints ? "旧条件不再统计" : m.lowSample ? "本组或其余人不足5人，隐藏统计" : "双方各满5人",
          创建人: m.createdBy,
        }))
      ),
    });

    sheets.push({
      name: "当前阶段探索",
      rows: withMeta([
        ...data.discoveries.riskSignals.map((s) => ({
          发现类型: "离职或未通过占比较高",
          所属分类: s.categoryLabel,
          具体条件: groupLabel(s.label),
          符合人数: s.total,
          组内事件数: s.negativeCount,
          "占比(%)": s.rate,
          统计范围: displayText(data.pivotResult.scopeLabel),
          对照人数: s.otherTotal,
          对照事件数: s.otherCount,
          "其他可对比新师占比(%)": s.baselineRate,
          差值百分点: s.gap,
        })),
        ...data.discoveries.strengthSignals.map((s) => ({
          发现类型: "独立阶段占比较高",
          所属分类: s.categoryLabel,
          具体条件: groupLabel(s.label),
          符合人数: s.total,
          组内事件数: s.regularized,
          "占比(%)": s.rate,
          统计范围: displayText(data.pivotResult.scopeLabel),
          对照人数: s.otherTotal,
          对照事件数: s.otherCount,
          "其他可对比新师占比(%)": s.baselineRate,
          差值百分点: s.gap,
        })),
      ]),
    });

    sheets.push({
      name: "GPI报告对比明细",
      rows: withMeta(
        [
          ...data.gpiDeepAnalysis.core,
          ...data.gpiDeepAnalysis.riskItems,
          ...data.gpiDeepAnalysis.competencies,
          ...data.gpiDeepAnalysis.values,
        ].map((g) => ({
          所属模块:
            g.category === "core"
              ? "核心评分"
              : g.category === "risk"
                ? "风险项"
                : g.category === "competency"
                  ? "胜任力"
                  : "价值观",
          测评项: g.dimension,
          独立阶段均分: g.retainedAvg,
          独立阶段人数: g.independentN,
          离职或未通过人数: g.lostN,
          试用期均分: g.probationAvg ?? "—",
          离职或未通过均分: g.lostAvg,
          差值方向: g.category === "risk" ? "离职或未通过减独立阶段" : "独立阶段减离职或未通过",
          两者分差: g.diff,
        }))
      ),
    });

    sheets.push({
      name: "各项目横向对比",
      rows: withMeta(
        data.projectComparison.map((p) => ({
          项目: p.project,
          建档人数: p.total,
          本期本轮累计终审通过: p.admissions.confirmed,
          其中缺录用事件: p.admissions.missingEvent,
          已放弃入职: p.admissions.withdrawn,
          待入职或已入职: p.admissions.pendingOrStarted,
          终审待核验: p.admissions.unverified,
          "累计终审通过占建档(%)": p.passRate ?? "—",
          已入职: p.onboarded,
          当前独立阶段: p.regularized,
          "当前独立占已入职(%)": p.regRate ?? "—",
          "平均转正周期(天)": p.avgDaysToRegularize ?? "-",
          [historicalExitLabel]: p.shortChurnCount,
          "平均体验课转化(%)": p.avgConversion,
        }))
      ),
    });

    if (data.channelPerformance && data.channelPerformance.length > 0) {
      sheets.push({
        name: "招聘渠道当前独立阶段占比",
        rows: withMeta(
          data.channelPerformance.map((c) => ({
            招聘渠道: c.channel,
            建档人数: c.total,
            有本期本轮入营记录: c.enrolled,
            已入职: c.onboarded,
            当前独立阶段: c.regularized,
            "当前独立占建档(%)": c.effectiveRegRate,
            [observedExitLabel]: c.shortChurn,
            "平均体验课转化(%)": c.avgConversion,
          }))
        ),
      });
    }

    sheets.push({
      name: "历史离职人员分布",
      rows: withMeta(
        data.crossBySchool.map((s) => ({
          学校标签: s.schoolTag,
          离职总数: s.totalChurn,
          [`${exitLabel}人数`]: s.shortChurn,
          未毕业离职: s.ungraduatedTotal,
          [`未毕业新师${exitLabel}`]: s.ungraduatedShort,
          [`${exitLabel}占比(%)`]: s.shortShareWithinChurn,
        }))
      ),
    });
    return sheets;
  };

  const handleExportReport = async () => {
    if (!can("export_reports") || refreshing || exportingRef.current) return;
    const request = currentRequest.current;
    exportingRef.current = true;
    setExporting(true);
    setExportError("");
    try {
      const sheets = buildExportSheets();
      const response = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export_analytics",
          targetName: "新师人才洞察与经营分析工作簿",
          detail: `申请导出经营分析报表 ${sheets.length} 个工作表（自由分析范围：${data.pivotResult.scopeLabel}）`,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        setExportError(response.status === 401 || response.status === 403
          ? "目前无法导出报表，请检查登录状态或导出权限。"
          : "暂未能记录此次导出，没有下载报表。请重试。");
        return;
      }
      if (request !== currentRequest.current) {
        setExportError("筛选范围已变更，没有下载旧报表。请按当前范围重新导出。");
        return;
      }
      await downloadSheetsAsXlsx(`新师人才洞察与经营分析_${data.summary.asOf}.xlsx`, sheets);
    } catch {
      setExportError("未能完成报表导出，请重试。");
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  const formattedWindows = data.windowCounts.map((w) => ({
    ...w,
    shortLabel: SHORT_WINDOW_NAMES[w.window] || w.window,
  }));

  const maxReason = Math.max(1, ...data.topReasons.map((r) => r.count));

  const activeGpiRows =
    gpiTab === "risk"
      ? data.gpiDeepAnalysis.riskItems
      : gpiTab === "competency"
        ? data.gpiDeepAnalysis.competencies
        : gpiTab === "values"
          ? data.gpiDeepAnalysis.values
          : data.gpiDeepAnalysis.core;

  const roleOrder =
    user?.role === "director" || user?.role === "principal" || user?.role === "teaching_center_mgr"
      ? {
          execRows: "order-1",
          tracking: "order-2",
          pivot: "order-3",
          gpi: "order-4",
          history: "order-5",
        }
      : user?.role === "mentor_supervisor"
        ? {
            execRows: "order-1",
            pivot: "order-2",
            tracking: "order-3",
            gpi: "order-4",
            history: "order-5",
          }
        : {
            pivot: "order-1",
            tracking: "order-2",
            gpi: "order-3",
            execRows: "order-4",
          history: "order-5",
        };

  const incompleteTeachers = data.dataMaturity.incompleteTeachers;
  const missingCounts: Array<[string, number]> = Array.from(
    incompleteTeachers.reduce((counts, item) => {
      for (const label of item.missing) {
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
      return counts;
    }, new Map<string, number>())
  ).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh"));
  const activeMissingFilter =
    missingFilter === "全部" || missingCounts.some(([label]) => label === missingFilter)
      ? missingFilter
      : "全部";
  const filteredIncomplete =
    activeMissingFilter === "全部"
      ? incompleteTeachers
      : incompleteTeachers.filter((item) => item.missing.includes(activeMissingFilter));
  const visibleIncomplete = showAllIncomplete ? filteredIncomplete : filteredIncomplete.slice(0, 10);

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-96">
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 shrink-0 text-brand" />
            人才分析与经营总览
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-secondary">经营总览看整体留存、项目与离职进展；人才共性与招人画像结合个人背景与 GPI 自动发现招人规律。</p>
        </div>
        {can("export_reports") && (view === "overview" || view === "explore") ? (
          <div className="max-w-sm space-y-1.5">
            <button
              type="button"
              disabled={refreshing || exporting}
              aria-describedby="analytics-export-scope"
              onClick={() => void handleExportReport()}
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" /> {exporting ? "正在准备报表…" : "导出综合分析工作簿 (.xlsx)"}
            </button>
            <p id="analytics-export-scope" className="text-xs text-secondary">含多个分析页，不限于当前页签；各表保留各自的统计范围。</p>
            {exportError && <p role="alert" className="surface-danger-soft rounded-lg p-2 text-xs">{exportError}</p>}
          </div>
        ) : view === "research" ? (
          <StatusBadge tone="neutral" label="本页使用下方独立筛选，导出报表请切回「经营总览」" />
        ) : view === "hiring" ? (
          <StatusBadge tone="neutral" label="本页为人才共性与招人画像，导出综合工作簿请切回「经营总览」" />
        ) : null}
      </div>

      <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs">
        <p id="analytics-scope-hint" className="font-semibold text-(--page-text)">
          当前范围共 <strong className="text-brand tabular-nums">{data.summary.totalTeachers}</strong>{" "}
          份档案，其中已离职{" "}
          <strong className="text-brand tabular-nums">{data.summary.totalChurnRecords}</strong> 人
        </p>
        <span className="text-muted">随项目与时间筛选动态更新</span>
      </div>

      <RecordQuality project={projectFilter} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs ariaLabel="人才分析视图" value={view} onChange={selectView} options={viewTabs} />
        {(view === "explore" || view === "research") && (
          <button
            type="button"
            onClick={() => selectView("overview")}
            className="btn-secondary text-xs font-semibold cursor-pointer"
          >
            ← 返回经营总览
          </button>
        )}
      </div>

      {view !== "research" && (
        <BentoCard className="min-w-0 flex flex-wrap items-end justify-between gap-3 text-xs">
          {view !== "hiring" ? (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <span className="text-secondary mb-1.5 block text-xs font-medium">
                  职前培训批次
                </span>
                <CohortPicker
                  cohorts={data.filters?.cohorts || []}
                  value={cohortFilter}
                  onChange={setCohortFilter}
                  allValue="全部"
                  allLabel="全部职前批次"
                  ariaLabel="按职前培训批次筛选"
                />
              </div>
              <div>
                <label htmlFor="analytics-start" className="text-secondary mb-1.5 block text-xs font-medium">起始日期</label>
                <input id="analytics-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-refined px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="analytics-end" className="text-secondary mb-1.5 block text-xs font-medium">截止日期</label>
                <input id="analytics-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="input-refined px-3 py-1.5 text-xs"
                />
              </div>
              {(cohortFilter !== "全部" || startDate || endDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setCohortFilter("全部");
                    setStartDate("");
                    setEndDate("");
                  }}
                  className="btn-secondary font-semibold py-1.5 text-xs"
                >
                  清除日期与批次筛选
                </button>
              )}
              <InfoTip label="日期与职前批次筛选说明" className="mb-1.5"
                content="当前已跟随左侧栏顶部的业务项目空间；职前培训批次按当前关联的培训记录筛选，留存表按实际入职月份分组。日期按入职日筛选，未入职按建档日。" />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs text-secondary">
              <span>
                选择项目后，可在人才共性与招人画像里按档案编号批次核对终试与留任共性。
              </span>
            </div>
          )}

          {effectiveProject !== "全部" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-secondary">当前视角：</span>
              <ProjectBadge project={effectiveProject} size="xs" />
              {canSwitchGlobalProject && selectedProject !== "全部" && (
                <button
                  type="button"
                  onClick={() => setSelectedProject("全部")}
                  className="text-brand font-bold hover:underline cursor-pointer"
                >
                  切回全部项目对比
                </button>
              )}
            </div>
          )}
        </BentoCard>
      )}

      <AiGrowthAssistantPanel
        project={projectFilter}
        cohortId={cohortFilter}
        cohortName={data.filters?.cohorts.find((c) => c.id === cohortFilter)?.name ?? ""}
        startDate={startDate}
        endDate={endDate}
        scope={scope}
      />

      {view === "hiring" && <HiringPortraitPanel key={projectFilter} projectFilter={projectFilter} />}

      {view === "overview" && <>

      {/* 负责项目与全线平均水平对比 */}
      {data.filters?.isProjectScoped && data.orgBenchmarks && (
        <div className="p-4 rounded-2xl bg-(--brand-soft) border border-(--brand-soft-border) flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-extrabold text-brand">
              负责项目与全线平均水平对比
            </div>
            <div className="text-brand mt-1 flex flex-wrap items-center gap-1.5">
              {data.filters.scopedProjects.map((p) => <ProjectBadge key={p} project={p} size="xs" />)}
              <span>可查看这些项目的明细，并与同期全线平均值对比。</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="px-3 py-1.5 rounded-xl bg-(--surface-card) border border-(--brand-soft-border)">
              <span className="text-muted">全线累计终审通过 / 建档</span>{" "}
              <strong className="text-brand">{data.orgBenchmarks.orgPassRate == null ? "—" : data.orgBenchmarks.orgPassRate + "%"}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-(--surface-card) border border-(--brand-soft-border)">
              <span className="text-muted">全线当前独立 / 已入职</span>{" "}
              <strong className="text-(--growth-text)">{data.orgBenchmarks.orgRegRate == null ? "—" : data.orgBenchmarks.orgRegRate + "%"}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-(--surface-card) border border-(--brand-soft-border)">
              <span className="text-muted">全线{exitLabel}率</span>{" "}
              <strong className="text-(--danger-text)">{data.orgBenchmarks.orgShortChurnRate == null ? "—" : `${data.orgBenchmarks.orgShortChurnRate}%`}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-(--surface-card) border border-(--brand-soft-border)">
              <span className="text-muted">全线平均体验转化</span>{" "}
              <strong className="text-brand">{data.orgBenchmarks.orgAvgConversion == null ? "—" : `${data.orgBenchmarks.orgAvgConversion}%`}</strong>
            </div>
            {data.orgBenchmarks.orgAvgDaysToRegularize !== null && (
              <div className="px-3 py-1.5 rounded-xl bg-(--surface-card) border border-(--brand-soft-border)">
                <span className="text-muted">全线平均转正周期</span>{" "}
                <strong className="text-(--page-text)">
                  {data.orgBenchmarks.orgAvgDaysToRegularize}天
                </strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 数据积累进度 + 待补齐档案提示 */}
      <BentoCard className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-(--page-text)">
            <Database className="w-4 h-4 text-brand" />
            <span>
              完整经历人数：{data.dataMaturity.closedLoopCount} / {data.dataMaturity.recommendedBenchmark} 人（已有转正或离职结果）
            </span>
          </div>
          <span className="text-xs text-muted">
            已入职 {data.dataMaturity.onboardedCount} 人
            {data.showSensitiveGpi && <> · 有 GPI 数据 {data.gpiDeepAnalysis.assessedCount} 人（含职前）</>}
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-(--surface-subtle) overflow-hidden">
          <div
            className="h-full rounded-full bg-linear-to-r from-(--brand-color) to-(--chart-primary-light) transition-all duration-500"
            style={{ width: `${data.dataMaturity.progressPct}%` }}
          />
        </div>
        {incompleteTeachers.length > 0 && (
          <SmoothDisclosure
            className="pt-1"
            summaryClassName="text-xs leading-relaxed"
            summary={
              <span className="line-clamp-2 min-w-0 flex-1 text-left">
                <span className="text-(--warm-text)">待补充关键资料：{incompleteTeachers.length} 人</span>
                {missingCounts.length > 0 && (
                  <span className="font-normal text-secondary">
                    （{missingCounts.slice(0, 4).map(([label, count]) => `缺${label} ${count} 人`).join(" · ")}
                    {missingCounts.length > 4 ? ` 等 ${missingCounts.length} 项` : ""}）
                  </span>
                )}
              </span>
            }
          >
            <div className="space-y-2 pt-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按待补资料筛选">
                {["全部", ...missingCounts.map(([label]) => label)].map((label) => {
                  const active = activeMissingFilter === label;
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setMissingFilter(label);
                        setShowAllIncomplete(false);
                      }}
                      className={`rounded-full border px-2.5 py-1 font-semibold transition-colors ${
                        active
                          ? "border-(--brand-color) bg-(--brand-soft) text-brand"
                          : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                      }`}
                    >
                      {label}
                      <span className="ml-1 font-normal tabular-nums text-muted">
                        {label === "全部"
                          ? incompleteTeachers.length
                          : missingCounts.find(([itemLabel]) => itemLabel === label)?.[1] ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th>姓名 / 编号</th>
                      <th>项目</th>
                      <th>当前阶段</th>
                      <th>待补项</th>
                      <th className="w-24 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleIncomplete.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 text-center text-muted">
                          这项资料都已补齐。
                        </td>
                      </tr>
                    ) : visibleIncomplete.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className="font-semibold text-(--page-text)">{item.name}</div>
                          {item.candidateCode && (
                            <div className="text-xs text-muted">{item.candidateCode}</div>
                          )}
                        </td>
                        <td>
                          <ProjectBadge project={item.project} size="xs" />
                        </td>
                        <td className="whitespace-nowrap">{displayStageLabel(item.stage, "staff")}</td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {item.missing.map((label) => (
                              <span
                                key={`${item.id}-${label}`}
                                className="rounded-md border border-(--warm-border) bg-(--warm-soft) px-1.5 py-0.5 text-xs text-(--warm-text)"
                              >
                                {label}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="text-right">
                          <Link
                            href={`/teachers/${item.id}`}
                            className="font-semibold text-brand hover:underline whitespace-nowrap"
                          >
                            去补录 →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {filteredIncomplete.length > 10 && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllIncomplete((value) => !value)}
                    className="rounded-full px-3 py-1 text-xs font-semibold text-secondary transition-colors hover:text-brand"
                  >
                    {showAllIncomplete ? "仅看前 10 条" : `查看全部 ${filteredIncomplete.length} 人`}
                  </button>
                </div>
              )}
            </div>
          </SmoothDisclosure>
        )}
      </BentoCard>

      {/* 实时经营结论 */}
      <BentoCard tone="brand">
        <div className="flex items-start gap-3">
          <Lightbulb className="w-5 h-5 text-brand shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-sm">关键数据解读</span>
              {data.summary.sampleSizeWarning && (
                <StatusBadge tone="warm" label={`已有 ${data.dataMaturity.closedLoopCount} 人转正或离职，分组差异仅供参考`} />
              )}
            </div>
            <ul className="text-xs text-secondary space-y-1 list-disc list-inside leading-relaxed">
              {!data.dynamicInsights.length && <li className="list-none"><EmptyState compact illustration="compass" title="暂无可解读的经营数据" /></li>}
              {data.dynamicInsights.map((line, idx) => (
                <li key={idx}>{displayText(line)}</li>
              ))}
            </ul>
          </div>
        </div>
      </BentoCard>

      {/* KPI Row */}
      <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <BentoCard tone="brand" className="h-full tabular-nums">
            <div className="text-xs font-semibold text-muted">累计已入职新师</div>
            <div className="text-3xl font-extrabold text-(--page-text) mt-1.5">
              <AnimatedNumber value={data.summary.onboardedCount} suffix=" 人" />
            </div>
          </BentoCard>
        </StaggerItem>
        <StaggerItem>
          <BentoCard className="h-full tabular-nums">
            <div className="text-secondary flex items-center gap-1 text-xs font-semibold">
              {exitLabel}率
              <InfoTip label="离职率统计说明" content={<>期内离开 {data.summary.shortChurnObserved} / 参考人数 {data.summary.shortChurnSample} 人 · 观察中 {data.summary.shortChurnPending} 人 · 日期待核对 {data.summary.shortChurnUnknown} 人</>} />
            </div>
            <div className="text-3xl font-extrabold text-(--danger-text) mt-1.5">
              {data.summary.overallTrueShortRate == null ? "—" : (
                <AnimatedNumber value={data.summary.overallTrueShortRate} decimals={1} suffix="%" />
              )}
            </div>
          </BentoCard>
        </StaggerItem>
        <StaggerItem>
          <BentoCard className="h-full tabular-nums">
            {data.showSensitiveGpi ? (
              <>
                <div className="text-xs font-semibold text-muted">有 GPI 数据（含职前）</div>
                <div className="text-3xl font-extrabold text-brand mt-1.5">
                  <AnimatedNumber value={data.gpiDeepAnalysis.assessedCount} suffix=" 人" />
                </div>
              </>
            ) : (
              <>
                <div className="text-xs font-semibold text-muted">当前独立阶段人数</div>
                <div className="text-3xl font-extrabold text-(--growth-text) mt-1.5">
                  <AnimatedNumber value={data.funnel.find((f) => f.stage === "当前独立阶段")?.count ?? 0} suffix=" 人" />
                </div>
              </>
            )}
          </BentoCard>
        </StaggerItem>
        <StaggerItem>
          <BentoCard className="h-full tabular-nums">
            <div className="text-secondary flex items-center gap-1 text-xs font-semibold">
              历史离职记录
              <InfoTip label="历史离职记录统计说明" content={<>其中 {data.summary.unlinkedChurnRecords} 条未关联档案，仅计入历史分析。另有 {data.summary.invalidChurnRecords} 条日期异常，未计入。</>} />
            </div>
            <div className="text-3xl font-extrabold text-(--page-text) mt-1.5">
              <AnimatedNumber value={data.summary.totalChurnRecords} suffix=" 条" />
            </div>
          </BentoCard>
        </StaggerItem>
      </StaggerGrid>

      <RetentionMatrix rows={data.retentionByMonth} asOf={data.summary.asOf} />

      {/* 一线高频关注问题卡（直接响应教培主管与导师最常问的 3 件事） */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <BentoCard className="min-w-0 space-y-2.5 border-(--danger-border)">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-(--page-text)">近期教学 / 服务客诉追踪</h3>
            {(!data.hasFollowupDetails && refreshing) ? (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-(--surface-subtle) text-secondary font-semibold">
                加载中…
              </span>
            ) : (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-(--danger-soft) text-(--danger-text) font-bold">
                {(data.complaintHighlights || []).length} 人有客诉记录
              </span>
            )}
          </div>
          {!data.hasFollowupDetails && refreshing ? (
            <div className="py-6 text-center text-xs text-muted">正在加载客诉追踪明细…</div>
          ) : (data.complaintHighlights || []).length === 0 ? (
            <EmptyState compact illustration="compass" title="近 3 个自然月暂无已上报的客诉记录" />
          ) : (
            <div className="space-y-2 max-h-40 overflow-y-auto text-xs">
              {(data.complaintHighlights || []).map((c) => (
                <Link
                  key={c.id}
                  href={`/teachers/${c.id}?tab=probation`}
                  className="block p-2.5 rounded-xl bg-(--danger-soft) border border-(--danger-border) hover:bg-(--danger-soft) transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-(--page-text)">
                    <span>
                      {c.name} <ProjectBadge project={c.project} size="xs" />
                    </span>
                    <span className="text-(--danger-text)">近3月已报 {c.recent3mTotal} 次</span>
                  </div>
                  <div className="text-[11px] text-secondary mt-0.5">
                    近3月已报教学{c.teachingComplaints??"—"} / 服务{c.serviceComplaints??"—"} · 最近有客诉 {c.period} · {c.incomplete} 个月待核对
                    {c.complaintSummary ? ` · ${c.complaintSummary}` : ""}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </BentoCard>

        <BentoCard className="min-w-0 space-y-2.5">
          {(() => {
            const activeCampuses = (data.campusSummary || []).filter((cs) => cs.campus !== "未设校区");
            const unassignedCampus =
              data.unassignedCampusSummary ??
              (data.campusSummary || []).find((cs) => cs.campus === "未设校区") ??
              null;
            const visibleCampuses = showAllCampuses ? activeCampuses : activeCampuses.slice(0, 6);
            return (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-(--page-text)">各校区留存与离职情况</h3>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-(--surface-subtle) text-secondary font-bold shrink-0">
                    {activeCampuses.length} 个活跃校区
                  </span>
                </div>
                {activeCampuses.length === 0 && !unassignedCampus ? (
                  <EmptyState compact illustration="compass" title="暂无分校区统计数据" />
                ) : (
                  <div className="space-y-1.5 text-xs">
                    <div className={`space-y-1.5 ${showAllCampuses ? "max-h-72 overflow-y-auto pr-1" : "max-h-56 overflow-y-auto pr-1"}`}>
                      {visibleCampuses.map((cs) => (
                        <div
                          key={cs.campus}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-(--surface-subtle) border border-(--border-subtle)"
                        >
                          <span className="font-semibold text-(--page-text) truncate max-w-[110px]" title={cs.campus}>
                            {cs.campus}
                          </span>
                          <span className="text-[11px] text-muted whitespace-nowrap">
                            入职 {cs.onboarded} · 当前独立 {cs.regularized}
                          </span>
                          <span
                            className={`font-bold text-[11px] whitespace-nowrap ${
                              cs.shortChurnRate == null ? "text-muted" : cs.shortChurnRate >= 25 ? "text-(--danger-text)" : "text-(--growth-text)"
                            }`}
                          >
                            {exitLabel}率 {cs.shortChurnRate == null ? "—" : `${cs.shortChurnRate}% (${cs.shortChurn}/${cs.sample})`}
                          </span>
                        </div>
                      ))}
                    </div>
                    {activeCampuses.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setShowAllCampuses((v) => !v)}
                        className="w-full py-1 text-center text-[11px] font-semibold text-brand hover:underline cursor-pointer"
                      >
                        {showAllCampuses ? "收起至前 6 个校区" : `展开查看全部 ${activeCampuses.length} 个活跃校区`}
                      </button>
                    )}
                    {unassignedCampus && (
                      <div className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-dashed border-(--border-subtle) px-2 py-1.5 text-[11px] text-secondary">
                        <span className="font-semibold">未设校区（不计入活跃校区）</span>
                        <span className="tabular-nums">
                          入职 {unassignedCampus.onboarded} · 当前独立 {unassignedCampus.regularized}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </>
            );
          })()}
        </BentoCard>

        <BentoCard className="min-w-0 space-y-2.5 border-(--warm-border)">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h3 className="text-sm font-bold text-(--page-text)">预警与保密求助跟进完成率</h3>
            <Link href="/mentors" className="text-[11px] text-brand font-bold hover:underline">
              去协同工作台 →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-(--warm-soft) border border-(--warm-border)">
              <div className="text-[11px] text-(--warm-text)">预警解除率</div>
              <div className="text-lg font-extrabold text-(--warm-text) mt-0.5">
                {data.interventionClosure?.alertClosureRate == null ? "暂无预警" : `${data.interventionClosure.alertClosureRate}%`}
              </div>
              <div className="text-[10px] text-(--warm-text)">
                {data.interventionClosure?.alertResolved ?? 0} / {data.interventionClosure?.alertTotal ?? 0} 条已跟进
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-(--surface-subtle) border border-(--border-subtle)">
              <div className="text-[11px] text-secondary">保密求助回复后结案率</div>
              <div className="text-lg font-extrabold text-(--page-text) mt-0.5">
                {data.interventionClosure?.ticketClosureRate != null
                  ? `${data.interventionClosure.ticketClosureRate}%`
                  : data.interventionClosure?.ticketTotal === 0 ? "暂无求助" : "已保护"}
              </div>
              <div className="text-[10px] text-muted">
                {data.interventionClosure?.ticketTotal != null
                  ? `共 ${data.interventionClosure.ticketTotal} 条，已跟进 ${data.interventionClosure.ticketHandled} 条，已回复并结案 ${data.interventionClosure.ticketResolved} 条`
                  : "仅授权处理人可见"}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1 text-muted">
            <span>可在新师档案中查看重点关注名单</span>
            <Link href="/teachers" className="text-brand font-semibold hover:underline">
              档案库 →
            </Link>
          </div>
        </BentoCard>
      </div>
      </>}

      {view === "research" && <>
        <BentoCard tone="brand" className="space-y-2 text-sm leading-relaxed">
          <StatusBadge label="专题探索使用下方独立筛选条件" />
          <p>选择想了解的结果和入职时间，再按专业、岗位或入职月份分组对比；已跟随左侧全局业务项目空间。</p>
          <p className="text-xs text-secondary">建议等有完整经历的新师达到 50 人后，再比较不同批次。人数较少时，结果仅供参考，不能据此判断个人表现或离职原因。</p>
        </BentoCard>
        <ResearchCenter key={user?.id} defaultOpen={true} />
      </>}

      {view === "explore" && <>
      <CohortComparisonPanel data={data.comparison} />
      {/* 按角色重排核心分析区块 */}
      <div className="flex flex-col gap-6">
      {/* 自由组合对比 */}
      <BentoCard id="pivot-explorer-section" className={`space-y-4 ${roleOrder.pivot}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-(--page-text) flex items-center gap-2 text-base">
              <SlidersHorizontal className="w-4 h-4 text-brand" />
              自由组合对比
              {refreshing && (
                <RefreshCw className="w-3.5 h-3.5 text-brand animate-spin ml-1" />
              )}
              <InfoTip label="当前阶段分布统计说明" content="按档案当前阶段计数，包含常规离职。查看不同天数的留存情况，请前往经营总览。" />
            </h2>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-full bg-(--growth-soft) text-(--growth-text) border border-(--growth-border) font-semibold">
            {displayText(data.pivotResult.scopeLabel)}
          </span>
        </div>

        {/* 维度与统计范围选择器 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-(--surface-subtle) border border-(--border-subtle)">
          <div className="lg:col-span-3">
            <SelectField label="按什么分组"
              value={dim1}
              onChange={(e) => setDim1(e.target.value)}
              className="text-xs font-semibold"
            >
              {GROUP_ORDER.map((g) => (
                <optgroup key={g.key} label={g.label}>
                  {data.dimensionCatalog
                    .filter((d) => d.group === g.key)
                    .map((d) => (
                      <option key={d.key} value={d.key}>
                        {displayText(d.label)}
                      </option>
                    ))}
                </optgroup>
              ))}
            </SelectField>
          </div>

          <div className="lg:col-span-3">
            <SelectField label="补充条件（可选）"
              value={dim2}
              onChange={(e) => setDim2(e.target.value)}
              className="text-xs font-semibold"
            >
              <option value="">只按主要条件对比</option>
              {GROUP_ORDER.map((g) => (
                <optgroup key={g.key} label={g.label}>
                  {data.dimensionCatalog
                    .filter((d) => d.group === g.key && d.key !== dim1)
                    .map((d) => (
                      <option key={d.key} value={d.key}>
                        {displayText(d.label)}
                      </option>
                    ))}
                </optgroup>
              ))}
            </SelectField>
          </div>

          {[dim1,dim2].some(k=>k.startsWith("preservice_")) &&
            <p className="text-xs text-secondary lg:col-span-12">积分可能包含方案预填值，不能当作实际观察。分数线与终试资格分开显示，免门槛和特批不等同于积分达线。报名或计分依据不全的显示待核验。</p>}
          <div className="lg:col-span-6">
            <label className="block text-[11px] font-bold text-muted mb-1">
              统计范围
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {data.cohortScopes.map((sc) => {
                const active = scope === sc.key;
                return (
                  <button
                    key={sc.key}
                    type="button"
                    onClick={() => setScope(sc.key)}
                    aria-pressed={active}
                    title={displayText(sc.description)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer truncate ${
                      active
                        ? "bg-(--brand-color) text-white border-(--brand-color) shadow-sm"
                        : "bg-(--surface-card) text-secondary border-(--border-subtle) hover:border-(--brand-color)"
                    }`}
                  >
                    {displayText(sc.shortLabel)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 整体平均水平对比条 */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-3.5 py-2.5 rounded-xl bg-(--brand-soft) border border-(--brand-soft-border) text-brand">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              当前范围：<strong>{data.pivotResult.baseline.total == null ? "人数不足或无记录" : data.pivotResult.baseline.total + " 人"}</strong>
            </span>
            <span>
              独立阶段占比
              <strong className="text-(--growth-text) ml-1">
                {data.pivotResult.baseline.total ? data.pivotResult.baseline.regRate+"%" : "—"}
              </strong>
              {data.pivotResult.baseline.total != null && <>（{data.pivotResult.baseline.regularized} 人）</>}
            </span>
            <span>
              离职或未通过占比
              <strong className="text-(--danger-text) ml-1">
                {data.pivotResult.baseline.total ? data.pivotResult.baseline.negativeRate+"%" : "—"}
              </strong>
              {data.pivotResult.baseline.total != null && <>（{data.pivotResult.baseline.negativeCount} 人）</>}
            </span>
          </div>
          <InfoTip label="当前统计范围说明" content={displayText(data.pivotResult.scopeDescription)} />
        </div>
        <p className="text-xs text-secondary">
          分组与其余人各满 5 人才展示。倍数按本组与整体（含本组）的实际人数计算，整体无对应事件时不比较。
          {data.pivotResult.suppressed && "已隐藏人数不足的分组。"}
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-(--border-subtle) bg-(--surface-subtle) text-muted font-bold">
                <th className="py-2.5 px-3">
                  {data.pivotResult.dim2
                    ? `${displayText(data.pivotResult.dim1.label)} × ${displayText(data.pivotResult.dim2.label)}`
                    : displayText(data.pivotResult.dim1.label)}
                </th>
                <th className="py-2.5 px-3">总人数</th>
                {scope !== "closed_only" && <th className="py-2.5 px-3">试用期中</th>}
                <th className="py-2.5 px-3">独立阶段</th>
                <th className="py-2.5 px-3">
                  离职或未通过
                </th>
                <th className="py-2.5 px-3">独立阶段占比</th>
                <th className="py-2.5 px-3">
                  离职或未通过占比
                </th>
                <th className="py-2.5 px-3">离职或未通过占比 / 整体占比</th>
                <th className="py-2.5 px-3">体验课平均转化</th>
                <th className="py-2.5 px-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-(--border-subtle)">
              {data.pivotResult.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={scope !== "closed_only" ? 10 : 9}
                    className="py-8 text-center text-muted"
                  >
                    <EmptyState compact illustration="compass" title="暂无两侧人数均满足要求的分组" />
                  </td>
                </tr>
              ) : (
                data.pivotResult.rows.map((row) => (
                  <tr key={row.label} className="hover:bg-(--surface-hover)">
                    <td className="py-2.5 px-3 font-bold text-(--page-text)">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {renderGroupValue(data.pivotResult.dim1.key, row.key1)}
                        {data.pivotResult.dim2 && <>× {renderGroupValue(data.pivotResult.dim2.key, row.key2)}</>}
                        {row.lowSample && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-(--surface-subtle) text-muted font-normal">
                            人数较少
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{row.total} 人</td>
                    {scope !== "closed_only" && (
                      <td className="py-2.5 px-3 text-brand">{row.inProbation}</td>
                    )}
                    <td className="py-2.5 px-3 text-(--growth-text) font-bold">{row.regularized}</td>
                    <td className="py-2.5 px-3 text-(--danger-text) font-bold">
                      {row.negativeCount}
                      {scope === "full_lifecycle" && row.eliminated > 0 && (
                        <span className="text-[10px] text-muted font-normal ml-1">
                          （含职前未通过 {row.eliminated} 人）
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-(--growth-text) font-bold">{row.regRate}%</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          row.negativeRate > (data.pivotResult.baseline.negativeRate ?? 0)
                            ? "bg-(--danger-soft) text-(--danger-text)"
                            : "bg-(--surface-subtle) text-secondary"
                        }`}
                      >
                        {row.negativeRate}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold">
                      {row.lift != null ? (
                        <span
                          className={
                            row.lift >= 1.5
                              ? "text-(--danger-text) font-bold"
                              : "text-secondary"
                          }
                        >
                          {row.lift}倍
                        </span>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-secondary">
                      {row.avgConversion != null ? `${row.avgConversion}%` : "-"}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenSaveModal({
                            name: data.pivotResult.dim2
                              ? `${data.pivotResult.dim1.label}:${row.key1} × ${data.pivotResult.dim2.label}:${row.key2}`
                              : `${data.pivotResult.dim1.label}：${row.key1}`,
                            dimension1: data.pivotResult.dim1.key,
                            dimension2: data.pivotResult.dim2?.key || "",
                            targetValue1: row.key1,
                            targetValue2: row.key2,
                            cohortScope: data.pivotResult.scope,
                            focusTarget:
                              row.negativeRate > (data.pivotResult.baseline.negativeRate ?? 0)
                                ? "churn"
                                : "retention",
                            note: "",
                            previewSummary: `共 ${row.total} 人 · 独立阶段占比 ${row.regRate}% · 离职或未通过占比 ${row.negativeRate}%`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-(--brand-soft-border) text-brand hover:bg-(--brand-soft) font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> 追踪
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </BentoCard>

      {/* 我关注的重点追踪指标 + 当前阶段探索 */}
      <div className={`space-y-4 ${roleOrder.tracking}`}>
        <BentoCard className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-(--page-text) flex items-center gap-2 text-base">
                <Bookmark className="w-4 h-4 text-brand" />
                我关注的重点追踪指标
              </h2>
              <p className="text-xs text-muted mt-0.5">
                追踪与整体（含本组）比较；下方阶段探索与其他资料齐全的人比较。个案请在授权档案中核对。
              </p>
            </div>
            <span className="text-xs text-muted font-semibold">
              共 {data.savedMetrics.length} 项追踪指标
            </span>
          </div>

          {data.savedMetrics.length === 0 ? (
            <EmptyState compact illustration="compass" title="还没有收藏追踪指标"
              description="在「自由组合对比」卡片点击「+ 追踪」即可固定到这里" />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.savedMetrics.map((m) => {
                const isChurnFocus = m.focusTarget !== "retention";
                const mainRate = isChurnFocus ? m.negativeRate : m.regRate;
                const baseRate = isChurnFocus ? m.baselineNegativeRate : m.baselineRegRate;
                return (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-(--border-subtle) bg-(--surface-card) p-4 flex flex-col justify-between gap-3 shadow-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-(--page-text) text-sm leading-snug">
                          {displayText(m.name)}
                        </div>
                        {((m.scope === "official" && data.canManageOfficialMetrics) ||
                          (m.scope !== "official" &&
                            (m.ownerId === user?.id || hasRole("director", "teaching_center_mgr", "sys_admin")))) && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenEditMetric(m)}
                              title="编辑该追踪指标"
                              className="text-muted hover:text-(--brand-text) p-1 rounded-lg hover:bg-(--brand-soft) transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRemoveMetricTarget(m)}
                              title="移除该追踪指标"
                              className="text-muted hover:text-(--danger-text) p-1 rounded-lg hover:bg-(--danger-soft) transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            m.scope === "official"
                              ? "bg-(--brand-soft) text-brand border border-(--brand-soft-border)"
                              : "bg-(--surface-subtle) text-secondary border border-(--border-subtle)"
                          }`}
                        >
                          {m.scope === "official" ? "团队共享" : "个人收藏"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            isChurnFocus
                              ? "bg-(--danger-soft) text-(--danger-text) border border-(--danger-border)"
                              : "bg-(--growth-soft) text-(--growth-text) border border-(--growth-border)"
                          }`}
                        >
                          {isChurnFocus ? "离职或未通过占比" : "独立阶段占比"}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-(--surface-subtle) text-secondary">
                          {displayText(m.cohortScopeLabel)}
                        </span>
                        {m.lowSample && !m.obsoletePoints && (
                          <span className="px-2 py-0.5 rounded-full bg-(--warm-soft) text-(--warm-text)">
                            本组或其余人不足 5 人，隐藏统计
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted">
                        {m.obsoletePoints ? "旧积分分组已停用，请按本期标准重新选择条件。" : <>条件：{displayText(m.dim1Label)} = <strong className="text-secondary">{renderGroupValue(m.dimension1, m.targetValue1)}</strong>
                        {m.dim2Label && m.targetValue2 && (
                          <>
                            {" "}
                            且 {displayText(m.dim2Label)} ={" "}
                            <strong className="text-secondary">{renderGroupValue(m.dimension2, m.targetValue2)}</strong>
                          </>
                        )}</>}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-(--border-subtle) space-y-2">
                      {!m.lowSample && (
                        <div className="space-y-1 text-xs tabular-nums">
                          <p>本组 {isChurnFocus ? m.negativeCount : m.regularized}/{m.total} 人 · <strong>{mainRate}%</strong></p>
                          <p className="text-secondary">整体（含本组）{m.baselineCount}/{m.baselineTotal} 人 · {baseRate}%
                            {m.lift == null ? " · 不比较倍数" : " · 本组是整体的 " + m.lift + " 倍"}</p>
                        </div>
                      )}
                      {!m.lowSample && m.note && (
                        <div className="text-[11px] text-muted bg-(--surface-subtle) rounded-lg px-2.5 py-1.5">
                          备注：{displayText(m.note)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </BentoCard>

        <div className="flex items-center gap-1 text-sm font-bold">
          阶段分组对比 <InfoTip label="阶段分组对比统计说明" content="比较本组和其他资料齐全的新师。两组各满 5 人才展示，差异较大的排在前面。每个人的在岗时间可能不同，不能据此预测离职或判断个人表现。" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <BentoCard className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-(--page-text) flex items-center gap-2 text-sm">
                <Sparkles className="w-4 h-4 text-(--danger-text)" />
                阶段对比 · 离职或未通过占比较高
              </h3>
              <span className="text-[11px] text-muted">
                整体 {data.pivotResult.baseline.total ? data.discoveries.baselineNegativeRate+"%" : "—"}
              </span>
            </div>
            {data.discoveries.riskSignals.length === 0 ? (
              <EmptyState compact illustration="compass" title="暂无符合人数要求且占比高于对照组的分组" />
            ) : (
              <div className="space-y-2.5">
                {data.discoveries.riskSignals.map((sig) => (
                  <div
                    key={sig.id}
                    className="p-3 rounded-xl border border-(--danger-border) bg-(--danger-soft) flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-(--surface-card) border border-(--danger-border) text-(--danger-text) text-[10px] font-semibold">
                          {sig.categoryLabel}
                        </span>
                        <span className="inline-flex flex-wrap items-center gap-1 font-bold text-(--page-text)">
                          {renderGroupValue(sig.dimension1, sig.targetValue1)}
                          {sig.dimension2 && <>× {renderGroupValue(sig.dimension2, sig.targetValue2)}</>}
                        </span>
                      </div>
                      <div className="text-secondary">
                        符合条件 <strong>{sig.total}</strong> 人，离职或未通过{" "}
                        <strong className="text-(--danger-text)">{sig.negativeCount}</strong> 人（
                        <strong className="text-(--danger-text)">{sig.rate}%</strong>，对照 {sig.otherCount}/{sig.otherTotal} 人 · {sig.baselineRate}%，相差 {sig.gap} 个百分点）
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSwitchPivot(sig.dimension1, sig.dimension2)}
                        className="px-2 py-1 rounded-lg bg-(--surface-card) border border-(--border-subtle) hover:border-(--brand-color) text-secondary font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        展开对比 <ArrowUpRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenSaveModal({
                            name: `${sig.label}（离职或未通过占比）`,
                            dimension1: sig.dimension1,
                            dimension2: sig.dimension2,
                            targetValue1: sig.targetValue1,
                            targetValue2: sig.targetValue2,
                            cohortScope: data.discoveries.scope,
                            focusTarget: "churn",
                            note: "",
                            previewSummary: `共 ${sig.total} 人 · 离职或未通过占比 ${sig.rate}% (其他可对比新师 ${sig.baselineRate}%)`,
                          })
                        }
                        className="px-2 py-1 rounded-lg btn-primary-glow font-semibold cursor-pointer"
                      >
                        固定追踪
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>

          <BentoCard className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-(--page-text) flex items-center gap-2 text-sm">
                <TrendingUp className="w-4 h-4 text-(--growth-text)" />
                阶段对比 · 独立阶段占比较高
              </h3>
              <span className="text-[11px] text-muted">
                整体 {data.pivotResult.baseline.total ? data.discoveries.baselineRegRate+"%" : "—"}
              </span>
            </div>
            {data.discoveries.strengthSignals.length === 0 ? (
              <EmptyState compact illustration="compass" title="暂无符合人数要求且占比高于对照组的分组" />
            ) : (
              <div className="space-y-2.5">
                {data.discoveries.strengthSignals.map((sig) => (
                  <div
                    key={sig.id}
                    className="p-3 rounded-xl border border-(--growth-border) bg-(--growth-soft) flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-(--surface-card) border border-(--growth-border) text-(--growth-text) text-[10px] font-semibold">
                          {sig.categoryLabel}
                        </span>
                        <span className="inline-flex flex-wrap items-center gap-1 font-bold text-(--page-text)">
                          {renderGroupValue(sig.dimension1, sig.targetValue1)}
                          {sig.dimension2 && <>× {renderGroupValue(sig.dimension2, sig.targetValue2)}</>}
                        </span>
                      </div>
                      <div className="text-secondary">
                        符合条件 <strong>{sig.total}</strong> 人，当前独立阶段{" "}
                        <strong className="text-(--growth-text)">{sig.regularized}</strong> 人（占比{" "}
                        <strong className="text-(--growth-text)">{sig.rate}%</strong>，对照 {sig.otherCount}/{sig.otherTotal} 人 · {sig.baselineRate}%，相差 {sig.gap} 个百分点）
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSwitchPivot(sig.dimension1, sig.dimension2)}
                        className="px-2 py-1 rounded-lg bg-(--surface-card) border border-(--border-subtle) hover:border-(--brand-color) text-secondary font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        展开对比 <ArrowUpRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenSaveModal({
                            name: `${sig.label}（独立阶段占比）`,
                            dimension1: sig.dimension1,
                            dimension2: sig.dimension2,
                            targetValue1: sig.targetValue1,
                            targetValue2: sig.targetValue2,
                            cohortScope: data.discoveries.scope,
                            focusTarget: "retention",
                            note: "",
                            previewSummary: `共 ${sig.total} 人 · 独立阶段占比 ${sig.rate}% (其他可对比新师 ${sig.baselineRate}%)`,
                          })
                        }
                        className="px-2 py-1 rounded-lg btn-primary-glow font-semibold cursor-pointer"
                      >
                        固定追踪
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>
        </div>
      </div>

      {/* 新师测评报告与表现对比 */}
      <BentoCard className={`space-y-5 ${roleOrder.gpi}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-(--page-text) flex items-center gap-2 text-base">
              <Brain className="w-4 h-4 text-brand" />
              新师测评报告与表现对比
              <InfoTip label="GPI 对比统计说明" content="按当前阶段分组，离职或未通过包含职前未通过。每项两组各有至少 5 份有效评分才比较，试用期不足 5 份不显示均分。分差只反映本次对比的情况。历史导入的核心评分可能含默认值，需核对原始报告。" />
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-(--brand-soft) text-brand border border-(--brand-soft-border) font-semibold">
              已统计：{data.gpiDeepAnalysis.assessedCount} 份
            </span>
            <span className="px-2.5 py-1 rounded-full bg-(--growth-soft) text-(--growth-text) font-semibold">
              独立阶段 {data.gpiDeepAnalysis.retainedCount}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-(--danger-soft) text-(--danger-text) font-semibold">
              离职或未通过 {data.gpiDeepAnalysis.lostCount}
            </span>
          </div>
        </div>

        {data.showSensitiveGpi && (
          <p className="text-xs text-secondary">有 GPI 数据的 {data.gpiDeepAnalysis.assessedCount} 人中，各项有分数的人数：
            {data.gpiDeepAnalysis.scoreCoverage.map(c => c.dimension + " " + c.count).join(" · ")}。旧记录可能含默认值，需核对原报告。
          </p>
        )}
        {!data.showSensitiveGpi ? <p className="text-sm text-muted">当前账号无测评对比权限。</p> :
          !activeGpiRows.length ? <EmptyState compact illustration="compass" title="符合条件的人数较少，暂时无法对比评分。" /> : null}
        {data.showSensitiveGpi && data.gpiDeepAnalysis.topPredictors.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs p-3 rounded-xl bg-(--surface-subtle) border border-(--border-subtle)">
            <span className="font-bold text-secondary">目前差距最明显的 GPI 指标：</span>
            {data.gpiDeepAnalysis.topPredictors.map((tp) => (
              <button
                key={`${tp.category}-${tp.dimension}`}
                type="button"
                onClick={() =>
                  setGpiTab(
                    tp.category === "risk"
                      ? "risk"
                      : tp.category === "competency"
                        ? "competency"
                        : tp.category === "values"
                          ? "values"
                          : "overview"
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-(--surface-card) border border-(--border-subtle) hover:border-(--brand-color) text-(--page-text) font-semibold transition-colors cursor-pointer"
              >
                {tp.dimension}
                <span
                  className={`ml-1.5 font-bold ${
                    tp.category === "risk" ? "text-(--danger-text)" : "text-brand"
                  }`}
                >
                  差 {tp.absDiff} 分
                </span>
              </button>
            ))}
          </div>
        )}

        {/* 4 Tabs：无测评权限时不展示空子页签 */}
        {data.showSensitiveGpi && (
        <div className="flex flex-wrap gap-2 border-b border-(--border-subtle) pb-3">
          {[
            { key: "overview", label: "总览与推荐/风险分层" },
            { key: "risk", label: `风险项明细 (${data.gpiDeepAnalysis.riskItems.length} 项)` },
            {
              key: "competency",
              label: `胜任力明细 (${data.gpiDeepAnalysis.competencies.length} 项)`,
            },
            { key: "values", label: `价值观明细 (${data.gpiDeepAnalysis.values.length} 项)` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={gpiTab === t.key}
              onClick={() => setGpiTab(t.key as typeof gpiTab)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                gpiTab === t.key
                  ? "bg-(--brand-color) text-white border-(--brand-color)"
                  : "bg-(--surface-card) text-secondary border-(--border-subtle) hover:border-(--border-strong)"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        )}

        {activeGpiRows.length > 0 && (gpiTab === "overview" ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-secondary">按 GPI 推荐等级看阶段分布</h3>
                  <button
                    type="button"
                    onClick={() => handleSwitchPivot("gpi_recommendation")}
                    className="text-[11px] text-brand hover:underline cursor-pointer"
                  >
                    展开对比
                  </button>
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-(--border-subtle) bg-(--surface-subtle) text-muted">
                      <th className="py-2 px-2.5">推荐等级</th>
                      <th className="py-2 px-2.5">总人数</th>
                      <th className="py-2 px-2.5">独立阶段</th>
                      <th className="py-2 px-2.5">试用期</th>
                      <th className="py-2 px-2.5">离职或未通过</th>
                      <th className="py-2 px-2.5">离职或未通过占比</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {data.gpiDeepAnalysis.byRecommendation.map((r) => (
                      <tr key={r.label}>
                        <td className="py-2 px-2.5 font-bold text-(--page-text)">{r.label}</td>
                        <td className="py-2 px-2.5">{r.total}</td>
                        <td className="py-2 px-2.5 text-(--growth-text) font-semibold">
                          {r.regularized}
                        </td>
                        <td className="py-2 px-2.5 text-brand">{r.probation}</td>
                        <td className="py-2 px-2.5 text-(--danger-text) font-semibold">{r.lost}</td>
                        <td className="py-2 px-2.5 font-bold">{r.lostRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-secondary">按测评中的适应情况看阶段分布</h3>
                  <button
                    type="button"
                    onClick={() => handleSwitchPivot("gpi_risk_level")}
                    className="text-[11px] text-brand hover:underline cursor-pointer"
                  >
                    展开对比
                  </button>
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-(--border-subtle) bg-(--surface-subtle) text-muted">
                      <th className="py-2 px-2.5">适应情况</th>
                      <th className="py-2 px-2.5">总人数</th>
                      <th className="py-2 px-2.5">独立阶段</th>
                      <th className="py-2 px-2.5">试用期</th>
                      <th className="py-2 px-2.5">离职或未通过</th>
                      <th className="py-2 px-2.5">离职或未通过占比</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {data.gpiDeepAnalysis.byRiskLevel.map((r) => (
                      <tr key={r.label}>
                        <td className="py-2 px-2.5 font-bold text-(--page-text)"><StatusBadge tone="neutral" label={displayRiskBadgeLabel(`GPI心理风险:${r.label}`)} /></td>
                        <td className="py-2 px-2.5">{r.total}</td>
                        <td className="py-2 px-2.5 text-(--growth-text) font-semibold">
                          {r.regularized}
                        </td>
                        <td className="py-2 px-2.5 text-brand">{r.probation}</td>
                        <td className="py-2 px-2.5 text-(--danger-text) font-semibold">{r.lost}</td>
                        <td className="py-2 px-2.5 font-bold">{r.lostRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-secondary mb-3">
                核心评分均分对比：独立阶段与离职或未通过
              </h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.gpiDeepAnalysis.core}
                    margin={{ bottom: 8, left: -16, right: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="dimension" {...chartAxis} />
                    <YAxis domain={[0, 10]} {...chartAxis} />
                    <Tooltip {...chartTooltip} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="retainedAvg"
                      name="独立阶段均分"
                      fill="var(--chart-primary)"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="probationAvg"
                      name="试用期均分"
                      fill="var(--chart-tertiary)"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="lostAvg"
                      name="离职或未通过均分"
                      fill="var(--chart-secondary)"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-bold text-secondary mb-3">
                {gpiTab === "risk"
                  ? "风险项均分对比（分数越高风险倾向越强）"
                  : gpiTab === "competency"
                    ? "胜任力均分对比（独立阶段与离职或未通过）"
                    : "价值观均分对比（独立阶段与离职或未通过）"}
              </h3>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeGpiRows.slice(0, 10)}
                    layout="vertical"
                    margin={{ left: 16, right: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                    <XAxis type="number" domain={[0, 10]} {...chartAxis} />
                    <YAxis
                      type="category"
                      dataKey="dimension"
                      width={86}
                      {...chartAxis}
                    />
                    <Tooltip {...chartTooltip} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="retainedAvg"
                      name="独立阶段均分"
                      fill="var(--chart-primary)"
                      radius={[0, 4, 4, 0]}
                      barSize={10}
                    />
                    <Bar
                      dataKey="lostAvg"
                      name="离职或未通过均分"
                      fill="var(--chart-secondary)"
                      radius={[0, 4, 4, 0]}
                      barSize={10}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="overflow-x-auto max-h-88 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-(--surface-subtle)">
                  <tr className="border-b border-(--border-subtle) text-muted font-bold">
                    <th className="py-2 px-2.5">测评项</th>
                    <th className="py-2 px-2.5">独立阶段均分</th>
                    <th className="py-2 px-2.5">试用期均分</th>
                    <th className="py-2 px-2.5">离职或未通过均分</th>
                    <th className="py-2 px-2.5">两者分差</th>
                    <th className="py-2 px-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--border-subtle)">
                  {activeGpiRows.map((row) => (
                    <tr key={row.dimension} className="hover:bg-(--surface-hover)">
                      <td className="py-2 px-2.5 font-bold text-(--page-text)">{row.dimension}</td>
                      <td className="py-2 px-2.5 text-(--growth-text) font-semibold">
                        {row.retainedAvg}（{row.independentN}人）
                      </td>
                      <td className="py-2 px-2.5 text-brand">{row.probationAvg ?? "—"}</td>
                      <td className="py-2 px-2.5 text-(--danger-text) font-semibold">{row.lostAvg}（{row.lostN}人）</td>
                      <td className="py-2 px-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            row.diff > 0
                              ? gpiTab === "risk"
                                ? "bg-(--danger-soft) text-(--danger-text)"
                                : "bg-(--growth-soft) text-(--growth-text)"
                              : "bg-(--surface-subtle) text-secondary"
                          }`}
                        >
                          {row.diff > 0 ? `+${row.diff}` : row.diff}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        {row.pivotDimKey ? (
                          <button
                            type="button"
                            onClick={() => handleSwitchPivot(row.pivotDimKey!)}
                            className="text-brand hover:underline font-semibold cursor-pointer whitespace-nowrap"
                          >
                            展开对比
                          </button>
                        ) : (
                          <span className="text-muted">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </BentoCard>
      </div>
      </>}

      {view === "overview" && <>
      <div className="flex flex-col gap-6">
      {/* Executive Row 1 + Row 2 */}
      <div className={`space-y-6 ${roleOrder.execRows}`}>
      {/* Executive Row 1: Funnel + Quarter Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <BentoCard>
          <h2 className="font-bold text-(--page-text) mb-2">录用记录与当前阶段
            <InfoTip label="录用统计说明" content="累计终审通过按本期本轮能核对的通过记录，每人只算一次，含后来放弃的人。已入职含入职后离职。各项可重叠，不要加总。日期按入职日，未入职按建档日，不是终审日。" />
          </h2>
          <p className="text-xs text-secondary">累计终审通过 {data.admissions.confirmed} 人 · 已放弃入职 {data.admissions.withdrawn} 人 · 终审待核验 {data.admissions.unverified} 人
            {data.admissions.missingEvent > 0 && <>。通过记录中有 {data.admissions.missingEvent} 人缺对应录用事件。</>}
          </p>
          {data.funnel.length ? <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart layout="vertical" data={data.funnel.map(item => ({ ...item, stage: displayStageLabel(item.stage, "staff") }))} margin={{ left: 0, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                <XAxis type="number" allowDecimals={false} {...chartAxis} />
                <YAxis type="category" width={102} dataKey="stage" interval={0} {...chartAxis} />
                <Tooltip {...chartTooltip} />
                <Bar dataKey="count" name="人数" fill="var(--chart-primary)" radius={[0, 6, 6, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div> : <EmptyState illustration="compass" title="暂无阶段人数数据" />}
        </BentoCard>

        <BentoCard>
          <h2 className="font-bold text-(--page-text) mb-4 flex items-center gap-1.5">
            各财季离职人数与{exitLabel}占比
            <InfoTip
              label="财季趋势统计说明"
              content={`左轴为该财季全部有效离职人数（整数）；右轴为「${exitLabel}人数 ÷ 该财季全部离职人数」的占比（0–100%），分母不是在岗人数。单季离职人数较少时，占比波动较大，仅供参考。`}
            />
          </h2>
          {data.quarterTrend.length ? <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.quarterTrend} margin={{ left: -8, right: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="quarter" {...chartAxis} />
                <YAxis yAxisId="count" allowDecimals={false} {...chartAxis} />
                <YAxis
                  yAxisId="rate"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  {...chartAxis}
                />
                <Tooltip {...chartTooltip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  yAxisId="count"
                  type="monotone"
                  dataKey="totalChurn"
                  name="总离职人数"
                  stroke="var(--chart-primary)"
                  strokeWidth={2}
                />
                <Line
                  yAxisId="rate"
                  type="monotone"
                  dataKey="shortRate"
                  name={`${exitLabel}占比(%)`}
                  stroke="var(--chart-secondary)"
                  strokeWidth={2.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div> : <EmptyState illustration="compass" title="暂无财季趋势数据" />}
        </BentoCard>
      </div>

      {/* Executive Row 2: Cross-Project Comparison + Mentor Team Load */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <BentoCard className="min-w-0 lg:col-span-2 overflow-x-auto">
          <h2 className="font-bold text-(--page-text) mb-4">按当前归属项目对比</h2>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-(--border-subtle) bg-(--surface-subtle) text-muted font-bold">
                <th className="py-2.5 px-3">项目</th>
                <th className="py-2.5 px-3">建档人数</th>
                <th className="py-2.5 px-3">累计终审通过 / 建档</th>
                <th className="py-2.5 px-3">当前独立 / 已入职</th>
                <th className="py-2.5 px-3">当前独立人员转正周期</th>
                <th className="py-2.5 px-3">{historicalExitLabel}</th>
                <th className="py-2.5 px-3">平均体验课转化</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-(--border-subtle)">
              {!data.projectComparison.length && <tr><td colSpan={7}><EmptyState compact illustration="compass" title="暂无项目对比数据" /></td></tr>}
              {data.projectComparison.map((p) => (
                <tr key={p.project}>
                  <td className="py-2.5 px-3"><ProjectBadge project={p.project} size="sm" /></td>
                  <td className="py-2.5 px-3">{p.total}</td>
                  <td className="py-2.5 px-3 font-semibold text-brand">
                    {p.admissions.confirmed}/{p.total} · {p.passRate == null ? "—" : p.passRate + "%"}
                    {p.admissions.unverified > 0 && <div className="text-muted">另有 {p.admissions.unverified} 人待核验</div>}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-(--growth-text)">
                    {p.regularized}/{p.onboarded} · {p.regRate == null ? "—" : p.regRate + "%"}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-secondary">
                    {p.avgDaysToRegularize !== null && p.avgDaysToRegularize !== undefined
                      ? `${p.avgDaysToRegularize}天`
                      : "-"}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-(--danger-text)">{p.shortChurnCount}</td>
                  <td className="py-2.5 px-3 font-bold">
                    {p.avgConversion != null ? `${p.avgConversion}%` : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </BentoCard>

        <BentoCard className="min-w-0 space-y-3">
          <h2 className="font-bold text-(--page-text)">导师团队带教概况</h2>
          <div className="space-y-2.5 text-xs">
            {!data.mentorSummary.length && <EmptyState compact illustration="compass" title="暂无导师带教数据" />}
            {data.mentorSummary.map((m) => (
              <div key={m.name} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-semibold text-(--page-text)">
                    {m.name} <ProjectBadge project={m.project} size="xs" />
                  </span>
                  <span className="text-muted">
                    在带 {m.active}/{m.maxCapacity} · 当前独立 {m.regularized}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-(--surface-subtle) overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      m.active >= m.maxCapacity ? "bg-(--danger-color)" : "bg-(--brand-color)"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round((m.active / m.maxCapacity) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      </div>

      {/* 招聘渠道与转正周期 */}
      <BentoCard className="min-w-0 space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-(--page-text)">
            各招聘渠道入职与当前阶段
          </h2>
          <span className="text-[11px] text-muted">
            按建档人数计算当前独立阶段占比，项目表按已入职人数计算，不能直接对比。
          </span>
        </div>
        <table className="w-full min-w-[720px] text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-(--border-subtle) bg-(--surface-subtle) text-muted font-bold">
              <th className="py-2.5 px-3">招聘渠道</th>
              <th className="py-2.5 px-3">建档</th>
              <th className="py-2.5 px-3">本轮有入营记录</th>
              <th className="py-2.5 px-3">已入职</th>
              <th className="py-2.5 px-3">当前独立</th>
              <th className="py-2.5 px-3">当前独立 / 建档</th>
              <th className="py-2.5 px-3">{observedExitLabel}</th>
              <th className="py-2.5 px-3">平均转化率</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-(--border-subtle)">
            {!(data.channelPerformance || []).length && <tr><td colSpan={8}><EmptyState compact illustration="compass" title="暂无招聘渠道数据" /></td></tr>}
            {(data.channelPerformance || []).map((c) => (
              <tr key={c.channel}>
                <td className="py-2.5 px-3 font-bold text-(--page-text)">{c.channel}</td>
                <td className="py-2.5 px-3">{c.total}</td>
                <td className="py-2.5 px-3">{c.enrolled}</td>
                <td className="py-2.5 px-3">{c.onboarded}</td>
                <td className="py-2.5 px-3 font-semibold text-(--growth-text)">{c.regularized}</td>
                <td className="py-2.5 px-3 font-extrabold text-brand">
                  {c.effectiveRegRate}%
                </td>
                <td className="py-2.5 px-3 font-semibold text-(--danger-text)">{c.shortChurn}</td>
                <td className="py-2.5 px-3">
                  {c.avgConversion != null ? `${c.avgConversion}%` : "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-secondary">
          当前独立阶段人员从入职到获批转正平均用时 <strong className="text-brand">{data.avgDaysToRegularize == null ? "暂无数据" : `${data.avgDaysToRegularize} 天`}</strong>
          {data.orgBenchmarks?.orgAvgDaysToRegularize != null && `（全线平均 ${data.orgBenchmarks.orgAvgDaysToRegularize} 天）`}
        </p>
      </BentoCard>
      </div>

      {/* 历史离职分析与原因排行 */}
      <div className={`grid grid-cols-1 lg:grid-cols-3 gap-6 ${roleOrder.history}`}>
        <BentoCard>
          <h2 className="font-bold text-(--page-text) mb-4">历史离职在职时长分布</h2>
          {formattedWindows.length ? <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={formattedWindows} margin={{ bottom: 8, left: -16, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="shortLabel" interval={0} {...chartAxis} />
                <YAxis allowDecimals={false} {...chartAxis} />
                <Tooltip {...chartTooltip} />
                <Bar dataKey="count" name="离职人数" fill="var(--chart-primary)" radius={[8, 8, 0, 0]} barSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div> : <EmptyState illustration="compass" title="暂无在职时长数据" />}
        </BentoCard>

        <BentoCard className="min-w-0 overflow-x-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-(--page-text) flex items-center gap-1.5 text-sm">
              <AlertTriangle className="w-4 h-4 text-(--warm-text)" />
              历史离职人员分布
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-(--warm-soft) text-(--warm-text) border border-(--warm-border) font-semibold">
              仅统计已离职人员
            </span>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-(--border-subtle) bg-(--surface-subtle) text-muted font-bold">
                <th className="py-2 px-2">学校标签</th>
                <th className="py-2 px-2">离职</th>
                <th className="py-2 px-2">{exitLabel}</th>
                <th className="py-2 px-2">占比</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-(--border-subtle)">
              {!data.crossBySchool.length && <tr><td colSpan={4}><EmptyState compact illustration="compass" title="暂无学校标签数据" /></td></tr>}
              {data.crossBySchool.map((row) => (
                <tr key={row.schoolTag}>
                  <td className="py-2 px-2 font-bold text-(--page-text)">{row.schoolTag}</td>
                  <td className="py-2 px-2">{row.totalChurn}</td>
                  <td className="py-2 px-2 font-bold text-(--danger-text)">{row.shortChurn}</td>
                  <td className="py-2 px-2 font-bold">{row.shortShareWithinChurn}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </BentoCard>

        <BentoCard>
          <h2 className="font-bold text-(--page-text) mb-4">离职原因排行</h2>
          <div className="space-y-3">
            {!data.topReasons.length && <EmptyState compact illustration="compass" title="暂无离职原因数据" />}
            {data.topReasons.map((r, idx) => (
              <div key={r.reason} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-secondary">
                    0{idx + 1} {displayText(r.reason)}
                  </span>
                  <span className="font-bold text-(--page-text)">{r.count} 人</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-(--surface-subtle) overflow-hidden">
                  <div
                    className="h-full rounded-full bg-(--brand-color)"
                    style={{ width: `${Math.round((r.count / maxReason) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      </div>
      </div>
      </>}

      <ModalPortal open={Boolean(removeMetricTarget)} onClose={closeRemoveMetric} maxWidth="max-w-md">
        {removeMetricTarget && (
          <div role="alertdialog" aria-modal="true" aria-labelledby="remove-metric-title" className="space-y-4">
            <h2 id="remove-metric-title" className="text-lg font-bold wrap-anywhere">
              确认移除追踪指标「{displayText(removeMetricTarget.name)}」吗？
            </h2>
            <p className="text-sm text-secondary">移除后需要重新固定才能继续追踪。</p>
            {metricActionError && <p role="alert" className="surface-danger-soft rounded-xl p-3 text-sm">{metricActionError}</p>}
            <div className="flex justify-end gap-2 text-sm">
              <button type="button" autoFocus className="btn-secondary" disabled={removingMetric} onClick={closeRemoveMetric}>取消</button>
              <button type="button" disabled={removingMetric} onClick={handleDeleteMetric}
                className="surface-danger-soft cursor-pointer rounded-xl border px-4 py-2 font-semibold disabled:opacity-50">
                {removingMetric ? "移除中…" : "确认移除"}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* 固定追踪指标弹窗 */}
      <ModalPortal open={Boolean(saveModal)} onClose={() => setSaveModal(null)} maxWidth="max-w-lg">
        {saveModal && (
          <form onSubmit={handleConfirmSaveMetric} className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text)">保存为重点追踪指标</h2>
            <div className="p-3 rounded-xl bg-(--brand-soft) border border-(--brand-soft-border) text-xs text-brand">
              {saveModal.previewSummary}。保存后，追踪结果与整体（含本组）比较。
            </div>
            {saveError && (
              <div className="p-2.5 rounded-xl bg-(--danger-soft) text-(--danger-text) text-xs font-semibold">
                {saveError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-secondary mb-1">指标名称 *</label>
                <input
                  required
                  value={saveModal.name}
                  onChange={(e) => setSaveModal({ ...saveModal, name: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-sm font-bold"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <SelectField label="关注方向"
                    value={saveModal.focusTarget}
                    onChange={(e) =>
                      setSaveModal({
                        ...saveModal,
                        focusTarget: e.target.value as "churn" | "retention",
                      })
                    }
                    className="text-xs font-semibold"
                  >
                    <option value="churn">离职或未通过占比</option>
                    <option value="retention">独立阶段占比</option>
                  </SelectField>
                </div>
                <div>
                  <SelectField label="指标可见范围"
                    value={saveModal.scope}
                    disabled={!data.canManageOfficialMetrics}
                    onChange={(e) =>
                      setSaveModal({
                        ...saveModal,
                        scope: e.target.value as "official" | "personal",
                      })
                    }
                    className="text-xs font-semibold disabled:bg-(--surface-subtle)"
                  >
                    {data.canManageOfficialMetrics && (
                      <option value="official">团队共享</option>
                    )}
                    <option value="personal">个人收藏（仅本人可见）</option>
                  </SelectField>
                </div>
                <div>
                  <SelectField label="统计范围"
                    value={saveModal.cohortScope}
                    onChange={(e) =>
                      setSaveModal({
                        ...saveModal,
                        cohortScope: e.target.value as SaveMetricModalPayload["cohortScope"],
                      })
                    }
                    className="text-xs font-semibold"
                  >
                    {data.cohortScopes.map((s) => (
                      <option key={s.key} value={s.key}>
                        {displayText(s.shortLabel)}
                      </option>
                    ))}
                  </SelectField>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">业务观察备注</label>
                <textarea
                  rows={2}
                  value={saveModal.note}
                  onChange={(e) => setSaveModal({ ...saveModal, note: e.target.value })}
                  placeholder="例如：这类新师入职前 4 周，请导师每周了解一次适应情况。"
                  className="input-refined w-full px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSaveModal(null)}
                className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingMetric}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingMetric ? "保存中..." : "确认固定到看板"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* 编辑追踪指标弹窗 */}
      <ModalPortal
        open={Boolean(editMetricTarget)}
        onClose={() => setEditMetricTarget(null)}
        maxWidth="max-w-lg"
      >
        {editMetricTarget && (() => {
          const opts1Raw = data.dimensionOptions?.[editMetricForm.dimension1] ?? [];
          const opts1 =
            editMetricForm.targetValue1 && !opts1Raw.includes(editMetricForm.targetValue1)
              ? [editMetricForm.targetValue1, ...opts1Raw]
              : opts1Raw;
          const opts2Raw = editMetricForm.dimension2
            ? data.dimensionOptions?.[editMetricForm.dimension2] ?? []
            : [];
          const opts2 =
            editMetricForm.targetValue2 && !opts2Raw.includes(editMetricForm.targetValue2)
              ? [editMetricForm.targetValue2, ...opts2Raw]
              : opts2Raw;
          return (
          <form onSubmit={handleConfirmEditMetric} className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text)">编辑追踪指标</h2>
            <div className="p-3 rounded-xl bg-(--brand-soft) border border-(--brand-soft-border) text-xs text-brand">
              {displayText(editMetricTarget.dim1Label)} = {groupLabel(editMetricTarget.targetValue1)}
              {editMetricTarget.dim2Label && editMetricTarget.targetValue2
                ? ` 且 ${displayText(editMetricTarget.dim2Label)} = ${groupLabel(editMetricTarget.targetValue2)}`
                : ""}
              （当前：{displayText(editMetricTarget.cohortScopeLabel)} · 创建人 {editMetricTarget.createdBy}）
            </div>
            {editMetricError && (
              <div role="alert" className="p-2.5 rounded-xl surface-danger-soft border text-xs font-semibold">
                {editMetricError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-secondary mb-1">指标名称 *</label>
                <input
                  required
                  value={editMetricForm.name}
                  onChange={(e) => setEditMetricForm({ ...editMetricForm, name: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-sm font-bold"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <SelectField label="主要条件 *"
                    required
                    value={editMetricForm.dimension1}
                    onChange={(e) => {
                      const nextDim1 = e.target.value;
                      const nextChoices = data.dimensionOptions?.[nextDim1] ?? [];
                      setEditMetricForm({
                        ...editMetricForm,
                        dimension1: nextDim1,
                        targetValue1: nextChoices[0] ?? "",
                        dimension2: editMetricForm.dimension2 === nextDim1 ? "" : editMetricForm.dimension2,
                        targetValue2: editMetricForm.dimension2 === nextDim1 ? "" : editMetricForm.targetValue2,
                      });
                    }}
                    className="text-xs font-semibold"
                  >
                    {data.dimensionCatalog.map((d) => (
                      <option key={d.key} value={d.key}>
                        {displayText(d.label)}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <div>
                  {opts1.length > 0 ? (
                    <SelectField
                      label="具体选项 *"
                      required
                      value={editMetricForm.targetValue1}
                      onChange={(e) =>
                        setEditMetricForm({ ...editMetricForm, targetValue1: e.target.value })
                      }
                      className="text-xs font-semibold"
                    >
                      <option value="">请选择具体选项</option>
                      {opts1.map((val) => (
                        <option key={val} value={val}>
                          {groupLabel(val)}
                        </option>
                      ))}
                    </SelectField>
                  ) : (
                    <>
                      <label className="block font-semibold text-secondary mb-1">具体选项（只读）</label>
                      <input
                        readOnly
                        value={groupLabel(editMetricForm.targetValue1)}
                        className="input-refined w-full px-3 py-2 bg-(--surface-subtle) text-secondary"
                      />
                    </>
                  )}
                </div>
                <div>
                  <SelectField label="补充条件（可选）"
                    value={editMetricForm.dimension2}
                    onChange={(e) => {
                      const nextDim2 = e.target.value;
                      const nextChoices = nextDim2 ? data.dimensionOptions?.[nextDim2] ?? [] : [];
                      setEditMetricForm({
                        ...editMetricForm,
                        dimension2: nextDim2,
                        targetValue2: nextDim2 ? (nextChoices[0] ?? "") : "",
                      });
                    }}
                    className="text-xs font-semibold"
                  >
                    <option value="">只用主要条件</option>
                    {data.dimensionCatalog
                      .filter((d) => d.key !== editMetricForm.dimension1)
                      .map((d) => (
                        <option key={d.key} value={d.key}>
                          {displayText(d.label)}
                        </option>
                      ))}
                  </SelectField>
                </div>
                <div>
                  {!editMetricForm.dimension2 ? (
                    <>
                      <label className="block font-semibold text-secondary mb-1">补充选项</label>
                      <input
                        readOnly
                        disabled
                        value="未选择补充条件"
                        className="input-refined w-full px-3 py-2 disabled:bg-(--surface-subtle)"
                      />
                    </>
                  ) : opts2.length > 0 ? (
                    <SelectField
                      label="补充选项"
                      value={editMetricForm.targetValue2}
                      onChange={(e) =>
                        setEditMetricForm({ ...editMetricForm, targetValue2: e.target.value })
                      }
                      className="text-xs font-semibold"
                    >
                      <option value="">请选择补充选项</option>
                      {opts2.map((val) => (
                        <option key={val} value={val}>
                          {groupLabel(val)}
                        </option>
                      ))}
                    </SelectField>
                  ) : (
                    <>
                      <label className="block font-semibold text-secondary mb-1">补充选项（只读）</label>
                      <input
                        readOnly
                        value={groupLabel(editMetricForm.targetValue2)}
                        className="input-refined w-full px-3 py-2 bg-(--surface-subtle) text-secondary"
                      />
                    </>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <SelectField label="关注方向"
                    value={editMetricForm.focusTarget}
                    onChange={(e) =>
                      setEditMetricForm({
                        ...editMetricForm,
                        focusTarget: e.target.value as "churn" | "retention",
                      })
                    }
                    className="text-xs font-semibold"
                  >
                    <option value="churn">离职或未通过占比</option>
                    <option value="retention">独立阶段占比</option>
                  </SelectField>
                </div>
                <div>
                  <SelectField label="指标可见范围"
                    value={editMetricForm.scope}
                    disabled={!data.canManageOfficialMetrics}
                    onChange={(e) =>
                      setEditMetricForm({
                        ...editMetricForm,
                        scope: e.target.value as "official" | "personal",
                      })
                    }
                    className="text-xs font-semibold disabled:bg-(--surface-subtle)"
                  >
                    {data.canManageOfficialMetrics && (
                      <option value="official">团队共享</option>
                    )}
                    <option value="personal">个人收藏（仅本人可见）</option>
                  </SelectField>
                </div>
                <div>
                  <SelectField label="统计范围"
                    value={editMetricForm.cohortScope}
                    onChange={(e) =>
                      setEditMetricForm({
                        ...editMetricForm,
                        cohortScope: e.target.value as SaveMetricModalPayload["cohortScope"],
                      })
                    }
                    className="text-xs font-semibold"
                  >
                    {data.cohortScopes.map((s) => (
                      <option key={s.key} value={s.key}>
                        {displayText(s.shortLabel)}
                      </option>
                    ))}
                  </SelectField>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">业务观察备注</label>
                <textarea
                  rows={2}
                  value={editMetricForm.note}
                  onChange={(e) => setEditMetricForm({ ...editMetricForm, note: e.target.value })}
                  placeholder="例如：这类新师入职前 4 周，请导师每周了解一次适应情况。"
                  className="input-refined w-full px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditMetricTarget(null)}
                className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={editingMetric}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {editingMetric ? "保存中..." : "保存修改"}
              </button>
            </div>
          </form>
          );
        })()}
      </ModalPortal>
    </PageWrapper>
  );
}
