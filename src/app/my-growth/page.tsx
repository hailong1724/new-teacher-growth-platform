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
import { CelebrateBurst, PageWrapper, ScoreRing } from "@/components/ui/MotionPrimitives";
import { SproutGrowthPath } from "@/components/ui/Illustrations";
import {
  BentoCard,
  EmptyState,
  SegmentedTabs,
  SelectField,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import type { CohortLike } from "@/lib/project-cohort";
import { CHURN_STAGES, LOSS_STAGES, SUPPORT_TICKET_CATEGORIES, parseStringListJson } from "@/lib/domain";
import { displayStageLabel } from "@/lib/ui-copy";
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
  onboardDate?: string | null;
  cohort?: CohortLike | null;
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
  if (stage === "职前培训中" || stage === PRESERVICE_LOSS) return 1;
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
  const [leaveMsg, setLeaveMsg] = useState("");
  const [leaveErr, setLeaveErr] = useState("");
  const [tab, setTab] = useState<"today" | "tools" | "archive">("today");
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
      setJustCheckedIn(true);
      window.setTimeout(() => setJustCheckedIn(false), 1400);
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
          ? "已匿名发给支持团队，他们会在 48 小时内一对一回复你，进展可在下方「我的求助记录」查看。"
          : "已发给支持团队，他们会在 48 小时内一对一回复你，进展可在下方「我的求助记录」查看。"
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
    setLeaveMsg("");
    setLeaveErr("");
    const res = await fetch("/api/preservice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submit_leave", ...leaveForm }),
    });
    const d = await res.json();
    if (!res.ok) {
      setLeaveErr(d.error || "请假申请提交失败");
      return;
    }
    setLeaveForm({ leaveDate: new Date().toISOString().slice(0, 10), reason: "", proofNote: "" });
    setLeaveMsg("请假申请已提交，审批结果会实时推送到站内通知与本页列表");
    load();
  };

  if (!loaded) {
    return <div className="text-secondary py-12 text-center text-sm">正在打开你的成长主页...</div>;
  }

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

  const admissionStep = me.admissionGate;
  const isPreServiceStage = PRE_SERVICE_STAGES.includes(me.stage);
  const isOnboardedStage = ["待入职", "岗前培训中", "项目试用期", "独立阶段"].includes(me.stage);
  // 已入职且职前积分未录入或已不再相关时，Hero 右上角改展示当前成长里程碑
  const heroShowMilestone =
    isOnboardedStage && (!me.preService || !me.preService.totalPoints || me.stage === "独立阶段");
  const showPrepChecklist = ["待入职", "岗前培训中", "项目试用期"].includes(me.stage);
  const preTotalMax = me.preService ? Math.max(55, me.preService.totalPoints) : 55;
  const prepDoneCount = prepDone.filter(Boolean).length;
  const myResources = resources.filter(
    (r) => r.project === "全部" || r.project === me.project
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
                ? "录用已确认，欢迎即将加入！可以先用接班准备清单从容备课。"
                : me.stage === "岗前培训中"
                  ? "岗前培训中，先把首课准备扎实，导师会一路陪着你。"
                  : me.stage === "项目试用期"
                    ? `试用期第 ${me.onboardWeeks || 1} 周，稳扎稳打就好，遇到困难随时找导师或下方求助通道。`
                    : me.stage === "独立阶段"
                      ? "已进入独立阶段，恭喜你！这里仍会持续记录你的每一步成长。"
                      : CHURN_STAGES.some((stage) => stage === me.stage)
                        ? "感谢你在岗位上的付出，这里保留了你的历史成长足迹。"
                        : "欢迎查看你的个人成长档案与历史足迹。";

  return (
    <PageWrapper className="space-y-6">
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
              <span>带教导师：{me.mentorName || "待分配"}</span>
              {me.onboardWeeks > 0 && <span>第 {me.onboardWeeks} 周</span>}
            </div>
            <p className="text-xs text-white/75 mt-1.5 leading-5">{stageWelcome}</p>
          </div>
          <div className="bg-(--surface-card) text-(--page-text) border border-(--border-subtle) rounded-2xl px-4 py-3 flex items-center gap-3 shadow-xs">
            {heroShowMilestone ? (
              <>
                <div className="surface-brand-soft flex size-12 shrink-0 items-center justify-center rounded-full border">
                  <MessageCircleHeart className="size-5 text-(--brand-color)" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-secondary font-medium">当前带教</div>
                  <div className="text-base font-extrabold truncate">
                    {me.mentorName || "即将为你匹配"}
                  </div>
                  <div className="text-xs text-secondary mt-0.5">
                    {me.onboardWeeks > 0 ? `入职第 ${me.onboardWeeks} 周 · 成长里程碑` : "成长里程碑"}
                  </div>
                </div>
              </>
            ) : (
              <>
                <ScoreRing
                  value={me.preService?.totalPoints ?? 0}
                  max={preTotalMax}
                  size={48}
                  strokeWidth={5}
                  color="var(--brand-color)"
                  trackColor="var(--border-subtle)"
                />
                <div>
                  <div className="text-xs text-secondary font-medium">职前成长积分</div>
                  <div className="text-base font-extrabold tabular-nums">
                    {me.preService ? `${me.preService.totalPoints} / ${preTotalMax}` : "待录入"}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-2xl bg-(--surface-card) text-(--page-text) p-4 shadow-xs">
          <SproutGrowthPath currentStep={Math.min(3, getStageStepIndex(me.stage))} />
        </div>
      </div>

      {/* 岗前训练营速览：紧凑强调条，不与 Hero 争夺首屏 */}
      {campHighlight && (
        <BentoCard tone="warm" padding="sm" className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="surface-warm-soft flex size-8 shrink-0 items-center justify-center rounded-lg border">
              <Flame className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold">
                {campHighlight.campName}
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

      {/* 已入职阶段：3 Tab 减负切换（职前阶段不显示） */}
      {!isPreServiceStage && (
        <SegmentedTabs
          ariaLabel="成长看板视图切换"
          value={tab}
          onChange={setTab}
          options={[
            { value: "today", label: "今日聚焦" },
            {
              value: "tools",
              label: "备课与求助",
              badge: tickets.filter((t) => t.status !== "已解决").length || undefined,
            },
            { value: "archive", label: "成长档案" },
          ]}
        />
      )}

      {/* 近况小关怀：今日 Tab（职前阶段隐藏，底部仍有成长小树洞求助通道） */}
      {!isPreServiceStage && tab === "today" && (
        <AdaptationCheck
          key={"adaptation"+me.id}
          changed={load}
          onOpenTickets={() => {
            setTab("tools");
            setTimeout(
              () =>
                document
                  .getElementById("my-support-tickets")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" }),
              60
            );
          }}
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
              {me.stage === "二培待分班" && me.finalDecisionNote && (
                <span className="surface-warm-soft rounded-lg border px-2.5 py-1 text-xs font-semibold">
                  {me.finalDecisionNote}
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

          {me.stage === "职前培训中" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleSubmitReflection} className="card-surface p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm flex items-center gap-1.5">
                    <BookOpen className="size-4 text-(--brand-color)" /> 在线提交培训心得（直接在线提交）
                  </h2>
                </div>
                {preErr && <div className="surface-danger-soft rounded-lg border p-2 font-semibold">{preErr}</div>}
                {preMsg && <div className="surface-growth-soft rounded-lg border p-2 font-semibold">{preMsg}</div>}
                <div className="grid grid-cols-3 gap-2">
                  <SelectField
                    aria-label="心得日期"
                    value={reflectionForm.dayLabel}
                    onChange={(e) => setReflectionForm({ ...reflectionForm, dayLabel: e.target.value })}
                  >
                    <option value="Day1">Day1</option>
                    <option value="Day2">Day2</option>
                    <option value="Day3">Day3</option>
                    <option value="试讲复盘">试讲复盘</option>
                  </SelectField>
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
                    className="btn-primary-glow px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5"
                  >
                    <Send className="size-3.5" /> 提交心得
                  </button>
                </div>
                {(me.submissions?.length ?? 0) > 0 ? (
                  <div className="pt-2 border-t border-(--border-subtle) space-y-2 max-h-40 overflow-y-auto">
                    {me.submissions!.map((s) => (
                      <div key={s.id} className="surface-subtle rounded-lg border p-2.5">
                        <div className="flex justify-between font-bold">
                          <span>{s.dayLabel} · {s.courseTitle}</span>
                          <span className={s.reviewedBy ? "text-(--growth-text)" : "text-muted"}>
                            {s.reviewedBy ? `老师已查看 (${s.reviewedBy})` : "待审阅"}
                          </span>
                        </div>
                        <div className="text-secondary mt-0.5">{s.content}</div>
                        {s.reviewerComment && (
                          <div className="surface-brand-soft px-2 py-1 rounded-lg border mt-1">
                            培训师批注：{s.reviewerComment}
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

              <form onSubmit={handleSubmitLeave} className="card-surface p-5 space-y-3 text-xs">
                <h2 className="font-bold text-sm flex items-center gap-1.5">
                  <Calendar className="size-4 text-(--warm-color)" /> 职前在线请假申请（直达培训师与师训）
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-secondary block font-semibold mb-1">请假日期</label>
                    <input
                      type="date"
                      required
                      value={leaveForm.leaveDate}
                      onChange={(e) => setLeaveForm({ ...leaveForm, leaveDate: e.target.value })}
                      className="input-refined w-full px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-secondary block font-semibold mb-1">补充说明 / 证明</label>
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
                {leaveErr && <div className="surface-danger-soft rounded-lg border p-2 font-semibold">{leaveErr}</div>}
                {leaveMsg && <div className="surface-growth-soft rounded-lg border p-2 font-semibold">{leaveMsg}</div>}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="btn-primary-glow px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5"
                  >
                    <Send className="size-3.5" /> 提交请假申请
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

      {/* 1-Click Check-in Card */}
      {!isPreServiceStage && tab === "today" && (
      <BentoCard as="section" ariaLabel="今日出勤与磨课打卡" className="relative space-y-3">
        <CelebrateBurst active={justCheckedIn} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2
              className={`size-6 ${checkedToday ? "text-(--growth-color)" : "text-(--brand-color)"}`}
            />
            <div>
              <div className="font-bold text-sm">
                今日出勤与磨课打卡（{today}）
              </div>
              <div className="text-muted text-xs">
                {checkedToday ? "今天已打卡" : "写好后点「今日打卡」就能记录成长，导师也会在下面回复你。"}
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowNote(!showNote)}
              className="text-secondary hover:text-(--brand-text) inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs cursor-pointer"
            >
              今日小记 / 状态标签
              {showNote ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setTab("archive")}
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
              {checkingIn ? "提交中..." : checkedToday ? "再次打卡" : "一键今日打卡"}
            </button>
          </div>
        </div>

        <p className="text-secondary text-xs leading-5">写给导师的小纸条，导师会看到并回复你；如果有不方便直接向导师说的心里话或排班压力，可以用「备课与求助」里的
          <button
            type="button"
            onClick={() => setTab("tools")}
            className="text-(--brand-text) cursor-pointer font-semibold underline"
          >
            成长小树洞
          </button>。
        </p>
        {/* 手机端 H5 一键状态快捷点选 */}
        <div className="flex flex-wrap gap-1.5">
          {["今日状态很好", "首班有点紧张", "有课堂控场疑问", "通勤有些疲惫"].map((chip) => {
            const active = note.includes(chip);
            return (
              <button
                key={chip}
                type="button"
                aria-pressed={active}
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
            onChange={(e) => setNote(e.target.value)}
            placeholder="选填：如今天有需要导师协助的问题可写在这里..."
            className="input-refined w-full px-3.5 py-2 text-xs"
          />
        )}

        {doneMsg && (
          <div className="surface-growth-soft rounded-xl border p-2.5 text-xs font-semibold">
            {doneMsg}
          </div>
        )}
      </BentoCard>
      )}

      {!isPreServiceStage && tab === "today" && (
        <GrowthPlan key={me.id} teacherId={me.id} name={me.name} stage={me.stage} selfOnly/>
      )}

      {/* Tab 1 底部：轻量提示条，引导前往「备课与求助」 */}
      {!isPreServiceStage && tab === "today" && (
        <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed px-4 py-3 text-xs">
          <span className="text-secondary">
            需要首次接班自检清单、教学资源入口或私密求助？
          </span>
          <button
            type="button"
            onClick={() => setTab("tools")}
            className="text-(--brand-text) hover:underline inline-flex cursor-pointer items-center gap-1 font-bold"
          >
            前往「备课与求助」→
          </button>
        </div>
      )}

      {/* Tab 2 备课与求助：左右两列 Bento 布局 */}
      {!isPreServiceStage && tab === "tools" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 左列：接班准备清单 + 教学资源 */}
          <div className="space-y-5">
            {showPrepChecklist && (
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
            )}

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
          </div>

          {/* 右列：成长小树洞（适应与求助） + 求助记录 */}
          <div className="space-y-5">
            <BentoCard as="section" ariaLabel="成长小树洞 · 适应与求助" tone="warm" className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-bold text-sm flex items-center gap-2">
                  <MessageCircleHeart className="size-4 text-(--warm-color)" />
                  <span id="private-support" className="scroll-mt-24">成长小树洞 · 适应与求助</span>
                </h2>
                <span className="surface-brand-soft inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold">
                  <Shield className="size-3" /> 支持团队 48 小时内回应
                </span>
              </div>

              <div className="surface-warm-soft rounded-xl border p-3 text-xs leading-5">
                遇到备课卡壳、排班太满或心情压力大时都可以放心写下来。支持团队会在 48 小时内一对一回应你；若勾选对导师保密或匿名，系统会严格隐藏信息。
              </div>

              <form onSubmit={handleSubmitTicket} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 gap-2.5">
                  <SelectField
                    label="困惑类型"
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
                      checked={ticketForm.hideFromMentor}
                      onChange={(checked) =>
                        setTicketForm({ ...ticketForm, hideFromMentor: checked })
                      }
                      label="对直属带教导师/项目主管保密"
                    />
                    <TactileCheckbox
                      checked={ticketForm.isAnonymous}
                      onChange={(checked) =>
                        setTicketForm({ ...ticketForm, isAnonymous: checked })
                      }
                      label={<span className="font-semibold">匿名提交</span>}
                      description="勾选后支持团队也看不到你的姓名，正文里请别写自己的名字等身份信息"
                    />
                  </div>
                </div>
                <textarea
                  rows={2}
                  required
                  value={ticketForm.content}
                  onChange={(e) => setTicketForm({ ...ticketForm, content: e.target.value })}
                  placeholder="作息与通勤压力、首班紧张、排课压力或带教磨合问题都可以坦诚写下来..."
                  className="input-refined w-full px-3 py-2"
                />
                {ticketMsg && (
                  <div className="surface-growth-soft rounded-lg border p-2.5 font-semibold">
                    {ticketMsg}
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
                      : ticketForm.hideFromMentor || ticketForm.isAnonymous
                        ? "发给支持团队（对导师保密）"
                        : "发送给支持团队"}
                  </button>
                </div>
              </form>
            </BentoCard>

            <BentoCard
              as="section"
              ariaLabel="我的求助记录"
              id="my-support-tickets"
              className="space-y-3 scroll-mt-24"
            >
              <div className="text-secondary text-xs font-bold">我的求助记录</div>
              {tickets.length === 0 ? (
                <EmptyState
                  illustration="caught-up"
                  compact
                  title="暂无求助记录"
                  description="希望一切都顺利；需要时随时在上方写给支持团队。"
                />
              ) : (
                <div className="divide-y divide-(--border-subtle) max-h-72 overflow-y-auto">
                  {tickets.map((tk) => (
                    <div key={tk.id} className="py-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold">
                          {tk.category}
                          {tk.isAnonymous && (
                            <span className="ml-1.5 rounded bg-(--page-text) px-1.5 py-0.5 text-[10px] text-(--page-bg)">
                              匿名提交
                            </span>
                          )}
                          {tk.hideFromMentor && !tk.isAnonymous && (
                            <span className="text-(--warm-text) ml-1.5 text-[10px]">(对导师保密)</span>
                          )}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                            tk.status === "已解决"
                              ? "surface-growth-soft"
                              : tk.status === "跟进中"
                                ? "surface-warm-soft"
                                : "surface-brand-soft"
                          }`}
                        >
                          {tk.status}
                        </span>
                      </div>
                      <div className="text-secondary">{tk.content}</div>
                      {tk.replyToTeacher && (
                        <div className="surface-growth-soft rounded-lg border p-2">
                          <strong>{tk.handlerName || "支持团队"} 回复：</strong>
                          {tk.replyToTeacher}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>
          </div>
        </div>
      )}

      {!isPreServiceStage && tab === "archive" && (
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
                description="随着功底测、终试与导师评分陆续录入，个人能力雷达将自动生成。"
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
                <div key={l.id} className="py-3 text-xs space-y-1">
                  <div className="flex justify-between text-muted">
                    <strong className="text-(--page-text)">
                      {l.logType} · {l.courseLevel}
                    </strong>
                    <span>{l.logDate}</span>
                  </div>
                  {l.strengths && <p>{l.strengths}</p>}
                  {l.improvements && (
                    <p className="text-(--warm-text)">
                      {l.logType === "新师自打卡" ? `附言问题：${l.improvements}` : `待改进：${l.improvements}`}
                    </p>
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
      )}

      {/* 职前培训心得与请假记录（成长档案 Tab，扁平列表无嵌套卡片） */}
      {!isPreServiceStage && tab === "archive" &&
        ((me.submissions?.length ?? 0) > 0 || (me.leaveRequests?.length ?? 0) > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card-surface p-6 space-y-3">
            <h2 className="font-bold">职前培训心得记录</h2>
            <div className="max-h-56 divide-y divide-(--border-subtle) overflow-y-auto pr-1">
              {(me.submissions ?? []).map((s) => (
                <div key={s.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="flex justify-between font-bold">
                    <span>{s.dayLabel} · {s.courseTitle}</span>
                    <span className={s.reviewedBy ? "text-(--growth-text)" : "text-muted"}>
                      {s.reviewedBy ? `老师已查看 (${s.reviewedBy})` : "待审阅"}
                    </span>
                  </div>
                  <div className="text-secondary">{s.content}</div>
                  {s.reviewerComment && (
                    <div className="surface-brand-soft rounded-lg px-2 py-1">
                      培训师批注：{s.reviewerComment}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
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
        </div>
      )}

      {/* Pre-service & First 4 Weeks Focus + Probation Status（成长档案 Tab / 职前阶段） */}
      {(isPreServiceStage || tab === "archive") && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold flex items-center gap-2">
              <Sparkles className="size-4 text-(--warm-color)" />
              职前成绩与首月聚焦清单
            </h2>
            {me.probationReview && (
              <StatusBadge
                label={`转正进度：${me.probationReview.status}${
                  me.probationReview.extendUntil ? ` (观察至 ${me.probationReview.extendUntil})` : ""
                }`}
                tone="brand"
              />
            )}
          </div>

          {me.preService ? (
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="surface-subtle rounded-xl border p-2.5">
                <div className="text-muted">第1天（满分20）</div>
                <div className="font-extrabold mt-0.5">{preD1}</div>
              </div>
              <div className="surface-subtle rounded-xl border p-2.5">
                <div className="text-muted">第2天（满分30）</div>
                <div className="font-extrabold mt-0.5">{preD2}</div>
              </div>
              <div className="surface-subtle rounded-xl border p-2.5">
                <div className="text-muted">第3天（满分5）</div>
                <div className="font-extrabold mt-0.5">{preD3}</div>
              </div>
              <div className="surface-brand-soft rounded-xl border p-2.5">
                <div>功底测</div>
                <div className="font-extrabold mt-0.5">
                  {me.preService.subjectTestScore != null ? `${me.preService.subjectTestScore}分` : "待录"}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-muted text-xs">职前训积分待录入</div>
          )}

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

          {me.finalExams && me.finalExams.some((ex) => ex.strengths || ex.improvements) && (
            <div className="surface-subtle rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="font-bold">终试老师的暖心建议</div>
              {me.finalExams.map((ex, idx) => (
                <div key={idx} className="text-secondary space-y-0.5">
                  {ex.strengths && <div>优点：{ex.strengths}</div>}
                  {ex.improvements && <div className="text-(--warm-text)">成长建议：{ex.improvements}</div>}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
      )}

      {/* Confidential Support Channel：职前阶段常驻底部；已入职阶段移入「备课与求助」Tab */}
      {isPreServiceStage && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="font-bold flex items-center gap-2">
              <MessageCircleHeart className="size-4 text-(--warm-color)" />
              <span id="private-support" className="scroll-mt-24">成长小树洞 · 适应与求助</span>
            </h2>
            <span className="surface-brand-soft inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold">
              <Shield className="size-3" /> 支持团队 48 小时内回应
            </span>
          </div>

          <div className="surface-warm-soft rounded-xl border p-3 text-xs leading-5">
            遇到备课卡壳、排班太满或心情压力大时都可以放心写下来。支持团队会在 48 小时内一对一回应你；若勾选对导师保密或匿名，系统会严格隐藏信息。
          </div>

          <form onSubmit={handleSubmitTicket} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <SelectField
                label="困惑类型"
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
                  checked={ticketForm.hideFromMentor}
                  onChange={(checked) =>
                    setTicketForm({ ...ticketForm, hideFromMentor: checked })
                  }
                  label="对直属带教导师/项目主管保密"
                />
                <TactileCheckbox
                  checked={ticketForm.isAnonymous}
                  onChange={(checked) =>
                    setTicketForm({ ...ticketForm, isAnonymous: checked })
                  }
                  label={<span className="font-semibold">匿名提交</span>}
                  description="勾选后支持团队也看不到你的姓名，正文里请别写自己的名字等身份信息"
                />
              </div>
            </div>
            <textarea
              rows={2}
              required
              value={ticketForm.content}
              onChange={(e) => setTicketForm({ ...ticketForm, content: e.target.value })}
              placeholder="作息与通勤压力、首班紧张、排课压力或带教磨合问题都可以坦诚写下来..."
              className="input-refined w-full px-3 py-2"
            />
            {ticketMsg && (
              <div className="surface-growth-soft rounded-lg border p-2.5 font-semibold">
                {ticketMsg}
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
                  : ticketForm.hideFromMentor || ticketForm.isAnonymous
                    ? "发给支持团队（对导师保密）"
                    : "发送给支持团队"}
              </button>
            </div>
          </form>

          <div className="space-y-2 pt-2 border-t border-(--border-subtle)">
            <div className="text-secondary text-xs font-bold">我的求助记录</div>
            {tickets.length === 0 ? (
              <EmptyState
                illustration="caught-up"
                compact
                title="暂无求助记录"
                description="希望一切都顺利；需要时随时在上方写给支持团队。"
              />
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
              {tickets.map((tk) => (
                <div key={tk.id} className="surface-subtle rounded-xl border p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">
                      {tk.category}
                      {tk.isAnonymous && (
                        <span className="ml-1.5 rounded bg-(--page-text) px-1.5 py-0.5 text-[10px] text-(--page-bg)">
                          匿名提交
                        </span>
                      )}
                      {tk.hideFromMentor && !tk.isAnonymous && (
                        <span className="text-(--warm-text) ml-1.5 text-[10px]">(对导师保密)</span>
                      )}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                        tk.status === "已解决"
                          ? "surface-growth-soft"
                          : tk.status === "跟进中"
                            ? "surface-warm-soft"
                            : "surface-brand-soft"
                      }`}
                    >
                      {tk.status}
                    </span>
                  </div>
                  <div className="text-secondary">{tk.content}</div>
                  {tk.replyToTeacher && (
                    <div className="surface-growth-soft rounded-lg border p-2">
                      <strong>{tk.handlerName || "支持团队"} 回复：</strong>
                      {tk.replyToTeacher}
                    </div>
                  )}
                </div>
              ))}
              </div>
            )}
          </div>
        </div>
      )}
    </PageWrapper>
  );
}
