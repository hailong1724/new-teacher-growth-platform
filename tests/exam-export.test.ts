import test from "node:test";
import assert from "node:assert/strict";
import { examExportMatches, examExportSnapshot } from "../src/lib/exam-export";

const a = { id: "a", trainingRound: 1, updatedAt: new Date("2026-02-01"), name: "合成姓名",
  examEntry: { points: 61 }, finalExams: [{ id: "score1", strengths: "合成评语" }, { id: "score2", strengths: "" }] };
const b = { ...a, id: "b" };

test("终试导出使用当前项目与考核组的交集", () => {
  const t = { project: "甲", drawGroup: "一组" };
  assert.ok(examExportMatches(t, "甲", "一组"));
  assert.ok(examExportMatches(t, "全部", "全部组别"));
  assert.ok(!examExportMatches(t, "乙", "一组"));
  assert.ok(!examExportMatches(t, "甲", "二组"));
  assert.ok(examExportMatches({ project: "甲" }, "甲", "默认组"));
});

test("只有名单、版本、当前轮次、可见评分一致才可使用回执，顺序不影响结果", () => {
  const stamp = examExportSnapshot([a, b]);
  assert.doesNotMatch(stamp, /合成姓名|合成评语/);
  assert.equal(stamp, examExportSnapshot([b, { ...a, updatedAt: a.updatedAt.toISOString(), finalExams: [...a.finalExams].reverse() }]));
  for (const changed of [{ id: "c" }, { trainingRound: 2 }, { updatedAt: new Date("2026-02-02") },
    { blindReviewLocked: true }, { finalExams: [] }, { examEntry: { points: 62 } }]) {
    assert.notEqual(stamp, examExportSnapshot([b, { ...a, ...changed }]));
  }
});
