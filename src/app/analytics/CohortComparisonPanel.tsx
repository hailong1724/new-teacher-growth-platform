import { EmptyState, InfoTip, SegmentedTabs, SelectField } from "@/components/ui/Primitives";
import { useState } from "react";
import type { CohortComparison } from "@/lib/cohort-comparison";

function RateBar({ value, baseline = false }: { value: number; baseline?: boolean }) {
  return <div aria-hidden className="mt-1.5 h-1 overflow-hidden rounded-full bg-(--surface-subtle)">
    <div className="h-full rounded-full" style={{
      width: `${value}%`, backgroundColor: baseline ? "var(--chart-muted)" : "var(--chart-primary)",
    }} />
  </div>;
}

export function CohortComparisonPanel({data}:{data:CohortComparison}) {
  const [target,setTarget]=useState<"exits"|"awards">("exits");
  const [axis,setAxis]=useState(0);
  const outcome=data[target];
  const group=outcome.axes[axis];
  const exits=target==="exits";
  return <section aria-label="入职背景与结果对照" className="card-surface min-w-0 space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1">
        <h2 className="font-bold">入职背景与结果对照</h2>
          <InfoTip label="结果口径与样本说明" content={<>
            <p>
        {exits ? "以走满 90 天且去向可核对的入职者为分母，含主动离开和试用期淘汰。"
          : "以有有效锁定转正审批的人为分母，使用审批时的优秀标记。包含后来离职者，不能代表转正后持续表现。"}
        沿用上方日期、期次和项目筛选。指定项目时要求入职和当前项目均匹配，另排除 {data.unmatched} 人。只使用入职时确认的资料。
      </p>
          </>} />
      </div>
      <SegmentedTabs<"exits" | "awards"> ariaLabel="对照结果" size="sm" value={target} onChange={setTarget}
        options={[{ value: "exits", label: "90 天内离开" }, { value: "awards", label: "转正时获评优秀" }]} />
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <SelectField aria-label="入职背景分组" wrapperClassName="max-w-full" className="!w-auto max-w-full text-sm"
        value={axis} onChange={e=>setAxis(Number(e.target.value))}>
        {outcome.axes.map((a,i)=><option key={a.title} value={i}>{a.title}</option>)}
      </SelectField>
      <div className="flex items-center gap-1 text-sm"><p>符合结果口径 <b>{outcome.size}</b> 人　资料齐全 <b>{group.known}</b> 人　待核实 <b>{group.missing}</b> 人</p>
          <InfoTip label="分组口径与样本说明" content={<>
            <p>
        入职 {data.started} 人，其中 {data.noHire} 人缺首次入职记录。
        {exits && <>观察中 {data.pending} 人，离职日期待核对 {data.unknown} 人。</>}
        本组和其余资料齐全者各满 {data.minimum} 人才展示。差值按原始人数计算。差异仅描述当前样本，未校正岗位、批次等因素，不能用于个人预测。
      </p>
          </>} /></div>
    </div>
    {group.rows.length ? <>
      <div className="space-y-2 sm:hidden">
        {group.rows.map(r=><article key={r.label} className="rounded-xl bg-(--surface-subtle) p-3 text-xs tabular-nums">
          <div className="flex flex-wrap justify-between gap-1">
            <strong className="break-all">{r.label}</strong>
            <span>差值 {r.gap>0?"+":""}{r.gap} 个百分点</span>
          </div>
          <div className="mt-3 grid grid-cols-2 divide-x divide-(--border-subtle) text-secondary">
            <div>{exits?"本组离开":"本组获评优秀"}
              <p className="mt-1"><strong className="text-base text-brand">{r.rate}%</strong>　{r.hits}/{r.total}</p>
            </div>
            <div className="pl-3">其余已知组
              <p className="mt-1"><strong className="text-base text-(--page-text)">{r.baseline}%</strong>　{r.restHits}/{r.rest}</p>
            </div>
          </div>
        </article>)}
      </div>
      <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[560px] text-left text-sm tabular-nums">
        <thead className="bg-(--surface-subtle) text-xs text-secondary"><tr>
          {["入职背景",exits?"本组离开":"本组获评优秀","其余已知组","差值（百分点）"].map(h=>
            <th key={h} scope="col" className="p-3">{h}</th>)}
        </tr></thead>
        <tbody>{group.rows.map(r=><tr key={r.label} className="border-b border-(--border-subtle)">
          <th scope="row" className="p-3">{r.label}</th>
          <td className="p-3">{r.hits}/{r.total} · {r.rate}%<RateBar value={r.rate} /></td>
          <td className="p-3">{r.restHits}/{r.rest} · {r.baseline}%<RateBar value={r.baseline} baseline /></td>
          <td className="p-3">{r.gap>0?"+":""}{r.gap}</td>
        </tr>)}</tbody>
      </table>
    </div></> : <EmptyState illustration="compass" title={group.known===0 ? "暂无符合口径且已核实该项背景的记录。" : "暂无人数足够的对照组。"} />}
  </section>;
}
