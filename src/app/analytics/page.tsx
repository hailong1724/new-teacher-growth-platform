"use client";
import { ResearchCenter } from "./ResearchCenter";
import { CohortComparisonPanel } from "./CohortComparisonPanel";
import type { CohortComparison } from "@/lib/cohort-comparison";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { DiscoveredSignal, GpiDimensionStat } from "@/lib/analytics-engine";
import Link from "next/link";
import { RetentionMatrix, type RetentionRows } from "./RetentionMatrix";
import * as XLSX from "xlsx";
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

interface PivotRow {
  key1: string;
  key2: string;
  label: string;
  total: number;
  inProbation: number;
  regularized: number;
  excellent: number;
  churned: number;
  eliminated: number;
  negativeCount: number;
  negativeRate: number;
  regRate: number;
  avgConversion: number | null;
  lift: number;
  lowSample: boolean;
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

interface EvaluatedSavedMetric {
  id: string;
  name: string;
  dimension1: string;
  dimension2: string;
  dim1Label: string;
  dim2Label: string;
  targetValue1: string;
  targetValue2: string;
  cohortScope: "all_onboarded" | "closed_only" | "full_lifecycle";
  cohortScopeLabel: string;
  focusTarget: string;
  scope: string;
  ownerId: string;
  note: string;
  createdBy: string;
  total: number;
  inProbation: number;
  regularized: number;
  negativeCount: number;
  negativeRate: number;
  regRate: number;
  baselineNegativeRate: number;
  baselineRegRate: number;
  lift: number;
  lowSample: boolean;
  matchedTeachers: Array<{ id: string; name: string; stage: string; project: string }>;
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
      stage: string;
      project: string;
      missing: string[];
    }>;
  };
  dimensionCatalog: DimensionCatalogItem[];
  cohortScopes: CohortScopeItem[];
  pivotResult: {
    scope: "all_onboarded" | "closed_only" | "full_lifecycle";
    scopeLabel: string;
    scopeDescription: string;
    dim1: { key: string; label: string; groupLabel: string };
    dim2: { key: string; label: string; groupLabel: string } | null;
    baseline: {
      total: number;
      inProbation: number;
      regularized: number;
      excellent: number;
      negativeCount: number;
      negativeRate: number;
      regRate: number;
    };
    rows: PivotRow[];
  };
  discoveries: {
    scope: "all_onboarded" | "closed_only" | "full_lifecycle";
    baselineNegativeRate: number;
    baselineRegRate: number;
    riskSignals: DiscoveredSignal[];
    strengthSignals: DiscoveredSignal[];
  };
  showSensitiveGpi: boolean;
  gpiDeepAnalysis: {
    assessedCount: number;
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
  funnel: Array<{ stage: string; count: number }>;
  projectComparison: Array<{
    project: string;
    total: number;
    passRate: number;
    regularized: number;
    regRate?: number;
    shortChurnCount: number;
    avgConversion: number | null;
    avgDaysToRegularize?: number | null;
  }>;
  filters?: {
    cohorts: Array<{ id: string; name: string; status: string }>;
    availableProjects: string[];
    isProjectScoped: boolean;
    scopedProjects: string[];
  };
  orgBenchmarks?: {
    orgTotal: number;
    orgOnboarded: number;
    orgPassRate: number;
    orgRegRate: number;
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
  type ViewKey = "overview" | "research" | "explore";
  const VIEW_TABS: Array<{ key: ViewKey; label: string; hint: string }> = [
    { key: "overview", label: "经营与留存", hint: "留存矩阵、经营图表与离职分析" },
    { key: "research", label: "归因研究实验室", hint: "入职背景对照与自定义研究" },
    { key: "explore", label: "自由透视与 GPI 深挖", hint: "24 维交叉分析、追踪指标与 GPI 对比" },
  ];
  const [view, setView] = useState<ViewKey>(() => {
    if (typeof window === "undefined") return "overview";
    const param = new URLSearchParams(window.location.search).get("view");
    return param === "research" || param === "explore" || param === "overview" ? param : "overview";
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
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [dim1, setDim1] = useState("gpi_stress_band");
  const [dim2, setDim2] = useState("");
  const [scope, setScope] = useState<"all_onboarded" | "closed_only" | "full_lifecycle">(
    "all_onboarded"
  );
  const [cohortFilter, setCohortFilter] = useState("全部");
  const [projectFilter, setProjectFilter] = useState("全部");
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
  const [metricActionError, setMetricActionError] = useState("");

  const loadAnalytics = useCallback(
    async (
      nextDim1: string,
      nextDim2: string,
      nextScope: string,
      nextCohort: string,
      nextProject: string,
      nextStart: string,
      nextEnd: string
    ) => {
      const request = ++currentRequest.current;
      setRefreshing(true);
      setLoadError("");
      try {
        const params = new URLSearchParams({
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
          setData(json);
          if (!json.showSensitiveGpi && nextDim1.startsWith("gpi_")) setDim1(json.pivotResult.dim1.key);
          if (!json.showSensitiveGpi && nextDim2.startsWith("gpi_")) setDim2("");
        }
      } catch {
        if (request === currentRequest.current) {
          setData(null);
          setLoadError("未能加载当前范围的统计，请检查访问权限或重试。");
        }
      } finally {
        if (request === currentRequest.current) setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate);
  }, [dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate, loadAnalytics]);

  if (loadError) {
    return (
      <div role="alert" className="py-12 text-center text-sm text-slate-600">
        {loadError}
        <button className="ml-3 font-bold text-indigo-700" onClick={() =>
          loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate)
        }>重试</button>
      </div>
    );
  }

  if (!data) {
    return <div className="py-12 text-center text-sm text-slate-500">加载经营分析数据中...</div>;
  }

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
        setSaveError(json.error || "保存失败");
        return;
      }
      setSaveModal(null);
      await loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate);
    } finally {
      setSavingMetric(false);
    }
  };

  const handleDeleteMetric = async (id: string) => {
    if (!window.confirm("确定移除该追踪指标吗？移除后需重新固定才能继续追踪。")) return;
    setMetricActionError("");
    const res = await fetch(`/api/analytics/metrics?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMetricActionError((data as { error?: string }).error || "删除追踪指标失败");
      return;
    }
    await loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate);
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
        setEditMetricError(json.error || "更新失败");
        return;
      }
      setEditMetricTarget(null);
      await loadAnalytics(dim1, dim2, scope, cohortFilter, projectFilter, startDate, endDate);
    } finally {
      setEditingMetric(false);
    }
  };

  const handleSwitchPivot = (nextDim1: string, nextDim2 = "") => {
    setDim1(nextDim1);
    setDim2(nextDim2 === nextDim1 ? "" : nextDim2);
    if (view !== "explore") selectView("explore");
    const el = document.getElementById("pivot-explorer-section");
    if (el) {
      window.setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    }
  };

  const handleExportReport = () => {
    const wb = XLSX.utils.book_new();
    if (data.retentionByMonth.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
        data.retentionByMonth.flatMap(row => row.windows.map(w => ({
          统计日: data.summary.asOf, 项目: projectFilter, 培训期次: data.filters?.cohorts.find(c => c.id === cohortFilter)?.name ?? "全部",
          起始日: startDate || "不限", 截止日: endDate || "不限", 入职月份: row.month, 入职人数: row.total,
          观察天数: w.days, 可统计人数: w.sample, 留存人数: w.retained, 期内离开: w.left,
          观察中: w.pending, 日期待核对: w.unknown, "留存率(%)": w.retention ?? "—",
        })))
      ), "入职月份留存");
    }
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.pivotResult.rows.map((r) => ({
          主条件: data.pivotResult.dim1.label,
          叠加条件: data.pivotResult.dim2?.label || "无",
          分组名称: r.label,
          统计范围: data.pivotResult.scopeLabel,
          总人数: r.total,
          试用期中: r.inProbation,
          当前独立阶段: r.regularized,
          "离职或淘汰人数": r.negativeCount,
          "独立阶段占比(%)": r.regRate,
          "离职或淘汰率(%)": r.negativeRate,
          对比平均倍数: r.lift,
          "体验课平均转化(%)": r.avgConversion,
          人数提示: r.lowSample ? "人数<5" : "正常",
        }))
      ),
      "自由组合对比结果"
    );

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.savedMetrics.map((m) => ({
          指标名称: m.name,
          条件: m.dim2Label
            ? `${m.dim1Label}=${m.targetValue1} 且 ${m.dim2Label}=${m.targetValue2}`
            : `${m.dim1Label}=${m.targetValue1}`,
          统计范围: m.cohortScopeLabel,
          关注方向: m.focusTarget === "retention" ? "独立阶段占比" : "离职或淘汰占比",
          符合条件人数: m.total,
          当前独立阶段: m.regularized,
          "离职或淘汰": m.negativeCount,
          "独立阶段占比(%)": m.regRate,
          "离职或淘汰占比(%)": m.negativeRate,
          对比平均倍数: m.lift,
          创建人: m.createdBy,
        }))
      ),
      "重点追踪指标"
    );

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        ...data.discoveries.riskSignals.map((s) => ({
          发现类型: "离职或淘汰占比较高",
          所属分类: s.categoryLabel,
          具体条件: s.label,
          符合人数: s.total,
          组内事件数: s.negativeCount,
          "占比(%)": s.rate,
          统计范围: data.pivotResult.scopeLabel,
          对照人数: s.otherTotal,
          对照事件数: s.otherCount,
          "其余有效样本占比(%)": s.baselineRate,
          差值百分点: s.gap,
        })),
        ...data.discoveries.strengthSignals.map((s) => ({
          发现类型: "独立阶段占比较高",
          所属分类: s.categoryLabel,
          具体条件: s.label,
          符合人数: s.total,
          组内事件数: s.regularized,
          "占比(%)": s.rate,
          统计范围: data.pivotResult.scopeLabel,
          对照人数: s.otherTotal,
          对照事件数: s.otherCount,
          "其余有效样本占比(%)": s.baselineRate,
          差值百分点: s.gap,
        })),
      ]),
      "当前阶段探索"
    );

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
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
        "独立阶段均分": g.retainedAvg,
        独立阶段人数: g.independentN,
        离职或淘汰人数: g.lostN,
        "试用期均分": g.probationAvg ?? "—",
        "离职/淘汰均分": g.lostAvg,
        差值方向: g.category==="risk" ? "离职淘汰减独立阶段" : "独立阶段减离职淘汰",
        两者分差: g.diff,
      }))),
      "GPI报告对比明细"
    );

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.projectComparison.map((p) => ({
          项目: p.project,
          建档人数: p.total,
          "建档录用率(%)": p.passRate,
          已转正: p.regularized,
          "转正率(%)": p.regRate ?? 0,
          "平均转正周期(天)": p.avgDaysToRegularize ?? "-",
          历史短离数: p.shortChurnCount,
          "平均体验课转化(%)": p.avgConversion,
        }))
      ),
      "各项目横向对比"
    );

    if (data.channelPerformance && data.channelPerformance.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          data.channelPerformance.map((c) => ({
            招聘渠道: c.channel,
            建档人数: c.total,
            实际入营: c.enrolled,
            已入职: c.onboarded,
            已转正: c.regularized,
            "独立阶段占比(%)": c.effectiveRegRate,
            短期离职数: c.shortChurn,
            "平均体验课转化(%)": c.avgConversion,
          }))
        ),
        "招聘渠道当前独立阶段占比"
      );
    }

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        data.crossBySchool.map((s) => ({
          学校标签: s.schoolTag,
          离职总数: s.totalChurn,
          短期离职数: s.shortChurn,
          未毕业离职: s.ungraduatedTotal,
          未毕业短离: s.ungraduatedShort,
          "短期离职占比(%)": s.shortShareWithinChurn,
        }))
      ),
      "历史离职人员分布"
    );
    XLSX.writeFile(wb, `新师人才洞察与经营分析_${data.summary.asOf}.xlsx`);
    fetch("/api/audit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "export_analytics",
        targetName: "新师人才洞察与经营分析工作簿",
        detail: `导出经营分析报表 ${wb.SheetNames.length} 个工作表（范围：${data.pivotResult.scopeLabel}）`,
      }),
    }).catch(() => {});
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

  const renderViewTabs = () => (
    <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200/70 w-fit">
      {VIEW_TABS.map((t) => {
        const active = view === t.key;
        return (
          <button
            key={t.key}
            type="button"
            aria-pressed={active}
            title={t.hint}
            onClick={() => selectView(t.key)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              active
                ? "bg-white text-indigo-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-indigo-600" />
          人才分析与经营总览
        </h1>
        {can("export_reports") && (
          <button
            type="button"
            disabled={refreshing}
            onClick={handleExportReport}
            className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> 导出分析报表 (.xlsx)
          </button>
        )}
      </div>

      {/* 全局筛选器（时间 / 期次 / 项目） */}
      <div className="card-surface p-4 flex flex-wrap items-end gap-3 text-xs">
        <div>
          <label className="block font-semibold text-slate-500 mb-1">培训期次</label>
          <select
            value={cohortFilter}
            onChange={(e) => setCohortFilter(e.target.value)}
            className="input-refined px-3 py-1.5 font-semibold"
          >
            <option value="全部">全部期次</option>
            {(data.filters?.cohorts || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-500 mb-1">业务项目</label>
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="input-refined px-3 py-1.5 font-semibold"
          >
            <option value="全部">
              {data.filters?.isProjectScoped ? "所辖全部项目" : "全部业务项目"}
            </option>
            {(data.filters?.availableProjects || []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-500 mb-1">起始日期</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="input-refined px-2.5 py-1.5"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-500 mb-1">截止日期</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="input-refined px-2.5 py-1.5"
          />
        </div>
        {(cohortFilter !== "全部" || projectFilter !== "全部" || startDate || endDate) && (
          <button
            type="button"
            onClick={() => {
              setCohortFilter("全部");
              setProjectFilter("全部");
              setStartDate("");
              setEndDate("");
            }}
            className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-indigo-300 text-slate-600 font-semibold cursor-pointer"
          >
            重置筛选
          </button>
        )}
      </div>

      <p className="text-xs leading-5 text-slate-500">
        日期按入职日筛选，未入职按建档日。选择培训期次后仅统计当前关联该期的档案和离职记录。
        导师负载显示项目当前情况，不随日期和期次变化。
      </p>

      {renderViewTabs()}

      {view === "overview" && <>

      {/* 项目主管分级隔离：所辖项目 vs 全事业线均值基准 */}
      {data.filters?.isProjectScoped && data.orgBenchmarks && (
        <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-extrabold text-indigo-950">
              项目主管分级视角 · 对比全事业线均值基准
            </div>
            <div className="text-indigo-800/80 mt-0.5">
              您当前仅查看所辖项目（{data.filters.scopedProjects.join("、")}）数据明细，右侧为同期全事业线脱敏基准值：
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="px-3 py-1.5 rounded-xl bg-white border border-indigo-100">
              <span className="text-slate-400">全线建档录用率</span>{" "}
              <strong className="text-indigo-900">{data.orgBenchmarks.orgPassRate}%</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-white border border-indigo-100">
              <span className="text-slate-400">全线已入职转正率</span>{" "}
              <strong className="text-emerald-700">{data.orgBenchmarks.orgRegRate}%</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-white border border-indigo-100">
              <span className="text-slate-400">全线短离率</span>{" "}
              <strong className="text-rose-600">{data.orgBenchmarks.orgShortChurnRate == null ? "—" : `${data.orgBenchmarks.orgShortChurnRate}%`}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-white border border-indigo-100">
              <span className="text-slate-400">全线平均体验转化</span>{" "}
              <strong className="text-indigo-900">{data.orgBenchmarks.orgAvgConversion == null ? "—" : `${data.orgBenchmarks.orgAvgConversion}%`}</strong>
            </div>
            {data.orgBenchmarks.orgAvgDaysToRegularize !== null && (
              <div className="px-3 py-1.5 rounded-xl bg-white border border-indigo-100">
                <span className="text-slate-400">全线平均转正周期</span>{" "}
                <strong className="text-slate-900">
                  {data.orgBenchmarks.orgAvgDaysToRegularize}天
                </strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 数据积累进度 + 待补齐档案提示 */}
      <div className="card-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Database className="w-4 h-4 text-indigo-600" />
            <span>
              数据积累进度：{data.dataMaturity.closedLoopCount} /{" "}
              {data.dataMaturity.recommendedBenchmark} 份有转正或离职结果的入职档案
            </span>
          </div>
          <span className="text-xs text-slate-500">
            已入职 {data.dataMaturity.onboardedCount} 人 · 已录入 GPI 报告{" "}
            {data.gpiDeepAnalysis.assessedCount} 份
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-teal-500 transition-all duration-500"
            style={{ width: `${data.dataMaturity.progressPct}%` }}
          />
        </div>
        {data.dataMaturity.incompleteTeachers.length > 0 && (
          <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-amber-700 font-semibold">待补齐字段档案：</span>
            {data.dataMaturity.incompleteTeachers.map((item) => (
              <Link
                key={item.id}
                href={`/teachers/${item.id}`}
                className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 transition-colors"
              >
                {item.name}（缺：{item.missing.join("、")}）
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* 实时经营结论 */}
      <div className="rounded-2xl p-5 bg-slate-900 text-white shadow-md border border-white/10">
        <div className="flex items-start gap-3">
          <Lightbulb className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-sm">关键数据解读</span>
              {data.summary.sampleSizeWarning && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/30">
                  当前有结果的入职档案 {data.dataMaturity.closedLoopCount} 份，分组差异仅供探索
                </span>
              )}
            </div>
            <ul className="text-xs text-slate-200 space-y-1 list-disc list-inside leading-relaxed">
              {data.dynamicInsights.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* KPI Row */}
      <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem className="card-surface p-5">
          <div className="text-xs font-semibold text-slate-500">累计已入职新师</div>
          <div className="text-3xl font-extrabold text-slate-900 mt-1.5">
            <AnimatedNumber value={data.summary.onboardedCount} suffix=" 人" />
          </div>
        </StaggerItem>
        <StaggerItem className="card-surface p-5">
          <div className="text-xs font-semibold text-slate-500">
            {data.summary.shortChurnDays}天内短期离职率
          </div>
          <div className="text-3xl font-extrabold text-rose-600 mt-1.5">
            {data.summary.overallTrueShortRate == null ? "—" : (
              <AnimatedNumber value={data.summary.overallTrueShortRate} decimals={1} suffix="%" />
            )}
          </div>
          <div className="mt-1 text-xs font-normal text-slate-500">
            期内离开 {data.summary.shortChurnObserved} / 可统计 {data.summary.shortChurnSample} 人 · 观察中 {data.summary.shortChurnPending} 人 · 日期待核对 {data.summary.shortChurnUnknown} 人
          </div>
        </StaggerItem>
        <StaggerItem className="card-surface p-5">
          <div className="text-xs font-semibold text-slate-500">已录入 GPI 报告</div>
          <div className="text-3xl font-extrabold text-indigo-700 mt-1.5">
            <AnimatedNumber value={data.gpiDeepAnalysis.assessedCount} suffix=" 份" />
          </div>
        </StaggerItem>
        <StaggerItem className="card-surface p-5">
          <div className="text-xs font-semibold text-slate-500">历史离职记录</div>
          <div className="text-3xl font-extrabold text-slate-800 mt-1.5">
            <AnimatedNumber value={data.summary.totalChurnRecords} suffix=" 条" />
          </div>
          <div className="mt-1 text-xs leading-5 text-slate-500">
            其中 {data.summary.unlinkedChurnRecords} 条未关联档案，仅计入历史分析。另有 {data.summary.invalidChurnRecords} 条日期异常，未计入。
          </div>
        </StaggerItem>
      </StaggerGrid>

      <RetentionMatrix rows={data.retentionByMonth} asOf={data.summary.asOf} />

      {/* 一线高频关注问题卡（直接响应教培主管与导师最常问的 3 件事） */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card-surface p-5 space-y-2.5 border-rose-200/70">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">近期教学 / 服务客诉追踪</h3>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold">
              {(data.complaintHighlights || []).length} 人有客诉记录
            </span>
          </div>
          {(data.complaintHighlights || []).length === 0 ? (
            <div className="py-4 text-xs text-slate-400">近 3 个自然月未见已填报客诉，缺报或漏填部分无法判断。</div>
          ) : (
            <div className="space-y-2 max-h-40 overflow-y-auto text-xs">
              {(data.complaintHighlights || []).map((c) => (
                <Link
                  key={c.id}
                  href={`/teachers/${c.id}?tab=probation`}
                  className="block p-2.5 rounded-xl bg-rose-50/50 border border-rose-200/80 hover:bg-rose-100/50 transition-colors"
                >
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>
                      {c.name} · {c.project}
                    </span>
                    <span className="text-rose-700">近3月已报 {c.recent3mTotal} 次</span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    近3月已报教学{c.teachingComplaints??"—"} / 服务{c.serviceComplaints??"—"} · 最近有客诉 {c.period} · {c.incomplete} 个月待核对
                    {c.complaintSummary ? ` · ${c.complaintSummary}` : ""}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="card-surface p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">多校区留存与短期流失概览</h3>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">
              {(data.campusSummary || []).length} 个活跃校区
            </span>
          </div>
          {(data.campusSummary || []).length === 0 ? (
            <div className="py-4 text-xs text-slate-400">暂无分校区统计数据</div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
              {(data.campusSummary || []).slice(0, 6).map((cs) => (
                <div
                  key={cs.campus}
                  className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200/60"
                >
                  <span className="font-semibold text-slate-800 truncate max-w-[110px]" title={cs.campus}>
                    {cs.campus}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    入职 {cs.onboarded} · 转正 {cs.regularized}
                  </span>
                  <span
                    className={`font-bold text-[11px] ${
                      cs.shortChurnRate == null ? "text-slate-500" : cs.shortChurnRate >= 25 ? "text-rose-600" : "text-emerald-700"
                    }`}
                  >
                    短离 {cs.shortChurnRate == null ? "—" : `${cs.shortChurnRate}% (${cs.shortChurn}/${cs.sample})`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card-surface p-5 space-y-2.5 border-amber-200/70">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">需重点稳留与跨角色协助闭环</h3>
            <Link href="/mentors" className="text-[11px] text-indigo-600 font-bold hover:underline">
              去协同工作台 →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/70">
              <div className="text-[11px] text-amber-800">预警解除率</div>
              <div className="text-lg font-extrabold text-amber-950 mt-0.5">
                {data.interventionClosure?.alertClosureRate == null ? "暂无预警" : `${data.interventionClosure.alertClosureRate}%`}
              </div>
              <div className="text-[10px] text-amber-800/80">
                {data.interventionClosure?.alertResolved ?? 0} / {data.interventionClosure?.alertTotal ?? 0} 条已跟进
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[11px] text-slate-600">保密求助解决率</div>
              <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                {data.interventionClosure?.ticketClosureRate != null
                  ? `${data.interventionClosure.ticketClosureRate}%`
                  : data.interventionClosure?.ticketTotal === 0 ? "暂无求助" : "已保护"}
              </div>
              <div className="text-[10px] text-slate-500">
                {data.interventionClosure?.ticketTotal != null
                  ? `累计 ${data.interventionClosure.ticketTotal} 条求助`
                  : "仅授权处理人可见"}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1 text-slate-500">
            <span>试用期待补全/重点人群可在档案库按风险筛查</span>
            <Link href="/teachers" className="text-indigo-600 font-semibold hover:underline">
              档案库 →
            </Link>
          </div>
        </div>
      </div>
      </>}

      {view === "research" && (
        <div className="rounded-2xl p-5 bg-teal-50/70 border border-teal-200 text-xs leading-6 text-teal-900">
          <strong className="text-sm">归因研究实验室</strong>
          <p className="mt-1">
            当前支持使用配置化对比和入职背景对照。建议真实闭环样本积累满 50+ 人后再做跨批次推断，
            小样本结果仅供参考，不能用于个人预测或因果结论。
          </p>
        </div>
      )}

      {view === "research" && <CohortComparisonPanel data={data.comparison}/>}

      {view === "research" && <ResearchCenter key={user?.id}/>}

      {view === "explore" && <>
      {/* 按角色重排核心分析区块 */}
      <div className="flex flex-col gap-6">
      {/* ① 自由组合分析 */}
      <div id="pivot-explorer-section" className={`card-surface p-6 space-y-4 ${roleOrder.pivot}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2 text-base">
              <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
              ① 自由组合分析（当前阶段分布）
              {refreshing && (
                <RefreshCw className="w-3.5 h-3.5 text-indigo-500 animate-spin ml-1" />
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              按档案当前阶段计数，包含常规离职。查看固定天数内的短离率，请使用入职月份留存表。
            </p>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
            {data.pivotResult.scopeLabel}
          </span>
        </div>

        {/* 维度与统计范围选择器 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
          <div className="lg:col-span-3">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">按什么分组</label>
            <select
              value={dim1}
              onChange={(e) => setDim1(e.target.value)}
              className="input-refined w-full px-3 py-1.5 text-xs font-semibold bg-white"
            >
              {GROUP_ORDER.map((g) => (
                <optgroup key={g.key} label={g.label}>
                  {data.dimensionCatalog
                    .filter((d) => d.group === g.key)
                    .map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              再叠加一个条件（可选）
            </label>
            <select
              value={dim2}
              onChange={(e) => setDim2(e.target.value)}
              className="input-refined w-full px-3 py-1.5 text-xs font-semibold bg-white"
            >
              <option value="">不叠加（单条件对比）</option>
              {GROUP_ORDER.map((g) => (
                <optgroup key={g.key} label={g.label}>
                  {data.dimensionCatalog
                    .filter((d) => d.group === g.key && d.key !== dim1)
                    .map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="lg:col-span-6">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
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
                    title={sc.description}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer truncate ${
                      active
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                        : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                    }`}
                  >
                    {sc.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 整体平均水平对比条 */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-3.5 py-2.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-indigo-950">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              当前统计范围：共 <strong>{data.pivotResult.baseline.total} 人</strong>
            </span>
            <span>
              独立阶段占比
              <strong className="text-emerald-700 ml-1">
                {data.pivotResult.baseline.total ? data.pivotResult.baseline.regRate+"%" : "—"}
              </strong>
              （{data.pivotResult.baseline.regularized} 人）
            </span>
            <span>
              离职或淘汰占比
              <strong className="text-rose-700 ml-1">
                {data.pivotResult.baseline.total ? data.pivotResult.baseline.negativeRate+"%" : "—"}
              </strong>
              （{data.pivotResult.baseline.negativeCount} 人）
            </span>
          </div>
          <span className="text-[11px] text-indigo-700/80">
            {data.pivotResult.scopeDescription}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold">
                <th className="py-2.5 px-3">
                  {data.pivotResult.dim2
                    ? `${data.pivotResult.dim1.label} × ${data.pivotResult.dim2.label}`
                    : data.pivotResult.dim1.label}
                </th>
                <th className="py-2.5 px-3">总人数</th>
                {scope !== "closed_only" && <th className="py-2.5 px-3">试用期中</th>}
                <th className="py-2.5 px-3">独立阶段</th>
                <th className="py-2.5 px-3">
                  离职或淘汰
                </th>
                <th className="py-2.5 px-3">独立阶段占比</th>
                <th className="py-2.5 px-3">
                  离职或淘汰占比
                </th>
                <th className="py-2.5 px-3">对比平均水平</th>
                <th className="py-2.5 px-3">体验课平均转化</th>
                <th className="py-2.5 px-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.pivotResult.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={scope !== "closed_only" ? 10 : 9}
                    className="py-8 text-center text-slate-400"
                  >
                    当前统计范围内暂无符合条件的新师
                  </td>
                </tr>
              ) : (
                data.pivotResult.rows.map((row) => (
                  <tr key={row.label} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{row.label}</span>
                        {row.lowSample && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-normal">
                            人数较少
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{row.total} 人</td>
                    {scope !== "closed_only" && (
                      <td className="py-2.5 px-3 text-indigo-700">{row.inProbation}</td>
                    )}
                    <td className="py-2.5 px-3 text-emerald-700 font-bold">{row.regularized}</td>
                    <td className="py-2.5 px-3 text-rose-600 font-bold">
                      {row.negativeCount}
                      {scope === "full_lifecycle" && row.eliminated > 0 && (
                        <span className="text-[10px] text-slate-400 font-normal ml-1">
                          (含淘汰{row.eliminated})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-emerald-700 font-bold">{row.regRate}%</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          row.negativeRate > data.pivotResult.baseline.negativeRate
                            ? "bg-rose-100 text-rose-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {row.negativeRate}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold">
                      {row.lift > 0 ? (
                        <span
                          className={
                            row.lift >= 1.5
                              ? "text-rose-700 font-bold"
                              : "text-slate-600"
                          }
                        >
                          {row.lift}倍
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-700">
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
                              row.negativeRate > data.pivotResult.baseline.negativeRate
                                ? "churn"
                                : "retention",
                            note: "",
                            previewSummary: `共 ${row.total} 人 · 独立阶段占比 ${row.regRate}% · 离职或淘汰占比 ${row.negativeRate}%`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-semibold whitespace-nowrap cursor-pointer"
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
      </div>

      {/* ② 我关注的重点追踪指标 + 当前阶段探索 */}
      <div className={`space-y-4 ${roleOrder.tracking}`}>
        <div className="card-surface p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900 flex items-center gap-2 text-base">
                <Bookmark className="w-4 h-4 text-indigo-600" />
                ② 我关注的重点追踪指标
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                固定追踪当前阶段的分组占比，随档案变化更新。
              </p>
            </div>
            <span className="text-xs text-slate-500 font-semibold">
              共 {data.savedMetrics.length} 项追踪指标
            </span>
          </div>

          {metricActionError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {metricActionError}
            </div>
          )}

          {data.savedMetrics.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 py-6 px-4 text-center text-xs text-slate-500">
              还没有收藏追踪指标。可以在上面表格点 <strong className="text-indigo-700">+ 追踪</strong>，或在下面系统找出的规律里点「固定追踪」。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.savedMetrics.map((m) => {
                const isChurnFocus = m.focusTarget !== "retention";
                const mainRate = isChurnFocus ? m.negativeRate : m.regRate;
                const baseRate = isChurnFocus ? m.baselineNegativeRate : m.baselineRegRate;
                return (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3 shadow-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-slate-900 text-sm leading-snug">
                          {m.name}
                        </div>
                        {((m.scope === "official" && data.canManageOfficialMetrics) ||
                          (m.scope !== "official" &&
                            (m.ownerId === user?.id || hasRole("director", "teaching_center_mgr", "sys_admin")))) && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenEditMetric(m)}
                              title="编辑该追踪指标"
                              className="text-slate-400 hover:text-indigo-600 p-1 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMetric(m.id)}
                              title="移除该追踪指标"
                              className="text-slate-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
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
                              ? "bg-indigo-50 text-indigo-800 border border-indigo-200"
                              : "bg-slate-100 text-slate-700 border border-slate-200"
                          }`}
                        >
                          {m.scope === "official" ? "官方全局标签（反写档案）" : "个人收藏视角"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            isChurnFocus
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {isChurnFocus ? "离职或淘汰占比" : "独立阶段占比"}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {m.cohortScopeLabel}
                        </span>
                        {m.lowSample && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                            人数少({m.total}人)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        条件：{m.dim1Label} = <strong className="text-slate-700">{m.targetValue1}</strong>
                        {m.dim2Label && m.targetValue2 && (
                          <>
                            {" "}
                            且 {m.dim2Label} ={" "}
                            <strong className="text-slate-700">{m.targetValue2}</strong>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-slate-500">
                          符合条件 <strong>{m.total}</strong> 人 ·{" "}
                          {isChurnFocus ? `离职/淘汰 ${m.negativeCount} 人` : `独立阶段 ${m.regularized} 人`}
                        </span>
                        <span
                          className={`font-extrabold text-sm ${
                            isChurnFocus ? "text-rose-600" : "text-emerald-600"
                          }`}
                        >
                          {mainRate}%
                          <span className="text-[11px] font-semibold text-slate-400 ml-1">
                            (平均 {baseRate}% · {m.lift}倍)
                          </span>
                        </span>
                      </div>

                      {m.matchedTeachers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {m.matchedTeachers.slice(0, 4).map((t) => (
                            <Link
                              key={t.id}
                              href={`/teachers/${t.id}`}
                              className="text-[11px] px-2 py-0.5 rounded-md bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 transition-colors"
                            >
                              {t.name} · {t.stage}
                            </Link>
                          ))}
                          {m.matchedTeachers.length > 4 && (
                            <span className="text-[11px] text-slate-400 py-0.5">
                              +{m.matchedTeachers.length - 4}人
                            </span>
                          )}
                        </div>
                      )}
                      {m.note && (
                        <div className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5">
                          备注：{m.note}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-xs leading-5 text-slate-600">下方按当前阶段探索差异，比较同一条件下本组与其余资料完整者。两组各满 5 人才展示，按百分点差排序。观察时长可能不同，不能据此判断短离概率、持续优秀或因果关系。</p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card-surface p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
                <Sparkles className="w-4 h-4 text-rose-600" />
                阶段对比 · 离职或淘汰占比较高
              </h3>
              <span className="text-[11px] text-slate-500">
                整体 {data.pivotResult.baseline.total ? data.discoveries.baselineNegativeRate+"%" : "—"}
              </span>
            </div>
            {data.discoveries.riskSignals.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                暂无符合人数要求且占比高于对照组的分组
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.discoveries.riskSignals.map((sig) => (
                  <div
                    key={sig.id}
                    className="p-3 rounded-xl border border-rose-100 bg-rose-50/40 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-rose-200 text-rose-700 text-[10px] font-semibold">
                          {sig.categoryLabel}
                        </span>
                        <span className="font-bold text-slate-900">{sig.label}</span>
                      </div>
                      <div className="text-slate-600">
                        符合条件 <strong>{sig.total}</strong> 人，离职/淘汰{" "}
                        <strong className="text-rose-700">{sig.negativeCount}</strong> 人（
                        <strong className="text-rose-700">{sig.rate}%</strong>，对照 {sig.otherCount}/{sig.otherTotal} 人 · {sig.baselineRate}%，相差 {sig.gap} 个百分点）
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSwitchPivot(sig.dimension1, sig.dimension2)}
                        className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        展开对比 <ArrowUpRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenSaveModal({
                            name: `${sig.label}（离职或淘汰占比）`,
                            dimension1: sig.dimension1,
                            dimension2: sig.dimension2,
                            targetValue1: sig.targetValue1,
                            targetValue2: sig.targetValue2,
                            cohortScope: data.discoveries.scope,
                            focusTarget: "churn",
                            note: `创建时该组离职或淘汰占比较对照高 ${sig.gap} 个百分点`,
                            previewSummary: `共 ${sig.total} 人 · 离职或淘汰占比 ${sig.rate}% (其余有效样本 ${sig.baselineRate}%)`,
                          })
                        }
                        className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                      >
                        固定追踪
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-surface p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                阶段对比 · 独立阶段占比较高
              </h3>
              <span className="text-[11px] text-slate-500">
                整体 {data.pivotResult.baseline.total ? data.discoveries.baselineRegRate+"%" : "—"}
              </span>
            </div>
            {data.discoveries.strengthSignals.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                暂无符合人数要求且占比高于对照组的分组
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.discoveries.strengthSignals.map((sig) => (
                  <div
                    key={sig.id}
                    className="p-3 rounded-xl border border-emerald-100 bg-emerald-50/40 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                          {sig.categoryLabel}
                        </span>
                        <span className="font-bold text-slate-900">{sig.label}</span>
                      </div>
                      <div className="text-slate-600">
                        符合条件 <strong>{sig.total}</strong> 人，当前独立阶段{" "}
                        <strong className="text-emerald-700">{sig.regularized}</strong> 人（占比{" "}
                        <strong className="text-emerald-700">{sig.rate}%</strong>，对照 {sig.otherCount}/{sig.otherTotal} 人 · {sig.baselineRate}%，相差 {sig.gap} 个百分点）
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSwitchPivot(sig.dimension1, sig.dimension2)}
                        className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                            note: `创建时独立阶段占比为 ${sig.rate}%`,
                            previewSummary: `共 ${sig.total} 人 · 独立阶段占比 ${sig.rate}% (其余有效样本 ${sig.baselineRate}%)`,
                          })
                        }
                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                      >
                        固定追踪
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ③ 新师 GPI 报告对比分析 */}
      <div className={`card-surface p-6 space-y-5 ${roleOrder.gpi}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2 text-base">
              <Brain className="w-4 h-4 text-indigo-600" />
              ③ 新师 GPI 报告对比分析
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              按当前阶段分组，离职或淘汰包含职前淘汰。每项两组各有至少 5 份有效评分才比较，试用期不足 5 份不显示均分。分差仅描述样本。历史导入的核心评分可能含默认值，需核对原始报告。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
              已统计：{data.gpiDeepAnalysis.assessedCount} 份
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
              独立阶段 {data.gpiDeepAnalysis.retainedCount}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-semibold">
              离职/淘汰 {data.gpiDeepAnalysis.lostCount}
            </span>
          </div>
        </div>

        {!data.showSensitiveGpi ? <p className="text-sm text-slate-500">当前账号无测评对比权限。</p> :
          !activeGpiRows.length ? <p className="text-sm text-slate-500">当前视图暂无满足样本要求的评分对比。</p> : null}
        {data.gpiDeepAnalysis.topPredictors.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="font-bold text-slate-700">目前差距最明显的 GPI 指标：</span>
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
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-slate-800 font-semibold transition-colors cursor-pointer"
              >
                {tp.dimension}
                <span
                  className={`ml-1.5 font-bold ${
                    tp.category === "risk" ? "text-rose-600" : "text-indigo-700"
                  }`}
                >
                  差 {tp.absDiff} 分
                </span>
              </button>
            ))}
          </div>
        )}

        {/* 4 Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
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
              onClick={() => setGpiTab(t.key as typeof gpiTab)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                gpiTab === t.key
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeGpiRows.length > 0 && (gpiTab === "overview" ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-slate-700">按 GPI 推荐等级看阶段分布</h3>
                  <button
                    type="button"
                    onClick={() => handleSwitchPivot("gpi_recommendation")}
                    className="text-[11px] text-indigo-600 hover:underline cursor-pointer"
                  >
                    展开对比
                  </button>
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-2.5">推荐等级</th>
                      <th className="py-2 px-2.5">总人数</th>
                      <th className="py-2 px-2.5">独立阶段</th>
                      <th className="py-2 px-2.5">试用期</th>
                      <th className="py-2 px-2.5">离职/淘汰</th>
                      <th className="py-2 px-2.5">离职或淘汰占比</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.gpiDeepAnalysis.byRecommendation.map((r) => (
                      <tr key={r.label}>
                        <td className="py-2 px-2.5 font-bold text-slate-900">{r.label}</td>
                        <td className="py-2 px-2.5">{r.total}</td>
                        <td className="py-2 px-2.5 text-emerald-700 font-semibold">
                          {r.regularized}
                        </td>
                        <td className="py-2 px-2.5 text-indigo-700">{r.probation}</td>
                        <td className="py-2 px-2.5 text-rose-600 font-semibold">{r.lost}</td>
                        <td className="py-2 px-2.5 font-bold">{r.lostRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-slate-700">按 GPI 心理风险等级看阶段分布</h3>
                  <button
                    type="button"
                    onClick={() => handleSwitchPivot("gpi_risk_level")}
                    className="text-[11px] text-indigo-600 hover:underline cursor-pointer"
                  >
                    展开对比
                  </button>
                </div>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-2.5">风险等级</th>
                      <th className="py-2 px-2.5">总人数</th>
                      <th className="py-2 px-2.5">独立阶段</th>
                      <th className="py-2 px-2.5">试用期</th>
                      <th className="py-2 px-2.5">离职/淘汰</th>
                      <th className="py-2 px-2.5">离职或淘汰占比</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.gpiDeepAnalysis.byRiskLevel.map((r) => (
                      <tr key={r.label}>
                        <td className="py-2 px-2.5 font-bold text-slate-900">{r.label}风险</td>
                        <td className="py-2 px-2.5">{r.total}</td>
                        <td className="py-2 px-2.5 text-emerald-700 font-semibold">
                          {r.regularized}
                        </td>
                        <td className="py-2 px-2.5 text-indigo-700">{r.probation}</td>
                        <td className="py-2 px-2.5 text-rose-600 font-semibold">{r.lost}</td>
                        <td className="py-2 px-2.5 font-bold">{r.lostRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-slate-700 mb-3">
                核心 5 项均分对比：独立阶段 vs 离职/淘汰
              </h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.gpiDeepAnalysis.core}
                    margin={{ bottom: 8, left: -16, right: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="dimension" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="retainedAvg"
                      name="独立阶段均分"
                      fill="#10b981"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="probationAvg"
                      name="试用期均分"
                      fill="#6366f1"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="lostAvg"
                      name="离职/淘汰均分"
                      fill="#f43f5e"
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
              <h3 className="text-xs font-bold text-slate-700 mb-3">
                {gpiTab === "risk"
                  ? "风险项均分对比（分数越高风险倾向越强）"
                  : gpiTab === "competency"
                    ? "胜任力均分对比（独立阶段 vs 离职淘汰）"
                    : "价值观均分对比（独立阶段 vs 离职淘汰）"}
              </h3>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeGpiRows.slice(0, 10)}
                    layout="vertical"
                    margin={{ left: 16, right: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="dimension"
                      width={86}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="retainedAvg"
                      name="独立阶段均分"
                      fill="#10b981"
                      radius={[0, 4, 4, 0]}
                      barSize={10}
                    />
                    <Bar
                      dataKey="lostAvg"
                      name="离职/淘汰均分"
                      fill="#f43f5e"
                      radius={[0, 4, 4, 0]}
                      barSize={10}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="overflow-x-auto max-h-88 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-50">
                  <tr className="border-b border-slate-200 text-slate-500 font-bold">
                    <th className="py-2 px-2.5">测评项</th>
                    <th className="py-2 px-2.5">独立阶段均分</th>
                    <th className="py-2 px-2.5">试用期均分</th>
                    <th className="py-2 px-2.5">离职/淘汰均分</th>
                    <th className="py-2 px-2.5">两者分差</th>
                    <th className="py-2 px-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeGpiRows.map((row) => (
                    <tr key={row.dimension} className="hover:bg-slate-50/70">
                      <td className="py-2 px-2.5 font-bold text-slate-900">{row.dimension}</td>
                      <td className="py-2 px-2.5 text-emerald-700 font-semibold">
                        {row.retainedAvg}（{row.independentN}人）
                      </td>
                      <td className="py-2 px-2.5 text-indigo-700">{row.probationAvg ?? "—"}</td>
                      <td className="py-2 px-2.5 text-rose-600 font-semibold">{row.lostAvg}（{row.lostN}人）</td>
                      <td className="py-2 px-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            row.diff > 0
                              ? gpiTab === "risk"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-emerald-100 text-emerald-800"
                              : "bg-slate-100 text-slate-700"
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
                            className="text-indigo-600 hover:underline font-semibold cursor-pointer whitespace-nowrap"
                          >
                            展开对比
                          </button>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
      </div>
      </>}

      {view === "overview" && <>
      <div className="flex flex-col gap-6">
      {/* Executive Row 1 + Row 2 */}
      <div className={`space-y-6 ${roleOrder.execRows}`}>
      {/* Executive Row 1: Funnel + Quarter Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h2 className="font-bold text-slate-900 mb-4">培养各阶段人数快照</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.funnel} margin={{ left: -16, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="stage" interval={0} tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="人数" fill="#4f46e5" radius={[6, 6, 0, 0]} barSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-6">
          <h2 className="font-bold text-slate-900 mb-4">跨财季离职与短离占比趋势</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.quarterTrend} margin={{ left: -12, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="quarter" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="shortRate"
                  name="短离占比(%)"
                  stroke="#f43f5e"
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="totalChurn"
                  name="总离职人数"
                  stroke="#4f46e5"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Executive Row 2: Cross-Project Comparison + Mentor Team Load */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card-surface p-6 overflow-x-auto">
          <h2 className="font-bold text-slate-900 mb-4">各项目横向对比</h2>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold">
                <th className="py-2.5 px-3">项目</th>
                <th className="py-2.5 px-3">建档人数</th>
                <th className="py-2.5 px-3">建档录用率</th>
                <th className="py-2.5 px-3">已转正</th>
                <th className="py-2.5 px-3">转正周期</th>
                <th className="py-2.5 px-3">历史短离数</th>
                <th className="py-2.5 px-3">平均体验课转化</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.projectComparison.map((p) => (
                <tr key={p.project}>
                  <td className="py-2.5 px-3 font-bold text-slate-900">{p.project}</td>
                  <td className="py-2.5 px-3">{p.total}</td>
                  <td className="py-2.5 px-3 font-semibold text-indigo-700">{p.passRate}%</td>
                  <td className="py-2.5 px-3 font-semibold text-emerald-700">
                    {p.regularized}
                    {p.regRate !== undefined && (
                      <span className="text-[10px] text-slate-400 ml-1">({p.regRate}%)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-700">
                    {p.avgDaysToRegularize !== null && p.avgDaysToRegularize !== undefined
                      ? `${p.avgDaysToRegularize}天`
                      : "-"}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-rose-600">{p.shortChurnCount}</td>
                  <td className="py-2.5 px-3 font-bold">
                    {p.avgConversion != null ? `${p.avgConversion}%` : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card-surface p-6 space-y-3">
          <h2 className="font-bold text-slate-900">导师团队负载概况</h2>
          <div className="space-y-2.5 text-xs">
            {data.mentorSummary.map((m) => (
              <div key={m.name} className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-800">
                    {m.name}（{m.project}）
                  </span>
                  <span className="text-slate-500">
                    在带 {m.active}/{m.maxCapacity} · 转正 {m.regularized}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      m.active >= m.maxCapacity ? "bg-rose-500" : "bg-indigo-500"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round((m.active / m.maxCapacity) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Executive Row 3: 招聘渠道当前独立阶段占比、平均转正周期与干预闭环率 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card-surface p-6 overflow-x-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900">
              高层经营效能 · 招聘渠道当前独立阶段占比与产能对比
            </h2>
            <span className="text-[11px] text-slate-500">
              衡量各来源渠道「建档 → 实际入营 → 入职 → 最终转正」的当前阶段分布
            </span>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold">
                <th className="py-2.5 px-3">招聘渠道</th>
                <th className="py-2.5 px-3">建档</th>
                <th className="py-2.5 px-3">入营</th>
                <th className="py-2.5 px-3">已入职</th>
                <th className="py-2.5 px-3">已转正</th>
                <th className="py-2.5 px-3">独立阶段占比</th>
                <th className="py-2.5 px-3">短期离职</th>
                <th className="py-2.5 px-3">均转化率</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data.channelPerformance || []).map((c) => (
                <tr key={c.channel}>
                  <td className="py-2.5 px-3 font-bold text-slate-900">{c.channel}</td>
                  <td className="py-2.5 px-3">{c.total}</td>
                  <td className="py-2.5 px-3">{c.enrolled}</td>
                  <td className="py-2.5 px-3">{c.onboarded}</td>
                  <td className="py-2.5 px-3 font-semibold text-emerald-700">{c.regularized}</td>
                  <td className="py-2.5 px-3 font-extrabold text-indigo-700">
                    {c.effectiveRegRate}%
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-rose-600">{c.shortChurn}</td>
                  <td className="py-2.5 px-3">
                    {c.avgConversion != null ? `${c.avgConversion}%` : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card-surface p-6 space-y-4">
          <h2 className="font-bold text-slate-900">转正周期与风险干预闭环</h2>
          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-100 flex items-center justify-between">
            <div>
              <div className="text-xs text-indigo-700 font-semibold">平均转正周期</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                入职日期至审批转正天数
                {data.orgBenchmarks?.orgAvgDaysToRegularize !== null &&
                  data.orgBenchmarks?.orgAvgDaysToRegularize !== undefined &&
                  `（全线均值 ${data.orgBenchmarks.orgAvgDaysToRegularize} 天）`}
              </div>
            </div>
            <div className="text-2xl font-extrabold text-indigo-900">
              {data.avgDaysToRegularize !== null && data.avgDaysToRegularize !== undefined
                ? `${data.avgDaysToRegularize}天`
                : "暂无"}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="font-semibold text-slate-700">预警解除率</span>
              <strong className="text-emerald-700 text-sm">
                {data.interventionClosure?.alertClosureRate == null ? "暂无预警" : `${data.interventionClosure.alertClosureRate}%`}
              </strong>
            </div>
            <div className="text-[11px] text-slate-500">
              累计预警 {data.interventionClosure?.alertTotal ?? 0} 条 · 已解除{" "}
              {data.interventionClosure?.alertResolved ?? 0} 条
            </div>
          </div>

          {data.interventionClosure &&
            data.interventionClosure.ticketTotal !== null && (
              <div className="p-3.5 rounded-xl bg-rose-50/50 border border-rose-200/70 space-y-1.5 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-rose-900">新师私密适应求助解决率</span>
                  <strong className="text-rose-700 text-sm">
                    {data.interventionClosure.ticketClosureRate == null ? "暂无求助" : `${data.interventionClosure.ticketClosureRate}%`}
                  </strong>
                </div>
                <div className="text-[11px] text-slate-600">
                  累计求助 {data.interventionClosure.ticketTotal} 条 · 已处理{" "}
                  {data.interventionClosure.ticketHandled} 条 · 已解决{" "}
                  {data.interventionClosure.ticketResolved} 条
                </div>
              </div>
            )}
        </div>
      </div>

      </div>

      {/* 历史离职分析与原因排行 */}
      <div className={`grid grid-cols-1 lg:grid-cols-3 gap-6 ${roleOrder.history}`}>
        <div className="card-surface p-6">
          <h2 className="font-bold text-slate-900 mb-4">历史离职在职时长分布</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={formattedWindows} margin={{ bottom: 8, left: -16, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="shortLabel" interval={0} tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="离职人数" fill="#4f46e5" radius={[8, 8, 0, 0]} barSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-6 overflow-x-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              历史离职人员分布
            </h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
              仅统计已离职人员
            </span>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold">
                <th className="py-2 px-2">学校标签</th>
                <th className="py-2 px-2">离职</th>
                <th className="py-2 px-2">短离</th>
                <th className="py-2 px-2">占比</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.crossBySchool.map((row) => (
                <tr key={row.schoolTag}>
                  <td className="py-2 px-2 font-bold text-slate-900">{row.schoolTag}</td>
                  <td className="py-2 px-2">{row.totalChurn}</td>
                  <td className="py-2 px-2 font-bold text-rose-600">{row.shortChurn}</td>
                  <td className="py-2 px-2 font-bold">{row.shortShareWithinChurn}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card-surface p-6">
          <h2 className="font-bold text-slate-900 mb-4">离职原因排行</h2>
          <div className="space-y-3">
            {data.topReasons.map((r, idx) => (
              <div key={r.reason} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-700">
                    0{idx + 1} {r.reason}
                  </span>
                  <span className="font-bold text-slate-900">{r.count} 人</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${Math.round((r.count / maxReason) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      </div>
      </>}

      {/* 固化追踪指标弹窗 */}
      <ModalPortal open={Boolean(saveModal)} onClose={() => setSaveModal(null)} maxWidth="max-w-lg">
        {saveModal && (
          <form onSubmit={handleConfirmSaveMetric} className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">保存为重点追踪指标</h2>
            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-900">
              {saveModal.previewSummary}
            </div>
            {saveError && (
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
                {saveError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">指标名称 *</label>
                <input
                  required
                  value={saveModal.name}
                  onChange={(e) => setSaveModal({ ...saveModal, name: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-sm font-bold"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">关注方向</label>
                  <select
                    value={saveModal.focusTarget}
                    onChange={(e) =>
                      setSaveModal({
                        ...saveModal,
                        focusTarget: e.target.value as "churn" | "retention",
                      })
                    }
                    className="input-refined w-full px-3 py-2"
                  >
                    <option value="churn">离职或淘汰占比</option>
                    <option value="retention">独立阶段占比</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">指标治理层级</label>
                  <select
                    value={saveModal.scope}
                    disabled={!data.canManageOfficialMetrics}
                    onChange={(e) =>
                      setSaveModal({
                        ...saveModal,
                        scope: e.target.value as "official" | "personal",
                      })
                    }
                    className="input-refined w-full px-3 py-2 disabled:bg-slate-100"
                  >
                    {data.canManageOfficialMetrics && (
                      <option value="official">官方全局标签（反写档案）</option>
                    )}
                    <option value="personal">个人收藏视角（仅本人可见）</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">统计范围</label>
                  <select
                    value={saveModal.cohortScope}
                    onChange={(e) =>
                      setSaveModal({
                        ...saveModal,
                        cohortScope: e.target.value as SaveMetricModalPayload["cohortScope"],
                      })
                    }
                    className="input-refined w-full px-3 py-2"
                  >
                    {data.cohortScopes.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">业务观察备注</label>
                <textarea
                  rows={2}
                  value={saveModal.note}
                  onChange={(e) => setSaveModal({ ...saveModal, note: e.target.value })}
                  placeholder="例如：该特征群前4周需安排导师重点跟进抗压训练"
                  className="input-refined w-full px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSaveModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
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
        {editMetricTarget && (
          <form onSubmit={handleConfirmEditMetric} className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">编辑追踪指标</h2>
            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-900">
              {editMetricTarget.dim1Label} = {editMetricTarget.targetValue1}
              {editMetricTarget.dim2Label && editMetricTarget.targetValue2
                ? ` 且 ${editMetricTarget.dim2Label} = ${editMetricTarget.targetValue2}`
                : ""}
              （当前：{editMetricTarget.cohortScopeLabel} · 创建人 {editMetricTarget.createdBy}）
            </div>
            {editMetricError && (
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
                {editMetricError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">指标名称 *</label>
                <input
                  required
                  value={editMetricForm.name}
                  onChange={(e) => setEditMetricForm({ ...editMetricForm, name: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-sm font-bold"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">主维度 *</label>
                  <select
                    required
                    value={editMetricForm.dimension1}
                    onChange={(e) =>
                      setEditMetricForm({ ...editMetricForm, dimension1: e.target.value })
                    }
                    className="input-refined w-full px-3 py-2"
                  >
                    {data.dimensionCatalog.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">主维度目标分组值 *</label>
                  <input
                    required
                    value={editMetricForm.targetValue1}
                    onChange={(e) =>
                      setEditMetricForm({ ...editMetricForm, targetValue1: e.target.value })
                    }
                    className="input-refined w-full px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">叠加维度（可选）</label>
                  <select
                    value={editMetricForm.dimension2}
                    onChange={(e) =>
                      setEditMetricForm({ ...editMetricForm, dimension2: e.target.value })
                    }
                    className="input-refined w-full px-3 py-2"
                  >
                    <option value="">不叠加（单条件）</option>
                    {data.dimensionCatalog
                      .filter((d) => d.key !== editMetricForm.dimension1)
                      .map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.label}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">叠加维度分组值</label>
                  <input
                    value={editMetricForm.targetValue2}
                    disabled={!editMetricForm.dimension2}
                    onChange={(e) =>
                      setEditMetricForm({ ...editMetricForm, targetValue2: e.target.value })
                    }
                    className="input-refined w-full px-3 py-2 disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">关注方向</label>
                  <select
                    value={editMetricForm.focusTarget}
                    onChange={(e) =>
                      setEditMetricForm({
                        ...editMetricForm,
                        focusTarget: e.target.value as "churn" | "retention",
                      })
                    }
                    className="input-refined w-full px-3 py-2"
                  >
                    <option value="churn">离职或淘汰占比</option>
                    <option value="retention">独立阶段占比</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">指标治理层级</label>
                  <select
                    value={editMetricForm.scope}
                    disabled={!data.canManageOfficialMetrics}
                    onChange={(e) =>
                      setEditMetricForm({
                        ...editMetricForm,
                        scope: e.target.value as "official" | "personal",
                      })
                    }
                    className="input-refined w-full px-3 py-2 disabled:bg-slate-100"
                  >
                    {data.canManageOfficialMetrics && (
                      <option value="official">官方全局标签（反写档案）</option>
                    )}
                    <option value="personal">个人收藏视角（仅本人可见）</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">统计范围</label>
                  <select
                    value={editMetricForm.cohortScope}
                    onChange={(e) =>
                      setEditMetricForm({
                        ...editMetricForm,
                        cohortScope: e.target.value as SaveMetricModalPayload["cohortScope"],
                      })
                    }
                    className="input-refined w-full px-3 py-2"
                  >
                    {data.cohortScopes.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">业务观察备注</label>
                <textarea
                  rows={2}
                  value={editMetricForm.note}
                  onChange={(e) => setEditMetricForm({ ...editMetricForm, note: e.target.value })}
                  placeholder="例如：该特征群前4周需安排导师重点跟进抗压训练"
                  className="input-refined w-full px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditMetricTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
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
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
