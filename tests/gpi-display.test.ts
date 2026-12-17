import assert from "node:assert/strict";
import test from "node:test";
import { buildGpiDisplayModel, parseCommStyleItems, parseScoreMapJson } from "../src/lib/gpi-display";

test("parseScoreMapJson 去掉风险前导星号并过滤非法值", () => {
  const rows = parseScoreMapJson(
    JSON.stringify({
      "*过度情绪化": 1.4,
      "*焦虑": 4.8,
      过度自信: 2,
      无效文本: "abc",
    })
  );
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => [r.label, r.score, r.isCore]),
    [
      ["过度情绪化", 1.4, true],
      ["焦虑", 4.8, true],
      ["过度自信", 2, false],
    ]
  );
});

test("缺失敏锐学习时仍从胜任力细项自动补足雷达轴并按分值排序展示", () => {
  const model = buildGpiDisplayModel(
    {
      gpiRecommendation: "比较推荐",
      gpiRiskLevel: "低",
      gpiBaseScore: 5.9,
      gpiStressScore: 4.0,
      gpiWillpowerScore: 6.7,
      gpiEmpathyScore: 5.0,
      gpiLearningScore: null,
      gpiCompetencyJson: JSON.stringify({
        同理心: 5,
        支持性: 5.3,
        责任感: 8.1,
        结果驱动: 5.7,
        成功愿望: 5.2,
        抗压性: 4,
        意志力: 6.7,
        积极期望: 5,
      }),
      gpiRiskDetailsJson: JSON.stringify({
        "*过度情绪化": 0,
        过度自信: 2,
        过度表现: 2,
        苛刻强迫: 1,
        孤僻冷漠: 1,
      }),
      gpiValuesJson: "{}",
    },
    "作答有效性：高；工作执行：能推进目标形成产出，但遇到挫折时容易影响最终成果；协同合作：积极配合团队节奏"
  );

  assert.equal(model.hasAnyGpi, true);
  assert.equal(model.radarAxes.length, 6);
  assert.ok(model.radarAxes.some((axis) => axis.subject === "责任感" && axis.score === 8.1));
  assert.equal(model.competencies.length, 8);
  assert.equal(model.competencies[0].label, "责任感");
  assert.equal(model.competencies[0].level, "高");
  assert.equal(model.competencies[model.competencies.length - 1].label, "抗压性");
  assert.equal(model.competencies[model.competencies.length - 1].level, "偏低");
  assert.equal(model.riskItems.length, 5);
  assert.equal(model.riskItems.find((item) => item.label === "过度情绪化")?.isCore, true);
  assert.deepEqual(
    model.topStrengthTraits.map((item) => item.label),
    ["责任感", "意志力"]
  );
  assert.deepEqual(
    model.lowWatchTraits.map((item) => item.label),
    ["抗压性"]
  );
  assert.equal(model.commItems.length, 2);
  assert.equal(model.commItems[0].title, "工作执行");
});

test("空测评或纯空字符串时安全返回空状态", () => {
  const empty = buildGpiDisplayModel(null, "");
  assert.equal(empty.hasAnyGpi, false);
  assert.equal(empty.radarAxes.length, 0);
  assert.equal(parseCommStyleItems("").length, 0);
});
