import { complaintStatus } from "@/lib/quality";
import { CareerBoard } from "./CareerBoard";
import { useBoardFilter } from "./useBoardFilter";
import { useId, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, X, CalendarDays } from "lucide-react";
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
      if (retention == null) return null;
      const next = points[i + 1]?.retention;
      return <g key={i}>
        {next != null && <>
          {!previous && <path d={`M${x(i)} ${y(retention)} L${x(i+1)} ${y(next)} V110 H${x(i)} Z`} fill={`url(#${fillId})`}/>}
          <line x1={x(i)} y1={y(retention)} x2={x(i+1)} y2={y(next)} stroke={previous ? "#94a3b8" : "#0f766e"}
            strokeWidth={previous ? 2 : 3} strokeDasharray={previous ? "5 5" : undefined} vectorEffect="non-scaling-stroke"/>
        </>}
      </g>;
    });
  }
  return (
    <div className="relative h-48">
      <svg viewBox="0 0 100 120" preserveAspectRatio="none" className="absolute inset-x-0 top-4 h-32 w-full" aria-hidden>
        <defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#14b8a6" stopOpacity=".2"/><stop offset="1" stopColor="#14b8a6" stopOpacity=".02"/>
        </linearGradient></defs>
        {[10,60,110].map(n => <line key={n} x1="0" x2="100" y1={n} y2={n} stroke="#e2e8f0" vectorEffect="non-scaling-stroke"/>)}
        {segments(comparison, true)}{segments(values, false)}
      </svg>
      <div className="absolute inset-0 grid grid-cols-5">
        {values.map((w,i) => <button key={w.days} aria-pressed={index === i} onClick={() => choose(i)}
          aria-label={`${w.days} 天留存 ${percent(w.retention)}，留存 ${w.retained} 人，可统计 ${w.sample} 人`}
          className="relative cursor-pointer rounded-lg hover:bg-teal-50/40 aria-pressed:bg-teal-100/30">
          {comparison[i]?.retention != null && <span style={{top: 16 + y(comparison[i].retention!) * 128/120}} className="absolute left-1/2 size-2 -translate-1/2 rounded-full bg-slate-400"/>}
          {w.retention != null && <span style={{top: 16 + y(w.retention) * 128/120}}
            className="absolute left-1/2 size-3 -translate-1/2 rounded-full border-2 border-white bg-teal-700 shadow-sm">
            <b className="absolute bottom-3 left-1/2 -translate-x-1/2 text-xs text-teal-900 sm:text-sm">{percent(w.retention)}</b>
          </span>}
          <span className="absolute inset-x-0 bottom-1 text-center text-xs font-bold text-slate-800">
            {w.days} 天
            <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
              {w.sample ? `${w.retained} / ${w.sample}` : w.unknown ? "待核对" : w.pending ? "观察中" : "无样本"}
            </span>
          </span>
        </button>)}
      </div>
    </div>
  );
}

export function ExecutiveBoard({ teachers, today, tasks, projects, compact }: {
  teachers: DashboardTeacher[]; today: string; tasks: Task[]; projects: string[]; compact?: boolean;
}) {
  const [project, setProject] = useBoardFilter("executiveProject", ["", ...projects], "");
  const [point, setPoint] = useBoardFilter<string>("dayIndex", ["0", "1", "2", "3", "4"], "4");
  const index = Number(point);
  const [detail, setDetail] = useState<Metric | null>(null);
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
    { id: "started", label: "已入职", value: group.length, hint: `其中试用期 ${group.filter(t => t.stage === "项目试用期").length} 人` },
    { id: "retention", label: "90 天留存率", value: percent(stats.windows[4].retention), hint: `留存 ${stats.windows[4].retained} / 可统计 ${stats.windows[4].sample} 人` },
    { id: "regular", label: "当前独立阶段", value: stats.regular.length, hint: stats.days == null ? "暂无转正周期" : `平均 ${stats.days} 天转正（${stats.dated} 人）` },
    { id: "complaints", label: `${stats.reportMonth} 已报客诉人数`, value: stats.complaints.length || (stats.expected.length && !stats.gaps.length ? 0 : "—"), hint: `两项填齐 ${stats.reports} / ${stats.expected.length} 人` },
  ] as const;
  const selectedRows = detail === "retention" ? group : detail ? stats[detail] : [];
  const selectedDays = current.days;
  const selectClass = "input-refined max-w-full rounded-lg px-3 py-2 text-sm font-medium";
  return (
    <div className="space-y-5 tabular-nums">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">新师经营驾驶舱</h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays size={14}/> 留存统计截至 {today} 零点</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="入职月份" className={selectClass} value={month} onChange={e => setMonth(e.target.value)}>
            <option value="">全部入职月份</option>
            {months.map(m => <option key={m} value={m}>{m} 入职</option>)}
          </select>
          <select aria-label="经营项目" className={selectClass} value={project} onChange={e => setProject(e.target.value)}>
            <option value="">全部项目</option>{projects.map(p => <option key={p}>{p}</option>)}
          </select>
          <Link href="/analytics" className="btn-primary-glow flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-bold">人才分析 <ArrowUpRight size={15}/></Link>
        </div>
      </header>
      <section id="outcome-metrics" className="card-surface scroll-mt-24 overflow-hidden">
        <div className="grid grid-cols-2 divide-slate-100 sm:grid-cols-4 sm:divide-x">
          {kpis.map(k => <button key={k.id} aria-expanded={detail === k.id}
            onClick={() => {setDetail(detail === k.id && (k.id !== "retention" || index === 4) ? null : k.id); if (k.id === "retention") setPoint("4");}}
            className="cursor-pointer p-4 text-left transition-colors hover:bg-slate-50 aria-expanded:bg-teal-50 sm:p-5">
            <span className="flex items-center justify-between text-xs font-semibold text-slate-600">{k.label}<ChevronRight size={14}/></span>
            <span className={`my-1.5 block text-3xl font-bold tracking-tight ${k.id === "retention" ? "text-teal-700" : "text-slate-950"}`}>{k.value}</span>
            <span className="text-xs text-slate-500">{k.hint}</span>
          </button>)}
        </div>
        <div className="px-5 pb-3 text-xs leading-5 text-slate-500">
          <button className="mr-2 font-semibold text-teal-800 underline" aria-expanded={detail==="gaps"}
            onClick={()=>setDetail(detail==="gaps"?null:"gaps")}>{stats.reportMonth} 客诉待核对 {stats.gaps.length} 人 · {detail==="gaps"?"收起":"查看名单"}</button>
          统计上月底前已入职且目前在试用或独立阶段的教师。漏填一项且另一项有客诉时，两份名单均列出。
        </div>
        {detail && <div className="border-t border-slate-100 px-5 py-3">
          <div className="flex items-center justify-between text-sm font-bold">
            {detail === "retention" ? `${selectedDays} 天留存构成` : detail==="gaps" ? "客诉待核对" : kpis.find(k => k.id === detail)?.label}
            <button aria-label="关闭名单" className="p-2" onClick={() => setDetail(null)}><X size={16}/></button>
          </div>
          <div className="max-h-56 divide-y divide-slate-100 overflow-auto">
            {selectedRows.map(t => {
              const w = retentionAt([t], selectedDays, today);
              const report = stats.reportFor(t);
              return <Link key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs hover:text-indigo-700"
                href={`/teachers/${t.id}?tab=${detail==="gaps" ? "mentor" : detail === "complaints" || detail === "regular" ? "probation" : "profile"}`}>
                <span>{t.name}　{t.project}　{t.onboardDate} 入职</span>
                <b>{detail === "retention" ? w.pending ? "观察中" : w.unknown ? "待核对" : w.left ? "期内离开" : "期末留存" :
                  detail === "complaints" || detail === "gaps" ? `${stats.reportMonth} ${complaintStatus(report).label} 教学 ${report?.teachingComplaints??"—"} · 服务 ${report?.serviceComplaints??"—"}` : t.stage}</b>
              </Link>;
            })}
            {!selectedRows.length && <p className="py-3 text-sm text-slate-500">当前范围没有匹配的档案</p>}
          </div>
        </div>}
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(270px,1fr)]">
        <section id="retention-curve" className="card-surface min-w-0 p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">入职后留存变化</h2>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="flex items-center gap-1"><span className="h-0.5 w-5 bg-teal-700"/>{project || month || "全线"}</span>
              {baseName && <span className="flex items-center gap-1"><span className="w-5 border-t-2 border-dashed border-slate-400"/>{baseName}</span>}
            </div>
          </div>
          <Curve values={stats.windows} comparison={baseline} index={index} choose={i => setPoint(String(i))}/>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-5">
            <div>
              <b>{current.days} 天内，{current.left} 人离开，{current.pending} 人观察中{current.unknown ? `，${current.unknown} 人待核对` : ""}</b>
              <p className="text-slate-500">{!baseName ? "选择入职月对比上月，选择项目对比同期全线。" :
                delta == null ? "暂无可比样本" : `${baseName} ${percent(base.retention)}（${base.retained}/${base.sample}），相差 ${delta > 0 ? "+" : ""}${delta} 个百分点`}</p>
            </div>
            <button className="cursor-pointer font-semibold text-indigo-700" onClick={() => {
              if (detail !== "retention") document.getElementById("outcome-metrics")?.scrollIntoView({ block: "start" });
              setDetail(detail === "retention" ? null : "retention");
            }}>{detail === "retention" ? "收起名单" : "查看名单"}</button>
          </div>
        </section>
        <aside className="card-surface p-5 sm:p-6">
          <h2 className="font-bold">当前待办</h2>
          <p className="mt-1 text-xs text-slate-500">按本人职责汇总，不随经营筛选变化</p>
          <div className="mt-4 divide-y divide-slate-100">
            {tasks.map(task => <Link key={task.label} href={task.href} className="flex items-center justify-between gap-2 py-3 text-sm font-medium hover:text-indigo-700">
              {task.label}<span className="flex items-center gap-2"><b className={task.count ? "text-indigo-700" : "text-slate-400"}>{task.count}</b><ChevronRight size={16} className="text-slate-400"/></span>
            </Link>)}
            {!tasks.length && <p className="py-8 text-sm text-slate-500">当前没有待办事项</p>}
          </div>
          <Link className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700" href="/admissions">进入录用工作台 <ArrowUpRight size={14}/></Link>
        </aside>
      </div>
      {compact ? (
        <details className="card-surface p-4">
          <summary className="cursor-pointer text-sm font-bold text-slate-700">展开入职批次与分段复盘</summary>
          <div className="mt-4">
            <CareerBoard teachers={teachers} today={today} month={month}/>
          </div>
        </details>
      ) : (
        <CareerBoard teachers={teachers} today={today} month={month}/>
      )}
      <section className="card-surface min-w-0 p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">各项目对比</h2>
          <span className="text-xs text-slate-500">{month || "全部月份"}入职，点击项目切换上方视图</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[690px] text-right text-sm">
            <thead className="text-xs text-slate-500"><tr>
              {["项目","入职人数","30 天留存","90 天留存","独立阶段","平均转正周期","体验课转化"].map(label =>
                <th key={label} className="px-2 pb-3 font-medium first:text-left">{label}</th>)}
            </tr></thead>
            <tbody>{projects.map(p => {
              const subset = period.filter(t => t.project === p);
              const row = outcome(subset, today);
              return <tr key={p} className={`border-t border-slate-100 ${p === project ? "bg-teal-50" : ""}`}>
                <th scope="row" className="text-left"><button aria-pressed={p === project} onClick={() => {
                  setProject(project === p ? "" : p);
                  document.getElementById("retention-curve")?.scrollIntoView({ block: "center" });
                }}
                  className="cursor-pointer px-2 py-3.5 text-indigo-700 hover:underline">{p}</button></th>
                <td className="px-2">{subset.length}</td>
                {[row.windows[2], row.windows[4]].map(w => <td className="px-2" key={w.days}>{w.sample ?
                  <>{percent(w.retention)} <span className="text-xs text-slate-500">({w.retained}/{w.sample})</span></> : w.unknown ? "待核对" : w.pending ? "观察中" : "—"}</td>)}
                <td className="px-2">{row.regular.length}</td><td className="px-2">{row.days == null ? "—" : row.days + " 天"}</td>
                <td className="px-2">{percent(meanConversion(subset))}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <details className="mt-3 text-xs text-slate-500">
          <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">查看统计口径说明</summary>
          <p className="mt-1 leading-5">括号内为期末留存人数 / 可统计人数。仅纳入已满相应观察期的有效档案。转正周期取当前独立阶段的有效审批记录。</p>
        </details>
      </section>
    </div>
  );
}
