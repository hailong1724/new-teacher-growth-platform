import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const mentorshipSource = readFileSync(
  new URL("../src/app/api/mentorship/route.ts", import.meta.url),
  "utf8"
);
const inspectionListSource = readFileSync(
  new URL("../src/app/api/quality-inspections/route.ts", import.meta.url),
  "utf8"
);
const inspectionDetailSource = readFileSync(
  new URL("../src/app/api/quality-inspections/[id]/route.ts", import.meta.url),
  "utf8"
);
const pushFeedbackSource = readFileSync(
  new URL("../src/app/api/quality-inspections/[id]/push-feedback/route.ts", import.meta.url),
  "utf8"
);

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

test("B2 推送课检反馈校验场次与教师项目范围，响应仅返回摘要统计", () => {
  assert.ok(pushFeedbackSource.includes("operatorProjectScope"));
  assert.ok(pushFeedbackSource.includes("const allowed = user.projects ?? []"));
  assert.ok(
    pushFeedbackSource.includes("recordsOutsideProjectScope(session.records, scopedProjects)")
  );
  assert.ok(pushFeedbackSource.includes("无权推送非管辖项目教师的课检反馈"));
  assert.ok(
    pushFeedbackSource.includes("return NextResponse.json({\n      pushedCount,\n      skippedCount,\n      results,\n    });")
  );
  assert.equal(pushFeedbackSource.includes("session: updatedSession"), false);
  assert.equal(pushFeedbackSource.includes("session: session"), false);
  assert.equal(pushFeedbackSource.includes("feedback,\n        notified"), false);
  assert.equal(pushFeedbackSource.includes("mentorUserId,\n        ...(skipReason"), false);
});

test("W2 仅当有效导师账号存在并成功写入站内通知时才标记已推送", () => {
  assert.match(
    pushFeedbackSource,
    /if \(mentorUserId\) \{\s*await prisma\.\$transaction\(async \(tx\) => \{\s*await tx\.qualityInspectionRecord\.updateMany\([\s\S]*?feedbackPushedAt: pushedAt,[\s\S]*?await tx\.notification\.create\(/
  );
  assert.equal((pushFeedbackSource.match(/feedbackPushedAt:/g) ?? []).length, 1);
  assert.ok(pushFeedbackSource.includes("带教导师账号不可用"));
  assert.ok(pushFeedbackSource.includes("接收账号包含新师身份，已跳过推送"));
  assert.ok(pushFeedbackSource.includes("未找到当前在带导师"));
});

test("B3 课检追加/查询/改状态均校验项目归属，记录项目强制取新师档案项目", () => {
  assert.ok(inspectionListSource.includes("project: teacher.project"));
  assert.equal(inspectionListSource.includes("recordInput.project"), false);
  assert.ok(
    inspectionListSource.includes(
      "recordsOutsideProjectScope(existingSession.records ?? [], scopedProjects)"
    )
  );
  assert.ok(inspectionDetailSource.includes("scopedProjects.includes(recordProject)"));
  assert.ok(inspectionDetailSource.includes("scopedProjects.includes(teacherProject)"));
  assert.ok(
    inspectionDetailSource.includes("recordsOutsideProjectScope(session.records, scopedProjects)")
  );
  assert.ok(inspectionDetailSource.includes("即使只改场次状态"));
});

test("B6 已有模板版本的磨课记录编辑时禁止回退旧分支清除模板绑定", () => {
  assert.ok(
    mentorshipSource.includes(
      'const existingTemplateVersionId = existing.templateVersionId ?? "";'
    )
  );
  assert.ok(mentorshipSource.includes("已绑定评分模板的记录不能清除模板绑定"));
  assert.ok(mentorshipSource.includes("已使用评分模板的记录不能清除模板绑定或回退旧版评分"));
  assert.ok(mentorshipSource.includes("body.rubricScores !== undefined && !existingTemplateVersionId"));
  const legacyStart = mentorshipSource.indexOf(
    "body.rubricScores !== undefined && !existingTemplateVersionId"
  );
  const legacyEnd = mentorshipSource.indexOf("} else {", legacyStart);
  assert.ok(legacyStart >= 0 && legacyEnd > legacyStart);
  const legacyBranch = mentorshipSource.slice(legacyStart, legacyEnd);
  assert.ok(legacyBranch.includes("templateVersionId = null"));
  assert.ok(legacyBranch.includes('sectionScoresJson = ""'));
});

test("W3 分数骤降按归一化 scorePct 比较，70 分制 63 与 100 分制 85 不误判", () => {
  const t3ClassroomOnly = scoreTemplateItems(
    DEFAULT_RUBRIC_T3_INSPECTION,
    {
      c1_goal: 9,
      c2_design: 9,
      c3_flow: 9,
      c4_language: 9,
      c5_tools: 9,
      c6_management: 9,
      c7_interaction: 9,
    },
    ["classroom"]
  );
  assert.equal(t3ClassroomOnly.ok, true);
  if (t3ClassroomOnly.ok) {
    assert.equal(t3ClassroomOnly.computed.totalScore, 63);
    assert.equal(t3ClassroomOnly.computed.effectiveMaxScore, 70);
    assert.equal(t3ClassroomOnly.computed.scorePct, 90);
  }
  const t1 = scoreTemplateItems(DEFAULT_RUBRIC_T1_REHEARSAL, {
    teachingGoal: 17,
    contentDesign: 17,
    materialsBoard: 17,
    languageAccuracy: 17,
    interactionMgmt: 17,
  });
  assert.equal(t1.ok, true);
  if (t1.ok) {
    assert.equal(t1.computed.totalScore, 85);
    assert.equal(t1.computed.scorePct, 85);
  }
  // 原始分 85-63=22 看似骤降，但归一化后 90% -> 85% 仅下降 5 个百分点。
  assert.equal(90 - 85 >= 10, false);
  assert.ok(mentorshipSource.includes("normalizedScorePct"));
  assert.ok(mentorshipSource.includes("prevScorePct - currentScorePct >= 10"));
  assert.equal(mentorshipSource.includes("prevMentorLog.score - numericScore"), false);
});

test("W4 磨课/课检校验模板场景与项目归属，追加课检强制使用场次模板版本", () => {
  assert.ok(
    mentorshipSource.includes(
      'const MENTORSHIP_TEMPLATE_SCENES = ["rehearsal", "inspection"] as const;'
    )
  );
  assert.ok(mentorshipSource.includes("validateMentorshipTemplateFamily"));
  assert.ok(mentorshipSource.includes("所选评分模板不适用于该新师所在项目"));
  assert.ok(
    inspectionListSource.includes(
      'const INSPECTION_TEMPLATE_SCENES = ["inspection", "parent_meeting"] as const;'
    )
  );
  assert.ok(inspectionListSource.includes("validateInspectionTemplateFamily"));
  assert.ok(inspectionListSource.includes("existingSession?.templateVersionId"));
  assert.ok(inspectionListSource.includes("? existingSession.templateVersionId"));
  assert.ok(inspectionListSource.includes(": requestedRecordTemplateId"));
});
