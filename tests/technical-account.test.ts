import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaClient } from "@prisma/client";
import { buildTeacherWhereForUser, canAccessTeacher, canMentorTeacher, getScopedProjects,
  type SessionUser } from "../src/lib/auth";
import { projectSession } from "../src/lib/role-projects";
import { parseRolePermissions } from "../src/lib/rbac";
import { credentialTag } from "../src/lib/security";
import { staffSessionTags, recordStaffPasswordChange, reconcileStaffIdentity } from "../src/lib/staff-identity-service";

const matrix = parseRolePermissions();
const actor = { id: "owner", name: "技术维护" };
function viewer(roles: SessionUser["roles"]): SessionUser {
  const row = { ...actor, role: roles[0], rolesJson: JSON.stringify(roles), project: "甲", projectsJson: '["甲"]' };
  return { ...row, ...projectSession(row, matrix), technicalPermissions: matrix.sys_admin,
    isActive: true, teacherProfileId: null, mentorProfileId: "m", roles, projects: ["甲"],
    username: "owner", employeeCode: "", department: "", email: "", authSource: "password" };
}

test("技术权限限定到导入及岗前营入口，不能借用兼岗权限扩大读取范围", () => {
  const user = viewer(["sys_admin"]);
  const t = { id: "id", project: "乙" };
  assert.equal(canAccessTeacher(user, t), false);
  assert.deepEqual(getScopedProjects(user), []);
  assert.deepEqual(buildTeacherWhereForUser(user), { id: { in: [] } });
  assert.deepEqual(buildTeacherWhereForUser(user, "import_data"), {});
  assert.equal(canAccessTeacher(user, t, "manage_onboarding_camp"), true);
  const reduced = { ...viewer(["sys_admin", "project_manager"]), technicalPermissions: [] };
  assert.equal(canAccessTeacher(reduced, t, "manage_onboarding_camp"), false);
  assert.equal(canAccessTeacher(reduced, { ...t, project: "甲" }), true);
  assert.equal(canAccessTeacher(viewer(["sys_admin", "director"]), t), true);
});

test("技术兼岗导师必须有实际关联且负责该项目；同名不认领", () => {
  const u = viewer(["sys_admin", "mentor"]);
  const t = { id: "id", project: "甲", mentorId: "m", mentorName: u.name };
  assert.deepEqual(buildTeacherWhereForUser(u), { mentorId: "m", project: { in: ["甲"] } });
  assert.equal(canAccessTeacher(u, t), true);
  assert.equal(canMentorTeacher(u, t), true);
  for (const row of [{ ...t, mentorId: null }, { ...t, project: "乙" }, { ...t, mentorId: "other" }]) {
    assert.equal(canAccessTeacher(u, row), false);
    assert.equal(canMentorTeacher(u, row), false);
  }
  assert.equal(canAccessTeacher({ ...u, mentorProfileId: null }, t), false);
});

async function isolated(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "kt-identity-test-"));
  const prev = process.env.DATABASE_URL;
  const datasourceUrl = "file:" + join(dir, "temp.db");
  process.env.DATABASE_URL = datasourceUrl;
  const db = new PrismaClient({ datasourceUrl });
  t.after(async () => {
    await db.$disconnect();
    if (prev === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prev;
    rmSync(dir, { recursive: true, force: true });
  });
  return db;
}

test("旧库保留密码登录，无身份表不接受无版本改密；更换密码立即撤销旧版会话", async t => {
  const db = await isolated(t);
  const user = { id: "staff", password: randomBytes(32).toString("hex") };
  const next = { ...user, password: randomBytes(32).toString("hex") };
  const oldDB = await staffSessionTags(db, user);
  assert.ok(oldDB.accepts(oldDB.current));
  assert.equal(oldDB.accepts(undefined), false);
  await assert.rejects(recordStaffPasswordChange(db, user.id, actor, "password_reset"), /升级/);
  await db.$executeRaw`CREATE TABLE "StaffIdentityBinding" ("userId" TEXT, "revision" INTEGER,
    "activeUserId" TEXT UNIQUE, "activeDigest" TEXT UNIQUE, "event" TEXT, "actorUserId" TEXT, "actorName" TEXT,
    "createdAt" DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY("userId","revision"))`;
  const old = await staffSessionTags(db, user);
  assert.ok(old.accepts(undefined));
  await db.staffIdentityBinding.create({ data: { userId: user.id, revision: 1, event: "account_disabled",
    actorUserId: actor.id, actorName: actor.name } });
  const disabled = await staffSessionTags(db, user);
  const legacy = credentialTag("staff-disabled:" + user.id + ":1");
  assert.ok(disabled.accepts(legacy));
  assert.equal(disabled.accepts(old.current), false);
  const active = await db.staffIdentityBinding.create({data:{
    userId:user.id, revision:2, event:"bound", actorUserId:actor.id, actorName:actor.name,
    activeUserId:user.id, activeDigest:randomBytes(16).toString("hex"),
  }});
  await db.$transaction(tx => recordStaffPasswordChange(tx,user.id,actor,"password_changed"));
  const changed = await staffSessionTags(db,next);
  const staleLogin = await staffSessionTags(db,user);
  for (const previous of [disabled.current, legacy, undefined, staleLogin.current]) assert.equal(changed.accepts(previous), false);
  assert.ok(changed.accepts(changed.current));
  assert.deepEqual(await db.staffIdentityBinding.findUnique({where:{activeUserId:user.id}}),active);
  const row = {id:user.id, role:"trainer", rolesJson:'["trainer"]', isActive:true, teacherProfileId:null, employeeCode:"E"};
  await db.$transaction(tx => reconcileStaffIdentity(tx,row,{...row,isActive:false},actor));
  assert.equal(await db.staffIdentityBinding.findUnique({where:{activeUserId:user.id}}),null);
  assert.equal((await staffSessionTags(db,next)).accepts(changed.current),false);
  assert.equal((await db.staffIdentityBinding.findFirstOrThrow({orderBy:{revision:"desc"}})).revision,4);
});
