import {
  canAccessTeacher,
  getScopedProjects,
  userHasPermission,
  userHasRole,
  type SessionUser,
} from "./auth";
import { GLOBAL_SCOPE_ROLES, PROJECTS, type RoleKey } from "./domain";
import { growthAccess } from "./growth";
import { reviewFor } from "./judge-review";
import { permitsProject } from "./role-projects";
import { isSelfTeacherProfile } from "./self-teacher-profile";

type ExamMark = {
  id?: string;
  round?: number;
  cohortId?: string | null;
  judgeId?: string | null;
  judgeName?: string;
  teachingContent?: string;
  teachingForm?: string;
  teachingState?: string;
  grade?: string;
  result?: string;
  createdAt?: Date | string | number | null;
  [key: string]: unknown;
};

export type SummaryTeacher = {
  id: string;
  project: string;
  stage?: string;
  mentorId?: string | null;
  mentorName?: string;
  pendingTransferProject?: string | null;
  cohortId?: string | null;
  trainingRound?: number;
  finalDecisionStatus?: string;
  finalDecisionNote?: string;
  blindReviewLocked?: boolean;
  enrollments?: Array<{
    cohortId?: string;
    round?: number;
    status?: string;
    createdAt?: Date | string | number | null;
    updatedAt?: Date | string | number | null;
  }>;
  finalExams?: ExamMark[];
};

export type StageSummaryAccess = {
  preservicePoints: boolean;
  preserviceDecision: boolean;
  onboarding: boolean;
  mentorship: boolean;
};

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (typeof value === "number" || typeof value === "string") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date(0);
}

function reviewInput(user: SessionUser, teacher: SummaryTeacher) {
  const round = teacher.trainingRound ?? 1;
  const finalExams = (teacher.finalExams ?? []).map((exam) => ({
    ...exam,
    id: String(exam.id ?? ""),
    round: exam.round ?? round,
    cohortId: exam.cohortId ?? teacher.cohortId ?? null,
    judgeId: exam.judgeId ?? null,
    judgeName: typeof exam.judgeName === "string" && exam.judgeName ? exam.judgeName : "评委",
    teachingContent: typeof exam.teachingContent === "string" ? exam.teachingContent : "",
    teachingForm: typeof exam.teachingForm === "string" ? exam.teachingForm : "",
    teachingState: typeof exam.teachingState === "string" ? exam.teachingState : "",
    grade: typeof exam.grade === "string" ? exam.grade : "",
    result: typeof exam.result === "string" ? exam.result : "",
    createdAt: toDate(exam.createdAt),
  }));
  const enrollments = (teacher.enrollments ?? []).map((enrollment) => ({
    cohortId: enrollment.cohortId ?? teacher.cohortId ?? "",
    round: enrollment.round ?? round,
    status: enrollment.status ?? "已入营",
    createdAt: toDate(enrollment.createdAt),
    updatedAt: toDate(enrollment.updatedAt),
  }));
  return {
    ...teacher,
    id: teacher.id,
    project: teacher.project,
    cohortId: teacher.cohortId ?? null,
    trainingRound: round,
    enrollments,
    finalDecisionStatus: teacher.finalDecisionStatus ?? "待定",
    finalExams: finalExams as unknown as Parameters<typeof reviewFor>[1]["finalExams"],
  };
}

export function blindReviewLockedFor(user: SessionUser, teacher: SummaryTeacher): boolean {
  try {
    return reviewFor(user, reviewInput(user, teacher)).blindReviewLocked;
  } catch {
    return false;
  }
}

/**
 * 终试摘要授权：与 GET /api/teachers/[id] 保持同一规则。
 * 新师本人、HR 岗位与无业务终试权限的账号一律不返回终试摘要。
 */
export function canSeeTerminalSummary(
  user: SessionUser | null | undefined,
  teacher: SummaryTeacher
): boolean {
  if (!user) return false;
  if (isSelfTeacherProfile(user, teacher)) return false;
  if (teacher.blindReviewLocked === true || blindReviewLockedFor(user, teacher)) return false;
  if (!canAccessTeacher(user, { id: teacher.id, project: teacher.project })) return false;
  const scoped = getScopedProjects(user);
  return (
    userHasRole(
      user,
      "training_lead",
      "training_specialist",
      "teaching_center_mgr",
      "director",
      "principal"
    ) ||
    (userHasRole(user, "trainer", "project_manager", "project_supervisor") &&
      (scoped === null || scoped.includes(teacher.project)))
  );
}

function baseStageAccess(user: SessionUser, teacher: SummaryTeacher): boolean {
  if (!user) return false;
  if (isSelfTeacherProfile(user, teacher)) return false;
  if (!canAccessTeacher(user, teacher)) return false;
  return true;
}

/**
 * 阶段摘要授权：新师本人与普通新师全部关闭；能管理/带教该档案的员工才按阶段开放。
 * 终试结论要求同时具备终试摘要权限，且盲评锁定期间始终隐藏。
 */
export function canSeeStageSummary(
  user: SessionUser | null | undefined,
  teacher: SummaryTeacher
): StageSummaryAccess {
  const none: StageSummaryAccess = {
    preservicePoints: false,
    preserviceDecision: false,
    onboarding: false,
    mentorship: false,
  };
  if (!user) return none;
  if (isSelfTeacherProfile(user, teacher)) return none;
  if (!baseStageAccess(user, teacher)) return none;

  const blindLocked =
    teacher.blindReviewLocked === true || blindReviewLockedFor(user, teacher);
  const hasStaffAccess = growthAccess(user, {
    id: teacher.id,
    mentorId: teacher.mentorId ?? null,
    project: teacher.project,
    stage: teacher.stage ?? "",
  }).staff;
  const scopedLead =
    userHasRole(user, "project_manager", "project_supervisor", "trainer") &&
    Boolean(getScopedProjects(user)?.includes(teacher.project));
  const managementOversight = userHasRole(
    user,
    "director",
    "teaching_center_mgr",
    "principal"
  );
  const trainingStaff = userHasRole(user, "training_lead", "training_specialist");
  const mentorSupervisor = userHasRole(user, "mentor_supervisor");
  const hrStaff = userHasRole(user, "hr_lead", "hr_specialist");

  const scopedProjects = getScopedProjects(user);
  const managesTeacherProject =
    userHasPermission(user, "manage_teachers") &&
    (scopedProjects === null || scopedProjects.includes(teacher.project));
  const preservicePoints =
    trainingStaff ||
    managementOversight ||
    mentorSupervisor ||
    hrStaff ||
    scopedLead ||
    permitsProject(user, "score_preservice", teacher.project) ||
    managesTeacherProject;

  const preserviceDecision = !blindLocked && canSeeTerminalSummary(user, teacher);

  const onboarding =
    trainingStaff ||
    managementOversight ||
    mentorSupervisor ||
    hrStaff ||
    scopedLead ||
    hasStaffAccess ||
    userHasPermission(user, "manage_onboarding_camp");

  const mentorship =
    managementOversight ||
    mentorSupervisor ||
    scopedLead ||
    hasStaffAccess;

  return { preservicePoints, preserviceDecision, onboarding, mentorship };
}

/**
 * 严格计算 view_analytics 对应的授权项目集合。
 * 多角色分项目账号按岗位项目范围逐项判断，不拿档案列表的角色并集替代分析范围。
 */
export function getAllowedAnalysisProjects(
  user: SessionUser | null | undefined,
  customProjects?: readonly string[] | null
): string[] {
  if (!user || !userHasPermission(user, "view_analytics")) return [];

  const candidates = new Set<string>();
  const add = (project?: string | null) => {
    const value = String(project ?? "").trim();
    if (value && value !== "待分配" && value !== "全部") candidates.add(value);
  };
  add(user.project);
  for (const project of user.projects ?? []) add(project);
  for (const project of user.roleProjects?.trainer ?? []) add(project);
  for (const project of user.roleProjects?.mentor ?? []) add(project);

  const globallyScoped = (user.roles ?? []).some((role) =>
    (GLOBAL_SCOPE_ROLES as RoleKey[]).includes(role)
  );
  if (globallyScoped) {
    const systemProjects = customProjects == null ? PROJECTS : customProjects;
    for (const project of systemProjects) add(project);
  }

  return Array.from(candidates).filter((project) =>
    permitsProject(user, "view_analytics", project)
  );
}

/**
 * 分析某人或查看其单人生长分析：本人、越权、仅目标项目接收主管与无业务分析权限的纯管理员均应拒绝。
 */
export function canAnalyzeTeacher(
  user: SessionUser | null | undefined,
  teacher: SummaryTeacher
): boolean {
  if (!user) return false;
  if (isSelfTeacherProfile(user, teacher)) return false;
  if (!canAccessTeacher(user, teacher)) return false;

  const currentProject = String(teacher.project ?? "").trim();
  if (teacher.pendingTransferProject) {
    const analysisAllowed = getAllowedAnalysisProjects(user).includes(currentProject);
    const globalStaff = (user.roles ?? []).some((role) =>
      (GLOBAL_SCOPE_ROLES as RoleKey[]).includes(role)
    );
    const leadScoped =
      userHasRole(user, "project_manager", "project_supervisor", "trainer") &&
      Boolean(getScopedProjects(user)?.includes(currentProject));
    const mentorScoped =
      userHasRole(user, "mentor") &&
      Boolean(user.mentorProfileId) &&
      teacher.mentorId === user.mentorProfileId &&
      (!user.roleProjects || user.roleProjects.mentor.includes(currentProject));
    if (!analysisAllowed && !globalStaff && !leadScoped && !mentorScoped) return false;
  }

  if (
    userHasPermission(user, "view_analytics") &&
    getAllowedAnalysisProjects(user).includes(currentProject)
  ) {
    return true;
  }

  const access = growthAccess(user, {
    id: teacher.id,
    mentorId: teacher.mentorId ?? null,
    project: currentProject,
    stage: teacher.stage ?? "",
  });
  if (access.staff && access.active) {
    const assignedMentor =
      Boolean(user.mentorProfileId) &&
      teacher.mentorId === user.mentorProfileId &&
      userHasRole(user, "mentor") &&
      (!user.roleProjects || user.roleProjects.mentor.includes(currentProject));
    const globalSupervisor = userHasRole(
      user,
      "director",
      "teaching_center_mgr",
      "mentor_supervisor",
      "principal"
    );
    const projectSupervisor =
      userHasRole(user, "project_manager", "project_supervisor") &&
      (user.projects ?? []).includes(currentProject);
    const supervisor = globalSupervisor || projectSupervisor;
    if (assignedMentor || supervisor) return true;
  }

  return false;
}
