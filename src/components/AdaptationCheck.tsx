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
        body:JSON.stringify({key:prompt.key,answer:value,topic,share})});
      const data=await res.json();
      if (!res.ok) {setError(data.error);return;}
      setPrompt(null);
      setMessage(data.linked?"已交给保密支持团队，请在下方「我的求助记录」查看进展。":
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
      <p className="text-xs leading-5 text-slate-600">自愿回答，可跳过。感受仅自己可见，不进入考核。只有确认求助才通知支持团队。</p>
      <div className="flex flex-wrap gap-2">{answersFor(prompt).map(v=>
        <button type="button" key={v} aria-pressed={answer===v} className={choice} onClick={()=>{setAnswer(v);setTopic("");}}>{v}</button>)}</div>
      {need && !prompt.topic && <div className="space-y-2">
        <p className="font-medium">目前最想解决什么？</p>
        <div className="flex flex-wrap gap-2">{topics.map(v=><button type="button" key={v} className={choice}
          aria-pressed={topic===v} onClick={()=>setTopic(v)}>{v}</button>)}</div>
      </div>}
      {need && (topic || prompt.topic) && <div className="space-y-2 rounded-lg bg-teal-50 p-3 text-xs leading-5">
        <p>求助将发送「{prompt.topic || topic}」类别和协助请求给获授权的保密工单处理人员（默认招聘主管、导师主管、教管经理和总监）。不发到群里。匿名会隐藏身份，实名会显示档案信息。同类同方式的未结求助会合并。</p>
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
