import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateFinalExamRule } from "../src/lib/domain";
import { hasCurrentScore } from "../src/lib/final-exam-score";

const exam = { round: 1, createdAt: new Date(10), judgeName: "合成评委",
  teachingContent: "合格", teachingForm: "优秀", teachingState: "合格" };
const enrolled = { cohortId: "甲", round: 1, status: "已入营", createdAt: new Date(1), updatedAt: new Date(3) };
const profile = { cohortId: "甲", trainingRound: 1, enrollments: [enrolled], finalExams: [exam] };

test("缺少真实评分不能通过，明确的不合格评价也属于评分依据", () => {
  assert.ok(hasCurrentScore(profile));
  assert.ok(!hasCurrentScore({ ...profile, finalExams: [] }));
  assert.ok(!hasCurrentScore({ ...profile, finalExams: [{ ...exam, judgeName: "  " }] }));
  assert.ok(!hasCurrentScore({ ...profile, finalExams: [{ ...exam, judgeName: "评委" }] }));
  assert.ok(!hasCurrentScore({ ...profile, finalExams: [{ ...exam, teachingState: "待评" }] }));
  assert.ok(!evaluateFinalExamRule("合格", "", "优秀").passed);
  assert.ok(hasCurrentScore({ ...profile, finalExams: [{ ...exam, teachingForm: "不合格" }] }));
});

test("当前报名必须匹配，不借用首轮评分或另一批次的评分", () => {
  assert.ok(!hasCurrentScore({ ...profile, cohortId: "乙" }));
  assert.ok(!hasCurrentScore({ ...profile, trainingRound: 2, enrollments: [{ ...enrolled, round: 2 }] }));
  assert.ok(!hasCurrentScore({ ...profile, cohortId: null, enrollments: [] }));
  const other = { ...enrolled, cohortId: "乙" };
  assert.ok(!hasCurrentScore({ ...profile, enrollments: [enrolled, other] }));
  const moved = (time: number) => ({ ...profile, enrollments: [
    enrolled, { ...other, status: "请假调期", updatedAt: new Date(time) },
  ] });
  assert.ok(!hasCurrentScore(moved(12)));
  assert.ok(!hasCurrentScore(moved(10)));
  assert.ok(hasCurrentScore(moved(9)));
});
