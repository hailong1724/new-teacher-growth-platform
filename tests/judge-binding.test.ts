import assert from "node:assert/strict";
import test from "node:test";
import type { FinalExamRecord } from "@prisma/client";
import { contestMark, reviewFor } from "../src/lib/judge-review";
import { hasCurrentScore } from "../src/lib/final-exam-score";
import type { SessionUser } from "../src/lib/auth";

const score: FinalExamRecord = {
  id: "score", teacherId: "p", round: 1, drawGroup: "合成", drawOrder: 1,
  judgeName: "同名", judgeId: "a", cohortId: "A", examRole: "主班", createdAt: new Date(10),
  teachingContent: "合格", teachingForm: "优秀", teachingState: "合格",
  rulePassed: true, grade: "B", result: "通过", transferProject: null,
  overrideReason: "", strengths: "单次评语", improvements: "",
};
const teacher = { id: "p", trainingRound: 1, cohortId: "A", finalDecisionStatus: "待定",
  enrollments: [{ cohortId: "A", round: 1, status: "已入营", createdAt: new Date(1), updatedAt: new Date(1) }],
  finalExams: [score],
};
const viewer: Pick<SessionUser,"id"|"roles"|"permissions"|"teacherProfileId"> = {
  id: "b", permissions: ["judge_final_exam"], roles: ["mentor_supervisor"], teacherProfileId: null,
};

test("赛课两项显式填分，空白、类型错误及越界不算零", () => {
  for (const invalid of [null, undefined, "", "  ", [], [85], {}, true, false, NaN, Infinity, -1, 101, "0xff", "1e2"]) {
    assert.equal(contestMark(invalid), null);
  }
  for (const valid of [0, "0", "0.5", 85, " 93.5 ", 100]) assert.equal(contestMark(valid), Number(valid));
});

test("同名或旧评分不结束盲评：以账号、批次、轮次和完整评分为准", () => {
  for (const other of [score, { ...score, judgeId: null }, { ...score, judgeId: "b", cohortId: "B" },
    { ...score, judgeId: "b", round: 2 }, { ...score, judgeId: "b", teachingState: "" }]) {
    const rows = reviewFor(viewer, { ...teacher, finalExams: [other] });
    assert.ok(rows.blindReviewLocked);
    assert.equal(rows.finalExams[0].isMine, false);
    assert.equal(rows.finalExams[0].strengths, "");
    assert.ok(!("judgeId" in rows.finalExams[0]));
  }
  const mine = reviewFor({ ...viewer, id: "a" }, teacher);
  assert.equal(mine.blindReviewLocked, false);
  assert.ok(mine.finalExams[0].isMine);
  assert.ok(!("judgeId" in mine.finalExams[0]));
  const legacy = { ...score, cohortId: null, judgeId: null };
  assert.ok(hasCurrentScore({ ...teacher, finalExams: [legacy] }));
  assert.ok(!hasCurrentScore({ ...teacher, finalExams: [{ ...score, cohortId: "B" }] }));
  const manager = reviewFor({ ...viewer, permissions: ["judge_final_exam", "approve_probation"] },
    { ...teacher, finalExams: [legacy] });
  assert.equal(manager.blindReviewLocked, false);
  assert.equal(manager.finalExams[0].isMine, false);
  assert.ok(manager.finalExams[0].judgeUnverified);
  const own = reviewFor({ ...viewer, roles: ["new_teacher", "director"], teacherProfileId: "p" }, teacher);
  assert.deepEqual(own.finalExams, []);
});
