// Run after next build: node --import tsx tests/role-account-flow.mjs.
// Disposable, isolated SQLite only. No existing accounts, credential files, demo seed or gateway.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

const mod = await import("../src/lib/security.ts");
const { hashPassword } = mod.default ?? mod;
const dir = mkdtempSync(join(tmpdir(), "kt-account-test-"));
const random = () => randomBytes(20).toString("hex");
const url = "file:" + join(dir, "fixture.db");
const env = { ...process.env, DATABASE_URL: url, SESSION_SECRET: random(), SSO_ENABLED: "false",
  ENABLE_DEMO_ACCOUNTS: "false", NEXT_TELEMETRY_DISABLED: "1", MENSHEN_API_KEY: "", MENSHEN_KEY_FILE: "" };
delete env.STAFF_IDENTITY_MODE;
const db = new PrismaClient({ datasourceUrl: url });
let server;
try {
  execFileSync("node_modules/.bin/prisma", ["db", "push", "--skip-generate"], { env });
  const student = async (id, project, stage) => db.teacherProfile.create({ data: {
    id, name: "同名", candidateCode: "KT-" + id, project, stage,
    gender: "未提供", age: 22, hometown: "本地", university: "学校", schoolTag: "未录入",
    education: "本科", major: "专业", majorCategory: "未录入", graduationYear: 2026, certStatus: "无教资",
    channel: "隔离", phone: "private-" + id, email: id + "@example.invalid",
    hrVerifyNote: "private-review-" + id,
  } });
  const a = await student("a", "甲", "待总监审批");
  const b = await student("b", "乙", "待总监审批");
  const c = await student("c", "乙", "独立阶段");
  const secrets = { admin: random(), analyst: random(), learner: random() };
  for (const [id, role] of [["admin","sys_admin"], ["analyst","director"], ["learner","new_teacher"]]) {
    await db.user.create({ data: { id, name: id, username: id, role, rolesJson: JSON.stringify([role]),
      email: id + "@example.invalid", password: hashPassword(secrets[id]),
      ...(id === "learner" ? { teacherProfileId: c.id } : { employeeCode: "HR-" + id }) } });
  }
  const running = await startFixture(env);
  server = running.child;
  let n = 0;
  async function call(path, cookie, body, status = 200, method = body ? "POST" : "GET") {
    n++;
    const response = await fetch(running.base + "/api/" + path, { method,
      headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
    assert.equal(response.status, status, method + " " + path + " " + response.status);
    return { data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
  }
  async function login(username, password) {
    const result = await call("auth/login", null, { username, password });
    assert.ok(result.cookie);
    return result.cookie;
  }
  const get = async (path, cookie) => (await call(path, cookie)).data;
  const me = async cookie => (await get("auth/me", cookie)).user?.id ?? null;
  const admin = await login("admin", secrets.admin);
  const patch = async body => (await call("users", admin, body, 200, "PATCH")).data;
  const desktop = await login("analyst", secrets.analyst);
  const mobile = await login("analyst", secrets.analyst);
  assert.equal(await me(desktop), "analyst");
  const updated = random();
  await call("auth/password", desktop, { oldPassword: random(), newPassword: updated }, 400);
  assert.equal(await me(mobile), "analyst");
  const current = (await call("auth/password", desktop,
    {oldPassword: secrets.analyst, newPassword: updated})).cookie;
  assert.ok(current);
  assert.equal(await me(current), "analyst");
  assert.equal(await me(desktop), null);
  assert.equal(await me(mobile), null);
  await call("auth/login", null, { username: "analyst", password: secrets.analyst }, 401);
  const second = await login("analyst", updated);
  const reset = random();
  await patch({ id: "analyst", password: reset });
  for (const expired of [current, second]) {
    assert.equal(await me(expired), null);
    await call("analytics", expired, undefined, 403);
  }
  await call("auth/login", null, { username: "analyst", password: updated }, 401);
  const third = await login("analyst", reset);
  assert.equal(await me(third), "analyst");
  await patch({ id: "analyst", isActive: false });
  await patch({ id: "analyst", isActive: true });
  assert.equal(await me(third), null);
  assert.equal(await me(await login("analyst", reset)), "analyst");
  const learner = await login("learner", secrets.learner);
  const personal = random();
  const fresh = (await call("auth/password", learner, { oldPassword: secrets.learner, newPassword: personal })).cookie;
  assert.equal(await me(learner), null);
  assert.equal(await me(fresh), "learner");
  const invitation = await patch({ action:"issue_activation",id:"learner" });
  assert.equal(await me(fresh), null);
  const activated = random();
  await call("auth/activate", null, { username: "learner", code: invitation.code, password: activated });
  assert.equal(await me(await login("learner", activated)), "learner");
  const audit = JSON.stringify([await db.configAuditLog.findMany(), await db.staffIdentityBinding.findMany()]);
  for (const value of [secrets.analyst, updated, reset, invitation.code, personal, activated]) assert.ok(!audit.includes(value));
  console.log("PASS 员工本人改密与管理员重置、停用再启用；新师自行修改与激活；审计不含凭据");

  const roster = async () => (await get("teachers",admin)).teachers.map(t => t.id).sort();
  const queue = async () => (await get("admissions",admin)).directorQueue.map(t => t.id).sort();
  assert.deepEqual(await roster(), []);
  assert.deepEqual(await queue(), []);
  await call("teachers/a", admin, undefined, 403);
  assert.equal((await get("preservice",admin)).teachers.length, 0);
  const accounts = await get("users", admin);
  assert.ok(!accounts.users.some(u => "email" in u || "password" in u));
  assert.equal((await get("users?accountId=learner",admin)).user.email, "learner@example.invalid");
  assert.ok(accounts.teacherOptions.every(t =>
    Object.keys(t).sort().join() === "bound,candidateCode,id,name,project"));
  assert.equal(accounts.teacherOptions.find(t => t.id === c.id).bound, true);
  const camp = await get("onboarding-camp",admin);
  assert.ok(camp.eligibleTeachers.some(t => t.id === c.id));
  assert.ok(!JSON.stringify(camp).includes("private-"));
  await patch({ id: "admin", roles: ["sys_admin", "project_manager"], projects: ["甲"] });
  assert.deepEqual(await roster(), [a.id]);
  assert.deepEqual(await queue(), [a.id]);
  await call("teachers/a", admin);
  await call("teachers/b", admin, undefined, 403);
  await patch({ id: "admin", roles: ["sys_admin"] });
  assert.deepEqual(await roster(), []);
  assert.deepEqual(await queue(), []);
  await call("teachers/a", admin, undefined, 403);
  console.log("PASS 账号匹配、岗前营授权、业务名单与审批、增加/撤销兼岗实时收窄");

  await db.probationReview.create({ data: { teacherId: c.id, status: "已锁定",
    mentorRecommend: "同意", mentorComment: "private-note", supervisorComment: "private-decision",
    mentorScore: 90, weightedTotal: 85, supervisorDecision: "同意转正" } });
  const query = "probation?accountId=learner";
  const info = await get(query, admin);
  assert.equal(info.locked, true);
  assert.equal(info.target.id, c.id);
  assert.ok(!JSON.stringify(info).includes("private-"));
  const reopen = { step: "admin_unlock", accountId: "learner", teacherId: c.id,
    reason: "重新核对", unlockVersion: info.unlockVersion };
  await call("probation", admin, { ...reopen, reason: "" }, 400);
  await db.probationReview.update({ where: { teacherId: c.id }, data: { round: 2 } });
  await call("probation", admin, reopen, 409);
  const result = (await call("probation", admin, { ...reopen, unlockVersion: (await get(query, admin)).unlockVersion })).data;
  assert.equal(result.review.status, "待主管审批");
  assert.deepEqual(Object.keys(result.review).sort(), ["id", "status", "teacherId"]);
  assert.equal((await get(query, admin)).locked, false);
  assert.equal((await db.teacherProfile.findUniqueOrThrow({where:{id:c.id}})).stage, "项目试用期");
  assert.equal(await db.configAuditLog.count({where:{summary:{contains:"解锁转正终审单"}}}),1);
  console.log("PASS 授权单人解锁、过期单拦截、返回最少字段、操作记录；本机请求总计 " + n);
} finally {
  await stopFixture(server);
  await db.$disconnect();
  rmSync(dir, { recursive:true, force:true });
}
