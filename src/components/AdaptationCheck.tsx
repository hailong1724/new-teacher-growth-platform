"use client";

import { useEffect, useState } from "react";
import { HeartHandshake } from "lucide-react";
import { answersFor, topics, type Prompt } from "@/lib/adaptation";

const choice="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm hover:border-teal-500 aria-pressed:border-teal-700 aria-pressed:bg-teal-700 aria-pressed:text-white";
const endpoint="/api/adaptation";
export function AdaptationCheck({changed}:{changed:()=>void}) {
  const [prompt,setPrompt]=useState<Prompt|null>(null);
  const [answer,setAnswer]=useState("");
  const [topic,setTopic]=useState("");
  const [note,setNote]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(endpoint,{cache:"no-store",signal:controller.signal}).then(async r=>{
      if(!r.ok) throw Error();
      const data=await r.json();
      if (!controller.signal.aborted) setPrompt(data.prompt);
    }).catch(()=>{if (!controller.signal.aborted) setError("回访暂不可用，仍可正常打卡。");});
    return ()=>controller.abort();
  },[reload]);
  async function submit(share:string, value=answer) {
    if (busy || !prompt) return;
    setBusy(true);setError("");
    try {
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({key:prompt.key,answer:value,topic,share,note:note.trim()})});
      const data=await res.json();
      if (!res.ok) {setError(data.error);return;}
      setPrompt(null);
      setMessage(data.linked?"已转给支持团队，他们会在这里回复你，可在下方「我的求助记录」查看进展。":
        value==="跳过"?"已跳过，不影响打卡。":"已为你记录，没有通知其他人。需要帮助时可随时使用私密适应求助。");
      if (data.linked) changed();
    } catch {setError("暂时无法确认提交结果，请刷新查看。");}
    finally {setBusy(false);}
  }
  const need=["有些吃力","需要帮助","仍有困难"].includes(answer);
  if (!prompt && !error && !message) return null;
  return <section aria-label="工作适应回访" className="card-surface space-y-3 p-4 text-sm sm:p-5">
    <div className="flex items-center gap-2 font-semibold text-teal-800"><HeartHandshake size={18}/>工作适应回访</div>
    {message && <p role="status">{message}</p>}
    {prompt && <fieldset disabled={busy} className="space-y-3">
      <legend className="font-bold">{prompt.title}</legend>
      {prompt.reply && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 [overflow-wrap:anywhere]">上次回复　{prompt.reply}</p>}
      <p className="text-xs leading-5 text-slate-600">随时可以跳过，只是想听听你最近的真实感受。仅自己可见，不进入任何考核。</p>
      <div className="flex flex-wrap gap-2">{answersFor(prompt).map(v=>
        <button type="button" key={v} aria-pressed={answer===v} className={choice} onClick={()=>{setAnswer(v);setTopic("");}}>{v}</button>)}</div>
      {need && !prompt.topic && <div className="space-y-2">
        <p className="font-medium">目前最想解决什么？</p>
        <div className="flex flex-wrap gap-2">{topics.map(v=><button type="button" key={v} className={choice}
          aria-pressed={topic===v} onClick={()=>setTopic(v)}>{v}</button>)}</div>
      </div>}
      {need && (topic || prompt.topic) && <div className="space-y-2 rounded-lg bg-teal-50 p-3 text-xs leading-5">
        <p>只有你点击下方按钮，才会把这次的求助（「{prompt.topic || topic}」）转给 HR 与导师主管/教管支持团队，不会发到任何工作群，也不会展示给直属带教导师。</p>
        <textarea
          value={note}
          onChange={e=>setNote(e.target.value)}
          maxLength={300}
          rows={3}
          aria-label="想补充说两句吗"
          placeholder="想补充说两句吗？（选填，比如哪节课最费力、希望获得哪种协助，不写也能直接发送）"
          className="w-full rounded-lg border border-teal-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
        />
        <details className="text-slate-500"><summary className="cursor-pointer hover:text-slate-700">了解隐私保护方式</summary><p className="mt-1">匿名提交会隐藏你的姓名和校区；实名提交方便支持团队更快联动排班或教研资源；同主题尚未结束的求助会合并在同一条对话里方便连续跟进。</p></details>
        <div className="flex flex-wrap gap-2">{prompt.ticketId ?
          <button className={choice} onClick={()=>submit("reopen")}>继续{prompt.anonymous?"匿名":"实名"}求助</button> :
          <><button className={choice} onClick={()=>submit("anonymous")}>确认匿名求助</button>
          <button className={choice} onClick={()=>submit("named")}>确认实名求助</button></>}</div>
      </div>}
      <div className="flex flex-wrap items-center gap-4">
        {answer && answer!=="需要帮助" && (!need || topic || prompt.topic) &&
          <button className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white" onClick={()=>submit("private")}>仅自己记录</button>}
        <button className="py-2 text-slate-600 underline" onClick={()=>submit("private","跳过")}>跳过</button>
      </div>
    </fieldset>}
    {error && <p role="alert" className="text-rose-700">{error} <button className="underline" onClick={()=>{
      setPrompt(null);setAnswer("");setTopic("");setError("");setReload(n=>n+1);
    }}>刷新回访</button></p>}
  </section>;
}
