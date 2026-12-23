"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CohortBadge, ProjectBadge, ScopeFilterBar, useScopedFilters } from "@/components/ui/ScopeBadges";
import Link from "next/link";
import {
  Award,
  BookOpenCheck,
  CalendarCheck,
  CheckCircle2,
  Coins,
  Flower2,
  Flame,
  Gift,
  Hourglass,
  Info,
  Leaf,
  MessagesSquare,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Sprout,
  Sunrise,
  Ticket,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { displayStageLabel } from "@/lib/ui-copy";
import { CohortPicker } from "@/components/ui/CohortPicker";
import type { CohortPickerOption } from "@/lib/cohort-picker";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import {
  BentoCard,
  EmptyState,
  ScoreStepper,
  SegmentedTabs,
  SelectField,
  SmoothDisclosure,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import {
  PROJECTS,
  DEFAULT_ONBOARDING_SCHEDULE,
  ONBOARDING_AWARD_TAGS,
  ONBOARDING_POINT_CATEGORIES,
  OnboardingScheduleDay,
  OnboardingRedemptionItem,
} from "@/lib/domain";

import { attendanceDate } from "@/lib/camp-attendance";
import { businessDate } from "@/lib/retention";
import { DailyAttendancePanel } from "@/components/onboarding-camp/DailyAttendancePanel";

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
  participation: string;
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
  isMine: boolean;
  judgeUnverified: boolean;
  demoScore: number;
  serviceScore: number;
  totalScore: number;
  awardTag: string;
  strengths: string;
  improvements: string;
}

type CampReceipt = { enrolled?: number; unchanged?: number; skipped?: number; recipient?: string; camp?: { id?: string } };

interface CampData {
  ownOnly: boolean;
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

function contestDraft(teacherId = "", mine?: ContestScoreRow) {
  return {
    teacherId, lessonTopic: mine?.lessonTopic ?? "结营试讲展示",
    demoScore: mine?.demoScore ?? ("" as const), serviceScore: mine?.serviceScore ?? ("" as const),
    awardTag: mine?.awardTag ?? "", strengths: mine?.strengths ?? "", improvements: mine?.improvements ?? "",
  };
}

const TABS = [
  { key: "roster", label: "全员参训总表", icon: Users },
  { key: "schedule", label: "课表与签到", icon: CalendarCheck },
  { key: "contest", label: "结营赛课", icon: Award },
  { key: "overview", label: "总览统计", icon: Trophy },
  { key: "rewards", label: "积分兑换（选配）", icon: ShoppingBag },
] as const;

const TEAM_OPTIONS = ["笃行一队", "笃行二队", "蓄力一队", "蓄力二队"];

/** 听课确认暖心话术：一键填入导师确认意见，肯定新师的观察与复盘 */
const OBS_WARM_COMMENTS = [
  "听课笔记很用心，抓住了课堂互动节奏的核心！",
  "观察视角很到位，下周可以把这一招试着融入自己的试讲里",
  "认真复盘值得点赞，有问题随时约我一对一磨课",
] as const;

const JOURNEY_STEPS = [
  { dayKey: "day1", icon: Sprout, title: "播种", hint: "理念导入 · 导师双选" },
  { dayKey: "day2", icon: Sunrise, title: "破土", hint: "教学基础 · 课堂管控" },
  { dayKey: "day3", icon: Flower2, title: "含苞", hint: "家校沟通 · 续班逻辑" },
  { dayKey: "day4", icon: Sparkles, title: "绽放", hint: "赛课结营 · 积分兑换" },
] as const;

const CATALOG_ICONS: Record<string, typeof Gift> = {
  pass_card: Ticket,
  flower_set: Flower2,
  shell: Sparkles,
  leaf: Leaf,
  yue_1v1: MessagesSquare,
};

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
  const [configuredProjects, setConfiguredProjects] = useState<string[]>([]);
  const [campId, setCampId] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("roster");
  const [loadState, setLoadState] = useState<"loading" | "ready" | "denied" | "failed">("loading");
  const [refreshing, setRefreshing] = useState(false);
  const hasDataRef = useRef(false);
  const campRequest = useRef({ version: 0, target: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    reason?:string;
    onConfirm: (reason?:string) => Promise<boolean>;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const [correction, setCorrection] = useState<{
    campId:string; teacherId:string; dayKey:string; name:string; day:string; previousStatus:string; status:string; reason:string;
  } | null>(null);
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
    startDate: businessDate(),
    endDate: new Date(Date.parse(businessDate()) + 3 * 86400000).toISOString().slice(0,10),
    status: "进行中",
    opsOwnerName: "",
  });
  const [showEnroll, setShowEnroll] = useState(false);
  const [enrollIds, setEnrollIds] = useState<string[]>([]);
  const [enrollTeam, setEnrollTeam] = useState(TEAM_OPTIONS[0]);
  const [enrollSearch, setEnrollSearch] = useState("");
  const [enrollStageFilter, setEnrollStageFilter] = useState<"all" | "pending" | "onboarded">("all");

  const [attendanceSearch, setAttendanceSearch] = useState("");
  const [attendancePage, setAttendancePage] = useState(1);
  const [leaderboardSearch, setLeaderboardSearch] = useState("");
  const [leaderboardPage, setLeaderboardPage] = useState(1);
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterTeam, setRosterTeam] = useState("全部");
  const [rewardsView, setRewardsView] = useState<"points" | "redemptions">("points");
  const [showBatchCheckin, setShowBatchCheckin] = useState(false);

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
  const [obsComment, setObsComment] = useState<Record<string, string>>({});
  const [confirmForm, setConfirmForm] = useState({ awardPoints: false });

  const [redeemTarget, setRedeemTarget] = useState<OnboardingRedemptionItem | null>(null);
  const [redeemForm, setRedeemForm] = useState({
    teacherId: "",
    quantity: 1,
    windowLabel: "",
    note: "",
  });

  const [contestForm, setContestForm] = useState(() => contestDraft());
  useEffect(() => { setContestForm(contestDraft()); }, [campId, user?.id]);

  const load = useCallback(
    async (targetCampId?: string) => {
      const qs = targetCampId ? `?campId=${encodeURIComponent(targetCampId)}` : "";
      const request = { version: campRequest.current.version + 1, target: targetCampId || "" };
      campRequest.current = request;
      if (!hasDataRef.current) {
        setLoadState("loading");
      } else {
        setRefreshing(true);
      }
      try {
        const [res, cfgRes] = await Promise.all([
          fetch(`/api/onboarding-camp${qs}`),
          fetch("/api/config").catch(() => null),
        ]);
        if (request !== campRequest.current) return;
        if (res.status === 401 || res.status === 403) {
          hasDataRef.current = false;
          setLoadState("denied");
          setRefreshing(false);
          return;
        }
        if (!res.ok) throw new Error("camp");
        const [d, cfg] = await Promise.all([
          res.json() as Promise<CampData>,
          cfgRes?.ok ? cfgRes.json().catch(() => null) as Promise<{ projects?: string[] } | null> : null,
        ]);
        if (request !== campRequest.current) return;
        if (!d || !Array.isArray(d.camps)) throw new Error("camp");
        if (Array.isArray(cfg?.projects) && cfg.projects.length > 0) {
          setConfiguredProjects(cfg.projects);
        }
        hasDataRef.current = true;
        setData(d);
        if (d.ownOnly) {
          setTab((prev) => (prev === "roster" || prev === "overview" ? "schedule" : prev));
        }
        setCampId(d.activeCamp?.id || "");
        setLoadState("ready");
      } catch {
        if (request === campRequest.current) {
          if (!hasDataRef.current) {
            setLoadState("failed");
          } else {
            setErr("刷新失败，已保留当前页面内容，请稍后重试。");
          }
        }
      } finally {
        if (request === campRequest.current) {
          setRefreshing(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setEnrollIds([]);
  }, [campId]);

  useEffect(() => {
    setRosterSearch("");
    setRosterTeam("全部");
    setRewardsView("points");
  }, [campId]);

  useEffect(() => {
    if (!showEnroll) {
      setEnrollIds([]);
      return;
    }
    setEnrollSearch("");
    setEnrollStageFilter("all");
  }, [showEnroll]);

  const post = async (
    payload: Record<string, unknown>,
    okMsg: string | ((d: CampReceipt) => string),
    resolveNextCampId?: (d: CampReceipt) => string | undefined
  ): Promise<boolean> => {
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
      setMsg(typeof okMsg === "string" ? okMsg : okMsg(d));
      const nextCampId = resolveNextCampId ? resolveNextCampId(d) : campId;
      await load(nextCampId);
      return true;
    } catch {
      setErr("未收到操作结果，请先刷新核对，避免重复提交。");
      return false;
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
    } catch {
      setErr("网络请求失败，请稍后重试");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const del = async (type: string, id: string, okMsg: string, reason?:string) => {
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch(
        `/api/onboarding-camp?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`,
        { method:"DELETE", ...(reason ? {headers:{"Content-Type":"application/json"},body:JSON.stringify({reason})} : {}) }
      );
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "删除失败");
        return false;
      }
      setMsg(`已删除${okMsg}`);
      await load(type === "camp" ? "" : campId);
      return true;
    } catch {
      setErr("网络请求失败，请稍后重试");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const requestDelete = (type: "camp" | "point_log" | "contest_score", id: string, label: string, target: string) => {
    setErr("");
    setConfirmModal({
      title: `确认删除${label}？`,
      description: `将删除${label}「${target}」。删除后不可恢复。`,
      confirmLabel: "确认删除",
      reason: type !== "camp" && data?.activeCamp?.status === "已结营" ? "" : undefined,
      onConfirm: reason => del(type, id, label, reason),
    });
  };

  const closeConfirmation = () => {
    if (busy) return;
    setErr("");
    setConfirmModal(null);
  };

  const submitConfirmation = async () => {
    if (!confirmModal || busy) return;
    try {
      if (confirmModal.reason != null && !confirmModal.reason.trim()) {setErr("请填写更正原因。");return;}
      if (await confirmModal.onConfirm(confirmModal.reason)) setConfirmModal(null);
    } catch {
      setErr("无法确认操作结果，请刷新页面后查看。");
    }
  };

  const campers = data?.enrollments ?? [];
  const baseProjects = configuredProjects.length > 0 ? configuredProjects : PROJECTS;
  const availableProjects = data
    ? Array.from(new Set([...baseProjects, ...campers.map((e) => e.teacherProject).filter(Boolean)]))
    : [];
  const { project, setProject, resetScope } = useScopedFilters({
    userId: user?.id,
    allowedProjects: availableProjects,
    syncCohort: false,
    allProjectValue: "全部",
  });

  useEffect(() => {
    setAttendancePage(1);
  }, [attendanceSearch, campId, project]);

  useEffect(() => {
    setLeaderboardPage(1);
  }, [leaderboardSearch, campId, project]);

  if (loadState === "loading") {
    return <div role="status" className="py-12 text-center text-sm text-secondary">正在加载岗前训练营工作台…</div>;
  }
  if (loadState !== "ready") {
    return (
      <PageWrapper>
        <div className="rounded-xl p-4 surface-danger-soft">
          <p role="alert">{loadState === "denied" ? "目前无法查看岗前训练营，请检查登录状态或访问权限。" : "没能加载岗前训练营。已保留你选择的营期。"}</p>
          <button type="button" onClick={() => void load(campRequest.current.target)} className="btn-secondary mt-2 px-3 py-2">重新加载训练营</button>
        </div>
      </PageWrapper>
    );
  }

  const camp = data?.activeCamp || null;
  const schedule = parseSchedule(camp);
  const openCamp = camp?.status === "进行中";
  const today = businessDate();
  const windows = parseWindows(camp, data?.redemptionWindows || []);
  const campBadge = camp && (
    <CohortBadge kind="onboarding" name={camp.name} status={camp.status} showPrefix size="md"
      className="max-w-full !whitespace-normal break-all" />
  );
  const ownOnly = data?.ownOnly === true;
  const projectByTeacher = new Map(campers.map((e) => [e.teacherId, e.teacherProject]));
  const projectCounts = Object.fromEntries(availableProjects.map((p) => [p, 0]));
  for (const e of campers) projectCounts[e.teacherProject] = (projectCounts[e.teacherProject] ?? 0) + 1;
  const inProject = ({ teacherId }: { teacherId: string }) =>
    ownOnly || project === "全部" || projectByTeacher.get(teacherId) === project;
  const enrollments = campers.filter(inProject);
  const observations = data?.observations.filter(inProject) ?? [];
  const personalLeaderboard = data?.personalLeaderboard.filter(inProject) ?? [];
  const pointLogs = data?.pointLogs.filter(inProject) ?? [];
  const redemptions = data?.redemptions.filter(inProject) ?? [];
  const contestScores = data?.contestScores.filter(inProject) ?? [];
  const teams = new Map<string, { totalEarned: number; memberCount: number }>();
  for (const e of ownOnly ? [] : enrollments) {
    const team = teams.get(e.teamName) ?? { totalEarned: 0, memberCount: 0 };
    team.totalEarned += e.totalEarned;
    team.memberCount++;
    teams.set(e.teamName, team);
  }
  const teamLeaderboard = Array.from(teams, ([teamName, team]) => ({
    teamName, ...team, avgEarned: Number((team.totalEarned / team.memberCount).toFixed(1)),
  })).sort((a, b) => b.totalEarned - a.totalEarned);
  const totalEarnedAll = enrollments.reduce((sum, e) => sum + e.totalEarned, 0);
  const passCardHolders = enrollments.filter((e) => e.hasPassCard).length;
  const confirmedObservations = observations.filter((o) => o.status === "已确认").length;
  const myEnrollment = enrollments.find((e) => e.teacherId === myTeacherId) || null;
  const catalog = data?.redemptionCatalog || [];
  const redemptionActorId = isTrainee && !canManage ? myTeacherId : redeemForm.teacherId;
  const activeRedemptions = (data?.redemptions || []).filter((r) => r.status !== "已撤销");
  const hasActiveYue1v1 = (teacherId: string) =>
    activeRedemptions.some((r) => r.teacherId === teacherId && r.itemKey === "yue_1v1");
  const holdsPassCard = (teacherId: string) =>
    Boolean(campers.find((e) => e.teacherId === teacherId)?.hasPassCard) ||
    activeRedemptions.some((r) => r.teacherId === teacherId && r.itemKey === "pass_card");
  const redeemBlocked = (itemKey: string, teacherId: string) =>
    (itemKey === "pass_card" && holdsPassCard(teacherId)) ||
    (itemKey === "yue_1v1" && hasActiveYue1v1(teacherId));

  const campCohortOptions: CohortPickerOption[] = (data?.camps || []).map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    startDate: c.startDate,
    endDate: c.endDate,
  }));

  const PAGE_SIZE = 15;

  // 今日出勤：仅当课表能对应到北京时间当天，才开放一键全员签到
  const todaySchedule = camp
    ? schedule.find((d) => attendanceDate(camp, schedule, d.dayKey) === today)
    : undefined;
  const todayDayKey = todaySchedule?.dayKey || "";
  const pendingTodayCheckins =
    canManage && openCamp && todayDayKey
      ? enrollments.filter(
          (e) =>
            e.status === "在营" &&
            (!e.attendance[todayDayKey] || e.attendance[todayDayKey] === "待签到")
        )
      : [];
  const canBatchCheckin = pendingTodayCheckins.length > 0;

  const attendanceKeyword = attendanceSearch.trim().toLowerCase();
  const filteredAttendance = attendanceKeyword
    ? enrollments.filter(
        (e) =>
          e.teacherName.toLowerCase().includes(attendanceKeyword) ||
          e.teamName.toLowerCase().includes(attendanceKeyword)
      )
    : enrollments;
  const attendanceTotalPages = Math.max(1, Math.ceil(filteredAttendance.length / PAGE_SIZE));
  const safeAttendancePage = Math.min(attendancePage, attendanceTotalPages);
  const pagedAttendance = filteredAttendance.slice(
    (safeAttendancePage - 1) * PAGE_SIZE,
    safeAttendancePage * PAGE_SIZE
  );

  const leaderboardRows = personalLeaderboard.map((p, idx) => ({ ...p, rank: idx + 1 }));
  const leaderboardKeyword = leaderboardSearch.trim().toLowerCase();
  const filteredLeaderboard = leaderboardKeyword
    ? leaderboardRows.filter(
        (p) =>
          p.teacherName.toLowerCase().includes(leaderboardKeyword) ||
          p.teamName.toLowerCase().includes(leaderboardKeyword)
      )
    : leaderboardRows;
  const leaderboardTotalPages = Math.max(1, Math.ceil(filteredLeaderboard.length / PAGE_SIZE));
  const safeLeaderboardPage = Math.min(leaderboardPage, leaderboardTotalPages);
  const pagedLeaderboard = filteredLeaderboard.slice(
    (safeLeaderboardPage - 1) * PAGE_SIZE,
    safeLeaderboardPage * PAGE_SIZE
  );

  const rosterKeyword = rosterSearch.trim().toLowerCase();
  const rosterTeams = Array.from(
    new Set(campers.map((e) => e.teamName).filter((name) => Boolean(name)))
  );
  const filteredRoster = enrollments.filter((e) => {
    if (rosterTeam !== "全部" && e.teamName !== rosterTeam) return false;
    if (!rosterKeyword) return true;
    return (
      e.teacherName.toLowerCase().includes(rosterKeyword) ||
      e.teamName.toLowerCase().includes(rosterKeyword) ||
      (e.mentorName || "").toLowerCase().includes(rosterKeyword)
    );
  });

  const enrollKeyword = enrollSearch.trim().toLowerCase();
  const filteredEligibleTeachers = (data?.eligibleTeachers || [])
    .filter((t) => {
      if (enrollStageFilter === "pending" && t.stage !== "待入职") return false;
      if (
        enrollStageFilter === "onboarded" &&
        !["项目试用期", "独立阶段"].includes(t.stage)
      ) {
        return false;
      }
      if (!enrollKeyword) return true;
      return [t.name, t.project, t.mentorName, t.targetCampus, t.stage].some((v) =>
        v?.toLowerCase().includes(enrollKeyword)
      );
    })
    .sort((a, b) => {
      const aPending = a.stage === "待入职" ? 0 : 1;
      const bPending = b.stage === "待入职" ? 0 : 1;
      return aPending - bPending;
    });

  const selectAllFilteredEnroll = () => {
    const ids = filteredEligibleTeachers.map((t) => t.id);
    const allSelected = ids.length > 0 && ids.every((id) => enrollIds.includes(id));
    setEnrollIds((prev) =>
      allSelected
        ? prev.filter((id) => !ids.includes(id))
        : Array.from(new Set([...prev, ...ids]))
    );
  };

  const handleBatchCheckin = async () => {
    if (busy || !todayDayKey || pendingTodayCheckins.length === 0) return;
    setBusy(true);
    setMsg("");
    setErr("");
    let succeeded = 0;
    let failed = 0;
    try {
      for (const e of pendingTodayCheckins) {
        try {
          const res = await fetch("/api/onboarding-camp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "mark_attendance",
              campId,
              teacherId: e.teacherId,
              dayKey: todayDayKey,
              status: "已签到",
              previousStatus: "待签到",
            }),
          });
          if (res.ok) succeeded += 1;
          else failed += 1;
        } catch {
          failed += 1;
        }
      }
      if (succeeded > 0) {
        setMsg(
          `今日已为 ${succeeded} 位营员签到，每人计 5 分。${
            failed > 0 ? `另有 ${failed} 位未能签到，请刷新后单独处理。` : ""
          }`
        );
      } else {
        setErr("本次没能完成签到，请刷新核对课表与名单后重试。");
      }
      setShowBatchCheckin(false);
      await load(campId);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCamp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const ok =
      campEditMode === "create"
        ? await post(
            { action: "create_camp", ...campForm },
            "营期已创建",
            (d) => d.camp?.id || campId
          )
        : await patch({ action: "update_camp", campId, ...campForm }, "营期已更新");
    if (ok) setShowCampModal(false);
  };

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const ok = await post(
      {
        action: "enroll_teachers",
        campId,
        teacherIds: enrollIds,
        teamName: enrollTeam,
      },
      ({ enrolled, unchanged, skipped }) =>
        [enrolled, unchanged, skipped].every(n => Number.isSafeInteger(n))
          ? `新增入营 ${enrolled} 人，已在本期 ${unchanged} 人，未处理 ${skipped} 人。${skipped ? "请刷新核对名单和权限。" : ""}`
          : "已收到入营回复，请核对本期名单。"
    );
    if (ok) {
      setShowEnroll(false);
      setEnrollIds([]);
    }
  };

  const handleCheckin = async (teacherId: string, dayKey: string) => {
    await post(
      { action: "mark_attendance", campId, teacherId, dayKey, status: "已签到", previousStatus:"待签到" },
      "签到已确认，同一天只计一次出勤积分。"
    );
  };

  const handleAddPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!enrollments.some((item) => item.teacherId === pointForm.teacherId)) {
      setErr("请在当前筛选项目中选择营员");
      return;
    }
    const ok = await post({ action: "add_points", campId, ...pointForm }, "积分已录入");
    if (ok) {
      setShowPointForm(false);
      setPointForm({ teacherId: "", category: "作业完成", points: 5, reason: "" });
    }
  };

  const handleCreateObs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!enrollments.some((item) => item.teacherId === obsForm.teacherId)) {
      setErr("请在当前筛选项目中选择营员");
      return;
    }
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
    if (busy || !reflectionTask) return;
    const ok = await post(
      {
        action: "submit_observation_reflection",
        taskId: reflectionTask.id,
        reflection: reflectionText,
      },
      ({ recipient }) => recipient === "mentor" ? "听课心得已提交，已发到带教导师的站内待办。"
        : recipient === "mentor_supervisor" ? "听课心得已提交，已转到导师主管的站内待办。"
        : "听课心得已提交，等待确认。"
    );
    if (ok) {
      setReflectionTask(null);
      setReflectionText("");
    }
  };

  const handleConfirmObs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !confirmTask) return;
    const ok = await post(
      {
        action: "confirm_observation",
        taskId: confirmTask.id,
        mentorComment: obsComment[confirmTask.id] ?? "",
        awardPoints: confirmForm.awardPoints,
      },
      "听课任务已确认"
    );
    if (ok) {
      setConfirmTask(null);
      setConfirmForm({ awardPoints: false });
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !redeemTarget) return;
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

  const { demoScore, serviceScore } = contestForm;
  const contestTotal = demoScore === "" || serviceScore === "" ||
    demoScore < 0 || demoScore > 100 || serviceScore < 0 || serviceScore > 100
    ? null : Number((demoScore * 0.6 + serviceScore * 0.4).toFixed(1));
  const myScore = (id: string) => contestScores.find(s => s.teacherId === id && s.isMine);
  const handleContestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!enrollments.some((e) => e.teacherId === contestForm.teacherId)) {
      setErr("请在当前项目中选择营员");
      return;
    }
    if (contestTotal === null) {
      setErr("请分别填写展课和磨课服务分，分数须在 0–100 之间，可以填 0。");
      return;
    }
    const ok = await post(
      { action: "submit_contest_score", campId, ...contestForm },
      "已保存你的赛课评分。重新选择这位营员，可修改自己的评分。"
    );
    if (ok) setContestForm(contestDraft());
  };

  const contestRanking = enrollments
    .filter((e) => e.avgContestScore !== null)
    .sort((a, b) => (b.avgContestScore ?? 0) - (a.avgContestScore ?? 0));

  const openCreateCamp = () => {
    setErr("");
    setCampEditMode("create");
    setCampForm({
      name: "",
      startDate: businessDate(),
      endDate: new Date(Date.parse(businessDate()) + 3 * 86400000).toISOString().slice(0,10),
      status: "进行中",
      opsOwnerName: user?.name || "",
    });
    setShowCampModal(true);
  };

  return (
    <PageWrapper className="space-y-5">
      <div
        role="note"
        className="surface-brand-soft flex min-w-0 items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-5"
      >
        <Info className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden="true" />
        <p className="min-w-0 break-words">
          岗前训练营为可选专题活动，不作为入职与项目带教的前置条件；进行中与历史营期数据完整保留。
        </p>
      </div>

      {/* Hero + Camp Selector + 4-Day Journey */}
      <div className="hero-aurora p-6 lg:p-7 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <Flame className="w-6 h-6" aria-hidden="true" /> 岗前成长训练营
            </h1>
            <p className="text-sm text-white/85 mt-1">
              {camp && !openCamp ? "本期已结营。可以查看记录，不再安排新活动、提交听课、加分或兑换。" :
                "选择岗前营期，查看课表、签到、兑换和赛课成绩。入营和参训不会代办入职。"}
            </p>
          </div>
          {camp && (
            <div className="bg-(--surface-card)/12 border border-white/20 rounded-2xl px-4 py-3 text-xs space-y-1.5">
              {campBadge}
              <div className="text-white/85">
                {camp.startDate} ~ {camp.endDate} · 运营负责人：{camp.opsOwnerName || "待指定"}
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold ${
                  camp.status === "进行中"
                    ? "bg-(--surface-card) text-brand"
                    : "bg-(--surface-card)/20 border border-white/25 text-white"
                }`}
              >
                {camp.status === "进行中" ? "✓" : "◦"} {camp.status}
              </span>
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ownOnly ? { icon: Users, label: "我的战队", value: myEnrollment?.teamName || "待安排" }
              : { icon: Users, label: "可见营员", value: `${enrollments.length} 人` },
            { icon: Coins, label: "累计获得", value: `${totalEarnedAll} 分` },
            ownOnly ? { icon: Ticket, label: "我的 PASS 卡", value: myEnrollment?.hasPassCard ? "已持有" : "暂无" }
              : { icon: Ticket, label: "PASS 卡持有", value: `${passCardHolders} 人` },
            { icon: CheckCircle2, label: "已确认听课", value: `${confirmedObservations} 次` },
          ].map((m) => (
            <div key={m.label} className="rounded-xl border border-white/20 bg-(--surface-card)/10 px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white/75">
                <m.icon className="w-3.5 h-3.5" aria-hidden="true" /> {m.label}
              </div>
              <div className="mt-0.5 text-lg font-extrabold tabular-nums">{m.value}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-5">
          <CohortPicker
            cohorts={campCohortOptions}
            value={campId}
            onChange={(nextId) => load(nextId)}
            allowAll={false}
            projectFilter="全部"
            ariaLabel="切换岗前营期"
            placeholder="搜营期名称（如 秋季二期）或日期"
            emptyText="未找到匹配的岗前营期，可尝试输入营期名称或开营日期。"
            selectLabel="请选择岗前营期"
          />
          {refreshing && (
            <span role="status" className="text-[11px] font-semibold text-white/85">
              正在更新…
            </span>
          )}
          {(data?.camps || []).length === 0 && (
            <span className="text-xs font-semibold text-white/85">
              暂无岗前营期，可先新建一个营期。
            </span>
          )}
          {canManage && (
            <>
              <button
                type="button"
                onClick={openCreateCamp}
                className="px-3 py-2 rounded-xl bg-(--surface-card) text-brand text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-(--surface-card)/85"
              >
                <Plus className="w-3.5 h-3.5" /> 新建岗前营期
              </button>
              {camp && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setErr("");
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
                    className="px-3 py-2 rounded-xl bg-(--surface-card)/15 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-(--surface-card)/25"
                  >
                    <Pencil className="w-3.5 h-3.5" /> 编辑岗前营期
                  </button>
                  <button
                    type="button"
                    disabled={camp.status === "已结营"}
                    onClick={() => { setErr(""); setShowEnroll(true); }}
                    className="px-3 py-2 rounded-xl bg-(--warm-color) text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-(--warm-color)/85 disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> {camp.status === "已结营" ? "已结营" : "添加新师入营"}
                  </button>
                </>
              )}
            </>
          )}
        </div>

        {/* Dynamic Journey stepper matched to current camp schedule */}
        {schedule.length > 0 && (
          <ol className="snap-strip gap-2.5 mt-5 lg:gap-3 lg:overflow-x-visible" aria-label={`共 ${schedule.length} 天营期旅程`}>
            {schedule.map((day, idx) => {
              const style = JOURNEY_STEPS[idx % JOURNEY_STEPS.length];
              const Icon = style.icon;
              return (
                <React.Fragment key={day.dayKey}>
                  {idx > 0 && (
                    <li
                      aria-hidden="true"
                      className="mt-[1.85rem] hidden w-3 -mx-1.5 self-start border-t-2 border-dashed border-white/40 lg:block"
                    />
                  )}
                  <li className="min-w-[13.5rem] max-w-[80vw] rounded-2xl border border-white/20 bg-(--surface-card)/10 px-3.5 py-3 lg:min-w-0 lg:flex-1 lg:text-center">
                    <div className="flex items-center gap-2.5 lg:flex-col lg:gap-2">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-white/35 bg-[color-mix(in_oklab,white_22%,var(--brand-color))] shadow-sm lg:mx-auto">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 lg:w-full">
                        <div className="text-sm font-extrabold leading-tight">
                          {day.title || `第 ${idx + 1} 天`}
                          <span className="ml-1.5 text-[10px] font-semibold text-white/70">
                            {day.dateLabel ? `${day.dateLabel}` : `第 ${idx + 1} 天`}
                          </span>
                        </div>
                        <div className="text-[11px] leading-snug text-white/85 mt-0.5">
                          {day.theme || style.hint}
                        </div>
                      </div>
                    </div>
                  </li>
                </React.Fragment>
              );
            })}
          </ol>
        )}
      </div>

      {err && !confirmModal && !showBatchCheckin && (
        <div role="alert" className="surface-danger-soft p-3 rounded-xl border text-xs font-semibold">
          {err}
        </div>
      )}
      {msg && (
        <div role="status" className="surface-growth-soft p-3 rounded-xl border text-xs font-semibold">
          {msg}
        </div>
      )}

      {!camp ? (
        <BentoCard padding="none">
          <EmptyState
            illustration="garden"
            title="还没有岗前营期"
            description={
              canManage
                ? "点击「新建岗前营期」，系统将自动载入 4 天课表与三次兑换窗口。"
                : "请等待师训运营团队开营并入营后，再来查看课表、积分与赛课信息。"
            }
            action={
              canManage ? (
                <button type="button" onClick={openCreateCamp} className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-bold cursor-pointer">
                  <Plus className="w-3.5 h-3.5 inline mr-1" /> 新建岗前营期
                </button>
              ) : undefined
            }
          />
        </BentoCard>
      ) : (
        <>
          {ownOnly ? (
            <p className="text-sm text-secondary">这里仅显示你自己的记录，积分和赛课成绩不作全营排名。</p>
          ) : (
            <div className="space-y-2.5">
              {project !== "全部" && (
                <div className="surface-brand-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs">
                  <span className="font-semibold">
                    当前按「{project}」项目筛选营员、积分与赛课记录
                  </span>
                  <button
                    type="button"
                    onClick={() => setProject("全部")}
                    className="btn-secondary px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    切回全部项目
                  </button>
                </div>
              )}
              <ScopeFilterBar
                projects={availableProjects} projectValue={project} projectCounts={projectCounts}
                onProjectChange={setProject} onResetAll={resetScope} allowCohortGroup={false}
              />
            </div>
          )}
          {/* Tabs */}
          <SegmentedTabs
            id="onboarding-camp-tabs"
            ariaLabel="岗前训练营模块"
            value={tab}
            onChange={setTab}
            options={TABS.filter(t => !ownOnly || (t.key !== "overview" && t.key !== "roster")).map((t) => ({
              value: t.key,
              label: t.label,
              icon: <t.icon className="w-3.5 h-3.5" aria-hidden="true" />,
            }))}
          />

          {/* 全员参训总表 */}
          {tab === "roster" && !ownOnly && (
            <BentoCard className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-bold">
                  <Users className="h-4 w-4 text-brand" aria-hidden="true" />
                  全员参训总表
                </h2>
                <span className="text-[11px] text-muted">
                  共 {filteredRoster.length} / {enrollments.length} 位营员 · 出勤列按当前营期日程动态生成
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
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    aria-label="搜索营员姓名、战队或导师"
                    placeholder="搜索营员姓名、战队或导师"
                    className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
                <SelectField
                  aria-label="按战队筛选营员"
                  value={rosterTeam}
                  onChange={(e) => setRosterTeam(e.target.value)}
                  wrapperClassName="max-w-full"
                  className="!w-auto max-w-full !py-1.5 text-xs font-medium"
                >
                  <option value="全部">全部战队</option>
                  {rosterTeams.map((team) => (
                    <option key={team} value={team}>
                      {team}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  aria-label="按项目筛选营员"
                  value={project}
                  onChange={(e) => setProject(e.target.value)}
                  wrapperClassName="max-w-full"
                  className="!w-auto max-w-full !py-1.5 text-xs font-medium"
                >
                  <option value="全部">全部项目</option>
                  {availableProjects.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </SelectField>
              </div>
              {enrollments.length === 0 ? (
                <EmptyState
                  compact
                  illustration="caught-up"
                  title="暂无营员"
                  description={canManage ? "点击「添加新师入营」批量入营" : "等待运营批量入营"}
                />
              ) : filteredRoster.length === 0 ? (
                <div className="surface-subtle rounded-xl border p-4 text-center text-xs text-secondary">
                  没有找到匹配的营员，可换一个姓名、战队或项目试试。
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-xs">
                    <thead>
                      <tr className="border-b border-(--border-subtle) text-left text-secondary">
                        <th className="py-2 pr-3 font-bold">姓名</th>
                        <th className="py-2 pr-3 font-bold">项目</th>
                        <th className="py-2 pr-3 font-bold">战队</th>
                        {schedule.map((day, idx) => (
                          <th key={day.dayKey} className="py-2 pr-3 text-center font-bold">
                            <span className="block">第 {idx + 1} 天</span>
                            <span className="block text-[10px] font-normal text-muted">
                              {attendanceDate(camp, schedule, day.dayKey) || "日期待核对"}
                            </span>
                          </th>
                        ))}
                        <th className="py-2 pr-3 text-right font-bold">总积分</th>
                        <th className="py-2 pr-3 text-center font-bold">已确认听课</th>
                        <th className="py-2 pr-3 text-right font-bold">赛课均分</th>
                        <th className="py-2 font-bold">奖项</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRoster.map((e) => (
                        <tr key={e.id} className="border-b border-(--border-subtle) last:border-b-0">
                          <td className="py-2.5 pr-3">
                            <Link
                              href={`/teachers/${e.teacherId}`}
                              className="font-bold text-(--page-text) hover:text-brand hover:underline"
                            >
                              {e.teacherName}
                            </Link>
                          </td>
                          <td className="py-2.5 pr-3">
                            <ProjectBadge project={e.teacherProject} size="xs" />
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-secondary">{e.teamName}</td>
                          {schedule.map((day) => {
                            const status = e.attendance[day.dayKey] || "待签到";
                            return (
                              <td key={day.dayKey} className="py-2.5 pr-3 text-center">
                                {status === "已签到" ? (
                                  <StatusBadge
                                    tone="success"
                                    label="已签到"
                                    icon={<CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                                  />
                                ) : (
                                  <span
                                    className={
                                      status === "待签到"
                                        ? "text-muted"
                                        : "font-semibold text-(--warm-text)"
                                    }
                                  >
                                    {status}
                                  </span>
                                )}
                              </td>
                            );
                          })}
                          <td className="py-2.5 pr-3 text-right font-extrabold tabular-nums text-brand">
                            {e.totalEarned}
                          </td>
                          <td className="py-2.5 pr-3 text-center font-semibold tabular-nums">
                            {e.confirmedObservations}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
                            {e.avgContestScore == null ? "—" : e.avgContestScore}
                          </td>
                          <td className="py-2.5">
                            {e.contestAwards.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {e.contestAwards.map((award) => (
                                  <StatusBadge key={award} tone="warm" label={award} />
                                ))}
                              </div>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </BentoCard>
          )}

          {/* 课表与签到 */}
          {tab === "schedule" && (
            <div className="space-y-5">
              <DailyAttendancePanel
                campId={camp.id}
                campName={camp.name}
                enrollments={enrollments.map((e) => ({
                  teacherId: e.teacherId,
                  teacherName: e.teacherName,
                  teamName: e.teamName,
                  teacherProject: e.teacherProject,
                }))}
                canEdit={
                  openCamp &&
                  !ownOnly &&
                  (canManage ||
                    can("manage_teachers") ||
                    (isMentorRole && can("record_mentorship")))
                }
                readOnlyHint={
                  openCamp
                    ? "当前为只读查看：仅营期统筹、带教导师或人力可录入每日记录。"
                    : "本期已结营，每日记录保留为只读查看。"
                }
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {schedule.map((d, idx) => {
                  const journey = JOURNEY_STEPS[idx % JOURNEY_STEPS.length];
                  const JourneyIcon = journey.icon;
                  return (
                    <BentoCard key={d.dayKey} padding="sm" className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <StatusBadge
                          label={attendanceDate(camp,schedule,d.dayKey) || "日期待核对"}
                          tone="brand"
                          icon={<JourneyIcon className="w-3 h-3" aria-hidden="true" />}
                        />
                      </div>
                      <div className="font-extrabold text-sm">{d.title}</div>
                      <div className="text-xs text-secondary leading-relaxed">{d.theme}</div>
                      <div className="space-y-1 pt-1 border-t border-(--border-subtle)">
                        {(d.sessions || []).map((s) => (
                          <div key={s} className="text-[11px] text-secondary flex items-start gap-1.5">
                            <span className="text-brand mt-0.5" aria-hidden="true">•</span>
                            <span>{s}</span>
                          </div>
                        ))}
                      </div>
                    </BentoCard>
                  );
                })}
              </div>

              <BentoCard className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-sm flex items-center gap-1.5">
                    <CalendarCheck className="w-4 h-4 text-brand" aria-hidden="true" /> 每日出勤
                  </h2>
                  <span className="text-[11px] text-muted">
                    {!ownOnly && `共 ${enrollments.length} 位学员 · `}{openCamp ? "北京时间当天可自签，每天计 5 分。补签或更正请找营期统筹。" : "已结营。原出勤有误请找营期统筹核对。"}
                  </span>
                </div>
                {enrollments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-0 flex-1 sm:max-w-xs">
                      <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted" aria-hidden="true" />
                      <input
                        type="search"
                        value={attendanceSearch}
                        onChange={(e) => setAttendanceSearch(e.target.value)}
                        aria-label="搜索营员姓名或战队"
                        placeholder="搜索营员姓名或战队"
                        className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
                      />
                    </div>
                    {canBatchCheckin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setErr("");
                          setShowBatchCheckin(true);
                        }}
                        className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        一键今日全员签到（{pendingTodayCheckins.length} 人）
                      </button>
                    )}
                  </div>
                )}
                {enrollments.length === 0 ? (
                  <EmptyState
                    compact
                    illustration="caught-up"
                    title="暂无营员"
                    description={canManage ? "点击「添加新师入营」批量入营" : "等待运营批量入营"}
                  />
                ) : filteredAttendance.length === 0 ? (
                  <div className="surface-subtle rounded-xl border p-4 text-center text-xs text-secondary">
                    没有找到匹配的营员，可换一个姓名或战队试试。
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs min-w-[640px]">
                        <thead>
                          <tr className="text-left text-secondary border-b border-(--border-subtle)">
                            <th className="py-2 pr-3 font-bold">营员</th>
                            <th className="py-2 pr-3 font-bold">战队</th>
                            {schedule.map((d) => (
                              <th key={d.dayKey} className="py-2 pr-3 font-bold text-center">
                                {attendanceDate(camp,schedule,d.dayKey) || "日期待核对"}
                              </th>
                            ))}
                            <th className="py-2 font-bold text-center">PASS 卡</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pagedAttendance.map((e) => {
                            const self = isTrainee && e.teacherId === myTeacherId;
                            const canCheck = openCamp && e.status === "在营" && (canManage || self);
                            return (
                              <tr key={e.id} className="border-b border-(--border-subtle)">
                                <td className="py-2.5 pr-3">
                                  <div className="font-bold">{e.teacherName}</div>
                                  <div className="text-[10px] text-muted">
                                    <ProjectBadge project={e.teacherProject} size="xs" /> {e.participation || displayStageLabel(e.teacherStage)}
                                  </div>
                                </td>
                                <td className="py-2.5 pr-3 font-semibold text-secondary">{e.teamName}</td>
                                {schedule.map((d) => {
                                  const st = e.attendance[d.dayKey] || "待签到";
                                  const checked = st === "已签到";
                                  const date = attendanceDate(camp,schedule,d.dayKey);
                                  const correctable = canManage && !self && (st !== "待签到" || (openCamp && date && date <= today));
                                  return (
                                    <td key={d.dayKey} className="py-2.5 pr-3 text-center">
                                      {checked ? (
                                        <StatusBadge
                                          tone="success"
                                          label="已签到"
                                          icon={<CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
                                        />
                                      ) : canCheck && st === "待签到" && date === today ? (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => handleCheckin(e.teacherId, d.dayKey)}
                                          className="btn-secondary px-2.5 py-1 text-xs font-bold rounded-lg"
                                        >
                                          签到
                                        </button>
                                      ) : (
                                        <span className="text-muted">{st === "待签到" && !openCamp ? "未签到" : st}</span>
                                      )}
                                      {correctable && (
                                        <button type="button" className="block mx-auto mt-1 text-brand text-xs underline"
                                          disabled={busy} onClick={() => { setErr(""); setCorrection({
                                            campId, teacherId:e.teacherId, dayKey:d.dayKey, name:e.teacherName,
                                            day:date || d.title, previousStatus:st, status:checked ? "缺勤" : "已签到", reason:"",
                                          }); }}>
                                          {st === "待签到" ? date === today ? "登记" : "补记" : "更正"}
                                        </button>
                                      )}
                                    </td>
                                  );
                                })}
                                <td className="py-2.5 text-center">
                                  {e.hasPassCard ? (
                                    <StatusBadge tone="warm" label="已持有" icon={<Ticket className="w-3 h-3" aria-hidden="true" />} />
                                  ) : (
                                    <StatusBadge tone="neutral" label="未兑换" />
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {attendanceTotalPages > 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-secondary">
                        <span className="tabular-nums">
                          第 {(safeAttendancePage - 1) * PAGE_SIZE + 1}–{Math.min(safeAttendancePage * PAGE_SIZE, filteredAttendance.length)} 位 / 共 {filteredAttendance.length} 位
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={safeAttendancePage <= 1}
                            onClick={() => setAttendancePage((p) => Math.max(1, p - 1))}
                            className="btn-secondary !px-3 !py-1 text-xs font-semibold disabled:opacity-40"
                          >
                            上一页
                          </button>
                          <span className="font-semibold tabular-nums">
                            {safeAttendancePage} / {attendanceTotalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safeAttendancePage >= attendanceTotalPages}
                            onClick={() => setAttendancePage((p) => Math.min(attendanceTotalPages, p + 1))}
                            className="btn-secondary !px-3 !py-1 text-xs font-semibold disabled:opacity-40"
                          >
                            下一页
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </BentoCard>
            </div>
          )}

          {/* 周末入班听课 */}
          {tab === "schedule" && (
            <BentoCard className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-sm flex items-center gap-1.5">
                  <BookOpenCheck className="w-4 h-4 text-brand" aria-hidden="true" /> 周末入班听课任务（提交心得 → 等待确认）
                </h2>
                {openCamp && (canManage || isMentorRole) && enrollments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { setErr(""); setShowObsForm(true); }}
                    className="btn-primary-glow px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> 创建听课任务
                  </button>
                )}
              </div>
              {observations.length === 0 ? (
                <EmptyState
                  illustration="garden"
                  title="暂无听课任务"
                  description="运营或带教导师创建周末入班听课任务后，将在这里流转心得与确认。"
                />
              ) : (
                <div className="space-y-2.5">
                  {observations.map((o) => {
                    const mine = o.teacherId === myTeacherId;
                    const canConfirm =
                      canManage || (isMentorRole && can("record_mentorship"));
                    return (
                      <BentoCard key={o.id} tone="subtle" padding="sm" className="text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold">
                            {o.teacherName} → 听 {o.observedTeacher}（{o.courseType}）
                            <span className="ml-2 text-muted font-semibold">
                              {o.observeDate}
                              {o.campus ? ` · ${o.campus}` : ""}
                            </span>
                          </div>
                          <StatusBadge
                            label={o.status === "待导师确认" ? "等待确认" : o.status}
                            tone={
                              o.status === "已确认" ? "success" : o.status === "待导师确认" ? "warm" : "neutral"
                            }
                            icon={
                              o.status === "已确认" ? (
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              ) : o.status === "待导师确认" ? (
                                <Hourglass className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <BookOpenCheck className="w-3 h-3" aria-hidden="true" />
                              )
                            }
                          />
                        </div>
                        {o.reflection && (
                          <div className="text-secondary leading-relaxed">心得：{o.reflection}</div>
                        )}
                        {o.mentorComment && (
                          <div className="surface-brand-soft p-2 rounded-lg">
                            已确认（{o.confirmedBy} · {o.confirmedAt}）：{o.mentorComment}
                          </div>
                        )}
                        <div className="flex justify-end gap-2 pt-1">
                          {openCamp && o.status === "待完成" && (mine || canManage) && (
                            <button
                              type="button"
                              onClick={() => {
                                setErr("");
                                setReflectionTask(o);
                                setReflectionText(o.reflection || "");
                              }}
                              className="btn-primary-glow px-3 py-1.5 rounded-lg font-bold cursor-pointer"
                            >
                              提交听课心得
                            </button>
                          )}
                          {openCamp && o.status === "待导师确认" && canConfirm && (
                            <button
                              type="button"
                              onClick={() => {
                                setErr("");
                                setConfirmTask(o);
                                setConfirmForm({ awardPoints: false });
                              }}
                              className="btn-primary-glow px-3 py-1.5 rounded-lg font-bold cursor-pointer"
                            >
                              确认听课
                            </button>
                          )}
                        </div>
                      </BentoCard>
                    );
                  })}
                </div>
              )}
            </BentoCard>
          )}

          {tab === "schedule" && canManage && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border-subtle) pt-3">
              {campBadge}
              <button
                type="button"
                disabled={busy}
                onClick={() => requestDelete("camp", camp.id, "营期", camp.name)}
                className="inline-flex items-center gap-1.5 text-xs text-secondary hover:text-(--danger-text) px-3 py-2 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" /> 删除岗前营期
              </button>
            </div>
          )}

          {/* 总览统计 */}
          {tab === "overview" && !ownOnly && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {teamLeaderboard.length === 0 ? (
                  <BentoCard padding="none" className="col-span-full">
                    <EmptyState
                      illustration="caught-up"
                      title="暂无战队积分数据"
                      description="营员入营并获得积分后，战队榜将在这里点亮。"
                    />
                  </BentoCard>
                ) : (
                  teamLeaderboard.map((t, idx) => (
                    <BentoCard
                      key={t.teamName}
                      tone={idx === 0 ? "warm" : "default"}
                      className={`space-y-1.5 ${idx === 0 ? "ring-2 ring-(--warm-color)" : ""}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-sm flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-brand" aria-hidden="true" /> {t.teamName}
                        </span>
                        {idx === 0 && (
                          <StatusBadge
                            tone="warm"
                            label="领跑战队"
                            icon={<Trophy className="w-3 h-3" aria-hidden="true" />}
                          />
                        )}
                      </div>
                      <div className="text-2xl font-extrabold text-brand tabular-nums">
                        {t.totalEarned}
                        <span className="text-xs text-muted font-semibold ml-1">总分</span>
                      </div>
                      <div className="text-[11px] text-secondary">
                        {t.memberCount} 名队员 · 人均 {t.avgEarned} 分
                      </div>
                    </BentoCard>
                  ))
                )}
              </div>

              <BentoCard className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-sm flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-(--warm-color)" aria-hidden="true" /> 个人积分榜（当前可见范围）
                  </h2>
                  {openCamp && (canManage || (isMentorRole && can("record_mentorship"))) &&
                    enrollments.length > 0 && (
                      <button
                        type="button"
                        onClick={() => { setErr(""); setShowPointForm(true); }}
                        className="btn-primary-glow px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> 表扬加分
                      </button>
                    )}
                </div>
                {personalLeaderboard.length > 0 && (
                  <div className="relative min-w-0 sm:max-w-xs">
                    <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted" aria-hidden="true" />
                    <input
                      type="search"
                      value={leaderboardSearch}
                      onChange={(e) => setLeaderboardSearch(e.target.value)}
                      aria-label="搜索营员姓名或战队"
                      placeholder="搜索营员姓名或战队"
                      className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
                    />
                  </div>
                )}
                {personalLeaderboard.length === 0 ? (
                  <EmptyState
                    compact
                    illustration="caught-up"
                    title="暂无个人积分数据"
                    description="签到与作业加分后将在此汇总。"
                  />
                ) : filteredLeaderboard.length === 0 ? (
                  <div className="surface-subtle rounded-xl border p-4 text-center text-xs text-secondary">
                    没有找到匹配的营员，可换一个姓名或战队试试。
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs min-w-[560px]">
                        <thead>
                          <tr className="text-left text-secondary border-b border-(--border-subtle)">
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
                          {pagedLeaderboard.map((p) => (
                            <tr
                              key={p.teacherId}
                              className={`border-b border-(--border-subtle) ${
                                p.teacherId === myTeacherId ? "bg-(--brand-soft)" : ""
                              }`}
                            >
                              <td className="py-2.5 pr-3 font-extrabold">
                                {p.rank}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span className="font-bold">{p.teacherName}</span>
                                <ProjectBadge project={p.project} size="xs" className="ml-1.5" />
                              </td>
                              <td className="py-2.5 pr-3 text-secondary font-semibold">{p.teamName}</td>
                              <td className="py-2.5 pr-3 text-right font-extrabold text-brand tabular-nums">
                                {p.totalEarned}
                              </td>
                              <td className="py-2.5 pr-3 text-right text-secondary tabular-nums">{p.totalSpent}</td>
                              <td className="py-2.5 pr-3 text-right font-bold text-(--growth-text) tabular-nums">
                                {p.availablePoints}
                              </td>
                              <td className="py-2.5 text-center">
                                {p.hasPassCard ? (
                                  <StatusBadge tone="warm" label="已持有" icon={<Ticket className="w-3 h-3" aria-hidden="true" />} />
                                ) : (
                                  <span className="text-muted">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {leaderboardTotalPages > 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-secondary">
                        <span className="tabular-nums">
                          第 {(safeLeaderboardPage - 1) * PAGE_SIZE + 1}–{Math.min(safeLeaderboardPage * PAGE_SIZE, filteredLeaderboard.length)} 位 / 共 {filteredLeaderboard.length} 位
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={safeLeaderboardPage <= 1}
                            onClick={() => setLeaderboardPage((p) => Math.max(1, p - 1))}
                            className="btn-secondary !px-3 !py-1 text-xs font-semibold disabled:opacity-40"
                          >
                            上一页
                          </button>
                          <span className="font-semibold tabular-nums">
                            {safeLeaderboardPage} / {leaderboardTotalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safeLeaderboardPage >= leaderboardTotalPages}
                            onClick={() => setLeaderboardPage((p) => Math.min(leaderboardTotalPages, p + 1))}
                            className="btn-secondary !px-3 !py-1 text-xs font-semibold disabled:opacity-40"
                          >
                            下一页
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </BentoCard>
            </div>
          )}

          {/* 积分兑换（选配） */}
          {tab === "rewards" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedTabs<"points" | "redemptions">
                  size="sm"
                  ariaLabel="积分兑换内容切换"
                  value={rewardsView}
                  onChange={setRewardsView}
                  options={[
                    { value: "points", label: "积分与小卖部" },
                    { value: "redemptions", label: "兑换记录" },
                  ]}
                />
                <span className="text-xs text-secondary">积分兑换为可选活动，按需查看即可。</span>
              </div>
              {rewardsView === "points" && (
                <div className="space-y-5">
              {openCamp && (canManage || (isMentorRole && can("record_mentorship"))) && enrollments.length > 0 && (
                <div className="surface-brand-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs">
                  <span className="font-semibold">
                    看到营员表现亮眼？可以直接记一次表扬加分，让成长被看见。
                  </span>
                  <button
                    type="button"
                    onClick={() => { setErr(""); setShowPointForm(true); }}
                    className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" /> 表扬加分
                  </button>
                </div>
              )}
              {myEnrollment && (
                <div className="surface-brand-soft p-3.5 rounded-xl border text-xs flex flex-wrap items-center gap-3">
                  <span className="font-bold">我的积分钱包：</span>
                  <span>
                    累计 <strong>{myEnrollment.totalEarned}</strong> 分 · 可用{" "}
                    <strong>{myEnrollment.availablePoints}</strong> 分
                  </span>
                  {myEnrollment.hasPassCard && (
                    <StatusBadge tone="warm" label="PASS 卡已持有" icon={<Ticket className="w-3 h-3" aria-hidden="true" />} />
                  )}
                </div>
              )}
              <BentoCard className="space-y-3">
                <h2 className="font-bold text-sm flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-brand" aria-hidden="true" /> 积分明细
                </h2>
                {pointLogs.length === 0 ? (
                  <EmptyState
                    compact
                    illustration="caught-up"
                    title="暂无积分明细"
                    description="出勤、作业与听课确认的积分都会记录在此。"
                  />
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {pointLogs.map((l) => (
                      <div
                        key={l.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg surface-subtle border border-(--border-subtle) text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold">{l.teacherName}</span>
                          <ProjectBadge project={projectByTeacher.get(l.teacherId)} size="xs" className="ml-1.5" />
                          <StatusBadge tone="brand" label={l.category} className="ml-2" />
                          <span className="ml-2 font-extrabold text-(--growth-text)">{l.points > 0 ? "+" : ""}{l.points}</span>
                          {l.reason && <span className="ml-2 text-secondary">{l.reason}</span>}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-muted shrink-0">
                          <span>
                            {l.logDate} · {l.operatorName}
                          </span>
                          {canManage && l.category !== "出勤打卡" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => requestDelete("point_log", l.id, "积分明细", `${l.teacherName} · ${l.logDate} · ${l.category} +${l.points} 分`)}
                              className="p-1 rounded text-(--danger-text) hover:bg-(--danger-soft) cursor-pointer disabled:opacity-50"
                              aria-label="删除积分明细"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </BentoCard>

              <SmoothDisclosure
                className="card-surface p-4"
                summaryClassName="min-h-10 text-sm font-bold text-(--page-text)"
                summary="展开积分小卖部（选配兑换商品）"
              >
                <div className="space-y-3">
                {!canManage && !myEnrollment && (
                  <div className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
                    当前为只读预览：仅在营新师本人或营期统筹可办理积分兑换。
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                  {catalog.map((item) => {
                    const ItemIcon = CATALOG_ICONS[item.key] || Gift;
                    const isReadOnlyShop = !canManage && !myEnrollment;
                    const blocked = !canManage && myEnrollment != null && redeemBlocked(item.key, myTeacherId);
                    const earnedShortfall =
                      myEnrollment != null ? Math.max(0, item.minEarned - myEnrollment.totalEarned) : 0;
                    const availableShortfall =
                      myEnrollment != null ? Math.max(0, item.unitCost - myEnrollment.availablePoints) : 0;
                    const notEligible = myEnrollment != null && earnedShortfall > 0;
                    const notAffordable = myEnrollment != null && availableShortfall > 0;
                    return (
                      <BentoCard
                        key={item.key}
                        interactive={!blocked && !isReadOnlyShop}
                        tone={item.key === "pass_card" ? "warm" : "default"}
                        className="space-y-2 flex flex-col"
                      >
                        <div className="flex items-center justify-between">
                          <span className="grid size-9 place-items-center rounded-xl surface-brand-soft border">
                            <ItemIcon className="w-4.5 h-4.5" aria-hidden="true" />
                          </span>
                          <span className="inline-flex items-baseline rounded-full surface-subtle border px-2 py-0.5 text-sm font-extrabold text-brand tabular-nums">
                            {item.unitCost}
                            <span className="text-[10px] text-muted font-semibold ml-0.5">分</span>
                          </span>
                        </div>
                        <div className="font-bold text-sm leading-snug">{item.name}</div>
                        <div className="text-[11px] text-secondary leading-relaxed flex-1">{item.note}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {isReadOnlyShop ? (
                            item.minEarned > 0 ? (
                              <StatusBadge tone="neutral" label={`需累计 ≥ ${item.minEarned} 分`} />
                            ) : (
                              <StatusBadge tone="neutral" label="仅查看" />
                            )
                          ) : blocked ? (
                            <StatusBadge tone="warm" label="已持有" icon={<CheckCircle2 className="w-3 h-3" aria-hidden="true" />} />
                          ) : notEligible ? (
                            <StatusBadge tone="warm" label={`需累计 ≥ ${item.minEarned} 分（差 ${earnedShortfall} 分）`} />
                          ) : notAffordable ? (
                            <StatusBadge tone="neutral" label={`可用 ${myEnrollment.availablePoints} 分（差 ${availableShortfall} 分）`} />
                          ) : (
                            <StatusBadge tone="success" label="可兑换" icon={<CheckCircle2 className="w-3 h-3" aria-hidden="true" />} />
                          )}
                        </div>
                        {!isReadOnlyShop && (
                          <button
                            type="button"
                            onClick={() => {
                              setErr("");
                              setRedeemTarget(item);
                              setRedeemForm({
                                teacherId: myEnrollment ? myTeacherId : "",
                                quantity: 1,
                                windowLabel: windows[0] || "",
                                note: "",
                              });
                            }}
                            disabled={
                              !openCamp || enrollments.length === 0 ||
                              (!canManage && (blocked || notEligible || notAffordable))
                            }
                            className="btn-primary-glow px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {!openCamp
                              ? "已结营"
                              : blocked
                                ? "已持有"
                                : canManage
                                  ? "帮 TA 兑换"
                                  : notEligible
                                    ? `累计差 ${earnedShortfall} 分`
                                    : notAffordable
                                      ? `还差 ${availableShortfall} 分`
                                      : "兑换"}
                          </button>
                        )}
                      </BentoCard>
                    );
                  })}
                </div>
                </div>
              </SmoothDisclosure>
                </div>
              )}

              {rewardsView === "redemptions" && (
                <div className="space-y-5">
              <BentoCard className="space-y-3">
                <h2 className="font-bold text-sm flex items-center gap-1.5">
                  <ShoppingBag className="w-4 h-4 text-brand" aria-hidden="true" /> 兑换记录
                </h2>
                {redemptions.length === 0 ? (
                  <EmptyState
                    compact
                    illustration="caught-up"
                    title="暂无兑换记录"
                    description="三次兑换窗口开启后，兑换记录会显示在这里。"
                  />
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {redemptions.map((r) => (
                      <div
                        key={r.id}
                        className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border text-xs ${
                          r.status === "已撤销"
                            ? "surface-subtle border-(--border-subtle) opacity-60"
                            : "surface-subtle border-(--border-subtle)"
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-bold">{r.teacherName}</span>
                          <ProjectBadge project={projectByTeacher.get(r.teacherId)} size="xs" className="ml-1.5" />
                          <span className="ml-2 font-semibold text-secondary">
                            {r.itemName} × {r.quantity}
                          </span>
                          <span className="ml-2 font-extrabold text-(--danger-text)">-{r.totalCost} 分</span>
                          <span className="ml-2 text-muted">{r.windowLabel}</span>
                          {r.note && <span className="ml-2 text-secondary">备注：{r.note}</span>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusBadge
                            label={r.status === "已核销" ? "已领取" : r.status}
                            tone={
                              r.status === "已撤销"
                                ? "neutral"
                                : r.status === "已核销"
                                  ? "success"
                                  : "brand"
                            }
                          />
                          <span className="text-[11px] text-muted">
                            {String(r.createdAt).slice(0, 10)} · {r.operatorName}
                          </span>
                          {canManage && r.status !== "已撤销" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setErr("");
                                setConfirmModal({
                                  title: "确认撤销兑换？",
                                  description: `将撤销${r.teacherName} 的「${r.itemName} × ${r.quantity}」兑换，并返还 ${r.totalCost} 积分。`,
                                  confirmLabel: "确认撤销",
                                  reason: openCamp ? undefined : "",
                                  onConfirm: reason => patch(
                                    { action: "revoke_redemption", redemptionId: r.id, reason },
                                    "兑换已撤销，积分已返还"
                                  ),
                                });
                              }}
                              className="btn-secondary px-2 py-1 text-xs font-bold rounded-lg"
                            >
                              撤销
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </BentoCard>
                </div>
              )}
            </div>
          )}

          {/* 结营赛课 */}
          {tab === "contest" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <BentoCard className="space-y-3">
                  <h2 className="font-bold text-sm flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-(--warm-color)" aria-hidden="true" /> {ownOnly ? "我的赛课成绩（评委均分）" : "结营赛课成绩（当前可见范围）"}
                  </h2>
                  {contestRanking.length === 0 ? (
                    <EmptyState
                      compact
                      illustration="garden"
                      title="暂无赛课成绩"
                      description="评委提交展课与磨课服务评分后，成绩会显示在这里。"
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-secondary border-b border-(--border-subtle)">
                            {!ownOnly && <th className="py-2 pr-3 font-bold">名次</th>}
                            <th className="py-2 pr-3 font-bold">营员</th>
                            <th className="py-2 pr-3 font-bold text-right">均分</th>
                            <th className="py-2 font-bold">奖项</th>
                          </tr>
                        </thead>
                        <tbody>
                          {contestRanking.map((e, idx) => (
                            <tr key={e.id} className="border-b border-(--border-subtle)">
                              {!ownOnly && <td className="py-2.5 pr-3 font-extrabold">{idx + 1}</td>}
                              <td className="py-2.5 pr-3">
                                <span className="font-bold">{e.teacherName}</span>
                                <ProjectBadge project={e.teacherProject} size="xs" className="ml-1.5" />
                                <span className="ml-1.5 text-[10px] text-muted">{e.teamName}</span>
                              </td>
                              <td className="py-2.5 pr-3 text-right font-extrabold text-brand tabular-nums">
                                {e.avgContestScore}
                              </td>
                              <td className="py-2.5">
                                {e.contestAwards.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {e.contestAwards.map((a) => (
                                      <StatusBadge key={a} tone="warm" label={a} />
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-muted">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {contestScores.length > 0 && (
                    <div className="pt-2 border-t border-(--border-subtle) space-y-2 max-h-72 overflow-y-auto pr-1">
                      <div className="text-xs font-bold text-secondary">评委打分明细 · 新师可见本人评分</div>
                      {contestScores.map((s) => (
                        <div
                          key={s.id}
                          className="p-2.5 rounded-lg surface-subtle border border-(--border-subtle) text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">
                              {s.teacherName} <ProjectBadge project={projectByTeacher.get(s.teacherId)} size="xs" /> · {s.lessonTopic}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-brand tabular-nums">{s.totalScore}</span>
                              {((s.isMine && canJudgeContest) || canManage) && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => requestDelete("contest_score", s.id, "赛课评分", `${s.teacherName} · ${s.lessonTopic} · ${s.judgeName}`)}
                                  className="p-1 rounded text-(--danger-text) hover:bg-(--danger-soft) cursor-pointer disabled:opacity-50"
                                  aria-label="删除评分"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="text-secondary">
                            评委 {s.judgeName}{s.isMine ? "（本人）" : canJudgeContest && s.judgeUnverified ? "（账号待核对）" : ""} · 8分钟展课 {s.demoScore} × 60% + 7分钟磨课服务{" "}
                            {s.serviceScore} × 40%
                            {s.awardTag && (
                              <StatusBadge tone="warm" label={s.awardTag} className="ml-2" />
                            )}
                          </div>
                          {s.strengths && <div className="text-secondary">亮点：{s.strengths}</div>}
                          {s.improvements && (
                            <div className="text-(--warm-text)">建议：{s.improvements}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </BentoCard>

                {canJudgeContest && camp.status === "已结营" && (
                  <p className="text-xs text-secondary">本期已结营，不能再提交评分。如需更正，请联系营期统筹核对。</p>
                )}
                {canJudgeContest && camp.status === "进行中" && enrollments.length > 0 && (
                  <form onSubmit={handleContestSubmit} className="card-surface p-4 sm:p-5 space-y-3 text-xs">
                    <h2 className="font-bold text-sm">
                      评委打分（{user?.name}）· 新师可见 · 总分 = 展课 × 60% + 磨课服务 × 40%
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <SelectField
                        label="营员"
                        required
                        value={enrollments.some((e) => e.teacherId === contestForm.teacherId) ? contestForm.teacherId : ""}
                        onChange={(e) => setContestForm(contestDraft(e.target.value, myScore(e.target.value)))}
                      >
                        <option value="">请选择营员</option>
                        {enrollments.map((e) => (
                          <option key={e.teacherId} value={e.teacherId}>
                            {e.teacherName}（{e.teamName}）
                          </option>
                        ))}
                      </SelectField>
                      <div>
                        <label className="text-secondary mb-1 block text-sm font-medium">赛课主题</label>
                        <input
                          value={contestForm.lessonTopic}
                          onChange={(e) => setContestForm({ ...contestForm, lessonTopic: e.target.value })}
                          className="input-refined w-full px-3 py-2"
                        />
                      </div>
                      <div>
                        <ScoreStepper
                          label="8 分钟展课分 (0-100)"
                          allowEmpty
                          preserveInput
                          placeholder="请填写"
                          value={contestForm.demoScore}
                          onChange={(v) => setContestForm({ ...contestForm, demoScore: v })}
                          min={0}
                          max={100}
                          step={0.5}
                          quickValues={[{ label: "80", value: 80 }, { label: "90", value: 90 }, { label: "95", value: 95 }]}
                        />
                      </div>
                      <div>
                        <ScoreStepper
                          label="7 分钟磨课服务分 (0-100)"
                          allowEmpty
                          preserveInput
                          placeholder="请填写"
                          value={contestForm.serviceScore}
                          onChange={(v) => setContestForm({ ...contestForm, serviceScore: v })}
                          min={0}
                          max={100}
                          step={0.5}
                          quickValues={[{ label: "80", value: 80 }, { label: "90", value: 90 }, { label: "95", value: 95 }]}
                        />
                      </div>
                    </div>
                    <div className="surface-brand-soft p-2.5 rounded-lg font-bold">
                      {contestTotal === null ? "请分别填写两项成绩，范围 0–100，0 分也要填写。" : "预计总分：" + contestTotal}
                    </div>
                    <SelectField
                      label="奖项评定（选填）"
                      value={contestForm.awardTag}
                      onChange={(e) => setContestForm({ ...contestForm, awardTag: e.target.value })}
                    >
                      <option value="">不评奖</option>
                      {ONBOARDING_AWARD_TAGS.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </SelectField>
                    <textarea
                      rows={2}
                      value={contestForm.strengths}
                      onChange={(e) => setContestForm({ ...contestForm, strengths: e.target.value })}
                      placeholder="展课与磨课服务亮点..."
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
                        disabled={busy || contestTotal === null || !contestForm.teacherId}
                        className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
                      >
                        {busy ? "提交中..." : myScore(contestForm.teacherId) ? "更新本人评分" : "提交赛课评分"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <ModalPortal open={Boolean(confirmModal)} onClose={closeConfirmation} maxWidth="max-w-md">
        {confirmModal && (
          <div role="alertdialog" aria-modal="true" aria-labelledby="camp-confirm-title" className="space-y-4">
            <h2 id="camp-confirm-title" className="text-lg font-extrabold">{confirmModal.title}</h2>
            <p className="text-sm text-secondary">{confirmModal.description}</p>
            {confirmModal.reason != null && <label className="block text-sm">结营后更正原因（请勿填写个人隐私）
              <textarea className="input-refined w-full" value={confirmModal.reason} maxLength={300}
                disabled={busy} onChange={e => setConfirmModal({...confirmModal,reason:e.target.value})}/>
            </label>}
            {err && <p role="alert" className="text-sm text-(--danger-text)">{err}</p>}
            <div className="flex justify-end gap-2 text-sm">
              <button type="button" autoFocus disabled={busy} className="btn-secondary rounded-xl px-4 py-2" onClick={closeConfirmation}>
                取消
              </button>
              <button type="button" disabled={busy} className="rounded-xl px-4 py-2 bg-(--danger-color) text-white disabled:opacity-50" onClick={submitConfirmation}>
                {busy ? "处理中…" : confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      <ModalPortal open={showBatchCheckin} onClose={() => !busy && setShowBatchCheckin(false)} maxWidth="max-w-md">
        {showBatchCheckin && (
          <div role="alertdialog" aria-modal="true" aria-labelledby="batch-checkin-title" className="space-y-4 text-xs">
            <h2 id="batch-checkin-title" className="text-base font-extrabold">确认今日全员签到？</h2>
            <p className="text-sm text-secondary">
              今天（{today}）{todaySchedule?.title ? `「${todaySchedule.title}」` : ""}还有{" "}
              {pendingTodayCheckins.length} 位营员未签到。确认后将依次为他们记一次签到，每人计 5 分。
            </p>
            <ul className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-(--border-subtle) surface-subtle p-2">
              {pendingTodayCheckins.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{e.teacherName}</span>
                  <span className="text-muted">{e.teamName}</span>
                </li>
              ))}
            </ul>
            {err && <p role="alert" className="surface-danger-soft rounded-xl p-2">{err}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                className="btn-secondary rounded-xl px-4 py-2"
                onClick={() => setShowBatchCheckin(false)}
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy || pendingTodayCheckins.length === 0}
                className="btn-primary-glow rounded-xl px-4 py-2 font-bold cursor-pointer disabled:opacity-50"
                onClick={() => void handleBatchCheckin()}
              >
                {busy ? "签到中…" : `确认签到（${pendingTodayCheckins.length} 人）`}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      <ModalPortal open={!!correction} onClose={() => !busy && setCorrection(null)} maxWidth="max-w-md">
        {correction && <form className="space-y-4" onSubmit={async event => {
          event.preventDefault();
          if (busy || correction.campId !== campId || !correction.reason.trim()) return;
          const {teacherId,dayKey,previousStatus,status,reason} = correction;
          if (await post({action:"mark_attendance",campId,teacherId,dayKey,previousStatus,status,reason},
            "出勤已更新，本次积分变化已核对。")) setCorrection(null);
        }}>
          <h2 className="font-bold">核对出勤 · {correction.name}</h2>
          <p className="text-xs text-secondary">{correction.day} · 原记录：{correction.previousStatus}。只调整本次出勤分，原积分明细保留。</p>
          <SelectField label="更正为" value={correction.status}
            onChange={e => setCorrection({...correction,status:e.target.value})}>
            {["已签到","请假","缺勤"].filter(v => v !== correction.previousStatus).map(v => <option key={v}>{v}</option>)}
          </SelectField>
          <label className="text-sm block">补记或更正原因
            <textarea className="input-refined w-full" required maxLength={300} value={correction.reason}
              onChange={e => setCorrection({...correction,reason:e.target.value})}/>
          </label>
          <p className="text-xs text-secondary">积分变化：{correction.status === "已签到" ? "+5" : correction.previousStatus === "已签到" ? "−5" : "0"}。积分明细新师可见，请勿填写隐私。</p>
          {err && <p role="alert" className="surface-danger-soft p-2 rounded-xl">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} className="btn-secondary" onClick={() => setCorrection(null)}>取消</button>
            <button type="submit" disabled={busy || !correction.reason.trim() || correction.campId !== campId} className="btn-primary-glow">确认更新</button>
          </div>
        </form>}
      </ModalPortal>

      {/* 新建 / 编辑岗前营期 */}
      <ModalPortal open={showCampModal} onClose={() => !busy && setShowCampModal(false)} maxWidth="max-w-md">
        <form onSubmit={handleSaveCamp} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold">
            {campEditMode === "create" ? "新建岗前营期" : "编辑岗前营期信息"}
          </h2>
          {err && <div role="alert" className="surface-danger-soft rounded-xl px-3 py-2 text-xs">{err}</div>}
          <div>
            {campEditMode === "edit" && campBadge}
            <label className="text-secondary mb-1 block text-sm font-medium">岗前营期名称</label>
            <input
              required
              value={campForm.name}
              onChange={(e) => setCampForm({ ...campForm, name: e.target.value })}
              placeholder="如：笃行·蓄力 · 秋季二期"
              className="input-refined w-full px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-secondary mb-1 block text-sm font-medium">开营日期</label>
              <input
                type="date"
                required
                value={campForm.startDate}
                onChange={(e) => setCampForm({ ...campForm, startDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-secondary mb-1 block text-sm font-medium">结营日期</label>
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
              <SelectField
                label="状态"
                value={campForm.status}
                onChange={(e) => setCampForm({ ...campForm, status: e.target.value })}
              >
                <option value="进行中">进行中</option>
                <option value="已结营">已结营</option>
              </SelectField>
              {campForm.status === "已结营" && (
                <p className="text-(--warm-text) mt-1 text-xs">结营后，已入职且未参加其他在训营期的岗前新师将进入「{displayStageLabel("项目试用期")}」。重新开营不会改变这一阶段。</p>
              )}
            </div>
            <div>
              <label className="text-secondary mb-1 block text-sm font-medium">运营负责人</label>
              <input
                value={campForm.opsOwnerName}
                onChange={(e) => setCampForm({ ...campForm, opsOwnerName: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          {campEditMode === "create" && (
            <p className="text-muted text-[11px] leading-relaxed">
              将自动载入 四天课表（播种→破土→含苞→绽放）与三次积分兑换窗口。
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCampModal(false)}
              className="btn-secondary px-4 py-2 rounded-xl font-semibold"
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

      {/* 添加新师入营 */}
      <ModalPortal open={showEnroll} onClose={() => { if (!busy) { setShowEnroll(false); setEnrollIds([]); } }} maxWidth="max-w-lg">
        <form onSubmit={handleEnroll} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold">批量添加新师</h2>
          {err && <p className="surface-danger-soft rounded-xl p-3" role="alert">{err}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <SelectField
              label="分配战队"
              value={enrollTeam}
              onChange={(e) => setEnrollTeam(e.target.value)}
            >
              {TEAM_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </SelectField>
            <p className="self-end text-xs leading-5 text-secondary">
              本轮录用确认后可以提前安排入营，新师仍显示为「{displayStageLabel("待入职")}」。办理入职时，仍在营的新师将进入「{displayStageLabel("岗前培训中")}」。
            </p>
          </div>
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted" aria-hidden="true" />
              <input
                type="search"
                value={enrollSearch}
                onChange={(e) => setEnrollSearch(e.target.value)}
                aria-label="搜索可入营新师姓名或项目"
                placeholder="搜索姓名、项目、导师或校区"
                className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { key: "all", label: "全部" },
                { key: "pending", label: "待入职优先" },
                { key: "onboarded", label: "在职试用与独立" },
              ] as const).map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={enrollStageFilter === option.key}
                  onClick={() => setEnrollStageFilter(option.key)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    enrollStageFilter === option.key
                      ? "surface-brand-soft border-(--brand-color) text-brand"
                      : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                  }`}
                >
                  {option.label}
                </button>
              ))}
              <span className="ml-auto text-[11px] text-muted">已选 {enrollIds.length} 人</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={selectAllFilteredEnroll}
                className="btn-secondary px-2.5 py-1 text-[11px] font-semibold"
              >
                全选当前筛选
              </button>
              <button
                type="button"
                onClick={() => setEnrollIds([])}
                disabled={enrollIds.length === 0}
                className="btn-secondary px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50"
              >
                清空已选
              </button>
              <span className="text-[11px] text-muted">当前筛选 {filteredEligibleTeachers.length} 人</span>
            </div>
          </div>
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {(data?.eligibleTeachers || []).length === 0 ? (
              <EmptyState
                compact
                illustration="caught-up"
                title="暂无可入营新师"
                description={`可添加处于${["待入职", "岗前培训中", "项目试用期", "独立阶段"].map((stage) => displayStageLabel(stage)).join("、")}且尚未加入本营的新师。`}
              />
            ) : filteredEligibleTeachers.length === 0 ? (
              <div className="surface-subtle rounded-xl border p-4 text-center text-xs text-secondary">
                没有找到匹配的新师，可换一个姓名、阶段或项目试试。
              </div>
            ) : (
              filteredEligibleTeachers.map((t) => (
                <label
                  key={t.id}
                  className="flex items-center gap-2.5 p-2.5 rounded-lg surface-subtle border border-(--border-subtle) cursor-pointer hover:border-(--brand-soft-border)"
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
                  <span className="font-bold">{t.name}</span>
                  <span className="text-muted">
                    {t.project} · {displayStageLabel(t.stage)}
                    {t.mentorName ? ` · 导师 ${t.mentorName}` : ""}
                  </span>
                </label>
              ))
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setShowEnroll(false); setEnrollIds([]); }}
              className="btn-secondary px-4 py-2 rounded-xl font-semibold"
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
      <ModalPortal
        open={showPointForm}
        onClose={() => {
          if (busy) return;
          setShowPointForm(false);
          setPointForm((prev) => ({ ...prev, teacherId: "" }));
        }}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddPoints} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold">表扬加分</h2>
          {err && <div role="alert" className="surface-danger-soft rounded-xl px-3 py-2 text-xs">{err}</div>}
          <SelectField
            label="营员"
            required
            value={enrollments.some((e) => e.teacherId === pointForm.teacherId) ? pointForm.teacherId : ""}
            onChange={(e) => setPointForm({ ...pointForm, teacherId: e.target.value })}
          >
            <option value="">请选择营员</option>
            {enrollments.map((e) => (
              <option key={e.teacherId} value={e.teacherId}>
                {e.teacherName}（{e.teamName}）
              </option>
            ))}
          </SelectField>
          <div className="grid grid-cols-2 gap-2.5">
            <SelectField
              label="积分类别"
              value={pointForm.category}
              onChange={(e) => setPointForm({ ...pointForm, category: e.target.value })}
            >
              {ONBOARDING_POINT_CATEGORIES.filter(c => c !== "出勤打卡").map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </SelectField>
            <div>
              <label className="text-secondary mb-1 block text-sm font-medium">积分数量（正整数）</label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={pointForm.points}
                onChange={(e) => setPointForm({ ...pointForm, points: Number(e.target.value) })}
                className="input-refined w-full h-11 px-3.5 text-base font-bold"
              />
            </div>
          </div>
          <div>
            <label className="text-secondary mb-1 block text-sm font-medium">加分事由</label>
            <input
              value={pointForm.reason}
              onChange={(e) => setPointForm({ ...pointForm, reason: e.target.value })}
              placeholder="如：第 2 天 作业按时完成 / 课堂游戏积极互动"
              className="input-refined w-full px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowPointForm(false);
                setPointForm((prev) => ({ ...prev, teacherId: "" }));
              }}
              className="btn-secondary px-4 py-2 rounded-xl font-semibold"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? "提交中..." : "确认表扬加分"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 创建听课任务 */}
      <ModalPortal
        open={showObsForm}
        onClose={() => {
          if (busy) return;
          setShowObsForm(false);
          setObsForm((prev) => ({ ...prev, teacherId: "" }));
        }}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateObs} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold">创建周末入班听课任务</h2>
          {err && <div role="alert" className="surface-danger-soft rounded-xl px-3 py-2 text-xs">{err}</div>}
          <SelectField
            label="听课新师"
            required
            value={enrollments.some((e) => e.teacherId === obsForm.teacherId) ? obsForm.teacherId : ""}
            onChange={(e) => setObsForm({ ...obsForm, teacherId: e.target.value })}
          >
            <option value="">请选择营员</option>
            {enrollments.map((e) => (
              <option key={e.teacherId} value={e.teacherId}>
                {e.teacherName}（{e.teacherProject}）
              </option>
            ))}
          </SelectField>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-secondary mb-1 block text-sm font-medium">听课日期</label>
              <input
                type="date"
                required
                value={obsForm.observeDate}
                onChange={(e) => setObsForm({ ...obsForm, observeDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <SelectField
              label="课程类型"
              value={obsForm.courseType}
              onChange={(e) => setObsForm({ ...obsForm, courseType: e.target.value })}
            >
              <option value="常规课">常规课</option>
              <option value="体验课">体验课</option>
              <option value="家长会">家长会</option>
            </SelectField>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-secondary mb-1 block text-sm font-medium">校区</label>
              <input
                value={obsForm.campus}
                onChange={(e) => setObsForm({ ...obsForm, campus: e.target.value })}
                placeholder="如：海淀中关村校区"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-secondary mb-1 block text-sm font-medium">被听课教师</label>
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
              className="btn-secondary px-4 py-2 rounded-xl font-semibold"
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
          <h2 className="text-base font-extrabold">提交听课心得</h2>
          <p className="text-secondary">提交后由带教导师确认。暂时没有可接收的导师时，会转给导师主管。</p>
          {err && <p className="surface-danger-soft rounded-xl p-3" role="alert">{err}</p>}
          {reflectionTask && (
            <p className="text-secondary">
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
              className="btn-secondary px-4 py-2 rounded-xl font-semibold"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? "提交中..." : "提交心得"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 导师确认听课 */}
      <ModalPortal
        open={Boolean(confirmTask)}
        onClose={() => { if (!busy) setConfirmTask(null); }}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmObs} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold">确认听课任务</h2>
          {err && <div role="alert" className="surface-danger-soft rounded-xl px-3 py-2 text-xs">{err}</div>}
          {confirmTask && (
            <>
              <div className="p-3 rounded-xl surface-subtle border border-(--border-subtle) space-y-1">
                <div className="font-bold">
                  {confirmTask.teacherName} · {confirmTask.observeDate} · 听{" "}
                  {confirmTask.observedTeacher}
                </div>
                <div className="text-secondary leading-relaxed">{confirmTask.reflection}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {OBS_WARM_COMMENTS.map((tip) => (
                  <button
                    key={tip}
                    type="button"
                    onClick={() =>
                      setObsComment((prev) => {
                        const cur = (prev[confirmTask.id] ?? "").trim();
                        return { ...prev, [confirmTask.id]: cur ? `${cur}；${tip}` : tip };
                      })
                    }
                    className="surface-warm-soft inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold hover:border-(--warm-color)"
                  >
                    <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                    {tip}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={obsComment[confirmTask.id] ?? ""}
                onChange={(e) =>
                  setObsComment((prev) => ({ ...prev, [confirmTask.id]: e.target.value }))
                }
                placeholder="暖心回应（选填），可点击上方话术一键填入..."
                className="input-refined w-full px-3 py-2"
              />
            </>
          )}
          <TactileCheckbox
            checked={confirmForm.awardPoints}
            onChange={(checked) => setConfirmForm({ ...confirmForm, awardPoints: checked })}
            label="确认后奖励 +5 分（课堂表现与游戏）"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmTask(null)}
              className="btn-secondary px-4 py-2 rounded-xl font-semibold"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-glow px-4 py-2 rounded-xl font-bold cursor-pointer disabled:opacity-50"
            >
              {busy ? "确认中..." : "确认完成"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 兑换商品 */}
      <ModalPortal
        open={Boolean(redeemTarget)}
        onClose={() => { if (!busy) setRedeemTarget(null); }}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRedeem} className="space-y-4 text-xs">
          <h2 className="text-base font-extrabold">
            兑换「{redeemTarget?.name}」
          </h2>
          {err && <div role="alert" className="surface-danger-soft rounded-xl px-3 py-2 text-xs">{err}</div>}
          {redeemTarget && (
            <p className="text-secondary">
              单价 {redeemTarget.unitCost} 分
              {redeemTarget.minEarned > 0 ? ` · 需累计获得 ≥ ${redeemTarget.minEarned} 分` : ""} ·{" "}
              {redeemTarget.note}
            </p>
          )}
          {canManage && (
            <SelectField
              label="兑换营员"
              required
              value={redeemForm.teacherId}
              onChange={(e) => setRedeemForm({ ...redeemForm, teacherId: e.target.value })}
            >
              <option value="">请选择营员</option>
              {enrollments.map((e) => (
                <option key={e.teacherId} value={e.teacherId}>
                  {e.teacherName}（可用 {e.availablePoints} 分 / 累计 {e.totalEarned} 分）
                </option>
              ))}
            </SelectField>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-secondary mb-1 block text-sm font-medium">数量</label>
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
                className="input-refined w-full h-11 px-3.5 text-base font-bold disabled:bg-(--surface-subtle)"
              />
            </div>
            <SelectField
              label="兑换窗口"
              value={redeemForm.windowLabel}
              onChange={(e) => setRedeemForm({ ...redeemForm, windowLabel: e.target.value })}
            >
              {windows.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </SelectField>
          </div>
          <input
            value={redeemForm.note}
            onChange={(e) => setRedeemForm({ ...redeemForm, note: e.target.value })}
            placeholder="备注（选填）"
            className="input-refined w-full px-3 py-2"
          />
          <div className="surface-brand-soft p-2.5 rounded-lg font-bold">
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
              className="btn-secondary px-4 py-2 rounded-xl font-semibold"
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
                  : canManage
                    ? "确认帮 TA 兑换"
                    : "确认兑换"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {isTrainee && myEnrollment && (
        <div className="text-center text-[11px] text-muted">
          想查看个人成长全景？
          <Link href="/my-growth" className="text-brand hover:underline font-semibold ml-1">
            前往「我的成长」
          </Link>
        </div>
      )}
    </PageWrapper>
  );
}
