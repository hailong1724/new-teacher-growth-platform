import test from "node:test";
import assert from "node:assert/strict";
import { personalExamFeedback } from "../src/lib/exam-feedback";

const at = (n: number) => new Date(Date.UTC(2026, 11, n, 10));
const enrollment = { id: "current", round: 2, cohortId: "B", status: "完成", createdAt: at(5), updatedAt: at(8) };
const mark = {
  round: 2, cohortId: "B", judgeId: "sample-judge", judgeName: "合成评委", createdAt: at(6),
  teachingContent: "优秀", teachingForm: "合格", teachingState: "合格",
  strengths: " 示例清楚 ", improvements: " 可以停顿一下\n让学员作答 ",
  result: "不通过", grade: "C", overrideReason: "内部评分意见",
};
const finalized = {
  enrollmentId: enrollment.id, round: enrollment.round, gate: "trainer", decision: "通过",
  suggestedTransferProject: "", createdAt: at(8), comment: "不公开的初判意见", actorName: "内部办理人",
};
const source = {
  id: "self", stage: "待总监审批", cohortId: enrollment.cohortId, trainingRound: enrollment.round,
  pendingTransferProject: "", finalDecisionStatus: "通过",
  enrollments: [enrollment], admissionApprovals: [finalized], finalExams: [mark], careerEvents: [],
};
const self = { roles: ["new_teacher"] as const, teacherProfileId: "self" };
const view = (changes: Partial<Parameters<typeof personalExamFeedback>[1]> = {}) => personalExamFeedback(self, { ...source, ...changes });
const expected = [{ strengths: "示例清楚", improvements: "可以停顿一下\n让学员作答" }];
const onlyText = [{ strengths: "示例清楚", improvements: "" }];

test("现轮正式初判通过即给本人文字；绑定兼岗本人适用，不发给他人或非新师", () => {
  assert.deepEqual(view(), expected);
  assert.deepEqual(view({ stage: "独立阶段" }), expected);
  assert.deepEqual(personalExamFeedback({ teacherProfileId: "self", roles: ["new_teacher", "director"] }, source), expected);
  assert.equal(personalExamFeedback({ teacherProfileId: "somewhere", roles: ["new_teacher", "director"] }, source), undefined);
  assert.equal(personalExamFeedback({ teacherProfileId: "self", roles: ["director"] }, source), undefined);
  assert.equal(personalExamFeedback({ teacherProfileId: null, roles: ["new_teacher"] }, source), undefined);
});

test("未初判、仅评委建议、调期、退回或正式结论与报名不能对应时不显示", () => {
  assert.deepEqual(view({ stage: "职前培训中", finalDecisionStatus: "待定" }), []);
  assert.deepEqual(view({ finalDecisionStatus: "不通过" }), []);
  assert.deepEqual(view({ stage: "二培待分班", trainingRound: 3, cohortId: null }), []);
  assert.deepEqual(view({ admissionApprovals: [] }), []);
  assert.deepEqual(view({ admissionApprovals: [{ ...finalized, gate: "principal" }] }), []);
  assert.deepEqual(view({ admissionApprovals: [{ ...finalized, enrollmentId: null }] }), []);
  assert.deepEqual(view({ admissionApprovals: [{ ...finalized, decision: "二培" }] }), []);
  assert.deepEqual(view({ admissionApprovals: [finalized, { ...finalized, createdAt: at(9), enrollmentId: null }] }), []);
  assert.deepEqual(view({ admissionApprovals: [finalized, { ...finalized, decision: "不通过" }] }), []);
  assert.deepEqual(view({ enrollments: [{ ...enrollment, status: "请假调期" }] }), []);
  const prior = { ...enrollment, id: "prior", cohortId: "A", status: "请假调期", createdAt: at(1), updatedAt: at(6) };
  assert.deepEqual(view({ enrollments: [prior, enrollment] }), []);
  assert.deepEqual(view({ enrollments: [prior, enrollment], finalExams: [{ ...mark, createdAt: at(7) }] }), expected);
  assert.deepEqual(view({ enrollments: [enrollment, enrollment] }), []);
});

test("同轮筛掉 Excel 综合评价、旧期、缺评分、时间不明；只保留有文字的字段", () => {
  assert.deepEqual(view({ finalExams: [
    { ...mark, judgeId: null, strengths: "从 Excel 到同一列的内部评语" },
    { ...mark, cohortId: null }, { ...mark, cohortId: "A" }, { ...mark, round: 1 },
    { ...mark, createdAt: at(4) }, { ...mark, createdAt: at(8) }, { ...mark, createdAt: at(9) },
    { ...mark, teachingContent: "待评" },
    { ...mark, strengths: " ", improvements: "" },
    { ...mark, improvements: "" },
  ] }), onlyText);
});

test("待目标项目接收、已转项目、项目来回变更均不自动发布；同项目定岗不拦查看", () => {
  assert.deepEqual(view({ pendingTransferProject: "目标" }), []);
  assert.deepEqual(view({ admissionApprovals: [{ ...finalized, suggestedTransferProject: "目标" }] }), []);
  assert.deepEqual(view({ careerEvents: undefined }), []);
  const change = { kind: "归属变更", project: "B", priorProject: "A", createdAt: at(9) };
  assert.deepEqual(view({ careerEvents: [change] }), []);
  assert.deepEqual(view({ careerEvents: [change, { ...change, createdAt: at(10), project: "A", priorProject: "B" }] }), []);
  assert.deepEqual(view({ careerEvents: [{ ...change, priorProject: "B" }] }), expected);
  assert.deepEqual(view({ careerEvents: [{ ...change, createdAt: at(4) }] }), expected);
});
