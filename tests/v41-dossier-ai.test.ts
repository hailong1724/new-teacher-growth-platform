import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAnalyticsInsight,
  buildTeacherInsight,
  containsBannedTerm,
} from "../src/lib/ai-growth-insight";

const today = "2026-06-30";

const BANNED = [
  "口径",
  "样本量",
  "短离",
  "司龄",
  "淘汰",
  "一票否决",
  "催办",
  "负载",
  "留痕",
  "签发",
  "出池",
  "产能",
  "反写",
  "视图 B",
  "字典",
  "矩阵",
  "拍板",
  "Gate 1–4",
  "JSON",
  "API",
  "RBAC",
  "SSO",
];

function assertCleanInsight(result: {
  title: string;
  summary: string;
  scopeNote: string;
  highlights: string[];
  suggestions: string[];
}) {
  const texts = [
    result.title,
    result.summary,
    result.scopeNote,
    ...result.highlights,
    ...result.suggestions,
  ];
  for (const text of texts) {
    assert.equal(containsBannedTerm(text), false, `containsBannedTerm 命中: ${text}`);
    for (const word of BANNED) {
      assert.ok(!text.includes(word), `不应包含「${word}」: ${text}`);
    }
  }
}

const capabilityProfile = [
  {
    code: "c7_interaction",
    label: "教学互动",
    shortLabel: "教学互动",
    group: "classroom" as const,
    avgPct: 88,
    sampleCount: 3,
  },
  {
    code: "c3_flow",
    label: "教学流程",
    shortLabel: "教学流程",
    group: "classroom" as const,
    avgPct: 72,
    sampleCount: 2,
  },
  {
    code: "c8_empathy",
    label: "情感表达能力",
    shortLabel: "情感表达",
    group: "home_school" as const,
    avgPct: 85,
    sampleCount: 2,
  },
  {
    code: "c10_actionable_advice",
    label: "建议可操作性",
    shortLabel: "建议落地",
    group: "home_school" as const,
    avgPct: 70,
    sampleCount: 1,
  },
];

const baseTeacher = {
  id: "t1",
  stage: "项目试用期",
  onboardDate: "2026-01-10",
  teachingMetrics: [{ period: "2026-05", trialConversionRate: 45 }],
  mentorshipLogs: [{ logType: "磨课记录", logDate: "2026-05-20" }],
  onboardingEnrollments: [
    { status: "在营", attendanceJson: JSON.stringify({ day1: "已签到" }) },
  ],
};

test("buildTeacherInsight full 明细：呈现最新结论、突出表现与优势/聚焦能力且无禁用词", () => {
  const result = buildTeacherInsight({
    teacher: baseTeacher,
    today,
    qualityInspectionSummary: {
      totalCount: 3,
      scoredCount: 2,
      passCount: 2,
      recheckCount: 1,
      latestConclusion: "通过",
      latestDate: "2026-06-12",
      isPotentialModel: true,
      detailLevel: "full",
    },
    capabilityProfile,
  });

  assert.equal(result.metrics.inspectionCount, 3);
  assert.equal(result.metrics.latestInspectionConclusion, "通过");
  assert.equal(result.metrics.topStrengthCapability, "教学互动");
  assert.equal(result.metrics.topFocusCapability, "建议可操作性");

  const highlightText = result.highlights.join(" ");
  assert.match(highlightText, /通过/);
  assert.match(highlightText, /表现突出/);
  assert.match(highlightText, /课堂观摩参考/);
  assert.match(highlightText, /教学互动/);
  assert.match(highlightText, /情感表达能力/);
  assert.match(highlightText, /建议可操作性/);

  assertCleanInsight(result);
});

test("buildTeacherInsight pushed_summary：只引用已推送结论与条数，不泄露高潜标记或裸分百分比", () => {
  const result = buildTeacherInsight({
    teacher: baseTeacher,
    today,
    qualityInspectionSummary: {
      totalCount: 2,
      scoredCount: 1,
      passCount: 1,
      recheckCount: 1,
      latestConclusion: "通过",
      latestDate: "2026-06-12",
      isPotentialModel: true,
      detailLevel: "pushed_summary",
    },
    capabilityProfile,
  });

  assert.equal(result.metrics.inspectionCount, 2);
  assert.equal(result.metrics.latestInspectionConclusion, "通过");

  const prose = [...result.highlights, ...result.suggestions].join(" ");
  assert.match(prose, /已推送/);
  assert.match(prose, /通过/);
  assert.ok(!prose.includes("模范"), `纯导师视图不应出现模范: ${prose}`);
  assert.ok(!prose.includes("高潜"), `纯导师视图不应出现高潜: ${prose}`);
  assert.ok(!prose.includes("表现突出"), `纯导师视图不应出现表现突出: ${prose}`);
  assert.ok(!prose.includes("课堂观摩参考"), `纯导师视图不应出现课堂观摩参考: ${prose}`);
  const inspectionAndCapabilityText = [...result.highlights, ...result.suggestions]
    .filter((line) => line.includes("课检") || line.includes("能力"))
    .join(" ");
  assert.ok(
    !inspectionAndCapabilityText.includes("%"),
    `纯导师视图的课检/能力文案不应出现百分比: ${inspectionAndCapabilityText}`
  );
  for (const score of ["88%", "85%", "72%", "70%", "90%", "92"]) {
    assert.ok(!prose.includes(score), `纯导师视图不应出现裸分 ${score}: ${prose}`);
  }

  assertCleanInsight(result);
});

function makeAnalyticsTeachers(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `bulk-${index}`,
    stage: "项目试用期",
    project: "双语故事",
    onboardDate: "2026-01-10",
    teachingMetrics: [{ period: "2026-05", trialConversionRate: 45 }],
    capabilityProfile,
    qualityInspectionRecords: (() => {
      const passedLatest = index < 4;
      return [
        {
          conclusion: passedLatest ? "待复检" : "通过",
          rowStatus: "scored",
          scorePct: passedLatest ? 70 : 85,
          inspectionDate: "2026-05-01",
          isPotentialModel: false,
        },
        {
          conclusion: passedLatest ? "通过" : "待复检",
          rowStatus: "scored",
          scorePct: passedLatest ? 92 : 75,
          inspectionDate: "2026-06-10",
          isPotentialModel: passedLatest,
        },
        ...(index === 0
          ? [
              {
                conclusion: "",
                rowStatus: "absent",
                scorePct: null,
                inspectionDate: "2026-06-20",
                isPotentialModel: false,
              },
            ]
          : []),
      ];
    })(),
  }));
}

test("buildAnalyticsInsight 少于 5 位教师时隐藏课检通过率、高潜人数与能力标签", () => {
  const result = buildAnalyticsInsight({
    teachers: makeAnalyticsTeachers(4),
    intent: "overview",
    projectLabel: "双语故事",
    today,
  });

  assert.equal(result.metrics.inspectionTeacherCount, 4);
  assert.equal(result.metrics.inspectionPassRate, null);
  assert.equal(result.metrics.potentialModelCount, null);
  assert.equal(result.metrics.topCapabilityLabel, null);
  assert.equal(result.metrics.focusCapabilityLabel, null);

  const highlightText = result.highlights.join(" ");
  assert.match(highlightText, /积累/);
  assert.ok(!highlightText.includes("通过率 1"), `小样本不应给出通过率: ${highlightText}`);

  assertCleanInsight(result);
});

test("buildAnalyticsInsight 达到 5 位及以上时计算课检与能力指标并融入文案", () => {
  const result = buildAnalyticsInsight({
    teachers: makeAnalyticsTeachers(6),
    intent: "overview",
    projectLabel: "双语故事",
    today,
  });

  assert.equal(result.metrics.inspectionTeacherCount, 6);
  assert.equal(result.metrics.inspectionPassRate, 66.7);
  assert.equal(result.metrics.potentialModelCount, 4);
  assert.equal(result.metrics.topCapabilityLabel, "教学互动");
  assert.equal(result.metrics.focusCapabilityLabel, "建议可操作性");

  const highlightText = result.highlights.join(" ");
  assert.match(highlightText, /66\.7%/);
  assert.match(highlightText, /4 位在最近一次课检中表现突出/);
  const suggestionText = result.suggestions.join(" ");
  assert.match(suggestionText, /建议可操作性/);
  assert.match(suggestionText, /课检/);

  assertCleanInsight(result);
});

test("buildAnalyticsInsight 课堂与家校两组均满 5 位时分别给出优势与聚焦提示", () => {
  const teachers = makeAnalyticsTeachers(6);
  for (const intent of ["overview", "teaching_progress", "issues"] as const) {
    const result = buildAnalyticsInsight({
      teachers,
      intent,
      projectLabel: "双语故事",
      today,
    });
    const highlightText = result.highlights.join(" ");
    assert.match(highlightText, /课堂相关能力中/, `${intent} 缺少课堂提示`);
    assert.match(highlightText, /教学互动/, `${intent} 缺少课堂优势`);
    assert.match(highlightText, /教学流程/, `${intent} 缺少课堂聚焦`);
    assert.match(highlightText, /家校沟通相关能力中/, `${intent} 缺少家校提示`);
    assert.match(highlightText, /情感表达能力/, `${intent} 缺少家校优势`);
    assert.match(highlightText, /建议可操作性/, `${intent} 缺少家校聚焦`);
    assertCleanInsight(result);
  }
});
