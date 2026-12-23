import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPreHireExitBreakdown,
  computeProjectRadarComparison,
  DEFAULT_HIRING_STANDARDS,
  EVIDENCE_BOUNDARIES,
  normalizeHiringStandards,
  parseHiringStandards,
  type ProjectHiringStandard,
} from "../src/lib/hiring-standards";

const STANDARD: ProjectHiringStandard =
  DEFAULT_HIRING_STANDARDS.projects.find((item) => item.project === "双语故事")!;

function makeFinalExam(
  overrides: Partial<{
    teachingContent: string;
    teachingForm: string;
    teachingState: string;
    result: string;
    strengths: string;
    improvements: string;
  }> = {}
) {
  return {
    teachingContent: "合格",
    teachingForm: "合格",
    teachingState: "合格",
    result: "通过",
    strengths: "",
    improvements: "",
    ...overrides,
  };
}

function makeRadarTeacher(
  overrides: Partial<{
    stage: string;
    isUngraduated: boolean;
    hasCivilServicePlan: boolean | null;
    onboardDate: string | null;
    churnRecord: {leaveDate: string} | null;
    finalExams: ReturnType<typeof makeFinalExam>[];
  }> = {}
) {
  return {
    stage: "项目试用期",
    isUngraduated: false,
    hasCivilServicePlan: false,
    onboardDate: "2026-07-01",
    finalExams: [makeFinalExam()],
    ...overrides,
  };
}

test("parseHiringStandards 与 normalizeHiringStandards 返回完整四项目并钳位分值", () => {
  const parsed = parseHiringStandards(null);
  assert.equal(parsed.projects.length, 4);
  assert.deepEqual(
    parsed.projects.map((item) => item.project),
    ["双语故事", "宝贝素养", "科学素养", "人文素养"]
  );
  for (const project of parsed.projects) {
    assert.equal(project.radarDimensions.length, 6);
    assert.equal(project.interviewQuestions.length, 5);
    assert.ok(project.hardCriteria.length > 0);
    assert.ok(project.summaryOneLiner.length > 0);
    for (const dim of project.radarDimensions) {
      assert.ok(dim.idealScore >= 1 && dim.idealScore <= 5);
    }
    if (project.project === "双语故事" || project.project === "宝贝素养") {
      assert.ok(project.interviewQuestions.some((q) => q.isRedline === true));
    }
  }

  const malformed = parseHiringStandards("{not valid json");
  assert.equal(malformed.projects.length, 4);

  const normalized = normalizeHiringStandards({
    projects: [
      {
        project: "双语故事",
        summaryOneLiner: "自定义关注点",
        hardCriteria: [" 本科起 ", ""],
        radarDimensions: [
          { key: "pronunciation", label: "发音标准", idealScore: 9, sourceHint: "说明" },
          { key: "classroom_control", label: "课堂掌控", idealScore: 0, sourceHint: "说明" },
        ],
        interviewQuestions: [
          {
            id: "custom-1",
            dimension: "全英输出",
            ask: "自定义问题",
            passCriteria: "通过标准",
            watchCriteria: "追问标准",
            isRedline: true,
          },
        ],
      },
    ],
    updatedAt: "2026-12-01T00:00:00.000Z",
  });

  assert.equal(normalized.projects.length, 4);
  const bilingual = normalized.projects[0];
  assert.equal(bilingual.summaryOneLiner, "自定义关注点");
  assert.deepEqual(bilingual.hardCriteria, ["本科起"]);
  assert.equal(bilingual.radarDimensions[0].idealScore, 5);
  assert.equal(bilingual.radarDimensions[1].idealScore, 1);
  assert.equal(bilingual.interviewQuestions.length, 1);
  assert.equal(bilingual.interviewQuestions[0].isRedline, true);
  assert.equal(normalized.updatedAt, "2026-12-01T00:00:00.000Z");

  // 未提交的项目自动补齐默认配置
  assert.equal(normalized.projects[1].project, "宝贝素养");
  assert.equal(normalized.projects[1].radarDimensions.length, 6);
  assert.equal(normalized.projects[1].interviewQuestions.length, 5);
});

test("computeProjectRadarComparison 不足 5 人时不绘制实测且不虚构分值", () => {
  const teachers = Array.from({ length: 4 }, () => makeRadarTeacher());
  const result = computeProjectRadarComparison({
    project: "双语故事",
    standard: STANDARD,
    today: "2026-12-20",
    teachers,
  });
  assert.equal(result.evaluatedCount, 4);
  assert.equal(result.insufficientSample, true);
  assert.ok(result.insufficientMessage?.includes("不足 5 人"));
  assert.equal(result.dimensions.length, 6);
  assert.ok(
    result.dimensions.every((dim) => dim.actualScore === null && dim.status === "missing")
  );
  assert.deepEqual(result.topGaps, []);
});

test("computeProjectRadarComparison 达标时按维度映射、缺证据留空并正确排序 topGaps", () => {
  const teachers = Array.from({ length: 6 }, () => makeRadarTeacher());
  const result = computeProjectRadarComparison({
    project: "双语故事",
    standard: STANDARD,
    today: "2026-12-20",
    teachers,
  });
  assert.equal(result.evaluatedCount, 6);
  assert.equal(result.insufficientSample, false);

  const byKey = new Map(result.dimensions.map((dim) => [dim.key, dim]));
  assert.equal(byKey.get("pronunciation")?.actualScore, 3.2);
  assert.equal(byKey.get("classroom_control")?.actualScore, 3.2);
  assert.equal(byKey.get("clarity")?.actualScore, 3.2);
  assert.equal(byKey.get("stability")?.actualScore, 5);
  assert.equal(byKey.get("stability")?.status, "ok");

  // 评语完全没有覆盖到专项维度，必须返回 null 而非低分
  assert.equal(byKey.get("parent_comm")?.actualScore, null);
  assert.equal(byKey.get("parent_comm")?.status, "missing");
  assert.equal(byKey.get("upper_grade_fit")?.actualScore, null);
  assert.equal(byKey.get("upper_grade_fit")?.status, "missing");

  assert.deepEqual(
    result.topGaps.map((gap) => gap.key),
    ["pronunciation", "classroom_control", "clarity"]
  );
  assert.equal(result.topGaps[0].gap, -1.4);
  assert.ok(result.topGaps.every((gap) => gap.gap < 0));
});

test("computeProjectRadarComparison 专项维度按证据阈值判定，稳定度计入职后流失", () => {
  const teachers = Array.from({ length: 5 }, (_, index) =>
    makeRadarTeacher({
      stage: index < 3 ? "独立阶段" : "短期离职",
      churnRecord: index < 3 ? null : {leaveDate: "2026-07-20"},
      finalExams: [
        makeFinalExam({
          strengths: index < 3 ? "大童课堂掌控自然，家长沟通清晰" : "互动积极",
          improvements: index === 4 ? "大童课堂节奏需要加强" : "",
        }),
      ],
    })
  );
  const result = computeProjectRadarComparison({
    project: "双语故事",
    standard: STANDARD,
    today: "2026-12-20",
    teachers,
  });
  const byKey = new Map(result.dimensions.map((dim) => [dim.key, dim]));
  // 3 位稳定在岗 / 5 人 => 1 + 0.6 * 4 = 3.4
  assert.equal(byKey.get("stability")?.actualScore, 3.4);
  assert.equal(byKey.get("stability")?.evidenceCount, 5);
  assert.equal(byKey.get("upper_grade_fit")?.status, "ok");
  assert.ok((byKey.get("upper_grade_fit")?.actualScore ?? 0) >= 2);
  assert.equal(byKey.get("parent_comm")?.status, "ok");

  // 总评价人数不足 10 且提及该专项不足 3 人时，仍视为暂缺考察记录
  const thinTeachers = Array.from({ length: 5 }, () =>
    makeRadarTeacher({
      finalExams: [makeFinalExam({ strengths: "整体表现平稳" })],
    })
  );
  thinTeachers[0] = makeRadarTeacher({
    finalExams: [makeFinalExam({ strengths: "大童课堂还可以" })],
  });
  const thinResult = computeProjectRadarComparison({
    project: "双语故事",
    standard: STANDARD,
    teachers: thinTeachers,
  });
  const thinDim = thinResult.dimensions.find((dim) => dim.key === "upper_grade_fit");
  assert.equal(thinDim?.actualScore, null);
  assert.equal(thinDim?.status, "missing");
});

test("buildPreHireExitBreakdown 严格执行不足 5 条隐去与细分合并", () => {
  const small = buildPreHireExitBreakdown({
    teachers: [
      { id: "a", stage: "已放弃入职", project: "双语故事" },
      { id: "b", stage: "职前淘汰", project: "双语故事" },
      {
        id: "c",
        stage: "待入营",
        project: "双语故事",
        enrollments: [{ status: "爽约" }],
      },
      { id: "d", stage: "项目试用期", project: "双语故事" },
    ],
  });
  assert.equal(small.totalExits, 3);
  assert.equal(small.insufficientSample, true);
  assert.deepEqual(small.items, []);
  assert.ok(small.summaryLine.includes("少于 5 条"));

  const teachers = [
    ...Array.from({ length: 5 }, (_, index) => ({
      id: `accept-${index}`,
      stage: "已放弃入职",
      project: "双语故事",
    })),
    {
      id: "remote",
      stage: "已放弃入职",
      project: "双语故事",
      enrollments: [{ status: "已入营", overrideReason: "计划回老家异地发展" }],
    },
    {
      id: "salary",
      stage: "已放弃入职",
      project: "双语故事",
      enrollments: [
        { status: "爽约", overrideReason: "薪资与预期有差距" },
      ],
    },
    { id: "fail", stage: "职前淘汰", project: "宝贝素养" },
    {
      id: "noshow",
      stage: "待入营",
      project: "宝贝素养",
      enrollments: [{ status: "爽约" }],
    },
    {
      id: "leave",
      stage: "待入营",
      project: "科学素养",
      enrollments: [{ status: "退营" }],
    },
    {
      id: "postpone",
      stage: "待入营",
      project: "人文素养",
      enrollments: [{ status: "请假调期" }],
    },
  ];
  const big = buildPreHireExitBreakdown({ teachers });
  assert.equal(big.totalExits, 11);
  assert.equal(big.insufficientSample, false);
  assert.equal(big.items[0].label, "录用后放弃入职");
  assert.equal(big.items[0].count, 5);
  assert.equal(big.items[0].pct, 45.5);
  const merged = big.items.find((item) =>
    item.label.startsWith("其他原因（不足 5 人的细分项已合并）")
  );
  assert.ok(merged);
  assert.equal(merged?.count, 6);
  assert.ok(big.items.every((item) => item.count >= 5));
  assert.ok(!big.summaryLine.includes("淘汰"));

  // 每人按主因计数：同一人同时有爽约与薪资说明时只计一次
  const single = buildPreHireExitBreakdown({
    teachers: [
      {
        id: "only",
        stage: "已放弃入职",
        project: "双语故事",
        enrollments: [
          { status: "爽约", overrideReason: "薪资预期差一些" },
          { status: "爽约" },
        ],
      },
    ],
  });
  assert.equal(single.totalExits, 1);
});

test("默认选人标准与参考边界序列化后不含禁用词", () => {
  const serialized = JSON.stringify({
    standards: DEFAULT_HIRING_STANDARDS,
    boundaries: EVIDENCE_BOUNDARIES,
  });
  const banned = [
    "一票否决",
    "淘汰",
    "短离",
    "口径",
    "样本量",
    "留痕",
    "签发",
    "Gate",
    "视图 B",
    "幂等",
    "产能对比",
    "GPI心理风险",
    "API",
    "JSON",
  ];
  for (const word of banned) {
    assert.ok(!serialized.includes(word), `默认文案不应包含禁用词：${word}`);
  }
});
