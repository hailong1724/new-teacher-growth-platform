import { useRef } from "react";
import { InfoTip, SegmentedTabs, SelectField, SmoothDisclosure } from "@/components/ui/Primitives";
import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import Link from "next/link";
import { displayStageLabel } from "@/lib/ui-copy";
import { retentionAt } from "@/lib/retention";
import { careerCohort, unknownProject } from "@/lib/career";
import type { DashboardTeacher } from "@/lib/workbench";
import { useBoardFilter } from "./useBoardFilter";

const careerLabel = (title: string) => title.replace("履职", "授课").replace("观察窗", "观察期");

const periods = ["30","60","90","180"] as const;

export function CareerBoard({ teachers, today, month }: {
  teachers:DashboardTeacher[]; today:string; month:string;
}) {
  const projects = Array.from(new Set(teachers.flatMap(t => t.career?.hireProject || []))).sort();
  const [project, setProject] = useBoardFilter("hireProject", ["", ...projects, unknownProject], "");
  const [period, setPeriod] = useBoardFilter("careerDays", periods, "90");
  const report = careerCohort(teachers,month,project,Number(period),today);
  const retentionTitle = (end: number) => `入职第 ${end} 天仍在职`;
  const [metric, setMetric] = useBoardFilter("careerMetric", ["",
    ...report.metrics.map(m => m.title), ...report.quality.map(m => m.title),
    ...report.stages.flatMap(s => [retentionTitle(s.end), ...s.cells.map(c => c.title)])], "");
  const rosterRef = useRef<HTMLDivElement>(null);
  const selectMetric = (title: string) => {
    const next = metric === title ? "" : title;
    setMetric(next);
    if (next) {
      requestAnimationFrame(() =>
        rosterRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
      );
    }
  };
  const retentionStage = report.stages.find(s => retentionTitle(s.end) === metric);
  const selected = retentionStage ? {
    title: metric,
    rows: report.metrics[0].rows.filter(t => retentionAt([t], retentionStage.end, today).retained > 0),
  } : [...report.metrics,...report.quality,...report.stages.flatMap(s=>s.cells)].find(m => m.title === metric);
  const sample = report.metrics[0].rows.length;
  if (!teachers.some(t => t.career)) return null;
  return <section aria-label="入职月份复盘" className="card-surface min-w-0 space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 className="font-bold">入职月份复盘</h2>
          {month && <CohortBadge kind="month" name={month} size="xs" />}
          <InfoTip label="查看入职月份统计说明" content={<>
            <p>按实际入职月份分组，与职前培训批次无关。可按入职时的项目筛选。{report.unassigned > 0 && `其中 ${report.unassigned} 人未记录入职项目，不用现项目代替。`}
              入职已满 {period} 天且能确认在职或离职情况的新师都会计入，包括这段时间内离开的同事。</p>
          </>} /></div>
        <p className="mt-1 text-sm leading-6 text-secondary">按入职时的项目复盘留存和带班进度，点数字看名单。</p>
        <p className="mt-1 text-xs leading-5 text-secondary">共入职 {report.total} 人 · 观察中 {report.pending} 人 · 离职日期待核对 {report.unknown} 人
          {report.unassigned > 0 && ` · 入职项目待核对 ${report.unassigned} 人（不以当前项目代替）`}</p>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <SelectField wrapperClassName="max-w-full" aria-label="入职时所属项目" value={project} onChange={e=>{setMetric("");setProject(e.target.value);}}
          className="!w-auto max-w-full">
          <option value="">全部入职项目</option>
          {[...projects,unknownProject].map(p => <option key={p}>{p}</option>)}
        </SelectField>
        <SegmentedTabs size="sm" ariaLabel="入职观察期" value={period}
          options={periods.map(value => ({ value, label: `${value} 天` }))}
          onChange={value => { setMetric(""); setPeriod(value); }} />
      </div>
    </div>
    <div className="flex items-center gap-1"><h3 className="text-sm font-semibold">培养节点</h3>
          <InfoTip label="查看培养节点统计说明" content={<>
            <p>同一位新师可以完成多个节点。任一课型经项目确认后就计入稳定授课，暂时没有记录也可能已经胜任。点击人数查看名单和完整历程。</p>
          </>} /></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {report.metrics.map((m,i) => <button key={m.title} aria-expanded={metric === m.title}
        className="cursor-pointer rounded-xl border border-transparent bg-(--surface-subtle) px-3 py-3 text-left hover:border-(--brand-color) aria-expanded:border-(--brand-color) aria-expanded:bg-(--brand-soft)"
        onClick={()=>selectMetric(m.title)}>
        <span className="block text-xs font-semibold text-secondary">{careerLabel(m.title)}</span>
        <strong className="mt-1 block text-2xl">{i && !sample ? "—" : m.rows.length}
          {!!i && sample > 0 && <span className="ml-1 text-xs font-normal text-secondary">/ {sample} 人</span>}</strong>
      </button>)}
    </div>
    <div className="space-y-3 border-t border-(--border-subtle) pt-4">
      <div className="flex flex-wrap items-center gap-1"><h3 className="text-sm font-bold">入职后各阶段对比</h3>
          <InfoTip label="查看分段统计说明" content={<>
            <p>离开只计本段，留存率按段末计算。独立授课、持续带班和稳定授课累计到段末，含后来离开的人。</p>
          </>} /> <span className="ml-2 text-xs font-normal text-muted">共 {sample} 人（点击数字看名单）</span></div>
      {!sample ? <p className="text-sm text-muted">暂时没有符合条件的新师，可切换更短的观察期。</p> : <>
        <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-center text-xs tabular-nums">
          <thead className="text-secondary"><tr>
            {["入职阶段","留存率","离开","独立授课","持续带班","稳定授课"].map(h=>
              <th scope="col" key={h} className="pb-2 font-medium first:text-left">{h}</th>)}
          </tr></thead>
          <tbody>{report.stages.map(s=><tr key={s.end} className="border-t border-(--border-subtle)">
            <th scope="row" className="whitespace-nowrap text-left font-medium">{s.label}</th>
            <td className="relative font-semibold text-brand">
              <button aria-label={retentionTitle(s.end)+" "+s.retention+"%"} aria-expanded={metric===retentionTitle(s.end)}
                onClick={()=>selectMetric(retentionTitle(s.end))}
                className="min-h-10 w-full cursor-pointer rounded-md underline decoration-dotted underline-offset-4 hover:bg-(--brand-soft) aria-expanded:bg-(--brand-soft)">
                {s.retention}%
              </button>
              <div className="pointer-events-none absolute inset-x-1 bottom-0 h-1 overflow-hidden rounded bg-(--surface-subtle)">
                <div className="h-full bg-(--brand-color)" style={{width:s.retention+"%"}}/>
              </div>
            </td>
            {s.cells.map((cell,i)=><td key={cell.title}>
              <button aria-label={cell.title+" "+cell.rows.length+" 人"} aria-expanded={metric===cell.title}
                onClick={()=>selectMetric(cell.title)}
                className={"min-h-10 w-full cursor-pointer rounded-md font-semibold underline decoration-dotted underline-offset-4 hover:bg-(--brand-soft) aria-expanded:bg-(--brand-soft) "+(i===0 && cell.rows.length?"text-(--warm-text)":"text-secondary")}>
                {cell.rows.length}
              </button>
            </td>)}
          </tr>)}</tbody>
        </table>
        </div>
        <p className="rounded-lg bg-(--surface-subtle) px-3 py-2 text-xs leading-5 text-secondary">从入职到首次记录的用时中位数
          {["独立授课","持续带班","稳定授课"].map((name,i)=>{
            const value=[report.soloMedian,report.assignedMedian,report.stableMedian][i];
            return <span className="inline-block pl-2 font-semibold" key={name}>{name} {value===null?"—":value+" 天"}</span>;
          })}
        </p>
      </>}
      <SmoothDisclosure summary="数据完整度核对（选看）">
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <InfoTip label="查看数据完整度说明" content={<>
            <p>统计截至 {today} 零点，入职当天算第 1 天。各阶段都看同一批人，留存率是阶段结束时仍在职的比例。每段长短不同，建议结合天数看离开人数。</p>
            <p>用时只看观察期内有记录的新师，当天完成为 0 天，横线表示暂无记录。同一人可能有多项待核对，未填入职项目仍计入整体留存。</p>
            <p>入职日期异常只在全部月份列出。观察期已满但离职日期未填、无效、早于入职或晚于今天的档案会单独列出。</p>
          </>} />
          {report.quality.map(q=><button key={q.title} aria-expanded={metric===q.title}
            onClick={()=>selectMetric(q.title)}
            className="cursor-pointer rounded-lg border border-(--border-subtle) px-2 py-2 hover:border-(--brand-color) aria-expanded:bg-(--brand-soft)">
            {q.title} <b>{q.rows.length}</b></button>)}
        </div>
      </SmoothDisclosure>
    </div>
    {selected && <div ref={rosterRef} className="divide-y divide-(--border-subtle) text-sm md:max-h-96 md:overflow-auto">
      <h3 className="pb-2 font-semibold">{careerLabel(selected.title)} · {selected.rows.length} 人</h3>
      {selected.rows.map(t => {
        const c = t.career!;
        return <SmoothDisclosure key={t.id} className="py-3" summaryClassName="leading-6" summary={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong>{t.name}</strong>
            {t.onboardDate ? `${t.onboardDate} 入职` : "入职日期待核对"}
            <span className="inline-flex items-center gap-1 text-xs text-secondary">
              入职项目 <ProjectBadge project={c.hireProject || "未设项目"} size="xs" />
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-secondary">
              当前项目 <ProjectBadge project={t.project} size="xs" />
            </span>
            {displayStageLabel(t.stage, "staff")}
          </span>
        }>
          <div className="mt-2 space-y-2 pl-4 text-xs leading-5">
            <p>录用审批 {c.admission || "日期待核对"}　有效转正 {c.regular || "暂无日期"}　离职 {t.churnRecord?.leaveDate || "暂无日期"}</p>
            {c.practice.map((e,i) => <p key={i}>{e.date}　{careerLabel(e.kind)} · {e.project} · {e.role} · {e.course}</p>)}
            {!!c.changes.length && <div className="rounded-lg bg-(--surface-subtle) p-3 text-secondary">
              <b>变更记录 · 按录入顺序，含更正和撤销</b>
              {c.changes.map((e,i) => <p key={i}>{e.date || "日期已清空"}　{careerLabel(e.kind)} · {e.project} · {e.role}{e.prior && "（原 " + e.prior + "）"}</p>)}
            </div>}
            <Link className="inline-block font-semibold text-brand" href={`/teachers/${t.id}?tab=mentor#practice`}>查看档案 →</Link>
          </div>
        </SmoothDisclosure>;
      })}
      {!selected.rows.length && <p className="pt-2 text-muted">此范围内暂无对应记录。</p>}
    </div>}
  </section>;
}
