/**
 * 全系统演示数据端到端一致性校验器：
 *   Part 1（数据库级）：校验 20+ 条跨流程不变量（uniqueKey、积分加总、四级审批链、时间戳单调、场次匹配、枚举合法、无幽灵待办条件等）。
 *   Part 2（API 级，可选 --base-url http://127.0.0.1:3107）：实测全部核心分析/审批/档案/新师端接口零矛盾。
 *
 * 用法：
 *   DATABASE_URL="file:/abs/path/to/demo-showcase.db" node_modules/.bin/tsx scripts/verify-demo-consistency.ts
 *   DATABASE_URL="file:/abs/path/to/demo-showcase.db" node_modules/.bin/tsx scripts/verify-demo-consistency.ts --base-url http://127.0.0.1:3107
 */
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_LITE_TEMPLATE_ITEMS,
  DEFAULT_STANDARD_TEMPLATE_ITEMS,
  calcDynamicPreServicePoints,
  parsePreServiceTemplateItems,
} from "../src/lib/domain";
import { teacherDepartureKey } from "../src/lib/departure";
import { OFFER_WITHDRAWAL_AUDIT, OFFER_WITHDRAWN } from "../src/lib/offer-withdrawal";
import { categories as TICKET_CATEGORIES, regularAnswers as ADAPT_ANSWERS, topics as ADAPT_TOPICS } from "../src/lib/adaptation";
import { readStudy } from "../src/lib/research";
import { businessDate } from "../src/lib/retention";

const BASE_ARG_IDX = process.argv.indexOf("--base-url");
const BASE_URL = BASE_ARG_IDX >= 0 ? process.argv[BASE_ARG_IDX + 1] : "";

const checks: Array<{ name: string; detail: string }> = [];
function pass(name: string, detail = "OK") {
  checks.push({ name, detail });
  console.log(`PASS  ${name}  ${detail ? `(${detail})` : ""}`);
}

async function runDbChecks(prisma: PrismaClient) {
  const [
    teachers,
    enrollments,
    preScores,
    approvals,
    exams,
    careerEvents,
    churns,
    mentorLogs,
    rehearsals,
    inspections,
    camps,
    mentors,
    users,
    adaptations,
    tickets,
    plans,
    notifs,
    audits,
    probReviews,
    leaveRequests,
  ] = await Promise.all([
    prisma.teacherProfile.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.preServiceEnrollment.findMany({ include: { cohort: { include: { template: true } } } }),
    prisma.preServiceScore.findMany(),
    prisma.admissionApproval.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    prisma.finalExamRecord.findMany(),
    prisma.careerEvent.findMany(),
    prisma.churnRecord.findMany(),
    prisma.mentorshipLog.findMany(),
    prisma.rehearsalEvaluationSession.findMany(),
    prisma.qualityInspectionRecord.findMany({ include: { session: true } }),
    prisma.onboardingCamp.findMany({ include: { enrollments: { include: { teacher: true } } } }),
    prisma.mentorProfile.findMany(),
    prisma.user.findMany(),
    prisma.adaptationResponse.findMany(),
    prisma.teacherSupportTicket.findMany(),
    prisma.researchPlan.findMany(),
    prisma.notification.findMany(),
    prisma.sensitiveAuditLog.findMany(),
    prisma.probationReview.findMany(),
    prisma.leaveRequest.findMany(),
  ]);

  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const rehearsalById = new Map(rehearsals.map((r) => [r.id, r]));
  const churnByTeacher = new Map(churns.filter((c) => c.teacherId).map((c) => [c.teacherId!, c]));
  const reviewByTeacher = new Map(probReviews.map((r) => [r.teacherId, r]));

  // 1. PreServiceEnrollment.uniqueKey 与线上约定 ${teacherId}_${cohortId}_${round} 严格一致
  const badKeys = enrollments.filter((e) => e.uniqueKey !== `${e.teacherId}_${e.cohortId}_${e.round}`);
  assert.equal(badKeys.length, 0, `PreServiceEnrollment.uniqueKey 错配 ${badKeys.length} 条`);
  pass("enrollment_unique_key", `${enrollments.length} 条全对齐`);

  // 2. 职前积分明细加总与 totalPoints 完全一致
  let ptsMismatch = 0;
  for (const e of enrollments) {
    const items = parsePreServiceTemplateItems(
      e.cohort.template?.itemsJson,
      e.cohort.template?.passMode === "none" ? DEFAULT_LITE_TEMPLATE_ITEMS : DEFAULT_STANDARD_TEMPLATE_ITEMS
    );
    const scoreMap = JSON.parse(e.scoresJson || "{}");
    const calc = calcDynamicPreServicePoints(items, scoreMap);
    if (calc !== e.totalPoints) ptsMismatch += 1;
  }
  assert.equal(ptsMismatch, 0, `scoresJson 加总与 totalPoints 不一致 ${ptsMismatch} 条`);
  const scoreByTeacher = new Map(preScores.map((s) => [s.teacherId, s]));
  const enrollScoreMismatch = enrollments.filter((e) => scoreByTeacher.get(e.teacherId)?.totalPoints !== e.totalPoints).length;
  assert.equal(enrollScoreMismatch, 0, `Enrollment 与 PreServiceScore 总分不一致 ${enrollScoreMismatch} 条`);
  pass("preservice_points_consistent", `${enrollments.length} 条明细/总分全一致`);

  // 3. 时间戳因果顺序：Approval >= Enrollment && Exam >= Enrollment
  const enrollByTeacher = new Map(enrollments.map((e) => [e.teacherId, e]));
  const badExamTime = exams.filter((f) => {
    const e = enrollByTeacher.get(f.teacherId);
    return !e || f.createdAt < e.createdAt;
  });
  assert.equal(badExamTime.length, 0, `FinalExamRecord 早于 Enrollment ${badExamTime.length} 条`);
  const badApprovalTime = approvals.filter((a) => {
    const e = enrollByTeacher.get(a.teacherId);
    return !e || a.createdAt < e.createdAt;
  });
  assert.equal(badApprovalTime.length, 0, `AdmissionApproval 早于 Enrollment ${badApprovalTime.length} 条`);
  pass("enrollment_exam_approval_chronology", `exam=${exams.length}, approval=${approvals.length}`);

  // 4. 四级审批与 CareerEvent("录用") 一一对应
  const priApprovals = approvals.filter((a) => a.gate === "principal" && a.decision === "通过");
  const hireEvents = careerEvents.filter((e) => e.kind === "录用");
  const hireSources = new Set(hireEvents.map((e) => e.source));
  const missingHire = priApprovals.filter((a) => !hireSources.has(a.id));
  assert.equal(missingHire.length, 0, `缺 CareerEvent(录用) 的校长终审 ${missingHire.length} 条`);
  pass("principal_approval_hire_events", `confirmed=${priApprovals.length}`);

  // 5. 关键阶段状态字段一致性
  for (const t of teachers) {
    if (t.stage === "待人力核验") {
      assert.equal(t.hrVerifiedBy, "", `${t.name} 待人力核验但 hrVerifiedBy 非空`);
      assert.equal(t.hrVerifiedAt, null, `${t.name} 待人力核验但 hrVerifiedAt 非空`);
    }
    if (t.stage === "二培待分班") {
      assert.equal(t.trainingRound, 2, `${t.name} 二培待分班但 trainingRound=${t.trainingRound}`);
      assert.equal(t.cohortId, null, `${t.name} 二培待分班但 cohortId 非空`);
      assert.equal(t.drawOrder, null, `${t.name} 二培待分班但 drawOrder 非空`);
    }
    if (t.stage === "职前淘汰") {
      assert.equal(t.admissionGate, "rejected", `${t.name} 职前淘汰但 admissionGate=${t.admissionGate}`);
    }
    if (t.stage === OFFER_WITHDRAWN) {
      const hasAudit = audits.some((a) => a.targetId === t.id && a.action === OFFER_WITHDRAWAL_AUDIT);
      const hasEvent = careerEvents.some((e) => e.teacherId === t.id && e.kind === "放弃入职");
      assert.ok(hasAudit && hasEvent, `${t.name} 已放弃入职缺审计或事件`);
    }
    if (t.stage === "试用期淘汰") {
      const pr = reviewByTeacher.get(t.id);
      assert.ok(pr && pr.status === "已锁定" && pr.supervisorDecision === "终止试用", `${t.name} 试用期淘汰缺锁定终止评审`);
    }
  }
  pass("stage_field_invariants", `${teachers.length} 位教师全部符合状态机约束`);

  // 6. ChurnRecord.uniqueKey 与日期单调性
  for (const c of churns) {
    assert.ok(c.teacherId, `存在未关联档案的 ChurnRecord: ${c.name}`);
    assert.equal(c.uniqueKey, teacherDepartureKey(c.teacherId!), `ChurnRecord.uniqueKey 错配: ${c.uniqueKey}`);
    assert.ok(c.onboardDate <= c.leaveDate, `ChurnRecord 日期倒挂: ${c.name}`);
  }
  pass("churn_record_integrity", `${churns.length} 条离职归档全部有效`);

  // 7. MentorshipLog 日期不越界 & 磨课 sessionId 严格匹配
  for (const l of mentorLogs) {
    const t = teacherById.get(l.teacherId)!;
    if (t.onboardDate) {
      assert.ok(l.logDate >= t.onboardDate, `MentorshipLog 早于入职: ${t.name} ${l.logDate} < ${t.onboardDate}`);
    }
    const ch = churnByTeacher.get(l.teacherId);
    if (ch) {
      assert.ok(l.logDate <= ch.leaveDate, `MentorshipLog 晚于离职: ${t.name} ${l.logDate} > ${ch.leaveDate}`);
    }
    const pr = reviewByTeacher.get(l.teacherId);
    if (pr?.approvedAt && t.stage === "独立阶段") {
      assert.ok(l.logDate <= pr.approvedAt, `独立阶段 MentorshipLog 晚于转正日: ${t.name} ${l.logDate} > ${pr.approvedAt}`);
    }
    if (l.sessionId) {
      assert.equal(l.logType, "磨课记录", `非磨课记录错绑 RehearsalSession: ${l.logType}`);
      const sess = rehearsalById.get(l.sessionId);
      assert.ok(sess && sess.sessionDate === l.logDate, `磨课记录日期与场次不一致: ${l.logDate} != ${sess?.sessionDate}`);
    }
  }
  pass("mentorship_log_chronology_and_sessions", `${mentorLogs.length} 条全部合法`);

  // 8. QualityInspectionDate 严格落在 [onboardDate, leaveDate]
  for (const q of inspections) {
    const t = teacherById.get(q.teacherId)!;
    assert.ok(t.onboardDate && q.session.inspectionDate >= t.onboardDate, `课检早于入职: ${t.name}`);
    const ch = churnByTeacher.get(q.teacherId);
    if (ch) {
      assert.ok(q.session.inspectionDate <= ch.leaveDate, `课检晚于离职: ${t.name}`);
    }
  }
  pass("inspection_chronology", `${inspections.length} 条课检记录全在岗期内`);

  // 9. OnboardingCamp 状态与营员阶段对齐
  assert.equal(camps.length, 2, "应包含 1 期已结营 + 1 期进行中营期");
  for (const c of camps) {
    for (const oe of c.enrollments) {
      if (c.status === "进行中") {
        assert.equal(oe.status, "在营", `进行中营期成员状态应为在营: ${oe.teacher.name}`);
        assert.equal(oe.teacher.stage, "岗前培训中", `进行中营期成员当前阶段应为岗前培训中: ${oe.teacher.name} (${oe.teacher.stage})`);
      } else {
        assert.equal(oe.status, "已结营", `已结营营期成员状态应为已结营: ${oe.teacher.name}`);
      }
    }
  }
  pass("onboarding_camp_alignment", `${camps.length} 期营期与营员阶段全匹配`);

  // 10. 离职教师非空壳
  for (const c of churns) {
    const hasLog = mentorLogs.some((l) => l.teacherId === c.teacherId);
    assert.ok(hasLog, `离职教师无带教记录（空壳）: ${c.name}`);
  }
  pass("churn_not_hollow", `${churns.length} 位离职教师均有过程档案`);

  // 11. 9 位导师均有绑定账号
  for (const m of mentors) {
    const hasUser = users.some((u) => u.mentorProfileId === m.id);
    assert.ok(hasUser, `导师缺少绑定账号: ${m.name}`);
  }
  pass("mentor_accounts_complete", `${mentors.length}/${mentors.length} 导师均已绑定账号`);

  // 12. AdaptationResponse / TeacherSupportTicket / ResearchPlan 枚举合法
  for (const a of adaptations) {
    assert.ok(ADAPT_ANSWERS.includes(a.answer), `非法 AdaptationResponse.answer: ${a.answer}`);
    assert.ok(ADAPT_TOPICS.includes(a.topic), `非法 AdaptationResponse.topic: ${a.topic}`);
  }
  for (const tk of tickets) {
    assert.ok(TICKET_CATEGORIES.includes(tk.category), `非法 Ticket.category: ${tk.category}`);
  }
  assert.ok(plans.length >= 3, `ResearchPlan 数量不足: ${plans.length}`);
  for (const p of plans) {
    assert.ok(readStudy(JSON.parse(p.config)) !== null, `ResearchPlan 配置非法: ${p.name}`);
  }
  pass("enums_and_research_plans", `adapt=${adaptations.length}, tickets=${tickets.length}, plans=${plans.length}`);

  // 13. Notification 数字与真实待办完全对齐
  const expectedCounts: Record<string, number> = {
    "待总监审批": teachers.filter((t) => t.stage === "待总监审批").length,
    "待人力核验": teachers.filter((t) => t.stage === "待人力核验").length,
    "待校长终审": teachers.filter((t) => t.stage === "待校长终审").length,
    "二培待分班": teachers.filter((t) => t.stage === "二培待分班").length,
    "跨项目转岗待接收": teachers.filter((t) => t.pendingTransferProject !== "").length,
    "转正复核待审批": probReviews.filter((r) => ["待主管审批", "待复核"].includes(r.status)).length,
    "督课预警待跟进": mentorLogs.filter((l) => l.isAlert && l.alertStatus === "待处理").length,
    "职前请假待审批": leaveRequests.filter((l) => l.status === "待审批").length,
  };
  for (const n of notifs) {
    for (const [prefix, cnt] of Object.entries(expectedCounts)) {
      if (n.title.startsWith(prefix)) {
        assert.ok(n.title.includes(`（${cnt} `), `通知计数不一致：${n.title} vs 实际 ${cnt}`);
      }
    }
  }
  pass("notifications_match_live_counts", `${notifs.length} 条通知全精准匹配`);

  // 14. 自然姓名检查（同项目无连续 3 人同姓）
  for (const proj of new Set(teachers.map((t) => t.project))) {
    const names = teachers.filter((t) => t.project === proj).map((t) => t.name);
    for (let i = 2; i < names.length; i += 1) {
      const triple = [names[i - 2][0], names[i - 1][0], names[i][0]];
      assert.ok(!(triple[0] === triple[1] && triple[1] === triple[2]), `${proj} 出现连续 3 人同姓：${names.slice(i - 2, i + 1).join(",")}`);
    }
  }
  pass("natural_name_distribution", "无连续 3 人同姓");

  // 15. businessDate sanity
  assert.ok(businessDate() >= "2026-12-23", "系统日期正常");
}

async function runApiChecks(baseUrl: string) {
  const createSession = async (username: string) => {
    let cookie = "";
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: "123456" }),
    });
    assert.equal(loginRes.status, 200, `登录失败: ${username}`);
    const setCookie = loginRes.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    return async (path: string) => {
      const res = await fetch(`${baseUrl}${path}`, { headers: { Cookie: cookie } });
      assert.equal(res.status, 200, `${username} GET ${path} 返回 ${res.status}`);
      return res.json();
    };
  };

  const dir = await createSession("peiweisen");
  const an = await dir("/api/analytics?details=followup");
  assert.equal(an.admissions.unverified, 0, `admissions.unverified 应为 0，实际 ${an.admissions.unverified}`);
  assert.equal(an.admissions.missingEvent, 0, `admissions.missingEvent 应为 0，实际 ${an.admissions.missingEvent}`);
  assert.equal(an.admissions.confirmed, 116, `admissions.confirmed 应为 116，实际 ${an.admissions.confirmed}`);
  assert.equal(an.summary.unlinkedChurnRecords, 0);
  assert.equal(an.summary.invalidChurnRecords, 0);
  assert.ok(an.interventionClosure.alertClosureRate !== null, "alertClosureRate 不应被双边样本拦截为空");
  assert.ok(an.interventionClosure.ticketClosureRate !== null, "ticketClosureRate 不应被双边样本拦截为空");
  const missingNov = an.dataMaturity.incompleteTeachers.filter((t: { missing: string[] }) =>
    t.missing.some((m) => m.includes("2026-11"))
  );
  assert.equal(missingNov.length, 0, `2026-11 缺月报人数应为 0，实际 ${missingNov.length}`);
  pass("api_analytics", `confirmed=${an.admissions.confirmed}, unverified=0, alertRate=${an.interventionClosure.alertClosureRate}%, ticketRate=${an.interventionClosure.ticketClosureRate}%, incomplete=${an.dataMaturity.incompleteTeachers.length}`);

  const ov = await dir("/api/dashboard/overview");
  const sc = ov.funnel.selected.stageCounts;
  assert.ok(sc.sign >= sc.enroll && sc.enroll >= sc.pool_exit && sc.pool_exit >= sc.onboard && sc.onboard >= sc.stable, `漏斗非单调: ${JSON.stringify(sc)}`);
  pass("api_dashboard_overview", `funnel=${JSON.stringify(sc)}`);

  const adm = await dir("/api/admissions");
  for (const key of ["trainerQueue", "transferConfirmQueue", "directorQueue", "hrQueue", "principalQueue", "retrainPool"]) {
    assert.ok(Array.isArray(adm[key]) && adm[key].length > 0, `/api/admissions ${key} 不应为空`);
  }
  pass("api_admissions_all_queues_populated", `trainer=${adm.trainerQueue.length}, transfer=${adm.transferConfirmQueue.length}, director=${adm.directorQueue.length}, hr=${adm.hrQueue.length}, principal=${adm.principalQueue.length}, retrain=${adm.retrainPool.length}`);

  const rq = await dir("/api/record-quality");
  assert.equal(rq.review, 0, `record-quality review 应为 0，实际 ${rq.review}`);
  pass("api_record_quality", `current=${rq.current}, pending=${rq.pending}, verified=${rq.verified}, review=0`);

  const allT = (await dir("/api/teachers")).teachers;
  const indTeachers = allT.filter((t: { stage: string }) => t.stage === "独立阶段");
  const indPhantom = indTeachers.filter((t: { practiceQueue?: unknown[] }) => (t.practiceQueue?.length ?? 0) > 0);
  assert.equal(indPhantom.length, 0, `独立阶段教师存在幽灵待办 ${indPhantom.length} 人`);
  pass("api_no_phantom_todos", `${indTeachers.length}/${indTeachers.length} 独立阶段教师 practiceQueue 为空`);

  const benchmarkPassedNames = ["谢明轩", "林晓晴", "郑雨桐", "郭嘉宁", "周景行"];
  for (const name of benchmarkPassedNames) {
    const found = allT.find((t: { name: string }) => t.name === name);
    assert.ok(found, `未找到标杆新师 ${name}`);
    const detail = await dir(`/api/teachers/${found.id}`);
    const term = detail.terminalDossier ?? detail.teacher?.terminalDossier;
    assert.equal(term?.status, "current", `${name} terminalDossier.status 应为 current`);
    assert.equal(term?.conclusionUnverified, false, `${name} terminalDossier.conclusionUnverified 应为 false`);
  }
  const chen = allT.find((t: { name: string }) => t.name === "陈知微");
  assert.ok(chen && chen.stage === "二培待分班" && chen.trainingRound === 2 && !chen.cohortId, "陈知微应处于第2轮二培待分班");
  pass("api_benchmark_terminal_dossiers", `${benchmarkPassedNames.length} 位标杆终试结论全已核验 + 陈知微二培状态正确`);

  const campRes = await dir("/api/onboarding-camp");
  assert.equal(campRes.camps.length, 2, "岗前营应返回 2 期");
  pass("api_onboarding_camps", campRes.camps.map((c: { name: string; status: string }) => `${c.name}(${c.status})`).join(" / "));

  const rpRes = await dir("/api/analytics/research");
  assert.ok(rpRes.plans.length >= 3, "专题探索研究方案应 >= 3");
  pass("api_research_plans", `${rpRes.plans.length} 条方案可用`);

  const hp = await dir("/api/analytics/hiring-portrait");
  assert.ok(hp.portraits.retention.poolCount >= 68, "留存画像人数充足");
  pass("api_hiring_portrait", `retentionPool=${hp.portraits.retention.poolCount}, examPool=${hp.portraits.exam.poolCount}`);

  // 7 个新师阶段账号登录隔离校验
  for (const username of ["gaoshiyu", "liuwenjing", "chenzhiwei", "zhoujingxing", "guojianing", "linxiaoqing", "xiemingxuan"]) {
    const s = await createSession(username);
    const me = await s("/api/auth/me");
    const tid = me.user.teacherProfileId;
    assert.ok(tid, `${username} 缺 teacherProfileId`);
    const selfRes = await s(`/api/teachers/${tid}`);
    assert.ok(!JSON.stringify(selfRes).includes("gpiRiskDetailsJson"), `${username} 泄露 GPI 敏感字段`);
  }
  pass("api_7_new_teacher_accounts", "7/7 登录正常且零敏感字段泄露");
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await runDbChecks(prisma);
    if (BASE_URL) {
      await runApiChecks(BASE_URL.replace(/\/$/, ""));
    }
    console.log(`\nALL ${checks.length} CONSISTENCY CHECKS PASSED.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("CONSISTENCY CHECK FAILED:", err);
  process.exit(1);
});
