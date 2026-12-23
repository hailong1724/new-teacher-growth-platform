"use client";

import { activationDeadline, activationInvitation } from "@/lib/activation-invitation";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Edit3, KeyRound, Plus, Shield, Trash2, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { UnlockReview } from "@/components/UnlockReview";
import { StaffIdentityDialog } from "@/components/StaffIdentityDialog";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { RolePermissionsPanel } from "@/components/RolePermissionsPanel";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import { BentoCard, EmptyState, SegmentedTabs, StatusBadge } from "@/components/ui/Primitives";
import { SearchableOptionPicker } from "@/components/ui/SearchableOptionPicker";
import { displayRoleLabel } from "@/lib/ui-copy";
import { RoleProjectsEditor } from "@/components/RoleProjectsEditor";
import { PROJECTS, ROLES, RoleKey } from "@/lib/domain";
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSIONS,
  computeEffectivePermissions,
  type PermissionKey,
} from "@/lib/rbac";

interface StaffUser {
  id: string;
  username: string;
  name: string;
  role: RoleKey;
  roles: RoleKey[];
  project: string;
  projects: string[];
  employeeCode: string;
  email: string;
  isActive: boolean;
  department: string;
  teacherProfileId: string | null;
  mentorProfileId: string | null;
  createdAt: string;
}

interface TeacherOption {
  id: string;
  name: string;
  project: string;
  candidateCode: string;
  bound: boolean;
}

interface MentorOption {
  id: string;
  name: string;
  project: string;
}

const PAGE_SIZE = 20;

export default function SettingsUsersPage() {
  const { user, can } = useAuth();
  const canManageUsers = can("manage_users");
  const canManageRbac = can("manage_rbac");

  const [activeTab, setActiveTab] = useState<"users" | "rbac">(() =>
    canManageUsers ? "users" : "rbac"
  );
  const [roleFilter, setRoleFilter] = useState<string>("全部");
  const [statusFilter, setStatusFilter] = useState<"全部" | "启用中" | "已停用">("全部");
  const [rbacDirtyCount, setRbacDirtyCount] = useState(0);
  const [pendingLeaveRbac, setPendingLeaveRbac] = useState<{ roleFilter?: string } | null>(null);
  const [page, setPage] = useState(1);
  const [rbacMatrix, setRbacMatrix] = useState<Record<RoleKey, PermissionKey[]>>(
    DEFAULT_ROLE_PERMISSIONS
  );

  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [teacherOptions, setTeacherOptions] = useState<TeacherOption[]>([]);
  const [mentorOptions, setMentorOptions] = useState<MentorOption[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [userMsg, setUserMsg] = useState("");
  const [userErr, setUserErr] = useState("");
  const [loadError, setLoadError] = useState("");

  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    username: "",
    name: "",
    password: "",
    roles: ["mentor"] as RoleKey[],
    projects: [] as string[],
    employeeCode: "",
    email: "",
    department: "",
    teacherProfileId: "",
    mentorProfileId: "",
  });

  const [openingEdit, setOpeningEdit] = useState("");
  const [editTarget, setEditTarget] = useState<StaffUser | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    roles: [] as RoleKey[],
    projects: [] as string[],
    employeeCode: "",
    email: "",
    department: "",
    isActive: true,
    teacherProfileId: "",
    mentorProfileId: "",
  });

  const [resetPwd, setResetPwd] = useState("");
  const [resetTarget, setResetTarget] = useState<StaffUser | null>(null);
  const [keyword, setKeyword] = useState("");
  const [identityTarget, setIdentityTarget] = useState<StaffUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [activation, setActivation] = useState<{ code: string; expiresAt: number } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState("");
  const closeReset = () => {
    if (issuing) return;
    setResetTarget(null);
    setActivation(null);
    setResetPwd("");
    setCopyFeedback("");
    setUserErr("");
  };

  const copyInvitation = async (full: boolean) => {
    if (!resetTarget || !activation) return;
    const welcome = activationInvitation({
      name: resetTarget.name, username: resetTarget.username, ...activation,
    }, window.location.origin);
    try {
      await navigator.clipboard.writeText(full ? welcome : activation.code);
      setCopyFeedback(full ? "已复制完整欢迎语，请私发给本人。" : "已复制激活码。");
    } catch {
      setCopyFeedback("复制失败，请手动选中并复制激活码。");
    }
  };

  const loadUsers = useCallback(() => {
    if (!canManageUsers) return;
    setLoadingUsers(true);
    setLoadError("");
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => {
        if (!Array.isArray(d.users)) throw new Error();
        setStaffUsers(d.users);
        if (d.teacherOptions) setTeacherOptions(d.teacherOptions);
        if (d.mentorOptions) setMentorOptions(d.mentorOptions);
      })
      .catch(() => setLoadError("暂时无法加载账号，请重试。"))
      .finally(() => setLoadingUsers(false));
  }, [canManageUsers]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (!canManageUsers) return;
    fetch("/api/config")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.config?.projects) && d.config.projects.length > 0) {
          setProjects(d.config.projects);
        }
      });
  }, [canManageUsers]);

  useEffect(() => {
    if (!canManageUsers && !canManageRbac) return;
    fetch("/api/rbac", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.rolePermissions) setRbacMatrix(d.rolePermissions);
      })
      .catch(() => {});
  }, [canManageUsers, canManageRbac]);

  useEffect(() => {
    if (canManageUsers && !canManageRbac && activeTab === "rbac") setActiveTab("users");
    if (!canManageUsers && canManageRbac && activeTab === "users") setActiveTab("rbac");
  }, [canManageUsers, canManageRbac, activeTab]);

  useEffect(() => {
    setPage(1);
  }, [keyword, roleFilter, statusFilter]);

  const roleMemberCounts = useMemo(() => {
    const counts: Partial<Record<RoleKey, number>> = {};
    for (const u of staffUsers) {
      const roles = u.roles?.length ? u.roles : [u.role];
      for (const r of roles) {
        counts[r] = (counts[r] ?? 0) + 1;
      }
    }
    return counts;
  }, [staffUsers]);

  const mentorPickerOptions = useMemo(
    () => mentorOptions.map((m) => ({ value: m.id, label: m.name, meta: m.project })),
    [mentorOptions]
  );
  const addTeacherPickerOptions = useMemo(
    () => teacherOptions.map((t) => ({
      value: t.id,
      label: t.name,
      meta: `${t.project} · ${t.candidateCode}`,
      disabled: t.bound,
      disabledReason: t.bound ? "已绑定" : undefined,
    })),
    [teacherOptions]
  );
  const editTeacherPickerOptions = useMemo(
    () => teacherOptions.map((t) => {
      const disabled = t.bound && t.id !== editTarget?.teacherProfileId;
      return {
        value: t.id,
        label: t.name,
        meta: `${t.project} · ${t.candidateCode}`,
        disabled,
        disabledReason: disabled ? "已绑定" : undefined,
      };
    }),
    [teacherOptions, editTarget?.teacherProfileId]
  );

  const summarizeRoleCapabilities = useCallback(
    (roles: RoleKey[]) => {
      if (!roles.length) return "未选择角色";
      const perms = computeEffectivePermissions(roles, rbacMatrix);
      if (perms.length === 0) return "仅本人成长看板与适应期反馈（不看内部评审）";
      const labels = perms
        .map((k) => PERMISSIONS.find((p) => p.key === k)?.label)
        .filter((v): v is string => Boolean(v));
      const head = labels.slice(0, 4).join("、");
      return labels.length > 4 ? `${head} 等共 ${labels.length} 项能力` : `${head}（共 ${labels.length} 项）`;
    },
    [rbacMatrix]
  );

  if (user && !canManageUsers && !canManageRbac) {
    return (
      <SettingsNoAccess />
    );
  }

  const toggleItem = <T,>(arr: T[], item: T): T[] =>
    arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserMsg("");
    setUserErr("");
    if (newUserForm.roles.length === 0) {
      setUserErr("请至少选择一个岗位角色");
      return;
    }
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newUserForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserErr(data.error || "新建账号失败");
      return;
    }
    setShowAddUser(false);
    setNewUserForm({
      username: "",
      name: "",
      password: "",
      roles: ["mentor"],
      projects: [],
      employeeCode: "",
      email: "",
      department: "",
      teacherProfileId: "",
      mentorProfileId: "",
    });
    setUserMsg(`已新建账号 ${data.user.name}（${data.user.username}）`);
    loadUsers();
  };

  const openEditModal = async (row: StaffUser) => {
    if (openingEdit) return;
    setOpeningEdit(row.id);
    setUserErr("");
    let u: StaffUser;
    try {
      const res = await fetch("/api/users?accountId=" + encodeURIComponent(row.id), { cache: "no-store" });
      if (!res.ok) throw new Error();
      u = (await res.json()).user;
      if (u?.id !== row.id || typeof u.email !== "string") throw new Error();
    } catch {
      setUserErr("暂时无法读取该账号，请刷新后重试。");
      return;
    } finally {
      setOpeningEdit("");
    }
    setEditTarget(u);
    setEditForm({
      name: u.name,
      roles: u.roles && u.roles.length > 0 ? u.roles : [u.role],
      projects: u.projects && u.projects.length > 0 ? u.projects : u.project ? [u.project] : [],
      employeeCode: u.employeeCode || "",
      email: u.email || "",
      department: u.department || "",
      isActive: u.isActive,
      teacherProfileId: u.teacherProfileId || "",
      mentorProfileId: u.mentorProfileId || "",
    });
  };

  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setUserMsg("");
    setUserErr("");
    if (editForm.roles.length === 0) {
      setUserErr("请至少保留一个岗位角色");
      return;
    }
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editTarget.id,
        ...editForm,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setUserErr(data.error || "更新账号失败");
      return;
    }
    setEditTarget(null);
    setUserMsg(`已更新 ${data.user.name}（${data.user.username}）的权限与档案关联`);
    loadUsers();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || issuing || activation) return;
    if (resetTarget.roles.includes("new_teacher")) {
      if (!resetTarget.isActive) return;
      setIssuing(true);
      setUserErr("");
      setUserMsg("");
      try {
        const res = await fetch("/api/users", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: resetTarget.id, action: "issue_activation" }),
        });
        const data = await res.json();
        if (!res.ok) return setUserErr(data.error || "生成失败");
        setActivation(data);
      } catch {
        setUserErr("未收到生成结果，请重新生成邀请，并仅使用最新的激活码。");
      } finally {
        setIssuing(false);
      }
      return;
    }
    setUserMsg("");
    setUserErr("");
    setIssuing(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: resetTarget.id, password: resetPwd }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUserErr(data.error || "重置密码失败");
        return;
      }
      setUserMsg("已重置 " + resetTarget.name + " 的登录密码。所有原密码登录均已失效。");
      setResetTarget(null);
      setResetPwd("");
      if (resetTarget.id === user?.id && user.authSource === "password") window.location.replace("/login");
    } catch {
      setUserErr("没有收到重置结果，请先核对密码是否已经生效。");
    } finally {
      setIssuing(false);
    }
  };

  const handleDeleteUser = async (target: StaffUser) => {
    setUserMsg("");
    setUserErr("");
    if (deleting || target.id === user?.id) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/users?id=${encodeURIComponent(target.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setUserErr(data.error || "删除账号失败");
        return;
      }
      setDeleteTarget(null);
      setUserMsg(`已移除账号 ${target.name}（${target.username}）`);
      loadUsers();
    } catch {
      setUserErr("暂时无法确认删除结果，请刷新列表核对。");
    } finally {
      setDeleting(false);
    }
  };

  const term = keyword.trim().toLowerCase();
  const filteredUsers = staffUsers.filter(u => {
    const roles = u.roles?.length ? u.roles : [u.role];
    if (statusFilter === "启用中" && !u.isActive) return false;
    if (statusFilter === "已停用" && u.isActive) return false;
    if (roleFilter !== "全部" && !roles.includes(roleFilter as RoleKey)) return false;
    if (!term) return true;
    return [u.name, u.username, u.department, ...roles, ...roles.map(displayRoleLabel)]
      .some(value => value?.toLowerCase().includes(term));
  });
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedUsers = filteredUsers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const closeDelete = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setUserErr("");
  };
  const requestSwitchToUsers = (nextRoleFilter?: string) => {
    if (activeTab === "rbac" && rbacDirtyCount > 0) {
      setPendingLeaveRbac({ roleFilter: nextRoleFilter });
      return;
    }
    if (nextRoleFilter !== undefined) setRoleFilter(nextRoleFilter);
    setActiveTab("users");
  };

  const confirmLeaveRbac = () => {
    const pending = pendingLeaveRbac;
    setPendingLeaveRbac(null);
    setRbacDirtyCount(0);
    if (pending?.roleFilter !== undefined) setRoleFilter(pending.roleFilter);
    setActiveTab("users");
  };

  const hasListFilter = Boolean(term) || roleFilter !== "全部" || statusFilter !== "全部";
  const resetListFilters = () => {
    setKeyword("");
    setRoleFilter("全部");
    setStatusFilter("全部");
  };

  const formError = userErr && <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-sm">{userErr}</p>;

  return (
    <PageWrapper className="space-y-6 text-(--page-text)">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            员工账号与权限
          </h1>
          <p className="text-sm text-secondary mt-1">
            管理员工与新师账号、负责项目，并直接配置各岗位能查看的资料和操作范围。
          </p>
        </div>
        {canManageUsers && activeTab === "users" && (
          <button
            type="button"
            onClick={() => {
              setUserErr("");
              setShowAddUser(true);
            }}
            className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> 新增员工账号
          </button>
        )}
      </div>

      {canManageUsers && canManageRbac && (
        <SegmentedTabs
          ariaLabel="账号与权限切换"
          value={activeTab}
          onChange={(next) => {
            if (next === "users") {
              requestSwitchToUsers();
            } else {
              setActiveTab(next);
            }
          }}
          options={[
            { value: "users", label: "员工账号", icon: <Users className="size-4" />, badge: staffUsers.length },
            { value: "rbac", label: "岗位权限配置", icon: <Shield className="size-4" /> },
          ]}
        />
      )}

      {activeTab === "rbac" && canManageRbac ? (
        <RolePermissionsPanel
          roleMemberCounts={roleMemberCounts}
          onDirtyChange={setRbacDirtyCount}
          onSelectRoleMembers={
            canManageUsers
              ? (role) => {
                  requestSwitchToUsers(role);
                }
              : undefined
          }
          onSaved={() => {
            fetch("/api/rbac", { cache: "no-store" })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.rolePermissions) setRbacMatrix(d.rolePermissions);
              })
              .catch(() => {});
          }}
        />
      ) : (
      <BentoCard className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-(--page-text) flex items-center gap-2">
            <Users className="w-5 h-5 text-brand" />
            账号列表
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="neutral" label={`${filteredUsers.length} 个账号`} />
            <select
              aria-label="按岗位角色筛选"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="input-refined px-3 py-2 text-xs font-semibold"
            >
              <option value="全部">全部岗位角色</option>
              {Object.values(ROLES).map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
            <select
              aria-label="按账号状态筛选"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "全部" | "启用中" | "已停用")}
              className="input-refined px-3 py-2 text-xs font-semibold"
            >
              <option value="全部">全部状态</option>
              <option value="启用中">启用中</option>
              <option value="已停用">已停用</option>
            </select>
            <input type="search" value={keyword} onChange={e => setKeyword(e.target.value)}
              aria-label="搜索姓名、账号、部门或岗位角色" placeholder="搜索姓名、账号、部门或岗位角色"
              className="input-refined w-full px-3 py-2 text-sm sm:w-64" />
          </div>
        </div>

        {!showAddUser && !editTarget && !resetTarget && !deleteTarget && formError}
        {userMsg && (
          <div className="p-2.5 rounded-xl surface-growth-soft border text-xs font-semibold">
            {userMsg}
          </div>
        )}

        {loadingUsers ? (
          <div className="py-10 text-center text-xs text-secondary">
            正在加载员工账号列表...
          </div>
        ) : loadError ? (
          <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-sm">
            {loadError} <button type="button" className="underline" onClick={loadUsers}>重试</button>
          </p>
        ) : !filteredUsers.length ? (
          <EmptyState
            title={hasListFilter ? "没有符合当前筛选条件的账号" : "暂无员工账号"}
            description={hasListFilter ? "可调整岗位角色、账号状态或关键词后再试。" : undefined}
            action={
              hasListFilter ? (
                <button type="button" onClick={resetListFilters} className="btn-secondary text-xs font-semibold">
                  重置筛选
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-(--border-subtle) surface-subtle text-secondary font-bold">
                  <th className="py-2.5 px-3">登录账号 / 工号</th>
                  <th className="py-2.5 px-3">姓名与状态</th>
                  <th className="py-2.5 px-3">岗位角色（可多选）</th>
                  <th className="py-2.5 px-3">负责项目</th>
                  <th className="py-2.5 px-3">部门</th>
                  <th className="py-2.5 px-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {pagedUsers.map((u) => {
                  const uRoles = u.roles && u.roles.length > 0 ? u.roles : [u.role];
                  const uProjects =
                    u.projects && u.projects.length > 0
                      ? u.projects
                      : u.project
                        ? [u.project]
                        : [];
                  const isSelf = u.id === user?.id;
                  return (
                    <tr key={u.id} className="hover:bg-(--surface-hover)">
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-(--page-text)">{u.username}</div>
                        {u.employeeCode && <div className="text-[11px] text-muted">{u.employeeCode}</div>}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-(--page-text)">{u.name}</span>
                          {isSelf && <StatusBadge label="当前登录" />}
                          {!u.isActive && <StatusBadge tone="danger" label="已停用" />}
                          {!isSelf && !uRoles.includes("new_teacher") && user?.roles.includes("sys_admin") && (
                            <button type="button" className="text-brand underline" onClick={() => setIdentityTarget(u)}>
                              公司身份
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {uRoles.map(rk => <StatusBadge key={rk} label={displayRoleLabel(rk)} />)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-secondary">
                        {uProjects.length > 0 ? uProjects.join("、") : "跨项目"}
                      </td>
                      <td className="py-2.5 px-3 text-secondary">{u.department || "-"}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {u.teacherProfileId && can("unlock_locked_records") && user?.roles.includes("sys_admin") && (
                            <UnlockReview accountId={u.id} teacherId={u.teacherProfileId} />
                          )}
                          <button
                            type="button"
                            disabled={Boolean(openingEdit)}
                            onClick={() => openEditModal(u)}
                            className="btn-secondary !px-2.5 !py-1 font-semibold"
                          >
                            <Edit3 className="w-3 h-3" /> {openingEdit === u.id ? "读取中…" : "编辑"}
                          </button>
                          {!isSelf && u.isActive && user?.roles.includes("sys_admin") &&
                            (uRoles.includes("trainer") || uRoles.includes("mentor")) && <RoleProjectsEditor userId={u.id} />}
                          <button
                            type="button"
                            onClick={() => {
                              setUserErr("");
                              setCopyFeedback("");
                              setActivation(null);
                              setResetPwd("");
                              setResetTarget(u);
                            }}
                            className="btn-secondary !px-2.5 !py-1 font-semibold"
                          >
                            <KeyRound className="w-3 h-3" /> {u.roles.includes("new_teacher") ? "生成激活邀请" : "重置密码"}
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => { setUserErr(""); setDeleteTarget(u); }}
                            title={isSelf ? "不能删除当前登录账号" : "删除该账号"}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-(--border-subtle) hover:border-(--danger-border) text-secondary hover:text-(--danger-text) disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> 删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loadingUsers && !loadError && filteredUsers.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border-subtle) pt-3 text-xs text-secondary">
            <span>第 {safePage} / {totalPages} 页 · 共 {filteredUsers.length} 个账号</span>
            <div className="flex items-center gap-1.5">
              <button type="button" disabled={safePage <= 1}
                onClick={() => setPage(prev => Math.max(1, prev - 1))}
                className="btn-secondary px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40">
                上一页
              </button>
              <button type="button" disabled={safePage >= totalPages}
                onClick={() => setPage(prev => Math.min(totalPages, prev + 1))}
                className="btn-secondary px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40">
                下一页
              </button>
            </div>
          </div>
        )}
      </BentoCard>
      )}

      {identityTarget && <StaffIdentityDialog account={identityTarget} onClose={() => setIdentityTarget(null)} />}

      <ModalPortal open={Boolean(pendingLeaveRbac)} onClose={() => setPendingLeaveRbac(null)} maxWidth="max-w-md">
        <div role="alertdialog" aria-modal="true" aria-labelledby="leave-rbac-title" className="space-y-4">
          <h2 id="leave-rbac-title" className="text-lg font-bold">
            有 {rbacDirtyCount} 项权限修改尚未保存
          </h2>
          <p className="text-sm leading-relaxed text-secondary">
            离开「岗位权限配置」后，当前未保存的草稿会丢失。确定放弃修改并前往员工账号列表吗？
          </p>
          <div className="flex justify-end gap-2 text-sm">
            <button type="button" autoFocus className="btn-secondary" onClick={() => setPendingLeaveRbac(null)}>
              留在本页保存
            </button>
            <button
              type="button"
              onClick={confirmLeaveRbac}
              className="surface-danger-soft cursor-pointer rounded-xl border px-4 py-2 font-semibold"
            >
              放弃修改并离开
            </button>
          </div>
        </div>
      </ModalPortal>

      <ModalPortal open={Boolean(deleteTarget)} onClose={closeDelete} maxWidth="max-w-md">
        {deleteTarget && (
          <div role="alertdialog" aria-modal="true" aria-labelledby="delete-user-title" className="space-y-4">
            <h2 id="delete-user-title" className="text-lg font-bold wrap-anywhere">
              确认删除员工账号「{deleteTarget.name}」吗？
            </h2>
            <p className="text-sm text-secondary wrap-anywhere">删除后将无法再使用账号 {deleteTarget.username} 登录。</p>
            {formError}
            <div className="flex justify-end gap-2 text-sm">
              <button type="button" autoFocus className="btn-secondary" disabled={deleting} onClick={closeDelete}>取消</button>
              <button type="button" disabled={deleting} onClick={() => handleDeleteUser(deleteTarget)}
                className="surface-danger-soft cursor-pointer rounded-xl border px-4 py-2 font-semibold disabled:opacity-50">
                {deleting ? "删除中…" : "确认删除"}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* 新增员工账号弹窗 */}
      <ModalPortal open={showAddUser} onClose={() => setShowAddUser(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <h2 className="text-lg font-extrabold text-(--page-text) wrap-anywhere">新增员工账号</h2>
          {formError}
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-secondary mb-1">登录账号 *</label>
              <input
                required
                value={newUserForm.username}
                onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                placeholder="如：zhangsan"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">员工姓名 *</label>
              <input
                required
                value={newUserForm.name}
                onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                placeholder="如：张三"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              {newUserForm.roles.includes("new_teacher") ? <p className="surface-brand-soft rounded-xl border p-3 leading-relaxed">账号开通后，请在账号列表点击「生成激活邀请」，将一次性激活码私发给新师本人。</p> : <>
              <label className="block font-semibold text-secondary mb-1">初始密码（至少6位）*</label>
              <input
                required
                type="password"
                minLength={6}
                value={newUserForm.password}
                onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                className="input-refined w-full px-3 py-2"
              /></>}
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">所属部门</label>
              <input
                value={newUserForm.department}
                onChange={(e) => setNewUserForm({ ...newUserForm, department: e.target.value })}
                placeholder="如：师训运营部"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <p className="sm:col-span-2 font-bold">员工信息</p>
            <div>
              <label className="block font-semibold text-secondary mb-1">工号</label>
              <input
                value={newUserForm.employeeCode}
                onChange={(e) => setNewUserForm({ ...newUserForm, employeeCode: e.target.value })}
                placeholder="如：E10023"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">企业邮箱</label>
              <input
                type="email"
                value={newUserForm.email}
                onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                placeholder="name@company.com"
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-secondary">岗位角色（可多选，多角色权限会叠加）*</label>
            <div className="flex flex-wrap gap-2">
              {Object.values(ROLES).map((r) => {
                const checked = newUserForm.roles.includes(r.key);
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() =>
                      setNewUserForm({ ...newUserForm, roles: toggleItem(newUserForm.roles, r.key) })
                    }
                    aria-pressed={checked}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                      checked
                        ? "surface-brand-soft ring-1 ring-(--brand-color)"
                        : "bg-(--surface-card) text-secondary border-(--border-subtle)"
                    }`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
            <p className="rounded-xl border border-(--border-subtle) bg-(--surface-subtle) px-3 py-2 text-[11px] leading-relaxed text-secondary">
              <strong className="text-(--page-text)">生效权限预览：</strong>
              {summarizeRoleCapabilities(newUserForm.roles)}
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-secondary">负责项目（可多选，不选则跨项目/按角色控制）</label>
            <div className="flex flex-wrap gap-2">
              {projects.map((p) => {
                const checked = newUserForm.projects.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setNewUserForm({ ...newUserForm, projects: toggleItem(newUserForm.projects, p) })
                    }
                    aria-pressed={checked}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                      checked
                        ? "surface-brand-soft ring-1 ring-(--brand-color)"
                        : "bg-(--surface-card) text-secondary border-(--border-subtle)"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <SearchableOptionPicker
              label="绑定导师档案（可选）"
              emptyOptionLabel="不绑定 / 自动按姓名匹配"
              placeholder="搜索导师姓名或项目"
              value={newUserForm.mentorProfileId}
              onChange={(mentorProfileId) => setNewUserForm({ ...newUserForm, mentorProfileId })}
              options={mentorPickerOptions}
            />
            <SearchableOptionPicker
              label="绑定新师档案（可选）"
              emptyOptionLabel="不绑定"
              placeholder="搜索姓名、候选编号或项目"
              value={newUserForm.teacherProfileId}
              onChange={(teacherProfileId) => setNewUserForm({ ...newUserForm, teacherProfileId })}
              options={addTeacherPickerOptions}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddUser(false)}
              className="btn-secondary text-sm"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              确认开通
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 编辑账号弹窗 */}
      <ModalPortal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} maxWidth="max-w-2xl">
        {editTarget && (
          <form onSubmit={handleEditUser} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold text-(--page-text) wrap-anywhere">
                编辑员工账号：{editTarget.name}（{editTarget.username}）
              </h2>
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  disabled={editTarget.id === user?.id}
                  checked={editForm.isActive}
                  onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                />
                <span>{editForm.isActive ? "账号已启用" : "账号已停用"}</span>
              </label>
            </div>

            {formError}
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-secondary mb-1">员工姓名 *</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">所属部门</label>
                <input
                  value={editForm.department}
                  onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
              <p className="sm:col-span-2 font-bold">员工信息</p>
              {(editForm.employeeCode.trim() !== editTarget.employeeCode ||
                (!editForm.isActive && editTarget.isActive) ||
                (!editTarget.teacherProfileId && editForm.teacherProfileId) ||
                (!editTarget.roles.includes("new_teacher") && editForm.roles.includes("new_teacher"))) &&
                <p className="sm:col-span-2 surface-warm-soft rounded-xl p-3">
                  修改工号、停用账号或关联新师身份时，如已绑定正式公司身份，保存后会解除绑定。
                </p>}
              <div>
                <label className="block font-semibold text-secondary mb-1">工号</label>
                <input
                  value={editForm.employeeCode}
                  onChange={(e) => setEditForm({ ...editForm, employeeCode: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">企业邮箱</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-secondary">岗位角色（可多选，多角色权限会叠加）*</label>
              <div className="flex flex-wrap gap-2">
                {Object.values(ROLES).map((r) => {
                  const checked = editForm.roles.includes(r.key);
                  return (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() =>
                        setEditForm({ ...editForm, roles: toggleItem(editForm.roles, r.key) })
                      }
                      aria-pressed={checked}
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                        checked
                          ? "surface-brand-soft ring-1 ring-(--brand-color)"
                          : "bg-(--surface-card) text-secondary border-(--border-subtle)"
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
              <p className="rounded-xl border border-(--border-subtle) bg-(--surface-subtle) px-3 py-2 text-[11px] leading-relaxed text-secondary">
                <strong className="text-(--page-text)">生效权限预览：</strong>
                {summarizeRoleCapabilities(editForm.roles)}
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-secondary">负责项目（可多选）</label>
              <div className="flex flex-wrap gap-2">
                {projects.map((p) => {
                  const checked = editForm.projects.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() =>
                        setEditForm({ ...editForm, projects: toggleItem(editForm.projects, p) })
                      }
                      aria-pressed={checked}
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                        checked
                          ? "surface-brand-soft ring-1 ring-(--brand-color)"
                          : "bg-(--surface-card) text-secondary border-(--border-subtle)"
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <SearchableOptionPicker
                label="绑定导师档案"
                emptyOptionLabel="不绑定"
                placeholder="搜索导师姓名或项目"
                value={editForm.mentorProfileId}
                onChange={(mentorProfileId) => setEditForm({ ...editForm, mentorProfileId })}
                options={mentorPickerOptions}
              />
              <SearchableOptionPicker
                label="绑定新师档案"
                emptyOptionLabel="不绑定"
                placeholder="搜索姓名、候选编号或项目"
                value={editForm.teacherProfileId}
                onChange={(teacherProfileId) => setEditForm({ ...editForm, teacherProfileId })}
                options={editTeacherPickerOptions}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="btn-secondary text-sm"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                保存修改
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* 重置密码弹窗 */}
      <ModalPortal
        open={Boolean(resetTarget)}
        onClose={closeReset}
        maxWidth="max-w-md"
      >
        {resetTarget && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text) wrap-anywhere">
              {resetTarget.roles.includes("new_teacher") ? "生成激活邀请" : "重置密码"} · {resetTarget.name}（{resetTarget.username}）
            </h2>
            {formError}
            {resetTarget.roles.includes("new_teacher") ? <div className="space-y-3 text-sm leading-6">
              {!resetTarget.isActive ? <p>账号已停用，无法生成邀请。</p> : activation ? <>
                <p>请仅私下交给本人。关闭后无法再次查看。</p>
                <code className="block select-all break-all rounded-lg surface-subtle p-3">{activation.code}</code>
                <p>有效至 {activationDeadline(activation.expiresAt)}，使用一次后失效。</p>
                <p>请本人在登录页选择「新师首次激活或重置密码」设置个人密码。</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-secondary" onClick={() => copyInvitation(false)}>复制激活码</button>
                  <button type="button" className="btn-primary-glow rounded-xl px-4 py-2" onClick={() => copyInvitation(true)}>复制完整欢迎语</button>
                </div>
                <p role="status" className="text-secondary">{copyFeedback}</p>
              </> : <>
                <p>请先核对本人身份。生成邀请后，原密码和旧激活码立即失效，已登录的设备会退出。企业登录不受影响。</p>
                <p>激活码仅显示一次，自生成起 24 小时有效。</p>
                <button type="submit" disabled={issuing} className="btn-primary-glow rounded-xl px-4 py-2">{issuing ? "生成中…" : "确认生成邀请"}</button>
              </>}
              <button type="button" disabled={issuing} onClick={closeReset} className="btn-secondary">关闭</button>
            </div> : <>
            <p className="text-sm text-secondary">重置后，所有使用原密码登录的设备都需重新登录。公司登录不受影响。</p>
            <div className="text-xs">
              <label className="block font-semibold text-secondary mb-1">
                新密码（至少 6 位）*
              </label>
              <input
                required
                type="password"
                minLength={6}
                value={resetPwd}
                onChange={(e) => setResetPwd(e.target.value)}
                placeholder="请输入新密码"
                className="input-refined w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeReset}
                disabled={issuing}
                className="btn-secondary text-sm"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={issuing}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                {issuing ? "重置中…" : "确认重置"}
              </button>
            </div></>}
          </form>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
