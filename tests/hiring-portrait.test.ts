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
    churnRecord: overrides.stage === "短期离职" || overrides.stage === "常规离职" ? {
      onboardDate: "2026-07-01", leaveDate: overrides.stage === "短期离职" ? "2026-07-30" : "2026-10-28",
      tenureDays: overrides.stage === "短期离职" ? 30 : 120, churnWindow: "合成测试",
    } : null,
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
    today: "2026-12-20",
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
    today: "2026-12-20",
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
    today: "2026-12-20",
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
    today: "2026-12-20",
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
    today: "2026-12-20",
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
    today: "2026-12-20",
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
    today: "2026-12-20",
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

test("招聘分组剔除未满观察期和离职日期缺失的档案，不按阶段猜日期", () => {
  const teachers = [
    makeTeacher({stage:"短期离职"}),
    makeTeacher({stage:"短期离职",churnRecord:null}),
    makeTeacher({onboardDate:null}),
    ...Array.from({length:4},()=>makeTeacher({onboardDate:"2026-12-19"})),
  ];
  const result=buildHiringPortrait({teachers,today:"2026-12-20",churnRecords:[],showSensitiveGpi:false});
  assert.equal(result.sampleSummary.onboardedCount,6);
  assert.equal(result.sampleSummary.observedCount,1);
  assert.equal(result.sampleSummary.shortChurnCount,1);
  assert.deepEqual(result.patterns,[]);
});

test("档案批次按完整编号前缀区分，期次相同不混入其他编号，评分按档案计",async()=>{
  const { selectHiringBatch } = await import("../src/lib/hiring-portrait");
  const rows = [
    {candidateCode:"FY27Q1-A",finalExams:[{},{}]}, {candidateCode:"FY27Q1-B",finalExams:[]},
    {candidateCode:"FY27Q10-C",finalExams:[]}, {candidateCode:"C000",finalExams:[{}]},
    {candidateCode:"FY27Q2-D",finalExams:[{}]},
  ];
  const result=selectHiringBatch(rows,"FY27Q1");
  assert.deepEqual(result.options,["FY27Q2","FY27Q1"]);
  assert.deepEqual(result.teachers,rows.slice(0,2));
  assert.equal(result.evaluated,1);
  assert.equal(selectHiringBatch(rows,"").teachers.length,5);
  assert.equal(selectHiringBatch(rows,"FY27Q3").teachers.length,0);
});

test("大基数高转正群体不进入离职风险榜，且红绿两榜严格互斥", () => {
  // 整体 26 人：已转正 16 人（61.5%），短期离职 3 人（11.5%）
  // 教育师范 × 已毕业 20 人：转正 16 人（80%），短期离职 3 人（15% > 11.5%）-> 高留任主导，不得进离职风险榜
  // 其余 6 人：均在试用期 -> 保证整体离职率低于主流群体 15%，复现旧逻辑误把主流高转正群体排进红榜第 1 的场景
  const teachers: HiringPortraitTeacherInput[] = [];
  for (let i = 0; i < 20; i++) {
    teachers.push(
      makeTeacher({
        id: `main-${i}`,
        majorCategory: "教育师范",
        isUngraduated: false,
        education: "本科",
        schoolTag: "普通本科",
        isLocal: true,
        certStatus: "已持证",
        channel: "校招",
        stage: i < 16 ? "独立阶段" : i < 19 ? "短期离职" : "项目试用期",
      })
    );
  }
  for (let i = 0; i < 6; i++) {
    teachers.push(
      makeTeacher({
        id: `other-${i}`,
        majorCategory: "理科专业",
        isUngraduated: true,
        education: "硕士",
        schoolTag: "211",
        isLocal: false,
        certStatus: "笔试已通过",
        channel: "内推",
        stage: "项目试用期",
      })
    );
  }

  const result = buildHiringPortrait({
    today: "2026-12-20",
    teachers,
    churnRecords: [],
    showSensitiveGpi: false,
  });

  const mainKey = "major_ungraduated::教育师范 × 已毕业";
  assert.ok(result.successSignals.some((row) => row.key === mainKey));
  assert.equal(
    result.churnSignals.some((row) => row.key === mainKey),
    false,
    "大基数高转正群体不应进入离职风险榜"
  );

  // 严格校验红绿两榜 key 互斥
  const churnKeys = new Set(result.churnSignals.map((row) => row.key));
  for (const row of result.successSignals) {
    assert.equal(churnKeys.has(row.key), false, `特征 ${row.key} 不应同时出现在两榜`);
  }

  // 再叠加一个真实高离职低转正群体，验证红榜正常命中且两榜仍互斥
  const withHighChurn: HiringPortraitTeacherInput[] = [
    ...teachers,
    ...Array.from({ length: 6 }, (_, i) =>
      makeTeacher({
        id: `risk-${i}`,
        majorCategory: "艺术专业",
        isUngraduated: true,
        education: "专科",
        schoolTag: "民办",
        isLocal: false,
        certStatus: "无教资",
        channel: "智联",
        stage: i < 4 ? "短期离职" : "项目试用期",
      })
    ),
  ];
  const res2 = buildHiringPortrait({
    today: "2026-12-20",
    teachers: withHighChurn,
    churnRecords: [],
    showSensitiveGpi: false,
  });
  const riskKey = "major_ungraduated::艺术专业 × 在校未毕业";
  assert.equal(res2.churnSignals[0]?.key, riskKey);
  assert.ok(res2.successSignals.some((row) => row.key === mainKey));
  const churnKeys2 = new Set(res2.churnSignals.map((row) => row.key));
  for (const row of res2.successSignals) {
    assert.equal(churnKeys2.has(row.key), false, `特征 ${row.key} 不应同时出现在两榜`);
  }
});

test("portraits.retention 结合个人背景与 GPI 五维/风险/价值观并生成互斥交叉共性", () => {
  const teachers: HiringPortraitTeacherInput[] = [
    ...Array.from({ length: 6 }, (_, i) =>
      makeTeacher({
        id: `pos-${i}`,
        age: 26,
        majorCategory: "教育师范",
        isUngraduated: false,
        certStatus: "已持证",
        hasCivilServicePlan: false,
        isLocal: true,
        stage: "独立阶段",
        assessment: {
          gpiRecommendation: "优先推荐",
          gpiRiskLevel: "低",
          gpiBaseScore: 8.2,
          gpiStressScore: 7.8,
          gpiWillpowerScore: 7.5,
          gpiEmpathyScore: 8.4,
          gpiLearningScore: 7.9,
          gpiRiskDetailsJson: JSON.stringify({ "*焦虑": 2.1, "*过度情绪化": 1.8 }),
          gpiValuesJson: JSON.stringify({ 成就与成长: 9.0, 稳定性: 6.0 }),
        },
      })
    ),
    ...Array.from({ length: 6 }, (_, i) =>
      makeTeacher({
        id: `neg-${i}`,
        age: 22,
        majorCategory: "语言专业",
        isUngraduated: true,
        certStatus: "无教资",
        hasCivilServicePlan: true,
        isLocal: false,
        stage: "短期离职",
        assessment: {
          gpiRecommendation: "谨慎推荐",
          gpiRiskLevel: "高",
          gpiBaseScore: 5.4,
          gpiStressScore: 4.2,
          gpiWillpowerScore: 4.8,
          gpiEmpathyScore: 7.1,
          gpiLearningScore: 6.0,
          gpiRiskDetailsJson: JSON.stringify({ "*焦虑": 5.3, "*过度情绪化": 4.0 }),
          gpiValuesJson: JSON.stringify({ 稳定性: 9.2, 成就与成长: 5.5 }),
        },
      })
    ),
  ];

  const result = buildHiringPortrait({
    today: "2026-12-20",
    teachers,
    churnRecords: [],
    showSensitiveGpi: true,
  });

  const ret = result.portraits.retention;
  assert.equal(ret.poolCount, 12);
  assert.equal(ret.positiveCount, 6);
  assert.equal(ret.negativeCount, 6);
  assert.equal(ret.canCompareGroups, true);
  assert.ok(ret.backgroundContrast.length > 0);
  assert.ok(Math.abs(ret.backgroundContrast[0].shareGapPct) >= Math.abs(ret.backgroundContrast[ret.backgroundContrast.length - 1].shareGapPct));

  assert.ok(ret.gpiComparison);
  const stressMetric = ret.gpiComparison.coreScores.find((s) => s.key === "stress");
  assert.equal(stressMetric?.positiveAvg, 7.8);
  assert.equal(stressMetric?.negativeAvg, 4.2);
  assert.equal(stressMetric?.delta, 3.6);

  const anxietyTrait = ret.gpiComparison.riskTraits.find((t) => t.label === "焦虑");
  assert.ok(anxietyTrait);
  assert.equal(anxietyTrait.positiveAvg, 2.1);
  assert.equal(anxietyTrait.negativeAvg, 5.3);
  assert.equal(anxietyTrait.delta, 3.2);

  assert.equal(ret.gpiComparison.topValues.positiveTop[0]?.label, "成就与成长");
  assert.equal(ret.gpiComparison.topValues.negativeTop[0]?.label, "稳定性");

  assert.ok(ret.crossCombinations.positive.some((r) => r.isGpiCross));
  assert.ok(ret.crossCombinations.risk.some((r) => r.isGpiCross));
  const riskKeys = new Set(ret.crossCombinations.risk.map((r) => r.key));
  for (const row of ret.crossCombinations.positive) {
    assert.equal(riskKeys.has(row.key), false);
  }
  assert.ok(ret.actionHints.screening.length > 0);
  assert.ok(ret.actionHints.interview.length > 0);
  assert.ok(ret.actionHints.onboarding.length > 0);
});

test("portraits.exam 在 0 人入职但有终试与 GPI 的往期数据上自动产出终试共性", () => {
  const teachers: HiringPortraitTeacherInput[] = [
    ...Array.from({ length: 5 }, (_, i) =>
      makeTeacher({
        id: `exam-pass-${i}`,
        stage: "职前培训中",
        onboardDate: null,
        churnRecord: null,
        majorCategory: "教育师范",
        isUngraduated: false,
        finalDecisionStatus: "待定",
        finalExams: [{ result: "通过" }],
        assessment: {
          gpiRecommendation: "推荐",
          gpiRiskLevel: "低",
          gpiBaseScore: 7.8,
          gpiStressScore: 7.4,
          gpiWillpowerScore: 7.2,
          gpiEmpathyScore: 8.0,
          gpiLearningScore: 7.5,
        },
      })
    ),
    ...Array.from({ length: 5 }, (_, i) =>
      makeTeacher({
        id: `exam-fail-${i}`,
        stage: "职前培训中",
        onboardDate: null,
        churnRecord: null,
        majorCategory: "人文社科",
        isUngraduated: true,
        finalDecisionStatus: "待定",
        finalExams: [{ result: "不通过" }],
        assessment: {
          gpiRecommendation: "谨慎推荐",
          gpiRiskLevel: "高",
          gpiBaseScore: 5.5,
          gpiStressScore: 4.3,
          gpiWillpowerScore: 5.0,
          gpiEmpathyScore: 7.0,
          gpiLearningScore: 6.2,
        },
      })
    ),
  ];

  const result = buildHiringPortrait({
    today: "2026-12-20",
    teachers,
    churnRecords: [],
    showSensitiveGpi: true,
  });

  assert.equal(result.portraits.retention.poolCount, 0);
  const exam = result.portraits.exam;
  assert.equal(exam.poolCount, 10);
  assert.equal(exam.positiveCount, 5);
  assert.equal(exam.negativeCount, 5);
  assert.equal(exam.canCompareGroups, true);
  assert.ok(exam.gpiComparison);
  assert.equal(exam.gpiComparison.coreScores.find((s) => s.key === "base")?.positiveAvg, 7.8);
  assert.equal(exam.gpiComparison.coreScores.find((s) => s.key === "base")?.negativeAvg, 5.5);
  assert.ok(exam.crossCombinations.positive.length > 0);
  assert.ok(exam.crossCombinations.risk.length > 0);
});

test("小样本隐藏均值与细分，且无测评权限时不返回 GPI 共性或交叉项", () => {
  const teachers: HiringPortraitTeacherInput[] = [
    ...Array.from({ length: 4 }, (_, i) =>
      makeTeacher({
        id: `s-pos-${i}`,
        stage: "独立阶段",
        assessment: {
          gpiRecommendation: "推荐",
          gpiRiskLevel: "低",
          gpiBaseScore: 8.0,
          gpiStressScore: 7.5,
          gpiWillpowerScore: 7.0,
          gpiEmpathyScore: 8.0,
          gpiLearningScore: 7.5,
          gpiRiskDetailsJson: JSON.stringify({ "*焦虑": 2.0 }),
          gpiValuesJson: JSON.stringify({ 成长: 9.0 }),
        },
      })
    ),
    ...Array.from({ length: 4 }, (_, i) =>
      makeTeacher({
        id: `s-neg-${i}`,
        stage: "短期离职",
        assessment: {
          gpiRecommendation: "谨慎推荐",
          gpiRiskLevel: "高",
          gpiBaseScore: 5.0,
          gpiStressScore: 4.0,
          gpiWillpowerScore: 4.5,
          gpiEmpathyScore: 6.5,
          gpiLearningScore: 5.5,
          gpiRiskDetailsJson: JSON.stringify({ "*焦虑": 5.0 }),
          gpiValuesJson: JSON.stringify({ 稳定: 9.0 }),
        },
      })
    ),
  ];

  const withGpi = buildHiringPortrait({
    today: "2026-12-20",
    teachers,
    churnRecords: [],
    showSensitiveGpi: true,
  });
  assert.equal(withGpi.portraits.retention.canCompareGroups, false);
  const baseScore = withGpi.portraits.retention.gpiComparison?.coreScores.find((s) => s.key === "base");
  assert.equal(baseScore?.positiveAvg, null);
  assert.equal(baseScore?.negativeAvg, null);
  assert.equal(baseScore?.delta, null);
  assert.equal(withGpi.portraits.retention.gpiComparison?.riskTraits.length, 0);
  assert.equal(withGpi.portraits.retention.gpiComparison?.topValues.positiveTop.length, 0);
  assert.equal(withGpi.portraits.retention.gpiComparison?.topValues.negativeTop.length, 0);

  const noGpi = buildHiringPortrait({
    today: "2026-12-20",
    teachers,
    churnRecords: [],
    showSensitiveGpi: false,
  });
  assert.equal(noGpi.portraits.retention.gpiComparison, null);
  assert.equal(noGpi.portraits.exam.gpiComparison, null);
  assert.equal(
    noGpi.portraits.retention.crossCombinations.positive.some((r) => r.isGpiCross),
    false
  );
  assert.equal(
    noGpi.portraits.retention.crossCombinations.risk.some((r) => r.isGpiCross),
    false
  );
});
