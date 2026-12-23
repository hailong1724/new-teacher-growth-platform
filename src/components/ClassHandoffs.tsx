"use client";

import { useState } from "react";
import { BookOpen, Eye, Plus } from "lucide-react";
import { classHandoffs, handoffFields } from "@/lib/class-handoff";
import type { PracticeData, PracticeRecord } from "@/lib/practice";
import { SelectField, SmoothDisclosure } from "./ui/Primitives";
import { ModalPortal } from "./ui/MotionPrimitives";

type Fields = Record<string, unknown>;
type Group = ReturnType<typeof classHandoffs<PracticeRecord>>[number];
const input = "input-refined mt-1 block w-full min-w-0 px-3 py-2 text-sm font-normal";
const primary = "btn-primary-glow rounded-lg px-3 py-2 text-xs font-bold";
const secondary = "btn-secondary text-xs font-semibold";

function Schedule({ data }: { data: PracticeData }) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <SelectField label="回访负责人" name="owner" required defaultValue="">
      <option value="">请选择负责人</option>
      <option value="项目">项目主管</option>
      {data.mentorAvailable && data.mentorName && <option value="导师">当前导师 · {data.mentorName}</option>}
    </SelectField>
    <label className="min-w-0">约好回访的日期<input name="dueDate" type="date" required min={data.today} className={input}/></label>
  </div>;
}

function HandoffForm({ data, kind, group, cancel, submit }: {
  data: PracticeData; kind: string; group?: Group; cancel: () => void; submit: (fields: Fields) => void;
}) {
  const [answer, setAnswer] = useState("");
  const [preview, setPreview] = useState<Fields>();
  const create = kind === "接班交接";
  const reply = kind === "接班确认";
  const review = kind === "接班回访";
  return <form className="space-y-3 text-xs font-semibold" onSubmit={event => {
    event.preventDefault();
    const fields = { ...Object.fromEntries(new FormData(event.currentTarget)), kind, relatedId: group?.start.id };
    if (review && answer === "已解决") setPreview(fields);
    else submit(fields);
  }}>
    <p className="font-normal leading-5 text-secondary">新师可见 · 只写教学和沟通安排，请勿填写学生或家长的姓名、联系方式及私密信息。</p>
    {create ? <>
      <label className="block">班级简称或编号<input required maxLength={32} name="category" className={input} placeholder="例如 周六上午 A 班"/></label>
      <div className="grid gap-3 md:grid-cols-2">
        {handoffFields.map(([key, label, example]) => <label key={key}>{label}
          <textarea name={key} required rows={2} maxLength={200} className={input} placeholder={example}/>
        </label>)}
      </div>
    </> : <>
      {reply && <SelectField label="交接内容清楚吗？" name="category" value={answer} required onChange={e => setAnswer(e.target.value)}>
        <option value="">请选择</option><option value="已了解">我了解了</option><option value="需要帮助">还有地方需要帮忙</option>
      </SelectField>}
      {review && <SelectField label="这次回访的结果" name="category" value={answer} required onChange={e => setAnswer(e.target.value)}>
        <option value="">请选择</option><option>继续跟进</option>
        {group?.receipt && <option value="已解决">已解决，完成回访</option>}
      </SelectField>}
      {review && !group?.receipt && <p className="font-normal text-secondary">还没收到新师的回复，可以先补充进展或调整安排，收到回复后再完成回访。</p>}
      <label className="block">{reply ? answer === "需要帮助" ? "希望团队怎么帮你？" : "想补充的话（选填）" :
        review ? "实际回访情况、问题的处理结果和下一步" : "做了哪些支持，还有什么需要项目帮忙？"}
        <textarea name="detail" maxLength={500} rows={3} className={input} required={!reply || answer !== "已了解"}/>
      </label>
    </>}
    {(create || (review && answer === "继续跟进")) && <Schedule data={data}/>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={secondary} onClick={cancel}>取消</button>
      <button className={primary}>{create ? "发给新师确认" : reply ? "提交回复" : review ? "保存回访" : "交给项目复核"}</button>
    </div>
    <ModalPortal open={!!preview} onClose={() => setPreview(undefined)}>
      <h3 className="font-bold">完成「{group?.start.category}」的回访？</h3>
      <p className="my-3 text-sm text-secondary">请确认已回应新师的问题。完成后这个班的提醒将结束，以下内容新师可见。</p>
      <p className="surface-subtle whitespace-pre-wrap wrap-anywhere rounded-xl p-3 text-sm">{String(preview?.detail ?? "")}</p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={secondary} onClick={() => setPreview(undefined)}>返回修改</button>
        <button type="button" className={primary} onClick={() => {
          if (preview) submit(preview);
          setPreview(undefined);
        }}>确认完成回访</button>
      </div>
    </ModalPortal>
  </form>;
}

function HandoffCard({ group, data, submit, selected }: { selected: boolean; group: Group; data: PracticeData; submit: (fields: Fields) => void }) {
  const { start, receipt, history, plan } = group;
  const [mode, setMode] = useState("");
  const fallback = plan.owner === "导师" && !data.mentorAvailable;
  const assigned = plan.owner === "导师" && !fallback;
  const owner = fallback ? "导师暂时无法跟进，由项目主管接手" : assigned ? "导师 " + data.mentorName : "项目主管";
  return <article aria-label={`交接单 ${start.revision}`} aria-current={selected ? "true" : undefined}
    className="space-y-3 rounded-xl border border-(--border-subtle) p-4 text-sm leading-6 aria-current:border-(--brand-color) aria-current:bg-(--surface-card)">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h4 className="font-bold">{start.category} <span className="ml-1 text-xs font-medium text-secondary">交接单 {start.revision}</span></h4>
      <span className="text-xs text-secondary">{start.actorName} · {start.occurredOn} 交接</span>
    </div>
    <p className="whitespace-pre-wrap">{start.detail}</p>
    {plan.owner && receipt?.category === "需要帮助" && !data.self &&
      <p className="surface-brand-soft rounded-lg border px-3 py-2 text-xs font-semibold">
        新师在这次接班时提出了求助。请对照下方留言记录进展，新师可见。
      </p>}
    {history.map(e => <div key={e.id} className="border-l-2 border-(--brand-soft-border) pl-3">
      <p className="text-xs text-secondary">{e.actorName} · {e.occurredOn} · {e.kind} · {e.category}</p>
      <p className="whitespace-pre-wrap">{e.detail}</p>
    </div>)}
    {plan.owner && <p className="surface-brand-soft rounded-lg border px-3 py-2 text-xs leading-5">
      {!receipt ? (data.self ? "请先回复交接 · " : "等待新师回复 · ") :
        data.self && (receipt.category === "需要帮助" ? "已收到你的求助 · " : "你已回复 · ")}
      {plan.kind === "接班反馈" ? "导师已反馈，等待项目主管复核" : owner + "负责回访"} · {plan.dueDate}
      {plan.dueDate <= data.today && (plan.dueDate === data.today ? "（今天）" : "（已到期）")}
    </p>}
    {data.onboardDate && plan.owner && (mode ?
      <HandoffForm kind={mode} group={group} data={data} submit={submit} cancel={() => setMode("")}/> :
      <div className="flex flex-wrap gap-2">
        {data.self && !receipt && <button type="button" className={primary} onClick={() => setMode("接班确认")}>回复交接</button>}
        {data.mentor && assigned && <button type="button" className={primary} onClick={() => setMode("接班反馈")}>填写带教反馈</button>}
        {data.lead && <button type="button" className={secondary} onClick={() => setMode("接班回访")}>
          {assigned ? "由项目接手回访" : "记录班级回访"}</button>}
      </div>)}
  </article>;
}

export function ClassHandoffs({ data, course, rows, save, targetId }: {
  targetId: string;
  data: PracticeData; course: string; rows: PracticeRecord[]; save: (body: Fields) => void;
}) {
  const [creating, setCreating] = useState(false);
  const groups = classHandoffs(rows, data.project, data.classRole);
  const current = groups.find(g => g.start.id === targetId);
  const open = groups.filter(g => g.plan.owner).sort((a,b) => Number(b === current) - Number(a === current));
  const done = groups.filter(g => !g.plan.owner);
  const canCreate = !!data.onboardDate && data.lead;
  if (!targetId && !canCreate && !groups.length) return null;
  const submit = (fields: Fields) => save({ ...fields, action:"practice", course,
    project:data.project, classRole:data.classRole, revision:data.revision });
  const card = (group: Group) => <HandoffCard selected={current === group} key={group.start.id} data={data} group={group} submit={submit}/>;
  return <section aria-label="班级交接" className="surface-subtle space-y-3 rounded-2xl border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-bold"><BookOpen size={16}/>{course} · 班级交接</h3>
      <span className="flex items-center gap-1 text-xs text-secondary"><Eye size={14}/>新师可见</span>
    </div>
    <p className="text-xs leading-5 text-secondary">{data.self
      ? "接班前先看看教学进度和家长约定。有不清楚的地方，点「回复交接」告诉团队。"
      : "每个班单独交接，约好谁来回访。实际开始授课或持续带班后，再单独记录上岗节点。"}</p>
    {targetId && !current && <p role="status" className="surface-warm-soft rounded-lg border p-3 text-sm">
      当前课型中找不到这张交接单，请核对新师和课型后再操作。</p>}
    {current && !current.plan.owner && <p role="status" className="surface-growth-soft rounded-lg border p-3 text-sm">
      「{current.start.category}」的回访已完成，可在下方查看记录。</p>}
    {canCreate && (creating ? <HandoffForm data={data} kind="接班交接" cancel={() => setCreating(false)} submit={submit}/> :
      <button type="button" className={secondary} onClick={() => setCreating(true)}><Plus size={14}/>新建班级交接</button>)}
    {open.map(card)}
    {!!done.length && <SmoothDisclosure summary={`已完成回访（${done.length}）`} summaryClassName="text-xs font-semibold">
      <div className="mt-2 space-y-3">{done.map(card)}</div>
    </SmoothDisclosure>}
  </section>;
}
