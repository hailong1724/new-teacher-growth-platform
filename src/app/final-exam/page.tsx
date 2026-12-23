"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CohortBadge, GroupHeader, ProjectBadge, ScopeFilterBar, useScopedFilters } from "@/components/ui/ScopeBadges";
import { groupByProject } from "@/lib/project-cohort";
import { filterCohortsByProject } from "@/lib/cohort-picker";
import { examExportMatches, examExportSnapshot } from "@/lib/exam-export";
import * as XLSX from "xlsx";
import {
  Award,
  CheckCircle2,
  Shuffle,
  Lock,
  Gavel,
  Download,
  ArrowUpDown,
  Eye,
  EyeOff,
  ArrowRightLeft,
  RotateCcw,
  Search,
  Trash2,
  XCircle,
  Upload,
} from "lucide-react";
import { ContextualImportModal } from "@/components/ContextualImportModal";
import { allowedImportKinds } from "@/lib/rbac";
import { DRAW_GROUPS, PROJECTS, RubricLevel, evaluateFinalExamRule, hasCompleteRubric, isRubricLevel } from "@/lib/domain";
import { DecisionGroup, useDecisionGroups } from "@/components/FinalDecisionOwner";
import { canAssignTrainer } from "@/lib/preservice-trainer";
import { permitsProject } from "@/lib/role-projects";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import { BentoCard } from "@/components/ui/Primitives";

interface CohortItem {
  id: string;
  name: string;
  mode: string;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  businessLine?: string | null;
  projects?: string[] | null;
  drawLocked: boolean;
  drawLockedAt: string | null;
  pointsThreshold?: number;
  template?: { passMode?: string; pointsThreshold?: number } | null;
}

type DrawSnapshot = {
  cohortId: string;
  drawVersion: string;
  canManageDraw?: boolean;
  drawLocked: boolean;
  drawLockedAt: string | null;
  status: string;
};
type DrawContext = Pick<DrawSnapshot, "cohortId" | "drawVersion"> & { cohortName: string };

interface ExamTeacher {
  updatedAt: string;
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  trainingRound?: number;
  cohortId: string | null;
  drawGroup?: string;
  drawOrder: number | null;
  specialExamOverride?: boolean;
  examEntry: { eligible: boolean; points: number; hasCurrentScore: boolean };
  finalDecisionStatus: string;
  finalDecisionBy: string;
  pendingTransferProject?: string | null;
  transferRequestedBy?: string | null;
  transferRequestNote?: string | null;
  blindReviewLocked?: boolean;
  priorBackground?: string;
  commStyleSummary?: string;
  assessment?: { gpiRiskLevel: string; gpiStressScore: number | null } | null;
  preService?: { totalPoints: number } | null;
  finalExams: Array<{
    isCurrent: boolean;
    isMine: boolean;
    judgeUnverified: boolean;
    id: string;
    judgeName: string;
    examRole: string;
    teachingContent: string;
    teachingForm: string;
    teachingState: string;
    grade: string;
    result: string;
    transferProject: string | null;
    overrideReason: string;
    strengths: string;
    improvements: string;
  }>;
}

const LEVELS: RubricLevel[] = ["优秀", "合格", "不合格"];

export default function FinalExamPage() {
  const { user, can } = useAuth();
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [configDrawGroups, setConfigDrawGroups] = useState<string[]>([...DRAW_GROUPS]);
  const [maxRetrainRounds, setMaxRetrainRounds] = useState(1);
  const [advancedGovernance, setAdvancedGovernance] = useState(false);
  const { project: projectFilter, setProject: setProjectFilter, cohortId, setCohortId, groupBy, setGroupBy } = useScopedFilters({
    userId: user?.id,
    allowedProjects: projects,
    availableCohortIds: cohorts.map((c) => c.id),
    syncCohort: true,
    allProjectValue: "全部",
    allCohortValue: "",
  });
  const [groupFilter, setGroupFilter] = useState("全部组别");
  const [candidates, setTeachers] = useState<ExamTeacher[]>([]);
  const [transfers, setTransferQueue] = useState<ExamTeacher[]>([]);
  const [preferredId, setSelectedId] = useState("");
  const [queueSearch, setQueueSearch] = useState("");
  const [queueScoreFilter, setQueueScoreFilter] = useState<"all" | "unscored" | "scored">("all");
  const submitIntent = React.useRef<"stay" | "next">("stay");
  const loadedJudgeFormKeyRef = React.useRef<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<ExamTeacher | null>(null);
  const [adjustOrder, setAdjustOrder] = useState(1);
  const [adjustGroup, setAdjustGroup] = useState("双语故事");
  const [adjustReason, setAdjustReason] = useState("");
  const [withdraw, setWithdraw] = useState<{ id: string; name: string } | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [showDrawConfirm, setShowDrawConfirm] = useState(false);
  const [transferConfirm, setTransferConfirm] = useState<{
    teacher: ExamTeacher;
    action: "accept_transfer" | "reject_transfer";
  } | null>(null);
  const [transferNote, setTransferNote] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferErr, setTransferErr] = useState("");
  const [resetContext, setResetContext] = useState<DrawContext | null>(null);
  const [adjustContext, setAdjustContext] = useState<DrawContext | null>(null);
  const [drawSnapshot, setDrawSnapshot] = useState<DrawSnapshot | null>(null);
  const [drawSnapshotError, setDrawSnapshotError] = useState("");
  const [drawModalError, setDrawModalError] = useState("");
  const [drawDraftStale, setDrawDraftStale] = useState(false);
  const [drawBusy, setDrawBusy] = useState(false);
  const drawInFlight = React.useRef(false);
  const [resetReason, setResetReason] = useState("");
  const [judgeDraftContext, setJudgeDraftContext] = useState<{
    teacherId: string; cohortId: string; trainingRound: number; drawLockedAt: string | null;
  } | null>(null);
  const [form, setForm] = useState({
    examRole: "",
    teachingContent: "",
    teachingForm: "",
    teachingState: "",
    grade: "",
    result: "",
    transferProject: "",
    overrideReason: "",
    strengths: "",
    improvements: "",
  });
  const [decisionForm, setDecisionForm] = useState({
    decision: "",
    finalProject: "",
    finalClassRole: "",
    note: "",
  });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
  const canDraw = can("draw_final_exam");
  const examImportKinds = allowedImportKinds(can).filter(
    (k) => k === "draw" || k === "judge"
  );
  const [showImportModal, setShowImportModal] = useState(false);
  const canManageDecision = !!user && canAssignTrainer(user);
  const gateState = useDecisionGroups(
    advancedGovernance && (canManageDecision || can("decide_final_exam")) ? user?.id : undefined,
    cohortId,
    revision
  );
  const gate = gateState?.data;
  const gateGroups = gate?.groups.filter(g => projectFilter === "全部" || g.project === projectFilter) ?? [];
  useEffect(() => {
    setDrawSnapshot(null);
    setDrawSnapshotError("");
    if (!user?.id || !canDraw || !cohortId) return;
    const controller = new AbortController();
    fetch(`/api/final-exam?cohortId=${encodeURIComponent(cohortId)}`, {
      signal: controller.signal, cache: "no-store",
    }).then(async (res) => {
      if (!res.ok) throw new Error();
      const value = await res.json() as DrawSnapshot;
      if (value.cohortId !== cohortId || typeof value.drawVersion !== "string" || !value.drawVersion) throw new Error();
      if (!controller.signal.aborted) setDrawSnapshot(value);
    }).catch(() => {
      if (!controller.signal.aborted) setDrawSnapshotError("未能读取本期抽签状态，请刷新后重试。");
    });
    return () => controller.abort();
  }, [canDraw, cohortId, revision, user?.id]);
  useEffect(() => {
    let cancelled = false;
    if (!user?.id) return;
    fetch("/api/config").then((r) => r.json()).then((cRes) => {
      if (cancelled) return;
      setCohorts(cRes.cohorts || []);
      setProjects(Array.isArray(cRes.projects) && cRes.projects.length ? cRes.projects : [...PROJECTS]);
      if (Array.isArray(cRes.drawGroups) && cRes.drawGroups.length > 0) {
        setConfigDrawGroups(cRes.drawGroups);
      }
      if (typeof cRes.config?.maxRetrainRounds === "number") {
        setMaxRetrainRounds(cRes.config.maxRetrainRounds);
      }
      const flags = cRes?.moduleFlags ?? cRes?.config?.moduleFlags;
      setAdvancedGovernance(flags?.advancedGovernance === true);
    }).catch(() => { if (!cancelled) setError("职前批次加载失败，请刷新重试"); });
    return () => { cancelled = true; };
  }, [revision, user?.id]);

  const scopedCohorts = React.useMemo(
    () => filterCohortsByProject(cohorts, projectFilter),
    [cohorts, projectFilter]
  );
  const currentCohort = cohorts.find((c) => c.id === cohortId);
  const defaultId =
    scopedCohorts.find((c) => c.status === "进行中")?.id ||
    scopedCohorts[0]?.id ||
    cohorts.find((c) => c.status === "进行中")?.id ||
    cohorts[0]?.id ||
    "";
  useEffect(() => {
    if (!user?.id || !defaultId) return;
    if (!currentCohort) {
      setCohortId(defaultId);
      return;
    }
    if (
      projectFilter !== "全部" &&
      scopedCohorts.length > 0 &&
      !scopedCohorts.some((c) => c.id === currentCohort.id)
    ) {
      setCohortId(defaultId);
    }
  }, [user?.id, currentCohort, defaultId, setCohortId, projectFilter, scopedCohorts]);

  useEffect(() => {
    if (!currentCohort) return;
    let cancelled = false;
    fetch(`/api/teachers?cohortId=${encodeURIComponent(currentCohort.id)}`).then((r) => r.json()).then((tRes) => {
      if (cancelled) return;
      const allTeachers = ((tRes.teachers || []) as ExamTeacher[])
        .filter(t => t.cohortId === currentCohort.id)
        .map(t => ({...t, finalExams:t.finalExams.filter(ex => ex.isCurrent)}));
      setTransferQueue(allTeachers.filter(t => Boolean(t.pendingTransferProject)));
      const list = allTeachers
        .filter(t => t.examEntry.eligible && !["待入营", "二培待分班"].includes(t.stage))
        .sort((a, b) => {
          const ga = a.drawGroup || "";
          const gb = b.drawGroup || "";
          if (ga !== gb) return ga.localeCompare(gb);
          return (a.drawOrder ?? 999) - (b.drawOrder ?? 999);
        });
      setTeachers(list);
    }).catch(() => { if (!cancelled) setError("终试名单加载失败，请刷新重试"); });
    return () => { cancelled = true; };
  }, [currentCohort]);

  const teachers = candidates.filter((t) => t.cohortId === currentCohort?.id);
  const orderById = new Map(teachers.map((t, index) => [t.id, t.drawOrder ?? index + 1]));
  const matchesTransferProject = (t: ExamTeacher) =>
    projectFilter === "全部" ||
    t.project === projectFilter ||
    t.pendingTransferProject === projectFilter;
  const transferQueue = transfers.filter((t) => t.cohortId === currentCohort?.id && matchesTransferProject(t));
  const projectCounts = Object.fromEntries(projects.map((p) => [p, 0]));
  for (const t of teachers) projectCounts[t.project] = (projectCounts[t.project] ?? 0) + 1;
  const visibleTeachers = teachers.filter(t => examExportMatches(t, projectFilter, groupFilter));
  const groupedSections = groupBy === "project"
    ? groupByProject(visibleTeachers, (t) => t.project, projects)
    : [{ key: "all", label: "", items: visibleTeachers }];
  const queue = groupedSections.flatMap((section) => section.items);
  const isJudgeAny =
    Boolean(user) &&
    (can("judge_final_exam") ||
      queue.some((t) => permitsProject(user!, "judge_final_exam", t.project)));
  const effectiveScoreFilter = isJudgeAny ? queueScoreFilter : "all";
  const normalizedQueueSearch = queueSearch.trim().toLowerCase();
  const displayQueue = queue.filter((t) => {
    if (normalizedQueueSearch) {
      const order = String(orderById.get(t.id) ?? "");
      if (!t.name.toLowerCase().includes(normalizedQueueSearch) && !order.includes(normalizedQueueSearch)) return false;
    }
    const scoredByMe = Boolean(user && t.finalExams.some((ex) => ex.isMine));
    if (effectiveScoreFilter === "unscored" && scoredByMe) return false;
    if (effectiveScoreFilter === "scored" && !scoredByMe) return false;
    return true;
  });
  const selectedTeacher =
    displayQueue.length > 0
      ? (displayQueue.find((t) => t.id === preferredId) ?? displayQueue[0])
      : undefined;
  const selectedId = selectedTeacher?.id ?? "";
  const displaySections = groupBy === "project"
    ? groupByProject(displayQueue, (t) => t.project, projects)
    : [{ key: "all", label: "", items: displayQueue }];
  const navQueue = displayQueue;
  const navIndex = navQueue.findIndex((t) => t.id === selectedId);
  const findNextUnscored = (excludeId: string) => {
    const start = queue.findIndex((t) => t.id === excludeId);
    const ordered = start >= 0 ? [...queue.slice(start + 1), ...queue.slice(0, start)] : queue;
    return ordered.find((t) => t.id !== excludeId && !t.finalExams.some((ex) => ex.isMine));
  };
  const candidateTags = (t: ExamTeacher) => (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1">
      <ProjectBadge project={t.project} size="xs" />
      <CohortBadge kind="preservice" name={currentCohort?.name} mode={currentCohort?.mode} size="xs"
        className="max-w-full truncate" />
    </span>
  );

  useEffect(() => {
    setDecisionForm({ decision: "", finalProject: "", finalClassRole: "", note: "" });
  }, [selectedId]);

  useEffect(() => {
    if (!selectedTeacher?.cohortId || !selectedTeacher.trainingRound || !user ||
        !currentCohort || currentCohort.id !== selectedTeacher.cohortId) {
      setJudgeDraftContext(null);
      loadedJudgeFormKeyRef.current = "";
      return;
    }
    setJudgeDraftContext({
      teacherId: selectedTeacher.id, cohortId: selectedTeacher.cohortId,
      trainingRound: selectedTeacher.trainingRound, drawLockedAt: currentCohort.drawLockedAt ?? null,
    });
    const mine = selectedTeacher.finalExams.find((ex) => ex.isMine);
    const nextKey = [
      user.id,
      selectedTeacher.id,
      selectedTeacher.cohortId,
      selectedTeacher.trainingRound,
      mine
        ? [
            mine.id,
            mine.examRole,
            mine.teachingContent,
            mine.teachingForm,
            mine.teachingState,
            mine.grade,
            mine.result,
            mine.transferProject ?? "",
            mine.overrideReason ?? "",
            mine.strengths ?? "",
            mine.improvements ?? "",
          ].join("|")
        : "none",
    ].join("::");
    if (loadedJudgeFormKeyRef.current === nextKey) return;
    loadedJudgeFormKeyRef.current = nextKey;
    if (mine) {
      setForm({
        examRole: mine.examRole || "",
        teachingContent: isRubricLevel(mine.teachingContent) ? mine.teachingContent : "",
        teachingForm: isRubricLevel(mine.teachingForm) ? mine.teachingForm : "",
        teachingState: isRubricLevel(mine.teachingState) ? mine.teachingState : "",
        grade: mine.grade || "",
        result: mine.result || "",
        transferProject:
          mine.result === "跨项目转岗推荐" &&
          mine.transferProject &&
          mine.transferProject !== selectedTeacher.project
            ? mine.transferProject
            : "",
        overrideReason: mine.overrideReason || "",
        strengths: mine.strengths || "",
        improvements: mine.improvements || "",
      });
    } else {
      setForm({
        examRole: "",
        teachingContent: "",
        teachingForm: "",
        teachingState: "",
        grade: "",
        result: "",
        transferProject: "",
        overrideReason: "",
        strengths: "",
        improvements: "",
      });
    }
  }, [currentCohort, selectedId, selectedTeacher, user]);

  const drawGroups = Array.from(
    new Set([
      ...configDrawGroups,
      ...teachers.map((t) => t.drawGroup).filter((g): g is string => Boolean(g)),
    ])
  );
  const isSelectedFinalized = Boolean(
    selectedTeacher && (selectedTeacher.stage !== "职前培训中" ||
      !["待定", "待目标项目确认接收"].includes(selectedTeacher.finalDecisionStatus))
  );
  const myExistingExam = selectedTeacher?.finalExams.find((ex) => ex.isMine);
  const ruleCheck = evaluateFinalExamRule(
    form.teachingContent,
    form.teachingForm,
    form.teachingState
  );
  const complete = hasCompleteRubric(form);
  const needsOverride = complete && !!form.result && !ruleCheck.passed && form.result !== "不通过";
  const gateGroup = gateGroups.find(g => g.project === selectedTeacher?.project && g.round === selectedTeacher?.trainingRound);
  const owner = gateGroup?.rows.find(r => r.teacherId === selectedId);
  const pendingDecision = !!user && !!selectedTeacher && permitsProject(user,"decide_final_exam",selectedTeacher.project) &&
    selectedTeacher.stage === "职前培训中" && selectedTeacher.finalDecisionStatus === "待定" && !selectedTeacher.pendingTransferProject;
  const canFinalize = pendingDecision && (
    !advancedGovernance ||
    gate?.storageReady === false ||
    Boolean(owner?.canDecide && owner.observedAt === selectedTeacher.updatedAt)
  );
  const canAcceptTransfer = can("approve_probation");
  const canResetDraw = can("approve_preservice_exception");
  const canJudge = !!user && !!selectedTeacher && permitsProject(user,"judge_final_exam",selectedTeacher.project);
  const transferProjectInvalid =
    form.result === "跨项目转岗推荐" &&
    (!form.transferProject || !selectedTeacher || form.transferProject === selectedTeacher.project);

  const selectedDraw = drawSnapshot?.cohortId === cohortId ? drawSnapshot : null;
  const drawStatus = selectedDraw ?? (!canDraw ? currentCohort : null);
  const editableDraw = canDraw && selectedDraw?.status === "进行中" ? selectedDraw : null;
  const canManageDraw = editableDraw?.canManageDraw !== false;
  const selectedDrawContext = editableDraw && currentCohort ? {
    cohortId: editableDraw.cohortId,
    drawVersion: editableDraw.drawVersion,
    cohortName: currentCohort.name,
  } : null;

  const submitDrawAction = async (
    context: DrawContext, fields: Record<string, unknown>, fallback: string, modal = false
  ) => {
    if (drawInFlight.current || (modal && drawDraftStale)) return null;
    drawInFlight.current = true;
    setDrawBusy(true);
    const showError = modal ? setDrawModalError : setError;
    showError("");
    setMessage("");
    try {
      const response = await fetch("/api/final-exam", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, cohortId: context.cohortId, drawVersion: context.drawVersion }),
      });
      const data = await response.json();
      if (response.status === 409) {
        showError(modal ? "本期抽签或名单已经更新。请关闭此窗口，核对最新状态后再操作。" :
          "本期抽签或名单已经更新。已重新读取，请核对最新状态后再操作。");
        if (modal) setDrawDraftStale(true);
        setDrawSnapshot(null);
        refresh();
        return null;
      }
      if (!response.ok) {
        showError(data.error || fallback);
        return null;
      }
      setDrawSnapshot(null);
      refresh();
      return data;
    } catch {
      showError("未收到操作结果。请先核对最新抽签状态，不要直接重复提交。");
      if (modal) setDrawDraftStale(true);
      setDrawSnapshot(null);
      refresh();
      return null;
    } finally {
      drawInFlight.current = false;
      setDrawBusy(false);
    }
  };

  const handleResetDraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetContext || !resetReason.trim()) return;
    const data = await submitDrawAction(resetContext, { action: "reset_draw", reason: resetReason.trim() },
      "重置抽签失败", true);
    if (!data) return;
    setMessage(`已重置「${resetContext.cohortName}」的抽签，可重新安排出场顺序`);
    setResetContext(null);
    setResetReason("");
  };

  const handleDeleteMyExam = async () => {
    if (!withdraw || withdrawing) return;
    setWithdrawing(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/final-exam?id=${encodeURIComponent(withdraw.id)}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "撤回评分失败");
        return;
      }
      setMessage("已撤回本人终试评分");
      setWithdraw(null);
      refresh();
    } catch {
      setError("撤回评分失败，请刷新后重试");
    } finally {
      setWithdrawing(false);
    }
  };

  const drawTargetGroup = groupFilter !== "全部组别" ? groupFilter : undefined;
  const drawEligibleAll = teachers.filter(
    (t) =>
      t.stage === "职前培训中" &&
      !t.pendingTransferProject &&
      t.finalDecisionStatus === "待定" &&
      t.examEntry.eligible
  );
  const drawScopeTeachers = drawTargetGroup
    ? drawEligibleAll.filter((t) => (t.drawGroup || t.project || "素养综合组") === drawTargetGroup)
    : drawEligibleAll;
  const drawScopeGroups = Array.from(
    drawScopeTeachers.reduce((acc, t) => {
      const g = t.drawGroup || t.project || "素养综合组";
      acc.set(g, (acc.get(g) ?? 0) + 1);
      return acc;
    }, new Map<string, number>())
  );

  const handleDrawAndLock = async () => {
    if (!selectedDrawContext || !canManageDraw || selectedDraw?.drawLocked) return;
    const drawGroup = drawTargetGroup;
    const data = await submitDrawAction(selectedDrawContext, { drawGroup }, "抽签失败", true);
    if (!data) return;
    setShowDrawConfirm(false);
    setMessage(`已为${drawGroup ? `「${drawGroup}」` : "本期"} ${data.count} 人抽签，整个「${selectedDrawContext.cohortName}」已锁定（${String(data.lockedAt ?? "").replace("T", " ").slice(0, 16)}）`);
  };

  const handleAdjustOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !adjustContext || !adjustReason.trim() || !adjustTarget.trainingRound) return;
    const data = await submitDrawAction(adjustContext, {
      action: "adjust_order", teacherId: adjustTarget.id, trainingRound: adjustTarget.trainingRound,
      drawOrder: adjustOrder, drawGroup: adjustGroup, reason: adjustReason.trim(),
    }, "微调失败", true);
    if (!data) return;
    setMessage(`已微调「${adjustTarget.name}」的组别与签号`);
    setAdjustTarget(null);
    setAdjustContext(null);
    setAdjustReason("");
  };

  const handleSubmitTransferDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferConfirm || transferBusy) return;
    const { teacher, action } = transferConfirm;
    setTransferBusy(true);
    setTransferErr("");
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/final-exam", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          teacherId: teacher.id,
          cohortId: teacher.cohortId,
          trainingRound: teacher.trainingRound,
          transferVersion: teacher.updatedAt,
          note: transferNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTransferErr(data.error || "处理失败");
        return;
      }
      setMessage(
        action === "accept_transfer"
          ? `已确认接收「${teacher.name}」转岗，等待总监审批`
          : `已退回「${teacher.name}」的跨项目转岗申请`
      );
      setTransferConfirm(null);
      setTransferNote("");
      window.dispatchEvent(new Event("work-items-changed"));
      refresh();
    } catch {
      setTransferErr("网络请求失败，请稍后重试");
    } finally {
      setTransferBusy(false);
    }
  };

  const handleSubmitJudge = async (e: React.FormEvent) => {
    e.preventDefault();
    const intent = submitIntent.current;
    submitIntent.current = "stay";
    if (submitting || !judgeDraftContext || judgeDraftContext.teacherId !== selectedTeacher?.id ||
        judgeDraftContext.cohortId !== selectedTeacher?.cohortId ||
        judgeDraftContext.trainingRound !== selectedTeacher?.trainingRound || !complete || !form.result || isSelectedFinalized) return;
    if (form.result === "跨项目转岗推荐" && (!form.transferProject || form.transferProject === selectedTeacher.project)) {
      setError("请选择推荐转入的目标项目，且不能与当前项目相同。");
      return;
    }
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/final-exam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...judgeDraftContext,
          drawOrder: selectedTeacher?.drawOrder ?? 1,
          ...form,
          transferProject: form.result === "跨项目转岗推荐" ? form.transferProject : "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "提交失败");
        return;
      }
      const nextUnscored = intent === "next" && selectedTeacher ? findNextUnscored(selectedTeacher.id) : undefined;
      if (intent === "next" && nextUnscored) {
        setSelectedId(nextUnscored.id);
        setMessage(`评委 ${user?.name} 已提交 ${selectedTeacher?.name} 的独立打分，已切到 ${nextUnscored.name}`);
      } else if (intent === "next") {
        setMessage("本批当前候选人已全部完成评分");
      } else {
        setMessage(`评委 ${user?.name} 已提交 ${selectedTeacher?.name} 的独立打分`);
      }
      refresh();
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !canFinalize || !selectedId || !decisionForm.decision || (decisionForm.decision === "通过" && !selectedTeacher.examEntry.hasCurrentScore)) return;
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/final-exam", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherId: selectedId, trainingRound:selectedTeacher?.trainingRound, cohortId,
          observedAt:selectedTeacher.updatedAt, decisionVersion:owner?.decisionVersion, ...decisionForm }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "评定失败");
        return;
      }
      setMessage(
        decisionForm.decision === "通过" && decisionForm.finalProject && decisionForm.finalProject !== selectedTeacher?.project
          ? `已评定通过并建议跨项目转岗至【${decisionForm.finalProject}】，等待目标项目主管确认接收`
          : decisionForm.decision === "二培"
            ? `已将 ${selectedTeacher?.name} 退回「二培待分班」池`
            : decisionForm.decision === "不通过"
              ? `已做出暂不录用结论（不通过），${selectedTeacher?.name} 已归档为职前未通过`
              : `已完成培训师初判（通过），${selectedTeacher?.name} 已自动推入「总监把关」待审批名单`
      );
      setDecisionForm({ ...decisionForm, note: "", finalProject: "" });
      window.dispatchEvent(new Event("work-items-changed"));
      refresh();
    } catch {
      setError("网络请求失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  const exportRequest = React.useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const canExport = can("export_reports");

  // 等待记录时切换账号、期次、项目、组别或刷新名单，不允许迟到的回执下载旧表。
  React.useLayoutEffect(() => {
    setExporting(false);
    setExportError("");
    return () => {
      exportRequest.current?.abort();
      exportRequest.current = null;
    };
  }, [user?.id, canExport, cohortId, projectFilter, groupFilter, candidates, revision]);

  const handleExportExamSummary = async () => {
    if (!user || !currentCohort || !canExport || !queue.length || exportRequest.current) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    setExporting(true);
    setExportError("");
    let confirmed = false;
    try {
      const response = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          action: "export_final_exam", targetId: currentCohort.id, targetName: currentCohort.name,
          viewerId: user.id, project: projectFilter, group: groupFilter, snapshot: examExportSnapshot(queue),
        }),
      });
      const result = await response.json();
      if (exportRequest.current !== controller) return;
      if (controller.signal.aborted || !response.ok || result?.ok !== true ||
          result.targetId !== currentCohort.id || result.count !== queue.length) {
        setExportError(response.status === 409 ? "名单或评分已变化，未下载。请刷新核对后重试。" :
          response.status === 403 ? "当前账号没有导出权限，未下载。" : "未能确认导出记录，未下载。请重试。");
        return;
      }
      confirmed = true;
      const exportRows = queue.map(t => ({
        职前批次: currentCohort.name, 轮次: t.trainingRound, 考核组: t.drawGroup || "默认组",
        抽签顺位: t.drawOrder ?? "未抽签", 姓名: t.name, 归属项目: t.project, 定岗: t.classRole,
        职前积分: t.examEntry.points, 综合评定结论: t.finalDecisionStatus, 评定人: t.finalDecisionBy || "-",
        评委记录数: t.finalExams.length,
        评委打分明细: t.blindReviewLocked ? "盲评中" : t.finalExams.map(ex =>
          `[${ex.judgeName}] ${ex.teachingContent}/${ex.teachingForm}/${ex.teachingState} (${ex.grade} · ${ex.result})`
        ).join("；"),
        优点汇总: t.blindReviewLocked ? "" : t.finalExams.map(ex => ex.strengths).filter(Boolean).join("；"),
        待改进汇总: t.blindReviewLocked ? "" : t.finalExams.map(ex => ex.improvements).filter(Boolean).join("；"),
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(exportRows), "终试评委汇总表");
      XLSX.writeFile(wb, `${currentCohort.name}_评委打分汇总表.xlsx`);
    } catch {
      if (exportRequest.current === controller) {
        setExportError(confirmed ? "导出申请已记录，但未能生成表格。请重试。" : "未能确认导出记录，未下载。请重试。");
      }
    } finally {
      window.clearTimeout(timeout);
      if (exportRequest.current === controller) {
        exportRequest.current = null;
        setExporting(false);
      }
    }
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            终试抽签与评委打分
          </h1>
          <p className="basis-full text-sm text-secondary">选择职前批次和考核组，点击候选人填写评分。导出只包含当前筛选名单。选定考核组后只给该组抽签，但锁定会覆盖整个批次。</p>
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="input-refined px-3 py-1.5 text-xs font-semibold"
          >
            <option value="全部组别">全部考核组别</option>
            {drawGroups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {examImportKinds.length > 0 && (
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" /> 导入抽签 / 评委表
            </button>
          )}
          {canExport && (
            <button
              type="button"
              onClick={handleExportExamSummary}
              disabled={exporting || !queue.length || !currentCohort}
              className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> {exporting ? "正在确认导出…" : `导出当前名单（${queue.length} 人）.xlsx`}
            </button>
          )}
          {exportError && <p role="alert" className="surface-danger-soft rounded-xl border px-3 py-2 text-xs">{exportError}</p>}
          {drawSnapshotError && <p role="alert" className="surface-danger-soft rounded-xl border px-3 py-2 text-xs">{drawSnapshotError}</p>}
          {editableDraw && !canManageDraw && <p className="text-xs text-secondary">你可以微调自己负责的学员；整期抽签和重置由负责本期的同事操作。</p>}
          {drawStatus?.status === "已结营" && <p className="text-xs text-secondary">本期已结营，只可以查看抽签结果。</p>}
          {drawStatus?.drawLocked ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="surface-subtle inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold text-secondary">
                <Lock className="w-3.5 h-3.5" />
                抽签已锁定（{drawStatus.drawLockedAt?.replace("T", " ").slice(0, 16) || "已完成"}）
              </div>
              {canResetDraw && canManageDraw && selectedDrawContext && (
                <button
                  type="button"
                  disabled={drawBusy}
                  onClick={() => {
                    setResetContext(selectedDrawContext);
                    setResetReason("");
                    setDrawModalError("");
                    setDrawDraftStale(false);
                  }}
                  className="surface-warm-soft px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> 重置抽签
                </button>
              )}
            </div>
          ) : (
            canManageDraw && selectedDrawContext && (
              <button
                type="button"
                disabled={drawBusy}
                onClick={() => {
                  setDrawModalError("");
                  setDrawDraftStale(false);
                  setShowDrawConfirm(true);
                }}
                className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Shuffle className="w-4 h-4" /> 执行本期抽签并锁定
              </button>
            )
          )}
        </div>
      </div>

      <ScopeFilterBar
        projects={projects} projectValue={projectFilter} onProjectChange={setProjectFilter} projectCounts={projectCounts}
        cohorts={cohorts} cohortValue={cohortId} allCohortValue="" allCohortLabel="请选择职前批次"
        onCohortChange={(id) => setCohortId(id || defaultId)}
        groupBy={groupBy} onGroupByChange={setGroupBy} allowCohortGroup={false}
        onResetAll={projectFilter === "全部" ? undefined : () => setProjectFilter("全部")}
      />

      {message && (
        <div className="surface-growth-soft p-3 rounded-xl border text-xs font-semibold">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="surface-danger-soft p-3 rounded-xl border text-xs font-semibold">
          {error}
        </div>
      )}

      {advancedGovernance && gateState?.error && <div role="alert" className="surface-danger-soft p-3 rounded-xl text-xs">
        {gateState.error} <button type="button" className="underline" onClick={refresh}>重新读取</button>
      </div>}
      {advancedGovernance && canManageDecision && gate?.storageReady === false &&
        <p className="surface-warm-soft p-3 rounded-xl text-xs">升级完成前暂不能指定初判培训师，原初判方式不变。</p>}
      {advancedGovernance && gate?.canManage && gateGroups.length > 0 && (
        <details className="card-surface p-4 text-sm space-y-3 min-w-0">
          <summary className="font-semibold cursor-pointer">
            初判培训师安排
            {gateGroups.some(g => g.enabled && g.rows.some(r => !r.ownerId)) &&
              <span className="ml-2 text-xs surface-warm-soft px-2 py-1 rounded-xl">有人待安排</span>}
          </summary>
          <p className="text-xs text-secondary">
            仅内部可见，新师不可见。这里安排谁来综合评定，不改变主带培训师。通过后仍需总监、人力和校长审批。
          </p>
          {gateGroups.map(g => <DecisionGroup key={JSON.stringify([user?.id,g.cohortId,g.project,g.round,revision])}
            group={g} cohort={currentCohort?.name ?? "本期"} onSaved={note => {
              setError(""); setMessage(note); refresh();
            }} />)}
        </details>
      )}

      {/* Plain-language workflow strip */}
      <div className="surface-subtle rounded-xl border px-4 py-2.5 text-xs font-medium text-secondary leading-relaxed">
        终试流程：1. 锁定抽签出场顺序 → 2. 评委独立从内容/形式/状态三维度打分并留下鼓励与建议 → 3. 汇总评语，可在本页下方完成培训师初判或前往「录用审批」流转后续审批。
      </div>

      {transferQueue.length > 0 && (
        <BentoCard tone="warm" padding="sm" className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold">
            <ArrowRightLeft className="w-4 h-4" />
            跨项目转岗待接收确认（{transferQueue.length} 名候选人）
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {transferQueue.map((t) => (
              <div
                key={t.id}
                className="p-3.5 rounded-xl bg-(--surface-card) border border-(--border-subtle) space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-(--page-text) text-sm">{t.name}</strong>
                      <span className="text-secondary">
                        {candidateTags(t)} → <strong className="text-brand">{t.pendingTransferProject}</strong>
                      </span>
                      {can("view_sensitive_gpi") && t.assessment && (
                        <span className="surface-brand-soft px-2 py-0.5 rounded-full border text-[10px] font-bold">
                          GPI抗压 {t.assessment.gpiStressScore == null ? "待补录" : t.assessment.gpiStressScore + "分"} · 风险{t.assessment.gpiRiskLevel || "待补录"}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-secondary mt-0.5">
                      发起人：{t.transferRequestedBy || "原项目主管"}
                      {t.transferRequestNote ? ` · ${t.transferRequestNote}` : ""}
                    </div>
                  </div>
                  {canAcceptTransfer && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!t.examEntry.hasCurrentScore || transferBusy}
                        onClick={() => {
                          setTransferErr("");
                          setTransferNote("");
                          setTransferConfirm({ teacher: t, action: "accept_transfer" });
                        }}
                        className="btn-primary-glow px-2.5 py-1 rounded-lg font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        接受转入
                      </button>
                      <button
                        type="button"
                        disabled={transferBusy}
                        onClick={() => {
                          setTransferErr("");
                          setTransferNote("");
                          setTransferConfirm({ teacher: t, action: "reject_transfer" });
                        }}
                        className="surface-danger-soft px-2.5 py-1 rounded-lg border font-semibold cursor-pointer disabled:opacity-50"
                      >
                        退回原项目
                      </button>
                    </div>
                  )}
                </div>

                {!t.examEntry.hasCurrentScore && (
                  <p className="text-xs text-secondary">本期本轮缺少完整评分，暂不能接收。可退回原项目补评。</p>
                )}
                {t.finalExams.length > 0 && (
                  <div className="surface-subtle p-2.5 rounded-lg border space-y-1 text-[11px]">
                    <div className="font-semibold text-secondary">终试评委三维评分汇总：</div>
                    {t.finalExams.map((ex) => (
                      <div key={ex.id} className="text-secondary">
                        <strong className="text-(--page-text)">{ex.judgeName}{ex.isMine ? "（本人）" : ex.judgeUnverified ? "（账号待核对）" : ""}</strong>：内容 {ex.teachingContent} / 形式{" "}
                        {ex.teachingForm} / 状态 {ex.teachingState} · <strong>{ex.grade}</strong>
                        {ex.strengths ? `（亮点：${ex.strengths}）` : ""}
                        {ex.improvements ? `（建议：${ex.improvements}）` : ""}
                      </div>
                    ))}
                  </div>
                )}

                {(t.priorBackground || t.commStyleSummary) && (
                  <div className="space-y-1 text-[11px] surface-warm-soft p-2 rounded-lg border">
                    {t.priorBackground && (
                      <div className="text-secondary">
                        <strong className="text-(--page-text)">过往背景：</strong>
                        {t.priorBackground}
                      </div>
                    )}
                    {t.commStyleSummary && (
                      <div>
                        <strong>沟通风格摘要：</strong>
                        {t.commStyleSummary}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </BentoCard>
      )}

      {/* 手机端 H5 搜索筛选 + 横向抽签候选人快选栏 */}
      {queue.length > 0 && (
        <div className="lg:hidden space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-2.5" />
              <input
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="搜索姓名或签号"
                aria-label="手机端搜索终试名单姓名或签号"
                className="input-refined w-full pl-9 pr-3 py-1.5 text-xs"
              />
            </div>
            {isJudgeAny && (
              <div className="flex items-center gap-1 text-[11px] font-semibold">
                {([
                  { value: "all", label: "全部" },
                  { value: "unscored", label: "待我评" },
                  { value: "scored", label: "我已评" },
                ] as const).map((opt) => (
                  <button
                    key={`mob-filter-${opt.value}`}
                    type="button"
                    aria-pressed={queueScoreFilter === opt.value}
                    onClick={() => setQueueScoreFilter(opt.value)}
                    className={`px-2 py-1 rounded-lg border cursor-pointer transition-colors ${
                      queueScoreFilter === opt.value
                        ? "surface-brand-soft border-(--brand-color) text-brand"
                        : "surface-subtle text-secondary border-(--border-subtle)"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {displayQueue.length === 0 ? (
            <div className="surface-subtle rounded-xl border p-3 text-center text-xs text-secondary">
              没有符合搜索与筛选条件的候选人
            </div>
          ) : (
            <div className="-mx-1 px-1 flex gap-2 overflow-x-auto pb-2 snap-x">
              {displayQueue.map((t) => {
                const active = t.id === selectedId;
                const scoredByMe = Boolean(user && t.finalExams.some((ex) => ex.isMine));
                return (
                  <button
                    key={`mob-${t.id}`}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`snap-start shrink-0 px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? "bg-(--brand-color) text-white border-(--brand-color) shadow-xs"
                        : "bg-(--surface-card) text-secondary border-(--border-subtle)"
                    }`}
                  >
                    <span className="opacity-75">#{orderById.get(t.id)}</span>
                    <span>{t.name}</span>
                    {candidateTags(t)}
                    {isJudgeAny && scoredByMe && (
                      <span
                        className={`w-2 h-2 rounded-full bg-(--growth-color) ${active ? "opacity-70" : ""}`}
                        title="本人已打分"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Grouped Queue */}
        <div className="hidden card-surface min-w-0 p-5 space-y-4 lg:block lg:sticky lg:top-20 lg:self-start">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-(--border-subtle)">
            <span className="text-xs font-bold text-secondary">终试名单</span>
            <span className="text-xs font-bold text-brand">
              {displayQueue.length === queue.length ? `${queue.length} 人` : `${displayQueue.length} / ${queue.length} 人`}
            </span>
          </div>
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-2.5" />
              <input
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="搜索姓名或签号"
                aria-label="搜索终试名单姓名或签号"
                className="input-refined w-full pl-9 pr-3 py-2 text-xs"
              />
            </div>
            {isJudgeAny && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                {([
                  { value: "all", label: "全部" },
                  { value: "unscored", label: "待我评" },
                  { value: "scored", label: "我已评" },
                ] as const).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={queueScoreFilter === opt.value}
                    onClick={() => setQueueScoreFilter(opt.value)}
                    className={`px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                      queueScoreFilter === opt.value
                        ? "surface-brand-soft border-(--brand-color) text-brand"
                        : "surface-subtle text-secondary border-(--border-subtle)"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {displayQueue.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted">
              {queue.length === 0 ? "当前筛选下暂无进入终试名单的候选人" : "没有符合搜索与评分筛选的候选人"}
            </div>
          ) : (
            <div className="space-y-4 lg:max-h-[calc(100vh-260px)] lg:overflow-y-auto pr-1">
              {displaySections.map(({ key, label, items: list }) => (
                <div key={key} className="space-y-2">
                  {groupBy === "project" && <GroupHeader kind="project" title={label} count={list.length} />}
                  {list.map((t) => {
                    const active = t.id === selectedId;
                    const scoredByMe = Boolean(user && t.finalExams.some((ex) => ex.isMine));
                    return (
                      <div
                        key={t.id}
                        onClick={() => setSelectedId(t.id)}
                        className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          active
                            ? "surface-brand-soft border-(--brand-color)"
                            : "bg-(--surface-card) border-(--border-subtle) hover:bg-(--surface-subtle)"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-(--brand-color) text-white text-xs font-bold flex items-center justify-center shrink-0">
                            #{orderById.get(t.id)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-(--page-text) flex items-center gap-1.5">
                              <span className="truncate">{t.name}</span>
                              {t.specialExamOverride && (
                                <span className="surface-brand-soft text-[10px] px-1.5 py-0.5 rounded border shrink-0">
                                  破格
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-secondary truncate">
                              {t.drawGroup || "默认组"} · {t.finalDecisionStatus}
                            </div>
                            {candidateTags(t)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                          {isJudgeAny && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded-full border font-bold ${
                                scoredByMe
                                  ? "surface-growth-soft border-(--growth-border)"
                                  : "surface-subtle text-secondary border-(--border-subtle)"
                              }`}
                            >
                              {scoredByMe ? "我已评" : "待我评"}
                            </span>
                          )}
                          {selectedDrawContext && t.trainingRound && t.stage === "职前培训中" &&
                           t.examEntry.eligible && !t.pendingTransferProject && (
                            <button
                              type="button"
                              title="微调签号/组别"
                              disabled={drawBusy}
                              onClick={(e) => {
                                e.stopPropagation();
                                setAdjustTarget(t);
                                setAdjustContext(selectedDrawContext);
                                setDrawModalError("");
                                setDrawDraftStale(false);
                                setAdjustOrder(orderById.get(t.id) ?? 1);
                                setAdjustGroup(t.drawGroup || DRAW_GROUPS[0]);
                                setAdjustReason("");
                              }}
                              className="p-1 rounded hover:bg-(--surface-subtle) text-muted cursor-pointer"
                            >
                              <ArrowUpDown className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <span className="surface-subtle text-[11px] px-2 py-0.5 rounded-full border font-semibold text-secondary">
                            {t.finalExams.length} 评委
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Judge Form + Multi-Judge Summary & Final Decision */}
        <div className="lg:col-span-2 min-w-0 space-y-5 pb-20 md:pb-0">
          {!selectedTeacher && queue.length > 0 && (
            <div className="card-surface p-8 text-center text-sm text-secondary space-y-2">
              <p className="font-semibold text-(--page-text)">没有符合当前搜索或筛选条件的候选人</p>
              <p className="text-xs">可清空搜索词或切换评分筛选条件。</p>
            </div>
          )}
          {canJudge && selectedTeacher && (
          <form onSubmit={handleSubmitJudge} className="card-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border-subtle) pb-3">
              <h2 className="text-base font-extrabold text-(--page-text) flex items-center gap-2">
                <Award className="w-5 h-5 text-brand" />
                评委独立打分：{selectedTeacher.name}
              </h2>
              {candidateTags(selectedTeacher)}
              <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                <button
                  type="button"
                  disabled={navIndex <= 0}
                  onClick={() => {
                    if (navIndex > 0) setSelectedId(navQueue[navIndex - 1].id);
                  }}
                  className="px-2 py-1 rounded-lg border border-(--border-subtle) surface-subtle text-secondary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ← 上一位
                </button>
                <span className="surface-subtle px-2 py-1 rounded-lg border border-(--border-subtle) text-secondary whitespace-nowrap">
                  当前第 {navIndex >= 0 ? navIndex + 1 : "—"} / {navQueue.length} 位
                </span>
                <button
                  type="button"
                  disabled={navIndex < 0 || navIndex >= navQueue.length - 1}
                  onClick={() => {
                    if (navIndex >= 0 && navIndex < navQueue.length - 1) setSelectedId(navQueue[navIndex + 1].id);
                  }}
                  className="px-2 py-1 rounded-lg border border-(--border-subtle) surface-subtle text-secondary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  下一位 →
                </button>
              </div>
              <span className="text-xs text-secondary">评委建议结论仅内部可见，新师不可见</span>
              <span className="text-xs px-2.5 py-1 rounded-full surface-subtle text-secondary border border-(--border-subtle) font-semibold">
                当前评委：{user?.name}（自动绑定）
              </span>
            </div>

            <fieldset disabled={isSelectedFinalized || submitting} className="space-y-4 min-w-0 disabled:opacity-80">
            <div className="space-y-2.5">
              {[
                { key: "teachingContent", title: "1. 教学内容" },
                { key: "teachingForm", title: "2. 教学形式" },
                { key: "teachingState", title: "3. 教学状态" },
              ].map((dim) => (
                <div
                  key={dim.key}
                  className="p-3 rounded-xl surface-subtle border border-(--border-subtle) flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <span className="text-sm font-bold text-(--page-text)">{dim.title}</span>
                  <div className="flex gap-1.5 w-full sm:w-auto">
                    {LEVELS.map((lv) => {
                      const active = form[dim.key as keyof typeof form] === lv;
                      return (
                        <button
                          key={lv}
                          type="button"
                          aria-pressed={active}
                          disabled={isSelectedFinalized}
                          onClick={() => setForm({ ...form, [dim.key]: lv })}
                          className={`h-10 px-4 rounded-xl text-sm font-bold border cursor-pointer transition-colors ${
                            active
                              ? lv === "优秀"
                                ? "surface-growth-soft"
                                : lv === "合格"
                                ? "surface-brand-soft"
                                : "surface-danger-soft"
                              : "bg-(--surface-card) text-secondary border-(--border-subtle) hover:border-(--brand-color)"
                          }`}
                        >
                          {lv}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div
              className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                !complete ? "surface-subtle text-secondary" : ruleCheck.passed ? "surface-growth-soft" : "surface-danger-soft"
              }`}
            >
              {!complete ? null : ruleCheck.passed ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{ruleCheck.reason}</span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-secondary mb-1">等级</label>
                <select
                  value={form.grade}
                  onChange={(e) => setForm({ ...form, grade: e.target.value })}
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  <option value="">未评等级</option>
                  {["A", "B+", "B", "B-", "C"].map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">建议岗位</label>
                <select
                  value={form.examRole}
                  onChange={(e) => setForm({ ...form, examRole: e.target.value })}
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  <option value="">暂无建议</option>
                  <option value="主班">主班</option>
                  <option value="配班">配班</option>
                  <option value="转岗评估">转岗评估</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">评委建议</label>
                <select
                  value={form.result}
                  onChange={(e) => {
                    const next = e.target.value;
                    setForm({
                      ...form,
                      result: next,
                      transferProject:
                        next === "跨项目转岗推荐"
                          ? (form.transferProject && form.transferProject !== selectedTeacher.project
                              ? form.transferProject
                              : "")
                          : "",
                    });
                  }}
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  <option value="">请选择建议</option>
                  <option value="通过">通过</option>
                  <option value="跨项目转岗推荐">跨项目转岗推荐</option>
                  <option value="不通过">不通过</option>
                </select>
              </div>
            </div>

            {form.result === "跨项目转岗推荐" && (
              <div className="p-3.5 rounded-xl surface-brand-soft border border-(--brand-soft-border) space-y-1.5 text-xs">
                <label className="block font-bold text-secondary">
                  推荐转入项目 *（不能与当前项目「{selectedTeacher.project}」相同）
                </label>
                <select
                  required
                  value={
                    form.transferProject && form.transferProject !== selectedTeacher.project
                      ? form.transferProject
                      : ""
                  }
                  onChange={(e) => setForm({ ...form, transferProject: e.target.value })}
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  <option value="">请选择推荐转入的项目</option>
                  {projects
                    .filter((p) => p !== selectedTeacher.project)
                    .map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {needsOverride && (
              <div className="p-3.5 rounded-xl surface-danger-soft space-y-1.5">
                <label className="block text-xs font-bold">
                  特批理由 *（当前评级未达标，若建议通过/转岗必须说明理由）
                </label>
                <input
                  required
                  value={form.overrideReason}
                  onChange={(e) => setForm({ ...form, overrideReason: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-xs"
                  placeholder="说明为何特批建议通过..."
                />
              </div>
            )}

            {/* 新师可见的鼓励与成长建议 */}
            <div className="surface-warm-soft rounded-xl border p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-(--border-subtle) bg-(--surface-card) px-2.5 py-1 text-[11px] font-bold text-(--page-text)">
                  <Eye className="w-3.5 h-3.5 text-brand" /> 新师可见 · 鼓励与成长建议
                </span>
                <span className="text-[11px] font-medium leading-relaxed">
                  本期本轮的终试由培训师正式确认通过且没有跨项目转岗后，这两项文字会显示在新师的「我的成长」。请写具体的肯定和练习建议，不要填写分数、录用意见或内部备注。
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">亮点 / 优势</label>
                  <textarea
                    rows={2}
                    value={form.strengths}
                    onChange={(e) => setForm({ ...form, strengths: e.target.value })}
                    placeholder="如：开场故事抓人，肢体示范到位..."
                    className="input-refined w-full px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">待改进建议</label>
                  <textarea
                    rows={2}
                    value={form.improvements}
                    onChange={(e) => setForm({ ...form, improvements: e.target.value })}
                    placeholder="如：下次可尝试放慢指令节奏，多给学员反馈机会..."
                    className="input-refined w-full px-3 py-2"
                  />
                </div>
              </div>
            </div>

            <div className="sticky bottom-3 z-20 md:static bg-(--surface-card)/95 md:bg-transparent backdrop-blur-xs p-2.5 md:p-0 rounded-xl border border-(--border-subtle) md:border-none flex flex-wrap items-center justify-between gap-2 shadow-lg md:shadow-none">
              <span className="text-[11px] text-secondary">
                {isSelectedFinalized
                  ? "当前阶段不可修改评分"
                  : myExistingExam
                    ? "您已提交过评分，评定前可随时修改后重新提交"
                    : "每个账号独立评分，同名评委的评分不会互相覆盖"}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {myExistingExam && !isSelectedFinalized && selectedTeacher.finalDecisionStatus === "待定" && (
                  <button
                    type="button"
                    onClick={() => { setError(""); setWithdraw({ id: myExistingExam.id, name: selectedTeacher.name }); }}
                    className="px-3 py-2 rounded-xl surface-danger-soft text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 撤回本人评分
                  </button>
                )}
                <button
                  type="submit"
                  onClick={() => { submitIntent.current = "stay"; }}
                  disabled={isSelectedFinalized || !complete || !form.result || submitting || transferProjectInvalid}
                  className="btn-primary-glow w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? "提交中..." : myExistingExam ? "更新本人评分" : "提交本人评分"}
                </button>
                <button
                  type="submit"
                  onClick={() => { submitIntent.current = "next"; }}
                  disabled={isSelectedFinalized || !complete || !form.result || submitting || transferProjectInvalid}
                  className="btn-secondary w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  提交并评下一位未评 →
                </button>
              </div>
            </div>
            </fieldset>
          </form>
          )}

          {/* Multi-Judge Summary + Supervisor Final Decision */}
          {selectedTeacher && (
            <div className="card-surface p-6 space-y-4">
              <h3 className="font-bold text-(--page-text) text-sm flex items-center gap-2">
                <Gavel className="w-4 h-4 text-brand" />
                本期本轮评分（{selectedTeacher.finalExams.length} 份）与综合评定
              </h3>

              <p className="text-xs text-secondary">仅内部可见，新师不可见</p>
              {(isSelectedFinalized || selectedTeacher.finalDecisionStatus !== "待定") && (
                <div className="surface-brand-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--brand-soft-border) p-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-bold text-(--page-text)">
                      当前结论：{selectedTeacher.finalDecisionStatus}
                      {selectedTeacher.finalDecisionBy ? `（${selectedTeacher.finalDecisionBy}）` : ""}
                    </div>
                    <div className="text-secondary">
                      {selectedTeacher.pendingTransferProject
                        ? `下一关口：待「${selectedTeacher.pendingTransferProject}」项目主管确认接收`
                        : selectedTeacher.stage === "二培待分班"
                          ? "已退回二培待分班池，等待重新参训"
                          : selectedTeacher.stage === "职前淘汰"
                            ? "本轮流程已结束"
                            : selectedTeacher.stage === "职前培训中"
                              ? "下一关口：请在录用审批流转后续环节"
                              : `当前阶段：${selectedTeacher.stage}`}
                    </div>
                  </div>
                  <Link
                    href="/admissions"
                    className="btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap"
                  >
                    前往录用审批查看 →
                  </Link>
                </div>
              )}
              {advancedGovernance && pendingDecision && gateGroup?.enabled && (
                <p className="surface-subtle p-3 rounded-xl text-xs break-words">
                  初判培训师：{owner?.ownerName || "待师训主管安排"}{canFinalize ? "（我负责）" : ""}
                </p>
              )}
              {advancedGovernance && pendingDecision && owner && owner.observedAt !== selectedTeacher.updatedAt && (
                <p role="alert" className="surface-danger-soft p-3 rounded-xl text-xs">
                  名单有变动，请<button type="button" className="underline" onClick={refresh}>重新核对</button>后初判。
                </p>
              )}
              {canFinalize && !selectedTeacher.examEntry.hasCurrentScore && (
                <p className="surface-warm-soft p-3 rounded-xl border text-xs">
                  本期本轮还没有完整的评委评分。补齐评分后才能通过或转岗；仍可选择二培或不通过。
                </p>
              )}
              {selectedTeacher.blindReviewLocked ? (
                <div className="surface-subtle p-4 rounded-xl border text-secondary text-xs flex items-center gap-2">
                  <EyeOff className="w-4 h-4 shrink-0" />
                  <span>
                    盲评保护中：当前已收集其他评委评分，在您提交本人独立打分之前，暂隐匿他人评价与结论以避免评分锚定。
                  </span>
                </div>
              ) : (
                selectedTeacher.finalExams.length > 0 && (
                  <div className="space-y-2">
                    {selectedTeacher.finalExams.map((ex) => (
                      <div
                        key={ex.id}
                        className="surface-subtle p-3 rounded-xl border text-xs flex flex-wrap justify-between gap-2"
                      >
                        <div>
                          <strong>{ex.judgeName}{ex.isMine ? "（本人）" : ex.judgeUnverified ? "（账号待核对）" : ""}</strong>：{ex.teachingContent} / {ex.teachingForm} / {ex.teachingState} · 等级 <strong>{ex.grade}</strong> · 建议 <strong>{ex.result}</strong>
                          {ex.result === "跨项目转岗推荐" && ex.transferProject ? (
                            <span className="font-semibold text-brand">{` → ${ex.transferProject}`}</span>
                          ) : null}
                          {ex.overrideReason && (
                            <span className="surface-danger-soft rounded-full border px-1.5 py-0.5 text-[10px] font-bold ml-2">（特批：{ex.overrideReason}）</span>
                          )}
                        </div>
                        <div className="text-secondary space-y-0.5">
                          {ex.strengths && <div>亮点：{ex.strengths}</div>}
                          {ex.improvements && <div>待改进：{ex.improvements}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {canFinalize && (
                <form
                  onSubmit={handleFinalize}
                  className="pt-3 border-t border-(--border-subtle) space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block font-semibold text-secondary mb-1">
                        培训师综合评定 *
                      </label>
                      <select
                        value={decisionForm.decision}
                        onChange={(e) =>
                          setDecisionForm({ ...decisionForm, decision: e.target.value })
                        }
                        className="input-refined w-full px-2.5 py-2 font-semibold"
                      >
                        <option value="">请选择结论</option>
                        <option value="通过" disabled={!selectedTeacher.examEntry.hasCurrentScore}>通过（提交总监审批）</option>
                        <option
                          value="二培"
                          disabled={(selectedTeacher.trainingRound ?? 1) > maxRetrainRounds}
                        >
                          二培（退回下期二培分班）
                        </option>
                        <option value="不通过">不通过（结束本轮录用流程）</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-secondary mb-1">终试定岗</label>
                      <select
                        value={decisionForm.finalClassRole}
                        onChange={(e) =>
                          setDecisionForm({ ...decisionForm, finalClassRole: e.target.value })
                        }
                        className="input-refined w-full px-2.5 py-2 font-semibold"
                      >
                        <option value="">保留原岗位</option>
                        <option value="主班">主班</option>
                        <option value="配班">配班</option>
                      </select>
                    </div>
                    {decisionForm.decision === "通过" && (
                      <div>
                        <label className="block font-semibold text-secondary mb-1">
                          跨项目转岗建议（可选）
                        </label>
                        <select
                          value={decisionForm.finalProject}
                          onChange={(e) =>
                            setDecisionForm({ ...decisionForm, finalProject: e.target.value })
                          }
                          className="input-refined w-full px-2.5 py-2 font-semibold"
                        >
                          <option value="">不转岗（保持 {selectedTeacher.project}）</option>
                          {projects
                            .filter((p) => p !== selectedTeacher.project)
                            .map((p) => (
                              <option key={p} value={p}>
                                转岗建议：{p}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={submitting || !decisionForm.decision || (decisionForm.decision === "通过" && !selectedTeacher.examEntry.hasCurrentScore)}
                      className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {submitting ? "提交中..." : "确认结论"}
                    </button>
                  </div>
                  <div>
                    <label className="block font-semibold text-secondary mb-1">
                      综合评价与结论依据（必填）*
                    </label>
                    <input
                      required
                      value={decisionForm.note}
                      onChange={(e) =>
                        setDecisionForm({ ...decisionForm, note: e.target.value })
                      }
                      placeholder="请结合终试演示、职前三天表现填写评定理由（总监/人力/校长均可查阅）"
                      className="input-refined w-full px-3 py-2"
                    />
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Draw & Lock Confirmation Modal */}
      <ModalPortal open={showDrawConfirm && Boolean(selectedDrawContext)} onClose={() => { if (!drawBusy) setShowDrawConfirm(false); }}>
        {selectedDrawContext && (
          <div role="alertdialog" aria-modal="true" className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text)">
              确认执行抽签并锁定「{selectedDrawContext.cohortName}」？
            </h2>
            <div className="surface-subtle rounded-xl border p-3 text-xs space-y-1.5">
              <div className="font-bold text-(--page-text)">
                本次抽签范围：
                {drawTargetGroup
                  ? `考核组「${drawTargetGroup}」（${drawScopeTeachers.length} 人）`
                  : `本期全部符合资格学员（共 ${drawScopeTeachers.length} 人）`}
              </div>
              {drawScopeGroups.length > 0 && (
                <div className="text-secondary">
                  组别分布：{drawScopeGroups.map(([g, n]) => `${g} ${n} 人`).join("、")}
                </div>
              )}
            </div>
            <div className="surface-warm-soft rounded-xl border p-3 text-xs leading-relaxed space-y-1">
              <p className="font-semibold">
                锁定操作将覆盖整个「{selectedDrawContext.cohortName}」批次；锁定后不能直接重新抽签，只能逐人微调或由有权限的同事在开考前重置。
              </p>
              {drawTargetGroup && (
                <p>
                  提示：当前仅筛选了「{drawTargetGroup}」。本次只会为该组生成签号，但整个批次会被一并锁定，其余组别将无法再直接执行抽签。
                </p>
              )}
            </div>
            {drawModalError && (
              <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                {drawModalError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={drawBusy}
                onClick={() => setShowDrawConfirm(false)}
                className="btn-secondary px-4 py-2 rounded-xl text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={drawBusy || drawDraftStale || drawScopeTeachers.length === 0}
                onClick={() => void handleDrawAndLock()}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {drawBusy ? "正在抽签并锁定…" : "确认抽签并锁定"}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Cross-Project Transfer Confirmation Modal */}
      <ModalPortal open={Boolean(transferConfirm)} onClose={() => { if (!transferBusy) setTransferConfirm(null); }}>
        {transferConfirm && (
          <form onSubmit={handleSubmitTransferDecision} className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text)">
              {transferConfirm.action === "accept_transfer"
                ? `确认接收「${transferConfirm.teacher.name}」转入？`
                : `确认退回「${transferConfirm.teacher.name}」的转岗申请？`}
            </h2>
            <p className="text-xs text-secondary leading-relaxed">
              {transferConfirm.action === "accept_transfer"
                ? `确认后将从「${transferConfirm.teacher.project}」转入「${transferConfirm.teacher.pendingTransferProject}」并推进至总监审批。`
                : "确认后将退回原培训师重新安排，不会变更候选人项目。"}
            </p>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">补充说明（选填）</label>
              <textarea
                rows={2}
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="可填写接收安排或退回原因…"
                className="input-refined w-full px-3 py-2 text-xs"
              />
            </div>
            {transferErr && (
              <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                {transferErr}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={transferBusy}
                onClick={() => setTransferConfirm(null)}
                className="btn-secondary px-4 py-2 rounded-xl text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={transferBusy || (transferConfirm.action === "accept_transfer" && !transferConfirm.teacher.examEntry.hasCurrentScore)}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {transferBusy
                  ? "处理中…"
                  : transferConfirm.action === "accept_transfer"
                    ? "确认接收转入"
                    : "确认退回原项目"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* Adjust Order Modal */}
      <ModalPortal open={Boolean(adjustTarget)} onClose={() => { if (!drawBusy) { setAdjustTarget(null); setAdjustContext(null); } }}>
        {adjustTarget && (
          <form onSubmit={handleAdjustOrder} className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text)">
              微调签号与分组：{adjustTarget.name}
            </h2>
            <p className="text-xs text-secondary">当前操作批次：{adjustContext?.cohortName}</p>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">考核组别</label>
                <select
                  value={adjustGroup}
                  onChange={(e) => setAdjustGroup(e.target.value)}
                  className="input-refined w-full px-3 py-2"
                >
                  {drawGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">出场签号</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={adjustOrder}
                  onChange={(e) => setAdjustOrder(Number(e.target.value))}
                  className="input-refined w-full h-11 px-3.5 text-base font-bold"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">调整原因 *</label>
              <input
                required
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="如：候选人路途延误 / 跨组冲突微调（将记入操作记录）"
                className="input-refined w-full px-3 py-2 text-sm"
              />
            </div>
            {drawModalError && <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs">{drawModalError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={drawBusy}
                onClick={() => { setAdjustTarget(null); setAdjustContext(null); }}
                className="btn-secondary px-4 py-2 rounded-xl text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={drawBusy || drawDraftStale}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {drawBusy ? "正在调整…" : "确认调整"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      <ModalPortal open={!!withdraw} onClose={() => { if (!withdrawing) setWithdraw(null); }}>
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-(--page-text)">撤回本人评分？</h2>
          <p className="text-sm text-secondary">
            将删除你给「{withdraw?.name}」的本次评分。若本期本轮没有其他完整评分，须补评后才能继续录用。
          </p>
          {error && <div role="alert" className="surface-danger-soft p-3 rounded-xl border text-xs">{error}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={withdrawing} onClick={() => setWithdraw(null)}
              className="btn-secondary px-4 py-2 rounded-xl text-sm">取消</button>
            <button type="button" disabled={withdrawing} onClick={handleDeleteMyExam}
              className="surface-danger-soft px-4 py-2 rounded-xl border text-sm font-bold disabled:opacity-50">
              {withdrawing ? "撤回中…" : "确认撤回"}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* Reset Draw Modal */}
      <ModalPortal open={Boolean(resetContext)} onClose={() => { if (!drawBusy) setResetContext(null); }}>
        <form onSubmit={handleResetDraw} className="space-y-4">
          <h2 className="text-lg font-extrabold text-(--page-text)">重置「{resetContext?.cohortName}」的抽签</h2>
          <p className="text-xs text-secondary">
            仅在尚未开始任何评委打分前可重置本期抽签结果，操作将记入系统操作记录。
          </p>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">重置原因 *</label>
            <input
              required
              value={resetReason}
              onChange={(e) => setResetReason(e.target.value)}
              placeholder="如：新增参试学员或调整分组"
              className="input-refined w-full px-3 py-2 text-sm"
            />
          </div>
          {drawModalError && <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs">{drawModalError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={drawBusy}
              onClick={() => setResetContext(null)}
              className="btn-secondary px-4 py-2 rounded-xl text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={drawBusy || drawDraftStale}
              className="surface-warm-soft px-5 py-2 rounded-xl border text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {drawBusy ? "正在重置…" : "确认重置"}
            </button>
          </div>
        </form>
      </ModalPortal>
      <ContextualImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="导入终试抽签与评委打分"
        subtitle="支持抽签助手原表、评委竖版/平铺打分表；导入后自动刷新当前考核列表。"
        allowedKinds={examImportKinds}
        onImported={refresh}
      />
    </PageWrapper>
  );
}
