// 仅由 dashboard-flow.mjs 调用，沿用其一次性 SQLite 库和本机服务。
// CHECK 是业务约束，OBSERVE 仅记录待整改行为。不要把观察值固定成通过标准。
import assert from "node:assert/strict";
import { supportAttempt } from "./ux-repair-flow.mjs";

export async function auditJourneys({ db, session, director, supervisor, learner, admin, hr, training }) {
  const target = await db.cohort.findFirstOrThrow({
    where: { status: "进行中", template: { passMode: "points" }, pointsThreshold: { gt: 0 } },
  });
  const past = await db.cohort.create({ data: {
    name: "审计历史期", startDate: "2025-01-01", endDate: "2025-01-03", status: "已结营",
  } });
  const profile = id => db.teacherProfile.findUniqueOrThrow({ where: { id } });
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
  const date = new Date(today.slice(0, 7) + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() - 1);
  const period = date.toISOString().slice(0, 7);
  const importRows = (importType, rows, options) => admin("import", "POST", { importType, rows, options });
  const candidate = async key => {
    const candidateCode = "audit-" + key;
    const result = await importRows("candidates", [{
      候选人编号: candidateCode, 姓名: "合成审计" + key, 项目: "双语故事",
    }]);
    assert.equal(result.inserted, 1);
    const { id } = await db.teacherProfile.findUniqueOrThrow({ where: { candidateCode } });
    const batch = await training("preservice", "POST", {
      action: "batch_enroll", teacherIds: [id], cohortId: target.id,
    });
    assert.equal(batch.enrolled, 1);
    return id;
  };
  const qualify = teacherId => training("preservice", "POST", {
    action: "override_exam_entry", teacherId, reason: "合成场景，已完成专项考核",
  });
  const failures = [];
  function check(code, ok, label) {
    console.log("CHECK", code, ok ? "通过" : "未通过", label);
    if (!ok) failures.push(code);
  }
  const j = await candidate("J");
  const row = { 姓名: (await profile(j)).name, 职前批次: target.name, 评委: "合成甲",
    教学内容: "合格", 教学形式: "合格", 教学状态: "合格", 结果: "通过" };
  const judge = (fields, options) => importRows("judge", [{ ...row, ...fields }], options);
  const count = judgeName => db.finalExamRecord.count({ where: { teacherId: j, judgeName } });
  const baseline = await judge({});
  assert.equal(baseline.skippedInvalid, 1);
  assert.equal(await count(row.评委), 0);
  const old = { allowHistoricalJudge: true, cohortStatus: "已结营" };
  await judge({ 职前批次: past.name }, old);
  check("J1", await count(row.评委) === 0, "历史期无匹配者时不得把评分写给其他期同名人");
  await judge({ 评委: "合成乙", 候选人编号: "audit-J" }, old);
  check("J2", await count("合成乙") === 0, "进行中批次未达线时归档选项不能代替资格");
  await qualify(j);
  await judge({ 评委: "合成丙", 职前批次: past.name, 候选人编号: "audit-J" });
  check("J3", await count("合成丙") === 0, "编号命中但显式批次不符时不写入");
  const valid = { 评委: "合成丁", 候选人编号: "audit-J" };
  assert.equal((await judge(valid)).inserted, 1);
  assert.equal((await judge(valid)).skipped, 1);
  assert.equal(await count(valid.评委), 1);
  console.log("CHECK J0 在训未达线正常拦截，达线后同一评委重复导入只写一次");

  const missing = await judge({ 评委: "合成戊", 职前批次: "并不存在的期次" });
  check("J4", missing.skippedInvalid === 1 && await count("合成戊") === 0, "未知批次不退回全局匹配");
  const conflict = await judge({ 评委: "合成己" }, { cohortName: past.name });
  check("J5", conflict.skippedInvalid === 1 && await count("合成己") === 0, "表格与手选批次冲突不写入");
  const archiveRow = { 候选人编号: "audit-old", 姓名: row.姓名, 职前批次: past.name, 当前阶段: "职前培训中" };
  assert.equal((await importRows("candidates", [archiveRow], old)).inserted, 1);
  const historicalId = (await db.teacherProfile.findUniqueOrThrow({ where: { candidateCode: "audit-old" } })).id;
  const archived = { 职前批次: past.name, 评委: "往期甲" };
  assert.equal((await judge(archived, old)).inserted, 1);
  assert.equal((await judge(archived, old)).skipped, 1);
  assert.equal(await count("往期甲"), 0);
  assert.equal(await db.finalExamRecord.count({ where: { teacherId: historicalId, judgeName: "往期甲" } }), 1);
  assert.equal((await importRows("candidates", [{ ...archiveRow, 候选人编号: "audit-old2" }], old)).inserted, 1);
  assert.equal((await judge({ ...archived, 评委: "重名" }, old)).skippedInvalid, 1);
  assert.equal((await judge({ ...archived, 评委: "往期乙", 候选人编号: "audit-old" }, old)).inserted, 1);
  const mixed = await importRows("judge", [
    { ...row, 评委: "合成庚" },
    { ...row, 评委: "合成辛", 职前批次: "未知批次" },
    { ...row, 评委: "合成壬", 候选人编号: "audit-J", 姓名: "另一个人" },
    { ...row, 评委: "合成庚" },
  ]);
  assert.deepEqual([mixed.inserted, mixed.skippedInvalid, mixed.skipped, mixed.reviewRows], [1, 2, 1, [2, 3]]);
  assert.equal(await count("合成辛"), 0);
  assert.equal(await count("合成壬"), 0);
  console.log("CHECK J6 历史期可补录、重复不新增、跨期同名隔离、同一期同名需编号");
  assert.deepEqual(failures, [], "业务约束未通过，请按编号检查数据归属");
  console.log("PASS 评分导入按真实批次和人员核对，归档不改变在训资格，混合结果逐行核对");

  const trainer = await session("lizhuang");
  const principal = await session("maochengyi");
  const admit = (teacherId, extra = {}, status = 400) => trainer("admissions", "POST", {
    teacherId, gate: "trainer", decision: "通过", comment: "审计演练", ...extra,
  }, status);
  const rubric = { result: "通过", grade: "B+", teachingContent: "合格", teachingForm: "优秀", teachingState: "合格" };
  const score = async (teacherId, extra = {}, status = 201) => {
    const current = await db.teacherProfile.findUniqueOrThrow({where:{id:teacherId},include:{cohort:true}});
    return trainer("final-exam", "POST", {
      teacherId, cohortId:current.cohortId, trainingRound:current.trainingRound,
      drawLockedAt:current.cohort?.drawLockedAt ?? null, ...rubric, ...extra,
    },status);
  };
  const assertNoDecision = async teacherId => {
    assert.equal((await profile(teacherId)).stage, "职前培训中");
    assert.equal(await db.admissionApproval.count({ where: { teacherId } }), 0);
  };
  const h0 = await candidate("H0");
  await qualify(h0);
  assert.match((await admit(h0, { overrideReason: "已有积分特批", reviewed: true })).error, /评分/);
  await admit(h0, { suggestedTransferProject: "科学素养" });
  await admit(h0, { decision: "核验备注" });
  await trainer("final-exam", "PATCH", { teacherId: h0, decision: "通过", note: "合成" }, 400);
  await trainer("final-exam", "PATCH", {
    teacherId: h0, decision: "跨项目转岗", finalProject: "科学素养", note: "合成",
  }, 400);
  assert.equal((await profile(h0)).pendingTransferProject, "");
  assert.equal((await admit(h0, { teacherIds: [h0, j] })).processed, 0);
  await assertNoDecision(h0);
  await assertNoDecision(j);
  for (const invalid of [null, "", "  ", "未知", ["优秀"]]) {
    await score(h0, { teachingState: invalid, overrideReason: "不能替代评分" }, 400);
  }
  const invalidImport = await importRows("judge", ["", "  ", null, "未知", ["合格"]].map((value, i) => ({
    ...row, 姓名: "合成审计H0", 评委: "合成评委" + i, 教学内容: value,
  })));
  assert.deepEqual(invalidImport.reviewRows, [1, 2, 3, 4, 5]);
  assert.equal(await db.finalExamRecord.count({ where: { teacherId: h0 } }), 0);
  for (const extra of [{result:undefined}, {result:["通过"]}, {result:"待定"}, {result:"跨项目转岗推荐"},
    {result:"跨项目转岗推荐",transferProject:"双语故事"}, {grade:"未定"}]) await score(h0, extra, 400);
  assert.equal(await db.finalExamRecord.count({where:{teacherId:h0}}),0);
  const recorded = await score(h0,{grade:undefined});
  assert.equal(recorded.record.grade,"");
  await score(h0,{result:""},400);
  assert.equal((await db.finalExamRecord.findUniqueOrThrow({where:{id:recorded.record.id}})).grade,"");
  const revised = await score(h0, { teachingForm: "合格" }, 200);
  assert.equal(revised.record.id, recorded.record.id);
  assert.equal(revised.record.teachingForm, "合格");
  await score(h0, { teachingContent: " ", result: "不通过" }, 400);
  assert.equal((await db.finalExamRecord.findUniqueOrThrow({ where: { id: recorded.record.id } })).teachingContent, "合格");
  await trainer("final-exam?id=" + recorded.record.id, "DELETE");
  await admit(h0);
  await assertNoDecision(h0);

  // 存量转岗请求可以退回，不能在没有评分的情况下直接接收。
  await db.teacherProfile.update({ where: { id: h0 }, data: {
    pendingTransferProject: "科学素养", finalDecisionStatus: "待目标项目确认接收",
  } });
  await director("final-exam", "PATCH", { teacherId: h0, action: "accept_transfer", transferVersion:(await profile(h0)).updatedAt.toISOString() }, 400);
  assert.equal((await profile(h0)).project, "双语故事");
  assert.equal((await profile(h0)).pendingTransferProject, "科学素养");
  await director("final-exam", "PATCH", { teacherId: h0, action: "reject_transfer", transferVersion:(await profile(h0)).updatedAt.toISOString() });
  await score(h0);
  await trainer("final-exam", "PATCH", {
    teacherId: h0, decision: "通过", finalProject: "科学素养", note: "补评后转出",
  });
  await director("final-exam", "PATCH", { teacherId: h0, action: "accept_transfer", transferVersion:(await profile(h0)).updatedAt.toISOString() });
  assert.equal((await profile(h0)).stage, "待总监审批");
  assert.equal((await profile(h0)).project, "科学素养");

  // 已在途的旧档不能绕过评分。登记核验备注、补资料不推进。
  const legacy = await candidate("H0-legacy");
  await qualify(legacy);
  for (const [actor, gate, stage] of [
    [director, "director", "待总监审批"], [hr, "hr", "待人力核验"], [principal, "principal", "待校长终审"],
  ]) {
    await db.teacherProfile.update({ where: { id: legacy }, data: {
      stage, admissionGate: gate, finalDecisionStatus: "通过",
    } });
    const pass = { teacherId: legacy, gate, decision: "通过", comment: "合成" };
    assert.match((await actor("admissions", "POST", pass, 400)).error, /评分/);
    const batch = await actor("admissions", "POST", { ...pass, teacherIds: [legacy, h0] }, 400);
    assert.equal(batch.processed, 0);
    // 既有逐人提交语义：前一人有效则保留；遇到缺评本人必须停下，不得新增通过记录。
    const mixedPass = { ...pass, teacherIds: [h0, legacy] };
    const stale = await actor("admissions", "POST", {
      ...mixedPass, contexts: { [h0]: { trainingRound: 2, cohortId: target.id } },
    }, 409);
    assert.equal(stale.processed, 0);
    assert.equal((await profile(h0)).stage, stage);
    assert.equal((await actor("admissions", "POST", mixedPass, 400)).processed, 1);
    assert.equal(await db.admissionApproval.count({ where: { teacherId: h0, gate, decision: "通过" } }), 1);
    if (gate === "hr") {
      for (const decision of ["退回补资料", "核验备注"]) {
        await actor("admissions", "POST", { ...pass, decision });
      }
    } else {
      await actor("admissions", "POST", { ...pass, decision: "核验备注" }, 400);
    }
    assert.equal((await profile(legacy)).stage, stage);
  }
  assert.equal(await db.admissionApproval.count({ where: { teacherId: legacy, decision: "通过" } }), 0);
  assert.equal(await db.careerEvent.count({ where: { teacherId: legacy, kind: "录用" } }), 0);
  assert.equal((await profile(h0)).stage, "待入职");
  assert.equal(await db.careerEvent.count({ where: { teacherId: h0, kind: "录用" } }), 1);
  await principal("admissions", "POST", {
    gate: "principal", teacherId: legacy, decision: "二培", comment: "退回补充训练",
  });
  assert.equal((await profile(legacy)).stage, "二培待分班");
  const stopped = await candidate("H0-stop");
  await qualify(stopped);
  await admit(stopped, { decision: "不通过" }, 200);
  assert.equal((await profile(stopped)).stage, "职前淘汰");

  const batchMate = await candidate("H0-batch");
  await qualify(batchMate);
  const bad = await db.finalExamRecord.create({ data: {
    teacherId: batchMate, ...rubric, teachingForm: "", judgeName: "旧记录", grade: "B+", result: "通过",
  } });
  await admit(batchMate);
  await assertNoDecision(batchMate);
  await score(batchMate);
  assert.equal((await admit(j, { teacherIds: [j, batchMate] }, 200)).processed, 2);
  assert.equal((await profile(j)).stage, "待总监审批");
  assert.equal((await profile(batchMate)).stage, "待总监审批");
  assert.equal((await db.finalExamRecord.findUniqueOrThrow({ where: { id: bad.id } })).teachingForm, "");

  // 同轮调期：旧期评分不能在新期使用，重新评分也不能覆盖旧期。
  const moved = await candidate("H0-moved");
  await qualify(moved);
  const first = await score(moved);
  const other = await db.cohort.create({ data: {
    name: "审计调入期", startDate: "2026-12-15", endDate: "2026-12-18",
  } });
  await hr("teachers/" + moved, "PATCH", { action: "update_profile", cohortId: other.id }, 409);
  assert.equal((await profile(moved)).cohortId, target.id);
  await training("preservice", "POST", { action: "transfer_cohort", teacherId: moved, cohortId: other.id });
  await qualify(moved);
  const admissionCard = async () => (await trainer("admissions")).trainerQueue.find(t => t.id === moved);
  assert.equal((await admissionCard()).hasCurrentScore, false);
  await admit(moved);
  await score(moved, { cohortId: target.id }, 409);
  await trainer("final-exam?id=" + first.record.id, "DELETE", undefined, 400);
  await assertNoDecision(moved);
  const second = await score(moved, { cohortId: other.id, teachingForm: "合格" });
  assert.notEqual(second.record.id, first.record.id);
  assert.equal((await db.finalExamRecord.findUniqueOrThrow({ where: { id: first.record.id } })).teachingForm, "优秀");
  const freshCard = await admissionCard();
  assert.equal(freshCard.hasCurrentScore, true);
  assert.deepEqual(freshCard.finalExams.filter(e => e.countsForAdmission).map(e => e.id), [second.record.id]);
  const panel = (await trainer("teachers?cohortId=" + other.id)).teachers.find(t => t.id === moved);
  assert.deepEqual(panel.finalExams.filter(e => e.isCurrent).map(e => e.id), [second.record.id]);
  await admit(moved, { cohortId: other.id }, 200);

  // 旧档本轮有成绩却无原报名，不能在调期后把旧分认领为新期评分。
  const { id, createdAt, updatedAt, ...template } = await profile(stopped);
  const former = await db.teacherProfile.create({ data: {
    ...template, candidateCode: "audit-no-enrollment", name: "合成旧档", stage: "职前培训中",
    admissionGate: "trainer", finalDecisionStatus: "待定", cohortId: target.id,
  } });
  await db.finalExamRecord.create({ data: {
    teacherId: former.id, ...rubric, judgeName: "旧档评委", grade: "B+", result: "通过",
  } });
  await training("preservice", "POST", { action: "transfer_cohort", teacherId: former.id, cohortId: other.id }, 409);
  assert.equal((await profile(former.id)).cohortId, target.id);
  assert.equal(await db.preServiceEnrollment.count({ where:{ teacherId: former.id } }), 0);
  console.log("CHECK H0 资格不抵评分，单批、终试、转岗、在途、调期及撤回补评均已断言");
  console.log("PASS 录用只接受本期本轮完整评委评分，缺评无通过记录，退回补评后可推进");

  await verifySupportClosure({ db, session, director, supervisor, learner, admin, hr });

  const mentor = await session("liujiayi");
  const { mentorProfileId } = await db.user.findUniqueOrThrow({ where: { username: "liujiayi" } });
  // 隔离库保证本例导师有名额，不改变业务上限判断。
  await db.mentorProfile.update({ where: { id: mentorProfileId }, data: { maxCapacity: 20 } });
  const approve = (actor, gate, teacherId, extra = {}) => actor("admissions", "POST", {
    gate, teacherId, decision: "通过", comment: "合成演练", ...extra,
  });
  const submit = teacherId => mentor("probation", "POST", {
    teacherId, step: "mentor_submit", mentorScore: 88, mentorComment: "合成观察",
  });
  const assign = teacherId => director("mentors/assign", "POST", {
    teacherId, mentorId: mentorProfileId, reason: "合成带教",
  });
  const report = teacherId => db.teachingMetrics.create({ data: {
    teacherId, period, uniqueKey: teacherId + "-" + period, teachingComplaints: 0, serviceComplaints: 0,
  } });
  const scores = { businessScore: 85, dailyScore: 85, supervisorComment: "合成核实" };
  const h = await candidate("H1");
  await qualify(h);
  await score(h); // 独立准备有效评分，不借用 H0 的记录。
  for (const [actor, gate] of [[trainer, "trainer"], [director, "director"], [hr, "hr"], [principal, "principal"]]) {
    await approve(actor, gate, h);
  }
  await assign(h);
  await hr("teachers/" + h, "PATCH", { action: "onboard", onboardDate: "2025-02-01" });
  await report(h);
  await verifyProbationDeadline({db,today,teacherId:h,director,supervisor,mentor,learner,admin,scores});

  const prepareOffer = async key => {
    const id = await candidate(key);
    await qualify(id);
    await score(id);
    for (const [actor, gate] of [[trainer, "trainer"], [director, "director"], [hr, "hr"], [principal, "principal"]]) {
      await approve(actor, gate, id);
    }
    await assign(id);
    return id;
  };
  await verifyOfferWithdrawal({db,today,prepareOffer,profile,session,director,hr,admin,supervisor,learner,mentor,mentorProfileId});

  if (!process.argv.includes("--business-audit")) return;
  const a = await candidate("A");
  await qualify(a);
  await score(a, { teachingContent: "合格", teachingForm: "合格", teachingState: "合格" });
  for (const [actor, gate] of [[trainer, "trainer"], [director, "director"], [hr, "hr"], [principal, "principal"]]) {
    await approve(actor, gate, a);
  }
  assert.equal((await profile(a)).stage, "待入职");
  assert.equal(await db.admissionApproval.count({ where: { teacherId: a } }), 4);
  await assign(a);
  await hr("teachers/" + a, "PATCH", { action: "onboard", onboardDate: "2025-02-01" });
  assert.equal((await profile(a)).stage, "项目试用期");
  const path = "teachers/" + a + "/growth";
  const { assignmentId, project, classRole } = (await mentor(path)).practice;
  let revision = 0;
  async function record(actor, kind, fields = {}) {
    const result = await actor(path, "POST", { action: "practice", course: "体验课",
      project, classRole, assignmentId, revision, kind, occurredOn: today, detail: "合成课堂观察", ...fields });
    revision = result.revision;
  }
  const queue = async () => (await supervisor("teachers")).teachers.find(t => t.id === a).practiceQueue;
  await record(mentor, "建议独立试教");
  assert.equal((await queue())[0].waiting, true);
  await record(supervisor, "首次独立授课");
  await record(supervisor, "首次持续带班", { category: "接替班" });
  assert.equal((await queue())[0].visit, true);
  await record(supervisor, "安排支持", { category: "接班回访", owner: "导师", dueDate: today });
  const lastId = async () => (await mentor(path)).practice.events[0].id;
  await record(mentor, "导师反馈", { relatedId: await lastId(), category: "已改善" });
  assert.equal((await queue())[0].owner, "项目");
  await record(supervisor, "复查", { relatedId: await lastId(), category: "已改善" });
  assert.deepEqual(await queue(), []);
  await report(a);
  await submit(a);
  const regular = await supervisor("probation", "POST", {
    teacherId: a, decisionVersion: (await supervisor("teachers/" + a)).teacher.probationDecisionVersion, step: "supervisor_approve", supervisorDecision: "同意转正", ...scores,
  });
  assert.equal(regular.review.status, "已锁定");
  assert.equal((await profile(a)).stage, "独立阶段");
  await director("teachers/" + a, "PATCH", { action: "churn", leaveDate: today });
  assert.equal((await db.user.findUniqueOrThrow({ where: { teacherProfileId: a } })).isActive, false);
  await director("teachers/" + a, "PATCH", { action: "revert_churn", restoreStage: "独立阶段", reason: "误登记" });
  assert.equal((await profile(a)).stage, "独立阶段");
  assert.equal(await db.churnRecord.count({ where: { teacherId: a } }), 0);
  console.log("CHECK A/F 同人建档、分班、特批、评分、四级录用、配对、入职、等课、接班复查、转正、离职及撤销通过");
}

async function verifySupportClosure({ db, session, director, supervisor, learner, admin, hr }) {
  // G：新师能在自己的记录中查到的本轮回复才是结案依据，内部备注仅供跟进。
  const g = (await learner("support-tickets", "POST", supportAttempt({
    category: "首班紧张", content: "合成匿名反馈G", isAnonymous: true,
  }), 201)).ticket;
  const mine = async () => (await learner("support-tickets?mine=1")).tickets.find(t => t.id === g.id);
  const stats = async () => (await director("analytics")).interventionClosure;
  const beforeG = await stats();
  const patch = (data, status = 200) => director("support-tickets", "PATCH", { id: g.id, ...data }, status);
  const close = { status: "已解决", handlerNote: "仅内部G", offlineHelp: true };
  await patch(close, 400);
  await patch({ status: "已解决" }, 400);
  for (const replyToTeacher of [null, "", " \n\t　", "\u200b\u2060", "\u2800", "\u0301", 1, true, ["答复"], {text:"答复"}]) {
    await patch({ ...close, replyToTeacher }, 400);
  }
  const initial = await mine();
  assert.equal(initial.status, "待跟进");
  assert.equal(initial.replyToTeacher, "");
  assert.equal(initial.resolvedAt, null);
  assert.equal((await db.teacherSupportTicket.findUniqueOrThrow({where:{id:g.id}})).handlerNote, "");
  assert.deepEqual(await stats(), beforeG);

  const internal = (await patch({ status: "跟进中", handlerNote: "仅内部G" })).ticket;
  assert.equal(internal.teacherId, "");
  assert.equal(internal.handlerNote, "仅内部G");
  assert.equal((await mine()).handlerNote, "");
  assert.equal((await mine()).replyToTeacher, "");
  assert.equal((await stats()).ticketResolved, beforeG.ticketResolved);
  await patch({ status: "已解决" }, 400);
  await learner("support-tickets", "PATCH", {id:g.id,...close,replyToTeacher:"试图代答"}, 403);
  await supervisor("support-tickets", "PATCH", {id:g.id,...close,replyToTeacher:"试图代答"}, 403);
  await admin("support-tickets", "GET", undefined, 403);
  await admin("support-tickets", "PATCH", {id:g.id,...close,replyToTeacher:"技术管理员代答"}, 403);
  await director("support-tickets?mine=1", "GET", undefined, 403);
  const sender = await patch({ status: "跟进中", replyToTeacher: "  先一起准备家长会  " });
  assert.equal(sender.ticket.teacherId, "");
  assert.equal((await mine()).replyToTeacher, "先一起准备家长会");
  assert.equal((await stats()).ticketResolved, beforeG.ticketResolved);
  await patch({ status: "已解决", replyToTeacher: " " }, 400);
  await patch({ ...close, updatedAt: internal.updatedAt }, 409);
  assert.equal((await mine()).status, "跟进中");
  const done = (await hr("support-tickets", "PATCH", {
    id: g.id, status: "已解决", updatedAt: sender.ticket.updatedAt,
  })).ticket;
  assert.equal(done.teacherId, "");
  assert.ok(done.resolvedAt);
  assert.equal(done.handlerName, sender.ticket.handlerName);
  assert.equal((await mine()).status, "已解决");
  assert.equal((await mine()).replyToTeacher, "先一起准备家长会");
  assert.equal((await stats()).ticketResolved, beforeG.ticketResolved + 1);
  assert.ok(!JSON.stringify(await mine()).includes("仅内部G"));
  const anonymousProfile = (await director("teachers/"+g.teacherId)).teacher;
  assert.ok(!JSON.stringify(anonymousProfile).includes("合成匿名反馈G"));

  // 处理人重开后，上轮公开回复可查，但不得直接沿用；旧页面不能覆盖本轮。
  const reopened = (await patch({ status: "跟进中", replyToTeacher: done.replyToTeacher, updatedAt: done.updatedAt })).ticket;
  assert.equal(reopened.resolvedAt, null);
  assert.equal(reopened.replyToTeacher, "");
  assert.ok((await mine()).content.includes("先一起准备家长会"));
  assert.ok(!JSON.stringify(await mine()).includes("仅内部G"));
  await patch({ ...close, updatedAt: done.updatedAt, replyToTeacher: done.replyToTeacher }, 409);
  await patch(close, 400);
  await patch({ ...close, replyToTeacher: done.replyToTeacher }, 400);
  assert.equal((await stats()).ticketResolved, beforeG.ticketResolved);
  await patch({ ...close, replyToTeacher: "这次先陪你演练一次" });
  assert.equal((await mine()).replyToTeacher, "这次先陪你演练一次");
  assert.equal((await stats()).ticketResolved, beforeG.ticketResolved + 1);

  // 只有本人和获授权的处理人可见回复，允许分享原求助不等于分享对话或内部记录。
  const self = (await learner("teachers/"+g.teacherId)).teacher.supportTickets.find(t => t.id === g.id);
  assert.equal(self.replyToTeacher, "这次先陪你演练一次");
  assert.ok(!JSON.stringify(self).includes("仅内部G"));
  const other = await session("liuwenjing");
  assert.ok(!(await other("support-tickets?mine=1")).tickets.some(t => t.id === g.id));
  await other("teachers/"+g.teacherId, "GET", undefined, 403);
  const shared = (await learner("support-tickets", "POST", supportAttempt({
    category:"备课", content:"同意分享原求助G", hideFromMentor:false,
  }), 201)).ticket;
  await patch({id:shared.id,status:"跟进中",handlerNote:"内部另记G",replyToTeacher:"公开给本人甲"});
  await patch({id:shared.id,status:"已解决",replyToTeacher:"公开给本人乙"});
  const profileTickets = (await supervisor("teachers/"+g.teacherId)).teacher.supportTickets;
  assert.ok(!profileTickets.some(t => t.id === g.id));
  const sharedView = profileTickets.find(t => t.id === shared.id);
  assert.equal(sharedView.content, "同意分享原求助G");
  assert.equal(sharedView.handlerNote, "");
  assert.equal(sharedView.replyToTeacher, "");
  assert.ok(!JSON.stringify(profileTickets).includes("公开给本人"));
  const operatorView = (await director("teachers/"+g.teacherId)).teacher.supportTickets.find(t => t.id === shared.id);
  assert.ok(operatorView.content.includes("公开给本人甲"));
  assert.equal(operatorView.replyToTeacher, "公开给本人乙");
  assert.equal(operatorView.handlerNote, "内部另记G");

  // 合成账号同时兼任处理人时，个人页仍只能拿到本人记录，不返回内部备注。
  const ownRequest = (await other("support-tickets","POST",supportAttempt({
    category:"团队融入", content:"另一位新师的求助", isAnonymous:true,
  }),201)).ticket;
  await patch({id:ownRequest.id,status:"跟进中",handlerNote:"仅供支持团队"});
  const secondUser = await db.user.findUniqueOrThrow({where:{username:"liuwenjing"}});
  try {
    await db.user.update({where:{id:secondUser.id},data:{rolesJson:JSON.stringify(["new_teacher","director"])}});
    assert.ok((await other("support-tickets")).tickets.some(t => t.id === g.id));
    const privateList = (await other("support-tickets?mine=1")).tickets;
    assert.ok(privateList.some(t => t.id === ownRequest.id));
    assert.ok(privateList.every(t => t.teacherId === secondUser.teacherProfileId && !t.handlerNote));
  } finally {
    await db.user.update({where:{id:secondUser.id},data:{rolesJson:secondUser.rolesJson}});
  }

  // 模拟无回复却标记已解决的老数据，不回写历史，也不算作有回复的结案。
  const currentGCount = (await stats()).ticketResolved;
  const oldG = await db.teacherSupportTicket.create({data:{
    teacherId:g.teacherId,category:"旧记录",content:"历史无回复",status:"已解决",resolvedAt:"2001-01-01",handlerNote:"旧备注G",isAnonymous:true,
  }});
  assert.equal((await stats()).ticketResolved, currentGCount);
  assert.equal((await db.teacherSupportTicket.findUniqueOrThrow({where:{id:oldG.id}})).status, "已解决");
  await patch({id:oldG.id,status:"已解决"}, 400);
  const repaired = (await patch({id:oldG.id,status:"已解决",replyToTeacher:"今天一起补上具体安排"})).ticket;
  assert.notEqual(repaired.resolvedAt,"2001-01-01");
  assert.ok(repaired.resolvedAt);
  assert.equal((await stats()).ticketResolved, currentGCount + 1);
  const summary = JSON.stringify(await director("analytics"));
  for (const confidential of ["今天一起补上具体安排","仅内部G","合成匿名反馈G","先一起准备家长会"]) {
    assert.ok(!summary.includes(confidential));
  }
  console.log("CHECK G 纯备注不结案，回复可查才结案，重开须重新回复，匿名、统计与授权边界已断言");
  console.log("PASS 保密求助本轮回复、状态、结案统计、重开与过期操作");
}

async function verifyProbationDeadline({db,today,teacherId,director,supervisor,mentor,learner,admin,scores}) {
  const dateAt = offset => new Date(Date.parse(today) + offset * 86_400_000).toISOString().slice(0,10);
  const revision = t => JSON.stringify([t.status,t.round,t.extendUntil]);
  const form = {teacherId, step:"mentor_submit", mentorScore:88, mentorComment:"合成试教观察"};
  const submit = (extra = {}, expected = 200) => mentor("probation","POST",{...form,...extra},expected);
  const loadReview = () => db.probationReview.findUniqueOrThrow({where:{teacherId}});
  const messages = () => db.notification.count({where:{linkUrl:`/teachers/${teacherId}?tab=probation`}});
  const setDeadline = extendUntil => db.probationReview.update({where:{teacherId},data:{extendUntil}});
  const approval = {teacherId,supervisorDecision:"延期",extendDays:30,...scores};
  assert.equal((await submit()).review.round,1);
  const decision = async actor => (await actor("teachers/"+teacherId)).teacher.probationDecisionVersion;
  approval.decisionVersion=await decision(supervisor);
  // 不是普通退回。主管提请、复核人确认后，才开始延期且只增加一次轮次。
  const pending = (await supervisor("probation","POST",{...approval,step:"supervisor_approve"})).review;
  assert.equal(pending.status,"待复核");
  assert.equal(pending.round,1);
  await submit({},400);
  await supervisor("probation","POST",{...approval,step:"manager_review"},403);
  approval.decisionVersion=await decision(director);
  for (const extendDays of [undefined, null, 0, 1, -7, "30", 91]) {
    await director("probation","POST",{...approval,step:"manager_review",extendDays},400);
  }
  await director("probation","POST",{...approval,step:"manager_review",supervisorDecision:"同意转正",isExcellent:"false"},400);
  const invalidApproval = await director("probation","POST",{...approval,step:"manager_review",extendDays:7.5},400);
  assert.match(invalidApproval.error,/天数/);
  assert.deepEqual(await loadReview(),pending);
  const extended = (await director("probation","POST",{...approval,step:"manager_review"})).review;
  assert.equal(extended.status,"延期观察中");
  assert.equal(extended.round,2);
  assert.equal(extended.extendUntil,dateAt(30));
  assert.equal(extended.extendDays,30);
  const n = await messages();
  const prev = JSON.parse(extended.reviewHistoryJson);
  assert.equal(prev.at(-1).decision,"延期");
  assert.equal(prev.at(-1).round,1);
  assert.match((await submit({},409)).error,/观察/);
  assert.equal((await submit({extendUntil:dateAt(-1),overrideReason:"合成理由",reviewed:true},409)).code,"waiting");
  await director("probation","POST",{...form,overrideReason:"合成理由"},409);
  for (const actor of [learner, admin, supervisor]) await actor("probation","POST",form,403);
  await director("probation","POST",{...approval,step:"manager_review"},400);
  await supervisor("probation","POST",{...approval,step:"supervisor_approve"},400);
  await director("probation","POST",{teacherId,step:"supervisor_return",supervisorComment:"不能绕过观察"},400);
  await admin("probation","POST",{teacherId,step:"admin_unlock",reason:"不是锁定单"},400);
  assert.deepEqual(await loadReview(),extended);
  assert.equal(await messages(),n);

  // 在一次性合成库平移现存日期，实际接口仍取当日北京时间，不接受客户端代填日期。
  const tomorrow = await setDeadline(dateAt(1));
  assert.equal((await submit({},409)).code,"waiting");
  assert.deepEqual(await loadReview(),tomorrow);
  const onDeadline = await setDeadline(today);
  assert.equal((await submit({},409)).code,"waiting");
  assert.deepEqual(await loadReview(),onDeadline);
  for (const badDate of [null,"","2026-02-30","2026-12-1","2026-12-14T16:00:00Z"]) {
    const bad = await setDeadline(badDate);
    assert.equal((await submit({},409)).code,"check_date");
    assert.deepEqual(await loadReview(),bad);
  }
  assert.equal(await messages(),n);
  const ended = await setDeadline(dateAt(-1));
  // 日期已到仍拒绝来自上一张页面的提交；重新核对后才受理本轮。
  assert.match((await submit({reviewVersion:revision(extended)},409)).error,/刷新核对/);
  assert.deepEqual(await loadReview(),ended);
  const result = (await submit({reviewVersion:revision(ended)})).review;
  assert.equal(result.status,"待主管审批");
  assert.equal(result.round,2);
  assert.equal(result.extendUntil,ended.extendUntil);
  assert.equal(result.mentorSubmittedAt,today);
  const history = JSON.parse(result.reviewHistoryJson);
  assert.deepEqual(history.slice(0,-1),prev);
  assert.equal(history.at(-1).step,"延期满轮再提交");
  assert.equal(history.at(-1).round,2);
  assert.ok(await messages() > n);
  const after = await messages();
  await submit({reviewVersion:revision(ended)},409);
  assert.deepEqual(await loadReview(),result);
  assert.equal(await messages(),after);

  const returned = (await supervisor("probation","POST",{teacherId,decisionVersion:await decision(supervisor),step:"supervisor_return",supervisorComment:"补一条实课观察"})).review;
  assert.equal(returned.status,"已退回重评");
  // 退回重评不是新延期，不因旧字段拦住；保留第 2 轮及前史。
  const oldFields = await setDeadline(dateAt(30));
  const resubmitted = (await submit({reviewVersion:revision(oldFields),mentorComment:"合成补充"})).review;
  assert.equal(resubmitted.status,"待主管审批");
  assert.equal(resubmitted.round,2);
  assert.equal(JSON.parse(resubmitted.reviewHistoryJson).at(-1).step,"导师重新提交");
  assert.equal((await db.teacherProfile.findUniqueOrThrow({where:{id:teacherId}})).stage,"项目试用期");
  console.log("CHECK H1 延期未到期及截止当天不重提，次日可提，缺少可靠截止日须核对；角色、历史、轮次及通知已断言");
  console.log("PASS 延期观察到期判断、待复核、旧页面保护与普通退回重评");
}

async function verifyOfferWithdrawal({db,today,prepareOffer,profile,session,director,hr,admin,supervisor,learner,mentor,mentorProfileId}) {
  const specialist=await session("hanzhiqing");
  const camp=(await director("onboarding-camp","POST",{
    action:"create_camp",name:"D 合成岗前预排",startDate:today,endDate:today,
    schedule:[{dayKey:"dayD",title:"合成预排"}],
  },201)).camp;
  const arr=id=>({action:"enroll_teachers",campId:camp.id,teacherIds:[id]});
  const booking=id=>db.onboardingEnrollment.findUniqueOrThrow({where:{uniqueKey:camp.id+"_"+id}});
  const account=id=>db.user.findUniqueOrThrow({where:{teacherProfileId:id}});
  const explanation="合成：已联系本人，本人明确放弃；仅作回归";
  const request={action:"decline_offer",confirmedByCandidate:true,reason:explanation};
  const finish=(actor,id,data=request,status=200)=>actor("teachers/"+id,"PATCH",data,status);
  const reserved=()=>db.teacherProfile.count({where:{mentorId:mentorProfileId,stage:{in:["待入职","岗前培训中","项目试用期"]}}});
  const metric=async()=> {
    const s=(await director("analytics")).summary;
    return [s.onboardedCount,s.totalChurnRecords,s.shortChurnSample,s.overallTrueShortRate];
  };

  const d=await prepareOffer("D");
  await director("onboarding-camp","POST",arr(d),201);
  const before=await profile(d);
  const approvals=()=>db.admissionApproval.findMany({where:{teacherId:d},orderBy:{id:"asc"}});
  const review=await approvals();
  assert.equal(review.length,4);
  const originalCareer=await db.careerEvent.findMany({where:{teacherId:d},orderBy:{id:"asc"}});
  assert.equal(before.stage,"待入职");
  assert.equal(before.onboardDate,null);
  const snapshot=await booking(d);
  assert.equal(snapshot.status,"在营");
  assert.equal((await specialist("teachers/"+d)).teacher.canWithdrawOffer,true);
  assert.equal((await hr("teachers/"+d)).teacher.canWithdrawOffer,true);
  const { id: copiedId, createdAt: copiedAt, updatedAt: copiedUpdate, ...legacyFields } = before;
  const unverified = await db.teacherProfile.create({data:{...legacyFields,
    name:"合成未核对终审旧档",candidateCode:"D-without-proof",mentorId:null,mentorName:"",
  }});
  assert.match((await finish(hr,unverified.id,request,409)).error,/终审通过/);
  assert.equal((await profile(unverified.id)).stage,"待入职");
  const deniedImport = await admin("import","POST",{importType:"candidates",rows:[{
    候选人编号:"D-import-attempt",姓名:"不支持直接导入放弃",当前阶段:"已放弃入职",
  }]});
  assert.equal(deniedImport.inserted,0);
  assert.equal(deniedImport.skippedInvalid,1);
  for(const disallowed of [admin,director,supervisor,learner,mentor]){
    const outcome=await disallowed("teachers/"+d,"PATCH",request,[403,404]);
    assert.ok([403,404].includes(outcome.status));
  }
  const active=await account(d);
  assert.equal(active.isActive,true);
  assert.equal(active.role,"new_teacher");
  const activation=await admin("users","PATCH",{action:"issue_activation",id:active.id});
  for(const reason of ["","　\u200b",true,"过".repeat(301)]) await finish(specialist,d,{...request,reason},400);
  await finish(hr,d,{...request,confirmedByCandidate:false},400);
  await finish(director,d,{stage:"已放弃入职"},409);
  assert.deepEqual(await profile(d),before);
  assert.equal((await booking(d)).status,"在营");
  const n=await reserved();
  const analytics=await metric();
  const result=await finish(specialist,d);
  assert.equal(result.teacher.stage,"已放弃入职");
  assert.equal(result.teacher.admissionGate,"approved");
  assert.equal(result.teacher.onboardDate,null);
  assert.equal(result.teacher.mentorId,null);
  assert.equal(result.releasedBookings,1);
  assert.equal(result.releasedMentor,true);
  assert.equal(result.account,"disabled");
  assert.equal((await account(d)).isActive,false);
  assert.equal((await booking(d)).id,snapshot.id);
  assert.equal((await booking(d)).status,"已取消预排");
  assert.equal((await booking(d)).attendanceJson,snapshot.attendanceJson);
  assert.equal(await reserved(),n-1);
  assert.deepEqual(await approvals(),review);
  assert.equal(await db.finalExamRecord.count({where:{teacherId:d}}),1);
  assert.equal(await db.churnRecord.count({where:{teacherId:d}}),0);
  assert.deepEqual(await metric(),analytics);
  const career=await db.careerEvent.findMany({where:{teacherId:d},orderBy:{id:"asc"}});
  assert.deepEqual(career.slice(0,-1),originalCareer);
  assert.equal(career.at(-1).kind,"放弃入职");
  const detail=(await hr("teachers/"+d)).teacher.offerWithdrawal;
  assert.equal(detail.reason,explanation);
  assert.equal(detail.date,today);
  assert.equal((await director("teachers/"+d)).teacher.offerWithdrawal,null);
  assert.equal((await director("audit?action=decline_offer")).logs.length,0);
  assert.ok(!JSON.stringify(await director("admissions")).includes(explanation));
  const history=(await director("admissions")).history.find(t=>t.id===d);
  assert.equal(history.stage,"已放弃入职");
  assert.equal(history.admissionApprovals.length,4);
  const staff=(await hr("teachers")).teachers.find(t=>t.id===d);
  assert.equal(staff.stage,"已放弃入职");
  assert.ok(!JSON.stringify(staff).includes(explanation));
  await finish(hr,d,request,409);
  await finish(hr,d,{action:"onboard",onboardDate:today},400);
  await finish(director,d,{stage:"待入职"},409);
  await finish(director,d,{action:"churn",leaveDate:today},400);
  await director("teachers/"+d,"DELETE",undefined,400);
  await director("mentors/assign","POST",{teacherId:d,mentorId:mentorProfileId},409);
  await director("probation","POST",{teacherId:d,step:"mentor_submit",mentorScore:90},409);
  await admin("users","PATCH",{id:active.id,isActive:true},409);
  await admin("users","PATCH",{action:"issue_activation",id:active.id},409);
  await admin("auth/activate","POST",{username:active.username,code:activation.code,password:"Synthetic-D-Only!2026"},400);
  await director("onboarding-camp","POST",arr(d),400);
  for (const details of [
    {action:"mark_attendance",dayKey:"dayD",status:"已签到"},
    {action:"add_points",category:"出勤打卡",points:5},
    {action:"redeem_item",itemKey:"pass_card"},
    {action:"create_observation",observedTeacher:"合成导师"},
    {action:"submit_contest_score",demoScore:90,serviceScore:90},
  ]) await director("onboarding-camp","POST",{campId:camp.id,teacherId:d,...details},409);
  for(const status of ["已结营","进行中"]) await director("onboarding-camp","PATCH",{action:"update_camp",campId:camp.id,status});
  assert.equal((await booking(d)).status,"已取消预排");
  const activeCamp=await director("onboarding-camp?campId="+camp.id);
  for (const rows of [activeCamp.enrollments,activeCamp.personalLeaderboard,activeCamp.eligibleTeachers])
    assert.ok(!rows.some(e=>e.teacherId===d || e.id===d));
  assert.equal(await db.sensitiveAuditLog.count({where:{targetId:d,action:"decline_offer"}}),1);

  const used=await prepareOffer("D-activity");
  await director("onboarding-camp","POST",arr(used),201);
  await director("onboarding-camp","POST",{action:"mark_attendance",campId:camp.id,teacherId:used,dayKey:"dayD",status:"已签到",reason:"核对当天签到"});
  const usedBefore=await profile(used);
  const usedAccount=await account(used);
  const usedBooking=await booking(used);
  assert.match((await finish(hr,used,request,409)).error,/参与记录/);
  assert.deepEqual(await profile(used),usedBefore);
  assert.deepEqual(await account(used),usedAccount);
  assert.deepEqual(await booking(used),usedBooking);
  assert.equal(await db.onboardingPointLog.count({where:{teacherId:used}}),1);
  assert.equal(await db.sensitiveAuditLog.count({where:{targetId:used,action:"decline_offer"}}),0);
  // 真实办理入职后也不能混当放弃入职。
  await hr("teachers/"+used,"PATCH",{action:"onboard",onboardDate:today});
  await finish(specialist,used,request,409);

  const shared=await prepareOffer("D-shared");
  const sharedId=(await account(shared)).id;
  const enabledShared=await db.user.update({where:{id:sharedId},data:{rolesJson:JSON.stringify(["new_teacher","project_supervisor"])}});
  assert.equal((await finish(hr,shared)).account,"unchanged");
  assert.deepEqual(await account(shared),enabledShared);

  // 合成并发：同一个档案只允许真正入职与放弃登记其中之一；不允许两条结果同时生效。
  const race=await prepareOffer("D-race");
  await director("onboarding-camp","POST",arr(race),201);
  const outcomes=await Promise.all([
    finish(hr,race,request,[200,409]),
    finish(specialist,race,{action:"onboard",onboardDate:today},[200,400,409]),
  ]);
  assert.equal(outcomes.filter(o=>o.status===200).length,1);
  const ending=await profile(race), row=await booking(race);
  if (ending.stage==="已放弃入职") {
    assert.equal(ending.onboardDate,null);
    assert.equal(row.status,"已取消预排");
    assert.equal((await account(race)).isActive,false);
  } else {
    assert.equal(ending.stage,"岗前培训中");
    assert.equal(ending.onboardDate,today);
    assert.equal(row.status,"在营");
    assert.equal((await account(race)).isActive,true);
  }
  const attendanceRace=await prepareOffer("D-attendance-race");
  await director("onboarding-camp","POST",arr(attendanceRace),201);
  const raceResponse=await Promise.all([
    finish(specialist,attendanceRace,request,[200,409]),
    director("onboarding-camp","POST",{action:"mark_attendance",campId:camp.id,teacherId:attendanceRace,dayKey:"dayD",status:"已签到",reason:"核对当天签到"},[200,409]),
  ]);
  assert.equal(raceResponse.filter(o=>o.status===200).length,1);
  const attendanceResult=await booking(attendanceRace);
  if ((await profile(attendanceRace)).stage==="已放弃入职") {
    assert.equal(attendanceResult.status,"已取消预排");
    assert.equal(await db.onboardingPointLog.count({where:{teacherId:attendanceRace}}),0);
  } else {
    assert.equal(attendanceResult.status,"在营");
    assert.equal(await db.onboardingPointLog.count({where:{teacherId:attendanceRace}}),1);
  }
  console.log("CHECK D 录用后未入职本人放弃、专员与主管登记、保留审批、仅释放未使用预排和关联专属账号");
  console.log("PASS 放弃入职记录、权限和隐私、岗前防误恢复、参与边界和入职并发互斥");
}
