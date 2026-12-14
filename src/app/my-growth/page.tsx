"use client";

import { AdaptationCheck } from "@/components/AdaptationCheck";
import { useAuth } from "@/components/AuthContext";
import { GrowthPlan } from "@/components/GrowthPlan";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flame,
  MessageCircleHeart,
  Send,
  Shield,
  Sparkles,
} from "lucide-react";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { PageWrapper, ScoreRing } from "@/components/ui/MotionPrimitives";
import { SUPPORT_TICKET_CATEGORIES, parseStringListJson } from "@/lib/domain";
import type { TeachingResourceItem } from "@/app/api/config/route";

const PREP_CHECKLIST_ITEMS = [
  "了解班级学情与原任交接要点",
  "核对首课课件、教具与学生物料清单",
  "演练前 5 分钟破冰口令与活动切换节奏",
  "确认上课教室设备、网络与到校通勤路线",
  "熟悉课后家长反馈模板与常见疑问应答",
  "记下突发情况时的带教导师与校区负责人联系方式",
];
const PRE_SERVICE_STAGES = ["待入营", "职前培训中", "二培待分班", "待总监审批", "待人力核验", "待校长终审"];
const RESOURCE_CATEGORY_STYLE: Record<string, string> = {
  示范课: "bg-indigo-50 text-indigo-800 border-indigo-200",
  备课包: "bg-emerald-50 text-emerald-800 border-emerald-200",
  家长沟通: "bg-amber-50 text-amber-800 border-amber-200",
  入职指引: "bg-teal-50 text-teal-800 border-teal-200",
};

interface SupportTicket {
  id: string;
  category: string;
  content: string;
  hideFromMentor: boolean;
  isAnonymous?: boolean;
  status: string;
  handlerName: string;
  replyToTeacher: string;
  resolvedAt: string | null;
  createdAt: string;
}

interface MyProfile {
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  mentorName: string;
  onboardWeeks: number;
  trainingRound?: number;
  admissionGate?: string;
  finalDecisionStatus?: string;
  finalDecisionNote?: string;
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
  finalExams?: Array<{
    teachingContent: string;
    teachingForm: string;
    teachingState: string;
    grade: string;
    strengths?: string;
    improvements?: string;
  }>;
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
    score: number | null;
    strengths: string;
    improvements: string;
    mentorReply?: string;
    mentorReplyAt?: string | null;
    authorName: string;
    logDate: string;
  }>;
}

const RUBRIC_SCORE_MAP: Record<string, number> = {
  优秀: 95,
  合格: 80,
  不合格: 55,
};

function getStageStepIndex(stage: string): number {
  if (stage === "待入营" || stage === "二培待分班") return 0;
  if (stage === "职前培训中" || stage === "职前淘汰") return 1;
  if (["待总监审批", "待人力核验", "待校长终审", "待入职"].includes(stage)) return 2;
  if (stage === "岗前培训中" || stage === "项目试用期") return 3;
  if (stage === "独立阶段") return 4;
  return 0;
}

interface MyCampHighlight {
  campName: string;
  teamName: string;
  totalEarned: number;
  availablePoints: number;
  hasPassCard: boolean;
}

export default function MyGrowthPage() {
  const [me, setMe] = useState<MyProfile | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [campHighlight, setCampHighlight] = useState<MyCampHighlight | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState("");
  const [checkingIn, setCheckingIn] = useState(false);
  const [doneMsg, setDoneMsg] = useState("");
  const [ticketForm, setTicketForm] = useState({
    category: SUPPORT_TICKET_CATEGORIES[0],
    content: "",
    hideFromMentor: true,
    isAnonymous: false,
  });
  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [ticketMsg, setTicketMsg] = useState("");
  const [reflectionForm, setReflectionForm] = useState({
    dayLabel: "Day1",
    courseTitle: "",
    content: "",
  });
  const [leaveForm, setLeaveForm] = useState({
    leaveDate: new Date().toISOString().slice(0, 10),
    reason: "",
    proofNote: "",
  });
  const [preMsg, setPreMsg] = useState("");
  const [preErr, setPreErr] = useState("");
  const [tab, setTab] = useState<"today" | "archive">("today");
  const [resources, setResources] = useState<TeachingResourceItem[]>([]);
  const [prepDone, setPrepDone] = useState<boolean[]>([]);

  const { user } = useAuth();
  const load = () => {
    Promise.all([
      fetch("/api/teachers").then((r) => r.json()),
      fetch("/api/support-tickets").then((r) => (r.ok ? r.json() : { tickets: [] })),
    ])
      .then(([d, tk]) => {
        setMe((d.teachers || []).find((t: { id: string }) => t.id === user?.teacherProfileId) || null);
        setTickets(tk.tickets || []);
      })
      .finally(() => setLoaded(true));

    // 岗前训练营亮点卡：若已入营则展示积分/PASS卡速览
    fetch("/api/onboarding-camp")
      .then((r) => (r.ok ? r.json() : null))
      .then((cd) => {
        if (!cd || cd.error || !cd.activeCamp) return;
        // enrollments 已按登录者可见范围行级过滤；新师视角只会返回本人入营记录
        const myRow = (cd.enrollments || [])[0];
        if (myRow) {
          setCampHighlight({
            campName: cd.activeCamp.name,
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
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.config?.teachingResources ?? d?.teachingResources;
        if (Array.isArray(list)) setResources(list);
      })
      .catch(() => {});
  }, []);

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
    setPrepDone((prev) => {
      const next = PREP_CHECKLIST_ITEMS.map((_, i) =>
        i === idx ? !prev[i] : Boolean(prev[i])
      );
      try {
        localStorage.setItem(`my-growth-prep-checklist:${meId}`, JSON.stringify(next));
      } catch {
        // 本地存储不可用时仍允许本次会话勾选
      }
      return next;
    });
  };

  const today = new Date().toISOString().slice(0, 10);
  const checkedToday = Boolean(
    me?.mentorshipLogs.some((l) => l.logType === "新师自打卡" && l.logDate === today)
  );

  const handleQuickCheckin = async () => {
    if (!me) return;
    setCheckingIn(true);
    setDoneMsg("");
    const res = await fetch("/api/mentorship", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        logType: "新师自打卡",
        strengths: "已完成今日出勤与磨课打卡",
        improvements: note.trim(),
      }),
    });
    setCheckingIn(false);
    if (res.ok) {
      setDoneMsg("今日打卡已完成");
      setNote("");
      setShowNote(false);
      load();
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketForm.content.trim()) return;
    setTicketSubmitting(true);
    setTicketMsg("");
    const res = await fetch("/api/support-tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ticketForm),
    });
    setTicketSubmitting(false);
    if (res.ok) {
      setTicketForm({ ...ticketForm, content: "", isAnonymous: false });
      setTicketMsg(
        ticketForm.isAnonymous
          ? "已匿名提交给授权的求助处理人员，请在此页查看回复"
          : "已提交给授权的求助处理人员，请在此页查看回复"
      );
      load();
    }
  };

  const handleSubmitReflection = async (e: React.FormEvent) => {
    e.preventDefault();
    setPreMsg("");
    setPreErr("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submit_reflection", ...reflectionForm }),
    });
    const d = await res.json();
    if (!res.ok) {
      setPreErr(d.error || "心得提交失败");
      return;
    }
    setReflectionForm({ dayLabel: "Day1", courseTitle: "", content: "" });
    setPreMsg("培训心得已在线提交并同步通知培训师与师训老师，无需再发邮件！");
    load();
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setPreMsg("");
    setPreErr("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submit_leave", ...leaveForm }),
    });
    const d = await res.json();
    if (!res.ok) {
      setPreErr(d.error || "请假申请提交失败");
      return;
    }
    setLeaveForm({ leaveDate: new Date().toISOString().slice(0, 10), reason: "", proofNote: "" });
    setPreMsg("请假申请已提交，审批结果会实时推送到站内通知与本页列表");
    load();
  };

  if (!loaded) {
    return <div className="py-12 text-center text-sm text-slate-500">加载个人成长看板中...</div>;
  }

  if (!me) {
    return (
      <div className="card-surface p-10 text-center space-y-2 max-w-lg mx-auto mt-10">
        <div className="text-base font-bold text-slate-900">尚未关联新教师成长档案</div>
        <p className="text-xs text-slate-500">
          当前账号暂未绑定具体新教师档案（teacherProfileId），请联系系统管理员或人力 HRBP 在「员工账号管理」中完成关联。
        </p>
      </div>
    );
  }

  const latestExam = me.finalExams?.[0];
  const examScore = latestExam
    ? Math.round(
        ((RUBRIC_SCORE_MAP[latestExam.teachingContent] ?? 75) +
          (RUBRIC_SCORE_MAP[latestExam.teachingForm] ?? 75) +
          (RUBRIC_SCORE_MAP[latestExam.teachingState] ?? 75)) /
          3
      )
    : null;

  const avgMentorLogScore = typeof me.radarMentorAvg === "number" ? me.radarMentorAvg : null;

  const latestAttendance =
    me.teachingMetrics?.[0]?.attendanceRate != null
      ? Math.round(me.teachingMetrics[0].attendanceRate)
      : null;

  const focusTags = parseStringListJson(me.preService?.focusTagsJson);
  const preD1 = me.preService
    ? Number(
        (
          (me.preService.day1Attendance || 0) +
          (me.preService.day1Task || 0) +
          (me.preService.day1Video || 0)
        ).toFixed(1)
      )
    : 0;
  const preD2 = me.preService
    ? Number(
        (
          (me.preService.day2Attendance || 0) +
          (me.preService.day2Task || 0) +
          (me.preService.day2Practice || 0) +
          (me.preService.day2Video || 0)
        ).toFixed(1)
      )
    : 0;
  const preD3 = me.preService ? Number((me.preService.day3Attendance || 0).toFixed(1)) : 0;

  const realDimensions = [
    typeof me.preService?.subjectTestScore === "number"
      ? { dim: "学科功底", value: Math.round(me.preService.subjectTestScore) }
      : null,
    me.preService
      ? { dim: "职前积分", value: Math.round((me.preService.totalPoints / 55) * 100) }
      : null,
    examScore !== null ? { dim: "终试综合", value: examScore } : null,
    avgMentorLogScore !== null ? { dim: "磨课督课", value: avgMentorLogScore } : null,
    latestAttendance !== null ? { dim: "课堂出勤", value: latestAttendance } : null,
  ].filter((x): x is { dim: string; value: number } => x !== null);

  const steps = ["人力筛选", "职前培训", "终试入职", "项目带教", "顺利转正"];
  const currentIdx = getStageStepIndex(me.stage);
  const isPreServiceStage = PRE_SERVICE_STAGES.includes(me.stage);
  const showPrepChecklist = ["待入职", "岗前培训中", "项目试用期"].includes(me.stage);
  const preTotalMax = me.preService ? Math.max(55, me.preService.totalPoints) : 55;
  const prepDoneCount = prepDone.filter(Boolean).length;
  const myResources = resources.filter(
    (r) => r.project === "全部" || r.project === me.project
  );
  const stageWelcome =
    me.stage === "职前淘汰"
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
              ? "录用已确认，欢迎即将加入！可以先用接班准备清单从容备课。"
              : me.stage === "岗前培训中"
                ? "岗前培训中，先把首课准备扎实，导师会一路陪着你。"
                : me.stage === "项目试用期"
                  ? `试用期第 ${me.onboardWeeks || 1} 周，稳扎稳打就好，遇到困难随时找导师或下方求助通道。`
                  : me.stage === "独立阶段"
                    ? "已进入独立阶段，恭喜你！这里仍会持续记录你的每一步成长。"
                    : ["短期离职", "常规离职", "试用期淘汰"].includes(me.stage)
                      ? "感谢你在岗位上的付出，这里保留了你的历史成长足迹。"
                      : "欢迎查看你的个人成长档案与历史足迹。";

  return (
    <PageWrapper className="space-y-6">
      <div className="hero-aurora p-6 lg:p-7 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {me.name} · {me.project}（{me.classRole}）
            </h1>
            <p className="text-sm text-indigo-100/90 mt-1">
              带教导师：{me.mentorName || "待分配"} · {me.stage}
              {me.onboardWeeks > 0 ? ` 第 ${me.onboardWeeks} 周` : ""}
            </p>
            <p className="text-xs text-indigo-100/80 mt-1.5 leading-5">{stageWelcome}</p>
          </div>
          <div className="bg-white/12 border border-white/20 rounded-2xl px-4 py-3 flex items-center gap-3">
            <ScoreRing
              value={me.preService?.totalPoints ?? 0}
              max={preTotalMax}
              size={48}
              strokeWidth={5}
              color="#34d399"
              trackColor="rgba(255,255,255,0.22)"
            />
            <div>
              <div className="text-xs text-indigo-100">职前积分</div>
              <div className="text-base font-extrabold">
                {me.preService ? `${me.preService.totalPoints} / ${preTotalMax}` : "待录入"}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-5">
          {steps.map((s, idx) => (
            <div
              key={s}
              className={`rounded-xl px-3 py-2 text-xs text-center font-semibold ${
                idx < currentIdx
                  ? "bg-emerald-400/22 border border-emerald-300/30 text-white"
                  : idx === currentIdx
                    ? "bg-white text-indigo-950 font-extrabold shadow-sm"
                    : "bg-white/8 border border-white/10 text-indigo-200/80"
              }`}
            >
              {idx < currentIdx ? "✓ " : ""}
              {s}
            </div>
          ))}
        </div>
      </div>

      {/* 岗前训练营亮点卡 */}
      {campHighlight && (
        <div className="card-surface p-4 flex flex-wrap items-center justify-between gap-3 border border-amber-200/80 bg-amber-50/40">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5 text-amber-600" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900 truncate">
                {campHighlight.campName}
                <span className="ml-2 text-xs font-semibold text-slate-500">
                  {campHighlight.teamName}
                </span>
              </div>
              <div className="text-xs text-slate-600 mt-0.5 flex flex-wrap items-center gap-2">
                <span>
                  累计积分 <strong className="text-indigo-700">{campHighlight.totalEarned}</strong>
                </span>
                <span>
                  可用 <strong className="text-emerald-700">{campHighlight.availablePoints}</strong> 分
                </span>
                {campHighlight.hasPassCard ? (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold border border-amber-200">
                    PASS 卡已持有 ✓
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-semibold">
                    PASS 卡未兑换
                  </span>
                )}
              </div>
            </div>
          </div>
          <Link
            href="/onboarding-camp"
            className="px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-amber-600 transition-colors shrink-0"
          >
            进入岗前训练营 <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* 已入职阶段：2 Tab 减负切换（职前阶段不显示） */}
      {!isPreServiceStage && (
        <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/70 text-sm w-fit">
          {(
            [
              { k: "today", label: "今日与本周" },
              { k: "archive", label: "成长档案与轨迹" },
            ] as const
          ).map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => setTab(t.k)}
              className={`px-4 py-2 rounded-lg font-bold cursor-pointer transition-colors ${
                tab === t.k
                  ? "bg-white text-indigo-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* 工作适应回访：今日 Tab（职前阶段隐藏，底部仍有私密求助通道） */}
      {!isPreServiceStage && tab === "today" && (
        <AdaptationCheck key={"adaptation"+me.id} changed={load}/>
      )}

      {/* Pre-service 4-Gate Progress & Online Self-Service */}
      {((isPreServiceStage && me.stage !== "待入营") ||
        (!isPreServiceStage && me.stage === "待入职" && tab === "today")) && (
        <div className="space-y-4">
          <div className="card-surface p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-900">
                职前录用四级审批进度（第 {me.trainingRound || 1} 轮 · 当前：{me.stage}）
              </div>
              {me.stage === "二培待分班" && me.finalDecisionNote && (
                <span className="text-xs px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-semibold">
                  {me.finalDecisionNote}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              {[
                { key: "trainer", label: "1. 培训师终试拍板" },
                { key: "director", label: "2. 总监审批" },
                { key: "hr", label: "3. 人力核验提交" },
                { key: "principal", label: "4. 校长终审确认" },
                { key: "approved", label: "5. 录用待入职" },
              ].map((g) => {
                const gates = ["trainer", "director", "hr", "principal", "approved"];
                const cur = gates.indexOf(me.admissionGate || "trainer");
                const idx = gates.indexOf(g.key);
                const done = idx < cur || (me.stage === "待入职" && g.key === "approved");
                const active = idx === cur && me.stage !== "待入职";
                return (
                  <div
                    key={g.key}
                    className={`p-2.5 rounded-xl border text-center font-semibold ${
                      done
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : active
                          ? "bg-indigo-50 border-indigo-300 text-indigo-900 font-extrabold"
                          : "bg-slate-50 border-slate-200 text-slate-400"
                    }`}
                  >
                    {done ? "✓ " : ""}
                    {g.label}
                  </div>
                );
              })}
            </div>
          </div>

          {me.stage === "职前培训中" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleSubmitReflection} className="card-surface p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-indigo-600" /> 在线提交培训心得（免发邮件）
                  </h2>
                </div>
                {preErr && <div className="p-2 rounded bg-rose-50 text-rose-700 font-semibold">{preErr}</div>}
                {preMsg && <div className="p-2 rounded bg-emerald-50 text-emerald-800 font-semibold">{preMsg}</div>}
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={reflectionForm.dayLabel}
                    onChange={(e) => setReflectionForm({ ...reflectionForm, dayLabel: e.target.value })}
                    className="input-refined px-2.5 py-2 font-semibold"
                  >
                    <option value="Day1">Day1</option>
                    <option value="Day2">Day2</option>
                    <option value="Day3">Day3</option>
                    <option value="试讲复盘">试讲复盘</option>
                  </select>
                  <input
                    required
                    value={reflectionForm.courseTitle}
                    onChange={(e) => setReflectionForm({ ...reflectionForm, courseTitle: e.target.value })}
                    placeholder="课程/观摩主题，如：S1 绘本指令磨课"
                    className="input-refined col-span-2 px-3 py-2"
                  />
                </div>
                <textarea
                  rows={3}
                  required
                  value={reflectionForm.content}
                  onChange={(e) => setReflectionForm({ ...reflectionForm, content: e.target.value })}
                  placeholder="写下今天的心得总结、课堂收获与待改进点..."
                  className="input-refined w-full px-3 py-2"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="btn-primary-glow px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> 提交心得
                  </button>
                </div>
                {(me.submissions?.length ?? 0) > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2 max-h-40 overflow-y-auto">
                    {me.submissions!.map((s) => (
                      <div key={s.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                        <div className="flex justify-between font-bold text-slate-800">
                          <span>{s.dayLabel} · {s.courseTitle}</span>
                          <span className={s.reviewedBy ? "text-emerald-700" : "text-slate-400"}>
                            {s.reviewedBy ? `已阅 (${s.reviewedBy})` : "待审阅"}
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">{s.content}</div>
                        {s.reviewerComment && (
                          <div className="text-indigo-800 bg-indigo-50 px-2 py-1 rounded mt-1">
                            培训师批注：{s.reviewerComment}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </form>

              <form onSubmit={handleSubmitLeave} className="card-surface p-5 space-y-3 text-xs">
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-amber-600" /> 职前在线请假申请（直达培训师与师训）
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">请假日期</label>
                    <input
                      type="date"
                      required
                      value={leaveForm.leaveDate}
                      onChange={(e) => setLeaveForm({ ...leaveForm, leaveDate: e.target.value })}
                      className="input-refined w-full px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">补充说明 / 证明</label>
                    <input
                      value={leaveForm.proofNote}
                      onChange={(e) => setLeaveForm({ ...leaveForm, proofNote: e.target.value })}
                      placeholder="如：上午校方手续，下午返营"
                      className="input-refined w-full px-3 py-2"
                    />
                  </div>
                </div>
                <textarea
                  rows={3}
                  required
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  placeholder="请填写请假具体事由及预计返营/补课安排..."
                  className="input-refined w-full px-3 py-2"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> 提交请假申请
                  </button>
                </div>
                {(me.leaveRequests?.length ?? 0) > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2 max-h-40 overflow-y-auto">
                    {me.leaveRequests!.map((lv) => (
                      <div key={lv.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                        <div className="flex justify-between font-bold text-slate-800">
                          <span>日期：{lv.leaveDate}</span>
                          <span
                            className={
                              lv.status === "已批准"
                                ? "text-emerald-700"
                                : lv.status === "已驳回"
                                  ? "text-rose-700"
                                  : "text-amber-700"
                            }
                          >
                            {lv.status}
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">{lv.reason}</div>
                        {lv.reviewerNote && (
                          <div className="text-slate-700 mt-1">
                            审批意见（{lv.reviewerName}）：{lv.reviewerNote}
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

      {/* 1-Click Check-in Card */}
      {!isPreServiceStage && tab === "today" && (
      <div className="card-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2
              className={`w-6 h-6 ${checkedToday ? "text-emerald-600" : "text-indigo-600"}`}
            />
            <div>
              <div className="font-bold text-slate-900 text-sm">
                今日出勤与磨课打卡（{today}）
              </div>
              <div className="text-xs text-slate-500">
                {checkedToday ? "今天已打卡" : "点击右侧按钮即可完成今日打卡"}
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowNote(!showNote)}
              className="text-xs text-slate-500 hover:text-indigo-600 inline-flex items-center justify-center gap-1 px-2.5 py-2 cursor-pointer"
            >
              附言/状态标签
              {showNote ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              disabled={checkingIn}
              onClick={handleQuickCheckin}
              className="btn-primary-glow w-full sm:w-auto px-5 py-3 sm:py-2.5 rounded-xl text-base sm:text-sm font-bold cursor-pointer"
            >
              {checkingIn ? "提交中..." : checkedToday ? "再次打卡" : "一键今日打卡"}
            </button>
          </div>
        </div>

        <p className="text-xs leading-5 text-slate-600">写给导师的小纸条，导师会看到并回复你；如果有不方便直接向导师说的心里话或排班压力，可以用底部的
          <a className="font-semibold text-indigo-700 underline" href="#private-support">私密求助通道</a>。
        </p>
        {/* 手机端 H5 一键状态快捷点选 */}
        <div className="flex flex-wrap gap-1.5">
          {["今日状态很好", "首班有点紧张", "有课堂控场疑问", "通勤有些疲惫"].map((chip) => {
            const active = note.includes(chip);
            return (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setShowNote(true);
                  setNote((prev) =>
                    prev.includes(chip)
                      ? prev
                      : prev.trim()
                        ? `${prev.trim()}；${chip}`
                        : chip
                  );
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                  active
                    ? "bg-indigo-100 border-indigo-300 text-indigo-900"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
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
            onChange={(e) => setNote(e.target.value)}
            placeholder="选填：如今天有需要导师协助的问题可写在这里..."
            className="input-refined w-full px-3.5 py-2 text-xs"
          />
        )}

        {doneMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {doneMsg}
          </div>
        )}
      </div>
      )}

      {/* 首次接班准备清单（本地保存勾选进度） */}
      {!isPreServiceStage && tab === "today" && showPrepChecklist && (
        <div className="card-surface p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              首次接班准备清单
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              已完成 {prepDoneCount} / {PREP_CHECKLIST_ITEMS.length}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${(prepDoneCount / PREP_CHECKLIST_ITEMS.length) * 100}%` }}
            />
          </div>
          <div className="space-y-1.5">
            {PREP_CHECKLIST_ITEMS.map((item, idx) => (
              <label
                key={item}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                  prepDone[idx]
                    ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300"
                }`}
              >
                <input
                  type="checkbox"
                  checked={Boolean(prepDone[idx])}
                  onChange={() => togglePrep(idx)}
                  className="mt-0.5"
                />
                <span className={prepDone[idx] ? "line-through opacity-70" : ""}>{item}</span>
              </label>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">勾选进度只保存在你自己的浏览器里，不进入考核。</p>
        </div>
      )}

      {!isPreServiceStage && tab === "today" && (
        <GrowthPlan key={me.id} teacherId={me.id} name={me.name} stage={me.stage} selfOnly/>
      )}

      {/* 教学资源快捷入口 */}
      {!isPreServiceStage && tab === "today" && (
        <div className="card-surface p-5 space-y-3">
          <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-indigo-600" />
            教学资源快捷入口
          </h2>
          {myResources.length === 0 ? (
            <p className="text-xs leading-5 text-slate-500">
              教研与师训团队正在整理示范课与备课资源链接，可先向带教导师获取。
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {myResources.map((r) => (
                <a
                  key={r.id}
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 hover:border-indigo-300 hover:bg-white transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        RESOURCE_CATEGORY_STYLE[r.category] || "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {r.category}
                    </span>
                    <span className="text-[10px] text-slate-400">{r.project === "全部" ? "全部项目" : r.project}</span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 leading-5">{r.title}</div>
                  {r.desc && <div className="text-[11px] text-slate-500 leading-4">{r.desc}</div>}
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {!isPreServiceStage && tab === "archive" && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h2 className="font-bold text-slate-900 mb-2">个人教学能力雷达</h2>
          {realDimensions.length >= 3 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={realDimensions} outerRadius="62%">
                  <PolarGrid stroke="#e2e8f0" />
                  <PolarAngleAxis dataKey="dim" tick={{ fontSize: 12, fill: "#334155", fontWeight: 600 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Radar
                    name="真实评估得分"
                    dataKey="value"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="#6366f1"
                    fillOpacity={0.32}
                  />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="py-12 text-center space-y-3">
              <p className="text-xs text-slate-500">
                随着功底测、终试与导师评分陆续录入，个人能力雷达将自动生成
              </p>
              {realDimensions.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {realDimensions.map((d) => (
                    <span
                      key={d.dim}
                      className="px-3 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                    >
                      {d.dim}：<strong>{d.value}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card-surface p-6 space-y-3">
          <h2 className="font-bold text-slate-900">导师反馈与打卡记录</h2>
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {me.mentorshipLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">暂无导师反馈与打卡记录</div>
            ) : (
              me.mentorshipLogs.map((l) => (
                <div key={l.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/75 text-xs space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <strong className="text-slate-800">
                      {l.logType} · {l.courseLevel}
                    </strong>
                    <span>{l.logDate}</span>
                  </div>
                  {l.strengths && <p className="text-slate-700">{l.strengths}</p>}
                  {l.improvements && (
                    <p className="text-amber-800">
                      {l.logType === "新师自打卡" ? `附言问题：${l.improvements}` : `待改进：${l.improvements}`}
                    </p>
                  )}
                  {l.mentorReply && (
                    <div className="p-2 rounded-lg bg-indigo-50 text-indigo-900 mt-1">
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
      )}

      {/* Pre-service & First 4 Weeks Focus + Probation Status（成长档案 Tab / 职前阶段） */}
      {(isPreServiceStage || tab === "archive") && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              职前成绩与首月聚焦清单
            </h2>
            {me.probationReview && (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 font-semibold border border-indigo-200">
                转正进度：{me.probationReview.status}
                {me.probationReview.extendUntil ? ` (观察至 ${me.probationReview.extendUntil})` : ""}
              </span>
            )}
          </div>

          {me.preService ? (
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-slate-400">D1 (20)</div>
                <div className="font-extrabold text-slate-900 mt-0.5">{preD1}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-slate-400">D2 (30)</div>
                <div className="font-extrabold text-slate-900 mt-0.5">{preD2}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-slate-400">D3 (5)</div>
                <div className="font-extrabold text-slate-900 mt-0.5">{preD3}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-100">
                <div className="text-indigo-600">功底测</div>
                <div className="font-extrabold text-indigo-900 mt-0.5">
                  {me.preService.subjectTestScore != null ? `${me.preService.subjectTestScore}分` : "待录"}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-400">职前训积分待录入</div>
          )}

          {(focusTags.length > 0 || me.preService?.first4WeeksFocus) && (
            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-2 text-xs">
              <div className="font-bold text-amber-900">入项前 4 周成长重点清单</div>
              {focusTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {focusTags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-full bg-white text-amber-900 border border-amber-200 font-semibold"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {me.preService?.first4WeeksFocus && (
                <p className="text-amber-950 leading-relaxed">{me.preService.first4WeeksFocus}</p>
              )}
            </div>
          )}

          {me.finalExams && me.finalExams.some((ex) => ex.strengths || ex.improvements) && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5 text-xs">
              <div className="font-bold text-slate-800">终试考核建设性反馈</div>
              {me.finalExams.map((ex, idx) => (
                <div key={idx} className="text-slate-600 space-y-0.5">
                  {ex.strengths && <div>优点：{ex.strengths}</div>}
                  {ex.improvements && <div className="text-amber-800">成长建议：{ex.improvements}</div>}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
      )}

      {/* Confidential Support Channel：常驻底部，不随 Tab 隐藏 */}
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <MessageCircleHeart className="w-4 h-4 text-rose-500" />
              <span id="private-support" className="scroll-mt-24">私密适应求助通道</span>
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold">
              <Shield className="w-3 h-3" /> 授权的求助处理人员可见
            </span>
          </div>

          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/70 text-xs text-indigo-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              默认由招聘主管、导师主管、教管经理和总监等获授权人员处理，承诺在 48 小时内回复。取消保密后，非匿名求助也会显示在个人档案中。
            </span>
          </div>

          <form onSubmit={handleSubmitTicket} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">困惑类型</label>
                <select
                  value={ticketForm.category}
                  onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                >
                  {SUPPORT_TICKET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col justify-end gap-1.5 pb-1">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={ticketForm.hideFromMentor}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, hideFromMentor: e.target.checked })
                    }
                  />
                  <span>对直属带教导师/项目主管保密</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-indigo-900 font-semibold">
                  <input
                    type="checkbox"
                    checked={ticketForm.isAnonymous}
                    onChange={(e) =>
                      setTicketForm({ ...ticketForm, isAnonymous: e.target.checked })
                    }
                  />
                  <span>匿名提交（处理页隐藏身份，请勿在正文中写入身份信息）</span>
                </label>
              </div>
            </div>
            <textarea
              rows={2}
              required
              value={ticketForm.content}
              onChange={(e) => setTicketForm({ ...ticketForm, content: e.target.value })}
              placeholder="通勤负荷、首班紧张、排课压力或带教磨合问题都可以坦诚告诉我们..."
              className="input-refined w-full px-3 py-2"
            />
            {ticketMsg && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                {ticketMsg}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={ticketSubmitting}
                className="btn-primary-glow px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              >
                {ticketSubmitting ? "发送中..." : "发起保密求助"}
              </button>
            </div>
          </form>

          {tickets.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100 max-h-56 overflow-y-auto">
              <div className="text-xs font-bold text-slate-500">我的求助记录与支持回复</div>
              {tickets.map((tk) => (
                <div key={tk.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      {tk.category}
                      {tk.isAnonymous && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px]">
                          匿名提交
                        </span>
                      )}
                      {tk.hideFromMentor && !tk.isAnonymous && (
                        <span className="ml-1.5 text-[10px] text-rose-600">(对导师保密)</span>
                      )}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        tk.status === "已解决"
                          ? "bg-emerald-100 text-emerald-800"
                          : tk.status === "跟进中"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {tk.status}
                    </span>
                  </div>
                  <div className="text-slate-700">{tk.content}</div>
                  {tk.replyToTeacher && (
                    <div className="p-2 rounded-lg bg-emerald-50 text-emerald-900">
                      <strong>{tk.handlerName || "支持团队"} 回复：</strong>
                      {tk.replyToTeacher}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
    </PageWrapper>
  );
}
