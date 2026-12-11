"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  UserCog,
  AlertTriangle,
  Plus,
  RefreshCw,
  CheckCircle2,
  Award,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { PROJECTS } from "@/lib/domain";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";

interface MentorRow {
  id: string;
  name: string;
  project: string;
  level: string;
  specialty: string;
  maxCapacity: number;
  status: string;
  activeCount: number;
  activeMentees: Array<{
    id: string;
    name: string;
    project: string;
    stage: string;
    onboardWeeks: number;
    lastLogDate: string;
  }>;
  overdueMentees: Array<{ id: string; name: string; lastLogDate: string }>;
  totalMentored: number;
  regularizedCount: number;
  churnedCount: number;
  regularizationRate: number | null;
  avgConversion: number;
}

interface UnassignedTeacher {
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  finalDecisionNote: string;
  preService?: { first4WeeksFocus: string } | null;
}

interface AssignLog {
  id: string;
  fromMentor: string;
  toMentorName: string;
  assignedBy: string;
  reason: string;
  createdAt: string;
  teacher: { name: string; project: string };
}

export default function MentorManagementPage() {
  const { user, can } = useAuth();
  const [tab, setTab] = useState<"unassigned" | "pool" | "stats">("unassigned");
  const [mentors, setMentors] = useState<MentorRow[]>([]);
  const [unassigned, setUnassigned] = useState<UnassignedTeacher[]>([]);
  const [logs, setLogs] = useState<AssignLog[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);
  const [selectedMentorMap, setSelectedMentorMap] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Add mentor modal
  const [showAdd, setShowAdd] = useState(false);
  const [newMentor, setNewMentor] = useState({
    name: "",
    project: "宝贝素养",
    level: "认证导师",
    specialty: "",
    maxCapacity: 3,
  });

  // Reassign modal
  const [reassignTarget, setReassignTarget] = useState<{
    teacherId: string;
    teacherName: string;
    currentMentor: string;
  } | null>(null);
  const [reassignForm, setReassignForm] = useState({ mentorId: "", reason: "" });

  const canManage = can("manage_mentors");

  const load = () => {
    Promise.all([
      fetch("/api/mentors").then((r) => r.json()),
      fetch("/api/config").then((r) => r.json()),
    ]).then(([mData, cData]) => {
      setMentors(mData.mentors || []);
      setUnassigned(mData.unassignedTeachers || []);
      setLogs(mData.assignmentLogs || []);
      if (typeof mData.mentorOverdueDays === "number") {
        setMentorOverdueDays(mData.mentorOverdueDays);
      }
      if (Array.isArray(cData.projects) && cData.projects.length > 0) {
        setProjects(cData.projects);
      }
    });
  };

  useEffect(() => {
    load();
  }, []);

  const handleAssign = async (teacherId: string) => {
    const mentorId = selectedMentorMap[teacherId];
    if (!mentorId) {
      setErr("请先选择一位带教导师");
      return;
    }
    setErr("");
    setMsg("");
    const res = await fetch("/api/mentors/assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacherId, mentorId, reason: "新师初始分配" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "分配失败");
      return;
    }
    setMsg(`已成功指派导师：${data.mentorName}`);
    load();
  };

  const handleReassignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignTarget) return;
    setErr("");
    const res = await fetch("/api/mentors/assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: reassignTarget.teacherId,
        mentorId: reassignForm.mentorId,
        reason: reassignForm.reason,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "改派失败");
      return;
    }
    setReassignTarget(null);
    setReassignForm({ mentorId: "", reason: "" });
    setMsg(`已将 ${reassignTarget.teacherName} 改派给 ${data.mentorName} 并记录留痕`);
    load();
  };

  const handleAddMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/mentors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newMentor),
    });
    if (res.ok) {
      setShowAdd(false);
      setNewMentor({ name: "", project: "宝贝素养", level: "认证导师", specialty: "", maxCapacity: 3 });
      setMsg("已新增导师至资源池");
      load();
    }
  };

  const handleUpdateCapacity = async (id: string, maxCapacity: number, status: string) => {
    await fetch("/api/mentors", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, maxCapacity, status }),
    });
    load();
  };

  const totalOverdue = mentors.reduce((sum, m) => sum + m.overdueMentees.length, 0);

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
          <UserCog className="w-6 h-6 text-violet-600" />
          导师管理与带教分配
        </h1>
        {canManage && (
          <button
            onClick={() => setShowAdd(true)}
            className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> 新增导师
          </button>
        )}
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {err}
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200/70 w-fit">
        {[
          { k: "unassigned", label: `待分配导师 (${unassigned.length})` },
          { k: "pool", label: `导师库与催办 (${totalOverdue} 超期)` },
          { k: "stats", label: "带教效能统计" },
        ].map((t) => {
          const active = tab === t.k;
          return (
            <button
              key={t.k}
              onClick={() => setTab(t.k as typeof tab)}
              className={`relative px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                active ? "text-indigo-950" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mentor-mgmt-tab"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-white shadow-xs"
                />
              )}
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Unassigned Teachers */}
      {tab === "unassigned" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card-surface p-6 space-y-4">
            <h2 className="font-bold text-slate-900 text-sm">终试通过 · 待分配导师名单</h2>
            {unassigned.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                当前所有通过终试的新师均已分配带教导师
              </div>
            ) : (
              <div className="space-y-3">
                {unassigned.map((t) => (
                  <div
                    key={t.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Link
                          href={`/teachers/${t.id}`}
                          className="font-bold text-slate-900 hover:text-indigo-600"
                        >
                          {t.name}
                        </Link>
                        <span className="ml-2 text-xs px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-semibold">
                          {t.project} · {t.classRole}
                        </span>
                        <span className="ml-2 text-xs text-slate-400">{t.stage}</span>
                      </div>
                      {canManage && (
                        <div className="flex items-center gap-2">
                          <select
                            value={selectedMentorMap[t.id] || ""}
                            onChange={(e) =>
                              setSelectedMentorMap({
                                ...selectedMentorMap,
                                [t.id]: e.target.value,
                              })
                            }
                            className="input-refined px-3 py-1.5 text-xs font-medium"
                          >
                            <option value="">选择导师...</option>
                            {mentors.map((m) => (
                              <option
                                key={m.id}
                                value={m.id}
                                disabled={m.status === "暂停带教" || m.activeCount >= m.maxCapacity}
                              >
                                {m.name}（{m.project} · {m.activeCount}/{m.maxCapacity}人）
                              </option>
                            ))}
                          </select>
                          <button
                            onClick={() => handleAssign(t.id)}
                            className="btn-primary-glow px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            确认分配
                          </button>
                        </div>
                      )}
                    </div>
                    {t.preService?.first4WeeksFocus && (
                      <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200/80 rounded-lg p-2.5">
                        <strong>前 4 周带教重点：</strong>
                        {t.preService.first4WeeksFocus}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Pairing Audit Log */}
          <div className="card-surface p-6 space-y-3">
            <h2 className="font-bold text-slate-900 text-sm">最近分配与改派留痕</h2>
            <div className="space-y-2.5 max-h-96 overflow-y-auto">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs"
                >
                  <div className="font-semibold text-slate-900">
                    {l.teacher.name} → {l.toMentorName}
                    {l.fromMentor && (
                      <span className="text-amber-700 ml-1">(原：{l.fromMentor})</span>
                    )}
                  </div>
                  <div className="text-slate-500 mt-1">原因：{l.reason}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    操作人：{l.assignedBy} · {l.createdAt.slice(0, 10)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Mentor Pool & Overdue Alerts */}
      {tab === "pool" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {mentors.map((m) => {
            const full = m.activeCount >= m.maxCapacity;
            return (
              <div key={m.id} className="card-surface p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-base">{m.name}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-50 text-violet-800 font-semibold border border-violet-200">
                        {m.level}
                      </span>
                      <span className="text-xs text-slate-500">{m.project}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">{m.specialty || "通用带教"}</div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-slate-400">上限</span>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        defaultValue={m.maxCapacity}
                        onBlur={(e) =>
                          handleUpdateCapacity(m.id, Number(e.target.value), m.status)
                        }
                        className="input-refined w-14 px-2 py-1 text-center font-bold"
                      />
                      <select
                        value={m.status}
                        onChange={(e) =>
                          handleUpdateCapacity(m.id, m.maxCapacity, e.target.value)
                        }
                        className="input-refined px-2 py-1 text-xs"
                      >
                        <option value="可带教">可带教</option>
                        <option value="暂停带教">暂停带教</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Load Bar */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">当前带教负荷</span>
                    <strong className={full ? "text-rose-600" : "text-slate-800"}>
                      {m.activeCount} / {m.maxCapacity} 人 {full ? "(已满载)" : ""}
                    </strong>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${full ? "bg-rose-500" : "bg-indigo-500"}`}
                      style={{
                        width: `${Math.min(100, Math.round((m.activeCount / m.maxCapacity) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Overdue Warning */}
                {m.overdueMentees.length > 0 && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <div>
                      <strong>超 {mentorOverdueDays} 天未交磨课/督课记录：</strong>
                      {m.overdueMentees
                        .map((t) => `${t.name}(${t.lastLogDate})`)
                        .join("、")}
                    </div>
                  </div>
                )}

                {/* Active Mentees + Reassign */}
                <div className="space-y-2">
                  {m.activeMentees.length === 0 ? (
                    <div className="text-xs text-slate-400">当前无在带试用期新师</div>
                  ) : (
                    m.activeMentees.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs"
                      >
                        <div>
                          <Link
                            href={`/teachers/${t.id}`}
                            className="font-bold text-slate-800 hover:text-indigo-600"
                          >
                            {t.name}
                          </Link>
                          <span className="text-slate-400 ml-2">
                            第{t.onboardWeeks}周 · 上次记录：{t.lastLogDate}
                          </span>
                        </div>
                        {canManage && (
                          <button
                            onClick={() =>
                              setReassignTarget({
                                teacherId: t.id,
                                teacherName: t.name,
                                currentMentor: m.name,
                              })
                            }
                            className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" /> 更换导师
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 3: Effectiveness Stats */}
      {tab === "stats" && (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500">
                <th className="py-3.5 px-5">导师</th>
                <th className="py-3.5 px-4">归属项目</th>
                <th className="py-3.5 px-4">累计带教</th>
                <th className="py-3.5 px-4">当前在带</th>
                <th className="py-3.5 px-4">已转正</th>
                <th className="py-3.5 px-4">短离人数</th>
                <th className="py-3.5 px-4">历史转正率</th>
                <th className="py-3.5 px-5">所带新师平均转化率</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {mentors.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-5 font-bold text-slate-900 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-amber-500" /> {m.name}
                  </td>
                  <td className="py-3.5 px-4">{m.project}</td>
                  <td className="py-3.5 px-4 font-semibold">{m.totalMentored} 人</td>
                  <td className="py-3.5 px-4">{m.activeCount} / {m.maxCapacity}</td>
                  <td className="py-3.5 px-4 text-emerald-700 font-bold">{m.regularizedCount} 人</td>
                  <td className="py-3.5 px-4 text-rose-600 font-bold">{m.churnedCount} 人</td>
                  <td className="py-3.5 px-4 font-bold">
                    {m.regularizationRate !== null ? `${m.regularizationRate}%` : "暂无完结样本"}
                  </td>
                  <td className="py-3.5 px-5 font-bold text-indigo-700">
                    {m.avgConversion > 0 ? `${m.avgConversion}%` : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Mentor Modal */}
      <ModalPortal open={showAdd} onClose={() => setShowAdd(false)}>
        <form onSubmit={handleAddMentor} className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">新增带教导师</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">导师姓名 *</label>
              <input
                required
                value={newMentor.name}
                onChange={(e) => setNewMentor({ ...newMentor, name: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">归属项目</label>
              <select
                value={newMentor.project}
                onChange={(e) => setNewMentor({ ...newMentor, project: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                {projects.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">导师等级</label>
              <select
                value={newMentor.level}
                onChange={(e) => setNewMentor({ ...newMentor, level: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="精英导师">精英导师</option>
                <option value="资深导师">资深导师</option>
                <option value="认证导师">认证导师</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">同时带教上限</label>
              <input
                type="number"
                min={1}
                max={8}
                value={newMentor.maxCapacity}
                onChange={(e) =>
                  setNewMentor({ ...newMentor, maxCapacity: Number(e.target.value) })
                }
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">擅长领域</label>
            <input
              value={newMentor.specialty}
              onChange={(e) => setNewMentor({ ...newMentor, specialty: e.target.value })}
              className="input-refined w-full px-3 py-2 text-sm"
              placeholder="如：低幼绘本 / 体验课转化"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              保存
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Reassign Mentor Modal */}
      <ModalPortal open={Boolean(reassignTarget)} onClose={() => setReassignTarget(null)}>
        {reassignTarget && (
          <form onSubmit={handleReassignSubmit} className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">
              更换带教导师：{reassignTarget.teacherName}
            </h2>
            <div className="text-xs text-slate-500">
              当前导师：<strong>{reassignTarget.currentMentor}</strong>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">新带教导师 *</label>
              <select
                required
                value={reassignForm.mentorId}
                onChange={(e) => setReassignForm({ ...reassignForm, mentorId: e.target.value })}
                className="input-refined w-full px-3 py-2 text-sm"
              >
                <option value="">请选择新导师...</option>
                {mentors
                  .filter((m) => m.name !== reassignTarget.currentMentor)
                  .map((m) => (
                    <option
                      key={m.id}
                      value={m.id}
                      disabled={m.status === "暂停带教" || m.activeCount >= m.maxCapacity}
                    >
                      {m.name}（{m.project} · {m.activeCount}/{m.maxCapacity}人）
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">改派原因 *</label>
              <textarea
                required
                rows={2}
                value={reassignForm.reason}
                onChange={(e) => setReassignForm({ ...reassignForm, reason: e.target.value })}
                className="input-refined w-full px-3 py-2 text-sm"
                placeholder="如：原导师暑期班量饱和 / 校区调整..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReassignTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                确认更换
              </button>
            </div>
          </form>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
