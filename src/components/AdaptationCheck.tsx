"use client";

import { useEffect, useState } from "react";
import { Check, HeartHandshake } from "lucide-react";
import { answersFor, topics, type Prompt } from "@/lib/adaptation";
import { BentoCard, SmoothDisclosure } from "@/components/ui/Primitives";

const choice = "inline-flex items-center gap-1.5 rounded-xl border border-(--control-border) bg-(--surface-card) px-3 py-2.5 text-sm font-medium cursor-pointer hover:border-(--brand-color) hover:bg-(--brand-soft) hover:text-(--brand-text) aria-pressed:border-(--brand-color) aria-pressed:bg-(--brand-soft) aria-pressed:text-(--brand-text) aria-pressed:font-bold";
const primary = "btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold";
const secondary = "btn-secondary rounded-xl px-4 py-2 text-sm font-semibold";
const endpoint = "/api/adaptation";
export function AdaptationCheck({ changed, onOpenTickets }: { changed: () => void; onOpenTickets?: (id?: string) => void }) {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [answer, setAnswer] = useState("");
  const [topic, setTopic] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [linkedTicket, setLinkedTicket] = useState<string>();
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async r => {
      if (!r.ok) throw Error();
      const data = await r.json();
      if (!controller.signal.aborted) setPrompt(data.prompt);
    }).catch(() => { if (!controller.signal.aborted) setError("今日近况小调查暂未加载出来，不影响正常打卡。"); });
    return () => controller.abort();
  }, [reload]);
  async function submit(share: string, value = answer) {
    if (busy || !prompt) return;
    setBusy(true); setError("");
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: prompt.key, answer: value, topic, share, note: note.trim() }) });
      const data = await res.json();
      if (!res.ok) { setError(data.error); return; }
      setPrompt(null);
      setLinkedTicket(data.linked && typeof data.ticketId === "string" ? data.ticketId : undefined);
      setMessage(data.linked ? "已转给支持团队，你可以在「我的求助记录」里看回复、补充情况。" :
        value === "跳过" ? "已跳过，不影响打卡。" : "已为你记录，没有通知其他人。你也可以随时打开「备课与求助 → 成长小树洞」找支持团队聊聊。");
      if (data.linked) changed();
    } catch { setError("暂时无法确认提交结果，请刷新查看。"); }
    finally { setBusy(false); }
  }
  const need = ["有些吃力", "需要帮助", "仍有困难"].includes(answer);
  if (!prompt && !error && !message) return null;
  return <BentoCard as="section" ariaLabel="近况小关怀" tone="warm" className="space-y-3 text-sm">
    <div className="flex items-center gap-2 font-semibold"><HeartHandshake size={18}/>近况小关怀</div>
    {message && <div role="status" className="surface-growth-soft space-y-2 rounded-lg border px-3 py-2">
      <p>{message}</p>
      {linkedTicket && onOpenTickets &&
        <button type="button" onClick={() => onOpenTickets(linkedTicket)}
          className="text-(--brand-text) font-semibold underline underline-offset-2 cursor-pointer">
          查看我的求助与回复 →
        </button>}
    </div>}
    {prompt && <fieldset disabled={busy} className="space-y-3">
      <legend className="font-bold">{prompt.title}</legend>
      {prompt.reply && <p className="surface-subtle whitespace-pre-wrap rounded-lg border p-3 [overflow-wrap:anywhere]">上次回复　{prompt.reply}</p>}
      <p className="text-secondary text-xs leading-5">随时可以跳过，只是想听听你最近的真实感受。仅自己可见，不进入任何考核。</p>
      <div className="flex flex-wrap gap-2">{answersFor(prompt).map(v =>
        <button type="button" key={v} aria-pressed={answer === v} className={choice} onClick={() => { setAnswer(v); setTopic(""); }}>
          {answer === v && <Check aria-hidden="true" size={14}/>}{v}
        </button>)}
      </div>
      {need && !prompt.topic && <div className="space-y-2">
        <p className="font-medium">目前最想解决什么？</p>
        <div className="flex flex-wrap gap-2">{topics.map(v => <button type="button" key={v} className={choice}
          aria-pressed={topic === v} onClick={() => setTopic(v)}>
          {topic === v && <Check aria-hidden="true" size={14}/>}{v}
        </button>)}
        </div>
      </div>}
      {need && (topic || prompt.topic) && <div className="surface-brand-soft space-y-2 rounded-lg border p-3 text-xs leading-5">
        <p>只有你点击下方按钮，才会把这次的求助（「{prompt.topic || topic}」）发给支持团队私下协调跟进，不会发到任何工作群，也不会展示给直属带教导师。</p>
        <textarea
          value={note}
          onChange={e => setNote(e.target.value)}
          maxLength={300}
          rows={3}
          aria-label="想补充说两句吗"
          placeholder="想补充说两句吗？（选填，比如哪节课最费力、希望获得哪种协助，不写也能直接发送）"
          className="input-refined w-full px-3 py-2 text-sm"
        />
        <SmoothDisclosure className="text-secondary" summary="了解隐私保护方式">
          <p className="mt-1 leading-5">匿名提交会隐藏你的姓名和校区；实名提交方便支持团队更快联动排班或教研资源；同主题尚未结束的求助会合并在同一条对话里方便连续跟进。</p>
        </SmoothDisclosure>
        <div className="flex flex-wrap gap-2">{prompt.ticketId ?
          <button className={primary} onClick={() => submit("reopen")}>继续{prompt.anonymous ? "匿名" : "实名"}求助</button> :
          <><button className={primary} onClick={() => submit("anonymous")}>发给支持团队（匿名）</button>
          <button className={primary} onClick={() => submit("named")}>发给支持团队（实名）</button></>}
        </div>
      </div>}
      <div className="flex flex-wrap items-center gap-4">
        {answer && answer !== "需要帮助" && (!need || topic || prompt.topic) &&
          <button className={secondary} onClick={() => submit("private")}>仅自己记录</button>}
        <button className="text-secondary py-2 underline hover:text-(--brand-text)" onClick={() => submit("private", "跳过")}>跳过</button>
      </div>
    </fieldset>}
    {error && <p role="alert" className="surface-danger-soft rounded-lg border px-3 py-2">
      {error} <button className="text-(--danger-text) underline" onClick={() => {
        setPrompt(null); setAnswer(""); setTopic(""); setError(""); setReload(n => n + 1);
      }}>刷新</button>
    </p>}
  </BentoCard>;
}
