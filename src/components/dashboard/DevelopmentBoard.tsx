import { GrowthBrief } from "../GrowthAssistant";
import { boardEvidence } from "@/lib/growth-brief";
import { useRef } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { courses } from "@/lib/practice";
import { projectInsights } from "@/lib/project-insights";
import type { DashboardTeacher } from "@/lib/workbench";
import { useBoardFilter } from "./useBoardFilter";

const select = "input-refined block w-full p-2 text-sm font-medium text-slate-900";
const itemClass = "flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left text-sm hover:bg-slate-50 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-800";
const unique = (values: string[]) => Array.from(new Set(values.filter(Boolean))).sort();
export function DevelopmentBoard({ project, pool, today }: { project: string; pool:DashboardTeacher[]; today:string }) {
  const active = pool.filter(t => t.development);
  const roles = unique(active.map(t => t.classRole || ""));
  const months = unique(active.map(t => t.onboardDate?.slice(0,7) || "")).reverse();
  const [role,setRole] = useBoardFilter("growthRole",["",...roles],"");
  const [month,setMonth] = useBoardFilter("growthMonth",["",...months],"");
  const scoped = active.filter(t => (!role || t.classRole === role) && (!month || t.onboardDate?.startsWith(month)));
  const options = courses.map(c => ({ c, count:scoped.filter(t => t.development?.some(o => o.course === c)).length }));
  const [course,setCourse] = useBoardFilter("growthCourse",courses,options.reduce((a,b) => b.count > a.count ? b : a).c);
  const insights = projectInsights(scoped,course,today);
  const evidence = boardEvidence(insights);
  const { cards,monthly,skills,times,measures,total,recorded,waitDays } = insights;
  const choices = [...cards,...monthly,...skills,...times,...measures];
  const preferred = cards.find(c => c.rows.length) ?? cards[0];
  const [metric,setMetric] = useBoardFilter("growthMetric",choices.map(x => x.title),preferred.title);
  const selected = choices.find(x => x.title === metric) ?? preferred;
  const roster = useRef<HTMLElement>(null);
  const action = (title:string) => ({
    "aria-pressed":selected.title === title,
    onClick:() => {
      setMetric(title);
      requestAnimationFrame(() => roster.current?.scrollIntoView({ block:"nearest" }));
    },
  });
  return <div className="space-y-4" aria-label="培养成效">
    <section className="card-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
        <div><h2 className="text-lg font-bold">上岗与培养进度</h2>
          <p className="mt-1 text-xs leading-5 text-slate-600">已入职在岗 {total} 人 · {course}有记录 {recorded} 人</p></div>
        <div className="flex flex-wrap gap-2 text-xs text-slate-600">
          <label>入职月份<select className={select} value={month} onChange={e => setMonth(e.target.value)}>
            <option value="">全部月份</option>{months.map(m => <option key={m}>{m}</option>)}</select></label>
          <label>岗位<select className={select} value={role} onChange={e => setRole(e.target.value)}>
            <option value="">全部岗位</option>{roles.map(r => <option key={r}>{r}</option>)}</select></label>
          <label>课型<select className={select} value={course} onChange={e => setCourse(e.target.value)}>
            {options.map(({ c,count }) => <option key={c} value={c}>{c} · {count} 人</option>)}</select></label>
        </div>
      </div>
      <div className="grid grid-cols-2 border-y border-slate-100 bg-slate-50/50 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map(c => <button key={c.title} {...action(c.title)}
          className="group border-b-2 border-transparent px-4 py-3 text-left hover:bg-indigo-50 aria-pressed:border-indigo-600 aria-pressed:bg-indigo-50 sm:p-5">
          <span className="text-xs font-semibold text-slate-600 group-aria-pressed:text-indigo-800">{c.title}</span>
          <span className="mt-1 block text-2xl font-bold group-aria-pressed:text-indigo-700">{c.rows.length}<span className="ml-1 text-xs font-normal">人</span></span>
        </button>)}
      </div>
      <div className="px-5 py-3">
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">查看统计口径说明</summary>
          <p className="mt-1 leading-5">
            {!total ? "当前范围暂无已确认入职的在岗新师。" : !recorded ? "当前课型还没有记录。导师可在带教快录中添加观察，项目可在档案中登记上岗节点。" :
              "同一人可在多项中出现。待试教仅表示已有建议、未记录独立授课或稳定履职。请核实未观察者是否有本课型任务。"}
          </p>
        </details>
      </div>
    </section>
    <GrowthBrief key={JSON.stringify([project, month, role, course, evidence])}
      scope={{ kind:"board", project, month, role }} course={course} evidence={evidence}
      onMetric={title => action(title).onClick()}/>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card-surface p-4 sm:p-5">
        <h3 className="font-bold">能力难点</h3>
        <p className="mb-2 mt-1 text-xs leading-5 text-slate-500">需示范、接手或提示的人数 / 有效观察人数 · 同一能力按人去重</p>
        {skills.map(s => <button key={s.title} {...action(s.title)} className={itemClass}>
          <span className="w-20 shrink-0 font-medium">{s.title}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full bg-teal-600" style={{width: (s.sample ? s.rows.length*100/s.sample : 0)+"%"}}/>
          </span>
          <span className="min-w-14 text-right text-xs font-semibold">{s.sample ? `${s.rows.length} / ${s.sample}` : "待观察"}</span>
          <ChevronRight size={14} className="text-slate-400"/>
        </button>)}
        <div className="mt-3 border-t border-slate-100 pt-3">
          <h4 className="text-sm font-semibold">同场景跨月对照</h4>
          {monthly.map(m => <button key={m.title} {...action(m.title)} className={itemClass}>
            <span className="flex-1">{m.title}</span><strong>{m.rows.length} 人</strong>
            <ChevronRight size={14} className="text-slate-400"/>
          </button>)}
          <details className="text-xs text-slate-500">
            <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">查看统计口径说明</summary>
            <p className="mt-1 leading-5">对比同一能力、同一场景下各月最后一次记录。早前月份需协助，最近一次有明确表现才计入。月份可间隔，同人可因不同能力出现在两项中。</p>
          </details>
        </div>
      </section>
      <section className="card-surface p-4 sm:p-5">
        <h3 className="font-bold">上岗用时</h3>
        <p className="mb-2 mt-1 text-xs leading-5 text-slate-500">有效记录的中位天数 · 点击查看对应人员</p>
        {times.map(t => <button key={t.title} {...action(t.title)} className={itemClass}>
          <span className="flex-1 font-medium">{t.title}</span><strong>{t.days === null ? "—" : t.days+" 天"}</strong>
          <span className="text-xs text-slate-500">{t.rows.length} 人</span><ChevronRight size={14} className="text-slate-400"/>
        </button>)}
        <details className="mt-2 text-xs text-slate-500">
          <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">查看统计口径说明</summary>
          <p className="mt-1 leading-5">仅计两端日期齐全、顺序有效者。同日为 0 天。
            {waitDays !== null && <span className="font-semibold text-amber-800">待试教者等待中位数 {waitDays} 天。</span>}</p>
        </details>
      </section>
    </div>
    <section className="card-surface p-4 sm:p-5">
      <h3 className="font-bold">支持后的变化</h3>
      <details className="mt-1 text-xs text-slate-500">
        <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">查看统计口径说明</summary>
        <p className="mt-1 leading-5">按安排计次，导师反馈与项目复查可重叠。以项目最后一次复查为准，暂无观察机会不计入可判断次数。改善结果仅供复盘，无法单独证明措施的效果。</p>
      </details>
      {measures.length ? <div className="mt-3">
        {measures.map(m => <button key={m.title} {...action(m.title)} className={itemClass}>
          <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-5 sm:items-center">
            <strong className="col-span-2 sm:col-span-1">{m.title}</strong>
            <span>{m.rows.length} 次安排</span><span className="font-semibold text-teal-800">已改善 {m.improved} / 可判断 {m.assessed}</span>
            <span>导师已反馈 {m.feedback}</span><span>项目已复查 {m.reviewed}</span>
            <span>仍需支持 {m.needsHelp}</span><span>暂无观察机会 {m.unobserved}</span>
            <span>待复查 {m.pending}</span><span>复查前调整 {m.changed}</span>
          </div><ChevronRight size={15}/>
        </button>)}
      </div> : <p className="mt-3 text-sm text-slate-500">暂无本课型支持安排。</p>}
    </section>
    <section ref={roster} className="card-surface scroll-mt-20 p-4 sm:p-5" aria-live="polite">
      <h3 className="font-bold">{selected.title} · {selected.rows.length} {measures.some(m => m.title === selected.title) ? "次" : "人"}</h3>
      <div className="mt-3 divide-y divide-slate-100">
        {selected.rows.map(({ teacher:t,text },i) => <Link key={t.id + "-" + i}
          href={`/teachers/${t.id}?tab=mentor&course=${encodeURIComponent(course)}#practice`}
          className="grid grid-cols-[1fr_auto] items-center gap-2 py-3 text-sm hover:bg-indigo-50/50 sm:grid-cols-[1fr_2fr_auto]">
          <div><strong>{t.name}</strong><p className="mt-1 text-xs text-slate-500">{t.project} · {t.classRole} · {t.mentorName || "未配导师"}</p></div>
          <p className="col-start-1 text-xs leading-5 text-slate-700 sm:col-start-auto">{text}</p>
          <span className="col-start-2 row-start-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 sm:col-start-auto sm:row-start-auto">查看档案<ArrowUpRight size={14}/></span>
        </Link>)}
        {!selected.rows.length && <p className="text-sm text-slate-500">当前筛选下暂无对应记录。</p>}
      </div>
    </section>
  </div>;
}
