import assert from "node:assert/strict";

export async function verifyTerminalDossier({ db, director, hr, admin, base }) {
  const first = await db.cohort.create({ data: { name: "小结合成当前期", startDate: "2026-06-01", endDate: "2026-06-03" } });
  const previous = await db.cohort.create({ data: { name: "小结合成旧期", startDate: "2026-05-01", endDate: "2026-05-03" } });
  const at = day => new Date(Date.UTC(2026, 5, day));
  const { id } = await db.teacherProfile.create({ data: {
    name: "小结合成新师", candidateCode: "terminal-dossier-test", channel: "合成", project: "双语故事",
    gender: "未提供", age: 23, hometown: "合成", university: "合成", schoolTag: "待补录",
    education: "本科", major: "合成", majorCategory: "待补录", graduationYear: 2026, certStatus: "无教资",
    cohortId: first.id, stage: "待总监审批", trainingRound: 2, finalDecisionStatus: "通过",
  } });
  const enrollment = await db.preServiceEnrollment.create({ data: {
    teacherId: id, cohortId: first.id, round: 2, uniqueKey: id + "_summary",
    status: "完成", createdAt: at(1), scoresJson: '{"exercise":0}', totalPoints: 0,
  } });
  const judge = {
    teacherId: id, round: 2, judgeName: "小结合成评委",
    teachingContent: "合格", teachingForm: "合格", teachingState: "合格",
    grade: "B", result: "通过", strengths: "原始评语", overrideReason: "内部评分说明", createdAt: at(2),
  };
  await db.finalExamRecord.create({ data: { ...judge, round: 1, strengths: "旧期不要出现在小结" } });
  const mark = await db.finalExamRecord.create({ data: judge });
  const approval = await db.admissionApproval.create({ data: {
    teacherId: id, enrollmentId: enrollment.id, round: 2, gate: "trainer", decision: "通过",
    comment: "内部审批备注", actorId: "合成", actorName: "合成", actorRole: "合成", createdAt: at(3),
  } });
  const endpoint = "teachers/" + id;
  const read = async () => (await director(endpoint)).teacher.terminalDossier;
  // 不用旧汇总推断实得分。无方案时待核验；同一报名的明细与方案可完整核对后，实得 0 仍是 0。
  assert.equal((await read()).points, null);
  const scheme = await db.preServiceTemplate.create({data:{
    name: "小结评分核对", passMode: "none",
    itemsJson: JSON.stringify([{code:"exercise",label:"练习",maxScore:5,defaultScore:5}]),
  }});
  await db.cohort.update({where:{id:first.id},data:{templateId:scheme.id}});
  const current = await read();
  assert.equal(current.conclusion.decision, "通过");
  assert.equal(current.points, 0);
  assert.deepEqual(current.marks.map(row => row.strengths), ["原始评语"]);
  assert.doesNotMatch(JSON.stringify(current), /旧期不要|内部审批|内部评分/);
  assert.equal((await hr(endpoint)).teacher.terminalDossier, undefined);
  await admin(endpoint, "GET", undefined, 403);
  assert.equal((await fetch(base + "/api/" + endpoint)).status, 401);
  const login = await fetch(base + "/api/auth/login", { method: "POST",
    body: JSON.stringify({ username: "peiweisen", password: "123456" }) });
  assert.equal(login.status, 200);
  const page = await fetch(base + "/teachers/" + id, {
    headers: { cookie: login.headers.get("set-cookie").split(";")[0] },
  });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /teacher/i);
  await db.finalExamRecord.update({ where: { id: mark.id }, data: { strengths: "更正后的评语" } });
  assert.deepEqual((await read()).marks.map(row => row.strengths), ["更正后的评语"]);
  await db.admissionApproval.update({ where: { id: approval.id }, data: { enrollmentId: null } });
  assert.equal((await read()).conclusion, null);
  await db.teacherProfile.update({ where: { id }, data: { pendingTransferProject: "宝贝素养" } });
  assert.deepEqual(await read(), { status: "unverified" });
  await db.teacherProfile.update({ where: { id }, data: { pendingTransferProject: "", cohortId: previous.id } });
  assert.deepEqual(await read(), { status: "unverified" });
  console.log("PASS 新师档案终试小结：权限、归属、正式结论、缺评和原文更正");
}
