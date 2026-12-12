"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  BookOpenCheck,
  CalendarCheck,
  CheckCircle2,
  Coins,
  Flame,
  Gift,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import {
  DEFAULT_ONBOARDING_SCHEDULE,
  ONBOARDING_AWARD_TAGS,
  ONBOARDING_POINT_CATEGORIES,
  OnboardingScheduleDay,
  OnboardingRedemptionItem,
} from "@/lib/domain";

interface Camp {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  opsOwnerName: string;
  scheduleJson: string;
  redemptionWindowsJson: string;
}

interface Enrollment {
  id: string;
  campId: string;
  teacherId: string;
  teamName: string;
  attendanceJson: string;
  hasPassCard: boolean;
  status: string;
  teacherName: string;
  teacherProject: string;
  teacherStage: string;
  mentorName: string;
  attendance: Record<string, string>;
  totalEarned: number;
  totalSpent: number;
  availablePoints: number;
  confirmedObservations: number;
  avgContestScore: number | null;
  contestAwards: string[];
}

interface PointLog {
  id: string;
  teacherId: string;
  teacherName: string;
  teamName: string;
  category: string;
  points: number;
  reason: string;
  operatorName: string;
  logDate: string;
}

interface Redemption {
  id: string;
  teacherId: string;
  teacherName: string;
  windowLabel: string;
  itemKey: string;
  itemName: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  status: string;
  note: string;
  operatorName: string;
  createdAt: string;
}

interface Observation {
  id: string;
  teacherId: string;
  teacherName: string;
  observeDate: string;
  campus: string;
  observedTeacher: string;
  courseType: string;
  reflection: string;
  status: string;
  mentorComment: string;
  confirmedBy: string;
  confirmedAt: string | null;
}

interface ContestScoreRow {
  id: string;
  teacherId: string;
  teacherName: string;
  lessonTopic: string;
  judgeName: string;
  demoScore: number;
  serviceScore: number;
  totalScore: number;
  awardTag: string;
  strengths: string;
  improvements: string;
}

interface CampData {
  camps: Camp[];
  activeCamp: Camp | null;
  enrollments: Enrollment[];
  personalLeaderboard: Array<{
    teacherId: string;
    teacherName: string;
    teamName: string;
    project: string;
    totalEarned: number;
    totalSpent: number;
    availablePoints: number;
    hasPassCard: boolean;
    confirmedObservations: number;
    avgContestScore: number | null;
  }>;
  teamLeaderboard: Array<{
    teamName: string;
    totalEarned: number;
    memberCount: number;
    avgEarned: number;
  }>;
  eligibleTeachers: Array<{
    id: string;
    name: string;
    project: string;
    stage: string;
    mentorName: string;
    targetCampus: string;
  }>;
  pointLogs: PointLog[];
  redemptions: Redemption[];
  observations: Observation[];
  contestScores: ContestScoreRow[];
  redemptionCatalog: OnboardingRedemptionItem[];
  redemptionWindows: string[];
}

const TABS = [
  { key: "schedule", label: "P1 课表与考勤", icon: CalendarCheck },
  { key: "observation", label: "P2 周末入班听课", icon: BookOpenCheck },
  { key: "points", label: "P3 个人与团队积分榜", icon: Trophy },
  { key: "shop", label: "P4 积分兑换商城与流水", icon: ShoppingBag },
  { key: "contest", label: "P5 结营赛课评分", icon: Award },
] as const;

const TEAM_OPTIONS = ["笃行一队", "笃行二队", "蓄力一队", "蓄力二队"];

function parseSchedule(camp: Camp | null): OnboardingScheduleDay[] {
  if (!camp) return DEFAULT_ONBOARDING_SCHEDULE;
  try {
    const parsed = JSON.parse(camp.scheduleJson) as OnboardingScheduleDay[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return DEFAULT_ONBOARDING_SCHEDULE;
}

function parseWindows(camp: Camp | null, fallback: string[]): string[] {
  if (!camp) return fallback;
  try {
    const parsed = JSON.parse(camp.redemptionWindowsJson) as string[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return fallback;
}

export default function OnboardingCampPage() {
  const { user, can, hasRole } = useAuth();
  const [data, setData] = useState<CampData | null>(null);
  const [campId, setCampId] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("schedule");
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const canManage = can("manage_onboarding_camp");
  const isTrainee = hasRole("new_teacher");
  const myTeacherId = user?.teacherProfileId || "";
  const isMentorRole = hasRole("mentor");
  const canJudgeContest =
    canManage ||
    can("judge_final_exam") ||
    can("record_mentorship") ||
    can("approve_probation");

  // 弹窗状态
  const [showCampModal, setShowCampModal] = useState(false);
  const [campEditMode, setCampEditMode] = useState<"create" | "edit">("create");
  const [campForm, setCampForm] = useState({
    name: "",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    status: "进行中",
    opsOwnerName: "",
  });
  const [showEnroll, setShowEnroll] = useState(false);
  const [enrollIds, setEnrollIds] = useState<string[]>([]);
  const [enrollTeam, setEnrollTeam] = useState(TEAM_OPTIONS[0]);
  const [enrollMoveStage, setEnrollMoveStage] = useState(true);

  const [showPointForm, setShowPointForm] = useState(false);
  const [pointForm, setPointForm] = useState({
    teacherId: "",
    category: "作业完成" as string,
    points: 5,
    reason: "",
  });

  const [showObsForm, setShowObsForm] = useState(false);
  const [obsForm, setObsForm] = useState({
    teacherId: "",
    observeDate: new Date().toISOString().slice(0, 10),
    campus: "",
    observedTeacher: "",
    courseType: "常规课",
  });
  const [reflectionTask, setReflectionTask] = useState<Observation | null>(null);
  const [reflectionText, setReflectionText] = useState("");
  const [confirmTask, setConfirmTask] = useState<Observation | null>(null);
  const [confirmForm, setConfirmForm] = useState({ mentorComment: "", awardPoints: true });

  const [redeemTarget, setRedeemTarget] = useState<OnboardingRedemptionItem | null>(null);
  const [redeemForm, setRedeemForm] = useState({
    teacherId: "",
    quantity: 1,
    windowLabel: "",
    note: "",
  });

  const [contestForm, setContestForm] = useState({
    teacherId: "",
    lessonTopic: "暑假课前3讲",
    demoScore: 85,
    serviceScore: 85,
    awardTag: "",
    strengths: "",
    improvements: "",
  });

  const load = useCallback(
    async (targetCampId?: string) => {
      const qs = targetCampId ? `?campId=${encodeURIComponent(targetCampId)}` : "";
      const res = await fetch(`/api/onboarding-camp${qs}`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErr((d as { error?: string }).error || "加载岗前训练营数据失败");
        setLoaded(true);
        return;
      }
      const d = (await res.json()) as CampData;
      setData(d);
      setCampId(d.activeCamp?.id || "");
      setLoaded(true);
    },
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  const post = async (payload: Record<string, unknown>, okMsg: string): Promise<boolean> => {
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/onboarding-camp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "操作失败");
        return false;
      }
      setMsg(okMsg);
      await load(campId);
      return true;
    } finally {
      setBusy(false);
    }
  };

  const patch = async (payload: Record<string, unknown>, okMsg: string): Promise<boolean> => {
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/onboarding-camp", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "操作失败");
        return false;
      }
      setMsg(okMsg);
      await load(campId);
      return true;
    } finally {
      setBusy(false);
    }
  };

  const del = async (type: string, id: string, okMsg: string) => {
    if (!window.confirm(`确认删除该${okMsg}？此操作不可撤销。`)) return;
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch(
        `/api/onboarding-camp?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "删除失败");
        return;
      }
      setMsg(`已删除${okMsg}`);
      await load(type === "camp" ? "" : campId);
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) {
    return <div className="py-12 text-center text-sm text-slate-500">加载岗前训练营工作台中...</div>;
  }

  const camp = data?.activeCamp || null;
  const schedule = parseSchedule(camp);
  const windows = parseWindows(camp, data?.redemptionWindows || []);
  const enrollments = data?.enrollments || [];
  const myEnrollment = enrollments.find((e) => e.teacherId === myTeacherId) || null;
  const catalog = data?.redemptionCatalog || [];
  const redemptionActorId = isTrainee && !canManage ? myTeacherId : redeemForm.teacherId;
  const activeRedemptions = (data?.redemptions || []).filter((r) => r.status !== "已撤销");
  const hasActiveYue1v1 = (teacherId: string) =>
    activeRedemptions.some((r) => r.teacherId === teacherId && r.itemKey === "yue_1v1");
  const holdsPassCard = (teacherId: string) =>
    Boolean(enrollments.find((e) => e.teacherId === teacherId)?.hasPassCard) ||
    activeRedemptions.some((r) => r.teacherId === teacherId && r.itemKey === "pass_card");
  const redeemBlocked = (itemKey: string, teacherId: string) =>
    (itemKey === "pass_card" && holdsPassCard(teacherId)) ||
    (itemKey === "yue_1v1" && hasActiveYue1v1(teacherId));

  const handleSaveCamp = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok =
      campEditMode === "create"
        ? await post({ action: "create_camp", ...campForm }, "营期已创建")
        : await patch({ action: "update_camp", campId, ...campForm }, "营期已更新");
    if (ok) setShowCampModal(false);
  };

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await post(
      {
        action: "enroll_teachers",
        campId,
        teacherIds: enrollIds,
        teamName: enrollTeam,
        moveToCampStage: enrollMoveStage,
      },
      `已入营 ${enrollIds.length} 位新师`
    );
    if (ok) {
      setShowEnroll(false);
      setEnrollIds([]);
    }
  };

  const handleCheckin = async (teacherId: string, dayKey: string) => {
    await post(
      { action: "mark_attendance", campId, teacherId, dayKey, status: "已签到" },
      "签到成功，+5 出勤积分已幂等发放"
    );
  };

  const handleAddPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await post({ action: "add_points", campId, ...pointForm }, "积分已录入");
    if (ok) {
      setShowPointForm(false);
      setPointForm({ teacherId: "", category: "作业完成", points: 5, reason: "" });
    }
  };

  const handleCreateObs = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await post({ action: "create_observation", campId, ...obsForm }, "听课任务已创建");
    if (ok) {
      setShowObsForm(false);
      setObsForm({
        teacherId: "",
        observeDate: new Date().toISOString().slice(0, 10),
        campus: "",
        observedTeacher: "",
        courseType: "常规课",
      });
    }
  };

  const handleSubmitReflection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reflectionTask) return;
    const ok = await post(
      {
        action: "submit_observation_reflection",
        taskId: reflectionTask.id,
        reflection: reflectionText,
      },
      "听课心得已提交，已通知带教导师确认"
    );
    if (ok) {
      setReflectionTask(null);
      setReflectionText("");
    }
  };

  const handleConfirmObs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTask) return;
    const ok = await post(
      {
        action: "confirm_observation",
        taskId: confirmTask.id,
        mentorComment: confirmForm.mentorComment,
        awardPoints: confirmForm.awardPoints,
      },
      "听课任务已确认"
    );
    if (ok) {
      setConfirmTask(null);
      setConfirmForm({ mentorComment: "", awardPoints: true });
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemTarget) return;
    const ok = await post(
      {
        action: "redeem_item",
        campId,
        teacherId: redemptionActorId,
        itemKey: redeemTarget.key,
        quantity: redeemForm.quantity,
        windowLabel: redeemForm.windowLabel || windows[0] || "",
        note: redeemForm.note,
      },
      `已兑换「${redeemTarget.name}」`
    );
    if (ok) {
      setRedeemTarget(null);
      setRedeemForm({ teacherId: "", quantity: 1, windowLabel: "", note: "" });
    }
  };

  const handleContestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await post(
      { action: "submit_contest_score", campId, ...contestForm },
      "赛课评分已提交（同一评委重复提交自动覆盖）"
    );
    if (ok) {
      setContestForm({
        teacherId: "",
        lessonTopic: "暑假课前3讲",
        demoScore: 85,
        serviceScore: 85,
        awardTag: "",
        strengths: "",
        improvements: "",
      });
    }
  };

  const contestRanking = enrollments
    .filter((e) => e.avgContestScore !== null)
    .sort((a, b) => (b.avgContestScore ?? 0) - (a.avgContestScore ?? 0));

  return (
    <PageWrapper className="space-y-5">
      {/* Hero + Camp Selector */}
      <div className="hero-aurora p-6 lg:p-7 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <Flame className="w-6 h-6 text-amber-300" /> 岗前训练营 · FY27 笃行·蓄力
            </h1>
            <p className="text-sm text-indigo-100/90 mt-1">
              入职后 4 天集中蓄力：课表考勤 → 周末入班听课 → 积分榜 → 兑换商城 → 结营赛课（P1–P5）
            </p>
          </div>
          {camp && (
            <div className="bg-white/12 border border-white/20 rounded-2xl px-4 py-3 text-xs space-y-1">
              <div className="font-bold text-sm">{camp.name}</div>
              <div className="text-indigo-100">
                {camp.startDate} ~ {camp.endDate} · 运营负责人：{camp.opsOwnerName || "待指定"}
              </div>
              <span
                className={`inline-block px-2 py-0.5 rounded-full font-bold ${
                  camp.status === "进行中"
                    ? "bg-emerald-400/25 text-emerald-100"
                    : "bg-slate-400/25 text-slate-100"
                }`}
              >
                {camp.status}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-5">
          <select
            value={campId}
            onChange={(e) => load(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white/95 text-slate-900 text-xs font-semibold border border-white/30 min-w-56"
          >
            {(data?.camps || []).length === 0 && <option value="">暂无营期</option>}
            {(data?.camps || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}（{c.status}）
              </option>
            ))}
          </select>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCampEditMode("create");
                  setCampForm({
                    name: "",
                    startDate: new Date().toISOString().slice(0, 10),
                    endDate: new Date().toISOString().slice(0, 10),
                    status: "进行中",
                    opsOwnerName: user?.name || "",
                  });
                  setShowCampModal(true);
                }}
                className="px-3 py-2 rounded-xl bg-white text-indigo-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-indigo-50"
              >
                <Plus className="w-3.5 h-3.5" /> 新建营期
              </button>
              {camp && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCampEditMode("edit");
                      setCampForm({
                        name: camp.name,
                        startDate: camp.startDate,
                        endDate: camp.endDate,
                        status: camp.status,
                        opsOwnerName: camp.opsOwnerName,
                      });
                      setShowCampModal(true);
                    }}
                    className="px-3 py-2 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/25"
                  >
                    <Pencil className="w-3.5 h-3.5" /> 编辑营期
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEnroll(true)}
                    className="px-3 py-2 rounded-xl bg-amber-400 text-amber-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-amber-300"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> 拉新师入营
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => del("camp", camp.id, "营期")}
                    className="px-3 py-2 rounded-xl bg-rose-500/80 border border-rose-300/40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-rose-500 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 删除营期
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {err}
        </div>
      )}
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {msg}
        </div>
      )}

      {!camp ? (
        <div className="card-surface p-10 text-center space-y-2">
          <div className="text-base font-bold text-slate-900">还没有岗前训练营营期</div>
          <p className="text-xs text-slate-500">
            {canManage
              ? "点击「新建营期」创建 FY27 笃行·蓄力 营期，系统将自动载入 4 天课表与三次兑换窗口。"
              : "请等待师训运营团队开营并入营后，再来查看课表、积分与赛课信息。"}
          </p>
        </div>
      ) : (
        <>
          {/* Tabs */}
          <div className="flex flex-wrap gap-2">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                </button>
              );
            })}
          </div>

          {/* P1 课表与考勤 */}
          {tab === "schedule" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {schedule.map((d, idx) => (
                  <div key={d.dayKey} className="card-surface p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold border border-indigo-100">
                        {d.dateLabel || `Day${idx + 1}`}
                      </span>
                      <span className="text-[11px] text-slate-400 font-semibold">{d.dayKey}</span>
                    </div>
                    <div className="font-extrabold text-slate-900 text-sm">{d.title}</div>
                    <div className="text-xs text-slate-600 leading-relaxed">{d.theme}</div>
                    <div className="space-y-1 pt-1 border-t border-slate-100">
                      {(d.sessions || []).map((s) => (
                        <div key={s} className="text-[11px] text-slate-500 flex items-start gap-1.5">
                          <span className="text-indigo-400 mt-0.5">•</span>
                          <span>{s}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="card-surface p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                    <CalendarCheck className="w-4 h-4 text-indigo-600" /> 营员考勤矩阵（一键签到 +5 分）
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    共 {enrollments.length} 位营员 · 首次签到自动幂等发放出勤积分
                  </span>
                </div>
                {enrollments.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    暂无营员{canManage ? "，请点击「拉新师入营」批量入营" : ""}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs min-w-[640px]">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-100">
                          <th className="py-2 pr-3 font-bold">营员</th>
                          <th className="py-2 pr-3 font-bold">战队</th>
                          {schedule.map((d) => (
                            <th key={d.dayKey} className="py-2 pr-3 font-bold text-center">
                              {d.dateLabel || d.dayKey}
                            </th>
                          ))}
                          <th className="py-2 font-bold text-center">PASS 卡</th>
                        </tr>
                      </thead>
                      <tbody>
                        {enrollments.map((e) => {
                          const canCheck = canManage || e.teacherId === myTeacherId;
                          return (
                            <tr key={e.id} className="border-b border-slate-50">
                              <td className="py-2.5 pr-3">
                                <div className="font-bold text-slate-800">{e.teacherName}</div>
                                <div className="text-[10px] text-slate-400">
                                  {e.teacherProject} · {e.teacherStage}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 font-semibold text-slate-600">{e.teamName}</td>
                              {schedule.map((d) => {
                                const st = e.attendance[d.dayKey] || "待签到";
                                const checked = st === "已签到";
                                return (
                                  <td key={d.dayKey} className="py-2.5 pr-3 text-center">
                                    {checked ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                                        <CheckCircle2 className="w-3 h-3" /> 已签到
                                      </span>
                                    ) : canCheck ? (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleCheckin(e.teacherId, d.dayKey)}
                                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold border border-indigo-200 hover:bg-indigo-100 cursor-pointer disabled:opacity-50"
                                      >
                                        {st === "待签到" ? "签到" : st}
                                      </button>
                                    ) : (
                                      <span className="text-slate-400">{st}</span>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="py-2.5 text-center">
                                {e.hasPassCard ? (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                                    已持有
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-semibold">
                                    未兑换
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* P2 周末入班听课 */}
          {tab === "observation" && (
            <div className="card-surface p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <BookOpenCheck className="w-4 h-4 text-indigo-600" /> 周末入班听课任务（心得 → 导师确认 → +5 分）
                </h2>
                {(canManage || isMentorRole) && enrollments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowObsForm(true)}
                    className="btn-primary-glow px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> 创建听课任务
                  </button>
                )}
              </div>
              {(data?.observations || []).length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">暂无听课任务</div>
              ) : (
                <div className="space-y-2.5">
                  {data!.observations.map((o) => {
                    const mine = o.teacherId === myTeacherId;
                    const canConfirm =
                      canManage || (isMentorRole && can("record_mentorship"));
                    return (
                      <div
                        key={o.id}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/75 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-slate-800">
                            {o.teacherName} → 听 {o.observedTeacher}（{o.courseType}）
                            <span className="ml-2 text-slate-400 font-semibold">
                              {o.observeDate}
                              {o.campus ? ` · ${o.campus}` : ""}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              o.status === "已确认"
                                ? "bg-emerald-100 text-emerald-800"
                                : o.status === "待导师确认"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {o.status}
                          </span>
                        </div>
                        {o.reflection && (
                          <div className="text-slate-600 leading-relaxed">心得：{o.reflection}</div>
                        )}
                        {o.mentorComment && (
                          <div className="p-2 rounded-lg bg-indigo-50 text-indigo-900">
                            导师确认（{o.confirmedBy} · {o.confirmedAt}）：{o.mentorComment}
                          </div>
                        )}
                        <div className="flex justify-end gap-2 pt-1">
                          {o.status === "待完成" && (mine || canManage) && (
                            <button
                              type="button"
                              onClick={() => {
                                setReflectionTask(o);
                                setReflectionText(o.reflection || "");
                              }}
                              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer hover:bg-indigo-700"
                            >
                              提交听课心得
                            </button>
                          )}
                          {o.status === "待导师确认" && canConfirm && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmTask(o);
                                setConfirmForm({ mentorComment: "", awardPoints: true });
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer hover:bg-emerald-700"
                            >
                              导师确认
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* P3 积分榜 */}
          {tab === "points" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {(data?.teamLeaderboard || []).length === 0 ? (
                  <div className="card-surface p-6 text-xs text-slate-400 col-span-full text-center">
                    暂无战队积分数据
                  </div>
                ) : (
                  data!.teamLeaderboard.map((t, idx) => (
                    <div
                      key={t.teamName}
                      className={`card-surface p-5 space-y-1.5 ${
                        idx === 0 ? "ring-2 ring-amber-300" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-indigo-500" /> {t.teamName}
                        </span>
                        {idx === 0 && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                            领跑战队
                          </span>
                        )}
                      </div>
                      <div className="text-2xl font-extrabold text-indigo-700">
                        {t.totalEarned}
                        <span className="text-xs text-slate-400 font-semibold ml-1">总分</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.memberCount} 名队员 · 人均 {t.avgEarned} 分
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="card-surface p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-amber-500" /> 个人积分榜
                  </h2>
                  {(canManage || (isMentorRole && can("record_mentorship"))) &&
                    enrollments.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowPointForm(true)}
                        className="btn-primary-glow px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> 录入积分
                      </button>
                    )}
                </div>
                {(data?.personalLeaderboard || []).length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">暂无个人积分数据</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs min-w-[560px]">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-100">
                          <th className="py-2 pr-3 font-bold">排名</th>
                          <th className="py-2 pr-3 font-bold">营员</th>
                          <th className="py-2 pr-3 font-bold">战队</th>
                          <th className="py-2 pr-3 font-bold text-right">累计获得</th>
                          <th className="py-2 pr-3 font-bold text-right">已消耗</th>
                          <th className="py-2 pr-3 font-bold text-right">可用积分</th>
                          <th className="py-2 font-bold text-center">PASS 卡</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data!.personalLeaderboard.map((p, idx) => (
                          <tr
                            key={p.teacherId}
                            className={`border-b border-slate-50 ${
                              p.teacherId === myTeacherId ? "bg-indigo-50/50" : ""
                            }`}
                          >
                            <td className="py-2.5 pr-3 font-extrabold text-slate-700">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="font-bold text-slate-800">{p.teacherName}</span>
                              <span className="ml-1.5 text-[10px] text-slate-400">{p.project}</span>
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600 font-semibold">{p.teamName}</td>
                            <td className="py-2.5 pr-3 text-right font-extrabold text-indigo-700">
                              {p.totalEarned}
                            </td>
                            <td className="py-2.5 pr-3 text-right text-slate-500">{p.totalSpent}</td>
                            <td className="py-2.5 pr-3 text-right font-bold text-emerald-700">
                              {p.availablePoints}
                            </td>
                            <td className="py-2.5 text-center">
                              {p.hasPassCard ? "✅" : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card-surface p-5 space-y-3">
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-indigo-600" /> 积分流水明细
                </h2>
                {(data?.pointLogs || []).length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">暂无积分流水</div>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {data!.pointLogs.map((l) => (
                      <div
                        key={l.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800">{l.teacherName}</span>
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                            {l.category}
                          </span>
                          <span className="ml-2 font-extrabold text-emerald-700">+{l.points}</span>
                          {l.reason && <span className="ml-2 text-slate-500">{l.reason}</span>}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 shrink-0">
                          <span>
                            {l.logDate} · {l.operatorName}
                          </span>
                          {canManage && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => del("point_log", l.id, "积分流水")}
                              className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                              aria-label="删除积分流水"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* P4 兑换商城 */}
          {tab === "shop" && (
            <div className="space-y-5">
              {myEnrollment && (
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex flex-wrap items-center gap-3">
                  <span className="font-bold">我的积分钱包：</span>
                  <span>
                    累计 <strong>{myEnrollment.totalEarned}</strong> 分 · 可用{" "}
                    <strong>{myEnrollment.availablePoints}</strong> 分
                  </span>
                  {myEnrollment.hasPassCard && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                      PASS 卡已持有 ✓
                    </span>
                  )}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                {catalog.map((item) => (
                  <div key={item.key} className="card-surface p-5 space-y-2 flex flex-col">
                    <div className="flex items-center justify-between">
                      <Gift
                        className={`w-5 h-5 ${
                          item.key === "pass_card"
                            ? "text-amber-500"
                            : item.key === "yue_1v1"
                              ? "text-rose-500"
                              : "text-indigo-500"
                        }`}
                      />
                      <span className="text-lg font-extrabold text-indigo-700">
                        {item.unitCost}
                        <span className="text-[10px] text-slate-400 font-semibold ml-0.5">分</span>
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 text-sm leading-snug">{item.name}</div>
                    <div className="text-[11px] text-slate-500 leading-relaxed flex-1">{item.note}</div>
                    {item.minEarned > 0 && (
                      <div className="text-[10px] px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold self-start">
                        需累计 ≥ {item.minEarned} 分
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRedeemTarget(item);
                        setRedeemForm({
                          teacherId: myEnrollment ? myTeacherId : "",
                          quantity: 1,
                          windowLabel: windows[0] || "",
                          note: "",
                        });
                      }}
                      disabled={
                        enrollments.length === 0 ||
                        (!canManage && !myEnrollment) ||
                        (!canManage && redeemBlocked(item.key, myTeacherId))
                      }
                      className="btn-primary-glow px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40"
                    >
                      {!canManage && redeemBlocked(item.key, myTeacherId) ? "已持有" : "兑换"}
                    </button>
                  </div>
                ))}
              </div>

              <div className="card-surface p-5 space-y-3">
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <ShoppingBag className="w-4 h-4 text-indigo-600" /> 兑换流水
                </h2>
                {(data?.redemptions || []).length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">暂无兑换记录</div>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {data!.redemptions.map((r) => (
                      <div
                        key={r.id}
                        className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border text-xs ${
                          r.status === "已撤销"
                            ? "bg-slate-50 border-slate-200/60 opacity-60"
                            : "bg-slate-50 border-slate-200/70"
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800">{r.teacherName}</span>
                          <span className="ml-2 font-semibold text-slate-700">
                            {r.itemName} × {r.quantity}
                          </span>
                          <span className="ml-2 font-extrabold text-rose-600">-{r.totalCost} 分</span>
                          <span className="ml-2 text-slate-400">{r.windowLabel}</span>
                          {r.note && <span className="ml-2 text-slate-500">备注：{r.note}</span>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              r.status === "已撤销"
                                ? "bg-slate-200 text-slate-500"
                                : r.status === "已核销"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-indigo-100 text-indigo-800"
                            }`}
                          >
                            {r.status}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {String(r.createdAt).slice(0, 10)} · {r.operatorName}
                          </span>
                          {canManage && r.status !== "已撤销" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                patch(
                                  { action: "revoke_redemption", redemptionId: r.id },
                                  "兑换已撤销，积分已返还"
                                )
                              }
                              className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-bold hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                            >
                              撤销
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* P5 结营赛课 */}
          {tab === "contest" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="card-surface p-5 space-y-3">
                  <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-amber-500" /> 结营赛课排行榜（评委均分）
                  </h2>
                  {contestRanking.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">暂无赛课成绩</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-100">
                            <th className="py-2 pr-3 font-bold">名次</th>
                            <th className="py-2 pr-3 font-bold">营员</th>
                            <th className="py-2 pr-3 font-bold text-right">均分</th>
                            <th className="py-2 font-bold">奖项</th>
                          </tr>
                        </thead>
                        <tbody>
                          {contestRanking.map((e, idx) => (
                            <tr key={e.id} className="border-b border-slate-50">
                              <td className="py-2.5 pr-3 font-extrabold text-slate-700">
                                {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span className="font-bold text-slate-800">{e.teacherName}</span>
                                <span className="ml-1.5 text-[10px] text-slate-400">{e.teamName}</span>
                              </td>
                              <td className="py-2.5 pr-3 text-right font-extrabold text-indigo-700">
                                {e.avgContestScore}
                              </td>
                              <td className="py-2.5">
                                {e.contestAwards.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {e.contestAwards.map((a) => (
                                      <span
                                        key={a}
                                        className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[10px]"
                                      >
                                        {a}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {(data?.contestScores || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-2 max-h-72 overflow-y-auto pr-1">
                      <div className="text-xs font-bold text-slate-500">评委打分明细</div>
                      {data!.contestScores.map((s) => (
                        <div
                          key={s.id}
                          className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-800">
                              {s.teacherName} · {s.lessonTopic}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-indigo-700">{s.totalScore}</span>
                              {(s.judgeName === user?.name || canManage) && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => del("contest_score", s.id, "赛课评分")}
                                  className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                                  aria-label="删除评分"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="text-slate-500">
                            评委 {s.judgeName} · 8分钟展课 {s.demoScore} × 60% + 7分钟磨服{" "}
                            {s.serviceScore} × 40%
                            {s.awardTag && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold">
                                {s.awardTag}
                              </span>
                            )}
                          </div>
                          {s.strengths && <div className="text-slate-600">亮点：{s.strengths}</div>}
                          {s.improvements && (
                            <div className="text-amber-800">建议：{s.improvements}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canJudgeContest && enrollments.length > 0 && (
                  <form onSubmit={handleContestSubmit} className="card-surface p-5 space-y-3 text-xs">
                    <h2 className="font-bold text-slate-900 text-sm">
                      评委打分（{user?.name}）· 总分 = 展课 × 60% + 磨服 × 40%
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">营员</label>
                        <select
                          required
                          value={contestForm.teacherId}
                          onChange={(e) => setContestForm({ ...contestForm, teacherId: e.target.value })}
                          className="input-refined w-full px-3 py-2"
                        >
                          <option value="">请选择营员</option>
                          {enrollments.map((e) => (
                            <option key={e.teacherId} value={e.teacherId}>
                              {e.teacherName}（{e.teamName}）
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">赛课主题</label>
                        <input
                          value={contestForm.lessonTopic}
                          onChange={(e) => setContestForm({ ...contestForm, lessonTopic: e.target.value })}
                          className="input-refined w-full px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          8 分钟展课分 (0-100)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          required
                          value={contestForm.demoScore}
                          onChange={(e) =>
                            setContestForm({ ...contestForm, demoScore: Number(e.target.value) })
                          }
                          className="input-refined w-full px-3 py-2 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          7 分钟磨服分 (0-100)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          required
                          value={contestForm.serviceScore}
                          onChange={(e) =>
                            setContestForm({ ...contestForm, serviceScore: Number(e.target.value) })
                          }
                          className="input-refined w-full px-3 py-2 font-bold"
                        />
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-900 font-bold">
                      预计总分：
                      {Number((contestForm.demoScore * 0.6 + contestForm.serviceScore * 0.4).toFixed(1))}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">奖项评定（选填）</label>
                      <select
                        value={contestForm.awardTag}
                        onChange={(e) => setContestForm({ ...contestForm, awardTag: e.target.value })}
                        className="input-refined w-full px-3 py-2"
                      >
                        <option value="">不评奖</option>
                        {ONBOARDING_AWARD_TAGS.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={contestForm.strengths}
                      onChange={(e) => setContestForm({ ...contestForm, strengths: e.target.value })}
                      placeholder="展课与磨服亮点..."
                      className="input-refined w-full px-3 py-2"
                    />
                    <textarea
                      rows={2}
                      value={contestForm.improvements}
                      onChange={(e) => setContestForm({ ...contestForm, improvements: e.target.value })}
                      placeholder="成长建议..."
                      className="input-refined w-full px-3 py-2"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
                      >
                        {busy ? "提交中..." : "提交赛课评分"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* 新建 / 编辑营期 */}
      <ModalPortal open={showCampModal} onClose={() => setShowCampModal(false)} maxWidth="max-w-md">
        <form onSubmit={handleSaveCamp} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold text-slate-900">
            {campEditMode === "create" ? "新建岗前训练营营期" : "编辑营期信息"}
          </h2>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">营期名称</label>
            <input
              required
              value={campForm.name}
              onChange={(e) => setCampForm({ ...campForm, name: e.target.value })}
              placeholder="如：FY27 笃行·蓄力 · 秋季二期"
              className="input-refined w-full px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">开营日期</label>
              <input
                type="date"
                required
                value={campForm.startDate}
                onChange={(e) => setCampForm({ ...campForm, startDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">结营日期</label>
              <input
                type="date"
                required
                value={campForm.endDate}
                onChange={(e) => setCampForm({ ...campForm, endDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">状态</label>
              <select
                value={campForm.status}
                onChange={(e) => setCampForm({ ...campForm, status: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="进行中">进行中</option>
                <option value="已结营">已结营</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">运营负责人</label>
              <input
                value={campForm.opsOwnerName}
                onChange={(e) => setCampForm({ ...campForm, opsOwnerName: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          {campEditMode === "create" && (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              将自动载入 FY27 四天课表（播种→破土→含苞→绽放）与三次积分兑换窗口。
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCampModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? "保存中..." : "保存"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 拉新师入营 */}
      <ModalPortal open={showEnroll} onClose={() => setShowEnroll(false)} maxWidth="max-w-lg">
        <form onSubmit={handleEnroll} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold text-slate-900">批量拉新师入营</h2>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">分配战队</label>
              <select
                value={enrollTeam}
                onChange={(e) => setEnrollTeam(e.target.value)}
                className="input-refined w-full px-3 py-2"
              >
                {TEAM_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-end gap-2 pb-2 cursor-pointer text-slate-700 font-semibold">
              <input
                type="checkbox"
                checked={enrollMoveStage}
                onChange={(e) => setEnrollMoveStage(e.target.checked)}
              />
              <span>「待入职」自动转「岗前培训中」</span>
            </label>
          </div>
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {(data?.eligibleTeachers || []).length === 0 ? (
              <div className="py-6 text-center text-slate-400">
                暂无可入营新师（待入职 / 岗前培训中 / 项目试用期 / 独立阶段 且未入本营）
              </div>
            ) : (
              data!.eligibleTeachers.map((t) => (
                <label
                  key={t.id}
                  className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 cursor-pointer hover:border-indigo-300"
                >
                  <input
                    type="checkbox"
                    checked={enrollIds.includes(t.id)}
                    onChange={(e) =>
                      setEnrollIds((prev) =>
                        e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)
                      )
                    }
                  />
                  <span className="font-bold text-slate-800">{t.name}</span>
                  <span className="text-slate-400">
                    {t.project} · {t.stage}
                    {t.mentorName ? ` · 导师 ${t.mentorName}` : ""}
                  </span>
                </label>
              ))
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowEnroll(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy || enrollIds.length === 0}
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? "入营中..." : `确认入营（${enrollIds.length}）`}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 录入积分 */}
      <ModalPortal open={showPointForm} onClose={() => setShowPointForm(false)} maxWidth="max-w-md">
        <form onSubmit={handleAddPoints} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold text-slate-900">录入营期积分</h2>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">营员</label>
            <select
              required
              value={pointForm.teacherId}
              onChange={(e) => setPointForm({ ...pointForm, teacherId: e.target.value })}
              className="input-refined w-full px-3 py-2"
            >
              <option value="">请选择营员</option>
              {enrollments.map((e) => (
                <option key={e.teacherId} value={e.teacherId}>
                  {e.teacherName}（{e.teamName}）
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">积分类别</label>
              <select
                value={pointForm.category}
                onChange={(e) => setPointForm({ ...pointForm, category: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                {ONBOARDING_POINT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">分值（正整数）</label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={pointForm.points}
                onChange={(e) => setPointForm({ ...pointForm, points: Number(e.target.value) })}
                className="input-refined w-full px-3 py-2 font-bold"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">加分事由</label>
            <input
              value={pointForm.reason}
              onChange={(e) => setPointForm({ ...pointForm, reason: e.target.value })}
              placeholder="如：Day2 作业按时完成 / 课堂游戏积极互动"
              className="input-refined w-full px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPointForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? "提交中..." : "确认加分"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 创建听课任务 */}
      <ModalPortal open={showObsForm} onClose={() => setShowObsForm(false)} maxWidth="max-w-md">
        <form onSubmit={handleCreateObs} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold text-slate-900">创建周末入班听课任务</h2>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">听课新师</label>
            <select
              required
              value={obsForm.teacherId}
              onChange={(e) => setObsForm({ ...obsForm, teacherId: e.target.value })}
              className="input-refined w-full px-3 py-2"
            >
              <option value="">请选择营员</option>
              {enrollments.map((e) => (
                <option key={e.teacherId} value={e.teacherId}>
                  {e.teacherName}（{e.teacherProject}）
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">听课日期</label>
              <input
                type="date"
                required
                value={obsForm.observeDate}
                onChange={(e) => setObsForm({ ...obsForm, observeDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">课程类型</label>
              <select
                value={obsForm.courseType}
                onChange={(e) => setObsForm({ ...obsForm, courseType: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="常规课">常规课</option>
                <option value="体验课">体验课</option>
                <option value="家长会">家长会</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">校区</label>
              <input
                value={obsForm.campus}
                onChange={(e) => setObsForm({ ...obsForm, campus: e.target.value })}
                placeholder="如：海淀中关村校区"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">被听课教师</label>
              <input
                required
                value={obsForm.observedTeacher}
                onChange={(e) => setObsForm({ ...obsForm, observedTeacher: e.target.value })}
                placeholder="资深教师姓名"
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowObsForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? "创建中..." : "创建任务"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 提交听课心得 */}
      <ModalPortal
        open={Boolean(reflectionTask)}
        onClose={() => setReflectionTask(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmitReflection} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold text-slate-900">提交听课心得</h2>
          {reflectionTask && (
            <p className="text-slate-500">
              {reflectionTask.observeDate} · 听 {reflectionTask.observedTeacher}（
              {reflectionTask.courseType}）
            </p>
          )}
          <textarea
            rows={5}
            required
            value={reflectionText}
            onChange={(e) => setReflectionText(e.target.value)}
            placeholder="记录课堂观察收获：导入方式、指令口令、互动激励、家长沟通细节与自己的落地计划..."
            className="input-refined w-full px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReflectionTask(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? "提交中..." : "提交给导师确认"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 导师确认听课 */}
      <ModalPortal
        open={Boolean(confirmTask)}
        onClose={() => setConfirmTask(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmObs} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold text-slate-900">导师确认听课任务</h2>
          {confirmTask && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
              <div className="font-bold text-slate-800">
                {confirmTask.teacherName} · {confirmTask.observeDate} · 听{" "}
                {confirmTask.observedTeacher}
              </div>
              <div className="text-slate-600 leading-relaxed">{confirmTask.reflection}</div>
            </div>
          )}
          <textarea
            rows={3}
            value={confirmForm.mentorComment}
            onChange={(e) => setConfirmForm({ ...confirmForm, mentorComment: e.target.value })}
            placeholder="导师确认意见（选填）..."
            className="input-refined w-full px-3 py-2"
          />
          <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-semibold">
            <input
              type="checkbox"
              checked={confirmForm.awardPoints}
              onChange={(e) => setConfirmForm({ ...confirmForm, awardPoints: e.target.checked })}
            />
            <span>确认后奖励 +5 分（课堂表现与游戏）</span>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmTask(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy ? "确认中..." : "确认完成"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 兑换商品 */}
      <ModalPortal
        open={Boolean(redeemTarget)}
        onClose={() => setRedeemTarget(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRedeem} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold text-slate-900">
            兑换「{redeemTarget?.name}」
          </h2>
          {redeemTarget && (
            <p className="text-slate-500">
              单价 {redeemTarget.unitCost} 分
              {redeemTarget.minEarned > 0 ? ` · 需累计获得 ≥ ${redeemTarget.minEarned} 分` : ""} ·{" "}
              {redeemTarget.note}
            </p>
          )}
          {canManage && (
            <div>
              <label className="block font-semibold text-slate-600 mb-1">兑换营员</label>
              <select
                required
                value={redeemForm.teacherId}
                onChange={(e) => setRedeemForm({ ...redeemForm, teacherId: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">请选择营员</option>
                {enrollments.map((e) => (
                  <option key={e.teacherId} value={e.teacherId}>
                    {e.teacherName}（可用 {e.availablePoints} 分 / 累计 {e.totalEarned} 分）
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">数量</label>
              <input
                type="number"
                min={1}
                step={1}
                required
                disabled={redeemTarget?.key === "pass_card" || redeemTarget?.key === "yue_1v1"}
                value={
                  redeemTarget?.key === "pass_card" || redeemTarget?.key === "yue_1v1"
                    ? 1
                    : redeemForm.quantity
                }
                onChange={(e) =>
                  setRedeemForm({ ...redeemForm, quantity: Math.max(1, Number(e.target.value) || 1) })
                }
                className="input-refined w-full px-3 py-2 font-bold disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">兑换窗口</label>
              <select
                value={redeemForm.windowLabel}
                onChange={(e) => setRedeemForm({ ...redeemForm, windowLabel: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                {windows.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <input
            value={redeemForm.note}
            onChange={(e) => setRedeemForm({ ...redeemForm, note: e.target.value })}
            placeholder="备注（选填）"
            className="input-refined w-full px-3 py-2"
          />
          <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-900 font-bold">
            本次消耗：
            {redeemTarget
              ? redeemTarget.unitCost *
                (redeemTarget.key === "pass_card" || redeemTarget.key === "yue_1v1"
                  ? 1
                  : redeemForm.quantity)
              : 0}{" "}
            分
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRedeemTarget(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={
                busy ||
                !redemptionActorId ||
                (redeemTarget ? redeemBlocked(redeemTarget.key, redemptionActorId) : false)
              }
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy
                ? "兑换中..."
                : redeemTarget && redeemBlocked(redeemTarget.key, redemptionActorId)
                  ? "已持有该商品"
                  : "确认兑换"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {isTrainee && myEnrollment && (
        <div className="text-center text-[11px] text-slate-400">
          想查看个人成长全景？
          <Link href="/my-growth" className="text-indigo-600 hover:underline font-semibold ml-1">
            前往「我的成长」
          </Link>
        </div>
      )}
    </PageWrapper>
  );
}
