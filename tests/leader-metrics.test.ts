import assert from "node:assert/strict";
import test from "node:test";
import {
  percentagePointDelta,
  summarizeHiringTargets,
  summarizeTeachingOps,
  type LeaderTeacher,
  type ProjectTargetLike,
} from "../src/lib/leader-metrics";

const today = "2026-12-23";

function teacher(
  project: string,
  onboardDate: string,
  stage = "独立阶段",
  metrics: LeaderTeacher["teachingMetrics"] = []
): LeaderTeacher {
  return { project, onboardDate, stage, churnRecord: null, teachingMetrics: metrics };
}

function target(project: string, hiringTargetCount: number, extra: Partial<ProjectTargetLike> = {}): ProjectTargetLike {
  return { project, hiringTargetCount, currentStagePlanPct: 50, ...extra };
}

test("超招项目不能掩盖其他项目缺口，总缺口为各项目正缺口之和", () => {
  const teachers = [
    ...Array.from({ length: 15 }, (_, i) => teacher("甲", `2026-01-${String((i % 28) + 1).padStart(2, "0")}`)),
    ...Array.from({ length: 2 }, (_, i) => teacher("乙", `2026-02-${String(i + 1).padStart(2, "0")}`)),
    // 去年入职与未入职档案不计入今年实际入职
    teacher("乙", "2025-12-31"),
    { ...teacher("乙", "2026-03-01"), stage: "待入职" },
  ];
  const summary = summarizeHiringTargets(
    teachers,
    [target("甲", 10), target("乙", 10)],
    2026,
    today
  );
  assert.equal(summary.projects[0].actualOnboarded, 15);
  assert.equal(summary.projects[0].gap, 0);
  assert.equal(summary.projects[0].achieveRate, 150);
  assert.equal(summary.projects[1].actualOnboarded, 2);
  assert.equal(summary.projects[1].gap, 8);
  // 不能用 max(20 - 17, 0) = 3 掩盖乙项目的 8 人缺口
  assert.equal(summary.totalGap, 8);
  assert.equal(summary.hiringGapCount, 8);
  assert.equal(summary.totalTarget, 20);
  assert.equal(summary.totalActualOnboarded, 17);
  assert.equal(summary.achieveRate, 85);

  const single = summarizeHiringTargets(teachers, [target("甲", 10), target("乙", 10)], 2026, today, "乙");
  assert.deepEqual(single.projects.map((row) => row.project), ["乙"]);
  assert.equal(single.totalGap, 8);
  assert.equal(single.actualOnboarded, 2);
});

test("0 目标返回 null，不展示成 0% 或无穷大", () => {
  const summary = summarizeHiringTargets([teacher("甲", "2026-01-02")], [target("甲", 0)], 2026, today);
  assert.equal(summary.projects[0].targetCount, 0);
  assert.equal(summary.projects[0].gap, 0);
  assert.equal(summary.projects[0].achieveRate, null);
  assert.equal(summary.achieveRate, null);
  assert.equal(summary.hiringAchieveRate, null);

  const empty = summarizeHiringTargets([], [], 2026, today);
  assert.equal(empty.totalTarget, 0);
  assert.equal(empty.totalGap, 0);
  assert.equal(empty.achieveRate, null);
});

test("跑校区占比分母是已填跨校区数的人数，缺失不参与", () => {
  const teachers = [
    teacher("甲", "2026-01-01", "独立阶段", [{ period: "2026-11", campusCount: 3 }]),
    teacher("甲", "2026-01-02", "独立阶段", [{ period: "2026-11", campusCount: 1 }]),
    teacher("甲", "2026-01-03", "独立阶段", [{ period: "2026-11", campusCount: 0 }]),
    teacher("甲", "2026-01-04", "独立阶段", [{ period: "2026-11", campusCount: null }]),
    teacher("甲", "2026-01-05", "独立阶段", [{ period: "2026-11" }]),
  ];
  const summary = summarizeTeachingOps(teachers, today);
  assert.equal(summary.multiCampusCount, 1);
  assert.equal(summary.multiCampusSample, 3);
  assert.equal(summary.multiCampusRate, 33.3);
});

test("真实 0 计入均值，缺失与未来/异常月份不参与", () => {
  const teachers = [
    teacher("甲", "2026-01-01", "独立阶段", [
      { period: "2026-10", classCount: 99, longRenewalRate: 99, shortToLongRate: 99 },
      { period: "2026-11", classCount: 0, campusCount: 2, longRenewalRate: 0, shortToLongRate: 0 },
      // 未来月份不计入，也不能覆盖 2026-11
      { period: "2026-12", classCount: 50, longRenewalRate: 50, shortToLongRate: 50 },
    ]),
    teacher("甲", "2026-01-02", "独立阶段", [
      { period: "2026-11", classCount: 4, campusCount: 1, longRenewalRate: 80, shortToLongRate: 60 },
    ]),
    teacher("甲", "2026-01-03", "独立阶段", [
      { period: "2026-11", classCount: null, longRenewalRate: null, shortToLongRate: null },
    ]),
    // 未入职的新师不参与
    { ...teacher("甲", "2026-02-01", "待入职", [{ period: "2026-11", classCount: 100 }]) },
  ];
  const summary = summarizeTeachingOps(teachers, "2026-11-30");
  assert.equal(summary.avgClassCount, 2);
  assert.equal(summary.classCountSample, 2);
  assert.equal(summary.avgLongRenewalRate, 40);
  assert.equal(summary.longRenewalSample, 2);
  assert.equal(summary.avgShortToLongRate, 30);
  assert.equal(summary.shortToLongSample, 2);
  assert.equal(summary.multiCampusCount, 1);
  assert.equal(summary.multiCampusSample, 2);
  assert.equal(summary.multiCampusRate, 50);

  const none = summarizeTeachingOps([teacher("甲", "2026-01-01")], today);
  assert.equal(none.avgClassCount, null);
  assert.equal(none.multiCampusRate, null);
  assert.equal(none.avgLongRenewalRate, null);
  assert.equal(none.avgShortToLongRate, null);
});

test("同比/环比差值按百分点保留 1 位小数，缺少基期返回 null", () => {
  assert.equal(percentagePointDelta(82.46, 78.1), 4.4);
  assert.equal(percentagePointDelta(70, 75.5), -5.5);
  assert.equal(percentagePointDelta(80, null), null);
  assert.equal(percentagePointDelta(null, 80), null);
  assert.equal(percentagePointDelta(undefined, undefined), null);
});
