import {capabilities,guidance} from "@/lib/capabilities";
import type {ObservationRecord} from "@/lib/practice";
import {isCalendarDate} from "@/lib/retention";
import {InfoTip, SmoothDisclosure} from "@/components/ui/Primitives";

export function CapabilityOverview({role,course,records,onboard,today}:{
  role:string;course:string;records:ObservationRecord[];onboard:string;today:string;
}){
  const valid=records.filter(o=>isCalendarDate(o.date)&&o.date>=onboard&&o.date<=today)
    .sort((a,b)=>b.date.localeCompare(a.date));
  return <section className="space-y-2" aria-label="六维观察">
    <h3 className="text-sm font-bold">六维观察 <span className="ml-2 text-xs font-normal text-secondary">{role} · {course}</span></h3>
    <p className="text-xs text-secondary">记录课堂不同维度上的真实成长表现；点击任意一项可展开查看提示。</p>
    <div className="text-xs text-secondary">
      <InfoTip content="按实际职责选看。每项展示最近一次记录，展开查看依据。还没遇到对应教学场景的项目暂不评定。" label="六维观察说明"/>
    </div>
    {valid.length === 0 ? (
      <p className="rounded-xl border border-dashed border-(--border-subtle) px-3.5 py-2.5 text-xs text-secondary">
        暂未记录课堂六维观察。有实际课堂或演练机会后，记录内容会按维度汇总在这里。
      </p>
    ) : (
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {capabilities.map(g=>{
          const rows=valid.filter(o=>g.items.includes(o.dimension));
          const latest=rows[0];
          return <SmoothDisclosure key={g.name} className="self-start rounded-xl border border-(--border-subtle) p-3 text-xs open:border-(--growth-border)"
            summaryClassName="items-start"
            summary={<span className="flex min-w-0 flex-1 flex-col gap-1 leading-5">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <b className="text-sm font-bold">{g.name}</b>
                <span className="font-normal text-muted">{rows.length?rows.length+" 次":"暂无记录"}</span>
              </span>
              {latest && <span className="block font-normal text-(--growth-text)">{[latest.rehearsal ? "演练" : "", latest.dimension, latest.setting, latest.level].filter(Boolean).join(" · ")}</span>}
            </span>}>
            <p className="mt-2 leading-5 text-secondary">{guidance(g.name,role,course)}</p>
            {latest && <div className="mt-2 border-t border-(--border-subtle) pt-2 leading-5">
              <span className="text-secondary">{latest.date} · {latest.author}</span>
              <p className="whitespace-pre-wrap break-words">{latest.evidence}</p>
            </div>}
          </SmoothDisclosure>;
        })}
      </div>
    )}
  </section>;
}
