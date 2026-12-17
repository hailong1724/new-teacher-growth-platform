import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";

export const dossierTestPassword = "DossierFixture-only-2026";
const passwordHash = () => {
  const salt = randomBytes(16).toString("hex");
  return "scrypt$" + salt + "$" + scryptSync(dossierTestPassword, salt, 64).toString("hex");
};

const project = "宝贝素养", outsideProject = "双语故事";
const marker = "S1_SYNTHETIC_PRIVATE_ONLY";
const day = offset => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0,10);

export async function makeDossierInteractionCases(db) {
  // By construction only the test runner gives db. Standalone runs use a fresh guarded local database.
  assert.equal((await db.systemConfig.findUnique({where:{id:"default"}}))?.webhookEnabled ?? false,false);
  const cohort = await db.cohort.findFirstOrThrow({ select: { id: true } });
  const mentor = await db.mentorProfile.create({ data: { name: "S1 合成导师", project } });
  const data = {
    name: "", age: 22, gender: "女", hometown: "合成", university: "合成学校", schoolTag: "普通本科",
    education: "本科", major: "英语", majorCategory: "语言专业", graduationYear: 2025, certStatus: "已持证",
    channel: "校招", project, classRole: "主班", stage: "项目试用期", onboardDate: day(24), cohortId: cohort.id,
    mentorId: mentor.id, mentorName: mentor.name, priorBackground: marker, commStyleSummary: marker,
  };
  const create = (label, extras) => db.teacherProfile.create({ data: {
    ...data, name: "S1 合成" + label, candidateCode: "S1-FIXTURE-" + label, ...extras,
    enrollments: { create: { uniqueKey: "S1-ENROLL-" + label, cohortId: cohort.id, round: 1, status: "完成",
      createdAt: new Date(day(35) + "T03:00:00Z") } },
  } });
  const [evidenced, noOpportunity, waiting, transfer] = await Promise.all([
    create("已观察"), create("未录到机会", { mentorId: null, mentorName: "不应成为指派人的占位" }),
    create("实际授课待补观察"), create("已转入", { pendingTransferProject: outsideProject }),
  ]);
  const role = (suffix, role, teachers = [], extra) => db.user.create({ data: {
    username: "fixture-s1-" + suffix, password: passwordHash(), name: "S1 " + suffix, role,
    rolesJson: JSON.stringify([role]), projectsJson: JSON.stringify(teachers), project: teachers[0] ?? "", ...extra,
  }});
  const [scope, outside, assigned, own, trainer] = await Promise.all([
    role("scoped", "project_supervisor", [project]), role("outside", "project_supervisor", [outsideProject]),
    role("mentor", "mentor", [project], { mentorProfileId: mentor.id }),
    role("own", "new_teacher", [project], { teacherProfileId: evidenced.id }), role("trainer", "trainer", [project]),
  ]);
  const exam = (teacherId, createdAt = new Date(day(28) + "T03:00:00Z"), drawGroup = project) =>
    db.finalExamRecord.create({ data: { teacherId, round: 1, drawGroup, judgeName: "S1 合成评委",
      examRole: "主班", teachingContent: "优秀", teachingForm: "合格", teachingState: "合格",
      grade: "A", result: "通过", improvements: marker, strengths: marker, createdAt } });
  const practice = (teacherId, occurredOn, proj = project) =>
    db.practiceEvent.create({ data: { teacherId, project: proj, classRole: "主班", course: "常规课",
      kind: "首次真实授课", occurredOn, revision: 1, actorId: scope.id, actorName: scope.name, detail: marker } });
  const observation = (teacherId, logDate, scenarioSimulated = false) => db.mentorshipLog.create({ data: {
    teacherId, logType: "线下督课", courseLevel: "常规课", authorId: assigned.id, authorName: assigned.name, logDate,
    scenarioSimulated, strengths: marker, improvements: marker, mentorReply: marker,
    observation: { create: { project, classRole: "主班", dimension: "课堂组织", setting: "共同授课", level: "提示后完成", evidence: marker } },
  } });
  await Promise.all([
    exam(evidenced.id), exam(noOpportunity.id, new Date(day(28) + "T03:00:00Z"), "素养综合组"), exam(transfer.id),
    practice(evidenced.id, day(20)), practice(waiting.id, day(16)), practice(transfer.id, day(19)),
    observation(evidenced.id, day(17)), observation(waiting.id, day(12), true), observation(noOpportunity.id, day(19), true),
    observation(transfer.id, day(15)),
    db.careerEvent.create({ data: { teacherId: transfer.id, kind: "归属变更", occurredOn: day(10),
      project, classRole: "主班", priorProject: outsideProject, actorId: scope.id, source: "fixture" } }),
    db.preServiceScore.create({ data: { teacherId: noOpportunity.id, day1Video: 5, day2Video: 5, totalPoints: 55,
      first4WeeksFocus: "合成既有四周重点" } }),
  ]);
  return { evidenced, noOpportunity, waiting, transfer, scope, outside, assigned, own, trainer, marker };
}

export async function verifyDossierInteraction({db, session, director, hr}) {
  const cases = await makeDossierInteractionCases(db);
  const { evidenced, noOpportunity, waiting, transfer, scope, outside, assigned, own, trainer } = cases;
  const path = t => "teachers/" + t.id;
  const lookup = async (get, t) => (await get(path(t))).teacher;
  const good = (await lookup(director, evidenced)).dossierInteraction;
  assert.deepEqual(good, { version: 1, exam: { recordedOn: day(28) },
    classroom: { state: "observation_recorded", observedOn: day(17), course: "常规课", setting: "共同授课", level: "提示后完成" },
    mentor: "S1 合成导师" });
  assert.ok(!JSON.stringify(good).includes(marker));
  assert.equal((await lookup(director, noOpportunity)).dossierInteraction.classroom.state, "opportunity_unverified");
  assert.equal((await lookup(director, noOpportunity)).dossierInteraction.mentor, null);
  assert.equal((await lookup(director, noOpportunity)).dossierInteraction.exam, null);
  assert.equal((await lookup(director, waiting)).dossierInteraction.classroom.state, "awaiting_observation");
  const transferred = (await lookup(director, transfer)).dossierInteraction;
  assert.equal(transferred.classroom.state, "opportunity_unverified");
  assert.equal(transferred.exam, null);
  assert.deepEqual((await lookup(await session(scope.username,dossierTestPassword), evidenced)).dossierInteraction, good);
  assert.deepEqual((await lookup(await session(assigned.username,dossierTestPassword), evidenced)).dossierInteraction, good);
  assert.equal((await lookup(await session(own.username,dossierTestPassword), evidenced)).dossierInteraction, undefined);
  assert.equal((await lookup(await session(trainer.username,dossierTestPassword), evidenced)).dossierInteraction, undefined);
  assert.equal((await lookup(hr, evidenced)).dossierInteraction, undefined);
  const foreign = await session(outside.username,dossierTestPassword);
  await foreign(path(evidenced), "GET", undefined, 403);
  assert.equal((await lookup(foreign, transfer)).dossierInteraction, undefined);
  console.log("PASS 低幼互动观察摘要：模拟/真课、未记录机会、待补观察、转项目与原有角色范围");
  return cases;
}
