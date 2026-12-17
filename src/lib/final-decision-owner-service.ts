import { Prisma, type TrainerGateChange } from "@prisma/client";
import { canAccessTeacher, canTrainTeacherProject, type SessionUser } from "./auth";
import { normalizeRoles, parseStringListJson } from "./domain";
import { withRoleProjects } from "./role-project-store";
import { canAssignTrainer, safeStaffLabel } from "./preservice-trainer";
import { parseRolePermissions } from "./rbac";
import { permitsProject, projectSession } from "./role-projects";
import {
  checkDecisionProof, decisionEnrollment, decisionVersion, eligibleDecisionOwner, matchesGateRequest, sameGate,
  type DecisionProof, type GateGroup, type GateRequest, type GateScope, type GateStaff, type GateSummary,
} from "./final-decision-owner";

type DB = Prisma.TransactionClient;
type Actor = Pick<SessionUser, "id" | "name">;
const isPG = () => /^postgres(ql)?:/.test(process.env.DATABASE_URL ?? "");
const staff = {
  id: true, name: true, isActive: true, teacherProfileId: true, role: true, rolesJson: true,
  project: true, projectsJson: true,
} as const;
const label = (name: string) => safeStaffLabel(name) ?? "培训师（姓名待核对）";
const denied = { ok:false, status:403, error:"您不能办理这份终试初判，请核对当前项目和分工。" } as const;
const stale = { ok:false, status:409, error:"名单、初判安排或人员资格已变化，请刷新后核对。" } as const;

async function storageReady(tx: DB) {
  const tables = isPG() ? await tx.$queryRaw<unknown[]>`
    SELECT 1 WHERE to_regclass('"TrainerGatePolicy"') IS NOT NULL
    UNION ALL SELECT 1 WHERE to_regclass('"TrainerGateChange"') IS NOT NULL`
    : await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM sqlite_master WHERE type='table' AND name IN ('TrainerGatePolicy','TrainerGateChange')`;
  // 仅两表都不存在时保留旧流程；升级只完成一半或读取失败，不得悄悄放行。
  if (tables.length === 1) throw new Error("终试初判安排升级未完成");
  return tables.length === 2;
}

async function latest(tx: DB, ids: string[]) {
  if (!ids.length) return new Map<string,TrainerGateChange>();
  const changes = await tx.trainerGateChange.findMany({
    where:{enrollmentId:{in:ids}}, orderBy:{revision:"desc"}, distinct:["enrollmentId"],
  });
  return new Map(changes.map(c => [c.enrollmentId,c]));
}

function retired(previous: TrainerGateChange, actor: Actor, reason: string) {
  return {
    enrollmentId: previous.enrollmentId, revision: previous.revision + 1, teacherId: previous.teacherId,
    cohortId: previous.cohortId, project: previous.project, round: previous.round, policyRevision: previous.policyRevision,
    ownerId: null, ownerName: null, actorUserId: actor.id, actorName: actor.name, reason,
  };
}

// 在原始报名状态或项目调整的事务中调用；同一份报名再入营也需要重新安排。
export async function retireDecisionOwner(tx: DB, enrollmentId: string, actor: Actor, reason: string) {
  if (!await storageReady(tx)) return;
  const previous = (await latest(tx,[enrollmentId])).get(enrollmentId);
  if (previous?.ownerId) await tx.trainerGateChange.create({data:retired(previous, actor, reason)});
}

async function permissions(tx: DB) {
  const config = await tx.systemConfig.findUnique({where:{id:"default"},select:{rolePermissionsJson:true}});
  return parseRolePermissions(config?.rolePermissionsJson);
}

export async function reconcileDecisionAccount(tx: DB, id: string, after: GateStaff | null, actor: Actor) {
  if (!await storageReady(tx)) return;
  const ids = await tx.trainerGateChange.findMany({
    where:{ownerId:id}, select:{enrollmentId:true}, distinct:["enrollmentId"],
  });
  if (!ids.length) return;
  const history = await latest(tx,ids.map(row => row.enrollmentId));
  const matrix = await permissions(tx);
  const changes = [...history.values()].filter(c => c.ownerId === id &&
    !eligibleDecisionOwner(after ?? undefined, matrix, c.project, c.teacherId));
  if (changes.length) await tx.trainerGateChange.createMany({
    data:changes.map(c => retired(c,actor,"员工身份或负责项目已变化")),
  });
}

type Filters = { cohortId?: string; scope?: GateScope; teacherIds?: string[]; manage?: boolean };
export async function readDecisionGroups(tx: DB, user: SessionUser, filter: Filters): Promise<GateSummary | null> {
  if (!await storageReady(tx)) return {storageReady:false, canManage:false, groups:[]};
  const actor = await withRoleProjects(tx,await tx.user.findUnique({where:{id:user.id},select:staff}));
  if (!actor?.isActive) return null;
  const matrix = await permissions(tx);
  const roles = normalizeRoles(actor.rolesJson, actor.role);
  const projects = parseStringListJson(actor.projectsJson,actor.project);
  const viewer = {...user, roles, role:roles[0], projects, project:projects[0] ?? "",
    teacherProfileId:actor.teacherProfileId, name:actor.name, ...projectSession(actor,matrix)};
  const canManage = !!filter.manage && canAssignTrainer(viewer) && matrix.training_lead.includes("manage_cohorts");
  if (!canManage && !viewer.permissions.includes("decide_final_exam")) return null;
  const {scope, teacherIds} = filter;
  const candidates = await tx.teacherProfile.findMany({
    where:{stage:"职前培训中", finalDecisionStatus:"待定", pendingTransferProject:"",
      cohortId:scope?.cohortId ?? filter.cohortId ?? {not:null}, project:scope?.project,
      trainingRound:scope?.round, ...(teacherIds ? {id:{in:teacherIds}} : {})},
    select:{ id:true, name:true, project:true, trainingRound:true, cohortId:true, admissionGate:true, updatedAt:true,
      cohort:{select:{status:true}},
      enrollments:{select:{id:true,uniqueKey:true,teacherId:true,cohortId:true,round:true,status:true}},
      admissionApprovals:{where:{gate:"trainer",decision:"通过",suggestedTransferProject:{not:""}},
        select:{enrollmentId:true,round:true,suggestedTransferProject:true}},
    }, orderBy:[{project:"asc"},{trainingRound:"asc"},{name:"asc"},{id:"asc"}],
  });
  const rows = candidates.flatMap(t => {
    if (!t.cohortId || !canAccessTeacher(viewer,t) || t.id === viewer.teacherProfileId) return [];
    const allowed = permitsProject(viewer,"decide_final_exam",t.project) && canTrainTeacherProject(viewer,t);
    if (!canManage && !allowed) return [];
    return [{t,allowed,enrollmentId:decisionEnrollment(t),key:{cohortId:t.cohortId,project:t.project,round:t.trainingRound}}];
  });
  const cohortIds = [...new Set(rows.map(r => r.key.cohortId))];
  const policies = await tx.trainerGatePolicy.findMany({
    where:scope ? {cohortId:scope.cohortId, project:scope.project, round:scope.round} :
      {cohortId:filter.cohortId ?? {in:cohortIds}},
    orderBy:{revision:"desc"},distinct:["cohortId","project","round"],
  });
  const history = await latest(tx, rows.flatMap(r => r.enrollmentId ? [r.enrollmentId] : []));
  const ids = [...history.values()].flatMap(h => h.ownerId ? [h.ownerId] : []);
  const staffRows = (canManage || ids.length) ? await withRoleProjects(tx,await tx.user.findMany({
    where:{isActive:true,...(canManage ? {OR:[{role:"trainer"},{rolesJson:{contains:'"trainer"'}}]} : {id:{in:ids}})},
    select:staff,orderBy:[{name:"asc"},{id:"asc"}],
  })) : [];
  const byId = new Map(staffRows.map(s => [s.id,s]));
  const groups: GateGroup[] = [];
  function groupFor({cohortId,project,round}: GateScope) {
    const key = {cohortId,project,round};
    const existing = groups.find(g => sameGate(g,key));
    if (existing) return existing;
    const policy = policies.find(p => sameGate(p,key));
    const group: GateGroup = {...key,enabled:policy?.enabled ?? false,policyRevision:policy?.revision ?? 0,
      canEnable:true, rows:[]};
    groups.push(group);
    return group;
  }
  for (const {t,key,enrollmentId,allowed} of rows) {
    const group = groupFor(key);
    const last = enrollmentId ? history.get(enrollmentId) : undefined;
    const target = last?.ownerId ? byId.get(last.ownerId) : undefined;
    const owner = group.enabled && last && last.teacherId === t.id && sameGate(last,key) &&
      last.policyRevision === group.policyRevision && target && eligibleDecisionOwner(target,matrix,key.project,t.id) ? target : null;
    const options = canManage && enrollmentId ? staffRows.filter(s => eligibleDecisionOwner(s,matrix,key.project,t.id))
      .map(s => ({id:s.id, name:label(s.name)})) : [];
    if (!enrollmentId || t.cohort?.status !== "进行中" || !options.length) group.canEnable = false;
    group.rows.push({
      teacherId:t.id, teacherName:t.name, enrollmentId, observedAt:t.updatedAt.toISOString(),
      revision:last?.revision ?? 0, ownerId:canManage ? owner?.id ?? null : null,
      ownerName:owner ? label(owner.name) : null, options,
      decisionVersion:decisionVersion(key,group.policyRevision,enrollmentId,last?.revision ?? 0),
      canDecide:allowed && (!group.enabled || owner?.id === viewer.id),
    });
  }
  if (canManage) {
    // 不能跳过主管本人的报名却宣称覆盖整组；没有当前待办时仍可有记录地停止试点。
    for (const p of policies) if (p.enabled) groupFor(p);
    for (const g of groups) if (g.rows.length !== candidates.filter(t => t.project === g.project &&
        t.cohortId === g.cohortId && t.trainingRound === g.round).length || g.rows.length > 500 || !g.rows.length) {
      g.canEnable = false;
    }
  }
  return {canManage,storageReady:true,groups};
}

// 同一范围的试点开关、改派和提交串行；先锁账号，再锁期次，最后由原逻辑核对档案时间。
async function lockGate(tx: DB, cohortId: string, ids: string[]) {
  if (!isPG()) return;
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR SHARE`;
  await tx.$queryRaw`SELECT "id" FROM "SystemConfig" WHERE "id"='default' FOR SHARE`;
  await tx.$queryRaw`SELECT "id" FROM "Cohort" WHERE "id"=${cohortId} FOR UPDATE`;
}

export async function editGate(tx: DB, user: SessionUser, body: GateRequest) {
  const {cohortId, project, round, action, reason, items} = body;
  if (!canAssignTrainer(user)) return denied;
  await lockGate(tx,cohortId,[user.id,...items.map(i => i.ownerId)]);
  if (isPG() && items.length) {
    await tx.$queryRaw`SELECT "id" FROM "TeacherProfile" WHERE "id" IN
      (${Prisma.join(items.map(i => i.teacherId))}) ORDER BY "id" FOR SHARE`;
  }
  const view = await readDecisionGroups(tx,user,{scope:{cohortId,project,round},manage:true});
  if (view && !view.storageReady) return {ok:false,status:503,error:"请联系管理员完成本次升级，原有初判方式不变。"} as const;
  if (!view?.canManage) return denied;
  const group = view.groups[0];
  if (!group || !matchesGateRequest(group, body)) return stale;
  const actor = await tx.user.findUniqueOrThrow({where:{id:user.id},select:{name:true}});
  const event = {cohortId,project,round,actorUserId:user.id,actorName:actor.name,reason};
  const policyRevision = group.policyRevision + (action === "assign" ? 0 : 1);
  if (action !== "assign") await tx.trainerGatePolicy.create({
    data:{...event,revision:policyRevision,enabled:action === "enable"},
  });
  if (items.length) await tx.trainerGateChange.createMany({data:items.map(i => ({
    ...event, policyRevision, enrollmentId:i.enrollmentId, teacherId:i.teacherId, revision:i.revision+1,
    ownerId:i.ownerId, ownerName:group.rows.find(r => r.teacherId === i.teacherId)!.options.find(o => o.id === i.ownerId)!.name,
  }))});
  return {ok:true, changed:items.length} as const;
}

export async function verifyDecisionOwner(tx: DB, user: SessionUser, t: {id:string;cohortId:string|null},
                                          input: DecisionProof) {
  if (!t.cohortId) return stale;
  await lockGate(tx,t.cohortId,[user.id]);
  const view = await readDecisionGroups(tx,user,{cohortId:t.cohortId,teacherIds:[t.id]});
  if (view && !view.storageReady) return input.decisionVersion === undefined ? null : stale;
  const group = view?.groups[0];
  const row = group?.rows[0];
  if (!group || !row) return denied;
  const check = checkDecisionProof(group,row,input);
  return check === "ok" ? null : check === "stale" ? stale : denied;
}
