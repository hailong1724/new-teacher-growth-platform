"use client";

import { useWorkItemNavigation } from "@/components/useWorkItemNavigation";

import { createPortal } from "react-dom";
import { ClassHandoffs } from "./ClassHandoffs";
import { classHandoffs, isClassHandoff } from "@/lib/class-handoff";
import { ModalPortal } from "./ui/MotionPrimitives";
import { CapabilityOverview } from "./CapabilityOverview";
import { GrowthBrief } from "./GrowthAssistant";
import { personalEvidence } from "@/lib/growth-brief";
import { GrowthTrajectory } from "./GrowthTrajectory";
import { useEffect, useRef, useState } from "react";
import { BookOpenCheck, CalendarClock, Check, CircleDashed, Eye } from "lucide-react";
import { courses, courseState, milestones, outcomes, practiceQueue, supports, type PracticeData, type PracticeRecord } from "@/lib/practice";
import { InfoTip, SelectField, SmoothDisclosure } from "@/components/ui/Primitives";

const input = "input-refined mt-1 block w-full min-w-0 px-3 py-2 text-sm font-normal";
const button = "btn-secondary text-xs font-semibold";
const primary = "btn-primary-glow rounded-lg px-3 py-2 text-xs font-bold";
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
  const [pending, setPending] = useState<Record<string, unknown>>();
  const kind = mode === "节点" ? fact : mode;
  const fallback = task?.owner === "导师" && data.mentorAvailable === false;
  const mentorTask = task?.owner === "导师" && !fallback;
  const canReview = task && (mentorTask ? data.mentor : data.lead);
  const recording = mode === "节点";
  const review = mode === "复查" || mode === "导师反馈";
  const scheduling = mode === "安排支持";
  const canWrite = !!data.onboardDate && (data.mentor || data.lead);
  return <>
    <ol aria-label="上岗里程碑" className="grid grid-cols-2 gap-2 md:grid-cols-5">
      {milestones.map((m,i) => {
        const entry = facts.find(e => e.kind === m);
        return <li key={m} className={`rounded-xl border p-3 text-xs ${entry ? "surface-growth-soft" : "surface-subtle text-secondary"}`}>
          <div className="flex items-center gap-1.5 font-semibold">
            {entry ? <Check aria-label="已达成" className="size-3.5 shrink-0"/> : <CircleDashed aria-hidden="true" className="size-3.5 shrink-0 opacity-70"/>}
            {m}
          </div>
          <div className="mt-1 tabular-nums">{entry?.occurredOn || "暂无记录"}</div>
          {entry?.category && <div className="mt-1">{entry.category}</div>}
          {entry && canWrite && (i === 0 ? data.mentor : data.lead) && !mode &&
            <button type="button" className="text-brand mt-1 underline" onClick={() => { setWithdraw(entry); setMode("撤销"); }}>撤销记录</button>}
        </li>;
      })}
    </ol>
    {task && visit && <div className="text-xs text-secondary">
      <InfoTip content="本课型仍待上岗回访确认。其他支持的复查不会关闭这项提醒。" label="上岗回访说明"/>
    </div>}
    {task ? <div className="surface-warm-soft space-y-1.5 rounded-xl border p-3.5 text-sm leading-6">
      <div className="flex flex-wrap items-center gap-2 font-semibold">
        <CalendarClock size={16}/>{task.kind === "导师反馈" ? "导师已反馈，待项目确认" : task.category}
        <span className="text-xs font-medium">{mentorTask ? data.mentorName || "待配导师" : "项目主管"} · {task.dueDate} 复查
          {task.dueDate < data.today ? "（已到期）" : task.dueDate === data.today ? "（今天）" : ""}</span>
      </div>
      {fallback && <p>导师暂时无法接收任务，这次复查由项目主管跟进。</p>}
      <p className="whitespace-pre-wrap">{task.kind === "导师反馈" && `${task.category} · `}{task.detail}</p>
    </div> : (waiting || visit) && <p className="surface-brand-soft rounded-lg border px-3 py-2.5 text-sm">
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
    {mode && <form className="surface-subtle space-y-3 rounded-xl border p-4 text-xs font-semibold" onSubmit={e => {
      e.preventDefault();
      const fields = { ...Object.fromEntries(new FormData(e.currentTarget)), action: "practice", kind, course,
        revision: data.revision, project: data.project, classRole: data.classRole,
        relatedId: mode === "撤销" ? withdraw?.id : task?.id };
      if (mode === "撤销") setPending(fields);
      else save(fields);
    }}>
      <p className="text-secondary">{course} · {mode === "撤销" ? `撤销「${withdraw?.kind}」后可重新录入，原记录保留` :
        scheduling && task ? "新安排将替代当前复查任务" : recording ? "按真实发生日期记录" : mode}</p>
      <p className="inline-flex items-center gap-1.5 rounded-full border border-(--brand-soft-border) surface-brand-soft px-2.5 py-1 font-semibold">
        <Eye className="size-3 shrink-0" aria-hidden="true"/>新师可见 · 记录后会同步显示在新师的成长轨迹中
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {recording && <>
          <SelectField label="上岗节点" value={fact} onChange={e => setFact(e.target.value)}>
            {available.map(m => <option key={m}>{m}</option>)}
          </SelectField>
          <label>发生日期<input type="date" className={input} required name="occurredOn"
            defaultValue={data.today} min={data.onboardDate || undefined} max={data.today}/></label>
          {fact === "首次持续带班" && <SelectField label="带班方式" name="category" required defaultValue="">
            <option value="">请选择</option><option>新开班</option><option>接替班</option>
          </SelectField>}
        </>}
        {scheduling && <>
          <SelectField label="支持类型" name="category" defaultValue={visit ? "接班回访" : waiting ? "安排授课机会" : ""} required>
            <option value="">请选择</option>{supports.map(v => <option key={v}>{v}</option>)}
          </SelectField>
          <SelectField label="复查负责人" name="owner" required>
            <option value="项目">项目主管</option>
            {data.mentorAvailable && data.mentorName && <option value="导师">当前导师 · {data.mentorName}</option>}
          </SelectField>
        </>}
        {review && <SelectField label="复查结果" name="category" required value={result} onChange={e => setResult(e.target.value)}>
          <option value="">请选择</option>{outcomes.map(o => <option key={o}>{o}</option>)}
        </SelectField>}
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
    <ModalPortal open={!!pending} onClose={() => setPending(undefined)}>
      <h3 className="font-bold">确认撤销「{course} · {withdraw?.kind}」？</h3>
      <p className="my-3 text-sm text-secondary">撤销后将重新计算上岗进度与回访提醒，原记录和原因新师可见。</p>
      <p className="surface-subtle whitespace-pre-wrap wrap-anywhere rounded-xl p-3 text-sm">{String(pending?.detail ?? "")}</p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={button} onClick={() => setPending(undefined)}>返回修改</button>
        <button type="button" className={primary} onClick={() => {
          if (pending) save(pending);
          setPending(undefined);
        }}>撤销该节点</button>
      </div>
    </ModalPortal>
  </>;
}

export function PracticePanel({ teacherId, data, save, leadSlot }: { leadSlot?: HTMLElement | null; teacherId: string; data: PracticeData; save: Save }) {
  const here = (r: { project: string; classRole: string }) => r.project === data.project && r.classRole === data.classRole;
  const local = data.events.filter(here);
  const queue = practiceQueue(local, data.project, data.classRole, data.today, data.mentorAvailable);
  const openClasses = data.self && data.onboardDate
    ? classHandoffs(local, data.project, data.classRole).filter(group => group.plan.owner) : [];
  const receipts = openClasses.filter(group => !group.receipt);
  const requests = openClasses.filter(group => group.receipt?.category === "需要帮助");
  const focus = queue.find(q => data.lead ? q.owner === "项目" : q.owner === "导师") ?? queue[0];
  const { params, visitKey } = useWorkItemNavigation();
  const requested = params.get("course") ?? "";
  const requestedCourse = courses.includes(requested) ? requested : "";
  const handoff = params.get("handoff") ?? "";
  const [choice, setChoice] = useState(requestedCourse);
  const [targetId, setTargetId] = useState(handoff);
  const switchCourse = (next: string) => {
    setChoice(next);
    setTargetId("");
  };
  const showClass = (start: PracticeRecord) => {
    setChoice(start.course);
    setTargetId(start.id);
    ref.current?.scrollIntoView({ block: "start" });
  };
  const course = choice || receipts[0]?.start.course || focus?.course || local[0]?.course || data.observations.find(here)?.course || courses[0];
  const rows = local.filter(e => e.course === course);
  const observations = data.observations.filter(o => here(o) && o.course === course);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setChoice(requestedCourse);
    setTargetId(handoff);
    if (window.location.hash === "#practice") ref.current?.scrollIntoView({ block: "start" });
  }, [requestedCourse, handoff, visitKey]);
  if (!data.onboardDate && !data.observations.length && !data.events.length) return null;
  const last = rows.find(e => !isClassHandoff(e.kind));
  const evidence = data.mentor || data.lead ? personalEvidence(data, course) : [];
  return <div ref={ref} id="practice" className="scroll-mt-20 space-y-3 border-t border-(--border-subtle) pt-5">
    {leadSlot && receipts.length > 0 && createPortal(
      <button type="button" className="surface-brand-soft mb-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border p-4 text-left text-sm font-semibold"
        onClick={() => showClass(receipts[0].start)}>
        <span>有 {receipts.length} 个班的交接内容等你查看</span><span className="text-brand">查看并回复 →</span>
      </button>, leadSlot)}
    {leadSlot && requests.length > 0 && createPortal(
      <section aria-label="我的接班求助" className="surface-subtle space-y-2 rounded-xl border p-3 text-sm">
        <p className="font-semibold">接班求助已提交，点班级查看进展</p>
        {requests.map(({start, plan}) => <button key={start.id} type="button" onClick={() => showClass(start)}
          className="flex w-full flex-wrap items-center justify-between gap-1 rounded-lg px-1 py-1 text-left [overflow-wrap:anywhere] hover:bg-(--surface-hover)">
          <span className="font-semibold text-brand">{start.category} · 交接单 {start.revision} →</span>
          <span className="text-xs text-secondary">{plan.kind === "接班反馈" ? "导师已反馈，等项目主管确认" :
            plan.owner === "导师" && data.mentorAvailable ? "导师回访" : "项目主管回访"} · {plan.dueDate}
            {plan.dueDate === data.today ? "（今天）" : plan.dueDate < data.today ? "（待跟进）" : ""}</span>
        </button>)}
      </section>, leadSlot)}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-base font-bold"><BookOpenCheck size={18} className="text-(--growth-text)"/>上岗与支持</h2>
        <p className="mt-1 text-xs leading-5 text-secondary">{data.self ? "选好课型，查看交接内容、上课记录和团队给你的帮助。" : "选好课型，办理班级交接、记录实际授课，或安排下一次支持。"}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {queue.filter((q,i) => q.course !== course && queue.findIndex(item => item.course === q.course) === i).map(q =>
          <button type="button" key={q.course} onClick={() => switchCourse(q.course)}
            className="surface-warm-soft rounded-lg border px-2 py-1.5 text-xs">{q.course} · {q.label} →</button>)}
        <span className="text-xs text-secondary">{data.project} · {data.classRole}</span>
        <SelectField wrapperClassName="w-40" aria-label="查看课型" value={course} onChange={e => switchCourse(e.target.value)}>
          {courses.map(c => <option key={c} value={c}>{c}{queue.some(q => q.course === c) ? " · 待跟进" : ""}</option>)}
        </SelectField>
      </div>
    </div>
    <ClassHandoffs targetId={targetId} key={"classes" + course + data.revision} data={data} course={course} rows={rows}
      save={body => { setChoice(course); save(body); }}/>
    {data.onboardDate && <CapabilityOverview key={course} role={data.classRole} course={course}
      records={observations} onboard={data.onboardDate} today={data.today}/>}
    <GrowthTrajectory key={course} rows={rows} observations={observations} onboard={data.onboardDate} today={data.today}/>
    {(data.mentor || data.lead) && (
      <GrowthBrief key={JSON.stringify([teacherId, course, data.revision, data.assignmentId, evidence])}
        scope={{ kind: "personal", teacherId }} course={course} evidence={evidence}/>
    )}
    {!data.onboardDate && <p className="text-xs text-secondary">实际入职后可记录上岗节点。</p>}
    <PracticeActions key={course + data.revision} data={data} course={course} rows={rows}
      save={body => { setChoice(course); save(body); }}/>
    {last && !last.owner && <p className="whitespace-pre-wrap text-sm leading-6 text-(--page-text)">
      <strong>{last.kind} {last.category} · </strong>{last.detail}</p>}
    {(data.events.length > 0 || data.observations.length > 0) && <SmoothDisclosure className="text-xs leading-6 text-secondary"
      summary="全部课型的观察与履职记录" summaryClassName="font-semibold">
      {data.events.map(e => <div key={e.id} className="my-2 border-l-2 border-(--brand-soft-border) pl-3">
        <p>{e.occurredOn} · {e.project} · {e.classRole} · {e.course} · {e.actorName} · {e.kind} {e.category}
          {e.relatedId && isClassHandoff(e.kind) && " · " + data.events.find(parent => parent.id === e.relatedId)?.category}
          {e.dueDate && ` · ${e.owner} ${e.dueDate} 复查`}
          {data.events.some(r => r.kind === "撤销" && r.relatedId === e.id) && "（已撤销）"}</p>
        <p className="whitespace-pre-wrap text-(--page-text)">{e.detail}</p>
      </div>)}
      {data.observations.map((o,i) => <div key={i} className="my-2 border-l-2 border-(--growth-border) pl-3">
        <p>{o.date} · {o.project} · {o.classRole} · {o.course} · {o.author} · {o.dimension} · {o.setting} · {o.level}</p>
        <p className="whitespace-pre-wrap text-(--page-text)">{o.evidence}</p>
      </div>)}
    </SmoothDisclosure>}
  </div>;
}
