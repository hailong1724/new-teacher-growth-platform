import assert from "node:assert/strict";
import test from "node:test";
import { buildStageSummary } from "../src/lib/teacher-stage-summary";

const all = {
  preservicePoints: true,
  preserviceDecision: true,
  onboarding: true,
  mentorship: true,
};

test("未授权的阶段直接省略，四项全关返回 undefined", () => {
  assert.equal(
    buildStageSummary(
      {},
      { preservicePoints: false, preserviceDecision: false, onboarding: false, mentorship: false },
      false
    ),
    undefined
  );
  const summary = buildStageSummary(
    { training: { points: 12 } },
    { preservicePoints: true, preserviceDecision: false, onboarding: false, mentorship: false },
    false
  );
  assert.deepEqual(summary, { preservice: { points: 12, finalDecision: null } });
  assert.ok(!Object.hasOwn(summary, "onboarding"));
  assert.ok(!Object.hasOwn(summary, "mentorship"));
});

test("无证据时返回 null，真实 0 必须保留为 0", () => {
  assert.deepEqual(buildStageSummary({}, all, false), {
    preservice: { points: null, finalDecision: null },
    onboarding: { attendedDays: null, contestAverage: null },
    mentorship: { logCount: 0, latestLogDate: null },
  });

  const zero = buildStageSummary(
    {
      training: { points: 0 },
      finalExams: [{ isCurrent: true, countsForAdmission: true, result: "通过" }],
      onboardingEnrollments: [{ status: "在营", attendanceJson: "{}" }],
      contestScores: [{ totalScore: 0 }],
      mentorshipLogs: [],
    },
    all,
    false
  );
  assert.deepEqual(zero, {
    preservice: { points: 0, finalDecision: "通过" },
    onboarding: { attendedDays: 0, contestAverage: 0 },
    mentorship: { logCount: 0, latestLogDate: null },
  });
});

test("盲评锁定隐藏终试结论，仍保留本轮积分", () => {
  const summary = buildStageSummary(
    {
      training: { points: 76 },
      finalExams: [{ isCurrent: true, countsForAdmission: true, result: "通过" }],
    },
    all,
    true
  );
  assert.deepEqual(summary?.preservice, { points: 76, finalDecision: null });
});

test("岗前出勤排除已取消预排，识别多种出勤值与赛课均分", () => {
  const summary = buildStageSummary(
    {
      onboardingEnrollments: [
        {
          status: "已取消预排",
          attendanceJson: JSON.stringify({ day1: "已签到", day2: "已签到" }),
        },
        {
          status: "在营",
          attendanceJson: JSON.stringify({
            day1: "已签到",
            day2: "已签退",
            day3: "出勤",
            day4: "请假",
          }),
        },
      ],
      contestScores: [{ totalScore: 80 }, { totalScore: 91 }, { totalScore: 90 }],
    },
    all,
    false
  );
  assert.equal(summary?.onboarding?.attendedDays, 3);
  assert.equal(summary?.onboarding?.contestAverage, 87);

  const cancelledOnly = buildStageSummary(
    {
      onboardingEnrollments: [
        { status: "已取消预排", attendanceJson: JSON.stringify({ day1: "已签到" }) },
      ],
    },
    all,
    false
  );
  assert.equal(cancelledOnly?.onboarding?.attendedDays, null);
});

test("带教日志排除新师自打卡并取最新日期", () => {
  const summary = buildStageSummary(
    {
      mentorshipLogs: [
        { logType: "新师自打卡", logDate: "2026-03-10" },
        { logType: "磨课记录", logDate: "2026-03-08" },
        { logType: "线上督课", logDate: "2026-03-12" },
      ],
    },
    all,
    false
  );
  assert.deepEqual(summary?.mentorship, {
    logCount: 2,
    latestLogDate: "2026-03-12",
  });
});
