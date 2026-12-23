"use client";

import { useWorkItemNavigation } from "@/components/useWorkItemNavigation";

import { isAnsweredClosure, supportRequestFingerprint, supportRequestPayload, teacherSupportHref } from "@/lib/support-ticket";
import { teacherReviewProgress } from "@/lib/probation-schedule";
import { businessDate } from "@/lib/retention";
import type { ExamFeedback } from "@/lib/exam-feedback";
import { mentorshipDay } from "@/lib/mentorship-day";
import { TeacherSupportHistory, type TeacherSupportItem } from "@/components/TeacherSupportHistory";
import { AdaptationCheck } from "@/components/AdaptationCheck";
import { primaryLabel, reflectionDay, useTrainerRead, type PrimaryContact } from "@/app/preservice/useTrainerRead";
import { useAuth } from "@/components/AuthContext";
import { GrowthPlan } from "@/components/GrowthPlan";
import { TeacherGrowthBoard } from "@/components/TeacherGrowthBoard";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flame,
  Lock,
  MessageCircleHeart,
  Send,
  Shield,
  Sparkles,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CelebrateBurst, ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import { SproutGrowthPath } from "@/components/ui/Illustrations";
import { GROWTH_BADGE_ARTWORK, getProjectMascot } from "@/lib/illustrations";
import {
  BentoCard,
  EmptyState,
  SegmentedTabs,
  SelectField,
  SmoothDisclosure,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import type { CohortLike } from "@/lib/project-cohort";
import { CHURN_STAGES, LOSS_STAGES, SUPPORT_TICKET_CATEGORIES, parseStringListJson } from "@/lib/domain";
import { displayStageLabel } from "@/lib/ui-copy";
import {
  buildGrowthStepSeries,
  computeGrowthBadges,
  computeOnboardDays,
  getTeacherJourneyStep,
  teacherJourneySteps,
  type GrowthBadge,
  type GrowthStepPoint,
} from "@/lib/teacher-journey";
import type { TeachingResourceItem } from "@/app/api/config/route";

const PREP_CHECKLIST_ITEMS = [
  "了解班级学情与原任交接要点",
  "核对首课课件、教具与学生物料清单",
  "演练前 5 分钟破冰口令与活动切换节奏",
  "确认上课教室设备、网络与到校通勤路线",
  "熟悉课后家长反馈模板与常见疑问应答",
  "记下突发情况时的带教导师与校区负责人联系方式",
];
const PRESERVICE_LOSS = LOSS_STAGES.find((stage) => stage.startsWith("职前"));
const PRE_SERVICE_STAGES = ["待入营", "职前培训中", "二培待分班", "待总监审批", "待人力核验", "待校长终审"];
const RESOURCE_CATEGORY_STYLE: Record<string, string> = {
  示范课: "surface-brand-soft",
  备课包: "surface-growth-soft",
  家长沟通: "surface-warm-soft",
  入职指引: "surface-subtle text-secondary",
};

interface MyProfile {
  selfCheckin?: {canCheckin:boolean; reason:string; mentorStatus:string; canContact:boolean};
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  mentorName: string;
  onboardWeeks: number;
  onboardDate?: string | null;
  growthEvidence?: { received: boolean; taught: boolean };
  cohort?: CohortLike | null;
  trainingRound?: number;
  admissionGate?: string;
  finalDecisionStatus?: string;
  hrVerifyNote?: string;
  radarMentorAvg?: number | null;
  submissions?: Array<{
    id: string;
    courseTitle: string;
    dayLabel: string;
    content: string;
    reviewerComment: string;
    reviewedBy: string;
    reviewedAt: string | null;
    createdAt: string;
  }>;
  leaveRequests?: Array<{
    id: string;
    leaveDate: string;
    reason: string;
    proofNote: string;
    status: string;
    reviewerName: string;
    reviewerNote: string;
    createdAt: string;
  }>;
  admissionApprovals?: Array<{
    id: string;
    round: number;
    gate: string;
    decision: string;
    comment: string;
    actorName: string;
    createdAt: string;
  }>;
  learningScores?: { points:number|null; subject:number|null };
  preService?: {
    day1Attendance: number;
    day1Task: number;
    day1Video: number;
    day2Attendance: number;
    day2Task: number;
    day2Practice: number;
    day2Video: number;
    day3Attendance: number;
    totalPoints: number;
    subjectTestScore: number | null;
    focusTagsJson?: string;
    first4WeeksFocus?: string;
  } | null;
  examFeedback?: ExamFeedback[];
  probationReview?: {
    status: string;
    extendUntil?: string | null;
  } | null;
  teachingMetrics?: Array<{
    period: string;
    attendanceRate: number|null;
    trialConversionRate: number|null;
    renewalRate: number|null;
  }>;
  mentorshipLogs: Array<{
    id: string;
    logType: string;
    courseLevel: string;
    unitTopic?: string;
    studyReflection?: string;
    score: number | null;
    strengths: string;
    improvements: string;
    mentorReply?: string;
    mentorReplyAt?: string | null;
    authorName: string;
    logDate: string;
  }>;
}

type PreserviceFormContext = { cohortId: string; trainingRound: number };

interface MyCampHighlight {
  participation:string;
  campName: string;
  teamName: string;
  totalEarned: number;
  availablePoints: number;
  hasPassCard: boolean;
}

type SelfGrowthPlan = {
  goals: Array<{ id: string; title: string; status: string; dueDate: string }>;
  practice?: {
    events: Array<{
      id: string;
      kind: string;
      relatedId: string;
      occurredOn: string;
      course: string;
      detail?: string;
      revision: number;
    }>;
    observations: Array<{
      dimension: string;
      setting: string;
      level: string;
      evidence: string;
      course: string;
      date: string;
      author: string;
      rehearsal?: boolean;
    }>;
  };
};

function PreServiceContacts({ account, cohortId, round }: { account: string; cohortId: string; round: number }) {
  const { data, failed, reload } = useTrainerRead<{ contact: PrimaryContact | null }>(
    JSON.stringify([account, cohortId, round]), "view=self",
  );
  const contact = data?.contact;
  const changed = contact && (contact.cohortId !== cohortId || contact.round !== round);
  if (failed || changed) return (
    <div role="alert" className="surface-danger-soft flex flex-wrap items-center gap-2 rounded-xl p-3 text-xs">
      {changed ? "培训期次有变化，请刷新页面核对本期培训师。" : "暂时没查到本期培训师，急事可以先找师训老师。"}
      {!changed && <button type="button" className="btn-secondary" onClick={reload}>重试</button>}
    </div>
  );
  return (
    <BentoCard as="section" ariaLabel="职前培训联系人" padding="sm" className="grid gap-3 text-xs sm:grid-cols-2">
      <div className="min-w-0 wrap-anywhere">
        <h2 className="text-sm font-semibold">本期培训师 · {contact ? primaryLabel(contact) : data ? "待安排" : "正在查询…"}</h2>
        <p className="mt-1 text-secondary">{contact?.trainerName
          ? "作业、磨课和心得可以找这位老师。实际点评人见每条批注。"
          : "有作业或磨课问题，可以先找师训老师。"}</p>
      </div>
      <div className="min-w-0 wrap-anywhere">
        <h2 className="text-sm font-semibold">班务与调期 · {contact?.opsOwnerName || "师训老师"}</h2>
        <p className="mt-1 text-secondary">排课和调期可以找师训老师。请假仍在下方提交。</p>
      </div>
    </BentoCard>
  );
}

export default function MyGrowthPage() {
  const {user} = useAuth();
  return <Suspense fallback={<p className="text-secondary py-12 text-center text-sm">正在打开你的成长主页…</p>}>
    <MyGrowthContent key={JSON.stringify([user?.id,user?.teacherProfileId])} />
  </Suspense>;
}

function MyGrowthContent() {
  const router = useRouter();
  const { params: taskParams, visitKey } = useWorkItemNavigation();
  const practiceView = taskParams.get("view") === "practice";
  const [practiceSlot, setPracticeSlot] = useState<HTMLDivElement | null>(null);
  const requestedReply = taskParams.get("reply") || "";
  const requestedTicket = taskParams.get("ticket") || "";
  const [me, setMe] = useState<MyProfile | null>(null);
  const [history, setHistory] = useState<{
    owner?: string; status: "loading" | "ready" | "error"; records: TeacherSupportItem[];
  }>({status:"loading", records:[]});
  const historySequence = useRef(0);
  const [campHighlight, setCampHighlight] = useState<MyCampHighlight | null>(null);
  const [growthPlan, setGrowthPlan] = useState<SelfGrowthPlan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [profileFailed,setProfileFailed] = useState(false);
  const profileSeq = useRef(0);
  const inFlight = useRef(new Set<string>());
  const attempts = useRef(new Map<string,string>());
  const [sending,setSending] = useState({reflection:false,leave:false});
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState("");
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinError, setCheckinError] = useState("");
  const checkinFlight = useRef<symbol | null>(null);
  const checkinAttempts = useRef(new Map<string, string>());
  const [doneMsg, setDoneMsg] = useState("");
  const [justCheckedIn, setJustCheckedIn] = useState(false);
  const [justFinishedPrep, setJustFinishedPrep] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    category: SUPPORT_TICKET_CATEGORIES[0],
    content: "",
    hideFromMentor: true,
    isAnonymous: false,
  });
  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [ticketMsg, setTicketMsg] = useState("");
  const [lastSentTicket, setLastSentTicket] = useState("");
  const [ticketError, setTicketError] = useState("");
  const [ticketUncertain, setTicketUncertain] = useState(false);
  const ticketFlight = useRef<symbol | null>(null);
  const ticketAttempt = useRef<{owner:string; fingerprint:string; key:string} | null>(null);
  const [reflectionForm, setReflectionForm] = useState({
    dayLabel: "Day1",
    courseTitle: "",
    content: "",
  });
  const reflectionContext = useRef<PreserviceFormContext | null>(null);
  const leaveContext = useRef<PreserviceFormContext | null>(null);
  const [leaveForm, setLeaveForm] = useState({
    leaveDate: businessDate(),
    reason: "",
    proofNote: "",
  });
  const [preMsg, setPreMsg] = useState("");
  const [preErr, setPreErr] = useState("");
  const [leaveMsg, setLeaveMsg] = useState("");
  const [leaveErr, setLeaveErr] = useState("");
  const [tab, setTab] = useState<"today" | "tools" | "archive">("today");
  const tabBarRef = useRef<HTMLDivElement | null>(null);
  const switchTab = (next: "today" | "tools" | "archive", scrollToTab = false) => {
    setTab(next);
    if (scrollToTab) {
      window.setTimeout(() => {
        tabBarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    }
  };
  const [resources, setResources] = useState<TeachingResourceItem[]>([]);
  const [prepDone, setPrepDone] = useState<boolean[]>([]);
  const [moduleFlags, setModuleFlags] = useState({
    onboardingCamp: true,
    supportDesk: true,
    adaptationCheck: true,
    focusedNewTeacherMode: false,
    probationReview: false,
  });
  const [moduleFlagsLoaded, setModuleFlagsLoaded] = useState(false);
  const [selectedBadge, setSelectedBadge] = useState<GrowthBadge | null>(null);

  const { user } = useAuth();
  const openSupport = (id?: string) => {
    if (!moduleFlagsLoaded || !moduleFlags.supportDesk) return;
    setTab("tools");
    router.replace(teacherSupportHref(id), { scroll: false });
    window.setTimeout(() => document.getElementById("my-support-tickets")?.scrollIntoView({ block: "start" }), 80);
  };
  useEffect(() => {
    if (requestedTicket && moduleFlagsLoaded && moduleFlags.supportDesk) setTab("tools");
  }, [requestedTicket, moduleFlagsLoaded, moduleFlags.supportDesk]);
  const located = !!requestedReply && me?.id === user?.teacherProfileId &&
    me?.mentorshipLogs.some(l => l.id === requestedReply && l.logType === "新师自打卡" && !!l.mentorReply);
  useEffect(() => {
    if (requestedReply && !requestedTicket) setTab("archive");
    else if (practiceView && !requestedTicket) setTab("today");
  },[requestedReply,requestedTicket,practiceView,visitKey]);
  useEffect(() => {
    if (!requestedReply || requestedTicket || tab !== "archive" || !me) return;
    const target = document.getElementById("my-mentor-reply");
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:"center"});
  },[requestedReply,requestedTicket,tab,me]);
  const supportOwner = useRef(user?.id);
  supportOwner.current = user?.id;
  const tickets = history.owner === user?.id ? history.records : [];
  const historyStatus = history.owner === user?.id ? history.status : "loading";
  const loadHistory = async () => {
    const owner = user?.id;
    if (!owner) return;
    const seq = ++historySequence.current;
    const current = () => supportOwner.current === owner && historySequence.current === seq;
    setHistory(previous => ({owner,status:"loading",records:previous.owner === owner ? previous.records : []}));
    try {
      const response = await fetch("/api/support-tickets?mine=1", {cache:"no-store",signal:AbortSignal.timeout(15000)});
      if (response.status === 401 || response.status === 403) {
        if (current()) setHistory({ owner, status: "error", records: [] });
        return;
      }
      const data = response.ok ? await response.json() : null;
      if (!Array.isArray(data?.tickets)) throw new Error("history unavailable");
      if (current()) setHistory({owner,status:"ready",records:data.tickets});
    } catch {
      if (current()) setHistory(previous => ({...previous,owner,status:"error"}));
    }
  };
  const load = () => {
    void loadHistory();
    const seq = ++profileSeq.current;
    const fresh = () => seq === profileSeq.current && supportOwner.current === user?.id;
    fetch("/api/teachers",{cache:"no-store",signal:AbortSignal.timeout(15000)})
      .then(async r => {
        if (!r.ok) throw new Error();
        const d = await r.json();
        if (!Array.isArray(d?.teachers)) throw new Error();
        const profile = d.teachers.find((t: {id:string}) => t.id === user?.teacherProfileId);
        if (user?.teacherProfileId && !profile) throw new Error();
        if (fresh()) { setMe(profile || null); setProfileFailed(false); }
      })
      .catch(() => { if (fresh()) setProfileFailed(true); })
      .finally(() => { if (fresh()) setLoaded(true); });

    // 岗前训练营亮点卡：若已入营则展示积分/PASS卡速览
    fetch("/api/onboarding-camp")
      .then((r) => (r.ok ? r.json() : null))
      .then((cd) => {
        if (!cd || cd.error || !cd.activeCamp) return;
        // enrollments 已按登录者可见范围行级过滤；新师视角只会返回本人入营记录
        if (!fresh()) return;
        const myRow = (cd.enrollments || []).find((row:{teacherId:string}) => row.teacherId === user?.teacherProfileId);
        if (!myRow) setCampHighlight(null);
        if (myRow) {
          setCampHighlight({
            campName: cd.activeCamp.name, participation:myRow.participation,
            teamName: myRow.teamName,
            totalEarned: myRow.totalEarned,
            availablePoints: myRow.availablePoints,
            hasPassCard: myRow.hasPassCard,
          });
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (user) load();
  }, [user]);

  useEffect(() => {
    const teacherId = me?.id;
    if (!teacherId) {
      setGrowthPlan(null);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/teachers/${encodeURIComponent(teacherId)}/growth`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        if (Array.isArray(data.goals)) {
          setGrowthPlan({
            goals: data.goals.map((goal: { id: string; title: string; status: string; dueDate: string }) => ({
              id: goal.id, title: goal.title, status: goal.status, dueDate: goal.dueDate,
            })),
            practice: data.practice,
          });
        }
      })
      .catch(() => {
        // 成长计划读取失败不影响档案其他内容的展示。
      });
    return () => controller.abort();
  }, [me?.id]);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.config?.teachingResources ?? d?.teachingResources;
        if (Array.isArray(list)) setResources(list);
        const flags = d?.moduleFlags ?? d?.config?.moduleFlags;
        if (flags && typeof flags === "object") {
          setModuleFlags({
            onboardingCamp: flags.onboardingCamp !== false,
            supportDesk: flags.supportDesk !== false,
            adaptationCheck: flags.adaptationCheck !== false,
            focusedNewTeacherMode: flags.focusedNewTeacherMode === true,
            probationReview: flags.probationReview === true,
          });
        }
      })
      .catch(() => {})
      .finally(() => setModuleFlagsLoaded(true));
  }, []);

  const showToolsTab =
    moduleFlagsLoaded && (moduleFlags.supportDesk || !moduleFlags.focusedNewTeacherMode);
  useEffect(() => {
    if (moduleFlagsLoaded && tab === "tools" && !showToolsTab) setTab("today");
  }, [moduleFlagsLoaded, tab, showToolsTab]);

  const meId = me?.id;
  useEffect(() => {
    if (!meId) return;
    try {
      const raw = localStorage.getItem(`my-growth-prep-checklist:${meId}`);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      setPrepDone(
        PREP_CHECKLIST_ITEMS.map((_, i) => Boolean(Array.isArray(parsed) && parsed[i]))
      );
    } catch {
      setPrepDone(PREP_CHECKLIST_ITEMS.map(() => false));
    }
  }, [meId]);

  const togglePrep = (idx: number) => {
    if (!meId) return;
    const next = PREP_CHECKLIST_ITEMS.map((_, i) =>
      i === idx ? !prepDone[i] : Boolean(prepDone[i])
    );
    try {
      localStorage.setItem(`my-growth-prep-checklist:${meId}`, JSON.stringify(next));
    } catch {
      // 本地存储不可用时仍允许本次会话勾选
    }
    setPrepDone(next);
    if (next.every(Boolean) && !prepDone.every(Boolean)) {
      setJustFinishedPrep(true);
      window.setTimeout(() => setJustFinishedPrep(false), 1400);
    }
  };

  const [today, setToday] = useState(() => businessDate());
  useEffect(() => {
    const refreshDay = () => setToday(businessDate());
    const timer = window.setInterval(refreshDay, 30_000);
    window.addEventListener("focus", refreshDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshDay);
    };
  }, []);
  useEffect(() => {
    checkinFlight.current = null;
    checkinAttempts.current.clear();
    setCheckingIn(false);
    setNote("");
    setShowNote(false);
    setCheckinError("");
    setDoneMsg("");
  }, [user?.id, user?.teacherProfileId]);
  const checkedToday = Boolean(
    me?.mentorshipLogs.some(l => l.logType === "新师自打卡" && !!l.logDate && mentorshipDay(l.logDate) === today)
  );

  const handleQuickCheckin = async () => {
    if (!me?.selfCheckin?.canCheckin || me.id !== user?.teacherProfileId || checkinFlight.current) return;
    const flight = Symbol();
    const owner = user.id;
    const current = () => checkinFlight.current === flight && supportOwner.current === owner;
    checkinFlight.current = flight;
    setCheckingIn(true);
    setDoneMsg("");
    setCheckinError("");
    const payload = JSON.stringify({
      logType: "新师自打卡", strengths: "已提交今日打卡", improvements: me.selfCheckin.canContact ? note.trim() : "",
    });
    try {
      let key = checkinAttempts.current.get(payload);
      if (!key) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        key = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
        checkinAttempts.current.set(payload, key);
      }
      const res = await fetch("/api/mentorship", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Checkin-Attempt": key },
        body: payload, signal: AbortSignal.timeout(15000),
      });
      const data = await res.json().catch(() => null);
      if (!current()) return;
      if (!res.ok && res.status < 500) {
        setCheckinError((data?.error || "这次未能打卡。") + " 小记已保留，请核对后重试。");
        return;
      }
      const log = data?.log;
      if (!res.ok || !log?.id || log.teacherId !== me.id || log.logType !== "新师自打卡" || !log.logDate) {
        throw new Error("missing check-in receipt");
      }
      checkinAttempts.current.clear();
      setToday(businessDate());
      setMe(prev => prev?.id === me.id ? {
        ...prev, mentorshipLogs: [log, ...prev.mentorshipLogs.filter(item => item.id !== log.id)],
      } : prev);
      setDoneMsg(`${log.logDate} 打卡已完成`);
      setJustCheckedIn(true);
      window.setTimeout(() => setJustCheckedIn(false), 1400);
      setNote("");
      setShowNote(false);
    } catch {
      if (current()) setCheckinError("还没收到打卡确认，小记已保留。保持内容不变再试一次，不会重复记录。");
    } finally {
      if (current()) {
        checkinFlight.current = null;
        setCheckingIn(false);
      }
    }
  };

  useEffect(() => {
    ticketFlight.current = null;
    ticketAttempt.current = null;
    setTicketSubmitting(false);
    setTicketError("");
    setTicketUncertain(false);
    setTicketMsg("");
    setLastSentTicket("");
    setTicketForm({category:SUPPORT_TICKET_CATEGORIES[0],content:"",hideFromMentor:true,isAnonymous:false});
  }, [user?.id]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ticketFlight.current || !user?.id) return;
    const payload = supportRequestPayload(ticketForm);
    if (!payload.content) {
      setTicketError("请写下你想获得什么帮助，内容不会丢失。");
      return;
    }
    const owner = user.id;
    const flight = Symbol();
    ticketFlight.current = flight;
    const current = () => supportOwner.current === owner && ticketFlight.current === flight;
    setTicketSubmitting(true);
    setTicketMsg("");
    setLastSentTicket("");
    setTicketError("");
    let sent = false;
    try {
      const fingerprint = supportRequestFingerprint(payload);
      let attempt = ticketAttempt.current;
      if (!attempt || attempt.owner !== owner || attempt.fingerprint !== fingerprint) {
        const nonce = crypto.randomUUID();
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprint));
        if (!current()) return;
        const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,"0")).join("");
        attempt = {owner,fingerprint,key:`${nonce}.${hex}`};
        ticketAttempt.current = attempt;
      }
      sent = true;
      const response = await fetch("/api/support-tickets", {
        method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(15000),
        body:JSON.stringify({...payload,idempotencyKey:attempt.key}),
      });
      const data = await response.json().catch(() => null);
      if (!current()) return;
      if (!response.ok && response.status >= 400 && response.status < 500) {
        const detail = typeof data?.error === "string" ? data.error : "没能发送。请检查后重试，草稿仍在。";
        setTicketError(detail + (ticketUncertain ? " 上一次发送结果仍不确定；恢复后请重试同一次发送。" : ""));
        return;
      }
      if (!response.ok || typeof data?.ticket?.id !== "string" || !data.ticket.id) throw new Error("receipt unavailable");

      ticketAttempt.current = null;
      setLastSentTicket(data.ticket.id);
      setTicketUncertain(false);
      setTicketForm(previous => ({...previous,content:"",isAnonymous:false}));
      setTicketMsg(payload.isAnonymous
        ? "已匿名发给支持团队，你可以在「我的求助记录」里看回复、补充情况。"
        : "已发给支持团队，你可以在「我的求助记录」里看回复、补充情况。");
      void loadHistory();
    } catch {
      if (!current()) return;
      if (sent) setTicketUncertain(true);
      setTicketError(sent
        ? "还不能确认是否送达。草稿已保留，请重试同一次发送，不会重复创建求助。"
        : "当前页面无法安全准备发送。请确认使用安全连接后重试，草稿仍在。");
    } finally {
      if (current()) {
        ticketFlight.current = null;
        setTicketSubmitting(false);
      }
    }
  };

  const supportHistory = () => <TeacherSupportHistory
    key={user?.id ?? "my-support"} records={tickets} listStatus={historyStatus}
    requestedId={requestedTicket} onSelect={openSupport} onRefresh={() => void loadHistory()}
  />;
  const ticketFieldsLocked = ticketSubmitting || ticketUncertain;

  const currentPreserviceContext = () => me?.cohort?.id ? {
    cohortId: me.cohort.id, trainingRound: me.trainingRound || 1,
  } : null;

  const submitTraining = async (e:React.FormEvent, type:"reflection"|"leave") => {
    e.preventDefault();
    if (inFlight.current.has(type) || !me || !user || me.id !== user.teacherProfileId) return;
    const reflection = type === "reflection";
    const setError = reflection ? setPreErr : setLeaveErr;
    const setMessage = reflection ? setPreMsg : setLeaveMsg;
    const captured = reflection ? reflectionContext : leaveContext;
    captured.current ??= currentPreserviceContext();
    const context = captured.current;
    setMessage("");
    setError("");
    if (!context || context.cohortId !== me.cohort?.id || context.trainingRound !== (me.trainingRound || 1)) {
      setError("这份草稿不属于当前报名。请先复制内容，核对期次后再填写。"); return;
    }
    if (!navigator.onLine) { setError("网络已断开，这次没有发出。内容还在，联网后可以重试。"); return; }
    inFlight.current.add(type);
    setSending(v => ({...v,[type]:true}));
    // 浏览器只保留待确认的随机单号，不保存心得、请假原因或凭证。
    const scope = JSON.stringify(["preservice",user.id,me.id,type,context.cohortId,context.trainingRound]);
    try {
      let key = attempts.current.get(scope);
      try { key ??= sessionStorage.getItem(scope) || undefined; } catch { /* 仅本页重试 */ }
      if (!key) key = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,"0")).join("");
      attempts.current.set(scope,key);
      try {sessionStorage.setItem(scope,key);} catch { /* 仅本页重试 */ }
      const res = await fetch("/api/preservice",{
        method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(15000),
        body:JSON.stringify({action:"submit_"+type,...(reflection ? reflectionForm : leaveForm),...context,idempotencyKey:key}),
      });
      const data = await res.json();
      const receipt = reflection ? data?.submission : data?.leave;
      if (res.status >= 500 || (res.ok && (!receipt?.id || receipt.teacherId !== me.id))) throw new Error();
      if (res.ok || (res.status === 409 && data.error?.includes("内容或期次已变化"))) {
        attempts.current.delete(scope);
        try {sessionStorage.removeItem(scope);} catch { /* 仅本页重试 */ }
      }
      if (!res.ok) {
        setError((data.error || "未能提交。") + " 内容已保留。");
        return;
      }
      captured.current = null;
      if (reflection) setReflectionForm({dayLabel:"Day1",courseTitle:"",content:""});
      else setLeaveForm({leaveDate:businessDate(),reason:"",proofNote:""});
      setMessage((reflection ? "培训心得" : "请假申请") + (data.replayed ? "已收到，未重复提交。" : "已提交。") + "可以在下方查看处理结果。");
      load();
    } catch {
      setError("还没收到提交结果。内容已保留，保持原内容重试可核对结果，不会重复提交。");
    } finally {
      inFlight.current.delete(type);
      setSending(v => ({...v,[type]:false}));
    }
  };

  if (!loaded) {
    return <div className="text-secondary py-12 text-center text-sm">正在打开你的成长主页...</div>;
  }

  if (profileFailed && !me) return <div className="surface-danger-soft rounded-xl border p-5 text-sm" role="alert">
    没能读取你的成长档案，请检查网络后重试。
    <button type="button" className="btn-secondary ml-2" onClick={() => {setLoaded(false);load();}}>重试</button>
  </div>;

  if (!me) {
    return (
      <div className="card-surface p-10 text-center space-y-2 max-w-lg mx-auto mt-10">
        <div className="text-base font-bold">尚未关联新教师成长档案</div>
        <p className="text-secondary text-xs">
          你的账号还没有关联到个人成长档案，请联系师训老师或 HR 帮你完成绑定，绑定后刷新页面就能看到成长记录啦。
        </p>
      </div>
    );
  }

  const avgMentorLogScore = typeof me.radarMentorAvg === "number" ? me.radarMentorAvg : null;

  const currentMonth=businessDate().slice(0,7);
  const attendance=me.teachingMetrics?.find(m=>m.period<currentMonth)?.attendanceRate;
  const latestAttendance=attendance==null?null:Math.round(attendance);
  const focusTags = parseStringListJson(me.preService?.focusTagsJson);
  const scores=me.learningScores;
  const realDimensions = [
    scores?.subject!=null ? {dim:"学科功底",value:Math.round(scores.subject)} : null,
    avgMentorLogScore !== null ? { dim: "磨课督课", value: avgMentorLogScore } : null,
    latestAttendance !== null ? { dim: "课堂出勤", value: latestAttendance } : null,
  ].filter((x): x is { dim: string; value: number } => x !== null);

  const admissionStep = me.admissionGate;
  const isPreServiceStage = PRE_SERVICE_STAGES.includes(me.stage);
  const showPrepChecklist = ["待入职", "岗前培训中", "项目试用期"].includes(me.stage);
  const showCampHighlight = moduleFlagsLoaded && moduleFlags.onboardingCamp;
  const showAdaptationCheck = moduleFlagsLoaded && moduleFlags.adaptationCheck;
  const showSupportDesk = moduleFlagsLoaded && moduleFlags.supportDesk;
  const focusedNewTeacherMode = moduleFlagsLoaded && moduleFlags.focusedNewTeacherMode;
  const prepDoneCount = prepDone.filter(Boolean).length;
  const myResources = resources.filter(
    (r) => r.project === "全部" || r.project === me.project
  );
  const visibleGrowthTabs: ReadonlyArray<{
    value: "today" | "tools" | "archive";
    label: string;
    badge?: number;
  }> = [
    { value: "today", label: "今日聚焦" },
    ...(showToolsTab
      ? [
          {
            value: "tools" as const,
            label: "备课与求助",
            badge: showSupportDesk
              ? tickets.filter((ticket) => !isAnsweredClosure(ticket)).length || undefined
              : undefined,
          },
        ]
      : []),
    { value: "archive", label: "成长档案" },
  ];
  const prepChecklistCard = showPrepChecklist ? (
    <BentoCard as="section" ariaLabel="首次接班准备清单" className="relative space-y-3">
      <CelebrateBurst active={justFinishedPrep} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-sm flex items-center gap-2">
          <CheckCircle2 className="size-4 text-(--growth-color)" />
          首次接班准备清单
        </h2>
        <span className="surface-growth-soft rounded-full border px-2.5 py-1 text-xs font-bold tabular-nums">
          {prepDoneCount} / {PREP_CHECKLIST_ITEMS.length}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-(--surface-subtle) overflow-hidden">
        <div
          className="h-full rounded-full bg-(--growth-color) transition-all"
          style={{ width: `${(prepDoneCount / PREP_CHECKLIST_ITEMS.length) * 100}%` }}
        />
      </div>
      <div className="divide-y divide-(--border-subtle)">
        {PREP_CHECKLIST_ITEMS.map((item, idx) => (
          <div
            key={item}
            className={`py-2.5 text-xs transition-colors ${
              prepDone[idx] ? "text-secondary" : ""
            }`}
          >
            <TactileCheckbox
              checked={Boolean(prepDone[idx])}
              onChange={() => togglePrep(idx)}
              label={<span className={prepDone[idx] ? "line-through opacity-70" : ""}>{item}</span>}
            />
          </div>
        ))}
      </div>
      <p className="text-muted text-[11px]">勾选进度只保存在你自己的浏览器里，不进入考核。</p>
    </BentoCard>
  ) : null;
  const teachingResourcesCard = (
    <BentoCard as="section" ariaLabel="教学资源快捷入口" className="space-y-3">
      <h2 className="font-bold text-sm flex items-center gap-2">
        <BookOpen className="text-brand size-4" />
        教学资源快捷入口
      </h2>
      {myResources.length === 0 ? (
        <EmptyState
          illustration="garden"
          compact
          title="资源整理中"
          description="教研与师训团队正在整理示范课与备课资源链接，可先向带教导师获取。"
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {myResources.map((r) => (
            <a
              key={r.id}
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="surface-subtle card-interactive rounded-xl border border-(--border-subtle) p-3 space-y-1.5 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    RESOURCE_CATEGORY_STYLE[r.category] || "surface-subtle text-secondary"
                  }`}
                >
                  {r.category}
                </span>
                <span className="text-muted text-[10px]">{r.project === "全部" ? "全部项目" : r.project}</span>
              </div>
              <div className="text-xs font-bold leading-5">{r.title}</div>
              {r.desc && <div className="text-secondary text-[11px] leading-4">{r.desc}</div>}
            </a>
          ))}
        </div>
      )}
    </BentoCard>
  );
  const stageWelcome =
    me.stage === PRESERVICE_LOSS
      ? "这一段旅程告一段落，你的努力都被看见了，有需要随时联系师训老师。"
      : me.stage === "待入营"
        ? "欢迎加入！入营前可以先熟悉环境，任何疑问都可以随时问师训老师。"
        : me.stage === "职前培训中"
          ? "职前培训进行中，按自己的节奏吸收就好，每天一点进步都算数。"
          : me.stage === "二培待分班"
            ? "再练一轮是为了更从容地上讲台，我们陪你把上次的重点补扎实。"
            : ["待总监审批", "待人力核验", "待校长终审"].includes(me.stage)
              ? "终试已完成，录用流程正在推进，安心等待好消息。"
              : me.stage === "待入职"
                ? "正在等待办理入职。可以先用接班准备清单从容备课。"
                : me.stage === "岗前培训中"
                  ? "岗前培训中，先把首课准备扎实。"
                  : me.stage === "项目试用期"
                    ? `${me.onboardWeeks > 0 ? "试用期第 " + me.onboardWeeks + " 周，" : ""}可以在这里查看练习和接班安排。`
                    : me.stage === "独立阶段"
                      ? "已进入独立阶段，恭喜你！这里仍会持续记录你的每一步成长。"
                      : CHURN_STAGES.some((stage) => stage === me.stage)
                        ? "感谢你在岗位上的付出，这里保留了你的历史成长足迹。"
                        : "欢迎查看你的个人成长档案与历史足迹。";

  const onboardInfo = computeOnboardDays(me.onboardDate, me.stage, today);
  const growthBadges = computeGrowthBadges({
    stage: me.stage,
    onboardDate: me.onboardDate,
    today,
    hasProfile: true,
    growthEvidence: me.growthEvidence,
    mentorshipLogs: me.mentorshipLogs,
    goals: growthPlan?.goals,
    practiceEvents: growthPlan?.practice?.events,
    campEnrollments:
      campHighlight &&
      !campHighlight.participation.includes("预排") &&
      (campHighlight.totalEarned > 0 || Boolean(campHighlight.participation.trim()))
        ? [{ status: campHighlight.participation.includes("结营") ? "已结营" : "", participation: campHighlight.participation }]
        : [],
  });
  const unlockedBadgeCount = growthBadges.filter((badge) => badge.unlocked).length;
  const projectMascot = getProjectMascot(me.project);
  const visiblePracticeLogs = [...me.mentorshipLogs]
    .filter((log) => log.logType !== "新师自打卡")
    .sort((a, b) => a.logDate.localeCompare(b.logDate) || a.id.localeCompare(b.id));
  const practiceObservations = [...(growthPlan?.practice?.observations ?? [])]
    .sort((a, b) => a.date.localeCompare(b.date));
  const growthSeries = buildGrowthStepSeries(practiceObservations, me.mentorshipLogs);
  const stepAxisLabels: Record<number, string> = {
    1: "起步练习",
    2: "提示后完成",
    3: "独立驾驭",
  };
  const practiceEvents = growthPlan?.practice?.events ?? [];
  const revokedEventIds = new Set(
    practiceEvents
      .filter((event) => event.kind === "撤销" && event.relatedId)
      .map((event) => event.relatedId)
  );
  const livePracticeMilestones = practiceEvents
    .filter(
      (event) =>
        ["建议独立试教", "首次真实授课", "首次独立授课", "首次持续带班", "稳定履职"].includes(event.kind) &&
        !revokedEventIds.has(event.id)
    )
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  const achievedGoals = (growthPlan?.goals ?? []).filter((goal) => goal.status === "已达成");

  return (
    <PageWrapper className="space-y-6">
      {profileFailed && <p role="alert" className="surface-danger-soft p-2 text-xs">档案未能刷新，显示的是上次记录。
        <button type="button" className="btn-secondary ml-2" onClick={load}>重试</button></p>}
      {requestedReply && !requestedTicket && (!located || isPreServiceStage) &&
        <p id="my-mentor-reply" tabIndex={-1} role="status" className="surface-subtle p-3 text-sm">这条回复暂时无法打开，请在本人的成长记录中核对。</p>}
      <div className="hero-aurora p-6 lg:p-7 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight">
              {me.name}（{me.classRole}）
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/85">
              <StatusBadge label={displayStageLabel(me.stage, "teacher")} tone="brand" />
              <ProjectBadge project={me.project} size="sm" />
              {me.onboardDate ? (
                <CohortBadge kind="month" name={me.onboardDate.slice(0, 7)} size="sm" />
              ) : me.cohort?.name ? (
                <CohortBadge kind="preservice" name={me.cohort.name} mode={me.cohort.mode} status={me.cohort.status} size="sm" className="max-w-full whitespace-normal! wrap-anywhere" />
              ) : null}
              <span>带教导师：{me.selfCheckin?.canContact ? me.mentorName : "安排中"}</span>
              {me.onboardWeeks > 0 && <span>第 {me.onboardWeeks} 周</span>}
            </div>
            <p className="text-xs text-white/75 mt-1.5 leading-5">{stageWelcome}</p>
            <div className="mt-3 inline-flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-(--border-subtle) bg-(--surface-card) px-3.5 py-2 text-(--page-text) shadow-xs">
              <Sparkles className="size-4 shrink-0 text-brand" aria-hidden="true" />
              <span className="text-sm font-extrabold tabular-nums">{onboardInfo.label}</span>
              <span className="text-xs text-secondary">{me.name}，欢迎回到你的成长空间</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3 max-sm:w-full max-sm:justify-between">
            {projectMascot && (
              <div className="flex items-end gap-2">
                <img
                  src={projectMascot.src}
                  alt={projectMascot.alt}
                  width={projectMascot.width}
                  height={projectMascot.height}
                  decoding="async"
                  fetchPriority="high"
                  className="h-24 w-auto object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.28)] sm:h-28"
                />
              </div>
            )}
            {isPreServiceStage ? (
              <div className="rounded-2xl border border-(--border-subtle) bg-(--surface-card) px-4 py-3 text-(--page-text) shadow-xs">
                <div className="text-xs font-medium text-secondary">本轮职前记分（可能含预填）</div>
                <div className="text-base font-extrabold tabular-nums">{scores?.points==null?"待核对":scores.points+" 分"}</div>
              </div>
            ) : tab === "today" && me.selfCheckin?.canCheckin && (
              <button type="button" className="inline-flex items-center gap-2 rounded-xl bg-(--surface-card) px-4 py-3 text-sm font-bold text-brand shadow-xs hover:underline"
                onClick={() => {
                  const section = document.getElementById("daily-checkin");
                  section?.scrollIntoView({block:"start"});
                  section?.querySelector<HTMLElement>("h2")?.focus({preventScroll:true});
                }}>
                <CheckCircle2 className="size-4" aria-hidden="true"/>
                {checkedToday ? "今天已打卡，查看详情" : "去今日打卡"} →
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-2xl bg-(--surface-card) text-(--page-text) p-4 shadow-xs">
          <p className="mb-3 text-xs text-secondary">
            {moduleFlags.probationReview
              ? "当前成长阶段 · 独立授课经历与转正阶段分开记录"
              : "当前成长阶段 · 按真实学习与课堂历程逐步记录"}
          </p>
          <SproutGrowthPath currentStep={getTeacherJourneyStep(me.stage)} steps={teacherJourneySteps} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BentoCard as="section" ariaLabel="我的成长徽章墙" className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Award className="size-4 text-(--warm-color)" aria-hidden="true" />
              我的成长徽章墙
            </h2>
            <span className="text-xs font-semibold text-secondary tabular-nums">
              已点亮 {unlockedBadgeCount} / {growthBadges.length}
            </span>
          </div>
          <p className="text-[11px] leading-4 text-muted">点击任意勋章，可查看大图与解锁条件。</p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {growthBadges.map((badge) => {
              const artwork = GROWTH_BADGE_ARTWORK[badge.key];
              return (
                <button
                  key={badge.key}
                  type="button"
                  onClick={() => setSelectedBadge(badge)}
                  aria-label={`${artwork.number} ${badge.label}，${badge.unlocked ? "已点亮" : "待点亮"}，点击查看详情`}
                  className={`group relative flex min-w-0 cursor-pointer flex-col items-center rounded-xl border p-2.5 text-center transition-all focus-visible:outline-2 focus-visible:outline-(--brand-color) ${
                    badge.unlocked
                      ? "surface-growth-soft border-(--growth-border) hover:-translate-y-0.5 hover:shadow-sm"
                      : "surface-subtle border-(--border-subtle) text-muted hover:border-(--border-strong)"
                  }`}
                >
                  {!badge.unlocked && (
                    <span
                      aria-hidden="true"
                      className="absolute top-2 right-2 inline-flex size-5 items-center justify-center rounded-full border border-(--border-subtle) bg-(--surface-card) text-muted"
                    >
                      <Lock className="size-3" />
                    </span>
                  )}
                  <img
                    src={artwork.src}
                    alt={artwork.alt}
                    width={88}
                    height={88}
                    loading="lazy"
                    decoding="async"
                    className={`size-20 object-contain transition-transform sm:size-[88px] ${
                      badge.unlocked
                        ? "drop-shadow-[0_6px_12px_rgba(5,150,105,0.22)] group-hover:scale-105"
                        : "opacity-55 grayscale"
                    }`}
                  />
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold wrap-anywhere">
                    {badge.unlocked && (
                      <CheckCircle2 className="size-3.5 shrink-0 text-(--growth-color)" aria-hidden="true" />
                    )}
                    {badge.label}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-secondary">
                    {badge.unlocked ? "已点亮，继续保持" : badge.unlockHint}
                  </span>
                </button>
              );
            })}
          </div>
        </BentoCard>

        <BentoCard as="section" ariaLabel="成长进步阶梯曲线与最近亮点" className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Sparkles className="size-4 text-brand" aria-hidden="true" />
                成长进步阶梯曲线
              </h2>
              <p className="mt-0.5 text-xs leading-5 text-secondary">
                按时间记录课堂观察的每一步，有起伏也没关系。
              </p>
            </div>
            <button
              type="button"
              onClick={() => switchTab("archive", true)}
              className="text-xs font-semibold text-brand hover:underline cursor-pointer"
            >
              查看完整成长档案 →
            </button>
          </div>
          {growthSeries.points.length === 0 ? (
            <EmptyState
              illustration="garden"
              compact
              title="成长阶梯正在绘制"
              description="导师记录课堂观察后，这里会按时间显示你的成长步伐。"
            />
          ) : (
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={growthSeries.points}
                  margin={{ top: 8, right: 12, bottom: 4, left: 8 }}
                >
                  <defs>
                    <linearGradient id="growthStepFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-primary)" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="var(--chart-primary)" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: "var(--text-secondary)" }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--chart-grid)" }}
                  />
                  <YAxis
                    domain={[1, 3]}
                    ticks={[1, 2, 3]}
                    width={78}
                    tick={{ fontSize: 11, fill: "var(--text-secondary)" }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(value) => stepAxisLabels[Number(value)] ?? ""}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--surface-card)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "0.65rem",
                      boxShadow: "var(--card-shadow)",
                      color: "var(--page-text)",
                      fontSize: "12px",
                    }}
                    labelStyle={{ color: "var(--text-secondary)", fontWeight: 600 }}
                    itemStyle={{ color: "var(--brand-text)" }}
                    formatter={(value, _name, item) => {
                      const payload = (item as { payload?: GrowthStepPoint } | undefined)?.payload;
                      const label = payload
                        ? `${payload.stepLabel}${payload.badge ? " · " + payload.badge : ""}`
                        : String(value);
                      return [label, "课堂观察"];
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="step"
                    name="成长阶梯"
                    stroke="var(--chart-primary)"
                    strokeWidth={2.5}
                    fill="url(#growthStepFill)"
                    dot={{ r: 4, fill: "var(--chart-primary)", stroke: "var(--surface-card)", strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          {growthSeries.highlights.length > 0 && (
            <div className="space-y-2 border-t border-(--border-subtle) pt-3">
              <h3 className="text-xs font-bold text-secondary">最近磨课亮点</h3>
              <ul className="space-y-2">
                {growthSeries.highlights.map((highlight, idx) => (
                  <li
                    key={`${highlight.date}-${idx}`}
                    className="surface-subtle rounded-xl border border-(--border-subtle) p-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-(--page-text)">
                        {highlight.courseLevel}
                        {highlight.unitTopic ? ` · ${highlight.unitTopic}` : ""}
                      </strong>
                      <span className="text-muted tabular-nums">{highlight.date}</span>
                    </div>
                    {highlight.strengths && (
                      <p className="mt-1 text-(--growth-text)">亮点：{highlight.strengths}</p>
                    )}
                    {highlight.studyReflection && (
                      <p className="mt-1 whitespace-pre-wrap text-secondary">
                        复盘：{highlight.studyReflection}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </BentoCard>
      </div>

      {/* 已入职阶段：3 Tab 置顶紧贴 Hero 下方，避免切 Tab 弹飞 */}
      {!isPreServiceStage && (
        <div ref={tabBarRef} className="scroll-mt-20">
          <SegmentedTabs
            ariaLabel="成长看板视图切换"
            value={tab}
            onChange={(next) => switchTab(next, false)}
            options={visibleGrowthTabs}
          />
        </div>
      )}

      {!isPreServiceStage && tab === "today" && <div ref={setPracticeSlot} className="empty:hidden" />}
      {(isPreServiceStage || tab === "today") && (
        <TeacherGrowthBoard teacher={me} audience="teacher" />
      )}

      {/* 岗前训练营速览：紧凑强调条，不与 Hero 争夺首屏 */}
      {(isPreServiceStage || tab === "today") && campHighlight && showCampHighlight && (
        <BentoCard tone="warm" padding="sm" className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="surface-warm-soft flex size-8 shrink-0 items-center justify-center rounded-lg border">
              <Flame className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold">
                {campHighlight.campName}
                <span className="block text-xs text-secondary">{campHighlight.participation}</span>
                <span className="text-secondary ml-2 text-xs font-semibold">{campHighlight.teamName}</span>
              </div>
              <div className="text-secondary mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                <span>
                  累计 <strong className="text-(--brand-text)">{campHighlight.totalEarned}</strong> · 可用{" "}
                  <strong className="text-(--growth-text)">{campHighlight.availablePoints}</strong> 分
                </span>
                <StatusBadge
                  label={campHighlight.hasPassCard ? "PASS 卡已持有" : "PASS 卡未兑换"}
                  tone={campHighlight.hasPassCard ? "warm" : "neutral"}
                  icon={campHighlight.hasPassCard ? <CheckCircle2 className="size-3.5" /> : undefined}
                />
              </div>
            </div>
          </div>
          <Link
            href="/onboarding-camp"
            className="btn-primary-glow inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold"
          >
            进入岗前训练营 <ChevronRight className="size-3.5" />
          </Link>
        </BentoCard>
      )}

      {moduleFlags.probationReview && tab === "archive" && (me.probationReview || me.stage === "项目试用期") && (
        <BentoCard as="section" ariaLabel="转正进度" className="space-y-2">
          <h2 className="text-sm font-bold">转正进度</h2>
          <p className="text-sm text-secondary">{teacherReviewProgress(me.probationReview, me.stage, today)}</p>
        </BentoCard>
      )}

      {/* 近况小关怀：今日 Tab（职前阶段隐藏，底部仍有成长小树洞求助通道） */}
      {!isPreServiceStage && tab === "today" && showAdaptationCheck && (
        <AdaptationCheck
          key={"adaptation"+me.id}
          changed={load}
          onOpenTickets={openSupport}
        />
      )}

      {/* 职前审核进度与自助服务（待入职后归入成长档案） */}
      {((isPreServiceStage && me.stage !== "待入营") ||
        (!isPreServiceStage && me.stage === "待入职" && tab === "archive")) && (
        <div className="space-y-4">
          <BentoCard as="section" ariaLabel="入职审核进度" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold">
                入职审核进度（第 {me.trainingRound || 1} 轮 · 当前：{displayStageLabel(me.stage, "teacher")}）
              </div>
              {me.stage === "二培待分班" && (
                <span className="surface-warm-soft rounded-lg border px-2.5 py-1 text-xs font-semibold">
                  下一轮培训安排以师训老师通知为准。想了解接下来怎么练，可以联系师训老师。
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              {[
                { key: "trainer", label: "1. 培训评估" },
                { key: "director", label: "2. 部门复核" },
                { key: "hr", label: "3. 入职材料核对" },
                { key: "principal", label: "4. 最终确认" },
                { key: "approved", label: "5. 录用待入职" },
              ].map((g) => {
                const gates = ["trainer", "director", "hr", "principal", "approved"];
                const cur = gates.indexOf(admissionStep || "trainer");
                const idx = gates.indexOf(g.key);
                const done = idx < cur || (me.stage === "待入职" && g.key === "approved");
                const active = idx === cur && me.stage !== "待入职";
                return (
                  <div
                    key={g.key}
                    className={`rounded-xl border p-2.5 text-center font-semibold ${
                      done
                        ? "surface-growth-soft"
                        : active
                          ? "surface-brand-soft font-extrabold"
                          : "surface-subtle text-muted"
                    }`}
                  >
                    {done ? "✓ " : ""}
                    {g.label}
                  </div>
                );
              })}
            </div>
          </BentoCard>

          {me.stage === "职前培训中" && me.cohort?.status === "进行中" && me.id === user?.teacherProfileId && (
            <PreServiceContacts account={user.id} cohortId={me.cohort?.id || ""} round={me.trainingRound || 1} />
          )}

          {me.stage === "职前培训中" && me.cohort?.status !== "进行中" &&
            <p className="text-sm text-secondary">本期暂不接收新心得或请假，已提交的内容仍可在下方查看。</p>}
          {me.stage === "职前培训中" && me.cohort?.status === "进行中" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={e => submitTraining(e,"reflection")} onChangeCapture={() => { reflectionContext.current ??= currentPreserviceContext(); }}
                className="card-surface p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm flex items-center gap-1.5">
                    <BookOpen className="size-4 text-(--brand-color)" /> 在线提交培训心得
                  </h2>
                </div>
                {preErr && <div role="alert" className="surface-danger-soft rounded-lg border p-2 font-semibold">{preErr}</div>}
                {preMsg && <div role="status" className="surface-growth-soft rounded-lg border p-2 font-semibold">{preMsg}</div>}
                <div className="grid grid-cols-3 gap-2">
                  <SelectField disabled={sending.reflection}
                    aria-label="心得日期"
                    value={reflectionForm.dayLabel}
                    onChange={(e) => setReflectionForm({ ...reflectionForm, dayLabel: e.target.value })}
                  >
                    <option value="Day1">第1天</option>
                    <option value="Day2">第2天</option>
                    <option value="Day3">第3天</option>
                    <option value="试讲复盘">试讲复盘</option>
                  </SelectField>
                  <input
                    required
                    disabled={sending.reflection} value={reflectionForm.courseTitle}
                    onChange={(e) => setReflectionForm({ ...reflectionForm, courseTitle: e.target.value })}
                    placeholder="课程/观摩主题，如：S1 绘本指令磨课"
                    className="input-refined col-span-2 px-3 py-2"
                  />
                </div>
                <textarea
                  rows={3}
                  required
                  disabled={sending.reflection} value={reflectionForm.content}
                  onChange={(e) => setReflectionForm({ ...reflectionForm, content: e.target.value })}
                  placeholder="写下今天的心得总结、课堂收获与待改进点..."
                  className="input-refined w-full px-3 py-2"
                />
                <div className="flex justify-end">
                  <button
                    disabled={sending.reflection} type="submit"
                    className="btn-primary-glow px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5"
                  >
                    <Send className="size-3.5" /> {sending.reflection ? "正在提交…" : preErr ? "重试提交心得" : "提交心得"}
                  </button>
                </div>
                {(me.submissions?.length ?? 0) > 0 ? (
                  <div className="pt-2 border-t border-(--border-subtle) space-y-2 max-h-40 overflow-y-auto">
                    {me.submissions!.map((s) => (
                      <div key={s.id} className="surface-subtle rounded-lg border p-2.5">
                        <div className="flex justify-between font-bold">
                          <span>{reflectionDay(s.dayLabel)} · {s.courseTitle}</span>
                          <span className={s.reviewedBy ? "text-(--growth-text)" : "text-muted"}>
                            {s.reviewedBy ? `点评人：${s.reviewedBy}` : "待审阅"}
                          </span>
                        </div>
                        <div className="text-secondary mt-0.5">{s.content}</div>
                        {s.reviewerComment && (
                          <div className="surface-brand-soft px-2 py-1 rounded-lg border mt-1">
                            老师批注：{s.reviewerComment}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="pt-2 border-t border-(--border-subtle)">
                    <EmptyState
                      illustration="garden"
                      compact
                      title="还没有培训心得记录"
                      description="在线提交后，培训师与师训老师会在这里审阅并回复。"
                    />
                  </div>
                )}
              </form>

              <form onSubmit={e => submitTraining(e,"leave")} onChangeCapture={() => { leaveContext.current ??= currentPreserviceContext(); }}
                className="card-surface p-5 space-y-3 text-xs">
                <h2 className="font-bold text-sm flex items-center gap-1.5">
                  <Calendar className="size-4 text-(--warm-color)" /> 职前在线请假申请
                </h2>
                <p className="text-secondary leading-relaxed">
                  本项目培训师和师训人员可能收到安排提醒。通知不含事由和证明，详情保存在有权限查看的档案中。只写安排所需的信息即可。
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-secondary block font-semibold mb-1">请假日期</label>
                    <input
                      type="date"
                      required
                      disabled={sending.leave} value={leaveForm.leaveDate}
                      onChange={(e) => setLeaveForm({ ...leaveForm, leaveDate: e.target.value })}
                      className="input-refined w-full px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-secondary block font-semibold mb-1">补充说明 / 证明</label>
                    <input
                      disabled={sending.leave} value={leaveForm.proofNote}
                      onChange={(e) => setLeaveForm({ ...leaveForm, proofNote: e.target.value })}
                      placeholder="如：上午校方手续，下午返营"
                      className="input-refined w-full px-3 py-2"
                    />
                  </div>
                </div>
                <textarea
                  rows={3}
                  required
                  disabled={sending.leave} value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  placeholder="请简述请假原因和预计返营或补课安排…"
                  className="input-refined w-full px-3 py-2"
                />
                {leaveErr && <div role="alert" className="surface-danger-soft rounded-lg border p-2 font-semibold">{leaveErr}</div>}
                {leaveMsg && <div role="status" className="surface-growth-soft rounded-lg border p-2 font-semibold">{leaveMsg}</div>}
                <div className="flex justify-end">
                  <button
                    disabled={sending.leave} type="submit"
                    className="btn-primary-glow px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5"
                  >
                    <Send className="size-3.5" /> {sending.leave ? "正在提交…" : leaveErr ? "重试提交请假申请" : "提交请假申请"}
                  </button>
                </div>
                {(me.leaveRequests?.length ?? 0) > 0 && (
                  <div className="pt-2 border-t border-(--border-subtle) space-y-2 max-h-40 overflow-y-auto">
                    {me.leaveRequests!.map((lv) => (
                      <div key={lv.id} className="surface-subtle rounded-lg border p-2.5">
                        <div className="flex justify-between font-bold">
                          <span>日期：{lv.leaveDate}</span>
                          <span
                            className={
                              lv.status === "已批准" ? "text-(--growth-text)" : "text-(--warm-text)"
                            }
                          >
                            {lv.status === "已驳回" ? "暂未批准" : lv.status}
                          </span>
                        </div>
                        <div className="text-secondary mt-0.5">{lv.reason}</div>
                        {lv.reviewerNote && (
                          <div className="text-secondary mt-1">
                            老师回复（{lv.reviewerName}）：{lv.reviewerNote}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </div>
          )}
        </div>
      )}

      {!isPreServiceStage && tab === "today" && !me.selfCheckin?.canCheckin && (
        <p className="surface-subtle p-3 rounded-xl text-sm">{me.selfCheckin?.reason || "正在核对入职信息，暂不能打卡。"}</p>
      )}
      {!isPreServiceStage && tab === "today" && me.selfCheckin?.canCheckin && (
      <BentoCard as="section" id="daily-checkin" ariaLabel="今日出勤与磨课打卡" className="relative scroll-mt-20 space-y-3">
        <CelebrateBurst active={justCheckedIn} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2
              className={`size-6 ${checkedToday ? "text-(--growth-color)" : "text-(--brand-color)"}`}
            />
            <div>
              <h2 className="font-bold text-sm" tabIndex={-1}>
                今日出勤与磨课打卡（{today}，北京时间）
              </h2>
              <div className="text-muted text-xs">
                {checkedToday ? "今天已打卡" : "完成出勤与磨课后再打卡。"}
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            {me.selfCheckin.canContact && <button
              type="button"
              onClick={() => setShowNote(!showNote)}
              className="text-secondary hover:text-(--brand-text) inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs cursor-pointer"
            >
              今日小记 / 状态标签
              {showNote ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </button>}
            <button
              type="button"
              onClick={() => switchTab("archive", true)}
              className="text-secondary hover:text-(--brand-text) inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs cursor-pointer"
            >
              查看导师回复 →
            </button>
            <button
              type="button"
              disabled={checkingIn}
              onClick={handleQuickCheckin}
              className="btn-primary-glow w-full sm:w-auto px-5 py-3 sm:py-2.5 rounded-xl text-base sm:text-sm font-bold cursor-pointer"
            >
              {checkingIn ? "提交中..." : checkinError ? "重试打卡" : checkedToday ? "再次打卡" : "一键今日打卡"}
            </button>
          </div>
        </div>

        {!me.selfCheckin.canContact ? <p className="text-secondary text-xs">{showSupportDesk && showToolsTab ? "带教导师安排中。需要了解进展，可在「备课与求助」里留言。" : "带教导师安排中，有需要可以联系师训老师。"}</p> : <>
        <p className="text-secondary text-xs leading-5">小记对导师可见，有回复后可到成长档案查看。{showSupportDesk && showToolsTab && <>如果有不方便直接向导师说的心里话或排班压力，可以用「备课与求助」里的
          <button
            type="button"
            onClick={() => switchTab("tools", true)}
            className="text-(--brand-text) cursor-pointer font-semibold underline"
          >
            成长小树洞
          </button>。</>}
        </p>
        {/* 手机端 H5 一键状态快捷点选 */}
        <div className="flex flex-wrap gap-1.5">
          {["今日状态很好", "首班有点紧张", "有课堂控场疑问", "通勤有些疲惫"].map((chip) => {
            const active = note.includes(chip);
            return (
              <button
                key={chip}
                disabled={checkingIn}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setShowNote(true);
                  setNote((prev) => {
                    const parts = prev.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
                    if (parts.includes(chip)) {
                      return parts.filter((p) => p !== chip).join("；");
                    }
                    if (prev.includes(chip)) {
                      return prev
                        .replace(chip, "")
                        .replace(/^[；;\s]+|[；;\s]+$/g, "")
                        .replace(/[；;]{2,}/g, "；");
                    }
                    return prev.trim() ? `${prev.trim()}；${chip}` : chip;
                  });
                }}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  active
                    ? "surface-brand-soft font-bold"
                    : "surface-subtle text-secondary hover:border-(--brand-soft-border)"
                }`}
              >
                {active ? "✓ " : "+ "}
                {chip}
              </button>
            );
          })}
        </div>

        {showNote && (
          <input
            value={note}
            disabled={checkingIn}
            onChange={(e) => setNote(e.target.value)}
            placeholder="选填：如今天有需要导师协助的问题可写在这里..."
            className="input-refined w-full px-3.5 py-2 text-xs"
          />
        )}

        </>}
        {checkinError && (
          <p role="alert" className="surface-danger-soft rounded-xl border p-2.5 text-xs font-semibold">
            {checkinError}
          </p>
        )}
        {doneMsg && (
          <div className="surface-growth-soft rounded-xl border p-2.5 text-xs font-semibold">
            {doneMsg}
          </div>
        )}
      </BentoCard>
      )}

      {!isPreServiceStage && tab === "today" && (
        <GrowthPlan key={me.id} teacherId={me.id} name={me.name} stage={me.stage} leadSlot={practiceSlot} selfOnly/>
      )}

      {/* Tab 1 底部：轻量提示条，引导前往「备课与求助」 */}
      {!isPreServiceStage && tab === "today" && showToolsTab && (
        <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed px-4 py-3 text-xs">
          <span className="text-secondary">
            {showSupportDesk
              ? "需要首次接班自检清单、教学资源入口或私密求助？"
              : "需要首次接班自检清单或教学资源？"}
          </span>
          <button
            type="button"
            onClick={() => switchTab("tools", true)}
            className="text-(--brand-text) hover:underline inline-flex cursor-pointer items-center gap-1 font-bold"
          >
            前往「备课与求助」→
          </button>
        </div>
      )}

      {/* Tab 2 备课与求助：左右两列 Bento 布局 */}
      {!isPreServiceStage && tab === "tools" && (
        <div className={`grid grid-cols-1 gap-5 ${showSupportDesk ? "lg:grid-cols-2" : ""}`}>
          {/* 左列：接班准备清单 + 教学资源 */}
          <div className="space-y-5">
            {focusedNewTeacherMode ? (
              <SmoothDisclosure summary="备课准备与教学资源（按需展开）">
                <div className="space-y-5 pt-2">
                  {prepChecklistCard}
                  {teachingResourcesCard}
                </div>
              </SmoothDisclosure>
            ) : (
              <>
                {prepChecklistCard}
                {teachingResourcesCard}
              </>
            )}
          </div>

          {/* 右列：成长小树洞（适应与求助） + 求助记录 */}
          {showSupportDesk && (
          <div className="space-y-5">
            <BentoCard as="section" ariaLabel="成长小树洞 · 适应与求助" tone="warm" className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-bold text-sm flex items-center gap-2">
                  <MessageCircleHeart className="size-4 text-(--warm-color)" />
                  <span id="private-support" className="scroll-mt-24">成长小树洞 · 适应与求助</span>
                </h2>
                <span className="surface-brand-soft inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold">
                  <Shield className="size-3" /> 可匿名求助
                </span>
              </div>

              <div className="surface-warm-soft rounded-xl border p-3 text-xs leading-5">
                备课卡壳、排班太满，或是想找人聊聊，都可以写在这里。你可以选择对导师保密或匿名提交，在「我的求助记录」里查看支持团队的回复。
              </div>

              <form onSubmit={handleSubmitTicket} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 gap-2.5">
                  <SelectField
                    label="困惑类型"
                    disabled={ticketFieldsLocked}
                    value={ticketForm.category}
                    onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                  >
                    {SUPPORT_TICKET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c === "通勤压力" ? "作息与通勤压力" : c}
                      </option>
                    ))}
                  </SelectField>
                  <div className="flex flex-col gap-2 pt-1">
                    <TactileCheckbox
                      disabled={ticketFieldsLocked || ticketForm.isAnonymous}
                      checked={ticketForm.hideFromMentor || ticketForm.isAnonymous}
                      onChange={(checked) => {
                        if (ticketForm.isAnonymous) return;
                        setTicketForm({ ...ticketForm, hideFromMentor: checked });
                      }}
                      label="对直属带教导师/项目主管保密"
                      description={ticketForm.isAnonymous ? "匿名提交已自动开启对导师/项目主管保密" : undefined}
                    />
                    <TactileCheckbox
                      disabled={ticketFieldsLocked}
                      checked={ticketForm.isAnonymous}
                      onChange={(checked) =>
                        setTicketForm({
                          ...ticketForm,
                          isAnonymous: checked,
                          ...(checked ? { hideFromMentor: true } : {}),
                        })
                      }
                      label={<span className="font-semibold">匿名提交</span>}
                      description="勾选后支持团队也看不到你的姓名，正文里请别写自己的名字等身份信息"
                    />
                  </div>
                </div>
                <textarea
                  rows={2}
                  required
                  readOnly={ticketFieldsLocked}
                  aria-label="想向支持团队求助的情况"
                  value={ticketForm.content}
                  onChange={(e) => setTicketForm({ ...ticketForm, content: e.target.value })}
                  placeholder="作息与通勤压力、首班紧张、排课压力或带教磨合问题都可以坦诚写下来..."
                  className="input-refined w-full px-3 py-2"
                />
                {ticketError && <p role="alert" className="surface-danger-soft rounded-lg border p-2.5 font-semibold">{ticketError}</p>}
                {ticketMsg && (
                  <div role="status" className="surface-growth-soft rounded-lg border p-2.5 font-semibold">
                    <span>{ticketMsg}</span>
                  {lastSentTicket && <button type="button" className="btn-secondary text-xs"
                    onClick={() => openSupport(lastSentTicket)}>查看这条求助</button>}
                  </div>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={ticketSubmitting}
                    className="btn-primary-glow px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {ticketSubmitting
                      ? "发送中..."
                      : ticketUncertain ? "重试同一次发送"
                      : ticketForm.hideFromMentor || ticketForm.isAnonymous
                        ? "发给支持团队（对导师保密）"
                        : "发送给支持团队"}
                  </button>
                </div>
              </form>
            </BentoCard>

            {supportHistory()}
          </div>
          )}
        </div>
      )}

      {!isPreServiceStage && tab === "archive" && (
      <>
      <BentoCard as="section" ariaLabel="历次磨课与能力进步轨迹" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Sparkles className="size-4 text-(--brand-color)" aria-hidden="true" />
              历次磨课与能力进步轨迹
            </h2>
            <p className="mt-0.5 text-xs leading-5 text-secondary">
              这里只汇总导师公开给你的课堂亮点与建议，以及练习与授课足迹。
            </p>
          </div>
          <span className="text-xs text-muted">按时间先后排列</span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <h3 className="text-xs font-bold text-secondary">历次磨课记录</h3>
            {visiblePracticeLogs.length === 0 ? (
              <EmptyState
                illustration="garden"
                compact
                title="还没有导师公开的磨课记录"
                description="导师保存磨课反馈后，会按时间顺序出现在这里。"
              />
            ) : (
              <ol className="divide-y divide-(--border-subtle) rounded-xl border border-(--border-subtle) px-3">
                {visiblePracticeLogs.map((log, index) => (
                  <li key={log.id} className="space-y-1 py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-(--page-text)">
                        第 {index + 1} 次 · {log.logType} · {log.courseLevel}
                        {log.unitTopic ? ` · ${log.unitTopic}` : ""}
                      </strong>
                      <span className="text-muted tabular-nums">{log.logDate}</span>
                    </div>
                    {log.strengths && (
                      <p className="text-(--growth-text)">亮点：{log.strengths}</p>
                    )}
                    {log.improvements && (
                      <p className="text-(--warm-text)">下次可以试试：{log.improvements}</p>
                    )}
                    {log.studyReflection && (
                      <p className="whitespace-pre-wrap text-secondary">
                        学习心得 / 复盘：{log.studyReflection}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="min-w-0 space-y-3">
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-secondary">课堂观察与授课足迹</h3>
              {practiceObservations.length === 0 && livePracticeMilestones.length === 0 ? (
                <EmptyState
                  illustration="compass"
                  compact
                  title="暂无课堂观察与授课足迹"
                  description="完成模拟练习或真实授课记录后，这里会逐步积累。"
                />
              ) : (
                <div className="space-y-2">
                  {livePracticeMilestones.length > 0 && (
                    <div className="surface-growth-soft rounded-xl border border-(--growth-border) p-3 text-xs">
                      <div className="font-bold text-(--page-text)">授课里程碑</div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {livePracticeMilestones.map((event) => (
                          <span
                            key={event.id}
                            className="rounded-full border border-(--growth-border) bg-(--surface-card) px-2.5 py-0.5 font-semibold"
                          >
                            {event.kind} · {event.occurredOn}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {practiceObservations.length > 0 && (
                    <ul className="divide-y divide-(--border-subtle) rounded-xl border border-(--border-subtle) px-3">
                      {practiceObservations.map((observation, index) => (
                        <li key={`${observation.date}-${observation.dimension}-${index}`} className="space-y-1 py-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge
                                tone={observation.rehearsal ? "warm" : "success"}
                                label={observation.rehearsal ? "模拟练习" : "真实授课"}
                              />
                              <strong className="text-(--page-text)">
                                {observation.dimension} · {observation.level}
                              </strong>
                            </span>
                            <span className="text-muted tabular-nums">{observation.date}</span>
                          </div>
                          <p className="text-secondary">
                            {observation.course} · {observation.setting} · 记录人：{observation.author}
                          </p>
                          <p className="text-(--page-text) wrap-anywhere">{observation.evidence}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            {achievedGoals.length > 0 && (
              <div className="surface-subtle rounded-xl border border-(--border-subtle) p-3 text-xs">
                <div className="font-bold text-(--page-text)">已达成成长目标</div>
                <ul className="mt-1.5 space-y-1 text-secondary">
                  {achievedGoals.map((goal) => (
                    <li key={goal.id} className="wrap-anywhere">
                      · {goal.title}（{goal.dueDate}）
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </BentoCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h2 className="font-bold mb-2">个人教学能力雷达</h2>
          {realDimensions.length >= 3 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={realDimensions} outerRadius="62%">
                  <PolarGrid stroke="var(--chart-grid)" />
                  <PolarAngleAxis dataKey="dim" tick={{ fontSize: 12, fill: "var(--text-secondary)", fontWeight: 600 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                  <Radar
                    name="当前评分"
                    dataKey="value"
                    stroke="var(--chart-primary)"
                    strokeWidth={2}
                    fill="var(--chart-primary)"
                    fillOpacity={0.32}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--surface-card)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "0.65rem",
                      boxShadow: "var(--card-shadow)",
                      color: "var(--page-text)",
                      fontSize: "12px",
                      padding: "8px 12px",
                    }}
                    labelStyle={{ color: "var(--text-secondary)", fontWeight: 600 }}
                    itemStyle={{ color: "var(--brand-text)" }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="space-y-3">
              <EmptyState
                illustration="compass"
                title="能力雷达待生成"
                description="功底测、带教和完整月份的出勤记录齐全后，会自动生成个人能力雷达。"
              />
              {realDimensions.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {realDimensions.map((d) => (
                    <span
                      key={d.dim}
                      className="surface-subtle rounded-lg border px-3 py-1 text-xs text-secondary"
                    >
                      {d.dim}：<strong className="text-(--page-text)">{d.value}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card-surface p-6 space-y-3">
          <h2 className="font-bold">导师反馈与打卡记录</h2>
          <div className="max-h-72 divide-y divide-(--border-subtle) overflow-y-auto pr-1">
            {me.mentorshipLogs.length === 0 ? (
              <EmptyState
                illustration="garden"
                title="暂无导师反馈与打卡记录"
                description="入职后导师的每次磨课反馈与你的每日打卡都会沉淀在这里。"
              />
            ) : (
              me.mentorshipLogs.map((l) => (
                <div key={l.id} id={located && requestedReply === l.id ? "my-mentor-reply" : undefined} tabIndex={-1}
                  className={"py-3 text-xs space-y-1 " + (located && requestedReply === l.id ? "surface-brand-soft p-3 rounded-xl" : "")}>
                  <div className="flex justify-between text-muted">
                    <strong className="text-(--page-text)">
                      {l.logType} · {l.courseLevel}
                      {l.unitTopic ? ` · ${l.unitTopic}` : ""}
                    </strong>
                    <span>{l.logDate}</span>
                  </div>
                  {l.strengths && <p>{l.strengths}</p>}
                  {l.improvements && (
                    <p className="text-(--warm-text)">
                      {l.logType === "新师自打卡" ? `附言问题：${l.improvements}` : `待改进：${l.improvements}`}
                    </p>
                  )}
                  {l.studyReflection && (
                    <p className="whitespace-pre-wrap text-secondary">学习心得 / 复盘：{l.studyReflection}</p>
                  )}
                  {l.mentorReply && (
                    <div className="surface-brand-soft rounded-lg p-2">
                      <strong>导师回应（{l.mentorReplyAt || ""}）：</strong>
                      {l.mentorReply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      </>
      )}

      {/* 职前培训心得与请假记录（成长档案 Tab，扁平列表无嵌套卡片） */}
      {((!isPreServiceStage && tab === "archive") || (isPreServiceStage && (me.stage !== "职前培训中" || me.cohort?.status !== "进行中"))) && (() => {
        const hasSubs = (me.submissions?.length ?? 0) > 0;
        const hasLeaves = (me.leaveRequests?.length ?? 0) > 0;
        if (!hasSubs && !hasLeaves) return null;
        return (
        <div className={`grid grid-cols-1 gap-6 ${hasSubs && hasLeaves ? "lg:grid-cols-2" : ""}`}>
          {hasSubs && (
          <div className="card-surface p-6 space-y-3">
            <h2 className="font-bold">职前培训心得记录</h2>
            <div className="max-h-56 divide-y divide-(--border-subtle) overflow-y-auto pr-1">
              {(me.submissions ?? []).map((s) => (
                <div key={s.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="flex justify-between font-bold">
                    <span>{reflectionDay(s.dayLabel)} · {s.courseTitle}</span>
                    <span className={s.reviewedBy ? "text-(--growth-text)" : "text-muted"}>
                      {s.reviewedBy ? `点评人：${s.reviewedBy}` : "待审阅"}
                    </span>
                  </div>
                  <div className="text-secondary">{s.content}</div>
                  {s.reviewerComment && (
                    <div className="surface-brand-soft rounded-lg px-2 py-1">
                      老师批注：{s.reviewerComment}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          )}
          {hasLeaves && (
          <div className="card-surface p-6 space-y-3">
            <h2 className="font-bold">职前请假记录</h2>
            <div className="max-h-56 divide-y divide-(--border-subtle) overflow-y-auto pr-1">
              {(me.leaveRequests ?? []).map((lv) => (
                <div key={lv.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="flex justify-between font-bold">
                    <span>日期：{lv.leaveDate}</span>
                    <span
                      className={
                        lv.status === "已批准" ? "text-(--growth-text)" : "text-(--warm-text)"
                      }
                    >
                      {lv.status === "已驳回" ? "暂未批准" : lv.status}
                    </span>
                  </div>
                  <div className="text-secondary">{lv.reason}</div>
                  {lv.reviewerNote && (
                    <div className="text-secondary">
                      老师回复（{lv.reviewerName}）：{lv.reviewerNote}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          )}
        </div>
        );
      })()}

      {/* Pre-service & First 4 Weeks Focus + Probation Status（成长档案 Tab / 职前阶段） */}
      {(isPreServiceStage || tab === "archive") && (
      <div className="grid grid-cols-1 gap-6">
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold flex items-center gap-2">
              <Sparkles className="size-4 text-(--warm-color)" />
              职前成绩与首月聚焦清单
            </h2>
          </div>

          <p className="text-xs text-secondary">积分可能含模板预置值，不代表每项都已实评，不计入能力雷达。</p>
          <div className="grid grid-cols-2 gap-2 text-center text-xs">
            <div className="surface-subtle rounded-xl border p-2.5">
              <div className="text-muted">本轮职前记分</div>
              <div className="font-extrabold mt-0.5">{scores?.points==null?"待核对":scores.points+" 分"}</div>
            </div>
            <div className="surface-brand-soft rounded-xl border p-2.5">
              <div>功底测</div>
              <div className="font-extrabold mt-0.5">{scores?.subject==null?"待核对":scores.subject+" 分"}</div>
            </div>
          </div>

          {(focusTags.length > 0 || me.preService?.first4WeeksFocus) && (
            <div className="surface-warm-soft rounded-xl p-4 space-y-2 text-xs">
              <div className="font-bold">前 4 周成长小目标</div>
              {focusTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {focusTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-(--warm-border) bg-(--surface-card) px-2 py-0.5 font-semibold"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {me.preService?.first4WeeksFocus && (
                <p className="leading-relaxed">{me.preService.first4WeeksFocus}</p>
              )}
            </div>
          )}

          {!!me.examFeedback?.length && (
            <section aria-label="本轮终试反馈" className="surface-subtle rounded-xl p-3.5 space-y-2 text-sm">
              <h3 className="font-bold">本轮终试反馈</h3>
              <p className="text-xs text-secondary">这是终试老师给你的建议，不代表最终录用结果。</p>
              <ul className="space-y-2">
                {me.examFeedback.map((entry, idx) => (
                  <li key={idx} className="space-y-1 break-words whitespace-pre-wrap text-secondary">
                    {entry.strengths && <p><strong>做得好的地方：</strong>{entry.strengths}</p>}
                    {entry.improvements && <p><strong>下次可以试试：</strong>{entry.improvements}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

      </div>
      )}

      {/* Confidential Support Channel：职前阶段常驻底部；已入职阶段移入「备课与求助」Tab */}
      {isPreServiceStage && showSupportDesk && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="font-bold flex items-center gap-2">
              <MessageCircleHeart className="size-4 text-(--warm-color)" />
              <span id="private-support" className="scroll-mt-24">成长小树洞 · 适应与求助</span>
            </h2>
            <span className="surface-brand-soft inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold">
              <Shield className="size-3" /> 可匿名求助
            </span>
          </div>

          <div className="surface-warm-soft rounded-xl border p-3 text-xs leading-5">
            备课卡壳、排班太满，或是想找人聊聊，都可以写在这里。你可以选择对导师保密或匿名提交，在「我的求助记录」里查看支持团队的回复。
          </div>

          <form onSubmit={handleSubmitTicket} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <SelectField
                label="困惑类型"
                disabled={ticketFieldsLocked}
                value={ticketForm.category}
                onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
              >
                {SUPPORT_TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === "通勤压力" ? "作息与通勤压力" : c}
                  </option>
                ))}
              </SelectField>
              <div className="flex flex-col justify-end gap-1.5 pb-1">
                <TactileCheckbox
                  disabled={ticketFieldsLocked || ticketForm.isAnonymous}
                  checked={ticketForm.hideFromMentor || ticketForm.isAnonymous}
                  onChange={(checked) => {
                    if (ticketForm.isAnonymous) return;
                    setTicketForm({ ...ticketForm, hideFromMentor: checked });
                  }}
                  label="对直属带教导师/项目主管保密"
                  description={ticketForm.isAnonymous ? "匿名提交已自动开启对导师/项目主管保密" : undefined}
                />
                <TactileCheckbox
                  disabled={ticketFieldsLocked}
                  checked={ticketForm.isAnonymous}
                  onChange={(checked) =>
                    setTicketForm({
                      ...ticketForm,
                      isAnonymous: checked,
                      ...(checked ? { hideFromMentor: true } : {}),
                    })
                  }
                  label={<span className="font-semibold">匿名提交</span>}
                  description="勾选后支持团队也看不到你的姓名，正文里请别写自己的名字等身份信息"
                />
              </div>
            </div>
            <textarea
              rows={2}
              required
              readOnly={ticketFieldsLocked}
              aria-label="想向支持团队求助的情况"
              value={ticketForm.content}
              onChange={(e) => setTicketForm({ ...ticketForm, content: e.target.value })}
              placeholder="作息与通勤压力、首班紧张、排课压力或带教磨合问题都可以坦诚写下来..."
              className="input-refined w-full px-3 py-2"
            />
            {ticketError && <p role="alert" className="surface-danger-soft rounded-lg border p-2.5 font-semibold">{ticketError}</p>}
            {ticketMsg && (
              <div role="status" className="surface-growth-soft rounded-lg border p-2.5 font-semibold">
                <span>{ticketMsg}</span>
                  {lastSentTicket && <button type="button" className="btn-secondary text-xs"
                    onClick={() => openSupport(lastSentTicket)}>查看这条求助</button>}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={ticketSubmitting}
                className="btn-primary-glow px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              >
                {ticketSubmitting
                  ? "发送中..."
                      : ticketUncertain ? "重试同一次发送"
                  : ticketForm.hideFromMentor || ticketForm.isAnonymous
                    ? "发给支持团队（对导师保密）"
                    : "发送给支持团队"}
              </button>
            </div>
          </form>

          {supportHistory()}
        </div>
      )}

      <ModalPortal
        open={Boolean(selectedBadge)}
        onClose={() => setSelectedBadge(null)}
        maxWidth="max-w-sm"
      >
        {selectedBadge && (() => {
          const artwork = GROWTH_BADGE_ARTWORK[selectedBadge.key];
          return (
            <div className="flex flex-col items-center space-y-3 text-center">
              <div className="surface-subtle flex size-48 items-center justify-center rounded-2xl border border-(--border-subtle) p-2">
                <img
                  src={artwork.src}
                  alt={artwork.alt}
                  width={176}
                  height={176}
                  decoding="async"
                  className={`size-44 object-contain ${
                    selectedBadge.unlocked
                      ? "drop-shadow-[0_12px_20px_rgba(5,150,105,0.25)]"
                      : "opacity-60 grayscale"
                  }`}
                />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-extrabold text-(--page-text)">
                  {artwork.number} · {selectedBadge.label}
                </h2>
                <p className="text-xs text-secondary">{artwork.subtitle}</p>
              </div>
              <StatusBadge
                tone={selectedBadge.unlocked ? "success" : "neutral"}
                label={selectedBadge.unlocked ? "已点亮，继续保持" : "待点亮"}
              />
              <p className="surface-subtle w-full rounded-xl border border-(--border-subtle) p-3 text-xs leading-5 text-secondary">
                {selectedBadge.unlocked
                  ? "你已经完成这一阶段的关键成长里程碑，继续保持节奏。"
                  : selectedBadge.unlockHint}
              </p>
              <button
                type="button"
                onClick={() => setSelectedBadge(null)}
                className="btn-secondary w-full rounded-xl py-2 text-sm font-semibold cursor-pointer"
              >
                关闭
              </button>
            </div>
          );
        })()}
      </ModalPortal>
    </PageWrapper>
  );
}
