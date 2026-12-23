"use client";

import { useState } from "react";

// Each alert owns its draft so resolving a different item cannot send this note.
export function MentorAlertResolution({ id, onSaved, onRefresh }: {
  id: string;
  onSaved: () => void;
  onRefresh: () => void;
}) {
  const [note,setNote] = useState("");
  const [saving,setSaving] = useState(false);
  const [failure,setFailure] = useState("");
  const [stale,setStale] = useState(false);
  const [saved,setSaved] = useState(false);

  const resolve = async () => {
    if (saving || saved || stale) return;
    setSaving(true);
    setFailure("");
    try {
      const response = await fetch("/api/mentorship", {
        method:"PATCH", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"resolve_alert", id, alertActionNote:note.trim()}),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setFailure(data.error || "暂时无法完成跟进，请稍后再试。");
        setStale(response.status === 409);
        return;
      }
      setSaved(true);
      onSaved();
    } catch {
      setFailure("暂时无法确认是否保存成功，说明已保留。请先核对这条记录。");
    } finally {
      setSaving(false);
    }
  };

  if (saved) return <p role="status" className="text-sm text-secondary">这条协助已完成。</p>;
  return <div className="surface-subtle space-y-2 rounded-xl border p-3">
    <label className="block text-xs text-secondary" htmlFor={"support-note-"+id}>
      跟进说明（选填） · 仅内部可见，新师不可见
    </label>
    <div className="flex flex-wrap items-center gap-2">
      <input id={"support-note-"+id} value={note} disabled={saving} readOnly={stale}
        onChange={e=>setNote(e.target.value)} placeholder="可以写下已提供的帮助"
        className="input-refined min-w-0 flex-1 basis-48 px-3 py-2 text-base sm:text-sm"/>
      {stale ? <button type="button" className="btn-secondary" onClick={onRefresh}>刷新记录</button> :
        <button type="button" onClick={resolve} disabled={saving}
          className="btn-primary-glow min-h-10 rounded-lg px-3 py-2 text-xs font-semibold">
          {saving ? "正在保存…" : "确认完成跟进"}
        </button>}
    </div>
    {failure && <p role="alert" className="surface-danger-soft rounded-lg border p-2 text-sm">{failure}</p>}
  </div>;
}
