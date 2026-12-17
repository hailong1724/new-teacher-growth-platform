"use client";

import { useRef, useState } from "react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { BentoCard, SelectField, TactileCheckbox } from "@/components/ui/Primitives";
import { primaryLabel, readTrainers, type PrimaryContact } from "./useTrainerRead";

type Option = { id: string; name: string };
type Member = PrimaryContact & {
  enrollmentId: string;
  teacherId: string;
  teacherName: string;
  candidateCode: string;
  cohortName: string;
  project: string;
  classRole: string;
  revision: number;
  trainerUserId: string | null;
  isMine: boolean;
  options: Option[];
};
export type Roster = { canAssign: boolean; rows: Member[] };
type ItemResult = { enrollmentId: string; status: "changed" | "unchanged" | "rejected"; message: string };
type Preview = { row: Member; kind: "安排" | "改派" | "解除" | "不变" | "跳过"; note?: string };
const groupKey = (r: Member) => JSON.stringify([r.cohortId, r.project, r.classRole]);
const groupName = (r: Member) => [r.cohortName, r.project, r.classRole || "岗位未填"].join(" · ");
const person = (r: Member) => r.teacherName + (r.candidateCode ? " · " + r.candidateCode : "") + " · 第" + r.round + "轮";
const REMOVE = "__remove__";
const sameName = (list: Option[], name: string) => list.filter(o => o.name === name).length > 1;
const optionName = (list: Option[], option: Option) => sameName(list, option.name)
  ? option.name + "（账号尾号 " + option.id.slice(-6) + "）" : option.name;

function checkRow(row: Member, current: Member | undefined, target: Option | null): Preview {
  if (!current || groupKey(row) !== groupKey(current) || row.round !== current.round ||
      row.teacherId !== current.teacherId || row.teacherName !== current.teacherName ||
      row.candidateCode !== current.candidateCode || row.revision !== current.revision ||
      row.trainerUserId !== current.trainerUserId || row.trainerName !== current.trainerName) {
    return { row, kind: "跳过", note: "报名或安排已变化，请刷新核对" };
  }
  if (target && !current.options.some(o => o.id === target.id && o.name === target.name)) {
    return { row, kind: "跳过", note: "这位老师目前不能负责该新师" };
  }
  if ((target?.id ?? null) === row.trainerUserId && (!target || row.trainerName)) return { row, kind: "不变" };
  return { row, kind: !target ? "解除" : row.trainerUserId ? "改派" : "安排" };
}

export function TrainerAssignments({ roster, trainer, reload }: {
  roster: Roster; trainer: boolean; reload: () => void;
}) {
  const { canAssign, rows } = roster;
  const [open, setOpen] = useState(false);
  const groups = new Map(rows.map(r => [groupKey(r), r]));
  const [group, setGroup] = useState("");
  const [mine, setMine] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [selection, setSelection] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Preview[]>();
  const [receipt, setReceipt] = useState<ItemResult[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const pending = rows.filter(r => !r.trainerName).length;
  const visible = rows.filter(r => (!group || groupKey(r) === group) && (!mine || r.isMine));
  const selected = visible.filter(r => checked.includes(r.enrollmentId));
  const options = Array.from(new Map(visible.flatMap(r => r.options).map(o => [o.id, o])).values());
  const target = options.find(o => o.id === selection) ?? null;
  const changing = (preview ?? []).filter(p => p.kind !== "跳过" && p.kind !== "不变");
  const requiresReason = changing.some(p => p.kind !== "安排");
  const currentName = (row: Member) => row.trainerName && row.trainerUserId
    ? optionName(options, { name: row.trainerName, id: row.trainerUserId }) : primaryLabel(row);

  function reset() {
    setChecked([]); setSelection(""); setReason(""); setPreview(undefined); setError(""); setReceipt(undefined);
  }
  function close() {
    if (submitting.current) return;
    setOpen(false);
    if (receipt || error || preview?.some(p => p.kind === "跳过")) reload();
  }
  async function prepare() {
    if (submitting.current || !group || !selected.length || (!target && selection !== REMOVE)) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      const latest = await readTrainers<Roster>("view=roster&cohortId=" + encodeURIComponent(selected[0].cohortId));
      if (!latest.canAssign) { setError("当前不能调整安排，请刷新核对。"); return; }
      const byId = new Map(latest.rows.map(row => [row.enrollmentId, row]));
      setPreview(selected.map(row => checkRow(row, byId.get(row.enrollmentId), target)));
    } catch {
      setError("暂时无法核对最新名单，尚未保存，请重试。");
    } finally {
      submitting.current = false; setBusy(false);
    }
  }
  async function save() {
    if (submitting.current || !changing.length || (requiresReason && !reason.trim())) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/preservice/trainers", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          trainerUserId: target?.id ?? null,
          reason: reason.trim(),
          items: changing.map(({ row: r }) => ({
            enrollmentId: r.enrollmentId, cohortId: r.cohortId, round: r.round, project: r.project,
            classRole: r.classRole, expectedRevision: r.revision,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "未能确认安排，请关闭后核对名单。"); return; }
      if (!Array.isArray(data.results)) throw new Error("missing receipt");
      const results: ItemResult[] = data.results;
      setReceipt(changing.map(({ row }) => results.find(r => r.enrollmentId === row.enrollmentId) ?? {
        enrollmentId: row.enrollmentId, status: "rejected", message: "未收到结果，关闭后请核对",
      }));
    } catch {
      setError("未收到完整保存结果。请关闭窗口，刷新名单后核对，不要重复提交。");
    } finally {
      submitting.current = false; setBusy(false);
    }
  }

  return (
    <BentoCard as="section" ariaLabel="本期培训师" className="min-w-0 space-y-2 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">本期培训师</h2>
        <div className="flex flex-wrap gap-2 text-xs">
          <button type="button" className="btn-secondary" onClick={reload}>刷新名单</button>
          <button type="button" disabled={!rows.length} className="btn-primary-glow rounded-xl px-3 py-2 font-semibold disabled:opacity-50"
            onClick={() => {
              reset(); setGroup(groups.size === 1 ? groupKey(rows[0]) : ""); setMine(false); setOpen(true);
            }}>{canAssign ? "安排培训师" : "查看培训师"}</button>
        </div>
      </div>
      <p className="text-sm">
        当前报名 {rows.length} 人 · 已安排 {rows.length - pending} 人 · 待安排 {pending} 人
        {trainer && <strong className="ml-2 text-brand">我负责 {rows.filter(r => r.isMine).length} 人</strong>}
      </p>
      <p className="text-xs text-secondary">每位新师有一位主要联系人，其他有权限的老师仍可协助点评。{canAssign && "按期次、项目和岗位筛选后，勾选具体新师。"}</p>

      <ModalPortal open={open} onClose={close} maxWidth="max-w-2xl">
        <div className="space-y-3 text-sm wrap-anywhere">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-extrabold">{receipt ? "安排结果" : preview ? "核对本次安排" : "本期培训师"}</h2>
            <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={close}>关闭</button>
          </div>
          {preview ? (
            <>
              <p className="text-secondary text-xs">{groupName(preview[0].row)} · 本组 {visible.length} 人，未选 {visible.length - selected.length} 人不变</p>
              <p className="font-semibold" role="status">
                {receipt
                  ? "已更新 " + receipt.filter(r => r.status === "changed").length + " 人 · 未更新 " +
                    (preview.length - receipt.filter(r => r.status === "changed").length) + " 人"
                  : (target ? "主培训师：" + optionName(options, target) : "解除后将显示「待安排」")}
              </p>
              {!receipt && <p className="text-xs text-secondary">
                {(["安排", "改派", "解除", "不变", "跳过"] as const)
                  .map(k => k + " " + preview.filter(p => p.kind === k).length + " 人").join(" · ")}
              </p>}
              <ul className="max-h-[34dvh] space-y-2 overflow-y-auto rounded-xl border border-(--border-subtle) p-3 text-xs">
                {preview.map(({ row, kind, note }) => {
                  const result = receipt?.find(r => r.enrollmentId === row.enrollmentId);
                  const failed = kind === "跳过" || result?.status === "rejected";
                  return <li key={row.enrollmentId} role={failed ? "alert" : undefined} className={failed ? "surface-danger-soft rounded-lg p-2" : ""}>
                    <strong>{person(row)}</strong>
                    <div>{result ? result.message : kind + " · " + (note || (currentName(row) +
                      (kind !== "不变" ? " → " + (target ? optionName(options, target) : "待安排") : "")))}</div>
                  </li>;
                })}
              </ul>
              {!receipt && (
                <>
                  {requiresReason && <label className="block text-xs text-secondary">
                    调整原因（改派或解除必填，仅内部可见，新师不可见）
                    <textarea className="input-refined mt-1 w-full p-2" aria-label="调整原因" maxLength={200}
                      value={reason} onChange={e => setReason(e.target.value)} disabled={busy} rows={2} />
                  </label>}
                  <p className="text-xs text-secondary">保存后新师可见本期培训师。只调整所选报名，不更改原有点评署名或通知范围。</p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" disabled={busy} onClick={() => { setPreview(undefined); setError(""); }}
                      className="btn-secondary">返回修改</button>
                    <button type="button" disabled={busy || !!error || !changing.length || (requiresReason && !reason.trim())}
                      onClick={save} className="btn-primary-glow rounded-xl px-4 py-2 font-semibold disabled:opacity-50">
                      {busy ? "正在保存…" : "确认保存"}
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <SelectField aria-label="期次、项目与岗位" label="期次、项目与岗位" value={group} disabled={busy}
                className="w-full min-w-0 max-w-full text-xs" wrapperClassName="min-w-0"
                onChange={e => { reset(); setGroup(e.target.value); }}>
                <option value="">{canAssign ? "先选择范围，再勾选新师" : "全部报名"}</option>
                {[...groups].map(([key, row]) => <option key={key} value={key}>{groupName(row)}</option>)}
              </SelectField>
              {trainer && <TactileCheckbox label="只看我负责的新师" checked={mine} disabled={busy}
                onChange={checked => { reset(); setMine(checked); }} />}
              {(!canAssign || group) && <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
                  <span>共 {visible.length} 人 · 待安排 {visible.filter(r => !r.trainerName).length} 人{canAssign && " · 已选 " + selected.length + " 人"}</span>
                  {canAssign && <button type="button" className="btn-secondary text-xs"
                    disabled={busy || (!checked.length && !visible.some(r => !r.trainerUserId))}
                    onClick={() => setChecked(checked.length ? [] : visible.filter(r => !r.trainerUserId).slice(0, 200).map(r => r.enrollmentId))}>
                    {checked.length ? "清空选择" : visible.filter(r => !r.trainerUserId).length > 200
                      ? "勾选前 200 位未安排的新师" : "勾选未安排的新师"}
                  </button>}
                </div>
                {!visible.length ? <p className="text-secondary">当前范围内还没有分配给你的新师，可切回全部报名。</p> : (
                  <ul className="max-h-[35dvh] space-y-1 overflow-y-auto">
                    {visible.map(r => <li key={r.enrollmentId} className="surface-subtle rounded-xl px-3 py-2">
                      {canAssign ? (
                        <TactileCheckbox checked={checked.includes(r.enrollmentId)} className="w-full"
                          disabled={busy || (checked.length >= 200 && !checked.includes(r.enrollmentId))}
                          onChange={on => setChecked(ids => on ? [...ids, r.enrollmentId] : ids.filter(id => id !== r.enrollmentId))}
                          label={<><span className="sr-only">选择新师</span>{person(r)}</>}
                          description={"本期培训师：" + currentName(r)} />
                      ) : (
                        <><strong>{person(r)}</strong><p className="text-secondary text-xs">{groupName(r)} · {currentName(r)}</p></>
                      )}
                    </li>)}
                  </ul>
                )}
                {canAssign && <>
                  <SelectField label="主培训师" aria-label="主培训师" value={selection} className="w-full text-xs"
                    onChange={e => setSelection(e.target.value)} disabled={busy}>
                    <option value="">请选择培训师</option>
                    {options.map(o => <option key={o.id} value={o.id}>{optionName(options, o)}</option>)}
                    {visible.some(r => r.trainerUserId) && <option value={REMOVE}>解除原安排</option>}
                  </SelectField>
                  {!options.length && <p className="text-secondary text-xs">该范围暂时没有可选的培训师，请师训主管核对老师的岗位与项目。</p>}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-secondary text-xs">每次最多 200 人。只调整勾选的报名。</span>
                    <button type="button" className="btn-primary-glow rounded-xl px-4 py-2 font-semibold disabled:opacity-50"
                      disabled={busy || !selected.length || !selection} onClick={prepare}>{busy ? "核对中…" : "预览安排"}</button>
                  </div>
                </>}
              </>}
            </>
          )}
          {error && <div role="alert" className="surface-danger-soft rounded-xl p-3 text-xs">{error}</div>}
        </div>
      </ModalPortal>
    </BentoCard>
  );
}
