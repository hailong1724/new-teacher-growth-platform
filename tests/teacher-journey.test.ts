import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGrowthStepSeries,
  computeGrowthBadges,
  computeOnboardDays,
  getTeacherJourneyStep,
  GROWTH_BADGE_DEFINITIONS,
  teacherJourneySteps,
} from "../src/lib/teacher-journey";

test("成长路径仍保持 5 个步骤与阶段映射不变", () => {
  assert.deepEqual(teacherJourneySteps.map((step) => step.title), ["播种", "破土", "含苞", "扎根", "绽放"]);
  assert.equal(teacherJourneySteps.length, 5);
  assert.equal(getTeacherJourneyStep("待入营"), 0);
  assert.equal(getTeacherJourneyStep("职前培训中"), 1);
  assert.equal(getTeacherJourneyStep("待入职"), 2);
  assert.equal(getTeacherJourneyStep("岗前培训中"), 2);
  assert.equal(getTeacherJourneyStep("项目试用期"), 3);
  assert.equal(getTeacherJourneyStep("独立阶段"), 4);
  assert.equal(getTeacherJourneyStep("已放弃入职"), null);
  assert.equal(getTeacherJourneyStep("职前淘汰"), null);
});

test("已入职阶段按入职当天为第 1 天显示已入职第 X 天", () => {
  assert.deepEqual(computeOnboardDays("2026-04-01", "项目试用期", "2026-04-01"), {
    kind: "days", days: 1, label: "已入职第 1 天",
  });
  assert.deepEqual(computeOnboardDays("2026-03-02", "独立阶段", "2026-04-01"), {
    kind: "days", days: 31, label: "已入职第 31 天",
  });
  assert.deepEqual(computeOnboardDays("2026-03-02", "岗前培训中", "2026-04-01"), {
    kind: "days", days: 31, label: "已入职第 31 天",
  });
});

test("未入职、已离职、放弃入职、职前未通过与未知阶段返回各自温和文案", () => {
  const today = "2026-04-01";
  const labels = [
    computeOnboardDays(null, "待入营", today),
    computeOnboardDays(null, "职前培训中", today),
    computeOnboardDays(null, "待入职", today),
    computeOnboardDays("2026-01-01", "常规离职", today),
    computeOnboardDays(null, "已放弃入职", today),
    computeOnboardDays(null, "职前淘汰", today),
    computeOnboardDays(null, "某个未知阶段", today),
  ];
  for (const item of labels) {
    assert.equal(item.kind, "status");
    assert.ok(item.label.length > 0);
    assert.doesNotMatch(item.label, /已入职第/);
    assert.doesNotMatch(item.label, /淘汰/);
  }
  assert.equal(new Set(labels.map((item) => item.label)).size, labels.length);
  assert.match(computeOnboardDays(null, "已放弃入职", today).label, /放弃入职/);
  assert.match(computeOnboardDays("2026-01-01", "常规离职", today).label, /离开/);
  assert.match(computeOnboardDays(null, "职前淘汰", today).label, /培训已结束/);
});

test("已入职阶段缺少有效入职日期或日期在未来时不显示入职天数", () => {
  for (const onboardDate of [null, undefined, "", "2026-02-30", "2026-05-01"]) {
    const result = computeOnboardDays(onboardDate, "项目试用期", "2026-04-01");
    assert.equal(result.kind, "status");
    assert.doesNotMatch(result.label, /已入职第/);
  }
});

test("徽章严格基于真实证据：职前、岗前、导师、磨课、目标与独立授课", () => {
  const badges = computeGrowthBadges({
    stage: "项目试用期",
    hasProfile: true,
    growthEvidence: { received: true, taught: true },
    mentorshipLogs: [{ logType: "磨课记录" }, { logType: "新师自打卡" }],
    goals: [{ status: "待练习" }, { status: "已达成" }],
    practiceEvents: [
      { id: "e1", kind: "首次独立授课" },
      { id: "r1", kind: "撤销", relatedId: "e0" },
    ],
    campEnrollments: [{ status: "在营", participation: "已参加" }],
  });
  const byKey = Object.fromEntries(badges.map((badge) => [badge.key, badge]));
  assert.deepEqual(badges.map((badge) => badge.key), GROWTH_BADGE_DEFINITIONS.map((item) => item.key));
  assert.equal(byKey.seed.unlocked, true);
  assert.equal(byKey.sprout.unlocked, true);
  assert.equal(byKey.camp.unlocked, true);
  assert.equal(byKey.mentor.unlocked, true);
  assert.equal(byKey.rehearsal.unlocked, true);
  assert.equal(byKey.goal.unlocked, true);
  assert.equal(byKey.firstClass.unlocked, true);
  assert.ok(badges.every((badge) => badge.label && badge.unlockHint));
});

test("未满足条件时保持未点亮：自打卡不算磨课、待练习不算达成、已取消预排不算岗前", () => {
  const badges = computeGrowthBadges({
    stage: "职前培训中",
    hasProfile: true,
    growthEvidence: { received: false },
    mentorshipLogs: [{ logType: "新师自打卡" }, { logType: "带教观察" }],
    goals: [{ status: "待练习" }, { status: "待验证" }],
    practiceEvents: [],
    campEnrollments: [{ status: "已取消预排", participation: "已参加" }],
  });
  const byKey = Object.fromEntries(badges.map((badge) => [badge.key, badge]));
  assert.equal(byKey.seed.unlocked, true);
  assert.equal(byKey.sprout.unlocked, false);
  assert.equal(byKey.camp.unlocked, false);
  assert.equal(byKey.mentor.unlocked, false);
  assert.equal(byKey.rehearsal.unlocked, false);
  assert.equal(byKey.goal.unlocked, false);
  assert.equal(byKey.firstClass.unlocked, false);
});

test("撤销的首次独立授课不能点亮初登讲台，且不采用 taught 汇总值", () => {
  const revoked = computeGrowthBadges({
    stage: "项目试用期",
    growthEvidence: { received: false, taught: true },
    practiceEvents: [
      { id: "class-1", kind: "首次独立授课" },
      { id: "undo-1", kind: "撤销", relatedId: "class-1" },
    ],
  });
  assert.equal(revoked.find((badge) => badge.key === "firstClass")?.unlocked, false);

  const taughtOnly = computeGrowthBadges({
    stage: "项目试用期",
    growthEvidence: { received: false, taught: true },
    practiceEvents: [],
  });
  assert.equal(taughtOnly.find((badge) => badge.key === "firstClass")?.unlocked, false);

  const live = computeGrowthBadges({
    stage: "项目试用期",
    practiceEvents: [
      { id: "class-2", kind: "首次独立授课" },
      { id: "undo-old", kind: "撤销", relatedId: "class-old" },
    ],
  });
  assert.equal(live.find((badge) => badge.key === "firstClass")?.unlocked, true);
});

test("成长阶梯曲线严格映射 5 档观察等级，并保留真实下降与波动", () => {
  const { points } = buildGrowthStepSeries(
    [
      { date: "2026-11-05", level: "独立完成", dimension: "课堂指令", course: "S1" },
      { date: "2026-11-01", level: "需要示范或接手", dimension: "课堂指令", course: "体验课" },
      { date: "2026-11-03", level: "提示后完成", dimension: "提问互动", course: "S1" },
      { date: "2026-11-02", level: "待观察", dimension: "提问互动", course: "S1" },
      { date: "2026-11-06", level: "稳定复现", dimension: "课堂指令", course: "S1" },
    ],
    []
  );
  assert.deepEqual(
    points.map((point) => [point.date, point.step, point.stepLabel, point.badge]),
    [
      ["2026-11-01", 1, "起步练习", ""],
      ["2026-11-03", 2, "提示后完成", ""],
      ["2026-11-05", 3, "独立驾驭", ""],
      ["2026-11-06", 3, "独立驾驭", "稳定复现"],
    ]
  );
  // 真实下降：先独立完成，后回到提示后完成，不强制单调上升
  const decline = buildGrowthStepSeries(
    [
      { date: "2026-11-01", level: "独立完成" },
      { date: "2026-11-08", level: "提示后完成" },
    ],
    []
  ).points;
  assert.deepEqual(decline.map((point) => point.step), [3, 2]);
});

test("成长阶梯跳过待观察与自打卡，空态返回空数组", () => {
  assert.deepEqual(buildGrowthStepSeries([], []), { points: [], highlights: [] });
  assert.deepEqual(buildGrowthStepSeries(null, null), { points: [], highlights: [] });
  const series = buildGrowthStepSeries(
    [
      { date: "2026-11-01", level: "待观察" },
      { date: "2026-11-02", level: "独立完成", logType: "新师自打卡" },
      { date: "2026-11-03", level: "未知等级" },
    ],
    []
  );
  assert.deepEqual(series.points, []);
});

test("最近 2 条公开磨课亮点只读公开字段，不读取评分或分项", () => {
  const logs = [
    {
      logDate: "2026-11-01",
      logType: "磨课记录",
      courseLevel: "体验课",
      unitTopic: "Unit 1 故事课",
      strengths: "导入自然",
      studyReflection: "复盘了停顿",
      score: 66,
      rubricScoresJson: "{\"teachingGoal\":10}",
    },
    {
      logDate: "2026-11-20",
      logType: "磨课记录",
      courseLevel: "S1",
      unitTopic: "Unit 2 绘本课",
      strengths: "指令清晰",
      studyReflection: "下次再慢一点",
      score: 99,
      rubricScoresJson: "{\"teachingGoal\":20}",
    },
    {
      logDate: "2026-11-25",
      logType: "新师自打卡",
      strengths: "今日已打卡",
      unitTopic: "不应出现",
      studyReflection: "不应出现",
    },
    {
      logDate: "2026-11-10",
      logType: "线下督课",
      strengths: "不应计入亮点",
    },
  ];
  const { highlights } = buildGrowthStepSeries([], logs);
  assert.deepEqual(highlights, [
    {
      date: "2026-11-20",
      courseLevel: "S1",
      unitTopic: "Unit 2 绘本课",
      strengths: "指令清晰",
      studyReflection: "下次再慢一点",
    },
    {
      date: "2026-11-01",
      courseLevel: "体验课",
      unitTopic: "Unit 1 故事课",
      strengths: "导入自然",
      studyReflection: "复盘了停顿",
    },
  ]);
  assert.ok(!JSON.stringify(highlights).includes("score"));
  assert.ok(!JSON.stringify(highlights).includes("rubricScoresJson"));
});
