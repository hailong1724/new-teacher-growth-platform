"use client";
import { BentoCard, EmptyState, SegmentedTabs, SelectField, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";

import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import type { CohortLike } from "@/lib/project-cohort";
import { displayStageLabel, displayRiskBadgeLabel } from "@/lib/ui-copy";
import { ProjectBoard } from "@/components/dashboard/ProjectBoard";
import { ExecutiveBoard } from "@/components/dashboard/ExecutiveBoard";
import type { DashboardTeacher } from "@/lib/workbench";
import { businessDate, hasStarted } from "@/lib/retention";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BellRing,
  BookOpenText,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  HeartHandshake,
  Lock,
  MessageCircleHeart,
  Plus,
  Sparkles,
  TrendingUp,
  UserCog,
  UserPlus,
  ArrowRightLeft,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import {
  GLOBAL_SCOPE_ROLES,
  LOSS_STAGES,
  PROJECT_LEAD_ROLES,
  ROLES,
  RoleKey,
  getDefaultHomePath,
  getTeacherRiskBadges,
  parseStringListJson,
} from "@/lib/domain";
import {
  AnimatedNumber,
  ModalPortal,
  PageWrapper,
  ScoreRing,
  StaggerGrid,
  StaggerItem,
} from "@/components/ui/MotionPrimitives";

interface TeacherItem extends DashboardTeacher {
  classRole: string;
  onboardWeeks: number;
  examEntry: { eligible: boolean; points: number };
  trainingRound: number;
  targetCampus?: string;
  channel?: string;
  cohortId?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
  isUngraduated: boolean;
  majorCategory: string;
  hasCivilServicePlan: boolean;
  isExcellent: boolean;
  finalDecisionStatus?: string;
  transferRequestedBy?: string | null;
  assessment?: { gpiRiskLevel: string; gpiStressScore: number } | null;
  preService?: { totalPoints: number; subjectTestScore: number | null } | null;
  finalExams?: Array<{ id: string; judgeName: string; round: number }>;
  admissionApprovals?: Array<{ gate: string; decision: string; createdAt: string }>;
  probationReview: { status: string; weightedTotal: number; mentorRecommend: string } | null;
  matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
}

interface MentorItem {
  status?: string;
  id: string;
  name: string;
  project: string;
  activeCount: number;
  maxCapacity: number;
  regularizedCount: number;
  overdueMentees: Array<{ id: string; name: string; lastLogDate: string }>;
}

interface CohortItem extends CohortLike {
  id: string;
  name: string;
  businessLine: string;
  projectsJson?: string | null;
  status: string;
  drawLocked: boolean;
  pointsThreshold: number;
}

interface SavedMetricItem {
  id: string;
  name: string;
  total: number;
  negativeCount: number;
  negativeRate: number;
  regRate: number;
  focusTarget: string;
  lift: number;
}

interface IncompleteTeacher {
  id: string;
  name: string;
  stage: string;
  project: string;
  missing: string[];
}

interface SupportTicketItem {
  id: string;
  category: string;
  content: string;
  hideFromMentor: boolean;
  isAnonymous?: boolean;
  status: string;
  handlerName: string;
  handlerNote: string;
  replyToTeacher: string;
  createdAt: string;
  teacher: {
    id: string;
    name: string;
    project: string;
    stage: string;
    onboardWeeks: number;
  };
}

/** 私密求助暖心回复话术：一键填入给新师的回复，先共情、再给出具体行动 */
const TICKET_REPLY_STARTERS = [
  "收到你的反馈啦，我们先一起梳理下排班和备课节奏，方便的话今天约个 15 分钟一对一聊聊。",
  "你已经很努力了，遇到卡点很正常！我已经帮你联动教研/导师一起备一节示范课支持你。",
  "感谢你愿意坦诚说出来，这个问题我们已经安排跟进，有进展会第一时间在这里同步你。",
] as const;

interface PendingAlertItem {
  id: string;
  logType: string;
  courseLevel: string;
  assistType?: string;
  autoAlertReason?: string;
  improvements: string;
  authorName: string;
  logDate: string;
  teacher: {
    id: string;
    name: string;
    project: string;
    stage: string;
  };
}

function TeacherScope({ teacher: t }: { teacher: { project: string; cohort?: CohortLike | null } }) {
  return (
    <>
      <ProjectBadge project={t.project} size="xs" />
      {t.cohort?.name && (
        <CohortBadge
          name={t.cohort.name}
          mode={t.cohort.mode}
          status={t.cohort.status}
          size="xs"
          className="max-w-full whitespace-normal! wrap-anywhere"
        />
      )}
    </>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, roleInfo, can, hasRole } = useAuth();
  const [activeViewRole, setActiveViewRole] = useState<RoleKey | null>(null);
  const [hrTab, setHrTab] = useState<"todo" | "funnel">("todo");
  const [trainingTab, setTrainingTab] = useState<"todo" | "overview">("todo");
  const [msTab, setMsTab] = useState<"todo" | "team">("todo");
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [pointsThreshold, setPointsThreshold] = useState(50);
  const [shortChurnDays, setShortChurnDays] = useState(90);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);

  const [mentorsList, setMentorsList] = useState<MentorItem[]>([]);
  const [unassignedTeachers, setUnassignedTeachers] = useState<
    Array<{ id: string; name: string; project: string; cohort?: CohortLike | null; classRole: string; stage: string }>
  >([]);
  const [overdueMentors, setOverdueMentors] = useState<MentorItem[]>([]);

  const [analyticsSummary, setAnalyticsSummary] = useState<{
    onboardedCount: number;
    overallTrueShortRate: number | null;
    shortChurnSample: number;
  } | null>(null);
  const [projects, setProjects] = useState<string[]>([]);
  const [lateDays, setLateDays] = useState(14);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [savedMetrics, setSavedMetrics] = useState<SavedMetricItem[]>([]);
  const [incompleteTeachers, setIncompleteTeachers] = useState<IncompleteTeacher[]>([]);
  const [pendingAlerts, setPendingAlerts] = useState<PendingAlertItem[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketItem[]>([]);
  const [admissionStats, setAdmissionStats] = useState({
    trainerCount: 0,
    transferCount: 0,
    directorCount: 0,
    hrCount: 0,
    principalCount: 0,
    retrainCount: 0,
  });
  const [activeTicket, setActiveTicket] = useState<SupportTicketItem | null>(null);
  const [ticketReplyForm, setTicketReplyForm] = useState({
    status: "跟进中",
    handlerNote: "",
    replyToTeacher: "",
  });
  const [loading, setLoading] = useState(true);

  const reloadTickets = () => {
    fetch("/api/support-tickets")
      .then((r) => { if (!r.ok) throw new Error("tickets"); return r.json(); })
      .then((d) => setSupportTickets(d.tickets || []))
      .catch(() => setLoadFailed(true));
  };

  useEffect(() => {
    if (!user) return;
    const userRoles = user.roles && user.roles.length > 0 ? user.roles : [user.role];
    const defaultPath = getDefaultHomePath(userRoles);
    if (defaultPath !== "/") {
      router.replace(defaultPath);
      return;
    }

    const dashboardRoles = userRoles.filter(
      (r) => !["sys_admin", "new_teacher", "mentor"].includes(r)
    );
    const savedRole = window.history.state?.dashboard?.role;
    setActiveViewRole(current => current && dashboardRoles.includes(current) ? current :
      dashboardRoles.includes(savedRole) ? savedRole : dashboardRoles[0]);

    setLoading(true);
    setLoadFailed(false);
    const controller = new AbortController();
    const read = async (path: string) => {
      const response = await fetch(path, { signal: controller.signal });
      if (!response.ok) throw new Error(path);
      return response.json();
    };
    const fetchMentors = can("manage_mentors") || can("view_analytics") || can("approve_probation");
    const fetchAnalytics = can("view_analytics");
    const fetchTickets = can("handle_support_tickets");
    const fetchAdmissions =
      can("decide_final_exam") ||
      can("approve_admission_director") ||
      can("submit_admission_hr") ||
      can("approve_admission_principal") ||
      hasRole("hr_specialist", "training_lead", "teaching_center_mgr", ...PROJECT_LEAD_ROLES);

    const tasks: Array<Promise<void>> = [
      read("/api/teachers")
        .then((d) => {
          setTeachers(d.teachers || []);
        }),
      read("/api/config")
        .then((d) => {
          setCohorts(d.cohorts || []);
          setProjects(d.projects || []);
          setLateDays(d.config?.mentorOverdueDaysLate ?? 14);
          if (d.config) {
            setPointsThreshold(d.config.pointsThreshold ?? 50);
            setShortChurnDays(d.config.shortChurnDays ?? 90);
            setMentorOverdueDays(d.config.mentorOverdueDays ?? 7);
          }
        }),
    ];

    if (fetchMentors) {
      tasks.push(
        read("/api/mentors")
          .then((mData) => {
            const list = (mData?.mentors || []) as MentorItem[];
            setMentorsList(list);
            setUnassignedTeachers(mData?.unassignedTeachers || []);
            setOverdueMentors(list.filter((m) => m.overdueMentees.length > 0));
            setPendingAlerts(mData?.pendingAlerts || []);
            if (typeof mData?.mentorOverdueDays === "number") {
              setMentorOverdueDays(mData.mentorOverdueDays);
            }
          })
      );
    }

    if (fetchTickets) {
      tasks.push(
        read("/api/support-tickets")
          .then((tkData) => {
            setSupportTickets(tkData?.tickets || []);
          })
      );
    }

    if (fetchAnalytics) {
      tasks.push(
        read("/api/analytics")
          .then((aData) => {
            if (aData?.summary) {
              setAnalyticsSummary({
                onboardedCount: aData.summary.onboardedCount ?? 0,
                overallTrueShortRate: aData.summary.overallTrueShortRate ?? null,
                shortChurnSample: aData.summary.shortChurnSample,
              });
            }
            setSavedMetrics(aData?.savedMetrics || []);
            setIncompleteTeachers(aData?.dataMaturity?.incompleteTeachers || []);
          })
      );
    }

    if (fetchAdmissions) {
      tasks.push(
        read("/api/admissions")
          .then((ad) => {
            if (ad) {
              setAdmissionStats({
                trainerCount: (ad.trainerQueue || []).length,
                transferCount: (ad.transferConfirmQueue || []).length,
                directorCount: (ad.directorQueue || []).length,
                hrCount: (ad.hrQueue || []).length,
                principalCount: (ad.principalQueue || []).length,
                retrainCount: (ad.retrainPool || []).length,
              });
            }
          })
      );
    }

    Promise.all(tasks)
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [user, can, hasRole, router, attempt]);

  if (loadFailed) {
    return <div role="alert" className="card-surface p-8 text-center text-sm">
      未能加载完整工作台，请检查连接或访问权限。
      <button className="ml-3 font-bold text-brand" onClick={() => retry(n => n + 1)}>重新加载</button>
    </div>;
  }

  if (!user || !roleInfo || loading) {
    return <div className="py-12 text-center text-sm text-muted">加载工作台中...</div>;
  }

  const userRoles = user.roles && user.roles.length > 0 ? user.roles : [user.role];
  const userIsMentor = userRoles.includes("mentor");
  const userProjects =
    user.projects && user.projects.length > 0
      ? user.projects
      : user.project
        ? [user.project]
        : [];
  const dashboardRoles = userRoles.filter(
    (r) => !["sys_admin", "new_teacher", "mentor"].includes(r)
  );
  const mentorViewEntry = userIsMentor && dashboardRoles.length > 0;
  const effectiveRole: RoleKey =
    activeViewRole && dashboardRoles.includes(activeViewRole)
      ? activeViewRole
      : dashboardRoles[0] || user.role;

  const inPreService = teachers.filter((t) => t.stage === "职前培训中");
  const pendingOnboard = teachers.filter((t) => t.stage === "待入职" || (t.stage === "岗前培训中" && !t.onboardDate));
  const inProbation = teachers.filter((t) => t.stage === "项目试用期");
  const pendingApproval = teachers.filter(
    (t) => t.probationReview?.status === "待主管审批" || t.probationReview?.status === "待复核"
  );
  const showSensitive = can("view_sensitive_gpi");
  const riskTeachers = teachers.filter(
    (t) =>
      !["独立阶段", ...LOSS_STAGES].includes(t.stage) &&
      getTeacherRiskBadges(t, userRoles, showSensitive, pointsThreshold).some(
        (b) => b.severity !== "positive"
      )
  );

  // Role-specific computed buckets
  const activeCohorts = cohorts.filter((c) => c.status === "进行中");
  const lowPointsTrainees = inPreService.filter(
    (t) => t.cohort && t.cohort.template?.passMode !== "none" && t.examEntry.points < t.cohort.pointsThreshold
  );
  const missingTestTrainees = inPreService.filter(
    (t) => t.preService?.subjectTestScore === null || t.preService?.subjectTestScore === undefined
  );
  const borderlineTrainees = inPreService.filter(
    (t) => t.cohort && t.cohort.template?.passMode !== "none" && t.examEntry.points <= t.cohort.pointsThreshold
  );
  const eligible = (t: TeacherItem) => !t.pendingTransferProject && t.examEntry.eligible;
  const pendingMyExamScore = inPreService.filter(
    (t) =>
      eligible(t) &&
      !(t.finalExams || []).some((ex) => ex.round === t.trainingRound && ex.judgeName === user.name)
  );
  const pendingFinalDecision = inPreService.filter(
    (t) =>
      eligible(t) &&
      (!t.finalDecisionStatus || t.finalDecisionStatus === "待定")
  );


  const availableMentorSlots = mentorsList
    .filter((m) => !["暂停带教", "暂休", "停用"].includes(m.status ?? ""))
    .reduce((sum, m) => sum + Math.max(0, m.maxCapacity - m.activeCount), 0);
  const mentorTotalReg = mentorsList.reduce((sum, m) => sum + m.regularizedCount, 0);


  const renderAdmissionBanner = () => {
    const items: Array<{ label: string; count: number; href: string; tone: string }> = [];
    if (effectiveRole === "director" && admissionStats.directorCount > 0) {
      items.push({ label: "待总监审批", count: admissionStats.directorCount, href: "/admissions", tone: "bg-(--brand-soft) border-(--brand-soft-border) text-brand" });
    }
    if (effectiveRole === "principal" && admissionStats.principalCount > 0) {
      items.push({ label: "待校长终审", count: admissionStats.principalCount, href: "/admissions", tone: "bg-(--warm-soft) border-(--warm-border) text-(--warm-text)" });
    }
    if ((effectiveRole === "hr_lead" || effectiveRole === "hr_specialist") && admissionStats.hrCount > 0) {
      items.push({ label: "待人力核验", count: admissionStats.hrCount, href: "/admissions", tone: "bg-(--brand-soft) border-(--brand-soft-border) text-brand" });
    }
    if (effectiveRole === "trainer" && admissionStats.trainerCount > 0) {
      items.push({ label: "待培训师终试定岗", count: admissionStats.trainerCount, href: "/admissions", tone: "bg-(--brand-soft) border-(--brand-soft-border) text-brand" });
    }
    if (
      (effectiveRole === "project_supervisor" || effectiveRole === "project_manager" || effectiveRole === "teaching_center_mgr") &&
      admissionStats.transferCount > 0
    ) {
      items.push({ label: "跨项目转岗待确认接收", count: admissionStats.transferCount, href: "/admissions", tone: "bg-(--warm-soft) border-(--warm-border) text-(--warm-text)" });
    }
    if (
      (effectiveRole === "training_lead" || effectiveRole === "training_specialist") &&
      admissionStats.retrainCount > 0
    ) {
      items.push({ label: "二培待分班池", count: admissionStats.retrainCount, href: "/preservice", tone: "bg-(--warm-soft) border-(--warm-border) text-(--warm-text)" });
    }
    if (items.length === 0) return null;
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {items.map((it) => (
          <Link
            key={it.label}
            href={it.href}
            className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition-shadow hover:shadow-sm ${it.tone}`}
          >
            <div>
              <div className="text-xs font-bold">{it.label}</div>
              <div className="text-lg font-extrabold mt-0.5">{it.count} 名候选人待处理</div>
            </div>
            <span className="px-3 py-1.5 rounded-xl bg-(--surface-card)/90 text-xs font-bold shadow-xs whitespace-nowrap">
              立即前往 →
            </span>
          </Link>
        ))}
      </div>
    );
  };

  const renderRoleViewSwitcher = () =>
    dashboardRoles.length > 1 || mentorViewEntry ? (
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedTabs<RoleKey>
          size="sm"
          ariaLabel="切换工作台视角"
          value={effectiveRole}
          options={dashboardRoles.map(value => ({ value, label: ROLES[value]?.label || value }))}
          onChange={role => {
            setActiveViewRole(role);
            const { history } = window;
            history.replaceState({ ...history.state, dashboard: { ...history.state?.dashboard, role } }, "");
          }}
        />
        {mentorViewEntry && (
          <Link
            href="/mentor"
            className="btn-secondary text-xs font-semibold"
          >
            切换到导师带教台 →
          </Link>
        )}
      </div>
    ) : null;

  const renderRiskCard = (title = "重点关注新师", items = riskTeachers) => (
    <BentoCard className="min-w-0 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 text-(--danger-text)" />
          {title}
        </h2>
        <Link href="/teachers" className="text-xs text-brand font-semibold hover:underline">
          查看全部
        </Link>
      </div>
      {items.length === 0 ? (
        <EmptyState compact illustration="caught-up" title="当前无重点关注新师" />
      ) : (
        <div className="space-y-2.5">
          {items.slice(0, 5).map((t) => {
            const badges = getTeacherRiskBadges(t, userRoles, showSensitive, pointsThreshold);
            return (
              <div
                key={t.id}
                className="p-3 rounded-xl bg-(--surface-subtle) border border-(--border-subtle) flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <Link
                      href={`/teachers/${t.id}`}
                      className="font-bold text-(--page-text) hover:text-(--brand-text)"
                    >
                      {t.name}
                    </Link>
                    <ProjectBadge project={t.project} size="xs" />
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {badges.slice(0, 3).map((b, idx) => (
                      <StatusBadge key={idx} label={displayRiskBadgeLabel(b.label)}
                        tone={b.severity === "high" ? "danger" : b.severity === "positive" ? "success" : "warm"} />
                    ))}
                  </div>
                </div>
                <Link
                  href={`/teachers/${t.id}`}
                  className="text-xs btn-secondary shrink-0 text-xs font-semibold"
                >
                  查看
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </BentoCard>
  );

  const pendingTransfers = teachers.filter(t => Boolean(t.pendingTransferProject));
  const openTickets = supportTickets.filter((tk) => tk.status !== "已解决");

  const handleSaveTicketReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket) return;
    const res = await fetch("/api/support-tickets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: activeTicket.id,
        ...ticketReplyForm,
      }),
    });
    if (res.ok) {
      setActiveTicket(null);
      reloadTickets();
    }
  };

  const renderTicketModal = () => (
    <ModalPortal open={Boolean(activeTicket)} onClose={() => setActiveTicket(null)}>
      {activeTicket && (
        <form onSubmit={handleSaveTicketReply} className="space-y-4">
          <h2 className="text-lg font-extrabold text-(--page-text) flex items-center gap-2">
            <span>
              处理适应期求助：{activeTicket.isAnonymous ? "匿名新教师" : activeTicket.teacher.name}（
              {activeTicket.category}）
            </span>
            {activeTicket.isAnonymous && (
              <StatusBadge tone="neutral" label="匿名保护" className="shrink-0" />
            )}
          </h2>
          <div className="p-3 rounded-xl bg-(--surface-subtle) border border-(--border-subtle) text-xs text-secondary">
            <strong>新师原话：</strong>
            {activeTicket.content}
          </div>
          <div className="text-xs">
            <SelectField
              label="跟进状态（变更后将同步显示在新师的求助记录中）"
              value={ticketReplyForm.status}
              onChange={(e) => setTicketReplyForm({ ...ticketReplyForm, status: e.target.value })}
            >
              <option value="待跟进">待跟进</option>
              <option value="跟进中">跟进中</option>
              <option value="已解决">已解决</option>
            </SelectField>
          </div>
          <div className="space-y-2.5 rounded-xl border border-(--border-subtle) surface-subtle p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <Lock className="w-4 h-4 text-secondary" aria-hidden="true" /> 内部协同备忘
              </h3>
              <StatusBadge tone="neutral" label="仅支持团队可见，新师不可见" />
            </div>
            <div className="text-xs">
              <label className="block font-semibold text-secondary mb-1">内部跟进记录</label>
              <textarea
                rows={2}
                value={ticketReplyForm.handlerNote}
                onChange={(e) =>
                  setTicketReplyForm({ ...ticketReplyForm, handlerNote: e.target.value })
                }
                placeholder="记录协调过程与风险判断，仅 HR 与导师主管/管理者可见..."
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="space-y-2.5 rounded-xl border border-(--warm-border) surface-warm-soft p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <HeartHandshake className="w-4 h-4 text-(--warm-text)" aria-hidden="true" /> 给新师的暖心回复
              </h3>
              <StatusBadge
                tone="warm"
                icon={<HeartHandshake className="w-3 h-3" aria-hidden="true" />}
                label="提交后新师将在「我的成长」直接看到"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TICKET_REPLY_STARTERS.map((tip) => (
                <button
                  key={tip}
                  type="button"
                  onClick={() =>
                    setTicketReplyForm((prev) => {
                      const cur = prev.replyToTeacher.trim();
                      return { ...prev, replyToTeacher: cur ? `${cur}\n${tip}` : tip };
                    })
                  }
                  className="surface-brand-soft inline-flex cursor-pointer items-start gap-1 rounded-full border px-2.5 py-1 text-left text-[11px] font-semibold leading-4 hover:border-(--brand-soft-border)"
                >
                  <Sparkles className="w-3 h-3 shrink-0 translate-y-0.5" aria-hidden="true" />
                  {tip}
                </button>
              ))}
            </div>
            <div className="text-xs">
              <label className="block font-semibold text-secondary mb-1">回复内容（新师本人可见）</label>
              <textarea
                rows={3}
                value={ticketReplyForm.replyToTeacher}
                onChange={(e) =>
                  setTicketReplyForm({ ...ticketReplyForm, replyToTeacher: e.target.value })
                }
                placeholder="给出共情支持或已协调调整的明确反馈，可点击上方话术一键填入..."
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveTicket(null)}
              className="btn-secondary text-sm"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              保存并回复
            </button>
          </div>
        </form>
      )}
    </ModalPortal>
  );

  const renderSupportTicketsCard = () =>
    supportTickets.length > 0 && (
      <BentoCard id="support-queue" className="min-w-0 scroll-mt-24 space-y-3 border-(--danger-border)">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-1.5">
            <MessageCircleHeart className="w-4 h-4 text-(--danger-text)" />
            新师私密适应求助（待跟进）
          </h2>
          <StatusBadge tone="danger" label={`${openTickets.length} / ${supportTickets.length}`} />
        </div>
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {supportTickets.map((tk) => (
            <div
              key={tk.id}
              className="p-3 rounded-xl bg-(--danger-soft) border border-(--danger-border) text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-(--page-text)">
                    {tk.isAnonymous ? "匿名新教师" : tk.teacher.name}
                  </strong>
                  {tk.isAnonymous && (
                    <StatusBadge tone="neutral" label="匿名保护" className="shrink-0" />
                  )}
                  <ProjectBadge project={tk.teacher.project} size="xs" />
                  <span className="text-muted">{tk.category}</span>
                </div>
                <StatusBadge className="shrink-0" label={tk.status}
                  tone={tk.status === "已解决" ? "success" : tk.status === "跟进中" ? "warm" : "danger"} />
              </div>
              <div className="text-secondary line-clamp-2">{tk.content}</div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTicket(tk);
                    setTicketReplyForm({
                      status: tk.status === "待跟进" ? "跟进中" : tk.status,
                      handlerNote: tk.handlerNote || "",
                      replyToTeacher: tk.replyToTeacher || "",
                    });
                  }}
                  className="btn-secondary font-semibold"
                >
                  {tk.replyToTeacher ? "更新跟进" : "回复与跟进"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </BentoCard>
    );

  const renderDynamicAlertsCard = () =>
    pendingAlerts.length > 0 && (
      <BentoCard id="alert-queue" className="min-w-0 scroll-mt-24 space-y-3 border-(--warm-border)">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-1.5">
            <BellRing className="w-4 h-4 text-(--warm-text)" />
            带教协同与关注提醒
          </h2>
          <Link href="/mentors" className="text-xs text-(--warm-text) font-bold hover:underline">
            {pendingAlerts.length} 条待协同 →
          </Link>
        </div>
        <div className="space-y-2 max-h-52 overflow-y-auto">
          {pendingAlerts.map((al) => (
            <Link
              key={al.id}
              href={`/teachers/${al.teacher.id}?tab=mentor`}
              className="block p-2.5 rounded-xl bg-(--warm-soft) border border-(--warm-border) text-xs hover:bg-(--warm-soft) transition-colors"
            >
              <div className="flex justify-between font-bold text-(--page-text)">
                <span className="flex flex-wrap items-center gap-1.5">
                  {al.teacher.name} <ProjectBadge project={al.teacher.project} size="xs" />
                </span>
                <span className="text-muted font-normal">{al.logDate}</span>
              </div>
              {(al.assistType || al.autoAlertReason) && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {al.assistType && (
                    <StatusBadge label={`需协助：${al.assistType}`} />
                  )}
                  {al.autoAlertReason && (
                    <StatusBadge tone="warm" label={`系统提醒：${al.autoAlertReason}`} />
                  )}
                </div>
              )}
              <div className="text-(--warm-text) mt-0.5 line-clamp-2">
                {al.logType}（{al.authorName}）：{al.improvements || "需跨角色协助跟进"}
              </div>
            </Link>
          ))}
        </div>
      </BentoCard>
    );

  const renderTransferConfirmCard = () =>
    pendingTransfers.length > 0 && (
      <BentoCard className="min-w-0 space-y-3 border-(--warm-border)">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-1.5">
            <ArrowRightLeft className="w-4 h-4 text-(--warm-text)" />
            待确认跨项目转岗接收
          </h2>
          <Link href="/admissions?queue=transfer" className="text-xs text-brand font-bold hover:underline">
            前往确认 →
          </Link>
        </div>
        <div className="space-y-2">
          {pendingTransfers.map((t) => (
            <Link
              key={t.id}
              href={`/admissions?queue=transfer&candidate=${t.id}`}
              className="block p-2.5 rounded-xl bg-(--warm-soft) border border-(--warm-border) text-xs hover:bg-(--warm-soft)"
            >
              <div className="flex flex-wrap items-center gap-1.5 font-bold text-(--page-text)">
                {t.name}
                <ProjectBadge project={t.project} size="xs" />
                →
                <ProjectBadge project={t.pendingTransferProject} size="xs" />
              </div>
              <div className="text-secondary mt-0.5">
                发起人：{t.transferRequestedBy || "原项目主管"}
              </div>
            </Link>
          ))}
        </div>
      </BentoCard>
    );

  const renderIncompleteCard = (items: IncompleteTeacher[], defaultTab: string) =>
    items.length > 0 && (
      <BentoCard className="min-w-0 space-y-2.5">
        <h2 className="font-bold text-(--page-text) text-sm flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <FileWarning className="w-4 h-4 text-(--warm-text)" />
            档案待补全提醒
          </span>
          <StatusBadge tone="warm" label={`${items.length}`} />
        </h2>
        <div className="space-y-2 max-h-52 overflow-y-auto">
          {items.map((item) => (
            <Link
              key={item.id}
              href={`/teachers/${item.id}?tab=${defaultTab}`}
              className="block p-2.5 rounded-xl bg-(--warm-soft) border border-(--warm-border) text-xs hover:bg-(--warm-soft) transition-colors"
            >
              <div className="font-bold text-(--page-text)">
                {item.name} <ProjectBadge project={item.project} size="xs" />
              </div>
              <div className="text-(--warm-text) mt-0.5">缺：{item.missing.join("、")}</div>
            </Link>
          ))}
        </div>
      </BentoCard>
    );

  // ------------------------------------------------------------------
  // 1. 校长 / 素养智学部总监 / 教学管理中心经理：经营总览与审批台
  // ------------------------------------------------------------------
  if (
    effectiveRole === "principal" ||
    effectiveRole === "director" ||
    effectiveRole === "teaching_center_mgr"
  ) {
    const tasks = [];
    if (effectiveRole === "principal" && can("approve_admission_principal")) {
      tasks.push({ label: "校长终审", count: admissionStats.principalCount, href: "/admissions?queue=principal" });
    }
    if (effectiveRole === "director" && can("approve_admission_director")) {
      tasks.push({ label: "录用审批", count: admissionStats.directorCount, href: "/admissions?queue=director" });
    }
    const canReview = can("approve_probation") && effectiveRole !== "principal";
    if (canReview) {
      if (pendingApproval.length) tasks.push({ label: "转正审批与复核", count: pendingApproval.length, href: "#review-queue" });
      if (admissionStats.transferCount) tasks.push({ label: "跨项目接收", count: admissionStats.transferCount, href: "/admissions?queue=transfer" });
    }
    if (pendingAlerts.length && (canReview || can("manage_mentors"))) {
      tasks.push({ label: "带教协助", count: pendingAlerts.length, href: "#alert-queue" });
    }
    if (openTickets.length && can("handle_support_tickets")) {
      tasks.push({ label: "保密求助", count: openTickets.length, href: "#support-queue" });
    }
    const actionQueuesNode =
      (canReview && pendingApproval.length > 0) || openTickets.length > 0 || pendingAlerts.length > 0
        ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {!can("view_analytics") && renderAdmissionBanner()}
            {canReview && pendingApproval.length > 0 && (
              <BentoCard id="review-queue" className="min-w-0 scroll-mt-24 space-y-3">
                <h2 className="font-bold text-(--page-text) text-sm flex items-center justify-between">
                  <span>转正审批与复核</span>
                  <StatusBadge tone="brand" label={`${pendingApproval.length}`} />
                </h2>
                {pendingApproval.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-(--brand-soft) border border-(--brand-soft-border) flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-bold text-(--page-text)">{t.name}</div>
                      <div className="text-[11px] text-secondary">
                        <ProjectBadge project={t.project} size="xs" /> {t.probationReview?.status} · {t.probationReview?.mentorRecommend}
                      </div>
                    </div>
                    <Link
                      href={`/teachers/${t.id}?tab=probation`}
                      className="btn-primary-glow text-xs px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap"
                    >
                      去审批
                    </Link>
                  </div>
                ))}
              </BentoCard>
            )}

            {renderSupportTicketsCard()}
            {renderDynamicAlertsCard()}
          </div>
        )
        : null;
    const trackingNode = (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {renderRiskCard("全线重点关注新师")}
        {(effectiveRole !== "principal" || savedMetrics.length > 0) && (
          <BentoCard className="min-w-0 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-1.5">
                <Bookmark className="w-4 h-4 text-brand" />
                我关注的重点追踪指标
              </h2>
              <Link href="/analytics" className="text-xs text-brand font-semibold hover:underline">
                管理指标
              </Link>
            </div>
            {savedMetrics.length === 0 ? (
              <EmptyState compact illustration="compass" title="暂未固定追踪指标，可在「人才分析」中一键固定关注的流失/留存规律。" />
            ) : (
              <div className="space-y-2">
                {savedMetrics.map((m) => (
                  <Link
                    key={m.id}
                    href="/analytics"
                    className="block p-3 rounded-xl bg-(--surface-subtle) border border-(--border-subtle) text-xs hover:border-(--brand-color) transition-colors"
                  >
                    <div className="font-bold text-(--page-text)">{m.name}</div>
                    <div className="text-secondary mt-1 flex items-center justify-between">
                      <span>符合 {m.total} 人</span>
                      <span
                        className={`font-bold ${
                          m.focusTarget === "retention" ? "text-(--growth-text)" : "text-(--danger-text)"
                        }`}
                      >
                        {m.focusTarget === "retention"
                          ? `转正率 ${m.regRate}%`
                          : `流失率 ${m.negativeRate}%（${m.lift}倍）`}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </BentoCard>
        )}
        {effectiveRole !== "principal" && renderIncompleteCard(incompleteTeachers, "profile")}
      </div>
    );
    const trackingBadge =
      riskTeachers.length + (effectiveRole === "principal" ? 0 : incompleteTeachers.length);
    return (
      <PageWrapper className="space-y-5">
        {renderRoleViewSwitcher()}
        {can("view_analytics") ? (
          <ExecutiveBoard teachers={teachers} today={businessDate()} tasks={tasks}
            projects={Array.from(new Set([...projects, ...teachers.map(t => t.project)]))}
            compact={effectiveRole === "principal"}
            actionQueuesNode={actionQueuesNode}
            trackingNode={trackingNode}
            trackingBadge={trackingBadge} />
        ) : renderAdmissionBanner()}
        {renderTicketModal()}
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 2. 项目经理 / 项目主管：本项目管理与转正复核台
  // ------------------------------------------------------------------
  if (effectiveRole === "project_supervisor" || effectiveRole === "project_manager") {
    const scope = userProjects.length ? userProjects : hasRole(...GLOBAL_SCOPE_ROLES) ? projects : [];
    const scopedIncomplete = incompleteTeachers.filter(t => scope.includes(t.project));
    return (
      <PageWrapper className="space-y-5">
        {renderRoleViewSwitcher()}
        <ProjectBoard analytics={can("view_analytics")} managePractice={can("manage_practice")} teachers={teachers} projects={scope} role={effectiveRole}
          approve={can("approve_probation")} manageMentors={can("manage_mentors")}
          today={businessDate()} early={mentorOverdueDays} late={lateDays}
          examCount={pendingFinalDecision.filter(t => scope.includes(t.project)).length} />
        {scopedIncomplete.length > 0 && (
          <SmoothDisclosure className="card-surface p-4" summary={
            <span className="inline-flex items-center gap-1.5">
              <FileWarning className="w-4 h-4 text-(--warm-text)" />
              档案待补全提醒
              <StatusBadge tone="warm" label={`${scopedIncomplete.length}`} />
            </span>}>
            <div className="mt-3 space-y-2 max-h-52 overflow-y-auto">
              {scopedIncomplete.map((item) => (
                <Link
                  key={item.id}
                  href={`/teachers/${item.id}?tab=mentor`}
                  className="block p-2.5 rounded-xl bg-(--warm-soft) border border-(--warm-border) text-xs hover:bg-(--warm-soft) transition-colors"
                >
                  <div className="font-bold text-(--page-text)">
                    {item.name} <ProjectBadge project={item.project} size="xs" />
                  </div>
                  <div className="text-(--warm-text) mt-0.5">缺：{item.missing.join("、")}</div>
                </Link>
              ))}
            </div>
          </SmoothDisclosure>
        )}
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 3. 导师主管（mentor_supervisor）：导师调度台
  // ------------------------------------------------------------------
  if (effectiveRole === "mentor_supervisor") {
    const pendingHandoff = teachers.filter(
      (t) => t.mentorId && t.growthSummary && !t.growthSummary.received
    );
    const pendingVerifyGoals = teachers.filter((t) => (t.growthSummary?.pending ?? 0) > 0);
    const pendingRecheck = teachers.filter(
      (t) => (t.practiceQueue ?? []).some((p) => p.owner === "项目" || p.due)
    );
    return (
      <PageWrapper className="space-y-6">
        {renderRoleViewSwitcher()}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
              {user.name} · 导师团队与配对工作台
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-secondary">先帮待配对的新师选好导师，再看看哪几位导师最近需要协同支持。</p>
          </div>
          <Link
            href="/mentors"
            className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
          >
            <UserCog className="w-4 h-4" /> 进入导师配对台（{unassignedTeachers.length} 位待配对）
          </Link>
        </div>

        <SegmentedTabs
          ariaLabel="导师配对与带教视图"
          value={msTab}
          onChange={setMsTab}
          options={[
            { value: "todo", label: "待配对与带教提醒" },
            { value: "team", label: "导师带教人数与档案提醒" },
          ]}
        />

        {msTab === "todo" ? (
        <>
        <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StaggerItem>
            <BentoCard tone="brand" className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">待配对导师的新师</div>
              <div className="text-3xl font-extrabold text-brand mt-1.5">
                <AnimatedNumber value={unassignedTeachers.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">
                近 {mentorOverdueDays} 天待同步记录的导师
              </div>
              <div className="text-3xl font-extrabold text-(--danger-text) mt-1.5">
                <AnimatedNumber value={overdueMentors.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">导师可承接名额</div>
              <div className="text-3xl font-extrabold text-brand mt-1.5">
                <AnimatedNumber value={availableMentorSlots} suffix=" 位" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">导师团队累计转正</div>
              <div className="text-3xl font-extrabold text-(--growth-text) mt-1.5">
                <AnimatedNumber value={mentorTotalReg} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
        </StaggerGrid>

        <Link
          href="/mentors"
          className="block card-surface p-4 hover:border-(--brand-color) transition-colors"
        >
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-secondary">
            <strong className="text-(--page-text)">导师培养执行概览</strong>
            <span>待确认交接 <b className="text-brand">{pendingHandoff.length}</b> 人</span>
            <span>待验证练习目标 <b className="text-brand">{pendingVerifyGoals.length}</b> 人</span>
            <span>待导师复查支持 <b className="text-brand">{pendingRecheck.length}</b> 人</span>
            <span className="ml-auto text-xs font-semibold text-brand">进入导师管理台 →</span>
          </div>
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <BentoCard className="min-w-0 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                  <UserCog className="w-4 h-4 text-brand" />
                  待配对导师的新师
                </h2>
                <Link href="/mentors" className="text-xs font-semibold text-brand hover:underline">
                  去一键分配 →
                </Link>
              </div>
              {unassignedTeachers.length === 0 ? (
                <EmptyState compact illustration="caught-up" title="当前没有待配对的新师" />
              ) : (
                <div className="space-y-2.5">
                  {unassignedTeachers.map((t) => (
                    <div
                      key={t.id}
                      className="p-3.5 rounded-xl bg-(--brand-soft) border border-(--brand-soft-border) flex items-center justify-between text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-(--page-text) text-sm">{t.name}</strong>
                        <TeacherScope teacher={t} />
                        <span className="text-secondary">
                          {t.classRole} · {displayStageLabel(t.stage, "staff")}
                        </span>
                      </div>
                      <Link
                        href="/mentors"
                        className="btn-primary-glow shrink-0 px-3 py-1.5 rounded-lg font-semibold"
                      >
                        去分配
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>

            <BentoCard className="min-w-0 space-y-3">
              <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-(--warm-text)" />
                近 {mentorOverdueDays} 天待同步带教记录的导师
              </h2>
              {overdueMentors.length === 0 ? (
                <EmptyState compact illustration="caught-up" title={`所有带教导师近 ${mentorOverdueDays} 天均有磨课或督课记录`} />
              ) : (
                <div className="space-y-2.5">
                  {overdueMentors.map((m) => (
                    <div
                      key={m.id}
                      className="p-3.5 rounded-xl bg-(--warm-soft) border border-(--warm-border) flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-(--page-text) text-sm">导师：{m.name} <ProjectBadge project={m.project} size="xs" /></div>
                        <div className="text-(--warm-text) mt-0.5">
                          待同步记录的新师：
                          {m.overdueMentees
                            .map((t) => `${t.name}（上次：${t.lastLogDate}）`)
                            .join("、")}
                        </div>
                      </div>
                      <Link
                        href="/mentors"
                        className="btn-secondary whitespace-nowrap font-semibold"
                      >
                        去关心跟进
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>
          </div>

          <div className="space-y-4">
            {renderSupportTicketsCard()}
            {renderDynamicAlertsCard()}
            {renderTransferConfirmCard()}
          </div>
        </div>
        </>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <BentoCard className="min-w-0 space-y-3">
              <h2 className="font-bold text-(--page-text) text-sm">导师当前带教人数</h2>
              {!mentorsList.length && <EmptyState compact illustration="garden" title="暂无导师带教数据" />}
              <div className="space-y-3 text-xs">
                {mentorsList.map((m) => (
                  <div key={m.id} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-(--page-text)">
                        {m.name} <ProjectBadge project={m.project} size="xs" />
                      </span>
                      <span className="text-muted">
                        在带 {m.activeCount}/{m.maxCapacity} · 转正 {m.regularizedCount}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-(--surface-subtle) overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.activeCount >= m.maxCapacity ? "bg-(--danger-color)" : "bg-(--brand-color)"
                        }`}
                        style={{
                          width: `${Math.min(100, Math.round((m.activeCount / m.maxCapacity) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </BentoCard>
            {renderRiskCard()}
          </div>
          <div className="space-y-4">
            {renderIncompleteCard(incompleteTeachers, "mentor")}
          </div>
        </div>
        )}
        {renderTicketModal()}
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 4. 新师培训主管 / 师训专员：训练营运营台
  // ------------------------------------------------------------------
  if (effectiveRole === "training_lead" || effectiveRole === "training_specialist") {
    const admissionWaiting = ["待总监审批", "待人力核验", "待校长终审", "待入职"];
    const preserviceLoss = LOSS_STAGES.find((stage) => stage.startsWith("职前"));
    const cohortRows = cohorts.map((c) => {
      const members = teachers.filter((t) => (t.cohortId || t.cohort?.id) === c.id);
      const inCamp = members.filter((t) => t.stage === "职前培训中");
      const threshold = c.pointsThreshold || pointsThreshold;
      const reached = inCamp.filter(
        (t) => t.cohort?.template?.passMode !== "none" && t.examEntry.points >= threshold
      );
      const waitingAdmission = members.filter((t) => admissionWaiting.includes(t.stage));
      const eliminated = members.filter((t) => t.stage === preserviceLoss);
      return {
        cohort: c,
        members: members.length,
        inCamp: inCamp.length,
        reached: reached.length,
        waitingAdmission: waitingAdmission.length,
        eliminated: eliminated.length,
      };
    });
    return (
      <PageWrapper className="space-y-6">
        {renderRoleViewSwitcher()}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
              {user.name} · {ROLES[effectiveRole]?.label || "师训运营工作台"}
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-secondary">关注当前训练营每位学员的积分与状态，及时拉需要帮一把的新师一把。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/preservice"
              className="btn-secondary text-xs font-semibold"
            >
              <MessageCircleHeart className="w-4 h-4 text-brand" /> 心得与请假审阅
            </Link>
            <Link
              href="/onboarding-camp"
              className="btn-secondary text-xs font-semibold"
            >
              <BookOpenText className="w-4 h-4 text-brand" /> 岗前训练营
            </Link>
            <Link
              href="/preservice"
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <ClipboardCheck className="w-4 h-4" /> 职前训练营管理
            </Link>
            <Link
              href="/final-exam"
              className="btn-secondary text-xs font-semibold"
            >
              <Award className="w-4 h-4 text-brand" /> 终试抽签与排班
            </Link>
          </div>
        </div>
        {renderAdmissionBanner()}

        <SegmentedTabs
          ariaLabel="师训运营视图"
          value={trainingTab}
          onChange={setTrainingTab}
          options={[
            { value: "todo", label: "今日营期与待办" },
            { value: "overview", label: "期次概况与重点关注" },
          ]}
        />

        {trainingTab === "todo" ? (
        <>
        <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StaggerItem>
            <BentoCard tone="brand" className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">进行中培训期次</div>
              <div className="text-3xl font-extrabold text-(--page-text) mt-1.5">
                <AnimatedNumber value={activeCohorts.length} suffix=" 期" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">在营培训学员</div>
              <div className="text-3xl font-extrabold text-brand mt-1.5">
                <AnimatedNumber value={inPreService.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">
                积分暂未达线（需重点辅导）
              </div>
              <div className="text-3xl font-extrabold text-(--danger-text) mt-1.5">
                <AnimatedNumber value={lowPointsTrainees.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">终试通过待移交</div>
              <div className="text-3xl font-extrabold text-brand mt-1.5">
                <AnimatedNumber value={pendingOnboard.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
        </StaggerGrid>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <BentoCard className="min-w-0 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-brand" />
                  在营期次进度与辅导提醒
                </h2>
                <Link href="/preservice" className="text-xs font-semibold text-brand hover:underline">
                  管理期次与打分 →
                </Link>
              </div>
              {activeCohorts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {activeCohorts.map((c) => {
                    const cohortProjects = parseStringListJson(c.projectsJson);
                    return (
                      <div
                        key={c.id}
                        className="flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-(--brand-soft-border) bg-(--brand-soft) px-3 py-2 text-xs"
                      >
                        <CohortBadge name={c.name} mode={c.mode} status={c.status} size="xs" className="max-w-full whitespace-normal! wrap-anywhere" />
                        {cohortProjects.length
                          ? cohortProjects.map((p) => <ProjectBadge key={p} project={p} size="xs" />)
                          : <span className="text-brand">{c.businessLine}</span>}
                        <StatusBadge tone={c.drawLocked ? "success" : "warm"} label={c.drawLocked ? "已抽签锁定" : "待抽签"} />
                      </div>
                    );
                  })}
                </div>
              )}

              {inPreService.length === 0 ? (
                <EmptyState compact illustration="caught-up" title="当前无在营培训学员" />
              ) : (
                <div className="space-y-2.5">
                  {inPreService.map((t) => {
                    const pts = t.examEntry.points;
                    const noThreshold = t.cohort?.template?.passMode === "none";
                    const below = !noThreshold && pts < (t.cohort?.pointsThreshold ?? pointsThreshold);
                    return (
                      <div
                        key={t.id}
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                          below
                            ? "bg-(--danger-soft) border-(--danger-border)"
                            : "bg-(--surface-subtle) border-(--border-subtle)"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {noThreshold ? (
                            <StatusBadge tone="success" label="免门槛直通" className="whitespace-nowrap" />
                          ) : (
                          <ScoreRing
                            value={pts}
                            max={Math.max(55, t.cohort?.pointsThreshold ?? pointsThreshold, pts)}
                            size={42}
                            strokeWidth={4}
                            color={below ? "var(--danger-color)" : "var(--growth-color)"}
                          />
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-(--page-text) text-sm">{t.name}</div>
                            <div className="text-secondary mt-0.5 flex flex-wrap items-center gap-1.5">
                              <TeacherScope teacher={t} /> 功底测 {t.preService?.subjectTestScore ?? "未录入"} 分
                            </div>
                          </div>
                        </div>
                        <Link
                          href={`/teachers/${t.id}?tab=preservice`}
                          className="btn-secondary shrink-0 whitespace-nowrap font-semibold"
                        >
                          查看明细
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </BentoCard>
          </div>

          <div className="space-y-4">
            <BentoCard className="min-w-0 space-y-2.5">
              <h2 className="font-bold text-(--page-text) text-sm flex items-center justify-between">
                <span>终试已通过待移交</span>
                <StatusBadge tone="success" label={`${pendingOnboard.length}`} />
              </h2>
              {pendingOnboard.length === 0 ? (
                <EmptyState compact illustration="caught-up" title="暂无待移交学员" />
              ) : (
                pendingOnboard.map((t) => (
                  <Link
                    key={t.id}
                    href={`/teachers/${t.id}?tab=preservice`}
                    className="block p-3 rounded-xl bg-(--brand-soft) border border-(--brand-soft-border) text-xs"
                  >
                    <div className="font-bold text-(--page-text)">{t.name}</div>
                    <div className="text-secondary mt-0.5 flex flex-wrap items-center gap-1.5">
                      <TeacherScope teacher={t} /> {t.classRole} · {t.mentorName ? `已配导师 ${t.mentorName}` : "待分配导师"}
                    </div>
                  </Link>
                ))
              )}
            </BentoCard>
          </div>
        </div>
        </>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <BentoCard className="min-w-0 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                  <Award className="w-4 h-4 text-brand" />
                  各期次训练营概况
                </h2>
                <Link href="/preservice" className="text-xs font-semibold text-brand hover:underline">
                  管理期次 →
                </Link>
              </div>
              {cohortRows.length === 0 ? (
                <EmptyState compact illustration="garden" title="暂无培训期次" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="text-muted">
                      <tr className="border-b border-(--border-subtle)">
                        <th className="py-2.5 pr-3 font-medium">职前培训批次</th>
                        <th className="py-2.5 pr-3 font-medium">关联档案</th>
                        <th className="py-2.5 pr-3 font-medium">在营人数</th>
                        <th className="py-2.5 pr-3 font-medium">达线人数</th>
                        <th className="py-2.5 pr-3 font-medium">待审批/待入职</th>
                        <th className="py-2.5 font-medium">未通过人数</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle)">
                      {cohortRows.map((row) => (
                        <tr key={row.cohort.id} className="hover:bg-(--surface-hover)">
                          <td className="py-2.5 pr-3">
                            <CohortBadge name={row.cohort.name} mode={row.cohort.mode} status={row.cohort.status} size="xs" />
                          </td>
                          <td className="py-2.5 pr-3">{row.members}</td>
                          <td className="py-2.5 pr-3 font-semibold text-brand">{row.inCamp}</td>
                          <td className="py-2.5 pr-3 font-semibold text-(--growth-text)">{row.reached}</td>
                          <td className="py-2.5 pr-3 font-semibold text-(--warm-text)">{row.waitingAdmission}</td>
                          <td className="py-2.5 font-semibold text-(--danger-text)">{row.eliminated}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </BentoCard>
          </div>

          <div className="space-y-4">
            {renderRiskCard()}
            {renderIncompleteCard(incompleteTeachers, "preservice")}
          </div>
        </div>
        )}
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 5. 业务培训师（trainer）：授课打分台
  // ------------------------------------------------------------------
  if (effectiveRole === "trainer") {
    return (
      <PageWrapper className="space-y-6">
        {renderRoleViewSwitcher()}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
              {user.name} · 培训师授课与终试工作台
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-secondary">日常课堂随时记录表现，达线学员可以直接在这里进入终试评分。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/preservice"
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <ClipboardCheck className="w-4 h-4" /> 全班按天打分
            </Link>
            <Link
              href="/final-exam"
              className="btn-secondary text-xs font-semibold"
            >
              <Award className="w-4 h-4 text-brand" /> 终试评分与定岗
            </Link>
          </div>
        </div>
        {renderAdmissionBanner()}

        <SegmentedTabs
          ariaLabel="培训师工作台视图"
          value={trainingTab}
          onChange={setTrainingTab}
          options={[
            { value: "todo", label: "今日营期与待办" },
            { value: "overview", label: "期次概况与重点关注" },
          ]}
        />

        {trainingTab === "todo" ? (
        <>
        <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StaggerItem>
            <BentoCard tone="brand" className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">在营培训学员</div>
              <div className="text-3xl font-extrabold text-(--page-text) mt-1.5">
                <AnimatedNumber value={inPreService.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">待录学科功底测</div>
              <div className="text-3xl font-extrabold text-(--warm-text) mt-1.5">
                <AnimatedNumber value={missingTestTrainees.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">
                积分临界需重点辅导
              </div>
              <div className="text-3xl font-extrabold text-(--danger-text) mt-1.5">
                <AnimatedNumber value={borderlineTrainees.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
          <StaggerItem>
            <BentoCard className="h-full tabular-nums">
              <div className="text-xs font-semibold text-muted">终试待我打分人数</div>
              <div className="text-3xl font-extrabold text-brand mt-1.5">
                <AnimatedNumber value={pendingMyExamScore.length} suffix=" 人" />
              </div>
            </BentoCard>
          </StaggerItem>
        </StaggerGrid>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <BentoCard className="min-w-0 lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-brand" />
                在营学员积分与功底测速览
              </h2>
              <Link href="/preservice" className="text-xs font-semibold text-brand hover:underline">
                进入全班打分表 →
              </Link>
            </div>
            {inPreService.length === 0 ? (
              <EmptyState compact illustration="caught-up" title="当前无在营培训学员" />
            ) : (
              <div className="space-y-2.5">
                {inPreService.map((t) => {
                  const pts = t.examEntry.points;
                  const noThreshold = t.cohort?.template?.passMode === "none";
                  const reached = noThreshold || pts >= (t.cohort?.pointsThreshold ?? pointsThreshold);
                  return (
                    <div
                      key={t.id}
                      className="p-3.5 rounded-xl bg-(--surface-subtle) border border-(--border-subtle) flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {noThreshold ? (
                          <StatusBadge tone="success" label="免门槛直通" className="whitespace-nowrap" />
                        ) : (
                          <ScoreRing
                            value={pts}
                            max={Math.max(55, t.cohort?.pointsThreshold ?? pointsThreshold, pts)}
                            size={44}
                            strokeWidth={4}
                            color={reached ? "var(--growth-color)" : "var(--danger-color)"}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-(--page-text) text-sm">{t.name}</div>
                          <div className="text-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                            <TeacherScope teacher={t} /> 功底测：
                            <strong>
                              {t.preService?.subjectTestScore != null
                                ? `${t.preService.subjectTestScore} 分`
                                : "待录入"}
                            </strong>
                          </div>
                        </div>
                      </div>
                      <Link
                        href={`/teachers/${t.id}?tab=preservice`}
                        className="btn-secondary shrink-0 whitespace-nowrap font-semibold"
                      >
                        职前与终试
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </BentoCard>

          <BentoCard className="min-w-0 space-y-3">
            <h2 className="font-bold text-(--page-text) text-sm flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Award className="w-4 h-4 text-brand" />
                待我评分的终试学员
              </span>
              <StatusBadge tone="brand" label={`${pendingMyExamScore.length}`} />
            </h2>
            {pendingMyExamScore.length === 0 ? (
              <EmptyState compact illustration="caught-up" title="当前达线学员你均已完成终试评分" />
            ) : (
              <div className="space-y-2">
                {pendingMyExamScore.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-(--brand-soft) border border-(--brand-soft-border) flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-(--page-text)">{t.name}</div>
                      <div className="text-secondary mt-0.5 flex flex-wrap items-center gap-1.5">
                        <TeacherScope teacher={t} /> 积分 {t.examEntry.points} 分
                      </div>
                    </div>
                    <Link
                      href="/final-exam"
                      className="btn-primary-glow shrink-0 px-3 py-1.5 rounded-lg font-semibold"
                    >
                      去打分
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>
        </div>
        </>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {renderRiskCard()}
          {renderIncompleteCard(incompleteTeachers, "preservice")}
        </div>
        )}
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 6. 人力招聘主管 / 专员：招录、资料核验与入离职台
  // ------------------------------------------------------------------
  const todayStr = businessDate();
  const channelFunnel = (() => {
    const map = new Map<string, {
      channel: string;
      total: number;
      advanced: number;
      onboarded: number;
      currentActive: number;
    }>();
    const pipelineStages = ["职前培训中", "二培待分班", "待总监审批", "待人力核验", "待校长终审", "待入职", "岗前培训中"];
    for (const t of teachers) {
      const key = t.channel?.trim() || "渠道待补";
      const row = map.get(key) ?? { channel: key, total: 0, advanced: 0, onboarded: 0, currentActive: 0 };
      const started = hasStarted(t, todayStr);
      row.total += 1;
      if (started || pipelineStages.includes(t.stage)) row.advanced += 1;
      if (started) row.onboarded += 1;
      if (started && ["项目试用期", "独立阶段"].includes(t.stage)) row.currentActive += 1;
      map.set(key, row);
    }
    return [...map.values()].sort((a, b) => b.total - a.total || a.channel.localeCompare(b.channel));
  })();
  const daysSince = (t: TeacherItem) => {
    const approvals = (t.admissionApprovals || []).filter((a) => a.decision === "通过");
    const gate4 = [...approvals].reverse().find((a) => a.gate === "principal");
    const lastApproved = gate4 || approvals[approvals.length - 1];
    if (!lastApproved?.createdAt) return null;
    const ref = businessDate(new Date(lastApproved.createdAt));
    const days = Math.round((Date.parse(todayStr) - Date.parse(ref)) / 86400000);
    return Number.isFinite(days) && days >= 0 ? days : null;
  };
  return (
    <PageWrapper className="space-y-6">
      {renderRoleViewSwitcher()}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            {user.name} · {ROLES[effectiveRole]?.label || "人力工作台"}
          </h1>
          <p className="mt-1.5 text-sm leading-6 text-secondary">帮通过终试的新师顺利办完入职手续，有适应期求助记得及时回应。</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admissions"
            className="btn-secondary text-xs font-semibold"
          >
            <CheckCircle2 className="w-4 h-4 text-brand" /> 录用资料核验
          </Link>
          {can("manage_teachers") && (
            <Link
              href="/teachers?action=new"
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> 新建候选人档案
            </Link>
          )}
          {can("view_analytics") && (
            <Link
              href="/analytics"
              className="btn-secondary text-xs font-semibold"
            >
              <BarChart3 className="w-4 h-4 text-brand" /> 进入人才分析
            </Link>
          )}
        </div>
      </div>
      {renderAdmissionBanner()}

      <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <BentoCard tone="brand" className="h-full tabular-nums">
            <div className="text-xs font-semibold text-muted">待办理入职</div>
            <div className="text-3xl font-extrabold text-brand mt-1.5">
              <AnimatedNumber value={pendingOnboard.length} suffix=" 人" />
            </div>
          </BentoCard>
        </StaggerItem>
        <StaggerItem>
          <BentoCard className="h-full tabular-nums">
            <div className="text-xs font-semibold text-muted">试用期在职人数</div>
            <div className="text-3xl font-extrabold text-brand mt-1.5">
              <AnimatedNumber value={inProbation.length} suffix=" 人" />
            </div>
          </BentoCard>
        </StaggerItem>
        <StaggerItem>
          <BentoCard className="h-full tabular-nums">
            <div className="text-xs font-semibold text-muted">档案待补全人数</div>
            <div className="text-3xl font-extrabold text-(--warm-text) mt-1.5">
              <AnimatedNumber value={incompleteTeachers.length} suffix=" 人" />
            </div>
          </BentoCard>
        </StaggerItem>
        <StaggerItem>
          <BentoCard className="h-full tabular-nums">
            <div className="text-xs font-semibold text-muted">{shortChurnDays}天短期离职率</div>
            <div className="text-3xl font-extrabold text-(--danger-text) mt-1.5">
              {analyticsSummary?.overallTrueShortRate == null ? "—" : (
                <AnimatedNumber value={analyticsSummary.overallTrueShortRate} decimals={1} suffix="%" />
              )}
              <div className="text-xs font-normal text-muted">
                {analyticsSummary ? `已满观察期且结果可核实 ${analyticsSummary.shortChurnSample} 人` : "暂无统计"}
              </div>
            </div>
          </BentoCard>
        </StaggerItem>
      </StaggerGrid>

      <SegmentedTabs
        ariaLabel="人力工作台视图"
        value={hrTab}
        onChange={setHrTab}
        options={[
          { value: "todo", label: "今日待办与入职" },
          { value: "funnel", label: "招聘渠道漏斗与档案关注" },
        ]}
      />

      {hrTab === "todo" ? (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <BentoCard className="min-w-0 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-brand" />
                待办理入职清单
              </h2>
              <StatusBadge tone="success" label={`${pendingOnboard.length} 人待办`} />
            </div>
            {pendingOnboard.length === 0 ? (
              <EmptyState compact illustration="caught-up" title="暂无待入职人员" />
            ) : (
              <div className="space-y-2.5">
                {pendingOnboard.map((t) => (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-xl bg-(--brand-soft) border border-(--brand-soft-border) flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="text-sm font-bold text-(--page-text)">
                        {t.name}
                        {daysSince(t) != null && (
                          <StatusBadge tone="warm" label={`等待 ${daysSince(t)} 天`} className="ml-2" />
                        )}
                      </div>
                      <div className="text-secondary mt-0.5 flex flex-wrap items-center gap-1.5">
                        <TeacherScope teacher={t} /> {t.classRole} · 终试通过
                      </div>
                    </div>
                    <Link
                      href={`/teachers/${t.id}?tab=profile`}
                      className="px-3.5 py-1.5 rounded-lg btn-primary-glow font-semibold whitespace-nowrap"
                    >
                      办理入职
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>
        </div>

        <div className="space-y-4">
          {renderSupportTicketsCard()}
        </div>
      </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <BentoCard className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-brand" />
                招聘渠道入职转化
              </h2>
              <span className="text-[11px] text-muted">
                按当前可见档案汇总，未填渠道记为「渠道待补」
              </span>
            </div>
            {channelFunnel.length === 0 ? (
              <EmptyState compact illustration="garden" title="暂无可统计的档案数据" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="text-muted">
                    <tr className="border-b border-(--border-subtle)">
                      <th className="py-2.5 pr-3 font-medium">招聘渠道</th>
                      <th className="py-2.5 pr-3 font-medium">建档人数</th>
                      <th className="py-2.5 pr-3 font-medium">在营/录用推进</th>
                      <th className="py-2.5 pr-3 font-medium">已入职</th>
                      <th className="py-2.5 pr-3 font-medium">当前在职/转正独立</th>
                      <th className="py-2.5 font-medium">已入职转化率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {channelFunnel.map((row) => (
                      <tr key={row.channel} className="hover:bg-(--surface-hover)">
                        <td className="py-2.5 pr-3 font-bold text-(--page-text)">{row.channel}</td>
                        <td className="py-2.5 pr-3">{row.total}</td>
                        <td className="py-2.5 pr-3">{row.advanced}</td>
                        <td className="py-2.5 pr-3">{row.onboarded}</td>
                        <td className="py-2.5 pr-3 font-semibold text-brand">{row.currentActive}</td>
                        <td className="py-2.5 font-semibold text-(--growth-text)">
                          {row.total ? Math.round((row.onboarded / row.total) * 100) : 0}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </BentoCard>
        </div>

        <div className="space-y-4">
          {renderRiskCard("重点关注新师（含追踪预警）")}
          {renderIncompleteCard(incompleteTeachers, "profile")}
          <BentoCard className="min-w-0 space-y-2.5">
            <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-(--growth-text)" /> 快捷入口
            </h2>
            <div className="space-y-1.5 text-xs font-semibold">
              <Link
                href="/teachers"
                className="flex items-center justify-between p-2.5 rounded-lg bg-(--surface-subtle) hover:bg-(--brand-soft) text-secondary"
              >
                <span>新师档案库</span>
                <ArrowRight className="w-3.5 h-3.5 text-muted" />
              </Link>
              {can("view_analytics") && (
                <Link
                  href="/analytics"
                  className="flex items-center justify-between p-2.5 rounded-lg bg-(--surface-subtle) hover:bg-(--brand-soft) text-secondary"
                >
                  <span>人才分析与 GPI 报告对比</span>
                  <ArrowRight className="w-3.5 h-3.5 text-muted" />
                </Link>
              )}
            </div>
          </BentoCard>
        </div>
      </div>
      )}
      {renderTicketModal()}
    </PageWrapper>
  );
}
