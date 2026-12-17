"use client";

import { useState } from "react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { splitRoles, type RoleProjects } from "@/lib/role-projects";

type View = RoleProjects & {
  id:string; name:string; username:string; roles:(keyof RoleProjects)[]; projects:string[]; version:string;
  configured:boolean; mentorLinked:boolean; needsRepair:boolean;
};
const labels = {trainer:"培训师",mentor:"带教导师"};

export function RoleProjectsEditor({userId}:{userId:string}) {
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [view,setView] = useState<View | null>(null);
  const [draft,setDraft] = useState<RoleProjects>({trainer:[],mentor:[]});
  const [confirming,setConfirming] = useState(false);
  const [error,setError] = useState("");
  const [saved,setSaved] = useState(false);
  async function load(save = false) {
    if (busy || (save && (!view || !confirming))) return;
    setOpen(true); setBusy(true); setError(""); setSaved(false);
    if (!save) {setView(null); setConfirming(false);}
    try {
      const path = "/api/users/role-projects";
      const res = save
        ? await fetch(path,{method:"PATCH",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({id:userId,version:view?.version,confirmed:true,...draft})})
        : await fetch(path + "?id=" + encodeURIComponent(userId),{cache:"no-store"});
      const data = await res.json();
      if (!res.ok || data.id !== userId) throw new Error(data.error || "未能读取人员资料。");
      setView(data); setDraft({trainer:data.trainer,mentor:data.mentor});
      setSaved(save); setConfirming(false);
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError || err instanceof SyntaxError)
        ? err.message : "暂时联系不上系统，请重新读取并核对是否已保存。");
    } finally { setBusy(false); }
  }
  const close = () => { if (!busy) setOpen(false); };
  return <>
    <button type="button" className="btn-secondary !px-2.5 !py-1 font-semibold" onClick={() => load()}>岗位项目</button>
    <ModalPortal open={open} onClose={close} maxWidth="max-w-lg">
      <div className="p-5 space-y-4 text-sm text-(--page-text) max-h-[85dvh] overflow-y-auto wrap-anywhere">
        <div>
          <h2 className="text-lg font-bold">{confirming ? "确认调整岗位项目" : "岗位项目"}</h2>
          <p className="mt-1 text-secondary">分别勾选员工负责培训和带教的项目，未勾选的项目不能以该岗位办理工作。</p>
        </div>
        {error && <div role="alert" className="surface-danger-soft p-3 rounded-xl">{error}</div>}
        {saved && <p role="status">已保存，员工下次打开工作台即可看到调整后的范围。</p>}
        {busy && <p role="status">{view ? "正在保存…" : "正在读取…"}</p>}
        {view && <>
          <div className="font-semibold">{view.name}（{view.username}）</div>
          {!view.configured && <p className="text-secondary">此前两个岗位共用项目范围。首次保存后，新增项目也需在这里单独勾选。</p>}
          {view.needsRepair && <p role="alert" className="surface-danger-soft p-3 rounded-xl">旧安排无法识别，目前暂停这两个岗位的项目操作。请重新核对。</p>}
          {!view.projects.length && <p className="text-secondary">此员工尚无可选项目。请先在“编辑”中设置员工项目。</p>}
          {splitRoles.filter(role => view.roles.includes(role)).map(role => {
            const unavailable = role === "mentor" && !view.mentorLinked;
            return <fieldset key={role} className="space-y-2" disabled={busy || unavailable}>
              <legend className="font-bold">{labels[role]}</legend>
              {unavailable && <p className="text-secondary">请先在“编辑”中绑定导师档案，再安排带教项目。</p>}
              {confirming
                ? <p>{view.configured ? view[role].join("、") || "无" : "原共用范围"} → {draft[role].join("、") || "不安排项目"}</p>
                : <div className="grid gap-2 sm:grid-cols-2">{view.projects.map(p =>
                  <label key={p} className="inline-flex gap-2 items-center">
                    <input type="checkbox" checked={draft[role].includes(p)} onChange={e => {
                      const next = e.target.checked ? [...draft[role],p] : draft[role].filter(v => v !== p);
                      setDraft({...draft,[role]:next});setSaved(false);
                    }}/> {p}
                  </label>)}</div>}
            </fieldset>;
          })}
          {confirming && <p className="text-secondary">移出项目后，该岗位不能再办理该项目的工作。受影响的培训师安排和终试初判需重新指定，已有记录保留。其他岗位不变。</p>}
        </>}
        <div className="flex justify-end gap-2 flex-wrap">
          <button type="button" className="btn-secondary" disabled={busy} onClick={close}>关闭</button>
          {error && <button type="button" disabled={busy} className="btn-secondary" onClick={() => load()}>重新读取</button>}
          {view && !error && (confirming ? <>
            <button type="button" disabled={busy} className="btn-secondary" onClick={() => setConfirming(false)}>返回修改</button>
            <button type="button" disabled={busy} className="btn-primary-glow px-3 py-2 rounded-xl" onClick={() => load(true)}>确认保存</button>
          </> : <button type="button" disabled={busy || saved || (!view.configured && !view.projects.length)}
              className="btn-primary-glow px-3 py-2 rounded-xl" onClick={() => setConfirming(true)}>核对调整</button>)}
        </div>
      </div>
    </ModalPortal>
  </>;
}
