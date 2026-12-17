import assert from "node:assert/strict";
import test from "node:test";
import { mentorshipDay } from "../src/lib/mentorship-day";

test("打卡与带教按北京时间跨日，07:59 和 08:00 是同一天", () => {
  for (const time of ["2026-12-15T23:59:00Z", "2026-12-16T00:00:00Z"]) {
    assert.equal(mentorshipDay(undefined, new Date(time)), "2026-12-16");
    assert.equal(mentorshipDay(time), "2026-12-16");
  }
  assert.equal(mentorshipDay("2026-12-15T15:59:59Z"), "2026-12-15");
  assert.equal(mentorshipDay("2026-12-15T16:00:00Z"), "2026-12-16");
  assert.equal(mentorshipDay("2026-12-31T16:00:00.000Z"), "2027-01-01");
  assert.equal(mentorshipDay("2026-12-16T00:00:00+08:00"), "2026-12-16");
});

test("已存日历日期不平移，拒绝无时区时间戳和不存在的日期", () => {
  assert.equal(mentorshipDay("2026-12-15"), "2026-12-15");
  assert.equal(mentorshipDay("2026-12-15T23:59:00"), null);
  assert.equal(mentorshipDay("2026-02-30"), null);
  assert.equal(mentorshipDay("2026-02-30T23:59:00Z"), null);
});
