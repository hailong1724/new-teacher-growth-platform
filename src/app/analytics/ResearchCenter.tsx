"use client";
import { EmptyState, InfoTip, SelectField, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";
import { useProjectScope } from "@/components/ProjectScopeContext";
import {useEffect,useState} from "react";
import {Play, BookmarkPlus} from "lucide-react";
import {courses,dimensions as items} from "@/lib/practice";
import {researchScenes,defaults, dimensions, goals, type Study, type StudyResult} from "@/lib/research";
import type {CoverageResult} from "@/lib/preservice-coverage";
import {measures} from "@/lib/month-report";

type Plan={name:string;id:string;config:Study};
type Catalog={projects:string[];roles:string[];plans:Plan[]};
const input="input-refined mt-1.5 block w-full min-w-0 px-3 py-2.5 text-sm";
const endpoint="/api/analytics/research";
export function ResearchCenter({ defaultOpen = true }: { defaultOpen?: boolean } = {}){
  const { effectiveProject } = useProjectScope();
  const [catalog,setCatalog]=useState<Catalog>({projects:[],roles:[],plans:[]});
  const [c,set]=useState<Study>(()=>({
    ...defaults,
    project: effectiveProject && effectiveProject !== "全部" ? effectiveProject : "",
  }));
  const [name,setName]=useState("");
  const [id,select]=useState("");
  const [result,show]=useState<StudyResult|CoverageResult>();
  const [status,notify]=useState("");
  const [busy,lock]=useState(false);
  const [reload,refresh]=useState(0);
  const [error,fail]=useState("");
  const sustained=c.goal==="sustained",early=c.axis==="early";
  const evidence=c.axis==="preservice_evidence";
  const measure=measures.find(d=>d.id===c.goal);
  useEffect(()=>{
    const abort=new AbortController();
    fetch(endpoint,{cache:"no-store",signal:abort.signal}).then(async r=>{
      if(!r.ok)throw Error();
      const data=await r.json();
      if(!abort.signal.aborted)setCatalog(data);
    }).catch(()=>{if(!abort.signal.aborted)fail("专题列表暂不可用，请检查权限或重试。");});
    return ()=>abort.abort();
  },[reload]);
  useEffect(()=>{
    const scoped = effectiveProject && effectiveProject !== "全部" ? effectiveProject : "";
    const nextProject =
      scoped && catalog.projects.length > 0 && !catalog.projects.includes(scoped) ? "" : scoped;
    set(prev=>{
      if(prev.project===nextProject) return prev;
      return {...prev,project:nextProject};
    });
    show(undefined);
  },[effectiveProject,catalog.projects]);
  function change(patch:Partial<Study>){
    set({...c,...patch,...(patch.axis==="preservice_evidence"?{goal:"exit",days:90,months:3,anchor:"入职"}:{})});show(undefined);fail("");notify("");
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
        select(data.id);refresh(n=>n+1);notify("已保存到我的专题，重新运行时获取最新数据。");
      }else show(data);
    }catch{fail("专题请求失败，请刷新列表核对。");}finally{lock(false);}
  }
  function field(label:string,key:keyof Study,choices:string[][]){
    return <SelectField wrapperClassName="min-w-0" className="min-w-0 text-sm" label={label} aria-label={label}
      value={c[key]} onChange={e=>change({[key]:e.target.value,...(key==="item"?{setting:researchScenes(e.target.value)[0]}:{}),...(key==="goal"?{operator:e.target.value==="refund"?"≤":"≥"}:{})})}>
      {choices.map(([v,l])=><option value={v} key={v}>{l}</option>)}</SelectField>;
  }
  function number(label:string,key:"days"|"months"|"minimum"|"threshold",max:number){
    return <label className="min-w-0 text-secondary text-sm font-medium">{label}<input type="number" min={key==="threshold"?0:key==="months" && sustained?2:key==="days" && early?15:1} max={max} step={key==="threshold"?"any":1}
      aria-label={label} value={Number.isNaN(c[key])?"":c[key]} onChange={e=>change({[key]:e.target.valueAsNumber})} className={input}/></label>;
  }
  return <SmoothDisclosure defaultOpen={defaultOpen} className="card-surface min-w-0 scroll-mt-24 p-4 sm:p-5" id="research"
    summary={<span className="text-brand font-bold">{defaultOpen ? "进阶专题探索：自定义条件对比各组新师表现" : "进阶专题探索：自定义条件对比各组新师表现（默认收起，按需展开）"}</span>}>
    <fieldset disabled={busy} className="mt-4 min-w-0 space-y-4 text-xs text-secondary">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="我的专题" wrapperClassName="min-w-0" className="text-sm" value={id} onChange={e=>load(e.target.value)}>
          <option value="">新建专题</option>{catalog.plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</SelectField>
        <label className="text-secondary text-sm font-medium">专题名称<input className={input} aria-label="专题名称" placeholder="保存时填写" maxLength={60} value={name}
          onChange={e=>{setName(e.target.value);notify("");}}/></label>
      </div>
      <div className="rounded-xl bg-(--surface-subtle) p-3">
        {evidence ? <p className="leading-6">核对入职前的试讲记录、入职后 90 天内离开和入职次月起 3 个完整月的续班资料。可按入职项目、岗位和月份缩小范围。</p> : <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {field("专题目标","goal",goals.map(g=>[g.id,g.title]))}
          {c.goal==="exit" && number("入职后天数","days",730)}
          {(measure || sustained) && <>
            {field("观察起点","anchor",[["入职","入职次月"],["转正","转正次月"]])}
            {number("完整月数","months",24)}
          </>}
          {measure && <>
            {number(`每位新师最少计入的${measure.total}`,"minimum",1000000)}
            {field("如何比较","operator",[["≥","不低于"],["≤","不高于"]])}
            {number("目标比例（%）","threshold",100)}
          </>}
          {(early || sustained) && <>
            {field("课型","course",courses.map(v=>[v,v]))}
            {field("观察项","item",items.map(v=>[v,v]))}
            {field("观察场景","setting",researchScenes(c.item).map(v=>[v,v]))}
          </>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <InfoTip triggerText="目标说明" label="目标统计说明" content={sustained?
            "至少连续 2 个完整月，每月末次观察均为独立完成或稳定复现才计入。仅统计观察期内留任者。":measure?
            "按人汇总连续完整月份的"+measure.hit+" ÷ "+measure.total+"。仅统计仍在岗、记录完整且达到最低人数或人次要求的新师。目标比例仅用于本次对比。":
            c.goal==="exit"?"入职当天算第 1 天，走满所选天数后纳入，含主动离开及未通过。":"按已确认转正的记录统计，包含后来离职的新师。结果反映转正当时的评价。"} />
          {(early || sustained) && <InfoTip triggerText="观察范围" label="观察范围说明" content={
            <p className="mt-1 leading-5">仅取入职项目、岗位与所选课型、观察项、场景相符的真实督课或带教观察。缺记录或末次待观察单列。
            {early && "按入职第 1–14 天内已录入的最后一次观察分组。第 15 天起统计离开或转正结果，月度专题从分组和所选起点均结束后的次月开始。"}
          </p>
          } />}
        </div></>}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {field("入职项目","project",[["","全部项目"],...catalog.projects.map(v=>[v,v])])}
        {field("入职岗位","role",[["","全部岗位"],...catalog.roles.map(v=>[v,v])])}
        {(["from","to"] as const).map(k=><label key={k} className="min-w-0">{k==="from"?"入职起月":"入职止月"}
          <input type="month" className={input} value={c[k]} onChange={e=>change({[k]:e.target.value})}/></label>)}
        {field("分组依据","axis",Object.entries(dimensions))}
        {!evidence && field("对比组","control",[["其余组","其他可对比新师"],["总体","全体（含本组）"]])}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={()=>submit("run")} className="btn-primary-glow flex items-center gap-2 rounded-lg px-4 py-2.5 font-semibold text-white"><Play size={14}/>{evidence?"核对资料":"开始对比"}</button>
        <button type="button" onClick={()=>submit("save")} className="btn-secondary py-2.5"><BookmarkPlus size={15}/>{id?"更新专题":"保存专题"}</button>
        {id && <button type="button" onClick={()=>submit("save",true)} className="btn-secondary font-semibold">另存为新专题</button>}
        <span className="text-muted">专题使用独立筛选，仅比较你能查看的档案。保存时只保留条件，不保存人员名单。</span>
      </div>
      <p role="status">{busy?"正在处理…":status}</p>
      {error && <p className="text-(--danger-text)" role="alert">{error} <button className="underline" onClick={()=>{fail("");refresh(n=>n+1);}}>刷新列表</button></p>}
    </fieldset>
    {result && ("preHireCoverage" in result ? <EvidenceCoverage result={result}/> : <div className="space-y-3 border-t border-(--border-subtle) pt-4 text-sm" aria-label="专题结果">
      <h3 className="font-bold">{goals.find(g=>g.id===c.goal)?.title} · {measure?"达标教师占比":sustained?"连续独立占比":"结果占比"}　<span className="text-xs font-normal">截至 {result.today}</span>
        <InfoTip label="结果统计说明" content={
          <>本组和其他可对比新师各满 {result.limit} 人才展示。差异按实际人数计算，仅反映当前分组的情况，无法判断原因或预测个人表现。</>
        } />
      </h3>
      <p>符合范围 {result.population} 人　可对比 {result.eligible} 人　未计入 {result.population-result.eligible} 人</p>
      <div className="flex flex-wrap gap-2 text-xs">{Object.entries(result.excluded).filter(([,n])=>n>0).map(([k,n])=>
        <StatusBadge key={k} tone="warm" label={`${k === "机会数不足" ? "未达到最低人数或人次" : k} ${n} 人`} />)}
        {!!result.missingScope && <span>另有 {result.missingScope} 人缺入职记录，无法核实筛选范围</span>}</div>
      {result.rows.length ? <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
        <table className="w-full min-w-[510px] text-left text-sm tabular-nums">
          <thead className="surface-subtle text-secondary text-xs">
            <tr>{["分组", "本组", c.control === "其余组" ? "其他可对比新师" : "全体（含本组）", "差异对比"].map(h => <th key={h} scope="col" className="p-3">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-(--border-subtle)">
            {result.rows.map(g => <tr key={g.label} className="hover:bg-(--surface-subtle)">
              <th scope="row" className="break-all p-3">{g.label}</th>
              <td className="p-3">{g.hits}/{g.people} · <b className="text-brand">{g.rate}%</b></td>
              <td className="p-3">{g.otherHits}/{g.other} · {g.baseline}%</td>
              <td className="p-3 font-semibold">{g.gap > 0 ? "+" : ""}{g.gap} 个百分点</td>
            </tr>)}
          </tbody>
        </table>
      </div> : <EmptyState compact illustration="compass" title="当前没有满足人数要求的分组" description="请查看未计入的原因或扩大观察范围。" />}
    </div>)}
  </SmoothDisclosure>;
}

function EvidenceCoverage({result}:{result:CoverageResult}){
  const {population,preHireCoverage:r}=result;
  return <div className="space-y-3 border-t border-(--border-subtle) pt-4 text-sm leading-6" aria-label="职前试讲资料核对">
    <h3 className="font-semibold">试讲记录能接上入职后的表现吗？ · 截至 {result.today}</h3>
    <p>能确认入职项目和岗位的有 {population} 人，其中入职前有同项目同岗位试讲记录 {r.verified} 人
      {population>0 && "（"+Math.round(100*r.verified/population)+"%）"}，其余 {population-r.verified} 人待核对。
      {result.missingScope>0 && "另有 "+result.missingScope+" 人入职资料不完整，不能确定是否属于所选范围。"}</p>
    <p>入职已满 90 天且去留可核对 {r.sample} 人{r.left!=null && "，其中期内离开 "+r.left+" 人"}，同时有试讲记录 {r.joined90} 人。
      未满期 {r.pending} 人{r.early!=null && "（其中已知提前离开 "+r.early+" 人）"}，离开日期异常 {r.unknown} 人。</p>
    <div>
      <h4 className="font-semibold">入职次月起 3 个完整月 · 续班资料</h4>
      {r.renewals && <div className="mt-1 flex flex-wrap gap-2">{Object.entries(r.renewals).map(([k,n])=>n!=null && n>0 &&
        <StatusBadge key={k} tone="warm" label={k+" "+n+" 人"}/>)}</div>}
      <p>现有月报未注明当月项目和课型，不能把个人续班人数算作入职项目的贡献。试讲记录也缺少可对照的评分标准版本，暂不比较高低。</p>
    </div>
    <p className="text-xs leading-5 text-secondary">只认有明确期次、轮次、评委和三项完整评价的入职前试讲。无记录不代表表现差。任一对照组少于 {r.limit} 人时不单列去留或实续人数。</p>
    <p className="text-sm font-semibold">下次面试可复核：请用一个例子讲清新知识，再演示学生没听懂时，你会怎么换一种讲法？</p>
  </div>;
}
