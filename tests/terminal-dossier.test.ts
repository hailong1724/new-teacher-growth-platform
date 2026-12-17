import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTerminalDossier } from "../src/lib/terminal-dossier";

const at = (day: number) => new Date(Date.UTC(2026, 11, day));
const enrollment = {
  id: "actual", cohortId: "current", round: 2, status: "完成",
  createdAt: at(4), updatedAt: at(7), scoresJson: '{"exercise":0}', totalPoints: 0, subjectTestScore: null,
};
const mark = {
  id: "judge", round: 2, judgeName: "合成评委", createdAt: at(6), grade: "B",
  teachingContent: "合格", teachingForm: "合格", teachingState: "合格",
  result: "通过", strengths: "合成评语", improvements: "再观察", overrideReason: "仅合成内部文字",
};
const approval = { enrollmentId: "actual" as string | null, round: 2, gate: "trainer", decision: "通过", createdAt: at(7),
  comment: "仅合成内部审批备注" };
const snapshot = {
  cohortId: "current", trainingRound: 2, enrollments: [enrollment], finalExams: [mark],
  admissionApprovals: [approval], pendingTransferProject: "", finalDecisionStatus: "通过",
};
const get = (o: Partial<typeof snapshot> = {}, lastProjectChange?: Date) =>
  buildTerminalDossier({ ...snapshot, ...o }, "合成期次", lastProjectChange);

test("只读展示正式终试结果、当期评委原话和实际零分，不带未授权备注", () => {
  const view = get();
  assert.equal(view.status, "current");
  assert.equal(view.conclusion?.decision, "通过");
  assert.equal(view.marks?.[0]?.strengths, "合成评语");
  assert.equal(view.points, 0);
  assert.equal(view.subjectTestScore, null);
  assert.doesNotMatch(JSON.stringify(view), /仅合成内部/);
  assert.equal(get({ finalExams: [{ ...mark, strengths: "修正后的原话" }] }).marks?.[0]?.strengths, "修正后的原话");
  assert.equal(get({ finalDecisionStatus: "不通过" }).conclusion?.decision, "通过", "后续录用否决不抹掉已发生的终试通过");
});

test("历史、待确认归属、合格建议和缺评都不会冒充正式结论", () => {
  assert.equal(get({ enrollments: [] }).status, "unverified");
  assert.equal(get({ pendingTransferProject: "目标项目" }).status, "unverified");
  assert.equal(get({}, at(5)).status, "unverified");
  assert.equal(get({ finalDecisionStatus: "待定" }).conclusion, null);
  assert.equal(get({ enrollments: [{ ...enrollment, scoresJson: "{}" }] }).points, null);
  assert.deepEqual(get({ finalExams: [{ ...mark, round: 1 }, { ...mark, createdAt: at(3) }] }).marks, []);
  assert.equal(get({ finalExams: [] }).conclusion, null);
  assert.equal(get({ finalExams: [{ ...mark, teachingForm: "" }] }).conclusion, null);
  assert.equal(get({ admissionApprovals: [{ ...approval, enrollmentId: null }] }).conclusion, null);
  assert.equal(get({ admissionApprovals: [{ ...approval, enrollmentId: "old" }] }).conclusion, null);
  assert.equal(get({ admissionApprovals: [{ ...approval, gate: "principal" }] }).conclusion, null);
  assert.equal(get({ admissionApprovals: [approval, { ...approval, decision: "不通过" }] }).conclusion, null);
});

test("同轮调期按离开旧期和新报名时间识别，边界时刻不算新记录", () => {
  const old = { ...enrollment, id: "old", cohortId: "past", status: "请假调期", createdAt: at(1), updatedAt: at(5) };
  const view = get({ enrollments: [old, enrollment], finalExams: [{ ...mark, id: "old-mark", createdAt: at(5) }, mark] });
  assert.deepEqual(view.marks?.map(m => m.id), ["judge"]);
});
