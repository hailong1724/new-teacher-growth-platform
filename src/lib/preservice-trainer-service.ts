import { Prisma, type PreServiceTrainerChange as Change } from "@prisma/client";
import { canAccessTeacher, type SessionUser } from "./auth";
import { normalizeRoles, parseStringListJson } from "./domain";
import { retireDecisionOwner, reconcileDecisionAccount } from "./final-decision-owner-service";
import { withRoleProjects } from "./role-project-store";
import { permitsProject, projectSession } from "./role-projects";
import { parseRolePermissions } from "./rbac";
import {
  type Assignment, type PermissionMatrix, type Selection, type StaffAccount,
  activeAssignmentScope, canAssignTrainer, canReadTrainerRoster, canReviewAsTrainer,
  currentTrainer, editDecision, eligibleTrainer, canManageRoster, safeStaffLabel,
} from "./preservice-trainer";

type DB = Prisma.TransactionClient;
type Operator = Pick<SessionUser, "id" | "name">;
const staffSelect = {
  id: true, name: true, role: true, rolesJson: true, project: true,
  projectsJson: true, isActive: true, teacherProfileId: true,
} as const;
const enrollmentSelect = {
  id: true, teacherId: true, uniqueKey: true, round: true, cohortId: true, status: true,
  cohort: { select: { name: true, status: true, opsOwnerName: true } },
  teacher: { select: { id: true, name: true, candidateCode: true, project: true, classRole: true, trainerName: true,
    stage: true, cohortId: true, trainingRound: true, pendingTransferProject: true, admissionGate: true } },
} as const;

// 和业务读写用同一事务重取资格，避免长批次继续使用过期的角色/项目。
async function credentials(tx: DB, session: SessionUser) {
  const row = await withRoleProjects(tx,await tx.user.findUnique({ where: { id: session.id }, select: staffSelect }));
  if (!row?.isActive) return null;
  const config = await tx.systemConfig.findUnique({ where: { id: "default" }, select: { rolePermissionsJson:true } });
  const matrix = parseRolePermissions(config?.rolePermissionsJson);
  const roles = normalizeRoles(row.rolesJson, row.role);
  const projects = parseStringListJson(row.projectsJson, row.project);
  const viewer: SessionUser = { ...session, name:row.name, teacherProfileId:row.teacherProfileId, roles, role:roles[0],
    projects, project:projects[0] ?? "", ...projectSession(row,matrix) };
  return { viewer, matrix, row };
}

// 升级分开发布：旧 SQLite 尚未切库时，原操作能继续，新分工入口明确不可用。
// 只接受“表确实不存在”作为旧版；权限、结构或写入异常必须回滚，禁止静默放过。
export async function trainerStorageReady(tx:DB) {
  const rows = /^postgres(ql)?:/.test(process.env.DATABASE_URL ?? "")
    ? await tx.$queryRaw<unknown[]>`SELECT 1 WHERE to_regclass('"PreServiceTrainerChange"') IS NOT NULL`
    : await tx.$queryRaw<unknown[]>`SELECT 1 FROM sqlite_master WHERE type='table' AND name='PreServiceTrainerChange'`;
  return rows.length !== 0;
}

async function latest(tx: DB, ids: string[]) {
  if (!ids.length) return new Map<string, Change>();
  // 先确定每份报名最后一个版本，不能先按培训师筛，否则会把已改派的旧人带回。
  const rows = await tx.preServiceTrainerChange.findMany({
    where: { enrollmentId: { in:ids } }, orderBy: {revision:"desc"}, distinct:["enrollmentId"],
  });
  return new Map(rows.map(r => [r.enrollmentId, r]));
}

function contactFields(scope: Assignment, last: Change | undefined, account: StaffAccount | undefined,
                       matrix: PermissionMatrix, hasLegacyLabel:boolean) {
  const trainer = currentTrainer(scope, last, account, matrix);
  return {
    cohortId:scope.cohortId, round:scope.round, trainerName:trainer?.name ?? null,
    reason:trainer ? "" : last?.trainerUserId || last?.previousTrainerUserId ? "需要师训老师重新安排" :
      !last && hasLegacyLabel ? "历史记录待核对" : "待指定",
  };
}

async function contact(tx: DB, viewer: SessionUser, matrix: PermissionMatrix, self:boolean, teacherId:string) {
  if (self && (!viewer.roles.includes("new_teacher") || !viewer.teacherProfileId)) return null;
  if (!self && (viewer.teacherProfileId === teacherId || !viewer.roles.some(r =>
    ["director","teaching_center_mgr","principal","project_manager","project_supervisor",
      "training_lead","training_specialist","trainer"].includes(r)))) return null;
  const id = self ? viewer.teacherProfileId! : teacherId;
  const t = await tx.teacherProfile.findUnique({ where:{id},
    select:{id:true,project:true,stage:true,cohortId:true,trainingRound:true} });
  if (!t || !canAccessTeacher(viewer,t)) return null;
  if (!self && !viewer.roles.some(r => ["director","principal","teaching_center_mgr","training_lead",
      "training_specialist"].includes(r)) && !viewer.projects.includes(t.project)) return null;
  if (t.stage !== "职前培训中" || !t.cohortId) return { contact:null };
  const e = await tx.preServiceEnrollment.findUnique({
    where:{uniqueKey:id + "_" + t.cohortId + "_" + t.trainingRound}, select:enrollmentSelect,
  });
  const scope = e && activeAssignmentScope(e);
  if (!scope || scope.teacherId !== id || scope.cohortId !== t.cohortId || scope.round !== t.trainingRound) {
    return { contact:{cohortId:t.cohortId,round:t.trainingRound,trainerName:null,reason:"历史记录待核对",
      ...(self ? {opsOwnerName:null} : {})} };
  }
  const last = (await latest(tx,[scope.enrollmentId])).get(scope.enrollmentId);
  const account = last?.trainerUserId ? await withRoleProjects(tx,await tx.user.findUnique({
    where:{id:last.trainerUserId},select:staffSelect,
  })) : null;
  return { contact:{ ...contactFields(scope,last,account ?? undefined,matrix,!!e.teacher.trainerName.trim()),
    ...(self ? {opsOwnerName:safeStaffLabel(e.cohort.opsOwnerName)} : {}) } };
}

// 只建立未办索引；正文由原期、原权限读取。个人分工仅放开“已结营”这一项，
// 其余身份、项目、报名、轮次、班型、改派检查不能由过期记录替代。
export async function closedTrainingWork(tx:DB, session:SessionUser) {
  const auth = await credentials(tx,session);
  if (!auth) return [];
  const {viewer,matrix,row:actor} = auth;
  const enrollments = await tx.preServiceEnrollment.findMany({
    where:{cohort:{status:"已结营"}, OR:[
      {submissions:{some:{reviewedAt:null,reviewerComment:""}}},
      {leaveRequests:{some:{status:"待审批"}}},
    ]},
    select:{...enrollmentSelect,
      submissions:{where:{reviewedAt:null,reviewerComment:""},select:{id:true,teacherId:true}},
      leaveRequests:{where:{status:"待审批"},select:{id:true,teacherId:true}},
    },
  });
  const history = canReviewAsTrainer(viewer) && await trainerStorageReady(tx)
    ? await latest(tx,enrollments.map(e => e.id)) : new Map<string, Change>();
  return enrollments.flatMap(e => {
    const {teacher:t} = e;
    if (e.teacherId === viewer.teacherProfileId || !canAccessTeacher(viewer,t) ||
        !(permitsProject(viewer,"score_preservice",t.project) || permitsProject(viewer,"approve_preservice_exception",t.project))) return [];
    const scope = activeAssignmentScope(e,true);
    const mine = !!scope && !!currentTrainer(scope,history.get(e.id),actor,matrix);
    const item = {cohortId:e.cohortId,cohortName:e.cohort.name,project:t.project,mine};
    return [
      ...e.submissions.filter(row => row.teacherId === t.id).map(row => ({...item,id:row.id,kind:"心得"})),
      ...e.leaveRequests.filter(row => row.teacherId === t.id).map(row => ({...item,id:row.id,kind:"请假"})),
    ];
  });
}

type Filters = { view:string; teacherId:string; cohortId?:string; project?:string; page:number; pageSize:number };
export async function readTrainers(tx:DB, session:SessionUser, filters:Filters) {
  const auth = await credentials(tx,session);
  if (!auth) return null;
  const {viewer,matrix,row:actor} = auth;
  const {view,teacherId,cohortId,project,page,pageSize} = filters;
  if (view === "self" || view === "profile") return contact(tx,viewer,matrix,view === "self",teacherId);

  const mine = view === "mine";
  if (mine ? !canReviewAsTrainer(viewer) : view !== "roster" || !canReadTrainerRoster(viewer)) return null;
  const canAssign = canAssignTrainer(viewer);
  const enrollments = await tx.preServiceEnrollment.findMany({
    where: { status:"已入营", cohortId, cohort:{status:"进行中"},
      teacher:{stage:"职前培训中", project, pendingTransferProject:""} },
    select:enrollmentSelect, orderBy:[{createdAt:"asc"},{id:"asc"}],
  });
  const current = enrollments.flatMap(e => {
    const scope = activeAssignmentScope(e);
    if (!scope || e.teacherId === viewer.teacherProfileId || !canAccessTeacher(viewer,e.teacher) ||
        (!canManageRoster(viewer) && !(viewer.roleProjects?.trainer ?? viewer.projects).includes(e.teacher.project))) return [];
    return [{ e, scope }];
  });
  const history = await latest(tx,current.map(({e}) => e.id));
  if (mine) {
    const owned = current.filter(({scope}) => currentTrainer(scope,history.get(scope.enrollmentId),actor,matrix));
    const assignedCount = owned.length;
    if (!assignedCount) return {assignedCount,total:0,page,pageSize,submissions:[]};
    // 无旧版 take:60。报名、原始作者成对匹配，防止错绑的旧记录进入他班。
    const where: Prisma.PreServiceSubmissionWhereInput = {
      reviewedAt:null, reviewerComment:"",
      OR:owned.map(({scope}) => ({enrollmentId:scope.enrollmentId,teacherId:scope.teacherId})),
    };
    const total = await tx.preServiceSubmission.count({where});
    const submissions = await tx.preServiceSubmission.findMany({
      where, skip:(page - 1) * pageSize, take:pageSize, orderBy:[{createdAt:"desc"},{id:"desc"}],
      include:{teacher:{select:{id:true,name:true,project:true}},
        enrollment:{select:{cohortId:true,cohort:{select:{name:true}}}}},
    });
    return {assignedCount,total,page,pageSize,submissions:submissions.map(({teacher,enrollment,...s}) =>
      ({...s,teacher:{...teacher,cohortId:enrollment?.cohortId,cohortName:enrollment?.cohort.name}}))};
  }

  const ids = [...history.values()].flatMap(c => c.trainerUserId ? [c.trainerUserId] : []);
  const staff = current.length ? await withRoleProjects(tx,await tx.user.findMany({
    where: {isActive:true,...(canAssign ? {OR:[{role:"trainer"},{rolesJson:{contains:'"trainer"'}}]} : {id:{in:ids}})},
    select:staffSelect, orderBy:[{name:"asc"},{id:"asc"}],
  })) : [];
  const byId = new Map(staff.map(s => [s.id,s]));
  return { canAssign, rows:current.map(({e,scope}) => {
    const last = history.get(e.id);
    const account = last?.trainerUserId ? byId.get(last.trainerUserId) : undefined;
    const fields = contactFields(scope,last,account,matrix,!!e.teacher.trainerName.trim());
    const options = canAssign ? staff.filter(a => eligibleTrainer(a,scope,matrix)).map(({id,name}) =>
      ({id,name:safeStaffLabel(name) ?? "培训师（请核对姓名）"})) : [];
    return { ...scope,...fields, teacherName:e.teacher.name, candidateCode:canAssign ? e.teacher.candidateCode : "",
      cohortName:e.cohort.name,revision:last?.revision ?? 0,
      trainerUserId:canAssign ? last?.trainerUserId ?? null : null,
      isMine:!!fields.trainerName && last?.trainerUserId === viewer.id, options };
  }) };
}

function version(scope:Assignment, previous:Change | undefined, actor:Operator, trainer:Operator | null,
                 reason:string, previousName?:string) {
  return {
    enrollmentId:scope.enrollmentId,teacherId:scope.teacherId,cohortId:scope.cohortId,round:scope.round,
    project:scope.project,classRole:scope.classRole,revision:(previous?.revision ?? 0) + 1,
    previousTrainerUserId:previous?.trainerUserId ?? null,
    previousTrainerName:previousName ?? previous?.trainerName ?? null,
    trainerUserId:trainer?.id ?? null,trainerName:trainer?.name ?? null,
    actorUserId:actor.id,actorName:actor.name,reason,
  };
}

// 由原业务在同一事务内、已锁定档案之后调用；版本变化也使旧的“尚未指定”窗口失效。
// 调期、退营后可能复用原报名 ID；不能只靠查询时的状态判断。
type Profile = {id:string;cohortId:string|null;trainingRound:number;project:string;classRole:string;stage:string};
export async function retireTrainer(tx:DB, t:Profile, actor:Operator, reason:string, onlyAssigned = false) {
  if (!t.cohortId || !await trainerStorageReady(tx)) return;
  const e = await tx.preServiceEnrollment.findUnique({
    where:{uniqueKey:t.id + "_" + t.cohortId + "_" + t.trainingRound},
    select:{id:true,teacherId:true,cohortId:true,round:true},
  });
  if (!e || e.teacherId !== t.id || e.cohortId !== t.cohortId || e.round !== t.trainingRound) return;
  if (reason !== "本轮职前培训结束") await retireDecisionOwner(tx,e.id,actor,reason);
  const previous = (await latest(tx,[e.id])).get(e.id);
  if (onlyAssigned && !previous?.trainerUserId) return;
  const staff = previous?.trainerUserId ? await tx.user.findUnique({
    where:{id:previous.trainerUserId}, select:{name:true},
  }) : null;
  await tx.preServiceTrainerChange.create({data:version({enrollmentId:e.id, teacherId:t.id,cohortId:e.cohortId,
    round:e.round,project:t.project,classRole:t.classRole}, previous,actor,null,reason,staff?.name)});
}

export async function reconcileTrainerProfile(tx:DB, before:Profile, after:Profile, actor:Operator) {
  if (before.stage === "职前培训中" && (before.project !== after.project || before.classRole !== after.classRole ||
      before.stage !== after.stage || before.cohortId !== after.cohortId)) {
    await retireTrainer(tx,before,actor,"职前档案范围已变化");
  } else if (before.stage !== "职前培训中" && after.stage === "职前培训中") {
    await retireTrainer(tx,after,actor,"重新进入职前培训");
  }
}

// 员工退出项目、停用、删除或撤销培训师身份后，即使恢复权限也要重新安排；单纯改名不改归属。
export async function reconcileTrainerAccount(tx:DB, before:StaffAccount, after:StaffAccount | null, actor:Operator) {
  await reconcileDecisionAccount(tx,before.id,after,actor);
  if (!await trainerStorageReady(tx)) return;
  const ids = await tx.preServiceTrainerChange.findMany({
    where:{trainerUserId:before.id},select:{enrollmentId:true},distinct:["enrollmentId"],
  });
  if (!ids.length) return;
  const history = await latest(tx,ids.map(i=>i.enrollmentId));
  const config = await tx.systemConfig.findUnique({where:{id:"default"},select:{rolePermissionsJson:true}});
  const matrix = parseRolePermissions(config?.rolePermissionsJson);
  const changes = [...history.values()].filter(last => last.trainerUserId === before.id &&
    !(after && eligibleTrainer(after,last,matrix))).map(last =>
      version(last,last,actor,null,"员工身份或负责项目已变化",before.name));
  if (changes.length) await tx.preServiceTrainerChange.createMany({data:changes});
}

export const staleTrainer = "报名或培训师安排已有变化，请刷新核对后再操作。";
export async function assignTrainer(tx:DB, session:SessionUser, item:Selection, trainerUserId:string|null, reason:string) {
  const {enrollmentId} = item;
  const rejected = (message:string) => ({enrollmentId,status:"rejected",message});
  // SQLite 的写事务已串行；PG 锁住角色和档案再重读，避免停用/调期和确认交错时留下旧安排。
  // 不改账号主数据、不碰影响审批的档案 updatedAt。并行确认还由复合主键兜底。
  if (/^postgres(ql)?:/.test(process.env.DATABASE_URL ?? "")) {
    const ids = trainerUserId ? [session.id,trainerUserId] : [session.id];
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "TeacherProfile"
      WHERE "id" = (SELECT "teacherId" FROM "PreServiceEnrollment" WHERE "id"=${enrollmentId}) FOR UPDATE`;
  }
  const auth = await credentials(tx,session);
  if (!auth || !canAssignTrainer(auth.viewer)) return rejected("无权调整培训师，请刷新。");
  const {viewer,matrix} = auth;
  const e = await tx.preServiceEnrollment.findUnique({where:{id:enrollmentId}, select:enrollmentSelect});
  if (!e || !canAccessTeacher(viewer,e.teacher) || viewer.teacherProfileId === e.teacherId) return rejected(staleTrainer);
  const scope = activeAssignmentScope(e);
  if (!scope) return rejected(staleTrainer);
  const last = (await latest(tx,[e.id])).get(e.id);
  const ids = [trainerUserId,last?.trainerUserId].filter((id):id is string => !!id);
  const accounts = await withRoleProjects(tx,await tx.user.findMany({where:{id:{in:ids}},select:staffSelect}));
  const target = accounts.find(a => a.id === trainerUserId);
  const previous = accounts.find(a => a.id === last?.trainerUserId);
  const current = currentTrainer(scope,last,previous,matrix);
  const decision = editDecision(scope,last,item,viewer.id,trainerUserId,reason,current?.id ?? null);
  if (decision === "stale") return rejected(staleTrainer);
  if (decision === "reason") return rejected("请说明改派或解除的原因。");
  if (decision === "unchanged") return {enrollmentId,status:"unchanged",message:"原安排未变。"};
  if (trainerUserId && !eligibleTrainer(target,scope,matrix)) return rejected("请选择当前项目可负责的在岗培训师。");
  await tx.preServiceTrainerChange.create({data:version(scope,last,viewer,target ?? null,reason,previous?.name)});
  return {enrollmentId,status:"changed",message:trainerUserId ? "已确认培训师。" : "已解除本次安排。"};
}
