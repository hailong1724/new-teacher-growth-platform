// Run after npm run build. Every write, including seed, targets a disposable SQLite database.
import { verifyTerminalDossier } from "./terminal-dossier-flow.mjs";
import { verifyProjectTransferReturn } from "./project-transfer-return.mjs";
import { supportAttempt, verifyUxRepair } from "./ux-repair-flow.mjs";
import { verifySupportTaskLoop } from "./support-task-loop.mjs";
import { verifyCohortDeletion } from "./cohort-deletion-flow.mjs";
import { verifyMentorAttempt } from "./mentor-attempt-flow.mjs";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import {
  createDrill, prepareSource, startFixture, stopFixture, takeAndRestoreSnapshot, verifyRestoredApp, verifyRollback,
} from "./restore-drill.mjs";

const dir = mkdtempSync(join(tmpdir(), "teacher-dashboard-"));
const restoredRun = process.argv.includes("--restored-fixture");
let db, server;
try {
  const drill = restoredRun ? createDrill(dir) : null;
  const url = drill?.from.DATABASE_URL ?? "file:" + join(dir, "fixture.db");
  writeFileSync(url.slice("file:".length), "", { flag: "wx", mode: 0o600 });
  let env = drill?.from ?? { ...process.env, DATABASE_URL: url, SESSION_SECRET: randomBytes(32).toString("hex"),
    MENSHEN_API_KEY: "", MENSHEN_KEY_FILE: "", SSO_ENABLED: "false", NEXT_TELEMETRY_DISABLED: "1" };
  db = new PrismaClient({ datasourceUrl: url });
  execFileSync("node_modules/.bin/prisma", ["db", "push", "--skip-generate"], { env });
  const guard = drill ? join(drill.work, "loopback.cjs") : undefined;
  if (guard) {
    // Use the Node loader directly: tsx's CLI creates an IPC socket which can exceed macOS path limits.
    execFileSync(process.execPath, ["--require", guard, "--import", "tsx", "prisma/seed.ts"], { env });
  } else {
    execFileSync("node_modules/.bin/tsx", ["prisma/seed.ts"], { env });
  }

  if (drill) {
    const original = await startFixture(env, drill.source.app, guard);
    try {
      await prepareSource(drill, original.base, db);
    } finally {
      await stopFixture(original.child);
      await db.$disconnect();
    }
    takeAndRestoreSnapshot(drill);
    env = drill.to;
    db = new PrismaClient({ datasourceUrl: env.DATABASE_URL }); // never seed or db push on the restored copy
  }
  const running = await startFixture(env, drill?.target.app, guard);
  server = running.child;
  const base = running.base;
  if (drill) await verifyRestoredApp(drill, base);
  async function session(username, password = "123456") {
    const login = await fetch(base + "/api/auth/login", { method: "POST",
      body: JSON.stringify({ username, password }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    return async (path, method = "GET", body, expected = 200) => {
      const res = await fetch(base + "/api/" + path, { method, headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify(body) });
      const data = await res.json();
      if (Array.isArray(expected)) {
        assert.ok(expected.includes(res.status), path + " " + res.status + " " + (data.error || ""));
        return { status: res.status, data };
      }
      assert.equal(res.status, expected, path + " " + (data.error || ""));
      return data;
    };
  }
  const director = await session("peiweisen");
  const training = await session("yundan");
  const hr = await session("wangxinrui");
  const { id } = await db.teacherProfile.findFirstOrThrow({ where: { stage: "待入职" } });
  const { id: campId } = await db.onboardingCamp.findFirstOrThrow({ where: { status: "进行中" } });
  const teacher = () => db.teacherProfile.findUniqueOrThrow({ where: { id } });
  const before = await director("analytics");
  const enroll = { action: "enroll_teachers", teacherIds: [id], campId, moveToCampStage: true };
  assert.ok(!(await training("onboarding-camp")).eligibleTeachers.some(t => t.id === id));
  await training("onboarding-camp", "POST", enroll, 400);
  assert.equal(await db.onboardingEnrollment.count({where:{teacherId:id,campId}}),0);
  await prepareApprovedFixture(id);
  assert.ok((await training("onboarding-camp")).eligibleTeachers.some(t => t.id === id));
  await training("onboarding-camp", "POST", enroll, 201);
  assert.equal((await teacher()).stage, "待入职");
  const after = await director("analytics");
  assert.equal(after.summary.onboardedCount, before.summary.onboardedCount);
  assert.equal(after.summary.overallTrueShortRate, before.summary.overallTrueShortRate);
  const path = "teachers/" + id;
  const onboard = { action: "onboard", onboardDate: new Date().toISOString().slice(0, 10) };
  await hr(path, "PATCH", { ...onboard, onboardDate: "2026-02-30" }, 400);
  const snapshot=await teacher();
  const verifiedBackground={majorCategory:snapshot.majorCategory,schoolTag:snapshot.schoolTag,graduationYear:snapshot.graduationYear};
  await hr(path,"PATCH",{...onboard,graduateStatus:"推测应届"},400);
  await hr(path,"PATCH",{...onboard,verifiedBackground:{...verifiedBackground,majorCategory:"已过时"}},400);
  await hr(path,"PATCH",{...onboard,graduateStatus:"往届",verifiedBackground});
  assert.equal((await teacher()).stage, "岗前培训中");
  await hr(path, "PATCH", onboard, 400);
  await director(path,"PATCH",{action:"churn",leaveDate:onboard.onboardDate});
  await director(path,"PATCH",{action:"revert_churn",restoreStage:"岗前培训中",reason:"误登记"});
  assert.equal((await teacher()).stage,"岗前培训中");
  const during = await director("analytics");
  assert.equal(during.summary.onboardedCount, before.summary.onboardedCount + 1);
  assert.equal(during.summary.shortChurnSample, before.summary.shortChurnSample);
  const close = { action: "update_camp", campId, status: "已结营" };
  await training("onboarding-camp", "PATCH", close);
  await training("onboarding-camp", "PATCH", close);
  assert.equal((await teacher()).stage, "项目试用期");
  assert.equal(await db.onboardingEnrollment.count({ where: { campId, status: "在营" } }), 0);
  await training("onboarding-camp", "POST", enroll, 400);
  console.log("PASS 预排、正式入职、重复提交、结营与防止重复入营");
  for (const cohort of before.filters.cohorts) {
    const scoped = await director("analytics?cohortId=" + cohort.id);
    const linked = await db.churnRecord.count({ where: { teacher: { cohortId: cohort.id } } });
    assert.equal(scoped.summary.totalChurnRecords, linked);
    if (!scoped.interventionClosure.alertTotal) assert.equal(scoped.interventionClosure.alertClosureRate, null);
    if (!scoped.summary.shortChurnSample) assert.equal(scoped.summary.overallTrueShortRate, null);
  }
  assert.deepEqual(during.retentionByMonth[0].windows.map(w=>w.days),[7,15,30,60,90,180]);
  assert.equal(during.retentionByMonth.reduce((n, row) => n + row.total, 0), during.summary.onboardedCount);
  console.log("PASS 期次筛选、空样本与留存矩阵");

  // 用合成档案模拟旧版排营留下的空日期，以及一个人同时参加两场培训。
  const setStage = (stage) => db.teacherProfile.update({
    where: { id }, data: { stage, onboardDate: null },
  });
  await setStage("岗前培训中");
  assert.equal((await director("analytics")).summary.onboardedCount, before.summary.onboardedCount);
  await hr(path, "PATCH", onboard);
  assert.equal((await teacher()).stage, "项目试用期");
  await setStage("待入职");
  await training("onboarding-camp", "PATCH", { ...close, status: "进行中" });
  const second = await db.onboardingCamp.create({ data: {
    name: "回归测试第二期", startDate: "2026-12-01", endDate: "2026-12-10",
  } });
  await training("onboarding-camp", "POST", { ...enroll, campId: second.id }, 201);
  await hr(path, "PATCH", onboard);
  await training("onboarding-camp", "PATCH", close);
  assert.equal((await teacher()).stage, "岗前培训中");
  await training("onboarding-camp", "PATCH", { ...close, campId: second.id });
  assert.equal((await teacher()).stage, "项目试用期");
  await training("onboarding-camp", "PATCH", { ...close, status: "进行中" });
  assert.equal((await teacher()).stage, "项目试用期");
  console.log("PASS 旧版空日期补办、多营期、重开不回退");

  const supervisor = await session("lisiqi");
  const scoped = await supervisor("analytics?project=" + encodeURIComponent("科学素养"));
  assert.equal(scoped.retentionByMonth.length, 0);
  assert.equal(scoped.summary.totalChurnRecords, 0);
  assert.equal(scoped.interventionClosure.ticketTotal, null);
  await supervisor("onboarding-camp", "PATCH", close, 403);
  const alert = await db.mentorshipLog.findFirstOrThrow({ where: { isAlert: true } });
  await director("mentorship", "PATCH", { action: "resolve_alert", id: alert.id });
  const resolved = await db.mentorshipLog.findUniqueOrThrow({ where: { id: alert.id } });
  assert.equal(resolved.alertActionNote, "");
  console.log("PASS 项目可见范围、保密求助、结营权限与空备注");

  const transfer = await db.teacherProfile.findFirstOrThrow({
    where: { stage: "职前培训中", project: "双语故事" },
  });
  await db.teacherProfile.update({
    where: { id: transfer.id }, data: { pendingTransferProject: "科学素养" },
  });
  const recipient = await session("duyiting");
  const hasTransfer = async read => (await read("admissions")).transferConfirmQueue.some(t => t.id === transfer.id);
  assert.equal(await hasTransfer(supervisor), false);
  assert.equal(await hasTransfer(recipient), true);
  assert.equal(await hasTransfer(director), true);
  console.log("PASS 跨项目接收队列只交给目标项目及有全局范围的用户");
  await verifyGrowth(session, supervisor, director, transfer);
  await verifyPractice(session, supervisor);
  const learner = await session("linxiaoqing");
  const anon = (await learner("support-tickets","POST",supportAttempt({
    category:"首班紧张",content:"仅供匿名测试",isAnonymous:true,
  }),201)).ticket;
  const masked = (await director("support-tickets")).tickets.find(t=>t.id===anon.id);
  assert.equal(masked.teacherId,"");
  assert.equal(masked.teacher.project,"");
  assert.equal(masked.teacher.onboardWeeks,null);
  const reply = await director("support-tickets","PATCH",{id:anon.id,replyToTeacher:"已收到"});
  assert.equal(reply.ticket.teacherId,"");
  await supervisor("support-tickets","GET",undefined,403);
  assert.ok(!JSON.stringify(await director("teachers")).includes("仅供匿名测试"));
  console.log("PASS 匿名求助处理列表、回复及经营数据均隔离身份");

  const firstProject=(await teacher()).project;
  const summary=async()=> (await director("teachers")).teachers.find(t=>t.id===id).career;
  assert.equal((await summary()).hireProject,firstProject);
  assert.equal((await hr("teachers")).teachers.find(t=>t.id===id).career,undefined);
  assert.equal((await summary()).changes.filter(c=>c.kind==="入职").length,1);
  const target=firstProject==="双语故事"?"科学素养":"双语故事";
  await hr(path,"PATCH",{project:target});
  await hr(path,"PATCH",{project:target});
  assert.equal((await summary()).hireProject,firstProject);
  assert.equal((await summary()).changes.filter(c=>c.kind==="归属变更").length,1);
  await db.probationReview.upsert({where:{teacherId:id},update:{status:"待主管审批"},
    create:{teacherId:id,status:"待主管审批",mentorScore:88,weightedTotal:88,mentorRecommend:"同意转正",mentorComment:"测试"}});
  await director("probation","POST",{teacherId:id,decisionVersion:(await director(path)).teacher.probationDecisionVersion,step:"manager_review",businessScore:82,dailyScore:85,supervisorComment:"合成核实依据",supervisorDecision:"同意转正"});
  const approved=(await summary()).regular;
  assert.ok(approved);
  await director(path,"PATCH",{action:"churn",leaveDate:approved});
  assert.equal((await summary()).regular,approved);
  assert.equal((await summary()).changes.at(-1).kind,"离职");
  await director(path,"PATCH",{action:"revert_churn",restoreStage:"独立阶段",reason:"测试撤销"});
  assert.equal((await summary()).changes.at(-1).kind,"撤销离职");
  await director("probation","POST",{teacherId:id,step:"admin_unlock",reason:"测试更正"});
  assert.equal((await summary()).regular,undefined);
  assert.equal((await summary()).changes.at(-1).kind,"解锁终审");
  console.log("PASS 入职项目快照、归属变更防重、转正后离职、撤销与解锁");
  const firstHire=await db.careerEvent.findFirstOrThrow({where:{teacherId:id,kind:"入职"}});
  assert.equal(firstHire.graduateStatus,"往届");
  assert.equal(firstHire.hireMajor,verifiedBackground.majorCategory);
  assert.equal(firstHire.hireGraduationYear,verifiedBackground.graduationYear);
  assert.equal(firstHire.project,firstProject);
  assert.equal(before.comparison.exits.axes[0].known,0);
  assert.equal(scoped.comparison.started,0);
  const admin=await session("admin");
  await admin("import","POST",{importType:"candidates",rows:[{姓名:"资料未补录",候选人编号:"fixture-missing"}]});
  const imported=await db.teacherProfile.findUniqueOrThrow({where:{candidateCode:"fixture-missing"}});
  assert.deepEqual([imported.majorCategory,imported.schoolTag,imported.graduationYear],["待补录","待补录",0]);
  console.log("PASS 空白导入、背景核实、首次入职快照、重复入职与转项目隔离");
  await verifyAdaptation(session,director,learner);
  const report=await director("analytics");
  assert.equal(report.showSensitiveGpi,true);
  assert.deepEqual(report.gpiDeepAnalysis.topPredictors,[]);
  assert.deepEqual(report.discoveries.riskSignals,[]);
  assert.deepEqual(report.discoveries.strengthSignals,[]);
  const config=await db.systemConfig.findUniqueOrThrow({where:{id:"default"}});
  try {
    await db.systemConfig.update({where:{id:"default"},data:{
      rolePermissionsJson:JSON.stringify({project_supervisor:["view_analytics"]}),
    }});
    const masked=await supervisor("analytics?dim1=gpi_stress_band&dim2=gpi_risk_level");
    assert.equal(masked.showSensitiveGpi,false);
    assert.equal(masked.pivotResult.dim1.key,"project");
    assert.equal(masked.pivotResult.dim2,null);
    assert.ok(masked.dimensionCatalog.every(d=>d.group!=="gpi"));
    assert.equal(masked.gpiDeepAnalysis.assessedCount,0);
  } finally {
    await db.systemConfig.update({where:{id:"default"},data:{rolePermissionsJson:config.rolePermissionsJson}});
  }
  console.log("PASS 阶段探索小样本与敏感维度权限");
  await verifyStudies({learner,director,supervisor,admin});
  await verifyExamEntry(session,training,director,hr);
  const { verifyExamDrawing } = await import("./r05-final-exam-drawing.mjs");
  await verifyExamDrawing({db,session,training,director});
  const { verifyR05ImportBoundary } = await import("./r05-import-boundary.mjs");
  await verifyR05ImportBoundary({db,session,training});
  await verifyProjectTransferReturn({db,session,training});
  await verifyDepartures({director,admin,hr});
  await verifyActivation({admin,supervisor,base,director,hr});
  await verifyTerminalDossier({ db, director, hr, admin, base });
  await verifyQuality({director,supervisor,mentor:await session("liujiayi")});
  const { auditJourneys } = await import("./business-audit.mjs");
  await auditJourneys({ db, session, director, supervisor, learner, admin, hr, training });
  const { verifyPreserviceContinuity } = await import("./preservice-continuity.mjs");
  await verifyPreserviceContinuity({ db, learner, training, session });
  const { verifyCandidatePreview } = await import("./candidate-preview-flow.mjs");
  await verifyCandidatePreview({ db, admin, supervisor, learner, base, storageDir: env.STORAGE_LOCAL_DIR });
  await verifyUxRepair({ db, session, admin, learner, director });
  await verifySupportTaskLoop({ db, session, director, learner, admin, hr, supervisor });
  await verifyCohortDeletion({ db, training, learner });
  await verifyMentorAttempt({ base, db });
  const { verifyDossierInteraction } = await import("./dossier-interaction-flow.mjs");
  await verifyDossierInteraction({ db, session, director, hr });
  await verifyHandoffSources(session);
  await verifyLifecycleTasks({session, hr, supervisor, director});
  if (drill) verifyRollback(drill);
} finally {
  await stopFixture(server);
  await db?.$disconnect();
  rmSync(dir, { recursive: true, force: true });
}

// 仅在本脚本创建的临时合成库中，为后续入职正例准备明确的本轮终审凭据。
// 真实四级流转与缺证拒绝另在 business-audit 中覆盖，不为旧库推断或补录审批。
async function prepareApprovedFixture(teacherId) {
  const {trainingRound} = await db.teacherProfile.update({
    where:{id:teacherId},data:{admissionGate:"approved",pendingTransferProject:""},
  });
  const principal=await db.user.findFirstOrThrow({where:{role:"principal",isActive:true}});
  await db.admissionApproval.create({data:{
    teacherId, round:trainingRound, gate:"principal", decision:"通过", comment:"隔离验收入职正例",
    actorId:principal.id, actorName:principal.name, actorRole:principal.role,
  }});
}

async function verifyHandoffSources(session) {
  // 独立组装本项目的导师、学员和报名，避免依赖其他用例中人员的改派或离职状态。
  const { mentorProfileId:mentorId } = await db.user.findUniqueOrThrow({where:{username:"liujiayi"}});
  const { password } = await db.user.findUniqueOrThrow({where:{username:"linxiaoqing"}});
  const { id:cohortId } = await db.cohort.create({data:{
    name:"交接用新期",startDate:"2026-01-01",endDate:"2026-01-03",status:"已结营"}});
  const {id:teacherId,trainingRound:round}=await db.teacherProfile.create({data:{
    candidateCode:"handoff-fixture",name:"合成交接",gender:"-",age:22,hometown:"-",university:"-",schoolTag:"普通本科",
    education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,certStatus:"已持证",channel:"内推",
    project:"双语故事",stage:"项目试用期",onboardDate:"2026-01-04",cohortId,mentorId,
    user:{create:{username:"handoff-learner",name:"合成交接",role:"new_teacher",password,project:"双语故事"}},
  }});
  const mentor=await session("liujiayi"), learner=await session("handoff-learner");
  await db.preServiceEnrollment.create({data:{
    teacherId, cohortId, round, uniqueKey:teacherId+"-"+cohortId+"-"+round, status:"完成",
  }});
  for (const [batch, improvements] of [[cohortId, "本期练习"], ["previous", "调期前的旧练习"]]) {
    await db.finalExamRecord.create({data:{teacherId, round, cohortId:batch, improvements,
      judgeName:"合成评委", teachingForm:"合格", teachingContent:"合格", teachingState:"合格", grade:"B+",result:"通过"}});
  }
  for (const name of ["练习甲","练习乙","已取消"]) {
    const {id:campId} = await db.onboardingCamp.create({data:{name,startDate:"2026-01-01",endDate:"2026-01-03"}});
    await db.onboardingEnrollment.create({data:{teacherId,campId,uniqueKey:campId+"_"+teacherId,
      status:name==="已取消"?"已取消预排":"已结营"}});
    await db.contestScore.create({data:{teacherId,campId,judgeName:"合成评委", demoScore:80,
      serviceScore:80,totalScore:80,improvements:name}});
  }
  const path = "teachers/"+teacherId+"/growth";
  const {handoff} = await mentor(path);
  assert.ok(handoff.examFocus.includes("本期练习"));
  assert.deepEqual(handoff.publicExam, {strengths:[],focus:[]});
  assert.ok(!handoff.examFocus.includes("调期前的旧练习"));
  const focus=handoff.camps.flatMap(c=>c.focus);
  assert.ok(focus.includes("练习甲") && focus.includes("练习乙") && !focus.includes("已取消"));
  assert.equal((await learner(path)).handoff, undefined);
  console.log("PASS 交接只取本期终试，合并多个岗前营反馈并排除取消预排");
}

async function verifyGrowth(session, supervisor, director, transfer) {
  const mentor = await session("liujiayi");
  const learner = await session("linxiaoqing");
  const outsider = await session("wangxue");
  const assignee = await session("ganwenhui");
  const manager = await session("mayuwei");
  const account = username => db.user.findUniqueOrThrow({ where: { username } });
  const lin = (await account("linxiaoqing")).teacherProfileId;
  const path = "teachers/" + lin + "/growth";
  const first = await mentor(path);
  const { assignmentId, today } = first;
  assert.equal(first.write, true);
  assert.equal(first.handoff.mentorName, "刘嘉翼");
  assert.equal((await supervisor(path)).write, false);
  assert.equal((await learner(path)).handoff, undefined);
  await learner("teachers/" + transfer.id + "/growth", "GET", undefined, 403);
  await director("teachers/" + transfer.id + "/growth", "GET", undefined, 403);
  await outsider(path, "GET", undefined, 403);
  await assignee(path, "GET", undefined, 403);
  const ack = { action: "receive", assignmentId };
  await supervisor(path, "POST", ack, 403);
  await learner(path, "POST", ack, 403);
  await mentor(path, "POST", ack);
  await mentor(path, "POST", ack);
  assert.equal(await db.handoffReceipt.count({ where: { teacherId: lin } }), 1);
  const summary = async () => (await supervisor("teachers")).teachers.find(t => t.id === lin).growthSummary;
  assert.equal((await summary()).received, true);
  assert.equal((await learner("teachers/" + lin)).teacher.growthEvidence.received,true);
  const create = { action: "create", assignmentId, source: "终试反馈", title: "课堂指令清晰",
    practice: "指令后请学生复述", criterion: "连续三次复述准确", dueDate: today };
  await mentor(path, "POST", { ...create, dueDate: "1999-02-29" }, 400);
  const { id: goalId } = await mentor(path, "POST", create, 201);
  const myPractice=async()=> (await learner("notifications")).todos.find(t=>t.id==="todo-my-practice");
  const toReview=async()=> (await mentor("notifications")).todos.find(t=>t.id==="todo-mentor-verify");
  assert.equal((await myPractice())?.count,1);
  assert.match((await myPractice()).linkUrl,/my-growth.*growth-plan/);
  await mentor(path,"POST",create,409);
  assert.equal((await learner(path)).goals.length,1);
  const submit = { action: "submit", goalId, version: 1, note: "三次复述中有一次遗漏" };
  await learner(path, "POST", { ...submit, note: " " }, 400);
  await mentor(path, "POST", submit, 403);
  await learner(path, "POST", submit);
  await learner(path, "POST", { ...submit, version: 2 }, 409);
  assert.equal(await myPractice(),undefined);
  assert.equal((await toReview())?.linkUrl,"/teachers/"+lin+"?tab=mentor#growth-plan");
  assert.equal((await summary()).pending, 1);
  assert.equal((await summary()).due, 1);
  const review = { action: "continue", assignmentId, version: 2, goalId, note: "拆分长句后再试", dueDate: "2099-09-19" };
  await mentor(path, "POST", { ...review, version: 1 }, 409);
  await learner(path, "POST", review, 403);
  await mentor(path, "POST", { ...review, logId: "unknown" }, 400);
  const log = await db.mentorshipLog.create({ data: { teacherId: lin, logType: "磨课记录",
    authorName: "刘嘉翼", authorId: (await account("liujiayi")).id, logDate: today } });
  await mentor(path, "POST", { ...review, logId: log.id });
  assert.equal((await summary()).due, 0);
  assert.equal((await summary()).nextDate, review.dueDate);
  assert.equal(await toReview(),undefined);
  assert.equal((await myPractice())?.count,1);
  await learner(path, "POST", { ...submit, version: 3, note: "三次均完整复述" });
  const done = { ...review, version: 4, action: "achieve", note: "听课验证，三次复述准确" };
  await mentor(path, "POST", done);
  await mentor(path, "POST", { ...done, version: 5 }, 409);
  assert.equal(await myPractice(),undefined);
  assert.equal(await toReview(),undefined);
  const history = (await learner(path)).goals[0];
  assert.deepEqual(history.events.map(e => e.action), ["制定目标", "提交练习", "继续练习", "提交练习", "已达成"]);
  assert.equal(history.source, undefined);
  assert.equal(history.events[2].logLabel, undefined);
  assert.match((await mentor(path)).goals[0].events[2].logLabel, /磨课记录/);
  assert.match((await mentor(path)).goals[0].events[2].logLabel, /模拟练习/);
  assert.equal((await learner("teachers/" + lin)).teacher.growthEvidence.taught,false);
  assert.equal((await summary()).completed, 1);
  assert.equal((await summary()).open, 0);
  const original = await db.teacherProfile.findUniqueOrThrow({ where: { id: lin } });
  assert.ok(original.priorBackground && original.commStyleSummary);
  assert.equal(first.handoff.background, original.priorBackground);
  await db.teacherProfile.update({ where: { id: lin }, data: { stage: "待入职" } });
  const admission = (await learner("admissions")).history.find(t => t.id === lin);
  await db.teacherProfile.update({ where: { id: lin }, data: { stage: original.stage } });
  for (const t of [admission, (await learner("preservice")).teachers[0],
    (await learner("teachers")).teachers[0], (await learner("teachers/" + lin)).teacher]) {
    assert.equal(t.priorBackground, "");
    assert.equal(t.commStyleSummary, "");
    assert.equal(t.handoffReceipts, undefined);
    assert.equal(t.growthGoals, undefined);
    assert.equal(t.growthSummary, undefined);
  }
  console.log("PASS 交接幂等、权限与脱敏、实践提交、带教验证、改期、并发版本、归档");
  const another = await mentor(path, "POST", create, 201);
  const assign = async username => manager("mentors/assign", "POST", {
    teacherId: lin, mentorId: (await account(username)).mentorProfileId, reason: "跨项目带教交接测试",
  });
  await assign("liujiayi");
  assert.equal((await summary()).received, true);
  // 跨项目借调须在目标项目具备导师身份，借调原因本身不能授予权限。
  const assigneeAccount = await account("ganwenhui");
  await db.user.update({where:{id:assigneeAccount.id},data:{
    projectsJson:JSON.stringify([assigneeAccount.project, original.project]),
  }});
  await assign("ganwenhui");
  await mentor(path, "GET", undefined, 403);
  await mentor(path, "POST", create, 403);
  const next = await assignee(path);
  assert.equal(next.handoff.receipt, null);
  assert.equal((await learner("teachers")).teachers.find(t=>t.id===lin).growthEvidence.received,false);
  assert.equal(next.goals.length, 2);
  await assignee(path, "POST", { ...ack, assignmentId: next.assignmentId });
  await assign("liujiayi");
  await db.user.update({where:{id:assigneeAccount.id},data:{projectsJson:assigneeAccount.projectsJson}});
  await mentor(path, "POST", ack, 409);
  const back = await mentor(path);
  assert.equal(back.handoff.receipt, null);
  await mentor(path, "POST", { action: "withdraw", goalId: another.id, assignmentId: back.assignmentId,
    version: 1, note: "重复目标" });
  assert.equal((await summary()).completed, 1);
  assert.equal((await summary()).open, 0);
  console.log("PASS 换导师、同人改派、原导师失权、接续目标与撤回");
}

async function verifyPractice(session, supervisor) {
  const mentor = await session("liujiayi"), learner = await session("linxiaoqing");
  const other = await session("wangxue");
  const teacherId = (await db.user.findUniqueOrThrow({ where: { username: "linxiaoqing" } })).teacherProfileId;
  const path = "teachers/" + teacherId + "/growth";
  const read = async (client = supervisor) => (await client(path)).practice;
  const { assignmentId, today, project, classRole } = await read();
  const person = async () => (await supervisor("teachers")).teachers.find(t => t.id === teacherId);
  const draft = { kind:"draft", teacherId, course:"体验课", note:"虚构共授，分组时需要提示。" };
  const brief = { kind:"personal", teacherId, course:"体验课", facts:[] };
  const board = { kind:"board", project, role:"", month:"", course:"体验课", facts:[] };
  const assist = (client, payload, status) => client("growth-assistant", "POST", payload, status);
  await assist(learner, draft, 403);
  await assist(learner, brief, 403);
  await assist(supervisor, draft, 403);
  await assist(other, brief, 403);
  await assist(mentor, board, 403);
  await assist(supervisor, { ...board, project:"未授权项目" }, 403);
  await assist(mentor, { ...draft, note:"请联系 example@example.org" }, 400);
  await assist(mentor, draft, 503);
  await assist(mentor, brief, 422);
  await assist(supervisor, board, 422);
  console.log("PASS 助手按导师绑定、项目范围和角色授权，无密钥与空样本不调用模型");
  const observation = { dimension: "课堂组织", setting: "共同授课", level: "提示后完成", evidence: "提示后分组顺利" };
  const log = { teacherId, courseLevel: "体验课", logType: "线上督课", score: 90, observation };
  await learner("mentorship", "POST", log, 403);
  await mentor("mentorship", "POST", { ...log, observation: { ...observation, level:"全优" } }, 400);
  const created = (await mentor("mentorship", "POST", log, 201)).log;
  assert.equal((await read()).observations[0].level, observation.level);
  assert.equal((await read(learner)).observations[0].evidence, observation.evidence);
  assert.equal((await read(learner)).observations[0].score, undefined);
  await mentor("mentorship", "PATCH", { id: created.id, action:"edit_log", observation:{ ...observation, evidence:"补充观察" } });
  assert.equal((await read()).observations[0].evidence,"补充观察");
  const snapshot = async () => (await person()).development.find(c => c.course === "体验课");
  assert.equal((await snapshot()).latest[0].level, "提示后完成");
  await assist(supervisor, board, 409);
  await assist(mentor, { ...brief, facts:["伪造课堂记录"] }, 409);
  const facts = ["课堂组织 · 共同授课　" + today + " 提示后完成"];
  await assist(mentor, { ...brief, facts }, 503);
  await assist(supervisor, { ...brief, facts }, 503);
  await assist(supervisor, { ...board, month:"2099-12" }, 422);
  console.log("PASS 过期与伪造的看板和个人摘要被拒，筛选生效");
  assert.ok(!JSON.stringify(await snapshot()).includes("补充观察"));
  for (const reader of [mentor, learner]) {
    assert.equal((await reader("teachers")).teachers.find(t => t.id === teacherId).development, undefined);
  }
  assert.ok(!(await other("teachers")).teachers.some(t => t.id === teacherId));
  const input = { action: "practice", assignmentId, project, classRole, revision:0, course:"体验课",
    occurredOn:today, kind:"建议独立试教", detail:"完成两次共授" };
  const put = async (client, changes, status = 200) => {
    const res = await client(path,"POST",{ ...input, ...changes },status);
    if (status === 200) input.revision = res.revision;
  };
  await put(supervisor,{},403);
  await put(learner,{},403);
  await put(other,{},403);
  await put(mentor,{ assignmentId:"old" },409);
  await put(mentor,{});
  await put(mentor,{ revision:0 },409);
  assert.equal((await person()).practiceQueue[0].waiting, true);
  assert.equal((await person()).growthEvidence.taught,false);
  const solo = { kind:"首次独立授课", detail:"学生能完成任务，导师未接手" };
  await put(mentor,solo,403);
  await put(supervisor,{ ...solo, occurredOn:"2099-01-01" },400);
  await put(supervisor,{ ...solo, occurredOn:"2000-01-01" },400);
  await put(supervisor,solo);
  assert.equal((await learner("teachers/"+teacherId)).teacher.growthEvidence.taught,true);
  await put(supervisor,solo,409);
  assert.equal((await person()).practiceQueue[0].visit,true);
  const schedule = { kind:"安排支持", category:"接班回访", owner:"导师", dueDate:today, detail:"陪课观察学生反馈" };
  await put(supervisor,{ ...schedule, dueDate:"2000-01-01" },400);
  await put(supervisor,schedule);
  assert.equal((await person()).practiceQueue[0].due,true);
  const feedback = { kind:"导师反馈", relatedId:(await read()).events[0].id, category:"仍需支持", detail:"再练习分组" };
  await put(mentor,{ ...feedback, relatedId:"wrong" },409);
  await put(supervisor,feedback,403);
  await put(mentor,feedback);
  assert.equal((await person()).practiceQueue[0].owner,"项目");
  assert.equal((await snapshot()).support[0].result, "待复查");
  const review = { kind:"复查", relatedId:(await read()).events[0].id, category:"仍需支持", detail:"周五联合听课" };
  await put(supervisor,review,400);
  await put(supervisor,{ ...review, dueDate:"2099-01-01" });
  assert.equal((await person()).practiceQueue[0].due,false);
  await put(supervisor,{ ...review, relatedId:(await read()).events[0].id, category:"已改善" });
  assert.equal((await person()).practiceQueue.length,0);
  await put(supervisor,{ kind:"首次持续带班", category:"临时代课" },400);
  await put(supervisor,{ kind:"首次持续带班", category:"接替班" });
  assert.equal((await person()).practiceQueue[0].visit,true);
  const revoke = { kind:"撤销", relatedId:(await read()).events[0].id, detail:"课型填错" };
  await put(mentor,revoke,403);
  await put(supervisor,revoke);
  assert.equal((await read()).events[0].relatedId,revoke.relatedId);
  assert.equal((await person()).practiceQueue.length,0);
  assert.equal((await read(learner)).events[0].actorId,undefined);
  assert.equal((await person()).practiceEvents,undefined);
  assert.equal((await snapshot()).dates.assigned, undefined);
  assert.equal((await snapshot()).dates.solo, today);
  assert.deepEqual((await snapshot()).support.map(s => s.result), ["已改善"]);
  assert.equal((await person()).stage,"项目试用期");
  const handoff = { kind:"接班交接", category:"模拟晚班", progress:"第六课", promises:"周五给出学习建议",
    issues:"待核实作业进度", nextStep:"导师陪课", owner:"导师", dueDate:today };
  const incoming = async () => (await learner("notifications")).todos.find(t => t.id === "todo-class-handoff");
  await put(learner,handoff,403);
  await put(mentor,handoff,403);
  await put(other,handoff,403);
  await put(supervisor,{ ...handoff, promises:" " },400);
  await put(supervisor,{ ...handoff, dueDate:"2000-01-01" },400);
  await put(supervisor,handoff);
  await put(supervisor,handoff,409);
  const start = (await read(learner)).events[0];
  assert.ok(start.detail.includes(handoff.promises));
  assert.equal((await incoming()).count,1);
  assert.ok((await incoming()).linkUrl.endsWith("&handoff="+start.id+"#practice"));
  const mentorTask = (await mentor("notifications")).todos.find(item => item.id === "todo-mentor-practice");
  assert.ok(mentorTask.linkUrl.endsWith("&handoff="+start.id+"#practice"));
  assert.ok(!JSON.stringify(await incoming()).includes(handoff.category));
  assert.ok(!JSON.stringify(await person()).includes(handoff.promises));
  assert.equal((await person()).practiceQueue[0].owner,"导师");
  const projectVisits = async () => (await supervisor("notifications")).todos.find(t => t.id === "todo-project-practice")?.count ?? 0;
  const beforePause = await projectVisits();
  const assigned = await db.mentorProfile.findUniqueOrThrow({ where:{id:(await person()).mentorId} });
  try {
    await db.mentorProfile.update({ where:{id:assigned.id}, data:{status:"暂停带教"} });
    assert.equal((await person()).practiceQueue[0].owner,"项目");
    assert.equal(await projectVisits(),beforePause + 1);
    const takeover = (await supervisor("notifications")).todos.find(item => item.id === "todo-project-practice");
    assert.ok(takeover.linkUrl.endsWith("&handoff="+start.id+"#practice"));
    assert.equal((await read(learner)).mentorAvailable,false);
    await put(supervisor,{ ...handoff, category:"暂停期间另一个班" },400);
  } finally {
    await db.mentorProfile.update({ where:{id:assigned.id}, data:{status:assigned.status} });
  }
  assert.equal((await person()).practiceQueue[0].owner,"导师");
  const reply = { kind:"接班确认", assignmentId:undefined, category:"需要帮助", relatedId:start.id, detail:"能一起备课吗？" };
  const visit = { kind:"接班回访", category:"已解决", relatedId:start.id, detail:"已陪课，新师反馈可以继续" };
  await put(supervisor,visit,400);
  await put(supervisor,reply,403);
  await put(learner,{ ...reply, course:"S1" },409);
  await put(learner,{ ...reply, detail:"" },400);
  await put(learner,reply);
  await put(learner,reply,409);
  assert.equal(await incoming(),undefined);
  await put(learner,visit,403);
  await put(mentor,visit,403);
  const helped = { kind:"接班反馈", relatedId:start.id, detail:"已共同备课，请安排听课" };
  await put(mentor,{ ...helped, assignmentId:"old" },409);
  await put(mentor,helped);
  assert.equal((await person()).practiceQueue[0].owner,"项目");
  await put(mentor,helped,403);
  await put(supervisor,{ ...visit, category:"继续跟进" },400);
  await put(supervisor,{ ...visit, category:"继续跟进", detail:"明天听课", owner:"项目", dueDate:"2099-01-01" });
  assert.equal((await person()).practiceQueue[0].due,false);
  await put(supervisor,visit);
  await put(supervisor,visit,409);
  assert.equal((await person()).practiceQueue.length,0);
  assert.equal((await read(learner)).events[0].detail,visit.detail);
  assert.equal((await snapshot()).dates.assigned,undefined);
  assert.deepEqual((await snapshot()).support.map(s => s.result), ["已改善"]);
  console.log("PASS 班级交接、本人回复、导师反馈、项目继续跟进与完成回访，班情不进入提醒和名单");
  const service={...observation,dimension:"家长沟通",setting:"家长反馈"};
  await mentor("mentorship","PATCH",{ action:"edit_log", id:created.id, logType:"带教观察", observation:service });
  assert.equal((await read(learner)).observations[0].dimension,"家长沟通");
  await mentor("mentorship","PATCH",{ action:"edit_log", id:created.id, observation:null });
  assert.equal((await read()).observations.length,0);
  assert.deepEqual((await snapshot()).latest, []);
  const config = await db.systemConfig.findUniqueOrThrow({ where:{ id:"default" } });
  await db.systemConfig.update({ where:{ id:"default" }, data:{
    rolePermissionsJson: JSON.stringify({project_supervisor:["manage_practice"]}),
  } });
  assert.equal((await person()).development,undefined);
  await assist(supervisor, board, 403);
  await db.systemConfig.update({ where:{ id:"default" }, data:{rolePermissionsJson:config.rolePermissionsJson} });
  console.log("PASS 培养成效范围隔离、移除分析权限、撤销与观察修订联动");
  console.log("PASS 能力观察修订、上岗事实、角色和范围、到期复查、再次支持、撤销留痕");
}

async function verifyAdaptation(session,director,learner) {
  const mentor=await session("liujiayi");
  const {teacherProfileId:teacherId}=await db.user.findUniqueOrThrow({where:{username:"linxiaoqing"}});
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
  const ago=n=>new Date(Date.parse(today)-86400000*n).toISOString().slice(0,10);
  const where={teacherId};
  await db.practiceEvent.deleteMany({where});
  await db.teacherProfile.update({where:{id:teacherId},data:{stage:"项目试用期",onboardDate:ago(2)}});
  await db.teacherSupportTicket.updateMany({where,data:{updatedAt:new Date("2020-01-01")}});
  const count=()=>db.teacherSupportTicket.count({where});
  const before=await count();
  const prompt=async()=> (await learner("adaptation")).prompt;
  const post=(data,status=200)=>learner("adaptation","POST",data,status);
  const {key}=await prompt();
  assert.match(key,/^start:/);
  const body={key,answer:"有些吃力",topic:"团队融入",share:"private",teacherId:"someone-else"};
  await mentor("adaptation","GET",undefined,403);
  await mentor("adaptation","POST",body,403);
  await post({...body,topic:""},400);
  await post({...body,answer:"需要帮助"},400);
  await post({...body,answer:"跳过",share:"named"},400);
  assert.equal((await post(body)).linked,false);
  await post(body,409);
  assert.equal(await prompt(),null);
  assert.equal(await count(),before);
  const shift=async n=>db.adaptationResponse.updateMany({where:{teacherId,answeredOn:today},data:{answeredOn:ago(n)}});
  await shift(3);
  const retry=await prompt();
  assert.equal(retry.topic,body.topic);
  assert.equal((await post({key:retry.key,answer:"仍有困难",share:"anonymous"})).linked,true);
  const ticket=await db.teacherSupportTicket.findFirstOrThrow({where:{teacherId,category:"团队融入"}});
  assert.ok(ticket.hideFromMentor && ticket.isAnonymous);
  assert.equal((await director("support-tickets")).tickets.find(t=>t.id===ticket.id).teacherId,"");
  assert.equal((await director("teachers")).teachers.find(t=>t.id===teacherId).adaptationResponses,undefined);
  await shift(2);
  await db.teacherProfile.update({where:{id:teacherId},data:{onboardDate:ago(6)}});
  assert.equal((await post({...body,key:(await prompt()).key,share:"anonymous"})).linked,true);
  assert.equal(await count(),before+1);
  await shift(1);
  await director("support-tickets","PATCH",{id:ticket.id,status:"已解决",replyToTeacher:"已提供支持",handlerNote:"内部保密"});
  const follow=await prompt();
  assert.equal(follow.ticketId,ticket.id);
  assert.equal(follow.reply,"已提供支持");
  assert.ok(!JSON.stringify(follow).includes("内部保密"));
  await post({key:follow.key,answer:"仍有困难",share:"named"},400);
  await post({key:follow.key,answer:"仍有困难",share:"reopen"});
  const reopened=await db.teacherSupportTicket.findUniqueOrThrow({where:{id:ticket.id}});
  assert.ok(reopened.isAnonymous && reopened.status==="待跟进" && !reopened.resolvedAt);
  assert.equal(reopened.replyToTeacher, "");
  assert.ok(reopened.content.includes("已提供支持"));
  assert.ok(!reopened.content.includes("内部保密"));
  const getReopened=async()=> (await learner("support-tickets")).tickets.find(t=>t.id===ticket.id);
  assert.equal((await getReopened()).handlerNote, "");
  assert.ok(!JSON.stringify(await getReopened()).includes("内部保密"));
  await director("support-tickets","PATCH",{id:ticket.id,status:"已解决",handlerNote:"准备好"},400);
  await director("support-tickets","PATCH",{id:ticket.id,status:"已解决",replyToTeacher:"已提供支持"},400);
  await director("support-tickets","PATCH",{id:ticket.id,status:"已解决",replyToTeacher:"本轮跟进答复"},200);
  assert.equal((await getReopened()).replyToTeacher, "本轮跟进答复");
  assert.equal(await count(),before+1);
  console.log("PASS 适应回访权限、本人记录、重复提交、匿名合并、回复隔离与原单再求助");
}

async function verifyStudies({learner,director,supervisor,admin}) {
  const path="analytics/research";
  const config={goal:"renewal",axis:"hireMajor",anchor:"转正",days:90,months:3,minimum:20,
    threshold:70,operator:"≥",project:"",role:"",from:"",to:"",control:"其余组"};
  const query={action:"run",config};
  await learner(path,"GET",undefined,403);
  await learner(path,"POST",query,403);
  await supervisor(path,"POST",{...query,config:{...config,project:"越界项目"}},403);
  await director(path,"POST",{...query,config:{...config,axis:"phone"}},400);
  const research={...config,goal:"sustained",axis:"early",course:"体验课",item:"家长沟通",setting:"家长反馈"};
  await director(path,"POST",{action:"run",config:{...research,setting:"独立整课"}},400);
  const summary=await director(path,"POST",{action:"run",config:research});
  assert.equal(summary.eligible,0);
  assert.doesNotMatch(JSON.stringify(summary),/authorName|evidence|teacherId/);
  const saved=await director(path,"POST",{action:"save",name:"续班",config});
  assert.ok(saved.id);
  assert.ok(!(await supervisor(path)).plans.some(p=>p.id===saved.id));
  await supervisor(path,"POST",{action:"save",id:saved.id,name:"越权",config},404);
  await director(path,"POST",{action:"save",id:saved.id,name:"更新",config});
  assert.equal((await director(path)).plans.find(p=>p.id===saved.id).name,"更新");
  const data=await director(path,"POST",query);
  assert.equal(data.eligible,0);
  assert.equal(Object.values(data.excluded).reduce((a,b)=>a+b,0),data.population);
  console.log("PASS 研究配置校验、越权、保存、更新与汇总");
  const {teacherProfileId:teacherId}=await db.user.findUniqueOrThrow({where:{username:"linxiaoqing"}});
  const profile=await db.teacherProfile.findUniqueOrThrow({where:{id:teacherId}});
  const review={status:"已锁定",supervisorDecision:"同意转正",approvedAt:"2026-01-15"};
  await db.probationReview.upsert({where:{teacherId},update:review,create:{teacherId,...review,
    mentorScore:80,weightedTotal:80,mentorRecommend:"同意",mentorComment:"测试"}});
  const url="teachers/"+teacherId;
  const payload={action:"upsert_metrics",period:"2026-02",renewalBase:10,renewalCount:0,trialBase:0};
  await supervisor(url,"PATCH",{...payload,period:"2026-01"},400);
  await supervisor(url,"PATCH",{...payload,renewalCount:11},400);
  const {metrics:m}=await supervisor(url,"PATCH",payload);
  assert.equal(m.renewalRate,0);
  assert.equal(m.trialConversionRate,null);
  assert.equal(m.attendanceRate,null);
  const update=row=>admin("import","POST",{importType:"metrics",rows:[{
    候选人编号:profile.candidateCode,月份:payload.period,...row}]});
  assert.equal((await update({续班率:90})).skippedInvalid,1);
  assert.equal((await update({续班率:"",实到人次:9,应到人次:10})).inserted,1);
  const after=await db.teachingMetrics.findUniqueOrThrow({where:{id:m.id}});
  assert.deepEqual([after.renewalBase,after.renewalCount,after.attendanceRate],[10,0,90]);
  console.log("PASS 审批保护期、转正后月报、导入防覆盖、机会数和真实零值");
}

async function verifyExamEntry(session, training, director, hr) {
  const trainer=await session("lizhuang"), principal=await session("maochengyi");
  const cohort=await db.cohort.findFirstOrThrow({where:{status:"进行中",template:{passMode:"points"},pointsThreshold:{gt:0}}});
  const free=await db.cohort.findFirstOrThrow({where:{template:{passMode:"none"}}});
  const {id,createdAt,updatedAt,...template}=await db.teacherProfile.findFirstOrThrow();
  const create=async code=>(await db.teacherProfile.create({data:{...template,candidateCode:"entry-"+code,
    name:"合成"+code,project:"双语故事",stage:"待入营",trainingRound:1,cohortId:null,onboardDate:null,pendingTransferProject:""}})).id;
  const profile=id=>db.teacherProfile.findUniqueOrThrow({where:{id}});
  const enroll=(id,c=cohort,status=200)=>training("preservice","POST",
    {action:"batch_enroll",teacherIds:[id],cohortId:c.id},status);
  const decide=(teacherId,status=200,extra={})=>trainer("admissions","POST",
    {gate:"trainer",decision:"通过",comment:"本轮终试",teacherId,...extra},status);
  const score = async (teacherId, trainingRound = 1) => {
    const current = await db.teacherProfile.findUniqueOrThrow({where:{id:teacherId}, include:{cohort:true}});
    return trainer("final-exam", "POST", {
      teacherId, trainingRound, cohortId:current.cohortId, drawLockedAt:current.cohort.drawLockedAt,
      result: "通过", grade: "B+", teachingContent: "合格", teachingForm: "合格", teachingState: "优秀",
    }, 201);
  };
  const queued=async id=>(await trainer("admissions")).trainerQueue.some(t=>t.id===id);
  const blocked=await create("低分");
  await enroll(blocked);
  const partial = {teacherId:blocked, cohortId:cohort.id, trainingRound:1};
  const marks = async () => JSON.parse((await db.preServiceEnrollment.findFirstOrThrow({where:{teacherId:blocked}})).scoresJson);
  await training("preservice","PATCH",{...partial,trainerStageEval:"只填写评语"});
  assert.deepEqual(await marks(),{});
  const scoringTemplate = await db.cohort.findUniqueOrThrow({where:{id:cohort.id},include:{template:true}});
  const first = JSON.parse(scoringTemplate.template.itemsJson)[0].code;
  await training("preservice","PUT",{rows:[{...partial,scores:{[first]:0}}]});
  assert.deepEqual(await marks(),{[first]:0});
  await training("preservice","PATCH",{...partial,scores:{[first]:false}},400);
  await training("preservice","POST",{...partial,action:"eliminate_below_threshold",reason:"缺项不得结案"},409);
  assert.equal((await profile(blocked)).stage,"职前培训中");
  await training("preservice","PATCH",{...partial,scores:{[first]:null}});
  assert.deepEqual(await marks(),{});
  await decide(blocked,400);
  await trainer("final-exam","POST",{teacherId:blocked,cohortId:cohort.id,trainingRound:1,drawLockedAt:cohort.drawLockedAt},400);
  await db.teacherProfile.update({where:{id:blocked},data:{pendingTransferProject:"科学素养"}});
  await director("final-exam","PATCH",{teacherId:blocked,action:"accept_transfer", transferVersion:(await profile(blocked)).updatedAt.toISOString()},400);
  await director("final-exam","PATCH",{teacherId:blocked,action:"reject_transfer", transferVersion:(await profile(blocked)).updatedAt.toISOString()});
  assert.equal(await queued(blocked),false);
  await trainer("final-exam","PATCH",{teacherId:blocked,decision:"通过",note:"合成"},400);
  await decide(blocked,400,{suggestedTransferProject:"科学素养"});
  assert.equal(await db.admissionApproval.count({where:{teacherId:blocked}}),0);
  const direct=await create("免门槛");
  await enroll(direct,free);
  assert.ok(await queued(direct));
  await decide(blocked,400,{teacherIds:[blocked,direct]});
  await decide(direct,400);
  await score(direct);
  await decide(direct);
  assert.equal((await profile(direct)).stage,"待总监审批");
  await training("preservice","POST",{action:"override_exam_entry",teacherId:blocked,reason:"专项考核通过"});
  assert.ok(await queued(blocked));
  await decide(blocked,400,{suggestedTransferProject:"科学素养"});
  await score(blocked);
  await decide(blocked,200,{suggestedTransferProject:"科学素养"});
  await director("final-exam","PATCH",{teacherId:blocked,action:"accept_transfer", transferVersion:(await profile(blocked)).updatedAt.toISOString()});
  assert.equal((await profile(blocked)).stage,"待总监审批");
  console.log("PASS 低分单批审批、终试入口与转岗拦截，免门槛、留痕特批及接收");

  const candidate=await create("分班");
  const results=await Promise.all([enroll(candidate),enroll(candidate)]);
  assert.equal(results.reduce((s,r)=>s+r.enrolled,0),1);
  const accounts=results.flatMap(r=>r.createdAccounts??[]);
  assert.equal(accounts.length,1);
  assert.deepEqual(Object.keys(accounts[0]).sort(),["name","username"]);
  const initial=await db.user.findUniqueOrThrow({where:{teacherProfileId:candidate}});
  assert.ok(initial.password==="activation:pending");
  assert.equal(await db.preServiceEnrollment.count({where:{teacherId:candidate}}),1);
  assert.equal(await db.user.count({where:{teacherProfileId:candidate}}),1);
  await db.preServiceScore.update({where:{teacherId:candidate},data:{totalPoints:79,day1Task:5}});
  await db.teacherProfile.update({where:{id:candidate},data:{drawOrder:3}});
  assert.equal((await enroll(candidate)).enrolled,0);
  assert.equal((await profile(candidate)).drawOrder,3);
  assert.equal((await db.preServiceScore.findUniqueOrThrow({where:{teacherId:candidate}})).totalPoints,79);
  await decide(candidate,400);
  await db.preServiceEnrollment.updateMany({where:{teacherId:candidate},data:{totalPoints:cohort.pointsThreshold}});
  await score(candidate);
  await decide(candidate,200,{decision:"二培"});
  await training("preservice","POST",{action:"batch_enroll",teacherIds:[candidate],cohortId:cohort.id,rounds:{[candidate]:1}},409);
  await enroll(candidate);
  assert.equal((await db.user.findUniqueOrThrow({where:{teacherProfileId:candidate}})).id,initial.id);
  assert.equal((await profile(candidate)).trainingRound,2);
  const old={teacherId:candidate,cohortId:cohort.id,trainingRound:1,scores:{day1Task:5}};
  await training("preservice","PUT",{rows:[old]},409);
  await training("preservice","PATCH",{...old,action:"clear_scores"},409);
  await training("preservice","PATCH",{...old,trainingRound:2});
  assert.equal((await db.preServiceScore.findUniqueOrThrow({where:{teacherId:candidate}})).day1Task,5);
  await training("preservice","PATCH",{...old,trainingRound:2,action:"clear_scores"});
  await decide(candidate,400);
  assert.equal((await db.preServiceScore.findUniqueOrThrow({where:{teacherId:candidate}})).day1Task,0);
  await db.preServiceEnrollment.updateMany({where:{teacherId:candidate,round:2},data:{totalPoints:cohort.pointsThreshold}});
  assert.ok(await queued(candidate));
  await decide(candidate,409,{trainingRound:1});
  await trainer("final-exam","POST",{teacherId:candidate,cohortId:cohort.id,trainingRound:1,drawLockedAt:cohort.drawLockedAt},409);
  await decide(candidate,400); // 首轮有评分，本轮仍须补评。
  assert.equal(await db.admissionApproval.count({where:{teacherId:candidate,round:2}}),0);
  await score(candidate,2);
  await decide(candidate);
  for(const [gate,actor] of [["director",director],["hr",hr],["principal",principal]]){
    await actor("admissions","POST",{gate,teacherId:candidate,decision:"通过",comment:"合成"});
  }
  await hr("teachers/"+candidate,"PATCH",{action:"onboard",onboardDate:"2026-01-01"});
  await enroll(candidate,cohort,409);
  for(const action of ["transfer_cohort","revert_enroll","restore_dropout","drop_out","mark_noshow","override_exam_entry","eliminate_below_threshold"]){
    await training("preservice","POST",{action,teacherId:candidate,cohortId:free.id,reason:"过期操作"},409);
  }
  assert.equal((await profile(candidate)).stage,"项目试用期");
  console.log("PASS 并发重复分班保分保顺位、二培按轮隔离、达线四级录用及入职后拒绝回退");
}

async function verifyDepartures({director,admin,hr}) {
  const {id,createdAt,updatedAt,...base}=await db.teacherProfile.findFirstOrThrow();
  const onboardDate="2026-01-01", leaveDate="2026-03-31", future="2099-01-01";
  async function hire(code,name="同日同名测试") {
    const t=await db.teacherProfile.create({data:{...base,candidateCode:"exit-"+code,name,stage:"待入职",onboardDate:null}});
    await prepareApprovedFixture(t.id);
    await hr("teachers/"+t.id,"PATCH",{action:"onboard",onboardDate});
    return t.id;
  }
  const act=(id,action,body={},status=200)=>director("teachers/"+id,"PATCH",{action,...body},status);
  const record=teacherId=>db.churnRecord.findUnique({where:{teacherId}});
  const active=async teacherProfileId=>(await db.user.findUniqueOrThrow({where:{teacherProfileId}})).isActive;
  const dashboard=async()=>(await director("analytics")).summary;
  const a=await hire("a"),b=await hire("b");
  const before=await dashboard();
  await act(a,"churn",{leaveDate:future},400);
  await act(a,"churn",{leaveDate:"2026-02-30"},400);
  await act(a,"churn",{leaveDate:"2025-12-31"},400);
  assert.equal(await record(a),null);
  assert.ok(await active(a));
  assert.equal(await db.careerEvent.count({where:{teacherId:a,kind:"离职"}}),0);
  for(const id of [a,b]) {
    await act(id,"churn",{leaveDate});
    assert.equal((await record(id)).tenureDays,90);
    assert.equal(await active(id),false);
  }
  const key=(await record(a)).uniqueKey;
  assert.notEqual(key,(await record(b)).uniqueKey);
  assert.equal((await dashboard()).shortChurnObserved,before.shortChurnObserved+2);
  await act(a,"update_churn",{leaveDate:future},400);
  assert.equal((await record(a)).leaveDate,leaveDate);
  await act(a,"update_churn",{leaveDate:"2026-04-01"});
  assert.equal((await record(a)).uniqueKey,key);
  assert.equal((await record(b)).leaveDate,leaveDate);
  assert.equal((await dashboard()).shortChurnObserved,before.shortChurnObserved+1);
  await act(a,"revert_churn",{reason:"合成撤销"});
  assert.equal(await record(a),null);
  assert.ok(await active(a));
  assert.equal(await active(b),false);
  await act(b,"revert_churn",{reason:"合成撤销"});
  assert.equal((await dashboard()).shortChurnObserved,before.shortChurnObserved);
  console.log("PASS 未来离职拒绝且无副作用，同名档案独立登记、更正、撤销及90天留存联动");

  for(const teacherId of [a,b]){
    await db.probationReview.create({data:{teacherId,status:"待主管审批",mentorScore:60,weightedTotal:60,mentorRecommend:"延期",mentorComment:"合成"}});
    await director("probation","POST",{teacherId,decisionVersion:(await director("teachers/"+teacherId)).teacher.probationDecisionVersion,step:"manager_review",businessScore:82,dailyScore:85,supervisorComment:"合成核实依据",supervisorDecision:"终止试用",churnReason:teacherId});
    assert.equal((await record(teacherId)).rawReason,teacherId);
  }
  assert.equal((await record(a)).rawReason,a);
  await director("probation","POST",{teacherId:a,step:"admin_unlock",reason:"合成测试"},409);
  await act(a,"revert_churn",{reason:"撤销淘汰"});
  assert.ok(await active(a));
  assert.equal(await active(b),false);
  assert.equal((await db.probationReview.findUniqueOrThrow({where:{teacherId:a}})).status,"待主管审批");
  console.log("PASS 同名试用期终止独立归档，离职未撤销时拒绝直接解锁");

  const history=rows=>admin("import","POST",{importType:"churn",rows});
  const old={姓名:"同名历史测试",岗位:"双语故事",入职日期:onboardDate,离职日期:leaveDate,备注:"通勤需120天"};
  const first=await dashboard();
  const rows=["X1","X2"].map(code=>({...old,历史记录编号:code}));
  assert.equal((await history(rows)).inserted,2);
  assert.equal((await history(rows)).inserted,0);
  assert.equal((await history([{...old,离职日期:future},{...old,离职日期:"2025-12-31"},{...old,离职日期:"2026-02-30"}])).skippedInvalid,3);
  const imported=await db.churnRecord.findMany({where:{name:old.姓名}});
  assert.ok(imported.every(r=>r.tenureDays===90 && !r.teacherId));
  const invalid = await db.churnRecord.create({data:{...imported[0],id:undefined,uniqueKey:"legacy-future",leaveDate:future}});
  const after=await dashboard();
  assert.equal(after.invalidChurnRecords, first.invalidChurnRecords+1);
  await db.churnRecord.delete({where:{id:invalid.id}});
  assert.equal(after.totalChurnRecords,first.totalChurnRecords+2);
  assert.equal(after.unlinkedChurnRecords,first.unlinkedChurnRecords+2);
  assert.equal(after.shortChurnObserved,first.shortChurnObserved);
  assert.equal(after.shortChurnSample,first.shortChurnSample);
  const legacy={...old,姓名:"旧表未编号",入职日期:"2026/1/1",离职日期:"2026/3/31"};
  assert.equal((await history([legacy])).inserted,1);
  assert.equal((await history([legacy])).skipped,1);
  assert.equal((await history([{...legacy,历史记录编号:"补编号"}])).skippedInvalid,1);
  assert.equal((await history([{...rows[0],离职日期:"2026-04-01"}])).skippedInvalid,1);
  assert.equal(await db.churnRecord.count({where:{name:legacy.姓名}}),1);
  console.log("PASS 历史导入按来源编号去重、日期核验、未关联历史与正式留存隔离");
}

async function verifyQuality({director,supervisor,mentor}) {
  const {mentorProfileId}=await db.user.findUniqueOrThrow({where:{username:"liujiayi"}});
  const {id,createdAt,updatedAt,...base}=await db.teacherProfile.findFirstOrThrow();
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
  const d=new Date(today.slice(0,7)+"-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth()-1);
  const period=d.toISOString().slice(0,7);
  const make=async code=>{
    const t=await db.teacherProfile.create({data:{...base,mentorId:mentorProfileId,candidateCode:"quality-"+code,name:"合成",project:"双语故事",
      stage:"项目试用期",onboardDate:"2025-01-01",pendingTransferProject:""}});
    await db.probationReview.create({data:{teacherId:t.id,status:"待主管审批",mentorScore:88,weightedTotal:88,mentorRecommend:"同意转正",mentorComment:"合成"}});
    const decisionVersion=(await supervisor("teachers/"+t.id)).teacher.probationDecisionVersion;
    assert.ok(decisionVersion);
    return {teacherId:t.id,decisionVersion,step:"supervisor_approve",businessScore:82,dailyScore:85,supervisorDecision:"同意转正"};
  };
  const report=(t,month,teachingComplaints,serviceComplaints)=>db.teachingMetrics.create({data:{
    teacherId:t.teacherId,period:month,uniqueKey:t.teacherId+"-"+month,teachingComplaints,serviceComplaints}});
  const approvalCount = async client => (await client("notifications")).todos
    .find(item => item.id === "todo-probation-pending")?.count ?? 0;
  const originalCount = await approvalCount(supervisor);
  const notStarted=await make("preassigned");
  await db.teacherProfile.update({where:{id:notStarted.teacherId},data:{stage:"待入职",onboardDate:null}});
  await mentor("probation","POST",{teacherId:notStarted.teacherId,step:"mentor_submit",mentorScore:90},409);
  await supervisor("probation","POST",notStarted,409);
  await director("probation","POST",{...notStarted,step:"manager_review"},409);
  assert.equal((await db.teacherProfile.findUniqueOrThrow({where:{id:notStarted.teacherId}})).stage,"待入职");
  assert.equal((await db.probationReview.findUniqueOrThrow({where:{teacherId:notStarted.teacherId}})).status,"待主管审批");
  assert.equal(await approvalCount(supervisor), originalCount);
  const missing=await make("missing");
  assert.equal(await approvalCount(supervisor), originalCount + 1);
  const leadershipCount = await approvalCount(director);
  await report(missing,"2025-01",0,0);
  await supervisor("probation","POST",{...missing,businessScore:null},400);
  const pending=await supervisor("probation","POST",missing);
  await mentor("probation","POST",{teacherId:missing.teacherId,step:"mentor_submit",mentorScore:90},400);
  assert.equal(pending.review.status,"待复核");
  assert.equal(await approvalCount(supervisor), originalCount);
  assert.equal(await approvalCount(director), leadershipCount);
  const quality=JSON.parse(pending.review.reviewHistoryJson).at(-1).quality;
  assert.equal(quality.period,period);
  assert.equal(quality.label,"缺月报");
  const review={...missing,step:"manager_review",quality,
    decisionVersion:(await director("teachers/"+missing.teacherId)).teacher.probationDecisionVersion};
  await supervisor("probation","POST",review,403);
  await director("probation","POST",review,400);
  const locked=await director("probation","POST",{...review,supervisorComment:"合成核实依据"});
  assert.equal(locked.review.status,"已锁定");
  assert.equal(await approvalCount(director), leadershipCount - 1);
  console.log("PASS 转正待办仅计有效入职的新师，复核只交有权限的人，完成后移出");
  const zero=await make("zero");
  await report(zero,period,0,0);
  await supervisor("probation","POST",{...zero,quality},409);
  assert.equal((await supervisor("probation","POST",zero)).review.status,"已锁定");
  const partial=await make("partial");
  await report(partial,period,null,0);
  await report(partial,today.slice(0,7),0,0);
  assert.equal((await supervisor("probation","POST",partial)).review.status,"待复核");
  const back={...partial,step:"supervisor_return",supervisorComment:"补录客诉",
    decisionVersion:(await director("teachers/"+partial.teacherId)).teacher.probationDecisionVersion};
  await supervisor("probation","POST",back,400);
  assert.equal((await director("probation","POST",back)).review.status,"已退回重评");
  assert.equal((await mentor("probation","POST",{teacherId:partial.teacherId,step:"mentor_submit",mentorScore:90})).review.status,"待主管审批");
  // A still sees the earlier mentor assessment. The status and round now look identical again.
  const load=async()=> (await supervisor("teachers/"+partial.teacherId)).teacher;
  const revised=await load();
  assert.notEqual(revised.probationDecisionVersion,partial.decisionVersion);
  const notices=()=>db.notification.count({where:{linkUrl:"/teachers/"+partial.teacherId+"?tab=probation"}});
  const previousCount=await notices();
  for (const payload of [partial, {...partial,decisionVersion:undefined},
    {...partial,step:"supervisor_return",supervisorComment:"来自旧窗口"}]) {
    assert.match((await supervisor("probation","POST",payload,409)).error,/核对导师/);
  }
  await director("probation","POST",{...partial,step:"manager_review",supervisorComment:"旧复核"},409);
  assert.equal(await notices(),previousCount);
  const unchanged=await load();
  assert.deepEqual(unchanged.probationReview,revised.probationReview);
  assert.equal(unchanged.stage,"项目试用期");
  const fresh=await supervisor("probation","POST",{...partial,decisionVersion:revised.probationDecisionVersion});
  assert.equal(fresh.review.status,"待复核");
  console.log("PASS 同轮重评后旧窗口审批、退回、复核和缺版本均不改档、不发通知，刷新后可受理");
  const later=await make("later");
  await report(later,period,0,0);
  await report(later,today.slice(0,7),1,null);
  assert.equal((await supervisor("probation","POST",later)).review.status,"待复核");
  console.log("PASS 转正核查月、缺报与零值、当月客诉、过时页面、复核依据和退回权限");
}

async function verifyActivation({admin,supervisor,base,director,hr}) {
  const {id,createdAt,updatedAt,...template}=await db.teacherProfile.findFirstOrThrow();
  const t=await db.teacherProfile.create({data:{...template,candidateCode:"activation-test",name:"激活合成",stage:"待入职",onboardDate:null}});
  const path="teachers/"+t.id;
  await prepareApprovedFixture(t.id);
  await hr(path,"PATCH",{action:"onboard",onboardDate:"2026-01-01"});
  const linked=()=>db.user.findUniqueOrThrow({where:{teacherProfileId:t.id}});
  const u=await linked();
  const issue={action:"issue_activation",id:u.id};
  const password=randomBytes(20).toString("hex");
  const submit=(endpoint,body)=>fetch(base+"/api/auth/"+endpoint,{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({username:u.username,...body})});
  const activate=code=>submit("activate",{password,code}).then(r=>r.status);
  await supervisor("users","PATCH",issue,403);
  await admin("users","PATCH",{id:u.id,password},400);
  const first=await admin("users","PATCH",issue);
  assert.ok(!(await linked()).password.includes(first.code));
  assert.ok(!JSON.stringify(await admin("users")).includes(first.code));
  assert.equal((await submit("login",{password:first.code})).status,401);
  const second=await admin("users","PATCH",issue);
  assert.equal(await activate(first.code),400);
  assert.equal((await submit("activate",{code:second.code,password:"short"})).status,400);
  assert.deepEqual((await Promise.all([activate(second.code),activate(second.code)])).sort(),[200,400]);
  assert.equal(await activate(second.code),400);
  const res=await submit("login",{password});
  assert.equal(res.status,200);
  const cookie=res.headers.get("set-cookie").split(";")[0];
  const me=async()=> (await (await fetch(base+"/api/auth/me",{headers:{cookie}})).json()).user;
  assert.ok((await me())?.id===u.id);
  const third=await admin("users","PATCH",issue);
  assert.ok(!(await me()));
  assert.equal((await submit("login",{password})).status,401);
  await director(path,"PATCH",{action:"churn",leaveDate:"2026-02-02"});
  await admin("users","PATCH",issue,400);
  assert.equal(await activate(third.code),400);
  await director(path,"PATCH",{action:"revert_churn",reason:"合成撤销"});
  assert.equal(await activate(third.code),400);
  assert.equal(await activate((await admin("users","PATCH",issue)).code),200);
  console.log("PASS 新师个人激活、权限隔离、补发、并发一次性、重置失效、离职停用及撤销");
}

// 用同一份新师档案核对提醒从一个岗位转到下一个岗位。只调整隔离库的观察日期。
async function verifyLifecycleTasks({session, hr, supervisor, director}) {
  const mentor = await session("liujiayi"), team = await session("mayuwei");
  const {mentorProfileId:mentorId} = await db.user.findUniqueOrThrow({where:{username:"liujiayi"}});
  const {password} = await db.user.findUniqueOrThrow({where:{username:"linxiaoqing"}});
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0,10);
  const task = async (actor,id) => (await actor("notifications")).todos.find(t=>t.id===id);
  const count = async (actor,id) => (await task(actor,id))?.count ?? 0;
  const hrCount = () => count(hr,"todo-hr-onboard");
  const assignCount = () => count(team,"todo-mentor-assignment");
  const due = () => count(mentor,"todo-mentor-extension");
  const approvals = () => count(supervisor,"todo-probation-pending");
  const beforeHire = await hrCount(), beforePair = await assignCount();
  const {id:teacherId,majorCategory,schoolTag,graduationYear} = await db.teacherProfile.create({data:{
    candidateCode:"journey-notices",name:"模拟交接新师",gender:"-",age:23,hometown:"-",university:"-",schoolTag:"普通本科",
    education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,certStatus:"已持证",channel:"内推",
    project:"双语故事",stage:"待入职",admissionGate:"approved",
    user:{create:{username:"journey-learner",name:"模拟交接新师",role:"new_teacher",password,project:"双语故事"}},
  }});
  const path = "teachers/"+teacherId;
  assert.equal(await hrCount(),beforeHire);
  await prepareApprovedFixture(teacherId);
  assert.equal(await hrCount(),beforeHire+1);
  assert.equal(await assignCount(),beforePair);
  assert.equal(await task(supervisor,"todo-hr-onboard"),undefined);
  await hr(path,"PATCH",{action:"onboard",onboardDate:yesterday,graduateStatus:"往届",
    verifiedBackground:{majorCategory,schoolTag,graduationYear}});
  assert.equal(await hrCount(),beforeHire);
  assert.equal(await assignCount(),beforePair+1);
  assert.ok((await team("mentors")).unassignedTeachers.find(t=>t.id===teacherId)?.started);
  assert.equal(await task(hr,"todo-mentor-assignment"),undefined);
  await db.mentorProfile.update({where:{id:mentorId},data:{maxCapacity:100}});
  const handoff = await count(mentor,"todo-mentor-handoff");
  await team("mentors/assign","POST",{teacherId,mentorId,previousMentorId:null,reason:"模拟配对"});
  assert.equal(await assignCount(),beforePair);
  assert.equal(await count(mentor,"todo-mentor-handoff"),handoff+1);
  console.log("PASS 本轮终审有效后提醒人力，实际到岗后提醒配对，配对后转为导师交接");

  const learner = await session("journey-learner");
  const feedback = "内部评估记录";
  await db.mentorshipLog.create({data:{teacherId,logType:"带教观察",logDate:yesterday,score:84,
    authorName:"模拟导师",strengths:"给孩子留了思考时间",alertActionNote:feedback}});
  const submit = () => mentor("probation","POST",{teacherId,step:"mentor_submit",mentorScore:86,mentorComment:feedback});
  const decision = async (actor,step,supervisorDecision) => actor("probation","POST",{teacherId,step,
    decisionVersion:(await actor(path)).teacher.probationDecisionVersion, businessScore:85,dailyScore:82,
    supervisorDecision,extendDays:7,supervisorComment:feedback});
  const readOwn = async (status,extendUntil) => {
    for (const own of [(await learner(path)).teacher,(await learner("teachers")).teachers.find(t=>t.id===teacherId)]) {
      assert.deepEqual(own.probationReview,{status,extendUntil});
      assert.equal(own.mentorshipLogs[0].score,null);
      assert.equal(own.radarMentorAvg ?? null,null);
      assert.equal(Object.hasOwn(own,"radarMentorAvg"),false);
      assert.equal(own.mentorshipLogs[0].strengths,"给孩子留了思考时间");
      assert.ok(!JSON.stringify(own).includes(feedback));
    }
  };
  const initial = await due(), pending = await approvals();
  await submit();
  assert.equal(await approvals(),pending+1);
  await decision(supervisor,"supervisor_approve","延期");
  assert.equal(await approvals(),pending);
  await readOwn("待复核",null);
  assert.equal((await director(path)).teacher.probationReview.mentorComment,feedback);
  const {review} = await decision(director,"manager_review","延期");
  await readOwn("延期观察中",review.extendUntil);
  for (const end of [today,"2026-02-30",yesterday]) {
    await db.probationReview.update({where:{teacherId},data:{extendUntil:end}});
    assert.equal(await due(),initial + Number(end===yesterday));
  }
  await submit();
  await readOwn("待主管审批",null);
  assert.equal(await due(),initial);
  assert.equal(await approvals(),pending+1);
  await decision(director,"manager_review","同意转正");
  await readOwn("已锁定",null);
  assert.equal((await learner(path)).teacher.stage,"独立阶段");
  assert.equal(await approvals(),pending);
  console.log("PASS 新师只看生效进度与公开反馈，观察期满次日导师可重报，转正完成后两端待办移出");

  await db.user.update({where:{username:"journey-learner"},data:{role:"director",rolesJson:'["director","new_teacher"]'}});
  const dual = await session("journey-learner");
  const ownLog = await db.mentorshipLog.findFirstOrThrow({where:{teacherId}});
  await db.mentorshipLog.update({where:{id:ownLog.id},data:{isAlert:true,alertStatus:"待处理"}});
  const ownNotice = await db.notification.create({data:{targetRole:"director",eventType:"probation_pending",
    linkUrl:"/"+path+"?tab=probation",title:"模拟评估",body:feedback}});
  assert.ok((await director("notifications")).notifications.some(item=>item.id===ownNotice.id));
  assert.ok(!(await dual("notifications")).notifications.some(item=>item.id===ownNotice.id));
  assert.equal((await dual(path)).teacher.mentorshipLogs[0].score,null);
  assert.deepEqual((await dual(path)).teacher.probationReview,{status:"已锁定",extendUntil:null});
  const library = await dual("mentors");
  assert.ok(!library.pendingAlerts.some(log=>log.teacherId===teacherId));
  assert.ok(!library.assignmentLogs.some(log=>log.teacherId===teacherId));
  await dual("probation","POST",{teacherId,step:"admin_unlock",reason:"模拟"},403);
  await dual("mentorship","PATCH",{id:ownLog.id,action:"resolve_alert",alertActionNote:"模拟"},403);
  console.log("PASS 兼岗账号保留工作入口，本人的评分、评估通知、协助和配对说明保持隔离");
}
