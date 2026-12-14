"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  ArrowRightLeft,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  Edit3,
  Eraser,
  Layers,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { IssueActivationButton, useAuth } from "@/components/AuthContext";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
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
  const { can } = useAuth();
  const [activeTab, setActiveTab] = useState<MainTab>("scoring");
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [cohortId, setCohortId] = useState("全部");
  const [rows, setRows] = useState<ScoreRow[]>([]);
  const [pendingPool, setPendingPool] = useState<PendingCandidate[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveItem[]>([]);
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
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

  const load = useCallback((cid = cohortId) => {
    Promise.all([
      fetch(`/api/preservice${cid !== "全部" ? `?cohortId=${encodeURIComponent(cid)}` : ""}`).then(
        (r) => r.json()
      ),
      fetch("/api/config").then((r) => r.json()),
    ]).then(([preRes, cfgRes]) => {
      if (Array.isArray(cfgRes.projects) && cfgRes.projects.length > 0) {
        setProjects(cfgRes.projects);
      }
      const cList = (preRes.cohorts || []) as CohortItem[];
      const tList = (preRes.templates || []) as TemplateItem[];
      setCohorts(cList);
      setTemplates(tList);
      setSubmissions(preRes.submissions || []);
      setLeaveRequests(preRes.leaveRequests || []);
      setPendingPool(preRes.pendingCandidates || []);

      if (!enrollCohortId) {
        const firstActive = cList.find((c) => c.status === "进行中") || cList[0];
        if (firstActive) setEnrollCohortId(firstActive.id);
      }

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
  }, [cohortId, enrollCohortId]);

  useEffect(() => {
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


  const updateRowScore = (idx: number, code: string, val: number, maxScore: number) => {
    const clean = Math.max(0, Math.min(maxScore, Number.isNaN(val) ? 0 : val));
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const nextScores = { ...r.scores, [code]: clean };
        return {
          ...r,
          scores: nextScores,
          totalPoints: calcDynamicPreServicePoints(activeTemplateItems, nextScores),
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
        body: JSON.stringify({ rows }),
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
    load(enrollCohortId);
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
    setMsg(`已撤回「${row.name}」的入营记录，退回至「${d.stage}」池`);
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
    setMsg(`已恢复「${row.name}」在训状态（当前阶段：${d.stage}）`);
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
    if (d.cohort?.id && !editingCohortId) setCohortId(d.cohort.id);
    load(d.cohort?.id || cohortId);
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
    load("全部");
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

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            职前训练营工作台
          </h1>
          <select
            value={cohortId}
            onChange={(e) => setCohortId(e.target.value)}
            className="input-refined px-3 py-1.5 text-xs font-semibold"
          >
            <option value="全部">全部培训期次</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.template?.name || c.businessLine}（{c.status}）
              </option>
            ))}
          </select>
          {activeCohort && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
              {isNoThresholdMode
                ? "精简直通版 · 免积分门槛"
                : `门槛：${activeCohort.pointsThreshold} 分`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canScore && activeTab === "scoring" && (
            <button
              onClick={handleSaveAll}
              disabled={saving || rows.length === 0}
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? "保存中..." : "保存全班动态评分"}
            </button>
          )}
        </div>
      </div>

      {/* 4 Main Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "scoring", label: "动态评分与达标看板", count: rows.length, icon: ShieldCheck },
          { key: "enrollment", label: "分班与二培待入营池", count: pendingPool.length, icon: Users },
          {
            key: "inbox",
            label: "心得与请假审阅",
            count:
              submissions.filter((s) => !s.reviewedBy).length +
              leaveRequests.filter((l) => l.status === "待审批").length,
            icon: BookOpen,
          },
          { key: "manage", label: "期次与方案模板 CRUD", count: cohorts.length, icon: Layers },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key as MainTab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-2 cursor-pointer transition-colors ${
                active
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                  active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {err}
        </div>
      )}
      {createdAccounts.length > 0 && (
        <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-xs space-y-1">
          <div className="font-bold">已创建以下账号。可使用企业登录，本地设密请联系账号管理员单独领取激活码。</div>
          <div className="flex flex-wrap gap-2">
            {createdAccounts.map((a) => (
              <span
                key={a.username}
                className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 font-mono"
              >
                {a.name}：{a.username}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* TAB 1: 动态评分看板 */}
      {activeTab === "scoring" && (
        <div className="card-surface overflow-x-auto">
          {cohortId === "全部" && (
            <div className="px-4 py-2.5 bg-indigo-50/70 border-b border-indigo-100 text-xs text-indigo-900">
              提示：当前处于「全部期次」汇总视图，按默认标准列展示；选择具体期次（如「精简直通班」）可切换为该期次专属模板维度。
            </div>
          )}
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                <th className="py-3 px-3 sticky left-0 bg-slate-50 z-10 min-w-[140px]">学员</th>
                {activeTemplateItems.map((item) => (
                  <th key={item.code} className="py-3 px-2.5 whitespace-nowrap">
                    <div>{item.label}</div>
                    <div className="text-[10px] font-normal text-slate-400">
                      {item.day} · 满分 {item.maxScore}
                    </div>
                  </th>
                ))}
                <th className="py-3 px-2.5 whitespace-nowrap">总分 / 门槛</th>
                <th className="py-3 px-2.5 whitespace-nowrap">功底测</th>
                <th className="py-3 px-3 min-w-[230px]">重点关注标签 & 前4周建议</th>
                <th className="py-3 px-3 min-w-[220px]">阶段观察（表现 / 态度 / 社交）</th>
                <th className="py-3 px-3">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={activeTemplateItems.length + 5} className="py-10 text-center text-slate-400">
                    当前期次下暂无在营培训学员，请到「分班与二培待入营池」拉人入班
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const rowCohort = cohorts.find(c => c.id === r.cohortId);
                  const direct = rowCohort?.template?.passMode === "none";
                  const passed = direct || (rowCohort && r.totalPoints >= rowCohort.pointsThreshold);
                  return (
                    <tr key={r.teacherId} className="hover:bg-slate-50/60 align-top">
                      <td className="py-3 px-3 sticky left-0 bg-white z-10 border-r border-slate-100">
                        <Link
                          href={`/teachers/${r.teacherId}?tab=preservice`}
                          className="font-bold text-slate-900 hover:text-indigo-600"
                        >
                          {r.name}
                        </Link>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {r.project} · 第{r.trainingRound}轮
                        </div>
                        {r.stage === "职前淘汰" && (
                          <span className="inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                            已淘汰
                          </span>
                        )}
                      </td>

                      {activeTemplateItems.map((item) => (
                        <td key={item.code} className="py-3 px-2.5">
                          <input
                            type="number"
                            min={0}
                            max={item.maxScore}
                            disabled={!canScore}
                            value={r.scores[item.code] ?? 0}
                            onChange={(e) =>
                              updateRowScore(idx, item.code, Number(e.target.value), item.maxScore)
                            }
                            className="input-refined w-16 px-2 py-1 text-center font-bold"
                          />
                        </td>
                      ))}

                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full font-extrabold ${
                            passed
                              ? "bg-emerald-50 text-emerald-700"
                              : r.specialExamOverride
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5" />
                          )}
                          {r.totalPoints}{direct ? "（直通）" : !rowCohort ? "（待核期次）" :
                            !passed && r.specialExamOverride ? "（特批）" : !activeCohort ? " / " + rowCohort.pointsThreshold : ""}
                        </span>
                      </td>

                      <td className="py-3 px-2.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!canScore}
                          value={r.subjectTestScore}
                          onChange={(e) =>
                            updateRowField(
                              idx,
                              "subjectTestScore",
                              e.target.value === "" ? "" : Number(e.target.value)
                            )
                          }
                          placeholder="-"
                          className="input-refined w-16 px-2 py-1 text-center font-semibold"
                        />
                      </td>

                      <td className="py-3 px-3 space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          {PRESERVICE_FOCUS_TAGS.slice(0, 4).map((tag) => {
                            const selected = r.focusTags.includes(tag);
                            return (
                              <button
                                key={tag}
                                type="button"
                                disabled={!canScore}
                                onClick={() => toggleRowTag(idx, tag)}
                                className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer ${
                                  selected
                                    ? "bg-amber-100 border-amber-300 text-amber-950 font-bold"
                                    : "bg-white border-slate-200 text-slate-500"
                                }`}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          disabled={!canScore}
                          value={r.first4WeeksFocus}
                          onChange={(e) => updateRowField(idx, "first4WeeksFocus", e.target.value)}
                          placeholder="前4周带教重点建议..."
                          className="input-refined w-full px-2 py-1 text-[11px]"
                        />
                      </td>

                      <td className="py-3 px-3 space-y-1">
                        <input
                          disabled={!canScore}
                          value={r.trainerStageEval}
                          onChange={(e) => updateRowField(idx, "trainerStageEval", e.target.value)}
                          placeholder="课堂/阶段表现"
                          className="input-refined w-full px-2 py-1 text-[11px]"
                        />
                        <div className="grid grid-cols-2 gap-1">
                          <input
                            disabled={!canScore}
                            value={r.trainerAttitudeEval}
                            onChange={(e) => updateRowField(idx, "trainerAttitudeEval", e.target.value)}
                            placeholder="态度/抗压"
                            className="input-refined w-full px-2 py-1 text-[11px]"
                          />
                          <input
                            disabled={!canScore}
                            value={r.trainerSocialEval}
                            onChange={(e) => updateRowField(idx, "trainerSocialEval", e.target.value)}
                            placeholder="沟通融入"
                            className="input-refined w-full px-2 py-1 text-[11px]"
                          />
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap space-y-1">
                        {r.stage === "职前培训中" && <IssueActivationButton teacherProfileId={r.teacherId} name={r.name} />}
                        {canScore && (
                          <button
                            type="button"
                            onClick={() => handleClearScores(r)}
                            className="block w-full px-2 py-1 rounded border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
                          >
                            <Eraser className="w-3 h-3 inline mr-1" /> 清空误录
                          </button>
                        )}
                        {!passed && canException && r.stage === "职前培训中" && !r.specialExamOverride && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionReason("");
                              setActionModal({
                                type: "override_exam_entry",
                                teacherId: r.teacherId,
                                name: r.name,
                              });
                            }}
                            className="block w-full px-2 py-1 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-semibold cursor-pointer"
                          >
                            特批参试
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: 分班与二培待入营池 */}
      {activeTab === "enrollment" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: 待入营 + 二培待分班 */}
          <div className="card-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900 text-sm">
                待入营 & 二培回流池（{pendingPool.length} 人）
              </h2>
              {canManageCohort && (
                <div className="flex items-center gap-2">
                  <select
                    value={enrollCohortId}
                    onChange={(e) => setEnrollCohortId(e.target.value)}
                    className="input-refined px-2.5 py-1.5 text-xs font-semibold"
                  >
                    {cohorts
                      .filter((c) => c.status === "进行中")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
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
                <div className="text-xs font-bold text-amber-800 flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" /> 二培待分班池（{pendingRetrain.length} 人，将保留前轮记录进入下一轮）
                </div>
                {pendingRetrain.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selectedPendingIds.includes(p.id)}
                      onChange={() =>
                        setSelectedPendingIds((prev) =>
                          prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                        )
                      }
                    />
                    <div className="flex-1">
                      <div className="font-bold text-slate-900">
                        {p.name}（{p.project} · 即将第 {p.trainingRound} 轮）
                      </div>
                      <div className="text-amber-900 mt-0.5">{p.finalDecisionNote || "二培打磨"}</div>
                    </div>
                  </label>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-600">初试待入营池（{pendingWait.length} 人）</div>
              {pendingWait.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">暂无待入营候选人</div>
              ) : (
                pendingWait.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selectedPendingIds.includes(p.id)}
                      onChange={() =>
                        setSelectedPendingIds((prev) =>
                          prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                        )
                      }
                    />
                    <div>
                      <div className="font-bold text-slate-900">
                        {p.name} · {p.project} · {p.schoolTag}
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        {p.university} · 意向：{p.targetCampus || "-"}
                      </div>
                    </div>
                  </label>
                ))
              )}
            </div>
          </div>

          {/* Right: 当前在营异动与撤回/恢复 */}
          <div className="card-surface p-5 space-y-3">
            <h2 className="font-bold text-slate-900 text-sm">
              在营学员调度、误拉撤回与淘汰恢复（{rows.length} 人）
            </h2>
            {rows.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">当前期次暂无学员</div>
            ) : (
              <div className="space-y-2.5">
                {rows.map((r) => (
                  <div
                    key={r.teacherId}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <strong className="text-slate-900">{r.name}</strong>
                      <span className="text-slate-500 ml-2">
                        {r.project} · 第{r.trainingRound}轮 · {r.stage} · {r.totalPoints}分
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.stage === "职前淘汰" ? (
                        canException && (
                          <button
                            type="button"
                            onClick={() => handleRestoreDropout(r)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold cursor-pointer"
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
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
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
                              className="px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 font-semibold cursor-pointer"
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
                                className="px-2 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 font-semibold cursor-pointer"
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
                                className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                              >
                                <Ban className="w-3 h-3 inline mr-1" /> 退营淘汰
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
          </div>
        </div>
      )}

      {/* TAB 3: 心得与请假在线审阅 */}
      {activeTab === "inbox" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card-surface p-5 space-y-3">
            <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-indigo-600" />
              学员培训心得提交列表（{submissions.length} 份）
            </h2>
            {submissions.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">暂无培训心得记录</div>
            ) : (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {submissions.map((s) => (
                  <div key={s.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-slate-900">{s.teacher.name}</strong>
                        <span className="text-slate-500 ml-2">
                          {s.teacher.project} · {s.dayLabel} · {s.courseTitle}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          s.reviewedBy
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {s.reviewedBy ? `已阅 (${s.reviewedBy})` : "待审阅"}
                      </span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{s.content}</p>
                    {s.reviewerComment && (
                      <div className="p-2 rounded bg-indigo-50 text-indigo-900">
                        现有批注：{s.reviewerComment}
                      </div>
                    )}
                    {canScore && (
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
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer whitespace-nowrap"
                        >
                          保存批注
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-surface p-5 space-y-3">
            <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-amber-600" />
              职前在线请假审批（{leaveRequests.length} 条）
            </h2>
            {leaveRequests.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">暂无请假申请</div>
            ) : (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {leaveRequests.map((lv) => (
                  <div key={lv.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-slate-900">{lv.teacher.name}</strong>
                        <span className="text-slate-500 ml-2">
                          {lv.teacher.project} · 请假日期：{lv.leaveDate}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          lv.status === "已批准"
                            ? "bg-emerald-50 text-emerald-700"
                            : lv.status === "已驳回"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {lv.status}
                      </span>
                    </div>
                    <div className="text-slate-700">事由：{lv.reason}</div>
                    {lv.proofNote && <div className="text-slate-500">说明：{lv.proofNote}</div>}
                    {(canScore || canException) && (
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
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                        >
                          <UserCheck className="w-3 h-3 inline mr-1" /> 批准
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewLeave(lv.id, "已驳回")}
                          className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                        >
                          驳回
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: 期次与方案模板 CRUD */}
      {activeTab === "manage" && (
        <div className="space-y-6">
          {/* Cohort CRUD */}
          <div className="card-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900 text-sm">培训期次管理（CRUD）</h2>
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
                  <div key={c.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-slate-900 text-sm">{c.name}</div>
                        <div className="text-slate-500 mt-0.5">
                          {c.startDate} ~ {c.endDate} · {c.mode === "single" ? "单项目直通" : "多项目合营"}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          c.status === "进行中"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      方案：{c.template?.name || "默认标准版"} · 门槛：
                      {c.template?.passMode === "none" ? "免门槛" : `${c.pointsThreshold}分`}
                    </div>
                    <div className="text-slate-500">
                      项目：{c.projects.join(" / ") || c.businessLine} · 运营：{c.opsOwnerName || "-"} · 在籍 {count} 人
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {canManageCohort && (
                        <button
                          type="button"
                          onClick={() => openEditCohort(c)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 font-semibold cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3 inline mr-1" /> 编辑
                        </button>
                      )}
                      {canException && (
                        <button
                          type="button"
                          onClick={() => handleToggleCohortStatus(c)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-amber-300 font-semibold cursor-pointer"
                        >
                          <Archive className="w-3 h-3 inline mr-1" />
                          {c.status === "进行中" ? "结营归档" : "重开期次"}
                        </button>
                      )}
                      {canException && count === 0 && enrCount === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCohort(c)}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 inline mr-1" /> 删除空期次
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Template CRUD */}
          <div className="card-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-slate-900 text-sm">职前培训方案模板（CRUD）</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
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
                <div key={t.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-slate-900 text-sm">{t.name}</div>
                      <div className="text-slate-500 mt-0.5">{t.description || "无描述"}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 font-bold whitespace-nowrap">
                      {t.passMode === "none" ? "直通免卡" : `门槛 ${t.pointsThreshold}分`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {t.items.map((it) => (
                      <span key={it.code} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                        {it.day}·{it.label}({it.maxScore})
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-1 text-slate-500">
                    <span>已被 {t._count?.cohorts ?? 0} 个期次使用</span>
                    {canManageTemplates && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditTemplate(t)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                        >
                          编辑
                        </button>
                        {!t.isDefault && (t._count?.cohorts ?? 0) === 0 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(t)}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                          >
                            删除
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Action Modal (调期 / 爽约 / 退营 / 特批) */}
      <ModalPortal open={Boolean(actionModal)} onClose={() => setActionModal(null)}>
        {actionModal && (
          <form onSubmit={handleSubmitRowAction} className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">
              {actionModal.type === "transfer_cohort" && `请假调期：${actionModal.name}`}
              {actionModal.type === "drop_out" && `中途退营 / 劝退：${actionModal.name}`}
              {actionModal.type === "mark_noshow" && `标记爽约未到：${actionModal.name}`}
              {actionModal.type === "override_exam_entry" && `低分特批参试：${actionModal.name}`}
            </h2>
            {actionModal.type === "transfer_cohort" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">调入目标期次 *</label>
                <select
                  required
                  value={transferTargetCohortId}
                  onChange={(e) => setTransferTargetCohortId(e.target.value)}
                  className="input-refined w-full px-3 py-2 text-sm"
                >
                  {cohorts
                    .filter((c) => c.status === "进行中")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">操作理由 *</label>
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
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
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
          <h2 className="text-lg font-extrabold text-slate-900">
            {editingCohortId ? "编辑培训期次" : "新建培训期次"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">期次名称 *</label>
              <input
                required
                value={cohortForm.name}
                onChange={(e) => setCohortForm({ ...cohortForm, name: e.target.value })}
                placeholder="如 FY27Q3-二期"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">培养方案模板 *</label>
              <select
                value={cohortForm.templateId}
                onChange={(e) => {
                  const tpl = templates.find((x) => x.id === e.target.value);
                  setCohortForm({
                    ...cohortForm,
                    templateId: e.target.value,
                    pointsThreshold: tpl ? tpl.pointsThreshold : cohortForm.pointsThreshold,
                  });
                }}
                className="input-refined w-full px-3 py-2"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">开班模式</label>
              <select
                value={cohortForm.mode}
                onChange={(e) =>
                  setCohortForm({ ...cohortForm, mode: e.target.value as "multi" | "single" })
                }
                className="input-refined w-full px-3 py-2"
              >
                <option value="multi">多项目合营（通识+分科）</option>
                <option value="single">单项目直通 / 专班</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">本期门槛积分（免卡填 0）</label>
              <input
                type="number"
                min={0}
                max={100}
                value={cohortForm.pointsThreshold}
                onChange={(e) =>
                  setCohortForm({ ...cohortForm, pointsThreshold: Number(e.target.value) })
                }
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">开始日期</label>
              <input
                type="date"
                value={cohortForm.startDate}
                onChange={(e) => setCohortForm({ ...cohortForm, startDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">结营日期</label>
              <input
                type="date"
                value={cohortForm.endDate}
                onChange={(e) => setCohortForm({ ...cohortForm, endDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">师训运营负责人</label>
              <input
                value={cohortForm.opsOwnerName}
                onChange={(e) => setCohortForm({ ...cohortForm, opsOwnerName: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">主责培训师（逗号分隔）</label>
              <input
                value={cohortForm.leadTrainersText}
                onChange={(e) => setCohortForm({ ...cohortForm, leadTrainersText: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="text-xs space-y-1.5">
            <label className="block font-semibold text-slate-600">覆盖项目</label>
            <div className="flex flex-wrap gap-2">
              {projects.map((p) => {
                const checked = cohortForm.projects.includes(p);
                return (
                  <label key={p} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCohortForm({
                          ...cohortForm,
                          projects: checked
                            ? cohortForm.projects.filter((x) => x !== p)
                            : [...cohortForm.projects, p],
                        })
                      }
                    />
                    <span>{p}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCohortModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs cursor-pointer"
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
          <h2 className="text-lg font-extrabold text-slate-900">
            {editingTplId ? "编辑职前方案模板" : "新建职前方案模板"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">模板名称 *</label>
              <input
                required
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                placeholder="如：周末两天精华营"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">达标校验方式</label>
              <select
                value={tplForm.passMode}
                onChange={(e) =>
                  setTplForm({ ...tplForm, passMode: e.target.value as "points" | "none" })
                }
                className="input-refined w-full px-3 py-2"
              >
                <option value="points">积分达标制（须满门槛分抽签）</option>
                <option value="none">直通免门槛（直接参试抽签）</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">积分门槛（分）</label>
              <input
                type="number"
                min={0}
                max={200}
                disabled={tplForm.passMode === "none"}
                value={tplForm.passMode === "none" ? 0 : tplForm.pointsThreshold}
                onChange={(e) =>
                  setTplForm({ ...tplForm, pointsThreshold: Number(e.target.value) })
                }
                className="input-refined w-full px-3 py-2 disabled:bg-slate-100"
              />
            </div>
            <label className="flex items-center gap-2 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={tplForm.hasOpening}
                onChange={(e) => setTplForm({ ...tplForm, hasOpening: e.target.checked })}
              />
              <span>包含统一开营培训仪式</span>
            </label>
          </div>
          <div className="text-xs">
            <label className="block font-semibold text-slate-600 mb-1">方案说明</label>
            <input
              value={tplForm.description}
              onChange={(e) => setTplForm({ ...tplForm, description: e.target.value })}
              className="input-refined w-full px-3 py-2"
            />
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-700">考核评分项列表</span>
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
                className="text-indigo-600 font-semibold hover:underline cursor-pointer"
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
                    className="input-refined col-span-2 px-2 py-1 text-center"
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
                    className="input-refined col-span-2 px-2 py-1 text-center"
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
                    className="col-span-2 text-rose-600 hover:underline disabled:opacity-30 cursor-pointer"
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
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs cursor-pointer"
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
