"use client";

import { useEffect, useState } from "react";
import { UsersRound } from "lucide-react";
import { useAuth } from "./AuthContext";
import { BentoCard } from "./ui/Primitives";
import { InfoTip } from "./ui/Primitives";
import { ModalPortal } from "./ui/MotionPrimitives";
import { displayStageLabel } from "@/lib/ui-copy";
import { decisions, type ArchiveRow, type Decision, type Match, type QualityData } from "@/lib/record-quality";

function Entry({row}:{row:ArchiveRow}) {
  return <article className="min-w-0 break-words surface-subtle rounded-xl p-3 text-xs leading-6">
    <strong className="text-sm text-(--page-text)">{row.name}</strong> · {row.candidateCode}
    <p>{row.project} · {row.cohort}</p>
    <p>{row.university || "院校未填"} · {displayStageLabel(row.stage)}</p>
  </article>;
}

function Review({data, close, reload}:{data:QualityData; close:()=>void; reload:()=>void}) {
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [saved,setSaved] = useState("");
  const matches = data.matches ?? [];
  const open = matches.filter(m=>m.decision==="待核对").length;
  async function save(m:Match, decision:Decision) {
    setError(""); setSaved(""); setSaving(true);
    try {
      const res = await fetch("/api/record-quality",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({key:m.key,version:m.version,decision})});
      if (!res.ok) {
        setError((await res.json()).error || "未能保存，请刷新后重试。");
        return;
      }
      reload();
      setSaved("核对意见已保存，原档案和参训记录均保留。");
    } catch { setError("未收到保存结果，请刷新核对。"); }
    finally { setSaving(false); }
  }
  return <ModalPortal open onClose={close} maxWidth="max-w-3xl">
    <div className="space-y-4 text-secondary max-h-[76dvh] overflow-y-auto wrap-anywhere">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-lg text-(--page-text)">人员核对</h2>
        <button className="btn-secondary rounded-xl text-sm px-3 py-2" onClick={close}>关闭</button>
      </div>
      <p className="text-xs">仅内部可见，新师不可见。这里汇总你有权核对的所有项目。</p>
      <p className="text-sm leading-relaxed">姓名和手机号相同的档案共 {matches.length} 组，待核对 {open} 组。请对照报名表确认。意见可以更正，系统不会合并档案或改变统计人数。</p>
      {error && <div role="alert" className="surface-danger-soft rounded-xl p-3 text-sm">{error}
        <button className="ml-2 underline" onClick={()=>{setError("");reload();}}>刷新</button></div>}
      {saved && <p role="status" className="text-sm text-brand">{saved}</p>}
      {matches.map(m=><section key={m.key} className="space-y-2 border-t border-(--border-subtle) pt-4">
        <div className="grid gap-2 sm:grid-cols-2">{m.records.map(r=><Entry key={r.id} row={r}/>)}</div>
        <div className="flex flex-wrap gap-2 items-center text-xs">
          <strong className="mr-auto">核对意见 · {m.decision}</strong>
          {decisions.filter(d=>d!==m.decision).map(d=><button key={d} disabled={saving} className="btn-secondary rounded-xl px-3 py-2"
            onClick={()=>void save(m,d)}>{d==="待核对" ? "重新核对" : "记为"+d}</button>)}
        </div>
      </section>)}
    </div>
  </ModalPortal>;
}

export function RecordQuality({project, roster=false, revision=0, compact=false}:{project:string; roster?:boolean; revision?:number; compact?:boolean}) {
  const {user, can, hasRole} = useAuth();
  const hr = roster && can("manage_teachers") && hasRole("hr_lead","hr_specialist");
  const allowed = hr || can("view_analytics");
  const [open,setOpen] = useState(false);
  const [summaryRefresh,setSummaryRefresh] = useState(0);
  const [detailsRefresh,setDetailsRefresh] = useState(0);
  const [summaryResult,setSummaryResult] = useState<{key:string; data?:QualityData}>();
  const [detailsResult,setDetailsResult] = useState<{key:string; data?:QualityData}>();

  const summaryUrl = "/api/record-quality" + (!project || project==="全部" ? "" : "?project="+encodeURIComponent(project));
  const summaryKey = `${user?.id || ""}:${summaryUrl}`;
  const detailsUrl = "/api/record-quality?details=1";
  const detailsKey = `${user?.id || ""}:${detailsUrl}`;

  useEffect(()=>{
    if (!allowed) return;
    const controller = new AbortController();
    fetch(summaryUrl,{signal:controller.signal,cache:"no-store"}).then(async res=>{
      if (!res.ok) throw Error();
      const data = await res.json();
      if (!controller.signal.aborted) setSummaryResult({key:summaryKey,data});
    }).catch(()=>{if (!controller.signal.aborted) setSummaryResult({key:summaryKey});});
    return ()=>controller.abort();
  },[allowed,summaryUrl,summaryKey,summaryRefresh,revision]);

  useEffect(()=>{
    if (!hr || !open) return;
    const controller = new AbortController();
    fetch(detailsUrl,{signal:controller.signal,cache:"no-store"}).then(async res=>{
      if (!res.ok) throw Error();
      const data = await res.json();
      if (!controller.signal.aborted) setDetailsResult({key:detailsKey,data});
    }).catch(()=>{if (!controller.signal.aborted) setDetailsResult({key:detailsKey});});
    return ()=>controller.abort();
  },[hr,open,detailsUrl,detailsKey,detailsRefresh]);

  if (!allowed) return null;

  const reloadSummary = ()=>setSummaryRefresh(v=>v+1);
  const reloadDetails = ()=>{setDetailsRefresh(v=>v+1); setSummaryRefresh(v=>v+1);};
  const summaryLoading = summaryResult?.key !== summaryKey;
  const data = summaryResult?.data;
  const label = project && project!=="全部" ? project : "授权项目";
  const detailsOpen = hr && open;
  const detailsReady = detailsResult?.key === detailsKey;
  const detailsData = detailsReady ? detailsResult?.data : undefined;

  if (compact) {
    return <>
      {summaryLoading && !data ? (
        <span role="status" className="surface-subtle inline-flex min-h-6 items-center rounded-full border px-2 py-0.5 text-[11px] text-secondary">
          核对中…
        </span>
      ) : !data ? (
        <span role="alert" className="surface-danger-soft inline-flex min-h-6 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold">
          档案核对失败
          <button type="button" className="underline cursor-pointer" onClick={reloadSummary}>重试</button>
        </span>
      ) : (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span className="surface-subtle inline-flex min-h-6 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold text-secondary tabular-nums">
            <span className="text-(--page-text)">{data.current} 份</span>
            <InfoTip
              label="档案统计说明"
              align="left"
              content={
                <p>
                  按项目（{label}）统计，不随批次与日期筛选变化。待入职 {data.pending} 份中，{data.verified} 份已核对，{data.review} 份待核实。入职人数按实际到岗记录计算。
                </p>
              }
            />
          </span>
          {hr && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="btn-secondary inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold cursor-pointer"
            >
              <UsersRound className="size-3" aria-hidden="true" />
              人员核对
            </button>
          )}
        </span>
      )}
      {detailsOpen && (detailsData ? (
        <Review data={detailsData} close={()=>setOpen(false)} reload={reloadDetails}/>
      ) : (
        <ModalPortal open onClose={()=>setOpen(false)} maxWidth="max-w-3xl">
          <div className="min-h-[160px] flex flex-col items-center justify-center gap-3 text-sm text-secondary">
            {!detailsReady ? (
              <p role="status">正在加载人员核对…</p>
            ) : (
              <div className="surface-danger-soft rounded-xl p-4 text-xs text-center space-y-2" role="alert">
                <p>人员核对信息暂时不可用。</p>
                <div className="flex items-center justify-center gap-3">
                  <button type="button" className="underline font-semibold cursor-pointer" onClick={reloadDetails}>重试</button>
                  <button type="button" className="underline cursor-pointer" onClick={()=>setOpen(false)}>关闭</button>
                </div>
              </div>
            )}
          </div>
        </ModalPortal>
      ))}
    </>;
  }

  return <>
    {summaryLoading && !data ? (
      <BentoCard className="min-h-[88px] flex items-center text-sm text-secondary" as="section" ariaLabel="档案统计说明">
        <p role="status">正在核对档案…</p>
      </BentoCard>
    ) : !data ? (
      <div className="min-h-[88px] surface-danger-soft rounded-xl p-4 text-xs flex items-center justify-between gap-2" role="alert">
        <span>档案核对信息暂时不可用。</span>
        <button type="button" className="underline font-semibold cursor-pointer" onClick={reloadSummary}>重试</button>
      </div>
    ) : (
      <BentoCard className={`min-h-[88px] space-y-2 text-sm text-secondary transition-opacity ${summaryLoading ? "opacity-75" : ""}`} as="section" ariaLabel="档案统计说明">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span><strong className="text-(--page-text)">{label} · 当前 {data.current} 份档案</strong></span>
          {hr && <button type="button" className="btn-secondary px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer" onClick={()=>setOpen(true)}>
            <UsersRound size={15}/>人员核对</button>}
        </div>
        <p className="text-xs leading-5">按项目统计，不随批次和日期等筛选变化。待入职的 {data.pending} 份中，{data.verified} 份通过入职前核对，{data.review} 份待核实。入职人数另按实际到岗记录计算。</p>
      </BentoCard>
    )}
    {detailsOpen && (detailsData ? (
      <Review data={detailsData} close={()=>setOpen(false)} reload={reloadDetails}/>
    ) : (
      <ModalPortal open onClose={()=>setOpen(false)} maxWidth="max-w-3xl">
        <div className="min-h-[160px] flex flex-col items-center justify-center gap-3 text-sm text-secondary">
          {!detailsReady ? (
            <p role="status">正在加载人员核对…</p>
          ) : (
            <div className="surface-danger-soft rounded-xl p-4 text-xs text-center space-y-2" role="alert">
              <p>人员核对信息暂时不可用。</p>
              <div className="flex items-center justify-center gap-3">
                <button type="button" className="underline font-semibold cursor-pointer" onClick={reloadDetails}>重试</button>
                <button type="button" className="underline cursor-pointer" onClick={()=>setOpen(false)}>关闭</button>
              </div>
            </div>
          )}
        </div>
      </ModalPortal>
    ))}
  </>;
}
