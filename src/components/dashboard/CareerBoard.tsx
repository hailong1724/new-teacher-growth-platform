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
        <h2 className="font-bold">入职批次复盘</h2>
        <p className="mt-1 text-xs leading-5 text-slate-600">{month || "全部月份"}入职 {report.total} 人 · 观察中 {report.pending} 人 · 离职日期待核对 {report.unknown} 人</p>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <select aria-label="入职时所属项目" value={project} onChange={e=>{setMetric("");setProject(e.target.value);}}
          className="input-refined max-w-full rounded-lg px-2 py-2">
          <option value="">全部入职项目</option>
          {[...projects,unknownProject].map(p => <option key={p}>{p}</option>)}
        </select>
        <div className="rounded-lg bg-slate-100 p-1">
          {periods.map(d => <button key={d} aria-pressed={period === d}
            className="rounded-md px-3 py-1.5 font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
            onClick={()=>{setMetric("");setPeriod(d);}}>{d} 天</button>)}
        </div>
      </div>
    </div>
    <details className="text-xs text-slate-500">
      <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">查看统计口径说明</summary>
      <p className="mt-1 leading-5">沿用上方入职月份，单独按入职项目筛选。{report.unassigned > 0 && `其中 ${report.unassigned} 人缺入职项目快照，未按现项目推算。`}
        只统计入职后已走满 {period} 天观察期且去向可核对的人，包含期内离职者。</p>
    </details>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {report.metrics.map((m,i) => <button key={m.title} aria-expanded={metric === m.title}
        className="rounded-xl border border-transparent bg-slate-50 px-3 py-3 text-left hover:border-teal-300 aria-expanded:border-teal-500 aria-expanded:bg-teal-50"
        onClick={()=>setMetric(metric === m.title ? "" : m.title)}>
        <span className="block text-xs font-semibold text-slate-600">{m.title}</span>
        <strong className="mt-1 block text-2xl">{i && !sample ? "—" : m.rows.length}
          {!!i && sample > 0 && <span className="ml-1 text-xs font-normal text-slate-600">/ {sample} 人</span>}</strong>
      </button>)}
    </div>
    <details className="text-xs text-slate-500">
      <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">查看统计口径说明</summary>
      <p className="mt-1 leading-5">按人计数，节点可重叠。稳定履职取任一课型的项目确认，未记录不代表未胜任。
        点击人数查看名单和完整历程。</p>
    </details>
    <div className="space-y-3 border-t border-slate-100 pt-4">
      <h3 className="text-sm font-bold">同批次分段对照 <span className="ml-2 text-xs font-normal text-slate-500">固定样本 {sample} 人</span></h3>
      {!sample ? <p className="text-sm text-slate-500">暂无可核实的完整样本，可切换更短的观察期。</p> : <>
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">查看统计口径说明</summary>
          <p className="mt-1 leading-5">离开只计本段，留存率按段末计算。独立授课、持续带班和稳定履职累计到段末，含后来离开的人。</p>
        </details>
        <table className="w-full text-center text-xs tabular-nums">
          <thead className="text-slate-600"><tr>
            {["天数","留存率","离开","独立课","带班","稳定"].map(h=>
              <th scope="col" key={h} className="pb-2 font-medium first:text-left">{h}</th>)}
          </tr></thead>
          <tbody>{report.stages.map(s=><tr key={s.end} className="border-t border-slate-100">
            <th scope="row" className="whitespace-nowrap text-left font-medium">{s.label.slice(0,-2)}</th>
            <td className="relative py-3 font-semibold text-teal-800">
              {s.retention}%
              <div className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded bg-slate-100">
                <div className="h-full bg-teal-500" style={{width:s.retention+"%"}}/>
              </div>
            </td>
            {s.cells.map((cell,i)=><td key={cell.title}>
              <button aria-label={cell.title+" "+cell.rows.length+" 人"} aria-expanded={metric===cell.title}
                onClick={()=>setMetric(metric===cell.title?"":cell.title)}
                className={"min-h-10 w-full rounded-md font-semibold hover:bg-teal-50 aria-expanded:bg-teal-100 "+(i===0 && cell.rows.length?"text-amber-800":"text-slate-700")}>
                {cell.rows.length}
              </button>
            </td>)}
          </tr>)}</tbody>
        </table>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">从入职到首次记录的用时中位数
          {["独立课","带班","稳定"].map((name,i)=>{
            const value=[report.soloMedian,report.assignedMedian,report.stableMedian][i];
            return <span className="inline-block pl-2 font-semibold" key={name}>{name} {value===null?"—":value+" 天"}</span>;
          })}
        </p>
      </>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <h3 className="font-semibold">样本核对</h3>
        {report.quality.map(q=><button key={q.title} aria-expanded={metric===q.title}
          onClick={()=>setMetric(metric===q.title?"":q.title)}
          className="rounded-lg border border-slate-200 px-2 py-2 hover:border-teal-500 aria-expanded:bg-teal-50">
          {q.title} <b>{q.rows.length}</b></button>)}
      </div>
      <details className="text-xs leading-5 text-slate-600">
        <summary className="cursor-pointer font-semibold text-teal-800">指标口径与缺失值说明</summary>
        <p>截至 {today} 上海零点，入职为第 1 天。固定样本为已满 {period} 天且离职情况可核对的人。留存率为段末未离开人数除以固定样本人数。各段长短不同，离开人数不能直接比较风险。</p>
        <p>用时只统计期内有该记录的人，入职当天完成为 0 天。横线表示无样本。样本核对各项可重叠，缺项目不排除留存。入职日期异常仅在全部月份列出。离职日期缺失、无效、早于入职或晚于今天的已满期档案单列。</p>
      </details>
    </div>
    {selected && <div className="max-h-96 divide-y divide-slate-100 overflow-auto text-sm">
      <h3 className="pb-2 font-semibold">{selected.title} · {selected.rows.length} 人</h3>
      {selected.rows.map(t => {
        const c = t.career!;
        return <details key={t.id} className="py-3">
          <summary className="cursor-pointer leading-6">{t.name}　{c.hireProject || unknownProject} · {t.onboardDate || "日期缺失"} 入职
            <span className="ml-2 text-xs text-slate-600">现档案 · {t.project} · {t.stage}</span>
          </summary>
          <div className="mt-2 space-y-2 pl-4 text-xs leading-5">
            <p>录用审批 {c.admission || "日期待核对"}　有效转正 {c.regular || "暂无日期"}　离职 {t.churnRecord?.leaveDate || "暂无日期"}</p>
            {c.practice.map((e,i) => <p key={i}>{e.date}　{e.kind} · {e.project} · {e.role} · {e.course}</p>)}
            {!!c.changes.length && <div className="rounded-lg bg-slate-50 p-3 text-slate-600">
              <b>变更记录 · 按录入顺序，含更正和撤销</b>
              {c.changes.map((e,i) => <p key={i}>{e.date || "日期已清空"}　{e.kind} · {e.project} · {e.role}{e.prior && "（原 " + e.prior + "）"}</p>)}
            </div>}
            <Link className="inline-block font-semibold text-indigo-700" href={`/teachers/${t.id}?tab=mentor#practice`}>查看档案 →</Link>
          </div>
        </details>;
      })}
      {!selected.rows.length && <p className="pt-2 text-slate-500">此范围内暂无对应记录。</p>}
    </div>}
  </section>;
}
