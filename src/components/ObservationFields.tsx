import {capabilities,guidance,settingsFor}from "@/lib/capabilities";
import {levels, type Observation} from "@/lib/practice";
import {SelectField, TactileCheckbox} from "@/components/ui/Primitives";

export function ObservationFields({ value, change, role, course }: {
  role:string;course:string;
  value: Observation | null; change: (value: Observation | null) => void;
}) {
  const group=capabilities.find(g=>g.items.includes(value?.dimension??""));
  const fields=[["setting","实际场景",settingsFor(value?.dimension??"")],["level","实际表现",levels]] as const;
  return <div className="surface-brand-soft space-y-3 rounded-xl border p-3 text-xs">
    <TactileCheckbox
      checked={!!value}
      onChange={checked => change(checked ? { dimension: "", setting: "", level: "", evidence: "" } : null)}
      label="记录能力观察"
      description="新师可见 · 可选"
    />
    {value && <>
      <div className="grid grid-cols-2 gap-2">
        <SelectField label="观察能力" required name="dimension" value={value.dimension}
          onChange={e=>change({...value,dimension:e.target.value,setting:"",level:""})}>
          <option value="">请选择</option>
          {capabilities.map(g=><optgroup label={g.name} key={g.name}>
            {g.items.map(item=><option key={item}>{item}</option>)}
          </optgroup>)}
        </SelectField>
        {fields.map(([key, label, items]) => <SelectField key={key} label={label} required name={key} value={value[key]}
          wrapperClassName={key === "level" ? "col-span-2" : undefined}
          onChange={e => change({ ...value, [key]: e.target.value })}>
          <option value="">请选择</option>{items.map(v => <option key={v}>{v}</option>)}
        </SelectField>)}
      </div>
      <p className="leading-5">{role} · {course}　{group ? guidance(group.name,role,course) : "每次选一项实际观察。没有机会时可以留空。"}</p>
      <label className="block">具体表现或待观察原因
        <textarea required name="evidence" maxLength={400} rows={3} className="input-refined mt-1 w-full p-2"
          placeholder="写下当时的任务、教师采取的动作和实际反馈，避免填写学员或家长姓名。"
          value={value.evidence} onChange={e => change({ ...value, evidence: e.target.value })}/>
      </label>
    </>}
  </div>;
}
