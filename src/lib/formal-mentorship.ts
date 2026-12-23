import type { Prisma } from "@prisma/client";
import { normalizeRoles, parseStringListJson } from "./domain";
import { canRecordPractice } from "./practice";
import { parseRolePermissions } from "./rbac";
import { businessDate, isCalendarDate } from "./retention";
import { permitsAccountProject } from "./role-projects";
import { withRoleProjects } from "./role-project-store";

type DB = Prisma.TransactionClient;
type FormalTeacher = {
  id: string; stage: string; project: string; mentorId: string | null;
  onboardDate: string | null; churnRecord: unknown;
};

export function formalAttendanceReason(teacher: Pick<FormalTeacher, "stage" | "onboardDate" | "churnRecord">,
                                       day: string, today = businessDate()) {
  if (!canRecordPractice(teacher.stage, teacher.onboardDate, today) || teacher.churnRecord) {
    return teacher.stage === "待入职" || (teacher.stage === "岗前培训中" && !teacher.onboardDate)
      ? "办理入职后才能记录出勤和磨课。提前参加岗前培训，请在训练营记录实际参训。"
      : "当前不在已入职的带教阶段，暂不能记录出勤或磨课。请联系招聘人员核对入职信息。";
  }
  if (!isCalendarDate(day) || day < teacher.onboardDate! || day > today) return "请填写实际入职日至今天之间的日期。";
  return "";
}

type MentorAccount = {
  id: string; role: string; rolesJson: string; project: string; projectsJson: string;
  roleProjectsJson?: string | null; isActive: boolean; teacherProfileId: string | null;
};
export function onlineProjects(account: MentorAccount, matrix: ReturnType<typeof parseRolePermissions>) {
  if (!account.isActive || !normalizeRoles(account.rolesJson, account.role).includes("mentor")) return [];
  return parseStringListJson(account.projectsJson, account.project).filter(project =>
    !!project.trim() && !["全部","待分配"].includes(project) &&
    permitsAccountProject(account, matrix, "record_mentorship", project, "mentor"));
}

// 只按档案关联的在用账号和导师岗位分工核实。不要以姓名、其他岗位权限或导师档案代替。
export async function mentorDirectory(tx: DB, ids: string[]) {
  const accounts = await withRoleProjects(tx, await tx.user.findMany({
    where: { mentorProfileId: { in: ids } },
    select: { id: true, mentorProfileId: true, teacherProfileId: true, isActive: true, role: true,
      rolesJson: true, project: true, projectsJson: true, mentorProfile: { select: { status: true } } },
  }));
  const config = await tx.systemConfig.findUnique({ where: { id: "default" }, select: { rolePermissionsJson: true } });
  const matrix = parseRolePermissions(config?.rolePermissionsJson);
  return new Map(accounts.map(account => [account.mentorProfileId!, {
    userId: account.id, ownTeacherId: account.teacherProfileId,
    projects: account.mentorProfile && !["暂停带教", "暂休", "停用"].includes(account.mentorProfile.status)
      ? onlineProjects(account, matrix) : [],
  }]));
}

export function mentorRecipient(directory: Awaited<ReturnType<typeof mentorDirectory>> | null,
  teacher: Pick<FormalTeacher, "id" | "project" | "mentorId">) {
  const row = teacher.mentorId && directory?.get(teacher.mentorId);
  return row && row.ownTeacherId !== teacher.id && row.projects.includes(teacher.project) ? row.userId : null;
}

export async function onlineMentor(tx: DB, teacher: Pick<FormalTeacher, "id" | "project" | "mentorId">) {
  return teacher.mentorId ? mentorRecipient(await mentorDirectory(tx, [teacher.mentorId]), teacher) : null;
}

export async function selfCheckinState(tx: DB, teacher: FormalTeacher) {
  const today = businessDate();
  const reason = formalAttendanceReason(teacher, today, today);
  const mentor = await onlineMentor(tx, teacher);
  let mentorStatus: "待安排" | "身份待关联" | "待签收" | "已签收" = !teacher.mentorId ? "待安排" : "身份待关联";
  if (mentor && teacher.mentorId) {
    const assignment = await tx.mentorAssignmentLog.findFirst({ where: { teacherId: teacher.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } });
    const receipt = await tx.handoffReceipt.findFirst({ where: { teacherId: teacher.id,
      mentorId: teacher.mentorId, assignmentId: assignment?.id ?? "", actorId: mentor }, select: { id: true } });
    mentorStatus = receipt ? "已签收" : "待签收";
  }
  return { canCheckin: !reason, reason, mentorStatus, canContact: !!mentor && !reason };
}

export class FormalConflict extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

// 与入职、离职、改派和放弃入职串行，先锁档再检查，不改变档案更新时间。
export async function formalTarget(tx: DB, teacherId: string, day: string, actor: {id: string; self: boolean}) {
  await tx.$executeRaw`UPDATE "TeacherProfile" SET "stage" = "stage" WHERE "id" = ${teacherId}`;
  const teacher = await tx.teacherProfile.findUnique({ where: { id: teacherId },
    select: { id: true, project: true, stage: true, classRole: true, mentorId: true,
      onboardDate: true, churnRecord: { select: { id: true } } } });
  if (!teacher) throw new FormalConflict("未找到当前档案，请刷新核对。");
  if (actor.self) {
    const account = await tx.user.findFirst({ where: { id: actor.id, isActive: true, teacherProfileId: teacher.id },
      select: { role: true, rolesJson: true } });
    if (!account || !normalizeRoles(account.rolesJson, account.role).includes("new_teacher"))
      throw new FormalConflict("请使用本人当前的新师身份打卡。", 403);
  }
  const reason = formalAttendanceReason(teacher, day);
  if (reason) throw new FormalConflict(reason);
  const mentor = await onlineMentor(tx, teacher);
  if (!actor.self && mentor !== actor.id) throw new FormalConflict("请由当前项目已关联的带教导师操作。", 403);
  return { teacher, mentor };
}
