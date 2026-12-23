import assert from "node:assert/strict";
import test from "node:test";
import {
  summarizeDemographics,
  summarizeMonthlyFlow,
  summarizeTenureBuckets,
} from "../src/lib/dashboard-insights";
import type { DashboardTeacher } from "../src/lib/workbench";

const TODAY = "2026-04-01";

function teacher(overrides: Partial<DashboardTeacher> & { id: string }): DashboardTeacher {
  return {
    name: overrides.id,
    project: "科学素养",
    stage: "项目试用期",
    onboardDate: "2026-01-01",
    mentorId: null,
    mentorName: "",
    mentorshipLogs: [],
    teachingMetrics: [],
    churnRecord: null,
    probationReview: null,
    ...overrides,
  };
}

test("建档总数与已入职人数严格区分，不把未入职档案算进入职", () => {
  const rows = [
    teacher({ id: "started", onboardDate: "2026-01-01" }),
    teacher({ id: "pending", stage: "待入职", onboardDate: null }),
    teacher({ id: "preservice", stage: "职前培训中", onboardDate: null }),
    teacher({ id: "withdrawn", stage: "已放弃入职", onboardDate: null }),
    teacher({ id: "future", stage: "岗前培训中", onboardDate: "2026-05-01" }),
  ];
  const result = summarizeTenureBuckets(rows, TODAY);
  assert.equal(result.totalArchived, 5);
  assert.equal(result.startedCount, 1);
  assert.equal(result.withinOneYear, 1);
  assert.equal(result.withinHalfYear, 1);
  assert.equal(result.within30Days, 0);
});

test("入职 365/180/30 天边界按入职当天为第 1 天计算", () => {
  // 2025-04-02 到 2026-04-01 是第 365 天；2025-04-01 到 2026-04-01 是第 366 天
  // 2025-10-04 到 2026-04-01 是第 180 天；2025-10-03 是第 181 天
  // 2026-03-03 到 2026-04-01 是第 30 天；2026-03-02 是第 31 天
  const rows = [
    teacher({ id: "d365", onboardDate: "2025-04-02" }),
    teacher({ id: "d366", onboardDate: "2025-04-01" }),
    teacher({ id: "d180", onboardDate: "2025-10-04" }),
    teacher({ id: "d181", onboardDate: "2025-10-03" }),
    teacher({ id: "d30", onboardDate: "2026-03-03" }),
    teacher({ id: "d31", onboardDate: "2026-03-02" }),
  ];
  const result = summarizeTenureBuckets(rows, TODAY);
  assert.equal(result.startedCount, 6);
  assert.equal(result.withinOneYear, 5);
  assert.equal(result.withinHalfYear, 3);
  assert.equal(result.within30Days, 1);
});

test("近 30 天离开与入职 30 天内离开分别按离职日、入职日分别计算", () => {
  const rows = [
    // 入职 30 天内离开，且离职发生在近 30 天内
    teacher({ id: "early", onboardDate: "2026-03-01", stage: "短期离职", churnRecord: { leaveDate: "2026-03-20" } }),
    // 入职超过 30 天才离开，但离职在近 30 天内
    teacher({ id: "late", onboardDate: "2025-01-01", stage: "常规离职", churnRecord: { leaveDate: "2026-03-10" } }),
    // 离职超过 30 天，但入职 30 天内离开
    teacher({ id: "old-leave", onboardDate: "2025-12-01", stage: "常规离职", churnRecord: { leaveDate: "2025-12-20" } }),
    // 无效离职日期（早于入职）不计入任何离开统计
    teacher({ id: "invalid", onboardDate: "2026-03-01", stage: "常规离职", churnRecord: { leaveDate: "2026-02-01" } }),
    // 离职日期晚于今天不计入
    teacher({ id: "future-leave", onboardDate: "2026-01-01", stage: "常规离职", churnRecord: { leaveDate: "2026-04-10" } }),
  ];
  const result = summarizeTenureBuckets(rows, TODAY);
  assert.equal(result.leftLast30Days, 2);
  assert.equal(result.leftWithin30DaysOfJoin, 2);
  assert.equal(result.recentLeftWithin30DaysOfJoin, 1);
  assert.equal(result.totalArchived, 5);
  assert.equal(result.startedCount, 5);

  const historyOnly = summarizeTenureBuckets(
    [teacher({ id: "old", onboardDate: "2025-12-01", stage: "常规离职", churnRecord: { leaveDate: "2025-12-20" } })],
    TODAY
  );
  assert.equal(historyOnly.leftLast30Days, 0);
  assert.equal(historyOnly.recentLeftWithin30DaysOfJoin, 0);
  assert.equal(historyOnly.leftWithin30DaysOfJoin, 1);
});

test("年龄缺失单独归入待补录，绝不落入低龄段；学历与优秀标记独立统计", () => {
  const rows = [
    teacher({ id: "a", age: 21, education: "本科", isHighQualityEdu: true, isExcellent: false }),
    teacher({ id: "b", age: 22, education: "硕士", isHighQualityEdu: false, isExcellent: true }),
    teacher({ id: "c", age: 25, education: "大专", isHighQualityEdu: true, isExcellent: true }),
    teacher({ id: "d", age: 28, education: "待补录" }),
    teacher({ id: "e", age: 29, education: "" }),
    teacher({ id: "f", age: 0, education: "本科" }),
    teacher({ id: "g", age: Number.NaN, education: "硕士" }),
    teacher({ id: "h", age: undefined, education: "本科" }),
  ];
  const result = summarizeDemographics(rows);
  assert.deepEqual(result.ageBuckets, [
    { label: "22 岁及以下", count: 2 },
    { label: "23–25 岁", count: 1 },
    { label: "26–28 岁", count: 1 },
    { label: "29 岁及以上", count: 1 },
    { label: "待补录", count: 3 },
  ]);
  assert.deepEqual(result.educationBuckets, [
    { label: "本科", count: 3 },
    { label: "硕士", count: 2 },
    { label: "其他", count: 1 },
    { label: "待补录", count: 2 },
  ]);
  assert.equal(result.highQualityEduCount, 2);
  assert.equal(result.excellentCount, 2);
});

test("近 6 个月人员流动按北京日期升序统计，跨年连续", () => {
  const rows = [
    teacher({ id: "oct", onboardDate: "2025-10-15" }),
    teacher({ id: "dec", onboardDate: "2025-12-01" }),
    teacher({ id: "jan", onboardDate: "2026-01-10" }),
    teacher({ id: "mar", onboardDate: "2026-03-01", stage: "短期离职", churnRecord: { leaveDate: "2026-03-20" } }),
    teacher({ id: "apr", onboardDate: "2026-04-01" }),
    // 未入职不进入 joined
    teacher({ id: "pending", stage: "待入职", onboardDate: null }),
    // 窗口外不计入
    teacher({ id: "old", onboardDate: "2025-09-30" }),
  ];
  const flow = summarizeMonthlyFlow(rows, TODAY);
  assert.deepEqual(flow.map((row) => row.month), [
    "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04",
  ]);
  assert.deepEqual(flow.find((row) => row.month === "2025-12"), { month: "2025-12", joined: 1, left: 0 });
  assert.deepEqual(flow.find((row) => row.month === "2026-01"), { month: "2026-01", joined: 1, left: 0 });
  assert.deepEqual(flow.find((row) => row.month === "2026-03"), { month: "2026-03", joined: 1, left: 1 });
  assert.deepEqual(flow.find((row) => row.month === "2026-04"), { month: "2026-04", joined: 1, left: 0 });
  assert.equal(flow.reduce((sum, row) => sum + row.joined, 0), 4);
});
