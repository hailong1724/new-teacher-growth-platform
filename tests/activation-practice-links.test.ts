import test from "node:test";
import assert from "node:assert/strict";
import { activationDeadline, activationInvitation } from "../src/lib/activation-invitation";
import { buildQueue, practiceHref, type DashboardTeacher } from "../src/lib/workbench";
import { practiceQueue, type EventFields } from "../src/lib/practice";

test("两处激活邀请使用生成时的固定北京时间，不因复制或终端时区而顺延", () => {
  const expiresAt = Date.parse("2026-12-31T16:03:04Z");
  const expiry = activationDeadline(expiresAt);
  assert.match(expiry, /2027.01.01 00:03:04（北京时间）/);
  const data = { name: "测试", username: "student", code: "synthetic", expiresAt };
  const message = activationInvitation(data, "https://example.invalid");
  assert.equal(message, activationInvitation(data, "https://example.invalid"));
  assert.ok(message.includes(expiry) && message.includes("https://example.invalid/login"));
  assert.match(message, /仅限本人使用一次/);
  assert.match(message, /重新生成后旧码立即失效/);
  assert.doesNotMatch(message, /24\s*小时/);
});

test("导师到期课型优先直达；项目另有未到期课型仍能处理，互不借权", () => {
  const project = "科学素养", classRole = "主班", today = "2026-09-03";
  const task: EventFields = {
    id: "1", owner: "导师", project, classRole, course: "体验课", kind: "安排支持", category: "联合听课",
    occurredOn: "2026-09-01", dueDate: "2026-09-02", revision: 1, relatedId: "",
  };
  const queue = practiceQueue([task,
    { ...task, id: "2", revision: 2, course: "S2", owner: "项目", dueDate: "2026-09-04" },
    { ...task, id: "3", revision: 3, course: "L1", owner: "项目", project: "其他项目" },
  ], project, classRole, today);
  const person: DashboardTeacher = {
    id: "a", name: "新师", project, stage: "独立阶段", onboardDate: "2026-08-01",
    mentorId: "m", mentorName: "导师", mentorshipLogs: [], probationReview: null, teachingMetrics: [],
    churnRecord: null, practiceQueue: queue,
  };
  const opts = { projects: [project], role: "project_supervisor" as const, approve: true, managePractice: true,
    manageMentors: false, today, early: 7, late: 14 };
  const [row] = buildQueue([person], opts);
  assert.equal(row.practice.length, 2);
  assert.equal(row.actions[0].href, "/teachers/a?tab=mentor&course=" + encodeURIComponent("体验课") + "#practice");
  assert.equal(row.actions[0].mine, false);
  assert.match(row.actions[0].label, /查看复查/);
  assert.equal(row.actions[1].href, practiceHref("a", "S2"));
  assert.ok(row.actions[1].mine && row.keys.has("mine") && row.keys.has("recheck") && row.keys.has("waiting"));
  const [readOnly] = buildQueue([person], { ...opts, managePractice: false });
  assert.equal(readOnly.actions[0].href, row.actions[0].href);
  assert.ok(!readOnly.keys.has("mine"));
});
