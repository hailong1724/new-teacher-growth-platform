import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCandidateEvalBrief,
  type CandidateEvalBriefInput,
} from "../src/lib/candidate-eval-brief";

const sampleTeacher: CandidateEvalBriefInput = {
  id: "teacher-zhao",
  name: "赵丹映",
  project: "双语故事",
  classRole: "主班",
  stage: "待总监审批",
  finalDecisionStatus: "待定",
  cohort: { name: "2026 秋招第 3 期" },
  education: "硕士",
  university: "华东师范大学",
  schoolTag: "211",
  major: "英语",
  majorCategory: "语言专业",
  graduationYear: 2027,
  isUngraduated: true,
  certStatus: "笔试已通过",
  hasCivilServicePlan: true,
  priorBackground: "曾任职于某机构",
  commStyleSummary: "表达自然",
  assessment: {
    gpiRecommendation: "推荐",
    gpiRiskLevel: "低",
    gpiBaseScore: 7.4,
    gpiStressScore: 82,
    gpiWillpowerScore: 90,
    gpiEmpathyScore: 86,
    gpiLearningScore: 91,
    firstInterviewNotes: "内部面谈记录",
    secondContent: "英语口语",
    secondForm: "视频面试",
    secondState: "表现稳定",
  },
  preService: {
    totalPoints: null,
    subjectTestScore: 67,
    first4WeeksFocus: "",
    focusTagsJson: "[]",
    trainerStageEval: "",
    trainerAttitudeEval: "",
    trainerSocialEval: "",
  },
  finalExams: [
    {
      round: 1,
      judgeName: "评委甲",
      teachingContent: "合格",
      teachingForm: "合格",
      teachingState: "合格",
      grade: "B",
      result: "待定",
      strengths: "英语口语自然流畅，声音清晰",
      improvements: "课堂互动不足，略显紧张",
    },
  ],
  mentorshipLogs: [],
  evalExtras: {
    aiInterview: {
      englishScore: 93.8,
      communicationScore: 82,
      mandarinScore: 88,
      logicScore: 80,
      resilienceScore: 78,
      recommendation: "谨慎推荐",
      stabilityFlag: true,
      stabilityNote: "毕业与考公安排待确认",
      strengths: "英语表达流利",
      watchSummary: "低幼课堂互动待观察",
    },
    videoReview: null,
    preOfferChecks: [],
  },
};

test("高英语 + 低功底 + 终试互动不足 + 未毕业样本：给出建议核实后推进与 4 条跨源提醒", () => {
  const brief = buildCandidateEvalBrief(sampleTeacher, {
    showSensitiveGpi: false,
  });

  assert.equal(brief.verdictStatus, "建议核实后推进");
  assert.equal(brief.verdictTone, "warm");
  assert.match(brief.positioningSummary, /华东师范大学/);
  assert.match(brief.positioningSummary, /未毕业|到岗/);

  assert.equal(brief.crossSourceInsights.length, 4);
  const insightText = brief.crossSourceInsights
    .map((item) => `${item.title}：${item.detail}`)
    .join("\n");
  assert.match(insightText, /语言应用流利，但学科教学知识/);
  assert.match(insightText, /成人沟通流畅与低幼真实课堂互动/);
  assert.match(insightText, /学业\/备考\/全职稳定性待确认因素/);
  assert.match(insightText, /缺少培训期过程评价记录/);

  const anchors = Object.fromEntries(
    brief.keyAnchors.map((item) => [item.label, item.value])
  );
  assert.equal(anchors["终试等级"], "B");
  assert.equal(anchors["功底测试"], "67 分");
  assert.equal(anchors["职前积分"], "待补充");
  assert.match(anchors["AI 机评参考"], /英语 93\.8/);
  assert.match(anchors["AI 机评参考"], /沟通 82/);

  const fit = Object.fromEntries(
    brief.jobFitRows.map((row) => [row.requirement, row.status])
  );
  assert.equal(fit["学历与专业方向"], "匹配");
  assert.equal(fit["教资与资质准备"], "部分匹配");
  assert.equal(fit["学科功底基础"], "需重点确认");
  assert.equal(fit["稳定性与到岗预期"], "需重点确认");
  assert.equal(fit["课堂呈现与互动"], "部分匹配");
  assert.equal(fit["语言与专项表达"], "匹配");
  assert.equal(fit["性格适应与承压参考"], undefined);

  assert.equal(brief.materialCompleteness.length, 7);
  const material = Object.fromEntries(
    brief.materialCompleteness.map((item) => [item.label, item])
  );
  assert.equal(material["学科功底测试"].present, true);
  assert.equal(material["终试评委打分表"].present, true);
  assert.equal(material["AI 面试机评"].present, true);
  assert.equal(material["终试视频三环节审核"].present, false);
  assert.equal(material["北森性格适应测评"].present, true);
  assert.match(material["北森性格适应测评"].note, /受权限保护/);
  assert.match(material["北森性格适应测评"].note, /不展示测评内容/);

  assert.ok(brief.watchItems.some((item) => item.includes("尚未毕业")));
  assert.ok(brief.watchItems.some((item) => item.includes("考公")));
  assert.ok(brief.watchItems.some((item) => item.includes("67 分")));
  assert.ok(brief.strengths.some((item) => item.includes("英语口语自然流畅")));
  assert.ok(brief.strengths.some((item) => item.includes("英语表达流利")));

  assert.ok(brief.actionClosure.preOfferChecks.length > 0);
  assert.ok(
    brief.actionClosure.preOfferChecks.some(
      (item) => item.category === "学科功底"
    )
  );
  assert.ok(
    brief.actionClosure.preOfferChecks.some((item) => item.category === "稳定性")
  );
  assert.ok(brief.actionClosure.first4WeeksCoaching.length > 0);
  assert.ok(brief.actionClosure.regularizationCriteria.length > 0);
});

test("绝不合成加权总分，也不透出输入中附带的手机号、住址、亲属与前上级字段", () => {
  const withPrivateFields = {
    ...sampleTeacher,
    phone: "13800138000",
    email: "zhao@example.com",
    residenceArea: "上海市浦东新区某小区 1 号楼 202 室",
    hometown: "江苏南京",
    parentName: "赵某某",
    parentPhone: "13900139000",
    formerManagerName: "王某某",
    finalDecisionNote: "前直属上级王某某补充说明",
  } as CandidateEvalBriefInput;

  const brief = buildCandidateEvalBrief(withPrivateFields, {
    showSensitiveGpi: false,
  });
  const serialized = JSON.stringify(brief);

  assert.doesNotMatch(serialized, /\d(?:\.\d+)?\s*\/\s*10\b/);
  assert.doesNotMatch(serialized, /综合总分|加权总分|综合评分/);
  assert.doesNotMatch(serialized, /13800138000|13900139000/);
  assert.doesNotMatch(serialized, /zhao@example\.com/);
  assert.doesNotMatch(serialized, /浦东新区|某小区|江苏南京/);
  assert.doesNotMatch(serialized, /赵某某|王某某|父母|父亲|母亲|前上级/);
  assert.equal(brief.sanitizedMeta.name, "赵丹映");
  assert.equal(brief.sanitizedMeta.cohortName, "2026 秋招第 3 期");
});

test("showSensitiveGpi 为 false 时不返回任何北森测评等级、倾向与分数；为 true 时才展示参考行", () => {
  const hidden = buildCandidateEvalBrief(sampleTeacher, {
    showSensitiveGpi: false,
  });
  const hiddenSerialized = JSON.stringify(hidden);

  assert.doesNotMatch(hiddenSerialized, /推荐等级|风险倾向|基础分|7\.4/);
  assert.doesNotMatch(hiddenSerialized, /性格适应与承压参考/);
  assert.equal(
    hidden.jobFitRows.some(
      (row) => row.requirement === "性格适应与承压参考"
    ),
    false
  );

  const visible = buildCandidateEvalBrief(sampleTeacher, {
    showSensitiveGpi: true,
  });
  const gpiRow = visible.jobFitRows.find(
    (row) => row.requirement === "性格适应与承压参考"
  );
  assert.ok(gpiRow);
  assert.equal(gpiRow.status, "匹配");
  assert.match(gpiRow.basis, /推荐等级 推荐/);
  assert.match(gpiRow.basis, /基础分 7\.4/);
});

test("全量序列化结果不含禁用词，且已结束阶段使用温和展示文案", () => {
  const brief = buildCandidateEvalBrief(sampleTeacher, {
    showSensitiveGpi: false,
  });
  const serialized = JSON.stringify(brief);
  const forbidden = [
    "一票否决",
    "淘汰",
    "短离",
    "口径",
    "样本量",
    "留痕",
    "签发",
    "GPI心理风险",
    "Gate",
    "视图 B",
    "幂等",
    "产能对比",
    "API",
    "JSON",
  ];
  for (const word of forbidden) {
    assert.equal(
      serialized.includes(word),
      false,
      `简报中不应出现禁用词：${word}`
    );
  }

  const ended = buildCandidateEvalBrief(
    {
      ...sampleTeacher,
      stage: "职前淘汰",
      finalDecisionStatus: "不通过",
    },
    { showSensitiveGpi: false }
  );
  assert.equal(ended.verdictStatus, "暂未进入下一阶段");
  assert.equal(ended.sanitizedMeta.stageLabel, "职前未通过");
  assert.doesNotMatch(JSON.stringify(ended), /淘汰/);

  // 空白 videoReview（仅有 3 个空环节占位）不应标记为已补录视频审核
  const blankVideoBrief = buildCandidateEvalBrief(
    {
      ...sampleTeacher,
      evalExtras: {
        aiInterview: null,
        videoReview: {
          videoUrl: "",
          durationText: "",
          lessonTitle: "",
          overallSummary: "",
          segments: [
            { kind: "朗诵环节", startTime: "", endTime: "" },
            { kind: "展课环节", startTime: "", endTime: "" },
            { kind: "答辩环节", startTime: "", endTime: "" },
          ],
        },
        preOfferChecks: [],
      },
    },
    { showSensitiveGpi: false }
  );
  const videoMat = blankVideoBrief.materialCompleteness.find(
    (m) => m.key === "video_review"
  );
  assert.equal(videoMat?.present, false);
});

test("司晗类场景：毕业年为 0 且终试两项不合格时不误判「0 年毕业」或「未见明显待核查项」，并将负面评语归入待关注", () => {
  const failedBrief = buildCandidateEvalBrief(
    {
      id: "teacher-sihan",
      name: "司晗",
      project: "人文素养",
      classRole: "主班",
      stage: "职前淘汰",
      finalDecisionStatus: "不通过",
      education: "本科",
      university: "石家庄学院",
      schoolTag: "普通本科",
      major: "美术学",
      majorCategory: "艺术其他",
      graduationYear: 0,
      certStatus: "已持证",
      finalExams: [
        {
          round: 1,
          judgeName: "鲁艺",
          teachingContent: "合格",
          teachingForm: "不合格",
          teachingState: "不合格",
          grade: "B",
          result: "不通过",
          strengths: "该老师终试过程中过分紧张，出现知识讲解不清楚情况，超时未讲完课程。",
          improvements: "",
        },
      ],
    },
    { showSensitiveGpi: false }
  );

  assert.doesNotMatch(failedBrief.sanitizedMeta.backgroundSummary, /0 年毕业/);
  assert.doesNotMatch(failedBrief.positioningSummary, /当前未见明显待核查项/);
  assert.match(failedBrief.positioningSummary, /教学形式.*未达标/);
  assert.ok(failedBrief.watchItems.some((item) => item.includes("未达标")));
  assert.ok(failedBrief.watchItems.some((item) => item.includes("过分紧张")));
  assert.ok(!failedBrief.strengths.some((item) => item.includes("过分紧张")));
});

test("职前培训中尚无终试时展示五步进度，性格测评仅显示录入状态", () => {
  const brief = buildCandidateEvalBrief(
    { ...sampleTeacher, stage: "职前培训中", finalExams: [] },
    { showSensitiveGpi: false }
  );

  assert.equal(brief.reportMode, "process");
  assert.equal(brief.processProgress.length, 5);
  assert.equal(brief.judgeCrossCheck, null);
  assert.deepEqual(brief.processProgress, [
    { key: "basic_profile", label: "基础背景", done: true, statusText: "已录入" },
    { key: "personality_assessment", label: "性格测评", done: true, statusText: "已录入" },
    { key: "preservice_points", label: "职前记录", done: true, statusText: "功底 67" },
    { key: "trainer_observation", label: "培训师观察", done: false, statusText: "待补充" },
    { key: "final_exam", label: "终试考核", done: false, statusText: "待终试" },
  ]);
  assert.doesNotMatch(
    JSON.stringify(brief.processProgress),
    /GPI|北森|推荐|风险|低|基础分|承压|意志|共情|学习|7\.4|82|90|86|91/i
  );
});

test("仅一位评委且与培训师同名时，忽略姓名中的空白并提示独立复核", () => {
  const brief = buildCandidateEvalBrief(
    {
      ...sampleTeacher,
      trainerName: " 林 老师 ",
      finalExams: [{ judgeName: "林老　师", grade: "B", result: "通过" }],
    },
    { showSensitiveGpi: false }
  );

  assert.equal(brief.reportMode, "final");
  assert.equal(brief.judgeCrossCheck?.status, "single_judge");
  assert.equal(brief.judgeCrossCheck.singleJudgeIsTrainer, true);
  assert.equal(brief.judgeCrossCheck.judgeCount, 1);
  assert.match(brief.judgeCrossCheck.detail, /同一人/);
});

test("两位评委等级和结论相同但教学内容不同，明确提示分歧维度", () => {
  const exam = { teachingForm: "合格", teachingState: "合格", grade: "B", result: "通过" };
  const { judgeCrossCheck } = buildCandidateEvalBrief(
    {
      ...sampleTeacher,
      finalExams: [
        { ...exam, judgeName: "评委甲", teachingContent: "优秀" },
        { ...exam, judgeName: "评委乙", teachingContent: "合格" },
      ],
    },
    { showSensitiveGpi: false }
  );

  assert.equal(judgeCrossCheck?.status, "disagreement");
  assert.deepEqual(judgeCrossCheck.diffDims, ["教学内容"]);
  assert.equal(judgeCrossCheck.judgeCount, 2);
  assert.match(judgeCrossCheck.detail, /教学内容/);
  assert.equal(judgeCrossCheck.tone, "warm");
});

test("两位评委的三维评定、等级与结论相同，显示一致验证", () => {
  const exam = {
    teachingContent: "优秀",
    teachingForm: "合格",
    teachingState: "合格",
    grade: "B",
    result: "通过",
  };
  const { judgeCrossCheck } = buildCandidateEvalBrief(
    {
      ...sampleTeacher,
      finalExams: [
        { ...exam, judgeName: "评委甲" },
        { ...exam, judgeName: "评委乙" },
      ],
    },
    { showSensitiveGpi: false }
  );

  assert.equal(judgeCrossCheck?.status, "consensus");
  assert.equal(judgeCrossCheck.diffDims.length, 0);
  assert.equal(judgeCrossCheck.judgeCount, 2);
  assert.equal(judgeCrossCheck.tone, "success");
});
