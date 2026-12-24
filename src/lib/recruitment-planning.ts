import { summarizeHiringTargets, type LeaderTeacher, type ProjectTargetLike } from "./leader-metrics";
import { hasStarted, isCalendarDate } from "./retention";

/**
 * 招聘缺口与参培测算、期次招培对账的纯函数集合。
 * 只做展示层汇总，不改动任何数据；所有比率分母为 0 时返回 null，绝不写成 0%。
 */

// ---------------------------------------------------------------------------
// 类型定义
// ---------------------------------------------------------------------------

export type PlanningEnrollmentLike = {
  id?: string;
  cohortId?: string | null;
  round?: number | null;
  status?: string | null;
  actualArrivalDate?: string | null;
  createdAt?: Date | string | null;
};

export type PlanningFinalExamLike = {
  round?: number | null;
  cohortId?: string | null;
  result?: string | null;
  grade?: string | null;
};

export type PlanningApprovalLike = {
  round?: number | null;
  enrollmentId?: string | null;
  gate?: string | null;
  decision?: string | null;
};

export type PlanningCareerEventLike = {
  kind?: string | null;
  occurredOn?: string | null;
};

export type PlanningTeacherInput = {
  id: string;
  name: string;
  project: string;
  stage: string;
  cohortId?: string | null;
  campStatus?: string | null;
  trainingRound?: number | null;
  onboardDate?: string | null;
  poolExitDate?: string | null;
  finalDecisionStatus?: string | null;
  enrollments?: readonly PlanningEnrollmentLike[] | null;
  finalExams?: readonly PlanningFinalExamLike[] | null;
  admissionApprovals?: readonly PlanningApprovalLike[] | null;
  careerEvents?: readonly PlanningCareerEventLike[] | null;
  churnRecord?: { leaveDate?: string | null } | null;
};

export type LedgerCohortInput = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  mode?: string | null;
  projectsJson?: string | null;
};

export type GapEnrollmentRow = {
  project: string;
  targetCount: number;
  actualOnboarded: number;
  gap: number;
  signedCount: number;
  enrolledCount: number;
  examinedCount: number;
  passedCount: number;
  /** 出池率（0-1），无考核记录时为 null。 */
  exitRate: number | null;
  /** 出池率百分数（保留 1 位小数），无考核记录时为 null。 */
  exitRatePct: number | null;
  /** 预期参培人数 = ⌈岗位缺口 ÷ 出池率⌉；缺口为 0 时为 0，缺口>0 且出池率未知时为 null。 */
  expectedTrainees: number | null;
};

export type GapEnrollmentTotals = {
  totalTarget: number;
  totalActualOnboarded: number;
  totalGap: number;
  totalSigned: number;
  totalEnrolled: number;
  totalExamined: number;
  totalPassed: number;
  /** 加权出池率 = 通过合计 ÷ 考核合计（0-1）。 */
  weightedExitRate: number | null;
  weightedExitRatePct: number | null;
  totalExpectedTrainees: number | null;
};

export type GapEnrollmentPlan = {
  fiscalYear: number;
  asOf: string;
  rows: GapEnrollmentRow[];
  totals: GapEnrollmentTotals;
};

export type ReconciliationMember = {
  teacherId: string;
  name: string;
  project: string;
  stage: string;
  round: number;
  statusTag: string;
};

export type CohortReconciliationCounts = {
  signedCount: number;
  preQuitCount: number;
  preQuitRate: number | null;
  attendedCount: number;
  postQuitCount: number;
  examinedCount: number;
  passedCount: number;
  /** 出池率百分数（保留 1 位小数），分母为 0 时为 null。 */
  exitRate: number | null;
  principalRejectedCount: number;
  offerDeclinedCount: number;
  offerLossRate: number | null;
  onboardedCount: number;
  postOnboardChurnCount: number;
  retrainCount: number;
};

export type CohortReconciliationRow = CohortReconciliationCounts & {
  cohortId: string;
  cohortName: string;
  startDate: string;
  endDate: string;
  cohortStatus: string;
  project: string;
  members: ReconciliationMember[];
};

export type CohortReconciliationSubtotal = CohortReconciliationCounts;

export type CohortReconciliationGroup = {
  cohortId: string;
  cohortName: string;
  startDate: string;
  endDate: string;
  cohortStatus: string;
  mode: string | null;
  subtotal: CohortReconciliationSubtotal;
  rows: CohortReconciliationRow[];
  members: ReconciliationMember[];
};

export type CohortReconciliationGrandTotal = CohortReconciliationCounts & {
  cohortCount: number;
};

export type ReconciliationQualityCheck = {
  severity: "warn" | "info";
  cohortName: string;
  message: string;
};

export type CohortReconciliationLedger = {
  groups: CohortReconciliationGroup[];
  grandTotal: CohortReconciliationGrandTotal;
  qualityChecks: ReconciliationQualityCheck[];
};

// ---------------------------------------------------------------------------
// 公共常量与小工具
// ---------------------------------------------------------------------------

/** 已离开培训池、进入录用流转及之后的所有阶段。 */
export const POST_POOL_STAGES: readonly string[] = [
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
  "已放弃入职",
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  "短期离职",
  "常规离职",
  "试用期淘汰",
];

/** 视为实际参培（报到过）的报名状态。 */
export const ATTENDED_ENROLLMENT_STATUSES: readonly string[] = ["已入营", "完成", "退营"];

/** 已入职或等待办理入职的阶段（含已离开的在职档案）。 */
const ONBOARDED_OR_PENDING_STAGES: readonly string[] = [
  "待入职",
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  "短期离职",
  "常规离职",
  "试用期淘汰",
];

const CLOSED_COHORT_STATUSES = new Set(["已结营", "已结束"]);

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function safeRound(value: unknown, fallback = 1): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}

function pctOf(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return round1((numerator / denominator) * 100);
}

// ---------------------------------------------------------------------------
// 缺口反推参培测算
// ---------------------------------------------------------------------------

/**
 * 预期参培人数：
 * - 缺口缺失 / 非正数 → 0；
 * - 出池率未知（无考核记录）或非正数 → null（页面显示 —，绝不用 0 误导）；
 * - 否则 ⌈缺口 ÷ 出池率⌉。
 */
export function calcExpectedTrainees(gap: number, exitRate: number | null): number | null {
  if (!Number.isFinite(gap) || gap <= 0) return 0;
  if (exitRate === null || !Number.isFinite(exitRate) || exitRate <= 0) return null;
  return Math.ceil(gap / exitRate);
}

/**
 * 按项目汇总岗位缺口、签培 / 参培 / 考核 / 出池人数，并反推预期参培。
 * 岗位目标与缺口复用经营看板的年度目标汇总，保证两边数字完全一致。
 */
export function buildGapEnrollmentPlan(params: {
  projects: string[];
  teachers: PlanningTeacherInput[];
  targets: ProjectTargetLike[];
  fiscalYear: number;
  today: string;
}): GapEnrollmentPlan {
  const teachers = Array.isArray(params.teachers) ? params.teachers : [];
  const targets = Array.isArray(params.targets) ? params.targets : [];
  const fiscalYear = params.fiscalYear;
  const today = params.today;

  const summary = summarizeHiringTargets(
    teachers as unknown as LeaderTeacher[],
    targets,
    fiscalYear,
    today
  );
  const summaryByProject = new Map(summary.projects.map((row) => [row.project, row]));

  // 与经营看板保持一致：没有年度目标行的项目，缺口按 0 展示，但已入职人数仍按实际档案统计。
  const year = String(fiscalYear);
  const actualOnboardedFallback = new Map<string, number>();
  for (const teacher of teachers) {
    if (!hasStarted(
      {
        stage: teacher.stage,
        onboardDate: typeof teacher.onboardDate === "string" ? teacher.onboardDate : null,
        churnRecord: teacher.churnRecord ? { leaveDate: teacher.churnRecord.leaveDate ?? "" } : null,
      },
      today
    )) continue;
    if (!teacher.onboardDate || !isCalendarDate(teacher.onboardDate) || !teacher.onboardDate.startsWith(year)) {
      continue;
    }
    actualOnboardedFallback.set(teacher.project, (actualOnboardedFallback.get(teacher.project) ?? 0) + 1);
  }

  const rows: GapEnrollmentRow[] = [];
  for (const project of params.projects) {
    const projectTeachers = teachers.filter((t) => t && t.project === project);
    const seenIds = new Set<string>();
    let signedCount = 0;
    let enrolledCount = 0;
    let examinedCount = 0;
    let passedCount = 0;
    for (const teacher of projectTeachers) {
      if (seenIds.has(teacher.id)) continue;
      seenIds.add(teacher.id);
      signedCount += 1;

      const enrollments = Array.isArray(teacher.enrollments) ? teacher.enrollments : [];
      const attended = enrollments.some((e) =>
        ATTENDED_ENROLLMENT_STATUSES.includes(String(e?.status ?? ""))
      );
      const allNoShow =
        enrollments.length > 0 && enrollments.every((e) => String(e?.status ?? "") === "爽约");
      if (
        attended ||
        (teacher.stage !== "待入营" && teacher.campStatus !== "爽约未到" && !allNoShow)
      ) {
        enrolledCount += 1;
      }

      const finalExams = Array.isArray(teacher.finalExams) ? teacher.finalExams : [];
      const inPostPool = POST_POOL_STAGES.includes(teacher.stage);
      if (finalExams.length > 0 || inPostPool) examinedCount += 1;
      if (inPostPool || finalExams.some((ex) => String(ex?.result ?? "") === "通过")) {
        passedCount += 1;
      }
    }

    const hiringRow = summaryByProject.get(project);
    const targetCount = hiringRow?.targetCount ?? 0;
    const actualOnboarded =
      hiringRow?.actualOnboarded ?? actualOnboardedFallback.get(project) ?? 0;
    const gap = hiringRow?.gap ?? 0;
    const exitRate = examinedCount > 0 ? passedCount / examinedCount : null;
    rows.push({
      project,
      targetCount,
      actualOnboarded,
      gap,
      signedCount,
      enrolledCount,
      examinedCount,
      passedCount,
      exitRate,
      exitRatePct: exitRate === null ? null : round1(exitRate * 100),
      expectedTrainees: calcExpectedTrainees(gap, exitRate),
    });
  }

  const totalTarget = rows.reduce((sum, row) => sum + row.targetCount, 0);
  const totalActualOnboarded = rows.reduce((sum, row) => sum + row.actualOnboarded, 0);
  const totalGap = rows.reduce((sum, row) => sum + row.gap, 0);
  const totalSigned = rows.reduce((sum, row) => sum + row.signedCount, 0);
  const totalEnrolled = rows.reduce((sum, row) => sum + row.enrolledCount, 0);
  const totalExamined = rows.reduce((sum, row) => sum + row.examinedCount, 0);
  const totalPassed = rows.reduce((sum, row) => sum + row.passedCount, 0);
  const weightedExitRate = totalExamined > 0 ? totalPassed / totalExamined : null;

  let expectedSum = 0;
  let anyPositiveExpected = false;
  let anyGapWithoutRate = false;
  for (const row of rows) {
    if (row.expectedTrainees !== null) {
      expectedSum += row.expectedTrainees;
      if (row.expectedTrainees > 0) anyPositiveExpected = true;
    } else if (row.gap > 0) {
      anyGapWithoutRate = true;
    }
  }
  const totalExpectedTrainees = anyPositiveExpected || !anyGapWithoutRate ? expectedSum : null;

  return {
    fiscalYear,
    asOf: today,
    rows,
    totals: {
      totalTarget,
      totalActualOnboarded,
      totalGap,
      totalSigned,
      totalEnrolled,
      totalExamined,
      totalPassed,
      weightedExitRate,
      weightedExitRatePct: weightedExitRate === null ? null : round1(weightedExitRate * 100),
      totalExpectedTrainees,
    },
  };
}

// ---------------------------------------------------------------------------
// 期次 × 项目招培对账台账
// ---------------------------------------------------------------------------

type MemberFlags = {
  isCurrent: boolean;
  hasEnrollmentHere: boolean;
  preQuit: boolean;
  attended: boolean;
  postQuit: boolean;
  examined: boolean;
  passed: boolean;
  principalRejected: boolean;
  declined: boolean;
  onboarded: boolean;
  churned: boolean;
  retrain: boolean;
  round: number;
};

function memberFlags(teacher: PlanningTeacherInput, cohortId: string): MemberFlags | null {
  const enrollments = Array.isArray(teacher.enrollments) ? teacher.enrollments : [];
  const matching = enrollments.filter((e) => String(e?.cohortId ?? "") === cohortId);
  const isCurrent = String(teacher.cohortId ?? "") === cohortId;
  if (matching.length === 0 && !isCurrent) return null;

  const roundsHere = new Set<number>(matching.map((e) => safeRound(e?.round)));
  if (matching.length === 0 && isCurrent) roundsHere.add(safeRound(teacher.trainingRound));
  const enrollmentIds = new Set(
    matching.map((e) => String(e?.id ?? "")).filter((value) => value.length > 0)
  );

  const examMatches = (ex: PlanningFinalExamLike): boolean => {
    if (String(ex?.cohortId ?? "") === cohortId) return true;
    if (ex?.cohortId) return false;
    return roundsHere.has(safeRound(ex?.round));
  };

  const finalExams = Array.isArray(teacher.finalExams) ? teacher.finalExams : [];
  const approvals = Array.isArray(teacher.admissionApprovals) ? teacher.admissionApprovals : [];
  const careerEvents = Array.isArray(teacher.careerEvents) ? teacher.careerEvents : [];
  const inPostPool = POST_POOL_STAGES.includes(teacher.stage);

  const preQuit =
    matching.some((e) => String(e?.status ?? "") === "爽约") ||
    (matching.length === 0 && teacher.campStatus === "爽约未到");
  const attended =
    matching.some((e) => ATTENDED_ENROLLMENT_STATUSES.includes(String(e?.status ?? ""))) ||
    (matching.length === 0 && teacher.stage !== "待入营" && teacher.campStatus !== "爽约未到");
  const postQuit = matching.some((e) => String(e?.status ?? "") === "退营");
  const examined = finalExams.some(examMatches) || (isCurrent && inPostPool);
  const passed =
    finalExams.some((ex) => examMatches(ex) && String(ex?.result ?? "") === "通过") ||
    (isCurrent && inPostPool);
  const approvalMatches = (a: PlanningApprovalLike): boolean => {
    const enrollmentId = String(a?.enrollmentId ?? "");
    if (enrollmentId) return enrollmentIds.has(enrollmentId);
    return roundsHere.has(safeRound(a?.round));
  };
  const principalRejected = approvals.some(
    (a) =>
      String(a?.gate ?? "") === "principal" &&
      String(a?.decision ?? "") === "不通过" &&
      approvalMatches(a)
  );
  // 放弃入职只计入当前批次，避免二培跨批次重复计数。
  const declined =
    (teacher.stage === "已放弃入职" && isCurrent) ||
    (isCurrent && careerEvents.some((ev) => String(ev?.kind ?? "") === "放弃入职"));
  const onboarded = isCurrent && ONBOARDED_OR_PENDING_STAGES.includes(teacher.stage);
  const churned = isCurrent && Boolean(teacher.churnRecord);
  const retrain = matching.length
    ? matching.some((e) => safeRound(e?.round) >= 2)
    : safeRound(teacher.trainingRound) >= 2;
  const round = matching.length
    ? Math.max(...matching.map((e) => safeRound(e?.round)))
    : safeRound(teacher.trainingRound);

  return {
    isCurrent,
    hasEnrollmentHere: matching.length > 0,
    preQuit,
    attended,
    postQuit,
    examined,
    passed,
    principalRejected,
    declined,
    onboarded,
    churned,
    retrain,
    round,
  };
}

function statusTagFor(teacher: PlanningTeacherInput, flags: MemberFlags): string {
  if (flags.churned) return "已离职";
  if (teacher.stage === "已放弃入职") return "放弃入职";
  if (flags.principalRejected) return "终审未过";
  if (flags.preQuit) return "爽约";
  if (flags.postQuit) return "退营";
  switch (teacher.stage) {
    case "待入营":
      return "待入营";
    case "待总监审批":
    case "待人力核验":
    case "待校长终审":
      return "审批中";
    case "职前培训中":
    case "二培待分班":
      return "在培";
    case "待入职":
      return "待入职";
    case "岗前培训中":
    case "项目试用期":
    case "独立阶段":
      return "在岗";
    case "职前淘汰":
      return "未通过";
    default:
      return teacher.stage;
  }
}

function sumCounts(rows: CohortReconciliationCounts[]): CohortReconciliationSubtotal {
  const sum = (pick: (row: CohortReconciliationCounts) => number) =>
    rows.reduce((total, row) => total + pick(row), 0);
  const signedCount = sum((r) => r.signedCount);
  const preQuitCount = sum((r) => r.preQuitCount);
  const attendedCount = sum((r) => r.attendedCount);
  const postQuitCount = sum((r) => r.postQuitCount);
  const examinedCount = sum((r) => r.examinedCount);
  const passedCount = sum((r) => r.passedCount);
  const principalRejectedCount = sum((r) => r.principalRejectedCount);
  const offerDeclinedCount = sum((r) => r.offerDeclinedCount);
  const onboardedCount = sum((r) => r.onboardedCount);
  const postOnboardChurnCount = sum((r) => r.postOnboardChurnCount);
  const retrainCount = sum((r) => r.retrainCount);
  return {
    signedCount,
    preQuitCount,
    preQuitRate: pctOf(preQuitCount, signedCount),
    attendedCount,
    postQuitCount,
    examinedCount,
    passedCount,
    exitRate: pctOf(passedCount, examinedCount),
    principalRejectedCount,
    offerDeclinedCount,
    offerLossRate: pctOf(offerDeclinedCount, passedCount),
    onboardedCount,
    postOnboardChurnCount,
    retrainCount,
  };
}

function buildQualityChecks(
  cohorts: LedgerCohortInput[],
  teachers: PlanningTeacherInput[]
): ReconciliationQualityCheck[] {
  const checks: ReconciliationQualityCheck[] = [];
  const cohortNameById = new Map(cohorts.map((c) => [c.id, c.name]));
  const nameFor = (teacher: PlanningTeacherInput): string =>
    (teacher.cohortId && cohortNameById.get(teacher.cohortId)) || "未分批次";

  // 1) 已结营期次仍有学员停留在职前培训中。
  for (const cohort of cohorts) {
    if (!CLOSED_COHORT_STATUSES.has(cohort.status)) continue;
    const stuck = teachers.filter(
      (t) => String(t?.cohortId ?? "") === cohort.id && t.stage === "职前培训中"
    );
    if (!stuck.length) continue;
    if (checks.length < 60) {
      const names = stuck.slice(0, 3).map((t) => t.name).join("、");
      checks.push({
        severity: "warn",
        cohortName: cohort.name,
        message: `${cohort.name} 已结营，仍有 ${stuck.length} 名学员停留在职前培训中（${names}${stuck.length > 3 ? " 等" : ""}），请核对流转状态。`,
      });
    }
  }

  // 2) 终试已通过但仍停留在营内，且该轮没有审批记录。
  const approvalMissingLimit = 20;
  let approvalMissingEmitted = 0;
  for (const teacher of teachers) {
    if (!["待入营", "职前培训中", "二培待分班"].includes(teacher.stage)) continue;
    const finalExams = Array.isArray(teacher.finalExams) ? teacher.finalExams : [];
    const passedRounds = new Set(
      finalExams.filter((ex) => String(ex?.result ?? "") === "通过").map((ex) => safeRound(ex?.round))
    );
    if (passedRounds.size === 0) continue;
    const approvals = Array.isArray(teacher.admissionApprovals) ? teacher.admissionApprovals : [];
    const hasApprovalForRound = approvals.some((a) => passedRounds.has(safeRound(a?.round)));
    if (hasApprovalForRound) continue;
    if (approvalMissingEmitted >= approvalMissingLimit) continue;
    approvalMissingEmitted += 1;
    checks.push({
      severity: "info",
      cohortName: nameFor(teacher),
      message: `${teacher.name} 终试已通过，仍停留在${teacher.stage}，且该轮没有审批记录，请确认是否已发起录用流转。`,
    });
  }

  // 3) 已进入在岗阶段但入职日期缺失。
  const onboardDateLimit = 20;
  let onboardDateEmitted = 0;
  for (const teacher of teachers) {
    if (!["岗前培训中", "项目试用期", "独立阶段"].includes(teacher.stage)) continue;
    if (teacher.onboardDate) continue;
    if (onboardDateEmitted >= onboardDateLimit) continue;
    onboardDateEmitted += 1;
    checks.push({
      severity: "warn",
      cohortName: nameFor(teacher),
      message: `${teacher.name} 已进入${teacher.stage}，但入职日期待补全，会影响缺口与留存统计。`,
    });
  }

  return checks;
}

/**
 * 期次 × 项目招培对账台账：按培训期次（开始日期倒序）分组，组内按项目拆行，
 * 数字全部由明细自动汇总；没有任何成员的期次不输出空行。
 */
export function buildCohortReconciliationLedger(params: {
  cohorts: LedgerCohortInput[];
  teachers: PlanningTeacherInput[];
}): CohortReconciliationLedger {
  const cohorts = Array.isArray(params.cohorts) ? [...params.cohorts] : [];
  const teachers = Array.isArray(params.teachers) ? params.teachers : [];

  const sortedCohorts = cohorts.sort((a, b) =>
    b.startDate.localeCompare(a.startDate) || b.name.localeCompare(a.name, "zh-CN")
  );

  const groups: CohortReconciliationGroup[] = [];
  for (const cohort of sortedCohorts) {
    const memberEntries: Array<{ teacher: PlanningTeacherInput; flags: MemberFlags }> = [];
    for (const teacher of teachers) {
      const flags = memberFlags(teacher, cohort.id);
      if (flags) memberEntries.push({ teacher, flags });
    }
    if (memberEntries.length === 0) continue;

    const projectNames = Array.from(
      new Set(memberEntries.map((entry) => entry.teacher.project).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, "zh-CN"));

    const rows: CohortReconciliationRow[] = projectNames.map((project) => {
      const subset = memberEntries.filter((entry) => entry.teacher.project === project);
      const members: ReconciliationMember[] = subset.map(({ teacher, flags }) => ({
        teacherId: teacher.id,
        name: teacher.name,
        project: teacher.project,
        stage: teacher.stage,
        round: flags.round,
        statusTag: statusTagFor(teacher, flags),
      }));
      const row: CohortReconciliationRow = {
        cohortId: cohort.id,
        cohortName: cohort.name,
        startDate: cohort.startDate,
        endDate: cohort.endDate,
        cohortStatus: cohort.status,
        project,
        signedCount: subset.length,
        preQuitCount: subset.filter((e) => e.flags.preQuit).length,
        preQuitRate: null,
        attendedCount: subset.filter((e) => e.flags.attended).length,
        postQuitCount: subset.filter((e) => e.flags.postQuit).length,
        examinedCount: subset.filter((e) => e.flags.examined).length,
        passedCount: subset.filter((e) => e.flags.passed).length,
        exitRate: null,
        principalRejectedCount: subset.filter((e) => e.flags.principalRejected).length,
        offerDeclinedCount: subset.filter((e) => e.flags.declined).length,
        offerLossRate: null,
        onboardedCount: subset.filter((e) => e.flags.onboarded).length,
        postOnboardChurnCount: subset.filter((e) => e.flags.churned).length,
        retrainCount: subset.filter((e) => e.flags.retrain).length,
        members,
      };
      row.preQuitRate = pctOf(row.preQuitCount, row.signedCount);
      row.exitRate = pctOf(row.passedCount, row.examinedCount);
      row.offerLossRate = pctOf(row.offerDeclinedCount, row.passedCount);
      return row;
    });

    groups.push({
      cohortId: cohort.id,
      cohortName: cohort.name,
      startDate: cohort.startDate,
      endDate: cohort.endDate,
      cohortStatus: cohort.status,
      mode: cohort.mode ?? null,
      subtotal: sumCounts(rows),
      rows,
      members: rows.flatMap((row) => row.members),
    });
  }

  const grandBase = sumCounts(groups.map((group) => group.subtotal));
  const grandTotal: CohortReconciliationGrandTotal = {
    ...grandBase,
    cohortCount: groups.length,
  };

  return {
    groups,
    grandTotal,
    qualityChecks: buildQualityChecks(sortedCohorts, teachers),
  };
}

// ---------------------------------------------------------------------------
// CSV 导出
// ---------------------------------------------------------------------------

/**
 * CSV 单元格清洗：
 * - null/undefined 输出空串；
 * - 以 = + - @ 制表符 回车 开头的内容前置 ' 防止公式注入；
 * - 含逗号 / 引号 / 换行或已加防注入前缀时用双引号包裹，内部引号转成两个。
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  let prefixed = false;
  if (/^[=+\-@\t\r]/.test(text) || /^[=+\-@]/.test(text.trimStart())) {
    text = `'${text}`;
    prefixed = true;
  }
  if (prefixed || /[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

const CSV_COLUMNS = [
  "培训期次",
  "培训日期",
  "项目",
  "签培",
  "开营前未到",
  "开营前未到率",
  "参培",
  "开营后退出",
  "参加考核",
  "通过考核",
  "终审未过",
  "放弃入职",
  "Offer折损率",
  "入职含待入职",
  "入职后离职",
  "考核出池率",
  "二培人数",
  "入职与待入职名单",
] as const;

function rateText(rate: number | null): string {
  return rate === null ? "" : `${rate}%`;
}

/**
 * 导出期次招培对账 CSV（UTF-8 BOM 开头，含合计行；比率由合计行重新计算）。
 * scopedCohortId 存在时只导出该期次。
 */
export function formatReconciliationCsv(
  ledger: CohortReconciliationLedger,
  scopedCohortId?: string
): string {
  const groups = scopedCohortId
    ? ledger.groups.filter((group) => group.cohortId === scopedCohortId)
    : ledger.groups;

  const lines: string[] = [CSV_COLUMNS.map((column) => escapeCsvCell(column)).join(",")];

  for (const group of groups) {
    for (const row of group.rows) {
      const onboardListNames = row.members
        .filter((member) => member.statusTag === "在岗" || member.statusTag === "待入职")
        .map((member) => member.name);
      lines.push(
        [
          group.cohortName,
          `${group.startDate}~${group.endDate}`,
          row.project,
          row.signedCount,
          row.preQuitCount,
          rateText(row.preQuitRate),
          row.attendedCount,
          row.postQuitCount,
          row.examinedCount,
          row.passedCount,
          row.principalRejectedCount,
          row.offerDeclinedCount,
          rateText(row.offerLossRate),
          row.onboardedCount,
          row.postOnboardChurnCount,
          rateText(row.exitRate),
          row.retrainCount,
          onboardListNames.join("、"),
        ]
          .map((cell) => escapeCsvCell(cell))
          .join(",")
      );
    }
  }

  const totals = sumCounts(
    groups.flatMap((group) => group.rows.map((row) => row as CohortReconciliationCounts))
  );
  lines.push(
    [
      "合计",
      "",
      "",
      totals.signedCount,
      totals.preQuitCount,
      rateText(totals.preQuitRate),
      totals.attendedCount,
      totals.postQuitCount,
      totals.examinedCount,
      totals.passedCount,
      totals.principalRejectedCount,
      totals.offerDeclinedCount,
      rateText(totals.offerLossRate),
      totals.onboardedCount,
      totals.postOnboardChurnCount,
      rateText(totals.exitRate),
      totals.retrainCount,
      "",
    ]
      .map((cell) => escapeCsvCell(cell))
      .join(",")
  );

  const bom = String.fromCharCode(0xfeff);
  return bom + lines.join("\n");
}
