import test from "node:test";
import assert from "node:assert/strict";
import { mergeParsedGpiResults, parseBeisenGpiText } from "../src/lib/gpi-parser";

test("解析综合简版报告 OCR 的推荐建议、风险等级与基础分", () => {
  const parsed = parseBeisenGpiText(
    "2027届校园招聘\n教师岗推荐建议：比较推荐\n心理风险 | 低\n教师基础 | 5.9\n"
  );
  assert.equal(parsed.recommendation, "比较推荐");
  assert.equal(parsed.riskLevel, "低");
  assert.equal(parsed.baseScore, 5.9);
  assert.ok(parsed.matchedCount >= 1);
});

test("兼容简版报告的心理风险测验写法与整体评价兜底", () => {
  const a = parseBeisenGpiText("教师岗推荐建议：强烈推荐\n心理风险测验 | 整体风险等级：中");
  assert.equal(a.recommendation, "强烈推荐");
  assert.equal(a.riskLevel, "中");

  const b = parseBeisenGpiText("教师岗推荐建议：谨慎推荐\n整体评价：整体风险等级为高，需关注");
  assert.equal(b.recommendation, "谨慎推荐");
  assert.equal(b.riskLevel, "高");
});

test("图例或矛盾表述不会被误判为推荐等级与风险等级", () => {
  const legend = parseBeisenGpiText(
    "教师岗推荐建议：强烈推荐 | 比较推荐 | 谨慎推荐 | 不推荐\n风险等级：高 / 中 / 低"
  );
  assert.equal(legend.recommendation, "");
  assert.equal(legend.riskLevel, "");

  const conflict = parseBeisenGpiText("教师岗推荐建议：比较推荐\n心理风险 | 高\n心理风险 | 低");
  assert.equal(conflict.recommendation, "比较推荐");
  assert.equal(conflict.riskLevel, "");
});

test("解析升级版报告 OCR 的分值前置、竖线与冒号分隔写法", () => {
  const parsed = parseBeisenGpiText(
    [
      "GPI个性测验测评报告升级版",
      "9.5同理心",
      "9.8支持性",
      "乐群性 | 7.9",
      "教师基础分 | 6.0",
      "抗压性 | 7.2",
      "意志力：6.4",
      "敏锐学习 7.6",
    ].join("\n")
  );
  assert.equal(parsed.baseScore, 6);
  assert.equal(parsed.stressScore, 7.2);
  assert.equal(parsed.willpowerScore, 6.4);
  assert.equal(parsed.empathyScore, 9.5);
  assert.equal(parsed.learningScore, 7.6);
  assert.equal(parsed.competency["同理心"], 9.5);
  assert.equal(parsed.competency["支持性"], 9.8);
  assert.equal(parsed.competency["乐群性"], 7.9);
});

test("OCR 漏掉小数点时按两位整数还原，10.0 保持 10", () => {
  const missingDot = parseBeisenGpiText("98支持性\n85意志力\n95同理心");
  assert.equal(missingDot.competency["支持性"], 9.8);
  assert.equal(missingDot.willpowerScore, 8.5);
  assert.equal(missingDot.empathyScore, 9.5);

  const withDecimal = parseBeisenGpiText("10.0支持性\n10抗压性");
  assert.equal(withDecimal.competency["支持性"], 10);
  assert.equal(withDecimal.stressScore, 1);
});

test("负数、越界分值与空白输入不会产生虚假分值", () => {
  const negative = parseBeisenGpiText("教师基础分-3\n-3同理心");
  assert.equal(negative.baseScore, undefined);
  assert.equal(negative.empathyScore, undefined);

  const outOfRange = parseBeisenGpiText("教师基础 | 12.5\n抗压性 99.1");
  assert.equal(outOfRange.baseScore, undefined);
  assert.equal(outOfRange.stressScore, undefined);

  const blank = parseBeisenGpiText("");
  assert.equal(blank.matchedCount, 0);
  assert.equal(blank.warnings.length, 1);
});

test("mergeParsedGpiResults 合并简版与升级版并重算匹配数", () => {
  const brief = parseBeisenGpiText("教师岗推荐建议：比较推荐\n心理风险 | 低\n教师基础 | 5.9");
  const full = parseBeisenGpiText(
    [
      "9.5同理心",
      "98支持性",
      "抗压性 | 7.2",
      "意志力 | 6.4",
      "敏锐学习 | 7.6",
      "3.1*焦虑",
    ].join("\n")
  );
  const merged = mergeParsedGpiResults(brief, full);
  assert.equal(merged.recommendation, "比较推荐");
  assert.equal(merged.riskLevel, "低");
  assert.equal(merged.baseScore, 5.9);
  assert.equal(merged.stressScore, 7.2);
  assert.equal(merged.willpowerScore, 6.4);
  assert.equal(merged.empathyScore, 9.5);
  assert.equal(merged.learningScore, 7.6);
  assert.equal(merged.competency["支持性"], 9.8);
  assert.equal(merged.riskDetails["*焦虑"], 3.1);
  assert.ok(merged.matchedCount > brief.matchedCount);
  assert.equal(merged.warnings.length, 0);

  const reversed = mergeParsedGpiResults(full, brief);
  assert.equal(reversed.recommendation, "比较推荐");
  assert.equal(reversed.riskLevel, "低");
  assert.equal(reversed.baseScore, 5.9);
  assert.equal(reversed.stressScore, 7.2);

  const emptyMerged = mergeParsedGpiResults(parseBeisenGpiText(""), parseBeisenGpiText(""));
  assert.equal(emptyMerged.matchedCount, 0);
  assert.ok(emptyMerged.warnings[0].includes("未能"));
});
