// Run after npm run build. Every write, including seed, targets a disposable SQLite database.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

// The seed guard only accepts this private temporary fixture directory/basename.
const dir = mkdtempSync(join(tmpdir(), "teacher-dashboard-"));
let db;
let server;

try {
  const url = "file:" + join(dir, "fixture.db");
  writeFileSync(url.slice("file:".length), "", { flag: "wx", mode: 0o600 });
  const env = {
    ...process.env,
    DATABASE_URL: url,
    SESSION_SECRET: randomBytes(32).toString("hex"),
    MENSHEN_API_KEY: "",
    MENSHEN_KEY_FILE: "",
    ALLOW_EXTERNAL_AI_SUMMARY: "",
    SSO_ENABLED: "false",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  db = new PrismaClient({ datasourceUrl: url });
  execFileSync("node_modules/.bin/prisma", ["db", "push", "--skip-generate"], { env });
  execFileSync("node_modules/.bin/tsx", ["prisma/seed.ts"], { env });

  const running = await startFixture(env);
  server = running.child;
  const base = running.base;

  async function makeSession(username, password = "123456") {
    const login = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(login.status, 200, "login " + username);
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie, "session cookie " + username);
    return async (path, method = "GET", body, expected = 200) => {
      const response = await fetch(base + "/api/" + path, {
        method,
        headers: {
          cookie,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await response.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
      if (Array.isArray(expected)) {
        assert.ok(
          expected.includes(response.status),
          `${method} ${path} -> ${response.status} ${text.slice(0, 200)}`
        );
      } else {
        assert.equal(
          response.status,
          expected,
          `${method} ${path} -> ${response.status} ${text.slice(0, 200)}`
        );
      }
      return { status: response.status, data, text };
    };
  }

  const lin = await db.teacherProfile.findFirstOrThrow({ where: { name: "林晓晴" } });
  const zhou = await db.teacherProfile.findFirstOrThrow({ where: { name: "周思瑶" } });
  const gao = await db.teacherProfile.findFirstOrThrow({ where: { name: "高景坤" } });
  const guo = await db.teacherProfile.findFirstOrThrow({ where: { name: "郭嘉宁" } });
  const activeCamp = await db.onboardingCamp.findFirstOrThrow({ where: { status: "进行中" } });

  // 1. 普通新师请求单人及汇总分析均无权限
  const learner = await makeSession("linxiaoqing");
  await learner(
    "analytics/ai-insight",
    "POST",
    { scope: "teacher", teacherId: lin.id },
    403
  );
  await learner(
    "analytics/ai-insight",
    "POST",
    { scope: "analytics", project: "全部", question: "目前整体情况如何？" },
    403
  );
  console.log("PASS 1 普通新师请求单人及汇总分析均被拒绝");

  // 2. 管理岗兼新师请求本人分析仍应拒绝
  await db.user.update({
    where: { username: "peiweisen" },
    data: {
      role: "director",
      rolesJson: JSON.stringify(["director", "new_teacher"]),
      teacherProfileId: zhou.id,
    },
  });
  const dual = await makeSession("peiweisen");
  await dual(
    "analytics/ai-insight",
    "POST",
    { scope: "teacher", teacherId: zhou.id },
    403
  );
  console.log("PASS 2 管理岗兼新师请求本人分析被拒绝");

  // 3. 导师请求非本人带教新师分析应拒绝
  const mentor = await makeSession("liujiayi");
  await mentor(
    "analytics/ai-insight",
    "POST",
    { scope: "teacher", teacherId: zhou.id },
    403
  );
  console.log("PASS 3 导师请求非本人带教新师分析被拒绝");

  // 4. 目标项目主管不能分析当前仍在其他项目的待转岗候选人
  await db.teacherProfile.update({
    where: { id: guo.id },
    data: { pendingTransferProject: "双语故事" },
  });
  const supervisor = await makeSession("lisiqi");
  await supervisor(
    "analytics/ai-insight",
    "POST",
    { scope: "teacher", teacherId: guo.id },
    403
  );
  console.log("PASS 4 待转入目标项目主管分析其他项目候选人被拒绝");

  // 5. 无 view_sensitive_gpi 权限的账号仍可做汇总分析，且响应不含 GPI 字段
  const config = await db.systemConfig.findUniqueOrThrow({ where: { id: "default" } });
  let rolePermissions = {};
  try {
    rolePermissions = JSON.parse(config.rolePermissionsJson || "{}");
  } catch {
    rolePermissions = {};
  }
  rolePermissions.project_supervisor = [
    "manage_practice",
    "view_analytics",
    "export_reports",
    "judge_final_exam",
    "manage_metrics",
    "approve_probation",
  ];
  await db.systemConfig.update({
    where: { id: "default" },
    data: { rolePermissionsJson: JSON.stringify(rolePermissions) },
  });
  const scoped = await makeSession("lisiqi");
  const me = await scoped("auth/me");
  assert.ok(me.data.user.permissions.includes("view_analytics"));
  assert.ok(!me.data.user.permissions.includes("view_sensitive_gpi"));
  const analyticsInsight = await scoped(
    "analytics/ai-insight",
    "POST",
    {
      scope: "analytics",
      project: "全部",
      statusFilter: "全部",
      question: "当前新师带教与授课进展如何？",
    },
    200
  );
  assert.equal(analyticsInsight.data.mode, "factual");
  assert.ok(
    !/gpi/i.test(analyticsInsight.text),
    "汇总分析响应不应包含 GPI 敏感评估字段"
  );
  console.log("PASS 5 无敏感测评权限账号汇总分析正常且不泄露 GPI 字段");

  // 6. 项目主管请求超出管辖项目的分析应拒绝，不能回退全量
  await supervisor(
    "analytics/ai-insight",
    "POST",
    { scope: "analytics", project: "宝贝素养", question: "目前整体情况如何？" },
    403
  );
  console.log("PASS 6 项目主管请求超出管辖项目分析被拒绝");

  // 7. 兼岗账号读取导师列表：剔除本人、单次评分与内部提醒
  const ownAlert = await db.mentorshipLog.create({
    data: {
      teacherId: zhou.id,
      logType: "磨课记录",
      courseLevel: "体验课",
      score: 88,
      strengths: "合成内部提醒",
      improvements: "仅用于权限测试",
      authorName: "陈美珊",
      authorRole: "导师",
      isAlert: true,
      alertStatus: "待处理",
      autoAlertReason: "合成提醒",
      logDate: "2026-10-01",
    },
  });
  const mentorsPayload = (await dual("mentors")).data;
  const forbiddenMenteeKeys = [
    "latestScore",
    "score",
    "isAlert",
    "alertStatus",
    "autoAlertReason",
    "alertActionNote",
    "assistType",
    "mentorReply",
    "reminders",
  ];
  let ownSeenInMentees = false;
  for (const row of mentorsPayload.mentors || []) {
    for (const item of [...(row.activeMentees || []), ...(row.overdueMentees || [])]) {
      if (item.id === zhou.id) ownSeenInMentees = true;
      for (const key of forbiddenMenteeKeys) {
        assert.ok(!Object.hasOwn(item, key), `导师在带对象不应包含 ${key}`);
      }
    }
  }
  assert.equal(ownSeenInMentees, false, "兼岗账号不应在在带/超期名单看到本人");
  const chenMeishan = (mentorsPayload.mentors || []).find((m) => m.name === "陈美珊");
  assert.ok(chenMeishan, "应可读取陈美珊导师条目");
  assert.ok(!chenMeishan.activeMentees.some((item) => item.id === zhou.id));
  assert.ok(!chenMeishan.overdueMentees.some((item) => item.id === zhou.id));
  assert.ok(
    !(mentorsPayload.pendingAlerts || []).some(
      (alert) => alert.id === ownAlert.id || alert.teacher?.id === zhou.id
    ),
    "内部协同提醒不应包含兼岗本人的记录"
  );
  for (const alert of mentorsPayload.pendingAlerts || []) {
    assert.ok(!Object.hasOwn(alert, "score"), "待处理提醒不应包含单次评分 score");
  }
  console.log("PASS 7 兼岗账号读取导师列表不含本人、单次评分与内部提醒");

  // 8. 本人读取档案列表不返回岗前 / 赛课原始明细与阶段摘要
  const ownTeachers = (await learner("teachers")).data.teachers;
  assert.ok(ownTeachers.some((item) => item.id === lin.id));
  for (const item of ownTeachers) {
    assert.ok(!Object.hasOwn(item, "onboardingEnrollments"));
    assert.ok(!Object.hasOwn(item, "contestScores"));
    assert.ok(!Object.hasOwn(item, "stageSummary"));
  }
  console.log("PASS 8 本人档案列表不返回岗前明细、赛课原始分与阶段摘要");

  // 9. 盲评锁定期间不泄露其他评委的终试结论
  const lizhuang = await db.user.findUniqueOrThrow({ where: { username: "lizhuang" } });
  await db.finalExamRecord.create({
    data: {
      teacherId: gao.id,
      cohortId: gao.cohortId,
      round: 1,
      drawGroup: "双语故事",
      drawOrder: 1,
      judgeId: lizhuang.id,
      judgeName: "李壮",
      examRole: "主班",
      teachingContent: "优秀",
      teachingForm: "合格",
      teachingState: "合格",
      rulePassed: true,
      grade: "A",
      result: "通过",
      strengths: "合成评委意见",
      improvements: "合成改进建议",
    },
  });
  const teamLead = await makeSession("mayuwei");
  const blindList = (
    await teamLead("teachers?cohortId=" + encodeURIComponent(gao.cohortId))
  ).data.teachers;
  const blindRow = blindList.find((item) => item.id === gao.id);
  assert.ok(blindRow, "应读取到高景坤档案");
  assert.equal(blindRow.blindReviewLocked, true);
  assert.equal(blindRow.stageSummary?.preservice?.finalDecision ?? null, null);
  assert.ok(
    !(blindRow.finalExams || []).some((exam) => exam.result === "通过"),
    "盲评期间不得展示其他评委结论"
  );
  console.log("PASS 9 盲评锁定期间阶段摘要不泄露其他评委结论");

  // 10. 未配置外部密钥时仍返回本地事实汇总模式
  const trainingLead = await makeSession("yundan");
  const factual = await trainingLead(
    "analytics/ai-insight",
    "POST",
    {
      scope: "analytics",
      project: "双语故事",
      statusFilter: "全部",
      question: "当前新师带教与授课进展如何？",
    },
    200
  );
  assert.equal(factual.data.mode, "factual");
  const activeOnly = await trainingLead(
    "analytics/ai-insight",
    "POST",
    {
      scope: "analytics",
      project: "双语故事",
      statusFilter: "在职新师",
      question: "当前新师带教与授课进展如何？",
    },
    200
  );
  assert.equal(activeOnly.data.metrics?.validChurnRecords, 0);
  console.log("PASS 10 无外部密钥时返回本地事实汇总模式");

  // 11. 已取消预排的岗前报名不计入阶段摘要签到天数
  const beforeTeachers = (
    await trainingLead("teachers?cohortId=" + encodeURIComponent(lin.cohortId))
  ).data.teachers;
  const beforeLin = beforeTeachers.find((item) => item.id === lin.id);
  assert.ok(beforeLin, "应读取到林晓晴档案");
  const baseDays = beforeLin.stageSummary?.onboarding?.attendedDays ?? null;
  assert.equal(baseDays, 4);
  await db.onboardingEnrollment.create({
    data: {
      uniqueKey: `cancelled-flow-${activeCamp.id}-${lin.id}`,
      campId: activeCamp.id,
      teacherId: lin.id,
      teamName: "笃行一队",
      attendanceJson: JSON.stringify({
        day1: "已签到",
        day2: "已签到",
        day3: "已签到",
      }),
      status: "已取消预排",
    },
  });
  const afterTeachers = (
    await trainingLead("teachers?cohortId=" + encodeURIComponent(lin.cohortId))
  ).data.teachers;
  const afterLin = afterTeachers.find((item) => item.id === lin.id);
  assert.equal(afterLin.stageSummary?.onboarding?.attendedDays, baseDays);
  assert.notEqual(afterLin.stageSummary?.onboarding?.attendedDays, baseDays + 3);
  console.log("PASS 11 已取消预排的岗前报名不计入签到天数");

  // 12. 导师列表保留完整带教记录次数与非自打卡统计口径，并保留已入职布尔值
  const liu = await db.teacherProfile.findFirstOrThrow({ where: { name: "刘文静" } });
  await db.teacherProfile.update({
    where: { id: liu.id },
    data: {
      stage: "项目试用期",
      mentorId: null,
      mentorName: "",
      onboardDate: "2026-12-01",
      finalDecisionStatus: "通过",
      admissionGate: "approved",
    },
  });
  await db.mentorshipLog.createMany({
    data: [
      {
        teacherId: zhou.id,
        logType: "带教观察",
        courseLevel: "体验课",
        strengths: "合成观察一",
        improvements: "合成建议一",
        authorName: "陈美珊",
        authorRole: "导师",
        logDate: "2026-12-01",
      },
      {
        teacherId: zhou.id,
        logType: "磨课记录",
        courseLevel: "体验课",
        strengths: "合成观察二",
        improvements: "合成建议二",
        authorName: "陈美珊",
        authorRole: "导师",
        logDate: "2026-12-02",
      },
    ],
  });
  const expectedLogCount = await db.mentorshipLog.count({
    where: { teacherId: zhou.id, logType: { not: "新师自打卡" } },
  });
  assert.ok(expectedLogCount >= 2);
  const mentorsStats = (await teamLead("mentors")).data;
  const meishanRow = (mentorsStats.mentors || []).find((m) => m.name === "陈美珊");
  const zhouRow = meishanRow?.activeMentees.find((item) => item.id === zhou.id);
  assert.ok(zhouRow, "陈美珊在带名单应包含周思瑶");
  assert.equal(zhouRow.mentorshipLogCount, expectedLogCount);
  assert.ok(zhouRow.mentorshipLogCount >= 2);
  assert.ok(Array.isArray(mentorsStats.unassignedTeachers));
  assert.ok(mentorsStats.unassignedTeachers.length > 0);
  assert.ok(
    mentorsStats.unassignedTeachers.every(
      (item) => "started" in item && typeof item.started === "boolean"
    ),
    "待分配新师应保留 started 布尔值"
  );
  const liuUnassigned = mentorsStats.unassignedTeachers.find((item) => item.id === liu.id);
  assert.ok(liuUnassigned);
  assert.equal(liuUnassigned.started, true);
  console.log("PASS 12 导师列表带教次数统计完整且保留待分配已入职布尔值");
} finally {
  await stopFixture(server);
  if (db) await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
}
