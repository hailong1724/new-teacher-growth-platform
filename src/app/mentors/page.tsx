"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  UserCog,
  Plus,
  RefreshCw,
  CheckCircle2,
  Award,
  BellRing,
  MapPin,
  Pencil,
  Trash2,
  ExternalLink,
  Clock,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { displayStageLabel } from "@/lib/ui-copy";
import { ProjectBadge, ProjectCohortTags, ScopeFilterBar, useScopedFilters } from "@/components/ui/ScopeBadges";
import { CAMPUSES, PROJECTS } from "@/lib/domain";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import {
  SegmentedTabs,
  BentoCard,
  StatusBadge,
  SelectField,
  InfoTip,
  SmoothDisclosure,
  EmptyState,
  ScoreStepper,
} from "@/components/ui/Primitives";

interface MentorRow {
  id: string;
  name: string;
  project: string;
  campus: string;
  level: string;
  specialty: string;
  maxCapacity: number;
  status: string;
  onlineProjects: string[];
  activeCount: number;
  activeMentees: Array<{
    id: string;
    name: string;
    project: string;
    targetCampus?: string;
    stage: string;
    handoffStatus: "身份待关联" | "待签收" | "已签收";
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
  cohort?: { id: string; name: string; mode?: string | null; status?: string | null } | null;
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

const UNAVAILABLE_MENTOR_STATUSES = ["暂停带教", "暂休", "停用"] as const;

function isMentorUnavailableStatus(status: string): boolean {
  return UNAVAILABLE_MENTOR_STATUSES.includes(
    status as (typeof UNAVAILABLE_MENTOR_STATUSES)[number]
  );
}

function isMentorAvailable(m: MentorRow): boolean {
  return !!m.onlineProjects?.length && !isMentorUnavailableStatus(m.status) && m.activeCount < m.maxCapacity;
}

export default function MentorManagementPage() {
  const { user, can } = useAuth();
  const [tab, setTab] = useState<"unassigned" | "pool" | "alerts" | "stats">("unassigned");
  const [mentors, setMentors] = useState<MentorRow[]>([]);
  const [unassigned, setUnassigned] = useState<UnassignedTeacher[]>([]);
  const [logs, setLogs] = useState<AssignLog[]>([]);
  const [pendingAlerts, setPendingAlerts] = useState<PendingAlertRow[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [campuses, setCampuses] = useState<string[]>([...CAMPUSES]);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);
  const [mentorOverdueDaysLate, setMentorOverdueDaysLate] = useState(14);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [matchFilter, setMatchFilter] = useState<"all" | "sameProject" | "available">("all");
  const [alertNoteMap, setAlertNoteMap] = useState<Record<string, string>>({});
  const [campusFilter, setCampusFilter] = useState("");
  const { project: projectFilter, setProject: setProjectFilter } = useScopedFilters({
    userId: user?.id,
    allowedProjects: projects,
    syncCohort: false,
    allProjectValue: "",
  });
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
    project: string;
    currentMentor: string;
    currentMentorId: string;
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

  // Pairing confirmation modal
  const [pairModalTarget, setPairModalTarget] = useState<{
    teacher: UnassignedTeacher;
    mentor: MentorRow;
  } | null>(null);
  const [pairReason, setPairReason] = useState("");
  const [pairErr, setPairErr] = useState("");
  const [pairSubmitting, setPairSubmitting] = useState(false);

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
      setProjects(Array.isArray(cData.projects) && cData.projects.length ? cData.projects : [...PROJECTS]);
      if (Array.isArray(cData.campuses) && cData.campuses.length > 0) {
        setCampuses(cData.campuses);
      }
    });
  };

  useEffect(() => {
    load();
  }, []);

  const filteredUnassigned = unassigned.filter((t) => !projectFilter || t.project === projectFilter);
  const selectedTeacher = filteredUnassigned.find((t) => t.id === selectedTeacherId) ?? filteredUnassigned[0];

  const sortMentorsForTeacher = (t: UnassignedTeacher) => {
    return [...mentors].sort((a, b) => {
      const score = (m: MentorRow) => {
        const sameProj = m.project === t.project ? 2 : 0;
        const sameCampus =
          t.targetCampus && m.campus && m.campus === t.targetCampus ? 1 : 0;
        const available = isMentorAvailable(m) ? 4 : 0;
        return available + sameProj + sameCampus;
      };
      return score(b) - score(a);
    });
  };

  const handlePairSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairModalTarget || pairSubmitting) return;
    const { teacher, mentor } = pairModalTarget;
    const isCrossProject = mentor.project !== teacher.project;
    const reason = pairReason.trim();
    if (isCrossProject && !reason) {
      setPairErr("跨项目借调导师必须填写借调说明");
      return;
    }
    setErr("");
    setPairErr("");
    setMsg("");
    setPairSubmitting(true);
    try {
      const res = await fetch("/api/mentors/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: teacher.id,
          mentorId: mentor.id,
          previousMentorId: null,
          reason: isCrossProject ? reason : reason || "新师初始分配",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPairErr(data.error || "配对失败");
        if (res.status === 409) load();
        return;
      }
      setPairModalTarget(null);
      setPairReason("");
      setPairErr("");
      setMsg(data.unchanged ? "已是这位导师，无需重复分配。" : `配对成功！已为「${teacher.name}」匹配导师「${mentor.name}」。`);
      load();
    } catch {
      setPairErr("网络异常，配对未能提交，请稍后重试");
    } finally {
      setPairSubmitting(false);
    }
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
    setMsg("已记录本次协同支持，并消除了对应的系统提醒");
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
      setErr(data.error || "发送温和提醒失败");
      return;
    }
    setMsg(
      `已温和提醒 ${m.name} 关注带教记录更新（${data.notifiedUser ? "站内信 + " : ""}群机器人规则已触发）`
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
        previousMentorId: reassignTarget.currentMentorId,
        reason: reassignForm.reason,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "改派失败");
      if (res.status === 409) { setReassignForm({ ...reassignForm, mentorId: "" }); load(); }
      return;
    }
    setReassignTarget(null);
    setReassignForm({ mentorId: "", reason: "" });
    setMsg(data.unchanged ? "已是这位导师，无需重复改派。" : `已将 ${reassignTarget.teacherName} 改派给 ${data.mentorName} 并记入配对记录`);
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

  const offlineAssignments = mentors.flatMap(m => m.activeMentees)
    .filter(t => (!projectFilter || t.project === projectFilter) && t.handoffStatus === "身份待关联").length;
  const remainingSlots = mentors.filter(m => !projectFilter || m.onlineProjects?.includes(projectFilter)).reduce(
    (sum, m) => sum + (isMentorAvailable(m) ? m.maxCapacity - m.activeCount : 0),
    0
  );
  const poolCampuses = Array.from(
    new Set(mentors.map((m) => m.campus?.trim() || "").filter(Boolean))
  ).sort();
  const filteredMentors = mentors.filter(
    (m) =>
      (!campusFilter || (m.campus?.trim() || "") === campusFilter) &&
      (!projectFilter || m.project === projectFilter)
  );
  const totalOverdue = filteredMentors.reduce((sum, m) => sum + m.overdueMentees.length, 0);
  const candidateMentors = selectedTeacher
    ? sortMentorsForTeacher(selectedTeacher).filter((m) => {
        if (!m.onlineProjects?.includes(selectedTeacher.project)) return false;
        if (matchFilter === "sameProject") return m.project === selectedTeacher.project;
        if (matchFilter === "available") return isMentorAvailable(m);
        return true;
      })
    : [];

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <UserCog className="w-6 h-6 text-brand" />
            导师团队与带教配对
          </h1>
          <p className="text-sm text-secondary mt-1">
            帮每位通过终试的新师找到最合拍的带教导师，并及时给正在带教的导师提供支持。
          </p>
        </div>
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
        <div
          role="status"
          className="p-3 rounded-xl surface-growth-soft text-xs font-semibold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div role="alert" className="p-3 rounded-xl surface-danger-soft text-xs font-semibold">
          {err}
        </div>
      )}

      {/* Segmented Tabs */}
      <SegmentedTabs
        value={tab}
        onChange={(k) => setTab(k)}
        ariaLabel="导师团队与带教配对功能分区"
        options={[
          { value: "unassigned", label: "待配对新师", badge: filteredUnassigned.length || undefined },
          {
            value: "pool",
            label: "导师团队",
            badge: totalOverdue ? `${totalOverdue} 待关怀` : undefined,
          },
          { value: "alerts", label: "带教协同支持", badge: pendingAlerts.length || undefined },
          { value: "stats", label: "带教成长回顾" },
        ]}
      />

      {(tab === "unassigned" || tab === "pool") && (
        <ScopeFilterBar
          projects={projects}
          projectValue={projectFilter}
          onProjectChange={setProjectFilter}
          allProjectValue=""
          allProjectLabel="全部项目"
          onResetAll={() => {
            setProjectFilter("");
            setCampusFilter("");
          }}
          extraRight={tab === "pool" && (
            <>
              <SelectField
                aria-label="按校区筛选导师"
                value={campusFilter}
                onChange={(e) => setCampusFilter(e.target.value)}
                wrapperClassName="max-w-full"
                className="!w-auto max-w-full !py-1.5 text-xs font-medium"
              >
                <option value="">全部校区</option>
                {poolCampuses.map((c) => <option key={c} value={c}>{c}</option>)}
              </SelectField>
              {campusFilter && !projectFilter && (
                <button type="button" className="text-brand text-xs font-bold" onClick={() => setCampusFilter("")}>
                  恢复查看全部
                </button>
              )}
            </>
          )}
        />
      )}

      {/* Tab 1: Two-Column Visual Mentor Pairing Workbench */}
      {tab === "unassigned" && (
        <div className="space-y-5">
          {/* Capacity bar */}
          <BentoCard padding="sm" className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-secondary">
              待配对新师 <strong>{filteredUnassigned.length}</strong> 位 · {projectFilter || "全部项目"}导师可在线签收名额{" "}
              <strong>{remainingSlots}</strong> 个
            </span>
            {filteredUnassigned.length > remainingSlots && (
              <StatusBadge
                tone="warm"
                label="待配对新师多于可承接名额，可考虑跨项目借调或适当扩充导师团队"
              />
            )}
          </BentoCard>

          {offlineAssignments > 0 && (
            <div className="surface-warm-soft rounded-xl border p-3 text-sm">
              另有 {offlineAssignments} 位新师已预排，导师身份或项目分工待核对。
              请管理员关联现有员工并确认导师分工，或在
              <button type="button" className="font-semibold underline cursor-pointer" onClick={() => setTab("pool")}>导师库</button>改派。
            </div>
          )}

          {filteredUnassigned.length === 0 ? (
            <BentoCard padding="lg">
              <EmptyState
                illustration="caught-up"
                title={projectFilter ? "该项目暂无待配对新师" : "暂无未配对的新师"}
                description={projectFilter ? "可以切换项目或恢复查看全部。" : "后续有新师通过终试后会自动出现在这里。"}
              />
            </BentoCard>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-5">
              {/* Left Column: pick a teacher */}
              <div className="space-y-3">
                <h2 className="font-bold text-sm">1. 选择一位待配对的新师</h2>
                <div className="space-y-2.5">
                  {filteredUnassigned.map((t) => {
                    const active = t.id === selectedTeacher?.id;
                    return (
                      <div
                        key={t.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={active}
                        onClick={() => setSelectedTeacherId(t.id)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedTeacherId(t.id);
                          }
                        }}
                        style={active ? { borderColor: "var(--brand-color)" } : undefined}
                        className={`w-full text-left p-4 rounded-xl border cursor-pointer motion-safe:transition-colors space-y-2 ${
                          active ? "surface-brand-soft" : "card-surface hover:border-(--brand-color)"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">{t.name}</span>
                          <Link
                            href={`/teachers/${t.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-brand inline-flex items-center gap-0.5 text-xs font-semibold hover:underline"
                            aria-label={`查看 ${t.name} 的新师档案`}
                          >
                            档案 <ExternalLink className="w-3 h-3" />
                          </Link>
                          <ProjectCohortTags project={t.project} cohort={t.cohort} size="xs"
                            className="max-w-full [&>span]:max-w-full [&>span]:whitespace-normal [&>span]:wrap-anywhere" />
                          <span className="text-xs text-secondary">{t.classRole}</span>
                          {t.targetCampus && (
                            <StatusBadge tone="success" label={`意向校区：${t.targetCampus}`} />
                          )}
                          <span className="text-muted text-xs">{displayStageLabel(t.stage, "staff")}</span>
                        </div>
                        {t.preService?.first4WeeksFocus && (
                          <div className="text-xs surface-warm-soft rounded-lg p-2.5 leading-relaxed">
                            <strong>前 4 周带教重点：</strong>
                            {t.preService.first4WeeksFocus}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: pick the best-matched mentor */}
              {selectedTeacher && (
                <div className="space-y-3">
                  <h2 className="font-bold text-sm">
                    2. 为「{selectedTeacher.name}」挑选最合拍的导师
                  </h2>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="导师快捷筛选">
                    {(
                      [
                        { k: "all", label: "全部导师" },
                        { k: "sameProject", label: "仅看同项目" },
                        { k: "available", label: "仅看有空余名额" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.k}
                        type="button"
                        aria-pressed={matchFilter === f.k}
                        onClick={() => setMatchFilter(f.k)}
                        className={`px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer motion-safe:transition-colors ${
                          matchFilter === f.k
                            ? "surface-brand-soft border-(--brand-color)"
                            : "border-(--border-subtle) text-secondary hover:border-(--brand-color) hover:text-brand"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                    {candidateMentors.map((m) => {
                      const sameProj = m.project === selectedTeacher.project;
                      const sameCamp = Boolean(
                        selectedTeacher.targetCampus &&
                          m.campus &&
                          m.campus === selectedTeacher.targetCampus
                      );
                      const paused = isMentorUnavailableStatus(m.status);
                      const full = m.activeCount >= m.maxCapacity;
                      return (
                        <div key={m.id} className="card-surface p-4 space-y-3 flex flex-col">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold">{m.name}</span>
                            <StatusBadge tone="neutral" label={m.level} />
                            <ProjectBadge project={m.project} size="xs" />
                            {m.campus && (
                              <span className="inline-flex items-center gap-0.5 text-xs text-secondary">
                                <MapPin className="w-3 h-3" /> {m.campus}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {sameProj && sameCamp ? (
                              <StatusBadge tone="success" label="★ 同项目·同校区推荐" />
                            ) : sameProj ? (
                              <StatusBadge tone="brand" label="同项目匹配" />
                            ) : (
                              <StatusBadge tone="warm" label="跨项目借调" />
                            )}
                          </div>
                          <div className="text-xs text-secondary">
                            擅长：{m.specialty || "通用带教"}
                          </div>
                          {/* Visual capacity bar */}
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                              <span className="text-xs text-secondary">
                                当前带教 {m.activeCount} / {m.maxCapacity} 位
                              </span>
                              {paused ? (
                                <StatusBadge tone="warm" label={m.status} />
                              ) : full ? (
                                <StatusBadge tone="danger" label="名额已满" />
                              ) : (
                                <StatusBadge
                                  tone="success"
                                  label={`还可带 ${m.maxCapacity - m.activeCount} 位`}
                                />
                              )}
                            </div>
                            <div
                              className="w-full h-2 rounded-full bg-(--surface-subtle) overflow-hidden"
                              role="progressbar"
                              aria-label={`${m.name} 当前带教 ${m.activeCount} / ${m.maxCapacity} 位`}
                              aria-valuenow={m.activeCount}
                              aria-valuemin={0}
                              aria-valuemax={m.maxCapacity}
                            >
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.round((m.activeCount / m.maxCapacity) * 100)
                                  )}%`,
                                  background: full
                                    ? "var(--danger-text)"
                                    : "var(--brand-color)",
                                }}
                              />
                            </div>
                          </div>
                          <div className="text-xs text-muted">
                            {m.activeMentees.length
                              ? `正在带：${m.activeMentees.map((x) => x.name).join("、")}`
                              : "目前暂无在带新师"}
                          </div>
                          {m.overdueMentees.length > 0 && (
                            <div className="surface-warm-soft rounded-lg p-2.5 text-xs flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 shrink-0" /> 近期有待更新带教记录
                            </div>
                          )}
                          {canManage && (
                            <button
                              type="button"
                              disabled={paused || full}
                              onClick={() => {
                                setPairReason("");
                                setPairErr("");
                                setErr("");
                                setMsg("");
                                setPairModalTarget({ teacher: selectedTeacher, mentor: m });
                              }}
                              className="btn-primary-glow w-full px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              配对这位导师
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {!candidateMentors.length && (
                      <div className="xl:col-span-2">
                        <EmptyState
                          illustration="garden"
                          compact
                          title="当前筛选条件下暂无导师"
                          description="请切换筛选，或请管理员为现有员工关联导师档案、核对该项目的带教分工。"
                          className="card-surface rounded-xl"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Recent Pairing Audit Log */}
          <SmoothDisclosure summary="查看最近配对与调整记录">
            {logs.length === 0 ? (
              <EmptyState
                illustration="garden"
                compact
                title="暂无配对与调整记录"
                description="完成首次配对或改派后，变更记录会汇总在这里。"
                className="surface-subtle rounded-xl"
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {logs.map((l) => (
                  <div key={l.id} className="p-3 rounded-xl surface-subtle text-xs space-y-1">
                    <div className="font-semibold">
                      {l.teacher.name}{l.toMentorName ? ` → ${l.toMentorName}` : " · 已解除原带教安排"}
                      {l.fromMentor && (
                        <span className="text-brand ml-1">（原导师：{l.fromMentor}）</span>
                      )}
                    </div>
                    <div className="text-secondary">原因：{l.reason}</div>
                    <div className="text-muted text-[11px]">
                      操作人：{l.assignedBy} · {l.createdAt.slice(0, 10)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SmoothDisclosure>
        </div>
      )}

      {/* Tab 2: Mentor Pool & Gentle Care Reminders */}
      {tab === "pool" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl surface-subtle text-xs">
            <span className="text-secondary">
              符合条件 {filteredMentors.length} / {mentors.length} 位导师
            </span>
            <InfoTip
              triggerText="带教节奏提醒规则"
              content={
                <p>
                  入职前 4 周超过 {mentorOverdueDays} 天、第 5 周起超过 {mentorOverdueDaysLate}{" "}
                  天未记录磨课或督课时，系统会温和提示关注与关怀。
                </p>
              }
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredMentors.map((m) => {
              const full = m.activeCount >= m.maxCapacity;
              return (
                <div key={m.id} className="card-surface p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-base">{m.name}</span>
                        <StatusBadge tone="brand" label={m.level} />
                        <ProjectBadge project={m.project} size="xs" />
                        {m.campus && (
                          <span className="inline-flex items-center gap-0.5 text-xs text-secondary">
                            <MapPin className="w-3 h-3" /> {m.campus}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-secondary mt-1">
                        擅长：{m.specialty || "通用带教"}
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => handleOpenEditMentor(m)}
                          className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap"
                          title="编辑导师档案（姓名/项目/校区/等级/带教上限/状态）"
                        >
                          <Pencil className="w-3 h-3" /> 编辑档案
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setErr("");
                            setMsg("");
                            setDeleteTarget(m);
                          }}
                          className="btn-secondary inline-flex items-center gap-1 px-2 py-1.5 rounded-lg font-semibold whitespace-nowrap hover:border-(--danger-border) hover:text-(--danger-text)"
                          title={
                            m.activeCount > 0
                              ? "该导师名下尚有在带新师，需先转派后方可删除"
                              : "删除该导师档案（需先解除在带新师与关联账号）"
                          }
                        >
                          <Trash2 className="w-3 h-3" />
                          <span className="sr-only">删除导师 {m.name}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Load Bar */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs mb-1">
                      <span className="text-secondary">带教名额</span>
                      <span className="font-semibold">
                        {isMentorUnavailableStatus(m.status) ? (
                          <StatusBadge tone="warm" label={m.status} />
                        ) : !m.onlineProjects?.length ? (
                          <StatusBadge tone="warm" label="身份待关联" />
                        ) : full ? (
                          <StatusBadge tone="danger" label="名额已满" />
                        ) : (
                          <StatusBadge
                            tone="success"
                            label={`还可带 ${m.maxCapacity - m.activeCount} 位`}
                          />
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-secondary">当前带教</span>
                      <strong>
                        {m.activeCount} / {m.maxCapacity} 位
                      </strong>
                    </div>
                    <div
                      className="w-full h-2 rounded-full bg-(--surface-subtle) overflow-hidden"
                      role="progressbar"
                      aria-label={`${m.name} 当前带教 ${m.activeCount} / ${m.maxCapacity} 位`}
                      aria-valuenow={m.activeCount}
                      aria-valuemin={0}
                      aria-valuemax={m.maxCapacity}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round((m.activeCount / m.maxCapacity) * 100)
                          )}%`,
                          background: full ? "var(--danger-text)" : "var(--brand-color)",
                        }}
                      />
                    </div>
                  </div>

                  {/* Overdue gentle reminder */}
                  {m.overdueMentees.length > 0 && (
                    <div className="p-3 rounded-xl surface-warm-soft text-xs flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <strong>近期未更新带教记录：</strong>
                          {m.overdueMentees
                            .map(
                              (t) =>
                                `${t.name}（第${t.onboardWeeks}周 · 上次记录：${t.lastLogDate}）`
                            )
                            .join("、")}
                        </div>
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleRemindOverdueMentor(m)}
                          className="btn-secondary px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer"
                        >
                          温和提醒导师
                        </button>
                      )}
                    </div>
                  )}

                  {!m.onlineProjects?.length && !isMentorUnavailableStatus(m.status) && (
                    <p className="text-xs text-secondary">请管理员核对现有员工的导师身份、档案关联和项目分工。核对前不计入可在线签收名额。</p>
                  )}
                  {/* Active Mentees + Reassign */}
                  <div className="space-y-2">
                    {m.activeMentees.length === 0 ? (
                      <div className="text-xs text-muted">目前暂无在带新师</div>
                    ) : (
                      m.activeMentees.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between p-2.5 rounded-lg surface-subtle text-xs"
                        >
                          <div>
                            <Link
                              href={`/teachers/${t.id}`}
                              className="font-bold hover:text-brand hover:underline"
                            >
                              {t.name}
                            </Link>
                            <span className="text-muted ml-2">
                              {t.handoffStatus} · {t.stage === "待入职" ? "预排" : `第${t.onboardWeeks}周`} · 上次记录：{t.lastLogDate}
                            </span>
                          </div>
                          {canManage && (
                            <button
                              onClick={() => {
                                setErr("");
                                setMsg("");
                                setReassignForm({ mentorId: "", reason: "" });
                                setReassignTarget({
                                  teacherId: t.id,
                                  teacherName: t.name,
                                  project: t.project,
                                  currentMentor: m.name,
                                  currentMentorId: m.id,
                                });
                              }}
                              className="inline-flex items-center gap-1 text-brand hover:underline font-semibold cursor-pointer"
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
              <div className="md:col-span-2 card-surface p-10">
                <EmptyState
                  illustration="garden"
                  compact
                  title="当前校区/项目条件下暂无导师"
                  description="可调整筛选条件，或为团队补充导师。"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Mentorship Collaboration Support */}
      {tab === "alerts" && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <BellRing className="w-4 h-4 text-brand" />
              带教协同支持（{pendingAlerts.length}）
            </h2>
            <span className="text-xs text-secondary">
              当导师在带教中遇到需要教研、排班或主管一起帮忙的情况时，会汇总在这里。
            </span>
          </div>
          {pendingAlerts.length === 0 ? (
            <EmptyState
              illustration="caught-up"
              title="当前暂无待协同支持事项"
              description="导师提出协助需求或系统提醒时，会自动汇总在这里。"
            />
          ) : (
            <div className="space-y-3">
              {pendingAlerts.map((al) => (
                <div key={al.id} className="p-4 rounded-xl surface-warm-soft space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/teachers/${al.teacher.id}?tab=mentor`}
                        className="font-bold text-sm hover:underline"
                      >
                        {al.teacher.name}
                      </Link>
                      <ProjectBadge project={al.teacher.project} size="xs" />
                      {al.assistType && (
                        <StatusBadge tone="brand" label={`需协助：${al.assistType}`} />
                      )}
                      {al.autoAlertReason && (
                        <StatusBadge tone="warm" label={`系统提醒：${al.autoAlertReason}`} />
                      )}
                      <span className="text-secondary">
                        {al.logType} · {al.courseLevel} · 上报导师：{al.authorName} ({al.logDate})
                      </span>
                    </div>
                  </div>
                  {al.improvements && (
                    <div className="p-2.5 rounded-lg border border-(--border-subtle) bg-(--surface-card)">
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
                      placeholder="选填：补充协同支持记录（留空仅记录完成操作）..."
                      className="input-refined flex-1 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleResolveAlert(al.id)}
                      className="btn-primary-glow px-3.5 py-1.5 rounded-lg font-semibold cursor-pointer"
                    >
                      记录已支持并完成协同
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Growth Review Stats */}
      {tab === "stats" && (
        <div className="space-y-3">
          <p className="text-xs text-secondary">
            用于复盘各导师带教特长与配对参考，帮助团队持续沉淀带教方法。
          </p>
          <div className="card-surface overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-(--border-subtle) surface-subtle text-xs font-bold text-secondary">
                  <th className="py-3.5 px-5">导师</th>
                  <th className="py-3.5 px-4">归属项目</th>
                  <th className="py-3.5 px-4">累计带教</th>
                  <th className="py-3.5 px-4">当前在带</th>
                  <th className="py-3.5 px-4">已转正</th>
                  <th className="py-3.5 px-4">试用期内离职</th>
                  <th className="py-3.5 px-4">历史转正率</th>
                  <th className="py-3.5 px-5">所带新师平均转化率</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle) text-xs">
                {mentors.map((m) => (
                  <tr key={m.id} className="hover:bg-(--surface-hover)">
                    <td className="py-3.5 px-5 font-bold flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-brand" /> {m.name}
                    </td>
                    <td className="py-3.5 px-4"><ProjectBadge project={m.project} size="xs" /></td>
                    <td className="py-3.5 px-4 font-semibold">{m.totalMentored} 人</td>
                    <td className="py-3.5 px-4">{m.activeCount} / {m.maxCapacity}</td>
                    <td className="py-3.5 px-4 font-bold">{m.regularizedCount} 人</td>
                    <td className="py-3.5 px-4 font-bold">{m.churnedCount} 人</td>
                    <td className="py-3.5 px-4 font-bold">
                      {m.regularizationRate !== null ? `${m.regularizationRate}%` : "暂无完结样本"}
                    </td>
                    <td className="py-3.5 px-5 font-bold">
                      {m.avgConversion != null ? `${m.avgConversion}%` : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pairing Confirmation Modal */}
      <ModalPortal
        open={Boolean(pairModalTarget)}
        onClose={() => {
          setPairModalTarget(null);
          setPairReason("");
          setPairErr("");
        }}
        maxWidth="max-w-md"
      >
        {pairModalTarget && (
          <form onSubmit={handlePairSubmit} className="space-y-4">
            <h2 className="text-lg font-extrabold">确认带教配对</h2>
            {pairErr && (
              <div role="alert" className="p-3 rounded-xl surface-danger-soft text-xs font-semibold">
                {pairErr}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl surface-brand-soft p-4 text-sm font-bold">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {pairModalTarget.teacher.name}
                <ProjectBadge project={pairModalTarget.teacher.project} size="xs" />
              </span>
              <span aria-hidden="true" className="text-brand">
                ⇄
              </span>
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {pairModalTarget.mentor.name}
                <ProjectBadge project={pairModalTarget.mentor.project} size="xs" />
              </span>
            </div>
            {pairModalTarget.teacher.preService?.first4WeeksFocus && (
              <div className="rounded-xl surface-warm-soft p-3 text-xs leading-relaxed">
                <strong>即将同步给导师的前 4 周带教重点：</strong>
                {pairModalTarget.teacher.preService.first4WeeksFocus}
              </div>
            )}
            <p className="text-xs text-secondary leading-relaxed">
              确认后将为新师预留名额，导师还需在工作台签收交接。预排不代表已入职。
            </p>
            {pairModalTarget.mentor.project !== pairModalTarget.teacher.project ? (
              <div>
                <div className="surface-warm-soft mb-3 flex flex-wrap items-center gap-2 rounded-xl p-3 text-xs font-semibold">
                  跨项目借调
                  <ProjectBadge project={pairModalTarget.teacher.project} size="xs" />
                  ⇄
                  <ProjectBadge project={pairModalTarget.mentor.project} size="xs" />
                </div>
                <label
                  htmlFor="pair-reason"
                  className="block text-xs font-semibold text-secondary mb-1"
                >
                  跨项目借调说明 *
                </label>
                <textarea
                  id="pair-reason"
                  required
                  rows={3}
                  value={pairReason}
                  onChange={(e) => setPairReason(e.target.value)}
                  placeholder="请说明为何借调跨项目导师，方便后续协同与交接..."
                  className="input-refined w-full px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="pair-reason"
                  className="block text-xs font-semibold text-secondary mb-1"
                >
                  配对记录备注（选填，将记入配对变更日志，新师在档案日志中亦可见）
                </label>
                <textarea
                  id="pair-reason"
                  rows={2}
                  value={pairReason}
                  onChange={(e) => setPairReason(e.target.value)}
                  placeholder="例如：同校区同项目就近带教，便于线下磨课交流..."
                  className="input-refined w-full px-3 py-2 text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPairModalTarget(null);
                  setPairReason("");
                }}
                className="btn-secondary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={pairSubmitting}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                {pairSubmitting ? "配对中..." : "确认配对"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* Add Mentor Modal */}
      <ModalPortal open={showAdd} onClose={() => setShowAdd(false)}>
        <form onSubmit={handleAddMentor} className="space-y-4">
          <h2 className="text-lg font-extrabold">新增带教导师</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">导师姓名 *</label>
              <input
                required
                value={newMentor.name}
                onChange={(e) => setNewMentor({ ...newMentor, name: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <SelectField
              label="归属项目"
              value={newMentor.project}
              onChange={(e) => setNewMentor({ ...newMentor, project: e.target.value })}
              className="w-full px-3 py-2"
            >
              {projects.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </SelectField>
            <SelectField
              label="常驻校区"
              value={newMentor.campus}
              onChange={(e) => setNewMentor({ ...newMentor, campus: e.target.value })}
              className="w-full px-3 py-2"
            >
              {campuses.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </SelectField>
            <SelectField
              label="导师等级"
              value={newMentor.level}
              onChange={(e) => setNewMentor({ ...newMentor, level: e.target.value })}
              className="w-full px-3 py-2"
            >
              <option value="精英导师">精英导师</option>
              <option value="资深导师">资深导师</option>
              <option value="认证导师">认证导师</option>
            </SelectField>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">同时带教上限</label>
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
            <label className="block text-xs font-semibold text-secondary mb-1">擅长领域</label>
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
              className="btn-secondary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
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
            {err && <p role="alert" className="surface-danger-soft rounded-xl p-3 text-sm">{err}</p>}
            <h2 className="text-lg font-extrabold">
              更换带教导师：{reassignTarget.teacherName}
            </h2>
            <div className="text-xs text-secondary">
              当前导师：<strong>{reassignTarget.currentMentor}</strong>
              <span className="ml-1">· 更换后将自动交接历史带教记录给新导师</span>
            </div>
            <SelectField
              label="新带教导师 *"
              required
              value={reassignForm.mentorId}
              onChange={(e) => setReassignForm({ ...reassignForm, mentorId: e.target.value })}
              className="w-full px-3 py-2 text-sm"
            >
              <option value="">请选择新导师...</option>
              {mentors
                .filter((m) => m.id !== reassignTarget.currentMentorId && m.onlineProjects?.includes(reassignTarget.project))
                .map((m) => (
                  <option
                    key={m.id}
                    value={m.id}
                    disabled={isMentorUnavailableStatus(m.status) || m.activeCount >= m.maxCapacity}
                  >
                    {m.name}（{m.project} · {m.activeCount}/{m.maxCapacity}人）
                  </option>
                ))}
            </SelectField>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">改派原因 *</label>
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
                className="btn-secondary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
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
            {err && <p role="alert" className="surface-danger-soft rounded-xl p-3 text-sm">{err}</p>}
            <h2 className="text-lg font-extrabold">编辑导师档案：{editTarget.name}</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">导师姓名 *</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                />
                <p className="text-[11px] text-muted mt-1">改名后将同步反写其名下新师档案的带教导师名</p>
              </div>
              <SelectField
                label="归属项目"
                value={editForm.project}
                onChange={(e) => setEditForm({ ...editForm, project: e.target.value })}
                className="w-full px-3 py-2"
              >
                {projects.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </SelectField>
              <SelectField
                label="常驻校区"
                value={editForm.campus}
                onChange={(e) => setEditForm({ ...editForm, campus: e.target.value })}
                className="w-full px-3 py-2"
              >
                <option value="">未设校区</option>
                {campuses.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </SelectField>
              <SelectField
                label="导师等级"
                value={editForm.level}
                onChange={(e) => setEditForm({ ...editForm, level: e.target.value })}
                className="w-full px-3 py-2"
              >
                <option value="精英导师">精英导师</option>
                <option value="资深导师">资深导师</option>
                <option value="认证导师">认证导师</option>
              </SelectField>
              <SelectField
                label="带教状态"
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className="w-full px-3 py-2"
              >
                <option value="可带教">可带教</option>
                <option value="暂停带教">暂停带教</option>
              </SelectField>
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">擅长领域</label>
                <input
                  value={editForm.specialty}
                  onChange={(e) => setEditForm({ ...editForm, specialty: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-sm"
                  placeholder="如：低幼绘本 / 体验课转化"
                />
              </div>
            </div>
            <ScoreStepper
              label="同时带教上限"
              hint="位"
              min={1}
              max={8}
              value={editForm.maxCapacity}
              onChange={(v) => setEditForm({ ...editForm, maxCapacity: v === "" ? 1 : v })}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="btn-secondary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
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
            <h2 className="text-lg font-extrabold">确认删除导师？</h2>
            {deleteTarget.activeCount > 0 ? (
              <div className="p-3 rounded-xl surface-danger-soft text-xs font-semibold space-y-1">
                <div>「{deleteTarget.name}」当前仍有 {deleteTarget.activeCount} 名在带新师，无法直接删除。</div>
                <div>请先在「导师团队」卡片中将名下新师改派给其他导师后再删除。</div>
              </div>
            ) : (
              <div className="p-3 rounded-xl surface-subtle text-xs text-secondary space-y-1">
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
                className="btn-secondary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleDeleteMentor}
                disabled={deleteTarget.activeCount > 0}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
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
