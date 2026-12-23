// Run after npm run build. Every write, including seed, targets a disposable SQLite database.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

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

  function businessToday() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
  }
  function shiftDay(offset) {
    const [y, m, d] = businessToday().split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  }

  async function makeSession(username, password = "123456") {
    const login = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(login.status, 200, "login " + username);
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie, "session cookie " + username);
    const call = async (path, method = "GET", body, expected = 200, headers = {}) => {
      const response = await fetch(base + "/api/" + path, {
        method,
        headers: {
          cookie,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...headers,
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
          `${method} ${path} -> ${response.status} ${text.slice(0, 240)}`
        );
      } else {
        assert.equal(
          response.status,
          expected,
          `${method} ${path} -> ${response.status} ${text.slice(0, 240)}`
        );
      }
      return { status: response.status, data, text };
    };
    call.cookie = cookie;
    return call;
  }

  const lin = await db.teacherProfile.findFirstOrThrow({ where: { name: "林晓晴" } });
  const zhou = await db.teacherProfile.findFirstOrThrow({ where: { name: "周思瑶" } });
  const yi = await db.teacherProfile.findFirstOrThrow({ where: { name: "伊若尘" } });

  // ------------------------------------------------------------------
  // 1. 5 维磨课评分、自动合计、校验、预警与防重
  // ------------------------------------------------------------------
  const liuAccount = await db.user.findUniqueOrThrow({ where: { username: "liujiayi" } });
  assert.ok(liuAccount.mentorProfileId, "刘嘉翼应绑定导师档案");
  assert.equal(lin.mentorId, liuAccount.mentorProfileId, "林晓晴应由刘嘉翼带教");
  const mentor = await makeSession("liujiayi");

  const rubric86 = {
    teachingGoal: 18,
    contentDesign: 17,
    materialsBoard: 17,
    languageAccuracy: 18,
    interactionMgmt: 16,
  };
  const baseRubricBody = {
    teacherId: lin.id,
    logType: "磨课记录",
    courseLevel: "体验课",
    logDate: shiftDay(-4),
    unitTopic: "Unit 2 我的一天",
    studyReflection: "合成复盘笔记：课堂指令更清晰",
    rubricScores: rubric86,
    strengths: "情景导入自然",
    improvements: "指令再简洁一点",
  };
  const rubricSaved = await mentor("mentorship", "POST", baseRubricBody, 201);
  assert.equal(rubricSaved.data.log.score, 86);
  assert.deepEqual(JSON.parse(rubricSaved.data.log.rubricScoresJson), rubric86);
  assert.equal(rubricSaved.data.log.unitTopic, "Unit 2 我的一天");

  const rubric90 = {
    teachingGoal: 19,
    contentDesign: 18,
    materialsBoard: 17,
    languageAccuracy: 18,
    interactionMgmt: 18,
  };
  const rubricEdited = await mentor(
    "mentorship",
    "PATCH",
    {
      action: "edit_log",
      id: rubricSaved.data.log.id,
      score: 90,
      rubricScores: rubric90,
    },
    200
  );
  assert.equal(rubricEdited.data.log.score, 90);
  assert.deepEqual(JSON.parse(rubricEdited.data.log.rubricScoresJson), rubric90);

  const missingItem = { ...rubric86 };
  delete missingItem.interactionMgmt;
  await mentor("mentorship", "POST", { ...baseRubricBody, rubricScores: missingItem }, 400);
  await mentor(
    "mentorship",
    "POST",
    { ...baseRubricBody, rubricScores: { ...rubric86, teachingGoal: 21 } },
    400
  );
  await mentor("mentorship", "POST", { ...baseRubricBody, score: 85 }, 400);
  await mentor(
    "mentorship",
    "POST",
    {
      teacherId: lin.id,
      logType: "磨课记录",
      courseLevel: "体验课",
      logDate: shiftDay(-4),
      rubricScoresJson: JSON.stringify(rubric86),
      improvements: "直接传保存内容",
    },
    400
  );

  const chenAccount = await db.user.findUniqueOrThrow({ where: { username: "chenmeishan" } });
  assert.ok(chenAccount.mentorProfileId, "陈美珊应绑定导师档案");
  assert.equal(zhou.mentorId, chenAccount.mentorProfileId, "周思瑶应由陈美珊带教");
  const chen = await makeSession("chenmeishan");
  const rubricWithTotal = (total) => {
    const split = [15, 15, 15, 15, 15];
    let diff = total - 75;
    for (let i = 0; i < split.length && diff !== 0; i++) {
      const delta = diff > 0 ? Math.min(20 - split[i], diff) : Math.max(0 - split[i], diff);
      split[i] += delta;
      diff -= delta;
    }
    return {
      teachingGoal: split[0],
      contentDesign: split[1],
      materialsBoard: split[2],
      languageAccuracy: split[3],
      interactionMgmt: split[4],
    };
  };
  const log75 = await chen(
    "mentorship",
    "POST",
    {
      teacherId: zhou.id,
      logType: "磨课记录",
      courseLevel: "体验课",
      logDate: shiftDay(-3),
      unitTopic: "Unit 3 我的家庭",
      studyReflection: "兼岗本人可见复盘",
      rubricScores: rubricWithTotal(75),
      improvements: "合成 75 分记录",
    },
    201
  );
  assert.equal(log75.data.log.score, 75);
  assert.equal(log75.data.log.isAlert, false, "75 分不应触发低于 75 分提醒");

  const log74 = await chen(
    "mentorship",
    "POST",
    {
      teacherId: zhou.id,
      logType: "磨课记录",
      courseLevel: "体验课",
      logDate: shiftDay(-2),
      rubricScores: rubricWithTotal(74),
      improvements: "合成 74 分记录",
    },
    201
  );
  assert.equal(log74.data.log.score, 74);
  assert.equal(log74.data.log.isAlert, true);
  assert.match(log74.data.log.autoAlertReason, /低于75分/);
  assert.doesNotMatch(log74.data.log.autoAlertReason, /骤降/);

  const log64 = await chen(
    "mentorship",
    "POST",
    {
      teacherId: zhou.id,
      logType: "磨课记录",
      courseLevel: "体验课",
      logDate: shiftDay(-1),
      rubricScores: rubricWithTotal(64),
      improvements: "合成 64 分记录",
    },
    201
  );
  assert.equal(log64.data.log.score, 64);
  assert.equal(log64.data.log.isAlert, true);
  assert.match(log64.data.log.autoAlertReason, /低于75分/);
  assert.match(log64.data.log.autoAlertReason, /骤降≥10分/);

  const attemptPayload = {
    teacherId: lin.id,
    logType: "磨课记录",
    courseLevel: "体验课",
    logDate: businessToday(),
    rubricScores: rubricWithTotal(88),
    improvements: "合成快录防重-" + randomUUID(),
  };
  const attemptRaw = JSON.stringify(attemptPayload);
  const attempt = randomUUID() + "." + createHash("sha256").update(attemptRaw).digest("hex");
  const postAttempt = () =>
    fetch(base + "/api/mentorship", {
      method: "POST",
      headers: {
        cookie: mentor.cookie,
        "Content-Type": "application/json",
        "X-Mentorship-Attempt": attempt,
      },
      body: attemptRaw,
    });
  const firstAttempt = await postAttempt();
  const firstAttemptData = await firstAttempt.json();
  const replayAttempt = await postAttempt();
  const replayAttemptData = await replayAttempt.json();
  assert.deepEqual([firstAttempt.status, replayAttempt.status].sort(), [200, 201]);
  assert.equal(firstAttemptData.log.id, replayAttemptData.log.id);
  assert.equal(firstAttemptData.log.score, 88);
  assert.equal(
    await db.mentorshipLog.count({
      where: { teacherId: lin.id, improvements: attemptPayload.improvements },
    }),
    1
  );
  console.log("PASS 1 5 维磨课评分、总分自动合计、400 校验、分数预警与 Attempt 防重");

  // ------------------------------------------------------------------
  // 2. 新师本人与兼岗本人读取档案不返回 rubricScoresJson，保留公开字段
  // ------------------------------------------------------------------
  const learner = await makeSession("linxiaoqing");
  const ownDetail = await learner("teachers/" + lin.id);
  assert.equal(ownDetail.data.teacher.id, lin.id);
  const ownLog = ownDetail.data.teacher.mentorshipLogs.find(
    (log) => log.id === rubricSaved.data.log.id
  );
  assert.ok(ownLog, "本人详情应返回自己的磨课记录");
  assert.ok(!Object.hasOwn(ownLog, "rubricScoresJson"), "本人详情不返回 rubricScoresJson");
  assert.equal(ownLog.unitTopic, "Unit 2 我的一天");
  assert.equal(ownLog.studyReflection, "合成复盘笔记：课堂指令更清晰");
  const ownList = await learner("teachers");
  const ownListRow = ownList.data.teachers.find((item) => item.id === lin.id);
  const ownListLog = ownListRow?.mentorshipLogs?.find(
    (log) => log.id === rubricSaved.data.log.id
  );
  assert.ok(ownListLog, "本人列表应返回自己的磨课记录");
  assert.ok(!Object.hasOwn(ownListLog, "rubricScoresJson"), "本人列表不返回 rubricScoresJson");
  assert.equal(ownListLog.unitTopic, "Unit 2 我的一天");
  assert.equal(ownListLog.studyReflection, "合成复盘笔记：课堂指令更清晰");

  await db.user.update({
    where: { username: "peiweisen" },
    data: {
      role: "director",
      rolesJson: JSON.stringify(["director", "new_teacher"]),
      teacherProfileId: zhou.id,
    },
  });
  const dual = await makeSession("peiweisen");
  const dualDetail = await dual("teachers/" + zhou.id);
  const dualLog = dualDetail.data.teacher.mentorshipLogs.find(
    (log) => log.id === log75.data.log.id
  );
  assert.ok(dualLog, "兼岗本人详情应返回自己的带教记录");
  assert.ok(!Object.hasOwn(dualLog, "rubricScoresJson"), "兼岗本人详情不返回 rubricScoresJson");
  assert.equal(dualLog.unitTopic, "Unit 3 我的家庭");
  assert.equal(dualLog.studyReflection, "兼岗本人可见复盘");
  const dualList = await dual("teachers");
  const dualListRow = dualList.data.teachers.find((item) => item.id === zhou.id);
  const dualListLog = dualListRow?.mentorshipLogs?.find(
    (log) => log.id === log75.data.log.id
  );
  assert.ok(dualListLog, "兼岗本人列表应返回自己的带教记录");
  assert.ok(!Object.hasOwn(dualListLog, "rubricScoresJson"), "兼岗本人列表不返回 rubricScoresJson");
  assert.equal(dualListLog.unitTopic, "Unit 3 我的家庭");
  assert.equal(dualListLog.studyReflection, "兼岗本人可见复盘");
  console.log("PASS 2 新师本人与兼岗本人读取列表和详情均不返回 rubricScoresJson 且保留公开字段");

  // ------------------------------------------------------------------
  // 3. 年度项目目标权限隔离、乐观锁、保存与审计
  // ------------------------------------------------------------------
  const fiscalYear = Number(businessToday().slice(0, 4));
  const admin = await makeSession("admin");
  await admin("dashboard/targets", "GET", undefined, 403);
  await admin(
    "dashboard/targets",
    "PUT",
    {
      project: "双语故事",
      fiscalYear,
      hiringTargetCount: 40,
      currentStagePlanPct: 50,
    },
    403
  );

  const supervisor = await makeSession("lisiqi");
  const scopedTargets = await supervisor("dashboard/targets");
  assert.equal(scopedTargets.data.fiscalYear, fiscalYear);
  assert.deepEqual(scopedTargets.data.allowedProjects, ["双语故事"]);
  assert.ok(scopedTargets.data.targets.length > 0);
  assert.ok(scopedTargets.data.targets.every((target) => target.project === "双语故事"));
  assert.equal(scopedTargets.data.canEditTargets, false);
  await supervisor("dashboard/targets?project=" + encodeURIComponent("宝贝素养"), "GET", undefined, 403);
  await supervisor(
    "dashboard/targets",
    "PUT",
    {
      project: "宝贝素养",
      fiscalYear,
      hiringTargetCount: 10,
      currentStagePlanPct: 50,
    },
    403
  );

  const director = await makeSession("peiweisen");
  const allTargets = await director("dashboard/targets");
  assert.equal(allTargets.data.canEditTargets, true);
  assert.deepEqual(
    [...allTargets.data.allowedProjects].sort(),
    ["人文素养", "双语故事", "宝贝素养", "科学素养"].sort()
  );
  const bilingualBefore = allTargets.data.targets.find((target) => target.project === "双语故事");
  assert.ok(bilingualBefore, "应读取到双语故事年度目标");

  const saveBody = {
    project: "双语故事",
    fiscalYear,
    hiringTargetCount: 45,
    currentStagePlanPct: 55,
    targetOnboardRate: 72,
    targetRetention90: 78,
    targetChurnRate: 18,
    yoyOnboardCount: 38,
    yoyRetention90: 74,
    yoyRenewalRate: 71,
    prevMonthRetention90: 76,
    prevPeriodLabel: "2026-11",
    updatedBy: "客户端伪造姓名",
  };
  await director(
    "dashboard/targets",
    "PUT",
    { ...saveBody, expectedUpdatedAt: "2000-01-01T00:00:00.000Z" },
    409
  );
  const savedTargetResponse = await director("dashboard/targets", "PUT", {
    ...saveBody,
    expectedUpdatedAt: bilingualBefore.updatedAt,
  });
  assert.equal(savedTargetResponse.data.success, true);
  assert.equal(savedTargetResponse.data.target.hiringTargetCount, 45);
  assert.equal(savedTargetResponse.data.target.updatedBy, "裴维森");
  const savedTarget = await db.projectAnnualTarget.findUniqueOrThrow({
    where: { project_fiscalYear: { project: "双语故事", fiscalYear } },
  });
  assert.equal(savedTarget.hiringTargetCount, 45);
  assert.equal(savedTarget.updatedBy, "裴维森");
  const audit = await db.configAuditLog.findFirst({
    where: { summary: `更新 双语故事 ${fiscalYear} 年度目标配置` },
    orderBy: { createdAt: "desc" },
  });
  assert.ok(audit, "应写入年度目标更新审计摘要");
  assert.equal(audit.operatorName, "裴维森");
  console.log("PASS 3 年度目标权限隔离（纯 sys_admin 403、越权项目 403、乐观锁 409、总监保存并审计）");

  // ------------------------------------------------------------------
  // 4. 月报新增 5 字段：仅填课头数、真实 0、越界拒绝、部分更新不清空
  // ------------------------------------------------------------------
  const metricsPath = "teachers/" + yi.id;
  const onlyClass = await director(metricsPath, "PATCH", {
    action: "upsert_metrics",
    period: "2026-10",
    classCount: 2,
  });
  assert.equal(onlyClass.data.metrics.classCount, 2);
  assert.equal(onlyClass.data.metrics.campusCount, null);

  const fullMetrics = await director(metricsPath, "PATCH", {
    action: "upsert_metrics",
    period: "2026-10",
    classCount: 3,
    campusCount: 2,
    commuteCampuses: "  海淀中关村校区、朝阳望京校区  ",
    longRenewalRate: 88.5,
    shortToLongRate: 66.5,
  });
  assert.equal(fullMetrics.data.metrics.classCount, 3);
  assert.equal(fullMetrics.data.metrics.campusCount, 2);
  assert.equal(fullMetrics.data.metrics.commuteCampuses, "海淀中关村校区、朝阳望京校区");
  assert.equal(fullMetrics.data.metrics.longRenewalRate, 88.5);
  assert.equal(fullMetrics.data.metrics.shortToLongRate, 66.5);

  const partialUpdate = await director(metricsPath, "PATCH", {
    action: "upsert_metrics",
    period: "2026-10",
    s1Students: 6,
  });
  assert.equal(partialUpdate.data.metrics.s1Students, 6);
  assert.equal(partialUpdate.data.metrics.classCount, 3, "旧客户端单字段更新不应清空课头数");
  assert.equal(partialUpdate.data.metrics.campusCount, 2, "旧客户端单字段更新不应清空跨校区数");
  assert.equal(
    partialUpdate.data.metrics.commuteCampuses,
    "海淀中关村校区、朝阳望京校区"
  );
  assert.equal(partialUpdate.data.metrics.longRenewalRate, 88.5);
  assert.equal(partialUpdate.data.metrics.shortToLongRate, 66.5);

  const zeroMetrics = await director(metricsPath, "PATCH", {
    action: "upsert_metrics",
    period: "2026-09",
    classCount: 0,
    campusCount: 0,
    commuteCampuses: "   ",
    longRenewalRate: 0,
    shortToLongRate: 0,
  });
  assert.equal(zeroMetrics.data.metrics.classCount, 0);
  assert.equal(zeroMetrics.data.metrics.campusCount, 0);
  assert.equal(zeroMetrics.data.metrics.commuteCampuses, "");
  assert.equal(zeroMetrics.data.metrics.longRenewalRate, 0);
  assert.equal(zeroMetrics.data.metrics.shortToLongRate, 0);

  for (const invalid of [
    { period: "2026-10", classCount: -1 },
    { period: "2026-10", campusCount: -1 },
    { period: "2026-10", longRenewalRate: 100.1 },
    { period: "2026-10", shortToLongRate: -0.1 },
    { period: "2026-10", commuteCampuses: "校".repeat(81) },
  ]) {
    await director(
      metricsPath,
      "PATCH",
      { action: "upsert_metrics", ...invalid },
      400
    );
  }
  const persistedMetrics = await db.teachingMetrics.findUniqueOrThrow({
    where: { uniqueKey: yi.id + "_2026-10" },
  });
  assert.equal(persistedMetrics.classCount, 3);
  assert.equal(persistedMetrics.campusCount, 2);
  console.log("PASS 4 月报新增 5 字段可单填、真实 0 保留、越界拒绝且部分更新不清空旧字段");

  // ------------------------------------------------------------------
  // 5. 转正页签默认关闭、档案选项返回开关、后台接口仍兼容
  // ------------------------------------------------------------------
  const moduleFlags = await db.systemConfig.findUnique({ where: { id: "module_flags" } });
  assert.equal(moduleFlags, null, "初始不应写入开启的转正页签开关");
  const trainingLead = await makeSession("yundan");
  const teacherDetail = await trainingLead("teachers/" + lin.id);
  assert.equal(
    teacherDetail.data.profileOptions.probationReviewEnabled,
    false,
    "默认应返回转正页签关闭"
  );
  const linAccount = await db.user.findUniqueOrThrow({ where: { username: "linxiaoqing" } });
  const probationCompat = await admin(
    "probation?accountId=" + encodeURIComponent(linAccount.id)
  );
  assert.equal(probationCompat.data.target.id, lin.id);
  console.log("PASS 5 转正页签默认关闭且详情返回 probationReviewEnabled=false，后台转正接口仍可用");

  // ------------------------------------------------------------------
  // 6. 成长分析助手汇总新课头 / 跑校区 / 招聘缺口指标
  // ------------------------------------------------------------------
  await director("teachers/" + lin.id, "PATCH", {
    action: "upsert_metrics",
    period: "2026-11",
    classCount: 2,
    campusCount: 2,
    commuteCampuses: "海淀中关村校区、朝阳望京校区",
    longRenewalRate: 80,
    shortToLongRate: 70,
  });

  const trainer = await makeSession("lizhuang");
  const trainerDetail = await trainer("teachers/" + lin.id);
  const trainerCommute = trainerDetail.data.teacher.teachingMetrics.find(
    (row) => row.period === "2026-11"
  );
  assert.equal(trainerCommute?.commuteCampuses, "", "非带教非管理查看者不返回涉及校区");
  const trainerList = await trainer("teachers");
  const trainerListLin = trainerList.data.teachers.find((row) => row.id === lin.id);
  const trainerListCommute = trainerListLin?.teachingMetrics?.find((row) => row.period === "2026-11");
  if (trainerListLin) {
    assert.equal(trainerListCommute?.commuteCampuses, "", "列表接口同样对非带教非管理隐藏涉及校区");
  }
  const directorDetail = await director("teachers/" + lin.id);
  const directorCommute = directorDetail.data.teacher.teachingMetrics.find(
    (row) => row.period === "2026-11"
  );
  assert.equal(
    directorCommute?.commuteCampuses,
    "海淀中关村校区、朝阳望京校区",
    "管理岗可查看涉及校区"
  );
  const directorList = await director("teachers");
  const directorListLin = directorList.data.teachers.find((row) => row.id === lin.id);
  assert.equal(
    directorListLin?.teachingMetrics?.find((row) => row.period === "2026-11")?.commuteCampuses,
    "海淀中关村校区、朝阳望京校区",
    "列表接口允许管理岗查看涉及校区"
  );

  const today = businessToday();
  const onboardedStages = [
    "岗前培训中",
    "项目试用期",
    "独立阶段",
    "短期离职",
    "常规离职",
    "试用期淘汰",
  ];
  const bilingualTeachers = await db.teacherProfile.findMany({
    where: { project: "双语故事" },
    include: { teachingMetrics: true },
  });
  const startedBilingual = bilingualTeachers.filter(
    (teacher) =>
      onboardedStages.includes(teacher.stage) &&
      teacher.onboardDate &&
      teacher.onboardDate <= today
  );
  const actualOnboardedThisYear = startedBilingual.filter((teacher) =>
    teacher.onboardDate.startsWith(String(fiscalYear))
  ).length;
  const currentMonth = today.slice(0, 7);
  const validMonth = (period) =>
    /^\d{4}-(0[1-9]|1[0-2])$/.test(period) &&
    !period.startsWith("0000-") &&
    period <= currentMonth;
  const classValues = [];
  const longRenewalValues = [];
  const shortToLongValues = [];
  let multiCampusCount = 0;
  let multiCampusSample = 0;
  for (const teacher of startedBilingual) {
    const validRows = (teacher.teachingMetrics || []).filter((row) =>
      validMonth(row.period)
    );
    if (!validRows.length) continue;
    const latest = validRows.reduce((best, row) =>
      row.period > best.period ? row : best
    );
    if (typeof latest.classCount === "number") classValues.push(latest.classCount);
    if (typeof latest.campusCount === "number") {
      multiCampusSample += 1;
      if (latest.campusCount >= 2) multiCampusCount += 1;
    }
    if (typeof latest.longRenewalRate === "number") {
      longRenewalValues.push(latest.longRenewalRate);
    }
    if (typeof latest.shortToLongRate === "number") {
      shortToLongValues.push(latest.shortToLongRate);
    }
  }
  const average = (values) =>
    values.length
      ? Number(
          (
            values.reduce((sum, value) => sum + value, 0) / values.length
          ).toFixed(1)
        )
      : null;
  const expectedAvgClassCount = average(classValues);
  const expectedLongRenewal = average(longRenewalValues);
  const expectedShortToLong = average(shortToLongValues);
  const expectedMultiCampusRate = multiCampusSample
    ? Number(((multiCampusCount / multiCampusSample) * 100).toFixed(1))
    : null;
  const bilingualTarget = await db.projectAnnualTarget.findUniqueOrThrow({
    where: { project_fiscalYear: { project: "双语故事", fiscalYear } },
  });
  const expectedGap = Math.max(bilingualTarget.hiringTargetCount - actualOnboardedThisYear, 0);

  const insight = await trainingLead(
    "analytics/ai-insight",
    "POST",
    {
      scope: "analytics",
      project: "双语故事",
      statusFilter: "全部",
      question: "入职新师平均课头数和跑校区情况如何？",
    },
    200
  );
  assert.equal(insight.data.mode, "factual");
  assert.equal(insight.data.modeLabel, "基于系统记录自动汇总");
  assert.equal(insight.data.intent, "class_load");
  assert.equal(insight.data.metrics.avgClassCount, expectedAvgClassCount);
  assert.equal(insight.data.metrics.multiCampusCount, multiCampusCount);
  assert.equal(insight.data.metrics.multiCampusRate, expectedMultiCampusRate);
  assert.equal(insight.data.metrics.avgLongRenewalRate, expectedLongRenewal);
  assert.equal(insight.data.metrics.avgShortToLongRate, expectedShortToLong);
  assert.equal(insight.data.metrics.hiringTargetTotal, bilingualTarget.hiringTargetCount);
  assert.equal(insight.data.metrics.hiringGapCount, expectedGap);
  assert.equal(
    insight.data.metrics.hiringAchieveRate,
    bilingualTarget.hiringTargetCount > 0
      ? Number(((actualOnboardedThisYear / bilingualTarget.hiringTargetCount) * 100).toFixed(1))
      : null
  );

  const hiringInsight = await trainingLead(
    "analytics/ai-insight",
    "POST",
    {
      scope: "analytics",
      project: "双语故事",
      statusFilter: "全部",
      question: "各项目招聘缺口与目标达成进度如何？",
    },
    200
  );
  assert.equal(hiringInsight.data.mode, "factual");
  assert.equal(hiringInsight.data.intent, "hiring_progress");
  assert.equal(hiringInsight.data.metrics.hiringGapCount, expectedGap);
  console.log("PASS 6 成长分析助手正确汇总平均课头数、跑校区与招聘缺口且无密钥返回 factual");
} finally {
  await stopFixture(server);
  if (db) await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
}
