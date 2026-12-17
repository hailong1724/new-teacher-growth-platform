import assert from "node:assert/strict";
import test from "node:test";
import { isSelfTeacherProfile, selfTeacherProfile } from "../src/lib/self-teacher-profile";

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
