import { displayStageLabel } from "@/lib/ui-copy";
import { BentoCard, EmptyState, InfoTip, SegmentedTabs, SelectField } from "@/components/ui/Primitives";
import { ProjectBadge } from "@/components/ui/ScopeBadges";
import { complaintStatus } from "@/lib/quality";
import { CareerBoard } from "./CareerBoard";
import { useBoardFilter } from "./useBoardFilter";
import { useVisit } from "./ListVisit";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, X, CalendarDays, UsersRound, ChartSpline, GraduationCap, MessageSquareWarning } from "lucide-react";
import { hasStarted, isCalendarDate, retentionDays, retentionLabels, retentionLedger, type retentionAt, type RetentionGroup } from "@/lib/retention";
import { meanConversion } from "@/lib/analytics-engine";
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
  /** 紧急处理队列（审批/求助/亮灯等），仅当非空时传入；跟随 Tab 1 展示在两栏网格下方，锚点直达。 */
  actionQueuesNode?: React.ReactNode;
  /** 风险与追踪内容（重点新师/追踪指标/待补全），由调用方拼装，占独立 Tab。 */
  trackingNode?: React.ReactNode;
  /** 风险与追踪 Tab 上的角标数量。 */
  trackingBadge?: number;
};

export function ExecutiveBoard({ teachers, today, tasks, projects, actionQueuesNode, trackingNode, trackingBadge }: {
  teachers: DashboardTeacher[]; today: string; tasks: Task[]; projects: string[]; compact?: boolean;
} & ExecutiveExtraProps) {
  const singleProject = projects.length === 1 ? projects[0] : "";
  const [project, setProject] = useBoardFilter("executiveProject", ["", ...projects], singleProject);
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
  const kpis = [
    { id: "started", icon: UsersRound, label: "实际入职", value: group.length, hint: `其中试用期 ${group.filter(t => t.stage === "项目试用期").length} 人` },
    { id: "regular", icon: GraduationCap, label: "当前独立阶段", value: stats.regular.length, hint: stats.days == null ? "暂无转正周期" : `平均 ${stats.days} 天转正（${stats.dated} 人）` },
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

  return (
    <div className="space-y-4 tabular-nums">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 sm:gap-x-3">
        <h1 className="text-2xl font-extrabold tracking-tight max-[360px]:text-xl">新师经营驾驶舱</h1>
        <Link href="/analytics" className="btn-secondary inline-flex min-h-11 items-center gap-1 text-sm font-semibold max-sm:px-2">人才分析 <ArrowUpRight size={15}/></Link>
        <p className="col-span-2 text-sm leading-6 text-secondary">按项目和入职月份筛选，点数字看名单，点姓名看档案。</p>
      </header>
      <SegmentedTabs<"focus" | "cohorts" | "tracking">
        ariaLabel="经营驾驶舱分区"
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
            <button type="button" aria-label="清除项目筛选"
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full hover:bg-(--surface-hover)"
              onClick={() => setProject("")}>
              <X size={13} aria-hidden />
            </button>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 text-xs text-secondary max-sm:w-full sm:ml-auto sm:min-h-11">
          <CalendarDays size={14} aria-hidden /> 留存统计{cutoff}
        </span>
      </div>}
      {boardTab !== "tracking" && emptyMonth && month === emptyMonth &&
        <p role="status" className="text-sm text-secondary">{month} 暂无可见的入职记录，已保留原月份。可切换月份查看。</p>}
      {boardTab === "focus" && <>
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
                href={`/teachers/${t.id}?tab=${detail === "gaps" ? "mentor" : detail === "complaints" || detail === "regular" ? "probation" : "profile"}`}>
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

      <div className={pendingTasks.length ? "grid gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(270px,1fr)]" : ""}>
        <section id="retention-curve" className="card-surface min-w-0 p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">入职后留存变化</h2>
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
          <p className="mt-1 text-xs text-muted">按职责汇总，不随上方筛选变化</p>
          <div className="mt-4 divide-y divide-(--border-subtle)">
            {pendingTasks.map(task => <Link key={task.label} href={task.href} className="flex min-h-11 items-center justify-between gap-2 py-3 text-sm font-medium hover:text-brand">
              {task.label}<span className="flex items-center gap-2"><b className="text-brand">{task.count}</b><ChevronRight size={16} className="text-muted"/></span>
            </Link>)}
          </div>
        </aside>}
      </div>
      {actionQueuesNode}
      </>}
      {boardTab === "cohorts" && <>
      <CareerBoard teachers={teachers} today={today} month={month}/>
      <section className="card-surface min-w-0 p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1"><h2 className="font-bold">按当前项目对比</h2>
          <InfoTip label="查看项目对比统计说明" content={<>
            <p>括号内为期末留存人数 / 可统计人数。仅纳入已满相应观察期的有效档案。转正周期取当前独立阶段的有效审批记录。</p>
          </>} />
          </div>
          <span className="text-xs text-muted">{month || "全部月份"}入职，点击项目返回今日聚焦</span>
        </div>
        {projects.length ? <div className="overflow-x-auto">
          <table className="w-full min-w-[690px] text-right text-sm">
            <thead className="text-xs text-muted"><tr>
              {["项目","入职人数","30 天留存","90 天留存","独立阶段","平均转正周期","体验课转化"].map(label =>
                <th key={label} className="px-2 pb-3 font-medium first:text-left">{label}</th>)}
            </tr></thead>
            <tbody>{projects.map(p => {
              const subset = period.filter(t => t.project === p);
              const row = outcome(subset, today);
              return <tr key={p} className={`border-t border-(--border-subtle) ${p === project ? "bg-(--brand-soft)" : ""}`}>
                <th scope="row" className="text-left"><button type="button" onClick={() => {
                  setProject(p);
                  setDetail("");
                  setBoardTab("focus");
                  requestAnimationFrame(() => document.getElementById("outcome-metrics")?.scrollIntoView({ block: "start" }));
                }}
                  className="inline-flex cursor-pointer items-center gap-1 px-2 py-3.5 text-brand hover:underline">
                  <ProjectBadge project={p} size="sm" /><ChevronRight size={14} aria-hidden />
                </button></th>
                <td className="px-2">{subset.length}</td>
                {[row.windows[2], row.windows[4]].map(w => <td className="px-2" key={w.days}>{w.sample ?
                  <>{percent(w.retention)} <span className="text-xs text-muted">({w.retained}/{w.sample})</span></> : w.unknown ? "待核对" : w.pending ? "观察中" : "—"}</td>)}
                <td className="px-2">{row.regular.length}</td><td className="px-2">{row.days == null ? "—" : row.days + " 天"}</td>
                <td className="px-2">{percent(meanConversion(subset))}</td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <EmptyState compact illustration="garden" title="暂无可对比的项目" />}
      </section>
      </>}
      {boardTab === "tracking" && trackingNode}
    </div>
  );
}
