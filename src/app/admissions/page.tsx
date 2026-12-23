"use client";

import { useWorkItemNavigation } from "@/components/useWorkItemNavigation";


import { useListPosition, useVisit } from "@/components/dashboard/ListVisit";
import { isQueue, type QueueTab } from "@/lib/desk-guidance";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  Gavel,
  Info,
  RefreshCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import {
  BentoCard,
  EmptyState,
  SegmentedTabs,
  SelectField,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import {
  CohortBadge, GroupHeader, ProjectBadge, ScopeFilterBar, useScopedFilters, type ScopeCohortOption,
} from "@/components/ui/ScopeBadges";
import { groupByCohort, groupByProject, type CohortGroup } from "@/lib/project-cohort";
import { filterCohortsByProject } from "@/lib/cohort-picker";
import { displayStageLabel } from "@/lib/ui-copy";
import { LOSS_STAGES, PROJECTS } from "@/lib/domain";
import { OFFER_WITHDRAWN } from "@/lib/offer-withdrawal";

interface AdmissionApprovalItem {
  id: string;
  round: number;
  gate: string;
  decision: string;
  comment: string;
  suggestedTransferProject: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

interface EnrollmentItem {
  cohortId: string;
  id: string;
  round: number;
  status: string;
  totalPoints: number;
  subjectTestScore: number | null;
  trainerStageEval: string;
  first4WeeksFocus: string;
  cohort?: {
    name: string;
    pointsThreshold: number;
    template?: { name: string; passMode: string } | null;
  } | null;
}

interface FinalExamItem {
  id: string;
  countsForAdmission: boolean;
  round: number;
  judgeName: string;
  examRole: string;
  teachingContent: string;
  teachingForm: string;
  teachingState: string;
  grade: string;
  result: string;
  strengths: string;
  improvements: string;
}

interface CandidatePacket {
  canDecide?: boolean;
  decisionOwner?: { enabled: boolean; ownerName: string | null; decisionVersion: string };
  updatedAt: string;
  id: string;
  hasCurrentScore: boolean;
  candidateCode: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  targetCampus: string;
  university: string;
  education: string;
  major: string;
  certStatus: string;
  trainingRound: number;
  cohortId: string | null;
  admissionGate: string;
  pendingTransferProject: string;
  transferRequestedBy: string;
  transferRequestNote: string;
  hrVerifiedBy: string;
  hrVerifiedAt: string;
  hrVerifyNote: string;
  pendingSupplement: string | null;
  hrReviewId: string | null;
  hrDispute: string | null;
  blindReviewLocked?: boolean;
  finalDecisionStatus: string;
  finalDecisionBy: string;
  finalDecisionNote: string;
  cohort?: { id?: string; name: string; mode?: string | null; status?: string | null; pointsThreshold: number } | null;
  assessment?: {
    gpiRecommendation: string;
    gpiRiskLevel: string;
    gpiStressScore: number | null;
    gpiBaseScore: number;
  } | null;
  preService?: { totalPoints: number; subjectTestScore: number | null } | null;
  enrollments: EnrollmentItem[];
  finalExams: FinalExamItem[];
  admissionApprovals: AdmissionApprovalItem[];
}

const GATE_LABEL: Record<string, string> = {
  trainer: "培训师初判",
  director: "总监把关",
  hr: "人力核验",
  principal: "校长终审",
};

const DECISION_TONE: Record<string, "success" | "warm" | "danger" | "brand" | "neutral"> = {
  通过: "success",
  二培: "warm",
  不通过: "danger",
  退回补资料: "warm",
  核验备注: "brand",
};

const RESULT_LABEL = {
  success: "已办", failed: "失败", skipped: "已跳过", unattempted: "未办理", unknown: "待核对",
};
type BatchResult = {
  teacherId: string;
  status: keyof typeof RESULT_LABEL;
  reason?: string;
};
type Receipt = {
  tab: QueueTab;
  project: string;
  cohortId: string;
  rows: (BatchResult & { label: string; observedAt: string })[];
};

function reviewContext(t: CandidatePacket) {
  return { trainingRound: t.trainingRound, cohortId: t.cohortId, observedAt: t.updatedAt, hrReviewId: t.hrReviewId,
    decisionVersion: t.decisionOwner?.decisionVersion };
}

export default function AdmissionsPage() {
  return <React.Suspense fallback={<p className="p-6 text-sm text-secondary">正在加载工作台…</p>}>
    <AdmissionsDesk/>
  </React.Suspense>;
}

function AdmissionsDesk() {
  const { user, can, hasRole } = useAuth();
  const [data, setData] = useState<{
    trainerQueue: CandidatePacket[];
    transferConfirmQueue: CandidatePacket[];
    directorQueue: CandidatePacket[];
    hrQueue: CandidatePacket[];
    principalQueue: CandidatePacket[];
    retrainPool: CandidatePacket[];
    history: CandidatePacket[];
    historyTotal?: number;
    showSensitive: boolean;
    maxRetrainRounds: number;
  }>({
    trainerQueue: [],
    transferConfirmQueue: [],
    directorQueue: [],
    hrQueue: [],
    principalQueue: [],
    retrainPool: [],
    history: [],
    showSensitive: false,
    maxRetrainRounds: 1,
  });
  const [projects, setProjects] = useState<string[]>([]);
  const [cohorts, setCohorts] = useState<ScopeCohortOption[]>([]);
  const visit = useVisit();
  const { params: taskParams, visitKey } = useWorkItemNavigation();
  const requested = taskParams.get("queue");
  const opened = React.useRef<string | null>(null);
  const [activeTab, setActiveTab] = useState<QueueTab>("history");
  const [tabInitialized, setTabInitialized] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [density, setDensity] = useState<"compact" | "full">("compact");
  const [detailOverrides, setDetailOverrides] = useState<Record<string, boolean>>({});
  const [trainerScope, setTrainerScope] = useState<"all" | "ongoing" | "history">("all");
  const [page, setPage] = useState(1);
  const [batchComment, setBatchComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [resolution, setResolution] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [batchConfirm, setBatchConfirm] = useState(false);

  // Decision modal
  const [modalTarget, setModalTarget] = useState<{
    teacher: CandidatePacket;
    gate: "trainer" | "director" | "hr" | "principal";
  } | null>(null);
  const [decision, setDecision] = useState<"通过" | "二培" | "不通过" | "退回补资料" | "核验备注">("通过");
  const [comment, setComment] = useState("");
  const [finalClassRole, setFinalClassRole] = useState("主班");
  const [transferProject, setTransferProject] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Cross-project transfer confirmation modal
  const [transferModal, setTransferModal] = useState<{
    teacher: CandidatePacket;
    action: "accept_transfer" | "reject_transfer";
  } | null>(null);
  const [transferNote, setTransferNote] = useState("");
  const [transferSubmitting, setTransferSubmitting] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch("/api/admissions").then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      }),
      fetch("/api/config").then((r) => r.json()),
    ])
      .then(([ad, cfg]) => {
        if (ad.error) throw new Error();
        setLoadError(false);
        setData({
          trainerQueue: ad.trainerQueue || [],
          transferConfirmQueue: ad.transferConfirmQueue || [],
          directorQueue: ad.directorQueue || [],
          hrQueue: ad.hrQueue || [],
          principalQueue: ad.principalQueue || [],
          retrainPool: ad.retrainPool || [],
          history: ad.history || [],
          historyTotal: typeof ad.historyTotal === "number" ? ad.historyTotal : undefined,
          showSensitive: Boolean(ad.showSensitive),
          maxRetrainRounds: ad.maxRetrainRounds ?? 1,
        });
        if (Array.isArray(cfg.cohorts)) setCohorts(cfg.cohorts);
        setProjects(Array.isArray(cfg.projects) && cfg.projects.length > 0 ? cfg.projects : [...PROJECTS]);
      })
      .catch(() => {
        setLoadError(true);
        setSelectedIds([]);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!user || (tabInitialized && opened.current === visitKey)) return;
    opened.current = visitKey;
    setTabInitialized(true);
    const queue = requested;
    const saved = visit?.filters.queue;
    // Reopen an existing read-only tab, never a selection or a decision dialog.
    if (queue === "hr" && (can("submit_admission_hr") || can("manage_teachers"))) setActiveTab("hr");
    else if (queue === "trainer" && can("decide_final_exam")) setActiveTab("trainer");
    else if (queue === "retrain" && can("manage_cohorts")) setActiveTab("retrain");
    else if (queue === "transfer" && can("approve_probation")) setActiveTab("transfer");
    else if (queue === "director" && can("approve_admission_director")) setActiveTab("director");
    else if (queue === "principal" && can("approve_admission_principal")) setActiveTab("principal");
    else if (isQueue(saved)) setActiveTab(saved);
    else if (hasRole("principal")) setActiveTab("principal");
    else if (hasRole("director")) setActiveTab("director");
    else if (hasRole("hr_lead", "hr_specialist")) setActiveTab("hr");
    else if (hasRole("trainer")) setActiveTab("trainer");
    else if (hasRole("project_supervisor", "project_manager")) setActiveTab("transfer");
    else if (hasRole("training_lead", "training_specialist")) setActiveTab("retrain");
    else setActiveTab("history");
  }, [user, hasRole, can, tabInitialized, requested, visit, visitKey]);

  useEffect(() => {
    if (loading || activeTab !== "transfer" || visit?.position) return;
    const id = new URLSearchParams(window.location.search).get("candidate");
    if (id) document.getElementById(`candidate-${id}`)?.focus();
  }, [loading, activeTab, visit]);
  useListPosition(tabInitialized && !loading && !loadError);
  useEffect(() => {
    if (visit && tabInitialized) visit.filters.queue = activeTab;
  }, [visit, activeTab, tabInitialized]);

  const tabs: Array<{ key: QueueTab; label: string; items: CandidatePacket[] }> = [
    { key: "trainer", label: "1 培训师初判", items: data.trainerQueue },
    { key: "transfer", label: "跨项目待接收", items: data.transferConfirmQueue },
    { key: "director", label: "2 总监把关", items: data.directorQueue },
    { key: "hr", label: "3 人力核验", items: data.hrQueue },
    { key: "principal", label: "4 校长终审", items: data.principalQueue },
    { key: "retrain", label: "二培待分班", items: data.retrainPool },
    { key: "history", label: "历史审批记录", items: data.history },
  ];

  const cohortMap = new Map(cohorts.map((c) => [c.id, c]));
  for (const { items } of tabs) {
    for (const t of items) {
      const id = t.cohortId || t.cohort?.id;
      if (id && t.cohort?.name && !cohortMap.has(id)) cohortMap.set(id, { ...t.cohort, id });
    }
  }
  const cohortOptions = Array.from(cohortMap.values());
  const { project, setProject, cohortId, setCohortId, groupBy, setGroupBy, resetScope } = useScopedFilters({
    userId: user?.id,
    allowedProjects: projects,
    visitFilters: visit?.filters,
    freshScope: isQueue(requested),
    availableCohortIds: cohortOptions.map((c) => c.id),
    syncCohort: true,
    allowUnassignedCohort: true,
    allProjectValue: "全部",
    allCohortValue: "全部",
  });

  // 切顶层项目空间后，若当前批次属于其他项目专班则切回全部批次
  useEffect(() => {
    if (cohortId === "全部" || cohortId === "未分批次" || cohortOptions.length === 0) return;
    const hit = cohortOptions.find((c) => c.id === cohortId);
    if (hit && filterCohortsByProject([hit], project).length === 0) {
      setCohortId("全部");
    }
  }, [project, cohortId, cohortOptions, setCohortId]);

  // 切换范围、筛选或刷新后，不能沿用上一次的批量勾选。
  useEffect(() => {
    setSelectedIds([]);
    setBatchConfirm(false);
  }, [activeTab, project, cohortId, searchQuery, trainerScope, data]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, project, cohortId, searchQuery, trainerScope]);

  const projectCounts = Object.fromEntries(projects.map((p) => [p, 0]));
  const scopedTabs = tabs.map(({ key, label, items }) => ({
    key,
    label,
    items: items.filter((t) => {
      const id = t.cohortId || t.cohort?.id;
      if (cohortId !== "全部" && (cohortId === "未分批次" ? id : id !== cohortId)) return false;
      const isTransferTab = key === "transfer";
      if (key === activeTab) {
        projectCounts[t.project] = (projectCounts[t.project] ?? 0) + 1;
        if (isTransferTab && t.pendingTransferProject && t.pendingTransferProject !== t.project) {
          projectCounts[t.pendingTransferProject] = (projectCounts[t.pendingTransferProject] ?? 0) + 1;
        }
      }
      if (project === "全部") return true;
      return t.project === project || (isTransferTab && t.pendingTransferProject === project);
    }),
  }));
  const currentList = scopedTabs.find((tab) => tab.key === activeTab)?.items ?? [];
  const hasOngoingCohort = currentList.some((t) => t.cohort?.status === "进行中");
  const hasHistoryCohort = currentList.some((t) => t.cohort?.status !== "进行中");
  const showTrainerScope = activeTab === "trainer" && hasOngoingCohort && hasHistoryCohort;
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredList = currentList.filter((t) => {
    if (normalizedSearch &&
        !t.name.toLowerCase().includes(normalizedSearch) &&
        !t.candidateCode.toLowerCase().includes(normalizedSearch)) return false;
    if (showTrainerScope && trainerScope !== "all") {
      const ongoing = t.cohort?.status === "进行中";
      if (trainerScope === "ongoing" && !ongoing) return false;
      if (trainerScope === "history" && ongoing) return false;
    }
    return true;
  });
  const PAGE_SIZE = 15;
  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedList = filteredList.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const passable = filteredList.filter(t => t.hasCurrentScore &&
    !(activeTab === "hr" && t.pendingSupplement) && !(activeTab === "principal" && t.hrDispute));
  const pagedPassable = pagedList.filter((t) => passable.includes(t));
  const selected = passable.filter(t => selectedIds.includes(t.id));
  const visibleReceipt = receipt?.tab === activeTab && receipt.project === project && receipt.cohortId === cohortId
    ? receipt : null;
  const retryIds = !loading && !loadError ? passable.filter(t => visibleReceipt?.rows.some(row =>
    row.teacherId === t.id && row.observedAt === t.updatedAt &&
    (row.status === "unattempted" || row.status === "failed"))).map(t => t.id) : [];
  const groups: CohortGroup<CandidatePacket>[] =
    groupBy === "project" ? groupByProject(pagedList, (t) => t.project, projects)
    : groupBy === "cohort" ? groupByCohort(pagedList, (t) => t.cohort)
    : [{ key: "all", label: "", items: pagedList }];

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const canActOnCurrentTab = (tab: QueueTab): boolean => {
    if (tab === "trainer") return can("decide_final_exam");
    if (tab === "director") return can("approve_admission_director");
    if (tab === "hr") return can("submit_admission_hr") || can("manage_teachers");
    if (tab === "principal") return can("approve_admission_principal");
    if (tab === "transfer") return can("approve_probation");
    return false;
  };

  const canBatchApproveTab =
    (activeTab === "director" && can("approve_admission_director")) ||
    (activeTab === "hr" && can("submit_admission_hr")) ||
    (activeTab === "principal" && can("approve_admission_principal"));

  const openDecisionModal = (
    teacher: CandidatePacket,
    gate: "trainer" | "director" | "hr" | "principal",
    presetDecision: "通过" | "二培" | "不通过" | "退回补资料" | "核验备注" = "通过"
  ) => {
    setModalTarget({ teacher, gate });
    setDecision(presetDecision);
    setResolution("");
    setComment(gate === "hr" && presetDecision === "通过" && !teacher.pendingSupplement && teacher.hrReviewId
      ? teacher.hrVerifyNote || "" : "");
    setFinalClassRole(teacher.classRole || "主班");
    setTransferProject("");
    setErr("");
  };

  const handleSubmitSingleDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTarget || submitting) return;
    setSubmitting(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: modalTarget.teacher.id,
          ...reviewContext(modalTarget.teacher),
          supplementResolution: modalTarget.gate === "hr" && decision === "通过" && modalTarget.teacher.pendingSupplement
            ? resolution : undefined,
          gate: modalTarget.gate,
          decision,
          comment,
          hrVerifyNote: modalTarget.gate === "hr" ? comment : undefined,
          finalClassRole: modalTarget.gate === "trainer" ? finalClassRole : undefined,
          suggestedTransferProject:
            modalTarget.gate === "trainer" && decision === "通过" ? transferProject : undefined,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        setErr(out.error || "审批提交失败");
        return;
      }
      setMsg(`已提交 ${modalTarget.teacher.name} 的「${decision}」处理意见`);
      setModalTarget(null);
      setSelectedIds([]);
      window.dispatchEvent(new Event("work-items-changed"));
      load();
    } catch {
      setErr("没收到审批结果，请先关闭此窗口并刷新审批记录，核对后再操作。");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchPass = async (comment?: string) => {
    if (!selected.length || loading || loadError || submitting || !canBatchApproveTab) return;
    const remember = (results: BatchResult[]) => setReceipt({
      tab: activeTab, project, cohortId,
      rows: selected.map(t => ({
        label: `${t.name} · ${t.candidateCode}`, observedAt: t.updatedAt,
        ...(results.find(r => r.teacherId === t.id) ?? { teacherId: t.id, status: "unknown" as const }),
      })),
    });
    setSubmitting(true);
    setBatchConfirm(false);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherIds: selected.map(t => t.id),
          contexts: Object.fromEntries(selected.map(t => [t.id, reviewContext(t)])),
          gate: activeTab,
          decision: "通过",
          comment: comment?.trim() || (activeTab === "hr" ? "已批量核验，提交校长终审" : `${GATE_LABEL[activeTab]} 批量通过`),
        }),
      });
      const out = await res.json();
      remember(Array.isArray(out.results) ? out.results : []);
      if (!res.ok) setErr(out.error || "批量审批未全部完成，请核对下面的逐人结果。");
      else if (Array.isArray(out.results)) setMsg(`已完成 ${out.processed} 位候选人的审批`);
      else setErr("未收到逐人结果，请先核对审批记录。");
    } catch {
      remember([]);
      setErr("没收到审批结果，请先核对审批记录，不要重复提交。");
    } finally {
      setSelectedIds([]);
      setSubmitting(false);
      window.dispatchEvent(new Event("work-items-changed"));
      load();
    }
  };

  const handleTransferDecision = async (
    teacher: CandidatePacket,
    action: "accept_transfer" | "reject_transfer",
    note: string
  ) => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/final-exam", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: teacher.id, trainingRound: teacher.trainingRound, cohortId: teacher.cohortId, transferVersion: teacher.updatedAt,
        action,
        note,
      }),
    });
    const out = await res.json();
    if (!res.ok) {
      setErr(out.error || "跨项目确认操作失败");
      return false;
    }
    setMsg(action === "accept_transfer" ? "已确认接收转入并推送总监审批" : "已退回原培训师重新裁定");
    window.dispatchEvent(new Event("work-items-changed"));
    load();
    return true;
  };

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferModal) return;
    setTransferSubmitting(true);
    try {
      const action = transferModal.action;
      const defaultNote =
        action === "accept_transfer" ? "目标项目主管确认接收转入" : "目标项目暂不接收，退回原培训师";
      const ok = await handleTransferDecision(
        transferModal.teacher,
        action,
        transferNote.trim() || defaultNote
      );
      if (ok) {
        setTransferModal(null);
        setTransferNote("");
      }
    } finally {
      setTransferSubmitting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-brand" />
            录用审批与跨项目转岗
          </h1>
          <p className="text-xs text-secondary mt-1">
            终试评分后，依次由培训师初判、总监把关、人力核验、校长终审。点击姓名核对档案，返回后可继续查看当前名单（当前二培上限 {data.maxRetrainRounds} 次）。
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading || submitting}
          className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold"
        >
          <RefreshCcw className="w-3.5 h-3.5" /> 刷新列表
        </button>
      </div>

      <ScopeFilterBar
        projects={projects}
        projectValue={project}
        onProjectChange={setProject}
        projectCounts={projectCounts}
        cohorts={cohortOptions}
        cohortValue={cohortId}
        onCohortChange={setCohortId}
        includeUnassignedCohort
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
        allowCohortGroup
        onResetAll={resetScope}
      />

      {/* Pipeline Tabs */}
      <SegmentedTabs
        ariaLabel="录用审批列表"
        value={activeTab}
        onChange={(key) => setActiveTab(key)}
        options={scopedTabs.map((t) => ({ value: t.key, label: t.label, badge: t.items.length }))}
      />
      {activeTab !== "history" && (
        <p className="text-sm text-secondary">
          {activeTab === "retrain" ? can("manage_cohorts") ? "前往职前训练营安排二次培训批次。" : "此处可查看进度，分班由负责训练营的同事办理。"
            : !canActOnCurrentTab(activeTab) ? "此处可查看进度，当前环节由对应岗位办理。"
            : activeTab === "hr" && !can("submit_admission_hr") ? "可登记核验备注、标记补资料，由有提交权限的同事送交校长终审。"
            : activeTab === "trainer" ? "请核对本轮评分和初判分工，仅办理分给自己的学员。"
            : "请核对本轮资料与评分，再办理当前环节。"}
        </p>
      )}

      {!loading && !loadError && (
        <BentoCard padding="sm" className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="w-4 h-4 text-muted absolute left-3 top-2.5" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索姓名或编号"
                aria-label="搜索候选人姓名或编号"
                className="input-refined w-full pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-secondary font-semibold">展示密度</span>
              {([
                { value: "compact", label: "紧凑摘要（默认）" },
                { value: "full", label: "完整评审详情" },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={density === opt.value}
                  onClick={() => {
                    setDensity(opt.value);
                    setDetailOverrides({});
                  }}
                  className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                    density === opt.value
                      ? "surface-brand-soft border-(--brand-color) text-brand"
                      : "surface-subtle text-secondary border-(--border-subtle)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          {showTrainerScope && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-secondary font-semibold">优先处理：</span>
              {([
                { value: "all", label: "全部" },
                { value: "ongoing", label: "进行中期次" },
                { value: "history", label: "历史结营期次" },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={trainerScope === opt.value}
                  onClick={() => setTrainerScope(opt.value)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                    trainerScope === opt.value
                      ? "surface-warm-soft border-(--border-subtle) text-(--page-text)"
                      : "surface-subtle text-secondary border-(--border-subtle)"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
            <span>
              共 {filteredList.length} 位{searchQuery.trim() ? "符合搜索" : ""}
              {activeTab === "history" && typeof data.historyTotal === "number"
                ? ` · 历史审批记录共 ${data.historyTotal} 条` : ""}
              {" · "}第 {safePage} / {totalPages} 页
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
                className="btn-secondary px-2.5 py-1 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                className="btn-secondary px-2.5 py-1 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
              >
                下一页
              </button>
            </div>
          </div>
        </BentoCard>
      )}

      {msg && (
        <div className="surface-growth-soft p-3 rounded-xl border text-xs font-semibold">
          {msg}
        </div>
      )}
      {err && (
        <div role="alert" className="surface-danger-soft p-3 rounded-xl border text-xs font-semibold">
          {err}
        </div>
      )}

      {visibleReceipt && canBatchApproveTab && (
        <section aria-label="上次批量审批结果" aria-live="polite" className="card-surface p-4 space-y-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">上次批量审批结果 · {GATE_LABEL[activeTab]}</h2>
            <button type="button" className="btn-secondary px-3 py-2" onClick={() => setReceipt(null)}>收起结果</button>
          </div>
          <ul className="max-h-56 overflow-y-auto space-y-2">
            {visibleReceipt.rows.map(row => (
              <li key={row.teacherId} className="flex flex-wrap gap-2 break-all">
                <strong>{RESULT_LABEL[row.status]}</strong>
                <span>{row.label}</span>
                {row.reason && <span className="text-secondary">{row.reason}</span>}
              </li>
            ))}
          </ul>
          {retryIds.length > 0 && (
            <button type="button" disabled={submitting} className="btn-secondary px-3 py-2"
              onClick={() => setSelectedIds(retryIds)}>
              只勾选仍可续办的 {retryIds.length} 人
            </button>
          )}
          <p className="text-xs text-secondary">续办只勾选资料未变化、仍可办理的人。待核对的请先看审批记录。</p>
        </section>
      )}

      {/* List */}
      {loading ? (
        <div className="py-12 text-center text-sm text-secondary">加载审批列表中...</div>
      ) : loadError ? (
        <div role="alert" className="surface-danger-soft p-4 rounded-xl border text-sm">
          未能刷新审批列表。请点击「刷新列表」重新核对后再办理。
        </div>
      ) : filteredList.length === 0 ? (
        <BentoCard padding="lg">
          <EmptyState
            illustration="caught-up"
            title={searchQuery.trim() ? "没有找到匹配的候选人" : "当前范围内暂无候选人"}
            description={searchQuery.trim()
              ? "换个姓名或编号试试，或清空搜索查看当前范围的全部候选人。"
              : "可以调整项目或职前批次，也可以切换审批环节查看。"}
          />
        </BentoCard>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <React.Fragment key={group.key}>
              {groupBy !== "none" && (
                <GroupHeader kind={groupBy} title={group.label} count={group.items.length}
                  mode={group.mode} status={group.status} />
              )}
              {group.items.map((t) => {
                const latestRound = t.trainingRound || 1;
                const showDetails = detailOverrides[t.id] ?? (density === "full");
                const currentEnr = t.enrollments.find(e => e.round === latestRound && e.cohortId === t.cohortId);
                const score = currentEnr ?? (latestRound === 1 && !t.enrollments.length ? t.preService : null);
                const pts = score?.totalPoints ?? "—";
                const subTest = score?.subjectTestScore;
                const isRejectedRow =
                  t.admissionGate === "rejected" || t.stage === "不通过" || LOSS_STAGES.some((stage) => stage === t.stage);
                const isWithdrawnRow = t.stage === OFFER_WITHDRAWN;
                const isRetrainRow = t.stage === "二培待分班";
                const isTransferPendingRow = Boolean(t.pendingTransferProject);
                const isApprovedRow =
                  !isRejectedRow && !isWithdrawnRow && !isRetrainRow && !isTransferPendingRow &&
                  (["待入职", "岗前培训中", "项目试用期", "独立阶段"].includes(t.stage) || t.admissionGate === "approved");
                const compactStatusBadge = isWithdrawnRow
                  ? { label: "放弃入职", tone: "neutral" as const }
                  : isRejectedRow
                    ? { label: "暂不录用（已结束）", tone: "danger" as const }
                    : isRetrainRow
                      ? { label: "二培待分班", tone: "warm" as const }
                      : isTransferPendingRow
                        ? { label: `跨项目待接收 → ${t.pendingTransferProject}`, tone: "brand" as const }
                        : isApprovedRow
                          ? { label: `录用已通过 · ${displayStageLabel(t.stage)}`, tone: "success" as const }
                          : { label: `当前环节：${GATE_LABEL[t.admissionGate] || "待流转"}`, tone: "brand" as const };

                return (
                  <div key={t.id} id={`candidate-${t.id}`} tabIndex={-1} className="card-surface scroll-mt-24 p-5 space-y-4 focus:ring-2 focus:ring-(--brand-color)">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        {canBatchApproveTab && (
                          <input
                            type="checkbox"
                            className="mt-1.5"
                            aria-label={`选择${t.name}进行批量审批`}
                            disabled={submitting || !passable.includes(t)}
                            checked={selected.includes(t)}
                            onChange={() => toggleSelect(t.id)}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/teachers/${t.id}?tab=preservice`}
                              className="text-base font-extrabold text-(--page-text) hover:text-brand"
                            >
                              {t.name}
                            </Link>
                            <span className="text-[11px] font-mono text-muted">{t.candidateCode}</span>
                            <ProjectBadge project={t.project} size="sm" />
                            {t.cohort?.name && (
                              <CohortBadge kind="preservice" name={t.cohort.name} mode={t.cohort.mode}
                                status={t.cohort.status} size="sm" />
                            )}
                            <span className="text-[11px] font-semibold text-secondary">
                              {t.classRole} · 第 {latestRound} 轮 · {displayStageLabel(t.stage)}
                            </span>
                            {t.targetCampus && (
                              <span className="text-[11px] text-secondary">意向：{t.targetCampus}</span>
                            )}
                          </div>
                          <div className="text-xs text-secondary mt-1">
                            {t.university} · {t.education} · {t.major} · 教资：{t.certStatus}
                          </div>
                          {!t.hasCurrentScore && activeTab !== "history" && activeTab !== "retrain" && (
                            <p className="mt-2 surface-warm-soft px-2 py-1.5 rounded-lg text-xs">
                              本期本轮缺少完整的评委评分，暂不能通过或接收。
                              {activeTab === "transfer" ? "可退回原项目补评。" :
                                activeTab === "trainer" ? "请先到终试页面补评。" : "请联系师训核对原始评分。"}
                            </p>
                          )}
                          {activeTab === "hr" && t.pendingSupplement && (
                            <p className="mt-2 surface-warm-soft px-2 py-1.5 rounded-lg text-xs break-all">
                              待补资料，需单独核验：{t.pendingSupplement}
                            </p>
                          )}
                          {activeTab === "principal" && t.hrDispute && (
                            <p className="mt-2 surface-warm-soft px-2 py-1.5 rounded-lg text-xs break-all">
                              人力核验仍有疑问，须单独裁定。仅内部可见，新师不可见。
                            </p>
                          )}
                          {data.showSensitive && t.assessment && (
                            <div className="mt-1.5">
                              <StatusBadge
                                tone="warm"
                                icon={<ShieldAlert className="w-3.5 h-3.5" />}
                                label={`GPI ${t.assessment.gpiRecommendation || "待补录"} · 风险 ${t.assessment.gpiRiskLevel || "待补录"} · 抗压 ${t.assessment.gpiStressScore ?? "待补录"}`}
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailOverrides((prev) => ({ ...prev, [t.id]: !showDetails }))}
                          className="btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold"
                        >
                          {showDetails ? "收起详情" : "展开评审详情"}
                        </button>
                        <Link
                          href={`/teachers/${t.id}?tab=preservice`}
                          className="btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" /> 完整档案
                        </Link>

                        {activeTab === "trainer" && t.decisionOwner?.enabled && (
                          <span className="text-xs text-secondary break-words">
                            初判培训师：{t.decisionOwner.ownerName || "待师训主管安排"}{t.canDecide ? "（我负责）" : ""}
                          </span>
                        )}
                        {activeTab === "trainer" && !can("decide_final_exam") && (
                          <span className="text-[11px] text-muted">只读：需培训师初判权限</span>
                        )}
                        {activeTab === "trainer" && can("decide_final_exam") && !t.canDecide && (
                          <span className="text-[11px] text-muted">
                            只读：{t.decisionOwner?.ownerName ? `由 ${t.decisionOwner.ownerName} 负责初判` : "待分配初判培训师"}
                          </span>
                        )}
                        {activeTab === "trainer" && can("decide_final_exam") && t.canDecide && (
                          <>
                            <button
                              type="button"
                              disabled={!t.hasCurrentScore}
                              onClick={() => openDecisionModal(t, "trainer", "通过")}
                              className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              定档通过 / 转岗
                            </button>
                            <button
                              type="button"
                              disabled={latestRound > data.maxRetrainRounds}
                              title={
                                latestRound > data.maxRetrainRounds
                                  ? `已达二培上限（${data.maxRetrainRounds}次）`
                                  : "退回二培待分班池"
                              }
                              onClick={() => openDecisionModal(t, "trainer", "二培")}
                              className="surface-warm-soft px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              二培
                            </button>
                            <button
                              type="button"
                              onClick={() => openDecisionModal(t, "trainer", "不通过")}
                              className="surface-danger-soft px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                            >
                              暂不录用
                            </button>
                          </>
                        )}

                        {activeTab === "transfer" && !can("approve_probation") && (
                          <span className="text-[11px] text-muted">只读：需目标项目主管确认接收</span>
                        )}
                        {activeTab === "transfer" && can("approve_probation") && (
                          <>
                            <button
                              type="button"
                              disabled={!t.hasCurrentScore}
                              onClick={() => {
                                setTransferNote("");
                                setErr("");
                                setTransferModal({ teacher: t, action: "accept_transfer" });
                              }}
                              className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" /> 确认接收至「{t.pendingTransferProject}」
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTransferNote("");
                                setErr("");
                                setTransferModal({ teacher: t, action: "reject_transfer" });
                              }}
                              className="surface-danger-soft px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                            >
                              不接收并退回
                            </button>
                          </>
                        )}

                        {(activeTab === "director" || activeTab === "principal") && !canActOnCurrentTab(activeTab) && (
                          <span className="text-[11px] text-muted">
                            只读：由{GATE_LABEL[activeTab]}角色办理
                          </span>
                        )}
                        {(activeTab === "director" || activeTab === "principal") &&
                          canActOnCurrentTab(activeTab) && (
                            <>
                              <button
                                type="button"
                                disabled={!t.hasCurrentScore}
                                onClick={() => openDecisionModal(t, activeTab, "通过")}
                                className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {activeTab === "principal" && t.hrDispute ? "查看疑问并裁定" : "通过"}
                              </button>
                              <button
                                type="button"
                                disabled={latestRound > data.maxRetrainRounds}
                                title={
                                  latestRound > data.maxRetrainRounds
                                    ? `已达二培上限（${data.maxRetrainRounds}次）`
                                    : "退回二培待分班池"
                                }
                                onClick={() => openDecisionModal(t, activeTab, "二培")}
                                className="surface-warm-soft px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-40"
                              >
                                二培
                              </button>
                              <button
                                type="button"
                                onClick={() => openDecisionModal(t, activeTab, "不通过")}
                                className="surface-danger-soft px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                              >
                                暂不录用
                              </button>
                            </>
                          )}

                        {activeTab === "hr" && (
                          <>
                            {!can("manage_teachers") && !can("submit_admission_hr") && (
                              <span className="text-[11px] text-muted">只读：由人力角色核验办理</span>
                            )}
                            {can("manage_teachers") && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openDecisionModal(t, "hr", "核验备注")}
                                  className="surface-brand-soft px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" /> 登记核验备注
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDecisionModal(t, "hr", "退回补资料")}
                                  className="surface-warm-soft px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                                >
                                  标记补资料
                                </button>
                              </>
                            )}
                            {can("submit_admission_hr") && (
                              <button
                                type="button"
                                disabled={!t.hasCurrentScore}
                                onClick={() => openDecisionModal(t, "hr", "通过")}
                                className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
                              >
                                <UserCheck className="w-3.5 h-3.5" /> {t.pendingSupplement ? "处理补件并提交校长" : "核验通过并提交校长"}
                              </button>
                            )}
                          </>
                        )}

                        {activeTab === "retrain" && can("manage_cohorts") && (
                          <Link
                            href="/preservice"
                            className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold"
                          >
                            前往职前训练营分班 →
                          </Link>
                        )}
                      </div>
                    </div>

                    {!showDetails && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-secondary">
                        <StatusBadge
                          tone={compactStatusBadge.tone}
                          label={compactStatusBadge.label}
                          className="!text-[11px]"
                        />
                        <span>当轮积分：<strong className="text-(--page-text)">{pts}</strong> 分</span>
                        <span>功底测：<strong className="text-(--page-text)">{subTest ?? "-"}</strong> 分</span>
                        <span>终试评分：<strong className="text-(--page-text)">{t.finalExams.length}</strong> 份</span>
                        {t.pendingSupplement && <span className="surface-warm-soft px-2 py-0.5 rounded-lg">待补资料</span>}
                        {activeTab === "trainer" && t.decisionOwner?.enabled && (
                          <span>初判培训师：{t.decisionOwner.ownerName || "待师训主管安排"}{t.canDecide ? "（我负责）" : ""}</span>
                        )}
                      </div>
                    )}

                    {/* 4-Step Relay Progress Strip */}
                    {showDetails && (() => {
                      const flowGates = ["trainer", "director", "hr", "principal"] as const;
                      const step = t.admissionGate;
                      const isRejected =
                        step === "rejected" || t.stage === "不通过" || LOSS_STAGES.some((stage) => stage === t.stage);
                      const isRetrain = t.stage === "二培待分班";
                      const isTransferPending = Boolean(t.pendingTransferProject);
                      const relayDone =
                        !isRejected &&
                        !isRetrain &&
                        (["待入职", "岗前培训中", "项目试用期", "独立阶段"].includes(t.stage) ||
                          step === "approved");

                      if (t.stage === OFFER_WITHDRAWN) {
                        return <p className="text-xs text-secondary">录用已通过，候选人随后放弃入职。原审批保留。</p>;
                      }
                      if (isRejected) {
                        return (
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold flex-wrap">
                            <span className="surface-danger-soft inline-flex items-center gap-1 rounded-full border px-2.5 py-1">
                              <XCircle className="w-3 h-3 shrink-0" />
                              本轮暂不录用（流程已结束）
                            </span>
                          </div>
                        );
                      }

                      if (isRetrain) {
                        return (
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold flex-wrap">
                            <span className="surface-warm-soft inline-flex items-center gap-1 rounded-full border px-2.5 py-1">
                              已退回二培待分班池（待重新参训后再进入终试定岗）
                            </span>
                          </div>
                        );
                      }

                      const cur = flowGates.indexOf(
                        (flowGates as readonly string[]).includes(step)
                          ? (step as (typeof flowGates)[number])
                          : "trainer"
                      );

                      if (isTransferPending) {
                        return (
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold flex-wrap">
                            <span className="surface-growth-soft inline-flex items-center gap-1 rounded-full border px-2.5 py-1 whitespace-nowrap">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              1. {GATE_LABEL.trainer}（已通过）
                            </span>
                            <span className="h-px w-4 shrink-0 bg-(--growth-color)" />
                            <span className="inline-flex flex-wrap items-center gap-1.5 text-brand">
                              跨项目待接收
                              <ProjectBadge project={t.project} size="xs" /> →
                              <ProjectBadge project={t.pendingTransferProject} size="xs" />
                            </span>
                            {flowGates.slice(1).map((g, offset) => (
                              <React.Fragment key={g}>
                                <span className="h-px w-4 shrink-0 bg-(--border-subtle)" />
                                <span className="surface-subtle text-muted inline-flex items-center gap-1 rounded-full border px-2.5 py-1 whitespace-nowrap">
                                  {offset + 2}. {GATE_LABEL[g]}（待流转）
                                </span>
                              </React.Fragment>
                            ))}
                          </div>
                        );
                      }

                      return (
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold flex-wrap">
                          {flowGates.map((g, idx) => {
                            const done = relayDone || idx < cur;
                            const current = !relayDone && idx === cur;
                            return (
                              <React.Fragment key={g}>
                                {idx > 0 && (
                                  <span className={`h-px w-4 shrink-0 ${done ? "bg-(--growth-color)" : "bg-(--border-subtle)"}`} />
                                )}
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 whitespace-nowrap ${
                                    done
                                      ? "surface-growth-soft"
                                      : current
                                        ? "surface-brand-soft font-extrabold"
                                        : "surface-subtle text-muted"
                                  }`}
                                >
                                  {done ? <CheckCircle2 className="w-3 h-3 shrink-0" /> : null}
                                  {idx + 1}. {GATE_LABEL[g]}
                                  {done ? "（已通过）" : current ? "（当前待办）" : "（待流转）"}
                                </span>
                              </React.Fragment>
                            );
                          })}
                        </div>
                      );
                    })()}

                    {/* Decision Packet Summary */}
                    <div className={`grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs ${showDetails ? "" : "hidden"}`}>
                      <div className="surface-subtle p-3 rounded-xl border space-y-1">
                        <div className="font-bold text-secondary flex items-center gap-1.5">
                          <ClipboardList className="w-3.5 h-3.5 text-brand" /> 职前积分与功底
                        </div>
                        <div className="text-secondary">
                          当轮积分：<strong className="text-(--page-text)">{pts}</strong> 分 · 功底测：<strong className="text-(--page-text)">{subTest ?? "-"}</strong> 分
                        </div>
                        {currentEnr?.trainerStageEval && (
                          <div className="text-secondary">培训观察：{currentEnr.trainerStageEval}</div>
                        )}
                        {t.hrVerifyNote && (
                          <div className="surface-brand-soft px-2 py-1 rounded-lg border mt-1 break-all">
                            人力核验（{t.hrVerifiedBy || "HR"}）：{t.hrVerifyNote}
                          </div>
                        )}
                      </div>

                      <div className="surface-subtle p-3 rounded-xl border space-y-1">
                        <div className="font-bold text-secondary flex items-center gap-1.5">
                          <Gavel className="w-3.5 h-3.5 text-brand" /> 历次终试评分（{t.finalExams.length} 份）
                        </div>
                        <p className="text-muted">仅内部可见，新师不可见</p>
                        {t.blindReviewLocked ? (
                          <div className="text-muted">提交本人评分后可查看其他评委的意见</div>
                        ) : t.finalExams.length === 0 ? (
                          <div className="text-muted">暂无评委打分记录</div>
                        ) : (
                          <div className="space-y-1 max-h-24 overflow-y-auto">
                            {t.finalExams.map((ex) => (
                              <div key={ex.id} className="text-secondary break-all space-y-1">
                                <strong>{ex.judgeName}</strong>（{ex.countsForAdmission ? "本期本轮" : "往期或待核对"} · 第 {ex.round} 轮 · {ex.grade} · {ex.result}）
                                <p>内容 {ex.teachingContent || "待核对"} · 形式 {ex.teachingForm || "待核对"} · 状态 {ex.teachingState || "待核对"}</p>
                                <p>优点：{ex.strengths.trim() || "未填写"}</p>
                                <p>待改进：{ex.improvements.trim() || "未填写"}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="surface-subtle p-3 rounded-xl border space-y-1">
                        <div className="font-bold text-secondary flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-brand" /> 四步审批记录（{t.admissionApprovals.length} 条）
                        </div>
                        <p className="text-muted">仅内部可见，新师不可见</p>
                        {t.admissionApprovals.length === 0 ? (
                          <div className="text-muted">尚未进入录用审批流转</div>
                        ) : (
                          <div className="space-y-1 max-h-24 overflow-y-auto">
                            {t.admissionApprovals.map((ap) => (
                              <div key={ap.id} className="flex flex-wrap items-center gap-1.5 text-secondary">
                                <span className="font-semibold text-(--page-text)">
                                  第 {ap.round} 轮 · {GATE_LABEL[ap.gate] || ap.gate}
                                </span>
                                <StatusBadge
                                  label={ap.decision}
                                  tone={DECISION_TONE[ap.decision] || "neutral"}
                                  className="!px-1.5 !py-0.5 !text-[10px]"
                                />
                                <span>{ap.actorName}：{ap.comment}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      )}

      {!loading && !loadError && canBatchApproveTab && filteredList.length > 0 && (
        <BentoCard
          padding="sm"
          className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 text-xs shadow-lg"
        >
          <div className="flex flex-wrap items-center gap-3">
            <TactileCheckbox
              disabled={submitting || !passable.length}
              checked={passable.length > 0 && selected.length === passable.length}
              onChange={(checked) =>
                setSelectedIds(checked ? passable.map((c) => c.id) : [])
              }
              label={<>全选当前筛选可批量通过的候选人（已选 {selected.length} 人）</>}
            />
            <button
              type="button"
              disabled={submitting || !pagedPassable.length}
              onClick={() => setSelectedIds(pagedPassable.map((c) => c.id))}
              className="btn-secondary px-2.5 py-1 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
            >
              只选本页（{pagedPassable.length} 人）
            </button>
            <span className="text-muted">
              只有本期本轮评分完整的候选人可批量通过。{activeTab === "hr" ? "待补资料者请单独处理。" :
                activeTab === "principal" ? "人力核验仍有疑问的候选人须单独裁定。" : "二培或不通过请逐人填写理由。"}
            </span>
          </div>
          <button
            type="button"
            disabled={!selected.length || submitting}
            onClick={() => setBatchConfirm(true)}
            className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {activeTab === "hr" ? "批量核验通过并提交校长" : `批量通过 (${selected.length})`}
          </button>
          <div className="w-full space-y-1 border-t border-(--border-subtle) pt-2">
            <label htmlFor="batch-comment" className="block font-semibold text-secondary">
              批量备注（可选，留空沿用系统默认说明）
            </label>
            <input
              id="batch-comment"
              value={batchComment}
              onChange={(e) => setBatchComment(e.target.value)}
              placeholder="写下本次批量审批的统一说明，方便后续同事核对..."
              className="input-refined w-full px-3 py-2 text-xs"
            />
          </div>
        </BentoCard>
      )}

      {!loading && !loadError && filteredList.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
          <span>
            共匹配 {filteredList.length} 位 · 每页 {PAGE_SIZE} 条 · 第 {safePage} / {totalPages} 页
            {selected.length > 0 ? ` · 已勾选 ${selected.length} 位（翻页保留）` : ""}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(safePage - 1)}
              className="btn-secondary px-3 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
            >
              上一页
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
              className="btn-secondary px-3 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
            >
              下一页
            </button>
          </div>
        </div>
      )}

      <ModalPortal open={batchConfirm} onClose={() => setBatchConfirm(false)}>
        <div className="space-y-4">
          <h2 className="text-lg font-bold">确认批量通过 {selected.length} 人？</h2>
          <p className="text-sm text-secondary">
            {activeTab === "principal" ? "校长终审通过后将转为待入职。" :
              activeTab === "hr" ? "核验后将提交校长终审。" : "通过后将进入人力核验。"}
            按名单逐人处理，中途遇到问题会暂停，已办结果会保留。
          </p>
          <ol className="max-h-48 overflow-y-auto text-sm">
            {selected.map(t => <li key={t.id}>{t.name} · {t.candidateCode}</li>)}
          </ol>
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => setBatchConfirm(false)} className="btn-secondary px-4 py-2">取消</button>
            <button type="button" disabled={!selected.length || submitting} onClick={() => handleBatchPass(batchComment)}
              className="btn-primary-glow px-4 py-2">确认批量通过</button>
          </div>
        </div>
      </ModalPortal>

      {/* Single candidate decision */}
      <ModalPortal open={Boolean(modalTarget)} onClose={() => setModalTarget(null)}>
        {modalTarget && (
          <form onSubmit={handleSubmitSingleDecision} className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-(--page-text)">
                  {GATE_LABEL[modalTarget.gate]} · {modalTarget.teacher.name}
                </h2>
                <p className="text-xs text-secondary mt-0.5">
                  {modalTarget.teacher.project} · 第 {modalTarget.teacher.trainingRound} 轮
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="text-muted hover:text-(--page-text) cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {err && (
              <div role="alert" className="surface-danger-soft p-2.5 rounded-xl border text-xs font-semibold">
                {err}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-secondary mb-1">处理结论 *</label>
                <select
                  value={decision}
                  onChange={(e) =>
                    setDecision(
                      e.target.value as "通过" | "二培" | "不通过" | "退回补资料" | "核验备注"
                    )
                  }
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  {modalTarget.gate === "hr" ? (
                    <>
                      {can("submit_admission_hr") && (
                        <option value="通过" disabled={!modalTarget.teacher.hasCurrentScore}>
                          {modalTarget.teacher.pendingSupplement ? "处理补件，提交校长终审" : "核验通过，提交校长终审"}
                        </option>
                      )}
                      {can("manage_teachers") && <option value="核验备注">仅登记核验备注</option>}
                      {can("manage_teachers") && <option value="退回补资料">退回补充资料</option>}
                    </>
                  ) : (
                    <>
                      <option value="通过" disabled={!modalTarget.teacher.hasCurrentScore}>
                        {modalTarget.gate === "principal"
                          ? "通过（完成录用，转入待入职）"
                          : "通过（进入下一位审批人）"}
                      </option>
                      <option
                        value="二培"
                        disabled={modalTarget.teacher.trainingRound > data.maxRetrainRounds}
                      >
                        二培（回到职前二培待分班池，可重新参训）
                      </option>
                      <option value="不通过">不通过（结束本轮录用流程）</option>
                    </>
                  )}
                </select>
              </div>

              {modalTarget.gate === "trainer" && decision === "通过" && (
                <div>
                  <label className="block font-bold text-secondary mb-1">终试定岗</label>
                  <select
                    value={finalClassRole}
                    onChange={(e) => setFinalClassRole(e.target.value)}
                    className="input-refined w-full px-3 py-2 font-semibold"
                  >
                    <option value="主班">主班</option>
                    <option value="配班">配班</option>
                  </select>
                </div>
              )}
            </div>

            {modalTarget.gate === "hr" && modalTarget.teacher.pendingSupplement && (
              <fieldset className="space-y-2 surface-warm-soft border rounded-xl p-3 text-sm">
                <legend className="font-bold">本轮待补资料</legend>
                <p className="break-all">{modalTarget.teacher.pendingSupplement}</p>
                {decision === "通过" ? (
                  <>
                    <p>请选择核验结果，并在下方填写本次核验说明。仅内部可见，新师不可见。</p>
                    {["已补齐", "仍有疑问"].map(value => (
                      <label key={value} className="flex items-center gap-2 py-1">
                        <input type="radio" required name="supplementResolution" value={value}
                          checked={resolution === value} onChange={() => setResolution(value)} />
                        {value === "已补齐" ? "已补齐，提交终审" : "仍有疑问，交校长裁定"}
                      </label>
                    ))}
                  </>
                ) : decision === "核验备注" && <p>仅登记情况不会结束补件。</p>}
              </fieldset>
            )}

            {modalTarget.gate === "principal" && modalTarget.teacher.hrDispute && (
              <div className="surface-warm-soft rounded-xl border p-3 space-y-1 text-sm">
                <h3 className="font-bold">人力核验仍有疑问，由校长单独裁定</h3>
                <p className="whitespace-pre-wrap break-words">{modalTarget.teacher.hrDispute}</p>
                <p className="text-xs text-secondary">请查看说明后选择结论并填写理由。仅内部可见，新师不可见。</p>
              </div>
            )}

            {/* Decision Preview */}
            <div className="surface-brand-soft rounded-xl border p-2.5 text-xs font-semibold flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {decision === "通过"
                  ? modalTarget.gate === "principal"
                    ? "终审通过：候选人正式完成录用，转入「待入职」阶段"
                    : modalTarget.gate === "hr"
                      ? modalTarget.teacher.pendingSupplement ? "提交补件说明，由校长最终裁定" : "核验通过：提交校长进行最终审批"
                      : modalTarget.gate === "director"
                        ? "部门总监审批通过：进入人力入职资料核验"
                        : transferProject
                          ? `定档通过并建议转岗：先送往「${transferProject}」项目主管确认接收`
                          : "培训师定档通过：进入部门总监审批"
                  : decision === "二培"
                    ? "二培：回到职前二培待分班池，可重新参训"
                    : decision === "不通过"
                      ? "不通过：结束本轮录用流程"
                      : decision === "退回补资料"
                        ? "退回补资料：记录需补充资料说明，候选人仍留在人力核验列表待跟进"
                        : "核验备注：仅记录本次核验情况，不推进审批"}
              </span>
            </div>

            {modalTarget.gate === "trainer" && decision === "通过" && (
              <div className="text-xs">
                <label className="block font-bold text-secondary mb-1">
                  跨项目转岗建议（偶发：仅需转项目时选择，须目标项目主管确认接收）
                </label>
                <select
                  value={transferProject}
                  onChange={(e) => setTransferProject(e.target.value)}
                  className="input-refined w-full px-3 py-2"
                >
                  <option value="">不转岗（保持原项目 {modalTarget.teacher.project}）</option>
                  {projects
                    .filter((p) => p !== modalTarget.teacher.project)
                    .map((p) => (
                      <option key={p} value={p}>
                        建议转至：{p}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="text-xs">
              <label className="block font-bold text-secondary mb-1">
                {modalTarget.gate === "hr"
                  ? "核验/补资料说明 *"
                  : modalTarget.gate === "principal" && modalTarget.teacher.hrDispute
                    ? "裁定说明（必填）*"
                  : decision === "不通过" || decision === "二培" || modalTarget.gate === "trainer"
                    ? "综合评价 / 原因说明（必填）*"
                    : "审批意见（选填）"}
              </label>
              <textarea
                rows={3}
                required={
                  modalTarget.gate === "trainer" ||
                  modalTarget.gate === "hr" ||
                  (modalTarget.gate === "principal" && Boolean(modalTarget.teacher.hrDispute)) ||
                  decision === "不通过" ||
                  decision === "二培"
                }
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  decision === "二培"
                    ? "请填写具体薄弱点与下一轮培训重点..."
                    : decision === "不通过"
                      ? "请填写暂不录用的具体原因（将永久归档）..."
                      : modalTarget.gate === "hr" && modalTarget.teacher.pendingSupplement
                        ? "请说明已核实的材料或仍有疑问的地方"
                      : "填写课堂表现、核验细节或审批寄语..."
                }
                className="input-refined w-full px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting || (decision === "通过" && !modalTarget.teacher.hasCurrentScore)}
                className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {submitting ? "提交中..." : "确认提交"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* Cross-Project Transfer Confirmation Modal */}
      <ModalPortal open={Boolean(transferModal)} onClose={() => setTransferModal(null)}>
        {transferModal && (
          <form onSubmit={handleSubmitTransfer} className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-(--page-text)">
                  跨项目转岗确认 · {transferModal.teacher.name}
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-secondary">
                  <ProjectBadge project={transferModal.teacher.project} size="xs" /> →
                  <ProjectBadge project={transferModal.teacher.pendingTransferProject} size="xs" />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTransferModal(null)}
                className="text-muted hover:text-(--page-text) cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {err && (
              <div role="alert" className="surface-danger-soft p-2.5 rounded-xl border text-xs font-semibold">
                {err}
              </div>
            )}

            <div
              className={`rounded-xl border p-2.5 text-xs font-semibold flex items-start gap-2 ${
                transferModal.action === "accept_transfer"
                  ? "surface-growth-soft"
                  : "surface-warm-soft"
              }`}
            >
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {transferModal.action === "accept_transfer"
                  ? `确认接收至「${transferModal.teacher.pendingTransferProject}」？确认后将推送总监审批`
                  : "确认退回原培训师重新安排？"}
              </span>
            </div>

            <div className="text-xs">
              <label className="block font-bold text-secondary mb-1">补充说明（选填）</label>
              <textarea
                rows={2}
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="选填：欢迎转入，或说明暂不接收的考虑..."
                className="input-refined w-full px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTransferModal(null)}
                className="btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={transferSubmitting || (transferModal.action === "accept_transfer" && !transferModal.teacher.hasCurrentScore)}
                className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {transferSubmitting ? "提交中..." : "确认提交"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
