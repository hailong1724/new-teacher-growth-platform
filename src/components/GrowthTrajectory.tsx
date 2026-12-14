import { ArrowRight, History } from "lucide-react";
import { elapsed, milestoneDates, monthlyHistory, needsHelp, supportComparisons, trajectories } from "@/lib/development";
import type { ObservationRecord, PracticeRecord } from "@/lib/practice";

export function GrowthTrajectory({ observations, rows, onboard, today }: {
  observations: ObservationRecord[]; rows: PracticeRecord[]; onboard: string | null; today: string;
}) {
  const groups = trajectories(observations.filter(o => (!onboard || o.date >= onboard) && o.date <= today));
  const validRows = rows.filter(e => e.kind === "撤销" || ((!onboard || e.occurredOn >= onboard) && e.occurredOn <= today));
  const dates = milestoneDates(validRows);
  const comparisons = onboard ? supportComparisons(validRows, groups) : [];
  const monthly = onboard ? groups.flatMap(g => {
    const { months, assisted } = monthlyHistory(g.history);
    return months.length > 1 ? [{ key: g.key, months, assisted }] : [];
  }) : [];
  const durations = [
    ["入职到独立授课", elapsed(onboard, dates.solo)],
    ["建议试教到独立授课", elapsed(dates.ready, dates.solo)],
    ["独立授课到稳定履职", elapsed(dates.solo, dates.stable)],
    ["入职到稳定履职", elapsed(onboard, dates.stable)],
  ] as const;
  if (!groups.length && !comparisons.length && !durations.some(([,d]) => d !== null)) return null;
  return <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
    {groups.length > 0 && <>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className="flex items-center gap-1.5 font-bold"><History className="text-teal-700" size={16}/>能力成长轨迹</h3>
        <span className="text-xs text-slate-500">同一场景对照 · 展开查看观察依据</span>
      </div>
      {monthly.length > 0 && <section className="space-y-3 rounded-xl bg-slate-50 p-3" aria-label="跨月观察">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          <strong className="text-slate-900">跨月观察</strong>
          <details className="text-xs text-slate-400"><summary className="cursor-pointer hover:text-slate-600">口径说明</summary>
            <p className="mt-1 leading-5">每月取最后一次记录，跳过缺记录的月份。待观察不判断进退。</p>
          </details>
        </div>
        {monthly.map(({ key, months, assisted }) => <div key={key}>
          <div className="mb-2 flex flex-wrap justify-between gap-1 text-xs">
            <strong>{key.replace("/", " · ")}</strong>
            <span className="text-slate-600">{months.length} 个月有记录 · {assisted} 个月需要协助</span>
          </div>
          <ol className="flex flex-wrap gap-2">
            {months.slice().reverse().map(m => <li key={m.date}
              className={`rounded-lg px-3 py-2 text-xs ${needsHelp(m.level) ? "bg-amber-100/70 text-amber-950" :
                m.level === "待观察" ? "bg-slate-200 text-slate-700" : "bg-teal-100/70 text-teal-950"}`}>
              <time className="block tabular-nums" dateTime={m.date}>{m.date}</time>
              <strong className="mt-1 block">{m.level}</strong>
            </li>)}
          </ol>
        </div>)}
      </section>}
      <div className="divide-y divide-slate-100">
        {groups.map(({ key, current, previous, history },index) =>
          <details key={key} className="group py-2.5">
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{current.dimension}
                <span className="ml-2 text-xs font-normal text-slate-500">{current.setting} · {history.length} 次</span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-xs">
                {previous && <><span className="text-slate-500">{previous.level}</span><ArrowRight size={14} className="text-slate-400"/></>}
                <strong className={`rounded-md px-2 py-1 ${needsHelp(current.level) ? "bg-amber-50 text-amber-900" :
                  current.level === "待观察" ? "bg-slate-100 text-slate-600" : "bg-teal-50 text-teal-800"}`}>{current.level}</strong>
                <span className="text-indigo-700 group-open:hidden">展开</span><span className="hidden text-indigo-700 group-open:inline">收起</span>
              </span>
            </summary>
            <ol className="ml-1 mt-3 space-y-3 border-l border-slate-200 pl-4">
              {history.map((h,i) => <li key={i} className="relative">
                <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-teal-600 ring-4 ring-white"/>
                <p className="text-xs text-slate-600">{h.date} · {h.author} · {h.level}</p>
                <p className="mt-1 whitespace-pre-wrap leading-6">{h.evidence}</p>
              </li>)}
            </ol>
            {index === 0 && !previous && current.level !== "待观察" && <p className="mt-2 text-xs text-slate-500">有第二次同场景表现后可对照变化。</p>}
          </details>)}
      </div>
      <div className="rounded-lg bg-slate-50 p-3">
        <p className="text-xs font-semibold text-teal-800">最近能力观察 · {groups[0].current.date} · {groups[0].current.author}</p>
        <p className="mt-1 whitespace-pre-wrap leading-6">{groups[0].current.evidence}</p>
      </div>
    </>}
    {comparisons.length > 0 && <section aria-label="支持安排前后对照" className="space-y-2 text-xs leading-5">
      <h4 className="font-semibold">支持安排前后对照</h4>
      {comparisons.map(({ title, pairs }, i) => <div key={i} className="space-y-1 border-l-2 border-indigo-200 pl-3">
        <p className="font-semibold">{title}</p>
        {pairs.length ? pairs.map(pair => <p key={pair}>{pair}</p>) :
          <p className="text-slate-600">暂无可对照的同场景观察。</p>}
      </div>)}
      <details className="text-xs text-slate-400"><summary className="cursor-pointer hover:text-slate-600">口径说明</summary>
        <p className="mt-1 leading-5">取最近三项安排，对照安排日前和下次安排前的最近表现，排除安排当天。变化原因需结合实际带教核实。</p>
      </details>
    </section>}
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
      {durations.map(([label, d]) => d !== null && <span key={label}>{label} <strong className="text-slate-900">{d} 天</strong></span>)}
    </div>
  </div>;
}
