"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Lock, RotateCcw, Shield } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { PROJECTS, ROLES, RoleKey } from "@/lib/domain";
import { PermissionKey, PermissionMeta, isPermissionLocked } from "@/lib/rbac";

export default function SettingsRbacPage() {
  const { user, can, hasRole, refresh } = useAuth();
  const [permissionsCatalog, setPermissionsCatalog] = useState<PermissionMeta[]>([]);
  const [rolePermissions, setRolePermissions] = useState<
    Partial<Record<RoleKey, PermissionKey[]>>
  >({});
  const [loadingRbac, setLoadingRbac] = useState(true);
  const [savingRbac, setSavingRbac] = useState(false);
  const [rbacMsg, setRbacMsg] = useState("");
  const [rbacErr, setRbacErr] = useState("");

  // 系统管理员治理概览统计
  const [userCount, setUserCount] = useState<number>(0);
  const [projectCount, setProjectCount] = useState<number>(PROJECTS.length);
  const [auditCount, setAuditCount] = useState<number>(0);

  const canManageRbac = can("manage_rbac");

  const loadRbac = useCallback(() => {
    if (!canManageRbac) return;
    setLoadingRbac(true);
    fetch("/api/rbac")
      .then((r) => r.json())
      .then((d) => {
        if (d.permissionsCatalog) setPermissionsCatalog(d.permissionsCatalog);
        if (d.rolePermissions) setRolePermissions(d.rolePermissions);
      })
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
      <SettingsNoAccess title="当前角色无权访问角色与权限管理（请联系系统管理员处理或授权）" />
    );
  }

  const handleTogglePerm = (role: RoleKey, perm: PermissionKey) => {
    if (!canManageRbac) return;
    if (isPermissionLocked(role, perm) !== null) return;
    setRolePermissions((prev) => {
      const current = prev[role] || [];
      const exists = current.includes(perm);
      const next = exists ? current.filter((k) => k !== perm) : [...current, perm];
      return { ...prev, [role]: next };
    });
  };

  const handleSaveRbac = async () => {
    setSavingRbac(true);
    setRbacMsg("");
    setRbacErr("");
    const res = await fetch("/api/rbac", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rolePermissions }),
    });
    const data = await res.json();
    setSavingRbac(false);
    if (!res.ok) {
      setRbacErr(data.error || "保存权限矩阵失败");
      return;
    }
    if (data.rolePermissions) setRolePermissions(data.rolePermissions);
    setRbacMsg("角色与权限矩阵已保存，全站菜单与接口权限即时生效");
    await refresh();
    loadGovernanceSummary();
  };

  const handleResetRbac = async () => {
    setSavingRbac(true);
    setRbacMsg("");
    setRbacErr("");
    const res = await fetch("/api/rbac", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reset: true }),
    });
    const data = await res.json();
    setSavingRbac(false);
    if (!res.ok) {
      setRbacErr(data.error || "恢复默认权限失败");
      return;
    }
    if (data.rolePermissions) setRolePermissions(data.rolePermissions);
    setRbacMsg("已恢复为系统默认权限矩阵");
    await refresh();
    loadGovernanceSummary();
  };

  const roleList = Object.values(ROLES);

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            角色与权限管理
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            集中配置 {roleList.length} 类角色的功能菜单、敏感数据可见范围与操作权限；带锁标识受隐私或防锁定红线保护。
          </p>
        </div>
        {user && (
          <span className="text-xs px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
            当前身份：{user.name}（{ROLES[user.role]?.label || user.role}）
          </span>
        )}
      </div>

      {/* 系统管理员治理概览 KPI */}
      {hasRole("sys_admin") && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            href="/settings/users"
            className="card-surface p-4 hover:border-indigo-300 transition-colors"
          >
            <div className="text-xs font-semibold text-slate-500">员工账号总数</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {userCount} 个
            </div>
          </Link>
          <div className="card-surface p-4">
            <div className="text-xs font-semibold text-slate-500">系统角色数</div>
            <div className="text-2xl font-extrabold text-indigo-700 mt-1">
              {roleList.length} 类
            </div>
          </div>
          <Link
            href="/settings/rules"
            className="card-surface p-4 hover:border-teal-300 transition-colors"
          >
            <div className="text-xs font-semibold text-slate-500">业务项目字典</div>
            <div className="text-2xl font-extrabold text-teal-700 mt-1">
              {projectCount} 项
            </div>
          </Link>
          <Link
            href="/settings/rules"
            className="card-surface p-4 hover:border-amber-300 transition-colors"
          >
            <div className="text-xs font-semibold text-slate-500">近期配置变更</div>
            <div className="text-2xl font-extrabold text-amber-600 mt-1">
              {auditCount} 条
            </div>
          </Link>
        </div>
      )}

      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
            <Shield className="w-5 h-5 text-indigo-600" />
            角色与权限矩阵（RBAC）
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingRbac || loadingRbac}
              onClick={handleResetRbac}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" /> 恢复默认权限
            </button>
            <button
              type="button"
              disabled={savingRbac || loadingRbac}
              onClick={handleSaveRbac}
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {savingRbac ? "保存中..." : "保存权限矩阵"}
            </button>
          </div>
        </div>

        {rbacErr && (
          <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
            {rbacErr}
          </div>
        )}
        {rbacMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold">
            {rbacMsg}
          </div>
        )}

        {loadingRbac ? (
          <div className="py-10 text-center text-xs text-slate-500">
            正在加载权限配置矩阵...
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                  <th className="py-3 px-4 w-64">功能与数据权限</th>
                  {roleList.map((r) => (
                    <th key={r.key} className="py-3 px-2.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${r.badgeColor}`}
                      >
                        {r.shortLabel}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {permissionsCatalog.map((perm) => (
                  <tr key={perm.key} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold shrink-0">
                          {perm.category}
                        </span>
                        <span className="font-bold text-slate-900">{perm.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{perm.description}</div>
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
                                ? "管理员核心权限锁定（防误锁）"
                                : locked === "off"
                                  ? "系统安全红线锁定"
                                  : `${r.label} - ${perm.label}`
                            }
                            className={`inline-flex items-center justify-center gap-1 ${
                              disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => handleTogglePerm(r.key, perm.key)}
                              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            {locked !== null && (
                              <Lock className="w-3 h-3 text-slate-400 shrink-0" />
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
      </div>
    </PageWrapper>
  );
}
