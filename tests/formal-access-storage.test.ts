import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { roleProjectStorageReady, withRoleProjects } from "../src/lib/role-project-store";
import { confirmedScope } from "../src/lib/role-projects";

// Only an empty temporary store. No application accounts, login or network access.
async function storage(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "kt-project-policy-"));
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "file:" + join(dir, "empty.db");
  const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  t.after(async () => {
    await db.$disconnect();
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
    rmSync(dir, { recursive:true, force:true });
  });
  return db;
}

test("未迁移不改变原范围；只有身份表而缺少岗位表时不回退到旧权限", async t => {
  const db = await storage(t);
  assert.equal(await roleProjectStorageReady(db), false);
  assert.deepEqual(await withRoleProjects(db, {id:"row"}), {id:"row",roleProjectsJson:null});
  await db.$executeRaw`CREATE TABLE "StaffIdentityBinding" ("userId" TEXT PRIMARY KEY)`;
  await assert.rejects(withRoleProjects(db, {id:"row"}));
});

test("岗位表已就绪：单人和批量读取一致，空范围不能当作未设置", async t => {
  const db = await storage(t);
  await db.$executeRaw`CREATE TABLE "RoleProjectPolicy" ("userId" TEXT PRIMARY KEY, "roleProjectsJson" TEXT NOT NULL)`;
  assert.equal(await roleProjectStorageReady(db), true);
  const row = {id:"row",role:"trainer",rolesJson:'["trainer","mentor"]',project:"甲",projectsJson:'["甲","乙"]'};
  const other = {...row,id:"other"};
  const policy = {revision:2, trainer:[], mentor:["乙"]};
  await db.roleProjectPolicy.create({data:{userId:row.id,roleProjectsJson:JSON.stringify(policy)}});
  const single = await withRoleProjects(db,row);
  const [first, second] = await withRoleProjects(db,[other,row]);
  assert.deepEqual(confirmedScope(single),policy);
  assert.deepEqual(second,single);
  assert.equal(confirmedScope(first),null);
  assert.equal(await withRoleProjects(db,null),null);
});
