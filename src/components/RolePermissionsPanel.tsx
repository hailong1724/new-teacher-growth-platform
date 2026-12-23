"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Lock, RotateCcw, Shield, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { BentoCard, StatusBadge } from "@/components/ui/Primitives";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { ROLES, RoleKey } from "@/lib/domain";
import { PermissionKey, PermissionMeta, isPermissionLocked } from "@/lib/rbac";

type RolePermissions = Partial<Record<RoleKey, PermissionKey[]>>;
type PermissionSnapshot = { rolePermissions: RolePermissions; revision: string };

const ROLE_GROUPS: Array<{ title: string; roles: RoleKey[] }> = [
  {
    title: "治理与统筹管理",
    roles: ["principal", "director", "teaching_center_mgr", "sys_admin"],
  },
  {
    title: "招聘与师训组",
    roles: ["hr_lead", "hr_specialist", "training_lead", "training_specialist", "trainer"],
  },
  {
    title: "项目与带教团队",
    roles: ["project_manager", "project_supervisor", "mentor_supervisor", "mentor", "new_teacher"],
  },
];

const ROLE_DESC: Record<RoleKey, string> = {
  sys_admin: "负责账号、权限规则与历史资料后台维护，不介入业务审批。",
  principal: "负责最终录用把关，以及查看全局分析总览与人才规律。",
  director: "统筹素养智学部全流程、查看敏感测评、审批录用及特批处理。",
  teaching_center_mgr: "统筹师训与导师体系、跨期教学质量监控与转正复核。",
  project_manager: "管理所辖项目的带教与转正复核、月度数据导入与终试评审。",
  project_supervisor: "负责所辖项目新师跟进、导师配对观察、月度数据与转正审批。",
  hr_lead: "负责招聘建档、测评与入职核验提交，以及离职归档管理。",
  hr_specialist: "协助候选人建档、补录测评与原件上传，以及查看招聘分析。",
  training_lead: "统筹职前开营建班、考勤评价、终试抽签与岗前训练营安排。",
  training_specialist: "协助职前建班、日常打分点评、终试抽签与训练营落地。",
  trainer: "负责本组职前授课反馈、终试打分与培训师阶段结论确认。",
  mentor_supervisor: "统筹带教导师库、导师新师配对，以及跟进导师协同支持。",
  mentor: "记录所带新师的磨课与督课日志、查看成长轨迹与提交转正初评。",
  new_teacher: "仅查看本人成长看板、带教鼓励与提交适应期反馈，隔离所有内部记录。",
};

const CATEGORY_ORDER: PermissionMeta["category"][] = [
  "数据与分析",
  "职前与录用审批",
  "入职与带教转正",
  "系统治理",
];

const CATEGORY_DISPLAY: Record<PermissionMeta["category"], string> = {
  数据与分析: "数据查看与导出",
  职前与录用审批: "招聘建档、培训与录用",
  入职与带教转正: "入职、带教与转正评估",
  系统治理: "系统设置与账号权限",
};

export type RolePermissionsPanelProps = {
  roleMemberCounts?: Partial<Record<RoleKey, number>>;
  onSelectRoleMembers?: (role: RoleKey) => void;
  onSaved?: () => void;
  onDirtyChange?: (dirtyCount: number) => void;
};

export function RolePermissionsPanel({
  roleMemberCounts,
  onSelectRoleMembers,
  onSaved,
  onDirtyChange,
}: RolePermissionsPanelProps) {
  const { can, refresh } = useAuth();
  const canManageRbac = can("manage_rbac");

  const [selectedRole, setSelectedRole] = useState<RoleKey>("project_supervisor");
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

  const loadRbac = useCallback(() => {
    if (!canManageRbac) return;
    setLoadingRbac(true);
    fetch("/api/rbac", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((d) => {
        if (!d.permissionsCatalog || !d.rolePermissions || typeof d.revision !== "string") {
          throw new Error();
        }
        setPermissionsCatalog(d.permissionsCatalog);
        setRolePermissions(d.rolePermissions);
        setSavedPermissions(d.rolePermissions);
        setRevision(d.revision);
      })
      .catch(() => setRbacErr("暂时无法加载权限设置，请刷新页面重试。"))
      .finally(() => setLoadingRbac(false));
  }, [canManageRbac]);

  useEffect(() => {
    loadRbac();
  }, [loadRbac]);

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
        setRbacErr(
          reset
            ? "恢复默认权限未执行，请先核对最新权限再操作。"
            : "权限刚刚被其他管理员更新，您的改动仍保留在草稿中。"
        );
        return;
      }
      if (!res.ok || !data.rolePermissions || typeof data.revision !== "string") {
        setRbacErr(reset ? "恢复默认权限失败，请重试。" : "保存权限失败，请重试。");
        return;
      }
      setRolePermissions(data.rolePermissions);
      setSavedPermissions(data.rolePermissions);
      setRevision(data.revision);
      setRbacMsg(reset ? "已恢复全部角色的默认权限。" : "已保存权限设置，新的权限已即时生效。");
      await refresh();
      onSaved?.();
    } catch {
      setMustReview(true);
      setLatest(null);
      setRbacErr("未确认保存结果，请先读取最新权限核对，您的草稿仍保留。");
    } finally {
      setSavingRbac(false);
    }
  };

  const roleList = Object.values(ROLES);
  const rolePending = (roleKey: RoleKey) =>
    permissionsCatalog.filter(
      (perm) =>
        Boolean(rolePermissions[roleKey]?.includes(perm.key)) !==
        Boolean(savedPermissions[roleKey]?.includes(perm.key))
    ).length;

  const totalPendingCount = roleList.reduce((sum, { key }) => sum + rolePending(key), 0);

  useEffect(() => {
    onDirtyChange?.(totalPendingCount);
  }, [totalPendingCount, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(0);
    };
  }, [onDirtyChange]);

  const has = (matrix: RolePermissions, role: RoleKey, permission: PermissionKey) =>
    Boolean(matrix[role]?.includes(permission));

  const comparison = latest
    ? roleList.flatMap((role) =>
        permissionsCatalog.flatMap((permission) => {
          const before = has(savedPermissions, role.key, permission.key);
          const draft = has(rolePermissions, role.key, permission.key);
          const current = has(latest.rolePermissions, role.key, permission.key);
          return before === draft && before === current
            ? []
            : [
                {
                  role: role.label,
                  permission: permission.label,
                  key: `${role.key}:${permission.key}`,
                  before,
                  draft,
                  current,
                },
              ];
        })
      )
    : [];

  const adoptLatestWithDraft = () => {
    if (!latest) return;
    const merged: RolePermissions = { ...latest.rolePermissions };
    for (const { key: role } of roleList) {
      const next = new Set(merged[role] ?? []);
      for (const { key: permission } of permissionsCatalog) {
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
    setRbacMsg("已合并最新权限并保留您的草稿，请核对后点击保存。");
  };

  const selectedMeta = ROLES[selectedRole];
  const selectedEnabledCount = rolePermissions[selectedRole]?.length ?? 0;
  const memberCount = roleMemberCounts?.[selectedRole];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--border-subtle) bg-(--surface-card) px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-secondary">
          <Shield className="size-4 shrink-0 text-brand" />
          <span>点选左侧任一岗位角色，即可单独查看或调整该岗位能看、能做的范围。</span>
          <span role="status">
            {totalPendingCount > 0 && (
              <StatusBadge tone="warm" label={`共 ${totalPendingCount} 项未保存`} />
            )}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savingRbac || loadingRbac || !revision || mustReview}
            onClick={() => setShowReset(true)}
            className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
          >
            <RotateCcw className="size-3.5" /> 恢复默认权限
          </button>
          <button
            type="button"
            disabled={savingRbac || loadingRbac || !revision || mustReview || !totalPendingCount}
            onClick={() => savePermissions(false)}
            className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <CheckCircle2 className="size-4" />
            {savingRbac ? "保存中..." : "保存权限"}
          </button>
        </div>
      </div>

      {rbacErr && (
        <div role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
          {rbacErr}
        </div>
      )}

      {mustReview && (
        <section
          aria-labelledby="rbac-review-title"
          className="surface-warm-soft space-y-3 rounded-xl border p-4 text-sm"
        >
          <h3 id="rbac-review-title" className="font-bold">
            请先核对最新权限
          </h3>
          <p className="text-secondary">
            读取最新权限不会清空您本页未保存的草稿，核对后再决定保存即可。
          </p>
          <button
            type="button"
            disabled={readingLatest}
            onClick={readLatestPermissions}
            className="btn-secondary text-xs font-semibold disabled:opacity-50"
          >
            {readingLatest ? "正在读取…" : "读取最新权限"}
          </button>
          {latest && (
            <>
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {comparison.length === 0 ? (
                  <p className="text-secondary">权限项未发现差异，点击下方采用最新版本即可继续。</p>
                ) : (
                  comparison.map((row) => (
                    <div key={row.key} className="surface-subtle rounded-lg border p-2 text-xs">
                      <div className="font-semibold">
                        {row.role} · {row.permission}
                      </div>
                      <div className="flex flex-wrap gap-x-3 text-secondary">
                        <span>原版本：{row.before ? "开启" : "关闭"}</span>
                        <span>我的草稿：{row.draft ? "开启" : "关闭"}</span>
                        <span>当前最新：{row.current ? "开启" : "关闭"}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <button
                type="button"
                disabled={readingLatest}
                onClick={adoptLatestWithDraft}
                className="btn-secondary text-xs font-semibold disabled:opacity-50"
              >
                采用最新权限并保留我的改动
              </button>
            </>
          )}
        </section>
      )}

      {rbacMsg && (
        <div className="surface-growth-soft rounded-xl border p-3 text-xs font-semibold">
          {rbacMsg}
        </div>
      )}

      {loadingRbac ? (
        <BentoCard className="py-12 text-center text-xs text-secondary">
          正在加载岗位角色权限…
        </BentoCard>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
          {/* 左侧：14 个岗位角色分组选择器 */}
          <aside
            aria-label="岗位角色列表"
            className="h-fit space-y-4 rounded-2xl border border-(--border-subtle) bg-(--surface-card) p-3.5"
          >
            {ROLE_GROUPS.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="px-2 text-[11px] font-bold tracking-wide text-muted">
                  {group.title}
                </div>
                <div className="space-y-0.5">
                  {group.roles.map((roleKey) => {
                    const meta = ROLES[roleKey];
                    const active = selectedRole === roleKey;
                    const enabledCount = rolePermissions[roleKey]?.length ?? 0;
                    const changed = rolePending(roleKey);
                    const members = roleMemberCounts?.[roleKey];
                    return (
                      <button
                        key={roleKey}
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => setSelectedRole(roleKey)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                          active
                            ? "border border-(--brand-soft-border) bg-(--brand-soft) font-bold text-brand"
                            : "border border-transparent text-(--page-text) hover:bg-(--surface-subtle)"
                        }`}
                      >
                        <span className="min-w-0 truncate">
                          {meta.label}
                          {typeof members === "number" && (
                            <span className="ml-1 text-[11px] font-normal text-muted tabular-nums">
                              ({members})
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {changed > 0 && (
                            <span
                              title={`有 ${changed} 项未保存`}
                              className="inline-block size-2 rounded-full bg-(--warm-color)"
                            />
                          )}
                          <span className="text-[11px] font-semibold tabular-nums text-secondary">
                            {enabledCount}/{permissionsCatalog.length}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </aside>

          {/* 右侧：当前选中角色的分卡片权限开关 */}
          <BentoCard className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-extrabold tracking-tight text-(--page-text)">
                    {selectedMeta.label}
                  </h2>
                  <StatusBadge
                    tone="brand"
                    label={`已开通 ${selectedEnabledCount} / ${permissionsCatalog.length} 项`}
                  />
                  {rolePending(selectedRole) > 0 && (
                    <StatusBadge tone="warm" label={`待保存 ${rolePending(selectedRole)} 项`} />
                  )}
                </div>
                <p className="text-xs leading-relaxed text-secondary">
                  {ROLE_DESC[selectedRole]}
                </p>
              </div>
              {onSelectRoleMembers && (
                <button
                  type="button"
                  onClick={() => onSelectRoleMembers(selectedRole)}
                  className="btn-secondary shrink-0 text-xs font-semibold"
                >
                  <Users className="size-3.5" />
                  查看该岗位成员{typeof memberCount === "number" ? ` (${memberCount})` : ""}
                </button>
              )}
            </div>

            <div className="space-y-5">
              {CATEGORY_ORDER.map((category) => {
                const items = permissionsCatalog.filter((p) => p.category === category);
                if (!items.length) return null;
                const enabledInCat = items.filter((p) =>
                  Boolean(rolePermissions[selectedRole]?.includes(p.key))
                ).length;

                return (
                  <section key={category} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-secondary">
                        {CATEGORY_DISPLAY[category]}
                      </h3>
                      <span className="text-[11px] tabular-nums text-muted">
                        已开 {enabledInCat} / {items.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {items.map((perm) => {
                        const locked = isPermissionLocked(selectedRole, perm.key);
                        const checked = Boolean(rolePermissions[selectedRole]?.includes(perm.key));
                        const disabled = locked !== null || savingRbac || mustReview;
                        return (
                          <button
                            key={perm.key}
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            aria-label={`${selectedMeta.label} · ${perm.label}`}
                            disabled={disabled}
                            onClick={() => handleTogglePerm(selectedRole, perm.key)}
                            className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                              checked
                                ? "border-(--brand-soft-border) bg-(--surface-card)"
                                : "border-(--border-subtle) bg-(--surface-card)"
                            } ${
                              disabled
                                ? "cursor-not-allowed opacity-75"
                                : "cursor-pointer hover:border-(--brand-color)"
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-(--page-text)">
                                  {perm.label}
                                </span>
                                {locked === "on" && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full border border-(--brand-soft-border) bg-(--brand-soft) px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                                    <Lock className="size-2.5" />
                                    默认保留
                                  </span>
                                )}
                                {locked === "off" && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full border border-(--border-subtle) bg-(--surface-subtle) px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                                    <Lock className="size-2.5" />
                                    隔离锁定
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] leading-4 text-secondary">
                                {perm.description}
                              </p>
                            </div>
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                                checked ? "bg-(--brand-color)" : "bg-(--border-strong)"
                              }`}
                            >
                              <span
                                className={`inline-block size-4 rounded-full bg-(--surface-card) shadow-xs transition-transform ${
                                  checked ? "translate-x-4" : "translate-x-0"
                                }`}
                              />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </BentoCard>
        </div>
      )}

      <ModalPortal open={showReset} onClose={() => setShowReset(false)} maxWidth="max-w-md">
        <div role="alertdialog" aria-modal="true" aria-labelledby="reset-title" className="space-y-4">
          <h2 id="reset-title" className="text-lg font-bold">
            确认恢复默认权限吗？
          </h2>
          <p className="text-sm leading-relaxed text-secondary">
            所有角色都会立即恢复系统默认权限。已保存的自定义调整和当前未保存的草稿都会被覆盖。
          </p>
          <div className="flex justify-end gap-2 text-sm">
            <button
              type="button"
              autoFocus
              className="btn-secondary"
              onClick={() => setShowReset(false)}
            >
              取消
            </button>
            <button
              type="button"
              className="btn-primary-glow rounded-xl px-4 py-2"
              disabled={savingRbac}
              onClick={() => savePermissions(true)}
            >
              确认恢复
            </button>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}
