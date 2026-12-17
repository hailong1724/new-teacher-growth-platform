"use client";

import { useState } from "react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";

type Preview = {
  target: { id: string; name: string; candidateCode: string; project: string };
  locked: boolean;
  unlockVersion?: string;
};

export function UnlockReview({ accountId, teacherId }: { accountId: string; teacherId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<Preview | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const check = async () => {
    if (busy) return;
    setOpen(true);
    setInfo(null);
    setError("");
    setReason("");
    setDone(false);
    setBusy(true);
    try {
      const res = await fetch("/api/probation?accountId=" + encodeURIComponent(accountId),
        { cache: "no-store", signal: AbortSignal.timeout(15000) });
      const data = await res.json();
      if (!res.ok) return setError(data.error || "暂时无法读取，请稍后重试。");
      if (data.target?.id !== teacherId) return setError("绑定档案已变化，请刷新账号列表后重试。");
      setInfo(data);
    } catch {
      setError("暂时无法核对，请稍后重试。");
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (busy || !info?.locked || !info.unlockVersion || !reason.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/probation", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "admin_unlock", accountId, teacherId, reason, unlockVersion: info.unlockVersion }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error || "未能重新开放审批，请核对后重试。");
      setDone(true);
    } catch {
      setError("还没收到处理结果，请重新核对这张转正单。");
    } finally {
      setBusy(false);
    }
  };

  return <>
    <button type="button" onClick={check} className="btn-secondary !px-2.5 !py-1">核对转正单</button>
    <ModalPortal open={open} onClose={() => !busy && setOpen(false)} maxWidth="max-w-sm">
      <div className="space-y-4 text-sm whitespace-normal">
        <h2 className="font-extrabold">核对转正单</h2>
        {error && <p role="alert" className="surface-danger-soft border rounded-xl p-3">{error}</p>}
        {busy && !info && <p role="status">正在核对…</p>}
        {info && <p className="wrap-anywhere">{info.target.name} · {info.target.project} · {info.target.candidateCode}</p>}
        {done ? <p role="status">审批已重新开放，等待主管处理。</p> :
          info?.locked ? <>
            <p>此单已锁定。重新开放后将交回主管审批，已进入独立阶段的老师会恢复到项目试用期。</p>
            <label className="block">重新开放的原因（必填）
              <textarea value={reason} onChange={e => setReason(e.target.value)} disabled={busy}
                className="input-refined mt-1 w-full px-3 py-2" />
            </label>
          </> : info && <p>该账号没有已锁定的转正单。</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} className="btn-secondary" onClick={() => setOpen(false)}>关闭</button>
          {!done && info?.locked && <button type="button" disabled={!reason.trim() || busy} onClick={submit}
            className="btn-primary-glow rounded-xl px-4 py-2">{busy ? "处理中…" : "确认重新开放"}</button>}
        </div>
      </div>
    </ModalPortal>
  </>;
}
