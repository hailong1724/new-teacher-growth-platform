import assert from "node:assert/strict";

export async function verifyPreserviceContinuity({ db, learner, training, session }) {
  const user = await db.user.findUniqueOrThrow({ where: { username: "linxiaoqing" } });
  const teacherId = user.teacherProfileId;
  assert.ok(teacherId);
  const profile = () => db.teacherProfile.findUniqueOrThrow({ where: { id: teacherId } });
  const sourceData = {name:"合成职前原期",businessLine:"双语故事",startDate:"2026-12-01",endDate:"2026-12-31",status:"进行中"};
  const from = await db.cohort.create({data:sourceData});
  const to = await db.cohort.create({data:{...sourceData,name:"合成职前调入期"}});
  await db.teacherProfile.update({where:{id:teacherId},data:{stage:"待入营", campStatus:"待确认", cohortId:null, trainingRound:1, pendingTransferProject:"", admissionGate:"trainer"}});
  const post = (who, action, rest={}, expected=200) => who("preservice","POST",{action,...rest},expected);
  await post(training,"batch_enroll",{teacherIds:[teacherId],cohortId:from.id});
  assert.equal((await profile()).campStatus,"已报到");
  const key = c => teacherId+"_"+c.id+"_1";
  const enrollment = c => db.preServiceEnrollment.findUniqueOrThrow({where:{uniqueKey:key(c)}});
  const source = await enrollment(from);
  const leave = (await post(learner,"submit_leave",{cohortId:from.id,trainingRound:1,leaveDate:"2026-12-16",reason:"合成请假"},201)).leave;
  const entry = (await post(learner,"submit_reflection",{cohortId:from.id,trainingRound:1,courseTitle:"合成课程",content:"合成心得"},201)).submission;
  assert.equal(leave.enrollmentId,source.id);
  assert.equal(entry.enrollmentId,source.id);
  const mentor = await session("liujiayi");
  const unrelatedTrainer = await session("gaoleran");
  await post(mentor,"review_leave",{id:leave.id,status:"已批准"},403);
  await post(unrelatedTrainer,"review_leave",{id:leave.id,status:"已批准"},404);
  const targets = await db.notification.findMany({where:{eventType:"preservice_leave",title:{contains:"2026-12-16"}}});
  assert.ok(targets.length > 0);
  assert.ok(targets.every(n=>!n.body.includes("合成请假") && !n.title.includes("合成请假")));
  await post(training,"review_leave",{id:leave.id},400);
  const approval = (await post(training,"review_leave",{id:leave.id,status:"已批准",reviewerNote:"合成备注"})).leave;
  assert.equal(approval.status,"已批准");
  const notified = await db.notification.count();
  await post(training,"review_leave",{id:leave.id,status:"已驳回"},409);
  assert.equal(await db.notification.count(),notified);
  assert.equal((await db.leaveRequest.findUniqueOrThrow({where:{id:leave.id}})).status,"已批准");
  const reviewed = (await post(training,"review_reflection",{id:entry.id,reviewerComment:"合成评语"})).submission;
  assert.equal(reviewed.reviewerComment,"合成评语");
  await post(training,"review_reflection",{id:entry.id,reviewerComment:" "},400);
  await post(training,"review_reflection",{id:entry.id,reviewerComment:"过期草稿"},409);
  const same = await post(training,"review_reflection",{id:entry.id,reviewerComment:"合成评语"});
  assert.equal(same.unchanged,true);
  assert.equal(same.submission.reviewedAt,reviewed.reviewedAt);
  const revised = await post(training,"review_reflection",{id:entry.id,previousComment:reviewed.reviewerComment,
    previousReviewedAt:reviewed.reviewedAt,reviewerComment:"明确修改后的批注"});
  assert.equal(revised.submission.reviewerComment,"明确修改后的批注");
  await post(training,"transfer_cohort",{teacherId,sourceCohortId:from.id,cohortId:to.id,trainingRound:1});
  assert.equal((await enrollment(from)).status,"请假调期");
  assert.equal((await profile()).cohortId,to.id);
  const dest = await enrollment(to);
  assert.notEqual(dest.id,source.id);
  const beforeStale = [await db.leaveRequest.count({where:{teacherId}}), await db.preServiceSubmission.count({where:{teacherId}}), await db.notification.count()];
  const stale = {cohortId:from.id, trainingRound:1};
  const staleLeave = await post(learner,"submit_leave",{...stale,leaveDate:"2026-12-21",reason:"调期前打开的表单"},[201,409]);
  const staleReflection = await post(learner,"submit_reflection",{...stale,courseTitle:"调期前表单",content:"调期前打开的表单"},[201,409]);
  assert.deepEqual([staleLeave.status,staleReflection.status],[409,409],"调期前的两类表单不得写入新期");
  await post(learner,"submit_reflection",{cohortId:to.id,trainingRound:2,courseTitle:"错轮合成",content:"未切轮不可写"},409);
  await post(learner,"submit_leave",{leaveDate:"2026-12-21",reason:"旧版本没有期次"},409);
  assert.deepEqual([await db.leaveRequest.count({where:{teacherId}}), await db.preServiceSubmission.count({where:{teacherId}}), await db.notification.count()],beforeStale);
  const waiting = (await post(learner,"submit_leave",{cohortId:to.id,trainingRound:1,leaveDate:"2026-12-17",reason:"调入新期后的合成请假"},201)).leave;
  assert.equal(waiting.enrollmentId,dest.id);
  await post(training,"drop_out",{teacherId,sourceCohortId:to.id,trainingRound:1,reason:"合成退营"});
  assert.equal((await enrollment(to)).status,"退营");
  assert.equal((await db.user.findUniqueOrThrow({where:{id:user.id}})).isActive,false);
  await post(training,"restore_dropout",{teacherId,sourceCohortId:to.id,trainingRound:1});
  assert.equal((await enrollment(to)).status,"已入营");
  assert.equal((await profile()).stage,"职前培训中");
  assert.equal((await db.user.findUniqueOrThrow({where:{id:user.id}})).isActive,true);
  await session("linxiaoqing");
  const sourceView = await training("preservice?cohortId="+from.id);
  const destView = await training("preservice?cohortId="+to.id);
  const unrelatedView = await unrelatedTrainer("preservice?cohortId="+from.id);
  assert.ok(!unrelatedView.leaveRequests.some(l=>l.id===leave.id));
  assert.ok(!unrelatedView.submissions.some(s=>s.id===entry.id));
  assert.ok(sourceView.leaveRequests.some(l=>l.id===leave.id && l.status==="已批准"), "已调期学员的旧请假应留在原期");
  assert.ok(sourceView.submissions.some(s=>s.id===entry.id && s.reviewerComment==="明确修改后的批注"));
  assert.ok(!destView.leaveRequests.some(l=>l.id===leave.id));
  assert.ok(!destView.submissions.some(s=>s.id===entry.id));
  assert.ok(destView.leaveRequests.some(l=>l.id===waiting.id));
  const legacy = await db.leaveRequest.create({data:{teacherId,leaveDate:"2026-12-18",reason:"缺期次的合成旧记录"}});
  assert.ok(!(await training("preservice?cohortId="+to.id)).leaveRequests.some(l=>l.id===legacy.id));
  assert.ok((await training("preservice")).leaveRequests.some(l=>l.id===legacy.id));
  assert.equal((await enrollment(from)).id,source.id);
  assert.equal((await enrollment(to)).id,dest.id);
  const before = [
    await db.leaveRequest.count({where:{teacherId}}),
    await db.preServiceSubmission.count({where:{teacherId}}),
    await db.notification.count(),
  ];
  await db.teacherProfile.update({where:{id:teacherId}, data:{stage:"项目试用期"}});
  const afterExit = await post(learner,"submit_leave",{cohortId:to.id,trainingRound:1,leaveDate:"2026-12-19",reason:"越阶段合成提交"},[201,409]);
  await db.teacherProfile.update({where:{id:teacherId}, data:{stage:"职前培训中",cohortId:null}});
  const noEnrollment = await post(learner,"submit_reflection",{cohortId:to.id,trainingRound:1,courseTitle:"无报名",content:"无报名合成提交"},[201,409]);
  assert.deepEqual([afterExit.status,noEnrollment.status],[409,409],
    "职前阶段结束或报名不明的提交不应写入");
  assert.deepEqual([
    await db.leaveRequest.count({where:{teacherId}}),
    await db.preServiceSubmission.count({where:{teacherId}}),
    await db.notification.count(),
  ],before);

  console.log("PASS R04 合成职前报到、请假与心得、审批、调期、退营恢复、历史归属");
}
