import assert from "node:assert/strict";
import test from "node:test";
import { monthForm, parseReport, type MonthData } from "../src/lib/month-report";

const today = "2026-12-23";

test("仅填写课头数也能通过校验并保留真实 0", () => {
  const onlyClass = parseReport({ period: "2026-11", classCount: 2 }, false, today);
  assert.ok(!("error" in onlyClass));
  assert.equal(onlyClass.data?.classCount, 2);
  assert.equal(onlyClass.data?.campusCount, undefined);

  const zero = parseReport(
    {
      period: "2026-11",
      classCount: 0,
      campusCount: 0,
      longRenewalRate: 0,
      shortToLongRate: 0,
    },
    false,
    today
  );
  assert.ok(!("error" in zero));
  assert.equal(zero.data?.classCount, 0);
  assert.equal(zero.data?.campusCount, 0);
  assert.equal(zero.data?.longRenewalRate, 0);
  assert.equal(zero.data?.shortToLongRate, 0);
});

test("拒绝负数、非整数与超过 100 的比率", () => {
  for (const raw of [
    { period: "2026-11", classCount: -1 },
    { period: "2026-11", campusCount: -2 },
    { period: "2026-11", classCount: 1.5 },
    { period: "2026-11", campusCount: "2.5" },
    { period: "2026-11", longRenewalRate: -0.1 },
    { period: "2026-11", longRenewalRate: 100.1 },
    { period: "2026-11", shortToLongRate: 101 },
    { period: "2026-11", shortToLongRate: "Infinity" },
  ]) {
    const result = parseReport(raw, false, today);
    assert.ok("error" in result && result.error, JSON.stringify(raw));
  }
});

test("涉及校区去首尾空白并校验 80 字边界", () => {
  const ok = parseReport(
    { period: "2026-11", classCount: 2, commuteCampuses: "  海淀中关村校区、朝阳望京校区  " },
    false,
    today
  );
  assert.ok(!("error" in ok));
  assert.equal(ok.data?.commuteCampuses, "海淀中关村校区、朝阳望京校区");

  const boundary = parseReport(
    { period: "2026-11", commuteCampuses: "校".repeat(80) },
    false,
    today
  );
  assert.ok(!("error" in boundary));
  assert.equal(boundary.data?.commuteCampuses?.length, 80);

  const tooLong = parseReport(
    { period: "2026-11", commuteCampuses: "校".repeat(81) },
    false,
    today
  );
  assert.ok("error" in tooLong);
  assert.match(tooLong.error ?? "", /80/);
});

test("旧客户端未提交新字段时不返回这些键，保留数据库原值空间", () => {
  const legacy = parseReport(
    { period: "2026-11", trialBase: 10, trialCount: 5, teachingComplaints: 0 },
    false,
    today
  );
  assert.ok(!("error" in legacy));
  assert.equal(legacy.data?.trialConversionRate, 50);
  for (const key of [
    "classCount",
    "campusCount",
    "commuteCampuses",
    "longRenewalRate",
    "shortToLongRate",
  ]) {
    assert.ok(!(key in (legacy.data ?? {})), key);
  }
});

test("表格导入兼容 5 个新列，空白单元格不覆盖旧值", () => {
  const sheet = parseReport(
    {
      月份: "2026-11",
      课头数: 6,
      跨校区数: 2,
      涉及校区: " 海淀中关村校区 ",
      长续班率: 82.5,
      短续长率: 0,
    },
    true,
    today
  );
  assert.ok(!("error" in sheet));
  assert.deepEqual(sheet.data, {
    classCount: 6,
    campusCount: 2,
    commuteCampuses: "海淀中关村校区",
    longRenewalRate: 82.5,
    shortToLongRate: 0,
  });

  const blankCells = parseReport(
    { 月份: "2026-11", 课头数: "", 跨校区数: "  ", 涉及校区: "", 长续班率: "", 短续长率: "", 教学客诉: 0 },
    true,
    today
  );
  assert.ok(!("error" in blankCells));
  assert.deepEqual(blankCells.data, { teachingComplaints: 0 });
});

test("monthForm 回填 5 个新字段：null 为空串，真实 0 为 0", () => {
  const form = monthForm("2026-11", {
    period: "2026-11",
    s1Students: null,
    s2Students: null,
    l1Students: null,
    trialConversionRate: null,
    renewalRate: null,
    refundRate: null,
    attendanceRate: null,
    teachingComplaints: null,
    serviceComplaints: null,
    trialCount: null,
    trialBase: null,
    renewalCount: null,
    renewalBase: null,
    refundCount: null,
    refundBase: null,
    attendanceCount: null,
    attendanceBase: null,
    complaintSummary: "",
    parentFeedback: "",
    classCount: 0,
    campusCount: null,
    commuteCampuses: "朝阳望京校区",
    longRenewalRate: 0,
    shortToLongRate: null,
  } satisfies MonthData);
  assert.equal(form.classCount, "0");
  assert.equal(form.campusCount, "");
  assert.equal(form.commuteCampuses, "朝阳望京校区");
  assert.equal(form.longRenewalRate, "0");
  assert.equal(form.shortToLongRate, "");
});
