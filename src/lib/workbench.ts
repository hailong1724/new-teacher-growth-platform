import { complaintStatus, monthBefore } from "@/lib/quality";
import { validDeparture } from "@/lib/departure";
import type { CareerSnapshot } from "./career";
import type { CourseSnapshot } from "./development";
import { practiceHref, type PracticeQueue } from "./practice";
import { needsFirstPractice, type GrowthSummary } from "./growth";
import { CHURN_STAGES, calcTenureDays, getMentorOverdueThresholdDays, type RoleKey } from "./domain";
import { hasStarted, isCalendarDate, retentionAt, retentionDays } from "./retention";

export interface DashboardTeacher {
  id: string;
  name: string;
  project: string;
  stage: string;
  onboardDate: string | null;
  mentorId: string | null;
  mentorName: string;
  bookingBlocked?: boolean;
  growthSummary?: GrowthSummary;
  practiceQueue?: PracticeQueue;
  classRole?: string;
  development?: CourseSnapshot[];
  career?: CareerSnapshot;
  pendingTransferProject?: string | null;
  probationReview: { status: string; approvedAt?: string | null; reviewedAt?: string | null } | null;
  mentorshipLogs: Array<{
    logType: string; logDate: string; isAlert: boolean; alertStatus: string;
    assistType?: string; autoAlertReason?: string; improvements?: string;
  }>;
  teachingMetrics: Array<{
    trialConversionRate: number|null;
    teachingComplaints: number|null;
    serviceComplaints: number|null;
    period: string;
    classCount?: number | null;
    campusCount?: number | null;
    commuteCampuses?: string;
    longRenewalRate?: number | null;
    shortToLongRate?: number | null;
  }>;
  churnRecord: { leaveDate: string } | null;
  targetCampus?: string;
  channel?: string;
  age?: number;
  education?: string;
  isHighQualityEdu?: boolean;
  isExcellent?: boolean;
  finalDecisionStatus?: string;
  admissionGate?: string;
  createdAt?: string | null;
  cohortId?: string | null;
  cohort?: { id?: string; name?: string; pointsThreshold: number; template?: { passMode: string } | null } | null;
}

export function outcome(rows: DashboardTeacher[], today: string) {
  const started = rows.filter(t => hasStarted(t, today));
  const regular = started.filter(t => t.stage === "独立阶段");
  const durations = regular.flatMap(t => {
    const end = (t.probationReview?.approvedAt || t.probationReview?.reviewedAt)?.slice(0, 10);
    return isCalendarDate(end) && end <= today && t.onboardDate && end > t.onboardDate
      ? [calcTenureDays(t.onboardDate, end) - 1] : [];
  });
  const reportMonth = monthBefore(today.slice(0,7));
  const expected = started.filter(t => t.onboardDate!.slice(0,7)<=reportMonth && !t.churnRecord &&
    ["项目试用期","独立阶段"].includes(t.stage));
  const reportFor = (t:DashboardTeacher) => t.teachingMetrics.find(m => m.period===reportMonth);
  const complaints = expected.filter(t => complaintStatus(reportFor(t)).positive);
  const gaps = expected.filter(t => !complaintStatus(reportFor(t)).complete);
  return {
    started, regular, complaints, reportMonth, reportFor, expected, gaps, reports: expected.length-gaps.length,
    days: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    dated: durations.length,
    windows: retentionDays.map(n => retentionAt(started, n, today)),
  };
}

export function previousMonth(month: string) {
  if (!month) return "";
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}

export function supervisionDelay(date: string | undefined, weeks: number, early: number, late: number, today: string) {
  if (!isCalendarDate(date)) return true;
  const days = calcTenureDays(date, today) - 1;
  return days > getMentorOverdueThresholdDays(weeks, early, late);
}

type QueueOptions = {
  projects: string[];
  role: RoleKey;
  approve: boolean;
  manageMentors: boolean;
  managePractice?: boolean;
  today: string;
  early: number;
  late: number;
};

export const queueLabels = {
  all: "全部在途", departed: "离职遗留", mine: "待我处理", assist: "需协助", approval: "转正审批",
  transfer: "跨项目接收", unassigned: "未配导师", overdue: "带教待跟进",
  opportunity: "待安排试教", visit: "上岗待回访", support: "支持跟进", recheck: "到期复查",
  firstPractice: "待安排首次练习", handoff: "待交接", verify: "待验证", due: "到期目标", waiting: "待他人处理",
};
export type QueueKey = keyof typeof queueLabels;

// 首屏 6 个高频大组：把 16 个细粒度 QueueKey 收敛为大组胶囊，降低视觉拥挤度。
export const PRIMARY_QUEUE_GROUPS: Array<{
  key: string;
  label: string;
  members: QueueKey[];
}> = [
  { key: "all", label: "全部在途", members: ["all"] },
  { key: "mine", label: "待我处理", members: ["mine"] },
  { key: "support_group", label: "上岗与支持", members: ["assist", "opportunity", "visit", "support", "recheck"] },
  { key: "mentoring_group", label: "带教与目标", members: ["unassigned", "overdue", "handoff", "firstPractice", "verify", "due"] },
  { key: "approval_group", label: "审批与转入", members: ["approval", "transfer"] },
  { key: "departed", label: "离职遗留", members: ["departed"] },
];

export function matchesQueueFilter(keys: Set<QueueKey>, filter: string): boolean {
  const group = PRIMARY_QUEUE_GROUPS.find(g => g.key === filter);
  if (group) return group.members.some(member => keys.has(member));
  return keys.has(filter as QueueKey);
}

export { practiceHref };

export function buildQueue(teachers: DashboardTeacher[], options: QueueOptions) {
  const { projects, role, approve, manageMentors, today, early, late } = options;
  return teachers.flatMap(t => {
    const departed = !!t.churnRecord || CHURN_STAGES.some(stage => t.stage === stage);
    const incoming = !departed && !!t.pendingTransferProject && projects.includes(t.pendingTransferProject);
    const local = projects.includes(t.project);
    const probation = t.stage === "项目试用期";
    const active = !t.bookingBlocked && (probation || t.stage === "岗前培训中" || t.stage === "待入职");
    const logs = t.mentorshipLogs.filter(l => l.logType !== "新师自打卡");
    const alert = logs.find(l => l.isAlert && l.alertStatus === "待处理");
    if (departed && (!local || !alert)) return [];
    const status = departed ? undefined : t.probationReview?.status;
    const approval = probation && hasStarted(t,today) && (status === "待主管审批" || status === "待复核");
    const plan = local && (active || t.stage === "独立阶段") ? t.growthSummary : undefined;
    const practice = local && (active || t.stage === "独立阶段") ? t.practiceQueue ?? [] : [];
    if (!incoming && (!local || (!active && !alert && !approval && !plan?.open && !practice.length))) return [];

    const end = t.churnRecord?.leaveDate;
    const tenure = departed
      ? validDeparture(t.onboardDate,end,today) ? calcTenureDays(t.onboardDate,end) : null
      : hasStarted(t,today) ? calcTenureDays(t.onboardDate,today) : null;
    const date = logs[0]?.logDate;
    const actions: Array<{ key: QueueKey; label: string; href: string; mine: boolean }> = [];
    const link = (tab: string) => `/teachers/${t.id}?tab=${tab}`;
    if (incoming) actions.push({ key: "transfer", label: approve ? "确认接收" : "接收待确认",
      href: `/admissions?queue=transfer&candidate=${t.id}`, mine: approve });
    if (local && approval) {
      const mine = approve && (status === "待主管审批" || role === "project_manager");
      actions.push({ key: "approval", label: !mine ? (status === "待复核" ? "待经理复核" : "待主管审批")
        : status === "待复核" ? "复核转正" : "审批转正", href: link("probation"), mine });
    }
    if (local && alert) actions.push({ key: "assist", label: approve || manageMentors ? "处理协助" : "查看协助",
      href: link("mentor"), mine: approve || manageMentors });
    if (local && active && !t.mentorId) actions.push({ key: "unassigned",
      label: manageMentors ? "分配导师" : "待分配导师", href: manageMentors ? "/mentors?tab=unassigned" : link("mentor"), mine: manageMentors });
    if (local && probation && tenure != null && t.mentorId && supervisionDelay(date, Math.ceil(tenure / 7), early, late, today)) {
      actions.push({ key: "overdue", label: date ? "待导师跟进" : "待首次带教", href: link("mentor"), mine: false });
    }
    if (plan && t.mentorId && needsFirstPractice(t))
      actions.push({ key: "firstPractice", label: "待导师安排首次练习", href: link("mentor"), mine: false });
    const handoff = plan && t.mentorId && !plan.received && (active || plan.open > 0);
    if (plan && (handoff || plan.pending || plan.due)) {
      actions.push({ key: plan.pending ? "verify" : plan.due ? "due" : "handoff",
        label: plan.pending ? `待验证 ${plan.pending} 项` : plan.due ? `到期 ${plan.due} 项` : "待导师交接",
        href: link("mentor"), mine: false });
    }
    // The first due task can belong to a mentor. Keep any separate project
    // action (and its permission) scoped to the project-owned course.
    const due = practice.find(p => p.due);
    const projectTask = practice.find(p => p.owner === "项目");
    const next = due ?? projectTask ?? practice[0];
    const addSupport = (p: PracticeQueue[number], key: "support" | "recheck") => {
      const mine = p.owner === "项目" && !!options.managePractice;
      const action = p.handoffId ? p.label : mine ? p.dueDate ? "处理复查" : "安排支持" : p.dueDate ? "查看复查" : "查看支持";
      actions.push({ key, label: `${p.course} · ${action}`, href: practiceHref(t.id, p.course, p.handoffId), mine });
    };
    if (next && next !== projectTask && projectTask && options.managePractice) {
      addSupport(next, "recheck");
      addSupport(projectTask, "support");
    } else if (next) {
      addSupport(next, "support");
    }
    if (departed) {
      return [{ teacher:t, practice:[], project:t.project, tenure, date, actions:actions.filter(a=>a.key==="assist"),
        keys:new Set<QueueKey>(["departed"]), note:alert?.assistType || alert?.autoAlertReason || alert?.improvements,
        priority:2 }];
    }
    const keys = new Set<QueueKey>(["all", ...actions.map(a => a.key)]);
    // 接班求助进入协助筛选，继续走原班的回访，不能生成第二条带教协助记录。
    if (practice.some(p => p.helpRequested)) keys.add("assist");
    if (practice.some(p => p.waiting)) keys.add("opportunity");
    if (practice.some(p => p.visit)) keys.add("visit");
    if (practice.some(p => p.due)) keys.add("recheck");
    if (practice.some(p => p.owner === "导师")) keys.add("waiting");
    if (handoff) keys.add("handoff");
    if (plan?.due) keys.add("due");
    if (actions.some(a => a.mine)) keys.add("mine");
    if (actions.some(a => !a.mine)) keys.add("waiting");
    return [{ teacher: t, practice, project: incoming ? t.pendingTransferProject! : t.project, tenure, date, actions, keys,
      note: incoming ? `${t.project} 转入` : alert?.assistType || alert?.autoAlertReason || alert?.improvements || logs[0]?.improvements,
      priority: keys.has("mine") ? 0 : keys.has("waiting") ? 1 : 2 }];
  }).sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const due = (row: typeof a) => row.practice.find(p => p.due && (row.priority !== 0 ||
      (options.managePractice && p.owner === "项目")))?.dueDate || "9999-12-31";
    return due(a).localeCompare(due(b)) || Number(b.keys.has("assist")) - Number(a.keys.has("assist")) || (a.date || "").localeCompare(b.date || "");
  });
}

// 先对完整名单排序和筛选，再分页。档案返回时只恢复同一筛选条件下的页码。
export function followUpPage<T>(rows: T[], scope: string, saved: {scope: string; page: number}) {
  const size = 10;
  const totalPages = Math.max(1, Math.ceil(rows.length / size));
  const requested = scope === saved.scope && Number.isSafeInteger(saved.page) ? saved.page : 1;
  const page = Math.min(totalPages, Math.max(1, requested));
  const offset = (page - 1) * size;
  return { page, totalPages, offset, items: rows.slice(offset, offset + size) };
}
