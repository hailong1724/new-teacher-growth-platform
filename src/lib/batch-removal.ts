import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { canAccessTeacher, type SessionUser } from "./auth";
import { pendingActivation } from "./activation";
import { readCohortImpact, statusAuditPrefix } from "./cohort-lifecycle";
import { cohortHasTrace, RuleConflict } from "./preservice-rule-lock";
import { permitsProject } from "./role-projects";

type DB = Prisma.TransactionClient;
const hash = (v:unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const marker = (id:string) => "通识建档["+id+"] ";

// Include every one-to-many relation and the optional one-to-one records.
// A modified profile, registration or account no longer matches its import snapshot.
const snapshot = {
  _count:true, assessment:{select:{id:true}}, preService:{select:{id:true}},
  churnRecord:{select:{id:true}}, probationReview:{select:{id:true}},
  enrollments:{orderBy:{id:"asc"},include:{_count:true}}, user:true,
} satisfies Prisma.TeacherProfileInclude;
type Profile = Prisma.TeacherProfileGetPayload<{include:typeof snapshot}>;
function signature(t:Profile) {
  if (!t.user || t.user.role !== "new_teacher" || t.user.password !== pendingActivation ||
      t.stage !== "职前培训中" || t.enrollments.length !== 1 || t.enrollments[0].cohortId !== t.cohortId) return null;
  const record = {...t,user:{...t.user,password:undefined}};
  return marker(t.cohortId!)+hash(record);
}

export async function recordImports(tx:DB, ids:string[], actor:string) {
  const teachers = await tx.teacherProfile.findMany({where:{id:{in:ids}}, include:snapshot});
  await tx.configAuditLog.createMany({data:teachers.map(t=>({
    operatorName:actor,operatorRole:"通识导入",summary:signature(t) ?? "导入档案已受保护",
  }))});
}

export async function removeBatch(tx:DB, user:SessionUser, id:string, confirmation?:{version:string;mode:string;legacy:boolean}) {
  if (confirmation !== undefined) {
    const lock = await tx.cohort.updateMany({where:{id},data:{id}});
    if (!lock.count) throw new RuleConflict("批次已变化，请刷新。");
  }
  const cohort = await tx.cohort.findUnique({where:{id}});
  if (!cohort || cohort.status==="已归档") throw new RuleConflict("批次已移除。");
  const impact = await readCohortImpact(tx,cohort,user);
  if (!impact) throw new RuleConflict("无整期管理权限。");
  const profiles = await tx.teacherProfile.findMany({
    where:{OR:[{cohortId:id},{enrollments:{some:{cohortId:id}}}]},include:snapshot,orderBy:{id:"asc"},
  });
  const markers = new Set((await tx.configAuditLog.findMany({
    where:{operatorRole:"通识导入",summary:{startsWith:marker(id)}},select:{summary:true},
  })).map(m=>m.summary));
  const assigned = new Set([
    ...await tx.preServiceTrainerChange.findMany({where:{cohortId:id},select:{teacherId:true}}),
    ...await tx.trainerGateChange.findMany({where:{cohortId:id},select:{teacherId:true}}),
  ].map(t=>t.teacherId));
  const removed:Profile[]=[];
  const retained:Profile[]=[];
  const legacy:Profile[]=[];
  let blocked = cohort.drawLocked || await cohortHasTrace(tx,id,false);
  for (const t of profiles) {
    if (!canAccessTeacher(user,t) || !permitsProject(user,"manage_cohorts",t.project) ||
      !permitsProject(user,"approve_preservice_exception",t.project)) throw new RuleConflict("无整期管理权限。");
    const key = signature(t);
    const e = t.enrollments[0];
    const clean = t.cohortId===id && t.stage==="职前培训中" && t.trainingRound===1 &&
      t.enrollments.length===1 && e.cohortId===id && e.round===1 && e.status==="已入营" &&
      e.createdAt.getTime()===e.updatedAt.getTime() && !e.totalPoints && e.scoresJson==="{}" &&
      e.subjectTestScore===null && !e.actualArrivalDate && !e.arrivalSource && e.focusTagsJson==="[]" &&
      !e.first4WeeksFocus && !e.trainerStageEval && !e.trainerAttitudeEval && !e.trainerSocialEval &&
      !e.overrideReason && Object.values(e._count).every(n=>n===0) &&
      !assigned.has(t.id) && !t.preService && !t.drawOrder && t.finalDecisionStatus==="待定" &&
      !t._count.finalExams && !t._count.admissionApprovals && !t._count.submissions && !t._count.leaveRequests;
    if (!clean) blocked=true;
    if (clean && key && markers.has(key)) removed.push(t);
    // Old imports have no provenance marker. Require a separate operator attestation.
    else if (clean && key && !markers.size && t.createdAt>=cohort.createdAt &&
      t.createdAt.getTime()-cohort.createdAt.getTime()<60000 &&
      t.createdAt.getTime()===t.updatedAt.getTime() && /^C[0-9a-f-]{36}$/i.test(t.candidateCode) &&
      !t.assessment && !t.probationReview && !t.churnRecord && !t.mentorId &&
      t.user?.rolesJson==='["new_teacher"]' && !t.user.mentorProfileId &&
      Object.entries(t._count).every(([field,n])=>field==="enrollments" || n===0)) legacy.push(t);
    else retained.push(t);
  }
  const label = (t:Profile) => t.name+" · "+t.project;
  const version = hash([impact.version,blocked,removed.map(signature),legacy.map(signature),retained.map(t=>t.id)]);
  const preview = {version,name:cohort.name,blocked,legacy:legacy.map(label),removed:removed.map(label),
    retained:retained.map(label),pending:impact.pendingLeaves+impact.pendingReflections};
  if (!confirmation) return preview;
  if (confirmation.version !== version) throw new RuleConflict("名单或档案已变化，请重新核对。");
  if (preview.pending) throw new RuleConflict("请先处理待审批的请假和心得。");
  const archive = confirmation.mode==="archive";
  if (!archive && confirmation.mode!=="delete") throw new RuleConflict("请选择处理方式。");
  if (!archive && blocked) throw new RuleConflict("该批次已有培训记录，不能彻底删除。");
  if (archive) {
    await tx.cohort.update({where:{id},data:{status:"已归档"}});
  } else {
    if (confirmation.legacy) removed.push(...legacy);
    else retained.push(...legacy);
    for (const t of removed) {
      await tx.user.delete({where:{id:t.user!.id,teacherProfileId:t.id,password:pendingActivation}});
      await tx.preServiceEnrollment.delete({where:{id:t.enrollments[0].id,cohortId:id,updatedAt:t.enrollments[0].updatedAt}});
      await tx.teacherProfile.delete({where:{id:t.id,cohortId:id,updatedAt:t.updatedAt}});
    }
    for (const t of retained) {
      await tx.preServiceEnrollment.delete({where:{id:t.enrollments[0].id,cohortId:id,updatedAt:t.enrollments[0].updatedAt}});
      await tx.teacherProfile.update({where:{id:t.id,cohortId:id,updatedAt:t.updatedAt},
        data:{cohortId:null,stage:"待入营",campStatus:"待确认"}});
    }
    await tx.cohort.delete({where:{id,teachers:{none:{}},enrollments:{none:{}}}});
  }
  const deleted = archive ? 0 : removed.length;
  const kept = profiles.length-deleted;
  await tx.configAuditLog.create({data:{operatorName:user.name,operatorRole:user.roles.join("/"),
    summary:statusAuditPrefix(id)+cohort.name+(archive?"归档":"删除")+"，删除新建档案 "+deleted+"，保留 "+kept}});
  return {...preview,archive,deleted,kept};
}
