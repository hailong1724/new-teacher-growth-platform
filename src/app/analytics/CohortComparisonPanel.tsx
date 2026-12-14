import { useState } from "react";
import type { CohortComparison } from "@/lib/cohort-comparison";

export function CohortComparisonPanel({data}:{data:CohortComparison}) {
  const [target,setTarget]=useState<"exits"|"awards">("exits");
  const [axis,setAxis]=useState(0);
  const outcome=data[target];
  const group=outcome.axes[axis];
  const exits=target==="exits";
  return <section aria-label="入职背景与结果对照" className="card-surface min-w-0 space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-bold">入职背景与结果对照</h2>
      <div className="flex rounded-xl bg-slate-100 p-1 text-xs">
        {(["exits","awards"] as const).map(k=><button key={k} aria-pressed={target===k}
          className="rounded-lg px-3 py-2 font-semibold aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
          onClick={()=>setTarget(k)}>{k==="exits"?"90 天内离开":"转正时获评优秀"}</button>)}
      </div>
    </div>
    <details className="text-xs text-slate-500">
      <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">口径与样本说明</summary>
      <p className="mt-1 leading-5">
        {exits ? "以走满 90 天且去向可核对的入职者为分母，含主动离开和试用期淘汰。"
          : "以有有效锁定转正审批的人为分母，使用审批时的优秀标记。包含后来离职者，不能代表转正后持续表现。"}
        沿用上方日期、期次和项目筛选。指定项目时要求入职和当前项目均匹配，另排除 {data.unmatched} 人。只使用入职时确认的资料。
      </p>
    </details>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <select aria-label="入职背景分组" className="input-refined max-w-full px-3 py-2 text-sm"
        value={axis} onChange={e=>setAxis(Number(e.target.value))}>
        {outcome.axes.map((a,i)=><option key={a.title} value={i}>{a.title}</option>)}
      </select>
      <p className="text-sm">符合结果口径 <b>{outcome.size}</b> 人　资料齐全 <b>{group.known}</b> 人　待核实 <b>{group.missing}</b> 人</p>
    </div>
    {group.rows.length ? <>
      <div className="space-y-2 sm:hidden">
        {group.rows.map(r=><article key={r.label} className="rounded-xl bg-slate-50 p-3 text-xs tabular-nums">
          <div className="flex flex-wrap justify-between gap-1">
            <strong className="break-all">{r.label}</strong>
            <span>差值 {r.gap>0?"+":""}{r.gap} 个百分点</span>
          </div>
          <div className="mt-3 grid grid-cols-2 divide-x divide-slate-200 text-slate-600">
            <div>{exits?"本组离开":"本组获评优秀"}
              <p className="mt-1"><strong className="text-base text-teal-800">{r.rate}%</strong>　{r.hits}/{r.total}</p>
            </div>
            <div className="pl-3">其余已知组
              <p className="mt-1"><strong className="text-base text-slate-800">{r.baseline}%</strong>　{r.restHits}/{r.rest}</p>
            </div>
          </div>
        </article>)}
      </div>
      <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[560px] text-left text-sm tabular-nums">
        <thead className="bg-slate-50 text-xs text-slate-600"><tr>
          {["入职背景",exits?"本组离开":"本组获评优秀","其余已知组","差值（百分点）"].map(h=>
            <th key={h} scope="col" className="p-3">{h}</th>)}
        </tr></thead>
        <tbody>{group.rows.map(r=><tr key={r.label} className="border-b border-slate-100">
          <th scope="row" className="p-3">{r.label}</th>
          <td className="p-3">{r.hits}/{r.total} · {r.rate}%</td>
          <td className="p-3">{r.restHits}/{r.rest} · {r.baseline}%</td>
          <td className="p-3">{r.gap>0?"+":""}{r.gap}</td>
        </tr>)}</tbody>
      </table>
    </div></> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
      {group.known===0 ? "暂无符合口径且已核实该项背景的记录。" : "暂无人数足够的对照组。"}
    </p>}
    <details className="text-xs text-slate-500">
      <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">口径与样本说明</summary>
      <p className="mt-1 leading-5">
        入职 {data.started} 人，其中 {data.noHire} 人缺首次入职记录。
        {exits && <>观察中 {data.pending} 人，离职日期待核对 {data.unknown} 人。</>}
        本组和其余资料齐全者各满 {data.minimum} 人才展示。差值按原始人数计算。差异仅描述当前样本，未校正岗位、批次等因素，不能用于个人预测。
      </p>
    </details>
  </section>;
}
