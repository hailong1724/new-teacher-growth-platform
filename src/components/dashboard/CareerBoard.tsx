import { InfoTip, SegmentedTabs, SelectField, SmoothDisclosure } from "@/components/ui/Primitives";
import Link from "next/link";
import { useState } from "react";
import { careerCohort, unknownProject } from "@/lib/career";
import type { DashboardTeacher } from "@/lib/workbench";
import { useBoardFilter } from "./useBoardFilter";

const periods = ["30","60","90","180"] as const;

export function CareerBoard({ teachers, today, month }: {
  teachers:DashboardTeacher[]; today:string; month:string;
}) {
  const projects = Array.from(new Set(teachers.flatMap(t => t.career?.hireProject || []))).sort();
  const [project, setProject] = useBoardFilter("hireProject", ["", ...projects, unknownProject], "");
  const [period, setPeriod] = useBoardFilter("careerDays", periods, "90");
  const [metric, setMetric] = useState("");
  const report = careerCohort(teachers,month,project,Number(period),today);
  const selected = [...report.metrics,...report.quality,...report.stages.flatMap(s=>s.cells)].find(m => m.title === metric);
  const sample = report.metrics[0].rows.length;
  if (!teachers.some(t => t.career)) return null;
  return <section aria-label="入职批次复盘" className="card-surface min-w-0 space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-1"><h2 className="font-bold">入职批次复盘</h2>
          <InfoTip label="查看入职批次统计口径说明" content={<>
            <p>沿用上方入职月份，单独按入职项目筛选。{report.unassigned > 0 && `其中 ${report.unassigned} 人缺入职项目快照，未按现项目推算。`}
        只统计入职后已走满 {period} 天观察期且去向可核对的人，包含期内离职者。</p>
          </>} /></div>
        <p className="mt-1 text-xs leading-5 text-secondary">{month || "全部月份"}入职 {report.total} 人 · 观察中 {report.pending} 人 · 离职日期待核对 {report.unknown} 人</p>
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
          <InfoTip label="查看培养节点统计口径说明" content={<>
            <p>按人计数，节点可重叠。稳定履职取任一课型的项目确认，未记录不代表未胜任。
        点击人数查看名单和完整历程。</p>
          </>} /></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {report.metrics.map((m,i) => <button key={m.title} aria-expanded={metric === m.title}
        className="rounded-xl border border-transparent bg-(--surface-subtle) px-3 py-3 text-left hover:border-(--brand-color) aria-expanded:border-(--brand-color) aria-expanded:bg-(--brand-soft)"
        onClick={()=>setMetric(metric === m.title ? "" : m.title)}>
        <span className="block text-xs font-semibold text-secondary">{m.title}</span>
        <strong className="mt-1 block text-2xl">{i && !sample ? "—" : m.rows.length}
          {!!i && sample > 0 && <span className="ml-1 text-xs font-normal text-secondary">/ {sample} 人</span>}</strong>
      </button>)}
    </div>
    <div className="space-y-3 border-t border-(--border-subtle) pt-4">
      <div className="flex flex-wrap items-center gap-1"><h3 className="text-sm font-bold">同批次分段对照</h3>
          <InfoTip label="查看分段统计口径说明" content={<>
            <p>离开只计本段，留存率按段末计算。独立授课、持续带班和稳定履职累计到段末，含后来离开的人。</p>
          </>} /> <span className="ml-2 text-xs font-normal text-muted">固定样本 {sample} 人</span></div>
      {!sample ? <p className="text-sm text-muted">暂无可核实的完整样本，可切换更短的观察期。</p> : <>
        <table className="w-full text-center text-xs tabular-nums">
          <thead className="text-secondary"><tr>
            {["天数","留存率","离开","独立课","带班","稳定"].map(h=>
              <th scope="col" key={h} className="pb-2 font-medium first:text-left">{h}</th>)}
          </tr></thead>
          <tbody>{report.stages.map(s=><tr key={s.end} className="border-t border-(--border-subtle)">
            <th scope="row" className="whitespace-nowrap text-left font-medium">{s.label.slice(0,-2)}</th>
            <td className="relative py-3 font-semibold text-brand">
              {s.retention}%
              <div className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded bg-(--surface-subtle)">
                <div className="h-full bg-(--brand-color)" style={{width:s.retention+"%"}}/>
              </div>
            </td>
            {s.cells.map((cell,i)=><td key={cell.title}>
              <button aria-label={cell.title+" "+cell.rows.length+" 人"} aria-expanded={metric===cell.title}
                onClick={()=>setMetric(metric===cell.title?"":cell.title)}
                className={"min-h-10 w-full rounded-md font-semibold hover:bg-(--brand-soft-border) aria-expanded:bg-(--brand-soft) "+(i===0 && cell.rows.length?"text-(--warm-text)":"text-secondary")}>
                {cell.rows.length}
              </button>
            </td>)}
          </tr>)}</tbody>
        </table>
        <p className="rounded-lg bg-(--surface-subtle) px-3 py-2 text-xs leading-5 text-secondary">从入职到首次记录的用时中位数
          {["独立课","带班","稳定"].map((name,i)=>{
            const value=[report.soloMedian,report.assignedMedian,report.stableMedian][i];
            return <span className="inline-block pl-2 font-semibold" key={name}>{name} {value===null?"—":value+" 天"}</span>;
          })}
        </p>
      </>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <h3 className="font-semibold">样本核对</h3>
          <InfoTip label="指标口径与缺失值说明" content={<>
            <p>截至 {today} 上海零点，入职为第 1 天。固定样本为已满 {period} 天且离职情况可核对的人。留存率为段末未离开人数除以固定样本人数。各段长短不同，离开人数不能直接比较风险。</p>
        <p>用时只统计期内有该记录的人，入职当天完成为 0 天。横线表示无样本。样本核对各项可重叠，缺项目不排除留存。入职日期异常仅在全部月份列出。离职日期缺失、无效、早于入职或晚于今天的已满期档案单列。</p>
          </>} />
        {report.quality.map(q=><button key={q.title} aria-expanded={metric===q.title}
          onClick={()=>setMetric(metric===q.title?"":q.title)}
          className="rounded-lg border border-(--border-subtle) px-2 py-2 hover:border-(--brand-color) aria-expanded:bg-(--brand-soft)">
          {q.title} <b>{q.rows.length}</b></button>)}
      </div>
    </div>
    {selected && <div className="max-h-96 divide-y divide-(--border-subtle) overflow-auto text-sm">
      <h3 className="pb-2 font-semibold">{selected.title} · {selected.rows.length} 人</h3>
      {selected.rows.map(t => {
        const c = t.career!;
        return <SmoothDisclosure key={t.id} className="py-3" summaryClassName="leading-6" summary={<>{t.name}　{c.hireProject || unknownProject} · {t.onboardDate || "日期缺失"} 入职
            <span className="ml-2 text-xs text-secondary">现档案 · {t.project} · {t.stage}</span>
          </>}>
          <div className="mt-2 space-y-2 pl-4 text-xs leading-5">
            <p>录用审批 {c.admission || "日期待核对"}　有效转正 {c.regular || "暂无日期"}　离职 {t.churnRecord?.leaveDate || "暂无日期"}</p>
            {c.practice.map((e,i) => <p key={i}>{e.date}　{e.kind} · {e.project} · {e.role} · {e.course}</p>)}
            {!!c.changes.length && <div className="rounded-lg bg-(--surface-subtle) p-3 text-secondary">
              <b>变更记录 · 按录入顺序，含更正和撤销</b>
              {c.changes.map((e,i) => <p key={i}>{e.date || "日期已清空"}　{e.kind} · {e.project} · {e.role}{e.prior && "（原 " + e.prior + "）"}</p>)}
            </div>}
            <Link className="inline-block font-semibold text-brand" href={`/teachers/${t.id}?tab=mentor#practice`}>查看档案 →</Link>
          </div>
        </SmoothDisclosure>;
      })}
      {!selected.rows.length && <p className="pt-2 text-muted">此范围内暂无对应记录。</p>}
    </div>}
  </section>;
}
