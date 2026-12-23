import assert from "node:assert/strict";
import test from "node:test";
import {
  MENTORSHIP_RUBRIC_ITEMS,
  parseRubricScoresJson,
  splitScoreIntoRubric,
  sumRubricScores,
  validateRubricScores,
} from "../src/lib/mentorship-rubric";

const full = {
  teachingGoal: 18,
  contentDesign: 17,
  materialsBoard: 16,
  languageAccuracy: 19,
  interactionMgmt: 16,
};

test("评课表固定 5 个维度，每项满分 20 分", () => {
  assert.deepEqual(
    MENTORSHIP_RUBRIC_ITEMS.map((item) => [item.key, item.label, item.max]),
    [
      ["teachingGoal", "教学目标", 20],
      ["contentDesign", "教学内容设计", 20],
      ["materialsBoard", "教具与板书设计", 20],
      ["languageAccuracy", "教师语言准确性", 20],
      ["interactionMgmt", "互动与课堂管理", 20],
    ]
  );
});

test("5 项全填时服务端计算总分并序列化", () => {
  const result = validateRubricScores(full);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.scores, full);
  assert.equal(result.total, 86);
  assert.equal(result.json, JSON.stringify(full));
  assert.deepEqual(parseRubricScoresJson(result.json), full);
});

test("全 0 分是合法分项，保留为 0 分记录", () => {
  const zero = {
    teachingGoal: 0,
    contentDesign: 0,
    materialsBoard: 0,
    languageAccuracy: 0,
    interactionMgmt: 0,
  };
  const result = validateRubricScores(zero, 0);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.total, 0);
  assert.equal(result.json, JSON.stringify(zero));
});

test("缺项、未知键、越界与非数字分项一律拒绝", () => {
  const missing = { ...full } as Record<string, unknown>;
  delete missing.interactionMgmt;
  assert.equal(validateRubricScores(missing).ok, false);
  assert.equal(validateRubricScores({ ...full, extra: 1 }).ok, false);
  assert.equal(validateRubricScores({ ...full, teachingGoal: 21 }).ok, false);
  assert.equal(validateRubricScores({ ...full, teachingGoal: -1 }).ok, false);
  assert.equal(validateRubricScores({ ...full, teachingGoal: "18" }).ok, false);
  assert.equal(validateRubricScores({ ...full, teachingGoal: Number.NaN }).ok, false);
  assert.equal(validateRubricScores([]).ok, false);
  assert.equal(validateRubricScores("18").ok, false);
});

test("未填分项时兼容旧总分录入；总分与分项冲突时拒绝", () => {
  const legacy = validateRubricScores(null);
  assert.deepEqual(legacy, { ok: true, scores: null, total: null, json: "" });
  assert.deepEqual(validateRubricScores(undefined), {
    ok: true,
    scores: null,
    total: null,
    json: "",
  });
  assert.equal(validateRubricScores(full, 86).ok, true);
  assert.equal(validateRubricScores(full, "86").ok, true);
  assert.equal(validateRubricScores(full, "").ok, true);
  assert.equal(validateRubricScores(full, null).ok, true);
  assert.equal(validateRubricScores(full, 85).ok, false);
  assert.equal(validateRubricScores(full, "abc").ok, false);
});

test("小数分项保留 1 位小数合计，parse 拒绝损坏或不完整内容", () => {
  const decimal = {
    teachingGoal: 18.5,
    contentDesign: 17.5,
    materialsBoard: 16.5,
    languageAccuracy: 19,
    interactionMgmt: 16,
  };
  assert.equal(sumRubricScores(decimal), 87.5);
  const result = validateRubricScores(decimal);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.total, 87.5);
  assert.equal(parseRubricScoresJson(""), null);
  assert.equal(parseRubricScoresJson("{bad"), null);
  assert.equal(parseRubricScoresJson("[]"), null);
  assert.equal(parseRubricScoresJson(JSON.stringify({ teachingGoal: 10 })), null);
  assert.equal(parseRubricScoresJson(JSON.stringify({ ...full, extra: 1 })), null);
  assert.equal(parseRubricScoresJson(JSON.stringify({ ...full, teachingGoal: 25 })), null);
});

test("splitScoreIntoRubric 保证 5 项和严格等于原总分且每项 0–20", () => {
  for (const total of [0, 1, 4, 5, 70, 74, 78, 86, 92, 99, 100]) {
    const scores = splitScoreIntoRubric(total);
    assert.equal(scores.teachingGoal + scores.contentDesign + scores.materialsBoard +
      scores.languageAccuracy + scores.interactionMgmt, total);
    for (const value of Object.values(scores)) {
      assert.ok(value >= 0 && value <= 20, `${total} -> ${value}`);
      assert.ok(Number.isInteger(value), `${total} -> ${value}`);
    }
    assert.equal(sumRubricScores(scores), total);
    const validation = validateRubricScores(scores, total);
    assert.equal(validation.ok, true, String(total));
  }
  const decimal = splitScoreIntoRubric(86.5);
  assert.equal(sumRubricScores(decimal), 86.5);
  for (const value of Object.values(decimal)) {
    assert.ok(value >= 0 && value <= 20);
  }
  assert.equal(validateRubricScores(decimal, 86.5).ok, true);
});
