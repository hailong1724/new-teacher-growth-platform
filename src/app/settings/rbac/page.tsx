"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Lock, RotateCcw, Shield } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { BentoCard, StatusBadge } from "@/components/ui/Primitives";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import { PROJECTS, ROLES, RoleKey } from "@/lib/domain";
import { PermissionKey, PermissionMeta, isPermissionLocked } from "@/lib/rbac";

type RolePermissions = Partial<Record<RoleKey, PermissionKey[]>>;
type PermissionSnapshot = { rolePermissions: RolePermissions; revision: string };

const permissionText: Partial<Record<PermissionKey, [string, string]>> = {
  manage_rbac: ["角色可见与操作权限", "设置各岗位能查看的资料和能使用的功能。"],
  manage_config: ["业务规则与提醒配置", "设置转正评分、再次培训次数、校区、业务项目选项、抽签分组和群提醒。"],
  manage_users: ["员工与新师账号", "开通或停用账号，分配岗位角色、负责项目和重置密码。"],
  view_audit_logs: ["隐私资料查看与操作记录", "查询测评资料的访问、下载和报表导出情况。"],
  manage_preservice_templates: ["管理职前培养方案", "新增、修改或停用职前考核方案模板。"],
  approve_preservice_exception: ["职前特批、退营与删班", "审批特殊情况，办理退营、恢复未通过的档案、删除空班或结营归档。"],
  decide_final_exam: ["培训师确认终试结果", "结合培训和终试表现，决定通过、再次培训或不通过。"],
  approve_admission_director: ["总监录用审批", "培训师确认通过后，由学部总监审核录用结果。"],
  submit_admission_hr: ["人力核验入职资料", "核对资料后提交校长终审，也可以退回补充资料。"],
  approve_admission_principal: ["校长录用终审", "入职前决定通过、再次培训或不通过。"],
};

export default function SettingsRbacPage() {
  const { user, can, hasRole, refresh } = useAuth();
  const [permissionsCatalog, setPermissionsCatalog] = useState<PermissionMeta[]>([]);
  const [rolePermissions, setRolePermissions] = useState<RolePermissions>({});
  const [savedPermissions, setSavedPermissions] = useState<RolePermissions>({});
  const [revision, setRevision] = useState("");
  const [mustReview, setMustReview] = useState(false);
  const [latest, setLatest] = useState<PermissionSnapshot | null>(null);
  const [readingLatest, setReadingLatest] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [loadingRbac, setLoadingRbac] = useState(true);
  const [savingRbac, setSavingRbac] = useState(false);
  const [rbacMsg, setRbacMsg] = useState("");
  const [rbacErr, setRbacErr] = useState("");

  const [userCount, setUserCount] = useState<number>(0);
  const [projectCount, setProjectCount] = useState<number>(PROJECTS.length);
  const [auditCount, setAuditCount] = useState<number>(0);

  const canManageRbac = can("manage_rbac");

  const loadRbac = useCallback(() => {
    if (!canManageRbac) return;
    setLoadingRbac(true);
    fetch("/api/rbac", { cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => {
        if (!d.permissionsCatalog || !d.rolePermissions || typeof d.revision !== "string") throw new Error();
        setPermissionsCatalog(d.permissionsCatalog);
        setRolePermissions(d.rolePermissions);
        setSavedPermissions(d.rolePermissions);
        setRevision(d.revision);
      })
      .catch(() => setRbacErr("暂时无法加载权限，请刷新页面重试。"))
      .finally(() => setLoadingRbac(false));
  }, [canManageRbac]);

  const loadGovernanceSummary = useCallback(() => {
    if (!hasRole("sys_admin")) return;
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.users)) setUserCount(d.users.length);
      });
    fetch("/api/config")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.config?.projects)) {
          setProjectCount(d.config.projects.length);
        }
        if (Array.isArray(d.auditLogs)) {
          setAuditCount(d.auditLogs.length);
        }
      });
  }, [hasRole]);

  useEffect(() => {
    loadRbac();
  }, [loadRbac]);

  useEffect(() => {
    loadGovernanceSummary();
  }, [loadGovernanceSummary]);

  if (user && !canManageRbac) {
    return (
      <SettingsNoAccess />
    );
  }

  const handleTogglePerm = (role: RoleKey, perm: PermissionKey) => {
    if (!canManageRbac || savingRbac || mustReview) return;
    if (isPermissionLocked(role, perm) !== null) return;
    setRbacMsg("");
    setRbacErr("");
    setRolePermissions((prev) => {
      const current = prev[role] || [];
      const exists = current.includes(perm);
      const next = exists ? current.filter((k) => k !== perm) : [...current, perm];
      return { ...prev, [role]: next };
    });
  };

  const readLatestPermissions = async () => {
    if (!canManageRbac || readingLatest) return;
    setReadingLatest(true);
    setRbacErr("");
    try {
      const res = await fetch("/api/rbac", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.rolePermissions || typeof data.revision !== "string") throw new Error();
      setLatest({ rolePermissions: data.rolePermissions, revision: data.revision });
    } catch {
      setRbacErr("暂时无法读取最新权限，您的草稿仍保留。");
    } finally {
      setReadingLatest(false);
    }
  };

  const savePermissions = async (reset: boolean) => {
    if (savingRbac || !canManageRbac || !revision || mustReview) return;
    setSavingRbac(true);
    setShowReset(false);
    setRbacMsg("");
    setRbacErr("");
    try {
      const res = await fetch("/api/rbac", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reset ? { reset: true, revision } : { rolePermissions, revision }),
      });
      const data = await res.json();
      if (res.status === 409) {
        setMustReview(true);
        setLatest(null);
        setRbacErr(reset ? "恢复默认权限未执行。请核对最新权限，再决定是否恢复。" :
          "权限刚刚被更新。本次没有保存，您的草稿仍保留。");
        return;
      }
      if (!res.ok || !data.rolePermissions || typeof data.revision !== "string") {
        setRbacErr(reset ? "恢复默认权限失败，请重试。" : "保存权限失败，请重试。");
        return;
      }
      setRolePermissions(data.rolePermissions);
      setSavedPermissions(data.rolePermissions);
      setRevision(data.revision);
      setRbacMsg(reset ? "已恢复所有角色的默认权限。" : "已保存权限，新的设置已生效。");
      await refresh();
      loadGovernanceSummary();
    } catch {
      setMustReview(true);
      setLatest(null);
      setRbacErr("暂时无法确认保存结果。请读取最新权限，您的草稿仍保留。");
    } finally {
      setSavingRbac(false);
    }
  };

  const roleList = Object.values(ROLES);
  const pendingCount = roleList.reduce((count, { key }) => count + permissionsCatalog.filter(perm =>
    Boolean(rolePermissions[key]?.includes(perm.key)) !== Boolean(savedPermissions[key]?.includes(perm.key))
  ).length, 0);
  const permissions = permissionsCatalog.map(perm => {
    const copy = permissionText[perm.key];
    return copy ? { ...perm, label: copy[0], description: copy[1] } : perm;
  });

  const has = (matrix: RolePermissions, role: RoleKey, permission: PermissionKey) =>
    Boolean(matrix[role]?.includes(permission));
  const comparison = latest ? roleList.flatMap(role => permissions.flatMap(permission => {
    const before = has(savedPermissions, role.key, permission.key);
    const draft = has(rolePermissions, role.key, permission.key);
    const current = has(latest.rolePermissions, role.key, permission.key);
    return before === draft && before === current ? [] : [{
      role: role.label, permission: permission.label, key: role.key+":"+permission.key, before, draft, current,
    }];
  })) : [];
  const adoptLatestWithDraft = () => {
    if (!latest) return;
    const merged: RolePermissions = { ...latest.rolePermissions };
    for (const { key: role } of roleList) {
      const next = new Set(merged[role] ?? []);
      for (const { key: permission } of permissions) {
        if (isPermissionLocked(role, permission) !== null) continue;
        const before = has(savedPermissions, role, permission);
        const draft = has(rolePermissions, role, permission);
        if (before !== draft) {
          if (draft) next.add(permission);
          else next.delete(permission);
        }
      }
      merged[role] = [...next];
    }
    setRolePermissions(merged);
    setSavedPermissions(latest.rolePermissions);
    setRevision(latest.revision);
    setLatest(null);
    setMustReview(false);
    setRbacErr("");
    setRbacMsg("已载入最新权限并保留你的改动，尚未保存。请核对后再保存。");
  };

  return (
    <PageWrapper className="space-y-6 text-(--page-text)">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            角色可见与操作权限
          </h1>
          <p className="text-sm text-secondary mt-1">
            勾选各岗位可以查看的资料和使用的功能，保存后生效。
          </p>
        </div>
        {user && (
          <span className="text-xs px-3 py-1 rounded-full surface-subtle text-secondary font-semibold border border-(--border-subtle)">
            当前身份：{user.name}（{ROLES[user.role]?.label || user.role}）
          </span>
        )}
      </div>

      {hasRole("sys_admin") && (
        <div className="flex flex-wrap gap-2">
          <Link href="/settings/users"><StatusBadge label={`员工账号 ${userCount} 个`} /></Link>
          <StatusBadge tone="neutral" label={`岗位角色 ${roleList.length} 类`} />
          <Link href="/settings/rules"><StatusBadge label={`业务项目 ${projectCount} 项`} /></Link>
          <Link href="/settings/rules"><StatusBadge tone="neutral" label={`近期修改 ${auditCount} 条`} /></Link>
        </div>
      )}

      <BentoCard className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold text-(--page-text) flex items-center gap-2">
            <Shield className="w-5 h-5 text-brand" />
            可查看与操作的范围
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingRbac || loadingRbac || !revision || mustReview}
              onClick={() => setShowReset(true)}
              className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" /> 恢复默认权限
            </button>
            <button
              type="button"
              disabled={savingRbac || loadingRbac || !revision || mustReview || !pendingCount}
              onClick={() => savePermissions(false)}
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {savingRbac ? "保存中..." : "保存权限"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1 text-xs text-secondary">
            <Lock className="size-3 shrink-0" />系统保护项（防止误关核心管理权限或误开隐私范围）
          </p>
          <span role="status">
            {pendingCount > 0 && <StatusBadge tone="warm" label={`有 ${pendingCount} 项权限修改未保存`} />}
          </span>
        </div>
        {rbacErr && (
          <div role="alert" className="p-2.5 rounded-xl surface-danger-soft border text-xs font-semibold">
            {rbacErr}
          </div>
        )}
        {mustReview && (
          <section aria-labelledby="rbac-review-title" className="surface-warm-soft space-y-3 rounded-xl border p-4 text-sm">
            <h3 id="rbac-review-title" className="font-bold">先核对最新权限</h3>
            <p className="text-secondary">读取最新权限不会提交草稿，也不会恢复默认设置。</p>
            <button type="button" disabled={readingLatest} onClick={readLatestPermissions}
              className="btn-secondary text-xs font-semibold disabled:opacity-50">
              {readingLatest ? "正在读取…" : "读取最新权限"}
            </button>
            {latest && (
              <>
                <div className="max-h-64 space-y-2 overflow-y-auto">
                  {comparison.length === 0 ? <p className="text-secondary">权限选项没有变化，但仍需采用此版本后才能操作。</p> :
                    comparison.map(row => (
                      <div key={row.key} className="rounded-lg border surface-subtle p-2">
                        <div className="font-semibold">{row.role} · {row.permission}</div>
                        <div className="flex flex-wrap gap-x-3 text-xs text-secondary">
                          <span>原版本：{row.before ? "开启" : "关闭"}</span>
                          <span>我的草稿：{row.draft ? "开启" : "关闭"}</span>
                          <span>当前版本：{row.current ? "开启" : "关闭"}</span>
                        </div>
                      </div>
                    ))}
                </div>
                <button type="button" disabled={readingLatest} onClick={adoptLatestWithDraft}
                  className="btn-secondary text-xs font-semibold disabled:opacity-50">
                  采用最新权限，保留我的改动
                </button>
              </>
            )}
          </section>
        )}
        {rbacMsg && (
          <div className="p-2.5 rounded-xl surface-growth-soft border text-xs font-semibold">
            {rbacMsg}
          </div>
        )}

        {loadingRbac ? (
          <div className="py-10 text-center text-xs text-secondary">
            正在加载权限…
          </div>
        ) : (
          <div className="overflow-x-auto border border-(--border-subtle) rounded-2xl">
            <table className="w-full text-left text-xs border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-(--border-subtle) surface-subtle text-secondary font-bold">
                  <th className="sticky left-0 surface-subtle py-3 px-4 min-w-44 sm:min-w-64">功能与数据权限</th>
                  {roleList.map((r) => (
                    <th key={r.key} className="py-3 px-2.5 text-center whitespace-nowrap">
                      <StatusBadge label={r.shortLabel} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {permissions.map((perm) => (
                  <tr key={perm.key} className="hover:bg-(--surface-hover)">
                    <td className="sticky left-0 bg-(--surface-card) py-2.5 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] px-1.5 py-0.5 rounded surface-subtle text-secondary font-semibold shrink-0">
                          {perm.category === "系统治理" ? "系统设置" : perm.category}
                        </span>
                        <span className="font-bold text-(--page-text)">{perm.label}</span>
                      </div>
                      <div className="text-[11px] text-secondary mt-0.5">{perm.description}</div>
                    </td>
                    {roleList.map((r) => {
                      const locked = isPermissionLocked(r.key, perm.key);
                      const checked = Boolean(rolePermissions[r.key]?.includes(perm.key));
                      const disabled = locked !== null;
                      return (
                        <td key={r.key} className="py-2.5 px-2.5 text-center">
                          <label
                            title={
                              locked === "on"
                                ? "系统保护项，管理员需保留此权限"
                                : locked === "off"
                                  ? "系统保护项，此岗位不能开启该权限"
                                  : `${r.label} - ${perm.label}`
                            }
                            className={`inline-flex items-center justify-center gap-1 ${
                              disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              aria-label={`${r.label} · ${perm.label}`}
                              disabled={disabled || savingRbac || mustReview}
                              onChange={() => handleTogglePerm(r.key, perm.key)}
                              className="w-4 h-4 rounded border-(--border-subtle) text-brand focus:ring-(--brand-color)"
                            />
                            {locked !== null && (
                              <Lock className="w-3 h-3 text-muted shrink-0" />
                            )}
                          </label>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </BentoCard>
      <ModalPortal open={showReset} onClose={() => setShowReset(false)} maxWidth="max-w-md">
        <div role="alertdialog" aria-modal="true" aria-labelledby="reset-title" className="space-y-4">
          <h2 id="reset-title" className="text-lg font-bold">确认恢复默认权限吗？</h2>
          <p className="text-sm leading-relaxed text-secondary">
            所有角色都会立即恢复默认权限。已保存的自定义权限和本页尚未保存的修改都会被覆盖。
          </p>
          <div className="flex justify-end gap-2 text-sm">
            <button type="button" autoFocus className="btn-secondary" onClick={() => setShowReset(false)}>取消</button>
            <button type="button" className="btn-primary-glow rounded-xl px-4 py-2" disabled={savingRbac}
              onClick={() => savePermissions(true)}>确认恢复</button>
          </div>
        </div>
      </ModalPortal>
    </PageWrapper>
  );
}
