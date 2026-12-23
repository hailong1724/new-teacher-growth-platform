import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission, userHasRole, getScopedProjects, type SessionUser } from "@/lib/auth";
import { decisions, possibleMatches, type MatchRow, type Decision, type QualityData } from "@/lib/record-quality";
import { pendingOnboarding, offerReviewReason } from "@/lib/offer-withdrawal";

const action = "review_identity";
const reply = (body: unknown, status = 200) => NextResponse.json(body, {status, headers:{"Cache-Control":"private, no-store"}});
const deny = () => reply({error:"无权查看或核对档案。"},403);
const failed = () => reply({error:"暂时无法核对记录，请稍后重试。"},503);
const stale = () => reply({error:"档案或核对意见已有变化，请刷新后再核对。"},409);
const canReview = (u:SessionUser) => userHasRole(u,"hr_lead","hr_specialist") && userHasPermission(u,"manage_teachers");
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const publicRow = ({id, name, project, university, candidateCode, cohort, stage, exams, opinions}: MatchRow) =>
  ({id, name, project, university, candidateCode, cohort, stage, exams, opinions});

async function inspect(db: Prisma.TransactionClient, user: SessionUser, project: string, details: boolean) {
  const projects = getScopedProjects(user);
  const current = await db.teacherProfile.findMany({
    where:{AND:[projects ? {project:{in:projects}} : {}, project ? {project} : {}]},
    select:{
      stage:true, onboardDate:true, admissionGate:true, trainingRound:true, pendingTransferProject:true,
      admissionApprovals:{select:{round:true,gate:true,decision:true},orderBy:[{createdAt:"asc"},{id:"asc"}]},
      id:details, name:details, project:details, phone:details, university:details, candidateCode:details,
      cohort:details ? {select:{name:true}} : false,
    },
  });
  const pending = current.filter(pendingOnboarding);
  const review = pending.filter(t=>offerReviewReason(t, t.admissionApprovals)).length;
  const summary:QualityData = {
    current:current.length, pending:pending.length, verified:pending.length-review, review,
    // 保留旧客户端的响应字段。往期快照仅离线保存，统计与人员核对只查试点库。
    history:0, flagged:0, scored:0, disputed:0, missingApproval:0,
  };
  if (!details) return summary;
  summary.archive = [];
  // Resolve identities across projects only on the unfiltered HR view. A project
  // subset cannot determine the disposition of an entire group.
  const rows = current.map(t=>({...t, history:false, cohort:t.cohort?.name || "未分批次", exams:0, opinions:0,
    stage:pendingOnboarding(t) && offerReviewReason(t,t.admissionApprovals) ? "录用待核实" : t.stage}));
  const groups = possibleMatches(rows).map(group => ({
    key:hash(group.map(r=>[r.history,r.id,r.name,r.phone,r.project,r.candidateCode,r.university,r.cohort])),
    records:group.map(r=>({...publicRow(r),history:r.history})),
  }));
  const logs = groups.length ? await db.sensitiveAuditLog.findMany({
    where:{action,targetType:"identity",targetId:{in:groups.map(g=>g.key)}},
    select:{id:true,targetId:true,detail:true},orderBy:[{createdAt:"desc"},{id:"desc"}],
  }) : [];
  summary.matches = groups.map(g=>{
    const last = logs.find(l=>l.targetId===g.key);
    const decision = decisions.find(d=>d===last?.detail) ?? "待核对";
    return {...g,version:last?.id ?? "",decision};
  });
  return summary;
}

export async function GET(req:NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return reply({error:"请先登录"},401);
    const details = req.nextUrl.searchParams.get("details")==="1";
    if (!canReview(user) && (details || !userHasPermission(user,"view_analytics"))) return deny();
    const project = req.nextUrl.searchParams.get("project") || "";
    if (project && getScopedProjects(user)?.includes(project)===false) return deny();
    if (details && project) return reply({error:"请在完整授权范围内核对。"},400);
    return reply(await inspect(prisma,user,project,details));
  } catch { return failed(); }
}

export async function POST(req:NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !canReview(user)) return deny();
    const body = await req.json().catch(()=>null);
    const decision: Decision = body?.decision;
    if (!decisions.includes(decision) || typeof body.key!=="string" || typeof body.version!=="string")
      return reply({error:"请检查核对意见。"},400);
    return await prisma.$transaction(async db=>{
      const data = await inspect(db,user,"",true);
      const group = data.matches?.find(m=>m.key===body.key);
      if (!group || group.version!==body.version || group.decision===decision) return stale();
      // A given version can be superseded only once, even with concurrent reviewers.
      await db.sensitiveAuditLog.create({data:{
        id:hash([action,group.key,group.version]), action, targetType:"identity", targetId:group.key,
        operatorId:user.id, operatorName:user.name, operatorRole:user.role, detail:decision,
      }});
      return reply({ok:true});
    });
  } catch(error) {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code==="P2002" ? stale() : failed();
  }
}
