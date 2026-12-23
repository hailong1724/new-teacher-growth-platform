import assert from "node:assert/strict";
import test from "node:test";
import { isSelfTeacherProfile, selfTeacherProfile } from "../src/lib/self-teacher-profile";
import { buildTeacherGrowthBoard } from "../src/lib/teacher-growth-board";

const internal = "合成内部文本";
const focus = "在讲解后停顿，等孩子回应";
const practice = { id: "test-task", reviewerComment: "下次可以把步骤讲得更短" };
const leave = { id: "test-leave", status: "同意", reviewerNote: "先休息，补课安排见通知" };
const training = {
  totalPoints: 0, subjectTestScore: null, first4WeeksFocus: focus, focusTagsJson: "[\"课堂互动\"]",
  trainerStageEval: internal, trainerAttitudeEval: internal, trainerSocialEval: internal,
};
const raw = {
  id: "linked", stage: "待校长终审", admissionGate: "principal", finalDecisionStatus: "通过",
  trainingRound: 1, cohortId: "test-cohort", drawOrder: 7, finalDecisionAt: "2026-12-16",
  finalDecisionNote: internal, finalDecisionBy: internal,
  hrVerifyNote: internal, hrVerifiedBy: internal, hrVerifiedAt: internal,
  hrReviewId: internal, hrDispute: internal, pendingSupplement: internal,
  transferRequestNote: internal, transferRequestedBy: internal, specialExamOverrideReason: internal,
  priorBackground: internal, commStyleSummary: internal,
  assessment: { detail: internal }, admissionApprovals: [{ comment: internal }],
  finalExams: [{ grade: internal }], offerWithdrawal: { reason: internal }, canWithdrawOffer: true,
  matchedTrackingBadges: [internal], preService: { ...training, day1Note: internal },
  enrollments: [{ ...training, overrideReason: internal, round: 1, totalPoints: 0 }],
  submissions: [practice], leaveRequests: [leave],
  examFeedback: [{ strengths: "能等孩子回答", improvements: "可以复述孩子的问题" }],
};

test("新师本人保持进度与明确公开的学习反馈，不返回内部审批包、评审原稿或衍生标签", () => {
  for (const viewer of [
    { roles: ["new_teacher"], teacherProfileId: raw.id },
    { roles: ["hr_lead", "new_teacher"], role: "hr_lead", teacherProfileId: raw.id },
    { role: "new_teacher", roles: [], teacherProfileId: raw.id },
  ]) {
    const output = selfTeacherProfile(viewer, raw);
    assert.ok(!JSON.stringify(output).includes(internal));
    assert.deepEqual(output.admissionApprovals, []);
    assert.deepEqual(output.finalExams, []);
    assert.equal(output.assessment, null);
    assert.equal(output.canWithdrawOffer, false);
    assert.equal(output.stage, raw.stage);
    assert.equal(output.admissionGate, raw.admissionGate);
    assert.equal(output.finalDecisionStatus, raw.finalDecisionStatus);
    assert.equal(output.trainingRound, 1);
    assert.equal(output.cohortId, raw.cohortId);
    assert.equal(output.drawOrder, 7);
    assert.equal(output.finalDecisionAt, raw.finalDecisionAt);
    assert.equal(output.preService.totalPoints, 0);
    assert.equal(output.preService.subjectTestScore, null);
    assert.equal(output.preService.first4WeeksFocus, focus);
    assert.equal(output.preService.focusTagsJson, raw.preService.focusTagsJson);
    assert.equal(output.enrollments[0].totalPoints, 0);
    assert.equal(output.enrollments[0].first4WeeksFocus, focus);
    assert.deepEqual(output.submissions, [practice]);
    assert.deepEqual(output.leaveRequests, [leave]);
    assert.deepEqual(output.examFeedback, raw.examFeedback);
  }
  assert.equal(raw.admissionApprovals[0].comment, internal);
  assert.equal(raw.preService.trainerStageEval, internal);
});

test("仅本人应用，兼岗的其他业务档案、无新师角色和未加载关系不变", () => {
  const mixed = { roles: ["new_teacher", "hr_lead"], teacherProfileId: "another-profile" };
  assert.equal(isSelfTeacherProfile(mixed, raw), false);
  assert.equal(selfTeacherProfile(mixed, raw), raw);
  assert.equal(selfTeacherProfile({ roles: ["hr_lead"], teacherProfileId: raw.id }, raw), raw);
  assert.equal(selfTeacherProfile({ roles: ["new_teacher"], teacherProfileId: null }, raw), raw);
  assert.deepEqual(selfTeacherProfile({ ...mixed, teacherProfileId: "small" }, {
    id: "small", stage: "待入营", preService: null,
  }), { id: "small", stage: "待入营", preService: null });
});

test("职前列表与候分班返回同一边界：保留报名、真实零分、培训作业批注与请假结果", () => {
  const own = { roles: ["new_teacher", "trainer"], teacherProfileId: "current" };
  const enrollment = { id: "enrollment", cohortId: "cohort", status: "已入营", round: 2,
    totalPoints: 0, subjectTestScore: 0, trainerAttitudeEval: internal };
  const currentTraining = { id: own.teacherProfileId, stage: "职前培训中", cohortId: "cohort",
    enrollments: [enrollment], preService: { totalPoints: 0, trainerSocialEval: internal },
    finalExams: [{ round: 2 }], submissions: [practice], leaveRequests: [leave] };
  const pending = { id: own.teacherProfileId, stage: "二培待分班", cohortId: null,
    enrollmentHistory: [enrollment.id], enrollments: [enrollment], admissionApprovals: [{ comment: internal }] };
  const active = selfTeacherProfile(own, currentTraining);
  assert.equal(active.enrollments[0].id, "enrollment");
  assert.equal(active.enrollments[0].cohortId, "cohort");
  assert.equal(active.enrollments[0].status, "已入营");
  assert.equal(active.enrollments[0].round, 2);
  assert.equal(active.enrollments[0].totalPoints, 0);
  assert.equal(active.enrollments[0].subjectTestScore, 0);
  assert.equal(active.preService.totalPoints, 0);
  assert.deepEqual(active.submissions, [practice]);
  assert.deepEqual(active.leaveRequests, [leave]);
  assert.ok(!JSON.stringify(active).includes(internal));
  const waiting = selfTeacherProfile(own, pending);
  assert.equal(waiting.stage, pending.stage);
  assert.deepEqual(waiting.enrollmentHistory, pending.enrollmentHistory);
  assert.deepEqual(waiting.admissionApprovals, []);
  const colleague = { ...currentTraining, id: "other" };
  assert.equal(selfTeacherProfile(own, colleague), colleague);
});

test("本人只收转正进度、已生效的观察期和公开带教反馈，兼岗也不能看到自己的内部评审", () => {
  const viewer = { roles: ["mentor", "new_teacher"], teacherProfileId: raw.id };
  const source = {
    id: raw.id, probationDecisionVersion: internal,
    probationReview: { status: "待复核", mentorScore: 82, supervisorComment: internal,
      reviewHistoryJson: internal, extendUntil: "2027-02-01" },
    mentorshipLogs: [{ logType: "磨课记录", score: 87, strengths: focus, improvements: "试试停顿",
      unitTopic: "Unit 1 故事课", studyReflection: "今天重点练了提问停顿",
      rubricScoresJson: JSON.stringify({ teachingGoal: 18, contentDesign: 17, materialsBoard: 17, languageAccuracy: 18, interactionMgmt: 17 }),
      mentorReply: "一起备课", isAlert: true, alertActionNote: internal, assistType: internal, alertResolvedAt: internal }],
    assignmentLogs: [{ reason: internal }],
  };
  const own = selfTeacherProfile(viewer, source);
  assert.deepEqual(own.probationReview, { status: "待复核", extendUntil: null });
  assert.ok(!JSON.stringify(own).includes(internal));
  assert.equal(own.mentorshipLogs[0].score, null);
  assert.equal(own.mentorshipLogs[0].rubricScoresJson, undefined);
  assert.ok(!Object.hasOwn(own.mentorshipLogs[0], "rubricScoresJson"));
  assert.equal(own.mentorshipLogs[0].unitTopic, "Unit 1 故事课");
  assert.equal(own.mentorshipLogs[0].studyReflection, "今天重点练了提问停顿");
  assert.equal(own.mentorshipLogs[0].strengths, focus);
  assert.equal(own.mentorshipLogs[0].mentorReply, "一起备课");
  assert.equal(own.mentorshipLogs[0].isAlert, false);
  assert.equal(selfTeacherProfile({...viewer, teacherProfileId:"other"}, source),source);
  assert.equal(source.mentorshipLogs[0].score,87);
  for (const status of ["延期观察中", "待主管审批", "已退回重评", "已锁定"]) {
    const view = selfTeacherProfile(viewer, {id:raw.id, probationReview: {...source.probationReview, status}});
    assert.equal(view.probationReview.extendUntil, status === "延期观察中" ? "2027-02-01" : null);
  }
});

test("新师自打卡的附言与亮点不会进入成长看板的 strengths 或 focusGaps", () => {
  const input = {
    id: "checkin-board-test",
    name: "测试新师",
    stage: "项目试用期",
    mentorshipLogs: [
      {
        logType: "新师自打卡",
        strengths: "已完成今日出勤与磨课打卡",
        improvements: "今日状态很好",
        logDate: "2026-12-20",
      },
      {
        logType: "新师自打卡",
        strengths: "今天自练了破冰",
        improvements: "首班有点紧张",
        logDate: "2026-12-21",
      },
      {
        logType: "磨课记录",
        strengths: "课堂指令清晰",
        improvements: "提问后多留停顿时间",
        logDate: "2026-12-22",
      },
    ],
  };

  for (const audience of ["teacher", "staff"] as const) {
    const board = buildTeacherGrowthBoard(input, audience);
    assert.ok(!board.strengths.includes("已完成今日出勤与磨课打卡"));
    assert.ok(!board.strengths.includes("今天自练了破冰"));
    assert.ok(!board.focusGaps.includes("今日状态很好"));
    assert.ok(!board.focusGaps.includes("首班有点紧张"));
    assert.ok(board.strengths.includes("课堂指令清晰"));
    assert.ok(board.focusGaps.includes("提问后多留停顿时间"));
  }
});

test("本人响应防御性剥离训练营报名、赛课原始分与阶段摘要", () => {
  const viewer = { roles: ["new_teacher"], teacherProfileId: "own" };
  const source = {
    id: "own",
    stage: "项目试用期",
    onboardingEnrollments: [{ attendanceJson: JSON.stringify({ day1: "已签到" }) }],
    contestScores: [{ totalScore: 92, judgeName: internal }],
    stageSummary: {
      preservice: { points: 88, finalDecision: "通过" },
      onboarding: { attendedDays: 4, contestAverage: 92 },
      mentorship: { logCount: 3, latestLogDate: "2026-03-12" },
    },
  };
  const output = selfTeacherProfile(viewer, source);
  assert.ok(!Object.hasOwn(output, "onboardingEnrollments"));
  assert.ok(!Object.hasOwn(output, "contestScores"));
  assert.ok(!Object.hasOwn(output, "stageSummary"));
  assert.ok(!JSON.stringify(output).includes(internal));
  assert.equal(selfTeacherProfile({ ...viewer, teacherProfileId: "other" }, source), source);
});
