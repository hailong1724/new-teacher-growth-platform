import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExecutiveBoard } from "../src/components/dashboard/ExecutiveBoard";
import type { DashboardTeacher } from "../src/lib/workbench";

function teacher(id: string, onboardDate: string, leaveDate?: string): DashboardTeacher {
  return {
    id, name: id, project: "甲", stage: leaveDate === undefined ? "项目试用期" : "常规离职", onboardDate,
    churnRecord: leaveDate === undefined ? null : { leaveDate },
    mentorshipLogs: [], mentorId: null, mentorName: "", teachingMetrics: [], probationReview: null,
  };
}

function render(
  teachers: DashboardTeacher[],
  count = 0,
  initialTab: "core" | "followup" | "stability" = "core"
) {
  return renderToStaticMarkup(createElement(ExecutiveBoard, {
    teachers, today: "2026-04-01", projects: ["甲"], initialTab,
    tasks: [{ label: "校长终审", count, href: "/admissions?queue=principal" }],
  }));
}

function metric(page: string, attribute: string) {
  const text = page.split(attribute)[1]?.split("</button>")[0];
  assert.ok(text, attribute);
  return text.slice(text.indexOf(">") + 1).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
}

test("经营首页：留存卡的 80% 指向 15 名可统计人员，另有 4 人观察中和 1 人待核对", () => {
  const page = render([
    ...Array.from({ length: 12 }, (_, i) => teacher("r" + i, "2026-01-01")),
    ...Array.from({ length: 3 }, (_, i) => teacher("l" + i, "2026-01-01", "2026-03-31")),
    ...Array.from({ length: 3 }, (_, i) => teacher("p" + i, "2026-01-02")),
    teacher("early", "2026-01-02", "2026-01-08"), teacher("unknown", "2026-01-01", ""),
    { ...teacher("declined", "2026-01-01"), stage: "已放弃入职" },
  ], 0, "stability");
  const card = metric(page, 'data-outcome-metric="retention"');
  assert.match(card, /90 天留存率.*查看 15 人.*80%.*留存 12 \/ 可统计 15 人/);
  assert.match(page, /实际入职 20 人 · 暂不纳入 5 人/);
  for (const [group, n] of Object.entries({ retained: 12, left: 3, pending: 4, unknown: 1 })) {
    assert.ok(metric(page, `data-retention-shortcut="${group}"`).endsWith(" " + n));
  }
});

test("经营首页：未入职、未满期、离职日期待核对不写成 0%；全员期内离开才显示 0%", () => {
  const card = (...people: DashboardTeacher[]) => metric(render(people, 0, "stability"), 'data-outcome-metric="retention"');
  assert.match(card(), /—.*暂无已入职记录/);
  assert.match(card(teacher("observing", "2026-01-02")), /—.*入职均未满 90 天/);
  assert.match(card(teacher("check", "2026-01-01", "")), /—.*暂时无人可统计/);
  assert.match(card(teacher("left", "2026-01-01", "2026-01-02")), /0%.*留存 0 \/ 可统计 1 人/);
});

test("经营首页：不显示空的审批入口；去办理时保留有权限的原工作台链接", () => {
  const empty = render([]);
  assert.doesNotMatch(empty, /当前待办|href="\/admissions/);
  assert.match(render([], 1), /当前待办.*href="\/admissions\?queue=principal".*校长终审/);
});
