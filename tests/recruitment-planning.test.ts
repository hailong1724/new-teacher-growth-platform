import assert from "node:assert/strict";
import test from "node:test";
import {
  ATTENDED_ENROLLMENT_STATUSES,
  POST_POOL_STAGES,
  buildCohortReconciliationLedger,
  buildGapEnrollmentPlan,
  calcExpectedTrainees,
  escapeCsvCell,
  formatReconciliationCsv,
  type LedgerCohortInput,
  type PlanningTeacherInput,
} from "../src/lib/recruitment-planning";

const today = "2026-12-24";
const fiscalYear = 2026;

function teacher(overrides: Partial<PlanningTeacherInput> & { id: string; name: string }): PlanningTeacherInput {
  return {
    project: "双语故事",
    stage: "待入营",
    ...overrides,
  };
}

function cohort(overrides: Partial<LedgerCohortInput> & { id: string; name: string }): LedgerCohortInput {
  return {
    startDate: "2026-09-01",
    endDate: "2026-10-15",
    status: "已结营",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// calcExpectedTrainees
// ---------------------------------------------------------------------------

test("calcExpectedTrainees 边界：缺口 0 → 0；出池率未知/为 0 → null；正常向上取整", () => {
  assert.equal(calcExpectedTrainees(0, 0.394), 0);
  assert.equal(calcExpectedTrainees(-5, 0.5), 0);
  assert.equal(calcExpectedTrainees(Number.NaN, 0.5), 0);
  assert.equal(calcExpectedTrainees(7, null), null);
  assert.equal(calcExpectedTrainees(7, 0), null);
  assert.equal(calcExpectedTrainees(7, Number.NaN), null);
  assert.equal(calcExpectedTrainees(7, 0.394), 18);
  assert.equal(calcExpectedTrainees(10, 0.5), 20);
  assert.equal(calcExpectedTrainees(7, 0.35), 20);
});

// ---------------------------------------------------------------------------
// buildGapEnrollmentPlan
// ---------------------------------------------------------------------------

test("buildGapEnrollmentPlan 多项目计数、加权出池率与预期参培", () => {
  const teachers: PlanningTeacherInput[] = [
    // 甲项目：5 人签培；2 人参培且考核通过（进入录用流转），1 人考核未过（职前淘汰），
    // 1 人待入营未参培，1 人爽约。
    teacher({
      id: "a1", name: "通过1", stage: "待入职",
      enrollments: [{ id: "e1", cohortId: "c1", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c1", result: "通过" }],
    }),
    teacher({
      id: "a2", name: "通过2", stage: "项目试用期", onboardDate: "2026-08-01",
      enrollments: [{ id: "e2", cohortId: "c1", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c1", result: "通过" }],
    }),
    teacher({
      id: "a3", name: "未过", stage: "职前淘汰",
      enrollments: [{ id: "e3", cohortId: "c1", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c1", result: "不通过" }],
    }),
    teacher({ id: "a4", name: "待入营", stage: "待入营", enrollments: [] }),
    teacher({
      id: "a5", name: "爽约", stage: "待入营", campStatus: "爽约未到",
      enrollments: [{ id: "e5", cohortId: "c1", round: 1, status: "爽约" }],
    }),
    // 乙项目：2 人签培，无考核记录。
    teacher({
      id: "b1", name: "乙在培", project: "宝贝素养", stage: "职前培训中", cohortId: "c2",
      enrollments: [{ id: "e6", cohortId: "c2", round: 1, status: "已入营" }],
    }),
    teacher({
      id: "b2", name: "乙独立", project: "宝贝素养", stage: "独立阶段", onboardDate: "2026-07-01",
      enrollments: [{ id: "e7", cohortId: "c2", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c2", result: "通过" }],
    }),
  ];
  const plan = buildGapEnrollmentPlan({
    projects: ["双语故事", "宝贝素养"],
    teachers,
    targets: [
      { project: "双语故事", hiringTargetCount: 10 },
      { project: "宝贝素养", hiringTargetCount: 3 },
    ],
    fiscalYear,
    today,
  });

  const rowA = plan.rows.find((r) => r.project === "双语故事");
  assert.ok(rowA);
  // 签培 5（档案数去重），参培 3（a1/a2/a3 报到；a4 未入营、a5 爽约不计），考核 3，通过 2。
  assert.equal(rowA.signedCount, 5);
  assert.equal(rowA.enrolledCount, 3);
  assert.equal(rowA.examinedCount, 3);
  assert.equal(rowA.passedCount, 2);
  // 甲目标 10，已入职 1（a2，2026-08-01 独立阶段），缺口 9；出池率 2/3。
  assert.equal(rowA.actualOnboarded, 1);
  assert.equal(rowA.gap, 9);
  assert.equal(rowA.exitRatePct, 66.7);
  // ⌈9 / (2/3)⌉ = ⌈13.5⌉ = 14。
  assert.equal(rowA.expectedTrainees, 14);

  const rowB = plan.rows.find((r) => r.project === "宝贝素养");
  assert.ok(rowB);
  assert.equal(rowB.signedCount, 2);
  assert.equal(rowB.enrolledCount, 2);
  // 乙项目只有 b2 有终试记录（POST_POOL），b1 仍在营未考核。
  assert.equal(rowB.examinedCount, 1);
  assert.equal(rowB.passedCount, 1);
  assert.equal(rowB.actualOnboarded, 1);
  assert.equal(rowB.gap, 2);
  assert.equal(rowB.expectedTrainees, 2);

  assert.equal(plan.totals.totalTarget, 13);
  assert.equal(plan.totals.totalActualOnboarded, 2);
  assert.equal(plan.totals.totalGap, 11);
  assert.equal(plan.totals.totalSigned, 7);
  assert.equal(plan.totals.totalEnrolled, 5);
  assert.equal(plan.totals.totalExamined, 4);
  assert.equal(plan.totals.totalPassed, 3);
  assert.equal(plan.totals.weightedExitRatePct, 75);
  assert.equal(plan.totals.totalExpectedTrainees, 16);

  // 无演示行：行数与项目数一致，不含任何多余数据。
  assert.equal(plan.rows.length, 2);
  assert.deepEqual(plan.rows.map((r) => r.project), ["双语故事", "宝贝素养"]);
});

test("buildGapEnrollmentPlan 缺口>0 但无考核记录时预期参培为 null，合计也为 null", () => {
  const teachers: PlanningTeacherInput[] = [
    teacher({
      id: "x1", name: "在职培", stage: "职前培训中", cohortId: "c1",
      enrollments: [{ id: "e1", cohortId: "c1", round: 1, status: "已入营" }],
    }),
  ];
  const plan = buildGapEnrollmentPlan({
    projects: ["双语故事"],
    teachers,
    targets: [{ project: "双语故事", hiringTargetCount: 5 }],
    fiscalYear,
    today,
  });
  const row = plan.rows[0];
  assert.equal(row.gap, 5);
  assert.equal(row.examinedCount, 0);
  assert.equal(row.exitRate, null);
  assert.equal(row.expectedTrainees, null);
  assert.equal(plan.totals.totalExpectedTrainees, null);
});

test("buildGapEnrollmentPlan passedCount 不把仅职前淘汰且无通过记录的人计为通过", () => {
  const teachers: PlanningTeacherInput[] = [
    teacher({
      id: "p1", name: "淘汰有考试", stage: "职前淘汰",
      enrollments: [{ id: "e1", cohortId: "c1", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c1", result: "不通过" }],
    }),
  ];
  const plan = buildGapEnrollmentPlan({
    projects: ["双语故事"],
    teachers,
    targets: [{ project: "双语故事", hiringTargetCount: 5 }],
    fiscalYear,
    today,
  });
  assert.equal(plan.rows[0].examinedCount, 1);
  assert.equal(plan.rows[0].passedCount, 0);
  assert.equal(plan.rows[0].exitRatePct, 0);
});

// ---------------------------------------------------------------------------
// buildCohortReconciliationLedger
// ---------------------------------------------------------------------------

function ledgerFixture() {
  const cohorts: LedgerCohortInput[] = [
    cohort({ id: "c1", name: "2026 秋季一期", startDate: "2026-09-01", endDate: "2026-10-15", status: "已结营" }),
    cohort({ id: "c2", name: "2026 秋季二期", startDate: "2026-10-20", endDate: "2026-12-05", status: "已结营" }),
  ];
  const teachers: PlanningTeacherInput[] = [
    // 爽约：报名状态爽约。
    teacher({
      id: "n1", name: "爽约者", stage: "待入营",
      enrollments: [{ id: "e1", cohortId: "c1", round: 1, status: "爽约" }],
    }),
    // 退营：报名状态退营（参培 + 开营后退出）。
    teacher({
      id: "n2", name: "退营者", stage: "待入营",
      enrollments: [{ id: "e2", cohortId: "c1", round: 1, status: "退营" }],
    }),
    // 校长终审不通过。
    teacher({
      id: "n3", name: "终审未过者", stage: "职前淘汰", cohortId: "c1",
      enrollments: [{ id: "e3", cohortId: "c1", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c1", result: "通过" }],
      admissionApprovals: [{ round: 1, enrollmentId: "e3", gate: "principal", decision: "不通过" }],
    }),
    // 放弃入职（终审通过后放弃）。
    teacher({
      id: "n4", name: "放弃者", stage: "已放弃入职", cohortId: "c1",
      enrollments: [{ id: "e4", cohortId: "c1", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c1", result: "通过" }],
      admissionApprovals: [{ round: 1, enrollmentId: "e4", gate: "principal", decision: "通过" }],
      careerEvents: [{ kind: "放弃入职", occurredOn: "2026-10-10" }],
    }),
    // 二培（round >= 2）并最终入职后离职。
    teacher({
      id: "n5", name: "二培离职者", stage: "短期离职", cohortId: "c2",
      onboardDate: "2026-11-15",
      enrollments: [{ id: "e5", cohortId: "c2", round: 2, status: "完成" }],
      finalExams: [{ round: 2, cohortId: "c2", result: "通过" }],
      churnRecord: { leaveDate: "2026-12-01" },
    }),
    // 二期：在职独立阶段、入职日期缺失（应触发数据异常提示）。
    teacher({
      id: "n6", name: "缺入职日期", stage: "独立阶段", cohortId: "c2", project: "宝贝素养",
      enrollments: [{ id: "e6", cohortId: "c2", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c2", result: "通过" }],
    }),
  ];
  return { cohorts, teachers };
}

test("buildCohortReconciliationLedger 期次倒序、按项目分组、成员名单标签", () => {
  const { cohorts, teachers } = ledgerFixture();
  const ledger = buildCohortReconciliationLedger({ cohorts, teachers });
  // 按开始日期倒序：二期在前。
  assert.deepEqual(
    ledger.groups.map((g) => g.cohortName),
    ["2026 秋季二期", "2026 秋季一期"]
  );

  const g1 = ledger.groups.find((g) => g.cohortId === "c1");
  assert.ok(g1);
  assert.equal(g1.subtotal.signedCount, 4);
  assert.equal(g1.subtotal.preQuitCount, 1);
  assert.equal(g1.subtotal.preQuitRate, 25);
  assert.equal(g1.subtotal.attendedCount, 3);
  assert.equal(g1.subtotal.postQuitCount, 1);
  // n3/n4 有终试记录；n1/n2 虽无终试记录但 stage 为待入营且当前 cohortId 为空，不参加考核统计。
  assert.equal(g1.subtotal.examinedCount, 2);
  assert.equal(g1.subtotal.passedCount, 2);
  assert.equal(g1.subtotal.exitRate, 100);
  assert.equal(g1.subtotal.principalRejectedCount, 1);
  assert.equal(g1.subtotal.offerDeclinedCount, 1);
  // Offer 折损率 = 放弃 1 ÷ 通过 2 = 50%。
  assert.equal(g1.subtotal.offerLossRate, 50);
  assert.equal(g1.subtotal.onboardedCount, 0);
  assert.equal(g1.subtotal.retrainCount, 0);

  // 成员标签：不得出现禁用裸露词。
  const tags = g1.members.map((m) => `${m.name}:${m.statusTag}`).sort();
  assert.deepEqual(tags, ["放弃者:放弃入职", "爽约者:爽约", "终审未过者:终审未过", "退营者:退营"]);

  const g2 = ledger.groups.find((g) => g.cohortId === "c2");
  assert.ok(g2);
  assert.equal(g2.subtotal.signedCount, 2);
  assert.equal(g2.subtotal.retrainCount, 1);
  assert.equal(g2.subtotal.onboardedCount, 2);
  assert.equal(g2.subtotal.postOnboardChurnCount, 1);
  const churnMember = g2.members.find((m) => m.teacherId === "n5");
  assert.ok(churnMember);
  assert.equal(churnMember.statusTag, "已离职");

  // 总计。
  assert.equal(ledger.grandTotal.signedCount, 6);
  assert.equal(ledger.grandTotal.examinedCount, 4);
  assert.equal(ledger.grandTotal.passedCount, 4);
  assert.equal(ledger.grandTotal.exitRate, 100);
  assert.equal(ledger.grandTotal.cohortCount, 2);
});

test("buildCohortReconciliationLedger 校长终审不通过与放弃入职的判定细节", () => {
  const { cohorts, teachers } = ledgerFixture();
  const ledger = buildCohortReconciliationLedger({ cohorts, teachers });
  const g1 = ledger.groups.find((g) => g.cohortId === "c1");
  assert.ok(g1);
  const row = g1.rows.find((r) => r.project === "双语故事");
  assert.ok(row);
  assert.equal(row.principalRejectedCount, 1);
  assert.equal(row.offerDeclinedCount, 1);
  // n3 终审不通过但终试通过：仍计入考核通过与分母。
  assert.equal(row.examinedCount, 2);
  assert.equal(row.passedCount, 2);
});

test("buildCohortReconciliationLedger qualityChecks 覆盖三类数据异常", () => {
  const { cohorts, teachers } = fixtureWithAnomalies();
  const ledger = buildCohortReconciliationLedger({ cohorts, teachers });
  const messages = ledger.qualityChecks.map((c) => c.message).join("\n");
  // 1) 已结营期次仍停留在职前培训中。
  assert.ok(ledger.qualityChecks.some((c) => c.severity === "warn" && c.message.includes("停留在职前培训中")));
  // 2) 终试已通过但无审批记录。
  assert.ok(ledger.qualityChecks.some((c) => c.severity === "info" && c.message.includes("终试已通过")));
  // 3) 在岗阶段缺入职日期。
  assert.ok(ledger.qualityChecks.some((c) => c.severity === "warn" && c.message.includes("入职日期待补全")));
  void messages;
});

function fixtureWithAnomalies() {
  const cohorts: LedgerCohortInput[] = [
    cohort({ id: "c1", name: "2026 秋季一期", status: "已结营" }),
  ];
  const teachers: PlanningTeacherInput[] = [
    // 已结营批次仍停留在职前培训中。
    teacher({
      id: "s1", name: "滞留学员", stage: "职前培训中", cohortId: "c1",
      enrollments: [{ id: "e1", cohortId: "c1", round: 1, status: "已入营" }],
    }),
    // 终试通过但停留在营内且无审批记录。
    teacher({
      id: "s2", name: "待流转学员", stage: "职前培训中", cohortId: "c1",
      enrollments: [{ id: "e2", cohortId: "c1", round: 1, status: "已入营" }],
      finalExams: [{ round: 1, cohortId: "c1", result: "通过" }],
    }),
    // 在岗但无入职日期。
    teacher({
      id: "s3", name: "缺日期学员", stage: "项目试用期", cohortId: "c1",
      enrollments: [{ id: "e3", cohortId: "c1", round: 1, status: "完成" }],
      finalExams: [{ round: 1, cohortId: "c1", result: "通过" }],
    }),
  ];
  return { cohorts, teachers };
}

test("buildCohortReconciliationLedger 未参培批次不生成空组，成员按项目分组", () => {
  const cohorts: LedgerCohortInput[] = [
    cohort({ id: "c1", name: "一期" }),
    cohort({ id: "c-empty", name: "空期次" }),
  ];
  const teachers: PlanningTeacherInput[] = [
    teacher({
      id: "m1", name: "成员甲", project: "科学素养", stage: "职前培训中", cohortId: "c1",
      enrollments: [{ id: "e1", cohortId: "c1", round: 1, status: "已入营" }],
    }),
    teacher({
      id: "m2", name: "成员乙", project: "双语故事", stage: "职前培训中", cohortId: "c1",
      enrollments: [{ id: "e2", cohortId: "c1", round: 1, status: "已入营" }],
    }),
  ];
  const ledger = buildCohortReconciliationLedger({ cohorts, teachers });
  assert.equal(ledger.groups.length, 1);
  assert.equal(ledger.groups[0].rows.length, 2);
  // 项目名排序。
  assert.deepEqual(
    ledger.groups[0].rows.map((r) => r.project),
    ["科学素养", "双语故事"]
  );
});

// ---------------------------------------------------------------------------
// CSV 导出
// ---------------------------------------------------------------------------

test("escapeCsvCell 公式注入防护与引号转义", () => {
  assert.equal(escapeCsvCell(null), "");
  assert.equal(escapeCsvCell(undefined), "");
  assert.equal(escapeCsvCell("普通文本"), "普通文本");
  assert.equal(escapeCsvCell("含,逗号"), "\"含,逗号\"");
  assert.equal(escapeCsvCell('含"引号'), "\"含\"\"引号\"");
  assert.equal(escapeCsvCell("含\n换行"), "\"含\n换行\"");
  // 公式注入：以 = + - @ \t \r 开头的内容前置 '，且因已加前缀必须整体加引号。
  assert.equal(escapeCsvCell("=SUM(A1)"), "\"'=SUM(A1)\"");
  assert.equal(escapeCsvCell("+cmd"), "\"'+cmd\"");
  assert.equal(escapeCsvCell("-1"), "\"'-1\"");
  assert.equal(escapeCsvCell("@foo"), "\"'@foo\"");
  assert.equal(escapeCsvCell("\tTAB"), "\"'\tTAB\"");
  assert.equal(escapeCsvCell("\rCR"), "\"'\rCR\"");
  // 前置 ' 后含特殊字符需要整体加引号。
  assert.equal(escapeCsvCell("=a,b"), "\"'=a,b\"");
});

test("formatReconciliationCsv BOM、表头、行数与合计行", () => {
  const { cohorts, teachers } = fixtureWithAnomalies();
  const ledger = buildCohortReconciliationLedger({ cohorts, teachers });
  const csv = formatReconciliationCsv(ledger);
  assert.equal(csv.charCodeAt(0), 0xfeff, "CSV 应以 UTF-8 BOM 开头");
  const lines = csv.split("\n");
  const header = lines[0].slice(1).split(",");
  assert.equal(header.length, 18);
  assert.equal(header[0], "培训期次");
  assert.equal(header[3], "签培");
  assert.equal(header[16], "二培人数");
  // 表头 + 1 个数据行 + 合计行。
  assert.equal(lines.length, 3);
  const last = lines[lines.length - 1];
  assert.ok(last.startsWith("合计"), "最后一行应为合计行");
  assert.ok(!lines.slice(1, -1).some((line) => line.includes("=SUM")), "导出内容不得含公式");
});

test("formatReconciliationCsv scopedCohortId 只导出单个期次并重算合计", () => {
  const { cohorts, teachers } = ledgerFixture();
  const ledger = buildCohortReconciliationLedger({ cohorts, teachers });
  const csv = formatReconciliationCsv(ledger, "c2");
  assert.ok(!csv.includes("2026 秋季一期"));
  assert.ok(csv.includes("2026 秋季二期"));
  const lines = csv.split("\n");
  // 表头 + 二期 2 个项目行（双语故事 + 宝贝素养）+ 合计行。
  assert.equal(lines.length, 4);
  const totalCells = lines[lines.length - 1].split(",");
  assert.equal(totalCells[0], "合计");
  assert.equal(Number(totalCells[3]), 2);
  assert.equal(Number(totalCells[8]), 2);
  assert.equal(Number(totalCells[9]), 2);
});

// ---------------------------------------------------------------------------
// 常量导出
// ---------------------------------------------------------------------------

test("阶段与参培常量与需求约定一致", () => {
  assert.ok(POST_POOL_STAGES.includes("待总监审批"));
  assert.ok(POST_POOL_STAGES.includes("试用期淘汰"));
  assert.ok(!POST_POOL_STAGES.includes("职前培训中"));
  assert.deepEqual([...ATTENDED_ENROLLMENT_STATUSES], ["已入营", "完成", "退营"]);
});
