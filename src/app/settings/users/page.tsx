"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Edit3, KeyRound, Plus, Trash2, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import { PROJECTS, ROLES, RoleKey } from "@/lib/domain";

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
  stage: string;
}

interface MentorOption {
  id: string;
  name: string;
  project: string;
}

export default function SettingsUsersPage() {
  const { user, can } = useAuth();
  const canManageUsers = can("manage_users");

  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [teacherOptions, setTeacherOptions] = useState<TeacherOption[]>([]);
  const [mentorOptions, setMentorOptions] = useState<MentorOption[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [userMsg, setUserMsg] = useState("");
  const [userErr, setUserErr] = useState("");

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

  const [resetTarget, setResetTarget] = useState<StaffUser | null>(null);
  const [issuing,setIssuing]=useState(false);
  const [activation,setActivation]=useState<{code:string;expiresAt:number}|null>(null);
  const closeReset=()=>{if (!issuing) {setResetTarget(null);setActivation(null);setResetPwd("");}};
  const [resetPwd, setResetPwd] = useState("");

  const loadUsers = useCallback(() => {
    if (!canManageUsers) return;
    setLoadingUsers(true);
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => {
        if (d.users) setStaffUsers(d.users);
        if (d.teacherOptions) setTeacherOptions(d.teacherOptions);
        if (d.mentorOptions) setMentorOptions(d.mentorOptions);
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

  const toggleItem = <T,>(arr: T[], item: T): T[] =>
    arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserMsg("");
    setUserErr("");
    if (newUserForm.roles.length === 0) {
      setUserErr("请至少选择一个系统角色");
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

  const openEditModal = (u: StaffUser) => {
    setUserErr("");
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
      setUserErr("请至少保留一个系统角色");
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
      setIssuing(true);
      setUserErr("");
      setUserMsg("");
      try {
        const res=await fetch("/api/users",{
          method:"PATCH",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({id:resetTarget.id,action:"issue_activation"}),
        });
        const data=await res.json();
        if (!res.ok) return setUserErr(data.error || "签发失败");
        setActivation(data);
      } catch {
        setUserErr("未收到签发结果，请重新签发并仅使用最新的激活码");
      } finally {
        setIssuing(false);
      }
      return;
    }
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
            支持一人多角色与多项目管辖配置、SSO 工号/邮箱映射、新师/导师档案绑定及启停用管理。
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
            员工账号与权限配置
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
                  <th className="py-2.5 px-3">登录账号 / 工号</th>
                  <th className="py-2.5 px-3">姓名与状态</th>
                  <th className="py-2.5 px-3">系统角色（可多选）</th>
                  <th className="py-2.5 px-3">管辖项目</th>
                  <th className="py-2.5 px-3">部门</th>
                  <th className="py-2.5 px-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffUsers.map((u) => {
                  const uRoles = u.roles && u.roles.length > 0 ? u.roles : [u.role];
                  const uProjects =
                    u.projects && u.projects.length > 0
                      ? u.projects
                      : u.project
                        ? [u.project]
                        : [];
                  const isSelf = u.id === user?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-slate-800">{u.username}</div>
                        {(u.employeeCode || u.email) && (
                          <div className="text-[11px] text-slate-400">
                            {u.employeeCode} {u.email}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900">{u.name}</span>
                          {isSelf && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                              当前登录
                            </span>
                          )}
                          {!u.isActive && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold">
                              已停用
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {uRoles.map((rk) => {
                            const roleDef = ROLES[rk];
                            return (
                              <span
                                key={rk}
                                className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  roleDef?.badgeColor || "bg-slate-100 text-slate-700 border-slate-200"
                                }`}
                              >
                                {roleDef?.label || rk}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {uProjects.length > 0 ? uProjects.join("、") : "跨项目"}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{u.department || "-"}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-indigo-300 text-slate-700 font-semibold cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" /> 编辑
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setUserErr("");
                              setActivation(null);
                              setResetPwd("");
                              setResetTarget(u);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-indigo-300 text-slate-700 font-semibold cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" /> {u.roles.includes("new_teacher")?"个人激活码":"重置密码"}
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
      <ModalPortal open={showAddUser} onClose={() => setShowAddUser(false)} maxWidth="max-w-2xl">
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
              {newUserForm.roles.includes("new_teacher") ? <p>新师创建后请单独签发个人激活码。</p> : <>
              <label className="block font-semibold text-slate-600 mb-1">初始密码（至少6位）*</label>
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
              <label className="block font-semibold text-slate-600 mb-1">所属部门</label>
              <input
                value={newUserForm.department}
                onChange={(e) => setNewUserForm({ ...newUserForm, department: e.target.value })}
                placeholder="如：师训运营部"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">工号（SSO 映射）</label>
              <input
                value={newUserForm.employeeCode}
                onChange={(e) => setNewUserForm({ ...newUserForm, employeeCode: e.target.value })}
                placeholder="如：E10023"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">企业邮箱（SSO 映射）</label>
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
            <label className="block font-semibold text-slate-600">系统角色（可多选，权限取并集）*</label>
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
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                      checked
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-slate-600">管辖项目（可多选，不选则跨项目/按角色控制）</label>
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
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                      checked
                        ? "bg-teal-600 text-white border-teal-600"
                        : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">绑定导师档案（可选）</label>
              <select
                value={newUserForm.mentorProfileId}
                onChange={(e) => setNewUserForm({ ...newUserForm, mentorProfileId: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">不绑定 / 自动按姓名匹配</option>
                {mentorOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}（{m.project}）
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">绑定新师档案（可选）</label>
              <select
                value={newUserForm.teacherProfileId}
                onChange={(e) => setNewUserForm({ ...newUserForm, teacherProfileId: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">不绑定</option>
                {teacherOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}（{t.project} · {t.stage}）
                  </option>
                ))}
              </select>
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

      {/* 编辑账号弹窗 */}
      <ModalPortal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} maxWidth="max-w-2xl">
        {editTarget && (
          <form onSubmit={handleEditUser} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">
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

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">员工姓名 *</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">所属部门</label>
                <input
                  value={editForm.department}
                  onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">工号（SSO 映射）</label>
                <input
                  value={editForm.employeeCode}
                  onChange={(e) => setEditForm({ ...editForm, employeeCode: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">企业邮箱（SSO 映射）</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-slate-600">系统角色（可多选，权限取并集）*</label>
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
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                        checked
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-slate-600">管辖项目（可多选）</label>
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
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                        checked
                          ? "bg-teal-600 text-white border-teal-600"
                          : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">绑定导师档案</label>
                <select
                  value={editForm.mentorProfileId}
                  onChange={(e) => setEditForm({ ...editForm, mentorProfileId: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                >
                  <option value="">不绑定</option>
                  {mentorOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}（{m.project}）
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">绑定新师档案</label>
                <select
                  value={editForm.teacherProfileId}
                  onChange={(e) => setEditForm({ ...editForm, teacherProfileId: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                >
                  <option value="">不绑定</option>
                  {teacherOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}（{t.project} · {t.stage}）
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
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
            <h2 className="text-lg font-extrabold text-slate-900">
              {resetTarget.roles.includes("new_teacher")?"个人激活码":"重置密码"} · {resetTarget.name}（{resetTarget.username}）
            </h2>
            {userErr && <p role="alert" className="text-rose-700 text-sm">{userErr}</p>}
            {resetTarget.roles.includes("new_teacher") ? <div className="space-y-3 text-sm leading-6">
              {!resetTarget.isActive ? <p>账号已停用，无法签发。</p> : activation ? <>
                <p>请仅私下交给本人。关闭后无法再次查看。</p>
                <code className="block select-all break-all rounded-lg bg-slate-100 p-3">{activation.code}</code>
                <p>有效至 {new Date(activation.expiresAt).toLocaleString("zh-CN")}，使用一次后失效。</p>
                <p>请本人在登录页选择「新师首次激活或重置密码」设置个人密码。</p>
              </> : <>
                <p>请先核对本人身份。签发后原本地密码、登录会话和旧激活码立即失效。企业登录不受影响。</p>
                <p>激活码仅显示一次，有效期 24 小时。</p>
                <button type="submit" disabled={issuing} className="btn-primary-glow rounded-xl px-4 py-2">{issuing?"签发中…":"确认签发"}</button>
              </>}
              <button type="button" disabled={issuing} onClick={closeReset} className="block text-slate-700 underline">关闭</button>
            </div> : <>
            <div className="text-xs">
              <label className="block font-semibold text-slate-600 mb-1">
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
            </div></>}
          </form>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
