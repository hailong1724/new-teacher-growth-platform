// Run in a clean SQLite build with: node tests/admissions-review-flow.mjs
// New private database, local test accounts and a loopback Next instance. No seed or external integration.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

assert.match(readFileSync("prisma/schema.prisma", "utf8"), /provider\s*=\s*"sqlite"/);
assert.ok(!readdirSync(".").some(f => /^\.env($|\.(production|local))/.test(f)), "Use a clean build directory without environment files");
const dir = mkdtempSync(join(tmpdir(), "kt-admissions-"));
const env = {
  HOME: dir, TMPDIR: dir, PATH: [dirname(process.execPath), "/usr/bin", "/bin", "/usr/sbin"].join(":"),
  DATABASE_URL: "file:" + join(dir, "test.db"), SESSION_SECRET: randomBytes(32).toString("hex"),
  NEXT_TELEMETRY_DISABLED: "1", SSO_ENABLED: "false", ENABLE_DEMO_ACCOUNTS: "false",
  MENSHEN_API_KEY: "", MENSHEN_KEY_FILE: "", STORAGE_PROVIDER: "local",
};
const db = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
let child;
try {
  execFileSync("node_modules/.bin/prisma", ["db", "push", "--skip-generate"], { env });
  const server = await startFixture(env);
  child = server.child;
  const cohort = await db.cohort.create({ data: { name: "合成录用", startDate: "2026-01-01", endDate: "2026-01-15" } });
  const cohortId = cohort.id;
  const project = "宝贝素养";
  const credential = randomBytes(16).toString("hex"), salt = randomBytes(16).toString("hex");
  const password = ["scrypt", salt, scryptSync(credential, salt, 64).toString("hex")].join("$");
  const actor = async (username, roles, teacherProfileId) => {
    await db.user.create({ data: {
      username, name: "合成" + username, password, role: roles[0], rolesJson: JSON.stringify(roles), teacherProfileId,
    } });
    const auth = await fetch(server.base + "/api/auth/login", { method: "POST", body: JSON.stringify({ username, password: credential }) });
    assert.equal(auth.status, 200);
    const cookie = auth.headers.get("set-cookie").split(";")[0];
    return async (body, status = 200) => {
      const res = await fetch(server.base + "/api/admissions", {
        headers: { cookie, "Content-Type": "application/json" }, method: body ? "POST" : "GET", body: JSON.stringify(body),
      });
      const data = await res.json();
      assert.equal(res.status, status, username + " " + res.status + " " + (data.error || ""));
      return data;
    };
  };
  const hr = await actor("HR", ["hr_lead"]);
  const specialist = await actor("staff", ["hr_specialist"]);
  const director = await actor("director", ["director"]);
  const principal = await actor("principal", ["principal"]);
  const candidate = async (id, gate = "hr", round = 1, scored = true) => {
    const stage = { hr: "待人力核验", director: "待总监审批", principal: "待校长终审" }[gate];
    await db.teacherProfile.create({ data: {
      id, candidateCode: id, name: "合成候选人" + id, gender: "女", age: 22, hometown: "", university: "合成学校",
      education: "本科", schoolTag: "", major: "", majorCategory: "", graduationYear: 2026, certStatus: "已持证",
      channel: "校招", stage, admissionGate: gate, finalDecisionStatus: "通过", project, cohortId, trainingRound: round,
      enrollments: { create: {
        uniqueKey: [id, cohortId, round].join("_"), cohortId, round, status: "完成", totalPoints: 60, trainerStageEval: "内部观察",
      } },
    } });
    if (scored) await db.finalExamRecord.create({ data: {
      teacherId: id, round, judgeName: "合成评委", teachingContent: "优秀", teachingForm: "合格", teachingState: "合格",
      grade: "合格", result: "通过", strengths: "示范清晰", improvements: "多提问题",
    } });
    return id;
  };
  const profile = id => db.teacherProfile.findUniqueOrThrow({ where: { id } });
  const pass = (teacherId, gate = "hr") => ({ teacherId, gate, decision: "通过", comment: "核对" });
  const card = async id => (await hr()).hrQueue.find(t => t.id === id);
  const context = t => ({ cohortId: t.cohortId, trainingRound: t.trainingRound, observedAt: t.updatedAt, hrReviewId: t.hrReviewId });
  const check = (out, count, statuses) => {
    assert.equal(out.processed, count);
    assert.deepEqual(out.results.map(r => r.status), statuses);
  };
  const a = await candidate("A"), b = await candidate("B"), c = await candidate("C");
  const prior = context(await card(b));
  const request = { ...pass(b), decision: "退回补资料", comment: "补充材料" };
  await specialist(request);
  const opened = await card(b);
  assert.equal(opened.pendingSupplement, "补充材料");
  await hr({ ...pass(b), ...prior }, 409);
  await hr(pass(b), 409);
  await hr({ ...pass(b), ...context(opened) }, 400);
  await hr({ ...pass(b), ...context(opened), supplementResolution: "已补齐", comment: "  " }, 400);
  await specialist({ ...pass(b), ...context(opened), supplementResolution: "已补齐" }, 403);
  await hr({ ...pass(b), decision: "不通过" }, 400);
  await hr({ ...pass(b), decision: "二培" }, 400);
  await specialist({ ...request, decision: "核验备注", comment: "还在核对", ...context(opened) });
  const noted = await card(b);
  assert.ok(noted.hrReviewId && noted.hrReviewId !== opened.hrReviewId);
  assert.equal(noted.pendingSupplement, "补充材料");
  await hr({ ...pass(b), hrReviewId: opened.hrReviewId, supplementResolution: "已补齐" }, 409);
  const batch = { gate: "hr", decision: "通过", teacherIds: [a, b, c], comment: "批量核验", contexts: { [b]: context(noted) } };
  const partial = await hr(batch, 409);
  check(partial, 1, ["success", "skipped", "unattempted"]);
  assert.match(partial.results[1].reason, /待补/);
  assert.equal((await profile(b)).hrVerifyNote, "还在核对");
  assert.equal((await profile(c)).stage, "待人力核验");
  check(await hr({ ...batch, teacherIds: [b], supplementResolution: "已补齐" }, 409), 0, ["skipped"]);
  check(await hr({ ...batch, teacherIds: [c] }), 1, ["success"]);
  const resolve = { ...pass(b), ...context(noted), supplementResolution: "仍有疑问", comment: "校区归属待核实" };
  await hr(resolve);
  await hr(resolve, 409);
  assert.equal((await profile(b)).stage, "待校长终审");
  const pending = (await principal()).principalQueue.find(t => t.id === b);
  assert.match(pending.hrVerifyNote, /仍有疑问.*校区归属/);
  assert.deepEqual(pending.admissionApprovals.map(r => r.decision), ["退回补资料", "核验备注", "通过"]);
  assert.equal(pending.hrDispute, "校区归属待核实");
  const snapshot = async () => ({
    profile: await profile(b),
    approvals: await db.admissionApproval.findMany({ where: { teacherId: b }, orderBy: { id: "asc" } }),
    careerCount: await db.careerEvent.count({ where: { teacherId: b } }),
    notifications: await db.notification.count(),
  });
  const before = await snapshot();
  const blocked = await principal({
    gate: "principal", decision: "通过", teacherIds: [b, c],
    contexts: { [b]: context(pending) }, comment: "绕过逐人复核",
  }, 409);
  check(blocked, 0, ["skipped", "unattempted"]);
  assert.match(blocked.results[0].reason, /须?请单独/);
  check(await principal({ gate: "principal", decision: "通过", teacherIds: [b] }, 409), 0, ["skipped"]);
  await principal(pass(b, "principal"), 409);
  await principal({ ...pass(b, "principal"), ...context(pending), comment: "" }, 400);
  assert.deepEqual(await snapshot(), before, "旧页、批量或空理由不得写档案、审批、履历或通知");
  await principal({ ...pass(b, "principal"), ...context(pending), comment: "校长复核资料后同意录用" });
  assert.equal((await profile(b)).stage, "待入职");
  assert.equal(await db.admissionApproval.count({ where: { teacherId: b, gate: "principal", decision: "通过",
    comment: "校长复核资料后同意录用" } }), 1);
  assert.equal(await db.admissionApproval.count({ where: { teacherId: b, gate: "hr" } }), 3);
  console.log("PASS 校长批量/空理由/旧页不能覆盖疑问，不落库不通知；校长逐人说明后仍可独立决定");
  const d = await candidate("D");
  await specialist({ ...request, teacherId: d });
  await hr({ ...pass(d), ...context(await card(d)), supplementResolution: "已补齐", comment: "已核实原件" });
  assert.match((await profile(d)).hrVerifyNote, /已补齐.*已核实原件/);
  const e = await candidate("E", "hr", 2);
  await db.admissionApproval.create({ data: {
    teacherId: e, gate: "hr", decision: "退回补资料", comment: "首轮旧资料", round: 1, actorName: "测试", actorId: "test", actorRole: "人力",
  } });
  assert.equal((await card(e)).pendingSupplement, null);
  check(await hr({ ...batch, teacherIds: [e] }), 1, ["success"]);
  console.log("PASS 有评分的补件、后续备注、旧窗口、单人明确处理、批量不能覆盖、主管/专员权限、校长裁定、旧轮隔离");

  for (const [gate, submit] of [["director", director], ["principal", principal]]) {
    const ids = await Promise.all(["A", "B", "C"].map(id => candidate(gate + id, gate)));
    const cards = (await submit())[gate + "Queue"];
    const contexts = Object.fromEntries(cards.map(t => [t.id, context(t)]));
    await submit(pass(ids[1], gate));
    const args = { gate, decision: "通过", teacherIds: ids, contexts };
    const results = await submit(args, 409);
    check(results, 1, ["success", "skipped", "unattempted"]);
    assert.deepEqual(results.results.map(t => t.teacherId), ids);
    check(await submit({ ...args, teacherIds: [ids[2], ids[2]] }), 1, ["success", "skipped"]);
    for (const teacherId of ids) {
      assert.equal(await db.admissionApproval.count({ where: { gate, teacherId, decision: "通过" } }), 1);
    }
  }
  const blank = await candidate("blank", "hr", 1, false);
  check(await hr({ ...batch, teacherIds: [blank, a] }, 400), 0, ["failed", "unattempted"]);
  console.log("PASS 总监/校长并发旧页逐人回执、续办不重复、缺评拦截");
  for (const roles of [["new_teacher"], ["hr_lead", "new_teacher"]]) {
    const id = await candidate("own" + roles.length);
    await specialist({ ...request, teacherId: id });
    const own = await actor("owner" + roles.length, roles, id);
    const list = await own();
    const mine = list.history.find(t => t.id === id);
    assert.equal(mine.stage, "待人力核验");
    assert.equal(mine.enrollments[0].totalPoints, 60);
    assert.deepEqual(mine.finalExams, []);
    assert.deepEqual(mine.admissionApprovals, []);
    assert.equal(mine.hrVerifyNote, "");
    assert.equal(mine.pendingSupplement, null);
    assert.equal(mine.hrDispute, null);
    assert.equal(mine.enrollments[0].trainerStageEval, "");
    assert.equal(list.hrQueue.some(t => t.id === id), false);
    await own(pass(id), 403);
    if (roles.length > 1) assert.ok(list.hrQueue.some(t => t.id === blank));
  }
  console.log("PASS 新师及混合角色可见本人阶段、积分，不可审批本人或查看内部意见");
} finally {
  await stopFixture(child);
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
}
