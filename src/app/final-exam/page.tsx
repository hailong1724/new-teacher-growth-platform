"use client";

import React, { useEffect, useState } from "react";
import { CohortBadge, GroupHeader, ProjectBadge, ScopeFilterBar, useScopedFilters } from "@/components/ui/ScopeBadges";
import { groupByProject } from "@/lib/project-cohort";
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
  Trash2,
  XCircle,
} from "lucide-react";
import { DRAW_GROUPS, PROJECTS, RubricLevel, evaluateFinalExamRule } from "@/lib/domain";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import { BentoCard } from "@/components/ui/Primitives";

interface CohortItem {
  id: string;
  name: string;
  mode: string;
  status: string;
  drawLocked: boolean;
  drawLockedAt: string | null;
  pointsThreshold?: number;
  template?: { passMode?: string; pointsThreshold?: number } | null;
}

interface ExamTeacher {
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
  examEntry: { eligible: boolean; points: number };
  finalDecisionStatus: string;
  finalDecisionBy: string;
  pendingTransferProject?: string | null;
  transferRequestedBy?: string | null;
  transferRequestNote?: string | null;
  blindReviewLocked?: boolean;
  priorBackground?: string;
  commStyleSummary?: string;
  assessment?: { gpiRiskLevel: string; gpiStressScore: number } | null;
  preService?: { totalPoints: number } | null;
  finalExams: Array<{
    round: number;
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
  const [adjustTarget, setAdjustTarget] = useState<ExamTeacher | null>(null);
  const [adjustOrder, setAdjustOrder] = useState(1);
  const [adjustGroup, setAdjustGroup] = useState("双语故事");
  const [adjustReason, setAdjustReason] = useState("");
  const [showResetDraw, setShowResetDraw] = useState(false);
  const [resetReason, setResetReason] = useState("");
  const [form, setForm] = useState({
    examRole: "主班",
    teachingContent: "合格" as RubricLevel,
    teachingForm: "合格" as RubricLevel,
    teachingState: "合格" as RubricLevel,
    grade: "B+",
    result: "通过",
    transferProject: "宝贝素养",
    overrideReason: "",
    strengths: "",
    improvements: "",
  });
  const [decisionForm, setDecisionForm] = useState({
    decision: "通过",
    finalProject: "",
    finalClassRole: "主班",
    note: "",
  });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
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
    }).catch(() => { if (!cancelled) setError("职前批次加载失败，请刷新重试"); });
    return () => { cancelled = true; };
  }, [revision, user?.id]);

  const currentCohort = cohorts.find((c) => c.id === cohortId);
  const defaultId = cohorts.find((c) => c.status === "进行中")?.id || cohorts[0]?.id || "";
  useEffect(() => {
    if (user?.id && !currentCohort && defaultId) setCohortId(defaultId);
  }, [user?.id, currentCohort, defaultId, setCohortId]);

  useEffect(() => {
    if (!currentCohort) return;
    let cancelled = false;
    fetch(`/api/teachers?cohortId=${encodeURIComponent(currentCohort.id)}`).then((r) => r.json()).then((tRes) => {
      if (cancelled) return;
      const allTeachers = ((tRes.teachers || []) as ExamTeacher[])
        .filter(t => t.cohortId === currentCohort.id)
        .map(t => ({...t, finalExams:t.finalExams.filter(ex => ex.round === t.trainingRound)}));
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
  const matchesProject = (t: ExamTeacher) => projectFilter === "全部" || t.project === projectFilter;
  const matchesTransferProject = (t: ExamTeacher) =>
    projectFilter === "全部" ||
    t.project === projectFilter ||
    t.pendingTransferProject === projectFilter;
  const transferQueue = transfers.filter((t) => t.cohortId === currentCohort?.id && matchesTransferProject(t));
  const projectCounts = Object.fromEntries(projects.map((p) => [p, 0]));
  for (const t of teachers) projectCounts[t.project] = (projectCounts[t.project] ?? 0) + 1;
  const visibleTeachers = teachers.filter((t) => matchesProject(t) &&
    (groupFilter === "全部组别" || (t.drawGroup || "默认组") === groupFilter));
  const groupedSections = groupBy === "project"
    ? groupByProject(visibleTeachers, (t) => t.project, projects)
    : [{ key: "all", label: "", items: visibleTeachers }];
  const queue = groupedSections.flatMap((section) => section.items);
  const selectedTeacher = queue.find((t) => t.id === preferredId) ?? queue[0];
  const selectedId = selectedTeacher?.id ?? "";
  const candidateTags = (t: ExamTeacher) => (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1">
      <ProjectBadge project={t.project} size="xs" />
      <CohortBadge kind="preservice" name={currentCohort?.name} mode={currentCohort?.mode} size="xs"
        className="max-w-full !whitespace-normal break-all" />
    </span>
  );

  useEffect(() => {
    setDecisionForm({ decision: "通过", finalProject: "", finalClassRole: "主班", note: "" });
  }, [selectedId]);

  useEffect(() => {
    if (!selectedTeacher || !user) return;
    const mine = selectedTeacher.finalExams.find((ex) => ex.judgeName === user.name);
    if (mine) {
      setForm({
        examRole: mine.examRole || "主班",
        teachingContent: (mine.teachingContent as RubricLevel) || "合格",
        teachingForm: (mine.teachingForm as RubricLevel) || "合格",
        teachingState: (mine.teachingState as RubricLevel) || "合格",
        grade: mine.grade || "B+",
        result: mine.result || "通过",
        transferProject: mine.transferProject || selectedTeacher.project || "宝贝素养",
        overrideReason: mine.overrideReason || "",
        strengths: mine.strengths || "",
        improvements: mine.improvements || "",
      });
    } else {
      setForm({
        examRole: "主班",
        teachingContent: "合格",
        teachingForm: "合格",
        teachingState: "合格",
        grade: "B+",
        result: "通过",
        transferProject: selectedTeacher.project || "宝贝素养",
        overrideReason: "",
        strengths: "",
        improvements: "",
      });
    }
  }, [selectedId, selectedTeacher, user]);

  const drawGroups = Array.from(
    new Set([
      ...configDrawGroups,
      ...teachers.map((t) => t.drawGroup).filter((g): g is string => Boolean(g)),
    ])
  );
  const isSelectedFinalized = Boolean(
    selectedTeacher && !["待定", "待目标项目确认接收"].includes(selectedTeacher.finalDecisionStatus)
  );
  const myExistingExam = selectedTeacher?.finalExams.find((ex) => ex.judgeName === user?.name);
  const ruleCheck = evaluateFinalExamRule(
    form.teachingContent,
    form.teachingForm,
    form.teachingState
  );
  const needsOverride = !ruleCheck.passed && form.result !== "不通过";
  const canFinalize = can("decide_final_exam");
  const canAcceptTransfer = can("approve_probation");
  const canResetDraw = can("approve_preservice_exception");
  const canDraw = can("draw_final_exam");
  const canJudge = can("judge_final_exam");

  const handleResetDraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cohortId) return;
    setError("");
    setMessage("");
    const res = await fetch("/api/final-exam", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_draw", cohortId, reason: resetReason || "排考微调重抽" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "重置抽签失败");
      return;
    }
    setMessage("已重置本期次抽签锁定状态，可重新分组抽签");
    setShowResetDraw(false);
    setResetReason("");
    refresh();
  };

  const handleDeleteMyExam = async (examId: string) => {
    setError("");
    setMessage("");
    const res = await fetch(`/api/final-exam?id=${encodeURIComponent(examId)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "删除评分失败");
      return;
    }
    setMessage("已撤回本人未定稿终试评分");
    refresh();
  };

  const handleDrawAndLock = async () => {
    if (!cohortId) return;
    setError("");
    setMessage("");
    const res = await fetch("/api/final-exam", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cohortId,
        drawGroup: groupFilter !== "全部组别" ? groupFilter : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "抽签失败");
      return;
    }
    setMessage(`已完成${groupFilter !== "全部组别" ? `「${groupFilter}」` : "本期"} ${data.count} 人分组抽签并锁定顺位（${data.lockedAt}）`);
    refresh();
  };

  const handleAdjustOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setError("");
    const res = await fetch("/api/final-exam", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "adjust_order",
        teacherId: adjustTarget.id,
        drawOrder: adjustOrder,
        drawGroup: adjustGroup,
        reason: adjustReason,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "微调失败");
      return;
    }
    setMessage(`已微调「${adjustTarget.name}」的组别与签号`);
    setAdjustTarget(null);
    setAdjustReason("");
    refresh();
  };

  const handleTransferDecision = async (teacherId: string, action: "accept_transfer" | "reject_transfer") => {
    setError("");
    setMessage("");
    const res = await fetch("/api/final-exam", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, teacherId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "处理失败");
      return;
    }
    setMessage(action === "accept_transfer" ? "已接收跨项目转岗并纳入待入职池" : "已退回跨项目转岗申请");
    refresh();
  };

  const handleSubmitJudge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setError("");
    setMessage("");
    const res = await fetch("/api/final-exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: selectedId, trainingRound:selectedTeacher?.trainingRound, cohortId,
        drawOrder: selectedTeacher?.drawOrder ?? 1,
        ...form,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "提交失败");
      return;
    }
    setMessage(`评委 ${user?.name} 已提交 ${selectedTeacher?.name} 的独立打分`);
    setForm({ ...form, strengths: "", improvements: "", overrideReason: "" });
    refresh();
  };

  const handleFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setError("");
    setMessage("");
    const res = await fetch("/api/final-exam", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacherId: selectedId, trainingRound:selectedTeacher?.trainingRound, cohortId, ...decisionForm }),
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
    refresh();
  };

  const handleExportExamSummary = () => {
    const exportRows = teachers.map((t, idx) => ({
      抽签顺位: t.drawOrder ?? idx + 1,
      姓名: t.name,
      归属项目: t.project,
      定岗: t.classRole,
      职前积分: t.examEntry.points,
      综合评定结论: t.finalDecisionStatus,
      评定人: t.finalDecisionBy || "-",
      评委人数: t.finalExams.length,
      评委打分明细: t.finalExams
        .map(
          (ex) =>
            `[${ex.judgeName}] ${ex.teachingContent}/${ex.teachingForm}/${ex.teachingState} (${ex.grade} · ${ex.result})`
        )
        .join("；"),
      优点汇总: t.finalExams.map((ex) => ex.strengths).filter(Boolean).join("；"),
      待改进汇总: t.finalExams.map((ex) => ex.improvements).filter(Boolean).join("；"),
    }));
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "终试评委汇总表");
    XLSX.writeFile(wb, `${currentCohort?.name || "终试"}_评委打分汇总表.xlsx`);
    fetch("/api/audit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "export_final_exam",
        targetId: currentCohort?.id || "",
        targetName: currentCohort?.name || "全部期次",
        detail: `导出终试评委汇总表（${exportRows.length} 人）`,
      }),
    }).catch(() => {});
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            终试抽签与评委打分
          </h1>
          <p className="basis-full text-sm text-secondary">选择职前批次和考核组，点击候选人填写评分。按项目筛选只改变名单显示，抽签仍覆盖所选批次和考核组。</p>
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
          {can("export_reports") && (
            <button
              type="button"
              onClick={handleExportExamSummary}
              disabled={teachers.length === 0}
              className="btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> 导出本期汇总表 (.xlsx)
            </button>
          )}
          {currentCohort?.drawLocked ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="surface-subtle inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold text-secondary">
                <Lock className="w-3.5 h-3.5" />
                抽签已锁定（{currentCohort.drawLockedAt || "已完成"}）
              </div>
              {canResetDraw && (
                <button
                  type="button"
                  onClick={() => setShowResetDraw(true)}
                  className="surface-warm-soft px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> 重置抽签
                </button>
              )}
            </div>
          ) : (
            canDraw && (
              <button
                disabled={!currentCohort}
                onClick={handleDrawAndLock}
                className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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

      {/* Plain-language workflow strip */}
      <div className="surface-subtle rounded-xl border px-4 py-2.5 text-xs font-medium text-secondary leading-relaxed">
        终试流程：1. 锁定抽签出场顺序 → 2. 评委独立从内容/形式/状态三维度打分并留下鼓励与建议 → 3. 汇总评语并在「录用审批」评定。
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
                          GPI抗压 {t.assessment.gpiStressScore}分 · 风险{t.assessment.gpiRiskLevel}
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
                        onClick={() => handleTransferDecision(t.id, "accept_transfer")}
                        className="btn-primary-glow px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                      >
                        接受转入
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTransferDecision(t.id, "reject_transfer")}
                        className="surface-danger-soft px-2.5 py-1 rounded-lg border font-semibold cursor-pointer"
                      >
                        退回原项目
                      </button>
                    </div>
                  )}
                </div>

                {t.finalExams.length > 0 && (
                  <div className="surface-subtle p-2.5 rounded-lg border space-y-1 text-[11px]">
                    <div className="font-semibold text-secondary">终试评委三维评分汇总：</div>
                    {t.finalExams.map((ex) => (
                      <div key={ex.id} className="text-secondary">
                        <strong className="text-(--page-text)">{ex.judgeName}</strong>：内容 {ex.teachingContent} / 形式{" "}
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

      {/* 手机端 H5 横向抽签候选人快选栏 */}
      {visibleTeachers.length > 0 && (
        <div className="lg:hidden -mx-1 px-1 flex gap-2 overflow-x-auto pb-2 snap-x">
          {queue.map((t) => {
            const active = t.id === selectedId;
            const scoredByMe = Boolean(user && t.finalExams.some((ex) => ex.judgeName === user.name));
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
                {scoredByMe && (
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Grouped Queue */}
        <div className="card-surface min-w-0 p-5 space-y-4">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-(--border-subtle)">
            <span className="text-xs font-bold text-secondary">终试名单</span>
            <span className="text-xs font-bold text-brand">{visibleTeachers.length} 人</span>
          </div>
          {visibleTeachers.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted">当前筛选下暂无进入终试名单的候选人</div>
          ) : (
            groupedSections.map(({ key, label, items: list }) => (
              <div key={key} className="space-y-2">
                {groupBy === "project" && <GroupHeader kind="project" title={label} count={list.length} />}
                {list.map((t) => {
                  const active = t.id === selectedId;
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
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canDraw && (
                          <button
                            type="button"
                            title="微调签号/组别"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAdjustTarget(t);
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
            ))
          )}
        </div>

        {/* Right: Judge Form + Multi-Judge Summary & Final Decision */}
        <div className="lg:col-span-2 min-w-0 space-y-5">
          {canJudge && selectedTeacher && (
          <form onSubmit={handleSubmitJudge} className="card-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border-subtle) pb-3">
              <h2 className="text-base font-extrabold text-(--page-text) flex items-center gap-2">
                <Award className="w-5 h-5 text-brand" />
                评委独立打分：{selectedTeacher.name}
              </h2>
              {candidateTags(selectedTeacher)}
              <span className="text-xs text-secondary">评委建议结论仅内部可见，新师不可见</span>
              <span className="text-xs px-2.5 py-1 rounded-full surface-subtle text-secondary border border-(--border-subtle) font-semibold">
                当前评委：{user?.name}（自动绑定）
              </span>
            </div>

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
                ruleCheck.passed ? "surface-growth-soft" : "surface-danger-soft"
              }`}
            >
              {ruleCheck.passed ? (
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
                  <option value="主班">主班</option>
                  <option value="配班">配班</option>
                  <option value="转岗评估">转岗评估</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">评委建议</label>
                <select
                  value={form.result}
                  onChange={(e) => setForm({ ...form, result: e.target.value })}
                  className="input-refined w-full px-3 py-2 font-semibold"
                >
                  <option value="通过">通过</option>
                  <option value="跨项目转岗推荐">跨项目转岗推荐</option>
                  <option value="不通过">不通过</option>
                </select>
              </div>
            </div>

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
                  这段文字会在终试结束后展示在新师的「我的成长」档案中，欢迎写下具体肯定与温和建议。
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
                  ? "当前候选人已完成终审，评委打分已自动锁定"
                  : myExistingExam
                    ? "您已提交过评分，评定前可随时修改后重新提交"
                    : "每位评委独立打分，互不锚定"}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {myExistingExam && !isSelectedFinalized && (
                  <button
                    type="button"
                    onClick={() => handleDeleteMyExam(myExistingExam.id)}
                    className="px-3 py-2 rounded-xl surface-danger-soft text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 撤回本人评分
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSelectedFinalized}
                  className="btn-primary-glow w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {myExistingExam ? "更新本人评分" : "提交本人评分"}
                </button>
              </div>
            </div>
          </form>
          )}

          {/* Multi-Judge Summary + Supervisor Final Decision */}
          {selectedTeacher && (
            <div className="card-surface p-6 space-y-4">
              <h3 className="font-bold text-(--page-text) text-sm flex items-center gap-2">
                <Gavel className="w-4 h-4 text-brand" />
                已收评委评分汇总（{selectedTeacher.finalExams.length} 位）与综合评定
              </h3>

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
                          <strong>{ex.judgeName}</strong>：{ex.teachingContent} / {ex.teachingForm} / {ex.teachingState} · 等级 <strong>{ex.grade}</strong> · 建议 <strong>{ex.result}</strong>
                          {ex.overrideReason && (
                            <span className="surface-danger-soft rounded-full border px-1.5 py-0.5 text-[10px] font-bold ml-2">（特批：{ex.overrideReason}）</span>
                          )}
                        </div>
                        <div className="text-secondary">{ex.improvements || ex.strengths}</div>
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
                        <option value="通过">通过（推送总监把关审批）</option>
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
                      className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer"
                    >
                      确认结论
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

      {/* Adjust Order Modal */}
      <ModalPortal open={Boolean(adjustTarget)} onClose={() => setAdjustTarget(null)}>
        {adjustTarget && (
          <form onSubmit={handleAdjustOrder} className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text)">
              微调签号与分组：{adjustTarget.name}
            </h2>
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
                placeholder="如：候选人路途延误 / 跨组冲突微调（将记入操作审计）"
                className="input-refined w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="btn-secondary px-4 py-2 rounded-xl text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                确认调整
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* Reset Draw Modal */}
      <ModalPortal open={showResetDraw} onClose={() => setShowResetDraw(false)}>
        <form onSubmit={handleResetDraw} className="space-y-4">
          <h2 className="text-lg font-extrabold text-(--page-text)">重置本期次终试抽签锁定</h2>
          <p className="text-xs text-secondary">
            仅在尚未开始任何评委打分前可重置本期抽签结果，操作将记入系统配置审计日志。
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
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowResetDraw(false)}
              className="btn-secondary px-4 py-2 rounded-xl text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="surface-warm-soft px-5 py-2 rounded-xl border text-sm font-semibold cursor-pointer"
            >
              确认重置
            </button>
          </div>
        </form>
      </ModalPortal>
    </PageWrapper>
  );
}
