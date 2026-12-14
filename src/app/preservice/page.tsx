"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CohortBadge, GroupHeader, ProjectBadge, ScopeFilterBar, useScopedFilters } from "@/components/ui/ScopeBadges";
import { groupByCohort, groupByProject, type CohortGroup } from "@/lib/project-cohort";
import { displayStageLabel } from "@/lib/ui-copy";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  ArrowRightLeft,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Eraser,
  Hourglass,
  Layers,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { IssueActivationButton, useAuth } from "@/components/AuthContext";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import {
  BentoCard,
  EmptyState,
  InfoTip,
  SegmentedTabs,
  ScoreStepper,
  SelectField,
  SlideDrawer,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import {
  DEFAULT_STANDARD_TEMPLATE_ITEMS,
  PRESERVICE_FOCUS_TAGS,
  PROJECTS,
  PreServiceTemplateItem,
  calcDynamicPreServicePoints,
  parsePreServiceTemplateItems,
  parseStringListJson,
} from "@/lib/domain";

interface TemplateItem {
  id: string;
  name: string;
  description: string;
  hasOpening: boolean;
  passMode: "points" | "none";
  pointsThreshold: number;
  items: PreServiceTemplateItem[];
  isDefault: boolean;
  isActive: boolean;
  _count?: { cohorts: number };
}

interface CohortItem {
  id: string;
  name: string;
  businessLine: string;
  startDate: string;
  endDate: string;
  pointsThreshold: number;
  status: string;
  mode: "multi" | "single";
  projects: string[];
  opsOwnerName: string;
  leadTrainers: string[];
  templateId: string | null;
  template: TemplateItem | null;
  _count?: { teachers: number; enrollments: number };
}

interface ScoreRow {
  teacherId: string;
  candidateCode: string;
  name: string;
  project: string;
  stage: string;
  trainingRound: number;
  cohortId: string | null;
  specialExamOverride: boolean;
  scores: Record<string, number>;
  totalPoints: number;
  subjectTestScore: number | "";
  trainerStageEval: string;
  trainerAttitudeEval: string;
  trainerSocialEval: string;
  first4WeeksFocus: string;
  focusTags: string[];
  examCount: number;
}

interface PendingCandidate {
  id: string;
  candidateCode: string;
  name: string;
  project: string;
  stage: string;
  trainingRound: number;
  university: string;
  schoolTag: string;
  targetCampus?: string;
  finalDecisionNote?: string;
  admissionApprovals?: Array<{
    gate: string;
    decision: string;
    comment: string;
    actorName: string;
  }>;
}

interface SubmissionItem {
  id: string;
  teacherId: string;
  courseTitle: string;
  dayLabel: string;
  content: string;
  reviewerComment: string;
  reviewedBy: string;
  reviewedAt: string | null;
  createdAt: string;
  teacher: { id: string; name: string; project: string };
}

interface LeaveItem {
  id: string;
  teacherId: string;
  leaveDate: string;
  reason: string;
  proofNote: string;
  status: string;
  reviewerName: string;
  reviewerNote: string;
  createdAt: string;
  teacher: { id: string; name: string; project: string };
}

type MainTab = "scoring" | "enrollment" | "inbox" | "manage";

/** 心得审阅暖心话术：一键填入回复草稿，帮助培训师快速给出有温度的回应 */
const REFLECTION_REPLY_STARTERS = [
  "观察很细致，继续保持这份课堂敏锐度！",
  "复盘思路很清晰，明天试讲可以把这个亮点放大",
  "辛苦啦，有疑问随时课后找培训师一起磨课",
] as const;

/** 请假反馈暖心话术：结论中立，方便配合同意或驳回意见一并使用 */
const LEAVE_REPLY_STARTERS = [
  "已收到请假申请，请提前做好课程资料与工作衔接",
  "请假事由已阅，如有补充说明或补课安排可随时反馈",
] as const;

function parseScores(raw?: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed)) {
        const n = Number(v);
        if (Number.isFinite(n)) out[k] = n;
      }
      return out;
    }
  } catch {
    // ignore
  }
  return {};
}

export default function PreServicePage() {
  const { user, can } = useAuth();
  const [activeTab, setActiveTab] = useState<MainTab>("scoring");
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const { project, setProject, cohortId, setCohortId, groupBy, setGroupBy, resetScope } = useScopedFilters({
    userId: user?.id,
    allowedProjects: projects,
    availableCohortIds: cohorts.map((c) => c.id),
    syncCohort: true,
    allProjectValue: "全部",
    allCohortValue: "全部",
  });
  const [rows, setRows] = useState<ScoreRow[]>([]);
  const [allPending, setPendingPool] = useState<PendingCandidate[]>([]);
  const [allSubmissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [allLeaves, setLeaveRequests] = useState<LeaveItem[]>([]);
  const [checkedIds, setSelectedPendingIds] = useState<string[]>([]);
  const matchesProject = (item: { project: string }) => project === "全部" || item.project === project;
  const pendingPool = allPending.filter(matchesProject);
  const selectedPendingIds = checkedIds.filter((id) => pendingPool.some((p) => p.id === id));
  const submissions = allSubmissions.filter((s) => matchesProject(s.teacher));
  const leaveRequests = allLeaves.filter((l) => matchesProject(l.teacher));
  const [enrollCohortId, setEnrollCohortId] = useState("");
  const [createdAccounts, setCreatedAccounts] = useState<
    Array<{ name: string; username: string }>
  >([]);

  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [leaveNotes, setLeaveNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Action modal (transfer_cohort / drop_out / mark_noshow / override_exam_entry / eliminate)
  const [actionModal, setActionModal] = useState<{
    type: "transfer_cohort" | "drop_out" | "override_exam_entry" | "mark_noshow" | "eliminate_below_threshold";
    teacherId: string;
    name: string;
  } | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [transferTargetCohortId, setTransferTargetCohortId] = useState("");

  // Cohort create/edit modal
  const [cohortModalOpen, setCohortModalOpen] = useState(false);
  const [editingCohortId, setEditingCohortId] = useState<string | null>(null);
  const [cohortForm, setCohortForm] = useState({
    name: "",
    businessLine: "素养四项目",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    mode: "multi" as "multi" | "single",
    projects: ["双语故事", "宝贝素养"] as string[],
    opsOwnerName: "付鑫",
    leadTrainersText: "李壮, 高乐然",
    templateId: "",
    pointsThreshold: 50,
  });

  // Template create/edit modal
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplForm, setTplForm] = useState({
    name: "",
    description: "",
    hasOpening: true,
    passMode: "points" as "points" | "none",
    pointsThreshold: 50,
    items: [...DEFAULT_STANDARD_TEMPLATE_ITEMS] as PreServiceTemplateItem[],
  });

  const canManageCohort = can("manage_cohorts");
  const canManageTemplates = can("manage_preservice_templates");
  const canException = can("approve_preservice_exception");
  const canScore = can("score_preservice");

  const requestId = React.useRef(0);
  const selectedCohort = React.useRef(cohortId);
  const load = useCallback((cid: string) => {
    if (cid !== selectedCohort.current) return;
    const request = ++requestId.current;
    Promise.all([
      fetch(`/api/preservice${cid !== "全部" ? `?cohortId=${encodeURIComponent(cid)}` : ""}`).then(
        (r) => r.json()
      ),
      fetch("/api/config").then((r) => r.json()),
    ]).then(([preRes, cfgRes]) => {
      if (request !== requestId.current) return;
      setProjects(Array.isArray(cfgRes.projects) && cfgRes.projects.length ? cfgRes.projects : [...PROJECTS]);
      const cList = (preRes.cohorts || []) as CohortItem[];
      const tList = (preRes.templates || []) as TemplateItem[];
      setCohorts(cList);
      setTemplates(tList);
      setSubmissions(preRes.submissions || []);
      setLeaveRequests(preRes.leaveRequests || []);
      setPendingPool(preRes.pendingCandidates || []);

      const active = cList.filter((c) => c.status === "进行中");
      setEnrollCohortId((prev) =>
        active.find((c) => c.id === prev)?.id ||
        active.find((c) => c.id === cid)?.id || active[0]?.id || ""
      );

      const rawTeachers = (preRes.teachers || []) as Array<{
        id: string;
        candidateCode: string;
        name: string;
        project: string;
        stage: string;
        trainingRound: number;
        cohortId: string | null;
        specialExamOverride?: boolean;
        cohort?: { template?: { itemsJson?: string } | null } | null;
        preService: Record<string, unknown> | null;
        enrollments?: Array<{
          cohortId: string;
          round: number;
          scoresJson: string;
          totalPoints: number;
          subjectTestScore: number | null;
          focusTagsJson: string;
          first4WeeksFocus: string;
          trainerStageEval: string;
          trainerAttitudeEval: string;
          trainerSocialEval: string;
        }>;
        finalExams?: Array<{ round: number }>;
      }>;

      const campTeachers = rawTeachers.filter((t) =>
        ["职前培训中", "职前淘汰"].includes(t.stage)
      );

      setRows(
        campTeachers.map((t) => {
          const curRound = t.trainingRound || 1;
          const activeEnr = t.enrollments?.find(e => e.round === curRound && e.cohortId === t.cohortId);
          const p = (activeEnr || (curRound === 1 && !t.enrollments?.length) ? t.preService || {} : {}) as Record<string, unknown>;
          const tplItems = t.cohort?.template?.itemsJson
            ? parsePreServiceTemplateItems(t.cohort.template.itemsJson, DEFAULT_STANDARD_TEMPLATE_ITEMS)
            : DEFAULT_STANDARD_TEMPLATE_ITEMS;

          const enrScores = parseScores(activeEnr?.scoresJson);
          const mergedScores: Record<string, number> = { ...enrScores };
          for (const item of tplItems) {
            if (mergedScores[item.code] === undefined) {
              mergedScores[item.code] =
                typeof p[item.code] === "number" ? (p[item.code] as number) : item.defaultScore;
            }
          }

          return {
            teacherId: t.id,
            candidateCode: t.candidateCode,
            name: t.name,
            project: t.project,
            stage: t.stage,
            trainingRound: curRound,
            cohortId: t.cohortId,
            specialExamOverride: Boolean(t.specialExamOverride),
            scores: mergedScores,
            totalPoints: activeEnr?.totalPoints ?? Number(p.totalPoints ?? 0),
            subjectTestScore:
              typeof (activeEnr?.subjectTestScore ?? p.subjectTestScore) === "number"
                ? ((activeEnr?.subjectTestScore ?? p.subjectTestScore) as number)
                : "",
            trainerStageEval: String(activeEnr?.trainerStageEval ?? p.trainerStageEval ?? ""),
            trainerAttitudeEval: String(activeEnr?.trainerAttitudeEval ?? p.trainerAttitudeEval ?? ""),
            trainerSocialEval: String(activeEnr?.trainerSocialEval ?? p.trainerSocialEval ?? ""),
            first4WeeksFocus: String(activeEnr?.first4WeeksFocus ?? p.first4WeeksFocus ?? ""),
            focusTags: parseStringListJson(
              activeEnr?.focusTagsJson ?? (p.focusTagsJson as string | undefined)
            ),
            examCount: (t.finalExams || []).filter((ex) => ex.round === curRound).length,
          };
        })
      );
    });
  }, []);

  useEffect(() => {
    selectedCohort.current = cohortId;
    setEnrollCohortId("");
    setSelectedPendingIds([]);
    load(cohortId);
  }, [cohortId, load]);

  const activeCohort = cohorts.find((c) => c.id === cohortId) || null;
  const activeTemplateItems: PreServiceTemplateItem[] = useMemo(() => {
    if (activeCohort?.template?.items && activeCohort.template.items.length > 0) {
      return activeCohort.template.items;
    }
    return DEFAULT_STANDARD_TEMPLATE_ITEMS;
  }, [activeCohort]);
  const isNoThresholdMode = activeCohort?.template?.passMode === "none";


  const updateRowScore = (
    idx: number,
    code: string,
    val: number,
    maxScore: number,
    items: PreServiceTemplateItem[] = activeTemplateItems
  ) => {
    const clean = Math.max(0, Math.min(maxScore, Number.isNaN(val) ? 0 : val));
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const nextScores = { ...r.scores, [code]: clean };
        return {
          ...r,
          scores: nextScores,
          totalPoints: calcDynamicPreServicePoints(items, nextScores),
        };
      })
    );
  };

  const fillFullPoints = (idx: number, items: PreServiceTemplateItem[] = activeTemplateItems) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const nextScores: Record<string, number> = { ...r.scores };
        for (const item of items) nextScores[item.code] = item.maxScore;
        return {
          ...r,
          scores: nextScores,
          totalPoints: calcDynamicPreServicePoints(items, nextScores),
        };
      })
    );
  };

  const updateRowField = (idx: number, key: keyof ScoreRow, val: unknown) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)));
  };

  const toggleRowTag = (idx: number, tag: string) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const has = r.focusTags.includes(tag);
        return {
          ...r,
          focusTags: has ? r.focusTags.filter((x) => x !== tag) : [...r.focusTags, tag],
        };
      })
    );
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/preservice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: filteredRows }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "保存失败");
      } else {
        setMsg(`已同步保存 ${data.saved} 名在营学员的动态考核积分与带教关注点${data.stale ? "，状态变化跳过 " + data.stale + " 人" : ""}`);
        load(cohortId);
      }
    } finally {
      setSaving(false);
    }
  };

  const projectCounts = Object.fromEntries(projects.map((p) => [p, 0]));
  for (const r of rows) projectCounts[r.project] = (projectCounts[r.project] ?? 0) + 1;
  const filteredRows = rows.filter((r) =>
    (cohortId === "全部" || r.cohortId === cohortId) && (project === "全部" || r.project === project)
  );
  const cohortFor = (r: ScoreRow) => cohorts.find((c) => c.id === r.cohortId);
  const sections: CohortGroup<ScoreRow>[] = groupBy === "project"
    ? groupByProject(filteredRows, (r) => r.project, projects)
    : groupBy === "cohort"
      ? groupByCohort(filteredRows, cohortFor)
      : [{ key: "all", label: "", items: filteredRows }];
  const queue = sections.flatMap((section) => section.items);

  // Navigate in display order, but edit the original row even after a reload.
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [drawerSaving, setDrawerSaving] = useState(false);
  const position = queue.findIndex((r) => r.teacherId === drawerId);
  const activeRow = queue[position];
  const drawerIdx = rows.indexOf(activeRow);
  const activeRowCohort = activeRow ? cohortFor(activeRow) : null;
  const drawerTemplateItems: PreServiceTemplateItem[] =
    activeRowCohort?.template?.items && activeRowCohort.template.items.length > 0
      ? activeRowCohort.template.items
      : activeTemplateItems;

  const handleDrawerSave = async (opts?: { advance?: boolean }) => {
    if (!activeRow) return;
    const row = rows[drawerIdx];
    setSaving(true);
    setDrawerSaving(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/preservice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: [row] }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "保存失败");
        return;
      }
      setMsg(`已保存「${row.name}」的动态考核积分与带教关注点`);
      setDrawerId(opts?.advance ? queue[position + 1]?.teacherId ?? null : null);
      load(cohortId);
    } finally {
      setSaving(false);
      setDrawerSaving(false);
    }
  };

  const handleClearScores = async (row: ScoreRow) => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/preservice", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacherId: row.teacherId, action: "clear_scores", cohortId: row.cohortId, trainingRound: row.trainingRound }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "清空失败");
      return;
    }
    setMsg(`已清空「${row.name}」的误录分项，等待重新打分`);
    load(cohortId);
  };

  const handleBatchEnroll = async () => {
    if (selectedPendingIds.length === 0 || !enrollCohortId) return;
    setErr("");
    setMsg("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "batch_enroll",
        teacherIds: selectedPendingIds,
        rounds: Object.fromEntries(pendingPool.map(t => [t.id, t.trainingRound])),
        cohortId: enrollCohortId,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "批量入营失败");
      return;
    }
    setCreatedAccounts(d.createdAccounts || []);
    setSelectedPendingIds([]);
    setCohortId(enrollCohortId);
    setMsg(`「${d.cohortName}」新入营 ${d.enrolled} 人，已在本期 ${d.unchanged} 人，状态变化或无权限跳过 ${d.rejected} 人`);
    if (cohortId === enrollCohortId) load(cohortId);
  };

  const handleRevertEnroll = async (row: ScoreRow) => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revert_enroll", teacherId: row.teacherId, sourceCohortId: row.cohortId, trainingRound: row.trainingRound }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "撤回入营失败");
      return;
    }
    setMsg(`已撤回「${row.name}」的入营记录，退回至「${displayStageLabel(d.stage)}」池`);
    load(cohortId);
  };

  const handleRestoreDropout = async (row: ScoreRow) => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore_dropout", teacherId: row.teacherId, sourceCohortId: row.cohortId, trainingRound: row.trainingRound }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "恢复失败");
      return;
    }
    setMsg(`已恢复「${row.name}」在训状态（当前阶段：${displayStageLabel(d.stage)}）`);
    load(cohortId);
  };

  const handleSubmitRowAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    setErr("");
    setMsg("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: actionModal.type,
        sourceCohortId: rows.find(r => r.teacherId === actionModal.teacherId)?.cohortId,
        trainingRound: rows.find(r => r.teacherId === actionModal.teacherId)?.trainingRound,
        teacherId: actionModal.teacherId,
        reason: actionReason,
        cohortId: transferTargetCohortId,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "操作失败");
      return;
    }
    setActionModal(null);
    setActionReason("");
    setMsg(`已完成「${actionModal.name}」的训练营状态调整`);
    load(cohortId);
  };

  const applyReplyStarter = (
    setter: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    id: string,
    text: string,
    fallback = ""
  ) => {
    setter((prev) => {
      const cur = (prev[id] ?? fallback).trim();
      if (cur.includes(text)) return prev;
      return { ...prev, [id]: cur ? `${cur}；${text}` : text };
    });
  };

  const handleReviewSubmission = async (subId: string) => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "review_reflection",
        id: subId,
        reviewerComment: reviewComments[subId] || "已阅，记录清晰，继续加油",
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "提交评语失败");
      return;
    }
    setMsg("已保存学员培训心得审阅批注");
    load(cohortId);
  };

  const handleReviewLeave = async (leaveId: string, status: "已批准" | "已驳回") => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "review_leave",
        id: leaveId,
        status,
        reviewerNote: leaveNotes[leaveId] || "",
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "请假审批失败");
      return;
    }
    setMsg(`请假申请已处理为「${status}」`);
    load(cohortId);
  };

  // Cohort Modal Handlers
  const openCreateCohort = () => {
    const defTpl = templates.find((t) => t.isDefault) || templates[0];
    setEditingCohortId(null);
    setCohortForm({
      name: "",
      businessLine: "素养四项目",
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date().toISOString().slice(0, 10),
      mode: "multi",
      projects: [...projects],
      opsOwnerName: "付鑫",
      leadTrainersText: "李壮, 高乐然",
      templateId: defTpl?.id || "",
      pointsThreshold: defTpl?.pointsThreshold ?? 50,
    });
    setCohortModalOpen(true);
  };

  const openEditCohort = (c: CohortItem) => {
    setEditingCohortId(c.id);
    setCohortForm({
      name: c.name,
      businessLine: c.businessLine,
      startDate: c.startDate,
      endDate: c.endDate,
      mode: c.mode === "single" ? "single" : "multi",
      projects: c.projects.length > 0 ? c.projects : [...projects],
      opsOwnerName: c.opsOwnerName || "付鑫",
      leadTrainersText: c.leadTrainers.join(", "),
      templateId: c.templateId || "",
      pointsThreshold: c.pointsThreshold,
    });
    setCohortModalOpen(true);
  };

  const handleSaveCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    const payload = {
      ...(editingCohortId ? { id: editingCohortId } : {}),
      name: cohortForm.name,
      businessLine: cohortForm.businessLine,
      startDate: cohortForm.startDate,
      endDate: cohortForm.endDate,
      mode: cohortForm.mode,
      projects: cohortForm.projects,
      opsOwnerName: cohortForm.opsOwnerName,
      leadTrainers: cohortForm.leadTrainersText
        .split(/[,，、\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      templateId: cohortForm.templateId || null,
      pointsThreshold: cohortForm.pointsThreshold,
    };
    const res = await fetch("/api/cohorts", {
      method: editingCohortId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "保存期次失败");
      return;
    }
    setCohortModalOpen(false);
    setMsg(editingCohortId ? "已更新培训期次配置" : `已新建培训期次「${d.cohort.name}」`);
    if (d.cohort?.id && !editingCohortId) {
      // Register the new option before the shared hook validates the selection.
      setCohorts((prev) => [{
        ...d.cohort,
        projects: payload.projects,
        leadTrainers: payload.leadTrainers,
        template: templates.find((t) => t.id === d.cohort.templateId) ?? null,
      }, ...prev]);
      setCohortId(d.cohort.id);
    } else {
      load(cohortId);
    }
  };

  const handleToggleCohortStatus = async (c: CohortItem) => {
    setErr("");
    setMsg("");
    const nextStatus = c.status === "进行中" ? "已结营" : "进行中";
    const res = await fetch("/api/cohorts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, status: nextStatus }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "变更期次状态失败");
      return;
    }
    setMsg(`已将「${c.name}」状态变更为「${nextStatus}」`);
    load(cohortId);
  };

  const handleDeleteCohort = async (c: CohortItem) => {
    setErr("");
    setMsg("");
    const res = await fetch(`/api/cohorts?id=${encodeURIComponent(c.id)}`, {
      method: "DELETE",
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "删除期次失败");
      return;
    }
    setMsg(`已删除空培训期次「${c.name}」`);
    if (cohortId === c.id) setCohortId("全部");
    else load(cohortId);
  };

  // Template Modal Handlers
  const openCreateTemplate = () => {
    setEditingTplId(null);
    setTplForm({
      name: "",
      description: "",
      hasOpening: true,
      passMode: "points",
      pointsThreshold: 50,
      items: DEFAULT_STANDARD_TEMPLATE_ITEMS.map((x) => ({ ...x })),
    });
    setTplModalOpen(true);
  };

  const openEditTemplate = (t: TemplateItem) => {
    setEditingTplId(t.id);
    setTplForm({
      name: t.name,
      description: t.description,
      hasOpening: t.hasOpening,
      passMode: t.passMode,
      pointsThreshold: t.pointsThreshold,
      items: t.items.map((x) => ({ ...x })),
    });
    setTplModalOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/preservice/templates", {
      method: editingTplId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(editingTplId ? { id: editingTplId } : {}),
        ...tplForm,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "保存方案模板失败");
      return;
    }
    setTplModalOpen(false);
    setMsg(editingTplId ? "已更新职前方案模板" : `已新建方案模板「${d.template.name}」`);
    load(cohortId);
  };

  const handleDeleteTemplate = async (t: TemplateItem) => {
    setErr("");
    setMsg("");
    const res = await fetch(`/api/preservice/templates?id=${encodeURIComponent(t.id)}`, {
      method: "DELETE",
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || "删除方案模板失败");
      return;
    }
    setMsg(`已删除模板「${t.name}」`);
    load(cohortId);
  };

  const pendingWait = pendingPool.filter((p) => p.stage === "待入营");
  const pendingRetrain = pendingPool.filter((p) => p.stage === "二培待分班");

  const passedCount = filteredRows.filter((r) => {
    const rowCohort = cohorts.find((c) => c.id === r.cohortId);
    return rowCohort?.template?.passMode === "none" || (rowCohort && r.totalPoints >= rowCohort.pointsThreshold);
  }).length;
  const pendingReviews =
    submissions.filter((s) => !s.reviewedBy).length +
    leaveRequests.filter((l) => l.status === "待审批").length;

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight">
            职前训练营工作台
          </h1>
          <p className="basis-full text-sm text-secondary">按项目和职前批次查找学员，点击姓名查看档案，或在操作栏录入评分。</p>
          {activeCohort && (
            <span className="inline-flex items-center gap-1">
              <StatusBadge
                tone={isNoThresholdMode ? "success" : "brand"}
                label={
                  isNoThresholdMode
                    ? "精简直通版 · 免积分门槛"
                    : `门槛：${activeCohort.pointsThreshold} 分`
                }
              />
              <InfoTip
                label="达标条件说明"
                content={
                  isNoThresholdMode
                    ? "该期次绑定「直通免门槛」方案：无需积分达标，可直接参试抽签。"
                    : `学员动态考核积分 ≥ ${activeCohort.pointsThreshold} 分即达标；未达标者可由有特批权限的管理者特批参试。`
                }
              />
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canScore && activeTab === "scoring" && (
            <button
              onClick={handleSaveAll}
              disabled={saving || filteredRows.length === 0}
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? "保存中..." : "保存当前列表评分"}
            </button>
          )}
        </div>
      </div>

      <ScopeFilterBar
        projects={projects} projectCounts={projectCounts} projectValue={project} onProjectChange={(value) => { setSelectedPendingIds([]); setProject(value); }}
        cohorts={cohorts} cohortValue={cohortId} onCohortChange={setCohortId}
        groupBy={activeTab === "scoring" ? groupBy : undefined} onGroupByChange={setGroupBy}
        onResetAll={() => { setSelectedPendingIds([]); resetScope(); }}
      />

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <BentoCard padding="sm">
          <div className="text-[11px] font-semibold text-secondary flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-brand" aria-hidden="true" /> 在营学员
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums">{filteredRows.length}</div>
        </BentoCard>
        <BentoCard padding="sm" tone="growth">
          <div className="text-[11px] font-semibold text-secondary flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> 积分达标
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums">{passedCount}</div>
        </BentoCard>
        <BentoCard padding="sm" tone="warm">
          <div className="text-[11px] font-semibold text-secondary flex items-center gap-1.5">
            <Hourglass className="w-3.5 h-3.5" aria-hidden="true" /> 待审心得/请假
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums">{pendingReviews}</div>
        </BentoCard>
        <BentoCard padding="sm" tone="subtle">
          <div className="text-[11px] font-semibold text-secondary flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" aria-hidden="true" /> 培训期次
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums">{cohorts.length}</div>
        </BentoCard>
      </div>

      {/* 4 Main Tabs */}
      <SegmentedTabs
        id="preservice-tabs"
        ariaLabel="职前训练营模块"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          {
            value: "scoring",
            label: "成绩录入",
            badge: filteredRows.length,
            icon: <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />,
          },
          {
            value: "enrollment",
            label: "学员分班",
            badge: pendingPool.length,
            icon: <Users className="w-3.5 h-3.5" aria-hidden="true" />,
          },
          {
            value: "inbox",
            label: "心得与请假",
            badge: pendingReviews,
            icon: <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />,
          },
          {
            value: "manage",
            label: "班期与模板管理",
            badge: cohorts.length,
            icon: <Layers className="w-3.5 h-3.5" aria-hidden="true" />,
          },
        ]}
      />

      {msg && (
        <div role="status" className="surface-growth-soft p-3 rounded-xl border text-xs font-semibold">
          {msg}
        </div>
      )}
      {err && (
        <div role="alert" className="surface-danger-soft p-3 rounded-xl border text-xs font-semibold">
          {err}
        </div>
      )}
      {createdAccounts.length > 0 && (
        <div className="surface-brand-soft p-3.5 rounded-xl border text-xs space-y-1">
          <div className="font-bold">已创建以下账号。可使用企业登录，本地设密请联系账号管理员单独领取激活码。</div>
          <div className="flex flex-wrap gap-2">
            {createdAccounts.map((a) => (
              <span
                key={a.username}
                className="px-2.5 py-1 rounded-lg bg-(--surface-card) border border-(--border-subtle) font-mono"
              >
                {a.name}：{a.username}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* TAB 1: 动态评分看板 */}
      {activeTab === "scoring" && (
        <div className="card-surface">
          {cohortId === "全部" && (
            <div className="surface-brand-soft px-4 py-2.5 border-b border-(--brand-soft-border) text-xs">
              提示：当前处于「全部期次」汇总视图，按默认标准列展示；选择具体期次（如「精简直通班」）可切换为该期次专属模板维度。
            </div>
          )}
          <table className="w-full table-fixed text-left text-xs border-collapse max-lg:block">
            <thead className="max-lg:sr-only">
              <tr className="border-b border-(--border-subtle) surface-subtle text-secondary font-bold">
                <th className="py-3 px-3 w-[17%]">学员</th>
                <th className="py-3 px-3 w-[16%]">积分 / 门槛</th>
                <th className="py-3 px-3 w-[10%]">功底测</th>
                <th className="py-3 px-3 w-[23%]">带教重点摘要</th>
                <th className="py-3 px-3 w-[20%]">阶段观察</th>
                <th className="py-3 px-3 w-[14%]">操作</th>
              </tr>
            </thead>
            <tbody className="max-lg:block max-lg:[&>tr]:block max-lg:[&>tr>td]:block divide-y divide-(--border-subtle)">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      illustration="garden"
                      title="当前筛选下暂无在营学员"
                      description="可调整筛选条件，或前往「学员分班」安排入营。"
                    />
                  </td>
                </tr>
              ) : (
                sections.map((section) => (
                  <React.Fragment key={section.key}>
                    {groupBy !== "none" && (
                      <tr>
                        <td colSpan={6}>
                          <GroupHeader kind={groupBy} title={section.label} count={section.items.length}
                            mode={section.mode} status={section.status} />
                        </td>
                      </tr>
                    )}
                    {section.items.map((r) => {
                      const rowCohort = cohortFor(r);
                      const direct = rowCohort?.template?.passMode === "none";
                      const passed = direct || (rowCohort && r.totalPoints >= rowCohort.pointsThreshold);
                      const threshold = rowCohort?.pointsThreshold ?? 0;
                      const pct = direct
                        ? 100
                        : threshold > 0
                          ? Math.min(100, Math.round((r.totalPoints / threshold) * 100))
                          : 100;
                      return (
                        <tr key={r.teacherId} className="hover:bg-(--surface-hover)/60 align-top max-lg:!grid max-lg:grid-cols-2 max-lg:[&>td]:min-w-0 max-lg:[&>td]:py-2">
                          <td className="py-3 px-3 max-lg:col-span-2">
                            <Link
                              href={`/teachers/${r.teacherId}?tab=preservice`}
                              className="font-bold hover:text-brand hover:underline"
                            >
                              {r.name}
                            </Link>
                            <div className="text-[11px] text-muted mt-0.5">
                              <div className="flex flex-wrap gap-1">
                                <ProjectBadge project={r.project} size="xs" className="max-w-full !whitespace-normal break-all" />
                                <CohortBadge kind="preservice" name={rowCohort?.name} mode={rowCohort?.mode} size="xs"
                                  className="max-w-full !whitespace-normal break-all" />
                              </div>
                              第{r.trainingRound}轮
                            </div>
                            {r.stage === "职前淘汰" && (
                              <StatusBadge tone="danger" label="未通过" className="mt-1" />
                            )}
                          </td>

                          <td className="py-3 px-3">
                            <div className="mb-1 text-muted lg:hidden">积分 / 门槛</div>
                            <StatusBadge
                              tone={passed ? "success" : r.specialExamOverride ? "brand" : "danger"}
                              icon={
                                passed ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                )
                              }
                              label={
                                direct
                                  ? `${r.totalPoints} 分 · 直通`
                                  : !rowCohort
                                    ? `${r.totalPoints} 分 · 待核期次`
                                    : !passed && r.specialExamOverride
                                      ? `${r.totalPoints} / ${threshold} 分 · 特批`
                                      : `${r.totalPoints} / ${threshold} 分`
                              }
                            />
                            <div className="mt-1.5 h-1.5 w-full max-w-[180px] overflow-hidden rounded-full bg-(--surface-subtle)">
                              <div
                                className={`h-full rounded-full ${passed ? "bg-(--growth-color)" : "bg-(--brand-color)"}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="mb-1 text-muted lg:hidden">功底测</div>
                            <span className="inline-flex items-center rounded-lg border border-(--border-subtle) surface-subtle px-2 py-1 font-bold tabular-nums whitespace-nowrap">
                              {r.subjectTestScore !== "" ? `${r.subjectTestScore} 分` : "待录"}
                            </span>
                          </td>

                          <td className="py-3 px-3">
                            <div className="mb-1 text-muted lg:hidden">带教重点摘要</div>
                            <div className="flex flex-wrap gap-1">
                              {r.focusTags.slice(0, 2).map((tag) => (
                                <span
                                  key={tag}
                                  className="surface-warm-soft border border-(--warm-border) rounded-md px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap"
                                >
                                  {tag}
                                </span>
                              ))}
                              {r.focusTags.length > 2 && (
                                <span className="inline-flex items-center rounded-md border border-(--border-subtle) surface-subtle px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                                  +{r.focusTags.length - 2}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 truncate text-[11px] text-secondary" title={r.first4WeeksFocus}>
                              {r.first4WeeksFocus || "暂无重点建议"}
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="mb-1 text-muted lg:hidden">阶段观察</div>
                            <StatusBadge
                              tone={
                                r.trainerStageEval || r.trainerAttitudeEval || r.trainerSocialEval
                                  ? "success"
                                  : "neutral"
                              }
                              label={
                                r.trainerStageEval || r.trainerAttitudeEval || r.trainerSocialEval
                                  ? "已填写"
                                  : "待补充"
                              }
                            />
                            <div className="mt-1 truncate text-[11px] text-secondary" title={r.trainerStageEval}>
                              {r.trainerStageEval || "—"}
                            </div>
                          </td>

                          <td className="py-3 px-3 space-y-1.5 max-lg:col-span-2">
                            <button
                              type="button"
                              onClick={() => setDrawerId(r.teacherId)}
                              className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                                canScore
                                  ? "btn-primary-glow"
                                  : "btn-secondary"
                              }`}
                            >
                              {canScore ? "打分与评价" : "查看详情"}
                              <ChevronRight className="w-3.5 h-3.5 inline ml-0.5" aria-hidden="true" />
                            </button>
                            {r.stage === "职前培训中" && (
                              <IssueActivationButton teacherProfileId={r.teacherId} name={r.name} />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Spacious Scoring SlideDrawer */}
      {activeRow && (
        <SlideDrawer
          open={activeRow != null}
          onClose={() => setDrawerId(null)}
          maxWidth="max-w-2xl"
          title={
            <span className="flex flex-wrap items-center gap-2">
              {activeRow.name}
              <ProjectBadge project={activeRow.project} />
              <CohortBadge kind="preservice" name={cohortFor(activeRow)?.name} mode={cohortFor(activeRow)?.mode} showPrefix />
              <StatusBadge
                tone={
                  (() => {
                    const rc = cohorts.find(c => c.id === activeRow.cohortId);
                    const direct = rc?.template?.passMode === "none";
                    const passed = direct || (rc && activeRow.totalPoints >= rc.pointsThreshold);
                    return passed ? "success" : activeRow.specialExamOverride ? "brand" : "danger";
                  })()
                }
                label={`${activeRow.totalPoints} 分`}
              />
            </span>
          }
          subtitle={`第 ${activeRow.trainingRound} 轮 · ${displayStageLabel(activeRow.stage)}`}
          headerExtra={
            canScore ? (
              <button
                type="button"
                onClick={() => fillFullPoints(drawerIdx, drawerTemplateItems)}
                className="btn-secondary border !py-1 !px-2.5 text-xs cursor-pointer"
              >
                <Sparkles className="w-3 h-3 inline mr-1" aria-hidden="true" />
                一键全项满分
              </button>
            ) : undefined
          }
          footer={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={position === 0}
                  onClick={() => setDrawerId(queue[position - 1].teacherId)}
                  className="btn-secondary px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ← 上一位
                </button>
                <span className="text-xs font-bold tabular-nums text-secondary">
                  {position + 1} / {queue.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerId(null)}
                  className="btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  关闭
                </button>
                {canScore && (
                  <>
                    <button
                      type="button"
                      disabled={drawerSaving}
                      onClick={() => handleDrawerSave()}
                      className="btn-secondary border px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {drawerSaving ? "保存中..." : "保存并关闭"}
                    </button>
                    {position < queue.length - 1 && (
                      <button
                        type="button"
                        disabled={drawerSaving}
                        onClick={() => handleDrawerSave({ advance: true })}
                        className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        保存并切下一位 →
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-5">
            {/* Section 1: 分项积分打分 */}
            <section className="space-y-3">
              <h3 className="text-sm font-extrabold">分项积分打分</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {drawerTemplateItems.map((item) => (
                  <ScoreStepper
                    key={item.code}
                    value={activeRow.scores[item.code] ?? 0}
                    onChange={(v) =>
                      updateRowScore(drawerIdx, item.code, v === "" ? 0 : v, item.maxScore, drawerTemplateItems)
                    }
                    min={0}
                    max={item.maxScore}
                    disabled={!canScore}
                    label={item.label}
                    hint={`${item.day} · 满分 ${item.maxScore}`}
                    quickValues={[{ label: "0", value: 0 }, { label: "满分", value: item.maxScore }]}
                  />
                ))}
              </div>
            </section>

            {/* Section 2: 学科功底测 */}
            <section className="space-y-3 border-t border-(--border-subtle) pt-4">
              <h3 className="text-sm font-extrabold">学科功底测</h3>
              <ScoreStepper
                value={activeRow.subjectTestScore}
                onChange={(v) => updateRowField(drawerIdx, "subjectTestScore", v)}
                min={0}
                max={100}
                allowEmpty
                disabled={!canScore}
                label="学科功底测成绩"
                hint="0–100 分"
                placeholder="未录入"
                quickValues={[{ label: "60", value: 60 }, { label: "80", value: 80 }, { label: "90", value: 90 }]}
              />
            </section>

            {/* Section 3: 重点关注标签 & 前 4 周带教建议 */}
            <section className="space-y-3 border-t border-(--border-subtle) pt-4">
              <h3 className="text-sm font-extrabold">重点关注标签与前 4 周带教建议 · 新师可见</h3>
              <div className="flex flex-wrap gap-2">
                {PRESERVICE_FOCUS_TAGS.map((tag) => {
                  const selected = activeRow.focusTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={!canScore}
                      onClick={() => toggleRowTag(drawerIdx, tag)}
                      className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        selected
                          ? "surface-warm-soft border-(--warm-border) font-bold"
                          : "bg-(--surface-card) border-(--border-subtle) text-secondary hover:border-(--warm-border)"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <textarea
                rows={3}
                disabled={!canScore}
                value={activeRow.first4WeeksFocus}
                onChange={(e) => updateRowField(drawerIdx, "first4WeeksFocus", e.target.value)}
                placeholder="前 4 周带教重点建议（如课堂节奏、家校沟通、板书规范...）"
                className="input-refined w-full p-3 text-sm"
              />
            </section>

            {/* Section 4: 阶段观察与评价 */}
            <section className="space-y-3 border-t border-(--border-subtle) pt-4">
              <h3 className="text-sm font-extrabold">阶段观察与评价 · 仅内部可见，新师不可见</h3>
              <div className="space-y-3">
                <div>
                  <label className="text-secondary mb-1 block text-xs font-semibold">课堂 / 阶段表现</label>
                  <textarea
                    rows={2}
                    disabled={!canScore}
                    value={activeRow.trainerStageEval}
                    onChange={(e) => updateRowField(drawerIdx, "trainerStageEval", e.target.value)}
                    placeholder="课堂/阶段表现观察..."
                    className="input-refined w-full h-11 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-secondary mb-1 block text-xs font-semibold">态度与抗压能力</label>
                  <input
                    disabled={!canScore}
                    value={activeRow.trainerAttitudeEval}
                    onChange={(e) => updateRowField(drawerIdx, "trainerAttitudeEval", e.target.value)}
                    placeholder="态度与抗压能力观察..."
                    className="input-refined w-full h-11 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="text-secondary mb-1 block text-xs font-semibold">沟通与团队融入</label>
                  <input
                    disabled={!canScore}
                    value={activeRow.trainerSocialEval}
                    onChange={(e) => updateRowField(drawerIdx, "trainerSocialEval", e.target.value)}
                    placeholder="沟通与团队融入观察..."
                    className="input-refined w-full h-11 px-3 text-sm"
                  />
                </div>
              </div>
            </section>

            {/* Section 5: 例外与清理 */}
            {(canScore || canException) && (
              <section className="space-y-3 border-t border-(--border-subtle) pt-4">
                <h3 className="text-sm font-extrabold">例外与清理</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {canScore && (
                    <button
                      type="button"
                      onClick={() => handleClearScores(activeRow)}
                      className="btn-secondary border px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Eraser className="w-3 h-3 inline mr-1" aria-hidden="true" /> 清空误录
                    </button>
                  )}
                  {(() => {
                    const rc = cohorts.find(c => c.id === activeRow.cohortId);
                    const direct = rc?.template?.passMode === "none";
                    const passed = direct || (rc && activeRow.totalPoints >= rc.pointsThreshold);
                    return (
                      !passed &&
                      canException &&
                      activeRow.stage === "职前培训中" &&
                      !activeRow.specialExamOverride
                    );
                  })() && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionReason("");
                        setActionModal({
                          type: "override_exam_entry",
                          teacherId: activeRow.teacherId,
                          name: activeRow.name,
                        });
                      }}
                      className="surface-brand-soft border border-(--brand-soft-border) px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      特批参试
                    </button>
                  )}
                </div>
              </section>
            )}
          </div>
        </SlideDrawer>
      )}

      {/* TAB 2: 分班与二培待入营池 */}
      {activeTab === "enrollment" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: 待入营 + 二培待分班 */}
          <BentoCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm">
                待入营 & 二培回流池（{pendingPool.length} 人）
              </h2>
              {canManageCohort && (
                <div className="flex items-center gap-2">
                  <SelectField
                    value={enrollCohortId}
                    onChange={(e) => setEnrollCohortId(e.target.value)}
                    aria-label="入营目标期次"
                    wrapperClassName="min-w-0"
                    className="!w-auto text-xs font-semibold"
                  >
                    {cohorts
                      .filter((c) => c.status === "进行中")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </SelectField>
                  <button
                    type="button"
                    disabled={selectedPendingIds.length === 0 || !enrollCohortId}
                    onClick={handleBatchEnroll}
                    className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    批量入营 ({selectedPendingIds.length})
                  </button>
                </div>
              )}
            </div>

            {pendingRetrain.length > 0 && (
              <div className="space-y-2">
                <div className="surface-warm-soft text-xs font-bold flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> 二培待分班池（{pendingRetrain.length} 人，将保留前轮记录进入下一轮）
                </div>
                {pendingRetrain.map((p) => (
                  <TactileCheckbox
                    key={p.id}
                    checked={selectedPendingIds.includes(p.id)}
                    onChange={() =>
                      setSelectedPendingIds((prev) =>
                        prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                      )
                    }
                    className="surface-warm-soft rounded-xl border border-(--warm-border) p-3"
                    label={
                      <span>
                        <span className="font-bold">
                          {p.name}（{p.project} · 即将第 {p.trainingRound} 轮）
                        </span>
                        <span className="block text-(--warm-text) mt-0.5 font-normal">
                          {p.finalDecisionNote || "二培打磨"}
                        </span>
                      </span>
                    }
                  />
                ))}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-bold text-secondary">初试待入营池（{pendingWait.length} 人）</div>
              {pendingWait.length === 0 ? (
                <EmptyState
                  compact
                  illustration="caught-up"
                  title="暂无待入营候选人"
                  description="招聘流程转入待入营阶段后会出现在这里。"
                />
              ) : (
                pendingWait.map((p) => (
                  <TactileCheckbox
                    key={p.id}
                    checked={selectedPendingIds.includes(p.id)}
                    onChange={() =>
                      setSelectedPendingIds((prev) =>
                        prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                      )
                    }
                    className="surface-subtle rounded-xl border border-(--border-subtle) p-3"
                    label={
                      <span>
                        <span className="font-bold">
                          {p.name} · {p.project} · {p.schoolTag}
                        </span>
                        <span className="text-secondary mt-0.5 block font-normal">
                          {p.university} · 意向：{p.targetCampus || "-"}
                        </span>
                      </span>
                    }
                  />
                ))
              )}
            </div>
          </BentoCard>

          {/* Right: 当前在营异动与撤回/恢复 */}
          <BentoCard className="space-y-3">
            <h2 className="font-bold text-sm">
              在营学员调度、误拉撤回与恢复在训（{filteredRows.length} 人）
            </h2>
            {filteredRows.length === 0 ? (
              <EmptyState
                illustration="garden"
                title="当前期次暂无学员"
                description="从左侧待入营池选择学员批量入营后，将在这里调度。"
              />
            ) : (
              <div className="space-y-2.5">
                {filteredRows.map((r) => (
                  <div
                    key={r.teacherId}
                    className="p-3 rounded-xl border border-(--border-subtle) surface-subtle flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <strong>{r.name}</strong>
                      <span className="text-secondary ml-2">
                        {r.project} · 第{r.trainingRound}轮 · {displayStageLabel(r.stage)} · {r.totalPoints}分
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.stage === "职前淘汰" ? (
                        canException && (
                          <button
                            type="button"
                            onClick={() => handleRestoreDropout(r)}
                            className="btn-secondary px-2.5 py-1 rounded-lg font-semibold"
                          >
                            <RotateCcw className="w-3 h-3 inline mr-1" /> 恢复误标
                          </button>
                        )
                      ) : (
                        <>
                          <IssueActivationButton teacherProfileId={r.teacherId} name={r.name} />
                          {canManageCohort && r.examCount === 0 && (
                            <button
                              type="button"
                              onClick={() => handleRevertEnroll(r)}
                              className="btn-secondary px-2 py-1 rounded-lg font-semibold"
                            >
                              撤回入营
                            </button>
                          )}
                          {canManageCohort && (
                            <button
                              type="button"
                              onClick={() => {
                                setTransferTargetCohortId(cohorts[0]?.id || "");
                                setActionReason("");
                                setActionModal({
                                  type: "transfer_cohort",
                                  teacherId: r.teacherId,
                                  name: r.name,
                                });
                              }}
                              className="surface-brand-soft border border-(--brand-soft-border) px-2 py-1 rounded-lg font-semibold cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3 h-3 inline mr-1" /> 调期
                            </button>
                          )}
                          {canException && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionReason("");
                                  setActionModal({
                                    type: "mark_noshow",
                                    teacherId: r.teacherId,
                                    name: r.name,
                                  });
                                }}
                                className="surface-warm-soft border border-(--warm-border) px-2 py-1 rounded-lg font-semibold cursor-pointer"
                              >
                                <UserX className="w-3 h-3 inline mr-1" /> 爽约
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionReason("");
                                  setActionModal({
                                    type: "drop_out",
                                    teacherId: r.teacherId,
                                    name: r.name,
                                  });
                                }}
                                className="surface-danger-soft border border-(--danger-border) px-2 py-1 rounded-lg font-semibold cursor-pointer"
                              >
                                <Ban className="w-3 h-3 inline mr-1" /> 办理退营
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>
        </div>
      )}

      {/* TAB 3: 心得与请假在线审阅 */}
      {activeTab === "inbox" && (
        <div className="space-y-4">
          <p className="text-xs leading-5 text-secondary">
            及时回应学员的每日心得和请假需求，让新师从职前第一天感受到团队的温度。
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <BentoCard className="space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-brand" aria-hidden="true" />
              学员培训心得提交列表（{submissions.length} 份）
            </h2>
            {submissions.length === 0 ? (
              <EmptyState
                illustration="caught-up"
                title="暂无培训心得记录"
                description="学员在职前训练营提交心得后，将在这里等待审阅。"
              />
            ) : (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {submissions.map((s) => (
                  <BentoCard key={s.id} tone="subtle" padding="sm" className="text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong>{s.teacher.name}</strong>
                        <span className="text-secondary ml-2">
                          {s.teacher.project} · {s.dayLabel} · {s.courseTitle}
                        </span>
                      </div>
                      <StatusBadge
                        tone={s.reviewedBy ? "success" : "warm"}
                        label={s.reviewedBy ? `已阅 (${s.reviewedBy})` : "待审阅"}
                        icon={
                          s.reviewedBy ? (
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Hourglass className="w-3 h-3" aria-hidden="true" />
                          )
                        }
                      />
                    </div>
                    <p className="leading-relaxed">{s.content}</p>
                    {s.reviewerComment && (
                      <div className="surface-brand-soft p-2 rounded">
                        现有批注：{s.reviewerComment}
                      </div>
                    )}
                    {canScore && (
                      <>
                      {!s.reviewedAt && (
                        <div className="flex flex-wrap gap-1.5">
                          {REFLECTION_REPLY_STARTERS.map((tip) => (
                            <button
                              key={tip}
                              type="button"
                              onClick={() =>
                                applyReplyStarter(setReviewComments, s.id, tip, s.reviewerComment ?? "")
                              }
                              className="surface-brand-soft inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold hover:border-(--brand-soft-border)"
                            >
                              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                              {tip}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          value={reviewComments[s.id] ?? s.reviewerComment ?? ""}
                          onChange={(e) =>
                            setReviewComments((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          placeholder="填写审阅点评与改进建议..."
                          className="input-refined flex-1 px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() => handleReviewSubmission(s.id)}
                          className="btn-primary-glow px-3 py-1.5 rounded-lg font-semibold cursor-pointer whitespace-nowrap"
                        >
                          保存批注
                        </button>
                      </div>
                      </>
                    )}
                  </BentoCard>
                ))}
              </div>
            )}
          </BentoCard>

          <BentoCard className="space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-(--warm-color)" aria-hidden="true" />
              职前在线请假审批（{leaveRequests.length} 条）
            </h2>
            {leaveRequests.length === 0 ? (
              <EmptyState
                illustration="caught-up"
                title="暂无请假申请"
                description="学员提交请假申请后，将在这里等待审批。"
              />
            ) : (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {leaveRequests.map((lv) => (
                  <BentoCard key={lv.id} tone="subtle" padding="sm" className="text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong>{lv.teacher.name}</strong>
                        <span className="text-secondary ml-2">
                          {lv.teacher.project} · 请假日期：{lv.leaveDate}
                        </span>
                      </div>
                      <StatusBadge
                        tone={
                          lv.status === "已批准"
                            ? "success"
                            : lv.status === "已驳回"
                              ? "danger"
                              : "warm"
                        }
                        label={lv.status}
                        icon={
                          lv.status === "已批准" ? (
                            <UserCheck className="w-3 h-3" aria-hidden="true" />
                          ) : lv.status === "已驳回" ? (
                            <UserX className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Hourglass className="w-3 h-3" aria-hidden="true" />
                          )
                        }
                      />
                    </div>
                    <div className="leading-relaxed">事由：{lv.reason}</div>
                    {lv.proofNote && <div className="text-secondary">说明：{lv.proofNote}</div>}
                    {(canScore || canException) && (
                      <>
                      {lv.status === "待审批" && (
                        <div className="flex flex-wrap gap-1.5">
                          {LEAVE_REPLY_STARTERS.map((tip) => (
                            <button
                              key={tip}
                              type="button"
                              onClick={() =>
                                applyReplyStarter(setLeaveNotes, lv.id, tip, lv.reviewerNote ?? "")
                              }
                              className="surface-brand-soft inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold hover:border-(--brand-soft-border)"
                            >
                              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                              {tip}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <input
                          value={leaveNotes[lv.id] ?? lv.reviewerNote ?? ""}
                          onChange={(e) =>
                            setLeaveNotes((prev) => ({ ...prev, [lv.id]: e.target.value }))
                          }
                          placeholder="审批意见（如补课要求）..."
                          className="input-refined flex-1 px-2.5 py-1.5 min-w-[160px]"
                        />
                        <button
                          type="button"
                          onClick={() => handleReviewLeave(lv.id, "已批准")}
                          className="btn-primary-glow px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
                        >
                          <UserCheck className="w-3 h-3 inline mr-1" /> 批准
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewLeave(lv.id, "已驳回")}
                          className="surface-danger-soft border border-(--danger-border) px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
                        >
                          驳回
                        </button>
                      </div>
                      </>
                    )}
                  </BentoCard>
                ))}
              </div>
            )}
          </BentoCard>
          </div>
        </div>
      )}

      {/* TAB 4: 期次与方案模板 CRUD */}
      {activeTab === "manage" && (
        <div className="space-y-6">
          {/* Cohort CRUD */}
          <BentoCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm">培训期次管理</h2>
              {canManageCohort && (
                <button
                  type="button"
                  onClick={openCreateCohort}
                  className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 新建培训期次
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {cohorts.map((c) => {
                const count = c._count?.teachers ?? 0;
                const enrCount = c._count?.enrollments ?? 0;
                return (
                  <BentoCard key={c.id} tone="subtle" padding="sm" className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CohortBadge kind="preservice" name={c.name} mode={c.mode} status={c.status} showPrefix className="max-w-full !whitespace-normal break-all" />
                        <div className="text-secondary mt-0.5">
                          {c.startDate} ~ {c.endDate}
                        </div>
                      </div>
                      <StatusBadge
                        tone={c.status === "进行中" ? "success" : "neutral"}
                        label={c.status}
                      />
                    </div>
                    <div className="text-secondary">
                      方案：{c.template?.name || "默认标准版"} · 门槛：
                      {c.template?.passMode === "none" ? "免门槛" : `${c.pointsThreshold}分`}
                    </div>
                    <div className="text-muted">
                      <div className="flex flex-wrap gap-1 mb-1">
                        {(c.projects.length ? c.projects : [c.businessLine]).map((p) => <ProjectBadge key={p} project={p} size="xs" />)}
                      </div>
                      运营：{c.opsOwnerName || "-"} · 在籍 {count} 人
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {canManageCohort && (
                        <button
                          type="button"
                          onClick={() => openEditCohort(c)}
                          className="btn-secondary px-2.5 py-1 rounded-lg font-semibold"
                        >
                          <Edit3 className="w-3 h-3 inline mr-1" /> 编辑
                        </button>
                      )}
                      {canException && (
                        <button
                          type="button"
                          onClick={() => handleToggleCohortStatus(c)}
                          className="btn-secondary px-2.5 py-1 rounded-lg font-semibold"
                        >
                          <Archive className="w-3 h-3 inline mr-1" />
                          {c.status === "进行中" ? "结营归档" : "重开期次"}
                        </button>
                      )}
                      {canException && count === 0 && enrCount === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCohort(c)}
                          className="surface-danger-soft border border-(--danger-border) px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 inline mr-1" /> 删除空期次
                        </button>
                      )}
                    </div>
                  </BentoCard>
                );
              })}
            </div>
          </BentoCard>

          {/* Template CRUD */}
          <BentoCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-sm">职前培训方案模板</h2>
                <p className="text-[11px] text-secondary mt-0.5">
                  支持「标准开营版」与「单项目直通免开营版」自由新建、编辑打分项，新建期次时按需绑定。
                </p>
              </div>
              {canManageTemplates && (
                <button
                  type="button"
                  onClick={openCreateTemplate}
                  className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 新建方案模板
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {templates.map((t) => (
                <BentoCard key={t.id} tone="subtle" padding="sm" className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-sm">{t.name}</div>
                      <div className="text-secondary mt-0.5">{t.description || "无描述"}</div>
                    </div>
                    <StatusBadge
                      tone={t.passMode === "none" ? "success" : "brand"}
                      label={t.passMode === "none" ? "直通免卡" : `门槛 ${t.pointsThreshold}分`}
                      className="whitespace-nowrap"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {t.items.map((it) => (
                      <span key={it.code} className="px-2 py-0.5 rounded bg-(--surface-card) border border-(--border-subtle) text-secondary">
                        {it.day}·{it.label}({it.maxScore})
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-1 text-muted">
                    <span>已被 {t._count?.cohorts ?? 0} 个期次使用</span>
                    {canManageTemplates && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditTemplate(t)}
                          className="btn-secondary px-2.5 py-1 rounded-lg font-semibold"
                        >
                          编辑
                        </button>
                        {!t.isDefault && (t._count?.cohorts ?? 0) === 0 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(t)}
                            className="surface-danger-soft border border-(--danger-border) px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                          >
                            删除
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </BentoCard>
              ))}
            </div>
          </BentoCard>
        </div>
      )}

      {/* Action Modal (调期 / 爽约 / 退营 / 特批) */}
      <ModalPortal open={Boolean(actionModal)} onClose={() => setActionModal(null)}>
        {actionModal && (
          <form onSubmit={handleSubmitRowAction} className="space-y-4">
            <h2 className="text-lg font-extrabold">
              {actionModal.type === "transfer_cohort" && `请假调期：${actionModal.name}`}
              {actionModal.type === "drop_out" && `中途退营 / 劝退：${actionModal.name}`}
              {actionModal.type === "mark_noshow" && `标记爽约未到：${actionModal.name}`}
              {actionModal.type === "override_exam_entry" && `低分特批参试：${actionModal.name}`}
            </h2>
            {actionModal.type === "transfer_cohort" && (
              <SelectField
                label="调入目标期次 *"
                required
                value={transferTargetCohortId}
                onChange={(e) => setTransferTargetCohortId(e.target.value)}
              >
                {cohorts
                  .filter((c) => c.status === "进行中")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </SelectField>
            )}
            <div>
              <label className="text-secondary mb-1 block text-xs font-semibold">操作理由 *</label>
              <textarea
                rows={3}
                required
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="请填写明确原因..."
                className="input-refined w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="btn-secondary px-4 py-2 rounded-xl text-sm"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                确认执行
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* Cohort Create / Edit Modal */}
      <ModalPortal open={cohortModalOpen} onClose={() => setCohortModalOpen(false)}>
        <form onSubmit={handleSaveCohort} className="space-y-4">
          <h2 className="text-lg font-extrabold">
            {editingCohortId ? "编辑培训期次" : "新建培训期次"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-secondary mb-1 block font-semibold">期次名称 *</label>
              <input
                required
                value={cohortForm.name}
                onChange={(e) => setCohortForm({ ...cohortForm, name: e.target.value })}
                placeholder="如 FY27Q3-二期"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <SelectField
              label="培养方案模板 *"
              value={cohortForm.templateId}
              onChange={(e) => {
                const tpl = templates.find((x) => x.id === e.target.value);
                setCohortForm({
                  ...cohortForm,
                  templateId: e.target.value,
                  pointsThreshold: tpl ? tpl.pointsThreshold : cohortForm.pointsThreshold,
                });
              }}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="开班模式"
              value={cohortForm.mode}
              onChange={(e) =>
                setCohortForm({ ...cohortForm, mode: e.target.value as "multi" | "single" })
              }
            >
              <option value="multi">多项目合营（通识+分科）</option>
              <option value="single">单项目直通 / 专班</option>
            </SelectField>
            <div>
              <label className="text-secondary mb-1 block font-semibold">本期门槛积分（免卡填 0）</label>
              <input
                type="number"
                min={0}
                max={100}
                value={cohortForm.pointsThreshold}
                onChange={(e) =>
                  setCohortForm({ ...cohortForm, pointsThreshold: Number(e.target.value) })
                }
                className="input-refined w-full h-11 px-3 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="text-secondary mb-1 block font-semibold">开始日期</label>
              <input
                type="date"
                value={cohortForm.startDate}
                onChange={(e) => setCohortForm({ ...cohortForm, startDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-secondary mb-1 block font-semibold">结营日期</label>
              <input
                type="date"
                value={cohortForm.endDate}
                onChange={(e) => setCohortForm({ ...cohortForm, endDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-secondary mb-1 block font-semibold">师训运营负责人</label>
              <input
                value={cohortForm.opsOwnerName}
                onChange={(e) => setCohortForm({ ...cohortForm, opsOwnerName: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-secondary mb-1 block font-semibold">主责培训师（逗号分隔）</label>
              <input
                value={cohortForm.leadTrainersText}
                onChange={(e) => setCohortForm({ ...cohortForm, leadTrainersText: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="text-xs space-y-1.5">
            <label className="text-secondary block font-semibold">覆盖项目</label>
            <div className="flex flex-wrap gap-2">
              {projects.map((p) => {
                const checked = cohortForm.projects.includes(p);
                return (
                  <TactileCheckbox
                    key={p}
                    checked={checked}
                    onChange={() =>
                      setCohortForm({
                        ...cohortForm,
                        projects: checked
                          ? cohortForm.projects.filter((x) => x !== p)
                          : [...cohortForm.projects, p],
                      })
                    }
                    label={p}
                    className="surface-subtle rounded-lg border border-(--border-subtle) px-2.5 py-1"
                  />
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCohortModalOpen(false)}
              className="btn-secondary px-4 py-2 rounded-xl text-xs"
            >
              取消
            </button>
            <button type="submit" className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-bold cursor-pointer">
              保存期次
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Template Create / Edit Modal */}
      <ModalPortal open={tplModalOpen} onClose={() => setTplModalOpen(false)}>
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <h2 className="text-lg font-extrabold">
            {editingTplId ? "编辑职前方案模板" : "新建职前方案模板"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-secondary mb-1 block font-semibold">模板名称 *</label>
              <input
                required
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                placeholder="如：周末两天精华营"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <SelectField
              label="达标校验方式"
              value={tplForm.passMode}
              onChange={(e) =>
                setTplForm({ ...tplForm, passMode: e.target.value as "points" | "none" })
              }
            >
              <option value="points">积分达标制（须满门槛分抽签）</option>
              <option value="none">直通免门槛（直接参试抽签）</option>
            </SelectField>
            <div>
              <label className="text-secondary mb-1 block font-semibold">积分门槛（分）</label>
              <input
                type="number"
                min={0}
                max={200}
                disabled={tplForm.passMode === "none"}
                value={tplForm.passMode === "none" ? 0 : tplForm.pointsThreshold}
                onChange={(e) =>
                  setTplForm({ ...tplForm, pointsThreshold: Number(e.target.value) })
                }
                className="input-refined w-full h-11 px-3 text-sm font-semibold disabled:bg-(--surface-subtle)"
              />
            </div>
            <div className="pt-3">
              <TactileCheckbox
                checked={tplForm.hasOpening}
                onChange={(checked) => setTplForm({ ...tplForm, hasOpening: checked })}
                label="包含统一开营培训仪式"
              />
            </div>
          </div>
          <div className="text-xs">
            <label className="text-secondary mb-1 block font-semibold">方案说明</label>
            <input
              value={tplForm.description}
              onChange={(e) => setTplForm({ ...tplForm, description: e.target.value })}
              className="input-refined w-full px-3 py-2"
            />
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-secondary">考核评分项列表</span>
              <button
                type="button"
                onClick={() =>
                  setTplForm({
                    ...tplForm,
                    items: [
                      ...tplForm.items,
                      {
                        code: `item_${tplForm.items.length + 1}`,
                        label: "新考核项",
                        day: "Day1",
                        maxScore: 10,
                        defaultScore: 8,
                        category: "任务",
                      },
                    ],
                  })
                }
                className="text-brand font-semibold hover:underline cursor-pointer"
              >
                + 新增维度
              </button>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {tplForm.items.map((it, i) => (
                <div key={i} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    value={it.day}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.map((x, idx) =>
                          idx === i ? { ...x, day: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="Day"
                    className="input-refined col-span-2 px-2 py-1"
                  />
                  <input
                    value={it.label}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.map((x, idx) =>
                          idx === i ? { ...x, label: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="维度名称"
                    className="input-refined col-span-4 px-2 py-1"
                  />
                  <input
                    type="number"
                    min={1}
                    value={it.maxScore}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.map((x, idx) =>
                          idx === i ? { ...x, maxScore: Number(e.target.value) } : x
                        ),
                      })
                    }
                    title="满分"
                    className="input-refined col-span-2 h-11 px-3 text-sm font-semibold text-center"
                  />
                  <input
                    type="number"
                    min={0}
                    value={it.defaultScore}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.map((x, idx) =>
                          idx === i ? { ...x, defaultScore: Number(e.target.value) } : x
                        ),
                      })
                    }
                    title="默认分"
                    className="input-refined col-span-2 h-11 px-3 text-sm font-semibold text-center"
                  />
                  <button
                    type="button"
                    disabled={tplForm.items.length <= 1}
                    onClick={() =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.filter((_, idx) => idx !== i),
                      })
                    }
                    className="col-span-2 text-(--danger-text) hover:underline disabled:opacity-30 cursor-pointer"
                  >
                    移除
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTplModalOpen(false)}
              className="btn-secondary px-4 py-2 rounded-xl text-xs"
            >
              取消
            </button>
            <button type="submit" className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-bold cursor-pointer">
              保存方案模板
            </button>
          </div>
        </form>
      </ModalPortal>
    </PageWrapper>
  );
}
