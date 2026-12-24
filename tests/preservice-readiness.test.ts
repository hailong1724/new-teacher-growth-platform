import assert from "node:assert/strict";
import test from "node:test";
import {
  applyTrainerEvalLevel,
  extractTrainerEvalLevel,
  parseReadinessOverride,
  readinessConfigId,
  resolvePreserviceReadiness,
  summarizeMissingReadiness,
  type PreserviceReadiness,
} from "../src/lib/preservice-readiness";

const blank = {
  assessment: null,
  submissionCount: 0,
  totalPoints: 0,
};

test("三项材料自动推导：无任何资料时全部待补", () => {
  const readiness = resolvePreserviceReadiness(blank);
  assert.equal(readiness.applyForm, false);
  assert.equal(readiness.gpi, false);
  assert.equal(readiness.material, false);
  assert.equal(readiness.applyFormManual, false);
  assert.equal(readiness.gpiManual, false);
  assert.equal(readiness.materialManual, false);
  assert.equal(readiness.readyCount, 0);
  assert.equal(readiness.totalCount, 3);
  assert.equal(readiness.isComplete, false);
});

test("申请表：面试材料或首面官任一存在即视为已齐", () => {
  assert.equal(
    resolvePreserviceReadiness({
      ...blank,
      assessment: { interviewPdfName: "面试记录.pdf" },
    }).applyForm,
    true
  );
  assert.equal(
    resolvePreserviceReadiness({
      ...blank,
      assessment: { firstInterviewer: "  王老师  " },
    }).applyForm,
    true
  );
  assert.equal(
    resolvePreserviceReadiness({
      ...blank,
      assessment: { interviewPdfName: "   ", firstInterviewer: "" },
    }).applyForm,
    false
  );
});

test("性格测评：材料、建议或有效基础分任一存在即视为已齐", () => {
  assert.equal(
    resolvePreserviceReadiness({
      ...blank,
      assessment: { gpiPdfName: "测评报告.pdf" },
    }).gpi,
    true
  );
  assert.equal(
    resolvePreserviceReadiness({
      ...blank,
      assessment: { gpiRecommendation: "建议关注沟通节奏" },
    }).gpi,
    true
  );
  assert.equal(
    resolvePreserviceReadiness({
      ...blank,
      assessment: { gpiBaseScore: 0 },
    }).gpi,
    true
  );
  assert.equal(
    resolvePreserviceReadiness({
      ...blank,
      assessment: { gpiPdfName: " ", gpiRecommendation: "", gpiBaseScore: Number.NaN },
    }).gpi,
    false
  );
});

test("开营物料：有提交记录或已有积分即视为已齐", () => {
  assert.equal(resolvePreserviceReadiness({ ...blank, submissionCount: 1 }).material, true);
  assert.equal(resolvePreserviceReadiness({ ...blank, totalPoints: 12 }).material, true);
  assert.equal(
    resolvePreserviceReadiness({ ...blank, submissionCount: 0, totalPoints: 0 }).material,
    false
  );
});

test("人工纠正双向优先于自动推导，并准确标记已人工核验", () => {
  const allPresent = {
    assessment: {
      interviewPdfName: "面试记录.pdf",
      firstInterviewer: "王老师",
      gpiPdfName: "测评报告.pdf",
      gpiRecommendation: "建议关注",
      gpiBaseScore: 82,
    },
    submissionCount: 3,
    totalPoints: 20,
  };
  const forcedMissing = resolvePreserviceReadiness({
    ...allPresent,
    override: { applyForm: false, gpi: false, material: false },
  });
  assert.equal(forcedMissing.readyCount, 0);
  assert.equal(forcedMissing.isComplete, false);
  assert.equal(forcedMissing.applyFormManual, true);
  assert.equal(forcedMissing.gpiManual, true);
  assert.equal(forcedMissing.materialManual, true);

  const forcedReady = resolvePreserviceReadiness({
    ...blank,
    override: { applyForm: true, gpi: true, material: true },
  });
  assert.equal(forcedReady.readyCount, 3);
  assert.equal(forcedReady.isComplete, true);
  assert.equal(forcedReady.applyForm, true);
  assert.equal(forcedReady.gpi, true);
  assert.equal(forcedReady.material, true);

  const partial = resolvePreserviceReadiness({
    ...blank,
    assessment: { interviewPdfName: "面试记录.pdf" },
    override: { gpi: true },
  });
  assert.equal(partial.applyForm, true);
  assert.equal(partial.applyFormManual, false);
  assert.equal(partial.gpi, true);
  assert.equal(partial.gpiManual, true);
  assert.equal(partial.materialManual, false);
  assert.equal(partial.readyCount, 2);
  assert.equal(partial.isComplete, false);
});

test("配置键按报名记录隔离", () => {
  assert.equal(readinessConfigId("enr_1"), "preservice_readiness:enr_1");
});

test("解析人工纠正：空值、坏 JSON、非布尔字段都安全忽略", () => {
  assert.deepEqual(parseReadinessOverride(null), {});
  assert.deepEqual(parseReadinessOverride(undefined), {});
  assert.deepEqual(parseReadinessOverride(""), {});
  assert.deepEqual(parseReadinessOverride("{not json"), {});
  assert.deepEqual(parseReadinessOverride("[]"), {});
  assert.deepEqual(parseReadinessOverride("null"), {});
  assert.deepEqual(parseReadinessOverride('"text"'), {});

  assert.deepEqual(
    parseReadinessOverride(
      JSON.stringify({
        applyForm: true,
        gpi: false,
        material: "yes",
        updatedBy: "王老师",
        updatedAt: "2026-01-02T03:04:05.000Z",
        extra: 1,
      })
    ),
    {
      applyForm: true,
      gpi: false,
      updatedBy: "王老师",
      updatedAt: "2026-01-02T03:04:05.000Z",
    }
  );
  assert.deepEqual(
    parseReadinessOverride(JSON.stringify({ applyForm: 1, gpi: null, updatedBy: 2 })),
    {}
  );
});

test("缺材料汇总：逐项计数并给出姓名清单", () => {
  const make = (
    applyForm: boolean,
    gpi: boolean,
    material: boolean
  ): PreserviceReadiness => {
    const readyCount = Number(applyForm) + Number(gpi) + Number(material);
    return {
      applyForm,
      gpi,
      material,
      applyFormManual: false,
      gpiManual: false,
      materialManual: false,
      readyCount,
      totalCount: 3,
      isComplete: readyCount === 3,
    };
  };
  const summary = summarizeMissingReadiness([
    { name: "张三", stage: "职前培训中", readiness: make(true, true, true) },
    { name: "李四", stage: "职前培训中", readiness: make(false, true, true) },
    { name: "王五", stage: "职前培训中", readiness: make(true, false, false) },
  ]);
  assert.equal(summary.missingCount, 3);
  assert.deepEqual(summary.missingApplyFormNames, ["李四"]);
  assert.deepEqual(summary.missingGpiNames, ["王五"]);
  assert.deepEqual(summary.missingMaterialNames, ["王五"]);

  const empty = summarizeMissingReadiness([]);
  assert.deepEqual(empty, {
    missingCount: 0,
    missingApplyFormNames: [],
    missingGpiNames: [],
    missingMaterialNames: [],
  });
});

test("培训师快评：识别开头档位，忽略前导空白", () => {
  assert.equal(extractTrainerEvalLevel("【优秀】课堂稳"), "优秀");
  assert.equal(extractTrainerEvalLevel("   【合格】思路清楚"), "合格");
  assert.equal(extractTrainerEvalLevel("【不合格】需要复训"), "不合格");
  assert.equal(extractTrainerEvalLevel("表现优秀"), null);
  assert.equal(extractTrainerEvalLevel(""), null);
  assert.equal(extractTrainerEvalLevel(null), null);
  assert.equal(extractTrainerEvalLevel(undefined), null);
});

test("培训师快评：前置、替换与再次点击取消", () => {
  // 前置档位
  assert.equal(applyTrainerEvalLevel("课堂节奏稳", "优秀"), "【优秀】 课堂节奏稳");
  assert.equal(applyTrainerEvalLevel("", "合格"), "【合格】");
  assert.equal(applyTrainerEvalLevel("   ", "合格"), "【合格】");
  assert.equal(applyTrainerEvalLevel(undefined, "不合格"), "【不合格】");

  // 替换已有档位并保留评语
  assert.equal(
    applyTrainerEvalLevel("【合格】 讲解清晰", "优秀"),
    "【优秀】 讲解清晰"
  );
  assert.equal(
    applyTrainerEvalLevel("【不合格】需要复训", "合格"),
    "【合格】需要复训"
  );

  // 同档再次点击取消，保留剩余评语
  assert.equal(applyTrainerEvalLevel("【优秀】 讲解清晰", "优秀"), "讲解清晰");
  assert.equal(applyTrainerEvalLevel("【优秀】讲解清晰", "优秀"), "讲解清晰");
  assert.equal(applyTrainerEvalLevel("【优秀】", "优秀"), "");
  assert.equal(applyTrainerEvalLevel("【优秀】 ", "优秀"), "");
});
