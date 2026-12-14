import {capabilities,guidance,settingsFor} from "@/lib/capabilities";
import { levels, type Observation } from "@/lib/practice";

export function ObservationFields({ value, change, role, course }: {
  role:string;course:string;
  value: Observation | null; change: (value: Observation | null) => void;
}) {
  const group=capabilities.find(g=>g.items.includes(value?.dimension??""));
  const fields=[["setting","实际场景",settingsFor(value?.dimension??"")],["level","实际表现",levels]] as const;
  return <div className="space-y-3 rounded-xl bg-teal-50/60 p-3 text-xs">
    <label className="flex cursor-pointer items-center gap-2 font-semibold text-teal-900">
      <input type="checkbox" checked={!!value} onChange={e =>
        change(e.target.checked ? { dimension: "", setting: "", level: "", evidence: "" } : null)}/>
      记录能力观察<span className="font-normal">新师可见 · 可选</span>
    </label>
    {value && <>
      <div className="grid grid-cols-2 gap-2">
        <label>观察能力
          <select required name="dimension" aria-label="观察能力" className="input-refined mt-1 w-full px-2 py-2" value={value.dimension}
            onChange={e=>change({...value,dimension:e.target.value,setting:"",level:""})}>
            <option value="">请选择</option>
            {capabilities.map(g=><optgroup label={g.name} key={g.name}>
              {g.items.map(item=><option key={item}>{item}</option>)}
            </optgroup>)}
          </select>
        </label>
        {fields.map(([key, label, items]) => <label key={key} className={key === "level" ? "col-span-2" : ""}>{label}
          <select required name={key} aria-label={label} className="input-refined mt-1 w-full px-2 py-2" value={value[key]}
            onChange={e => change({ ...value, [key]: e.target.value })}>
            <option value="">请选择</option>{items.map(v => <option key={v}>{v}</option>)}
          </select>
        </label>)}
      </div>
      <p className="leading-5 text-teal-900">{role} · {course}　{group ? guidance(group.name,role,course) : "每次选一项实际观察。没有机会时可以留空。"} </p>
      <label className="block">具体表现或待观察原因
        <textarea required name="evidence" maxLength={400} rows={3} className="input-refined mt-1 w-full p-2"
          placeholder="写下当时的任务、教师采取的动作和实际反馈，避免填写学员或家长姓名。"
          value={value.evidence} onChange={e => change({ ...value, evidence: e.target.value })}/>
      </label>
    </>}
  </div>;
}
