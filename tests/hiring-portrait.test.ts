import test from "node:test";
import assert from "node:assert/strict";
import {
  buildHiringPortrait,
  type HiringPortraitChurnInput,
  type HiringPortraitTeacherInput,
} from "../src/lib/hiring-portrait";

function makeTeacher(
  overrides: Partial<HiringPortraitTeacherInput> = {}
): HiringPortraitTeacherInput {
  return {
    id: "t",
    project: "人文素养",
    stage: "项目试用期",
    education: "本科",
    schoolTag: "普通本科",
    majorCategory: "教育师范",
    isUngraduated: false,
    isLocal: true,
    certStatus: "已持证",
    channel: "校招",
    isExcellent: false,
    onboardDate: "2026-07-01",
    churnRecord: null,
    assessment: null,
    ...overrides,
  };
}

function makeChurn(
  overrides: Partial<HiringPortraitChurnInput> = {}
): HiringPortraitChurnInput {
  return {
    id: "c",
    teacherId: null,
    project: "人文素养",
    schoolTag: "普通本科",
    education: "本科",
    isUngraduated: false,
    certStatus: "已持证",
    tenureDays: 30,
    churnWindow: "接替班窗口(15-60天)",
    leaveReasonPrimary: "个人学业与职业规划",
    ...overrides,
  };
}

function buildSyntheticTeachers(): HiringPortraitTeacherInput[] {
  const channels = ["校招", "BOSS直聘", "智联", "内推", "公众号"];
  const certs = ["已持证", "笔试已通过", "无教资"];
  const teachers: HiringPortraitTeacherInput[] = [];
  for (let i = 0; i < 6; i++) {
    teachers.push(
      makeTeacher({
        id: `lang-${i}`,
        majorCategory: "语言专业",
        isUngraduated: true,
        stage: i < 4 ? "短期离职" : i === 4 ? "常规离职" : "项目试用期",
        education: i % 2 === 0 ? "本科" : "硕士",
        schoolTag: i % 4 < 2 ? "普通本科" : "211",
        isLocal: i % 2 === 0,
        certStatus: certs[i % 3],
        channel: channels[i % 5],
      })
    );
  }
  for (let i = 0; i < 6; i++) {
    teachers.push(
      makeTeacher({
        id: `edu-${i}`,
        majorCategory: "教育师范",
        isUngraduated: false,
        stage: i < 4 ? "独立阶段" : i === 4 ? "项目试用期" : "短期离职",
        education: i % 2 === 0 ? "本科" : "硕士",
        schoolTag: i % 3 === 0 ? "211" : "普通本科",
        isLocal: i % 2 === 1,
        certStatus: certs[(i + 1) % 3],
        channel: channels[(i + 2) % 5],
      })
    );
  }
  return teachers;
}

test("语言专业 × 在校未毕业的组合集中出现离职，而教育师范稳定转正", () => {
  const result = buildHiringPortrait({
    teachers: buildSyntheticTeachers(),
    churnRecords: [],
    showSensitiveGpi: false,
  });

  const langRow = result.patterns.find(
    (row) =>
      row.categoryLabel === "专业 × 毕业状态" && row.label === "语言专业 × 在校未毕业"
  );
  assert.ok(langRow);
  assert.equal(langRow.total, 6);
  assert.equal(langRow.shortChurnCount, 4);
  assert.equal(langRow.shortChurnRate, 66.7);
  assert.equal(langRow.regularizedCount, 0);
  assert.equal(langRow.lowSample, false);
  assert.equal(result.churnSignals[0]?.key, langRow.key);

  const successRow = result.patterns.find(
    (row) => row.categoryLabel === "专业 × 毕业状态" && row.label === "教育师范 × 已毕业"
  );
  assert.ok(successRow);
  assert.equal(successRow.total, 6);
  assert.equal(successRow.regularizedCount, 4);
  assert.equal(successRow.regularizedRate, 66.7);
  assert.equal(successRow.lowSample, false);
  assert.equal(result.successSignals[0]?.key, successRow.key);

  assert.equal(result.sampleSummary.totalTeachers, 12);
  assert.equal(result.sampleSummary.onboardedCount, 12);
  assert.equal(result.sampleSummary.regularizedCount, 4);
  assert.equal(result.sampleSummary.shortChurnCount, 5);
  assert.equal(result.sampleSummary.regularChurnCount, 1);
  assert.equal(result.sampleSummary.closedLoopCount, 10);
  assert.equal(result.sampleSummary.maturityLevel, "developing");

  // 未授权时不出现任何测评维度
  assert.ok(result.patterns.every((row) => !row.key.startsWith("gpi_")));
  const categories = new Set(result.patterns.map((row) => row.categoryLabel));
  assert.ok(!categories.has("测评推荐等级"));
  assert.ok(!categories.has("心理与适应倾向"));
});

test("开启测评维度后按安全文案展示推荐、适应倾向与分数分段", () => {
  const teachers = buildSyntheticTeachers().map((teacher) => {
    if (teacher.stage === "短期离职") {
      return {
        ...teacher,
        assessment: {
          gpiRecommendation: "谨慎推荐",
          gpiRiskLevel: "高",
          gpiBaseScore: 5.2,
          gpiStressScore: 4.6,
          gpiWillpowerScore: 5.1,
          gpiEmpathyScore: 6.2,
          gpiLearningScore: 5.8,
        },
      };
    }
    if (teacher.stage === "独立阶段") {
      return {
        ...teacher,
        assessment: {
          gpiRecommendation: "强烈推荐",
          gpiRiskLevel: "低",
          gpiBaseScore: 7.5,
          gpiStressScore: 7.2,
          gpiWillpowerScore: 6.8,
          gpiEmpathyScore: 8.5,
          gpiLearningScore: 7.4,
        },
      };
    }
    return teacher;
  });

  const result = buildHiringPortrait({
    teachers,
    churnRecords: [],
    showSensitiveGpi: true,
  });

  const categories = new Set(result.patterns.map((row) => row.categoryLabel));
  assert.ok(categories.has("测评推荐等级"));
  assert.ok(categories.has("心理与适应倾向"));
  assert.ok(categories.has("抗压能力分段"));
  assert.ok(categories.has("教师基础分分段"));

  const riskTendency = result.patterns.find(
    (row) => row.categoryLabel === "心理与适应倾向" && row.label === "情绪与适应需重点关注"
  );
  assert.ok(riskTendency);
  assert.equal(riskTendency.total, 5);
  assert.equal(riskTendency.shortChurnCount, 5);

  const stressLow = result.patterns.find(
    (row) => row.categoryLabel === "抗压能力分段" && row.label === "<5 分"
  );
  assert.ok(stressLow);
  assert.equal(stressLow.total, 5);

  assert.equal(
    result.patterns.find((row) => row.categoryLabel === "教师基础分分段" && row.label === "≥7 分"),
    undefined
  );
  assert.ok(result.suppressedPatternCount > 0);

  assert.equal(result.sampleSummary.gpiAssessedCount, 9);
  assert.equal(result.sampleSummary.gpiScoredCount, 9);
  assert.equal(result.sampleSummary.gpiCoveragePct, 75);
});

test("不足 5 人的组合严格隐去不展示，且离职获评优秀不计入转正", () => {
  const smallTeachers = [
    makeTeacher({
      id: "s1",
      majorCategory: "语言专业",
      isUngraduated: true,
      stage: "短期离职",
      certStatus: "无教资",
      isExcellent: true,
    }),
    makeTeacher({
      id: "s2",
      majorCategory: "语言专业",
      isUngraduated: true,
      stage: "项目试用期",
      certStatus: "无教资",
    }),
  ];
  const smallResult = buildHiringPortrait({
    teachers: smallTeachers,
    churnRecords: [],
    showSensitiveGpi: false,
  });
  assert.deepEqual(smallResult.patterns, []);
  assert.deepEqual(smallResult.churnSignals, []);
  assert.deepEqual(smallResult.successSignals, []);
  assert.ok(smallResult.suppressedPatternCount > 0);
  assert.equal(smallResult.sampleSummary.regularizedCount, 0);
  assert.ok(
    smallResult.hrTakeaways.dataNextSteps.some((line) => line.includes("自动隐去"))
  );

  const mixedResult = buildHiringPortrait({
    teachers: [...buildSyntheticTeachers(), ...smallTeachers.map((t) => ({ ...t, id: `${t.id}-extra` }))],
    churnRecords: [],
    showSensitiveGpi: false,
  });
  assert.ok(mixedResult.patterns.every((row) => row.total >= 5));
});

test("未关联档案的历史离职低于 5 条时隐去细分，达标且大组可见，且文案不含禁用词", () => {
  const smallChurns = [
    makeChurn({
      id: "c1",
      teacherId: null,
      schoolTag: "普通本科",
      isUngraduated: true,
      leaveReasonPrimary: "个人学业与职业规划",
    }),
    makeChurn({
      id: "c2",
      teacherId: null,
      schoolTag: "普通本科",
      isUngraduated: false,
      leaveReasonPrimary: "个人学业与职业规划",
    }),
    makeChurn({
      id: "c3",
      teacherId: null,
      schoolTag: "211",
      isUngraduated: true,
      leaveReasonPrimary: "通勤与地域因素",
    }),
    makeChurn({
      id: "c4",
      teacherId: "t-linked",
      schoolTag: "211",
      isUngraduated: false,
      leaveReasonPrimary: "薪酬与制度因素",
    }),
  ];
  const smallUnlinked = buildHiringPortrait({
    teachers: [],
    churnRecords: smallChurns,
    showSensitiveGpi: false,
  });
  assert.equal(smallUnlinked.sampleSummary.unlinkedChurnCount, 3);
  assert.equal(smallUnlinked.unlinkedChurnBreakdown.total, 3);
  assert.deepEqual(smallUnlinked.unlinkedChurnBreakdown.schoolTags, []);
  assert.deepEqual(smallUnlinked.unlinkedChurnBreakdown.graduateStatus, []);
  assert.deepEqual(smallUnlinked.unlinkedChurnBreakdown.leaveReasons, []);

  const bigChurns = [
    ...Array.from({ length: 5 }, (_, i) =>
      makeChurn({
        id: `b-school-${i}`,
        teacherId: null,
        schoolTag: "普通本科",
        isUngraduated: true,
        leaveReasonPrimary: "个人学业与职业规划",
      })
    ),
    makeChurn({
      id: "b-small-1",
      teacherId: null,
      schoolTag: "211",
      isUngraduated: false,
      leaveReasonPrimary: "通勤与地域因素",
    }),
    makeChurn({
      id: "b-linked",
      teacherId: "t-linked",
      schoolTag: "211",
      isUngraduated: false,
      leaveReasonPrimary: "薪酬与制度因素",
    }),
  ];
  const result = buildHiringPortrait({
    teachers: [],
    churnRecords: bigChurns,
    showSensitiveGpi: false,
  });

  assert.equal(result.sampleSummary.totalTeachers, 0);
  assert.equal(result.sampleSummary.gpiCoveragePct, 0);
  assert.equal(result.sampleSummary.maturityLevel, "initial");
  assert.equal(result.sampleSummary.unlinkedChurnCount, 6);
  assert.equal(result.unlinkedChurnBreakdown.total, 6);
  assert.equal(result.unlinkedChurnBreakdown.schoolTags[0].label, "普通本科");
  assert.equal(result.unlinkedChurnBreakdown.schoolTags[0].count, 5);
  assert.ok(result.unlinkedChurnBreakdown.schoolTags.every((x) => x.count >= 5));
  assert.equal(
    result.unlinkedChurnBreakdown.graduateStatus.find((x) => x.label === "在校未毕业")?.count,
    5
  );
  assert.equal(result.unlinkedChurnBreakdown.leaveReasons[0].label, "个人学业与职业规划");
  assert.equal(result.unlinkedChurnBreakdown.leaveReasons[0].count, 5);
  assert.deepEqual(result.patterns, []);
  assert.deepEqual(result.churnSignals, []);
  assert.deepEqual(result.successSignals, []);
  assert.ok(result.hrTakeaways.watchOut.length > 0);
  assert.ok(result.hrTakeaways.prefer.length > 0);
  assert.ok(result.hrTakeaways.dataNextSteps.length > 0);

  const rich = buildHiringPortrait({
    teachers: buildSyntheticTeachers().map((t) => ({
      ...t,
      assessment:
        t.stage === "短期离职"
          ? {
              gpiRecommendation: "谨慎推荐",
              gpiRiskLevel: "高",
              gpiBaseScore: 5.2,
              gpiStressScore: 4.6,
              gpiWillpowerScore: 5.1,
              gpiEmpathyScore: 6.2,
              gpiLearningScore: 5.8,
            }
          : null,
    })),
    churnRecords: bigChurns,
    showSensitiveGpi: true,
  });
  const serialized = JSON.stringify(rich);
  for (const banned of ["短离", "口径", "样本量", "淘汰", "GPI心理风险", "留痕", "API", "JSON"]) {
    assert.ok(!serialized.includes(banned), `画像文案不应包含：${banned}`);
  }
});
