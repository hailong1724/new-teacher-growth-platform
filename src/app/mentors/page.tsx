"use client";

import { MentorAlertResolution } from "@/components/mentors/MentorAlertResolution";

import { useWorkItemNavigation } from "@/components/useWorkItemNavigation";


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
  Search,
  Upload,
} from "lucide-react";
import { ContextualImportModal } from "@/components/ContextualImportModal";
import { allowedImportKinds } from "@/lib/rbac";
import { useAuth } from "@/components/AuthContext";
import { displayInspectionConclusionLabel, displayStageLabel } from "@/lib/ui-copy";
import { ProjectBadge, ProjectCohortTags, ScopeFilterBar, useScopedFilters } from "@/components/ui/ScopeBadges";
import { CohortPicker } from "@/components/ui/CohortPicker";
import MentorSelectPopover from "@/components/mentors/MentorSelectPopover";
import { filterCohortsByProject, type CohortPickerOption } from "@/lib/cohort-picker";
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
    onboardDate?: string | null;
    mentorshipLogCount?: number;
    mentoringStartDate?: string | null;
    halfYearStatus?: "已满半年" | "半年内" | "待入职" | string;
    latestConversionRate?: number | null;
    handoffStatus: "身份待关联" | "待签收" | "已签收";
    onboardWeeks: number;
    lastLogDate: string;
    latestInspectionConclusion?: string | null;
    latestInspectionDate?: string | null;
    inspectionCount?: number;
    isPotentialModel?: boolean;
    topStrengthCapabilities?: string[];
    topFocusCapabilities?: string[];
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
  started: boolean;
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
const LOGS_PAGE_SIZE = 20;

function isMentorUnavailableStatus(status: string): boolean {
  return UNAVAILABLE_MENTOR_STATUSES.includes(
    status as (typeof UNAVAILABLE_MENTOR_STATUSES)[number]
  );
}

function isMentorAvailable(m: MentorRow): boolean {
  return !!m.onlineProjects?.length && !isMentorUnavailableStatus(m.status) && m.activeCount < m.maxCapacity;
}

export default function MentorManagementPage() {
  return <React.Suspense fallback={<p className="p-6 text-sm text-secondary">正在加载工作台…</p>}>
    <MentorManagement/>
  </React.Suspense>;
}

function MentorManagement() {
  const { user, can } = useAuth();
  type MentorTab = "overview" | "unassigned" | "pool" | "alerts" | "stats";
  const [tab, setTab] = useState<MentorTab>("overview");
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [mentors, setMentors] = useState<MentorRow[]>([]);
  const [unassigned, setUnassigned] = useState<UnassignedTeacher[]>([]);
  const [logs, setLogs] = useState<AssignLog[]>([]);
  const [logsPage, setLogsPage] = useState(1);
  const [logsTotal, setLogsTotal] = useState(0);
  const { params: taskParams, visitKey } = useWorkItemNavigation();
  const requestedTab = taskParams.get("tab");
  const assignmentTask = requestedTab === "unassigned" && taskParams.get("stage") === "onboarded";
  const [pendingAlerts, setPendingAlerts] = useState<PendingAlertRow[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [allCohorts, setAllCohorts] = useState<CohortPickerOption[]>([]);
  const [campuses, setCampuses] = useState<string[]>([...CAMPUSES]);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);
  const [mentorOverdueDaysLate, setMentorOverdueDaysLate] = useState(14);
  const [teacherSearch, setTeacherSearch] = useState("");
  const [overviewMentor, setOverviewMentor] = useState("全部");
  const [overviewHalfYear, setOverviewHalfYear] = useState<
    "全部" | "已满半年" | "半年内" | "待入职"
  >("全部");
  const [overviewSearch, setOverviewSearch] = useState("");
  const [cohortFilter, setCohortFilter] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | "onboarded" | "pending">("all");
  const [unassignedPage, setUnassignedPage] = useState(1);
  const [rowMentorMap, setRowMentorMap] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchMentorId, setBatchMentorId] = useState("");
  const [batchReason, setBatchReason] = useState("");
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [batchErr, setBatchErr] = useState("");
  const [campusFilter, setCampusFilter] = useState("");
  const { project: projectFilter, setProject: setProjectFilter } = useScopedFilters({
    userId: user?.id,
    allowedProjects: projects,
    syncCohort: false,
    allProjectValue: "",
    disableProjectMemory: assignmentTask,
  });
  useEffect(() => {
    if (
      requestedTab === "overview" ||
      requestedTab === "unassigned" ||
      requestedTab === "alerts" ||
      requestedTab === "pool" ||
      requestedTab === "stats"
    ) {
      setTab(requestedTab);
    }
    if (assignmentTask) {
      setTab("unassigned");
      setProjectFilter("");
      setCohortFilter("");
      setStageFilter("onboarded");
      setTeacherSearch("");
      setUnassignedPage(1);
      setSelectedIds([]);
    }
    // 仅重新进入待办时重置，保留当前页手动选择的筛选条件。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignmentTask, requestedTab, visitKey]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const canImportMetrics = allowedImportKinds(can).includes("metrics");
  const [showImportModal, setShowImportModal] = useState(false);

  // Add mentor modal
  const [showAdd, setShowAdd] = useState(false);
  const [addErr, setAddErr] = useState("");
  const [addSubmitting, setAddSubmitting] = useState(false);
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

  const load = (page: number = logsPage) => {
    setLoadError("");
    Promise.all([
      fetch(`/api/mentors?logsPage=${page}&logsPageSize=${LOGS_PAGE_SIZE}`).then(async (r) => {
        if (!r.ok) throw new Error("mentors");
        return r.json();
      }),
      fetch("/api/config").then(async (r) => {
        if (!r.ok) throw new Error("config");
        return r.json();
      }),
    ])
      .then(([mData, cData]) => {
        setMentors(mData.mentors || []);
        setUnassigned(mData.unassignedTeachers || []);
        setLogs(mData.assignmentLogs || []);
        setLogsTotal(
          typeof mData.assignmentLogsTotal === "number"
            ? mData.assignmentLogsTotal
            : (mData.assignmentLogs || []).length
        );
        if (typeof mData.assignmentLogsPage === "number") {
          setLogsPage(mData.assignmentLogsPage);
        }
        setPendingAlerts(mData.pendingAlerts || []);
        if (typeof mData.mentorOverdueDays === "number") {
          setMentorOverdueDays(mData.mentorOverdueDays);
        }
        if (typeof mData.mentorOverdueDaysLate === "number") {
          setMentorOverdueDaysLate(mData.mentorOverdueDaysLate);
        }
        setProjects(Array.isArray(cData.projects) && cData.projects.length ? cData.projects : [...PROJECTS]);
        if (Array.isArray(cData.cohorts)) {
          setAllCohorts(cData.cohorts);
        }
        if (Array.isArray(cData.campuses) && cData.campuses.length > 0) {
          setCampuses(cData.campuses);
        }
      })
      .catch(() => {
        setLoadError("暂时无法加载导师与待配对数据，请检查网络后重试。");
      })
      .finally(() => {
        setLoaded(true);
      });
  };

  useEffect(() => {
    load();
  }, []);

  const projectUnassigned = unassigned.filter((t) => !projectFilter || t.project === projectFilter);
  const unassignedCohortNameSet = new Set(
    projectUnassigned.map((t) => t.cohort?.name?.trim() || "").filter(Boolean)
  );
  const mentorCohortPickerOptions: CohortPickerOption[] = (() => {
    const map = new Map<string, CohortPickerOption>();
    for (const c of allCohorts) {
      if (unassignedCohortNameSet.has(c.name)) {
        map.set(c.name, c);
      }
    }
    for (const t of projectUnassigned) {
      const name = t.cohort?.name?.trim();
      if (name && !map.has(name)) {
        map.set(name, {
          id: t.cohort?.id || name,
          name,
          mode: t.cohort?.mode,
          status: t.cohort?.status,
          projects: [t.project],
        });
      }
    }
    return Array.from(map.values());
  })();
  const selectedCohortObj = mentorCohortPickerOptions.find((c) => c.id === cohortFilter);
  const activeCohortNameFilter = selectedCohortObj?.name || cohortFilter;
  const onboardedCount = projectUnassigned.filter((t) => t.started).length;
  const pendingCount = projectUnassigned.length - onboardedCount;
  const searchTerm = teacherSearch.trim().toLowerCase();
  const filteredUnassigned = projectUnassigned
    .filter((t) => {
      if (cohortFilter && (t.cohort?.name?.trim() || "") !== activeCohortNameFilter && (t.cohort?.id || "") !== cohortFilter) return false;
      if (stageFilter === "onboarded" && !t.started) return false;
      if (stageFilter === "pending" && t.started) return false;
      if (!searchTerm) return true;
      return [t.name, t.project, t.targetCampus, t.cohort?.name, t.classRole]
        .some((v) => v?.toLowerCase().includes(searchTerm));
    })
    .slice()
    .sort((a, b) => {
      const aOn = a.started ? 0 : 1;
      const bOn = b.started ? 0 : 1;
      return aOn - bOn;
    });

  const PAGE_SIZE = 15;
  const totalPages = Math.max(1, Math.ceil(filteredUnassigned.length / PAGE_SIZE));
  const safePage = Math.min(unassignedPage, totalPages);
  const pagedUnassigned = filteredUnassigned.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    if (!cohortFilter || mentorCohortPickerOptions.length === 0) return;
    const hit = mentorCohortPickerOptions.find((c) => c.id === cohortFilter || c.name === cohortFilter);
    if (!hit || (projectFilter && filterCohortsByProject([hit], projectFilter).length === 0)) {
      setCohortFilter("");
    }
  }, [projectFilter, cohortFilter, mentorCohortPickerOptions]);

  useEffect(() => {
    setUnassignedPage(1);
  }, [projectFilter, cohortFilter, stageFilter, teacherSearch]);

  const filteredUnassignedKey = filteredUnassigned.map((t) => t.id).join(",");
  useEffect(() => {
    const valid = new Set(filteredUnassignedKey ? filteredUnassignedKey.split(",") : []);
    setSelectedIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredUnassignedKey]);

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

  const selectedTeachers = filteredUnassigned.filter((t) => selectedIds.includes(t.id));
  const batchTargetProject =
    selectedTeachers.length > 0 &&
    selectedTeachers.every((t) => t.project === selectedTeachers[0].project)
      ? selectedTeachers[0].project
      : undefined;
  const batchProjectMatchedMentors = selectedTeachers.length
    ? mentors.filter(
        (m) =>
          !isMentorUnavailableStatus(m.status) &&
          selectedTeachers.every((t) => m.onlineProjects?.includes(t.project))
      )
    : [];
  const batchEligibleMentors = batchProjectMatchedMentors.filter(
    (m) => m.maxCapacity - m.activeCount >= selectedTeachers.length
  );
  const logsTotalPages = Math.max(1, Math.ceil(logsTotal / LOGS_PAGE_SIZE));
  const chosenBatchMentor =
    batchEligibleMentors.find((m) => m.id === batchMentorId) ?? batchEligibleMentors[0] ?? null;
  const batchNeedsReason = Boolean(
    chosenBatchMentor && selectedTeachers.some((t) => t.project !== chosenBatchMentor.project)
  );

  const handleBatchAssign = async () => {
    if (!canManage || !selectedTeachers.length || !chosenBatchMentor || batchSubmitting) return;
    const reason = batchReason.trim();
    if (batchNeedsReason && !reason) {
      setBatchErr("所选新师包含跨项目借调，必须填写借调说明");
      return;
    }
    setErr("");
    setMsg("");
    setBatchErr("");
    setBatchSubmitting(true);
    let okCount = 0;
    const failedNames: string[] = [];
    const succeededIds: string[] = [];
    try {
      for (const teacher of selectedTeachers) {
        const cross = chosenBatchMentor.project !== teacher.project;
        const res = await fetch("/api/mentors/assign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teacherId: teacher.id,
            mentorId: chosenBatchMentor.id,
            previousMentorId: null,
            reason: cross ? reason : reason || "新师批量分配",
          }),
        });
        if (res.ok) {
          okCount += 1;
          succeededIds.push(teacher.id);
        } else {
          const data = await res.json().catch(() => ({}));
          failedNames.push(`${teacher.name}（${data.error || "名额或状态受限"}）`);
        }
      }
      if (succeededIds.length) {
        window.dispatchEvent(new Event("work-items-changed"));
        setSelectedIds((prev) => prev.filter((id) => !succeededIds.includes(id)));
      }
      if (okCount > 0 && failedNames.length === 0) {
        setBatchReason("");
        setMsg(`已成功为 ${okCount} 位新师配对导师「${chosenBatchMentor.name}」。`);
      } else if (okCount > 0) {
        setMsg(`已为 ${okCount} 位新师配对「${chosenBatchMentor.name}」。`);
        setBatchErr(`其余未能配对：${failedNames.join("、")}`);
      } else {
        setBatchErr(`未能完成配对：${failedNames.join("、")}`);
      }
      setBatchConfirmOpen(false);
      load();
    } catch {
      setBatchConfirmOpen(false);
      setBatchErr("批量配对提交异常，请刷新后核对已配对结果。");
    } finally {
      setBatchSubmitting(false);
    }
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
      window.dispatchEvent(new Event("work-items-changed"));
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
    if (addSubmitting) return;
    setAddErr("");
    setAddSubmitting(true);
    try {
      const res = await fetch("/api/mentors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newMentor),
      });
      if (res.ok) {
        setShowAdd(false);
        setAddErr("");
        setNewMentor({
          name: "",
          project: projectFilter || projects[0] || PROJECTS[0],
          campus: (campuses[0] || CAMPUSES[0]) as string,
          level: "认证导师",
          specialty: "",
          maxCapacity: 3,
        });
        setMsg("已新增导师至资源池。如需导师在线签收与反馈，请在「系统设置 / 账号管理」中关联对应员工账号与项目分工。");
        load();
      } else {
        const data = await res.json().catch(() => ({}));
        setAddErr(data.error || "新增导师失败，请核对信息后重试。");
      }
    } catch {
      setAddErr("网络异常，暂时无法确认新增结果，请稍后重试。");
    } finally {
      setAddSubmitting(false);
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
  const filteredPendingAlerts = pendingAlerts.filter(
    (al) => !projectFilter || al.teacher.project === projectFilter
  );
  const filteredStatsMentors = mentors.filter(
    (m) => !projectFilter || m.project === projectFilter
  );
  const overviewAllRows = mentors.flatMap((m) =>
    m.activeMentees.map((mentee) => ({
      ...mentee,
      mentorName: m.name,
      mentorProject: m.project,
    }))
  );
  const overviewProjectRows = projectFilter
    ? overviewAllRows.filter((row) => row.project === projectFilter)
    : overviewAllRows;
  const overviewMentorOptions = Array.from(
    new Set(overviewProjectRows.map((row) => row.mentorName))
  ).sort((a, b) => a.localeCompare(b));
  const overviewKeyword = overviewSearch.trim().toLowerCase();
  const overviewFilteredRows = overviewProjectRows.filter((row) => {
    if (overviewMentor !== "全部" && row.mentorName !== overviewMentor) return false;
    if (overviewHalfYear !== "全部" && row.halfYearStatus !== overviewHalfYear) return false;
    if (!overviewKeyword) return true;
    return [row.name, row.project, row.mentorName, row.stage, row.handoffStatus]
      .map((value) => String(value ?? "").toLowerCase())
      .some((value) => value.includes(overviewKeyword));
  });
  const overviewStats = {
    total: overviewProjectRows.length,
    halfYear: overviewProjectRows.filter((row) => row.halfYearStatus === "已满半年").length,
    withinHalfYear: overviewProjectRows.filter((row) => row.halfYearStatus === "半年内").length,
    pendingHandoff: overviewProjectRows.filter((row) => row.handoffStatus === "待签收").length,
  };
  const totalOverdue = filteredMentors.reduce((sum, m) => sum + m.overdueMentees.length, 0);
  const onlineCapMentors = mentors
    .filter((m) => Boolean(m.onlineProjects?.length) && (!projectFilter || m.onlineProjects.includes(projectFilter)))
    .slice()
    .sort((a, b) => {
      const aFree = !isMentorUnavailableStatus(a.status) ? a.maxCapacity - a.activeCount : -1;
      const bFree = !isMentorUnavailableStatus(b.status) ? b.maxCapacity - b.activeCount : -1;
      return bFree - aFree;
    });

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <UserCog className="w-6 h-6 text-brand" />
            导师团队与带教配对
          </h1>
          <p className="text-sm text-secondary mt-1">
            先看全部在组新师的带教进度，再点对应分区完成配对、支持与新师调配。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canImportMetrics && (
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" /> 导入带班月报
            </button>
          )}
          {canManage && (
            <button
              onClick={() => {
                setAddErr("");
                setNewMentor((prev) => ({
                  ...prev,
                  project: projectFilter || projects[0] || PROJECTS[0],
                  campus: prev.campus || ((campuses[0] || CAMPUSES[0]) as string),
                }));
                setShowAdd(true);
              }}
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> 新增导师
            </button>
          )}
        </div>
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

      {loadError && (
        <div role="alert" className="p-3 rounded-xl surface-danger-soft text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
          <span>{loadError}</span>
          <button type="button" className="btn-secondary text-xs" onClick={() => load()}>重试</button>
        </div>
      )}

      {!loaded ? (
        <BentoCard as="section" ariaLabel="正在加载导师与配对数据">
          <p role="status" className="py-12 text-center text-sm text-secondary">正在加载导师团队与待配对新师…</p>
        </BentoCard>
      ) : (
      <>
      {/* Segmented Tabs */}
      <SegmentedTabs
        value={tab}
        onChange={(k) => setTab(k)}
        ariaLabel="导师团队与带教配对功能分区"
        options={[
          {
            value: "overview",
            label: "在组新师带教总览",
            badge: overviewStats.total || undefined,
          },
          { value: "unassigned", label: "待分配导师", badge: projectUnassigned.length || undefined },
          {
            value: "pool",
            label: "导师资源池",
            badge: totalOverdue ? `${totalOverdue} 待关怀` : undefined,
          },
          { value: "alerts", label: "待处理协同提醒", badge: filteredPendingAlerts.length || undefined },
          { value: "stats", label: "带教成效与调配记录" },
        ]}
      />

      {(tab === "overview" || tab === "unassigned" || tab === "pool" || tab === "alerts" || tab === "stats") && (
        <ScopeFilterBar
          projects={projects}
          projectValue={projectFilter}
          onProjectChange={setProjectFilter}
          allProjectValue=""
          allProjectLabel="全部项目"
          onResetAll={() => {
            setProjectFilter("");
            setCampusFilter("");
            setCohortFilter("");
            setStageFilter("all");
            setTeacherSearch("");
            setOverviewMentor("全部");
            setOverviewHalfYear("全部");
            setOverviewSearch("");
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
              {campusFilter && (
                <button type="button" className="text-brand text-xs font-bold cursor-pointer" onClick={() => setCampusFilter("")}>
                  重置校区
                </button>
              )}
            </>
          )}
        />
      )}

      {tab === "overview" && (
        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <BentoCard padding="sm" tone="brand">
              <div className="text-[11px] font-semibold text-secondary">在组总人数</div>
              <div className="mt-1 text-xl font-extrabold tabular-nums">
                {overviewStats.total}
              </div>
            </BentoCard>
            <BentoCard padding="sm" tone="growth">
              <div className="text-[11px] font-semibold text-secondary">已满半年</div>
              <div className="mt-1 text-xl font-extrabold tabular-nums">
                {overviewStats.halfYear}
              </div>
            </BentoCard>
            <BentoCard padding="sm">
              <div className="text-[11px] font-semibold text-secondary">半年内</div>
              <div className="mt-1 text-xl font-extrabold tabular-nums">
                {overviewStats.withinHalfYear}
              </div>
            </BentoCard>
            <BentoCard padding="sm" tone="warm">
              <div className="text-[11px] font-semibold text-secondary">待签收交接</div>
              <div className="mt-1 text-xl font-extrabold tabular-nums">
                {overviewStats.pendingHandoff}
              </div>
            </BentoCard>
          </div>

          <BentoCard className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold">在组新师带教总览</h2>
              <span className="text-[11px] text-muted tabular-nums">
                共 {overviewFilteredRows.length} / {overviewProjectRows.length} 位在组新师
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={overviewSearch}
                  onChange={(e) => setOverviewSearch(e.target.value)}
                  aria-label="搜索在组新师、项目或导师"
                  placeholder="搜索新师姓名、项目或导师"
                  className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <SelectField
                aria-label="按带教导师筛选"
                value={overviewMentor}
                onChange={(e) => setOverviewMentor(e.target.value)}
                wrapperClassName="max-w-full"
                className="!w-auto max-w-full !py-1.5 text-xs font-medium"
              >
                <option value="全部">全部导师</option>
                {overviewMentorOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </SelectField>
              <SelectField
                aria-label="按半年节点筛选"
                value={overviewHalfYear}
                onChange={(e) =>
                  setOverviewHalfYear(
                    e.target.value as "全部" | "已满半年" | "半年内" | "待入职"
                  )
                }
                wrapperClassName="max-w-full"
                className="!w-auto max-w-full !py-1.5 text-xs font-medium"
              >
                <option value="全部">全部半年节点</option>
                <option value="已满半年">已满半年</option>
                <option value="半年内">半年内</option>
                <option value="待入职">待入职</option>
              </SelectField>
            </div>

            {overviewFilteredRows.length === 0 ? (
              <EmptyState
                compact
                illustration="caught-up"
                title="当前范围暂无在组新师"
                description="调整项目、导师或半年节点筛选后再查看，或前往「待分配导师」完成配对。"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-(--border-subtle) surface-subtle text-secondary">
                      <th className="py-2.5 pr-2.5 font-bold whitespace-nowrap">姓名</th>
                      <th className="py-2.5 pr-2.5 font-bold whitespace-nowrap">项目</th>
                      <th className="py-2.5 pr-2.5 font-bold whitespace-nowrap">带教导师</th>
                      <th className="py-2.5 pr-2.5 font-bold whitespace-nowrap">入职与半年节点</th>
                      <th className="py-2.5 pr-2.5 font-bold whitespace-nowrap">带教进展</th>
                      <th className="py-2.5 pr-2.5 font-bold whitespace-nowrap">交接状态</th>
                      <th className="py-2.5 pr-2.5 font-bold whitespace-nowrap">课检与能力关注</th>
                      <th className="py-2.5 pr-2.5 font-bold whitespace-nowrap">体验课转化</th>
                      <th className="py-2.5 font-bold whitespace-nowrap">在岗阶段</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {overviewFilteredRows.map((row) => (
                      <tr key={`${row.mentorName}-${row.id}`} className="hover:bg-(--surface-hover)">
                        <td className="py-2.5 pr-2.5 whitespace-nowrap">
                          <Link
                            href={`/teachers/${row.id}?tab=mentor`}
                            className="font-bold text-(--page-text) hover:text-brand hover:underline"
                          >
                            {row.name}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-2.5 whitespace-nowrap">
                          <ProjectBadge project={row.project} size="xs" />
                        </td>
                        <td className="py-2.5 pr-2.5">
                          <div className="font-semibold whitespace-nowrap">{row.mentorName}</div>
                          <div className="mt-0.5 text-[10px] text-muted tabular-nums whitespace-nowrap">
                            {row.mentoringStartDate ? `始于 ${row.mentoringStartDate}` : "起始待核对"}
                          </div>
                        </td>
                        <td className="py-2.5 pr-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold tabular-nums whitespace-nowrap">
                              第 {row.onboardWeeks} 周
                            </span>
                            <StatusBadge
                              tone={
                                row.halfYearStatus === "已满半年"
                                  ? "success"
                                  : row.halfYearStatus === "半年内"
                                    ? "brand"
                                    : "neutral"
                              }
                              label={row.halfYearStatus || "待入职"}
                            />
                          </div>
                          {row.onboardDate && (
                            <div className="mt-0.5 text-[10px] text-muted tabular-nums whitespace-nowrap">
                              入职 {row.onboardDate}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-2.5">
                          <div className="font-semibold tabular-nums whitespace-nowrap">
                            {row.mentorshipLogCount ?? 0} 次记录
                          </div>
                          <div className="mt-0.5 text-[10px] text-muted tabular-nums whitespace-nowrap">
                            最近 {row.lastLogDate || "暂无"}
                          </div>
                        </td>
                        <td className="py-2.5 pr-2.5 whitespace-nowrap">
                          <StatusBadge
                            tone={
                              row.handoffStatus === "已签收"
                                ? "success"
                                : row.handoffStatus === "待签收"
                                  ? "warm"
                                  : "neutral"
                            }
                            label={row.handoffStatus || "待核对"}
                          />
                        </td>
                        <td className="py-2.5 pr-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {row.latestInspectionConclusion ? (
                              (() => {
                                const label = displayInspectionConclusionLabel(
                                  row.latestInspectionConclusion
                                );
                                const tone =
                                  label === "通过"
                                    ? "success"
                                    : label === "待复检"
                                      ? "warm"
                                      : label === "暂未通过"
                                        ? "danger"
                                        : "neutral";
                                return (
                                  <StatusBadge
                                    tone={tone}
                                    label={label}
                                    className="whitespace-nowrap"
                                  />
                                );
                              })()
                            ) : (
                              <span className="text-muted whitespace-nowrap">暂未课检</span>
                            )}
                            {row.isPotentialModel && (
                              <span className="surface-warm-soft inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap">
                                高潜模范
                              </span>
                            )}
                          </div>
                          {row.topFocusCapabilities?.length ? (
                            <div className="mt-1">
                              <span className="surface-warm-soft inline-block max-w-[180px] truncate rounded-md border px-1.5 py-0.5 text-[10px] align-middle">
                                待提升：{row.topFocusCapabilities.join("、")}
                              </span>
                            </div>
                          ) : row.topStrengthCapabilities?.length ? (
                            <div className="mt-1">
                              <span className="surface-growth-soft inline-block max-w-[180px] truncate rounded-md border px-1.5 py-0.5 text-[10px] align-middle">
                                优势：{row.topStrengthCapabilities.join("、")}
                              </span>
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-2.5 font-semibold tabular-nums whitespace-nowrap">
                          {row.latestConversionRate == null
                            ? "—"
                            : `${row.latestConversionRate}%`}
                        </td>
                        <td className="py-2.5 text-secondary whitespace-nowrap">
                          {displayStageLabel(row.stage)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </BentoCard>
        </div>
      )}

      {/* 手机和配对待办优先提供名单与操作，导师余量保留在下方。 */}
      {tab === "unassigned" && (
        <div className="flex min-w-0 flex-col gap-4">
          <p className="text-xs leading-5 text-secondary">待入职名单只显示本轮录用已确认的新师。找不到人时，请先由人力核对录用记录。</p>
          <BentoCard padding="sm" className={assignmentTask ? "order-1 space-y-3" : "space-y-3 max-lg:order-1"}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-(--page-text)">可在线签收导师余量</span>
                <span className="text-secondary">
                  待配对 <strong>{projectUnassigned.length}</strong> 位 · {projectFilter || "全部项目"}可签收空位{" "}
                  <strong>{remainingSlots}</strong> 个
                </span>
              </div>
              {projectUnassigned.length > remainingSlots && (
                <StatusBadge
                  tone="warm"
                  label="待配对新师多于可承接名额，可跨项目借调或扩充导师团队"
                />
              )}
            </div>

            {onlineCapMentors.length === 0 ? (
              <p className="text-xs text-secondary">
                当前项目暂未查到可在线签收的导师，请联系管理员在账号管理中关联导师身份与项目分工。
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {onlineCapMentors.map((m) => {
                  const paused = isMentorUnavailableStatus(m.status);
                  const full = m.activeCount >= m.maxCapacity;
                  const pct = Math.min(100, Math.round((m.activeCount / Math.max(1, m.maxCapacity)) * 100));
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-(--border-subtle) bg-(--surface-card) px-3 py-2.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-bold text-(--page-text)">{m.name}</span>
                          <ProjectBadge project={m.project} size="xs" />
                        </div>
                        {paused ? (
                          <StatusBadge tone="warm" label={m.status} className="whitespace-nowrap" />
                        ) : full ? (
                          <StatusBadge tone="danger" label="已满" className="whitespace-nowrap" />
                        ) : (
                          <StatusBadge
                            tone="success"
                            label={`空 ${m.maxCapacity - m.activeCount} 位`}
                            className="whitespace-nowrap"
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="report-bar-track flex-1">
                          <div
                            className={`h-full rounded-full ${full ? "report-bar-danger" : "report-bar-brand"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-secondary">
                          {m.activeCount}/{m.maxCapacity}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                        <span className="truncate" title={m.activeMentees.map((x) => x.name).join("、")}>
                          {m.activeMentees.length
                            ? `在带：${m.activeMentees.map((x) => x.name).join("、")}`
                            : "暂无在带新师"}
                        </span>
                        {m.campus && <span className="shrink-0">{m.campus}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </BentoCard>

          {offlineAssignments > 0 && (
            <div className="surface-warm-soft rounded-xl border p-3 text-sm">
              另有 {offlineAssignments} 位新师已预排，导师身份或项目分工待核对。
              请管理员关联现有员工并确认导师分工，或在
              <button type="button" className="font-semibold underline cursor-pointer" onClick={() => setTab("pool")}>导师库</button>改派。
            </div>
          )}

          {projectUnassigned.length === 0 ? (
            <BentoCard padding="lg">
              <EmptyState
                illustration="caught-up"
                title={projectFilter ? "该项目暂无待配对新师" : "暂无未配对的新师"}
                description={projectFilter ? "可以切换项目或恢复查看全部。" : "本轮录用确认后，待配对的新师会出现在这里。"}
              />
            </BentoCard>
          ) : (
            <BentoCard className="space-y-3">
              {/* Filter & Search Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {(
                    [
                      { k: "all", label: `全部 (${projectUnassigned.length})` },
                      { k: "onboarded", label: `已入职 (${onboardedCount})` },
                      { k: "pending", label: `待确认入职 (${pendingCount})` },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.k}
                      type="button"
                      aria-pressed={stageFilter === item.k}
                      onClick={() => setStageFilter(item.k)}
                      className={`cursor-pointer rounded-full border px-3 py-1 font-semibold transition-colors ${
                        stageFilter === item.k
                          ? "surface-brand-soft border-(--brand-color) text-brand"
                          : "border-(--border-subtle) text-secondary hover:border-(--brand-color)"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                  {mentorCohortPickerOptions.length > 0 && (
                    <CohortPicker
                      cohorts={mentorCohortPickerOptions}
                      value={cohortFilter}
                      onChange={setCohortFilter}
                      allValue=""
                      allLabel="全部职前批次"
                      ariaLabel="按职前批次筛选待配对新师"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!canManage && (
                    <StatusBadge
                      tone="neutral"
                      label="当前为查看视角 · 由导师主管统筹配对"
                    />
                  )}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted" />
                    <input
                      type="search"
                      value={teacherSearch}
                      onChange={(e) => setTeacherSearch(e.target.value)}
                      aria-label="搜索新师姓名、意向校区或批次"
                      placeholder="搜索姓名 / 校区 / 批次"
                      className="input-refined w-52 pl-8 pr-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Batch Pairing Action Bar */}
              {canManage && selectedTeachers.length > 0 && (
                <div className="surface-brand-soft flex flex-wrap items-center justify-between gap-2.5 rounded-xl border p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-(--page-text)">
                      已选择 {selectedTeachers.length} 位新师
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIds([]);
                        setBatchErr("");
                      }}
                      className="text-secondary underline cursor-pointer"
                    >
                      清空选择
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {batchEligibleMentors.length > 0 ? (
                      <>
                        <div className="min-w-0 w-full sm:w-64">
                          <MentorSelectPopover
                            value={chosenBatchMentor?.id || ""}
                            onChange={setBatchMentorId}
                            mentors={batchEligibleMentors}
                            targetProject={batchTargetProject}
                            ariaLabel="批量选择目标导师"
                            placeholder="选择批量配对导师"
                          />
                        </div>
                        {batchNeedsReason && (
                          <input
                            type="text"
                            value={batchReason}
                            onChange={(e) => setBatchReason(e.target.value)}
                            aria-label="跨项目借调说明（必填）" placeholder="借调说明（仅内部可见，新师不可见）"
                            className="input-refined w-52 px-2.5 py-1.5 text-xs"
                          />
                        )}
                        <button
                          type="button"
                          disabled={batchSubmitting}
                          onClick={() => {
                            if (batchNeedsReason && !batchReason.trim()) {
                              setBatchErr("所选新师包含跨项目借调，必须填写借调说明");
                              return;
                            }
                            setBatchErr("");
                            setBatchConfirmOpen(true);
                          }}
                          className="btn-primary-glow rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                        >
                          {batchSubmitting ? "批量配对中…" : `批量配对 (${selectedTeachers.length})`}
                        </button>
                      </>
                    ) : batchProjectMatchedMentors.length > 0 ? (
                      <span className="font-semibold text-(--warm-text)">
                        暂无剩余名额不少于 {selectedTeachers.length} 位的导师，请减少勾选人数或逐行配对。
                      </span>
                    ) : (
                      <span className="font-semibold text-(--warm-text)">
                        所选新师跨多个项目，暂无同时可承接的导师，请同项目勾选或逐行配对。
                      </span>
                    )}
                  </div>
                </div>
              )}

              {batchErr && (
                <div role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                  {batchErr}
                </div>
              )}

              {/* Full-width Compact Pairing Table */}
              {filteredUnassigned.length === 0 ? (
                <EmptyState
                  compact
                  illustration="compass"
                  title="没有符合筛选条件的待配对新师"
                  description="可以清空搜索词或切换批次与阶段筛选。"
                />
              ) : (
                <div className="rounded-xl border border-(--border-subtle) lg:overflow-x-auto">
                  <table aria-label="待配对新师名单" className="report-table max-lg:block lg:min-w-[42rem]">
                    <thead className="max-lg:block max-lg:[&_th:not(:first-child)]:sr-only max-lg:[&_th:first-child]:w-full max-lg:[&_tr]:flex">
                      <tr>
                        {canManage && (
                          <th className="w-10 text-center">
                            <input
                              type="checkbox"
                              id="select-pairing-page" aria-label="全选当前页新师"
                              checked={
                                pagedUnassigned.length > 0 &&
                                pagedUnassigned.every((t) => selectedIds.includes(t.id))
                              }
                              onChange={(e) => {
                                const pageIds = pagedUnassigned.map((t) => t.id);
                                setSelectedIds((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, ...pageIds]))
                                    : prev.filter((id) => !pageIds.includes(id))
                                );
                              }}
                            />
                            <label className="ml-2 lg:hidden" htmlFor="select-pairing-page">全选当前页新师</label>
                          </th>
                        )}
                        <th className="max-lg:sr-only">新师 / 岗位</th>
                        <th>项目与职前批次</th>
                        <th>阶段 / 意向校区</th>
                        <th>前 4 周带教重点</th>
                        <th className={canManage ? "w-64" : "w-56"}>
                          {canManage ? "配对导师" : "可承接导师参考"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="max-lg:block max-lg:divide-y max-lg:divide-(--border-subtle)">
                      {pagedUnassigned.map((t) => {
                        const rowChecked = selectedIds.includes(t.id);
                        const eligible = sortMentorsForTeacher(t).filter(
                          (m) =>
                            m.onlineProjects?.includes(t.project) &&
                            isMentorAvailable(m)
                        );
                        const selectedMentor =
                          eligible.find((m) => m.id === rowMentorMap[t.id]) ?? eligible[0] ?? null;

                        return (
                          <tr key={t.id} className={`max-lg:grid max-lg:grid-cols-[auto_1fr] max-lg:items-center max-lg:p-2 max-lg:[&_td]:min-w-0 max-lg:[&_td]:border-0 max-lg:[&_td]:p-1.5 ${rowChecked ? "bg-(--brand-soft)" : ""}`}>
                            {canManage && (
                              <td className="text-center align-middle">
                                <input
                                  type="checkbox"
                                  aria-label={`选择 ${t.name}`}
                                  checked={rowChecked}
                                  onChange={(e) =>
                                    setSelectedIds((prev) =>
                                      e.target.checked
                                        ? [...prev, t.id]
                                        : prev.filter((id) => id !== t.id)
                                    )
                                  }
                                />
                              </td>
                            )}
                            <td className={canManage ? "" : "max-lg:col-span-full"}>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-(--page-text)">{t.name}</span>
                                <Link
                                  href={`/teachers/${t.id}`}
                                  className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand hover:underline"
                                  aria-label={`查看 ${t.name} 的新师档案`}
                                >
                                  档案 <ExternalLink className="size-3" />
                                </Link>
                              </div>
                              <div className="text-[11px] text-secondary">{t.classRole}</div>
                            </td>
                            <td className="max-lg:col-span-full">
                              <ProjectCohortTags
                                project={t.project}
                                cohort={t.cohort}
                                size="xs"
                                className="max-w-full [&>span]:max-w-full [&>span]:whitespace-normal [&>span]:wrap-anywhere"
                              />
                            </td>
                            <td className="max-lg:col-span-full">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge
                                  tone={t.started ? "brand" : "neutral"}
                                  label={t.started ? displayStageLabel(t.stage, "staff") : "待确认入职"}
                                  className="whitespace-nowrap"
                                />
                              </div>
                              {t.targetCampus && (
                                <div className="mt-0.5 text-[11px] text-secondary">
                                  {t.targetCampus}
                                </div>
                              )}
                            </td>
                            <td className="max-w-xs text-xs text-secondary max-lg:col-span-full">
                              {t.preService?.first4WeeksFocus ? (
                                <p className="line-clamp-2" title={t.preService.first4WeeksFocus}>
                                  <span className="lg:hidden">带教重点　</span>{t.preService.first4WeeksFocus}
                                </p>
                              ) : (
                                <span className="text-muted">-</span>
                              )}
                            </td>
                            <td className="max-lg:col-span-full">
                              {canManage ? (
                                selectedMentor ? (
                                  <div className="flex items-center gap-1.5">
                                    <div className="min-w-0 flex-1">
                                      <MentorSelectPopover
                                        compact
                                        value={selectedMentor.id}
                                        onChange={(mentorId) =>
                                          setRowMentorMap((prev) => ({
                                            ...prev,
                                            [t.id]: mentorId,
                                          }))
                                        }
                                        mentors={eligible}
                                        targetProject={t.project}
                                        ariaLabel={`为 ${t.name} 选择导师`}
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPairReason("");
                                        setPairErr("");
                                        setErr("");
                                        setMsg("");
                                        setPairModalTarget({ teacher: t, mentor: selectedMentor });
                                      }}
                                      className="btn-primary-glow shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold max-lg:min-h-10"
                                    >
                                      配对
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-xs text-muted">暂无空余导师</span>
                                )
                              ) : eligible.length > 0 ? (
                                <div className="space-y-0.5 text-xs text-secondary">
                                  {eligible.slice(0, 2).map((m) => (
                                    <div key={m.id} className="truncate">
                                      <strong className="text-(--page-text)">{m.name}</strong> · 还可带{" "}
                                      {m.maxCapacity - m.activeCount} 位
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-xs text-muted">暂无空余名额</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-secondary">
                  <span className="tabular-nums">
                    第 {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredUnassigned.length)} 位 / 共{" "}
                    {filteredUnassigned.length} 位
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setUnassignedPage((p) => Math.max(1, p - 1))}
                      className="btn-secondary !px-3 !py-1 text-xs font-semibold disabled:opacity-40"
                    >
                      上一页
                    </button>
                    <span className="font-semibold tabular-nums">
                      {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setUnassignedPage((p) => Math.min(totalPages, p + 1))}
                      className="btn-secondary !px-3 !py-1 text-xs font-semibold disabled:opacity-40"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              )}
            </BentoCard>
          )}

          {/* Recent Pairing Audit Log */}
          <SmoothDisclosure className="order-2" summary="查看最近配对与调整记录（仅内部可见，新师不可见）">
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
            {logs.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-(--border-subtle) pt-3 text-xs text-secondary">
                <span className="tabular-nums">
                  当前第 {logsPage} / {logsTotalPages} 页 · 共 {logsTotal} 条调整记录
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={logsPage <= 1}
                    onClick={() => load(logsPage - 1)}
                    className="btn-secondary !px-3 !py-1 text-xs font-semibold disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <button
                    type="button"
                    disabled={logsPage >= logsTotalPages}
                    onClick={() => load(logsPage + 1)}
                    className="btn-secondary !px-3 !py-1 text-xs font-semibold disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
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
              待处理协同提醒（{filteredPendingAlerts.length}）
            </h2>
            <span className="text-xs text-secondary">
              仅内部可见，新师不可见 · 在这里协调教研、排班和带教支持。
            </span>
          </div>
          {filteredPendingAlerts.length === 0 ? (
            <EmptyState
              illustration="caught-up"
              title={projectFilter ? "当前项目暂无待协同支持事项" : "当前暂无待协同支持事项"}
              description="导师提出协助需求或系统提醒时，会自动汇总在这里。"
            />
          ) : (
            <div className="space-y-3">
              {filteredPendingAlerts.map((al) => (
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
                      <strong className="block">需要支持的事项</strong>
                      {al.improvements}
                    </div>
                  )}
                  <MentorAlertResolution key={al.id} id={al.id} onRefresh={() => load()} onSaved={() => {
                    window.dispatchEvent(new Event("work-items-changed"));
                    setMsg("协助记录已保存，这条待办已完成。");
                    load();
                  }}/>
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
                {filteredStatsMentors.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-5 text-center text-secondary">
                      {projectFilter ? "当前项目下暂无导师统计数据。" : "暂无导师统计数据。"}
                    </td>
                  </tr>
                ) : filteredStatsMentors.map((m) => (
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

      </>
      )}

      {/* Batch Pairing Confirmation Modal */}
      <ModalPortal
        open={batchConfirmOpen && Boolean(chosenBatchMentor) && selectedTeachers.length > 0}
        onClose={() => { if (!batchSubmitting) setBatchConfirmOpen(false); }}
        maxWidth="max-w-md"
      >
        {chosenBatchMentor && selectedTeachers.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-extrabold">确认批量带教配对</h2>
            <p className="text-xs text-secondary leading-relaxed">
              即将为以下 <strong>{selectedTeachers.length}</strong> 位新师统一配对导师「
              <strong>{chosenBatchMentor.name}</strong>」（配对后剩{" "}
              {Math.max(0, chosenBatchMentor.maxCapacity - chosenBatchMentor.activeCount - selectedTeachers.length)}{" "}
              个名额）。配对说明仅内部可见，新师不可见。
            </p>
            <div className="surface-subtle max-h-40 overflow-y-auto rounded-xl border p-3 text-xs space-y-1">
              {selectedTeachers.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{t.name}</span>
                  <ProjectBadge project={t.project} size="xs" />
                </div>
              ))}
            </div>
            {batchNeedsReason && (
              <div className="surface-warm-soft rounded-xl p-3 text-xs">
                <strong>跨项目借调说明：</strong>{batchReason.trim()}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={batchSubmitting}
                onClick={() => setBatchConfirmOpen(false)}
                className="btn-secondary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                返回调整
              </button>
              <button
                type="button"
                disabled={batchSubmitting}
                onClick={handleBatchAssign}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {batchSubmitting ? "配对中…" : "确认批量配对"}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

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
              {pairModalTarget.teacher.started ? "确认后，请导师在工作台接收带教资料。" : "本次安排会预留名额，仍需人力办理入职。"} 配对说明仅内部可见，新师不可见。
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
                  配对备注（选填）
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
      <ModalPortal open={showAdd} onClose={() => { if (!addSubmitting) { setShowAdd(false); setAddErr(""); } }}>
        <form onSubmit={handleAddMentor} className="space-y-4">
          <h2 className="text-lg font-extrabold">新增带教导师</h2>
          {addErr && (
            <div role="alert" className="p-3 rounded-xl surface-danger-soft text-xs font-semibold">
              {addErr}
            </div>
          )}
          <fieldset disabled={addSubmitting} className="space-y-4">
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
          </fieldset>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={addSubmitting}
              onClick={() => { setShowAdd(false); setAddErr(""); }}
              className="btn-secondary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={addSubmitting}
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {addSubmitting ? "保存中…" : "保存"}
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
              <label className="block text-xs font-semibold text-secondary mb-1">改派原因（仅内部可见，新师不可见） *</label>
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
                <p className="text-[11px] text-muted mt-1">改名后将同步更新其名下新师档案的带教导师名</p>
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
                <div>请先在「导师资源池」卡片中将名下新师改派给其他导师后再删除。</div>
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
      <ContextualImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="导入带班与转化月报"
        subtitle="按月批量更新新师在班学员量、出勤率、转化率、续班率与客诉数据。"
        allowedKinds={["metrics"]}
        defaultKind="metrics"
        onImported={load}
      />
    </PageWrapper>
  );
}
