"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, Trash2, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import { PROJECTS, ROLES, RoleKey } from "@/lib/domain";

interface StaffUser {
  id: string;
  username: string;
  name: string;
  role: RoleKey;
  project: string;
  department: string;
  createdAt: string;
}

export default function SettingsUsersPage() {
  const { user, can } = useAuth();
  const canManageUsers = can("manage_users");

  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [userMsg, setUserMsg] = useState("");
  const [userErr, setUserErr] = useState("");
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    username: "",
    name: "",
    password: "",
    role: "mentor" as RoleKey,
    project: "",
    department: "",
  });
  const [resetTarget, setResetTarget] = useState<StaffUser | null>(null);
  const [resetPwd, setResetPwd] = useState("");

  const loadUsers = useCallback(() => {
    if (!canManageUsers) return;
    setLoadingUsers(true);
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => {
        if (d.users) setStaffUsers(d.users);
      })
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

  if (user && !canManageUsers) {
    return (
      <SettingsNoAccess title="当前角色无权访问员工账号管理（请联系系统管理员处理或授权）" />
    );
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserMsg("");
    setUserErr("");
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
      role: "mentor",
      project: "",
      department: "",
    });
    setUserMsg(`已新建账号 ${data.user.name}（${data.user.username}）`);
    loadUsers();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setUserMsg("");
    setUserErr("");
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
    setUserMsg(`已更新 ${resetTarget.name}（${resetTarget.username}）的登录密码`);
    setResetTarget(null);
    setResetPwd("");
  };

  const handleDeleteUser = async (target: StaffUser) => {
    setUserMsg("");
    setUserErr("");
    const res = await fetch(`/api/users?id=${encodeURIComponent(target.id)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setUserErr(data.error || "删除账号失败");
      return;
    }
    setUserMsg(`已移除账号 ${target.name}（${target.username}）`);
    loadUsers();
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            员工账号管理
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            统一开通员工登录账号、分配角色权限与归属项目，或协助忘记密码的同事重置登录密码。
          </p>
        </div>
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
      </div>

      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" />
            员工账号与密码管理
          </h2>
          <span className="text-xs text-slate-500 font-semibold">
            共 {staffUsers.length} 个账号
          </span>
        </div>

        {userErr && (
          <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
            {userErr}
          </div>
        )}
        {userMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold">
            {userMsg}
          </div>
        )}

        {loadingUsers ? (
          <div className="py-10 text-center text-xs text-slate-500">
            正在加载员工账号列表...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold">
                  <th className="py-2.5 px-3">登录账号</th>
                  <th className="py-2.5 px-3">姓名</th>
                  <th className="py-2.5 px-3">角色</th>
                  <th className="py-2.5 px-3">归属项目</th>
                  <th className="py-2.5 px-3">部门</th>
                  <th className="py-2.5 px-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffUsers.map((u) => {
                  const roleDef = ROLES[u.role];
                  const isSelf = u.id === user?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">
                        {u.username}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">
                        {u.name}
                        {isSelf && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                            当前登录
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            roleDef?.badgeColor || "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {roleDef?.label || u.role}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{u.project || "跨项目"}</td>
                      <td className="py-2.5 px-3 text-slate-600">{u.department || "-"}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setUserErr("");
                              setResetPwd("");
                              setResetTarget(u);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-indigo-300 text-slate-700 font-semibold cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" /> 重置密码
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => handleDeleteUser(u)}
                            title={isSelf ? "不能删除当前登录账号" : "删除该账号"}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:border-rose-300 text-slate-500 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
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
      </div>

      {/* 新增员工账号弹窗 */}
      <ModalPortal open={showAddUser} onClose={() => setShowAddUser(false)} maxWidth="max-w-lg">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">新增员工账号</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">登录账号 *</label>
              <input
                required
                value={newUserForm.username}
                onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                placeholder="如：zhangsan"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">员工姓名 *</label>
              <input
                required
                value={newUserForm.name}
                onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                placeholder="如：张三"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">初始密码（至少4位）*</label>
              <input
                required
                type="password"
                minLength={4}
                value={newUserForm.password}
                onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">系统角色</label>
              <select
                value={newUserForm.role}
                onChange={(e) =>
                  setNewUserForm({ ...newUserForm, role: e.target.value as RoleKey })
                }
                className="input-refined w-full px-3 py-2"
              >
                {Object.values(ROLES).map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">归属项目</label>
              <select
                value={newUserForm.project}
                onChange={(e) => setNewUserForm({ ...newUserForm, project: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">不限 / 跨项目</option>
                {projects.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">所属部门</label>
              <input
                value={newUserForm.department}
                onChange={(e) => setNewUserForm({ ...newUserForm, department: e.target.value })}
                placeholder="如：师训运营部"
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddUser(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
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

      {/* 重置密码弹窗 */}
      <ModalPortal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        maxWidth="max-w-md"
      >
        {resetTarget && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">
              重置密码：{resetTarget.name}（{resetTarget.username}）
            </h2>
            <div className="text-xs">
              <label className="block font-semibold text-slate-600 mb-1">
                新密码（至少 4 位）*
              </label>
              <input
                required
                type="password"
                minLength={4}
                value={resetPwd}
                onChange={(e) => setResetPwd(e.target.value)}
                placeholder="请输入新密码"
                className="input-refined w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                确认重置
              </button>
            </div>
          </form>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
