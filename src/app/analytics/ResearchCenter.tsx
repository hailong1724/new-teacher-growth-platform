"use client";
import {useEffect,useState} from "react";
import {FlaskConical, Play, BookmarkPlus} from "lucide-react";
import {courses,dimensions as items} from "@/lib/practice";
import {researchScenes,defaults, dimensions, goals, type Study, type StudyResult} from "@/lib/research";
import {measures} from "@/lib/month-report";

type Plan={name:string;id:string;config:Study};
type Catalog={projects:string[];roles:string[];plans:Plan[]};
const input="input-refined mt-1 block w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm";
const endpoint="/api/analytics/research";
export function ResearchCenter(){
  const [catalog,setCatalog]=useState<Catalog>({projects:[],roles:[],plans:[]});
  const [c,set]=useState(defaults);
  const [name,setName]=useState("");
  const [id,select]=useState("");
  const [result,show]=useState<StudyResult>();
  const [status,notify]=useState("");
  const [busy,lock]=useState(false);
  const [reload,refresh]=useState(0);
  const [error,fail]=useState("");
  const sustained=c.goal==="sustained",early=c.axis==="early";
  const measure=measures.find(d=>d.id===c.goal);
  useEffect(()=>{
    const abort=new AbortController();
    fetch(endpoint,{cache:"no-store",signal:abort.signal}).then(async r=>{
      if(!r.ok)throw Error();
      const data=await r.json();
      if(!abort.signal.aborted)setCatalog(data);
    }).catch(()=>{if(!abort.signal.aborted)fail("研究列表暂不可用，请检查权限或重试。");});
    return ()=>abort.abort();
  },[reload]);
  function change(patch:Partial<Study>){
    set({...c,...patch});show(undefined);fail("");notify("");
  }
  function load(value:string){
    const plan=catalog.plans.find(p=>p.id===value);
    select(value);setName(plan?.name??"");change(plan?.config??defaults);
  }
  async function submit(action:"run"|"save",copy=false){
    if(busy)return;
    lock(true);fail("");notify("");
    if(action==="run")show(undefined);
    try{
      const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,config:c,id:copy?"":id,name})});
      const data=await r.json();
      if(!r.ok){fail(data.error);return;}
      if(action==="save"){
        select(data.id);refresh(n=>n+1);notify("已保存到我的研究，重新运行时获取最新数据。");
      }else show(data);
    }catch{fail("研究请求失败，请刷新列表核对。");}finally{lock(false);}
  }
  function field(label:string,key:keyof Study,choices:string[][]){
    return <label className="min-w-0">{label}<select className={input} aria-label={label}
      value={c[key]} onChange={e=>change({[key]:e.target.value,...(key==="item"?{setting:researchScenes(e.target.value)[0]}:{}),...(key==="goal"?{operator:e.target.value==="refund"?"≤":"≥"}:{})})}>
      {choices.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>;
  }
  function number(label:string,key:"days"|"months"|"minimum"|"threshold",max:number){
    return <label className="min-w-0">{label}<input type="number" min={key==="threshold"?0:key==="months" && sustained?2:key==="days" && early?15:1} max={max} step={key==="threshold"?"any":1}
      aria-label={label} value={Number.isNaN(c[key])?"":c[key]} onChange={e=>change({[key]:e.target.valueAsNumber})} className={input}/></label>;
  }
  return <details open className="card-surface min-w-0 p-4 sm:p-5" id="research">
    <summary className="cursor-pointer text-sm font-bold text-teal-900">
      <FlaskConical className="mx-2 inline" size={18}/>研究中心
      <span className="ml-3 inline-block text-xs font-normal text-slate-500">自定义目标、观察期与对照组 · 我的研究 {catalog.plans.length}</span>
    </summary>
    <fieldset disabled={busy} className="mt-4 min-w-0 space-y-4 text-xs text-slate-700">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>我的研究<select aria-label="我的研究" className={input} value={id} onChange={e=>load(e.target.value)}>
          <option value="">新建研究</option>{catalog.plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>研究名称<input className={input} aria-label="研究名称" placeholder="保存时填写" maxLength={60} value={name}
          onChange={e=>{setName(e.target.value);notify("");}}/></label>
      </div>
      <div className="rounded-xl bg-slate-50 p-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {field("研究目标","goal",goals.map(g=>[g.id,g.title]))}
          {c.goal==="exit" && number("入职后天数","days",730)}
          {(measure || sustained) && <>
            {field("观察起点","anchor",[["入职","入职次月"],["转正","转正次月"]])}
            {number("完整月数","months",24)}
          </>}
          {measure && <>
            {number("每人最少机会数","minimum",1000000)}
            {field("达标条件","operator",[["≥","至少 ≥"],["≤","至多 ≤"]])}
            {number("门槛 %","threshold",100)}
          </>}
          {(early || sustained) && <>
            {field("课型","course",courses.map(v=>[v,v]))}
            {field("观察项","item",items.map(v=>[v,v]))}
            {field("观察场景","setting",researchScenes(c.item).map(v=>[v,v]))}
          </>}
        </div>
        {(early || sustained) && <details className="mt-3 text-slate-600">
          <summary className="cursor-pointer font-semibold text-teal-800 hover:underline text-xs">口径与样本说明</summary>
          <p className="mt-1 leading-5">仅取入职项目、岗位与所选课型、观察项、场景相符的真实督课或带教观察。缺记录或末次待观察单列。
            {early && "按入职第 1–14 天内已录入的最后一次观察分组。第 15 天起统计离开或转正结果，月度研究从分组和所选起点均结束后的次月开始。"}
          </p>
        </details>}
        <details className="mt-3 text-slate-600">
          <summary className="cursor-pointer font-semibold text-teal-800 hover:underline text-xs">口径与样本说明</summary>
          <p className="mt-1 leading-5">{sustained?
            "至少连续 2 个完整月，每月末次观察均为独立完成或稳定复现才计入。仅统计观察期内留任者。":measure?
            "按人汇总连续完整月份的"+measure.hit+" ÷ "+measure.total+"。只统计有完整原始数据且机会足够的留任者。门槛仅供本次研究。":
            c.goal==="exit"?"入职当天算第 1 天，走满所选天数后纳入，含主动离开及淘汰。":"按已锁定且同意转正的审批记录统计，保留后来离开者。反映审批时评价。"}</p>
        </details>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {field("入职项目","project",[["","全部项目"],...catalog.projects.map(v=>[v,v])])}
        {field("入职岗位","role",[["","全部岗位"],...catalog.roles.map(v=>[v,v])])}
        {(["from","to"] as const).map(k=><label key={k} className="min-w-0">{k==="from"?"入职起月":"入职止月"}
          <input type="month" className={input} value={c[k]} onChange={e=>change({[k]:e.target.value})}/></label>)}
        {field("分组依据","axis",Object.entries(dimensions))}
        {field("比较基准","control",[["其余组","其余有效人员"],["总体","全体（含本组）"]])}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={()=>submit("run")} className="flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 font-semibold text-white"><Play size={14}/>运行研究</button>
        <button type="button" onClick={()=>submit("save")} className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2.5"><BookmarkPlus size={15}/>{id?"更新研究":"保存研究"}</button>
        {id && <button type="button" onClick={()=>submit("save",true)} className="p-2 underline">另存为新研究</button>}
        <span className="text-slate-500">使用独立筛选，仅限可见档案。只保存配置，不保存人员名单。</span>
      </div>
      <p role="status">{busy?"正在处理…":status}</p>
      {error && <p className="text-rose-700" role="alert">{error} <button className="underline" onClick={()=>{fail("");refresh(n=>n+1);}}>刷新列表</button></p>}
    </fieldset>
    {result && <div className="space-y-3 border-t border-slate-100 pt-4 text-sm" aria-label="研究结果">
      <h3 className="font-bold">{goals.find(g=>g.id===c.goal)?.title} · {measure?"达标教师占比":sustained?"连续独立占比":"结果占比"}　<span className="text-xs font-normal">截至 {result.today}</span></h3>
      <p>符合范围 {result.population} 人　进入对照 {result.eligible} 人　排除 {result.population-result.eligible} 人</p>
      <div className="flex flex-wrap gap-2 text-xs">{Object.entries(result.excluded).filter(([,n])=>n>0).map(([k,n])=>
        <span key={k} className="rounded-lg bg-amber-50 px-2 py-1 text-amber-900">{k} {n} 人</span>)}
        {!!result.missingScope && <span>另有 {result.missingScope} 人缺入职记录，无法核实筛选范围</span>}</div>
      {result.rows.length ? result.rows.map(g=><div key={g.label} className="grid grid-cols-2 items-center gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-4">
        <strong className="break-all">{g.label}</strong><span className="text-xs">差值 {g.gap>0?"+":""}{g.gap} 个百分点</span>
        <span>本组 {g.hits}/{g.people} · <b className="text-teal-800">{g.rate}%</b></span>
        <span>{c.control} {g.otherHits}/{g.other} · {g.baseline}%</span>
      </div>):<p className="rounded-xl bg-slate-50 p-3">当前没有满足人数要求的分组，请查看排除原因或扩大观察范围。</p>}
      <details className="text-xs text-slate-500">
        <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">口径与样本说明</summary>
        <p className="mt-1 leading-5">本组及其余有效人员各至少 {result.limit} 人才展示。差值按原始人数计算。仅描述当前样本，未经跨批次验证，不能推断因果或个人表现。</p>
      </details>
    </div>}
  </details>;
}
