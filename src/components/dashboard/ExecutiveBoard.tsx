import { displayStageLabel } from "@/lib/ui-copy";
import { BentoCard, EmptyState, InfoTip, SegmentedTabs } from "@/components/ui/Primitives";
import { FilterToolbar, PageHeaderBar } from "@/components/ui/StandardListPage";
import { CompactStatStrip } from "@/components/ui/CompactStatStrip";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { ProjectBadge } from "@/components/ui/ScopeBadges";
import { getProjectMascot } from "@/lib/illustrations";
import { complaintStatus } from "@/lib/quality";
import { useProjectScope } from "@/components/ProjectScopeContext";
import { CareerBoard } from "./CareerBoard";
import { GapEnrollmentPlanner } from "./GapEnrollmentPlanner";
import { CohortReconciliationTable } from "./CohortReconciliationTable";
import { useBoardFilter } from "./useBoardFilter";
import { useVisit } from "./ListVisit";
import { CoreDataTab, type DashboardOverviewResponse } from "./tabs/CoreDataTab";
import { FollowUpQueueTab } from "./tabs/FollowUpQueueTab";
import { StabilityStructureTab } from "./tabs/StabilityStructureTab";
import type {
  CohortReconciliationLedger,
  GapEnrollmentPlan,
  ReconciliationQualityCheck,
} from "@/lib/recruitment-planning";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, X, UsersRound, ChartSpline, GraduationCap, MessageSquareWarning, Pencil } from "lucide-react";
import { hasStarted, isCalendarDate, retentionDays, retentionLabels, retentionLedger, type retentionAt, type RetentionGroup } from "@/lib/retention";
import { meanConversion } from "@/lib/analytics-engine";
import { summarizeTenureBuckets } from "@/lib/dashboard-insights";
import {
  percentagePointDelta,
  summarizeHiringTargets,
  summarizeTeachingOps,
} from "@/lib/leader-metrics";
import { outcome, previousMonth, type DashboardTeacher } from "@/lib/workbench";
import type { RoleKey } from "@/lib/domain";


type Metric = "started" | "retention" | "regular" | "complaints" | "gaps";
type Task = { label: string; count: number; href: string };
type Window = ReturnType<typeof retentionAt>;
const statuses = ["retained", "left", "pending", "unknown"] as const;
const groups = ["sample", ...statuses] as const;

function percent(value: number | null) {
  return value == null ? "—" : value + "%";
}

function Curve({ values, comparison, index, choose }: {
  values: Window[]; comparison: Window[]; index: number; choose: (i: number) => void;
}) {
  const fillId = useId();
  const x = (i: number) => 10 + i * 20;
  const y = (n: number) => 110 - n;
  function segments(points: Window[], previous: boolean) {
    return points.map(({retention}, i) => {
      const next = points[i + 1]?.retention;
      // Only connect adjacent observations. A missing sample leaves a gap.
      if (retention == null || next == null) return null;
      const mid = (x(i) + x(i + 1)) / 2;
      const path = `M${x(i)} ${y(retention)} C${mid} ${y(retention)} ${mid} ${y(next)} ${x(i + 1)} ${y(next)}`;
      return <g key={i}>
        {!previous && <path d={`${path} V110 H${x(i)} Z`} fill={`url(#${fillId})`} />}
        <path d={path} fill="none" stroke={previous ? "var(--chart-muted)" : "var(--chart-primary)"}
          strokeWidth={previous ? 2 : 3} strokeDasharray={previous ? "5 5" : undefined}
          strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </g>;
    });
  }
  return (
    <div className="relative h-48">
      <svg viewBox="0 0 100 120" preserveAspectRatio="none" className="absolute inset-x-0 top-4 h-32 w-full" aria-hidden>
        <defs><linearGradient id={fillId} x1="0" y1="10" x2="0" y2="110" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--chart-primary-light)" stopOpacity=".32" />
          <stop offset=".55" stopColor="var(--chart-primary-light)" stopOpacity=".14" />
          <stop offset="1" stopColor="var(--chart-primary-light)" stopOpacity=".01" />
        </linearGradient></defs>
        {[10,60,110].map(n => <line key={n} x1="0" x2="100" y1={n} y2={n} stroke="var(--chart-grid)" vectorEffect="non-scaling-stroke"/>)}
        {segments(comparison, true)}{segments(values, false)}
      </svg>
      <div className="absolute inset-0 grid grid-cols-5">
        {values.map((w,i) => <button key={w.days} aria-pressed={index === i} onClick={() => choose(i)}
          aria-label={`${w.days} 天留存 ${percent(w.retention)}，留存 ${w.retained} 人，可统计 ${w.sample} 人`}
          className="relative cursor-pointer rounded-xl transition-colors hover:bg-(--brand-soft)/40 aria-pressed:bg-(--brand-soft)/30 aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-(--brand-soft-border)">
          {comparison[i]?.retention != null && <span style={{top: 16 + y(comparison[i].retention!) * 128/120}} className="absolute left-1/2 size-2 -translate-1/2 rounded-full bg-(--chart-muted)"/>}
          {w.retention != null && <span style={{top: 16 + y(w.retention) * 128/120}}
            className="absolute left-1/2 size-3 -translate-1/2 rounded-full border-2 border-(--surface-card) bg-(--chart-primary) shadow-sm">
            <b className="absolute bottom-3 left-1/2 -translate-x-1/2 text-xs text-brand sm:text-sm">{percent(w.retention)}</b>
          </span>}
          <span className="absolute inset-x-0 bottom-1 text-center text-xs font-bold text-(--page-text)">
            {w.days} 天
            <span className="mt-0.5 block text-[11px] font-normal text-muted">
              {w.sample ? `${w.retained} / ${w.sample}` : w.unknown ? "待核对" : w.pending ? "观察中" : "暂无数据"}
            </span>
          </span>
        </button>)}
      </div>
    </div>
  );
}

export type ExecutiveTab = "core" | "recruitment" | "followup" | "stability";

type ExecutiveExtraProps = {
  /** 档案统计说明卡片（置于标题下方）。 */
  recordQualityNode?: React.ReactNode;
  /** 校长决策首屏精简模式。 */
  compact?: boolean;
  /** 看板标题，项目负责角色可传入项目级标题。 */
  title?: string;
  /** 紧急处理队列（审批/求助/提醒等），由调用方拼装，归入「待办跟进」Tab。 */
  actionQueuesNode?: React.ReactNode;
  /** 风险与追踪内容（重点新师/追踪指标/待补全），由调用方拼装，归入「待办跟进」Tab。 */
  trackingNode?: React.ReactNode;
  /** 待办跟进 Tab 上的角标数量。 */
  trackingBadge?: number;
  /** 默认停留的 Tab；页面可据此从 ProjectBoard 旧待办入口直达待办跟进。 */
  initialTab?: ExecutiveTab;
  /** 传给待办队列的当前角色与权限上下文。 */
  role?: RoleKey;
  approve?: boolean;
  manageMentors?: boolean;
  managePractice?: boolean;
  early?: number;
  late?: number;
  /** 年度目标接口失败/加载状态：失败时绝不回退为 0 目标。 */
  targetsError?: string | null;
  targetsLoading?: boolean;
  onRetryTargets?: () => void;
};

export type AnalyticsFunnel = {
  admissions?: { confirmed?: number; withdrawn?: number; pendingOrStarted?: number };
  funnel?: Array<{ stage: string; count: number }>;
};

export type ProjectTargetRecord = {
  id?: string;
  project: string;
  fiscalYear?: number;
  hiringTargetCount: number;
  currentStagePlanPct?: number | null;
  targetOnboardRate?: number | null;
  targetRetention90?: number | null;
  targetChurnRate?: number | null;
  yoyOnboardCount?: number | null;
  yoyRetention90?: number | null;
  yoyRenewalRate?: number | null;
  prevMonthRetention90?: number | null;
  prevPeriodLabel?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | Date | null;
};

type TargetFormState = {
  hiringTargetCount: string;
  currentStagePlanPct: string;
  targetOnboardRate: string;
  targetRetention90: string;
  targetChurnRate: string;
  yoyOnboardCount: string;
  yoyRetention90: string;
  yoyRenewalRate: string;
  prevMonthRetention90: string;
  prevPeriodLabel: string;
};

function targetFormFrom(target: ProjectTargetRecord | undefined, fiscalYear: number): TargetFormState {
  const numeric = (value: number | null | undefined) =>
    value == null || !Number.isFinite(Number(value)) ? "" : String(value);
  return {
    hiringTargetCount: String(target?.hiringTargetCount ?? 0),
    currentStagePlanPct: String(target?.currentStagePlanPct ?? 50),
    targetOnboardRate: numeric(target?.targetOnboardRate),
    targetRetention90: numeric(target?.targetRetention90),
    targetChurnRate: numeric(target?.targetChurnRate),
    yoyOnboardCount: numeric(target?.yoyOnboardCount),
    yoyRetention90: numeric(target?.yoyRetention90),
    yoyRenewalRate: numeric(target?.yoyRenewalRate),
    prevMonthRetention90: numeric(target?.prevMonthRetention90),
    prevPeriodLabel: target?.prevPeriodLabel ?? "",
  };
}

export function ExecutiveBoard({ teachers, today, tasks, projects, viewerId, projectTargets = [], canEditTargets = false, probationReviewEnabled = false, onTargetSaved, recordQualityNode, compact = false, title = "新师数据看板", actionQueuesNode, trackingNode, trackingBadge, initialTab = "core", role, approve = true, manageMentors = true, managePractice = true, early = 14, late = 7, targetsError = null, targetsLoading = false, onRetryTargets }: {
  teachers: DashboardTeacher[]; today: string; tasks: Task[]; projects: string[]; compact?: boolean;
  analyticsFunnel?: AnalyticsFunnel; viewerId?: string;
  projectTargets?: ProjectTargetRecord[]; canEditTargets?: boolean;
  probationReviewEnabled?: boolean;
  onTargetSaved?: (target: ProjectTargetRecord) => void | Promise<void>;
} & ExecutiveExtraProps) {
  const { selectedProject, setSelectedProject, hasProvider, canSwitch } = useProjectScope();
  const singleProject = projects.length === 1 ? projects[0] : "";
  const project = hasProvider
    ? selectedProject !== "全部"
      ? selectedProject
      : singleProject
    : singleProject;
  const setProject = (next: string) => {
    setSelectedProject(next || "全部");
  };
  const [point, setPoint] = useBoardFilter<string>("dayIndex", ["0", "1", "2", "3", "4"], "4");
  const index = Number(point);
  const [detail, setDetail] = useBoardFilter<Metric | "">("executiveMetric", ["", "started", "retention", "regular", "complaints", "gaps"], "");
  const [boardTab, setBoardTab] = useBoardFilter<ExecutiveTab>("executiveTab",
    ["core", "recruitment", "followup", "stability"], initialTab);
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [overviewAttempt, retryOverview] = useState(0);
  const [recruitmentData, setRecruitmentData] = useState<{
    gapPlan: GapEnrollmentPlan;
    ledger: CohortReconciliationLedger;
    qualityChecks: ReconciliationQualityCheck[];
  } | null>(null);
  const [recruitmentLoading, setRecruitmentLoading] = useState(false);
  const [recruitmentError, setRecruitmentError] = useState<string | null>(null);
  const [recruitmentAttempt, retryRecruitment] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setOverviewLoading(true);
    setOverviewError(null);
    setOverview(null);
    const query = project && project !== "全部"
      ? `?project=${encodeURIComponent(project)}`
      : "";
    fetch(`/api/dashboard/overview${query}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            data && typeof data.error === "string" && data.error
              ? data.error
              : "核心数据加载失败，请稍后重试。";
          throw new Error(message);
        }
        if (!cancelled) {
          setOverview(data as DashboardOverviewResponse);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setOverviewError(
          error instanceof Error && error.message
            ? error.message
            : "核心数据加载失败，请稍后重试。"
        );
      })
      .finally(() => {
        if (!cancelled) setOverviewLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [project, viewerId, today, overviewAttempt]);

  // 招培测算 Tab 首次进入时再拉取，按项目与年度过滤。
  useEffect(() => {
    if (boardTab !== "recruitment") return;
    const controller = new AbortController();
    let cancelled = false;
    setRecruitmentLoading(true);
    setRecruitmentError(null);
    setRecruitmentData(null);
    const query = new URLSearchParams();
    if (project && project !== "全部") query.set("project", project);
    query.set("fiscalYear", String(Number(today.slice(0, 4))));
    fetch(`/api/recruitment-ledger?${query.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            data && typeof data.error === "string" && data.error
              ? data.error
              : "招培测算数据加载失败，请稍后重试。";
          throw new Error(message);
        }
        if (!cancelled && data && data.gapPlan && data.ledger) {
          setRecruitmentData({
            gapPlan: data.gapPlan as GapEnrollmentPlan,
            ledger: data.ledger as CohortReconciliationLedger,
            qualityChecks: Array.isArray(data.qualityChecks)
              ? (data.qualityChecks as ReconciliationQualityCheck[])
              : [],
          });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setRecruitmentError(
          error instanceof Error && error.message
            ? error.message
            : "招培测算数据加载失败，请稍后重试。"
        );
      })
      .finally(() => {
        if (!cancelled) setRecruitmentLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardTab, project, viewerId, today, recruitmentAttempt]);
  // 曲线上的选中点只是预览；必须点“查看名单”才更换已打开名单的观察期。
  const [rosterDays, setRosterDays] = useBoardFilter("executiveRosterDays", retentionDays.map(String), "90");
  const [subgroup, setSubgroup] = useBoardFilter<RetentionGroup>("executiveRetentionGroup", groups, "sample");
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterPage, setRosterPage] = useState(1);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [savedTargets, setSavedTargets] = useState<ProjectTargetRecord[]>(projectTargets);
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [targetModalProject, setTargetModalProject] = useState("");
  const [targetForm, setTargetForm] = useState<TargetFormState>(() => targetFormFrom(undefined, Number(today.slice(0, 4))));
  const [targetError, setTargetError] = useState("");
  const [targetSaving, setTargetSaving] = useState(false);
  useEffect(() => {
    setSavedTargets(projectTargets);
  }, [projectTargets]);

  const started = useMemo(() => teachers.filter(t => hasStarted(t, today)), [teachers, today]);
  const months = [...new Set(started.map(t => t.onboardDate!.slice(0,7)))].sort().reverse();
  // 同一授权访问中，若最后一人离开所选月份，保持空名单，不能静默退回全部月份。
  const savedMonth = useVisit()?.filters.month;
  const emptyMonth = savedMonth && isCalendarDate(`${savedMonth}-01`) &&
    savedMonth <= today.slice(0, 7) && !months.includes(savedMonth) ? savedMonth : "";
  const [month, setMonth] = useBoardFilter("month", ["", ...months, ...(emptyMonth ? [emptyMonth] : [])], "");
  useEffect(() => {
    setRosterSearch("");
    setRosterPage(1);
  }, [detail, rosterDays, subgroup, month, project]);
  const lastMonth = previousMonth(month);
  const period = useMemo(() => started.filter(t => !month || t.onboardDate!.startsWith(month)), [month, started]);
  const group = useMemo(() => period.filter(t => !project || t.project === project), [period, project]);
  const stats = useMemo(() => outcome(group, today), [group, today]);
  const baseline = useMemo(() => project ? outcome(period, today).windows : month ?
    outcome(started.filter(t => t.onboardDate!.startsWith(lastMonth)), today).windows : [],
    [project, period, month, lastMonth, started, today]);
  const baseName = project ? "同期全线" : lastMonth;
  const current = stats.windows[index];
  const base = baseline[index];
  const delta = current.retention != null && base?.retention != null ? Number((current.retention - base.retention).toFixed(1)) : null;
  const headline = useMemo(() => retentionLedger(group, 90, today), [group, today]);
  const windowDays = detail === "retention" ? Number(rosterDays) : 90;
  const ledger = useMemo(() => windowDays === 90 ? headline : retentionLedger(group, windowDays, today),
    [headline, group, today, windowDays]);
  const { retained, sample, retention, pending, unknown } = headline.stats;
  const projectRows = useMemo(
    () => (project ? teachers.filter((t) => t.project === project) : teachers),
    [teachers, project]
  );
  const tenureBuckets = useMemo(() => summarizeTenureBuckets(projectRows, today), [projectRows, today]);
  const fiscalYear = Number(today.slice(0, 4));
  const visibleProjects = useMemo(
    () =>
      Array.from(new Set((project ? [project] : projects).filter((value) => Boolean(value)))),
    [project, projects]
  );
  const annualTargets = useMemo(
    () =>
      savedTargets.filter(
        (target) => Number(target.fiscalYear ?? fiscalYear) === fiscalYear
      ),
    [savedTargets, fiscalYear]
  );
  const scopeTargets = useMemo(
    () =>
      annualTargets.filter(
        (target) => !project || target.project === project
      ),
    [annualTargets, project]
  );
  const effectiveTargets = useMemo(() => {
    const byProject = new Map(annualTargets.map((target) => [target.project, target]));
    return visibleProjects.flatMap((name) => {
      const hit = byProject.get(name);
      return hit ? [hit] : [];
    });
  }, [annualTargets, visibleProjects]);
  const hiringSummary = useMemo(
    () =>
      summarizeHiringTargets(
        teachers,
        effectiveTargets,
        fiscalYear,
        today,
        project || undefined
      ),
    [teachers, effectiveTargets, fiscalYear, today, project]
  );
  const actualOnboardedByProject = useMemo(() => {
    const map = new Map<string, number>();
    const year = String(fiscalYear);
    for (const teacher of teachers) {
      if (!hasStarted(teacher, today)) continue;
      if (!teacher.onboardDate || !isCalendarDate(teacher.onboardDate)) continue;
      if (!teacher.onboardDate.startsWith(year)) continue;
      map.set(teacher.project, (map.get(teacher.project) ?? 0) + 1);
    }
    return map;
  }, [teachers, today, fiscalYear]);
  const hiringRows = useMemo(
    () =>
      visibleProjects.map((name) => {
        const row = hiringSummary.projects.find((item) => item.project === name);
        const configured = annualTargets.some((target) => target.project === name);
        return {
          configured,
          project: name,
          targetCount: row?.targetCount ?? 0,
          actualOnboarded: row?.actualOnboarded ?? actualOnboardedByProject.get(name) ?? 0,
          gap: row?.gap ?? 0,
          achieveRate: row?.achieveRate ?? null,
          planPct: row?.planPct ?? null,
        };
      }),
    [visibleProjects, hiringSummary.projects, annualTargets, actualOnboardedByProject]
  );
  const teachingOps = useMemo(() => summarizeTeachingOps(projectRows, today), [projectRows, today]);
  const targetBaseline = (field: keyof ProjectTargetRecord): number | null => {
    const values = scopeTargets
      .map((target) => target[field])
      .map((value) => (typeof value === "number" && Number.isFinite(value) ? value : null))
      .filter((value): value is number => value !== null);
    if (!values.length) return null;
    return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1));
  };
  const yoyRetentionBase = targetBaseline("yoyRetention90");
  const prevMonthRetentionBase = targetBaseline("prevMonthRetention90");
  const yoyRenewalBase = targetBaseline("yoyRenewalRate");
  const retentionYoyDelta = percentagePointDelta(retention, yoyRetentionBase);
  const retentionMomDelta = percentagePointDelta(retention, prevMonthRetentionBase);
  const renewalYoyDelta = percentagePointDelta(teachingOps.avgLongRenewalRate, yoyRenewalBase);
  const comparedPeriodLabel =
    scopeTargets.find((target) => target.prevPeriodLabel)?.prevPeriodLabel || "上期";
  const comparisonItems = [
    {
      key: "retention-yoy",
      label: "90 天留存率 · 较去年同期",
      current: retention,
      base: yoyRetentionBase,
      delta: retentionYoyDelta,
    },
    {
      key: "retention-prev",
      label: `90 天留存率 · 较${comparedPeriodLabel}`,
      current: retention,
      base: prevMonthRetentionBase,
      delta: retentionMomDelta,
    },
    {
      key: "renewal-yoy",
      label: "长续班率 · 较去年同期",
      current: teachingOps.avgLongRenewalRate,
      base: yoyRenewalBase,
      delta: renewalYoyDelta,
    },
  ];
  const kpis = [
    { id: "started", icon: UsersRound, label: "实际入职", value: group.length, hint: `其中试用期 ${group.filter(t => t.stage === "项目试用期").length} 人` },
    { id: "regular", icon: GraduationCap, label: "当前独立阶段", value: stats.regular.length, hint: probationReviewEnabled ? (stats.days == null ? "暂无转正周期" : `平均 ${stats.days} 天转正（${stats.dated} 人）`) : "已进入独立授课阶段" },
    { id: "complaints", icon: MessageSquareWarning, label: `${stats.reportMonth} 已报客诉人数`,
      value: stats.complaints.length || (stats.expected.length && !stats.gaps.length ? 0 : "—"),
      hint: stats.expected.length ? `两项填齐 ${stats.reports} / ${stats.expected.length} 人` : "暂无应填月报" },
  ] as const;
  const selectedRows = detail === "retention" ? ledger.groups[subgroup] : detail ? stats[detail] : [];
  const rosterNeedsSearch = selectedRows.length > 12;
  const rosterKeyword = rosterSearch.trim().toLowerCase();
  const visibleRosterRows = rosterNeedsSearch && rosterKeyword
    ? selectedRows.filter(t => t.name.toLowerCase().includes(rosterKeyword))
    : selectedRows;
  const rosterTotalPages = Math.max(1, Math.ceil(visibleRosterRows.length / 15));
  const rosterSafePage = Math.min(rosterPage, rosterTotalPages);
  const rosterPageRows = visibleRosterRows.slice((rosterSafePage - 1) * 15, rosterSafePage * 15);
  const selectedTitle = detail === "retention" ? `${windowDays} 天留存构成 · ${retentionLabels[subgroup]}`
    : detail === "gaps" ? `${stats.reportMonth} 客诉待核对` : kpis.find(k => k.id === detail)?.label;
  const scope = `项目范围：${project || "全部可见项目"} · 入职月份：${month || "全部"}`;
  const cutoff = `截至 ${today} 北京时间零点`;
  const pendingTasks = tasks.filter(task => task.count > 0);
  const pendingTaskTotal = pendingTasks.reduce((sum, task) => sum + task.count, 0);
  const activePillProject = hasProvider
    ? selectedProject !== "全部"
      ? selectedProject
      : ""
    : "";
  const tenureItems = [
    { key: "archived", label: "建档总数", value: tenureBuckets.totalArchived, infoTip: "含未入职档案" },
    { key: "oneYear", label: "1 年内入职", value: tenureBuckets.withinOneYear, infoTip: "入职满 365 天内" },
    { key: "halfYear", label: "半年内入职", value: tenureBuckets.withinHalfYear, infoTip: "入职满 180 天内" },
    { key: "d30", label: "近 30 天入职", value: tenureBuckets.within30Days, infoTip: "最近 30 天新入职" },
    {
      key: "left30",
      label: "近 30 天离开",
      value: tenureBuckets.leftLast30Days,
      tone: "danger" as const,
      infoTip: `其中入职 30 天内离开 ${tenureBuckets.recentLeftWithin30DaysOfJoin} 人`,
    },
  ];
  const isOpen = (days: number, key: RetentionGroup = "sample") =>
    detail === "retention" && windowDays === days && subgroup === key;

  function toggleRoster(button: HTMLButtonElement, metric: Metric, days = 90, key: RetentionGroup = "sample") {
    if (metric === "retention" ? isOpen(days, key) : detail === metric) {
      setDetail("");
      return;
    }
    opener.current = button;
    if (metric === "retention") {
      setRosterDays(String(days));
      setSubgroup(key);
    }
    setDetail(metric);
    requestAnimationFrame(() => {
      const list = document.getElementById("outcome-roster");
      list?.focus({ preventScroll: true });
      list?.scrollIntoView({ block: "start" });
    });
  }

  function closeRoster() {
    setDetail("");
    const target = opener.current?.isConnected ? opener.current :
      document.querySelector<HTMLButtonElement>(`[data-outcome-metric="${detail}"]`);
    target?.focus();
  }

  const editableProjects = visibleProjects.length ? visibleProjects : projects;

  function openTargetModal(projectName?: string) {
    const initialProject =
      projectName ||
      project ||
      editableProjects[0] ||
      annualTargets[0]?.project ||
      "";
    const current = savedTargets.find(
      (target) =>
        target.project === initialProject && Number(target.fiscalYear ?? fiscalYear) === fiscalYear
    );
    setTargetModalProject(initialProject);
    setTargetForm(targetFormFrom(current, fiscalYear));
    setTargetError("");
    setTargetModalOpen(true);
  }

  function selectTargetProject(nextProject: string) {
    setTargetModalProject(nextProject);
    const current = savedTargets.find(
      (target) =>
        target.project === nextProject && Number(target.fiscalYear ?? fiscalYear) === fiscalYear
    );
    setTargetForm(targetFormFrom(current, fiscalYear));
    setTargetError("");
  }

  function updateTargetField(field: keyof TargetFormState, value: string) {
    setTargetForm((prev) => ({ ...prev, [field]: value }));
  }

  async function saveTarget(event: React.FormEvent) {
    event.preventDefault();
    if (targetSaving) return;
    setTargetError("");
    const parseInteger = (raw: string, label: string, min: number, max: number) => {
      const value = raw.trim();
      if (!/^\d+$/.test(value)) throw new Error(`${label}应为整数。`);
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
        throw new Error(`${label}应在 ${min} 至 ${max} 之间。`);
      }
      return parsed;
    };
    const parseRate = (raw: string, label: string) => {
      const value = raw.trim();
      if (!value) return null;
      if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`${label}应为 0 至 100 之间的数字，或留空。`);
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        throw new Error(`${label}应为 0 至 100 之间的数字，或留空。`);
      }
      return parsed;
    };
    try {
      if (!targetModalProject) throw new Error("请选择要维护的项目。");
      const hiringTargetCount = parseInteger(targetForm.hiringTargetCount, "招聘目标人数", 0, 2147483647);
      const currentStagePlanPct = parseInteger(targetForm.currentStagePlanPct, "当前阶段计划进度", 0, 100);
      const yoyOnboardRaw = targetForm.yoyOnboardCount.trim();
      const yoyOnboardCount = yoyOnboardRaw
        ? parseInteger(yoyOnboardRaw, "去年同期入职人数", 0, 2147483647)
        : null;
      const currentTarget = savedTargets.find(
        (target) =>
          target.project === targetModalProject &&
          Number(target.fiscalYear ?? fiscalYear) === fiscalYear
      );
      const expectedUpdatedAt = currentTarget?.updatedAt
        ? new Date(currentTarget.updatedAt).toISOString()
        : undefined;
      const payload = {
        project: targetModalProject,
        fiscalYear,
        hiringTargetCount,
        currentStagePlanPct,
        targetOnboardRate: parseRate(targetForm.targetOnboardRate, "入职率目标"),
        targetRetention90: parseRate(targetForm.targetRetention90, "90 天留存率目标"),
        targetChurnRate: parseRate(targetForm.targetChurnRate, "流失率目标"),
        yoyOnboardCount,
        yoyRetention90: parseRate(targetForm.yoyRetention90, "去年同期 90 天留存率"),
        yoyRenewalRate: parseRate(targetForm.yoyRenewalRate, "去年同期续班率"),
        prevMonthRetention90: parseRate(targetForm.prevMonthRetention90, "上期 90 天留存率"),
        prevPeriodLabel: targetForm.prevPeriodLabel.trim(),
        ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
      };
      setTargetSaving(true);
      const response = await fetch("/api/dashboard/targets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.target) {
        setTargetError(
          typeof data?.error === "string" && data.error
            ? data.error
            : "目标没有保存成功，请核对后重试。"
        );
        return;
      }
      const saved = data.target as ProjectTargetRecord;
      setSavedTargets((prev) => {
        const exists = prev.some(
          (item) =>
            item.project === saved.project &&
            Number(item.fiscalYear ?? fiscalYear) === Number(saved.fiscalYear ?? fiscalYear)
        );
        return exists
          ? prev.map((item) =>
              item.project === saved.project &&
              Number(item.fiscalYear ?? fiscalYear) === Number(saved.fiscalYear ?? fiscalYear)
                ? saved
                : item
            )
          : [...prev, saved];
      });
      await onTargetSaved?.(saved);
      retryOverview((value) => value + 1);
      retryRecruitment((value) => value + 1);
      setTargetModalOpen(false);
    } catch (error) {
      setTargetError(error instanceof Error ? error.message : "目标没有保存成功，请核对后重试。");
    } finally {
      setTargetSaving(false);
    }
  }

  return (
    <div className="space-y-4 tabular-nums">
      <PageHeaderBar
        title={title || "新师数据看板"}
        meta={recordQualityNode}
        infoTip={`留存统计截至 ${today} 北京时间零点`}
        actions={
          <>
            {canEditTargets && !targetsError && (
              <button
                type="button"
                onClick={() => openTargetModal()}
                className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold"
              >
                <Pencil size={13} aria-hidden /> 维护目标
              </button>
            )}
            <Link
              href="/analytics"
              className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold"
            >
              人才分析 <ArrowUpRight size={15} aria-hidden />
            </Link>
          </>
        }
      />
      <SegmentedTabs<ExecutiveTab>
        ariaLabel="新师数据看板分区"
        value={boardTab}
        onChange={setBoardTab}
        size="sm"
        options={[
          { value: "core", label: "核心数据" },
          { value: "recruitment", label: "招培测算" },
          { value: "followup", label: "待办跟进", badge: trackingBadge ? trackingBadge : undefined },
          { value: "stability", label: "稳定性" },
        ]}
      />
      {boardTab !== "followup" && (
        <FilterToolbar
          right={
            boardTab === "recruitment" ? null : (
              <>
                <select
                  aria-label="入职月份"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="select-refined h-8 !w-auto !px-2.5 !py-0 text-xs font-medium"
                >
                  <option value="">全部月份</option>
                  {emptyMonth && <option value={emptyMonth}>{emptyMonth} 入职（无记录）</option>}
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {m} 入职
                    </option>
                  ))}
                </select>
              </>
            )
          }
          onReset={
            month || activePillProject
              ? () => {
                  setMonth("");
                  if (activePillProject) setProject("");
                }
              : undefined
          }
          resetActive={Boolean(month || activePillProject)}
        >
          {projects.length > 1 && canSwitch && (
            <div
              role="group"
              aria-label="按项目筛选"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                aria-pressed={!activePillProject}
                onClick={() => setProject("")}
                className={`inline-flex h-8 cursor-pointer items-center rounded-full border px-2.5 text-xs font-semibold transition-colors ${
                  !activePillProject
                    ? "border-(--brand-color) bg-(--brand-soft) text-brand"
                    : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                }`}
              >
                全部
              </button>
              {projects.map((p) => {
                const active = activePillProject === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setProject(p)}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-(--brand-color) bg-(--brand-soft) text-brand"
                        : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                    }`}
                  >
                    <ProjectBadge project={p} size="xs" />
                  </button>
                );
              })}
            </div>
          )}
        </FilterToolbar>
      )}
      {boardTab !== "followup" && boardTab !== "recruitment" && emptyMonth && month === emptyMonth &&
        <p role="status" className="text-xs text-secondary">{month} 暂无入职记录</p>}
      {boardTab === "core" && <>
      <CompactStatStrip ariaLabel="核心人数总览" items={tenureItems} />
      {compact ? (
        <>
          <CompactStatStrip
            ariaLabel="留存与待办"
            items={[
              {
                key: "retention",
                label: "90 天留存率",
                value: percent(retention),
                tone: "brand",
                infoTip: `留存 ${retained} / 可统计 ${sample} 人 · 暂不纳入 ${pending + unknown} 人`,
                onClick: () => setBoardTab("stability"),
              },
              {
                key: "todo",
                label: "当前待办",
                value: pendingTaskTotal,
                unit: "项",
                tone: pendingTaskTotal > 0 ? "warm" : "default",
                infoTip: pendingTasks.length
                  ? pendingTasks.map((task) => `${task.label} ${task.count}`).join(" · ")
                  : "暂无待办",
                onClick: () => setBoardTab("followup"),
              },
            ]}
          />
          <CoreDataTab
            compact
            overview={overview}
            loading={overviewLoading}
            error={overviewError}
            onRetry={() => retryOverview((value) => value + 1)}
            fiscalYear={fiscalYear}
            targetsError={targetsError}
            targetsLoading={targetsLoading}
            onRetryTargets={onRetryTargets}
            canEditTargets={canEditTargets}
            onOpenTargetModal={() => openTargetModal()}
            hiringSummary={
              targetsError
                ? null
                : {
                    totalGap: hiringSummary.totalGap,
                    totalTarget: hiringSummary.totalTarget,
                    totalActualOnboarded: hiringSummary.totalActualOnboarded,
                  }
            }
          />
        </>
      ) : (
        <>
          {pendingTasks.length > 0 && (
            <nav aria-label="当前待办" className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-secondary">当前待办</span>
              {pendingTasks.map((task) => (
                <Link
                  key={task.label}
                  href={task.href}
                  className="surface-subtle inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors hover:border-(--brand-color)"
                >
                  {task.label} <b className="text-brand tabular-nums">{task.count}</b>
                </Link>
              ))}
            </nav>
          )}
          {!targetsError && (
            <div className="flex flex-wrap items-center gap-1.5">
              {comparisonItems.map((item) => (
                <span
                  key={item.key}
                  className="surface-subtle inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] text-secondary"
                >
                  <span className="font-semibold">{item.label}</span>
                  <b
                    className={
                      item.base == null || item.delta == null
                        ? "text-muted"
                        : item.delta > 0
                          ? "text-(--growth-text)"
                          : item.delta < 0
                            ? "text-(--danger-text)"
                            : "text-(--page-text)"
                    }
                  >
                    {item.base == null
                      ? "待补基期"
                      : item.current == null || item.delta == null
                        ? "—"
                        : `${item.delta > 0 ? "+" : ""}${item.delta}pt`}
                  </b>
                </span>
              ))}
              <InfoTip
                label="同比环比说明"
                content={<p>差值以百分点计，缺少基期时显示待补基期。</p>}
              />
            </div>
          )}
          <CoreDataTab
            compact={false}
            overview={overview}
            loading={overviewLoading}
            error={overviewError}
            onRetry={() => retryOverview((value) => value + 1)}
            fiscalYear={fiscalYear}
            targetsError={targetsError}
            targetsLoading={targetsLoading}
            onRetryTargets={onRetryTargets}
            hideProjectComparison={visibleProjects.length <= 1}
            canEditTargets={canEditTargets}
            onOpenTargetModal={() => openTargetModal()}
            hiringSummary={
              targetsError
                ? null
                : {
                    totalGap: hiringSummary.totalGap,
                    totalTarget: hiringSummary.totalTarget,
                    totalActualOnboarded: hiringSummary.totalActualOnboarded,
                  }
            }
          />
        </>
      )}
      </>}
      {boardTab === "recruitment" && (
        <div className="space-y-4">
          <GapEnrollmentPlanner
            plan={recruitmentData?.gapPlan ?? null}
            fiscalYear={fiscalYear}
            loading={recruitmentLoading}
            error={recruitmentError}
            onRetry={() => retryRecruitment((value) => value + 1)}
            canEditTargets={canEditTargets}
            onOpenTargetModal={() => openTargetModal()}
          />
          <CohortReconciliationTable
            ledger={recruitmentData?.ledger ?? null}
            qualityChecks={recruitmentData?.qualityChecks ?? []}
            loading={recruitmentLoading}
            error={recruitmentError}
            onRetry={() => retryRecruitment((value) => value + 1)}
          />
        </div>
      )}
      {boardTab === "followup" && (
        <FollowUpQueueTab
          teachers={teachers}
          today={today}
          projects={project ? [project] : projects}
          tasks={tasks}
          role={role}
          approve={approve}
          manageMentors={manageMentors}
          managePractice={managePractice}
          early={early}
          late={late}
          actionQueuesNode={actionQueuesNode}
          trackingNode={trackingNode}
        />
      )}
      {boardTab === "stability" && <>
      <section id="outcome-metrics" className="scroll-mt-24 space-y-4">
        <div className="grid items-stretch gap-3 xl:grid-cols-[1.05fr_1fr]">
          <BentoCard tone="brand" className="flex min-w-0 flex-col justify-between gap-3">
            <button type="button" data-outcome-metric="retention" aria-expanded={isOpen(90)}
              onClick={e => toggleRoster(e.currentTarget, "retention")}
              className="group w-full cursor-pointer rounded-lg text-left">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-semibold"><ChartSpline size={18} aria-hidden className="text-brand"/>90 天留存率</span>
                <span className="flex items-center gap-1 text-sm font-semibold text-brand group-hover:underline">
                  {isOpen(90) ? "收起名单" : sample ? `查看 ${sample} 人` : "查看构成"}
                  <ChevronRight size={16} aria-hidden className="group-aria-expanded:rotate-90" />
                </span>
              </span>
              <span className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <strong className="text-4xl tracking-tight text-brand sm:text-5xl">{percent(retention)}</strong>
                <span className="text-sm font-medium">{sample ? `留存 ${retained} / 可统计 ${sample} 人`
                  : !group.length ? "暂无已入职记录" : pending && !unknown ? "入职均未满 90 天" : "暂时无人可统计"}</span>
              </span>
            </button>
            <div className="border-t border-(--brand-soft-border) pt-3">
              <p className="text-xs leading-5 text-secondary">{group.length
                ? `实际入职 ${group.length} 人 · 暂不纳入 ${pending + unknown} 人（观察中或待核对）`
                : "请切换项目或入职月份查看。"}</p>
              <div role="group" aria-label="直接查看 90 天分组名单" className="mt-1 grid grid-cols-2 gap-x-2 sm:grid-cols-4">
                {statuses.map(key => <button key={key} type="button" data-retention-shortcut={key}
                  aria-expanded={isOpen(90, key)} onClick={e => toggleRoster(e.currentTarget, "retention", 90, key)}
                  className="flex min-h-11 cursor-pointer flex-wrap items-center gap-1 rounded-lg px-1 text-sm hover:bg-(--surface-card) aria-expanded:bg-(--surface-card) aria-expanded:text-brand">
                  {retentionLabels[key]} <b>{headline.groups[key].length}</b><ChevronRight size={14} aria-hidden className="text-brand" />
                </button>)}
              </div>
            </div>
          </BentoCard>
          <BentoCard padding="none" className="flex min-w-0 flex-col divide-y divide-(--border-subtle) px-4 sm:px-5">
            {kpis.map(k => <button key={k.id} type="button" data-outcome-metric={k.id} aria-expanded={detail === k.id}
              onClick={e => toggleRoster(e.currentTarget, k.id)}
              className="group flex min-h-14 w-full flex-1 cursor-pointer items-center justify-between gap-2 py-2 text-left hover:text-brand aria-expanded:text-brand">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="inline-flex items-center gap-2 text-sm font-semibold"><k.icon size={16} aria-hidden className="shrink-0 text-brand"/>{k.label}</span>
                <span className="text-xs leading-5 text-secondary">{k.hint}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-xl font-bold">
                {k.value}<ChevronRight size={15} className="text-brand group-aria-expanded:rotate-90" aria-hidden/>
              </span>
            </button>)}
            <div className="flex min-h-11 items-center justify-between gap-2 text-xs">
              <button type="button" data-outcome-metric="gaps" className="min-h-11 cursor-pointer font-semibold text-brand hover:underline"
                aria-expanded={detail === "gaps"} onClick={e => toggleRoster(e.currentTarget, "gaps")}>
                客诉待核对 {stats.gaps.length} 人 · {detail === "gaps" ? "收起" : "查看名单"}
              </button>
              <InfoTip label="查看客诉统计说明" content={<p>统计上月底前已入职且目前在试用或独立阶段的教师。漏填一项且另一项有客诉时，两份名单均列出。</p>} />
            </div>
          </BentoCard>
        </div>
        {detail && <section id="outcome-roster" data-visit-list="executive" tabIndex={-1}
          className="card-surface min-w-0 scroll-mt-24 px-4 pb-2 sm:px-5" aria-label="指标名单">
          <div className="sticky top-16 z-10 flex items-start justify-between gap-2 border-b border-(--border-subtle) bg-(--surface-card) py-3">
            <div className="min-w-0">
              <h2 aria-live="polite" className="font-semibold">{selectedTitle} · {selectedRows.length} 人</h2>
              <p className="mt-1 wrap-anywhere text-xs leading-5 text-secondary">
                {scope}{detail === "retention" && ` · ${cutoff}`}
              </p>
            </div>
            <button type="button" aria-label="关闭名单" className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-(--surface-hover)" onClick={closeRoster}><X size={18} aria-hidden/></button>
          </div>
          {detail === "retention" && <div className="space-y-2 py-3">
            <div role="group" aria-label={`${windowDays} 天名单分组`} className="flex flex-wrap gap-1.5">
              {groups.map(key => <button key={key} type="button" data-retention-group={key}
                onClick={() => setSubgroup(key)} aria-pressed={subgroup === key}
                className="min-h-11 cursor-pointer rounded-xl border border-(--border-subtle) px-2.5 text-sm hover:bg-(--surface-hover) aria-pressed:border-(--brand-color) aria-pressed:bg-(--brand-soft) aria-pressed:text-brand aria-pressed:font-bold">
                {retentionLabels[key]} <b>{ledger.groups[key].length}</b>
              </button>)}
            </div>
            <InfoTip
              label="名单分组说明"
              align="left"
              content={
                subgroup === "pending"
                  ? `即使已离开，也等入职满 ${windowDays} 天后再统计。`
                  : subgroup === "unknown"
                    ? "这些档案的离职日期待核对，暂不计算留存率。"
                    : "可统计的人包括期末留存和期内离开。观察中和待核对的人不计入。"
              }
            />
          </div>}
          {rosterNeedsSearch && (
            <div className="flex flex-wrap items-center gap-2 border-b border-(--border-subtle) py-2">
              <input
                type="search"
                value={rosterSearch}
                onChange={e => {
                  setRosterSearch(e.target.value);
                  setRosterPage(1);
                }}
                placeholder="按姓名搜索名单"
                aria-label="按姓名搜索名单"
                className="input-refined min-h-9 min-w-0 flex-1 px-3 py-1.5 text-xs"
              />
              <span className="text-xs text-muted">
                共 {selectedRows.length} 人{rosterKeyword ? `，筛出 ${visibleRosterRows.length} 人` : ""}
              </span>
            </div>
          )}
          <div className="divide-y divide-(--border-subtle)">
            {rosterPageRows.map(t => {
              const result = detail === "retention" ? ledger.byId.get(t.id) : undefined;
              const report = stats.reportFor(t);
              const hireProject = t.career?.hireProject;
              return <Link key={t.id} data-retention-status={result?.group} prefetch={false}
                className="group flex min-h-14 scroll-mt-44 items-center gap-2 rounded-md py-3 text-sm hover:bg-(--surface-hover)"
                href={`/teachers/${t.id}?tab=${detail === "gaps" ? "mentor" : detail === "complaints" ? (probationReviewEnabled ? "probation" : "mentor") : detail === "regular" ? (probationReviewEnabled ? "probation" : "profile") : "profile"}`}>
                <span className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <strong className="wrap-anywhere text-brand group-hover:underline">{t.name}</strong>
                    <ProjectBadge project={t.project} size="xs" className="max-w-full whitespace-normal! wrap-anywhere"/>
                    <span className="text-xs text-secondary">{t.onboardDate} 入职</span>
                    {t.career && hireProject !== t.project && <span className="wrap-anywhere text-xs text-secondary">
                      {hireProject ? `入职项目：${hireProject}` : "入职项目待核对"}
                    </span>}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {result ? <><b>{retentionLabels[result.group]}</b><span className="text-xs leading-5 text-secondary">{result.reason}</span></>
                      : detail === "complaints" || detail === "gaps"
                        ? `${stats.reportMonth} ${complaintStatus(report).label} 教学 ${report?.teachingComplaints ?? "—"} · 服务 ${report?.serviceComplaints ?? "—"}`
                        : displayStageLabel(t.stage, "staff")}
                  </span>
                </span>
                <ChevronRight size={16} aria-hidden className="shrink-0 text-brand"/>
              </Link>;
            })}
            {!rosterPageRows.length && <EmptyState compact title={rosterKeyword && selectedRows.length ? "没有匹配的姓名" : !group.length ? "当前范围暂无已入职记录"
              : detail === "retention" && !ledger.stats.sample && (subgroup === "sample" || subgroup === "left" || subgroup === "retained")
                ? `暂时无人可统计 ${windowDays} 天留存`
                : detail === "complaints" && stats.gaps.length ? "暂无已报客诉，仍有月报待核对" : "当前范围没有匹配的档案"} />}
          </div>
          {visibleRosterRows.length > 15 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border-subtle) py-3 text-xs" role="navigation" aria-label="名单分页">
              <button type="button" className="btn-secondary min-h-9 px-3 font-semibold"
                disabled={rosterSafePage <= 1} onClick={() => setRosterPage(rosterSafePage - 1)}>
                上一页
              </button>
              <span className="text-secondary tabular-nums">
                第 {rosterSafePage} / {rosterTotalPages} 页 · 每页 15 条
              </span>
              <button type="button" className="btn-secondary min-h-9 px-3 font-semibold"
                disabled={rosterSafePage >= rosterTotalPages} onClick={() => setRosterPage(rosterSafePage + 1)}>
                下一页
              </button>
            </div>
          )}
        </section>}
      </section>

            <section id="retention-curve" className="card-surface min-w-0 p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-bold">入职后留存变化</h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-secondary">
              <span className="flex min-w-0 items-center gap-1 wrap-anywhere"><span className="h-0.5 w-5 bg-(--chart-primary)"/>{project || month || "全线"}</span>
              {baseName && <span className="flex items-center gap-1"><span className="w-5 border-t-2 border-dashed border-(--chart-muted)"/>{baseName}</span>}
            </div>
          </div>
          <Curve values={stats.windows} comparison={baseline} index={index} choose={i => setPoint(String(i))}/>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-(--surface-subtle) p-3 text-xs leading-5">
            <div>
              <b>{current.days} 天可统计 {current.sample} 人，期内离开 {current.left} 人 · 观察中 {current.pending} 人 · 待核对 {current.unknown} 人</b>
              <p className="text-muted">{!baseName ? "选月份对比上月 · 选项目对比全线" :
                delta == null ? "暂无可比" : `${baseName} ${percent(base.retention)}（${base.retained}/${base.sample}），相差 ${delta > 0 ? "+" : ""}${delta} 个百分点`}</p>
            </div>
            <button type="button" aria-expanded={isOpen(current.days)} data-retention-curve={current.days}
              className="btn-secondary min-h-11 font-semibold" onClick={e => toggleRoster(e.currentTarget, "retention", current.days)}>
              {isOpen(current.days) ? "收起名单" : `查看 ${current.days} 天名单`}
            </button>
          </div>
        </section>
      <StabilityStructureTab
        overview={overview}
        teachers={projectRows}
        today={today}
        loading={overviewLoading}
        error={overviewError}
        onRetry={() => retryOverview((value) => value + 1)}
      />
      <CareerBoard teachers={teachers} today={today} month={month}/>
      <section className="card-surface min-w-0 p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1"><h2 className="font-bold">按当前项目对比</h2>
          <InfoTip label="查看项目对比统计说明" content={<>
            <p>
              括号内为期末留存人数 / 可统计人数。仅纳入已满相应观察期的有效档案。
              {probationReviewEnabled ? "转正周期取当前独立阶段的有效审批记录。" : ""}
            </p>
          </>} />
          </div>
          <span className="text-xs text-muted">{month || "全部月份"}入职，点击项目返回核心数据</span>
        </div>
        {projects.length ? <div className="overflow-x-auto">
          <table className="w-full min-w-[690px] text-right text-sm">
            <thead className="text-xs text-muted"><tr>
              {["项目","入职人数","30 天留存","90 天留存","独立阶段", ...(probationReviewEnabled ? ["平均转正周期"] : []), "体验课转化"].map(label =>
                <th key={label} className="px-2 pb-3 font-medium first:text-left">{label}</th>)}
            </tr></thead>
            <tbody>{projects.map(p => {
              const subset = period.filter(t => t.project === p);
              const row = outcome(subset, today);
              const mascot = getProjectMascot(p);
              return <tr key={p} className={`border-t border-(--border-subtle) ${p === project ? "bg-(--brand-soft)" : ""}`}>
                <th scope="row" className="text-left"><button type="button" onClick={() => {
                  setProject(p);
                  setDetail("");
                  setBoardTab("core");
                  requestAnimationFrame(() => document.getElementById("outcome-metrics")?.scrollIntoView({ block: "start" }));
                }}
                  className="inline-flex cursor-pointer items-center gap-1.5 px-2 py-3 text-brand hover:underline">
                  {mascot && (
                    <img
                      src={mascot.src}
                      alt=""
                      width={28}
                      height={28}
                      loading="lazy"
                      decoding="async"
                      className="size-7 shrink-0 object-contain"
                    />
                  )}
                  <ProjectBadge project={p} size="sm" /><ChevronRight size={14} aria-hidden />
                </button></th>
                <td className="px-2">{subset.length}</td>
                {[row.windows[2], row.windows[4]].map(w => <td className="px-2" key={w.days}>{w.sample ?
                  <>{percent(w.retention)} <span className="text-xs text-muted">({w.retained}/{w.sample})</span></> : w.unknown ? "待核对" : w.pending ? "观察中" : "—"}</td>)}
                <td className="px-2">{row.regular.length}</td>
                {probationReviewEnabled && <td className="px-2">{row.days == null ? "—" : row.days + " 天"}</td>}
                <td className="px-2">{percent(meanConversion(subset))}</td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <EmptyState compact illustration="garden" title="暂无可对比的项目" />}
      </section>
      </>}
      {targetModalOpen && (
        <ModalPortal
          open={targetModalOpen}
          onClose={() => { if (!targetSaving) setTargetModalOpen(false); }}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={saveTarget} className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-(--page-text)">维护项目目标</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="block font-semibold text-secondary">
                项目
                <select
                  value={targetModalProject}
                  onChange={(e) => selectTargetProject(e.target.value)}
                  className="select-refined mt-1 w-full"
                  aria-label="目标所属项目"
                >
                  {editableProjects.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </label>
              <div className="min-w-0">
                <span className="block font-semibold text-secondary">目标年度</span>
                <div className="surface-subtle mt-1 flex min-h-10 items-center rounded-xl border px-3 font-bold">
                  {fiscalYear} 年
                </div>
              </div>
              <label className="block font-semibold text-secondary">
                招聘目标人数
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={targetForm.hiringTargetCount}
                  onChange={(e) => updateTargetField("hiringTargetCount", e.target.value)}
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                当前阶段计划进度（%）
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={targetForm.currentStagePlanPct}
                  onChange={(e) => updateTargetField("currentStagePlanPct", e.target.value)}
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                入职率目标（%）
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={targetForm.targetOnboardRate}
                  onChange={(e) => updateTargetField("targetOnboardRate", e.target.value)}
                  placeholder="留空表示未设置"
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                90 天留存率目标（%）
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={targetForm.targetRetention90}
                  onChange={(e) => updateTargetField("targetRetention90", e.target.value)}
                  placeholder="留空表示未设置"
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                流失率目标（%）
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={targetForm.targetChurnRate}
                  onChange={(e) => updateTargetField("targetChurnRate", e.target.value)}
                  placeholder="留空表示未设置"
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                去年同期入职人数
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={targetForm.yoyOnboardCount}
                  onChange={(e) => updateTargetField("yoyOnboardCount", e.target.value)}
                  placeholder="留空表示未设置"
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                去年同期 90 天留存率（%）
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={targetForm.yoyRetention90}
                  onChange={(e) => updateTargetField("yoyRetention90", e.target.value)}
                  placeholder="留空表示未设置"
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                去年同期续班率（%）
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={targetForm.yoyRenewalRate}
                  onChange={(e) => updateTargetField("yoyRenewalRate", e.target.value)}
                  placeholder="留空表示未设置"
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                上期 90 天留存率（%）
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={targetForm.prevMonthRetention90}
                  onChange={(e) => updateTargetField("prevMonthRetention90", e.target.value)}
                  placeholder="留空表示未设置"
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
              <label className="block font-semibold text-secondary">
                上期周期标识
                <input
                  type="text"
                  maxLength={40}
                  value={targetForm.prevPeriodLabel}
                  onChange={(e) => updateTargetField("prevPeriodLabel", e.target.value)}
                  placeholder="如 2026-11"
                  className="input-refined mt-1 min-h-10 w-full px-3 py-1.5"
                />
              </label>
            </div>
            {targetError && (
              <div role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                {targetError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={targetSaving}
                onClick={() => setTargetModalOpen(false)}
                className="btn-secondary min-h-10 px-4 text-sm font-semibold"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={targetSaving}
                className="btn-primary-glow min-h-10 px-4 text-sm font-semibold disabled:opacity-50"
              >
                {targetSaving ? "保存中…" : "保存目标"}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}
