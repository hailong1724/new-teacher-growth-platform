"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  Gavel,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import { PROJECTS } from "@/lib/domain";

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
  id: string;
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
  finalDecisionStatus: string;
  finalDecisionBy: string;
  finalDecisionNote: string;
  cohort?: { name: string; pointsThreshold: number } | null;
  assessment?: {
    gpiRecommendation: string;
    gpiRiskLevel: string;
    gpiStressScore: number;
    gpiBaseScore: number;
  } | null;
  preService?: { totalPoints: number; subjectTestScore: number | null } | null;
  enrollments: EnrollmentItem[];
  finalExams: FinalExamItem[];
  admissionApprovals: AdmissionApprovalItem[];
}

type QueueTab =
  | "trainer"
  | "transfer"
  | "director"
  | "hr"
  | "principal"
  | "retrain"
  | "history";

const GATE_LABEL: Record<string, string> = {
  trainer: "Gate 1 培训师拍板",
  director: "Gate 2 总监审批",
  hr: "Gate 3 人力核验",
  principal: "Gate 4 校长终审",
};

const DECISION_BADGE: Record<string, string> = {
  通过: "bg-emerald-50 text-emerald-800 border-emerald-200",
  二培: "bg-amber-50 text-amber-800 border-amber-200",
  不通过: "bg-rose-50 text-rose-800 border-rose-200",
  退回补资料: "bg-orange-50 text-orange-800 border-orange-200",
  核验备注: "bg-sky-50 text-sky-800 border-sky-200",
};

export default function AdmissionsPage() {
  const { user, can, hasRole } = useAuth();
  const [data, setData] = useState<{
    trainerQueue: CandidatePacket[];
    transferConfirmQueue: CandidatePacket[];
    directorQueue: CandidatePacket[];
    hrQueue: CandidatePacket[];
    principalQueue: CandidatePacket[];
    retrainPool: CandidatePacket[];
    history: CandidatePacket[];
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
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);
  const [activeTab, setActiveTab] = useState<QueueTab>("history");
  const [tabInitialized, setTabInitialized] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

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

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch("/api/admissions").then((r) => r.json()),
      fetch("/api/config").then((r) => r.json()),
    ])
      .then(([ad, cfg]) => {
        if (!ad.error) {
          setData({
            trainerQueue: ad.trainerQueue || [],
            transferConfirmQueue: ad.transferConfirmQueue || [],
            directorQueue: ad.directorQueue || [],
            hrQueue: ad.hrQueue || [],
            principalQueue: ad.principalQueue || [],
            retrainPool: ad.retrainPool || [],
            history: ad.history || [],
            showSensitive: Boolean(ad.showSensitive),
            maxRetrainRounds: ad.maxRetrainRounds ?? 1,
          });
        }
        if (Array.isArray(cfg.projects) && cfg.projects.length > 0) {
          setProjects(cfg.projects);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!user || tabInitialized) return;
    setTabInitialized(true);
    const queue = new URLSearchParams(window.location.search).get("queue");
    if (queue === "transfer" && can("approve_probation")) setActiveTab("transfer");
    else if (queue === "director" && can("approve_admission_director")) setActiveTab("director");
    else if (queue === "principal" && can("approve_admission_principal")) setActiveTab("principal");
    else if (hasRole("principal")) setActiveTab("principal");
    else if (hasRole("director")) setActiveTab("director");
    else if (hasRole("hr_lead", "hr_specialist")) setActiveTab("hr");
    else if (hasRole("trainer")) setActiveTab("trainer");
    else if (hasRole("project_supervisor", "project_manager")) setActiveTab("transfer");
    else if (hasRole("training_lead", "training_specialist")) setActiveTab("retrain");
    else setActiveTab("history");
  }, [user, hasRole, can, tabInitialized]);

  useEffect(() => {
    if (loading || activeTab !== "transfer") return;
    const id = new URLSearchParams(window.location.search).get("candidate");
    if (id) document.getElementById(`candidate-${id}`)?.focus();
  }, [loading, activeTab]);

  const currentList = useMemo(() => {
    switch (activeTab) {
      case "trainer":
        return data.trainerQueue;
      case "transfer":
        return data.transferConfirmQueue;
      case "director":
        return data.directorQueue;
      case "hr":
        return data.hrQueue;
      case "principal":
        return data.principalQueue;
      case "retrain":
        return data.retrainPool;
      default:
        return data.history;
    }
  }, [activeTab, data]);

  const canActOnCurrentGate = (tab: QueueTab): boolean => {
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
    setComment(gate === "hr" && presetDecision === "通过" ? teacher.hrVerifyNote || "" : "");
    setFinalClassRole(teacher.classRole || "主班");
    setTransferProject("");
    setErr("");
  };

  const handleSubmitSingleDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTarget) return;
    setSubmitting(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: modalTarget.teacher.id,
          trainingRound: modalTarget.teacher.trainingRound,
          cohortId: modalTarget.teacher.cohortId,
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
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchPass = async () => {
    if (selectedIds.length === 0) return;
    if (activeTab !== "director" && activeTab !== "hr" && activeTab !== "principal") return;
    setSubmitting(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherIds: selectedIds,
          gate: activeTab,
          decision: "通过",
          comment:
            activeTab === "hr"
              ? "批量核验基础材料与意向校区无异常，提交校长终审"
              : `${GATE_LABEL[activeTab]} 批量通过`,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        setErr(out.error || "批量审批失败");
        return;
      }
      setMsg(`已完成 ${out.processed || selectedIds.length} 位候选人的批量通过审批`);
      setSelectedIds([]);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferDecision = async (
    teacherId: string,
    action: "accept_transfer" | "reject_transfer"
  ) => {
    setErr("");
    setMsg("");
    const res = await fetch("/api/final-exam", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId,
        action,
        note: action === "accept_transfer" ? "目标项目主管确认接收转入" : "目标项目暂不接收，退回原培训师",
      }),
    });
    const out = await res.json();
    if (!res.ok) {
      setErr(out.error || "跨项目确认操作失败");
      return;
    }
    setMsg(action === "accept_transfer" ? "已确认接收转入并推送总监审批" : "已退回原培训师重新裁定");
    load();
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const tabs: Array<{ key: QueueTab; label: string; count: number; accent: string }> = [
    { key: "trainer", label: "Gate 1 培训师拍板", count: data.trainerQueue.length, accent: "bg-indigo-100 text-indigo-800" },
    { key: "transfer", label: "跨项目待接收", count: data.transferConfirmQueue.length, accent: "bg-amber-100 text-amber-800" },
    { key: "director", label: "Gate 2 总监审批", count: data.directorQueue.length, accent: "bg-violet-100 text-violet-800" },
    { key: "hr", label: "Gate 3 人力核验", count: data.hrQueue.length, accent: "bg-teal-100 text-teal-800" },
    { key: "principal", label: "Gate 4 校长终审", count: data.principalQueue.length, accent: "bg-fuchsia-100 text-fuchsia-800" },
    { key: "retrain", label: "二培待分班池", count: data.retrainPool.length, accent: "bg-orange-100 text-orange-800" },
    { key: "history", label: "审批留痕", count: data.history.length, accent: "bg-slate-100 text-slate-700" },
  ];

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-600" />
            四级录用审批工作台
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            终试拍板（培训师）→ 总监把关（裴维森）→ 人力核验（王欣蕊/韩芷晴）→ 校长终审（毛成轶）；培训师/总监/校长均具「一票否决（不通过 / 二培）」权限（当前二培上限 {data.maxRetrainRounds} 次）。
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCcw className="w-3.5 h-3.5" /> 刷新队列
        </button>
      </div>

      {/* Pipeline Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setActiveTab(t.key);
                setSelectedIds([]);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all inline-flex items-center gap-2 cursor-pointer ${
                active
                  ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                  active ? "bg-white/20 text-white" : t.accent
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

      {/* Batch Toolbar */}
      {canBatchApproveTab && currentList.length > 0 && (
        <div className="card-surface p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={currentList.length > 0 && selectedIds.length === currentList.length}
                onChange={(e) =>
                  setSelectedIds(e.target.checked ? currentList.map((c) => c.id) : [])
                }
              />
              全选本队列（已选 {selectedIds.length} 人）
            </label>
            <span className="text-slate-400">
              说明：批量操作仅支持「通过」；「二培 / 不通过 / 退回补资料」请逐人填写理由
            </span>
          </div>
          <button
            type="button"
            disabled={selectedIds.length === 0 || submitting}
            onClick={handleBatchPass}
            className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {activeTab === "hr" ? "批量核验通过并提交校长" : `批量通过 (${selectedIds.length})`}
          </button>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">加载审批队列中...</div>
      ) : currentList.length === 0 ? (
        <div className="card-surface p-10 text-center text-xs text-slate-400">
          当前队列下暂无待处理候选人
        </div>
      ) : (
        <div className="space-y-4">
          {currentList.map((t) => {
            const latestRound = t.trainingRound || 1;
            const currentEnr = t.enrollments.find(e => e.round === latestRound && e.cohortId === t.cohortId);
            const score = currentEnr ?? (latestRound === 1 && !t.enrollments.length ? t.preService : null);
            const pts = score?.totalPoints ?? "—";
            const subTest = score?.subjectTestScore;

            return (
              <div key={t.id} id={`candidate-${t.id}`} tabIndex={-1} className="card-surface scroll-mt-24 p-5 space-y-4 focus:ring-2 focus:ring-indigo-500">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {canBatchApproveTab && (
                      <input
                        type="checkbox"
                        className="mt-1.5"
                        checked={selectedIds.includes(t.id)}
                        onChange={() => toggleSelect(t.id)}
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/teachers/${t.id}?tab=preservice`}
                          className="text-base font-extrabold text-slate-900 hover:text-indigo-700"
                        >
                          {t.name}
                        </Link>
                        <span className="text-[11px] font-mono text-slate-400">{t.candidateCode}</span>
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-[11px] font-bold">
                          {t.project} · {t.classRole}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          第 {latestRound} 轮 · {t.stage}
                        </span>
                        {t.targetCampus && (
                          <span className="text-[11px] text-slate-500">意向：{t.targetCampus}</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {t.university} · {t.education} · {t.major} · 教资：{t.certStatus}
                        {t.cohort?.name ? ` · 期次：${t.cohort.name}` : ""}
                      </div>
                      {data.showSensitive && t.assessment && (
                        <div className="mt-1.5 inline-flex items-center gap-2 px-2.5 py-0.5 rounded-lg bg-rose-50/70 border border-rose-200/70 text-[11px] text-rose-900 font-semibold">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                          GPI {t.assessment.gpiRecommendation} · 风险 {t.assessment.gpiRiskLevel} · 抗压 {t.assessment.gpiStressScore}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/teachers/${t.id}?tab=preservice`}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" /> 完整档案
                    </Link>

                    {activeTab === "trainer" && can("decide_final_exam") && (
                      <>
                        <button
                          type="button"
                          onClick={() => openDecisionModal(t, "trainer", "通过")}
                          className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          拍板通过 / 转岗
                        </button>
                        <button
                          type="button"
                          onClick={() => openDecisionModal(t, "trainer", "二培")}
                          className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold cursor-pointer"
                        >
                          二培
                        </button>
                        <button
                          type="button"
                          onClick={() => openDecisionModal(t, "trainer", "不通过")}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer"
                        >
                          不通过
                        </button>
                      </>
                    )}

                    {activeTab === "transfer" && can("approve_probation") && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleTransferDecision(t.id, "accept_transfer")}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" /> 确认接收至「{t.pendingTransferProject}」
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTransferDecision(t.id, "reject_transfer")}
                          className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer"
                        >
                          不接收并退回
                        </button>
                      </>
                    )}

                    {(activeTab === "director" || activeTab === "principal") &&
                      canActOnCurrentGate(activeTab) && (
                        <>
                          <button
                            type="button"
                            onClick={() => openDecisionModal(t, activeTab, "通过")}
                            className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            通过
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
                            className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold cursor-pointer disabled:opacity-40"
                          >
                            二培
                          </button>
                          <button
                            type="button"
                            onClick={() => openDecisionModal(t, activeTab, "不通过")}
                            className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer"
                          >
                            一票否决
                          </button>
                        </>
                      )}

                    {activeTab === "hr" && (
                      <>
                        {can("manage_teachers") && (
                          <>
                            <button
                              type="button"
                              onClick={() => openDecisionModal(t, "hr", "核验备注")}
                              className="px-3 py-1.5 rounded-xl border border-sky-200 bg-sky-50 text-sky-900 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" /> 登记核验备注
                            </button>
                            <button
                              type="button"
                              onClick={() => openDecisionModal(t, "hr", "退回补资料")}
                              className="px-3 py-1.5 rounded-xl border border-orange-200 bg-orange-50 text-orange-900 text-xs font-semibold cursor-pointer"
                            >
                              标记补资料
                            </button>
                          </>
                        )}
                        {can("submit_admission_hr") && (
                          <button
                            type="button"
                            onClick={() => openDecisionModal(t, "hr", "通过")}
                            className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <UserCheck className="w-3.5 h-3.5" /> 核验通过并提交校长
                          </button>
                        )}
                      </>
                    )}

                    {activeTab === "retrain" && (
                      <Link
                        href="/preservice"
                        className="px-3.5 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold"
                      >
                        前往职前训练营分班 →
                      </Link>
                    )}
                  </div>
                </div>

                {/* Decision Packet Summary */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="font-bold text-slate-700 flex items-center gap-1.5">
                      <ClipboardList className="w-3.5 h-3.5 text-indigo-600" /> 职前积分与功底
                    </div>
                    <div className="text-slate-600">
                      当轮积分：<strong>{pts}</strong> 分 · 功底测：<strong>{subTest ?? "-"}</strong> 分
                    </div>
                    {currentEnr?.trainerStageEval && (
                      <div className="text-slate-500">培训观察：{currentEnr.trainerStageEval}</div>
                    )}
                    {t.hrVerifyNote && (
                      <div className="text-teal-800 bg-teal-50 px-2 py-1 rounded mt-1">
                        人力核验（{t.hrVerifiedBy || "HR"}）：{t.hrVerifyNote}
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="font-bold text-slate-700 flex items-center gap-1.5">
                      <Gavel className="w-3.5 h-3.5 text-indigo-600" /> 终试评委打分（{t.finalExams.length} 份）
                    </div>
                    {t.finalExams.length === 0 ? (
                      <div className="text-slate-400">暂无评委打分记录</div>
                    ) : (
                      <div className="space-y-1 max-h-24 overflow-y-auto">
                        {t.finalExams.map((ex) => (
                          <div key={ex.id} className="text-slate-600">
                            <strong>{ex.judgeName}</strong>（R{ex.round} · {ex.grade} · {ex.result}）：
                            {ex.strengths || ex.improvements || `${ex.teachingContent}/${ex.teachingForm}/${ex.teachingState}`}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="font-bold text-slate-700 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-indigo-600" /> 四级审批留痕（{t.admissionApprovals.length} 条）
                    </div>
                    {t.admissionApprovals.length === 0 ? (
                      <div className="text-slate-400">尚未进入录用审批流转</div>
                    ) : (
                      <div className="space-y-1 max-h-24 overflow-y-auto">
                        {t.admissionApprovals.map((ap) => (
                          <div key={ap.id} className="flex flex-wrap items-center gap-1.5 text-slate-600">
                            <span className="font-semibold text-slate-800">
                              {GATE_LABEL[ap.gate] || ap.gate}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                DECISION_BADGE[ap.decision] || "bg-white border-slate-200"
                              }`}
                            >
                              {ap.decision}
                            </span>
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
        </div>
      )}

      {/* Single Candidate Gate Action Modal */}
      <ModalPortal open={Boolean(modalTarget)} onClose={() => setModalTarget(null)}>
        {modalTarget && (
          <form onSubmit={handleSubmitSingleDecision} className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {GATE_LABEL[modalTarget.gate]} · {modalTarget.teacher.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {modalTarget.teacher.project} · 第 {modalTarget.teacher.trainingRound} 轮
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {err && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {err}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">处理结论 *</label>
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
                        <option value="通过">核验通过，提交校长终审</option>
                      )}
                      <option value="核验备注">仅登记核验备注</option>
                      <option value="退回补资料">退回补充资料</option>
                    </>
                  ) : (
                    <>
                      <option value="通过">通过（进入下一关口）</option>
                      <option
                        value="二培"
                        disabled={modalTarget.teacher.trainingRound > data.maxRetrainRounds}
                      >
                        二培（退回二培待分班池）
                      </option>
                      <option value="不通过">不通过（一票否决淘汰）</option>
                    </>
                  )}
                </select>
              </div>

              {modalTarget.gate === "trainer" && decision === "通过" && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">终试定岗</label>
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

            {modalTarget.gate === "trainer" && decision === "通过" && (
              <div className="text-xs">
                <label className="block font-bold text-slate-700 mb-1">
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
              <label className="block font-bold text-slate-700 mb-1">
                {modalTarget.gate === "hr"
                  ? "核验/补资料说明 *"
                  : decision === "不通过" || decision === "二培" || modalTarget.gate === "trainer"
                    ? "综合评价 / 原因说明（必填）*"
                    : "审批意见（选填）"}
              </label>
              <textarea
                rows={3}
                required={
                  modalTarget.gate === "trainer" ||
                  modalTarget.gate === "hr" ||
                  decision === "不通过" ||
                  decision === "二培"
                }
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  decision === "二培"
                    ? "请填写具体薄弱点与下一轮培训重点..."
                    : decision === "不通过"
                      ? "请填写一票否决的具体原因（将永久归档）..."
                      : "填写课堂表现、核验细节或审批寄语..."
                }
                className="input-refined w-full px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {submitting ? "提交中..." : "确认提交"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
