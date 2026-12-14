import {capabilities,guidance} from "@/lib/capabilities";
import type {ObservationRecord} from "@/lib/practice";
import {isCalendarDate} from "@/lib/retention";

export function CapabilityOverview({role,course,records,onboard,today}:{
  role:string;course:string;records:ObservationRecord[];onboard:string;today:string;
}){
  const valid=records.filter(o=>isCalendarDate(o.date)&&o.date>=onboard&&o.date<=today)
    .sort((a,b)=>b.date.localeCompare(a.date));
  return <section className="space-y-2" aria-label="六维观察">
    <h3 className="text-sm font-bold">六维观察 <span className="ml-2 text-xs font-normal text-slate-600">{role} · {course}</span></h3>
    <details className="text-xs text-slate-400"><summary className="cursor-pointer hover:text-slate-600">口径说明</summary>
      <p className="mt-1 leading-5 text-slate-500">按实际职责选看。每项展示最近一次记录，展开查看依据。没有机会或未记录的项目不计分。</p>
    </details>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {capabilities.map(g=>{
        const rows=valid.filter(o=>g.items.includes(o.dimension));
        const latest=rows[0];
        return <details key={g.name} className="self-start rounded-xl border border-slate-200 p-3 text-xs open:border-teal-300">
          <summary className="cursor-pointer leading-5">
            <b className="text-sm">{g.name}</b>
            <span className="ml-2 text-slate-500">{rows.length?rows.length+" 次":"暂无记录"}</span>
            {latest && <span className="mt-1 block text-teal-800">{" "}{latest.rehearsal && "演练 · "}{latest.dimension} · {latest.setting} · {latest.level}</span>}
          </summary>
          <p className="mt-2 leading-5 text-slate-600">{guidance(g.name,role,course)}</p>
          {latest && <div className="mt-2 border-t pt-2 leading-5">
            <span className="text-slate-500">{latest.date} · {latest.author}</span>
            <p className="whitespace-pre-wrap break-words">{latest.evidence}</p>
          </div>}
        </details>;
      })}
    </div>
  </section>;
}
