import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaClient } from "@prisma/client";
import { markNotificationsRead, notificationPage } from "../src/lib/notification-inbox";
import type { RoleKey } from "../src/lib/domain";

const scope = {
  id: "teacher-1", roles: ["trainer", "mentor"] as RoleKey[],
  scopedProjects: ["甲", "乙"], globalScope: false, canHandleSupport: false,
};

async function inbox(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "kt-inbox-"));
  const db = new PrismaClient({ datasourceUrl: "file:" + join(dir, "inbox.db") });
  t.after(async () => {
    await db.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  });
  await db.$executeRaw`CREATE TABLE Notification (
    id TEXT PRIMARY KEY, eventType TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
    linkUrl TEXT NOT NULL DEFAULT '/', severity TEXT NOT NULL DEFAULT 'info', targetUserId TEXT,
    targetRole TEXT NOT NULL DEFAULT '', targetProject TEXT NOT NULL DEFAULT '',
    isRead BOOLEAN NOT NULL DEFAULT 0, readByIdsJson TEXT NOT NULL DEFAULT '[]', createdAt DATETIME NOT NULL
  )`;
  return db;
}

const sameTime = new Date("2026-01-01T00:00:00Z");
const base = { title: "测试", eventType: "demo", createdAt: sameTime };

test("个人、角色和项目先过滤再分页，同一时刻不重不漏，未读总数不受 30/100 条限制", async t => {
  const db = await inbox(t);
  const visible = Array.from({ length: 258 }, (_, i) => ({
    ...base, id: String(i).padStart(4, "0"), targetRole: "trainer", targetProject: "甲",
    readByIdsJson: i === 0 ? '["teacher-1"]' : '["teacher-10"]',
  }));
  const hidden = Array.from({ length: 119 }, (_, i) => ({
    ...base, id: "private-" + i, targetRole: "trainer", targetUserId: "other", createdAt: new Date("2026-02-01"),
  }));
  await db.notification.createMany({ data: [...visible, ...hidden] });
  const received: string[] = [];
  let before: string | null = null;
  do {
    const page = await notificationPage(db, scope, before);
    assert.ok(page);
    assert.equal(page.unreadNotificationsCount, 257);
    assert.ok(page.notifications.length <= 30);
    received.push(...page.notifications.map(n => n.id));
    before = page.nextBefore;
    assert.ok(received.length <= visible.length);
  } while (before);
  assert.deepEqual(received, visible.map(row => row.id).reverse());
  assert.equal(await notificationPage(db, scope, "private-0"), null);
  assert.equal(await notificationPage(db, scope, "missing"), null);
  await db.$transaction(tx => markNotificationsRead(tx, scope, null));
  assert.equal((await notificationPage(db, scope))?.unreadNotificationsCount, 0);
  assert.equal(await db.notification.count({ where: { isRead: true } }), 0);
  const row = await db.notification.findUniqueOrThrow({ where: { id: "0001" } });
  assert.deepEqual(JSON.parse(row.readByIdsJson), ["teacher-10", "teacher-1"]);
});

test("多角色、历史空字符串、直属个人和求助权限在列表、单条、全部已读中一致", async t => {
  const db = await inbox(t);
  await db.notification.createMany({ data: [
    { ...base, id: "a", targetUserId: scope.id, targetRole: "director", targetProject: "丙" },
    { ...base, id: "b", targetRole: "mentor", targetUserId: "" },
    { ...base, id: "c", targetRole: "trainer", targetProject: "乙" },
    { ...base, id: "d", targetRole: "trainer", targetProject: "丙" },
    { ...base, id: "e", targetRole: "trainer", targetUserId: "other" },
    { ...base, id: "f", targetRole: "director" },
    { ...base, id: "g", targetRole: "mentor", eventType: "support_ticket" },
    { ...base, id: "h", targetUserId: scope.id, eventType: "support_ticket" },
    { ...base, id: "i" },
  ] });
  const page = await notificationPage(db, scope);
  assert.deepEqual(page?.notifications.map(n => n.id), ["c", "b", "a"]);
  assert.equal(page?.unreadNotificationsCount, 3);
  assert.equal((await notificationPage(db, { ...scope, scopedProjects: null }))?.unreadNotificationsCount, 2);
  const all = await notificationPage(db, { ...scope, globalScope: true, canHandleSupport: true });
  assert.deepEqual(all?.notifications.map(n => n.id), ["h", "g", "d", "c", "b", "a"]);
  assert.equal(all?.notifications[0].linkUrl, "/support");
  assert.ok(!("readByIdsJson" in all!.notifications[0]));
  const mark = (id: string | null) => db.$transaction(tx => markNotificationsRead(tx, scope, id));
  for (const id of ["d", "e", "f", "g", "h", "i"]) assert.equal(await mark(id), false);
  assert.equal(await mark("c"), true);
  assert.equal((await notificationPage(db, scope))?.unreadNotificationsCount, 2);
  await mark(null);
  assert.equal((await notificationPage(db, scope))?.unreadNotificationsCount, 0);
  const rows = await db.notification.findMany({ orderBy: { id: "asc" } });
  assert.deepEqual(rows.filter(n => n.isRead).map(n => n.id), ["a"]);
  assert.deepEqual(rows.filter(n => n.readByIdsJson !== "[]").map(n => n.id), ["b", "c"]);
});

test("岗位项目分开后消息提醒、未读和标记同一范围，兼任全局岗位不能跨项目领取培训或导师通知", async t => {
  const db = await inbox(t);
  const scoped = { ...scope, roles:[...scope.roles,"hr_lead"] as RoleKey[], globalScope:true,
    roleProjects:{trainer:["甲"],mentor:["乙"],byRole:{}} };
  await db.notification.createMany({data:[
    {...base,id:"a",targetRole:"trainer",targetProject:"甲"},
    {...base,id:"b",targetRole:"trainer",targetProject:"乙"},
    {...base,id:"c",targetRole:"mentor",targetProject:"甲"},
    {...base,id:"d",targetRole:"mentor",targetProject:"乙"},
    {...base,id:"e",targetRole:"hr_lead",targetProject:"丙"},
  ]});
  const page = await notificationPage(db,scoped);
  assert.deepEqual(page?.notifications.map(n => n.id),["e","d","a"]);
  assert.equal(page?.unreadNotificationsCount,3);
  assert.equal(await db.$transaction(tx => markNotificationsRead(tx,scoped,"b")),false);
  await db.$transaction(tx => markNotificationsRead(tx,scoped,null));
  assert.equal((await notificationPage(db,scoped))?.unreadNotificationsCount,0);
  assert.equal(await db.notification.count({where:{readByIdsJson:"[]"}}),2);
});
