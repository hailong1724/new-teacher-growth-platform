"use client";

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
  MessageCircleHeart,
  Plus,
  TrendingUp,
  UserCog,
  UserPlus,
  ArrowRightLeft,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import {
  GLOBAL_SCOPE_ROLES,
  PROJECT_LEAD_ROLES,
  ROLES,
  RoleKey,
  getDefaultHomePath,
  getTeacherRiskBadges,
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
  cohort?: { id?: string; name?: string; pointsThreshold: number; template?: { passMode: string } | null } | null;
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
  id: string;
  name: string;
  project: string;
  activeCount: number;
  maxCapacity: number;
  regularizedCount: number;
  overdueMentees: Array<{ id: string; name: string; lastLogDate: string }>;
}

interface CohortItem {
  id: string;
  name: string;
  businessLine: string;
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

export default function DashboardPage() {
  const router = useRouter();
  const { user, roleInfo, can, hasRole } = useAuth();
  const [activeViewRole, setActiveViewRole] = useState<RoleKey | null>(null);
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [pointsThreshold, setPointsThreshold] = useState(50);
  const [shortChurnDays, setShortChurnDays] = useState(90);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);

  const [mentorsList, setMentorsList] = useState<MentorItem[]>([]);
  const [unassignedTeachers, setUnassignedTeachers] = useState<
    Array<{ id: string; name: string; project: string; classRole: string; stage: string }>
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
      <button className="ml-3 font-bold text-indigo-700" onClick={() => retry(n => n + 1)}>重新加载</button>
    </div>;
  }

  if (!user || !roleInfo || loading) {
    return <div className="py-12 text-center text-sm text-slate-500">加载工作台中...</div>;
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
      !["独立阶段", "短期离职", "常规离职", "试用期淘汰", "职前淘汰"].includes(t.stage) &&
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


  const availableMentorSlots = mentorsList.reduce(
    (sum, m) => sum + Math.max(0, m.maxCapacity - m.activeCount),
    0
  );
  const mentorTotalReg = mentorsList.reduce((sum, m) => sum + m.regularizedCount, 0);


  const renderAdmissionBanner = () => {
    const items: Array<{ label: string; count: number; href: string; tone: string }> = [];
    if (effectiveRole === "director" && admissionStats.directorCount > 0) {
      items.push({ label: "待总监审批（Gate 2）", count: admissionStats.directorCount, href: "/admissions", tone: "bg-violet-50 border-violet-200 text-violet-900" });
    }
    if (effectiveRole === "principal" && admissionStats.principalCount > 0) {
      items.push({ label: "待校长终审确认（Gate 4）", count: admissionStats.principalCount, href: "/admissions", tone: "bg-fuchsia-50 border-fuchsia-200 text-fuchsia-900" });
    }
    if ((effectiveRole === "hr_lead" || effectiveRole === "hr_specialist") && admissionStats.hrCount > 0) {
      items.push({ label: "待人力核验提交校长（Gate 3）", count: admissionStats.hrCount, href: "/admissions", tone: "bg-teal-50 border-teal-200 text-teal-900" });
    }
    if (effectiveRole === "trainer" && admissionStats.trainerCount > 0) {
      items.push({ label: "待培训师终试拍板（Gate 1）", count: admissionStats.trainerCount, href: "/admissions", tone: "bg-indigo-50 border-indigo-200 text-indigo-900" });
    }
    if (
      (effectiveRole === "project_supervisor" || effectiveRole === "project_manager" || effectiveRole === "teaching_center_mgr") &&
      admissionStats.transferCount > 0
    ) {
      items.push({ label: "跨项目转岗待确认接收", count: admissionStats.transferCount, href: "/admissions", tone: "bg-amber-50 border-amber-200 text-amber-900" });
    }
    if (
      (effectiveRole === "training_lead" || effectiveRole === "training_specialist") &&
      admissionStats.retrainCount > 0
    ) {
      items.push({ label: "二培待分班池", count: admissionStats.retrainCount, href: "/preservice", tone: "bg-amber-50 border-amber-200 text-amber-900" });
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
            <span className="px-3 py-1.5 rounded-xl bg-white/90 text-xs font-bold shadow-xs whitespace-nowrap">
              立即前往 →
            </span>
          </Link>
        ))}
      </div>
    );
  };

  const renderRoleViewSwitcher = () =>
    dashboardRoles.length > 1 || mentorViewEntry ? (
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/70 w-fit">
        {dashboardRoles.length === 1 && (
          <span className="text-[11px] font-semibold text-slate-500 px-2">
            当前工作台视角：{ROLES[dashboardRoles[0]]?.label || dashboardRoles[0]}
          </span>
        )}
        {dashboardRoles.length > 1 && (
          <span className="text-[11px] font-semibold text-slate-500 px-2">切换工作台视角：</span>
        )}
        {dashboardRoles.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={effectiveRole === r}
            onClick={() => {
              setActiveViewRole(r);
              const { history } = window;
              history.replaceState({ ...history.state, dashboard: { ...history.state?.dashboard, role: r } }, "");
            }}
            className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              effectiveRole === r
                ? "bg-white text-indigo-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {ROLES[r]?.label || r}
          </button>
        ))}
        {mentorViewEntry && (
          <Link
            href="/mentor"
            className="px-3 py-1 rounded-lg text-xs font-semibold bg-white text-teal-800 shadow-xs hover:text-teal-900"
          >
            切换到导师带教台 →
          </Link>
        )}
      </div>
    ) : null;

  const renderRiskCard = (title = "重点关注新师", items = riskTeachers) => (
    <div className="card-surface p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 text-rose-500" />
          {title}
        </h2>
        <Link href="/teachers" className="text-xs text-indigo-600 font-semibold hover:underline">
          查看全部
        </Link>
      </div>
      {items.length === 0 ? (
        <div className="py-4 text-center text-xs text-slate-400">当前无重点关注新师</div>
      ) : (
        <div className="space-y-2.5">
          {items.slice(0, 5).map((t) => {
            const badges = getTeacherRiskBadges(t, userRoles, showSensitive, pointsThreshold);
            return (
              <div
                key={t.id}
                className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <Link
                      href={`/teachers/${t.id}`}
                      className="font-bold text-slate-900 hover:text-indigo-600"
                    >
                      {t.name}
                    </Link>
                    <span className="text-slate-500">{t.project}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {badges.slice(0, 3).map((b, idx) => (
                      <span
                        key={idx}
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          b.severity === "high"
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : b.severity === "positive"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                </div>
                <Link
                  href={`/teachers/${t.id}`}
                  className="text-xs px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-indigo-300 font-semibold shrink-0"
                >
                  查看
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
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
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <span>
              处理适应期求助：{activeTicket.isAnonymous ? "匿名新教师" : activeTicket.teacher.name}（
              {activeTicket.category}）
            </span>
            {activeTicket.isAnonymous && (
              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-white text-[10px]">
                匿名保护
              </span>
            )}
          </h2>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
            <strong>新师原话：</strong>
            {activeTicket.content}
          </div>
          <div className="text-xs">
            <label className="block font-semibold text-slate-600 mb-1">跟进状态</label>
            <select
              value={ticketReplyForm.status}
              onChange={(e) => setTicketReplyForm({ ...ticketReplyForm, status: e.target.value })}
              className="input-refined w-full px-3 py-2"
            >
              <option value="待跟进">待跟进</option>
              <option value="跟进中">跟进中</option>
              <option value="已解决">已解决</option>
            </select>
          </div>
          <div className="text-xs">
            <label className="block font-semibold text-slate-600 mb-1">回复新师（新师本人可见）</label>
            <textarea
              rows={2}
              value={ticketReplyForm.replyToTeacher}
              onChange={(e) =>
                setTicketReplyForm({ ...ticketReplyForm, replyToTeacher: e.target.value })
              }
              placeholder="给出共情支持或已协调调整的明确反馈..."
              className="input-refined w-full px-3 py-2"
            />
          </div>
          <div className="text-xs">
            <label className="block font-semibold text-slate-600 mb-1">内部跟进记录（新师不可见）</label>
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
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveTicket(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer"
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
      <div id="support-queue" className="card-surface scroll-mt-24 p-5 space-y-3 border-rose-200/80">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
            <MessageCircleHeart className="w-4 h-4 text-rose-500" />
            新师私密适应求助（待跟进）
          </h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold">
            {openTickets.length} / {supportTickets.length}
          </span>
        </div>
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {supportTickets.map((tk) => (
            <div
              key={tk.id}
              className="p-3 rounded-xl bg-rose-50/40 border border-rose-200/80 text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-slate-900">
                    {tk.isAnonymous ? "匿名新教师" : tk.teacher.name}
                  </strong>
                  {tk.isAnonymous && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold">
                      匿名保护
                    </span>
                  )}
                  <span className="text-slate-500">
                    {tk.teacher.project} · {tk.category}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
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
              <div className="text-slate-700 line-clamp-2">{tk.content}</div>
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
                  className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 hover:border-rose-400 text-rose-700 font-semibold cursor-pointer"
                >
                  {tk.replyToTeacher ? "更新跟进" : "回复与跟进"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );

  const renderDynamicAlertsCard = () =>
    pendingAlerts.length > 0 && (
      <div id="alert-queue" className="card-surface scroll-mt-24 p-5 space-y-3 border-amber-200/80">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
            <BellRing className="w-4 h-4 text-amber-600" />
            需协助与自动亮灯提醒
          </h2>
          <Link href="/mentors" className="text-xs text-amber-800 font-bold hover:underline">
            {pendingAlerts.length} 条待协同 →
          </Link>
        </div>
        <div className="space-y-2 max-h-52 overflow-y-auto">
          {pendingAlerts.map((al) => (
            <Link
              key={al.id}
              href={`/teachers/${al.teacher.id}?tab=mentor`}
              className="block p-2.5 rounded-xl bg-amber-50/50 border border-amber-200 text-xs hover:bg-amber-100/50 transition-colors"
            >
              <div className="flex justify-between font-bold text-slate-900">
                <span>
                  {al.teacher.name} · {al.teacher.project}
                </span>
                <span className="text-slate-400 font-normal">{al.logDate}</span>
              </div>
              {(al.assistType || al.autoAlertReason) && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {al.assistType && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-semibold">
                      需协助：{al.assistType}
                    </span>
                  )}
                  {al.autoAlertReason && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                      自动亮灯：{al.autoAlertReason}
                    </span>
                  )}
                </div>
              )}
              <div className="text-amber-950 mt-0.5 line-clamp-2">
                {al.logType}（{al.authorName}）：{al.improvements || "需跨角色协助跟进"}
              </div>
            </Link>
          ))}
        </div>
      </div>
    );

  const renderTransferConfirmCard = () =>
    pendingTransfers.length > 0 && (
      <div className="card-surface p-5 space-y-3 border-amber-200/80">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
            <ArrowRightLeft className="w-4 h-4 text-amber-600" />
            待确认跨项目转岗接收
          </h2>
          <Link href="/admissions?queue=transfer" className="text-xs text-indigo-600 font-bold hover:underline">
            前往确认 →
          </Link>
        </div>
        <div className="space-y-2">
          {pendingTransfers.map((t) => (
            <Link
              key={t.id}
              href={`/admissions?queue=transfer&candidate=${t.id}`}
              className="block p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs hover:bg-amber-100/60"
            >
              <div className="font-bold text-slate-900">
                {t.name}：{t.project} → {t.pendingTransferProject}
              </div>
              <div className="text-slate-600 mt-0.5">
                发起人：{t.transferRequestedBy || "原项目主管"}
              </div>
            </Link>
          ))}
        </div>
      </div>
    );

  const renderIncompleteCard = (items: IncompleteTeacher[], defaultTab: string) =>
    items.length > 0 && (
      <div className="card-surface p-5 space-y-2.5">
        <h2 className="font-bold text-slate-900 text-sm flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <FileWarning className="w-4 h-4 text-amber-600" />
            档案待补全提醒
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">
            {items.length}
          </span>
        </h2>
        <div className="space-y-2 max-h-52 overflow-y-auto">
          {items.map((item) => (
            <Link
              key={item.id}
              href={`/teachers/${item.id}?tab=${defaultTab}`}
              className="block p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs hover:bg-amber-100/70 transition-colors"
            >
              <div className="font-bold text-slate-900">
                {item.name} · {item.project}
              </div>
              <div className="text-amber-900 mt-0.5">缺：{item.missing.join("、")}</div>
            </Link>
          ))}
        </div>
      </div>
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
    return (
      <PageWrapper className="space-y-5">
        {renderRoleViewSwitcher()}
        {can("view_analytics") ? (
          <ExecutiveBoard teachers={teachers} today={businessDate()} tasks={tasks}
            projects={Array.from(new Set([...projects, ...teachers.map(t => t.project)]))}
            compact={effectiveRole === "principal"} />
        ) : renderAdmissionBanner()}
        <h2 className="pt-2 text-lg font-bold">全线跟进与追踪</h2>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            {renderRiskCard("全线重点关注新师")}
            {effectiveRole !== "principal" && renderIncompleteCard(incompleteTeachers, "profile")}
          </div>

          <div className="space-y-4">
            {(effectiveRole !== "principal" || savedMetrics.length > 0) && (
            <div className="card-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Bookmark className="w-4 h-4 text-indigo-600" />
                  我关注的重点追踪指标
                </h2>
                <Link href="/analytics" className="text-xs text-indigo-600 font-semibold hover:underline">
                  管理指标
                </Link>
              </div>
              {savedMetrics.length === 0 ? (
                <div className="text-xs text-slate-400 py-3">
                  暂未固定追踪指标，可在「人才分析」中一键固定关注的流失/留存规律。
                </div>
              ) : (
                <div className="space-y-2">
                  {savedMetrics.map((m) => (
                    <Link
                      key={m.id}
                      href="/analytics"
                      className="block p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs hover:border-indigo-300 transition-colors"
                    >
                      <div className="font-bold text-slate-900">{m.name}</div>
                      <div className="text-slate-600 mt-1 flex items-center justify-between">
                        <span>符合 {m.total} 人</span>
                        <span
                          className={`font-bold ${
                            m.focusTarget === "retention" ? "text-emerald-700" : "text-rose-600"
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
            </div>
            )}

            {canReview && pendingApproval.length > 0 && (
              <div id="review-queue" className="card-surface scroll-mt-24 p-5 space-y-3">
                <h2 className="font-bold text-slate-900 text-sm flex items-center justify-between">
                  <span>转正审批与复核</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">
                    {pendingApproval.length}
                  </span>
                </h2>
                {pendingApproval.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/70 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900">{t.name}</div>
                      <div className="text-[11px] text-slate-600">
                        {t.project} · {t.probationReview?.status} · {t.probationReview?.mentorRecommend}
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
              </div>
            )}

            {renderSupportTicketsCard()}
            {renderDynamicAlertsCard()}

          </div>
        </div>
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
          <details className="card-surface p-4">
            <summary className="cursor-pointer text-sm font-bold text-slate-700 flex items-center gap-1.5">
              <FileWarning className="w-4 h-4 text-amber-600" />
              档案待补全提醒
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">
                {scopedIncomplete.length}
              </span>
            </summary>
            <div className="mt-3 space-y-2 max-h-52 overflow-y-auto">
              {scopedIncomplete.map((item) => (
                <Link
                  key={item.id}
                  href={`/teachers/${item.id}?tab=mentor`}
                  className="block p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs hover:bg-amber-100/70 transition-colors"
                >
                  <div className="font-bold text-slate-900">
                    {item.name} · {item.project}
                  </div>
                  <div className="text-amber-900 mt-0.5">缺：{item.missing.join("、")}</div>
                </Link>
              ))}
            </div>
          </details>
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
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {user.name} · 导师调度工作台
          </h1>
          <Link
            href="/mentors"
            className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
          >
            <UserCog className="w-4 h-4" /> 进入导师分配台（{unassignedTeachers.length} 待分配）
          </Link>
        </div>

        <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">待分配导师新师</div>
            <div className="text-3xl font-extrabold text-indigo-700 mt-1.5">
              <AnimatedNumber value={unassignedTeachers.length} suffix=" 人" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">
              超 {mentorOverdueDays} 天未交记录导师
            </div>
            <div className="text-3xl font-extrabold text-rose-600 mt-1.5">
              <AnimatedNumber value={overdueMentors.length} suffix=" 人" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">导师池剩余空位</div>
            <div className="text-3xl font-extrabold text-teal-700 mt-1.5">
              <AnimatedNumber value={availableMentorSlots} suffix=" 席" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">导师团队累计转正</div>
            <div className="text-3xl font-extrabold text-emerald-700 mt-1.5">
              <AnimatedNumber value={mentorTotalReg} suffix=" 人" />
            </div>
          </StaggerItem>
        </StaggerGrid>

        <Link
          href="/mentors"
          className="block card-surface p-4 hover:border-indigo-300 transition-colors"
        >
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-700">
            <strong className="text-slate-900">导师培养执行概览</strong>
            <span>待确认交接 <b className="text-indigo-700">{pendingHandoff.length}</b> 人</span>
            <span>待验证练习目标 <b className="text-indigo-700">{pendingVerifyGoals.length}</b> 人</span>
            <span>待导师复查支持 <b className="text-indigo-700">{pendingRecheck.length}</b> 人</span>
            <span className="ml-auto text-xs font-semibold text-indigo-600">进入导师管理台 →</span>
          </div>
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="card-surface p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 flex items-center gap-2">
                  <UserCog className="w-4 h-4 text-indigo-600" />
                  待分配导师新师池
                </h2>
                <Link href="/mentors" className="text-xs font-semibold text-indigo-600 hover:underline">
                  去一键分配 →
                </Link>
              </div>
              {unassignedTeachers.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">当前无待分配导师新师</div>
              ) : (
                <div className="space-y-2.5">
                  {unassignedTeachers.map((t) => (
                    <div
                      key={t.id}
                      className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200/80 flex items-center justify-between text-xs"
                    >
                      <div>
                        <strong className="text-slate-900 text-sm">{t.name}</strong>
                        <span className="text-slate-600 ml-2">
                          {t.project} · {t.classRole} · {t.stage}
                        </span>
                      </div>
                      <Link
                        href="/mentors"
                        className="btn-primary-glow px-3 py-1.5 rounded-lg font-semibold"
                      >
                        去分配
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card-surface p-6 space-y-3">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                超 {mentorOverdueDays} 天未提交磨课/督课催办名单
              </h2>
              {overdueMentors.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  所有带教导师近 {mentorOverdueDays} 天均有磨课或督课记录
                </div>
              ) : (
                <div className="space-y-2.5">
                  {overdueMentors.map((m) => (
                    <div
                      key={m.id}
                      className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900 text-sm">导师：{m.name}</div>
                        <div className="text-amber-900 mt-0.5">
                          超期未记录新师：
                          {m.overdueMentees
                            .map((t) => `${t.name}（上次：${t.lastLogDate}）`)
                            .join("、")}
                        </div>
                      </div>
                      <Link
                        href="/mentors"
                        className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold whitespace-nowrap"
                      >
                        去跟盯处理
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            {renderSupportTicketsCard()}
            {renderDynamicAlertsCard()}
            {renderTransferConfirmCard()}
            <div className="card-surface p-6 space-y-3">
              <h2 className="font-bold text-slate-900 text-sm">导师团队带教负载</h2>
              <div className="space-y-3 text-xs">
                {mentorsList.map((m) => (
                  <div key={m.id} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-800">
                        {m.name}（{m.project}）
                      </span>
                      <span className="text-slate-500">
                        在带 {m.activeCount}/{m.maxCapacity} · 转正 {m.regularizedCount}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.activeCount >= m.maxCapacity ? "bg-rose-500" : "bg-indigo-500"
                        }`}
                        style={{
                          width: `${Math.min(100, Math.round((m.activeCount / m.maxCapacity) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        {renderTicketModal()}
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 4. 新师培训主管 / 师训专员：训练营运营台
  // ------------------------------------------------------------------
  if (effectiveRole === "training_lead" || effectiveRole === "training_specialist") {
    const admissionWaiting = ["待总监审批", "待人力核验", "待校长终审", "待入职"];
    const cohortRows = cohorts.map((c) => {
      const members = teachers.filter((t) => (t.cohortId || t.cohort?.id) === c.id);
      const inCamp = members.filter((t) => t.stage === "职前培训中");
      const threshold = c.pointsThreshold || pointsThreshold;
      const reached = inCamp.filter(
        (t) => t.cohort?.template?.passMode !== "none" && t.examEntry.points >= threshold
      );
      const waitingAdmission = members.filter((t) => admissionWaiting.includes(t.stage));
      const eliminated = members.filter((t) => t.stage === "职前淘汰");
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
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {user.name} · {ROLES[effectiveRole]?.label || "师训运营工作台"}
          </h1>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/preservice"
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-indigo-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <MessageCircleHeart className="w-4 h-4 text-teal-600" /> 心得与请假审阅
            </Link>
            <Link
              href="/onboarding-camp"
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-indigo-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <BookOpenText className="w-4 h-4 text-indigo-600" /> 岗前训练营
            </Link>
            <Link
              href="/preservice"
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <ClipboardCheck className="w-4 h-4" /> 职前训练营管理
            </Link>
            <Link
              href="/final-exam"
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-indigo-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <Award className="w-4 h-4 text-indigo-600" /> 终试抽签与排班
            </Link>
          </div>
        </div>
        {renderAdmissionBanner()}

        <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">进行中培训期次</div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1.5">
              <AnimatedNumber value={activeCohorts.length} suffix=" 期" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">在营培训学员</div>
            <div className="text-3xl font-extrabold text-indigo-700 mt-1.5">
              <AnimatedNumber value={inPreService.length} suffix=" 人" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">
              低于本期积分线预警
            </div>
            <div className="text-3xl font-extrabold text-rose-600 mt-1.5">
              <AnimatedNumber value={lowPointsTrainees.length} suffix=" 人" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">终试通过待移交</div>
            <div className="text-3xl font-extrabold text-teal-700 mt-1.5">
              <AnimatedNumber value={pendingOnboard.length} suffix=" 人" />
            </div>
          </StaggerItem>
        </StaggerGrid>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="card-surface p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-indigo-600" />
                  各期次训练营概况
                </h2>
                <Link href="/preservice" className="text-xs font-semibold text-indigo-600 hover:underline">
                  管理期次 →
                </Link>
              </div>
              {cohortRows.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">暂无培训期次</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="text-slate-500">
                      <tr className="border-b border-slate-200">
                        <th className="py-2.5 pr-3 font-medium">期次</th>
                        <th className="py-2.5 pr-3 font-medium">关联档案</th>
                        <th className="py-2.5 pr-3 font-medium">在营人数</th>
                        <th className="py-2.5 pr-3 font-medium">达线人数</th>
                        <th className="py-2.5 pr-3 font-medium">待审批/待入职</th>
                        <th className="py-2.5 font-medium">淘汰人数</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cohortRows.map((row) => (
                        <tr key={row.cohort.id} className="hover:bg-slate-50/60">
                          <td className="py-2.5 pr-3 font-bold text-slate-900">{row.cohort.name}</td>
                          <td className="py-2.5 pr-3">{row.members}</td>
                          <td className="py-2.5 pr-3 font-semibold text-indigo-700">{row.inCamp}</td>
                          <td className="py-2.5 pr-3 font-semibold text-emerald-700">{row.reached}</td>
                          <td className="py-2.5 pr-3 font-semibold text-amber-700">{row.waitingAdmission}</td>
                          <td className="py-2.5 font-semibold text-rose-600">{row.eliminated}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card-surface p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-indigo-600" />
                  在营期次进度与未达标预警
                </h2>
                <Link href="/preservice" className="text-xs font-semibold text-indigo-600 hover:underline">
                  管理期次与打分 →
                </Link>
              </div>
              {activeCohorts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {activeCohorts.map((c) => (
                    <div
                      key={c.id}
                      className="px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs flex items-center gap-2"
                    >
                      <strong className="text-indigo-950">{c.name}</strong>
                      <span className="text-indigo-700">{c.businessLine}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white text-[10px] font-semibold">
                        {c.drawLocked ? "已抽签锁定" : "待抽签"}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {inPreService.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">当前无在营培训学员</div>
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
                            ? "bg-rose-50/60 border-rose-200"
                            : "bg-slate-50 border-slate-200/80"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {noThreshold ? (
                            <span className="inline-flex items-center whitespace-nowrap rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800">
                              免门槛直通
                            </span>
                          ) : (
                          <ScoreRing
                            value={pts}
                            max={Math.max(55, t.cohort?.pointsThreshold ?? pointsThreshold, pts)}
                            size={42}
                            strokeWidth={4}
                            color={below ? "#f43f5e" : "#10b981"}
                          />
                          )}
                          <div>
                            <div className="font-bold text-slate-900 text-sm">{t.name}</div>
                            <div className="text-slate-600 mt-0.5">
                              {t.project} · 功底测 {t.preService?.subjectTestScore ?? "未录入"} 分
                            </div>
                          </div>
                        </div>
                        <Link
                          href={`/teachers/${t.id}?tab=preservice`}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-indigo-300 font-semibold"
                        >
                          查看明细
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="card-surface p-5 space-y-2.5">
              <h2 className="font-bold text-slate-900 text-sm flex items-center justify-between">
                <span>终试已通过待移交</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 font-bold">
                  {pendingOnboard.length}
                </span>
              </h2>
              {pendingOnboard.length === 0 ? (
                <div className="text-xs text-slate-400 py-3">暂无待移交学员</div>
              ) : (
                pendingOnboard.map((t) => (
                  <Link
                    key={t.id}
                    href={`/teachers/${t.id}?tab=preservice`}
                    className="block p-3 rounded-xl bg-teal-50/60 border border-teal-200/70 text-xs"
                  >
                    <div className="font-bold text-slate-900">{t.name}</div>
                    <div className="text-slate-600 mt-0.5">
                      {t.project} · {t.classRole} · {t.mentorName ? `已配导师 ${t.mentorName}` : "待分配导师"}
                    </div>
                  </Link>
                ))
              )}
            </div>
            {renderIncompleteCard(incompleteTeachers, "preservice")}
          </div>
        </div>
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
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {user.name} · 培训师授课与终试拍板台
          </h1>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/preservice"
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <ClipboardCheck className="w-4 h-4" /> 全班按天打分
            </Link>
            <Link
              href="/final-exam"
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-indigo-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <Award className="w-4 h-4 text-indigo-600" /> 终试评委打分与拍板
            </Link>
          </div>
        </div>
        {renderAdmissionBanner()}

        <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">在营培训学员</div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1.5">
              <AnimatedNumber value={inPreService.length} suffix=" 人" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">待录学科功底测</div>
            <div className="text-3xl font-extrabold text-amber-600 mt-1.5">
              <AnimatedNumber value={missingTestTrainees.length} suffix=" 人" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">
              积分临界预警（不高于本期门槛）
            </div>
            <div className="text-3xl font-extrabold text-rose-600 mt-1.5">
              <AnimatedNumber value={borderlineTrainees.length} suffix=" 人" />
            </div>
          </StaggerItem>
          <StaggerItem className="card-surface p-5">
            <div className="text-xs font-semibold text-slate-500">终试待我打分人数</div>
            <div className="text-3xl font-extrabold text-indigo-700 mt-1.5">
              <AnimatedNumber value={pendingMyExamScore.length} suffix=" 人" />
            </div>
          </StaggerItem>
        </StaggerGrid>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card-surface p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-indigo-600" />
                在营学员积分与功底测速览
              </h2>
              <Link href="/preservice" className="text-xs font-semibold text-indigo-600 hover:underline">
                进入全班打分表 →
              </Link>
            </div>
            {inPreService.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">当前无在营培训学员</div>
            ) : (
              <div className="space-y-2.5">
                {inPreService.map((t) => {
                  const pts = t.examEntry.points;
                  const noThreshold = t.cohort?.template?.passMode === "none";
                  const reached = noThreshold || pts >= (t.cohort?.pointsThreshold ?? pointsThreshold);
                  return (
                    <div
                      key={t.id}
                      className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3">
                        {noThreshold ? (
                          <span className="inline-flex items-center whitespace-nowrap rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800">
                            免门槛直通
                          </span>
                        ) : (
                          <ScoreRing
                            value={pts}
                            max={Math.max(55, t.cohort?.pointsThreshold ?? pointsThreshold, pts)}
                            size={44}
                            strokeWidth={4}
                            color={reached ? "#10b981" : "#f43f5e"}
                          />
                        )}
                        <div>
                          <div className="font-bold text-slate-900 text-sm">{t.name}</div>
                          <div className="text-slate-500 mt-0.5">
                            {t.project} · 功底测：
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
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-indigo-300 font-semibold"
                      >
                        职前与终试
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card-surface p-6 space-y-3">
            <h2 className="font-bold text-slate-900 text-sm flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Award className="w-4 h-4 text-indigo-600" />
                终试待我打分队列
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">
                {pendingMyExamScore.length}
              </span>
            </h2>
            {pendingMyExamScore.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                当前达线学员你均已完成终试评分
              </div>
            ) : (
              <div className="space-y-2">
                {pendingMyExamScore.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200/80 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{t.name}</div>
                      <div className="text-slate-600 mt-0.5">
                        {t.project} · 积分 {t.examEntry.points} 分
                      </div>
                    </div>
                    <Link
                      href="/final-exam"
                      className="btn-primary-glow px-3 py-1.5 rounded-lg font-semibold"
                    >
                      去打分
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 6. 人力招聘主管 / 专员：招录、Gate 3 核验与入离职台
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
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          {user.name} · {ROLES[effectiveRole]?.label || "人力工作台"}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admissions"
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-indigo-300 text-xs font-semibold flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4 text-teal-600" /> Gate 3 录用核验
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
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-indigo-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <BarChart3 className="w-4 h-4 text-indigo-600" /> 进入人才分析
            </Link>
          )}
        </div>
      </div>
      {renderAdmissionBanner()}

      <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem className="card-surface p-5">
          <div className="text-xs font-semibold text-slate-500">待办理入职</div>
          <div className="text-3xl font-extrabold text-teal-700 mt-1.5">
            <AnimatedNumber value={pendingOnboard.length} suffix=" 人" />
          </div>
        </StaggerItem>
        <StaggerItem className="card-surface p-5">
          <div className="text-xs font-semibold text-slate-500">试用期在职人数</div>
          <div className="text-3xl font-extrabold text-indigo-700 mt-1.5">
            <AnimatedNumber value={inProbation.length} suffix=" 人" />
          </div>
        </StaggerItem>
        <StaggerItem className="card-surface p-5">
          <div className="text-xs font-semibold text-slate-500">档案待补全人数</div>
          <div className="text-3xl font-extrabold text-amber-600 mt-1.5">
            <AnimatedNumber value={incompleteTeachers.length} suffix=" 人" />
          </div>
        </StaggerItem>
        <StaggerItem className="card-surface p-5">
          <div className="text-xs font-semibold text-slate-500">{shortChurnDays}天短期离职率</div>
          <div className="text-3xl font-extrabold text-rose-600 mt-1.5">
            {analyticsSummary?.overallTrueShortRate == null ? "—" : (
              <AnimatedNumber value={analyticsSummary.overallTrueShortRate} decimals={1} suffix="%" />
            )}
            <div className="text-xs font-normal text-slate-500">
              {analyticsSummary ? `已满观察期且结果可核实 ${analyticsSummary.shortChurnSample} 人` : "暂无统计"}
            </div>
          </div>
        </StaggerItem>
      </StaggerGrid>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="card-surface p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-600" />
                视图 B：招聘渠道转化漏斗
              </h2>
              <span className="text-[11px] text-slate-500">
                基于当前可见档案的前端统计，渠道缺失记为「渠道待补」
              </span>
            </div>
            {channelFunnel.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">暂无可统计的档案数据</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="py-2.5 pr-3 font-medium">招聘渠道</th>
                      <th className="py-2.5 pr-3 font-medium">建档人数</th>
                      <th className="py-2.5 pr-3 font-medium">在营/录用推进</th>
                      <th className="py-2.5 pr-3 font-medium">已入职</th>
                      <th className="py-2.5 pr-3 font-medium">当前在职/转正独立</th>
                      <th className="py-2.5 font-medium">已入职转化率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {channelFunnel.map((row) => (
                      <tr key={row.channel} className="hover:bg-slate-50/60">
                        <td className="py-2.5 pr-3 font-bold text-slate-900">{row.channel}</td>
                        <td className="py-2.5 pr-3">{row.total}</td>
                        <td className="py-2.5 pr-3">{row.advanced}</td>
                        <td className="py-2.5 pr-3">{row.onboarded}</td>
                        <td className="py-2.5 pr-3 font-semibold text-indigo-700">{row.currentActive}</td>
                        <td className="py-2.5 font-semibold text-emerald-700">
                          {row.total ? Math.round((row.onboarded / row.total) * 100) : 0}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card-surface p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-teal-600" />
                待办理入职清单
              </h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 font-bold">
                {pendingOnboard.length} 人待办
              </span>
            </div>
            {pendingOnboard.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">暂无待入职人员</div>
            ) : (
              <div className="space-y-2.5">
                {pendingOnboard.map((t) => (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200/80 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {t.name}
                        {daysSince(t) != null && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                            等待 {daysSince(t)} 天
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 mt-0.5">
                        {t.project} · {t.classRole} · 终试通过
                      </div>
                    </div>
                    <Link
                      href={`/teachers/${t.id}?tab=profile`}
                      className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white font-semibold whitespace-nowrap"
                    >
                      办理入职
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-surface p-6 space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <FileWarning className="w-4 h-4 text-amber-600" />
              档案待补全清单（缺 GPI / 功底测 / 导师等）
            </h2>
            {incompleteTeachers.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                当前所有在途新师档案关键字段均已完整
              </div>
            ) : (
              <div className="space-y-2">
                {incompleteTeachers.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <strong className="text-slate-900">{item.name}</strong>
                      <span className="text-slate-500 ml-2">{item.project} · {item.stage}</span>
                      <div className="text-amber-900 mt-0.5">缺：{item.missing.join("、")}</div>
                    </div>
                    <Link
                      href={`/teachers/${item.id}?tab=profile`}
                      className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold whitespace-nowrap"
                    >
                      去补录
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {renderSupportTicketsCard()}
          {renderRiskCard("重点关注新师（含追踪预警）")}
          <div className="card-surface p-5 space-y-2.5">
            <h2 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> 快捷入口
            </h2>
            <div className="space-y-1.5 text-xs font-semibold">
              <Link
                href="/teachers"
                className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 hover:bg-indigo-50 text-slate-700"
              >
                <span>新师档案库</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </Link>
              {can("view_analytics") && (
                <Link
                  href="/analytics"
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 hover:bg-indigo-50 text-slate-700"
                >
                  <span>人才分析与 GPI 报告对比</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
      {renderTicketModal()}
    </PageWrapper>
  );
}
