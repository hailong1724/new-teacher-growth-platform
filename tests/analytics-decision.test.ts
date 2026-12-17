import assert from "node:assert/strict";
import test from "node:test";
import {
  admissionCounts, computeGpiDeepAnalysis, computePivotTable, evaluateSavedMetrics,
  hasGpiData, resolveDimension, summarizeExam, type TeacherAnalyticsInput,
} from "../src/lib/analytics-engine";
import { buildTerminalDossier } from "../src/lib/terminal-dossier";

const at = (day: number) => new Date(Date.UTC(2026, 1, day));
const enrollment = {
  id: "enrolled", cohortId: "batch", round: 2, status: "完成", createdAt: at(2), updatedAt: at(7),
  scoresJson: "{}", totalPoints: 0, subjectTestScore: null,
};
const approval = {
  id: "decision", enrollmentId: enrollment.id, gate: "principal", round: 2, decision: "通过", createdAt: at(6),
};
const candidate = {
  stage: "待入职", cohortId: "batch", trainingRound: 2, onboardDate: null, churnRecord: null, enrollments: [enrollment],
  admissionApprovals: [approval], careerEvents: [{ kind: "录用", source: approval.id }],
};

test("终审按本期本轮每人一次；已放弃不消失，缺证和已到岗状态分开", () => {
  const result = admissionCounts([
    candidate, { ...candidate, stage: "已放弃入职" },
    { ...candidate, stage: "项目试用期", onboardDate: "2026-02-07", admissionApprovals: [approval, approval] },
  ], "2026-02-10");
  assert.deepEqual(result, { confirmed: 3, withdrawn: 1, pendingOrStarted: 2, missingEvent: 0, unverified: 0 });
  const old = admissionCounts([
    { ...candidate, trainingRound: 3 }, { ...candidate, cohortId: "other" },
    { ...candidate, admissionApprovals: [] }, { ...candidate, careerEvents: [] },
  ], "2026-02-10");
  assert.deepEqual(old, { confirmed: 1, withdrawn: 0, pendingOrStarted: 4, missingEvent: 1, unverified: 3 });
});

test("正式终试不随评委先后变化，不把旧轮与未识别等级归入 C", () => {
  const a = { id: "a", judgeName: "甲", round: 2, createdAt: at(3), grade: "A", result: "通过",
    teachingContent: "合格", teachingForm: "合格", teachingState: "合格", strengths: "", improvements: "" };
  const b = { ...a, id: "b", judgeName: "乙", grade: "B", createdAt: at(4) };
  const read = (...finalExams: (typeof a)[]) => summarizeExam(buildTerminalDossier({
    ...candidate, finalExams, admissionApprovals: [{ ...approval, gate: "trainer" }],
    pendingTransferProject: "", finalDecisionStatus: "通过",
  }, "合成期次"));
  assert.deepEqual(read(a, b), { decision: "通过", grade: "评委等级有分歧" });
  assert.deepEqual(read(a, b), read(b, a));
  assert.deepEqual(read({ ...a, round: 1 }), { decision: "待核验", grade: "待核验" });
  assert.equal(read({ ...b, grade: "不明" }).grade, "待核验");
  assert.equal(read({ ...a, round: 1 }, b).grade, "B档(B+/B/B-)");
});

function rows(size: number, stage: string, stress: number | null): TeacherAnalyticsInput[] {
  return Array.from({ length: size }, (_, i) => ({
    id: "private-id-" + stage + i, name: "private-name-" + i, stage, project: "合成",
    schoolTag: "", education: "", majorCategory: "", isUngraduated: false, certStatus: "", channel: "",
    isLocal: null, mentorName: "", isExcellent: false, finalExams: [], teachingMetrics: [], preService: null,
    assessment: { gpiBaseScore: null, gpiStressScore: stress, gpiWillpowerScore: null,
      gpiEmpathyScore: null, gpiLearningScore: null, gpiRecommendation: "", gpiRiskLevel: "",
      gpiRiskDetailsJson: "{}", gpiCompetencyJson: "{}", gpiValuesJson: "{}" },
  }));
}
const rule = { id: "rule", name: "合成组", dimension1: "gpi_stress_band", targetValue1: "< 4.5 偏弱",
  dimension2: "", targetValue2: "", cohortScope: "all_onboarded", focusTarget: "churn",
  note: "", createdAt: at(2), createdBy: "统计员" };
const pivot = (people: TeacherAnalyticsInput[]) => computePivotTable(people, rule.dimension1, "", rule.cohortScope);
const tracked = (people: TeacherAnalyticsInput[]) => evaluateSavedMetrics(people, [rule])[0];

test("部分评语、空行不等于测评；未知生源不填外地，按项排除空分并保留真实零", () => {
  const blank = rows(7, "独立阶段", null);
  assert.equal(hasGpiData(blank[0].assessment), false);
  assert.equal(resolveDimension("is_local").extract(blank[0]), "未录入");
  assert.equal(resolveDimension(rule.dimension1).extract(blank[0]), "未录入");
  const result = computeGpiDeepAnalysis([...blank, ...rows(5, "独立阶段", 0), ...rows(5, "常规离职", 6)]);
  assert.equal(result.assessedCount, 10);
  assert.deepEqual(result.scoreCoverage.map(r => r.count), [0, 10, 0, 0, 0]);
  assert.equal(result.core.length, 1);
  assert.deepEqual([result.core[0].independentN, result.core[0].retainedAvg, result.core[0].lostAvg], [5, 0, 6]);
});

test("自由组合与固定追踪用原始人数计算，1/10 对 1/300 是 30 倍；整体零事件不报倍数", () => {
  const people = [...rows(1, "常规离职", 1), ...rows(9, "项目试用期", 1), ...rows(290, "独立阶段", 8)];
  const result = pivot(people), saved = tracked(people);
  assert.equal(result.baseline.negativeRate, 0.33);
  assert.equal(result.rows.find(r => r.key1 === rule.targetValue1)?.lift, 30);
  assert.deepEqual([saved.total, saved.negativeCount, saved.baselineCount, saved.baselineTotal, saved.lift], [10, 1, 1, 300, 30]);
  assert.equal(tracked(people.slice(1)).lift, null);
  assert.ok(pivot(people.slice(1)).rows.every(r => r.lift === null));
  assert.equal(evaluateSavedMetrics(people, [{ ...rule, focusTarget: "retention" }])[0].lift, 0);
  assert.doesNotMatch(JSON.stringify(saved), /private-id|private-name|matchedTeachers/);
});

test("敏感组及其余人均需满五人；人数不足不回传成员、计数或精确比率", () => {
  for (const [n, other] of [[1, 0], [1, 20], [20, 1], [4, 5]]) {
    const people = [...rows(n, "常规离职", 2), ...rows(other, "独立阶段", 8)];
    const saved = tracked(people), result = pivot(people);
    assert.ok(saved.lowSample);
    for (const key of ["total", "negativeCount", "regularized", "negativeRate", "regRate", "lift",
      "baselineCount", "baselineTotal", "baselineNegativeRate", "baselineRegRate"] as const) assert.equal(saved[key], null);
    assert.equal(result.suppressed, true);
    assert.deepEqual(result.rows, []);
    assert.doesNotMatch(JSON.stringify([saved, result]), /private-id|private-name|matchedTeachers/);
  }
  assert.equal(pivot(rows(1, "常规离职", 2)).baseline.negativeRate, null);
  assert.equal(tracked([...rows(5, "常规离职", 2), ...rows(5, "独立阶段", 8)]).negativeRate, 100);
});
