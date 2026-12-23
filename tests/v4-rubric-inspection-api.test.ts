import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateInspectionTeacherFeedback,
  buildMentorSummaryFeedback,
  sanitizeFeedbackForMentor,
  type InspectionFeedbackRecord,
} from "../src/lib/inspection-feedback";
import { scoreTemplateItems } from "../src/lib/rubric-scoring";
import {
  DEFAULT_RUBRIC_T1_REHEARSAL,
  DEFAULT_RUBRIC_T3_INSPECTION,
  validateRubricTemplateDraft,
} from "../src/lib/rubric-template";

test("sanitizeFeedbackForMentor 过滤过激与污名化原词，保留教学事实和改进行动", () => {
  const raw =
    "建议直接淘汰，一票否决；该老师废物一个、差劲，课堂导入拖沓。建议增加板书示范并复训互动提问。";
  const cleaned = sanitizeFeedbackForMentor(raw);
  for (const banned of ["淘汰", "一票否决", "废物", "差劲"]) {
    assert.equal(cleaned.includes(banned), false, `仍包含敏感词：${banned}`);
  }
  assert.ok(cleaned.includes("课堂导入拖沓"));
  assert.ok(cleaned.includes("建议增加板书示范并复训互动提问"));
  assert.equal(sanitizeFeedbackForMentor(undefined), "");
  assert.equal(sanitizeFeedbackForMentor(null), "");
  assert.equal(sanitizeFeedbackForMentor(123), "");
  // 不误伤正常词语
  assert.equal(sanitizeFeedbackForMentor("课堂氛围灿烂，互动自然"), "课堂氛围灿烂，互动自然");
});

test("70 与 100 混排：仅 scored 进入均分分母，分项均分与优缺点去重合并", () => {
  const records: InspectionFeedbackRecord[] = [
    {
      id: "r1",
      teacherId: "t1",
      teacherName: "张老师",
      project: "双语故事",
      judgeName: "评委A",
      rowStatus: "scored",
      hasServiceSection: true,
      classroomScore: 70,
      classroomMax: 100,
      serviceScore: 80,
      serviceMax: 100,
      totalScore: 150,
      effectiveMaxScore: 200,
      scorePct: 75,
      itemScoresJson: JSON.stringify({ c1_goal: 7, c8_empathy: 8 }),
      classroomStrengths: "目标清晰\n互动自然",
      classroomImprovements: "时间分配偏长",
      serviceStrengths: "共情到位",
      serviceImprovements: "建议给家长可执行步骤",
    },
    {
      id: "r2",
      teacherId: "t1",
      teacherName: "张老师",
      project: "双语故事",
      judgeName: "评委B",
      rowStatus: "scored",
      hasServiceSection: true,
      classroomScore: 100,
      classroomMax: 100,
      serviceScore: 100,
      serviceMax: 100,
      totalScore: 200,
      effectiveMaxScore: 200,
      scorePct: 100,
      itemScoresJson: JSON.stringify({ c1_goal: 10, c8_empathy: 10 }),
      classroomStrengths: "目标清晰",
      classroomImprovements: "时间分配偏长\n提问面可再扩大",
      serviceStrengths: "共情到位",
      serviceImprovements: "建议给家长可执行步骤",
    },
  ];

  const [agg] = aggregateInspectionTeacherFeedback(records);
  assert.equal(agg.teacherId, "t1");
  assert.equal(agg.scoredCount, 2);
  assert.equal(agg.totalRecords, 2);
  assert.equal(agg.overallAvgPct, 87.5);
  assert.equal(agg.classroomAvgPct, 85);
  assert.equal(agg.serviceAvgPct, 90);
  assert.deepEqual(agg.itemAverages, { c1_goal: 8.5, c8_empathy: 9 });
  assert.deepEqual(agg.strengths, ["目标清晰", "互动自然", "共情到位"]);
  assert.deepEqual(agg.improvements, ["时间分配偏长", "建议给家长可执行步骤", "提问面可再扩大"]);
  assert.equal(agg.hasPartialWarning, false);
  assert.equal(agg.isOnLeave, false);
  assert.equal(agg.isPotentialModel, false);
});

test("70/100 无磨服混排：均分 85 且 serviceAvgPct 为 null", () => {
  const [agg] = aggregateInspectionTeacherFeedback([
    {
      teacherId: "t2",
      rowStatus: "scored",
      classroomScore: 70,
      classroomMax: 100,
      scorePct: 70,
    },
    {
      teacherId: "t2",
      rowStatus: "scored",
      classroomScore: 100,
      classroomMax: 100,
      scorePct: 100,
    },
  ]);
  assert.equal(agg.overallAvgPct, 85);
  assert.equal(agg.classroomAvgPct, 85);
  assert.equal(agg.serviceAvgPct, null);
});

test("comment_only 仅汇总评语，不进入均分分母也不拉低均分", () => {
  const records: InspectionFeedbackRecord[] = [
    {
      teacherId: "t3",
      rowStatus: "scored",
      classroomScore: 70,
      classroomMax: 100,
      scorePct: 70,
      classroomStrengths: "环节清晰",
    },
    {
      teacherId: "t3",
      rowStatus: "comment_only",
      classroomStrengths: "板书工整",
      classroomImprovements: "可增加课堂检测",
    },
  ];
  const [agg] = aggregateInspectionTeacherFeedback(records);
  assert.equal(agg.scoredCount, 1);
  assert.equal(agg.commentOnlyCount, 1);
  assert.equal(agg.overallAvgPct, 70);
  assert.equal(agg.classroomAvgPct, 70);
  assert.deepEqual(agg.strengths, ["环节清晰", "板书工整"]);
  assert.deepEqual(agg.improvements, ["可增加课堂检测"]);

  const [onlyComment] = aggregateInspectionTeacherFeedback([
    {
      teacherId: "t3b",
      rowStatus: "comment_only",
      classroomImprovements: "建议补充学情分析",
    },
  ]);
  assert.equal(onlyComment.overallAvgPct, null);
  assert.equal(onlyComment.classroomAvgPct, null);
  assert.equal(onlyComment.scoredCount, 0);
  assert.equal(onlyComment.commentOnlyCount, 1);
  assert.deepEqual(onlyComment.improvements, ["建议补充学情分析"]);
});

test("absent 标记请假，不计 0 分；与 scored 混排时均分不受影响", () => {
  const [onlyAbsent] = aggregateInspectionTeacherFeedback([
    {
      teacherId: "t4",
      rowStatus: "absent",
      conclusion: "请假",
    },
  ]);
  assert.equal(onlyAbsent.absentCount, 1);
  assert.equal(onlyAbsent.scoredCount, 0);
  assert.equal(onlyAbsent.overallAvgPct, null);
  assert.equal(onlyAbsent.classroomAvgPct, null);
  assert.equal(onlyAbsent.isOnLeave, true);
  assert.ok(onlyAbsent.suggestedSummaryFeedback.includes("请假"));
  assert.equal(onlyAbsent.suggestedSummaryFeedback.includes("0%"), false);

  const [mixed] = aggregateInspectionTeacherFeedback([
    {
      teacherId: "t4b",
      rowStatus: "scored",
      classroomScore: 80,
      classroomMax: 100,
      scorePct: 80,
    },
    {
      teacherId: "t4b",
      rowStatus: "absent",
      conclusion: "请假",
    },
  ]);
  assert.equal(mixed.absentCount, 1);
  assert.equal(mixed.scoredCount, 1);
  assert.equal(mixed.overallAvgPct, 80);
  assert.equal(mixed.isOnLeave, false);
});

test("partial_scored 标记 hasPartialWarning 且不进入均分分母", () => {
  const [agg] = aggregateInspectionTeacherFeedback([
    {
      teacherId: "t5",
      rowStatus: "scored",
      classroomScore: 90,
      classroomMax: 100,
      scorePct: 90,
    },
    {
      teacherId: "t5",
      rowStatus: "partial_scored",
      classroomScore: 40,
      classroomMax: 100,
      scorePct: 40,
      classroomImprovements: "部分分项尚未评完",
    },
  ]);
  assert.equal(agg.hasPartialWarning, true);
  assert.equal(agg.partialScoredCount, 1);
  assert.equal(agg.scoredCount, 1);
  assert.equal(agg.overallAvgPct, 90);
  assert.equal(agg.classroomAvgPct, 90);
  assert.deepEqual(agg.improvements, ["部分分项尚未评完"]);

  const [onlyPartial] = aggregateInspectionTeacherFeedback([
    {
      teacherId: "t5b",
      rowStatus: "partial_scored",
      classroomScore: 40,
      classroomMax: 100,
      scorePct: 40,
    },
  ]);
  assert.equal(onlyPartial.hasPartialWarning, true);
  assert.equal(onlyPartial.overallAvgPct, null);
  assert.equal(onlyPartial.scoredCount, 0);
});

test("导师反馈摘要结构化输出且敏感词过滤，支持 confirmedFeedback 优先", () => {
  const [agg] = aggregateInspectionTeacherFeedback([
    {
      teacherId: "t6",
      teacherName: "李老师",
      rowStatus: "scored",
      classroomScore: 70,
      classroomMax: 100,
      scorePct: 70,
      classroomStrengths: "课堂提问有效",
      classroomImprovements: "建议淘汰该老师，课堂节奏偏慢",
      mentorSummaryFeedback: "已确认摘要：一票否决，但课堂提问有效",
    },
  ]);
  assert.equal(agg.confirmedFeedback.includes("淘汰"), false);
  assert.equal(agg.confirmedFeedback.includes("一票否决"), false);
  assert.ok(agg.confirmedFeedback.includes("课堂提问有效"));

  const summary = buildMentorSummaryFeedback(agg);
  assert.ok(summary.includes("【优点】"));
  assert.ok(summary.includes("【待提升】"));
  assert.ok(summary.includes("课堂提问有效"));
  assert.ok(summary.includes("课堂节奏偏慢"));
  for (const banned of ["淘汰", "一票否决", "废物", "差劲"]) {
    assert.equal(summary.includes(banned), false);
  }
});

test("评分模板预警严格使用模板自身 alertThresholdPct，不再写死 <75", () => {
  const t1Scores = {
    teachingGoal: 15,
    contentDesign: 15,
    materialsBoard: 14,
    languageAccuracy: 15,
    interactionMgmt: 13,
  }; // 72 分：T1 阈值 70，不应预警
  const t1 = scoreTemplateItems(DEFAULT_RUBRIC_T1_REHEARSAL, t1Scores);
  assert.equal(t1.ok, true);
  if (t1.ok) {
    assert.equal(t1.computed.scorePct, 72);
    assert.equal(t1.computed.isAlert, false);
  }

  const t3Scores = {
    c1_goal: 5,
    c2_design: 5,
    c3_flow: 5,
    c4_language: 5,
    c5_tools: 5,
    c6_management: 5,
    c7_interaction: 5,
    c8_empathy: 5,
    c9_problem_solving: 5,
    c10_actionable_advice: 5,
  }; // 50 分：T3 阈值 50，达到阈值不预警
  const t3AtThreshold = scoreTemplateItems(DEFAULT_RUBRIC_T3_INSPECTION, t3Scores);
  assert.equal(t3AtThreshold.ok, true);
  if (t3AtThreshold.ok) {
    assert.equal(t3AtThreshold.computed.scorePct, 50);
    assert.equal(t3AtThreshold.computed.isAlert, false);
  }
  const t3Below = scoreTemplateItems(DEFAULT_RUBRIC_T3_INSPECTION, {
    ...t3Scores,
    c1_goal: 4,
  });
  assert.equal(t3Below.ok, true);
  if (t3Below.ok) {
    assert.equal(t3Below.computed.scorePct, 49);
    assert.equal(t3Below.computed.isAlert, true);
  }
});

test("评分模板草稿校验拒绝缺分块、重复键、越界满分与非法能力编码", () => {
  const base = {
    sections: [{ key: "classroom", label: "课堂", optional: false }],
    items: [
      {
        key: "c1_goal",
        label: "教学目标",
        section: "classroom",
        max: 10,
        capabilityCodes: ["c1_goal"],
      },
    ],
    gradeBands: [{ min: 0, label: "起步" }],
    gradeMode: "pct",
    alertThresholdPct: 60,
    publicMode: "band_and_focus",
  };
  assert.equal(validateRubricTemplateDraft(base).ok, true);
  assert.equal(validateRubricTemplateDraft({ ...base, sections: [] }).ok, false);
  assert.equal(
    validateRubricTemplateDraft({
      ...base,
      items: [base.items[0], { ...base.items[0] }],
    }).ok,
    false
  );
  assert.equal(
    validateRubricTemplateDraft({
      ...base,
      items: [{ ...base.items[0], max: 0 }],
    }).ok,
    false
  );
  assert.equal(
    validateRubricTemplateDraft({
      ...base,
      items: [{ ...base.items[0], capabilityCodes: ["bad_code"] }],
    }).ok,
    false
  );
  assert.equal(validateRubricTemplateDraft({ ...base, alertThresholdPct: 101 }).ok, false);
});
