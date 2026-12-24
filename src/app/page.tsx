"use client";
import { RecordQuality } from "@/components/RecordQuality";
import { BentoCard, EmptyState, InfoTip, SegmentedTabs, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";
import { CompactStatStrip } from "@/components/ui/CompactStatStrip";
import { FilterToolbar, PageHeaderBar, TablePaginationFooter } from "@/components/ui/StandardListPage";

import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import type { CohortLike } from "@/lib/project-cohort";
import { displayStageLabel, displayRiskBadgeLabel } from "@/lib/ui-copy";
import { useListPosition, useVisit } from "@/components/dashboard/ListVisit";
import { useBoardFilter } from "@/components/dashboard/useBoardFilter";
import { deskAccess } from "@/lib/desk-guidance";
import { ExecutiveBoard, type ProjectTargetRecord } from "@/components/dashboard/ExecutiveBoard";
import { GapEnrollmentPlanner } from "@/components/dashboard/GapEnrollmentPlanner";
import { CohortReconciliationTable } from "@/components/dashboard/CohortReconciliationTable";
import type {
  CohortReconciliationLedger,
  GapEnrollmentPlan,
  ReconciliationQualityCheck,
} from "@/lib/recruitment-planning";
import type { DashboardTeacher } from "@/lib/workbench";
import { businessDate, hasStarted } from "@/lib/retention";
import { OFFER_WITHDRAWN } from "@/lib/offer-withdrawal";
import { summarizeHiringTargets } from "@/lib/leader-metrics";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BellRing,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  MessageCircleHeart,
  Plus,
  TrendingUp,
  UserCog,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { useProjectScope } from "@/components/ProjectScopeContext";
import {
  LOSS_STAGES,
  PROJECT_LEAD_ROLES,
  ROLES,
  RoleKey,
  getDefaultHomePath,
  getTeacherRiskBadges,
  parseStringListJson,
} from "@/lib/domain";
import { PageWrapper } from "@/components/ui/MotionPrimitives";

interface TeacherItem extends DashboardTeacher {
  bookingBlocked?: boolean;
  offerReviewReason?: string;
  classRole: string;
  onboardWeeks: number;
  examEntry: { eligible: boolean; points: number };
  training?: import("@/lib/preservice-evidence").TrainingEvidence;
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
  age?: number;
  education?: string;
  isHighQualityEdu?: boolean;
  admissionGate?: string;
  finalDecisionStatus?: string;
  transferRequestedBy?: string | null;
  assessment?: { gpiRiskLevel: string; gpiStressScore: number } | null;
  preService?: { totalPoints: number; subjectTestScore: number | null } | null;
  finalExams?: Array<{ id: string; isMine: boolean; isCurrent: boolean; round: number }>;
  admissionApprovals?: Array<{ round: number; gate: string; decision: string; createdAt: string }>;
  probationReview: { status: string; weightedTotal: number; mentorRecommend: string } | null;
  matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
}

interface MentorItem {
  onlineProjects?: string[];
  status?: string;
  id: string;
  name: string;
  project: string;
  activeCount: number;
  maxCapacity: number;
  regularizedCount: number;
  overdueMentees: Array<{ id: string; name: string; lastLogDate: string }>;
  activeMentees?: Array<{
    id: string;
    name: string;
    project: string;
    stage: string;
    onboardDate?: string | null;
    mentorshipLogCount: number;
    halfYearStatus: string;
    latestConversionRate: number | null;
    latestInspectionConclusion: string | null;
    isPotentialModel: boolean;
    topFocusCapabilities: string[];
    topStrengthCapabilities: string[];
  }>;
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
  total: number | null;
  negativeCount: number | null;
  negativeRate: number | null;
  regRate: number | null;
  focusTarget: string;
  lift: number | null;
  lowSample?: boolean;
  obsoletePoints?: boolean;
}

interface IncompleteTeacher {
  id: string;
  name: string;
  stage: string;
  project: string;
  missing: string[];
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

function paginate<T>(list: T[], page: number, size: number) {
  const totalPages = Math.max(1, Math.ceil(list.length / size));
  const safePage = Math.min(Math.max(1, page), totalPages);
  return {
    rows: list.slice((safePage - 1) * size, safePage * size),
    safePage,
    totalPages,
  };
}

function ListPager({ page, totalPages, onChange, label }: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs" role="navigation" aria-label={label}>
      <button
        type="button"
        className="btn-secondary min-h-9 px-3 text-xs font-semibold"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        上一页
      </button>
      <span className="text-secondary tabular-nums">第 {page} / {totalPages} 页</span>
      <button
        type="button"
        className="btn-secondary min-h-9 px-3 text-xs font-semibold"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        下一页
      </button>
    </div>
  );
}

function ListSearch({ value, onChange, placeholder, label }: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <input
      type="search"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label={label}
      className="input-refined min-h-9 min-w-0 flex-1 px-3 py-1.5 text-xs"
    />
  );
}

function FilterButton({ active, onClick, children }: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex min-h-8 cursor-pointer items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
        active
          ? "border-(--brand-color) bg-(--brand-soft) text-brand"
          : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
      }`}
    >
      {children}
    </button>
  );
}

const PRE_SERVICE_FILTERS = [
  { value: "all", label: "全部" },
  { value: "below", label: "低于门槛" },
  { value: "missing_subject", label: "缺功底测" },
] as const;

export default function DashboardPage() {
  const router = useRouter();
  const { user, roleInfo, can, hasRole } = useAuth();
  const { selectedProject } = useProjectScope();
  const visit = useVisit();
  const [activeViewRole, setActiveViewRole] = useState<RoleKey | null>(null);
  const [hrTab, setHrTab] = useBoardFilter<"todo" | "funnel">("hrTab", ["todo", "funnel"], "todo");
  const [trainingTab, setTrainingTab] = useBoardFilter<"overview" | "recruitment" | "todo">("trainingTab", ["overview", "recruitment", "todo"], "overview");
  const [trainerTab, setTrainerTab] = useBoardFilter<"todo" | "overview">("trainerTab", ["todo", "overview"], "todo");
  const [msTab, setMsTab] = useBoardFilter<"overview" | "todo" | "team">("msTab", ["overview", "todo", "team"], "overview");
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [pointsThreshold, setPointsThreshold] = useState(50);
  const [shortChurnDays, setShortChurnDays] = useState(90);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);

  const [mentorsList, setMentorsList] = useState<MentorItem[]>([]);
  const [unassignedTeachers, setUnassignedTeachers] = useState<
    Array<{
      id: string;
      name: string;
      project: string;
      cohort?: CohortLike | null;
      cohortId?: string | null;
      classRole: string;
      stage: string;
      targetCampus?: string;
    }>
  >([]);
  const [overdueMentors, setOverdueMentors] = useState<MentorItem[]>([]);

  const [analyticsSummary, setAnalyticsSummary] = useState<{
    onboardedCount: number;
    overallTrueShortRate: number | null;
    shortChurnSample: number;
  } | null>(null);
  const [scopedAnalytics, setScopedAnalytics] = useState<{
    project: string;
    summary: {
      onboardedCount: number;
      overallTrueShortRate: number | null;
      shortChurnSample: number;
    } | null;
  } | null>(null);
  const [analyticsOverviewByProject, setAnalyticsOverviewByProject] = useState<Record<string, {
    admissions?: { confirmed?: number; withdrawn?: number; pendingOrStarted?: number };
    funnel?: Array<{ stage: string; count: number }>;
  }>>({});
  const [projects, setProjects] = useState<string[]>([]);
  const [probationReviewEnabled, setProbationReviewEnabled] = useState(false);
  const [projectTargets, setProjectTargets] = useState<ProjectTargetRecord[]>([]);
  const [canEditTargets, setCanEditTargets] = useState(false);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [targetsLoading, setTargetsLoading] = useState(true);
  const [targetsAttempt, retryTargets] = useState(0);
  const [lateDays, setLateDays] = useState(14);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [savedMetrics, setSavedMetrics] = useState<SavedMetricItem[]>([]);
  const [incompleteTeachers, setIncompleteTeachers] = useState<IncompleteTeacher[]>([]);
  const [pendingAlerts, setPendingAlerts] = useState<PendingAlertItem[]>([]);
  const [supportSummary, setSupportSummary] = useState<{ pendingCount: number; totalCount: number } | null>(null);
  const [admissionQueues, setAdmissionQueues] = useState<{
    trainer: Array<{ project: string }>;
    transfer: Array<{ project: string; pendingTransferProject?: string | null }>;
    director: Array<{ project: string }>;
    hr: Array<{ project: string }>;
    principal: Array<{ project: string }>;
    retrain: Array<{ project: string }>;
  }>({
    trainer: [],
    transfer: [],
    director: [],
    hr: [],
    principal: [],
    retrain: [],
  });
  const [loading, setLoading] = useState(true);
  const [preServiceScope, setPreServiceScope] = useState<"active" | "closed">("active");
  const [preServiceSearch, setPreServiceSearch] = useState("");
  const [preServiceFilter, setPreServiceFilter] = useState<"all" | "below" | "missing_subject">("all");
  const [preServicePage, setPreServicePage] = useState(1);
  const [pendingOnboardSearch, setPendingOnboardSearch] = useState("");
  const [pendingOnboardPage, setPendingOnboardPage] = useState(1);
  const [showAllCohortRows, setShowAllCohortRows] = useState(false);
  const [msUnassignedSearch, setMsUnassignedSearch] = useState("");
  const [msUnassignedFilter, setMsUnassignedFilter] = useState<"all" | "onboarded" | "pending">("all");
  const [msUnassignedPage, setMsUnassignedPage] = useState(1);
  const [msOverduePage, setMsOverduePage] = useState(1);
  const [msMenteeSearch, setMsMenteeSearch] = useState("");
  const [msHalfYearFilter, setMsHalfYearFilter] = useState("all");
  const [msMentorFilter, setMsMentorFilter] = useState("all");
  const [msMenteePage, setMsMenteePage] = useState(1);
  const [hrOnboardSearch, setHrOnboardSearch] = useState("");
  const [hrOnboardFilter, setHrOnboardFilter] = useState<"all" | "ready" | "review">("all");
  const [hrOnboardPage, setHrOnboardPage] = useState(1);
  const preServiceExplorerRef = React.useRef<HTMLDivElement>(null);
  useListPosition(!loading && !loadFailed);

  useEffect(() => {
    setPreServicePage(1);
    setPendingOnboardPage(1);
    setMsUnassignedPage(1);
    setMsOverduePage(1);
    setMsMenteePage(1);
    setHrOnboardPage(1);
  }, [selectedProject]);

  // 招培测算 Tab：师训角色切到该 Tab 时按当前项目空间懒加载（必须在组件顶层声明，不能放进角色分支）。
  const [recruitmentData, setRecruitmentData] = useState<{
    gapPlan: GapEnrollmentPlan;
    ledger: CohortReconciliationLedger;
    qualityChecks: ReconciliationQualityCheck[];
  } | null>(null);
  const [recruitmentLoading, setRecruitmentLoading] = useState(false);
  const [recruitmentError, setRecruitmentError] = useState<string | null>(null);
  const [recruitmentAttempt, retryRecruitment] = useState(0);
  // early return 之前推导当前视角角色，供上方懒加载判断使用（与下方 effectiveRole 同规则）。
  const guardUserRoles =
    user && user.roles && user.roles.length > 0 ? user.roles : user ? [user.role] : [];
  const guardDashboardRoles = guardUserRoles.filter(
    (r) => !["sys_admin", "new_teacher", "mentor"].includes(r)
  );
  const guardRole: RoleKey | null = guardDashboardRoles.length
    ? activeViewRole && guardDashboardRoles.includes(activeViewRole)
      ? activeViewRole
      : guardDashboardRoles[0]
    : null;
  const recruitmentRole =
    (guardRole === "training_lead" || guardRole === "training_specialist") &&
    can("view_analytics");
  useEffect(() => {
    if (!user || !recruitmentRole || trainingTab !== "recruitment") return;
    const controller = new AbortController();
    let cancelled = false;
    setRecruitmentLoading(true);
    setRecruitmentError(null);
    setRecruitmentData(null);
    const query = new URLSearchParams();
    if (selectedProject !== "全部") query.set("project", selectedProject);
    query.set("fiscalYear", businessDate().slice(0, 4));
    fetch(`/api/recruitment-ledger?${query.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            data && typeof data.error === "string" && data.error
              ? data.error
              : "招培测算数据加载失败，请稍后重试。";
          throw new Error(message);
        }
        if (!cancelled && data && data.gapPlan && data.ledger) {
          setRecruitmentData({
            gapPlan: data.gapPlan as GapEnrollmentPlan,
            ledger: data.ledger as CohortReconciliationLedger,
            qualityChecks: Array.isArray(data.qualityChecks)
              ? (data.qualityChecks as ReconciliationQualityCheck[])
              : [],
          });
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setRecruitmentError(
          error instanceof Error && error.message
            ? error.message
            : "招培测算数据加载失败，请稍后重试。"
        );
      })
      .finally(() => {
        if (!cancelled) setRecruitmentLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, trainingTab, selectedProject, recruitmentRole, recruitmentAttempt]);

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
    const savedRole = visit?.filters.role as RoleKey;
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
    const fetchMentors = dashboardRoles.some(role => ["director", "teaching_center_mgr", "mentor_supervisor"].includes(role)) &&
      (can("manage_mentors") || can("view_analytics") || can("approve_probation"));
    const fetchAnalytics = can("view_analytics");
    const fetchTickets = can("handle_support_tickets");
    const fetchAdmissions =
      can("decide_final_exam") ||
      can("approve_admission_director") ||
      can("submit_admission_hr") ||
      can("approve_admission_principal") ||
      hasRole("hr_specialist", "hr_lead", "training_lead", "training_specialist", "teaching_center_mgr", ...PROJECT_LEAD_ROLES);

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
          setProbationReviewEnabled((d?.moduleFlags ?? d?.config?.moduleFlags)?.probationReview === true);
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

    setSupportSummary(null);
    if (fetchTickets) {
      tasks.push(
        read("/api/support-tickets?summary=1")
          .then((tkData) => {
            if (!controller.signal.aborted && typeof tkData?.pendingCount === "number" && typeof tkData?.totalCount === "number") {
              setSupportSummary(tkData);
            }
          })
          .catch(() => { /* The workspace link remains useful even when a count cannot load. */ })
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
            if (aData?.admissions || Array.isArray(aData?.funnel)) {
              setAnalyticsOverviewByProject(prev => ({
                ...prev,
                "全部": {
                  admissions: aData.admissions ?? undefined,
                  funnel: Array.isArray(aData.funnel) ? aData.funnel : undefined,
                },
              }));
            }
          })
      );
    }

    if (fetchAdmissions) {
      tasks.push(
        read("/api/admissions")
          .then((ad) => {
            if (ad) {
              setAdmissionQueues({
                trainer: (ad.trainerQueue || []).filter((t: {canDecide?:boolean; project:string}) => t.canDecide &&
                  (!user.roleProjects || user.roleProjects.trainer.includes(t.project))),
                transfer: ad.transferConfirmQueue || [],
                director: ad.directorQueue || [],
                hr: ad.hrQueue || [],
                principal: ad.principalQueue || [],
                retrain: ad.retrainPool || [],
              });
            }
          })
      );
    }

    Promise.all(tasks)
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [user, can, hasRole, router, attempt, visit]);

  // 年度项目目标单独加载：失败时必须明确报错并提供重新加载，绝不静默回退为 0 目标。
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    let cancelled = false;
    setTargetsLoading(true);
    setTargetsError(null);
    fetch("/api/dashboard/targets", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (cancelled) return;
        if (!response.ok) {
          const message =
            data && typeof data.error === "string" && data.error
              ? data.error
              : "年度项目目标加载失败，请稍后重试。";
          setTargetsError(message);
          setProjectTargets([]);
          setCanEditTargets(false);
          return;
        }
        if (!data || !Array.isArray(data.targets)) {
          setTargetsError("年度项目目标返回格式异常，请重新加载。");
          setProjectTargets([]);
          setCanEditTargets(false);
          return;
        }
        setProjectTargets(data.targets);
        setCanEditTargets(data.canEditTargets === true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setTargetsError("年度项目目标加载失败，请检查网络后重新加载。");
        setProjectTargets([]);
        setCanEditTargets(false);
      })
      .finally(() => {
        if (!cancelled) setTargetsLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [user, targetsAttempt]);

  // 切换左侧全局项目空间时，同步拉取该项目的短期离职率摘要（HR 工作台第 4 张 KPI 卡）
  useEffect(() => {
    if (!user || selectedProject === "全部" || !can("view_analytics")) return;
    const controller = new AbortController();
    fetch(`/api/analytics?project=${encodeURIComponent(selectedProject)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((aData) => {
        if (controller.signal.aborted) return;
        setScopedAnalytics({
          project: selectedProject,
          summary: aData?.summary
            ? {
                onboardedCount: aData.summary.onboardedCount ?? 0,
                overallTrueShortRate: aData.summary.overallTrueShortRate ?? null,
                shortChurnSample: aData.summary.shortChurnSample,
              }
            : null,
        });
        if (aData?.admissions || Array.isArray(aData?.funnel)) {
          setAnalyticsOverviewByProject(prev => ({
            ...prev,
            [selectedProject]: {
              admissions: aData.admissions ?? undefined,
              funnel: Array.isArray(aData.funnel) ? aData.funnel : undefined,
            },
          }));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setScopedAnalytics({ project: selectedProject, summary: null });
        }
      });
    return () => controller.abort();
  }, [user, selectedProject, can]);

  if (loadFailed) {
    return <div role="alert" className="card-surface p-8 text-center text-sm">
      未能加载完整工作台，请检查连接或访问权限。
      <button className="ml-3 font-bold text-brand" onClick={() => retry(n => n + 1)}>重新加载</button>
    </div>;
  }

  if (!user || !roleInfo || loading) {
    return <div className="py-12 text-center text-sm text-muted">加载中…</div>;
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

  const desk = deskAccess(user, effectiveRole);
  const canAssist = effectiveRole !== "principal" && (desk.can("manage_mentors") || desk.can("approve_probation"));
  const activeGlobalProject = selectedProject !== "全部" ? selectedProject : null;
  const scopedByGlobal = <T extends { project?: string | null }>(list: T[]) =>
    activeGlobalProject ? list.filter((item) => item.project === activeGlobalProject) : list;

  const teachersInScope = scopedByGlobal(teachers);
  const mentorsInScope = activeGlobalProject
    ? mentorsList.filter((m) => m.project === activeGlobalProject || m.onlineProjects?.includes(activeGlobalProject))
    : mentorsList;
  const unassignedInScope = scopedByGlobal(unassignedTeachers);
  const overdueMentorsInScope = activeGlobalProject
    ? overdueMentors.filter((m) => m.project === activeGlobalProject || m.onlineProjects?.includes(activeGlobalProject))
    : overdueMentors;
  const incompleteInScope = scopedByGlobal(incompleteTeachers);
  const pendingAlertsInScope = activeGlobalProject
    ? pendingAlerts.filter((al) => al.teacher.project === activeGlobalProject)
    : pendingAlerts;
  const cohortsInScope = activeGlobalProject
    ? cohorts.filter((c) => {
        const list = parseStringListJson(c.projectsJson);
        return list.includes(activeGlobalProject) || c.name.includes(activeGlobalProject) || list.length === 0;
      })
    : cohorts;

  const admissionStats = {
    trainerCount: scopedByGlobal(admissionQueues.trainer).length,
    transferCount: activeGlobalProject
      ? admissionQueues.transfer.filter((t) => t.pendingTransferProject === activeGlobalProject).length
      : admissionQueues.transfer.length,
    directorCount: scopedByGlobal(admissionQueues.director).length,
    hrCount: scopedByGlobal(admissionQueues.hr).length,
    principalCount: scopedByGlobal(admissionQueues.principal).length,
    retrainCount: scopedByGlobal(admissionQueues.retrain).length,
  };
  const hrAnalyticsSummary =
    activeGlobalProject === null
      ? analyticsSummary
      : scopedAnalytics?.project === activeGlobalProject
        ? scopedAnalytics.summary
        : null;
  const hrAnalyticsLoading =
    activeGlobalProject !== null &&
    desk.can("view_analytics") &&
    scopedAnalytics?.project !== activeGlobalProject;

  const targetsErrorBanner = targetsError ? (
    <div
      role="alert"
      className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
    >
      <span className="flex min-w-0 items-start gap-1.5 leading-5">
        <AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0" />
        <span className="min-w-0 wrap-anywhere">
          {targetsError} 当前未显示年度项目目标（加载失败不等于目标为 0），请重新加载确认。
        </span>
      </span>
      <button
        type="button"
        onClick={() => retryTargets((value) => value + 1)}
        disabled={targetsLoading}
        className="btn-secondary min-h-9 shrink-0 px-3 text-xs font-semibold disabled:opacity-50"
      >
        {targetsLoading ? "正在重新加载…" : "重新加载"}
      </button>
    </div>
  ) : null;

  const handleTargetSaved = (target: ProjectTargetRecord) => {
    setProjectTargets((prev) => {
      const exists = prev.some(
        (item) =>
          item.project === target.project &&
          Number(item.fiscalYear ?? 0) === Number(target.fiscalYear ?? 0)
      );
      return exists
        ? prev.map((item) =>
            item.project === target.project &&
            Number(item.fiscalYear ?? 0) === Number(target.fiscalYear ?? 0)
              ? target
              : item
          )
        : [...prev, target];
    });
  };

  const onDesk = (t: {project:string}) => effectiveRole !== "trainer" || !user.roleProjects ||
    user.roleProjects.trainer.includes(t.project);
  const inPreService = teachersInScope.filter((t) => onDesk(t) && t.stage === "职前培训中");
  const pendingOnboard = teachersInScope.filter((t) => t.stage === "待入职" || (t.stage === "岗前培训中" && !t.onboardDate));
  const inProbation = teachersInScope.filter((t) => t.stage === "项目试用期");
  const pendingApproval = teachersInScope.filter(
    (t) => t.probationReview?.status === "待主管审批" || t.probationReview?.status === "待复核"
  );
  const showSensitive = desk.can("view_sensitive_gpi");
  const riskTeachers = teachersInScope.filter(onDesk).filter(
    (t) =>
      !["独立阶段", OFFER_WITHDRAWN, ...LOSS_STAGES].includes(t.stage) &&
      getTeacherRiskBadges(t, [effectiveRole], showSensitive, pointsThreshold).some(
        (b) => b.severity !== "positive"
      )
  );

  // Role-specific computed buckets
  const isBelowPointsThreshold = (t: TeacherItem) =>
    Boolean(
      t.cohort?.template?.passMode === "points" &&
      t.training?.points != null &&
      t.training.points < t.cohort.pointsThreshold
    );
  const activeCohorts = cohortsInScope.filter((c) => c.status === "进行中");
  const activeCohortIdSet = new Set(activeCohorts.map((c) => c.id));
  const inActivePreService = inPreService.filter((t) => Boolean(t.cohortId && activeCohortIdSet.has(t.cohortId)));
  const staleClosedPreService = inPreService.filter((t) => !t.cohortId || !activeCohortIdSet.has(t.cohortId));
  const lowPointsTrainees = inActivePreService.filter(isBelowPointsThreshold);
  const missingTestTrainees = inActivePreService.filter(
    (t) => t.training?.subject == null
  );
  const eligible = (t: TeacherItem) => !t.pendingTransferProject && t.examEntry.eligible;
  const pendingMyExamScore = inActivePreService.filter(
    (t) =>
      eligible(t) && t.finalDecisionStatus === "待定" &&
      !(t.finalExams || []).some((ex) => ex.isCurrent && ex.isMine)
  );
  const pendingFinalDecision = inPreService.filter(
    (t) =>
      eligible(t) &&
      (!t.finalDecisionStatus || t.finalDecisionStatus === "待定")
  );


  const availableMentorSlots = mentorsInScope
    .filter((m) => m.onlineProjects?.length && !["暂停带教", "暂休", "停用"].includes(m.status ?? ""))
    .reduce((sum, m) => sum + Math.max(0, m.maxCapacity - m.activeCount), 0);
  const mentorTotalReg = mentorsInScope.reduce((sum, m) => sum + m.regularizedCount, 0);


  const renderAdmissionBanner = () => {
    const items: Array<{ label: string; count: number; href: string; tone: string }> = [];
    if (effectiveRole === "director" && desk.can("approve_admission_director") && admissionStats.directorCount > 0) {
      items.push({ label: "待总监审批", count: admissionStats.directorCount, href: "/admissions?queue=director", tone: "bg-(--brand-soft) border-(--brand-soft-border) text-brand" });
    }
    if (effectiveRole === "principal" && desk.can("approve_admission_principal") && admissionStats.principalCount > 0) {
      items.push({ label: "待校长终审", count: admissionStats.principalCount, href: "/admissions?queue=principal", tone: "bg-(--warm-soft) border-(--warm-border) text-(--warm-text)" });
    }
    if ((desk.submit || desk.manage) && admissionStats.hrCount > 0) {
      items.push({ label: desk.submit ? "待人力核验" : "核验资料与补件", count: admissionStats.hrCount, href: "/admissions?queue=hr", tone: "bg-(--brand-soft) border-(--brand-soft-border) text-brand" });
    }
    if (effectiveRole === "trainer" && desk.can("decide_final_exam") && admissionStats.trainerCount > 0) {
      items.push({ label: "待培训师终试定岗", count: admissionStats.trainerCount, href: "/admissions?queue=trainer", tone: "bg-(--brand-soft) border-(--brand-soft-border) text-brand" });
    }
    if (
      (effectiveRole === "project_supervisor" || effectiveRole === "project_manager" || effectiveRole === "teaching_center_mgr") &&
      desk.can("approve_probation") && admissionStats.transferCount > 0
    ) {
      items.push({ label: "跨项目转岗待确认接收", count: admissionStats.transferCount, href: "/admissions?queue=transfer", tone: "bg-(--warm-soft) border-(--warm-border) text-(--warm-text)" });
    }
    if (
      (effectiveRole === "training_lead" || effectiveRole === "training_specialist") &&
      desk.can("manage_cohorts") && admissionStats.retrainCount > 0
    ) {
      items.push({ label: "二培待分班池", count: admissionStats.retrainCount, href: "/preservice?tab=enrollment", tone: "bg-(--warm-soft) border-(--warm-border) text-(--warm-text)" });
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

  const renderRoleViewSwitcher = () => {
    const showTabs = dashboardRoles.length > 1;
    const hasRoleSwitch = showTabs || mentorViewEntry;
    if (!hasRoleSwitch && !activeGlobalProject) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        {hasRoleSwitch ? (
          <div className="flex flex-wrap items-center gap-2">
            {showTabs && (
              <SegmentedTabs<RoleKey>
                size="sm"
                ariaLabel="切换工作台视角"
                value={effectiveRole}
                options={dashboardRoles.map(value => ({ value, label: ROLES[value]?.label || value }))}
                onChange={role => {
                  setActiveViewRole(role);
                  if (visit) visit.filters.role = role;
                }}
              />
            )}
            {mentorViewEntry && (
              <Link
                href="/mentor"
                className="btn-secondary text-xs font-semibold"
              >
                切换到导师带教台 →
              </Link>
            )}
          </div>
        ) : <span />}
        {activeGlobalProject && (
          <div className="inline-flex items-center gap-1.5 text-xs text-secondary">
            <span>当前项目空间：</span>
            <ProjectBadge project={activeGlobalProject} size="xs" />
          </div>
        )}
      </div>
    );
  };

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
        <EmptyState compact illustration="caught-up" title="暂无重点关注" />
      ) : (
        <div className="space-y-2.5">
          {items.slice(0, 5).map((t) => {
            const badges = getTeacherRiskBadges(t, [effectiveRole], showSensitive, pointsThreshold);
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

  const supportPendingCount = supportSummary?.pendingCount ?? 0;
  const renderSupportTicketsCard = () =>
    desk.support && (
      <BentoCard id="support-queue" className="min-w-0 scroll-mt-24 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-1.5">
            <MessageCircleHeart className="w-4 h-4 text-brand" />
            新师私密求助
          </h2>
          {supportSummary
            ? <StatusBadge tone={supportPendingCount ? "warm" : "neutral"} label={`${supportPendingCount} 条待回复`} />
            : <StatusBadge tone="neutral" label="暂未取得待回复数量" />}
        </div>
        <Link href="/support" className="text-sm font-semibold text-brand hover:underline">求助工作台 →</Link>
      </BentoCard>
    );

  const renderDynamicAlertsCard = () =>
    canAssist && pendingAlertsInScope.length > 0 && (
      <BentoCard id="alert-queue" className="min-w-0 scroll-mt-24 space-y-3 border-(--warm-border)">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-1.5">
            <BellRing className="w-4 h-4 text-(--warm-text)" />
            带教关注提醒
          </h2>
          <Link href="/mentors?tab=alerts" className="text-xs text-(--warm-text) font-bold hover:underline">
            {pendingAlertsInScope.length} 条待协同 →
          </Link>
        </div>
        <div className="space-y-2 max-h-52 overflow-y-auto">
          {pendingAlertsInScope.map((al) => (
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

  const renderIncompleteCard = (items: IncompleteTeacher[], defaultTab: string) =>
    items.length > 0 && (
      <BentoCard className="min-w-0 space-y-2.5">
        <h2 className="font-bold text-(--page-text) text-sm flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <FileWarning className="w-4 h-4 text-(--warm-text)" />
            档案待补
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

  const preServicePool = preServiceScope === "active" ? inActivePreService : staleClosedPreService;
  const preServiceKeyword = preServiceSearch.trim().toLowerCase();
  const filteredPreService = preServicePool.filter((t) => {
    const matchesQuery = !preServiceKeyword ||
      t.name.toLowerCase().includes(preServiceKeyword) ||
      (t.cohort?.name || "").toLowerCase().includes(preServiceKeyword);
    const matchesFilter = preServiceFilter === "all" ||
      (preServiceFilter === "below"
        ? isBelowPointsThreshold(t)
        : t.training?.subject == null);
    return matchesQuery && matchesFilter;
  });
  const preServicePaged = paginate(filteredPreService, preServicePage, 8);
  const showClosedPreServiceHint =
    preServiceScope === "active" && inActivePreService.length === 0 && staleClosedPreService.length > 0;
  const focusPreServiceFilter = (next: "all" | "below" | "missing_subject") => {
    setPreServiceScope("active");
    setPreServiceFilter(next);
    setPreServicePage(1);
    requestAnimationFrame(() =>
      preServiceExplorerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    );
  };

  const renderPreServiceExplorer = (options: {
    title: React.ReactNode;
    icon: React.ReactNode;
    action?: React.ReactNode;
    extra?: React.ReactNode;
    variant: "training" | "trainer";
  }) => (
    <div ref={preServiceExplorerRef} className="scroll-mt-24">
    <BentoCard className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-(--page-text) flex items-center gap-2">
          {options.icon}
          {options.title}
        </h2>
        {options.action}
      </div>

      {options.extra}

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="学员范围">
        <FilterButton
          active={preServiceScope === "active"}
          onClick={() => {
            setPreServiceScope("active");
            setPreServicePage(1);
          }}
        >
          当期在营 ({inActivePreService.length})
        </FilterButton>
        {staleClosedPreService.length > 0 && (
          <FilterButton
            active={preServiceScope === "closed"}
            onClick={() => {
              setPreServiceScope("closed");
              setPreServicePage(1);
            }}
          >
            历史待核对 ({staleClosedPreService.length})
          </FilterButton>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <ListSearch
          value={preServiceSearch}
          onChange={(value) => {
            setPreServiceSearch(value);
            setPreServicePage(1);
          }}
          placeholder="搜姓名或批次名"
          label="搜索学员姓名或批次"
        />
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按状态筛选学员">
          {PRE_SERVICE_FILTERS.map((option) => (
            <FilterButton
              key={option.value}
              active={preServiceFilter === option.value}
              onClick={() => {
                setPreServiceFilter(option.value);
                setPreServicePage(1);
              }}
            >
              {option.label}
            </FilterButton>
          ))}
        </div>
      </div>

      {preServicePaged.rows.length === 0 ? (
        showClosedPreServiceHint ? (
          <EmptyState
            compact
            illustration="garden"
            title="本期无在营学员"
            action={
              <button
                type="button"
                className="btn-secondary min-h-9 text-xs font-semibold"
                onClick={() => {
                  setPreServiceScope("closed");
                  setPreServicePage(1);
                }}
              >
                查看待核对 ({staleClosedPreService.length})
              </button>
            }
          />
        ) : (
          <EmptyState
            compact
            illustration="caught-up"
            title={preServiceSearch || preServiceFilter !== "all" ? "无匹配学员" : "暂无学员"}
          />
        )
      ) : (
        <>
          <div className="space-y-1.5">
            {preServicePaged.rows.map((t) => {
              const pts = t.training?.points;
              const noThreshold = t.cohort?.template?.passMode === "none" && t.training?.eligible === true;
              const below = isBelowPointsThreshold(t);
              return (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    below
                      ? "border-(--danger-border) bg-(--danger-soft)"
                      : "border-(--border-subtle) bg-(--surface-subtle)"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {noThreshold ? (
                      <StatusBadge tone="success" label="免积分门槛" className="shrink-0 whitespace-nowrap" />
                    ) : (
                      <span className="shrink-0 text-center text-[11px] font-semibold text-secondary tabular-nums">
                        {pts == null ? "记分待核验" : `${pts} 分`}
                        <span className="block font-normal">{t.training?.entry ?? "待核验"}</span>
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-sm text-(--page-text)">{t.name}</strong>
                        <TeacherScope teacher={t} />
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-muted">
                        功底测
                        <strong>{t.training?.subject != null ? `${t.training.subject} 分` : "待录入"}</strong>
                      </div>
                    </div>
                  </div>
                  <Link
                    href={`/teachers/${t.id}?tab=preservice`}
                    className="btn-secondary shrink-0 whitespace-nowrap text-[11px] font-semibold"
                  >
                    {options.variant === "training" ? "查看明细" : "职前与终试"}
                  </Link>
                </div>
              );
            })}
          </div>
          <ListPager
            page={preServicePaged.safePage}
            totalPages={preServicePaged.totalPages}
            onChange={setPreServicePage}
            label="学员列表分页"
          />
        </>
      )}
    </BentoCard>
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
    if (effectiveRole === "principal" && desk.can("approve_admission_principal")) {
      tasks.push({ label: "校长终审", count: admissionStats.principalCount, href: "/admissions?queue=principal" });
    }
    if (effectiveRole === "director" && desk.can("approve_admission_director")) {
      tasks.push({ label: "录用审批", count: admissionStats.directorCount, href: "/admissions?queue=director" });
    }
    const canReview = probationReviewEnabled && desk.can("approve_probation") && effectiveRole !== "principal";
    if (canReview) {
      if (pendingApproval.length) tasks.push({ label: "转正审批与复核", count: pendingApproval.length, href: "/teachers" });
      if (admissionStats.transferCount) tasks.push({ label: "跨项目接收", count: admissionStats.transferCount, href: "/admissions?queue=transfer" });
    }
    if (pendingAlertsInScope.length && canAssist) {
      tasks.push({ label: "带教协助", count: pendingAlertsInScope.length, href: "/mentors?tab=alerts" });
    }
    if (supportPendingCount > 0 && desk.support) {
      tasks.push({ label: "保密求助", count: supportPendingCount, href: "/support" });
    }
    // 管理首页不重复展示已清空的求助入口；未取得数量时仍保留原有说明。
    const showSupport = desk.support && supportSummary?.pendingCount !== 0;
    const actionQueuesNode =
      (canReview && pendingApproval.length > 0) || showSupport || (canAssist && pendingAlertsInScope.length > 0)
        ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {!desk.can("view_analytics") && renderAdmissionBanner()}
            {canReview && pendingApproval.length > 0 && (
              <BentoCard id="review-queue" className="min-w-0 scroll-mt-24 space-y-3">
                <h2 className="font-bold text-(--page-text) text-sm flex flex-wrap items-center justify-between gap-2">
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

            {showSupport && renderSupportTicketsCard()}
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
              <EmptyState compact illustration="compass" title="暂未固定指标" />
            ) : (
              <div className="space-y-2">
                {savedMetrics.map((m) => {
                  const unavailable = m.obsoletePoints || m.lowSample || m.total == null;
                  const retentionText =
                    m.regRate == null
                      ? "暂不展示比率"
                      : `${probationReviewEnabled ? "转正率" : "独立率"} ${m.regRate}%`;
                  const negativeText =
                    m.negativeRate == null
                      ? "暂不展示比率"
                      : m.lift == null
                        ? `流失率 ${m.negativeRate}%`
                        : `流失率 ${m.negativeRate}%（${m.lift}倍）`;
                  return (
                    <Link
                      key={m.id}
                      href="/analytics"
                      className="block p-3 rounded-xl bg-(--surface-subtle) border border-(--border-subtle) text-xs hover:border-(--brand-color) transition-colors"
                    >
                      <div className="font-bold text-(--page-text)">{m.name}</div>
                      <div className="text-secondary mt-1 flex items-center justify-between gap-2">
                        <span>
                          {m.obsoletePoints
                            ? "旧分组已停用，请重选条件"
                            : m.lowSample || m.total == null
                              ? "分组或对照不足 5 人"
                              : `符合 ${m.total} 人`}
                        </span>
                        <span
                          className={`font-bold ${
                            unavailable
                              ? "text-muted"
                              : m.focusTarget === "retention"
                                ? "text-(--growth-text)"
                                : "text-(--danger-text)"
                          }`}
                        >
                          {unavailable
                            ? "暂不展示比率"
                            : m.focusTarget === "retention"
                              ? retentionText
                              : negativeText}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </BentoCard>
        )}
        {effectiveRole !== "principal" && renderIncompleteCard(incompleteInScope, "profile")}
      </div>
    );
    const trackingBadge =
      riskTeachers.length + (effectiveRole === "principal" ? 0 : incompleteInScope.length);
    return (
      <PageWrapper className="space-y-5">
        {renderRoleViewSwitcher()}
        {targetsErrorBanner}
        {desk.can("view_analytics") ? (
          <ExecutiveBoard teachers={teachers} today={businessDate()} tasks={tasks}
            projects={Array.from(new Set([...projects, ...teachers.map(t => t.project)]))}
            compact={effectiveRole === "principal"}
            analyticsFunnel={activeGlobalProject === null
              ? analyticsOverviewByProject["全部"]
              : analyticsOverviewByProject[activeGlobalProject]}
            viewerId={user.id}
            projectTargets={projectTargets}
            canEditTargets={canEditTargets}
            probationReviewEnabled={probationReviewEnabled}
            onTargetSaved={handleTargetSaved}
            recordQualityNode={<RecordQuality project={selectedProject} compact />}
            actionQueuesNode={actionQueuesNode}
            trackingNode={trackingNode}
            trackingBadge={trackingBadge}
            role={effectiveRole}
            approve={desk.can("approve_probation")}
            manageMentors={desk.can("manage_mentors")}
            managePractice={desk.can("manage_practice")}
            early={mentorOverdueDays}
            late={lateDays}
            targetsError={targetsError}
            targetsLoading={targetsLoading}
            onRetryTargets={() => retryTargets((value) => value + 1)} />
        ) : renderAdmissionBanner()}
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 2. 项目经理 / 项目主管：本项目管理与转正复核台
  // ------------------------------------------------------------------
  if (effectiveRole === "project_supervisor" || effectiveRole === "project_manager") {
    const scope = userProjects;
    const scopedIncomplete = incompleteInScope.filter(t => scope.includes(t.project));
    const activeProject =
      selectedProject !== "全部" && scope.includes(selectedProject) ? selectedProject : null;
    const scopedTransferCount = admissionQueues.transfer.filter((t) =>
      activeProject
        ? t.pendingTransferProject === activeProject
        : Boolean(t.pendingTransferProject && scope.includes(t.pendingTransferProject))
    ).length;
    const scopedPendingApproval = pendingApproval.filter(t => scope.includes(t.project));
    const scopedExamCount = desk.can("judge_final_exam")
      ? pendingFinalDecision.filter(t => scope.includes(t.project)).length
      : 0;
    const scopedTasks: Array<{ label: string; count: number; href: string }> = [];
    if (desk.can("approve_probation") && scopedPendingApproval.length > 0) {
      scopedTasks.push({ label: "转正审批与复核", count: scopedPendingApproval.length, href: "/teachers" });
    }
    if (desk.can("approve_probation") && scopedTransferCount > 0) {
      scopedTasks.push({ label: "跨项目接收", count: scopedTransferCount, href: "/admissions?queue=transfer" });
    }
    if (scopedExamCount > 0) {
      scopedTasks.push({ label: "终试考核待定", count: scopedExamCount, href: "/final-exam" });
    }
    if (supportPendingCount > 0 && desk.support) {
      scopedTasks.push({ label: "保密求助", count: supportPendingCount, href: "/support" });
    }
    const projectTrackingNode = scopedIncomplete.length > 0 ? (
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
    ) : undefined;
    return (
      <PageWrapper className="space-y-5">
        {renderRoleViewSwitcher()}
        {targetsErrorBanner}
        {scopedTasks.length > 0 && (
          <nav aria-label="当前待办" className="flex flex-wrap items-center gap-1.5">
            {scopedTasks.map((task) => (
              <Link
                key={task.label}
                href={task.href}
                className="surface-subtle inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors hover:border-(--brand-color)"
              >
                {task.label} <b className="text-brand tabular-nums">{task.count}</b>
              </Link>
            ))}
          </nav>
        )}
        <ExecutiveBoard
          teachers={teachers}
          today={businessDate()}
          tasks={scopedTasks}
          projects={scope}
          title={scope.length === 1 ? `${scope[0]} · 项目看板` : "项目新师看板"}
          compact={false}
          analyticsFunnel={selectedProject !== "全部"
            ? analyticsOverviewByProject[selectedProject]
            : analyticsOverviewByProject["全部"]}
          viewerId={user.id}
          projectTargets={projectTargets}
          canEditTargets={canEditTargets}
          probationReviewEnabled={probationReviewEnabled}
          onTargetSaved={handleTargetSaved}
          recordQualityNode={<RecordQuality project={selectedProject} compact />}
          trackingNode={projectTrackingNode}
          trackingBadge={scopedIncomplete.length}
          role={effectiveRole}
          approve={desk.can("approve_probation")}
          manageMentors={desk.can("manage_mentors")}
          managePractice={desk.can("manage_practice")}
          early={mentorOverdueDays}
          late={lateDays}
          targetsError={targetsError}
          targetsLoading={targetsLoading}
          onRetryTargets={() => retryTargets((value) => value + 1)}
        />
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 3. 导师主管（mentor_supervisor）：导师调度台
  // ------------------------------------------------------------------
  if (effectiveRole === "mentor_supervisor") {
    const pendingHandoff = teachersInScope.filter(
      (t) => t.mentorId && t.growthSummary && !t.growthSummary.received
    );
    const pendingVerifyGoals = teachersInScope.filter((t) => (t.growthSummary?.pending ?? 0) > 0);
    const pendingRecheck = teachersInScope.filter(
      (t) => (t.practiceQueue ?? []).some((p) => p.owner === "导师" || p.due)
    );
    const onboardedStages = ["项目试用期", "独立阶段"];
    const msUnassignedKeyword = msUnassignedSearch.trim().toLowerCase();
    const filteredUnassigned = unassignedInScope.filter((t) => {
      const matchesQuery = !msUnassignedKeyword ||
        t.name.toLowerCase().includes(msUnassignedKeyword) ||
        t.project.toLowerCase().includes(msUnassignedKeyword) ||
        (t.targetCampus || "").toLowerCase().includes(msUnassignedKeyword) ||
        (t.cohort?.name || "").toLowerCase().includes(msUnassignedKeyword);
      const isOnboarded = onboardedStages.includes(t.stage);
      const matchesStage = msUnassignedFilter === "all" ||
        (msUnassignedFilter === "onboarded" ? isOnboarded : !isOnboarded);
      return matchesQuery && matchesStage;
    });
    const msUnassignedPaged = paginate(filteredUnassigned, msUnassignedPage, 8);
    const msOverduePaged = paginate(overdueMentorsInScope, msOverduePage, 6);
    const allActiveMentees = mentorsInScope.flatMap((m) =>
      (m.activeMentees ?? []).map((t) => ({
        ...t,
        mentorId: m.id,
        mentorName: m.name,
      }))
    );
    const mentorNames = Array.from(new Set(mentorsInScope.map((m) => m.name)));
    const msMenteeKeyword = msMenteeSearch.trim().toLowerCase();
    const filteredMentees = allActiveMentees.filter((t) => {
      const matchesQuery = !msMenteeKeyword ||
        t.name.toLowerCase().includes(msMenteeKeyword) ||
        t.project.toLowerCase().includes(msMenteeKeyword) ||
        t.mentorName.toLowerCase().includes(msMenteeKeyword) ||
        (t.topFocusCapabilities || []).some((c) => c.toLowerCase().includes(msMenteeKeyword));
      const matchesHalf = msHalfYearFilter === "all" || t.halfYearStatus === msHalfYearFilter;
      const matchesMentor = msMentorFilter === "all" || t.mentorName === msMentorFilter;
      return matchesQuery && matchesHalf && matchesMentor;
    });
    const msMenteePaged = paginate(filteredMentees, msMenteePage, 15);
    return (
      <PageWrapper className="space-y-4">
        {renderRoleViewSwitcher()}
        <PageHeaderBar
          title="导师团队工作台"
          count={allActiveMentees.length}
          actions={
            <Link
              href="/mentors?tab=unassigned"
              className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold"
            >
              待配对 <b className="tabular-nums">{unassignedInScope.length}</b>
            </Link>
          }
        />

        <CompactStatStrip
          ariaLabel="导师团队指标"
          items={[
            {
              key: "active",
              label: "在组新师",
              value: allActiveMentees.length,
              unit: "人",
              tone: "brand",
            },
            {
              key: "unassigned",
              label: "待配对",
              value: unassignedInScope.length,
              unit: "人",
              tone: unassignedInScope.length ? "warm" : "default",
              onClick: () => setMsTab("todo"),
            },
            {
              key: "overdue",
              label: "超时未更新",
              value: overdueMentorsInScope.length,
              unit: "位导师",
              tone: overdueMentorsInScope.length ? "danger" : "default",
              infoTip: `近 ${mentorOverdueDays} 天待同步带教记录`,
              onClick: () => setMsTab("todo"),
            },
            {
              key: "slots",
              label: "可承接名额",
              value: availableMentorSlots,
              unit: "位",
              tone: "success",
              onClick: () => setMsTab("team"),
            },
          ]}
        />

        <SegmentedTabs
          ariaLabel="导师团队视图"
          size="sm"
          value={msTab}
          onChange={setMsTab}
          options={[
            { value: "overview", label: "在组总览" },
            { value: "todo", label: "配对与提醒", badge: unassignedInScope.length ? unassignedInScope.length : undefined },
            { value: "team", label: "带教分布" },
          ]}
        />

        {msTab === "overview" && (
          <section className="min-w-0 overflow-hidden rounded-xl border border-(--border-subtle) bg-(--surface-card)">
            <FilterToolbar className="px-3.5 pt-3">
              <input
                type="search"
                value={msMenteeSearch}
                onChange={(e) => {
                  setMsMenteeSearch(e.target.value);
                  setMsMenteePage(1);
                }}
                placeholder="搜姓名 / 项目 / 导师"
                aria-label="搜索在组新师"
                className="input-refined h-8 min-w-0 flex-1 px-2.5 py-1 text-xs sm:max-w-xs"
              />
              <select
                aria-label="半年节点"
                value={msHalfYearFilter}
                onChange={(e) => {
                  setMsHalfYearFilter(e.target.value);
                  setMsMenteePage(1);
                }}
                className="select-refined h-8 !w-auto !px-2.5 !py-0 text-xs font-medium"
              >
                <option value="all">全部节点</option>
                <option value="待入职">待入职</option>
                <option value="半年内">半年内</option>
                <option value="已满半年">已满半年</option>
              </select>
              <select
                aria-label="导师"
                value={msMentorFilter}
                onChange={(e) => {
                  setMsMentorFilter(e.target.value);
                  setMsMenteePage(1);
                }}
                className="select-refined h-8 !w-auto !px-2.5 !py-0 text-xs font-medium"
              >
                <option value="all">全部导师</option>
                {mentorNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </FilterToolbar>
            {filteredMentees.length === 0 ? (
              <EmptyState
                compact
                illustration="caught-up"
                title={allActiveMentees.length ? "无匹配结果" : "暂无在组新师"}
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left text-xs">
                    <thead className="bg-(--surface-subtle) text-muted">
                      <tr className="border-b border-(--border-subtle)">
                        {["姓名", "项目", "导师", "半年节点", "带教次数", "课检结论", "能力关注", "体验转化", "操作"].map((label) => (
                          <th key={label} className="px-3 py-2 font-medium whitespace-nowrap">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle)">
                      {msMenteePaged.rows.map((t) => (
                        <tr key={`${t.mentorId}-${t.id}`} className="hover:bg-(--surface-hover)">
                          <td className="px-3 py-2 font-semibold whitespace-nowrap">
                            <Link href={`/teachers/${t.id}`} className="text-(--page-text) hover:text-brand">
                              {t.name}
                            </Link>
                          </td>
                          <td className="px-3 py-2">
                            <ProjectBadge project={t.project} size="xs" />
                          </td>
                          <td className="px-3 py-2 text-secondary whitespace-nowrap">{t.mentorName}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{t.halfYearStatus}</td>
                          <td className="px-3 py-2 tabular-nums">{t.mentorshipLogCount}</td>
                          <td className="px-3 py-2">
                            {t.latestInspectionConclusion ? (
                              <span className="inline-flex flex-wrap items-center gap-1">
                                <span className={t.latestInspectionConclusion === "通过" ? "font-semibold text-(--growth-text)" : "font-semibold text-(--warm-text)"}>
                                  {t.latestInspectionConclusion}
                                </span>
                                {t.isPotentialModel && (
                                  <StatusBadge tone="success" label="标杆候选" className="!px-1.5 !py-0 text-[10px]" />
                                )}
                              </span>
                            ) : "—"}
                          </td>
                          <td className="px-3 py-2 text-secondary max-w-[180px] truncate" title={t.topFocusCapabilities.join("、")}>
                            {t.topFocusCapabilities.length ? t.topFocusCapabilities.join("、") : "—"}
                          </td>
                          <td className="px-3 py-2 font-semibold text-brand tabular-nums whitespace-nowrap">
                            {t.latestConversionRate == null ? "—" : `${t.latestConversionRate}%`}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <Link
                              href={`/teachers/${t.id}?tab=mentor`}
                              className="text-xs font-semibold text-brand hover:underline"
                            >
                              查看
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <TablePaginationFooter
                  total={filteredMentees.length}
                  page={msMenteePaged.safePage}
                  pageSize={15}
                  onPageChange={setMsMenteePage}
                  unitLabel="人"
                />
              </>
            )}
          </section>
        )}

        {msTab === "todo" && (
        <>
        <Link
          href="/mentors?tab=pool"
          className="block card-surface px-4 py-3 hover:border-(--brand-color) transition-colors"
        >
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-secondary">
            <strong className="text-(--page-text)">培养执行概览</strong>
            <span>待确认交接 <b className="text-brand">{pendingHandoff.length}</b> 人</span>
            <span>待验证目标 <b className="text-brand">{pendingVerifyGoals.length}</b> 人</span>
            <span>待复查支持 <b className="text-brand">{pendingRecheck.length}</b> 人</span>
            <span className="ml-auto text-xs font-semibold text-brand">导师管理台 →</span>
          </div>
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <BentoCard className="min-w-0 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                  <UserCog className="w-4 h-4 text-brand" />
                  待配对新师
                </h2>
                <Link href="/mentors?tab=unassigned" className="text-xs font-semibold text-brand hover:underline">
                  一键分配 →
                </Link>
              </div>
              {unassignedInScope.length === 0 ? (
                <EmptyState compact illustration="caught-up" title="暂无待配对" />
              ) : (
                <>
                  <FilterToolbar>
                    <input
                      type="search"
                      value={msUnassignedSearch}
                      onChange={(e) => {
                        setMsUnassignedSearch(e.target.value);
                        setMsUnassignedPage(1);
                      }}
                      placeholder="搜姓名 / 项目 / 校区 / 批次"
                      aria-label="搜索待配对的新师"
                      className="input-refined h-8 min-w-0 flex-1 px-2.5 py-1 text-xs sm:max-w-xs"
                    />
                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按入职状态筛选待配对的新师">
                      <FilterButton active={msUnassignedFilter === "all"} onClick={() => { setMsUnassignedFilter("all"); setMsUnassignedPage(1); }}>
                        全部
                      </FilterButton>
                      <FilterButton active={msUnassignedFilter === "onboarded"} onClick={() => { setMsUnassignedFilter("onboarded"); setMsUnassignedPage(1); }}>
                        已入职
                      </FilterButton>
                      <FilterButton active={msUnassignedFilter === "pending"} onClick={() => { setMsUnassignedFilter("pending"); setMsUnassignedPage(1); }}>
                        待入职
                      </FilterButton>
                    </div>
                  </FilterToolbar>
                  {msUnassignedPaged.rows.length === 0 ? (
                    <EmptyState compact illustration="caught-up" title="无匹配结果" />
                  ) : (
                    <>
                      <div className="space-y-2">
                        {msUnassignedPaged.rows.map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-(--brand-soft-border) bg-(--brand-soft) px-3 py-2 text-xs"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <strong className="text-sm text-(--page-text)">{t.name}</strong>
                              <TeacherScope teacher={t} />
                              <span className="text-secondary">
                                {t.classRole} · {displayStageLabel(t.stage, "staff")}
                              </span>
                            </div>
                            <Link
                              href="/mentors?tab=unassigned"
                              className="btn-primary-glow shrink-0 rounded-lg px-3 py-1.5 font-semibold"
                            >
                              去分配
                            </Link>
                          </div>
                        ))}
                      </div>
                      <ListPager
                        page={msUnassignedPaged.safePage}
                        totalPages={msUnassignedPaged.totalPages}
                        onChange={setMsUnassignedPage}
                        label="待配对的新师分页"
                      />
                    </>
                  )}
                </>
              )}
            </BentoCard>

            <BentoCard className="min-w-0 space-y-3">
              <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-(--warm-text)" />
                超时未更新导师
              </h2>
              {overdueMentorsInScope.length === 0 ? (
                <EmptyState compact illustration="caught-up" title="暂无超时导师" />
              ) : (
                <>
                  <div className="space-y-2">
                    {msOverduePaged.rows.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-(--warm-border) bg-(--warm-soft) px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-(--page-text)">导师：{m.name} <ProjectBadge project={m.project} size="xs" /></div>
                          <div className="mt-0.5 text-(--warm-text)">
                            待同步记录：
                            {m.overdueMentees
                              .map((t) => `${t.name}（上次：${t.lastLogDate}）`)
                              .join("、")}
                          </div>
                        </div>
                        <Link
                          href="/mentors?tab=pool"
                          className="btn-secondary whitespace-nowrap font-semibold"
                        >
                          去跟进
                        </Link>
                      </div>
                    ))}
                  </div>
                  <ListPager
                    page={msOverduePaged.safePage}
                    totalPages={msOverduePaged.totalPages}
                    onChange={setMsOverduePage}
                    label="待同步记录的导师分页"
                  />
                </>
              )}
            </BentoCard>
          </div>

          <div className="space-y-4">
            {renderSupportTicketsCard()}
            {renderDynamicAlertsCard()}
          </div>
        </div>
        </>
        )}

        {msTab === "team" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <BentoCard className="min-w-0 space-y-3">
              <h2 className="font-bold text-(--page-text) text-sm">导师带教人数</h2>
              {!mentorsInScope.length && <EmptyState compact illustration="garden" title="暂无导师数据" />}
              <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1 text-xs">
                {mentorsInScope.map((m) => (
                  <div key={m.id} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-(--page-text)">
                        {m.name} <ProjectBadge project={m.project} size="xs" />
                      </span>
                      <span className="text-muted">
                        在带 {m.activeCount}/{m.maxCapacity} · {probationReviewEnabled ? "转正" : "独立"} {m.regularizedCount}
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
            {renderIncompleteCard(incompleteInScope, "mentor")}
          </div>
        </div>
        )}
      </PageWrapper>
    );
  }

  // ------------------------------------------------------------------
  // 4. 新师培训主管 / 师训专员：训练营运营台
  // ------------------------------------------------------------------
  if (effectiveRole === "training_lead" || effectiveRole === "training_specialist") {
    const admissionWaiting = ["待总监审批", "待人力核验", "待校长终审", "待入职"];
    const preserviceLoss = LOSS_STAGES.find((stage) => stage.startsWith("职前"));
    const cohortRows = cohortsInScope.map((c) => {
      const members = teachersInScope.filter((t) => (t.cohortId || t.cohort?.id) === c.id);
      const inCamp = members.filter((t) => t.stage === "职前培训中");
      const reached = inCamp.filter(
        (t) => t.cohort?.template?.passMode === "points" && t.training?.points!=null && t.training.points>=c.pointsThreshold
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
    const activeCohortRows = cohortRows.filter((row) => row.cohort.status === "进行中");
    const closedCohortRows = cohortRows.filter((row) => row.cohort.status !== "进行中");
    const visibleCohortRows = showAllCohortRows
      ? [...activeCohortRows, ...closedCohortRows]
      : [...activeCohortRows, ...closedCohortRows.slice(0, 6)];
    const pendingOnboardKeyword = pendingOnboardSearch.trim().toLowerCase();
    const filteredPendingOnboard = pendingOnboard.filter((t) =>
      !pendingOnboardKeyword ||
      t.name.toLowerCase().includes(pendingOnboardKeyword) ||
      t.project.toLowerCase().includes(pendingOnboardKeyword) ||
      (t.cohort?.name || "").toLowerCase().includes(pendingOnboardKeyword)
    );
    const pendingOnboardPaged = paginate(filteredPendingOnboard, pendingOnboardPage, 8);

    const cohortIdSet = new Set(cohortsInScope.map((c) => c.id));
    const totalCohorts = cohortsInScope.length;
    const totalTrainees = teachersInScope.filter((t) => {
      const cid = t.cohortId || t.cohort?.id;
      return Boolean(cid && cohortIdSet.has(cid)) || (t.stage !== "待入营" && Boolean(t.cohortId));
    }).length;
    const exitedStages = [
      "待总监审批",
      "待人力核验",
      "待校长终审",
      "待入职",
      "岗前培训中",
      "项目试用期",
      "独立阶段",
    ];
    const exitedPool = teachersInScope.filter((t) => exitedStages.includes(t.stage)).length;
    const enteredTrainingCount = teachersInScope.filter((t) => t.stage !== "待入营").length;
    const enterRate = teachersInScope.length
      ? Math.round((enteredTrainingCount / teachersInScope.length) * 100)
      : null;

    const activeCohortBadges = activeCohorts.length > 0 && (
      <div className="flex flex-wrap gap-2">
        {activeCohorts.map((c) => {
          const cohortProjects = parseStringListJson(c.projectsJson);
          return (
            <Link
              key={c.id}
              href={`/preservice?cohortId=${encodeURIComponent(c.id)}`}
              aria-label={`进入${c.name}期次`}
              className="flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-(--brand-soft-border) bg-(--brand-soft) px-3 py-2 text-xs transition-colors hover:border-(--brand-color)"
            >
              <CohortBadge name={c.name} mode={c.mode} status={c.status} size="xs" className="max-w-full whitespace-normal! wrap-anywhere" />
              {cohortProjects.length
                ? cohortProjects.map((p) => <ProjectBadge key={p} project={p} size="xs" />)
                : <span className="text-brand">{c.businessLine}</span>}
              <StatusBadge tone={c.drawLocked ? "success" : "warm"} label={c.drawLocked ? "已抽签锁定" : "待抽签"} />
            </Link>
          );
        })}
      </div>
    );
    return (
      <PageWrapper className="space-y-4">
        {renderRoleViewSwitcher()}
        <PageHeaderBar
          title="职前培训总览"
          count={totalCohorts}
          actions={
            <>
              <Link href="/preservice" className="btn-secondary inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold">
                职前管理
              </Link>
              <Link href="/final-exam" className="btn-secondary inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold">
                终试排班
              </Link>
              <Link href="/preservice?tab=inbox" className="btn-secondary inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold">
                心得与请假
              </Link>
            </>
          }
        />
        {renderAdmissionBanner()}

        <CompactStatStrip
          ariaLabel="职前培训累计指标"
          items={[
            {
              key: "cohorts",
              label: "累计批次",
              value: totalCohorts,
              unit: "期",
              tone: "brand",
            },
            {
              key: "trainees",
              label: "累计参培",
              value: totalTrainees,
              unit: "人",
              tone: "brand",
              delta: enterRate == null ? undefined : `入营率 ${enterRate}%`,
              infoTip: "已建档新师中进入职前培训的比例",
            },
            {
              key: "exited",
              label: "累计出池",
              value: exitedPool,
              unit: "人",
              tone: "success",
              infoTip: "已进入待审批、待入职、岗前或项目阶段",
            },
            {
              key: "active",
              label: "当期在营",
              value: inActivePreService.length,
              unit: "人",
              tone: "brand",
              infoTip: staleClosedPreService.length
                ? `另有已结营期次未流转 ${staleClosedPreService.length} 人`
                : undefined,
            },
            {
              key: "below",
              label: "低于门槛",
              value: lowPointsTrainees.length,
              unit: "人",
              tone: lowPointsTrainees.length ? "danger" : "default",
            },
          ]}
        />

        <SegmentedTabs
          ariaLabel="师训运营视图"
          size="sm"
          value={trainingTab}
          onChange={setTrainingTab}
          options={[
            { value: "overview", label: "期次概况" },
            { value: "recruitment", label: "招培测算" },
            { value: "todo", label: "今日待办" },
          ]}
        />

        {trainingTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <BentoCard className="min-w-0 space-y-3 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-(--page-text) text-sm flex items-center gap-2">
                <Award className="w-4 h-4 text-brand" />
                各期次训练营概况
              </h2>
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Link href="/final-exam" className="text-brand hover:underline">终试排班 →</Link>
                <Link href="/preservice" className="text-brand hover:underline">管理期次 →</Link>
              </div>
            </div>
            {cohortRows.length === 0 ? (
              <EmptyState compact illustration="garden" title="暂无培训期次" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="text-muted">
                    <tr className="border-b border-(--border-subtle)">
                      <th className="py-2.5 pr-3 font-medium">批次</th>
                      <th className="py-2.5 pr-3 font-medium">档案</th>
                      <th className="py-2.5 pr-3 font-medium">在营</th>
                      <th className="py-2.5 pr-3 font-medium">达线</th>
                      <th className="py-2.5 pr-3 font-medium">待审批</th>
                      <th className="py-2.5 font-medium">未通过</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {visibleCohortRows.map((row) => (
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
            {closedCohortRows.length > 6 && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  className="btn-secondary min-h-9 px-3 text-xs font-semibold"
                  onClick={() => setShowAllCohortRows((value) => !value)}
                >
                  {showAllCohortRows ? "收起历史期次" : `展开全部 ${cohortRows.length} 期`}
                </button>
              </div>
            )}
          </BentoCard>

          <div className="space-y-4">
            {renderRiskCard()}
            {renderIncompleteCard(incompleteInScope.filter(onDesk), "preservice")}
          </div>
        </div>
        )}

        {trainingTab === "recruitment" && (
        <div className="space-y-4">
          <GapEnrollmentPlanner
            plan={recruitmentData?.gapPlan ?? null}
            fiscalYear={Number(businessDate().slice(0, 4))}
            loading={recruitmentLoading}
            error={recruitmentError}
            onRetry={() => retryRecruitment((value) => value + 1)}
          />
          <CohortReconciliationTable
            ledger={recruitmentData?.ledger ?? null}
            qualityChecks={recruitmentData?.qualityChecks ?? []}
            loading={recruitmentLoading}
            error={recruitmentError}
            onRetry={() => retryRecruitment((value) => value + 1)}
          />
        </div>
        )}

        {trainingTab === "todo" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            {renderPreServiceExplorer({
              title: "在营学员",
              icon: <ClipboardCheck className="w-4 h-4 text-brand" />,
              action: (
                <Link href="/preservice" className="text-xs font-semibold text-brand hover:underline">
                  管理期次 →
                </Link>
              ),
              extra: activeCohortBadges,
              variant: "training",
            })}
          </div>

          <div className="space-y-4">
            <BentoCard className="min-w-0 space-y-2.5">
              <h2 className="font-bold text-(--page-text) text-sm flex flex-wrap items-center justify-between gap-2">
                <span>入职移交</span>
                <StatusBadge tone="neutral" label={`${pendingOnboard.filter(t=>t.bookingBlocked).length} 份待核实`} />
              </h2>
              <input
                type="search"
                value={pendingOnboardSearch}
                onChange={(e) => {
                  setPendingOnboardSearch(e.target.value);
                  setPendingOnboardPage(1);
                }}
                placeholder="搜姓名 / 项目 / 批次"
                aria-label="搜索待移交学员"
                className="input-refined h-8 w-full px-2.5 py-1 text-xs"
              />
              {filteredPendingOnboard.length === 0 ? (
                <EmptyState compact illustration="caught-up" title="暂无待移交" />
              ) : (
                <>
                  <div className="space-y-1.5">
                    {pendingOnboardPaged.rows.map((t) => (
                      <Link
                        key={t.id}
                        href={`/teachers/${t.id}?tab=preservice`}
                        className="block rounded-xl border border-(--brand-soft-border) bg-(--brand-soft) px-3 py-2 text-xs transition-colors hover:border-(--brand-color)"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <strong className="text-(--page-text)">{t.name}</strong>
                          <span className="text-muted">{t.classRole}</span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-secondary">
                          <TeacherScope teacher={t} />
                          <span>{t.bookingBlocked ? "录用待核实" : t.mentorName ? `已配导师 ${t.mentorName}` : "待分配导师"}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                  <ListPager
                    page={pendingOnboardPaged.safePage}
                    totalPages={pendingOnboardPaged.totalPages}
                    onChange={setPendingOnboardPage}
                    label="待移交学员分页"
                  />
                </>
              )}
              <Link href="/teachers?stage=待入职" className="inline-flex text-xs font-semibold text-brand hover:underline">
                查看全部 →
              </Link>
            </BentoCard>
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
    const mayScore = desk.can("score_preservice");
    const mayJudge = desk.can("judge_final_exam");
    const trainerItems = [
      {
        key: "active",
        label: "在营学员",
        value: inActivePreService.length,
        unit: "人",
        tone: "brand" as const,
        active: preServiceScope === "active" && preServiceFilter === "all",
        infoTip: staleClosedPreService.length
          ? `另有已结营期次未流转 ${staleClosedPreService.length} 人`
          : undefined,
        onClick: () => focusPreServiceFilter("all"),
      },
      {
        key: "missing",
        label: "功底测待核",
        value: missingTestTrainees.length,
        unit: "人",
        tone: "warm" as const,
        active: preServiceScope === "active" && preServiceFilter === "missing_subject",
        onClick: () => focusPreServiceFilter(preServiceFilter === "missing_subject" ? "all" : "missing_subject"),
      },
      {
        key: "below",
        label: "低于分数线",
        value: lowPointsTrainees.length,
        unit: "人",
        tone: "danger" as const,
        active: preServiceScope === "active" && preServiceFilter === "below",
        onClick: () => focusPreServiceFilter(preServiceFilter === "below" ? "all" : "below"),
      },
      ...(mayJudge
        ? [
            {
              key: "exam",
              label: "我未评分",
              value: pendingMyExamScore.length,
              unit: "人",
              tone: "brand" as const,
              onClick: () => router.push("/final-exam"),
            },
          ]
        : []),
    ];
    return (
      <PageWrapper className="space-y-4">
        {renderRoleViewSwitcher()}
        <PageHeaderBar
          title="培训师工作台"
          count={inActivePreService.length}
          actions={
            <>
              {mayScore && (
                <Link href="/preservice" className="btn-primary-glow inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold">
                  全班打分
                </Link>
              )}
              {(mayScore || desk.can("approve_preservice_exception")) && (
                <Link href="/preservice?view=my-reflections" className="btn-secondary inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold">
                  待点评心得
                </Link>
              )}
              {mayJudge && (
                <Link href="/final-exam" className="btn-secondary inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold">
                  终试评分
                </Link>
              )}
              {desk.can("decide_final_exam") && (
                <Link href="/admissions?queue=trainer" className="btn-secondary inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold">
                  终试定岗
                </Link>
              )}
            </>
          }
        />
        {renderAdmissionBanner()}

        <CompactStatStrip ariaLabel="培训师工作台指标" items={trainerItems} />

        <SegmentedTabs
          ariaLabel="培训师工作台视图"
          size="sm"
          value={trainerTab}
          onChange={setTrainerTab}
          options={[
            { value: "todo", label: "营期与待办" },
            { value: "overview", label: "重点关注" },
          ]}
        />

        {trainerTab === "todo" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="min-w-0 lg:col-span-2">
            {renderPreServiceExplorer({
              title: "在营学员",
              icon: <ClipboardCheck className="w-4 h-4 text-brand" />,
              action: mayScore ? (
                <Link href="/preservice" className="text-xs font-semibold text-brand hover:underline">
                  全班打分 →
                </Link>
              ) : undefined,
              variant: "trainer",
            })}
          </div>

          {mayJudge && <BentoCard className="min-w-0 space-y-3">
            <h2 className="font-bold text-(--page-text) text-sm flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Award className="w-4 h-4 text-brand" />
                我未评分
              </span>
              <StatusBadge tone="brand" label={`${pendingMyExamScore.length}`} />
            </h2>
            {pendingMyExamScore.length === 0 ? (
              <EmptyState compact illustration="caught-up" title="暂无待评分" />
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
                      去评分
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>}
        </div>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderRiskCard()}
          {renderIncompleteCard(incompleteInScope.filter(onDesk), "preservice")}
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
    for (const t of teachersInScope) {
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
    if (t.offerReviewReason !== "") return null;
    const lastApproved = [...(t.admissionApprovals || [])].reverse()
      .find(a => a.round === t.trainingRound && a.gate === "principal" && a.decision === "通过");
    if (!lastApproved?.createdAt) return null;
    const ref = businessDate(new Date(lastApproved.createdAt));
    const days = Math.round((Date.parse(todayStr) - Date.parse(ref)) / 86400000);
    return Number.isFinite(days) && days >= 0 ? days : null;
  };
  const hrOnboardKeyword = hrOnboardSearch.trim().toLowerCase();
  const filteredOnboard = pendingOnboard.filter((t) => {
    const matchesQuery = !hrOnboardKeyword ||
      t.name.toLowerCase().includes(hrOnboardKeyword) ||
      t.project.toLowerCase().includes(hrOnboardKeyword) ||
      (t.cohort?.name || "").toLowerCase().includes(hrOnboardKeyword);
    const matchesStatus = hrOnboardFilter === "all" ||
      (hrOnboardFilter === "ready" ? t.offerReviewReason === "" : Boolean(t.offerReviewReason));
    return matchesQuery && matchesStatus;
  });
  const hrOnboardPaged = paginate(filteredOnboard, hrOnboardPage, 8);
  const hrFiscalYear = Number(todayStr.slice(0, 4));
  const hrHiringSummary = !targetsLoading && !targetsError
    ? summarizeHiringTargets(
        teachersInScope,
        projectTargets,
        hrFiscalYear,
        todayStr,
        activeGlobalProject || undefined
      )
    : null;
  const hrFunnel = [
    { label: "签培建档", value: teachersInScope.length },
    {
      label: "入培",
      value: teachersInScope.filter(
        (t) => Boolean(t.cohortId || t.cohort?.id) || t.stage !== "待入营"
      ).length,
    },
    {
      label: "出池",
      value: teachersInScope.filter((t) =>
        ["待总监审批", "待人力核验", "待校长终审", "待入职", "岗前培训中", "项目试用期", "独立阶段"].includes(t.stage)
      ).length,
    },
    { label: "实际入职", value: teachersInScope.filter((t) => hasStarted(t, todayStr)).length },
  ];
  return (
    <PageWrapper className="space-y-4">
      {renderRoleViewSwitcher()}
      <PageHeaderBar
        title="招聘与入职"
        actions={
          <>
            {(desk.manage || desk.submit) && (
              <Link
                href="/admissions?queue=hr"
                className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-brand" /> 录用核验
              </Link>
            )}
            {desk.manage && (
              <Link
                href="/teachers?action=new"
                className="btn-primary-glow inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> 新建候选人
              </Link>
            )}
            {desk.can("view_analytics") && (
              <Link
                href="/analytics"
                className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold"
              >
                <BarChart3 className="w-3.5 h-3.5 text-brand" /> 人才分析
              </Link>
            )}
          </>
        }
      />
      {targetsErrorBanner}
      {renderAdmissionBanner()}

      <CompactStatStrip
        ariaLabel="招聘与入职指标"
        items={[
          {
            key: "gap",
            label: "招聘缺口",
            value: targetsLoading ? "…" : targetsError ? "—" : hrHiringSummary ? hrHiringSummary.totalGap : "—",
            unit: "人",
            tone: hrHiringSummary && hrHiringSummary.totalGap > 0 ? "warm" : "brand",
            infoTip: targetsLoading
              ? "正在加载年度目标"
              : targetsError
                ? "年度目标暂不可用"
                : hrHiringSummary
                  ? `年度目标 ${hrHiringSummary.totalTarget} 人 · 已入职 ${hrHiringSummary.totalActualOnboarded} 人`
                  : "暂未设置年度目标",
          },
          {
            key: "onboard",
            label: "待办入职",
            value: pendingOnboard.length,
            unit: "人",
            tone: pendingOnboard.length ? "brand" : "default",
          },
          {
            key: "probation",
            label: "试用期人数",
            value: inProbation.length,
            unit: "人",
            tone: "brand",
          },
          {
            key: "churn",
            label: `${shortChurnDays}天离职率`,
            value: hrAnalyticsLoading
              ? "…"
              : hrAnalyticsSummary?.overallTrueShortRate == null
                ? "—"
                : `${hrAnalyticsSummary.overallTrueShortRate}%`,
            tone: "danger",
            infoTip: `${activeGlobalProject ? `${activeGlobalProject} · ` : ""}${
              hrAnalyticsSummary
                ? `已满观察期且结果可核实 ${hrAnalyticsSummary.shortChurnSample} 人`
                : "暂无统计"
            }`,
          },
        ]}
      />

      <SegmentedTabs
        ariaLabel="人力工作台视图"
        size="sm"
        value={hrTab}
        onChange={setHrTab}
        options={[
          { value: "todo", label: "待办与入职" },
          { value: "funnel", label: "渠道与关注" },
        ]}
      />

      {hrTab === "todo" ? (
      <div className={desk.support ? "grid grid-cols-1 lg:grid-cols-3 gap-6" : "space-y-6"}>
        <div className={desk.support ? "lg:col-span-2 space-y-6" : "space-y-6"}>
          <div className="grid gap-2 sm:grid-cols-2">
            <section
              aria-label="招聘转化漏斗"
              className="grid grid-cols-4 divide-x divide-(--border-subtle) overflow-hidden rounded-xl border border-(--border-subtle) bg-(--surface-card)"
            >
              {hrFunnel.map((step) => (
                <div key={step.label} className="min-w-0 px-2.5 py-2">
                  <div className="truncate text-[11px] font-semibold text-secondary">{step.label}</div>
                  <div className="mt-0.5 text-lg font-extrabold text-brand tabular-nums">{step.value}</div>
                </div>
              ))}
            </section>
            {!targetsError && (
              <CompactStatStrip
                className="h-full"
                ariaLabel="招聘缺口摘要"
                items={[
                  {
                    key: "target",
                    label: "年度目标",
                    value: targetsLoading ? "…" : hrHiringSummary ? hrHiringSummary.totalTarget : "—",
                    unit: "人",
                    tone: "default",
                  },
                  {
                    key: "actual",
                    label: "已入职",
                    value: targetsLoading ? "…" : hrHiringSummary ? hrHiringSummary.totalActualOnboarded : "—",
                    unit: "人",
                    tone: "brand",
                  },
                  {
                    key: "gap",
                    label: "待补缺口",
                    value: targetsLoading ? "…" : hrHiringSummary ? hrHiringSummary.totalGap : "—",
                    unit: "人",
                    tone: hrHiringSummary && hrHiringSummary.totalGap > 0 ? "warm" : "success",
                  },
                ]}
              />
            )}
          </div>
          <BentoCard className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-(--page-text) flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-brand" />
                待办入职
              </h2>
              <StatusBadge tone="neutral" label={`${pendingOnboard.filter(t => t.offerReviewReason === "").length} 人可办 · ${pendingOnboard.filter(t => t.offerReviewReason).length} 人待核对`} />
            </div>
            {pendingOnboard.length === 0 ? (
              <EmptyState compact illustration="caught-up" title="暂无待入职" />
            ) : (
              <>
                <div className="flex flex-col gap-2">
                  <ListSearch
                    value={hrOnboardSearch}
                    onChange={(value) => {
                      setHrOnboardSearch(value);
                      setHrOnboardPage(1);
                    }}
                    placeholder="搜姓名 / 项目 / 批次"
                    label="搜索待办理入职人员"
                  />
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按状态筛选待办理入职人员">
                    <FilterButton
                      active={hrOnboardFilter === "all"}
                      onClick={() => {
                        setHrOnboardFilter("all");
                        setHrOnboardPage(1);
                      }}
                    >
                      全部
                    </FilterButton>
                    <FilterButton
                      active={hrOnboardFilter === "ready"}
                      onClick={() => {
                        setHrOnboardFilter("ready");
                        setHrOnboardPage(1);
                      }}
                    >
                      可办理
                    </FilterButton>
                    <FilterButton
                      active={hrOnboardFilter === "review"}
                      onClick={() => {
                        setHrOnboardFilter("review");
                        setHrOnboardPage(1);
                      }}
                    >
                      录用待核对
                    </FilterButton>
                  </div>
                </div>
                {hrOnboardPaged.rows.length === 0 ? (
                  <EmptyState compact illustration="caught-up" title="无匹配结果" />
                ) : (
                  <>
                    <div className="space-y-2">
                      {hrOnboardPaged.rows.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-(--brand-soft-border) bg-(--brand-soft) px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-(--page-text)">
                              {t.name}
                              {daysSince(t) != null && (
                                <StatusBadge tone="warm" label={`等待 ${daysSince(t)} 天`} className="ml-2" />
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-secondary">
                              <TeacherScope teacher={t} /> {t.classRole} · {t.offerReviewReason ? "录用待核对" : "查看录用资料"}
                            </div>
                          </div>
                          <Link
                            href={`/teachers/${t.id}?tab=profile`}
                            className="btn-primary-glow shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 font-semibold"
                          >
                            {t.offerReviewReason === "" ? "办理入职" : "查看档案"}
                          </Link>
                        </div>
                      ))}
                    </div>
                    <TablePaginationFooter
                      total={filteredOnboard.length}
                      page={hrOnboardPaged.safePage}
                      pageSize={8}
                      onPageChange={setHrOnboardPage}
                      unitLabel="人"
                    />
                  </>
                )}
              </>
            )}
          </BentoCard>
        </div>

        {desk.support && (
          <div className="space-y-4">
            {renderSupportTicketsCard()}
          </div>
        )}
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
              <InfoTip
                label="渠道统计说明"
                content="按当前可见档案汇总，未填渠道记为「渠道待补」。"
              />
            </div>
            {channelFunnel.length === 0 ? (
              <EmptyState compact illustration="garden" title="暂无渠道数据" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="text-muted">
                    <tr className="border-b border-(--border-subtle)">
                      <th className="py-2.5 pr-3 font-medium">招聘渠道</th>
                      <th className="py-2.5 pr-3 font-medium">建档人数</th>
                      <th className="py-2.5 pr-3 font-medium">在营/录用推进</th>
                      <th className="py-2.5 pr-3 font-medium">已入职</th>
                      <th className="py-2.5 pr-3 font-medium">{probationReviewEnabled ? "当前在职/转正独立" : "当前在职/独立阶段"}</th>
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
          {renderRiskCard("重点关注新师")}
          {renderIncompleteCard(incompleteInScope, "profile")}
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
              {desk.can("view_analytics") && (
                <Link
                  href="/analytics"
                  className="flex items-center justify-between p-2.5 rounded-lg bg-(--surface-subtle) hover:bg-(--brand-soft) text-secondary"
                >
                  <span>人才分析</span>
                  <ArrowRight className="w-3.5 h-3.5 text-muted" />
                </Link>
              )}
            </div>
          </BentoCard>
        </div>
      </div>
      )}
    </PageWrapper>
  );
}
