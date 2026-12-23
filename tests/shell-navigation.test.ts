import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { activeNavHref, homeNavLabel, notificationIndicator, splitNavByRolePriority } from "../src/lib/shell-navigation";

const appShellSource = readFileSync(new URL("../src/components/AppShell.tsx", import.meta.url), "utf8");
const themeSwitcherSource = readFileSync(new URL("../src/components/ThemeSwitcher.tsx", import.meta.url), "utf8");

const menu = ["/", "/mentor", "/mentors", "/teachers", "/teachers/new"].map(href => ({ href }));

test("带教与导师管理只高亮一项，不按相似开头猜测", () => {
  assert.equal(activeNavHref("/mentor", menu), "/mentor");
  assert.equal(activeNavHref("/mentors", menu), "/mentors");
  assert.equal(activeNavHref("/mentors/details", menu), "/mentors");
  assert.equal(activeNavHref("/mentors", [{href: "/mentor"}]), "");
  assert.equal(activeNavHref("/mentorship", menu), "");
});

test("详情跟随最具体的完整路径；首页不匹配其他页面", () => {
  assert.equal(activeNavHref("/", menu), "/");
  assert.equal(activeNavHref("/teachers/abc", menu), "/teachers");
  assert.equal(activeNavHref("/teachers/new/edit", menu), "/teachers/new");
  assert.equal(activeNavHref("/teachers/new/edit", [...menu].reverse()), "/teachers/new");
  assert.equal(activeNavHref("/settings/users", menu), "");
  assert.equal(activeNavHref("/settings/users", []), "");
});

test("未读条数与待办分类分开显示，读完消息不抹去待办", () => {
  assert.deepEqual(notificationIndicator(3, 2), { number: "3", dot: false, label: "未读消息 3 条，待办 2 类" });
  assert.deepEqual(notificationIndicator(0, 2), { number: "", dot: true, label: "未读消息 0 条，待办 2 类" });
  assert.equal(notificationIndicator(0, 0).dot, false);
  assert.equal(notificationIndicator(101, 0).number, "99+");
  assert.equal(notificationIndicator(101, 0).label, "未读消息 101 条，待办 0 类");
});

test("主导航按角色工作权重分组排序，全部展开不折叠进更多视角", () => {
  const orderBlock = appShellSource.match(/export const NAV_ORDER = \[([\s\S]*?)\] as const;/)?.[1] ?? "";
  const order = [...orderBlock.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, [
    "/", "/preservice", "/final-exam", "/admissions", "/onboarding-camp",
    "/mentors", "/mentor", "/teachers", "/analytics", "/support", "/my-growth",
  ]);

  const itemsBlock = appShellSource.match(/const NAV_ITEMS: NavItem\[\] = \[([\s\S]*?)\n\];/)?.[1] ?? "";
  const itemHrefs = [...itemsBlock.matchAll(/href:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(itemHrefs, order);

  for (const label of ["新师数据看板", "职前培训", "岗前培训", "导师带教管理", "导师工作台"]) {
    assert.ok(itemsBlock.includes(`label: "${label}"`), `缺少导航标签 ${label}`);
  }

  // 解析 ROLE_PRIMARY_NAV 并验证关键岗位权重顺序
  const roleBlock = appShellSource.match(/export const ROLE_PRIMARY_NAV[\s\S]*?= \{([\s\S]*?)\n\};/)?.[1] ?? "";
  const roleMap: Record<string, string[]> = {};
  for (const m of roleBlock.matchAll(/(\w+):\s*\[([^\]]+)\]/g)) {
    roleMap[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  }
  const allVisible = order.map((href) => ({ href }));

  const directorSplit = splitNavByRolePriority(
    allVisible.filter((i) => !["/mentor", "/my-growth"].includes(i.href)),
    ["director"],
    roleMap
  );
  assert.deepEqual(directorSplit.primary.map((i) => i.href), [
    "/", "/preservice", "/onboarding-camp", "/mentors", "/teachers", "/analytics",
  ]);
  assert.deepEqual(directorSplit.secondary.map((i) => i.href), [
    "/final-exam", "/admissions", "/support",
  ]);

  const trainingLeadSplit = splitNavByRolePriority(
    allVisible.filter((i) => !["/mentor", "/my-growth", "/support"].includes(i.href)),
    ["training_lead"],
    roleMap
  );
  assert.deepEqual(trainingLeadSplit.primary.map((i) => i.href), [
    "/", "/preservice", "/onboarding-camp", "/final-exam",
  ]);
  assert.deepEqual(trainingLeadSplit.secondary.map((i) => i.href), [
    "/admissions", "/mentors", "/teachers", "/analytics",
  ]);

  const mentorSupSplit = splitNavByRolePriority(
    allVisible.filter((i) => !["/preservice", "/admissions", "/mentor", "/my-growth"].includes(i.href)),
    ["mentor_supervisor"],
    roleMap
  );
  assert.deepEqual(mentorSupSplit.primary.map((i) => i.href), [
    "/", "/mentors", "/teachers", "/support",
  ]);
  assert.deepEqual(mentorSupSplit.secondary.map((i) => i.href), [
    "/final-exam", "/onboarding-camp", "/analytics",
  ]);

  const projSupSplit = splitNavByRolePriority(
    allVisible.filter((i) => !["/preservice", "/mentor", "/my-growth", "/support"].includes(i.href)),
    ["project_supervisor"],
    roleMap
  );
  assert.deepEqual(projSupSplit.primary.map((i) => i.href), [
    "/", "/mentors", "/teachers", "/final-exam",
  ]);

  // 侧栏显示「核心工作」「关联协查」且不再使用「更多视角」折叠按钮
  assert.ok(appShellSource.includes("核心工作"));
  assert.ok(appShellSource.includes("关联协查"));
  assert.ok(!appShellSource.includes("更多视角"));

  // 权限可见性保持不变
  assert.match(appShellSource, /href: "\/",[\s\S]*?isVisible: \(_u, _can, hasRole\) => hasRole\(\.\.\.WORKBENCH_ROLES\)/);
  assert.match(appShellSource, /href: "\/mentors",[\s\S]*?can\("manage_mentors"\)/);
});

test("首页导航标签按高层看板与一线工作台准确区分", () => {
  for (const role of ["principal", "director", "teaching_center_mgr"]) {
    assert.equal(homeNavLabel([role]), "新师数据看板");
  }
  for (const role of ["training_lead", "mentor_supervisor", "project_supervisor", "hr_lead", "sys_admin"]) {
    assert.equal(homeNavLabel([role]), "今日工作台");
  }
  assert.equal(homeNavLabel(["training_lead", "director"]), "新师数据看板");
});

test("界面配色切换器有清晰标签与无障碍说明", () => {
  assert.match(themeSwitcherSource, /界面配色/);
  assert.match(themeSwitcherSource, /切换界面配色（温润萌芽 \/ 青墨专注）/);
  assert.match(themeSwitcherSource, /hidden[^"]*md:inline/);
});
