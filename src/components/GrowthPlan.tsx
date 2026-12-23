"use client";

import { PracticePanel } from "./PracticePanel";
import type { PracticeData } from "@/lib/practice";
import { createPortal } from "react-dom";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { orderedPractice, practiceExample } from "@/lib/growth-practice";
import { useEffect, useRef, useState } from "react";
import { CheckCheck, Eye, Lock, Plus, Target } from "lucide-react";
import { goalSources, growthStages, openGoals } from "@/lib/growth";
import { BentoCard, InfoTip, SelectField, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";

type Handoff = {
  mentorName: string; review?: boolean; receipt: { actorName: string; createdAt: string } | null;
  background: string; communication: string; testScore?: number; round: number;
  camps?: {name: string; status: string; focus: string[]; strengths: string[]}[];
  camp?: string; campStatus?: string; focus: string[];
  publicExam?: { strengths: string[]; focus: string[] };
  examStrengths: string[]; examFocus: string[]; campStrengths: string[]; campFocus: string[];
};
type Goal = {
  id: string; version: number; status: string; title: string; practice: string;
  criterion: string; source?: string; dueDate: string;
  events: Array<{ action: string; note: string; actorName: string; createdAt: string;
    version: number; logLabel?: string; dueDate: string }>;
};
type Plan = {
  practice: PracticeData;
  self: boolean; write: boolean; today: string; goals: Goal[];
  handoff?: Handoff; assignmentId?: string;
  logs?: Array<{ id: string; label: string }>;
};
type Draft = { source: typeof goalSources[number]; suggestion?: string; shared?: boolean };
type Preview = { title: string; practice: string; criterion: string; dueDate: string };
type Props = {
  teacherId: string; name: string; stage: string; selfOnly?: boolean; leadSlot?: HTMLElement | null;
  refreshKey?: string | number; onChanged?: () => void; className?: string;
};
const field = "input-refined mt-1 w-full min-w-0 px-3 py-2 text-sm font-normal";
const primary = "btn-primary-glow inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold disabled:opacity-50";
const secondary = "btn-secondary text-xs font-semibold";
const day = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const goalTone = (status: string) => status === "待验证" ? "warm" : status === "已达成" ? "success" : "brand";

function HandoffPanel({ handoff: h, write, receive, draft }: {
  handoff: Handoff; write: boolean; receive: () => void; draft?: (d: Draft) => void;
}) {
  const shared = h.publicExam ?? {strengths: [], focus: []};
  const internal = {
    strengths: h.examStrengths.filter(text => !shared.strengths.includes(text)),
    focus: h.examFocus.filter(text => !shared.focus.includes(text)),
  };
  const hint = `第 ${h.round} 轮`;
  const sources = [
    { source: "职前培训", hint: h.testScore == null ? "前四周重点" : `功底测 ${h.testScore} 分`, focus: h.focus, strengths: [], shared: true },
    ...(shared.strengths.length || shared.focus.length
      ? [{ source: "终试反馈" as const, hint, ...shared, shared: true }] : []),
    ...(internal.strengths.length || internal.focus.length || (!h.examFocus.length && !h.examStrengths.length)
      ? [{ source: "终试反馈" as const, hint, ...internal, shared: false }] : []),
    ...(h.camps?.length ? h.camps.map(c => ({
      source: "岗前赛课" as const, hint: `${c.name} · ${c.status}`, focus: c.focus, strengths: c.strengths, shared: true,
    })) : [{source: "岗前赛课" as const, hint: h.camp ? `${h.camp} · ${h.campStatus}` : "暂无入营记录", focus: h.campFocus, strengths: h.campStrengths, shared: true}]),
  ] as const;
  return <div className="border-b border-(--border-subtle) pb-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-base font-bold"><CheckCheck size={18} className="text-(--growth-text)"/>带教交接</h2>
      {h.review ? <span className="text-xs text-(--warm-text)">请导师主管核对员工身份和项目分工，必要时重新分配。</span>
        : h.receipt ? <span className="text-xs font-medium text-(--growth-text)">{h.receipt.actorName} · {day(h.receipt.createdAt)} 已确认接棒</span>
        : write ? <button type="button" className={secondary} onClick={receive}>确认接棒</button>
        : <span className="text-xs text-(--warm-text)">{h.mentorName ? `待 ${h.mentorName} 确认` : "待分配导师"}</span>}
    </div>
    <p className="mt-2 text-xs leading-5 text-secondary">查看职前、终试与岗前反馈，选择一条建议起草练习。接收进度新师可见。</p>
    <div className="mt-3 grid gap-3 md:grid-cols-3">
      {sources.map((s, index) => <div key={index} className="surface-subtle min-w-0 rounded-xl border p-3.5 text-xs leading-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2">
          <strong className="text-sm">{s.source}</strong><span className="text-secondary">{s.hint}</span>
        </div>
        <div className="mb-2"><StatusBadge tone={s.shared ? "brand" : "neutral"}
          label={s.shared ? "新师可见" : "仅内部可见，新师不可见"} /></div>
        {s.strengths.length > 0 && <p className="mb-2 text-(--growth-text)">优势 · {s.strengths.join(" / ")}</p>}
        {s.focus.length === 0 && <p className="text-secondary">暂无改进建议</p>}
        {s.focus.map(title => <div key={title} className="flex items-start justify-between gap-3 py-1">
          <span>{title}</span>
          {draft && <button type="button" className="text-brand shrink-0 font-semibold hover:underline"
            onClick={() => draft({ source: s.source, suggestion: title, shared: s.shared })}>起草练习</button>}
        </div>)}
      </div>)}
    </div>
    {write && <div className="mt-3 text-xs">
      <InfoTip content="请把建议改写成可以练习的行动，预览时核对目标、任务和回看日期。发布后新师可见。确认接棒后系统会记录确认人与日期。" label="带教交接说明"/>
    </div>}
    {(h.background || h.communication) && <SmoothDisclosure className="mt-3 text-xs leading-6 text-secondary"
      summary={<span className="inline-flex flex-wrap items-center gap-1.5">内部交接备注
        <StatusBadge tone="neutral" icon={<Lock className="size-3" aria-hidden="true"/>} label="仅导师与主管可见 · 新师不可见"/></span>}
      summaryClassName="font-semibold">
      {h.background && <p>过往经历　{h.background}</p>}
      {h.communication && <p>沟通建议　{h.communication}</p>}
    </SmoothDisclosure>}
  </div>;
}

function PracticeNext({ goal, today }: {goal: Goal; today: string}) {
  const done = goal.status === "已达成";
  const waiting = goal.status === "待验证";
  const feedback = goal.events.at(-1);
  const heading = done ? "最近完成的练习" : waiting ? "已提交，等导师反馈" :
    goal.status === "继续练习" ? "导师有新建议" : "下一项练习";
  return <BentoCard as="section" tone="brand" ariaLabel="我的练习进度" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="inline-flex items-center gap-2 text-sm font-bold text-brand">
        {done ? <CheckCheck size={18}/> : <Target size={18}/>}{heading}
      </span>
      {!done && <span className="text-xs text-secondary">
        {goal.dueDate === today ? "今天一起回看" : "约定回看 · " + goal.dueDate}
      </span>}
    </div>
    <h2 className="text-base font-bold wrap-anywhere">{goal.title}</h2>
    <p className="text-sm leading-6 whitespace-pre-wrap wrap-anywhere">
      {done || goal.status === "继续练习" ? feedback?.note : waiting ? "导师看过后，建议会出现在这里。你也可以回看自己提交的内容。" : goal.practice}
    </p>
    {!done && <button type="button" className={primary} onClick={() => {
      const card = document.getElementById("practice-" + goal.id);
      card?.focus({preventScroll:true});
      card?.scrollIntoView({block:"start"});
    }}>{waiting ? "回看提交内容" : "去看练习与记录"}</button>}
  </BentoCard>;
}

type Save = (body: Record<string, unknown>) => void;

function GoalCard({ goal: g, plan, save }: { goal: Goal; plan: Plan; save: Save }) {
  const [action, setAction] = useState("");
  const open = openGoals.includes(g.status);
  const reviewing = action === "review" || action === "achieve" || action === "continue";
  const [confirmWithdrawal, setConfirmWithdrawal] = useState<string>();

  const last = g.events[g.events.length - 1];
  const submit = action === "submit";
  const withdraw = action === "withdraw";
  return <article id={"practice-" + g.id} tabIndex={-1} className="scroll-mt-24 rounded-xl border border-(--border-subtle) p-4">
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge label={g.status} tone={goalTone(g.status)}/>
      <h3 className="font-bold">{g.title}</h3>
      {!plan.self && <StatusBadge tone="brand" label="新师可见" />}
      {g.source && <span className="text-xs text-secondary">内部来源 · {g.source}（新师不可见）</span>}
      {open && <span className={`ml-auto text-xs ${g.dueDate <= plan.today ? "font-bold text-(--warm-text)" : "text-secondary"}`}>
        {g.dueDate < plan.today ? "约定回看日已过" : g.dueDate === plan.today ? "今天一起回看" : "约定回看"} · {g.dueDate}</span>}
    </div>
    <dl className="my-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 leading-6">
      <dt className="text-secondary">练习任务</dt><dd className="whitespace-pre-wrap">{g.practice}</dd>
      <dt className="text-secondary">进步的表现</dt><dd className="whitespace-pre-wrap">{g.criterion}</dd>
    </dl>
    {last?.note && <p className="surface-subtle mb-3 whitespace-pre-wrap rounded-lg border px-3 py-2.5 leading-6">
      <strong>{last.actorName} · {last.action}　</strong>{last.note}</p>}
    <div className="flex flex-wrap items-start justify-between gap-3">
      <SmoothDisclosure className="min-w-0 flex-1 text-xs leading-6 text-secondary"
        summary={`成长记录 (${g.events.length})`} summaryClassName="font-medium">
        {g.events.map(e => <div key={e.version} className="my-2 border-l-2 border-(--brand-soft-border) pl-3">
          <p>{day(e.createdAt)}　{e.actorName} · {e.action}{["制定目标","继续练习"].includes(e.action) && ` · 验证日 ${e.dueDate}`}</p>
          {e.note && <p className="whitespace-pre-wrap text-(--page-text)">{e.note}</p>}
          {e.logLabel && <p>仅内部可见，新师不可见 · 关联带教　{e.logLabel}</p>}
        </div>)}
      </SmoothDisclosure>
      {open && !action && (plan.self ? g.status === "待验证" ? <span className="text-xs text-(--warm-text)">已提交，等待导师反馈</span> :
        <button type="button" className={primary} onClick={() => setAction("submit")}>记录练习结果</button>
        : plan.write && <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} onClick={() => setAction("withdraw")}>撤回目标</button>
          <button type="button" className={primary} onClick={() => setAction("review")}>{g.status === "待验证" ? "回应这次练习" : "记录观察与反馈"}</button>
        </div>)}
    </div>
    {action && <form className="mt-3 space-y-3 border-t border-(--border-subtle) pt-4 text-xs font-semibold" onSubmit={e => {
      e.preventDefault();
      const fields = Object.fromEntries(new FormData(e.currentTarget));
      if (withdraw) return setConfirmWithdrawal(String(fields.note));
      if (action !== "review") save({ ...fields, action, goalId: g.id, version: g.version });
    }}>
      <p className="flex items-center gap-1.5 font-semibold text-secondary">
        <Eye className="size-3.5 shrink-0" aria-hidden="true"/>新师可见 · 提交后会同步显示在新师的成长轨迹中
      </p>
      {reviewing && g.status !== "待验证" && (
        <p className="text-secondary">新师尚未提交本次练习。如已一起练过，请写下亲自观察到的表现。还没机会观察时，可以先保留目标。</p>
      )}
      {reviewing && <div className="grid gap-3 md:grid-cols-3">
        <SelectField required label="回看结果" value={action === "review" ? "" : action} onChange={e => setAction(e.target.value)}>
          <option value="" disabled>请选择回看结果</option>
          <option value="achieve">已达成</option><option value="continue">继续练习</option>
        </SelectField>
        {action === "continue" && <label className="block">下次验证日期
          <input type="date" name="dueDate" required min={plan.today} className={field}/>
        </label>}
        {!!plan.logs?.length && <SelectField label="参考哪次观察（可选，仅内部可见）" name="logId">
          <option value="">不关联</option>
          {plan.logs.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
        </SelectField>}
      </div>}
      {reviewing && <p className="text-xs leading-5 text-secondary">关联记录仅内部可见，新师不可见。练习达成只表示这次目标已完成，实际授课由项目另行确认。</p>}
      <label className="block">{submit ? "练习过程和结果" : withdraw ? "撤回原因（新师可见）" : "观察到的变化和下一步建议（新师可见）"}
        <textarea name="note" required maxLength={500} rows={3} className={field}
          placeholder={submit ? "在哪节课尝试了什么？学生有什么反应？" : withdraw ? "为什么调整目标？" : "请对照验证标准，写下具体表现。"}/>
      </label>
      <div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={() => setAction("")}>取消</button>
        <button className={primary} disabled={action === "review"}>{submit ? "提交给导师" : withdraw ? "确认撤回" : "发送反馈"}</button></div>
    </form>}
    <ModalPortal open={confirmWithdrawal !== undefined} onClose={() => setConfirmWithdrawal(undefined)}>
      <h3 className="font-bold">确认撤回「{g.title}」？</h3>
      <p className="my-3 text-sm text-secondary">撤回后将停止练习，过往记录保留。以下原因新师可见。</p>
      <p className="surface-subtle rounded-xl p-3 text-sm whitespace-pre-wrap wrap-anywhere">{confirmWithdrawal}</p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={secondary} onClick={() => setConfirmWithdrawal(undefined)}>返回修改</button>
        <button type="button" className={primary} onClick={() => {
          setConfirmWithdrawal(undefined);
          save({action:"withdraw", note:confirmWithdrawal, goalId:g.id, version:g.version});
        }}>撤回练习</button>
      </div>
    </ModalPortal>
  </article>;
}

export function GrowthPlan({ teacherId, name, stage, selfOnly, leadSlot, refreshKey, onChanged, className }: Props) {
  const [plan, setPlan] = useState<Plan>();
  const [draft, setDraft] = useState<Draft>();
  const [preview, setPreview] = useState<Preview>();
  const example = draft?.suggestion ? practiceExample(draft.suggestion) : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const url = `/api/teachers/${teacherId}/growth`;
  const active = growthStages.includes(stage);
  const section = useRef<HTMLDivElement>(null);
  const located = useRef(false);
  const message = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    fetch(url, { signal: abort.signal, cache: "no-store" }).then(async res => {
      if (res.status === 403) { if (!abort.signal.aborted) setPlan(undefined); return; }
      if (!res.ok) throw Error();
      const data = await res.json();
      if (!abort.signal.aborted) {
        setPlan(data);
        setError("");
      }
    }).catch(() => {
      if (!abort.signal.aborted) setError("暂时无法读取培养计划");
    }).finally(() => { if (!abort.signal.aborted) setBusy(false); });
    return () => abort.abort();
  }, [active, url, refreshKey, reload]);

  useEffect(() => {
    if (plan && !located.current && window.location.hash === "#growth-plan") {
      located.current = true;
      section.current?.scrollIntoView({block: "start"});
    }
  }, [plan]);
  useEffect(() => { if (draft) title.current?.focus(); }, [draft]);
  useEffect(() => { if (error) message.current?.scrollIntoView({ block: "center" }); }, [error]);

  async function save(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, assignmentId: plan?.assignmentId }) });
      if (!res.ok) {
        if (res.status === 403) setPlan(undefined);
        setError((await res.json()).error || "操作未成功");
        setBusy(false);
        return;
      }
      if (body.action === "create") setDraft(undefined);
      const noticeMap: Record<string, string> = {
        receive: "已确认接棒。",
        create: "已发布练习目标，新师可在个人成长页查看。",
        submit: "已提交练习结果，等待导师反馈。",
        achieve: "已标记本次练习为已达成。",
        continue: "已发送反馈并更新下次验证日期。",
        withdraw: "已撤回该练习目标。",
        practice: "已保存上岗与支持记录。",
      };
      setNotice(noticeMap[String(body.action ?? "")] || "已保存。");
      window.dispatchEvent(new Event("work-items-changed"));
      setReload(v => v + 1);
      onChanged?.();
    } catch {
      setError("无法确认保存结果，请刷新后查看");
      setBusy(false);
    }
  }

  if (!active || (!plan && !error) || (selfOnly && plan && !plan.self)) return null;
  const ongoing = orderedPractice(plan?.goals ?? [], !!plan?.self);
  const closed = plan?.goals.filter(g => !openGoals.includes(g.status)) ?? [];
  const lastDone = closed.filter(g => g.status === "已达成")
    .sort((a,b) => (b.events.at(-1)?.createdAt ?? "").localeCompare(a.events.at(-1)?.createdAt ?? ""))[0];
  const next = ongoing[0] ?? lastDone;
  const card = (g: Goal) => plan && <GoalCard key={g.id + ":" + g.version} goal={g} plan={plan} save={save}/>;
  return <BentoCard as="section" ariaLabel="个人培养计划" padding="md"
    className={`min-w-0 text-sm [overflow-wrap:anywhere] ${className ?? ""}`}>
    {leadSlot && plan?.self && next && createPortal(
      <PracticeNext goal={next} today={plan.today} />, leadSlot
    )}
    {error && <div ref={message} role="alert" className="surface-danger-soft mb-3 rounded-lg border p-3">{error}
      <button type="button" className="text-brand ml-3 underline" onClick={() => setReload(v => v + 1)}>刷新计划</button>
    </div>}
    {notice && <div role="status" className="surface-growth-soft mb-3 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold">
      <span>{notice}</span>
      <button type="button" className="shrink-0 underline cursor-pointer" onClick={() => setNotice("")}>关闭</button>
    </div>}
    {plan && <fieldset disabled={busy} aria-busy={busy} className="min-w-0 space-y-4 disabled:opacity-70">
      {plan.handoff && <HandoffPanel handoff={plan.handoff} write={plan.write}
        receive={() => save({ action: "receive" })} draft={plan.write && !draft ? setDraft : undefined}/>}
      <div ref={section} id="growth-plan" className="scroll-mt-24 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Target className="text-brand" size={18}/>
          <h2 className="text-base font-bold">{plan.self ? "我的培养计划" : `${name} · 培养计划`}</h2>
          <span className="text-xs text-secondary">进行中 {ongoing.length}　已达成 {closed.filter(g => g.status === "已达成").length}</span>
        </div>
        {plan.write && !draft && <button type="button" className={primary}
          onClick={() => setDraft({ source: "导师观察" })}><Plus size={15}/>新增目标</button>}
      </div>
      {plan.write && plan.handoff?.receipt && stage === "项目试用期" && !draft && !ongoing.length &&
        !closed.some(g => g.status === "已达成") && (
        <p className="surface-brand-soft rounded-xl p-3 text-sm leading-relaxed">
          已收到交接资料。选一条建议或点「新增目标」，和新师约定练什么、怎样算有进步、哪天一起看结果。发布的练习目标新师可见。
        </p>
      )}
      {draft?.suggestion && plan.write && <aside className="surface-subtle rounded-xl border p-4 text-sm">
        <p className="mb-1 flex items-center gap-2 text-xs font-semibold text-secondary">{draft.shared ? <Eye size={14}/> : <Lock size={14}/>}原建议 · {draft.source} · {draft.shared ? "新师可见" : "仅内部可见，新师不可见"}</p>
        <p>{draft.suggestion}</p>
        <p className="mt-2 text-xs text-secondary">{example ? "下方是可编辑的练习示例，请根据本次观察调整。" : "请把建议改写成一件可以练习的事。"} 发布内容以下一步预览为准。</p>
      </aside>}
      {draft && plan.write && <form className="surface-brand-soft space-y-3 rounded-xl border p-4 text-xs font-semibold"
        onSubmit={e => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const read = (key: string) => String(data.get(key) ?? "").trim();
          const values = {title:read("title"), dueDate:read("dueDate"), practice:read("practice"), criterion:read("criterion")};
          if (Object.values(values).some(v => !v)) return setError("请填写目标、练习、回看日期和进步的表现。");
          setError("");
          setPreview(values);
        }}>
        <p className="flex flex-wrap items-center gap-1.5 text-(--brand-text)">这次一起练什么
          <StatusBadge tone="brand" icon={<Eye className="size-3" aria-hidden="true"/>} label="新师可见"/></p>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <label>培养目标<input ref={title} name="title" required maxLength={100} defaultValue={example?.title} className={field}
            placeholder="例如，给学生留出独立思考的时间"/></label>
          <label>约定回看日期<input name="dueDate" type="date" required min={plan.today} className={field}/></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>练习任务<textarea name="practice" defaultValue={example?.practice} required maxLength={500} rows={2} className={field}
            placeholder="例如，准备三个开放问题，提问后停顿再点名。"/></label>
          <label>进步的表现<textarea name="criterion" defaultValue={example?.criterion} required maxLength={500} rows={2} className={field}
            placeholder="例如，听课时三次提问均等待至少五秒。"/></label>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={() => setDraft(undefined)}>取消</button>
          <button className={primary}>预览给新师的练习</button></div>
      </form>}
      <ModalPortal open={!!preview && !!draft && plan.write} onClose={() => setPreview(undefined)}>
        {preview && draft && <div className="space-y-4 wrap-anywhere">
          <h3 className="text-lg font-bold">{name} 将看到的练习</h3>
          <div className="surface-brand-soft space-y-2 rounded-xl p-4 text-sm whitespace-pre-wrap">
            <strong>{preview.title}</strong>
            <p>练习任务　{preview.practice}</p>
            <p>进步的表现　{preview.criterion}</p>
            <p>约定回看　{preview.dueDate}</p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={secondary} onClick={() => setPreview(undefined)}>返回修改</button>
            <button type="button" className={primary} disabled={busy} onClick={() => {
              setPreview(undefined);
              void save({action:"create",source:draft.source,...preview});
            }}>发布练习</button>
          </div>
        </div>}
      </ModalPortal>
      {ongoing.map(card)}
      {!ongoing.length && !draft && <p className="text-sm text-secondary">{plan.self ?
        "暂无进行中的目标。导师发布后，你可以在这里提交练习、查看反馈。" : "暂无进行中的目标。"}</p>}
      {!!closed.length && <SmoothDisclosure className="space-y-3"
        summary={`已结束的目标 (${closed.length})`} summaryClassName="text-xs font-semibold text-secondary">
        {closed.map(card)}
      </SmoothDisclosure>}
      <PracticePanel leadSlot={leadSlot} teacherId={teacherId} data={plan.practice} save={save}/>
    </fieldset>}
  </BentoCard>;
}
