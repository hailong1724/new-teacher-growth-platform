import { SchoolTag } from "../SchoolTag";
import { useState, type ReactNode } from "react";
import { SlideDrawer, StatusBadge } from "@/components/ui/Primitives";
import { parsePreServiceTemplateItems } from "@/lib/domain";
import { displayRate, measures, type MonthData } from "@/lib/month-report";
import { dossierAxes, type TeacherEvalExtras } from "@/lib/teacher-eval-extras";

type Person = {
  id: string; name: string; university: string; education: string; gender: string;
  major: string; certStatus: string; age: number; schoolTag: string;
  priorBackground?: string; teachingMetrics: MonthData[];
};

function chip(value?: string, tone = "project-chip-0") {
  return value && value !== "待补录" ? <span className={"inline-block max-w-full rounded-full border px-2 py-0.5 text-xs wrap-anywhere " + tone}>{value}</span> : "—";
}

function Facts({ entries }: { entries: [string, ReactNode][] }) {
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
    {entries.map(([label, value]) => <div key={label} className="min-w-0 wrap-anywhere">
      <dt className="text-xs text-secondary">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{value === "" ? "—" : value ?? "—"}</dd>
    </div>)}
  </dl>;
}

export function PersonalInfo({ teacher: t, personalityTag }: { teacher: Person; personalityTag?: string }) {
  return <section className="mx-3 mt-3 rounded-xl border border-(--border-strong) p-3 sm:mx-6">
    <h2 className="mb-2 font-bold">个人信息</h2>
    <Facts entries={[
      ["毕业院校", t.university], ["院校类别", t.schoolTag ? <SchoolTag category={t.schoolTag} /> : "—"], ["最高学历", chip(t.education)], ["性格标签", chip(personalityTag, "project-chip-3")],
      ["专业", t.major], ["性别", t.gender], ["年龄", t.age > 0 ? t.age + " 岁" : null], ["持证情况", chip(t.certStatus, t.certStatus === "已持证" ? "project-chip-2" : "surface-subtle")],
    ]} />
  </section>;
}

function Radar({ scores = {} }: { scores?: TeacherEvalExtras["dossierScores"] }) {
  const point = (i: number, r: number) => ({
    x: 170 + Math.sin(i * Math.PI / 3) * r, y: 115 - Math.cos(i * Math.PI / 3) * r,
  });
  const polygon = (scale: number[]) => scale.map((r,i) => {
    const {x,y} = point(i, r * 15);
    return x + "," + y;
  }).join(" ");
  const values = dossierAxes.map(axis => scores[axis]);
  return <svg viewBox="0 0 340 230" className="mx-auto w-full max-w-96 text-brand" role="img"
    aria-label={dossierAxes.map(axis => axis + " " + (scores[axis] ?? "待评")).join("，")}>
    {[1,2,3,4,5].map(r => <polygon key={r} points={polygon(dossierAxes.map(() => r))}
      stroke="var(--border-strong)" fill="none" />)}
    {dossierAxes.map((axis,i) => {
      const p = point(i,75);
      return <line key={axis} x1="170" y1="115" x2={p.x} y2={p.y} stroke="var(--border-strong)" />;
    })}
    {values.every((v): v is number => v != null) && <polygon points={polygon(values)}
      fill="currentColor" fillOpacity=".14" stroke="currentColor" strokeWidth="2" />}
    {dossierAxes.map((axis,i) => {
      const v = scores[axis];
      const p = point(i, (v ?? 0)*15);
      const label = point(i, i%3 ? 125 : 97);
      return <g key={axis}>
        {v != null && <circle cx={p.x} cy={p.y} r="4" fill="currentColor" />}
        <text x={label.x} y={label.y-2} textAnchor="middle" fontSize="13" fill="var(--page-text)">{axis}</text>
        <text x={label.x} y={label.y+14} textAnchor="middle" fontSize="13" fontWeight="bold" fill="currentColor">{v ?? "—"}</text>
      </g>;
    })}
  </svg>;
}

export function ProfileOverview({ teacher: t, extras, editable, onSaved }: {
  teacher: Person; extras: TeacherEvalExtras; editable: boolean; onSaved: (v: TeacherEvalExtras) => void;
}) {
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const month = t.teachingMetrics[0];
  return <section className="card-surface p-4">
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <h2 className="font-bold">综合档案</h2>
      <StatusBadge tone="warm" label="仅内部可见，新师不可见" />
      {editable && <button className="btn-secondary ml-auto px-3 py-1 text-sm" onClick={() => {setError("");setOpen(true);}}>补录评估</button>}
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <Facts entries={[["学历",chip(t.education)],["性格标签",chip(extras.personalityTag, "project-chip-3")],["年龄",t.age > 0 ? t.age : null],["性别",t.gender]]} />
        <div className="wrap-anywhere text-sm"><span className="mr-3 text-secondary">持证资质</span>{chip(t.certStatus, t.certStatus === "已持证" ? "project-chip-2" : "surface-subtle")}</div>
        <div className="whitespace-pre-wrap wrap-anywhere text-sm"><span className="mr-3 text-secondary">相关经验</span>{t.priorBackground || "—"}</div>
        <h3 className="border-t border-(--border-subtle) pt-3 text-sm font-bold">带班表现　{month?.period}</h3>
        <Facts entries={[["带班量",month?.classCount],["续班率",month ? displayRate(month,measures[1]) : null],
          ["应续人数",month?.renewalBase],["实续人数",month?.renewalCount]]} />
      </div>
      <div className="min-w-0 lg:border-l lg:border-(--border-subtle) lg:pl-4">
        <h3 className="text-sm font-bold">能力雷达 <span className="text-xs font-normal text-secondary">5 分制</span></h3>
        <Radar scores={extras.dossierScores} />
      </div>
    </div>
    <SlideDrawer open={open} onClose={() => !busy && setOpen(false)} title={t.name + " · 补录评估"} maxWidth="max-w-md">
      {open && <form className="space-y-4 p-4 text-sm" onSubmit={async event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const dossierScores = Object.fromEntries(dossierAxes.filter(axis => form.get(axis) !== "").map(axis => [axis,Number(form.get(axis))]));
        setBusy(true);
        setError("");
        try {
          const res = await fetch("/api/teachers/" + t.id + "/eval-extras", {method:"PATCH",
            headers:{"Content-Type":"application/json"},body:JSON.stringify({personalityTag:form.get("personalityTag"),dossierScores})});
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "保存失败");
          onSaved(data.extras);
          setOpen(false);
        } catch (e) { setError(e instanceof Error ? e.message : "保存失败"); }
        finally { setBusy(false); }
      }}>
        <StatusBadge tone="warm" label="仅内部可见，新师不可见" />
        <label className="block">性格标签<input name="personalityTag" maxLength={30} placeholder="如耐心细致" className="input-refined mt-1 block w-full p-2" defaultValue={extras.personalityTag}/></label>
        <div className="grid grid-cols-2 gap-3">{dossierAxes.map(axis => <label key={axis}>{axis}
          <input name={axis} type="number" min="0" max="5" step="0.1" placeholder="0–5 分" defaultValue={extras.dossierScores?.[axis]}
            className="input-refined mt-1 block w-full p-2" /></label>)}</div>
        {error && <p role="alert" className="surface-danger-soft p-2">{error}</p>}
        <button disabled={busy} className="btn-primary-glow px-4 py-2">保存</button>
      </form>}
    </SlideDrawer>
  </section>;
}

export type TrainingRow = {
  id: string; round: number; scoresJson?: string; subjectTestScore?: number | null;
  trainerStageEval?: string; trainerAttitudeEval?: string; trainerSocialEval?: string;
  cohort?: { name: string; template?: {itemsJson: string} | null } | null;
};

export function TrainingDetails({ rows }: { rows?: TrainingRow[] }) {
  return <>{rows?.slice().reverse().map(row => {
    let scores: Record<string, number> = {};
    try { scores = JSON.parse(row.scoresJson || "{}") ?? {}; } catch { /* Older imports may lack item scores. */ }
    const items = parsePreServiceTemplateItems(row.cohort?.template?.itemsJson, [])
      .filter(item => Number.isFinite(scores[item.code]));
    const notes = [["阶段评价",row.trainerStageEval],["学习态度",row.trainerAttitudeEval],["团队协作",row.trainerSocialEval]];
    if (!items.length && row.subjectTestScore == null && !notes.some(([,v]) => v)) return null;
    return <section key={row.id} className="card-surface space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">职前成绩</h2>
        <span className="text-sm text-secondary">{row.cohort?.name} · 第 {row.round} 轮</span>
        <StatusBadge tone="warm" label="仅内部可见，新师不可见" /></div>
      <Facts entries={[["功底测",row.subjectTestScore],...items.map(item => [
        item.label.replace(/day\s*(\d+)/ig,"第 $1 天"), scores[item.code] + " / " + item.maxScore,
      ] as [string,string])]} />
      {notes.map(([label,value]) => value && <div key={label} className="border-t border-(--border-subtle) pt-2 text-sm">
        <strong>{label}</strong><p className="whitespace-pre-wrap wrap-anywhere">{value}</p></div>)}
    </section>;
  })}</>;
}
