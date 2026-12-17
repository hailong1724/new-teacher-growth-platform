import test from "node:test";
import assert from "node:assert/strict";
import { businessDate, monthlyRetention, retentionAt } from "../src/lib/retention";
import { meanConversion } from "../src/lib/analytics-engine";

const active = { stage: "项目试用期", onboardDate: "2026-01-01", churnRecord: null };
const left = (leaveDate: string) => ({ ...active, stage: "短期离职", churnRecord: { leaveDate } });

test("上海零点起结算已走完的第 90 天，短离和在职使用相同的观察期", () => {
  const rows = [active, left("2026-03-31"), left("2026-04-01"), left("2026-01-01")];
  const before = retentionAt(rows, 90, businessDate(new Date("2026-03-31T15:59:59Z")));
  assert.equal(before.lossRate, null);
  assert.equal(before.pending, 4);
  const result = retentionAt(rows, 90, businessDate(new Date("2026-03-31T16:00:00Z")));
  assert.equal(result.sample, 4);
  assert.equal(result.left, 2);
  assert.equal(result.lossRate, 50);
});

test("空日期、未来入职、职前淘汰不计入留存，离职日期缺失单列", () => {
  const rows = [active, { ...active, onboardDate: null }, { ...active, onboardDate: "2026-02-30" },
    { ...active, stage: "职前淘汰" }, { ...active, onboardDate: "2027-01-01" },
    { ...active, stage: "试用期淘汰" }, left("2025-12-31")];
  const matrix = monthlyRetention(rows, "2026-05-01");
  assert.equal(matrix.length, 1);
  assert.equal(matrix[0].total, 3);
  assert.equal(matrix[0].windows[0].unknown, 2);
  assert.equal(matrix[0].windows[0].retention, 100);
});

test("同月不同日期分开计算可观察人数，留存为零仍显示数值", () => {
  const rows = [left("2026-01-07"), { ...active, onboardDate: "2026-01-03" }];
  const [week, halfMonth] = monthlyRetention(rows, "2026-01-08")[0].windows;
  assert.equal(week.sample, 1);
  assert.equal(week.pending, 1);
  assert.equal(week.retention, 0);
  assert.equal(halfMonth.retention, null);
});

test("零转化属于有效记录，未录月报排除", () => {
  assert.equal(meanConversion([{ teachingMetrics: [] }]), null);
  assert.equal(meanConversion([{ teachingMetrics: [{ period:"2025-01",trialConversionRate: 0 }] },
    { teachingMetrics: [{ period:"2025-01",trialConversionRate: 60 }] }, {}]), 30);
});
