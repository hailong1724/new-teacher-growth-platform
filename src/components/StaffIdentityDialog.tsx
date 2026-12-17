"use client";

import { useEffect, useState } from "react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { StatusBadge } from "@/components/ui/Primitives";

type Status = {
  mode: "off" | "incomplete" | "prepare" | "verified";
  bound: boolean;
  eligible: boolean;
  revision: number;
  history: { event: string; actorName: string; revision: number; createdAt: string }[];
};
const modes = {
  off: "正式公司身份登录尚未接入，原登录方式不变。",
  incomplete: "公司身份配置待核对，仍可用账号密码登录。",
  prepare: "当前只核对绑定，仍请用原账号密码登录。",
  verified: "已开启公司身份核验，账号密码仍可使用。",
};
const labels: Record<string, string> = {
  password_changed: "本人修改登录密码", password_reset: "管理员重置登录密码",
  account_disabled: "停用账号，原登录已失效",
  bound: "绑定公司身份", removed: "解除绑定", account_changed: "账号变更，已解除", account_deleted: "账号移除，已解除",
};

export function StaffIdentityDialog({ account, onClose }: {
  account: { id: string; name: string; username: string };
  onClose: () => void;
}) {
  const path = "/api/users/identity?userId=" + encodeURIComponent(account.id);
  const [status, setStatus] = useState<Status | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [message, setMessage] = useState("");
  const reload = () => {
    setConfirming(false);
    setStatus(null);
    setError("");
    setFile(null);
    setRefresh(n => n + 1);
  };
  useEffect(() => {
    let current = true;
    fetch(path, { cache: "no-store" }).then(async r => {
      const data = await r.json();
      if (!current) return;
      if (!r.ok) setError(data.error || "暂时无法查看公司身份。");
      else setStatus(data);
    }).catch(() => { if (current) setError("未能读取公司身份，请重试。"); });
    return () => { current = false; };
  }, [path, refresh]);
  async function save() {
    if (!status || busy || !confirming || (!status.bound && !file)) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const res = await fetch(path, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: status.bound ? "remove" : "bind", revision: status.revision,
          proof: status.bound ? undefined : (await file!.text()).trim(), confirmed: true }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "未能更新，请重新核对。");
      else {
        setMessage(status.bound ? "已解除公司身份绑定。" : "已绑定公司身份。");
        reload();
      }
    } catch {
      setError("未收到处理结果，请重新查看绑定状态。");
    } finally {
      setFile(null);
      setConfirming(false);
      setBusy(false);
    }
  }
  const close = () => { if (!busy) onClose(); };
  const editable = status && (status.bound || (status.eligible && ["prepare", "verified"].includes(status.mode)));
  const action = status?.bound ? "解除绑定" : "绑定公司身份";
  return (
    <ModalPortal open onClose={close} maxWidth="max-w-md">
      <div className="space-y-4 text-sm wrap-anywhere">
        <h2 className="text-lg font-bold">公司身份 · {account.name}（{account.username}）</h2>
        {message && <p role="status" className="surface-growth-soft rounded-xl p-3">{message}</p>}
        {error && <p role="alert" className="surface-danger-soft rounded-xl border p-3">{error}{" "}
          <button type="button" className="underline" onClick={reload}>重新查看</button></p>}
        {!status && !error && <p role="status">正在核对公司身份…</p>}
        {status && <>
          <div className="space-y-2">
            <StatusBadge label={status.bound ? "已绑定" : "未绑定"} tone="neutral" />
            <p>{modes[status.mode]}</p>
            {!status.eligible && <p className="text-secondary">请先核对在岗状态、员工岗位与唯一工号，不能使用新师激活码绑定。</p>}
          </div>
          {confirming ? <p className="surface-warm-soft rounded-xl p-3" role="alert">
            {status.bound ? "确认解除这位员工的公司身份？此绑定将不能再用于登录，原密码和岗位不变。" :
              "确认已核对本人、账号和公司凭证？仅绑定身份，不新增账号或更改岗位。"}
          </p> : <>
            {editable && !status.bound && <label className="block space-y-2">
              <span className="block font-semibold">选择公司提供的绑定凭证文件</span>
              <input type="file" className="input-refined block w-full p-2"
                onChange={e => {
                  const chosen = e.target.files?.[0];
                  const bad = chosen && (!chosen.size || chosen.size > 8192);
                  setError(bad ? "请选择公司提供的有效凭证文件。" : "");
                  setFile(bad ? null : chosen ?? null);
                }} />
            </label>}
            {status.history.length > 0 && <div className="space-y-1 text-xs text-secondary">
              <p className="font-semibold">最近变更</p>
              {status.history.map(item => <p key={item.revision}>
                {new Date(item.createdAt).toLocaleString("zh-CN")} · {item.actorName} · {labels[item.event] ?? "身份变更"}
              </p>)}
            </div>}
          </>}
        </>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={confirming ? () => { setConfirming(false); setFile(null); } : close}>{confirming ? "返回" : "关闭"}</button>
          {editable && <button type="button" className="btn-primary-glow rounded-xl px-4 py-2 disabled:opacity-50"
            disabled={busy || (!status.bound && !file)} onClick={confirming ? save : () => setConfirming(true)}>
            {busy ? "正在处理…" : confirming ? "确认" + action : action}
          </button>}
        </div>
      </div>
    </ModalPortal>
  );
}
