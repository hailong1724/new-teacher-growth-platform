"use client";

import { useEffect, useState } from "react";
import { ModalPortal } from "./ui/MotionPrimitives";
import type { GateGroup, GateRequest, GateSummary } from "@/lib/final-decision-owner";

const endpoint = "/api/final-exam/decision-owner";

export function useDecisionGroups(userId: string | undefined, cohortId: string, revision: number) {
  const key = JSON.stringify([userId,cohortId,revision]);
  const [state,setState] = useState<{key: string; data?: GateSummary; error?: string}>();
  useEffect(() => {
    if (!userId || !cohortId) return;
    const controller = new AbortController();
    fetch(endpoint + "?cohortId=" + encodeURIComponent(cohortId),{cache:"no-store",signal:controller.signal})
      .then(async res => {
        const data = await res.json();
        if (!res.ok || !Array.isArray(data.groups)) throw new Error();
        if (!controller.signal.aborted) setState({key,data});
      }).catch(() => {
        if (!controller.signal.aborted) setState({key,error:"未能核对本期初判安排。"});
      });
    return () => controller.abort();
  },[key,userId,cohortId]);
  return state?.key === key ? state : undefined;
}

const titles = { enable:"启用指定初判", assign:"调整初判安排", disable:"恢复原初判方式" };
type Props = { group: GateGroup; cohort: string; onSaved: (note: string) => void };

export function DecisionGroup({group,cohort,onSaved}: Props) {
  const {rows,enabled,cohortId,project,round,policyRevision} = group;
  const [draft,setDraft] = useState<Record<string,string>>({});
  const [reason,setReason] = useState("");
  const [action,setAction] = useState<GateRequest["action"] | null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const changes = rows.flatMap(row => {
    const ownerId = draft[row.teacherId];
    if (!row.enrollmentId || !ownerId || ownerId === row.ownerId) return [];
    const option = row.options.find(o => o.id === ownerId);
    return option ? [{row,option}] : [];
  });
  const missing = rows.filter(r => !r.ownerId).length;
  const canSubmit = reason.trim() && changes.length > 0 &&
    (enabled || (group.canEnable && rows.length === changes.length));
  const show = (value: GateRequest["action"]) => {setError(""); setAction(value);};
  const heading = project + " · 第 " + round + " 轮";
  const common = rows[0]?.options.filter(o => rows.every(r => r.options.some(option => option.id === o.id))) ?? [];

  async function save() {
    if (!action || busy || !reason.trim() || (action !== "disable" && !canSubmit)) return;
    const request: GateRequest = {
      action, cohortId, project, round, policyRevision, reason,
      items:action === "disable" ? [] : changes.map(({row,option}) => ({
        teacherId:row.teacherId,enrollmentId:row.enrollmentId!,observedAt:row.observedAt,
        revision:row.revision,ownerId:option.id,
      })),
    };
    setBusy(true);
    setError("");
    try {
      const result = await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...request,confirmed:true})});
      const data = await result.json();
      if (!result.ok || !data.ok) {
        setError(data.error || "未能保存，请刷新后核对本轮名单。");
        return;
      }
      setAction(null);
      onSaved(heading + "：" + titles[action] + "，已保存。");
    } catch {
      setError("没收到保存结果，请先刷新核对本轮安排。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="min-w-0 rounded-xl border surface-subtle p-3 text-xs">
      <summary className="cursor-pointer font-semibold break-words">
        {heading} · {enabled ? (missing ? missing + " 人待安排" : "已指定初判") : "沿用原初判方式"} · {rows.length} 人
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-secondary leading-relaxed">
          {enabled ? "指定后只有当事培训师能办理初判。改派立即生效，原经办记录保留。" :
            "只影响本期、本项目、本轮。请先为名单上的每个人选好初判培训师，包括还未取得终试资格的学员。"}
          这不会授予评分或录用权限。
        </p>
        {!enabled && !group.canEnable && <p className="surface-warm-soft p-2 rounded-lg">
          暂不能启用。请核对批次是否进行中、所有报名及培训师的负责项目和初判权限。兼岗且跨多个项目的培训师需要先核对各岗位的项目。
        </p>}
        {common.length > 0 && rows.length > 1 && (
          <label className="block">
            批量选择（可逐人调整）
            <select className="input-refined w-full min-w-0 mt-1 px-2 py-2" value="" onChange={e => {
              const value = e.target.value;
              if (value) setDraft(Object.fromEntries(rows.map(r => [r.teacherId,value])));
            }}>
              <option value="">整组选择同一人</option>
              {common.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        )}
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {rows.map(r => (
            <label key={r.teacherId} className="grid min-w-0 gap-1 sm:grid-cols-2 items-center">
              <span className="break-words">{r.teacherName}{enabled && " · 原安排：" + (r.ownerName || "待安排")}</span>
              {!r.enrollmentId ? <span>报名待核对</span> : !r.options.length ?
                <span>本项目暂无可选培训师</span> :
                <select aria-label={r.teacherName + "的初判培训师"} className="input-refined w-full min-w-0 px-2 py-2"
                  value={draft[r.teacherId] ?? r.ownerId ?? ""}
                  onChange={e => setDraft({...draft,[r.teacherId]:e.target.value})}>
                  <option value="">{r.ownerId ? "保持原安排" : "请选择培训师"}</option>
                  {r.options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>}
            </label>
          ))}
        </div>
        <label className="block">安排或调整原因（必填）
          <input maxLength={300} value={reason} onChange={e => setReason(e.target.value)}
            className="input-refined w-full min-w-0 mt-1 px-2 py-2" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary-glow px-3 py-2 rounded-xl disabled:opacity-50"
            disabled={!canSubmit || busy} onClick={() => show(enabled ? "assign" : "enable")}>
            核对{enabled ? "调整" : "安排"}（{changes.length} 人）
          </button>
          {enabled && <button type="button" className="btn-secondary px-3 py-2 rounded-xl disabled:opacity-50"
            disabled={busy || !reason.trim()} onClick={() => show("disable")}>恢复原初判方式</button>}
        </div>
      </div>
      <ModalPortal open={!!action} onClose={() => {if (!busy) setAction(null);}}>
        {action && <div className="space-y-3 text-sm">
          <h2 className="font-bold text-base">{titles[action]}？</h2>
          <p className="break-words">{cohort} · {heading}</p>
          {action === "disable" ? <p>恢复后，本组所有原本有权的人员都能初判。历史记录保留，本次未保存的人员调整不生效。</p> :
            <div className="max-h-60 overflow-y-auto space-y-1">
              {changes.map(({row,option}) => <p key={row.teacherId} className="break-words">
                {row.teacherName}：{row.ownerName ? row.ownerName + " → " : ""}{option.name}
              </p>)}
            </div>}
          <p className="text-secondary break-all">原因：{reason}</p>
          <p className="text-xs text-secondary">仅内部可见，新师不可见。已进入后续审批的记录不受影响。</p>
          {error && <p role="alert" className="surface-danger-soft p-3 rounded-xl">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary px-3 py-2 rounded-xl" disabled={busy}
              onClick={() => setAction(null)}>返回核对</button>
            <button type="button" className="btn-primary-glow px-3 py-2 rounded-xl" disabled={busy}
              onClick={save}>{busy ? "保存中…" : "确认" + titles[action]}</button>
          </div>
        </div>}
      </ModalPortal>
    </details>
  );
}
