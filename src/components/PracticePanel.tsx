"use client";

import { CapabilityOverview } from "./CapabilityOverview";
import { GrowthBrief } from "./GrowthAssistant";
import { personalEvidence } from "@/lib/growth-brief";
import { GrowthTrajectory } from "./GrowthTrajectory";
import { useEffect, useRef, useState } from "react";
import { BookOpenCheck, CalendarClock } from "lucide-react";
import { courses, courseState, milestones, outcomes, practiceQueue, supports, type PracticeData, type PracticeRecord } from "@/lib/practice";

const input = "input-refined mt-1 block w-full min-w-0 px-3 py-2 text-sm font-normal text-slate-900";
const button = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold hover:border-indigo-400";
const primary = "rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700";
type Save = (body: Record<string, unknown>) => void;

function PracticeActions({ data, course, rows, save }: {
  data: PracticeData; course: string; rows: PracticeRecord[]; save: Save;
}) {
  const { facts, task, visit, waiting } = courseState(rows);
  const available = milestones.filter((m,i) => (i === 0 ? data.mentor : data.lead) && !facts.some(f => f.kind === m));
  const [mode, setMode] = useState("");
  const [fact, setFact] = useState(available[0]);
  const [result, setResult] = useState("");
  const [withdraw, setWithdraw] = useState<PracticeRecord>();
  const kind = mode === "节点" ? fact : mode;
  const mentorTask = task?.owner === "导师";
  const canReview = task && (mentorTask ? data.mentor : data.lead);
  const recording = mode === "节点";
  const review = mode === "复查" || mode === "导师反馈";
  const scheduling = mode === "安排支持";
  const canWrite = !!data.onboardDate && (data.mentor || data.lead);
  return <>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
      {milestones.map((m,i) => {
        const entry = facts.find(e => e.kind === m);
        return <div key={m} className={`rounded-lg p-3 text-xs ${entry ? "bg-teal-50 text-teal-900" : "bg-slate-50 text-slate-600"}`}>
          <div className="font-semibold">{m}</div>
          <div className="mt-1 tabular-nums">{entry?.occurredOn || "暂无记录"}</div>
          {entry?.category && <div className="mt-1">{entry.category}</div>}
          {entry && canWrite && (i === 0 ? data.mentor : data.lead) && !mode &&
            <button type="button" className="mt-1 underline" onClick={() => { setWithdraw(entry); setMode("撤销"); }}>撤销记录</button>}
        </div>;
      })}
    </div>
    {task && visit && <details className="text-xs text-slate-400"><summary className="cursor-pointer hover:text-slate-600">口径说明</summary>
      <p className="mt-1 leading-5 text-slate-500">本课型仍待上岗回访确认。其他支持的复查不会关闭这项提醒。</p>
    </details>}
    {task ? <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm leading-6 text-amber-950">
      <div className="flex flex-wrap items-center gap-2 font-semibold">
        <CalendarClock size={16}/>{task.kind === "导师反馈" ? "导师已反馈，待项目确认" : task.category}
        <span className="text-xs font-medium">{mentorTask ? data.mentorName || "待配导师" : "项目主管"} · {task.dueDate} 复查
          {task.dueDate < data.today ? "（已到期）" : task.dueDate === data.today ? "（今天）" : ""}</span>
      </div>
      <p className="whitespace-pre-wrap">{task.kind === "导师反馈" && `${task.category} · `}{task.detail}</p>
    </div> : (waiting || visit) && <p className="rounded-lg bg-indigo-50 px-3 py-2.5 text-sm text-indigo-900">
      {visit ? "已上岗，待项目安排回访，了解授课表现和工作负荷。" : "导师已建议试教，待项目协调真实授课机会。"}
    </p>}
    {canWrite && !mode && <div className="flex flex-wrap gap-2">
      {canReview && <button type="button" className={primary} onClick={() => setMode(mentorTask ? "导师反馈" : "复查")}>
        {mentorTask ? "反馈支持结果" : "记录项目复查"}</button>}
      {!!available.length && <button type="button" className={button} onClick={() => setMode("节点")}>
        {data.lead ? "记录上岗节点" : "建议独立试教"}</button>}
      {data.lead && <button type="button" className={button} onClick={() => setMode("安排支持")}>
        {task ? "调整支持安排" : "安排支持"}</button>}
    </div>}
    {mode && <form className="space-y-3 rounded-xl bg-slate-50 p-4 text-xs font-semibold" onSubmit={e => {
      e.preventDefault();
      save({ ...Object.fromEntries(new FormData(e.currentTarget)), action: "practice", kind, course,
        revision: data.revision, project: data.project, classRole: data.classRole,
        relatedId: mode === "撤销" ? withdraw?.id : task?.id });
    }}>
      <p className="text-slate-600">{course} · {mode === "撤销" ? `撤销「${withdraw?.kind}」后可重新录入，原记录保留` :
        scheduling && task ? "新安排将替代当前复查任务" : recording ? "按真实发生日期记录" : mode} · 新师可见</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {recording && <>
          <label>上岗节点<select className={input} value={fact} onChange={e => setFact(e.target.value)}>
            {available.map(m => <option key={m}>{m}</option>)}</select></label>
          <label>发生日期<input type="date" className={input} required name="occurredOn"
            defaultValue={data.today} min={data.onboardDate || undefined} max={data.today}/></label>
          {fact === "首次持续带班" && <label>带班方式<select className={input} name="category" required defaultValue="">
            <option value="">请选择</option><option>新开班</option><option>接替班</option>
          </select></label>}
        </>}
        {scheduling && <>
          <label>支持类型<select className={input} name="category" defaultValue={visit ? "接班回访" : waiting ? "安排授课机会" : ""} required>
            <option value="">请选择</option>{supports.map(v => <option key={v}>{v}</option>)}
          </select></label>
          <label>复查负责人<select className={input} name="owner" required>
            <option value="项目">项目主管</option>
            {data.mentorName && <option value="导师">当前导师 · {data.mentorName}</option>}
          </select></label>
        </>}
        {review && <label>复查结果<select className={input} name="category" required value={result} onChange={e => setResult(e.target.value)}>
          <option value="">请选择</option>{outcomes.map(o => <option key={o}>{o}</option>)}
        </select></label>}
        {(scheduling || (mode === "复查" && result && result !== "已改善")) && <label>下次复查日期
          <input type="date" className={input} required name="dueDate" min={data.today}/></label>}
      </div>
      <label className="block">{recording ? "事实依据与承担的职责" : mode === "撤销" ? "撤销原因" : review ? "实际支持、观察结果和下一步" : "当前困难与具体安排"}
        <textarea required className={input} rows={2} name="detail" maxLength={500}
          placeholder={kind === "稳定履职" ? "请说明多次履职的表现、学生反馈和问题复查情况。" :
            recording ? "写明授课情形、观察来源和需要的协助，避免填写学生个人信息。" : "请记录可与新师分享的具体事实。"}/>
      </label>
      <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => {setMode(""); setResult("");}}>取消</button>
        <button className={primary}>{mode === "撤销" ? "确认撤销记录" : scheduling ? "保存支持安排" : recording ? "保存节点" : "提交复查"}</button>
      </div>
    </form>}
  </>;
}

export function PracticePanel({ teacherId, data, save }: { teacherId: string; data: PracticeData; save: Save }) {
  const here = (r: { project: string; classRole: string }) => r.project === data.project && r.classRole === data.classRole;
  const local = data.events.filter(here);
  const queue = practiceQueue(local, data.project, data.classRole, data.today);
  const focus = queue.find(q => data.lead ? q.owner === "项目" : q.owner === "导师") ?? queue[0];
  const [choice, setChoice] = useState(() => {
    const selected = new URLSearchParams(window.location.search).get("course") ?? "";
    return courses.includes(selected) ? selected : "";
  });
  const course = choice || focus?.course || local[0]?.course || data.observations.find(here)?.course || courses[0];
  const rows = local.filter(e => e.course === course);
  const observations = data.observations.filter(o => here(o) && o.course === course);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.location.hash === "#practice") ref.current?.scrollIntoView({ block: "start" });
  }, []);
  if (!data.onboardDate && !data.observations.length && !data.events.length) return null;
  const last = rows[0];
  const evidence = data.mentor || data.lead ? personalEvidence(data, course) : [];
  return <div ref={ref} id="practice" className="scroll-mt-20 space-y-3 border-t border-slate-200 pt-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-base font-bold"><BookOpenCheck size={18} className="text-teal-700"/>上岗与支持</h2>
      <label className="text-xs text-slate-600">{data.project} · {data.classRole}
        <select aria-label="查看课型" className="input-refined ml-2 p-2 font-semibold text-slate-900"
          value={course} onChange={e => setChoice(e.target.value)}>
          {courses.map(c => <option key={c} value={c}>{c}{queue.some(q => q.course === c) ? " · 待跟进" : ""}</option>)}
        </select>
      </label>
    </div>
    {queue.some(q => q.course !== course) && <div className="flex flex-wrap gap-2">
      {queue.filter(q => q.course !== course).map(q => <button type="button" key={q.course} onClick={() => setChoice(q.course)}
        className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900">{q.course} · {q.label} →</button>)}
    </div>}
    {data.onboardDate && <CapabilityOverview key={course} role={data.classRole} course={course}
      records={observations} onboard={data.onboardDate} today={data.today}/>}
    <GrowthTrajectory key={course} rows={rows} observations={observations} onboard={data.onboardDate} today={data.today}/>
    <GrowthBrief key={JSON.stringify([teacherId, course, data.revision, data.assignmentId, evidence])}
      scope={{ kind: "personal", teacherId }} course={course} evidence={evidence}/>
    {!data.onboardDate && <p className="text-xs text-slate-500">实际入职后可记录上岗节点。</p>}
    <PracticeActions key={course + data.revision} data={data} course={course} rows={rows}
      save={body => { setChoice(course); save(body); }}/>
    {last && !last.owner && <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">
      <strong>{last.kind} {last.category} · </strong>{last.detail}</p>}
    {(data.events.length > 0 || data.observations.length > 0) && <details className="text-xs leading-6 text-slate-600">
      <summary className="cursor-pointer font-semibold">全部课型的观察与履职记录</summary>
      {data.events.map(e => <div key={e.id} className="my-2 border-l-2 border-indigo-200 pl-3">
        <p>{e.occurredOn} · {e.project} · {e.classRole} · {e.course} · {e.actorName} · {e.kind} {e.category}
          {e.dueDate && ` · ${e.owner} ${e.dueDate} 复查`}
          {data.events.some(r => r.kind === "撤销" && r.relatedId === e.id) && "（已撤销）"}</p>
        <p className="whitespace-pre-wrap text-slate-900">{e.detail}</p>
      </div>)}
      {data.observations.map((o,i) => <div key={i} className="my-2 border-l-2 border-teal-200 pl-3">
        <p>{o.date} · {o.project} · {o.classRole} · {o.course} · {o.author} · {o.dimension} · {o.setting} · {o.level}</p>
        <p className="whitespace-pre-wrap text-slate-900">{o.evidence}</p>
      </div>)}
    </details>}
  </div>;
}
