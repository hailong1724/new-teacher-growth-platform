import { courseState, type EventFields } from "./practice";
import { isCalendarDate } from "./retention";
import { permitsProject } from "./role-projects";
import type { SessionUser } from "./auth";

export const growthStages = ["待入职", "岗前培训中", "项目试用期", "独立阶段"];
export const openGoals = ["待练习", "待验证", "继续练习"];
export const goalSources = ["导师观察", "职前培训", "终试反馈", "岗前赛课"] as const;

type Profile = { id: string; mentorId: string | null; project: string; stage: string };
type Viewer = Pick<SessionUser, "roles" | "permissions" | "teacherProfileId" | "mentorProfileId" | "projects" | "roleProjects">;

export function growthAccess(user: Viewer, teacher: Profile) {
  const self = user.roles.includes("new_teacher") && user.teacherProfileId === teacher.id;
  const assigned = !!teacher.mentorId && user.roles.includes("mentor") && user.mentorProfileId === teacher.mentorId &&
    (!user.roleProjects || user.roleProjects.mentor.includes(teacher.project));
  const supervisor = user.roles.some(r => ["director", "teaching_center_mgr", "mentor_supervisor", "principal"].includes(r)) ||
    (user.roles.some(r => ["project_manager", "project_supervisor"].includes(r)) && user.projects.includes(teacher.project));
  const active = growthStages.includes(teacher.stage);
  const staff = !self && (assigned || supervisor);
  return { self, staff, active, write: staff && active && assigned && permitsProject(user, "record_mentorship", teacher.project, "mentor") };
}

export type GrowthSummary = {
  received: boolean;
  open: number;
  completed: number;
  pending: number;
  due: number;
  nextDate?: string;
};

export function needsFirstPractice(t: { stage: string; growthSummary?: GrowthSummary }) {
  const plan = t.growthSummary;
  return t.stage === "项目试用期" && !!plan?.received && !plan.open && !plan.completed;
}

type Handoff = {
  mentorId: string | null;
  assignmentLogs: { id: string }[];
  handoffReceipts: { mentorId: string; assignmentId: string }[];
};

function receivedHandoff(t: Handoff) {
  return !!t.mentorId && t.handoffReceipts.some(r =>
    r.mentorId === t.mentorId && r.assignmentId === (t.assignmentLogs[0]?.id ?? ""));
}

// 新师看板只接收确认结果，不包含内部评语、签收人或课堂原始记录。
export function growthEvidence(t: Handoff & {
  project: string; classRole: string; onboardDate: string | null; practiceEvents: EventFields[];
}, today: string) {
  const local = t.practiceEvents.filter(e => e.project === t.project && e.classRole === t.classRole);
  const taught = courseState(local).facts.some(e =>
    ["首次真实授课", "首次独立授课", "首次持续带班"].includes(e.kind) &&
    isCalendarDate(t.onboardDate) && isCalendarDate(e.occurredOn) && e.occurredOn >= t.onboardDate && e.occurredOn <= today);
  return { received: receivedHandoff(t), taught };
}

export function growthSummary(t: Handoff & {
  growthGoals: { status: string; dueDate: string }[];
}, today: string): GrowthSummary {
  const active = t.growthGoals.filter(g => openGoals.includes(g.status));
  return {
    received: receivedHandoff(t),
    open: active.length,
    completed: t.growthGoals.filter(g => g.status === "已达成").length,
    pending: active.filter(g => g.status === "待验证").length,
    due: active.filter(g => g.dueDate <= today).length,
    nextDate: active.map(g => g.dueDate).sort()[0],
  };
}
