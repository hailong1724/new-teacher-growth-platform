import { InfoTip, SelectField } from "@/components/ui/Primitives";
import { GrowthBrief } from "../GrowthAssistant";
import { boardEvidence } from "@/lib/growth-brief";
import { useRef } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { courses } from "@/lib/practice";
import { projectInsights } from "@/lib/project-insights";
import type { DashboardTeacher } from "@/lib/workbench";
import { useBoardFilter } from "./useBoardFilter";

const devLabel = (title: string) => title.replaceAll("稳定履职", "稳定授课");
const select = "!w-auto max-w-full text-sm font-medium";
const itemClass = "flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left text-sm hover:bg-(--surface-hover) aria-pressed:bg-(--brand-soft) aria-pressed:text-(--brand-text)";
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
        <div><div className="flex items-center gap-1"><h2 className="text-lg font-bold">上岗与培养进度</h2>
          <InfoTip label="查看上岗与培养统计说明" content={<>
            <p>
            {!total ? "当前范围暂无已确认入职的在岗新师。" : !recorded ? "当前课型还没有记录。导师可在带教快录中添加观察，项目可在档案中登记上岗节点。" :
              "同一人可在多项中出现。「待试教」指已有试讲建议、但还没记录到独立授课或稳定开课，可核对这些新师是否安排了该课型任务。"}
          </p>
          </>} /></div>
          <p className="mt-1 text-sm leading-6 text-secondary">选好月份和课型，点击任意指标卡即可在下方查看对应新师名单。</p>
          <p className="mt-1 text-xs leading-5 text-secondary">已入职在岗 {total} 人 · {course}有记录 {recorded} 人</p></div>
        <div className="flex flex-wrap gap-2 text-xs text-secondary">
          <SelectField wrapperClassName="max-w-full" label="入职月份" className={select} value={month} onChange={e => setMonth(e.target.value)}>
            <option value="">全部月份</option>{months.map(m => <option key={m}>{m}</option>)}</SelectField>
          <SelectField wrapperClassName="max-w-full" label="岗位" className={select} value={role} onChange={e => setRole(e.target.value)}>
            <option value="">全部岗位</option>{roles.map(r => <option key={r}>{r}</option>)}</SelectField>
          <SelectField wrapperClassName="max-w-full" label="课型" className={select} value={course} onChange={e => setCourse(e.target.value)}>
            {options.map(({ c,count }) => <option key={c} value={c}>{c} · {count} 人</option>)}</SelectField>
        </div>
      </div>
      <div className="grid grid-cols-2 border-y border-(--border-subtle) bg-(--surface-subtle) sm:grid-cols-3 lg:grid-cols-6">
        {cards.map(c => <button key={c.title} {...action(c.title)}
          className="group cursor-pointer border-b-2 border-transparent px-4 py-3 text-left hover:bg-(--brand-soft) aria-pressed:border-(--brand-color) aria-pressed:bg-(--brand-soft) sm:p-5">
          <span className="text-xs font-semibold text-secondary group-aria-pressed:text-(--brand-text)">{devLabel(c.title)}</span>
          <span className="mt-1 block text-2xl font-bold group-aria-pressed:text-(--brand-text)">{c.rows.length}<span className="ml-1 text-xs font-normal">人</span></span>
        </button>)}
      </div>
    </section>
    <GrowthBrief key={JSON.stringify([project, month, role, course, evidence])}
      scope={{ kind:"board", project, month, role }} course={course} evidence={evidence}
      onMetric={title => action(title).onClick()}/>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card-surface p-4 sm:p-5">
        <h3 className="font-bold">能力难点</h3>
        <p className="mb-2 mt-1 text-xs leading-5 text-muted">需要示范或手把手带教的人数 / 已有课堂观察的人数</p>
        {skills.map(s => <button key={s.title} {...action(s.title)} className={itemClass}>
          <span className="w-20 shrink-0 font-medium">{s.title}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-(--surface-subtle)">
            <span className="block h-full rounded-full bg-linear-to-r from-(--brand-color) to-(--chart-primary-light)" style={{width: (s.sample ? s.rows.length*100/s.sample : 0)+"%"}}/>
          </span>
          <span className="min-w-14 text-right text-xs font-semibold">{s.sample ? `${s.rows.length} / ${s.sample}` : "待观察"}</span>
          <ChevronRight size={14} className="text-muted"/>
        </button>)}
        <div className="mt-3 border-t border-(--border-subtle) pt-3">
          <div className="flex items-center gap-1"><h4 className="text-sm font-semibold">同一场景的跨月进步</h4>
          <InfoTip label="查看跨月对比说明" content={<>
            <p>对比同一能力、同一场景下各月最后一次记录。早前月份需协助，最近一次有明确表现才计入。月份可间隔，同人可因不同能力出现在两项中。</p>
          </>} /></div>
          {monthly.map(m => <button key={m.title} {...action(m.title)} className={itemClass}>
            <span className="flex-1">{m.title}</span><strong>{m.rows.length} 人</strong>
            <ChevronRight size={14} className="text-muted"/>
          </button>)}
        </div>
      </section>
      <section className="card-surface p-4 sm:p-5">
        <div className="flex items-center gap-1"><h3 className="font-bold">上岗用时</h3>
          <InfoTip label="查看上岗用时说明" content={<>
            <p>仅统计起止日期完整且顺序合理的记录。
            {waitDays !== null && <span className="font-semibold text-(--warm-text)">待试教新师已等待约 {waitDays} 天（中位数）。</span>}</p>
          </>} /></div>
        <p className="mb-2 mt-1 text-xs leading-5 text-muted">一般需要多少天 · 点击任意项看名单</p>
        {times.map(t => <button key={t.title} {...action(t.title)} className={itemClass}>
          <span className="flex-1 font-medium">{devLabel(t.title)}</span><strong>{t.days === null ? "—" : t.days+" 天"}</strong>
          <span className="text-xs text-muted">{t.rows.length} 人</span><ChevronRight size={14} className="text-muted"/>
        </button>)}
      </section>
    </div>
    <section className="card-surface p-4 sm:p-5">
      <div className="flex items-center gap-1"><h3 className="font-bold">支持后的变化</h3>
          <InfoTip label="查看支持措施效果说明" content={<>
            <p>记录了各项支持后的后续表现，仅供参考复盘，需结合日常带教一起看。评估以项目最后一次复查为准，暂无观察机会的安排不计入已评估次数。</p>
          </>} /></div>
      {measures.length ? <div className="mt-3 divide-y divide-(--border-subtle) tabular-nums">
        {measures.map(m => <button key={m.title} {...action(m.title)} className={itemClass}>
          <span className="min-w-0 flex-1 space-y-2">
            <span className="flex flex-wrap items-center gap-2">
              <strong className="w-full sm:mr-2 sm:w-auto">{m.title}</strong>
              <span className="rounded-lg bg-(--surface-subtle) px-2 py-1 text-xs">共安排 {m.rows.length} 次</span>
              <span className="rounded-lg bg-(--brand-soft) px-2 py-1 text-xs font-semibold text-brand">已见改善 {m.improved} / 已评估 {m.assessed}</span>
              {m.needsHelp > 0 && <span className="rounded-lg bg-(--warm-soft) px-2 py-1 text-xs font-semibold text-(--warm-text)">仍需继续支持 {m.needsHelp}</span>}
            </span>
            <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs leading-5 text-secondary">
              <span>导师已反馈 {m.feedback}</span>
              <span>项目已复查 {m.reviewed}</span>
              <span>暂无观察机会 {m.unobserved}</span>
              <span>待复查 {m.pending}</span>
              <span>复查前已调整 {m.changed}</span>
            </span>
          </span><ChevronRight size={15}/>
        </button>)}
      </div> : <p className="mt-3 text-sm text-muted">暂无本课型支持安排。</p>}
    </section>
    <section ref={roster} className="card-surface scroll-mt-20 p-4 sm:p-5" aria-live="polite">
      <h3 className="font-bold">{devLabel(selected.title)} · {selected.rows.length} {measures.some(m => m.title === selected.title) ? "次" : "人"}</h3>
      <div className="mt-3 divide-y divide-(--border-subtle)">
        {selected.rows.map(({ teacher:t,text },i) => <Link key={t.id + "-" + i}
          href={`/teachers/${t.id}?tab=mentor&course=${encodeURIComponent(course)}#practice`}
          className="grid grid-cols-[1fr_auto] items-center gap-2 py-3 text-sm hover:bg-(--brand-soft) sm:grid-cols-[1fr_2fr_auto]">
          <div><strong>{t.name}</strong><p className="mt-1 text-xs text-muted">{t.project} · {t.classRole} · {t.mentorName || "未配导师"}</p></div>
          <p className="col-start-1 text-xs leading-5 text-secondary sm:col-start-auto">{devLabel(text)}</p>
          <span className="col-start-2 row-start-1 inline-flex items-center gap-1 text-xs font-semibold text-brand sm:col-start-auto sm:row-start-auto">查看档案<ArrowUpRight size={14}/></span>
        </Link>)}
        {!selected.rows.length && <p className="text-sm text-muted">当前筛选下暂无对应记录。</p>}
      </div>
    </section>
  </div>;
}
