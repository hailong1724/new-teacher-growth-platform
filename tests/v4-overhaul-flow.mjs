// Run after npm run build. Every write targets a disposable SQLite database.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import ExcelJS from "exceljs";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

const dir = mkdtempSync(join(tmpdir(), "teacher-dashboard-"));
let db;
let server;

async function buildT1Buffer(teacherName, project) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("批磨课互评表");
  ws.addRow(["大练兵教师互评表-合成测试"]);
  ws.addRow(["日期", "2026-10-15"]);
  ws.addRow(["评课人", "合成评课人"]);
  ws.addRow([
    "序号", "磨课教师", "单元课型", "评价记录",
    "教学目标", "教学内容设计", "教具与板书设计", "教师语言准确性", "互动与课堂管理", "总分",
  ]);
  ws.addRow([
    1, teacherName, "L1第一讲", "❤️优势：课堂节奏稳\n❤️建议：提问再增加层次",
    16, 15, 16, 17, 16, 80,
  ]);
  ws.addRow(["学习心得", "表级共同学习心得：不可复制到每位教师个人记录"]);
  ws.mergeCells("B6:J8");
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function buildT2Buffer(teacherName) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("评委甲");
  ws.addRow(["家长会课检评分表"]);
  ws.addRow(["10.22 周四"]);
  ws.addRow([
    "序号", "教师姓名", "专业与信服", "表达与流畅", "内容结构", "互动设计",
    "续费沟通", "答辩应变", "现场感染力", "创新设计", "总分", "评语",
  ]);
  ws.addRow([
    1, teacherName, "优秀(20)", "合格(10)", "优秀(15)", "优秀(10)",
    "合格(18)", "优秀(15)", 2, 1, 91, "整体稳健",
  ]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function buildT3Buffer(t1Name, t2Name, mentorName, project) {
  const wb = new ExcelJS.Workbook();
  const order = wb.addWorksheet("考核顺序");
  order.addRow(["序号", "项目", "姓名", "导师", "课检阶段", "开始时间", "结束时间"]);
  order.addRow([1, project, t1Name, mentorName, "L1第一讲", "10:00", "10:15"]);
  order.addRow(["午休 12:00-13:00"]);
  order.addRow([2, project, t2Name, mentorName, "L2第二讲", "13:00", "13:15"]);

  const j1 = wb.addWorksheet("评委-甲");
  j1.addRow(["日期：2026-09-17", "", "", "评课人：甲"]);
  const grp = new Array(19).fill("");
  grp[4] = "磨课部分（70分）";
  grp[13] = "磨服部分（30分）";
  j1.addRow(grp);
  j1.addRow([
    "评委", "项目", "姓名", "课检阶段/课次",
    "1.教学目标", "2.教学内容与设计", "3.教学流程", "4.教学语言", "5.教学工具", "6.课堂管理", "7.教学互动",
    "磨课待提升", "磨课优点",
    "8.情感表达能力", "9.解决问题能力", "10.建议可操作性",
    "磨服待提升", "磨服优点", "总分",
  ]);
  j1.addRow([
    "甲", project, t1Name, "L1第一讲",
    7, 7, 7, 8, 8, 8, 7,
    "增加互动", "发音优秀",
    "无磨服", "", "", "", "", 52,
  ]);
  j1.mergeCells("N4:R4");
  j1.addRow([
    "甲", project, t2Name, "L2第二讲",
    "", "", "", "", "", "", "",
    "语速偏快", "亲和力强",
    "", "", "", "", "", 0,
  ]);

  const j2 = wb.addWorksheet("评委-乙");
  j2.addRow(["日期：2026-09-17"]);
  j2.addRow(grp);
  j2.addRow([
    "评委", "项目", "姓名", "课检阶段/课次",
    "1.教学目标", "2.教学内容与设计", "3.教学流程", "4.教学语言", "5.教学工具", "6.课堂管理", "7.教学互动",
    "磨课待提升", "磨课优点",
    "8.情感表达能力", "9.解决问题能力", "10.建议可操作性",
    "磨服待提升", "磨服优点", "总分",
  ]);
  j2.addRow(["乙", project, t1Name, "L1第一讲", 0, 0, 0, 0, 0, 0, 0, "", "", "无磨服", "", "", "", "", 0]);
  j2.mergeCells("N4:R4");
  return Buffer.from(await wb.xlsx.writeBuffer());
}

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

  async function loginAs(username, password = "123456") {
    const res = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(res.status, 200, `login ${username} failed: ${res.status}`);
    const cookie = res.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const call = async (path, method = "GET", body, expected = 200) => {
      const r = await fetch(base + "/api/" + path, {
        method,
        headers: { cookie, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await r.text();
      let data = null;
      try { data = JSON.parse(text); } catch { data = null; }
      const ok = Array.isArray(expected) ? expected.includes(r.status) : r.status === expected;
      assert.ok(ok, `${method} ${path} -> ${r.status} ${text.slice(0, 260)}`);
      return { status: r.status, data, text };
    };
    const upload = async (path, formData, expected = 200) => {
      const r = await fetch(base + "/api/" + path, {
        method: "POST",
        headers: { cookie },
        body: formData,
      });
      const text = await r.text();
      let data = null;
      try { data = JSON.parse(text); } catch { data = null; }
      const ok = Array.isArray(expected) ? expected.includes(r.status) : r.status === expected;
      assert.ok(ok, `UPLOAD ${path} -> ${r.status} ${text.slice(0, 260)}`);
      return { status: r.status, data, text };
    };
    return { cookie, call, upload };
  }

  const director = await loginAs("peiweisen");
  const mentorUser = await db.user.findFirstOrThrow({
    where: { role: "mentor", mentorProfileId: { not: null } },
  });
  const mentorSess = await loginAs(mentorUser.username);
  const newTeacherUser = await db.user.findFirstOrThrow({
    where: { role: "new_teacher", teacherProfileId: { not: null } },
  });
  const teacherSess = await loginAs(newTeacherUser.username);
  const pmUser = await db.user.findFirstOrThrow({
    where: { role: { in: ["project_manager", "project_supervisor"] } },
  });
  const pmSess = await loginAs(pmUser.username);

  const mentee = await db.teacherProfile.findFirstOrThrow({
    where: { mentorId: mentorUser.mentorProfileId },
  });
  const otherTeacher = await db.teacherProfile.findFirstOrThrow({
    where: { id: { not: mentee.id }, project: { not: mentee.project } },
  });

  // 1. Rubric templates bootstrap + immutable v2 + binding
  const templates = await director.call("rubric-templates");
  assert.ok(templates.data.families.length >= 3, "T1/T2/T3 families should exist");
  const t3Family = templates.data.families.find((f) => f.code === "inspection_t3_v1");
  assert.ok(t3Family, "T3 template family should exist");
  const t3v1 = t3Family.latestVersion || t3Family.versions?.[0];
  const v2 = await director.call(`rubric-templates/${t3Family.id}/versions`, "POST", {
    items: t3v1.items,
    sections: t3v1.sections,
    gradeBands: t3v1.gradeBands,
    gradeMode: t3v1.gradeMode,
    alertThresholdPct: 55,
    publicMode: "band_and_focus",
  }, [200, 201]);
  assert.equal(v2.data.version?.version ?? v2.data.version, 2);

  // 2. T1 preview + commit (verify sessionReflection NOT copied to studyReflection)
  const t1Buf = await buildT1Buffer(mentee.name, mentee.project);
  const t1Fd = new FormData();
  t1Fd.append("kind", "t1_rehearsal");
  t1Fd.append("file", new File([t1Buf], "t1.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const t1Preview = await director.upload("import/workbooks/preview", t1Fd);
  assert.equal(t1Preview.data.matchedCount, 1);
  assert.ok(String(t1Preview.data.sessionReflection || "").includes("不可复制到每位教师个人记录"));

  const t1CommitFd = new FormData();
  t1CommitFd.append("kind", "t1_rehearsal");
  t1CommitFd.append("file", new File([t1Buf], "t1.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const t1Commit = await director.upload("import/workbooks/commit", t1CommitFd, [200, 201]);
  const createdLogs = await db.mentorshipLog.findMany({
    where: { teacherId: mentee.id, isHistoricalImport: true },
  });
  assert.ok(createdLogs.length >= 1, "T1 commit should create historical rehearsal log");
  assert.ok(createdLogs.every((l) => l.studyReflection === ""), "T1 sessionReflection must never copy to personal studyReflection");
  assert.ok(t1Commit.data);

  // Mentor attempting to import T1 for an unmentored teacher in another project MUST be 403!
  const badT1Buf = await buildT1Buffer(otherTeacher.name, otherTeacher.project);
  const badFd = new FormData();
  badFd.append("kind", "t1_rehearsal");
  badFd.append("file", new File([badT1Buf], "bad-t1.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  await mentorSess.upload("import/workbooks/commit", badFd, 403);

  // 3. T2 missing year requires confirmation
  const t2Buf = await buildT2Buffer(mentee.name);
  const t2Fd = new FormData();
  t2Fd.append("kind", "t2_parent_meeting");
  t2Fd.append("file", new File([t2Buf], "t2.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const t2Prev = await director.upload("import/workbooks/preview", t2Fd);
  assert.equal(t2Prev.data.needsYearConfirmation, true);

  // 4. T3 multi-judge 70-pt classroom-only + comment_only + blank judge sheet
  const t3Peer = await db.teacherProfile.findFirstOrThrow({
    where: { project: mentee.project, id: { not: mentee.id } },
  });
  const t3Buf = await buildT3Buffer(mentee.name, t3Peer.name, mentorUser.name, mentee.project);
  const t3Fd = new FormData();
  t3Fd.append("kind", "t3_inspection");
  t3Fd.append("file", new File([t3Buf], "t3.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const t3Prev = await director.upload("import/workbooks/preview", t3Fd);
  assert.ok(t3Prev.data.skippedBlankSheets >= 1, "All-zero judge sheet should be skipped");
  assert.ok(t3Prev.data.rows.some((r) => r.rowStatus === "scored" && r.effectiveMaxScore === 70));
  assert.ok(t3Prev.data.rows.some((r) => r.rowStatus === "comment_only"));

  const t3CommitFd = new FormData();
  t3CommitFd.append("kind", "t3_inspection");
  t3CommitFd.append("file", new File([t3Buf], "t3.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const t3Committed = await director.upload("import/workbooks/commit", t3CommitFd, [200, 201]);
  const sessionId = t3Committed.data.sessionId || t3Committed.data.session?.id;
  assert.ok(sessionId, "T3 commit should return sessionId");

  // Pure mentor MUST NOT see unpushed inspection scores
  const mentorBefore = await mentorSess.call("quality-inspections");
  assert.equal(JSON.stringify(mentorBefore.data).includes("52"), false);

  // Director pushes feedback for mentee
  const pushRes = await director.call(`quality-inspections/${sessionId}/push-feedback`, "POST", {
    teacherIds: [mentee.id],
  });
  assert.equal(pushRes.data.pushedCount, 1);

  // Pure mentor now sees pushed summary WITHOUT raw scores
  const mentorAfter = await mentorSess.call("quality-inspections");
  const mentorJson = JSON.stringify(mentorAfter.data);
  assert.equal(mentorJson.includes("scorePct"), false, "Pure mentor must not receive raw scorePct");
  assert.equal(mentorJson.includes("totalScore"), false, "Pure mentor must not receive raw totalScore");

  // 5. new_teacher zero score leak check on /api/teachers & /api/teachers/[id]
  const selfList = await teacherSess.call("teachers");
  const selfDetail = await teacherSess.call(`teachers/${newTeacherUser.teacherProfileId}`);
  const selfBlob = JSON.stringify(selfList.data) + JSON.stringify(selfDetail.data);
  assert.equal(selfBlob.includes("radarMentorAvg"), false, "new_teacher must never receive radarMentorAvg");
  assert.equal(selfBlob.includes("qualityInspectionRecords"), false, "new_teacher must never receive raw inspection records");
  assert.ok(selfDetail.data.teacher?.publicGrowth, "new_teacher should receive publicGrowth DTO");

  // 6. Dashboard overview PM lock & cross-project 403
  const overviewAll = await director.call("dashboard/overview");
  assert.ok(overviewAll.data.funnel, "overview should include funnel");
  assert.ok(overviewAll.data.qualityAndRenewal, "overview should include qualityAndRenewal");
  const pmProjects = [pmUser.project, ...JSON.parse(pmUser.projectsJson || "[]")].filter(Boolean);
  const foreignProject = ["双语故事", "宝贝素养", "科学素养", "人文素养"].find((p) => !pmProjects.includes(p));
  if (foreignProject) {
    await pmSess.call(`dashboard/overview?project=${encodeURIComponent(foreignProject)}`, "GET", undefined, 403);
  }

  // 7. OnboardingCamp daily record write & read
  const camp = await db.onboardingCamp.findFirstOrThrow();
  const campEnr = await db.onboardingEnrollment.findFirstOrThrow({ where: { campId: camp.id } });
  await director.call("onboarding-camp", "POST", {
    action: "upsert_daily_record",
    campId: camp.id,
    teacherId: campEnr.teacherId,
    trainingDate: camp.startDate,
    attendanceStatus: "出勤",
    dailyComment: "V4 端到端合成测试出勤记录",
  }, [200, 201]);
  const campDaily = await director.call(`onboarding-camp?view=daily&campId=${camp.id}`);
  assert.ok(JSON.stringify(campDaily.data).includes("V4 端到端合成测试出勤记录"));

  console.log("V4_OVERHAUL_FLOW_PASS");
} finally {
  await stopFixture(server);
  await db?.$disconnect();
  rmSync(dir, { recursive: true, force: true });
}
