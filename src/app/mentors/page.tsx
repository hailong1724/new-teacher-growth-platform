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
  BellRing,
  MapPin,
  Pencil,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { CAMPUSES, PROJECTS } from "@/lib/domain";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";

interface MentorRow {
  id: string;
  name: string;
  project: string;
  campus: string;
  level: string;
  specialty: string;
  maxCapacity: number;
  status: string;
  activeCount: number;
  activeMentees: Array<{
    id: string;
    name: string;
    project: string;
    targetCampus?: string;
    stage: string;
    onboardWeeks: number;
    lastLogDate: string;
  }>;
  overdueMentees: Array<{
    id: string;
    name: string;
    onboardWeeks: number;
    thresholdDays: number;
    lastLogDate: string;
  }>;
  totalMentored: number;
  regularizedCount: number;
  churnedCount: number;
  regularizationRate: number | null;
  avgConversion: number | null;
}

interface UnassignedTeacher {
  id: string;
  name: string;
  project: string;
  targetCampus?: string;
  classRole: string;
  stage: string;
  finalDecisionNote: string;
  preService?: { first4WeeksFocus: string } | null;
}

interface PendingAlertRow {
  id: string;
  logType: string;
  courseLevel: string;
  assistType?: string;
  autoAlertReason?: string;
  improvements: string;
  strengths: string;
  authorName: string;
  logDate: string;
  teacher: {
    id: string;
    name: string;
    project: string;
    mentorName: string;
    stage: string;
  };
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
  const { can } = useAuth();
  const [tab, setTab] = useState<"unassigned" | "pool" | "alerts" | "stats">("unassigned");
  const [mentors, setMentors] = useState<MentorRow[]>([]);
  const [unassigned, setUnassigned] = useState<UnassignedTeacher[]>([]);
  const [logs, setLogs] = useState<AssignLog[]>([]);
  const [pendingAlerts, setPendingAlerts] = useState<PendingAlertRow[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [campuses, setCampuses] = useState<string[]>([...CAMPUSES]);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);
  const [mentorOverdueDaysLate, setMentorOverdueDaysLate] = useState(14);
  const [selectedMentorMap, setSelectedMentorMap] = useState<Record<string, string>>({});
  const [borrowReasonMap, setBorrowReasonMap] = useState<Record<string, string>>({});
  const [alertNoteMap, setAlertNoteMap] = useState<Record<string, string>>({});
  const [campusFilter, setCampusFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Add mentor modal
  const [showAdd, setShowAdd] = useState(false);
  const [newMentor, setNewMentor] = useState({
    name: "",
    project: "宝贝素养",
    campus: CAMPUSES[0] as string,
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

  // Edit mentor modal
  const [editTarget, setEditTarget] = useState<MentorRow | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    project: "",
    campus: "",
    level: "认证导师",
    specialty: "",
    maxCapacity: 3,
    status: "可带教",
  });

  // Delete mentor confirm modal
  const [deleteTarget, setDeleteTarget] = useState<MentorRow | null>(null);

  const canManage = can("manage_mentors");

  const load = () => {
    Promise.all([
      fetch("/api/mentors").then((r) => r.json()),
      fetch("/api/config").then((r) => r.json()),
    ]).then(([mData, cData]) => {
      setMentors(mData.mentors || []);
      setUnassigned(mData.unassignedTeachers || []);
      setLogs(mData.assignmentLogs || []);
      setPendingAlerts(mData.pendingAlerts || []);
      if (typeof mData.mentorOverdueDays === "number") {
        setMentorOverdueDays(mData.mentorOverdueDays);
      }
      if (typeof mData.mentorOverdueDaysLate === "number") {
        setMentorOverdueDaysLate(mData.mentorOverdueDaysLate);
      }
      if (Array.isArray(cData.projects) && cData.projects.length > 0) {
        setProjects(cData.projects);
      }
      if (Array.isArray(cData.campuses) && cData.campuses.length > 0) {
        setCampuses(cData.campuses);
      }
    });
  };

  useEffect(() => {
    load();
  }, []);

  const sortMentorsForTeacher = (t: UnassignedTeacher) => {
    return [...mentors].sort((a, b) => {
      const score = (m: MentorRow) => {
        const sameProj = m.project === t.project ? 2 : 0;
        const sameCampus =
          t.targetCampus && m.campus && m.campus === t.targetCampus ? 1 : 0;
        const available = m.status !== "暂停带教" && m.activeCount < m.maxCapacity ? 4 : 0;
        return available + sameProj + sameCampus;
      };
      return score(b) - score(a);
    });
  };

  const handleAssign = async (t: UnassignedTeacher) => {
    const mentorId = selectedMentorMap[t.id];
    if (!mentorId) {
      setErr("请先选择一位带教导师");
      return;
    }
    const chosenMentor = mentors.find((m) => m.id === mentorId);
    const isCrossProject = chosenMentor && chosenMentor.project !== t.project;
    let reason = borrowReasonMap[t.id]?.trim() || "";
    if (isCrossProject && !reason) {
      reason =
        window
          .prompt(
            `您正在跨项目借调「${chosenMentor.name}（${chosenMentor.project}）」带教「${t.name}（${t.project}）」，请填写借调说明：`
          )
          ?.trim() || "";
      if (!reason) {
        setErr("跨项目借调导师必须填写借调说明");
        return;
      }
    }
    setErr("");
    setMsg("");
    const res = await fetch("/api/mentors/assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: t.id,
        mentorId,
        reason: isCrossProject ? reason : reason || "新师初始分配",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "分配失败");
      return;
    }
    setMsg(`已成功指派导师：${data.mentorName}`);
    load();
  };

  const handleResolveAlert = async (alertId: string) => {
    const alertActionNote = alertNoteMap[alertId]?.trim() || "";
    setErr("");
    setMsg("");
    const res = await fetch("/api/mentorship", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "resolve_alert",
        id: alertId,
        alertActionNote,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "处理跟进失败");
      return;
    }
    setMsg("已标记为「已协助/已跟进」并消除亮灯提醒");
    load();
  };

  const handleRemindOverdueMentor = async (m: MentorRow) => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "remind_overdue_mentor",
        mentorId: m.id,
        menteeNames: m.overdueMentees.map((t) => t.name),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "发送催办提醒失败");
      return;
    }
    setMsg(
      `已向 ${m.name} 发送超期催办提醒（${data.notifiedUser ? "站内信 + " : ""}群机器人规则已触发）`
    );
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
      setNewMentor({
        name: "",
        project: "宝贝素养",
        campus: (campuses[0] || CAMPUSES[0]) as string,
        level: "认证导师",
        specialty: "",
        maxCapacity: 3,
      });
      setMsg("已新增导师至资源池");
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      setErr(data.error || "新增导师失败");
    }
  };

  const handleUpdateMentor = async (
    id: string,
    patch: { maxCapacity?: number; status?: string; campus?: string }
  ) => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/mentors", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setErr(data.error || "更新导师信息失败");
      return;
    }
    load();
  };

  const handleOpenEditMentor = (m: MentorRow) => {
    setErr("");
    setMsg("");
    setEditForm({
      name: m.name,
      project: m.project,
      campus: m.campus || "",
      level: m.level,
      specialty: m.specialty || "",
      maxCapacity: m.maxCapacity,
      status: m.status,
    });
    setEditTarget(m);
  };

  const handleEditMentorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setErr("");
    const res = await fetch("/api/mentors", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editTarget.id, ...editForm }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(data.error || "更新导师信息失败");
      return;
    }
    setEditTarget(null);
    setMsg(`已更新导师「${data.mentor?.name || editTarget.name}」的档案信息`);
    load();
  };

  const handleDeleteMentor = async () => {
    if (!deleteTarget) return;
    setErr("");
    setMsg("");
    const res = await fetch(`/api/mentors?id=${encodeURIComponent(deleteTarget.id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(data.error || "删除导师失败");
      setDeleteTarget(null);
      return;
    }
    setMsg(`已删除导师「${deleteTarget.name}」并自动解除其历史带教关系`);
    setDeleteTarget(null);
    load();
  };

  const totalOverdue = mentors.reduce((sum, m) => sum + m.overdueMentees.length, 0);
  const remainingSlots = mentors.reduce(
    (sum, m) => sum + Math.max(0, m.maxCapacity - m.activeCount),
    0
  );
  const poolCampuses = Array.from(
    new Set(mentors.map((m) => m.campus?.trim() || "").filter(Boolean))
  ).sort();
  const poolProjects = Array.from(new Set(mentors.map((m) => m.project))).sort();
  const filteredMentors = mentors.filter(
    (m) =>
      (!campusFilter || (m.campus?.trim() || "") === campusFilter) &&
      (!projectFilter || m.project === projectFilter)
  );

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
          { k: "pool", label: `导师库与两段催办 (${totalOverdue} 超期)` },
          { k: "alerts", label: `需关注与跨权限协助 (${pendingAlerts.length})` },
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
            <div
              className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                unassigned.length > remainingSlots
                  ? "bg-rose-50 border-rose-200 text-rose-900"
                  : "bg-teal-50/70 border-teal-200 text-teal-900"
              }`}
            >
              <span>
                当前待配对新师 <strong>{unassigned.length}</strong> 人 · 导师池剩余空位{" "}
                <strong>{remainingSlots}</strong> 席
              </span>
              {unassigned.length > remainingSlots && (
                <span className="font-bold">
                  ⚠ 待配对人数已超过剩余空位，建议跨项目借调导师或扩充导师池容量
                </span>
              )}
            </div>
            <h2 className="font-bold text-slate-900 text-sm">终试通过 · 待分配导师名单</h2>
            {unassigned.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                当前所有通过终试的新师均已分配带教导师
              </div>
            ) : (
              <div className="space-y-3">
                {unassigned.map((t) => {
                  const sortedMentors = sortMentorsForTeacher(t);
                  const chosenId = selectedMentorMap[t.id] || "";
                  const chosenMentor = mentors.find((m) => m.id === chosenId);
                  const isCrossProject = Boolean(chosenMentor && chosenMentor.project !== t.project);
                  return (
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
                          {t.targetCampus && (
                            <span className="ml-1.5 text-xs px-2 py-0.5 rounded bg-teal-50 text-teal-800">
                              意向{t.targetCampus}
                            </span>
                          )}
                          <span className="ml-2 text-xs text-slate-400">{t.stage}</span>
                        </div>
                        {canManage && (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={chosenId}
                              onChange={(e) =>
                                setSelectedMentorMap({
                                  ...selectedMentorMap,
                                  [t.id]: e.target.value,
                                })
                              }
                              className="input-refined px-3 py-1.5 text-xs font-medium max-w-xs"
                            >
                              <option value="">选择导师（已按同项目同校区优先）...</option>
                              {sortedMentors.map((m) => {
                                const sameProj = m.project === t.project;
                                const sameCamp =
                                  Boolean(t.targetCampus && m.campus && m.campus === t.targetCampus);
                                const tag =
                                  sameProj && sameCamp
                                    ? "★ 同项目同校区推荐 · "
                                    : !sameProj
                                      ? "[跨项目借调] "
                                      : "";
                                return (
                                  <option
                                    key={m.id}
                                    value={m.id}
                                    disabled={m.status === "暂停带教" || m.activeCount >= m.maxCapacity}
                                  >
                                    {tag}
                                    {m.name}（{m.project}
                                    {m.campus ? `·${m.campus}` : ""} · {m.activeCount}/{m.maxCapacity}人）
                                  </option>
                                );
                              })}
                            </select>
                            <button
                              onClick={() => handleAssign(t)}
                              className="btn-primary-glow px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              确认分配
                            </button>
                          </div>
                        )}
                      </div>
                      {canManage && isCrossProject && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-amber-800 font-semibold shrink-0">
                            跨项目借调说明 *
                          </span>
                          <input
                            value={borrowReasonMap[t.id] || ""}
                            onChange={(e) =>
                              setBorrowReasonMap({ ...borrowReasonMap, [t.id]: e.target.value })
                            }
                            placeholder={`需说明为何借调【${chosenMentor?.project}】导师带教【${t.project}】新师`}
                            className="input-refined flex-1 px-2.5 py-1 text-xs"
                          />
                        </div>
                      )}
                      {t.preService?.first4WeeksFocus && (
                        <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200/80 rounded-lg p-2.5">
                          <strong>前 4 周带教重点：</strong>
                          {t.preService.first4WeeksFocus}
                        </div>
                      )}
                    </div>
                  );
                })}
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

      {/* Tab 2: Mentor Pool & Two-Stage Overdue Alerts */}
      {tab === "pool" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-slate-100/80 border border-slate-200 text-xs">
            <span className="font-semibold text-slate-600">导师库筛选：</span>
            <select
              aria-label="按校区筛选导师"
              value={campusFilter}
              onChange={(e) => setCampusFilter(e.target.value)}
              className="input-refined px-3 py-1.5 text-xs font-medium"
            >
              <option value="">全部校区</option>
              {poolCampuses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="按项目筛选导师"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="input-refined px-3 py-1.5 text-xs font-medium"
            >
              <option value="">全部项目</option>
              {poolProjects.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <span className="text-slate-500">
              符合条件 {filteredMentors.length} / {mentors.length} 位导师
            </span>
            {(campusFilter || projectFilter) && (
              <button
                type="button"
                onClick={() => {
                  setCampusFilter("");
                  setProjectFilter("");
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-indigo-300 text-slate-600 font-semibold cursor-pointer"
              >
                重置
              </button>
            )}
          </div>
          <div className="p-3 rounded-xl bg-slate-100/80 border border-slate-200 text-xs text-slate-700">
            <strong>两段式带教督办规则：</strong>
            入职前 4 周（第 0-4 周）超 <strong>{mentorOverdueDays}</strong> 天未交记录触发超期提醒；
            第 5 周起至转正阶段超 <strong>{mentorOverdueDaysLate}</strong> 天未交记录触发超期提醒。
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredMentors.map((m) => {
              const full = m.activeCount >= m.maxCapacity;
              return (
                <div key={m.id} className="card-surface p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-base">{m.name}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-50 text-violet-800 font-semibold border border-violet-200">
                          {m.level}
                        </span>
                        <span className="text-xs text-slate-500">{m.project}</span>
                        {m.campus && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">
                            <MapPin className="w-3 h-3" /> {m.campus}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">{m.specialty || "通用带教"}</div>
                    </div>
                    {canManage && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs">
                        <select
                          value={m.campus}
                          onChange={(e) => handleUpdateMentor(m.id, { campus: e.target.value })}
                          className="input-refined px-2 py-1 text-xs"
                        >
                          <option value="">未设校区</option>
                          {campuses.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={8}
                          defaultValue={m.maxCapacity}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (val === m.maxCapacity) return;
                            handleUpdateMentor(m.id, { maxCapacity: val });
                          }}
                          className="input-refined w-12 px-2 py-1 text-center font-bold"
                        />
                        <select
                          value={m.status}
                          onChange={(e) => handleUpdateMentor(m.id, { status: e.target.value })}
                          className="input-refined px-2 py-1 text-xs"
                        >
                          <option value="可带教">可带教</option>
                          <option value="暂停带教">暂停带教</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleOpenEditMentor(m)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:border-indigo-300 text-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                          title="编辑导师完整档案（姓名/项目/校区/等级/上限/状态）"
                        >
                          <Pencil className="w-3 h-3" /> 编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setErr("");
                            setMsg("");
                            setDeleteTarget(m);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold cursor-pointer whitespace-nowrap"
                          title={
                            m.activeCount > 0
                              ? "该导师名下尚有在带新师，需先转派后方可删除"
                              : "删除该导师档案（需先解除在带新师与关联账号）"
                          }
                        >
                          <Trash2 className="w-3 h-3" /> 删除
                        </button>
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
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                        <div>
                          <strong>超期未交磨课/督课记录：</strong>
                          {m.overdueMentees
                            .map(
                              (t) =>
                                `${t.name}(第${t.onboardWeeks}周·门槛${t.thresholdDays}天·上次:${t.lastLogDate})`
                            )
                            .join("、")}
                        </div>
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleRemindOverdueMentor(m)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                        >
                          一键催办
                        </button>
                      )}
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
              {!filteredMentors.length && (
                <div className="md:col-span-2 card-surface p-10 text-center text-sm text-slate-400">
                  当前校区/项目条件下暂无导师，请调整筛选条件
                </div>
              )}
            </div>
        </div>
      )}

      {/* Tab 3: Pending Dynamic Teaching Alerts */}
      {tab === "alerts" && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <BellRing className="w-4 h-4 text-amber-600" />
              需关注与跨权限协助（{pendingAlerts.length}）
            </h2>
            <span className="text-xs text-slate-500">
              包含导师主动发起的跨角色协助需求，及系统客观触发的自动亮灯提醒，消除前可一站协同
            </span>
          </div>
          {pendingAlerts.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              当前暂无待协助或自动亮灯提醒
            </div>
          ) : (
            <div className="space-y-3">
              {pendingAlerts.map((al) => (
                <div
                  key={al.id}
                  className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/teachers/${al.teacher.id}?tab=mentor`}
                        className="font-bold text-slate-900 text-sm hover:text-indigo-600"
                      >
                        {al.teacher.name}
                      </Link>
                      <span className="px-2 py-0.5 rounded bg-white border border-amber-200 text-amber-800 font-semibold">
                        {al.teacher.project}
                      </span>
                      {al.assistType && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-semibold">
                          需协助：{al.assistType}
                        </span>
                      )}
                      {al.autoAlertReason && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                          自动亮灯：{al.autoAlertReason}
                        </span>
                      )}
                      <span className="text-slate-500">
                        {al.logType} · {al.courseLevel} · 上报导师：{al.authorName} ({al.logDate})
                      </span>
                    </div>
                  </div>
                  {al.improvements && (
                    <div className="text-amber-950 bg-white/80 p-2.5 rounded-lg border border-amber-100">
                      <strong>暴露问题 / 协同说明：</strong>
                      {al.improvements}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={alertNoteMap[al.id] || ""}
                      onChange={(e) =>
                        setAlertNoteMap({ ...alertNoteMap, [al.id]: e.target.value })
                      }
                      placeholder="选填：补充企微/教研协同记录（留空仅记录解除操作）..."
                      className="input-refined flex-1 px-3 py-1.5 text-xs bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleResolveAlert(al.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                    >
                      标记已协助 / 消除亮灯
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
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
                    {m.avgConversion != null ? `${m.avgConversion}%` : "-"}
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
              <label className="block text-xs font-semibold text-slate-600 mb-1">常驻校区</label>
              <select
                value={newMentor.campus}
                onChange={(e) => setNewMentor({ ...newMentor, campus: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                {campuses.map((c) => (
                  <option key={c} value={c}>{c}</option>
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

      {/* Edit Mentor Modal */}
      <ModalPortal open={Boolean(editTarget)} onClose={() => setEditTarget(null)}>
        {editTarget && (
          <form onSubmit={handleEditMentorSubmit} className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">编辑导师档案：{editTarget.name}</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">导师姓名 *</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
                <p className="text-[11px] text-slate-400 mt-1">改名后将同步反写其名下新师档案的带教导师名</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">归属项目</label>
                <select
                  value={editForm.project}
                  onChange={(e) => setEditForm({ ...editForm, project: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                >
                  {projects.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">常驻校区</label>
                <select
                  value={editForm.campus}
                  onChange={(e) => setEditForm({ ...editForm, campus: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                >
                  <option value="">未设校区</option>
                  {campuses.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">导师等级</label>
                <select
                  value={editForm.level}
                  onChange={(e) => setEditForm({ ...editForm, level: e.target.value })}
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
                  value={editForm.maxCapacity}
                  onChange={(e) =>
                    setEditForm({ ...editForm, maxCapacity: Number(e.target.value) })
                  }
                  className="input-refined w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">带教状态</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                >
                  <option value="可带教">可带教</option>
                  <option value="暂停带教">暂停带教</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">擅长领域</label>
              <input
                value={editForm.specialty}
                onChange={(e) => setEditForm({ ...editForm, specialty: e.target.value })}
                className="input-refined w-full px-3 py-2 text-sm"
                placeholder="如：低幼绘本 / 体验课转化"
              />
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

      {/* Delete Mentor Confirm Modal */}
      <ModalPortal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} maxWidth="max-w-md">
        {deleteTarget && (
          <div className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">确认删除导师？</h2>
            {deleteTarget.activeCount > 0 ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold space-y-1">
                <div>「{deleteTarget.name}」当前仍有 {deleteTarget.activeCount} 名在带新师，无法直接删除。</div>
                <div>请先在「导师库」卡片中将名下新师改派给其他导师后再删除。</div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <div>
                  即将删除导师「<strong>{deleteTarget.name}</strong>」（{deleteTarget.project} · {deleteTarget.level}）。
                </div>
                <div>
                  其历史带教关系将自动解除（新师档案的带教导师置空）；若该导师仍关联启用中的员工账号，删除将被拒绝。
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleDeleteMentor}
                disabled={deleteTarget.activeCount > 0}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
              >
                确认删除
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
