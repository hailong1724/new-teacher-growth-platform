import { displayStageLabel } from "@/lib/ui-copy";
import { BentoCard, EmptyState, InfoTip, SegmentedTabs, SelectField } from "@/components/ui/Primitives";
import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import { AnimatedNumber } from "@/components/ui/MotionPrimitives";
import { complaintStatus } from "@/lib/quality";
import { CareerBoard } from "./CareerBoard";
import { useBoardFilter } from "./useBoardFilter";
import { useId, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, X, CalendarDays, UsersRound, ChartSpline, GraduationCap, MessageSquareWarning } from "lucide-react";
import { hasStarted, retentionAt } from "@/lib/retention";
import { meanConversion } from "@/lib/analytics-engine";
import { outcome, previousMonth, type DashboardTeacher } from "@/lib/workbench";


type Metric = "started" | "retention" | "regular" | "complaints" | "gaps";
type Task = { label: string; count: number; href: string };
type Window = ReturnType<typeof retentionAt>;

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
            {index === i && <span className="absolute -inset-1.5 rounded-full bg-(--chart-primary-light)/30 motion-safe:animate-ping" />}
            <b className="absolute bottom-3 left-1/2 -translate-x-1/2 text-xs text-brand sm:text-sm">{percent(w.retention)}</b>
          </span>}
          <span className="absolute inset-x-0 bottom-1 text-center text-xs font-bold text-(--page-text)">
            {w.days} 天
            <span className="mt-0.5 block text-[11px] font-normal text-muted">
              {w.sample ? `${w.retained} / ${w.sample}` : w.unknown ? "待核对" : w.pending ? "观察中" : "无样本"}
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

export function ExecutiveBoard({ teachers, today, tasks, projects, compact, actionQueuesNode, trackingNode, trackingBadge }: {
  teachers: DashboardTeacher[]; today: string; tasks: Task[]; projects: string[]; compact?: boolean;
} & ExecutiveExtraProps) {
  const [project, setProject] = useBoardFilter("executiveProject", ["", ...projects], "");
  const [point, setPoint] = useBoardFilter<string>("dayIndex", ["0", "1", "2", "3", "4"], "4");
  const index = Number(point);
  const [detail, setDetail] = useState<Metric | null>(null);
  const [boardTab, setBoardTab] = useState<"focus" | "cohorts" | "tracking">("focus");
  const started = teachers.filter(t => hasStarted(t, today));
  const months = [...new Set(started.map(t => t.onboardDate!.slice(0,7)))].sort().reverse();
  const [month, setMonth] = useBoardFilter("month", ["", ...months], "");
  const lastMonth = previousMonth(month);
  const period = started.filter(t => !month || t.onboardDate!.startsWith(month));
  const group = period.filter(t => !project || t.project === project);
  const stats = outcome(group, today);
  const baseline = project ? outcome(period, today).windows : month ?
    outcome(started.filter(t => t.onboardDate!.startsWith(lastMonth)), today).windows : [];
  const baseName = project ? "同期全线" : lastMonth;
  const current = stats.windows[index];
  const base = baseline[index];
  const delta = current.retention != null && base?.retention != null ? Number((current.retention - base.retention).toFixed(1)) : null;
  const kpis = [
    { id: "retention", icon: ChartSpline, label: "90 天留存率", value: stats.windows[4].retention, hint: `留存 ${stats.windows[4].retained} / 可统计 ${stats.windows[4].sample} 人` },
    { id: "started", icon: UsersRound, label: "已入职", value: group.length, hint: `其中试用期 ${group.filter(t => t.stage === "项目试用期").length} 人` },
    { id: "regular", icon: GraduationCap, label: "当前独立阶段", value: stats.regular.length, hint: stats.days == null ? "暂无转正周期" : `平均 ${stats.days} 天转正（${stats.dated} 人）` },
    { id: "complaints", icon: MessageSquareWarning, label: `${stats.reportMonth} 已报客诉人数`, value: stats.complaints.length || (stats.expected.length && !stats.gaps.length ? 0 : "—"), hint: `两项填齐 ${stats.reports} / ${stats.expected.length} 人` },
  ] as const;
  const selectedRows = detail === "retention" ? group : detail ? stats[detail] : [];
  const selectedDays = current.days;
  const selectClass = "!w-auto max-w-full text-sm font-medium";
  return (
    <div className="space-y-5 tabular-nums">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">新师经营驾驶舱</h1>
          <p className="mt-1.5 text-sm leading-6 text-secondary">先看整体留存与入职进展，有待处理事项直接点右侧去办。</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1"><CalendarDays size={14}/> 留存统计截至 {today} 零点</span>
            {project && <ProjectBadge project={project} size="xs" />}
            {month && <CohortBadge kind="month" name={month} size="xs" />}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <SelectField wrapperClassName="max-w-full" aria-label="入职月份" className={selectClass} value={month} onChange={e => setMonth(e.target.value)}>
            <option value="">全部入职月份</option>
            {months.map(m => <option key={m} value={m}>{m} 入职</option>)}
          </SelectField>
          <SelectField wrapperClassName="max-w-full" aria-label="经营项目" className={selectClass} value={project} onChange={e => setProject(e.target.value)}>
            <option value="">全部项目</option>{projects.map(p => <option key={p}>{p}</option>)}
          </SelectField>
          <Link href="/analytics" className="btn-primary-glow flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-bold">人才分析 <ArrowUpRight size={15}/></Link>
        </div>
      </header>
      <SegmentedTabs<"focus" | "cohorts" | "tracking">
        ariaLabel="经营驾驶舱分区"
        value={boardTab}
        onChange={setBoardTab}
        options={[
          { value: "focus", label: "今日聚焦" },
          { value: "cohorts", label: "入职月份与项目对比" },
          ...(trackingNode != null
            ? [{ value: "tracking" as const, label: "风险与追踪", badge: trackingBadge ? trackingBadge : undefined }]
            : []),
        ]}
      />
      {boardTab === "focus" && <>
      <section id="outcome-metrics" className="scroll-mt-24 space-y-3">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-[1.45fr_1fr_1fr_1.15fr]">
          {kpis.map(k => {
            const featured = k.id === "retention";
            return <BentoCard key={k.id} interactive padding="none" tone={featured ? "brand" : "default"}>
              <button type="button" aria-expanded={detail === k.id}
                onClick={() => {
                  setDetail(detail === k.id && (!featured || index === 4) ? null : k.id);
                  if (featured) setPoint("4");
                }}
                className="group flex h-full w-full cursor-pointer flex-col items-start rounded-2xl p-4 text-left aria-expanded:ring-2 aria-expanded:ring-(--brand-color) sm:p-5">
                <span className="text-secondary flex w-full items-center gap-2 text-xs font-semibold">
                  <k.icon size={18} aria-hidden className="text-brand shrink-0" />
                  {k.label}
                  <ChevronRight size={14} className="ml-auto shrink-0 transition-transform group-aria-expanded:rotate-90" />
                </span>
                <span className={`my-2 font-bold tracking-tight ${featured ? "text-brand text-4xl" : "text-3xl"}`}>
                  {typeof k.value === "number" ? <AnimatedNumber value={k.value}
                    decimals={featured && !Number.isInteger(k.value) ? 1 : 0} suffix={featured ? "%" : ""} /> : "—"}
                </span>
                <span className="text-muted mt-auto text-xs">{k.hint}</span>
              </button>
            </BentoCard>;
          })}
        </div>
        <div className="flex items-center px-1 text-xs leading-5 text-muted">
          <button className="mr-2 font-semibold text-brand underline" aria-expanded={detail==="gaps"}
            onClick={()=>setDetail(detail==="gaps"?null:"gaps")}>{stats.reportMonth} 客诉待核对 {stats.gaps.length} 人 · {detail==="gaps"?"收起":"查看名单"}</button>
          <InfoTip label="查看客诉统计说明" content={<p>统计上月底前已入职且目前在试用或独立阶段的教师。漏填一项且另一项有客诉时，两份名单均列出。</p>} />
        </div>
        {detail && <BentoCard as="section" ariaLabel="指标名单">
          <div className="flex items-center justify-between text-sm font-bold">
            {detail === "retention" ? `${selectedDays} 天留存构成` : detail==="gaps" ? "客诉待核对" : kpis.find(k => k.id === detail)?.label}
            <button aria-label="关闭名单" className="p-2" onClick={() => setDetail(null)}><X size={16}/></button>
          </div>
          <div className="max-h-56 divide-y divide-(--border-subtle) overflow-auto">
            {selectedRows.map(t => {
              const w = retentionAt([t], selectedDays, today);
              const report = stats.reportFor(t);
              return <Link key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs hover:text-(--brand-text)"
                href={`/teachers/${t.id}?tab=${detail==="gaps" ? "mentor" : detail === "complaints" || detail === "regular" ? "probation" : "profile"}`}>
                <span className="flex flex-wrap items-center gap-1.5">
                  {t.name} <ProjectBadge project={t.project} size="xs" /> {t.onboardDate} 入职
                </span>
                <b>{detail === "retention" ? w.pending ? "观察中" : w.unknown ? "待核对" : w.left ? "期内离开" : "期末留存" :
                  detail === "complaints" || detail === "gaps" ? `${stats.reportMonth} ${complaintStatus(report).label} 教学 ${report?.teachingComplaints??"—"} · 服务 ${report?.serviceComplaints??"—"}` : displayStageLabel(t.stage, "staff")}</b>
              </Link>;
            })}
            {!selectedRows.length && <EmptyState compact title="当前范围没有匹配的档案" />}
          </div>
        </BentoCard>}
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(270px,1fr)]">
        <section id="retention-curve" className="card-surface min-w-0 p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">入职后留存变化</h2>
            <div className="flex items-center gap-3 text-xs text-secondary">
              <span className="flex items-center gap-1"><span className="h-0.5 w-5 bg-(--chart-primary)"/>{project || month || "全线"}</span>
              {baseName && <span className="flex items-center gap-1"><span className="w-5 border-t-2 border-dashed border-(--chart-muted)"/>{baseName}</span>}
            </div>
          </div>
          <Curve values={stats.windows} comparison={baseline} index={index} choose={i => setPoint(String(i))}/>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-(--surface-subtle) p-3 text-xs leading-5">
            <div>
              <b>{current.days} 天内，{current.left} 人离开，{current.pending} 人观察中{current.unknown ? `，${current.unknown} 人待核对` : ""}</b>
              <p className="text-muted">{!baseName ? "选择入职月对比上月，选择项目对比同期全线。" :
                delta == null ? "暂无可比样本" : `${baseName} ${percent(base.retention)}（${base.retained}/${base.sample}），相差 ${delta > 0 ? "+" : ""}${delta} 个百分点`}</p>
            </div>
            <button aria-expanded={detail === "retention"} className="btn-secondary font-semibold" onClick={() => {
              if (detail !== "retention") document.getElementById("outcome-metrics")?.scrollIntoView({ block: "start" });
              setDetail(detail === "retention" ? null : "retention");
            }}>{detail === "retention" ? "收起名单" : "查看名单"}</button>
          </div>
        </section>
        <aside className="card-surface p-5 sm:p-6">
          <h2 className="font-bold">当前待办</h2>
          <p className="mt-1 text-xs text-muted">按本人职责汇总，不随经营筛选变化</p>
          <div className="mt-4 divide-y divide-(--border-subtle)">
            {tasks.map(task => <Link key={task.label} href={task.href} className="flex items-center justify-between gap-2 py-3 text-sm font-medium hover:text-(--brand-text)">
              {task.label}<span className="flex items-center gap-2"><b className={task.count ? "text-brand" : "text-muted"}>{task.count}</b><ChevronRight size={16} className="text-muted"/></span>
            </Link>)}
            {!tasks.length && <EmptyState compact illustration="caught-up" title="当前没有待办事项" />}
          </div>
          <Link className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-brand" href="/admissions">进入录用工作台 <ArrowUpRight size={14}/></Link>
        </aside>
      </div>
      {actionQueuesNode}
      </>}
      {boardTab === "cohorts" && <>
      <CareerBoard teachers={teachers} today={today} month={month}/>
      <section className="card-surface min-w-0 p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1"><h2 className="font-bold">各项目对比</h2>
          <InfoTip label="查看项目对比统计说明" content={<>
            <p>括号内为期末留存人数 / 可统计人数。仅纳入已满相应观察期的有效档案。转正周期取当前独立阶段的有效审批记录。</p>
          </>} />
          </div>
          <span className="text-xs text-muted">{month || "全部月份"}入职，点击项目切回今日聚焦视图</span>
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
                <th scope="row" className="text-left"><button aria-pressed={p === project} onClick={() => {
                  setProject(project === p ? "" : p);
                  // 留存曲线在「今日聚焦」页签内：先切回该页签，待提交后再滚动定位。
                  setBoardTab("focus");
                  setTimeout(() => document.getElementById("retention-curve")?.scrollIntoView({ block: "center" }), 0);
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
