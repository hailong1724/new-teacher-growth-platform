import assert from "node:assert/strict";
import test from "node:test";
import { buildDossierInteraction, dossierInteractionVisible } from "../src/lib/dossier-interaction";

const project = "宝贝素养", classRole = "主班", today = "2026-12-15";
const date = (d: string) => new Date(d + "T04:00:00.000Z");
const exam = {
  drawGroup: project, examRole: classRole, round: 2, createdAt: date("2026-11-20"),
  judgeName: "合成评委", teachingContent: "优秀", teachingForm: "合格", teachingState: "合格",
  improvements: "不能出现在摘要的原始评语", result: "通过",
};
const profile = {
  id: "s1", project, classRole, stage: "项目试用期", onboardDate: "2026-11-21",
  cohortId: "current", trainingRound: 2, mentorId: "m",
  mentor: { name: "合成导师", project },
  enrollments: [{ cohortId: "current", round: 2, status: "完成", createdAt: date("2026-11-03"), updatedAt: date("2026-11-20") }],
  finalExams: [exam],
};
const live = {
  id: "real", relatedId: "", kind: "首次真实授课", occurredOn: "2026-11-25",
  category: "", dueDate: "", owner: "", project, classRole, course: "常规课", revision: 1,
};
const checked = {
  courseLevel: "常规课", logDate: "2026-11-28", createdAt: date("2026-11-28"), authorId: "staff",
  logType: "线下督课", scenarioSimulated: false,
  observation: { project, classRole, dimension: "课堂组织", setting: "共同授课", level: "提示后完成", evidence: "不得出现在摘要的原始依据" },
};

test("有可核对模拟和实际课堂观察时只投影结构化状态，不认定专项通过", () => {
  const result = buildDossierInteraction(profile, undefined, [live], [checked], today);
  assert.deepEqual(result, { version: 1, exam: { recordedOn: "2026-11-20" },
    classroom: { state: "observation_recorded", observedOn: "2026-11-28", course: "常规课", setting: "共同授课", level: "提示后完成" },
    mentor: "合成导师" });
  for (const token of ["不得", "不能", "通过", "优秀", "合格", "staff", "source", "URL", "score"]) {
    assert.ok(!JSON.stringify(result).includes(token));
  }
});

test("磨课、试教建议、模拟标记和未来课程不成为已核验的授课机会", () => {
  for (const variation of [[{ ...live, kind: "建议独立试教" }], [{ ...live, occurredOn: "2026-12-19" }], []]) {
    const result = buildDossierInteraction(profile, undefined, variation, [checked], today);
    assert.deepEqual(result.classroom, { state: "opportunity_unverified" });
    assert.ok(result.exam);
  }
});

test("已有实际课堂，但模拟、不同课型、待观察和预警不成为课堂观察证据", () => {
  const invalid = [
    { ...checked, scenarioSimulated: true }, { ...checked, logType: "AI督课预警" },
    { ...checked, courseLevel: "一对一" }, { ...checked, authorId: "" },
    { ...checked, observation: { ...checked.observation, level: "待观察" } },
    { ...checked, observation: { ...checked.observation, setting: "模拟磨课" } },
    { ...checked, observation: { ...checked.observation, dimension: "家长沟通" } },
    { ...checked, logDate: "2026-11-23" },
  ];
  assert.deepEqual(buildDossierInteraction(profile, undefined, [live], invalid, today).classroom,
    { state: "awaiting_observation", taughtOn: "2026-11-25" });
});

test("撤销实际事件后，同一条观察不会继续冒充已核验课堂", () => {
  const cancellation = { ...live, id: "remove", kind: "撤销", relatedId: live.id, revision: 2 };
  assert.equal(buildDossierInteraction(profile, undefined, [live, cancellation], [checked], today).classroom.state, "opportunity_unverified");
});

test("排除调期前、季度旧轮、笼统抽签组、不同岗位和未成形打分", () => {
  const shifted = { ...profile, enrollments: [...profile.enrollments.map(e => ({
    ...e, createdAt: date("2026-11-21"),
  })), { cohortId: "old", round: 2, status: "请假调期", createdAt: date("2026-11-03"), updatedAt: date("2026-11-21") }] };
  const admissions = [exam, { ...exam, round: 1, createdAt: date("2026-11-22") },
    { ...exam, drawGroup: "素养综合组", createdAt: date("2026-11-22") },
    { ...exam, examRole: "配班", createdAt: date("2026-11-22") },
    { ...exam, teachingState: "", createdAt: date("2026-11-22") }];
  assert.equal(buildDossierInteraction({ ...profile, enrollments: [] }, undefined, [], [], today).exam, null);
  assert.equal(buildDossierInteraction({ ...profile, finalExams: [{ ...exam, createdAt: date("2026-11-01") }] }, undefined, [], [], today).exam, null);
  assert.equal(buildDossierInteraction({ ...shifted, finalExams: admissions }, undefined, [], [], today).exam, null);
  assert.deepEqual(buildDossierInteraction({ ...shifted, finalExams: [...admissions, {
    ...exam, createdAt: date("2026-11-22"), result: "不通过",
  }] }, undefined, [], [], today).exam, { recordedOn: "2026-11-22" });
});

test("换归属不转显旧项目、旧任期同项目、换归属当天和旧导师", () => {
  const change = { project, classRole, occurredOn: "2026-11-26" };
  const wrong = { ...live, project: "双语故事", occurredOn: "2026-11-27" };
  const sameDay = { ...live, occurredOn: change.occurredOn };
  const t = { ...profile, mentor: { name: "原来项目的导师", project: "双语故事" } };
  const before = buildDossierInteraction(t, change, [live, wrong, sameDay], [checked], today);
  assert.deepEqual(before, { version: 1, exam: null, classroom: { state: "opportunity_unverified" }, mentor: null });
  const newScope = { ...live, occurredOn: "2026-11-27" };
  const oldRole = { ...checked, observation: { ...checked.observation, classRole: "配班" } };
  assert.equal(buildDossierInteraction(t, change, [newScope], [oldRole], today).classroom.state, "awaiting_observation");
  assert.equal(buildDossierInteraction(t, change, [newScope], [checked], today).classroom.state, "observation_recorded");
});

test("查看卡片复用实际培养范围，不因新师本人、HR 或待接收项目拿到", () => {
  const user = (roles: Parameters<typeof dossierInteractionVisible>[0]["roles"], fields = {}) =>
    ({ roles, projects: [], permissions: [], teacherProfileId: null, mentorProfileId: null, ...fields });
  assert.ok(dossierInteractionVisible(user(["director"]), profile));
  assert.ok(dossierInteractionVisible(user(["project_supervisor"], { projects: [project] }), profile));
  assert.ok(dossierInteractionVisible(user(["mentor"], { mentorProfileId: "m" }), profile));
  assert.equal(dossierInteractionVisible(user(["hr_lead"]), profile), false);
  assert.equal(dossierInteractionVisible(user(["mentor"], { mentorProfileId: "unassigned" }), profile), false);
  assert.equal(dossierInteractionVisible(user(["project_supervisor"], { projects: ["双语故事"] }), profile), false);
  assert.equal(dossierInteractionVisible(user(["new_teacher", "mentor"], { teacherProfileId: "s1", mentorProfileId: "m" }), profile), false);
  assert.equal(dossierInteractionVisible(user(["director"]), { ...profile, project: "科学素养" }), false);
});
