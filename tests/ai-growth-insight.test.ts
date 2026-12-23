import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAnalyticsInsight,
  buildTeacherInsight,
  classifyInsightIntent,
  maybePolishInsight,
} from "../src/lib/ai-growth-insight";

const BANNED = ["口径", "样本量", "短离", "司龄", "淘汰", "一票否决", "催办", "负载", "留痕", "签发", "出池"];

const today = "2026-06-30";
const teachers = [
  {
    id: "t1",
    stage: "项目试用期",
    project: "双语故事",
    onboardDate: "2026-01-10",
    teachingMetrics: [{ period: "2026-05", trialConversionRate: 42 }],
    mentorshipLogs: [
      { logType: "磨课记录", logDate: "2026-05-20" },
      { logType: "新师自打卡", logDate: "2026-05-21" },
    ],
    onboardingEnrollments: [{ status: "在营", attendanceJson: JSON.stringify({ day1: "已签到" }) }],
    contestScores: [{ totalScore: 88 }],
  },
  {
    id: "t2",
    stage: "独立阶段",
    project: "双语故事",
    onboardDate: "2025-08-01",
    teachingMetrics: [{ period: "2026-05", trialConversionRate: 58 }],
  },
];
const churns = [
  {
    project: "双语故事",
    onboardDate: "2026-03-01",
    leaveDate: "2026-04-01",
    leaveCategory: "通勤与地域因素",
    tenureDays: 32,
  },
];

test("本地意图识别覆盖五种问题类型", () => {
  assert.equal(classifyInsightIntent("整体情况怎么样"), "overview");
  assert.equal(classifyInsightIntent("目前有哪些需要关注的问题和风险"), "issues");
  assert.equal(classifyInsightIntent("通勤和地域适应情况如何"), "commute_adaptation");
  assert.equal(classifyInsightIntent("离职有什么规律"), "churn_patterns");
  assert.equal(classifyInsightIntent("教学能力和课堂进步怎么样"), "teaching_progress");
  assert.equal(classifyInsightIntent("入职新师平均课头数和跑校区情况如何？"), "class_load");
  assert.equal(classifyInsightIntent("各项目招聘缺口与目标达成进度如何？"), "hiring_progress");
});

test("无通勤结构化记录时明确提示目前没有足够记录判断", () => {
  const result = buildAnalyticsInsight({
    teachers,
    churns: [{ ...churns[0], leaveCategory: "个人学业与职业规划" }],
    intent: "commute_adaptation",
    projectLabel: "双语故事",
    today,
  });
  assert.match(result.summary, /目前没有足够记录判断/);
  assert.equal(result.mode, "factual");
  assert.equal(result.metrics.commuteChurnRecords, 0);

  const withCommute = buildAnalyticsInsight({
    teachers,
    churns,
    intent: "commute_adaptation",
    projectLabel: "双语故事",
    today,
  });
  assert.doesNotMatch(withCommute.summary, /目前没有足够记录判断/);
  assert.equal(withCommute.metrics.commuteChurnRecords, 1);

  const byPrimaryReason = buildAnalyticsInsight({
    teachers,
    churns: [
      {
        project: "双语故事",
        onboardDate: "2026-03-01",
        leaveDate: "2026-04-01",
        leaveCategory: "主动离职",
        leaveReasonPrimary: "通勤距离远",
        tenureDays: 32,
      },
    ],
    intent: "commute_adaptation",
    projectLabel: "双语故事",
    today,
  });
  assert.equal(byPrimaryReason.metrics.commuteChurnRecords, 1);
});

test("人员范围筛选真实生效，且能力观察计数准确", () => {
  const pool = [
    {
      ...teachers[0],
      abilityObservations: [{ dimension: "课堂组织", setting: "共同授课", level: "独立完成" }],
    },
    {
      id: "t-left",
      stage: "常规离职",
      project: "双语故事",
      onboardDate: "2026-01-01",
      churnRecord: {
        onboardDate: "2026-01-01",
        leaveDate: "2026-03-01",
        leaveCategory: "主动离职",
        leaveReasonPrimary: "通勤距离远",
      },
    },
  ];
  const allRes = buildAnalyticsInsight({ teachers: pool, statusFilter: "全部", today });
  const activeRes = buildAnalyticsInsight({ teachers: pool, statusFilter: "在职新师", today });
  const churnRes = buildAnalyticsInsight({ teachers: pool, statusFilter: "已离职新师", today });
  assert.equal(allRes.metrics.totalTeachers, 2);
  assert.equal(allRes.metrics.validChurnRecords, 1);
  assert.equal(allRes.metrics.observationCount, 1);
  assert.equal(activeRes.metrics.totalTeachers, 1);
  assert.equal(activeRes.metrics.validChurnRecords, 0);
  assert.equal(churnRes.metrics.totalTeachers, 1);
  assert.equal(churnRes.metrics.validChurnRecords, 1);
});

test("汇总与单人分析不引用敏感字段且不含禁用词", () => {
  const secret = "绝密内部原文";
  const tainted = teachers.map((teacher) => ({
    ...teacher,
    priorBackground: secret,
    commStyleSummary: secret,
    assessment: { detail: secret },
    supportTickets: [{ content: secret }],
    churnRecord: { rawReason: secret, notes: secret, leaveDate: "2026-05-01", leaveCategory: "通勤与地域因素", onboardDate: "2026-01-10" },
    mentorshipLogs: teacher.mentorshipLogs?.map((log) => ({ ...log, score: 99, strengths: secret })),
  }));
  const intents = ["overview", "issues", "commute_adaptation", "churn_patterns", "teaching_progress"] as const;
  for (const intent of intents) {
    const result = buildAnalyticsInsight({
      teachers: tainted as typeof teachers,
      churns,
      intent,
      statusFilter: "试用期淘汰",
      projectLabel: "双语故事",
      today,
    });
    const text = JSON.stringify(result);
    assert.equal(result.mode, "factual");
    assert.ok(!text.includes(secret));
    for (const word of BANNED) assert.ok(!text.includes(word), `${intent} 不应包含 ${word}`);
  }

  const single = buildTeacherInsight({
    teacher: {
      ...tainted[0],
      stage: "试用期淘汰",
      teachingMetrics: teachers[0].teachingMetrics,
    },
    observations: [
      { dimension: "课堂组织", setting: "共同授课", level: "提示后完成" },
      { dimension: "班级经营", setting: "独立授课", level: "独立完成" },
    ],
    today,
  });
  const singleText = JSON.stringify(single);
  assert.equal(single.mode, "factual");
  assert.ok(!singleText.includes(secret));
  for (const word of BANNED) assert.ok(!singleText.includes(word), `单人分析不应包含 ${word}`);
  assert.equal(single.metrics.observationCount, 2);
});

test("汇总指标纳入课头、跑校区与招聘缺口，复用共享指标库", () => {
  const pool = [
    {
      ...teachers[0],
      onboardingEnrollments: undefined,
      teachingMetrics: [
        { period: "2026-05", trialConversionRate: 42, classCount: 3, campusCount: 2, longRenewalRate: 80, shortToLongRate: 70 },
      ],
    },
    {
      ...teachers[1],
      teachingMetrics: [
        { period: "2026-05", trialConversionRate: 58, classCount: 0, campusCount: 1, longRenewalRate: 0, shortToLongRate: 0 },
      ],
    },
  ];
  const result = buildAnalyticsInsight({
    teachers: pool,
    targets: [
      { project: "双语故事", fiscalYear: 2026, hiringTargetCount: 5, currentStagePlanPct: 50 },
    ],
    intent: "class_load",
    projectLabel: "双语故事",
    today,
    fiscalYear: 2026,
  });
  assert.equal(result.metrics.avgClassCount, 1.5);
  assert.equal(result.metrics.multiCampusCount, 1);
  assert.equal(result.metrics.multiCampusRate, 50);
  assert.equal(result.metrics.avgLongRenewalRate, 40);
  assert.equal(result.metrics.avgShortToLongRate, 35);
  assert.equal(result.metrics.hiringTargetTotal, 5);
  assert.equal(result.metrics.hiringGapCount, 4);
  assert.equal(result.metrics.hiringAchieveRate, 20);
  assert.equal(result.intent, "class_load");
  assert.match(result.summary, /平均课头数/);

  const hiring = buildAnalyticsInsight({
    teachers: pool,
    targets: [
      { project: "双语故事", fiscalYear: 2026, hiringTargetCount: 5, currentStagePlanPct: 50 },
    ],
    intent: "hiring_progress",
    projectLabel: "双语故事",
    today,
    fiscalYear: 2026,
  });
  assert.match(hiring.summary, /总缺口 4 人/);
  assert.equal(hiring.metrics.hiringGapCount, 4);
});

function largeGroup() {
  return Array.from({ length: 6 }, (_, index) => ({
    ...teachers[index % teachers.length],
    id: "bulk-" + index,
    onboardingEnrollments: undefined,
  }));
}

function withExternalEnv(t: { after: (fn: () => void) => void }) {
  const originalKey = process.env.MENSHEN_API_KEY;
  const originalFile = process.env.MENSHEN_KEY_FILE;
  const originalAllow = process.env.ALLOW_EXTERNAL_AI_SUMMARY;
  t.after(() => {
    if (originalKey === undefined) delete process.env.MENSHEN_API_KEY;
    else process.env.MENSHEN_API_KEY = originalKey;
    if (originalFile === undefined) delete process.env.MENSHEN_KEY_FILE;
    else process.env.MENSHEN_KEY_FILE = originalFile;
    if (originalAllow === undefined) delete process.env.ALLOW_EXTERNAL_AI_SUMMARY;
    else process.env.ALLOW_EXTERNAL_AI_SUMMARY = originalAllow;
  });
  return {
    enable() {
      process.env.MENSHEN_API_KEY = "local-test-only";
      process.env.ALLOW_EXTERNAL_AI_SUMMARY = "true";
    },
    disable() {
      delete process.env.MENSHEN_API_KEY;
      delete process.env.MENSHEN_KEY_FILE;
      delete process.env.ALLOW_EXTERNAL_AI_SUMMARY;
    },
  };
}

test("无密钥立即可用并保持 factual；开启外部润色失败时静默回退", async (t) => {
  const env = withExternalEnv(t);
  env.disable();
  delete process.env.MENSHEN_API_KEY;
  delete process.env.MENSHEN_KEY_FILE;
  delete process.env.ALLOW_EXTERNAL_AI_SUMMARY;

  const base = buildAnalyticsInsight({
    teachers: largeGroup(),
    churns,
    intent: "overview",
    projectLabel: "双语故事",
    today,
  });
  let called = false;
  t.mock.method(global, "fetch", async () => {
    called = true;
    return new Response("upstream detail", { status: 500 });
  });
  const noKey = await maybePolishInsight(base);
  assert.equal(noKey.mode, "factual");
  assert.equal(called, false);

  env.enable();
  const fallback = await maybePolishInsight(base);
  assert.equal(called, true);
  assert.equal(fallback.mode, "factual");
  assert.deepEqual(fallback.suggestions, base.suggestions);
  assert.ok(!JSON.stringify(fallback).includes("upstream detail"));
  assert.ok(!JSON.stringify(fallback).includes("qwen"));
});

test("未知离职分类归入其他且绝不进入外发请求体；外发请求体仅含白名单字段", async (t) => {
  const env = withExternalEnv(t);
  env.enable();
  const secretCategory = "私人自由文本-ABC-123";
  const base = buildAnalyticsInsight({
    teachers: largeGroup(),
    churns: [
      {
        ...churns[0],
        leaveCategory: "主动离职",
        leaveReasonPrimary: secretCategory,
        leaveReasonSecondary: "",
      },
    ],
    intent: "churn_patterns",
    projectLabel: "双语故事",
    today,
  });
  const text = JSON.stringify(base);
  assert.match(text, /其他/);
  assert.ok(!text.includes(secretCategory));

  let captured = "";
  t.mock.method(global, "fetch", async (_url: unknown, init?: RequestInit) => {
    captured = String(init?.body ?? "");
    return new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({ suggestions: ["可结合带教记录继续观察支持安排。"] }),
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  });
  const polished = await maybePolishInsight(base);
  assert.ok(captured.includes("真实统计底座") === false);
  assert.ok(!captured.includes(secretCategory));
  assert.ok(!captured.includes("私人自由文本"));
  const requestBody = JSON.parse(captured) as { messages: Array<{ content: string }> };
  const contentLines = requestBody.messages[0].content.split("\n");
  const payload = JSON.parse(contentLines[contentLines.length - 1]) as Record<string, unknown>;
  assert.deepEqual(Object.keys(payload).sort(), ["intent", "metrics", "scopeLabel"]);
  assert.equal(payload.intent, "churn_patterns");
  assert.equal(payload.scopeLabel, "双语故事");
  for (const value of Object.values(payload.metrics as Record<string, unknown>)) {
    assert.equal(typeof value, "number");
  }
  assert.ok(!captured.includes("summary"));
  assert.ok(!captured.includes("highlights"));
  assert.ok(!captured.includes("currentSuggestions"));
  assert.equal(polished.mode, "ai_enhanced");
});

test("小群体（少于 5 人）与单人分析不发起外部请求", async (t) => {
  const env = withExternalEnv(t);
  env.enable();
  let called = 0;
  t.mock.method(global, "fetch", async () => {
    called += 1;
    throw new Error("should not call");
  });
  const small = buildAnalyticsInsight({
    teachers,
    churns,
    intent: "overview",
    projectLabel: "双语故事",
    today,
  });
  assert.equal(small.metrics.totalTeachers, 2);
  const smallResult = await maybePolishInsight(small);
  assert.equal(called, 0);
  assert.equal(smallResult.mode, "factual");
  assert.equal(smallResult.modeLabel, "基于系统记录自动汇总");

  const single = buildTeacherInsight({
    teacher: { ...teachers[0], teachingMetrics: teachers[0].teachingMetrics },
    today,
  });
  const singleResult = await maybePolishInsight(single);
  assert.equal(called, 0);
  assert.equal(singleResult.mode, "factual");
});

test("外部返回编造中文数字、禁用词或人事结论时静默回退 factual", async (t) => {
  const env = withExternalEnv(t);
  env.enable();
  const base = buildAnalyticsInsight({
    teachers: largeGroup(),
    churns,
    intent: "overview",
    projectLabel: "双语故事",
    today,
  });
  for (const bad of [
    "已有九十人离开。",
    "已有 90 人离开。",
    "建议继续统一口径整理记录。",
    "建议本周完成转正确认。",
    "请联系 13800138000 进一步沟通。",
  ]) {
    t.mock.method(global, "fetch", async () =>
      new Response(
        JSON.stringify({
          choices: [
            { finish_reason: "stop", message: { content: JSON.stringify({ suggestions: [bad] }) } },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    const result = await maybePolishInsight(base);
    assert.equal(result.mode, "factual", bad);
    assert.equal(result.modeLabel, "基于系统记录自动汇总", bad);
    assert.deepEqual(result.suggestions, base.suggestions, bad);
  }
});

test("合格大群体外部返回合法纯建议时返回 ai_enhanced", async (t) => {
  const env = withExternalEnv(t);
  env.enable();
  const base = buildAnalyticsInsight({
    teachers: largeGroup(),
    churns,
    intent: "overview",
    projectLabel: "双语故事",
    today,
  });
  const suggestions = [
    "可结合近期带教记录安排同场景复盘与练习。",
    "可在适应回访中关注新师近期课堂支持需求。",
  ];
  t.mock.method(global, "fetch", async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify({ suggestions }) },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  );
  const result = await maybePolishInsight(base);
  assert.equal(result.mode, "ai_enhanced");
  assert.equal(result.modeLabel, "真实统计底座 · 智能解读");
  assert.deepEqual(result.suggestions, suggestions);
});
