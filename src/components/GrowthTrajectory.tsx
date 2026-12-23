import { ArrowRight, History } from "lucide-react";
import { elapsed, milestoneDates, monthlyHistory, needsHelp, supportComparisons, trajectories } from "@/lib/development";
import type { ObservationRecord, PracticeRecord } from "@/lib/practice";
import { InfoTip, SmoothDisclosure } from "@/components/ui/Primitives";

const levelPill = (level: string) =>
  `rounded-md px-2 py-1 ${needsHelp(level) ? "surface-warm-soft" :
    level === "待观察" ? "surface-subtle text-secondary" : "surface-growth-soft"}`;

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
    ["入职 → 独立授课", elapsed(onboard, dates.solo)],
    ["建议试教 → 独立授课", elapsed(dates.ready, dates.solo)],
    ["独立授课 → 稳定授课", elapsed(dates.solo, dates.stable)],
    ["入职 → 稳定授课", elapsed(onboard, dates.stable)],
  ] as const;
  if (!groups.length && !comparisons.length && !durations.some(([,d]) => d !== null)) return null;
  return <div className="card-surface space-y-3 p-3.5 text-sm">
    {groups.length > 0 && <>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className="flex items-center gap-1.5 font-bold"><History className="text-brand" size={16}/>能力成长轨迹</h3>
        <span className="text-secondary text-xs">同一场景对照 · 展开查看观察依据</span>
      </div>
      {monthly.length > 0 && <section className="surface-subtle space-y-3 rounded-xl border p-3" aria-label="跨月观察">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-secondary">
          <strong>跨月观察</strong>
          <InfoTip content="每个月看最近一次记录；还没记录的月份先空着，待观察不代表退步，只是还需要再看一看。" label="跨月观察说明"/>
        </div>
        {monthly.map(({ key, months, assisted }) => <div key={key}>
          <div className="mb-2 flex flex-wrap justify-between gap-1 text-xs">
            <strong>{key.replace("/", " · ")}</strong>
            <span className="text-secondary">{months.length} 个月有记录 · {assisted} 个月需要协助</span>
          </div>
          <ol className="flex flex-wrap gap-2">
            {months.slice().reverse().map(m => <li key={m.date}
              className={`rounded-lg px-3 py-2 text-xs ${needsHelp(m.level) ? "surface-warm-soft" :
                m.level === "待观察" ? "surface-subtle text-secondary" : "surface-growth-soft"}`}>
              <time className="block tabular-nums" dateTime={m.date}>{m.date}</time>
              <strong className="mt-1 block">{m.level}</strong>
            </li>)}
          </ol>
        </div>)}
      </section>}
      <div className="divide-y divide-(--border-subtle)">
        {groups.map(({ key, current, previous, history },index) =>
          <SmoothDisclosure key={key} className="group py-2.5"
            summary={<span className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{current.dimension}
                <span className="ml-2 text-xs font-normal text-secondary">{current.setting} · {history.length} 次</span>
              </span>
              <span className="flex flex-wrap items-center gap-2 text-xs">
                {previous && <><span className="text-secondary">{previous.level}</span><ArrowRight size={14} className="text-muted" aria-label="变化为"/></>}
                <strong className={levelPill(current.level)}>{current.level}</strong>
              </span>
            </span>}
            summaryClassName="font-semibold">
            <ol className="ml-1 mt-3 space-y-3 border-l border-(--border-subtle) pl-4">
              {history.map((h,i) => <li key={i} className="relative">
                <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-(--growth-color) ring-4 ring-(--surface-card)"/>
                <p className="text-xs text-secondary">{h.date} · {h.author} · {h.level}</p>
                <p className="mt-1 whitespace-pre-wrap leading-6">{h.evidence}</p>
              </li>)}
            </ol>
            {index === 0 && !previous && current.level !== "待观察" && <p className="mt-2 text-xs text-secondary">有第二次同场景表现后可对照变化。</p>}
          </SmoothDisclosure>)}
      </div>
      <div className="surface-growth-soft rounded-lg border p-3">
        <p className="text-xs font-semibold">最近能力观察 · {groups[0].current.date} · {groups[0].current.author}</p>
        <p className="mt-1 whitespace-pre-wrap leading-6">{groups[0].current.evidence}</p>
      </div>
    </>}
    {comparisons.length > 0 && <section aria-label="支持安排前后对照" className="space-y-2 text-xs leading-5">
      <h4 className="font-semibold">支持安排前后对照</h4>
      {comparisons.map(({ title, pairs }, i) => <div key={i} className="space-y-1 border-l-2 border-(--brand-soft-border) pl-3">
        <p className="font-semibold">{title}</p>
        {pairs.length ? pairs.map(pair => <p key={pair}>{pair}</p>) :
          <p className="text-secondary">最近还没有可以对照的同场景观察，之后有了会自动出现在这里。</p>}
      </div>)}
      <div className="text-secondary">
        <InfoTip content="对照最近几次支持安排前后的课堂表现，看看安排有没有帮到新师；变化原因还需结合日常带教一起判断。" label="支持安排对照说明"/>
      </div>
    </section>}
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-secondary">
      {durations.map(([label, d]) => d !== null && <span key={label}>{label} <strong className="text-(--page-text)">{d} 天</strong></span>)}
    </div>
  </div>;
}
