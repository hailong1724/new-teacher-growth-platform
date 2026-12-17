import { test } from "node:test";
import assert from "node:assert/strict";
import { activeNavHref, notificationIndicator } from "../src/lib/shell-navigation";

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
