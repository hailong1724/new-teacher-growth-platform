import { displayStageLabel } from "@/lib/ui-copy";
import { BentoCard, EmptyState, InfoTip, SegmentedTabs, SelectField, SmoothDisclosure } from "@/components/ui/Primitives";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { ProjectBadge } from "@/components/ui/ScopeBadges";
import { getProjectMascot } from "@/lib/illustrations";
import { complaintStatus } from "@/lib/quality";
import { useProjectScope } from "@/components/ProjectScopeContext";
import { CareerBoard } from "./CareerBoard";
import { useBoardFilter } from "./useBoardFilter";
import { useVisit } from "./ListVisit";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, X, CalendarDays, UsersRound, ChartSpline, GraduationCap, MessageSquareWarning, Target, Pencil } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { hasStarted, isCalendarDate, retentionDays, retentionLabels, retentionLedger, type retentionAt, type RetentionGroup } from "@/lib/retention";
import { meanConversion } from "@/lib/analytics-engine";
import { summarizeDemographics, summarizeMonthlyFlow, summarizeTenureBuckets } from "@/lib/dashboard-insights";
import {
  percentagePointDelta,
  summarizeHiringTargets,
  summarizeTeachingOps,
} from "@/lib/leader-metrics";
import { outcome, previousMonth, type DashboardTeacher } from "@/lib/workbench";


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

type ExecutiveExtraProps = {
  /** 档案统计说明卡片（置于标题下方）。 */
  recordQualityNode?: React.ReactNode;
  /** 紧急处理队列（审批/求助/亮灯等），仅当非空时传入；跟随 Tab 1 展示在两栏网格下方，锚点直达。 */
  actionQueuesNode?: React.ReactNode;
  /** 风险与追踪内容（重点新师/追踪指标/待补全），由调用方拼装，占独立 Tab。 */
  trackingNode?: React.ReactNode;
  /** 风险与追踪 Tab 上的角标数量。 */
  trackingBadge?: number;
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

export function ExecutiveBoard({ teachers, today, tasks, projects, analyticsFunnel, viewerId, projectTargets = [], canEditTargets = false, probationReviewEnabled = false, onTargetSaved, recordQualityNode, actionQueuesNode, trackingNode, trackingBadge }: {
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
  const [boardTab, setBoardTab] = useBoardFilter<"focus" | "cohorts" | "tracking">("executiveTab",
    trackingNode != null ? ["focus", "cohorts", "tracking"] : ["focus", "cohorts"], "focus");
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
  const demographics = useMemo(() => summarizeDemographics(projectRows), [projectRows]);
  const monthlyFlow = useMemo(() => summarizeMonthlyFlow(projectRows, today), [projectRows, today]);
  const conversionAvg = useMemo(() => meanConversion(projectRows, today), [projectRows, today]);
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
    return visibleProjects.map(
      (name) =>
        byProject.get(name) ?? {
          project: name,
          fiscalYear,
          hiringTargetCount: 0,
          currentStagePlanPct: null,
        }
    );
  }, [annualTargets, visibleProjects, fiscalYear]);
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
  const hiringRows = useMemo(
    () =>
      visibleProjects.map((name) => {
        const row = hiringSummary.projects.find((item) => item.project === name);
        const configured = annualTargets.some((target) => target.project === name);
        return {
          configured,
          project: name,
          targetCount: row?.targetCount ?? 0,
          actualOnboarded: row?.actualOnboarded ?? 0,
          gap: row?.gap ?? 0,
          achieveRate: row?.achieveRate ?? null,
          planPct: row?.planPct ?? null,
        };
      }),
    [visibleProjects, hiringSummary.projects, annualTargets]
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
  const funnelStages = (analyticsFunnel?.funnel ?? []).filter(
    (stage) => typeof stage?.stage === "string" && Number.isFinite(stage?.count)
  );
  const admissions = analyticsFunnel?.admissions;
  const fallbackStages = admissions
    ? [
        { stage: "累计终审通过", count: admissions.confirmed ?? 0 },
        { stage: "已放弃入职", count: admissions.withdrawn ?? 0 },
        { stage: "待入职或已入职", count: admissions.pendingOrStarted ?? 0 },
      ]
    : [];
  const overviewStages = funnelStages.length ? funnelStages : fallbackStages;
  const overviewBase = overviewStages[0]?.count || tenureBuckets.totalArchived;
  const chartTooltipStyle = {
    background: "var(--surface-card)",
    border: "1px solid var(--border-subtle)",
    borderRadius: "0.65rem",
    boxShadow: "var(--card-shadow)",
    color: "var(--page-text)",
    fontSize: "12px",
  } as const;
  const axisTick = { fontSize: 11, fill: "var(--text-secondary)" } as const;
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
      setTargetModalOpen(false);
    } catch (error) {
      setTargetError(error instanceof Error ? error.message : "目标没有保存成功，请核对后重试。");
    } finally {
      setTargetSaving(false);
    }
  }

  return (
    <div className="space-y-4 tabular-nums">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 sm:gap-x-3">
        <h1 className="text-2xl font-extrabold tracking-tight max-[360px]:text-xl">新师数据看板</h1>
        <Link href="/analytics" className="btn-secondary inline-flex min-h-11 items-center gap-1 text-sm font-semibold max-sm:px-2">人才分析 <ArrowUpRight size={15}/></Link>
        <p className="col-span-2 text-sm leading-6 text-secondary">按项目和入职月份查看新师核心数据，点数字看名单，点姓名看档案。</p>
      </header>
      {recordQualityNode}
      <SegmentedTabs<"focus" | "cohorts" | "tracking">
        ariaLabel="新师数据看板分区"
        value={boardTab}
        onChange={setBoardTab}
        className="[&_button]:min-h-11 max-sm:[&_button]:px-2 max-sm:[&_button]:text-xs max-[360px]:[&_button]:px-1"
        options={[
          { value: "focus", label: "今日聚焦" },
          { value: "cohorts", label: "入职月份与项目对比" },
          ...(trackingNode != null
            ? [{ value: "tracking" as const, label: "风险与追踪", badge: trackingBadge ? trackingBadge : undefined }]
            : []),
        ]}
      />
      {boardTab !== "tracking" && <div className="flex flex-wrap items-end gap-3">
        <SelectField label="入职月份" wrapperClassName="min-w-0 flex-1 sm:flex-none" aria-label="入职月份"
          className="min-h-11 w-full text-sm" value={month} onChange={e => setMonth(e.target.value)}>
          <option value="">全部入职月份</option>
          {emptyMonth && <option value={emptyMonth}>{emptyMonth} 入职（暂无记录）</option>}
          {months.map(m => <option key={m} value={m}>{m} 入职</option>)}
        </SelectField>
        {boardTab === "focus" && project && (
          <span className="surface-brand-soft inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold">
            正在查看 <ProjectBadge project={project} size="xs" />
            {canSwitch && selectedProject !== "全部" && (
              <button type="button" aria-label="清除项目筛选"
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full hover:bg-(--surface-hover)"
                onClick={() => setProject("")}>
                <X size={13} aria-hidden />
              </button>
            )}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 text-xs text-secondary max-sm:w-full sm:ml-auto sm:min-h-11">
          <CalendarDays size={14} aria-hidden /> 留存统计{cutoff}
        </span>
      </div>}
      {boardTab !== "tracking" && emptyMonth && month === emptyMonth &&
        <p role="status" className="text-sm text-secondary">{month} 暂无可见的入职记录，已保留原月份。可切换月份查看。</p>}
      {boardTab === "focus" && <>
      <section aria-label="核心人数总览" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
        {[
          { label: "建档总数", value: tenureBuckets.totalArchived, hint: "含未入职档案" },
          { label: "1 年内入职", value: tenureBuckets.withinOneYear, hint: "入职满 365 天内" },
          { label: "半年内入职", value: tenureBuckets.withinHalfYear, hint: "入职满 180 天内" },
          { label: "近 30 天入职", value: tenureBuckets.within30Days, hint: "最近 30 天新入职" },
          {
            label: "近 30 天离开",
            value: tenureBuckets.leftLast30Days,
            hint: `其中入职 30 天内离开 ${tenureBuckets.recentLeftWithin30DaysOfJoin} 人`,
          },
        ].map((item) => (
          <div key={item.label} className="card-surface min-w-0 p-3.5">
            <div className="text-xs font-semibold text-secondary">{item.label}</div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">{item.value}</div>
            <div className="mt-1 text-[11px] leading-4 text-muted wrap-anywhere">{item.hint}</div>
          </div>
        ))}
      </section>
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
            <p className="text-xs leading-5 text-secondary">
              {subgroup === "pending" ? `即使已离开，也等入职满 ${windowDays} 天后再统计。`
                : subgroup === "unknown" ? "这些档案的离职日期待核对，暂不计算留存率。"
                : "可统计的人包括期末留存和期内离开。观察中和待核对的人不计入。"}
            </p>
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

      <section id="recruitment-progress" className="card-surface min-w-0 space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-bold">招聘与培训进展</h2>
            <p className="mt-0.5 text-xs leading-5 text-secondary">
              各关键阶段并列展示人数与占比，方便对照当前进度。
            </p>
          </div>
          <span className="text-xs text-muted">按当前项目范围汇总</span>
        </div>
        {overviewStages.length ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {overviewStages.map((stage) => {
              const pct = overviewBase > 0 ? Number(((stage.count / overviewBase) * 100).toFixed(1)) : null;
              return (
                <div key={stage.stage} className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3">
                  <div className="text-xs font-semibold text-secondary wrap-anywhere">{stage.stage}</div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <strong className="text-xl font-extrabold tabular-nums">{stage.count}</strong>
                    <span className="text-xs text-muted tabular-nums">
                      {pct == null ? "—" : `占比 ${pct}%`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            illustration="compass"
            title="暂无招聘与培训进展数据"
            description="同步完成后，这里会并列展示各阶段人数与占比。"
          />
        )}
      </section>

      <section id="target-progress" className="card-surface min-w-0 space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-bold">各项目招聘缺口与目标进度</h2>
            <p className="mt-0.5 text-xs leading-5 text-secondary">
              {fiscalYear} 年度各项目招聘目标、本年已入职人数与当前进度；总缺口按各项目缺口求和。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="surface-subtle inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-semibold">
              汇总总缺口 <b className="ml-1 text-brand tabular-nums">{hiringSummary.totalGap}</b> 人
            </span>
            {canEditTargets && (
              <button
                type="button"
                onClick={() => openTargetModal()}
                className="btn-secondary inline-flex min-h-9 items-center gap-1 px-3 text-xs font-semibold"
              >
                <Pencil size={13} aria-hidden /> 维护项目目标
              </button>
            )}
          </div>
        </div>
        {hiringRows.length ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {hiringRows.map((row) => {
              const progress = row.achieveRate == null ? 0 : Math.min(100, Math.max(0, row.achieveRate));
              const plan = row.planPct == null ? null : Math.min(100, Math.max(0, row.planPct));
              const mascot = getProjectMascot(row.project);
              return (
                <div key={row.project} className="surface-subtle min-w-0 space-y-2.5 rounded-xl border border-(--border-subtle) p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2 font-semibold">
                      {mascot ? (
                        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-(--border-subtle) bg-(--surface-card) p-0.5 shadow-xs">
                          <img
                            src={mascot.src}
                            alt={mascot.alt}
                            width={36}
                            height={36}
                            loading="lazy"
                            decoding="async"
                            className="size-9 object-contain"
                          />
                        </span>
                      ) : (
                        <Target size={15} aria-hidden className="shrink-0 text-brand" />
                      )}
                      <ProjectBadge project={row.project} size="sm" />
                    </span>
                    <span className="text-xs text-secondary">
                      {row.configured
                        ? `目标 ${row.targetCount} 人 · 已入职 ${row.actualOnboarded} 人 · 缺口 ${row.gap} 人`
                        : `尚未设置目标 · 本年已入职 ${row.actualOnboarded} 人`}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs text-secondary">
                      当前达成率
                      <strong className="ml-1 text-brand tabular-nums">
                        {row.achieveRate == null ? "—" : `${row.achieveRate}%`}
                      </strong>
                    </span>
                    <span className="text-[11px] text-muted">
                      计划进度 {plan == null ? "—" : `${plan}%`}
                    </span>
                  </div>
                  <div
                    className="relative h-2.5 w-full overflow-visible rounded-full bg-(--surface-card) ring-1 ring-(--border-subtle)"
                    role="img"
                    aria-label={`${row.project} 招聘达成率 ${row.achieveRate == null ? "暂无目标" : row.achieveRate + "%"}，计划进度 ${plan == null ? "未设置" : plan + "%"}`}
                  >
                    <div
                      className="h-full rounded-full bg-(--chart-primary)"
                      style={{ width: `${progress}%` }}
                    />
                    {plan != null && (
                      <span
                        aria-hidden
                        className="absolute -top-1 bottom-[-4px] w-0.5 rounded-full bg-(--warm-text)"
                        style={{ left: `${plan}%` }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            illustration="compass"
            title="暂无可展示的项目目标"
            description="当前授权范围内还没有项目目标记录。"
          />
        )}
        <div className="rounded-xl border border-(--border-subtle) p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">同比 / 环比对比</h3>
            <span className="text-[11px] text-muted">差值以百分点计，缺少基期时显示待补基期</span>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {comparisonItems.map((item) => (
              <div key={item.key} className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3">
                <div className="text-[11px] font-semibold text-secondary">{item.label}</div>
                <div className="mt-1 text-sm font-bold text-(--page-text)">
                  {item.base == null
                    ? "待补基期"
                    : item.current == null || item.delta == null
                      ? "当前暂无数据"
                      : `${item.delta > 0 ? "+" : ""}${item.delta} 个百分点`}
                </div>
                <div className="mt-0.5 text-[11px] text-muted">
                  {item.base == null
                    ? "尚未维护对比基期"
                    : `基期 ${item.base}% · 当前 ${item.current == null ? "—" : item.current + "%"}`}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="teaching-ops" className="card-surface min-w-0 space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-bold">新师教学负荷与续班运营</h2>
            <p className="mt-0.5 text-xs leading-5 text-secondary">
              按授权项目范围，取每位已入职新师最新一条有效月报汇总。
            </p>
          </div>
          <span className="text-xs text-muted">缺失项不参与平均，真实 0 计入</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
          <div className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <div className="text-xs font-semibold text-secondary">平均课头数</div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">
              {teachingOps.avgClassCount == null ? "—" : teachingOps.avgClassCount}
            </div>
            <div className="mt-1 text-[11px] leading-4 text-muted">
              已填 {teachingOps.classCountSample} 人
            </div>
          </div>
          <div className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <div className="text-xs font-semibold text-secondary">跨校区（跑校区）人数与占比</div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">
              {teachingOps.multiCampusCount} 人
              <span className="ml-1.5 text-sm font-semibold text-secondary">
                {teachingOps.multiCampusRate == null ? "—" : `${teachingOps.multiCampusRate}%`}
              </span>
            </div>
            <div className="mt-1 text-[11px] leading-4 text-muted">
              已填跨校区数 {teachingOps.multiCampusSample} 人
            </div>
          </div>
          <div className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <div className="text-xs font-semibold text-secondary">长续班率均值</div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">
              {teachingOps.avgLongRenewalRate == null ? "—" : `${teachingOps.avgLongRenewalRate}%`}
            </div>
            <div className="mt-1 text-[11px] leading-4 text-muted">
              已填 {teachingOps.longRenewalSample} 人
            </div>
          </div>
          <div className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <div className="text-xs font-semibold text-secondary">短续长转化率均值</div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">
              {teachingOps.avgShortToLongRate == null ? "—" : `${teachingOps.avgShortToLongRate}%`}
            </div>
            <div className="mt-1 text-[11px] leading-4 text-muted">
              已填 {teachingOps.shortToLongSample} 人
            </div>
          </div>
        </div>
      </section>

      <div className={pendingTasks.length ? "grid gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(270px,1fr)]" : ""}>
        <section id="retention-curve" className="card-surface min-w-0 p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-bold">入职后留存变化</h2>
              <p className="mt-0.5 text-xs text-secondary">新师稳定性趋势</p>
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
              <p className="text-muted">{!baseName ? "选择入职月对比上月，选择当前项目对比同期全线。" :
                delta == null ? "暂无可比数据" : `${baseName} ${percent(base.retention)}（${base.retained}/${base.sample}），相差 ${delta > 0 ? "+" : ""}${delta} 个百分点`}</p>
            </div>
            <button type="button" aria-expanded={isOpen(current.days)} data-retention-curve={current.days}
              className="btn-secondary min-h-11 font-semibold" onClick={e => toggleRoster(e.currentTarget, "retention", current.days)}>
              {isOpen(current.days) ? "收起名单" : `查看 ${current.days} 天名单`}
            </button>
          </div>
        </section>
        {pendingTasks.length > 0 && <aside className="card-surface p-5 sm:p-6">
          <h2 className="font-bold">当前待办</h2>
          <p className="mt-1 text-xs text-muted">按当前项目空间汇总（求助为本人负责总数），不随入职月份变化</p>
          <div className="mt-4 divide-y divide-(--border-subtle)">
            {pendingTasks.map(task => <Link key={task.label} href={task.href} className="flex min-h-11 items-center justify-between gap-2 py-3 text-sm font-medium hover:text-brand">
              {task.label}<span className="flex items-center gap-2"><b className="text-brand">{task.count}</b><ChevronRight size={16} className="text-muted"/></span>
            </Link>)}
          </div>
        </aside>}
      </div>
      <section id="teacher-structure" className="card-surface min-w-0 space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-bold">新师结构与人员流动</h2>
            <p className="mt-0.5 text-xs leading-5 text-secondary">
              查看年龄、学历分布与近 6 个月入职离开趋势，了解当前队伍构成。
            </p>
          </div>
          <span className="text-xs text-muted">按当前项目范围汇总</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <div className="text-xs font-semibold text-secondary">优质学历人数</div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">{demographics.highQualityEduCount}</div>
          </div>
          <div className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <div className="text-xs font-semibold text-secondary">档案优秀人数</div>
            <div className="mt-1 text-2xl font-extrabold text-(--growth-text) tabular-nums">{demographics.excellentCount}</div>
          </div>
          <div className="surface-subtle min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <div className="text-xs font-semibold text-secondary">体验课转化均值</div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">
              {conversionAvg == null ? "—" : `${conversionAvg}%`}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <h3 className="text-sm font-bold">年龄分布</h3>
            <div className="mt-2 h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={demographics.ageBuckets} margin={{ top: 8, right: 8, bottom: 4, left: -18 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: "var(--chart-grid)" }} interval={0} />
                  <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} labelStyle={{ color: "var(--text-secondary)", fontWeight: 600 }} itemStyle={{ color: "var(--brand-text)" }} formatter={(value: number | string) => [`${value} 人`, "人数"]} />
                  <Bar dataKey="count" name="人数" fill="var(--chart-primary)" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
            <h3 className="text-sm font-bold">学历分布</h3>
            <div className="mt-2 h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={demographics.educationBuckets} margin={{ top: 8, right: 8, bottom: 4, left: -18 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: "var(--chart-grid)" }} interval={0} />
                  <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} labelStyle={{ color: "var(--text-secondary)", fontWeight: 600 }} itemStyle={{ color: "var(--brand-text)" }} formatter={(value: number | string) => [`${value} 人`, "人数"]} />
                  <Bar dataKey="count" name="人数" fill="var(--chart-secondary)" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-(--border-subtle) p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">近 6 个月入职与离开人数趋势</h3>
            <div className="flex flex-wrap items-center gap-3 text-xs text-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="inline-block size-2.5 rounded-sm bg-(--chart-primary)" />
                入职
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="inline-block size-2.5 rounded-sm bg-(--chart-secondary)" />
                离开
              </span>
            </div>
          </div>
          <div className="mt-2 h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyFlow} margin={{ top: 8, right: 8, bottom: 4, left: -18 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={{ stroke: "var(--chart-grid)" }} />
                <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={chartTooltipStyle} labelStyle={{ color: "var(--text-secondary)", fontWeight: 600 }} itemStyle={{ color: "var(--brand-text)" }} formatter={(value: number | string, name: string) => [`${value} 人`, name]} />
                <Bar dataKey="joined" name="入职" fill="var(--chart-primary)" radius={[6, 6, 0, 0]} maxBarSize={30} />
                <Bar dataKey="left" name="离开" fill="var(--chart-secondary)" radius={[6, 6, 0, 0]} maxBarSize={30} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
      {actionQueuesNode}
      </>}
      {boardTab === "cohorts" && <>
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
          <span className="text-xs text-muted">{month || "全部月份"}入职，点击项目返回今日聚焦</span>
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
                  setBoardTab("focus");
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
      {boardTab === "tracking" && trackingNode}
      {targetModalOpen && (
        <ModalPortal
          open={targetModalOpen}
          onClose={() => { if (!targetSaving) setTargetModalOpen(false); }}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={saveTarget} className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-(--page-text)">维护项目目标</h2>
              <p className="mt-1 text-xs leading-5 text-secondary">
                修改 {fiscalYear} 年度项目招聘目标、计划进度与对比基期，保存后所有有分析权限的同事都会看到更新。
              </p>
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
