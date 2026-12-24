"use client";
import { useEffect, useState, useRef } from "react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";

type Preview = {name:string;version:string;removed:string[];retained:string[];legacy:string[];blocked:boolean;pending:number};
export function RemoveBatchDialog({id,onClose,onDone}:{
  id:string; onClose:()=>void; onDone:(message:string)=>void;
}) {
  const [preview,setPreview]=useState<Preview>();
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [mode,setMode]=useState<"archive"|"delete">("archive");
  const [includeOld,setIncludeOld]=useState(false);
  const [typed,setTyped]=useState("");
  const permanent=mode==="delete";
  const disabled=!preview || !!preview.pending || !!error || saving ||
    (permanent && (preview.blocked || typed!==preview.name));
  const busy=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/cohorts?removal="+encodeURIComponent(id),{cache:"no-store",signal:controller.signal})
      .then(async res=>{
        const result=await res.json();
        if (!res.ok) setError(result.error || "无法核对批次");
        else setPreview(result);
      }).catch(()=>{if(!controller.signal.aborted) setError("无法加载批次，请重试。");});
    return ()=>controller.abort();
  },[id]);
  async function confirmRemoval() {
    if (!preview || disabled || busy.current) return;
    busy.current=true;
    setSaving(true);
    try {
      const res=await fetch("/api/cohorts?id="+encodeURIComponent(id),{
        method:"DELETE",headers:{"x-batch-removal":preview.version,"x-batch-mode":mode,"x-confirm-imported":permanent && includeOld ? "yes":"no"},
      });
      const data=await res.json();
      if (!res.ok) return setError(data.error || "操作失败，请重新核对。");
      onDone("「"+preview.name+"」已"+(data.archive?"归档":"删除")+"，删除档案 "+data.deleted+" 份，保留 "+data.kept+" 份。");
    } catch {setError("结果未确认，请刷新后核对。");}
    finally {busy.current=false;setSaving(false);}
  }
  return <ModalPortal open onClose={()=>{if(!busy.current) onClose()}} maxWidth="max-w-lg">
    <h2 className="text-lg font-bold">移除批次</h2>
    {!preview && !error && <p role="status">正在核对关联档案…</p>}
    {preview && <fieldset disabled={saving} className="mt-3 space-y-3 text-sm">
      <legend className="mb-2 font-bold wrap-anywhere">{preview.name}</legend>
      <div className="grid grid-cols-2 gap-2">
        {(["archive","delete"] as const).map(value=>
          <label key={value} className={"flex items-center gap-2 rounded-xl border p-3 font-semibold cursor-pointer "+
            (mode!==value?"border-(--border-subtle)":value==="archive"?"surface-brand-soft":"surface-danger-soft")}>
            <input type="radio" name="batchMode" checked={mode===value}
              onChange={()=>{setMode(value);setTyped("");setIncludeOld(false);}}/>
            {value==="archive"?"归档":"彻底删除"}
          </label>)}
      </div>
      {!permanent ? <p>保留批次、全部 {preview.removed.length+preview.retained.length+preview.legacy.length} 人的档案及培训记录，可在「已归档」查看。</p>
      : preview.blocked ? <p role="alert" className="surface-warm-soft rounded-lg p-3">已有成绩、培训记录或关联业务，无法彻底删除。可选择归档。</p>
      : <>
        <p>删除批次及本期报名，不归档。删除后可用原名称重建。</p>
        {!!preview.legacy.length && <div className="surface-warm-soft rounded-lg p-3">
          <details open><summary className="cursor-pointer font-bold">来源待确认 · {preview.legacy.length} 人</summary>
            <ul className="my-2 max-h-32 overflow-auto">{preview.legacy.map((n,i)=><li key={i}>{n}</li>)}</ul>
          </details>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={includeOld}
            onChange={e=>{setIncludeOld(e.target.checked);setTyped("");}}/>
            我确认以上人员均为本次误建，同步删除其档案和未激活账号</label>
        </div>}
        {!!preview.removed.length && <details open><summary>同步删除本期新建档案及账号 · {preview.removed.length} 人</summary>
          <ul className="max-h-28 overflow-auto">{preview.removed.map((n,i)=><li key={i}>{n}</li>)}</ul></details>}
        {!!preview.retained.length && <details><summary>保留档案 · {preview.retained.length} 人</summary>
          <ul className="max-h-28 overflow-auto">{preview.retained.map((n,i)=><li key={i}>{n}</li>)}</ul></details>}
        <p className="font-semibold text-(--danger-text)">删除 {preview.removed.length+(includeOld?preview.legacy.length:0)} 份档案，保留 {preview.retained.length+(includeOld?0:preview.legacy.length)} 份并退回待入营。删除后无法恢复。</p>
        <input aria-label="确认批次名称" placeholder="输入完整批次名称确认删除" autoComplete="off"
          className="input-refined h-10 w-full px-3" value={typed} onChange={e=>setTyped(e.target.value)}/>
      </>}
      {preview.pending>0 && <p className="surface-warm-soft p-2">请先处理 {preview.pending} 项待办。</p>}
    </fieldset>}
    {error && <p role="alert" className="surface-danger-soft p-2">{error}</p>}
    <div className="mt-4 flex justify-end gap-2 text-sm">
      <button className="btn-secondary" disabled={saving} onClick={onClose}>取消</button>
      <button className={"rounded-lg border px-3 py-2 font-bold disabled:opacity-50 "+(permanent?"surface-danger-soft":"btn-primary-glow")}
        disabled={disabled} onClick={confirmRemoval}>
        {saving?"处理中…":permanent?"确认删除":"确认归档"}
      </button>
    </div>
  </ModalPortal>;
}
