import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_STANDARD_TEMPLATE_ITEMS, type PreServiceTemplateItem } from "../src/lib/domain";
import {
  applyBatchScoreFill,
  buildPreserviceExportRows,
  pickDefaultPreserviceCohortId,
  summarizePreserviceReadiness,
  type CohortLikeWithThreshold,
  type PreserviceExportRowLike,
  type PreserviceReadinessRowLike,
  type PreserviceScoreRowLike,
} from "../src/lib/preservice-ops";

const cohort = (id: string, name: string, status: string, projects?: string[]) => ({
  id,
  name,
  status,
  projects: projects ?? [],
});

test("默认期次：优先当前项目的进行中期次，其次全站进行中，最后返回全部", () => {
  const list = [
    cohort("old-1", "FY27Q1-九期", "已结营", ["宝贝素养"]),
    cohort("live-sci", "FY27Q2-科学专班", "进行中", ["科学素养"]),
    cohort("live-multi", "FY27Q2-联办一期", "进行中", ["宝贝素养", "双语故事"]),
  ];
  assert.equal(pickDefaultPreserviceCohortId(list, "科学素养"), "live-sci");
  assert.equal(pickDefaultPreserviceCohortId(list, "宝贝素养"), "live-multi");
  // 当前项目没有进行中期次时回退到全站第一个进行中期次
  assert.equal(pickDefaultPreserviceCohortId(list, "人文素养"), "live-sci");
  // 未指定或全部项目时取当前范围内第 1 个进行中期次
  assert.equal(pickDefaultPreserviceCohortId(list, "全部"), "live-sci");
  assert.equal(pickDefaultPreserviceCohortId(list, null), "live-sci");
  // 全站无进行中期次时返回「全部」
  const closed = [cohort("closed", "FY26Q1-一期", "已结营", ["宝贝素养"])];
  assert.equal(pickDefaultPreserviceCohortId(closed, "宝贝素养"), "全部");
  assert.equal(pickDefaultPreserviceCohortId([], "宝贝素养"), "全部");
});

test("批量满分：只作用于勾选的在训学员，清理预置标记并重算积分且保持不可变", () => {
  const items: PreServiceTemplateItem[] = DEFAULT_STANDARD_TEMPLATE_ITEMS.slice(0, 3);
  const rows: PreserviceScoreRowLike[] = [
    {
      teacherId: "t1",
      stage: "职前培训中",
      scores: { day1Attendance: 3, day1Task: 2, day1Video: 6 },
      templateOnly: ["day1Attendance", "day1Task", "day1Video"],
      totalPoints: 11,
    },
    {
      teacherId: "t2",
      stage: "职前培训中",
      scores: { day1Attendance: 0, day1Task: 0, day1Video: 0 },
      templateOnly: ["day1Attendance", "day1Task", "day1Video"],
      totalPoints: 0,
    },
    {
      teacherId: "t3",
      stage: "职前淘汰",
      scores: { day1Attendance: 1, day1Task: 1, day1Video: 1 },
      templateOnly: ["day1Attendance"],
      totalPoints: 3,
    },
  ];
  const snapshot = JSON.stringify(rows);
  const { nextRows, touchedIds } = applyBatchScoreFill(
    rows,
    ["t1", "t3"],
    ["day1Attendance", "day1Task"],
    items
  );

  assert.deepEqual(touchedIds, ["t1"]);
  assert.equal(nextRows.length, 3);
  assert.notEqual(nextRows, rows);
  assert.equal(nextRows[0].scores.day1Attendance, 5);
  assert.equal(nextRows[0].scores.day1Task, 5);
  assert.equal(nextRows[0].scores.day1Video, 6);
  assert.deepEqual(nextRows[0].templateOnly, ["day1Video"]);
  assert.equal(nextRows[0].totalPoints, 16);
  // 未命中或非在训学员保持原引用
  assert.equal(nextRows[1], rows[1]);
  assert.equal(nextRows[2], rows[2]);
  // 原数据完全未被改写
  assert.equal(JSON.stringify(rows), snapshot);
  assert.notEqual(nextRows[0].scores, rows[0].scores);
  assert.notEqual(nextRows[0].templateOnly, rows[0].templateOnly);
});

test("批量满分：支持 Set 目标、整项全满与无效项边界", () => {
  const items: PreServiceTemplateItem[] = DEFAULT_STANDARD_TEMPLATE_ITEMS.slice(0, 2);
  const rows: PreserviceScoreRowLike[] = [
    {
      teacherId: "t1",
      stage: "职前培训中",
      scores: { day1Attendance: 1, day1Task: 1 },
      templateOnly: ["day1Attendance", "day1Task"],
      totalPoints: 2,
    },
  ];
  const all = applyBatchScoreFill(rows, new Set(["t1"]), ["day1Attendance", "day1Task"], items);
  assert.deepEqual(all.touchedIds, ["t1"]);
  assert.equal(all.nextRows[0].totalPoints, 10);
  assert.deepEqual(all.nextRows[0].templateOnly, []);

  const invalid = applyBatchScoreFill(rows, ["t1"], ["not_in_template"], items);
  assert.deepEqual(invalid.touchedIds, []);
  assert.deepEqual(invalid.nextRows[0].scores, rows[0].scores);
  assert.deepEqual(invalid.nextRows[0].templateOnly, rows[0].templateOnly);
});

test("终试资格准备汇总：分别统计在训、资格、低于门槛、缺功底测、待核验与已结束未通过", () => {
  const cohortMap = new Map<string, CohortLikeWithThreshold>([
    ["c1", { name: "一期", pointsThreshold: 50, template: { passMode: "points" } }],
    ["c2", { name: "直通", pointsThreshold: 0, template: { passMode: "none" } }],
  ]);
  const rows: PreserviceReadinessRowLike[] = [
    // 达标
    {
      stage: "职前培训中",
      cohortId: "c1",
      totalPoints: 50,
      specialExamOverride: false,
      subjectTestScore: 80,
      templateOnly: [],
    },
    {stage: "职前培训中", cohortId: "c1", totalPoints: 0, subjectTestScore: 0, templateOnly: []},
    // 缺项不计作低于门槛
    {
      stage: "职前培训中",
      cohortId: "c1",
      totalPoints: 30,
      specialExamOverride: false,
      subjectTestScore: "" as const,
      templateOnly: ["day1Task"],
    },
    // 低于门槛但已特批
    {
      stage: "职前培训中",
      cohortId: "c1",
      totalPoints: 20,
      specialExamOverride: true,
      subjectTestScore: 60,
      templateOnly: [],
    },
    // 免门槛直接具备资格
    {
      stage: "职前培训中",
      cohortId: "c2",
      totalPoints: 0,
      specialExamOverride: false,
      subjectTestScore: 0,
      templateOnly: [],
    },
    // 已结束未通过
    {
      stage: "职前淘汰",
      cohortId: "c1",
      totalPoints: 10,
      subjectTestScore: "",
      templateOnly: ["day1Task"],
    },
    // 其他阶段忽略
    {
      stage: "待入营",
      cohortId: "c1",
      totalPoints: 99,
      subjectTestScore: "",
      templateOnly: ["day1Task"],
    },
  ];
  const summary = summarizePreserviceReadiness(rows, cohortMap);
  assert.deepEqual(summary, {
    totalInCamp: 5,
    eligibleCount: 3,
    belowThresholdCount: 1,
    missingSubjectCount: 1,
    unverifiedCount: 1,
    dropoutCount: 1,
  });
});

test("导出成绩表：字段完整、状态温和映射且不包含手机号或敏感测评字段", () => {
  const items: PreServiceTemplateItem[] = DEFAULT_STANDARD_TEMPLATE_ITEMS.slice(0, 2);
  const cohortMap = new Map<string, CohortLikeWithThreshold>([
    ["c1", { name: "FY27Q2-一期", pointsThreshold: 10, template: { passMode: "points" } }],
    ["c2", { name: "直通班", pointsThreshold: 0, template: { passMode: "none" } }],
  ]);
  const rows = [
    {
      candidateCode: "C001",
      phone: "13800000000",
      gpiRisk: "高",
      name: "张小萌",
      project: "宝贝素养",
      stage: "职前培训中",
      trainingRound: 1,
      cohortId: "c1",
      specialExamOverride: false,
      scores: { day1Attendance: 5, day1Task: 4 },
      templateOnly: ["day1Task"],
      totalPoints: 9,
      subjectTestScore: 88,
      focusTags: ["课堂指令/CCQ清晰度"],
      first4WeeksFocus: "多练习课堂指令",
    },
    {
      candidateCode: "C002",
      name: "李小明",
      project: "科学素养",
      stage: "职前淘汰",
      trainingRound: 2,
      cohortId: "c2",
      specialExamOverride: false,
      scores: {},
      templateOnly: [],
      totalPoints: 0,
      subjectTestScore: null,
      focusTags: [],
      first4WeeksFocus: "",
      phone: "13900000000",
    },
  ];
  const exported = buildPreserviceExportRows(
    rows as unknown as PreserviceExportRowLike[],
    cohortMap,
    items
  );
  assert.equal(exported.length, 2);
  assert.deepEqual(Object.keys(exported[0]), [
    "候选人编号",
    "姓名",
    "所属项目",
    "职前批次",
    "轮次",
    "当前状态",
    "累计积分",
    "模板及分项明细",
    "功底测成绩",
    "达标与终试资格",
    "重点关注标签",
    "前4周带教建议",
  ]);
  assert.equal(exported[0]["候选人编号"], "C001");
  assert.equal(exported[0]["职前批次"], "FY27Q2-一期");
  assert.equal(exported[0]["累计积分"], 9);
  assert.equal(exported[0]["功底测成绩"], 88);
  assert.equal(exported[0]["重点关注标签"], "课堂指令/CCQ清晰度");
  assert.ok(exported[0]["模板及分项明细"].includes("Day1 出勤 5/5"));
  assert.ok(exported[0]["模板及分项明细"].includes("待评"));
  assert.equal(exported[0]["达标与终试资格"], "评分未完成 · 待核对");
  assert.equal(exported[1]["当前状态"], "职前未通过");
  assert.equal(exported[1]["功底测成绩"], "待录");
  assert.equal(exported[1]["达标与终试资格"], "免门槛 · 可直接参试");
  assert.equal(exported[1]["重点关注标签"], "—");
  assert.equal(exported[1]["前4周带教建议"], "—");
  const serialized = JSON.stringify(exported);
  assert.ok(!serialized.includes("13800000000"));
  assert.ok(!serialized.includes("13900000000"));
  assert.ok(!serialized.includes("gpiRisk"));
  assert.ok(!serialized.includes("淘汰"));
});

test("导出成绩表：全部期次混排时优先按学员所属期次模板展开分项，缺失时回退默认模板", () => {
  const defaultItems: PreServiceTemplateItem[] = DEFAULT_STANDARD_TEMPLATE_ITEMS.slice(0, 1);
  const customItems: PreServiceTemplateItem[] = [
    { code: "customDemo", day: "Day1", category: "演练", label: "专项试讲", maxScore: 20, defaultScore: 0 },
  ];
  const cohortMap = new Map<string, CohortLikeWithThreshold>([
    ["c-custom", { name: "定制专班", pointsThreshold: 15, template: { passMode: "points", items: customItems } }],
    ["c-default", { name: "标准期次", pointsThreshold: 5, template: { passMode: "points" } }],
  ]);
  const rows = [
    {
      candidateCode: "C101",
      name: "陈一",
      project: "科学素养",
      stage: "职前培训中",
      trainingRound: 1,
      cohortId: "c-custom",
      scores: { customDemo: 18 },
      templateOnly: [],
      totalPoints: 18,
      subjectTestScore: 90,
      focusTags: [],
      first4WeeksFocus: "",
    },
    {
      candidateCode: "C102",
      name: "赵二",
      project: "宝贝素养",
      stage: "职前培训中",
      trainingRound: 1,
      cohortId: "c-default",
      scores: { day1Attendance: 5 },
      templateOnly: [],
      totalPoints: 5,
      subjectTestScore: 85,
      focusTags: [],
      first4WeeksFocus: "",
    },
  ];
  const exported = buildPreserviceExportRows(
    rows as unknown as PreserviceExportRowLike[],
    cohortMap,
    defaultItems
  );
  assert.equal(exported.length, 2);
  assert.equal(exported[0]["模板及分项明细"], "专项试讲 18/20");
  assert.equal(exported[1]["模板及分项明细"], "Day1 出勤 5/5");
});
