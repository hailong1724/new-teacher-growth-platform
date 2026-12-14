"use client";

import { MentorDraft } from "@/components/GrowthAssistant";
import { ObservationFields } from "@/components/ObservationFields";
import { courses, type Observation, type PracticeQueue } from "@/lib/practice";
import { GrowthPlan } from "@/components/GrowthPlan";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  HeartHandshake,
  MessageSquareReply,
  Pencil,
  PlusCircle,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import {
  MENTOR_ASSIST_OPTIONS,
  MENTOR_QUICK_IMPROVEMENTS,
  MENTOR_QUICK_STRENGTHS,
  getMentorOverdueThresholdDays,
  getTeacherRiskBadges,
} from "@/lib/domain";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import { growthStages, type GrowthSummary } from "@/lib/growth";

interface MentorTeacher {
  mentorId: string | null;
  growthSummary?: GrowthSummary;
  practiceQueue?: PracticeQueue;
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  onboardWeeks: number;
  isUngraduated: boolean;
  majorCategory: string;
  hasCivilServicePlan: boolean;
  probationReview?: { status: string; extendUntil?: string | null } | null;
  teachingMetrics: Array<{
    s1Students: number|null;
    s2Students: number|null;
    l1Students: number|null;
    trialConversionRate: number|null;
    renewalRate: number|null;
  }>;
  mentorshipLogs: Array<{
    observation?: Observation | null;
    id: string;
    logType: string;
    courseLevel: string;
    score: number | null;
    strengths: string;
    improvements: string;
    prevIssueImproved?: string;
    assistType?: string;
    autoAlertReason?: string;
    isAlert: boolean;
    alertStatus?: string;
    mentorReply?: string;
    mentorReplyAt?: string | null;
    authorName: string;
    logDate: string;
    createdAt: string;
  }>;
}

export default function MentorWorkbenchPage() {
  const { user, can } = useAuth();
  const [teachers, setTeachers] = useState<MentorTeacher[]>([]);
  const [stageGroup, setStageGroup] = useState<
    "全部" | "待入职" | "岗前培训中" | "项目试用期" | "独立阶段"
  >("全部");
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);
  const [mentorOverdueDaysLate, setMentorOverdueDaysLate] = useState(14);
  const [pointsThreshold, setPointsThreshold] = useState(50);
  const [activeId, setActiveId] = useState("");
  const [mentorTab, setMentorTab] = useState<"quick" | "plan">("quick");
  const [editVersion, setEditVersion] = useState(0);
  const [logForm, setLogForm] = useState({
    observation: null as Observation | null,
    logType: "磨课记录",
    courseLevel: "体验课",
    score: "",
    strengths: "",
    improvements: "",
    prevIssueImproved: "",
    scenarioSimulated: false,
    assistType: "",
  });
  const [replyDraftMap, setReplyDraftMap] = useState<Record<string, string>>({});
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");

  // 带教日志 24 小时内本人修订 / 删除（或 unlock_locked_records 特权留痕处理）
  const canUnlockLogs = can("unlock_locked_records");
  const isLogEditable = (l: MentorTeacher["mentorshipLogs"][number]) => {
    const within24h =
      Boolean(l.createdAt) && Date.now() - new Date(l.createdAt).getTime() <= 24 * 3600 * 1000;
    return Boolean(
      (user?.name && l.authorName === user.name && within24h) || canUnlockLogs
    );
  };
  const [editLogTarget, setEditLogTarget] = useState<{
    log: MentorTeacher["mentorshipLogs"][number];
    teacherName: string;
  } | null>(null);
  const [editLogForm, setEditLogForm] = useState({
    observation: null as Observation | null,
    courseLevel: "体验课",
    score: "",
    strengths: "",
    improvements: "",
    prevIssueImproved: "",
    assistType: "",
    logDate: "",
  });
  const [deleteLogTarget, setDeleteLogTarget] = useState<{
    log: MentorTeacher["mentorshipLogs"][number];
    teacherName: string;
  } | null>(null);

  const load = () => {
    Promise.all([
      fetch("/api/teachers").then((r) => r.json()),
      fetch("/api/config").then((r) => r.json()),
    ]).then(([tRes, cRes]) => {
      const list = ((tRes.teachers || []) as MentorTeacher[]).filter((t) =>
        growthStages.includes(t.stage) && !!user?.mentorProfileId && t.mentorId === user.mentorProfileId
      );
      setTeachers(list);
      if ((!activeId || !list.some((t) => t.id === activeId)) && list[0]) {
        setActiveId(list[0].id);
      }
      if (typeof cRes?.config?.mentorOverdueDays === "number") {
        setMentorOverdueDays(cRes.config.mentorOverdueDays);
      }
      if (typeof cRes?.config?.mentorOverdueDaysLate === "number") {
        setMentorOverdueDaysLate(cRes.config.mentorOverdueDaysLate);
      }
      if (typeof cRes?.config?.pointsThreshold === "number") {
        setPointsThreshold(cRes.config.pointsThreshold);
      }
    });
  };

  useEffect(() => {
    if (user) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const visibleTeachers =
    stageGroup === "全部" ? teachers : teachers.filter((t) => t.stage === stageGroup);
  const activeTeacher = visibleTeachers.find((t) => t.id === activeId) || visibleTeachers[0];

  useEffect(() => {
    setLogForm(prev => ({ ...prev, observation: null, strengths: "", improvements: "", prevIssueImproved: "", assistType: "", scenarioSimulated: false, score: "" }));
    setToast("");
    setErr("");
  }, [activeTeacher?.id]);

  const nowMs = Date.now();
  const probationTeachers = teachers.filter((t) => t.stage === "项目试用期");
  const overdueCount = probationTeachers.filter((t) => {
    const threshold = getMentorOverdueThresholdDays(
      t.onboardWeeks,
      mentorOverdueDays,
      mentorOverdueDaysLate
    );
    const latest = t.mentorshipLogs.find(l => l.logType !== "新师自打卡");
    if (!latest) return true;
    const diffDays = (nowMs - new Date(latest.logDate).getTime()) / (1000 * 86400);
    return diffDays > threshold;
  }).length;
  const pendingEvalCount = probationTeachers.filter(
    (t) =>
      !t.probationReview ||
      ["草稿", "已退回重评", "延期观察中"].includes(t.probationReview.status)
  ).length;
  // 待办动作 = 未交接 + 待验证目标 + 导师负责的上岗复查任务（按名下在途新师实时汇总）
  const todoActionCount = teachers.reduce(
    (sum, t) =>
      sum +
      (t.growthSummary && !t.growthSummary.received ? 1 : 0) +
      (t.growthSummary?.pending ?? 0) +
      (t.practiceQueue?.filter((item) => item.owner === "导师").length ?? 0),
    0
  );

  const appendPhrase = (field: "strengths" | "improvements", phrase: string) => {
    setLogForm((prev) => {
      const cur = prev[field].trim();
      if (cur.includes(phrase)) return prev;
      return {
        ...prev,
        [field]: cur ? `${cur}；${phrase}` : phrase,
      };
    });
  };

  const handleReplyCheckin = async (logId: string) => {
    const mentorReply = replyDraftMap[logId]?.trim();
    if (!mentorReply) return;
    setErr("");
    const res = await fetch("/api/mentorship", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reply_checkin",
        id: logId,
        mentorReply,
      }),
    });
    if (res.ok) {
      setToast("已回复新师自打卡疑问");
      setReplyDraftMap((prev) => ({ ...prev, [logId]: "" }));
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      setErr((data as { error?: string }).error || "回复打卡提问失败");
    }
  };

  const handleOpenEditLog = (
    l: MentorTeacher["mentorshipLogs"][number],
    teacherName: string
  ) => {
    setEditLogForm({
      observation: l.observation ?? null,
      courseLevel: l.courseLevel || "体验课",
      score: l.score != null ? String(l.score) : "",
      strengths: l.strengths || "",
      improvements: l.improvements || "",
      prevIssueImproved: l.prevIssueImproved || "",
      assistType: l.assistType || "",
      logDate: l.logDate || new Date().toISOString().slice(0, 10),
    });
    setEditLogTarget({ log: l, teacherName });
  };

  const handleEditLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLogTarget) return;
    const res = await fetch("/api/mentorship", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "edit_log",
        observation: editLogTarget.log.logType === "新师自打卡" ? undefined : editLogForm.observation,
        id: editLogTarget.log.id,
        courseLevel: editLogForm.courseLevel,
        score: editLogForm.score,
        strengths: editLogForm.strengths,
        improvements: editLogForm.improvements,
        prevIssueImproved: editLogForm.prevIssueImproved,
        assistType: editLogForm.assistType,
        logDate: editLogForm.logDate,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setToast(data.error || "修改带教记录失败");
      return;
    }
    setEditLogTarget(null);
    setEditVersion(v => v + 1);
    setToast(`已修订 ${editLogTarget.teacherName} 的「${editLogTarget.log.logType}」`);
    load();
  };

  const handleDeleteLog = async () => {
    if (!deleteLogTarget) return;
    const res = await fetch(`/api/mentorship?id=${encodeURIComponent(deleteLogTarget.log.id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setToast(data.error || "删除带教记录失败");
      setDeleteLogTarget(null);
      return;
    }
    setToast(`已删除 ${deleteLogTarget.teacherName} 的「${deleteLogTarget.log.logType}」`);
    setDeleteLogTarget(null);
    load();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = activeTeacher?.id;
    if (!targetId) return;
    if (!logForm.observation && !logForm.strengths.trim() && !logForm.improvements.trim()) {
      setErr("请至少填写一项观察、亮点或待改进项。");
      return;
    }
    setErr("");
    const res = await fetch("/api/mentorship", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId: targetId,
        ...logForm,
      }),
    });
    if (res.ok) {
      setToast(`已保存 ${activeTeacher?.name} 的「${logForm.logType}」`);
      setLogForm({
        ...logForm,
        score: "",
        scenarioSimulated: false,
        observation: null,
        strengths: "",
        improvements: "",
        prevIssueImproved: "",
        assistType: "",
      });
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      setErr((data as { error?: string }).error || "保存带教记录失败");
    }
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
          <HeartHandshake className="w-6 h-6 text-amber-600" />
          我的带教工作台（{teachers.length} 人）
        </h1>
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/70 text-xs">
          {[
            { k: "全部", label: `全部 (${teachers.length})` },
            {
              k: "待入职",
              label: `待入职提前准备 (${teachers.filter((t) => t.stage === "待入职").length})`,
            },
            {
              k: "岗前培训中",
              label: `岗前培训中 (${teachers.filter((t) => t.stage === "岗前培训中").length})`,
            },
            {
              k: "项目试用期",
              label: `试用期在带 (${probationTeachers.length})`,
            },
            {
              k: "独立阶段",
              label: `已转正归档 (${teachers.filter((t) => t.stage === "独立阶段").length})`,
            },
          ].map((g) => (
            <button
              key={g.k}
              type="button"
              onClick={() => setStageGroup(g.k as typeof stageGroup)}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                stageGroup === g.k
                  ? "bg-white text-indigo-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* 导师专属 4 KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-slate-500">名下试用期在带</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{probationTeachers.length} 人</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-slate-500">
            超期未交记录（两段式：{mentorOverdueDays}/{mentorOverdueDaysLate}天）
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{overdueCount} 人</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-slate-500">待我提交/重评转正</div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">{pendingEvalCount} 人</div>
        </div>
        <div className="card-surface p-4">
          <div className="text-xs font-semibold text-slate-500">待办动作（交接/验证/复查）</div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-1">{todoActionCount} 项</div>
        </div>
      </div>

      {visibleTeachers.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          当前分组下暂无带教新师
        </div>
      ) : (
        <>
          {/* 手机端 H5 快速横向切人条 */}
          <div className="md:hidden -mx-1 px-1 flex gap-2 overflow-x-auto pb-2 snap-x">
            {visibleTeachers.map((t) => {
              const selected = t.id === activeTeacher?.id;
              return (
                <button
                  key={`m-${t.id}`}
                  type="button"
                  onClick={() => setActiveId(t.id)}
                  className={`snap-start shrink-0 px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer ${
                    selected
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-white text-slate-700 border-slate-200"
                  }`}
                >
                  <span>{t.name}</span>
                  <span className={`text-[10px] ${selected ? "text-indigo-100" : "text-slate-400"}`}>
                    {t.practiceQueue?.some(item => item.owner === "导师") ? "待复查" : t.growthSummary?.pending ? `待验证 ${t.growthSummary.pending}` :
                      t.growthSummary?.due ? `到期 ${t.growthSummary.due}` :
                      t.growthSummary && !t.growthSummary.received ? "待交接" : `第${t.onboardWeeks}周`}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="hidden md:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleTeachers.map((t) => {
              const m = t.teachingMetrics[0];
              const badges = getTeacherRiskBadges(
                t,
                user?.roles,
                can("view_sensitive_gpi"),
                pointsThreshold
              );
              const selected = t.id === activeTeacher?.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setActiveId(t.id)}
                  className={`card-surface p-4 cursor-pointer transition-all ${
                    selected ? "ring-2 ring-indigo-600 border-indigo-400" : "hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white font-bold flex items-center justify-center shrink-0">
                        {t.name.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-sm truncate">{t.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {t.project} · {t.stage} · 第{t.onboardWeeks}周
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {can("submit_probation") &&
                        t.stage === "项目试用期" &&
                        (!t.probationReview ||
                          ["草稿", "已退回重评", "延期观察中"].includes(
                            t.probationReview.status
                          )) && (
                        <Link
                          href={`/teachers/${t.id}?tab=probation`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-[11px] px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold whitespace-nowrap"
                        >
                          {t.probationReview?.status === "已退回重评" ? "退回待改" : "去填转正评估"}
                        </Link>
                      )}
                      <Link
                        href={`/teachers/${t.id}?tab=mentor`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 hover:bg-indigo-600 text-slate-700 hover:text-white font-semibold whitespace-nowrap"
                      >
                        详情
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 mt-3 text-center text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-50">
                      <div className="text-slate-400">学员量</div>
                      <div className="font-bold text-slate-800">
                        {m && m.s1Students!=null && m.s2Students!=null && m.l1Students!=null ? (m.s1Students+m.s2Students+m.l1Students)+"人":"—"}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-indigo-50/70">
                      <div className="text-indigo-600">体验转化</div>
                      <div className="font-bold text-indigo-900">
                        {m?.trialConversionRate!=null ? `${m.trialConversionRate}%` : "-"}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-50/70">
                      <div className="text-emerald-600">续班率</div>
                      <div className="font-bold text-emerald-900">
                        {m?.renewalRate!=null ? `${m.renewalRate}%` : "-"}
                      </div>
                    </div>
                  </div>

                  {t.growthSummary && <p className="mt-3 text-xs font-semibold text-indigo-700">
                    {t.growthSummary.received ? "已交接" : "待交接"} · {t.growthSummary.open} 项进行中
                    {t.growthSummary.pending > 0 && ` · ${t.growthSummary.pending} 项待验证`}
                    {t.growthSummary.due > 0 && ` · ${t.growthSummary.due} 项到期`}
                  </p>}
                  {t.practiceQueue?.filter(item => item.owner === "导师").map(item =>
                    <p key={item.course} className="mt-2 text-xs font-semibold text-amber-800">
                      {item.course} · {item.label} · {item.dueDate} 复查
                    </p>)}
                  {badges.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2.5">
                      {badges.map((b, i) => (
                        <span
                          key={i}
                          className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold"
                        >
                          {b.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {activeTeacher && (
            <div className="space-y-4">
              {/* 2 Tab 切换：切换徒弟时保留当前 Tab */}
              <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/70 text-sm w-fit">
                {(
                  [
                    { k: "quick", label: "1 分钟快录与今日待办" },
                    { k: "plan", label: "培养计划与成长轨迹" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    onClick={() => setMentorTab(t.k)}
                    className={`px-4 py-2 rounded-lg font-bold cursor-pointer transition-colors ${
                      mentorTab === t.k
                        ? "bg-white text-indigo-950 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* 当前徒弟待办提示条 */}
              {mentorTab === "quick" &&
                (Boolean(activeTeacher.growthSummary && !activeTeacher.growthSummary.received) ||
                  (activeTeacher.growthSummary?.pending ?? 0) > 0 ||
                  activeTeacher.practiceQueue?.some((item) => item.owner === "导师")) && (
                  <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-amber-900">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{activeTeacher.name} 的待办：</span>
                      {activeTeacher.growthSummary && !activeTeacher.growthSummary.received && (
                        <span className="px-2 py-0.5 rounded-full bg-white border border-amber-200">待确认带教交接</span>
                      )}
                      {(activeTeacher.growthSummary?.pending ?? 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-white border border-amber-200">
                          {activeTeacher.growthSummary!.pending} 项目标待验证
                        </span>
                      )}
                      {activeTeacher.practiceQueue
                        ?.filter((item) => item.owner === "导师")
                        .map((item) => (
                          <span key={item.course} className="px-2 py-0.5 rounded-full bg-white border border-amber-200">
                            {item.course} · {item.label} · {item.dueDate} 复查
                          </span>
                        ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setMentorTab("plan")}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold cursor-pointer hover:bg-amber-700 whitespace-nowrap"
                    >
                      切换到培养计划处理 →
                    </button>
                  </div>
                )}

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              {mentorTab === "plan" && (
                <GrowthPlan key={activeTeacher.id} teacherId={activeTeacher.id} stage={activeTeacher.stage}
                  name={activeTeacher.name} className="lg:col-span-5" onChanged={load}
                  refreshKey={activeTeacher.mentorshipLogs.length + ":" + editVersion}/>
              )}
              {mentorTab === "quick" && (
              <form onSubmit={handleSubmit} className="lg:col-span-2 card-surface p-5 space-y-4">
                <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-indigo-600" />
                  新增带教记录：{activeTeacher.name}
                </h2>

                {toast && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" /> {toast}
                  </div>
                )}
                {err && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" /> {err}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">类型</label>
                    <select
                      aria-label="记录类型" value={logForm.logType}
                      onChange={(e) => setLogForm({ ...logForm, logType: e.target.value })}
                      className="input-refined w-full px-2 py-2"
                    >
                      <option value="磨课记录">磨课记录</option>
                      <option value="带教观察">带教观察</option>
                      <option value="线下督课">线下督课</option>
                      <option value="线上督课">线上督课</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">课级</label>
                    <select
                      aria-label="记录课型" value={logForm.courseLevel}
                      onChange={(e) => setLogForm({ ...logForm, courseLevel: e.target.value })}
                      className="input-refined w-full px-2 py-2"
                    >
                      {courses.map((lv) => (
                        <option key={lv} value={lv}>{lv}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-600">评分（选填）</label>
                      <div className="flex gap-1">
                        {["95", "88", "80", "72"].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setLogForm({ ...logForm, score: preset })}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                              logForm.score === preset
                                ? "bg-indigo-600 text-white border-indigo-600"
                                : "bg-slate-50 text-slate-600 border-slate-200"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      aria-label="评分" placeholder="未评分"
                      value={logForm.score}
                      onChange={(e) => setLogForm({ ...logForm, score: e.target.value })}
                      className="input-refined w-full px-2 py-2 font-bold"
                    />
                  </div>
                </div>

                {can("record_mentorship") && <MentorDraft
                  key={activeTeacher.id + ":" + activeTeacher.mentorshipLogs.length}
                  teacherId={activeTeacher.id} course={logForm.courseLevel}
                  apply={draft => setLogForm(prev => ({ ...prev,
                    strengths: prev.strengths.trim() ? prev.strengths : draft.strengths,
                    improvements: prev.improvements.trim() ? prev.improvements : draft.improvements,
                    observation: prev.observation ?? draft.observation,
                  }))}/>}
                <p className="text-xs text-slate-500">能力观察、亮点和待改进项至少填写一项，未观察到的内容可以留空。</p>
                {logForm.logType==="磨课记录" && <p className="text-xs leading-5 text-amber-800">磨课按演练记录。观察实际家长反馈、协同交接等任务时，请将类型改为“带教观察”。</p>}
                <ObservationFields role={activeTeacher.classRole} course={logForm.courseLevel} value={logForm.observation} change={observation => setLogForm({ ...logForm, observation })}/>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    上次重点问题跟进改善情况
                  </label>
                  <select
                    value={logForm.prevIssueImproved}
                    onChange={(e) => setLogForm({ ...logForm, prevIssueImproved: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  >
                    <option value="">首次记录 / 不适用</option>
                    <option value="明显改善">明显改善</option>
                    <option value="部分改善">部分改善</option>
                    <option value="仍需跟进">仍需跟进</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">优势亮点（可点击下方短语快填）</label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {MENTOR_QUICK_STRENGTHS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => appendPhrase("strengths", p)}
                        className="px-3 py-1.5 md:px-2 md:py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs md:text-[10px] cursor-pointer"
                      >
                        + {p}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    required={!logForm.observation && !logForm.improvements.trim()}
                    value={logForm.strengths}
                    onChange={(e) => setLogForm({ ...logForm, strengths: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">待改进项（可点击下方短语快填）</label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {MENTOR_QUICK_IMPROVEMENTS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => appendPhrase("improvements", p)}
                        className="px-3 py-1.5 md:px-2 md:py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs md:text-[10px] cursor-pointer"
                      >
                        + {p}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    required={!logForm.observation && !logForm.strengths.trim()}
                    value={logForm.improvements}
                    onChange={(e) => setLogForm({ ...logForm, improvements: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-2 text-xs text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={logForm.scenarioSimulated}
                      onChange={(e) =>
                        setLogForm({ ...logForm, scenarioSimulated: e.target.checked })
                      }
                    />
                    <span>已演练课堂突发情景模拟</span>
                  </label>
                  <div className="pt-1">
                    <label className="block font-semibold text-slate-600 mb-1">
                      需要跨角色协助？（选填，默认无需协助）
                    </label>
                    <select
                      value={logForm.assistType}
                      onChange={(e) => setLogForm({ ...logForm, assistType: e.target.value })}
                      className="input-refined w-full px-3 py-2 text-xs"
                    >
                      <option value="">无需协助（正常带教推进）</option>
                      {MENTOR_ASSIST_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] leading-4 text-slate-500 mt-1">
                      选择跨角色协助后，会自动同步到项目主管的「上岗与支持」跟进队列，无需另填表单。
                    </p>
                    <details className="text-[11px] text-slate-400 mt-1">
                      <summary className="cursor-pointer hover:text-slate-600">口径说明</summary>
                      <p className="mt-1 leading-4">若连续 2 次“仍需跟进”或评分 &lt; 75 / 骤降 ≥ 10 分，系统会自动亮灯提醒主管协助，无需导师手动点红。</p>
                    </details>
                  </div>
                </div>

                <div className="sticky bottom-3 z-20 md:static pt-1">
                  <button
                    type="submit"
                    className="btn-primary-glow w-full py-3 md:py-2.5 rounded-xl text-sm font-semibold cursor-pointer shadow-lg md:shadow-none"
                  >
                    保存记录
                  </button>
                </div>
              </form>
              )}

              <div className="lg:col-span-3 space-y-4">
                <div className="card-surface p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm">
                      {activeTeacher.name} · {mentorTab === "quick" ? "近期打卡与最近 5 条记录" : "全部历史带教与自打卡记录"}
                    </h3>
                    {mentorTab === "quick" && activeTeacher.mentorshipLogs.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setMentorTab("plan")}
                        className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                      >
                        查看全部历史 →
                      </button>
                    )}
                  </div>
                  {mentorTab === "quick" && activeTeacher.mentorshipLogs.length === 0 && (
                    <p className="py-4 text-center text-xs text-slate-400">暂无带教与打卡记录，保存第一条后这里会实时更新。</p>
                  )}
                  {(mentorTab === "quick"
                    ? activeTeacher.mentorshipLogs.slice(0, 5)
                    : activeTeacher.mentorshipLogs
                  ).map((l) => (
                    <div
                      key={l.id}
                      className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                        l.isAlert
                          ? "border-amber-200 bg-amber-50/45"
                          : "border-slate-200/80 bg-slate-50/50"
                      }`}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-bold">
                            {l.logType}
                          </span>
                          <span>{l.courseLevel}</span>
                          {l.prevIssueImproved && (
                            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 text-[11px]">
                              上次问题：{l.prevIssueImproved}
                            </span>
                          )}
                          {l.assistType && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-semibold">
                              需协助：{l.assistType}
                            </span>
                          )}
                          {l.autoAlertReason && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold">
                              自动亮灯：{l.autoAlertReason}
                            </span>
                          )}
                          {l.isAlert && (
                            <span className="inline-flex items-center gap-1 text-amber-800 font-bold">
                              <AlertTriangle className="w-3.5 h-3.5" />{" "}
                              {l.alertStatus === "已解除" ? "已协助跟进" : "需协助/亮灯跟进中"}
                            </span>
                          )}
                        </div>
                        <span className="text-slate-400">
                          {l.authorName} · {l.logDate}
                          {l.score != null && (
                            <strong className="ml-2 text-indigo-700">{l.score}分</strong>
                          )}
                        </span>
                      </div>
                      <div className="flex justify-end gap-1.5">
                        {isLogEditable(l) && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenEditLog(l, activeTeacher.name)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:border-indigo-300 text-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" /> 修订
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteLogTarget({ log: l, teacherName: activeTeacher.name })}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> 删除
                            </button>
                          </>
                        )}
                      </div>
                      {l.observation && <p className="break-words text-teal-800">
                        {l.observation.dimension} · {l.observation.setting} · {l.observation.level}　{l.observation.evidence}
                      </p>}
                      {l.strengths && <p className="text-slate-700">优势：{l.strengths}</p>}
                      {l.improvements && <p className="text-slate-700">改进/困惑：{l.improvements}</p>}
                      {l.mentorReply && (
                        <div className="p-2 rounded-lg bg-indigo-50 text-indigo-900">
                          <strong>我的回复（{l.mentorReplyAt || ""}）：</strong>
                          {l.mentorReply}
                        </div>
                      )}
                      {l.logType === "新师自打卡" && (
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            value={replyDraftMap[l.id] || ""}
                            onChange={(e) =>
                              setReplyDraftMap({ ...replyDraftMap, [l.id]: e.target.value })
                            }
                            placeholder={l.mentorReply ? "补充/更新回复该打卡..." : "回复新师本条打卡与疑问..."}
                            className="input-refined flex-1 px-2.5 py-1 text-xs bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleReplyCheckin(l.id)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquareReply className="w-3 h-3" /> 回复
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            </div>
          )}
        </>
      )}
      {/* 修订带教记录 Modal */}
      <ModalPortal open={Boolean(editLogTarget)} onClose={() => setEditLogTarget(null)}>
        {editLogTarget && (
          <form onSubmit={handleEditLogSubmit} className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">
              修订带教记录：{editLogTarget.teacherName}
            </h2>
            <div className="text-xs text-slate-500">
              {editLogTarget.log.logType} · 原提交人：{editLogTarget.log.authorName} · {editLogTarget.log.logDate}
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">课级</label>
                <select
                  value={editLogForm.courseLevel}
                  onChange={(e) => setEditLogForm({ ...editLogForm, courseLevel: e.target.value })}
                  className="input-refined w-full px-2 py-2"
                >
                  {courses.map((lv) => (
                    <option key={lv} value={lv}>{lv}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">评分</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editLogForm.score}
                  onChange={(e) => setEditLogForm({ ...editLogForm, score: e.target.value })}
                  className="input-refined w-full px-2 py-2 font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">记录日期</label>
                <input
                  type="date"
                  required
                  value={editLogForm.logDate}
                  onChange={(e) => setEditLogForm({ ...editLogForm, logDate: e.target.value })}
                  className="input-refined w-full px-2 py-2"
                />
              </div>
            </div>
            {editLogTarget?.log.logType !== "新师自打卡" && <ObservationFields role={activeTeacher?.classRole??""} course={editLogForm.courseLevel} value={editLogForm.observation}
              change={observation => setEditLogForm({ ...editLogForm, observation })}/>}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">上次重点问题跟进</label>
                <select
                  value={editLogForm.prevIssueImproved}
                  onChange={(e) =>
                    setEditLogForm({ ...editLogForm, prevIssueImproved: e.target.value })
                  }
                  className="input-refined w-full px-2 py-2"
                >
                  <option value="">首次记录 / 不适用</option>
                  <option value="明显改善">明显改善</option>
                  <option value="部分改善">部分改善</option>
                  <option value="仍需跟进">仍需跟进</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">需要跨角色协助？</label>
                <select
                  value={editLogForm.assistType}
                  onChange={(e) => setEditLogForm({ ...editLogForm, assistType: e.target.value })}
                  className="input-refined w-full px-2 py-2"
                >
                  <option value="">无需协助（正常带教推进）</option>
                  {MENTOR_ASSIST_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">优势亮点</label>
              <textarea
                rows={2}
                required={!editLogForm.observation && !editLogForm.improvements.trim()}
                value={editLogForm.strengths}
                onChange={(e) => setEditLogForm({ ...editLogForm, strengths: e.target.value })}
                className="input-refined w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">待改进项</label>
              <textarea
                rows={2}
                required={!editLogForm.observation && !editLogForm.strengths.trim()}
                value={editLogForm.improvements}
                onChange={(e) => setEditLogForm({ ...editLogForm, improvements: e.target.value })}
                className="input-refined w-full px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditLogTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                保存修订
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* 删除带教记录确认 Modal */}
      <ModalPortal
        open={Boolean(deleteLogTarget)}
        onClose={() => setDeleteLogTarget(null)}
        maxWidth="max-w-md"
      >
        {deleteLogTarget && (
          <div className="space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">确认删除该带教记录？</h2>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              即将删除 {deleteLogTarget.teacherName} 的「{deleteLogTarget.log.logType}」
              （{deleteLogTarget.log.logDate} · 提交人：{deleteLogTarget.log.authorName}），删除后将写入操作审计留痕，且不可恢复。
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteLogTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleDeleteLog}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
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
