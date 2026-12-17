"use client";

import { PracticePanel } from "./PracticePanel";
import type { PracticeData } from "@/lib/practice";
import { useEffect, useRef, useState } from "react";
import { CheckCheck, Eye, Lock, Plus, Target } from "lucide-react";
import { goalSources, growthStages, openGoals } from "@/lib/growth";
import { BentoCard, InfoTip, SelectField, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";

type Handoff = {
  mentorName: string; review?: boolean; receipt: { actorName: string; createdAt: string } | null;
  background: string; communication: string; testScore?: number; round: number;
  camp?: string; campStatus?: string; focus: string[];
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
  logs?: Array<{ id: string; logDate: string; logType: string; courseLevel: string }>;
};
type Draft = { source: typeof goalSources[number]; title: string };
type Props = {
  teacherId: string; name: string; stage: string; selfOnly?: boolean;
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
  const sources = [
    { source: "职前培训", hint: h.testScore == null ? "前四周重点" : `功底测 ${h.testScore} 分`, focus: h.focus, strengths: [] },
    { source: "终试反馈", hint: `第 ${h.round} 轮`, focus: h.examFocus, strengths: h.examStrengths },
    { source: "岗前赛课", hint: h.camp ? `${h.camp} · ${h.campStatus}` : "暂无入营记录", focus: h.campFocus, strengths: h.campStrengths },
  ] as const;
  return <div className="border-b border-(--border-subtle) pb-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-base font-bold"><CheckCheck size={18} className="text-(--growth-text)"/>带教交接</h2>
      {h.review ? <span className="text-xs text-(--warm-text)">请导师主管核对员工身份和项目分工，必要时重新分配。</span>
        : h.receipt ? <span className="text-xs font-medium text-(--growth-text)">{h.receipt.actorName} · {day(h.receipt.createdAt)} 已确认接棒</span>
        : write ? <button type="button" className={secondary} onClick={receive}>确认接棒</button>
        : <span className="text-xs text-(--warm-text)">{h.mentorName ? `待 ${h.mentorName} 确认` : "待分配导师"}</span>}
    </div>
    <p className="mt-2 text-xs leading-5 text-secondary">汇总职前、终试与岗前观察重点，帮助导师快速了解新师特点；点击「确认接棒」表示已阅并开启陪伴。</p>
    <div className="mt-3 grid gap-3 md:grid-cols-3">
      {sources.map(s => <div key={s.source} className="surface-subtle min-w-0 rounded-xl border p-3.5 text-xs leading-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2">
          <strong className="text-sm">{s.source}</strong><span className="text-secondary">{s.hint}</span>
        </div>
        {s.strengths.length > 0 && <p className="mb-2 text-(--growth-text)">优势 · {s.strengths.join(" / ")}</p>}
        {s.focus.length === 0 && <p className="text-secondary">暂无改进建议</p>}
        {s.focus.map(title => <div key={title} className="flex items-start justify-between gap-3 py-1">
          <span>{title}</span>
          {draft && <button type="button" className="text-brand shrink-0 font-semibold hover:underline"
            onClick={() => draft({ source: s.source, title })}>共创培养目标</button>}
        </div>)}
      </div>)}
    </div>
    {write && <div className="mt-3 text-xs">
      <InfoTip content="交接信息汇总自职前培训、终试反馈与岗前赛课；点击「共创培养目标」会生成培养目标，发布后新师可见。确认接棒后系统会记录确认人与日期。" label="带教交接口径说明"/>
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

type Save = (body: Record<string, unknown>) => void;

function GoalCard({ goal: g, plan, save }: { goal: Goal; plan: Plan; save: Save }) {
  const [action, setAction] = useState("");
  const open = openGoals.includes(g.status);
  const last = g.events[g.events.length - 1];
  const submit = action === "submit";
  const withdraw = action === "withdraw";
  return <article className="rounded-xl border border-(--border-subtle) p-4">
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge label={g.status} tone={goalTone(g.status)}/>
      <h3 className="font-bold">{g.title}</h3>
      {g.source && <span className="text-xs text-secondary">{g.source}</span>}
      {open && <span className={`ml-auto text-xs ${g.dueDate <= plan.today ? "font-bold text-(--warm-text)" : "text-secondary"}`}>
        {g.dueDate < plan.today ? "已逾期" : g.dueDate === plan.today ? "今天验证" : "验证日"} · {g.dueDate}</span>}
    </div>
    <dl className="my-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 leading-6">
      <dt className="text-secondary">练习任务</dt><dd className="whitespace-pre-wrap">{g.practice}</dd>
      <dt className="text-secondary">验证标准</dt><dd className="whitespace-pre-wrap">{g.criterion}</dd>
    </dl>
    {last?.note && <p className="surface-subtle mb-3 whitespace-pre-wrap rounded-lg border px-3 py-2.5 leading-6">
      <strong>{last.actorName} · {last.action}　</strong>{last.note}</p>}
    <div className="flex flex-wrap items-start justify-between gap-3">
      <SmoothDisclosure className="min-w-0 flex-1 text-xs leading-6 text-secondary"
        summary={`成长记录 (${g.events.length})`} summaryClassName="font-medium">
        {g.events.map(e => <div key={e.version} className="my-2 border-l-2 border-(--brand-soft-border) pl-3">
          <p>{day(e.createdAt)}　{e.actorName} · {e.action}{["制定目标","继续练习"].includes(e.action) && ` · 验证日 ${e.dueDate}`}</p>
          {e.note && <p className="whitespace-pre-wrap text-(--page-text)">{e.note}</p>}
          {e.logLabel && <p>关联带教　{e.logLabel}</p>}
        </div>)}
      </SmoothDisclosure>
      {open && !action && (plan.self ? g.status === "待验证" ? <span className="text-xs text-(--warm-text)">已提交，等待导师反馈</span> :
        <button type="button" className={primary} onClick={() => setAction("submit")}>记录本次练习感悟</button>
        : plan.write && <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} onClick={() => setAction("withdraw")}>撤回目标</button>
          <button type="button" className={primary} onClick={() => setAction("achieve")}>给出验证与鼓励</button>
        </div>)}
    </div>
    {action && <form className="mt-3 space-y-3 border-t border-(--border-subtle) pt-4 text-xs font-semibold" onSubmit={e => {
      e.preventDefault();
      save({ ...Object.fromEntries(new FormData(e.currentTarget)), action, goalId: g.id, version: g.version });
    }}>
      <p className="flex items-center gap-1.5 font-semibold text-secondary">
        <Eye className="size-3.5 shrink-0" aria-hidden="true"/>新师可见 · 提交后会同步显示在新师的成长轨迹中
      </p>
      {!submit && !withdraw && <div className="grid gap-3 md:grid-cols-3">
        <SelectField label="验证结论" value={action} onChange={e => setAction(e.target.value)}>
          <option value="achieve">已达成</option><option value="continue">继续练习</option>
        </SelectField>
        {action === "continue" && <label className="block">下次验证日期
          <input type="date" name="dueDate" required min={plan.today} className={field}/>
        </label>}
        {!!plan.logs?.length && <SelectField label="关联带教记录（可选）" name="logId">
          <option value="">不关联</option>
          {plan.logs.map(l => <option key={l.id} value={l.id}>{l.logDate} · {l.logType} · {l.courseLevel}</option>)}
        </SelectField>}
      </div>}
      <label className="block">{submit ? "练习过程和结果" : withdraw ? "撤回原因（新师可见）" : "观察到的变化和下一步建议（新师可见）"}
        <textarea name="note" required maxLength={500} rows={3} className={field}
          placeholder={submit ? "在哪节课尝试了什么？学生有什么反应？" : withdraw ? "为什么调整目标？" : "请对照验证标准，写下具体表现。"}/>
      </label>
      <div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={() => setAction("")}>取消</button>
        <button className={primary}>{submit ? "提交给导师" : withdraw ? "确认撤回" : "保存验证"}</button></div>
    </form>}
  </article>;
}

export function GrowthPlan({ teacherId, name, stage, selfOnly, refreshKey, onChanged, className }: Props) {
  const [plan, setPlan] = useState<Plan>();
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const url = `/api/teachers/${teacherId}/growth`;
  const active = growthStages.includes(stage);
  const message = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    fetch(url, { signal: abort.signal, cache: "no-store" }).then(async res => {
      if (res.status === 403) return setPlan(undefined);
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

  useEffect(() => { if (draft) title.current?.focus(); }, [draft]);
  useEffect(() => { if (error) message.current?.scrollIntoView({ block: "center" }); }, [error]);

  async function save(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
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
      setReload(v => v + 1);
      onChanged?.();
    } catch {
      setError("无法确认保存结果，请刷新后查看");
      setBusy(false);
    }
  }

  if (!active || (!plan && !error) || (selfOnly && plan && !plan.self)) return null;
  const ongoing = plan?.goals.filter(g => openGoals.includes(g.status)) ?? [];
  const closed = plan?.goals.filter(g => !openGoals.includes(g.status)) ?? [];
  const card = (g: Goal) => plan && <GoalCard key={g.id + ":" + g.version} goal={g} plan={plan} save={save}/>;
  return <BentoCard as="section" ariaLabel="个人培养计划" padding="md"
    className={`min-w-0 text-sm [overflow-wrap:anywhere] ${className ?? ""}`}>
    {error && <div ref={message} role="alert" className="surface-danger-soft mb-3 rounded-lg border p-3">{error}
      <button type="button" className="text-brand ml-3 underline" onClick={() => setReload(v => v + 1)}>刷新计划</button>
    </div>}
    {plan && <fieldset disabled={busy} aria-busy={busy} className="min-w-0 space-y-4 disabled:opacity-70">
      {plan.handoff && <HandoffPanel handoff={plan.handoff} write={plan.write}
        receive={() => save({ action: "receive" })} draft={plan.write && !draft ? setDraft : undefined}/>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Target className="text-brand" size={18}/>
          <h2 className="text-base font-bold">{plan.self ? "我的培养计划" : `${name} · 培养计划`}</h2>
          <span className="text-xs text-secondary">进行中 {ongoing.length}　已达成 {closed.filter(g => g.status === "已达成").length}</span>
        </div>
        {plan.write && !draft && <button type="button" className={primary}
          onClick={() => setDraft({ source: "导师观察", title: "" })}><Plus size={15}/>新增目标</button>}
      </div>
      {draft && plan.write && <form className="surface-brand-soft space-y-3 rounded-xl border p-4 text-xs font-semibold"
        onSubmit={e => {
          e.preventDefault();
          save({ action: "create", source: draft.source, ...Object.fromEntries(new FormData(e.currentTarget)) });
        }}>
        <p className="flex flex-wrap items-center gap-1.5 text-(--brand-text)">来自{draft.source} · 请将建议改写为具体行动。
          <StatusBadge tone="brand" icon={<Eye className="size-3" aria-hidden="true"/>} label="新师可见"/></p>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <label>培养目标<input ref={title} name="title" required maxLength={100} defaultValue={draft.title} className={field}
            placeholder="例如，给学生留出独立思考的时间"/></label>
          <label>验证日期<input name="dueDate" type="date" required min={plan.today} className={field}/></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>练习任务<textarea name="practice" required maxLength={500} rows={2} className={field}
            placeholder="例如，准备三个开放问题，提问后停顿再点名。"/></label>
          <label>验证标准<textarea name="criterion" required maxLength={500} rows={2} className={field}
            placeholder="例如，听课时三次提问均等待至少五秒。"/></label>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={() => setDraft(undefined)}>取消</button>
          <button className={primary}>发布目标</button></div>
      </form>}
      {ongoing.map(card)}
      {!ongoing.length && !draft && <p className="text-sm text-secondary">{plan.self ?
        "暂无进行中的目标。导师发布后，你可以在这里提交练习、查看反馈。" : "暂无进行中的目标。"}</p>}
      {!!closed.length && <SmoothDisclosure className="space-y-3"
        summary={`已结束的目标 (${closed.length})`} summaryClassName="text-xs font-semibold text-secondary">
        {closed.map(card)}
      </SmoothDisclosure>}
      <PracticePanel teacherId={teacherId} data={plan.practice} save={save}/>
    </fieldset>}
  </BentoCard>;
}
