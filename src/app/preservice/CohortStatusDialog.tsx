"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthContext";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import type { CohortImpact } from "@/lib/cohort-lifecycle";

type Target = { id:string; name:string; status:string };
type Props = {
  target: Target | null;
  onDismiss: () => void;
  onInspect: (id:string, tab:"inbox"|"enrollment") => void;
  onSaved: (name:string, status:"进行中"|"已结营") => void;
};

export function CohortStatusDialog({target,onDismiss,onInspect,onSaved}:Props) {
  const {can} = useAuth();
  const [impact,setImpact] = useState<CohortImpact>();
  const [retry,setRetry] = useState(0);
  const [reason,setReason] = useState("");
  const [error,setError] = useState("");
  const [saving,setSaving] = useState(false);
  const busy = useRef(false);
  const closing = target?.status === "进行中";
  const nextStatus = closing ? "已结营" : "进行中";
  useEffect(() => {
    setImpact(undefined);
    setError("");
    if (!target) { setReason(""); return; }
    let active = true;
    const read = async () => {
      try {
        const res = await fetch("/api/cohorts?impact=" + encodeURIComponent(target.id), {
          cache:"no-store", signal:AbortSignal.timeout(15000),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "暂时无法核对本期情况，请重试。");
        const view = data.impact as CohortImpact | undefined;
        if (!view || view.id !== target.id || view.status !== target.status || view.name !== target.name ||
            !["进行中","已结营"].includes(view.status) || !view.version ||
            ![view.inTraining,view.undecided,view.pendingReflections,view.pendingLeaves].every(Number.isSafeInteger)) {
          throw new Error("期次资料已变化，请关闭窗口并刷新页面后重试。");
        }
        if (active) setImpact(view);
      } catch (err) {
        if (active) setError(err instanceof Error && err.name === "Error" ? err.message : "暂时无法核对本期情况，请重试。");
      }
    };
    void read();
    return () => { active = false; };
  },[target,retry]);

  const ready = target && impact && impact.id === target.id && impact.status === target.status;
  const dismiss = () => { if (!busy.current) onDismiss(); };
  const save = async () => {
    if (!target || !ready || !reason.trim() || busy.current) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/cohorts",{
        method:"PATCH", headers:{"Content-Type":"application/json"}, signal:AbortSignal.timeout(20000),
        body:JSON.stringify({
          id:impact.id, expectedStatus:impact.status, status:nextStatus, reason:reason.trim(),
          version:impact.version, confirmed:true,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.cohort?.id !== impact.id || data.cohort?.status !== nextStatus) {
        setImpact(undefined);
        setError(data.error || "结果未确认，请刷新后核对期次状态。");
        return;
      }
      onSaved(impact.name,nextStatus);
    } catch {
      setImpact(undefined);
      setError("没有收到保存结果，请刷新核对期次状态，不要重复提交。");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  return (
    <ModalPortal open={Boolean(target)} onClose={dismiss}>
      <div className="space-y-4 text-sm leading-6 wrap-anywhere">
        <h2 className="text-lg font-bold">{closing ? "确认结营归档？" : "确认重开期次？"}</h2>
        <p><strong>{target?.name}</strong>{ready && <span className="ml-2 text-xs text-secondary">{impact.startDate} 至 {impact.endDate}</span>}</p>
        {!ready && !error && <p role="status">正在核对本期名单和未办事项…</p>}
        {error && <div role="alert" className="surface-danger-soft rounded-xl p-3 text-xs">
          {error}
          <button type="button" className="btn-secondary ml-2" onClick={() => setRetry(i => i+1)}>重新核对</button>
        </div>}
        {ready && (
          <>
            <div className="rounded-xl surface-brand-soft p-3 space-y-2">
              <div>档案仍标在训 <strong>{impact.inTraining}</strong> 人，其中师训侧尚无终试结论 <strong>{impact.undecided}</strong> 人。</div>
              <div>待点评心得 <strong>{impact.pendingReflections}</strong> 份 · 待审请假 <strong>{impact.pendingLeaves}</strong> 份</div>
              <p className="text-secondary text-xs leading-5">未出结论不代表已达参试条件。只统计已关联本期报名的心得与请假，请另行核对分班、调期和终试安排。</p>
              <div className="flex flex-wrap gap-2 text-xs">
                {closing && <button type="button" className="btn-secondary" disabled={saving}
                  onClick={() => onInspect(impact.id,"enrollment")}>回到学员分班</button>}
                <button type="button" className="btn-secondary" disabled={saving}
                  onClick={() => onInspect(impact.id,"inbox")}>查看本期心得与请假</button>
                {can("draw_final_exam") && !saving && <Link className="btn-secondary" prefetch={false}
                  href={{pathname:"/final-exam",query:{cohortId:impact.id,project:"全部"}}}>查看本期终试</Link>}
              </div>
            </div>
            <div className="space-y-1 text-xs leading-5 text-secondary">
              <p>{closing
                ? "结营后停止新入营、调入和终试抽签。本期不再出现在培训师的个人待点评中。请先安排好未办事项。"
                : "重开后可以重新入营和调入。仍有效的培训师分工可能重新显示，请到学员分班和终试核对；不会自动恢复已撤销的分工或重置抽签。"}</p>
              <p>既有心得、请假仍可由有权限的同事在「心得与请假」选中本期后处理。往期补录按原权限办理，录用审批继续，不改变学员结论。</p>
            </div>
            <label className="block font-semibold">操作原因 <span className="text-xs text-secondary font-normal">仅内部可见，新师不可见</span>
              <textarea aria-label="操作原因" maxLength={200} rows={2} required disabled={saving}
                placeholder={closing ? "写明结营原因，未办事项由谁接手" : "写明为什么需要重开这期"}
                className="input-refined mt-1 w-full p-2 text-sm font-normal" value={reason}
                onChange={e => setReason(e.target.value)} />
            </label>
          </>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={saving} onClick={dismiss}>取消</button>
          <button type="button" className="btn-primary-glow px-4 py-2 rounded-xl disabled:opacity-50"
            disabled={!ready || !reason.trim() || saving} onClick={save}>
            {saving ? "保存中…" : closing ? "确认结营" : "确认重开"}
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}

