import assert from "node:assert/strict";
import test from "node:test";
import { summarizeFunnelMetrics, FUNNEL_UNITS } from "../src/lib/funnel-metrics";
import {
  MIN_GROUP_SIZE,
  SAFE_ANALYTICS_DIMENSIONS,
  SAFE_DIMENSION_WHITELIST,
  checkDualSideSample,
  extractSafeDimension,
  isSafeAnalyticsDimension,
  resolveAnalyticsPopulation,
} from "../src/lib/analytics-population";
import {
  summarizeMetricRatesSplit,
  summarizeQualityAndRenewal,
  type LeaderTeacher,
} from "../src/lib/leader-metrics";
import {
  buildStaffGrowthExtras,
  buildTeacherGrowthBoard,
  isOwnTeacherProfileViewer,
  isNewTeacherOnlyViewer,
  sanitizeTeacherProfileForNewTeacher,
  type TeacherGrowthBoardInput,
} from "../src/lib/teacher-growth-board";
import { DEFAULT_RUBRIC_T3_INSPECTION } from "../src/lib/rubric-template";

const TODAY = "2026-12-23";

test("漏斗三口径：去重教师/有效报名/培训轮次严格区分，请假调期与二培不重复计人", () => {
  const teachers = [
    {
      id: "t1",
      project: "双语故事",
      stage: "项目试用期",
      onboardDate: "2026-01-10",
      enrollments: [
        { cohortId: "c1", round: 1, status: "请假调期", actualArrivalDate: null },
        { cohortId: "c1", round: 2, status: "已入营", actualArrivalDate: "2026-02-01" },
      ],
    },
    {
      id: "t2",
      project: "双语故事",
      stage: "已放弃入职",
      finalDecisionStatus: "通过",
      enrollments: [
        { cohortId: "c1", round: 1, status: "完成", actualArrivalDate: "2026-02-02" },
      ],
    },
    {
      id: "t3",
      project: "双语故事",
      stage: "独立阶段",
      onboardDate: "2025-12-01",
      probationReview: { status: "已锁定", approvedAt: "2026-03-01" },
      enrollments: [
        { cohortId: "c0", round: 1, status: "完成", actualArrivalDate: "2025-11-01" },
      ],
    },
    {
      id: "t4",
      project: "双语故事",
      stage: "职前培训中",
      enrollments: [
        { cohortId: "c1", round: 1, status: "爽约", actualArrivalDate: null },
      ],
    },
    { id: "t5", project: "双语故事", stage: "待入营" },
    {
      id: "t6",
      project: "双语故事",
      stage: "待入职",
      finalDecisionStatus: "通过",
      enrollments: [
        { cohortId: "c1", round: 1, status: "已入营", actualArrivalDate: "2026-02-10" },
      ],
    },
  ];

  const summary = summarizeFunnelMetrics(teachers, { today: TODAY });
  assert.equal(summary.unit, "unique_teachers");
  assert.deepEqual(summary.stages.map((s) => [s.label, s.count]), [
    ["签培", 6],
    ["入培", 4],
    ["出池", 3],
    ["入职", 2],
    ["稳定", 1],
  ]);
  // 已放弃入职单独列出，不混入出池与入职
  assert.equal(summary.withdrawn.count, 1);
  assert.equal(summary.counts.unique_teachers.withdrawn, 1);
  assert.equal(summary.counts.unique_teachers.pool_exit, 3);

  // 三口径切换：同一批人，有效报名数（含请假调期与二培两条报名）为 7，培训轮次同样 2 轮
  assert.deepEqual(FUNNEL_UNITS, ["unique_teachers", "active_enrollments", "training_rounds"]);
  assert.equal(summary.counts.unique_teachers.sign, 6);
  assert.equal(summary.counts.unique_teachers.enroll, 4);
  assert.equal(summary.counts.active_enrollments.sign, 7);
  assert.equal(summary.counts.active_enrollments.enroll, 4);
  assert.equal(summary.counts.training_rounds.sign, 7);
  // 只有实际到场的轮次计入入培轮次：请假调期不计入
  assert.equal(summary.counts.training_rounds.enroll, 4);

  const active = summarizeFunnelMetrics(teachers, { today: TODAY, unit: "active_enrollments" });
  assert.equal(active.unit, "active_enrollments");
  assert.equal(active.stages.find((s) => s.key === "sign")?.count, 7);
  const rounds = summarizeFunnelMetrics(teachers, { today: TODAY, unit: "training_rounds" });
  assert.equal(rounds.stages.find((s) => s.key === "sign")?.count, 7);

  assert.equal(summary.rates.unique_teachers.sign_to_enroll, 66.7);
  assert.equal(summary.rates.unique_teachers.enroll_to_pool_exit, 75);
  assert.equal(summary.rates.unique_teachers.pool_exit_to_onboard, 66.7);
  assert.equal(summary.rates.unique_teachers.onboard_to_stable, 50);

  // 零分母返回 null，绝不写成 0%
  const empty = summarizeFunnelMetrics([], { today: TODAY });
  assert.equal(empty.rates.unique_teachers.sign_to_enroll, null);
  assert.equal(empty.rates.unique_teachers.enroll_to_pool_exit, null);
  assert.equal(empty.rates.unique_teachers.onboard_to_stable, null);
  const signOnly = summarizeFunnelMetrics(
    [{ id: "only", stage: "待入营" }],
    { today: TODAY }
  );
  assert.equal(signOnly.counts.unique_teachers.sign, 1);
  assert.equal(signOnly.counts.unique_teachers.enroll, 0);
  assert.equal(signOnly.rates.unique_teachers.sign_to_enroll, 0);
  assert.equal(signOnly.rates.unique_teachers.enroll_to_pool_exit, null);
});

test("入培只认真实报到日期，绝不用 createdAt 伪造历史日期", () => {
  const teachers = [
    {
      id: "legacy",
      stage: "职前培训中",
      createdAt: "2026-01-01",
      enrollments: [
        {
          cohortId: "c1",
          round: 1,
          status: "已入营",
          actualArrivalDate: null,
          createdAt: "2026-01-02",
        },
      ],
    },
  ];
  const noDateFilter = summarizeFunnelMetrics(teachers, { today: TODAY });
  assert.equal(noDateFilter.counts.unique_teachers.enroll, 1);
  const withDateFilter = summarizeFunnelMetrics(teachers, {
    today: TODAY,
    startDate: "2026-01-01",
    endDate: "2026-12-31",
  });
  // 缺少 actualArrivalDate 时不得用 createdAt 冒充入培日期
  assert.equal(withDateFilter.counts.unique_teachers.enroll, 0);
});

test("统一分析人群 resolveAnalyticsPopulation 与 MIN_GROUP_SIZE=5 双边保护", () => {
  assert.equal(MIN_GROUP_SIZE, 5);
  assert.equal(checkDualSideSample(5, 8), false);
  assert.equal(checkDualSideSample(5, 9), false);
  assert.equal(checkDualSideSample(5, 10), true);
  assert.equal(checkDualSideSample(4, 10), false);
  assert.equal(checkDualSideSample(6, 10), false);
  assert.equal(checkDualSideSample(6, 11), true);
  assert.equal(checkDualSideSample(0, 0), false);

  assert.equal(SAFE_ANALYTICS_DIMENSIONS.length, 5);
  assert.deepEqual([...SAFE_DIMENSION_WHITELIST], [
    "project",
    "education",
    "schoolTag",
    "channel",
    "onboardQuarter",
  ]);
  assert.equal(isSafeAnalyticsDimension("project"), true);
  assert.equal(isSafeAnalyticsDimension("judgeComment"), false);
  assert.equal(extractSafeDimension({ onboardDate: "2026-02-15" }, "onboardQuarter"), "2026 Q1");

  const teachers = [
    {
      id: "a",
      project: "双语故事",
      cohortId: "c1",
      stage: "项目试用期",
      onboardDate: "2026-01-10",
      createdAt: "2025-12-01",
      education: "本科",
    },
    {
      id: "b",
      project: "双语故事",
      cohortId: "c1",
      stage: "独立阶段",
      onboardDate: "2026-03-01",
      createdAt: "2025-12-02",
    },
    {
      id: "c",
      project: "科学素养",
      cohortId: "c2",
      stage: "待入职",
      onboardDate: null,
      createdAt: "2026-02-01",
    },
    {
      id: "d",
      project: "科学素养",
      cohortId: "c2",
      stage: "职前淘汰",
      onboardDate: null,
      createdAt: "2026-02-02",
    },
  ];

  const byProject = resolveAnalyticsPopulation(teachers, { project: "双语故事" });
  assert.equal(byProject.length, 2);
  assert.equal(byProject.teachers.length, 2);
  assert.equal(byProject.totalCount, 4);
  assert.deepEqual(byProject.map((t) => t.id), ["a", "b"]);

  const byCohort = resolveAnalyticsPopulation(teachers, { cohortId: "c2" });
  assert.deepEqual(byCohort.map((t) => t.id), ["c", "d"]);

  const byDate = resolveAnalyticsPopulation(teachers, {
    startDate: "2026-02-01",
    endDate: "2026-03-31",
  });
  assert.deepEqual(byDate.map((t) => t.id), ["b", "c", "d"]);

  const allOnboarded = resolveAnalyticsPopulation(teachers, { scope: "all_onboarded" });
  assert.deepEqual(allOnboarded.map((t) => t.id), ["a", "b"]);
  const closedOnly = resolveAnalyticsPopulation(teachers, { scope: "closed_only" });
  assert.deepEqual(closedOnly.map((t) => t.id), ["b"]);
  const fullLifecycle = resolveAnalyticsPopulation(teachers, { scope: "full_lifecycle" });
  assert.deepEqual(fullLifecycle.map((t) => t.id), ["a", "b", "d"]);

  const combined = resolveAnalyticsPopulation(teachers, {
    project: "科学素养",
    cohortId: "c2",
    startDate: "2026-02-01",
    scope: "full_lifecycle",
  });
  assert.deepEqual(combined.map((t) => t.id), ["d"]);
});

test("经营指标严格分离加权率与教师平均率，并并列返回课检达标与续班表现", () => {
  const teachers: LeaderTeacher[] = [
    {
      id: "t1",
      project: "双语故事",
      stage: "独立阶段",
      onboardDate: "2026-01-01",
      teachingMetrics: [
        {
          period: "2026-11",
          trialCount: 10,
          trialBase: 100,
          trialConversionRate: 10,
          renewalCount: 1,
          renewalBase: 100,
          renewalRate: 1,
          longRenewalRate: 1,
          longRenewalCount: 1,
          longRenewalBase: 100,
          shortToLongRate: 20,
          classCount: 3,
          campusCount: 2,
        },
      ],
    },
    {
      id: "t2",
      project: "双语故事",
      stage: "独立阶段",
      onboardDate: "2026-02-01",
      teachingMetrics: [
        {
          period: "2026-11",
          trialCount: 9,
          trialBase: 10,
          trialConversionRate: 90,
          renewalCount: 9,
          renewalBase: 10,
          renewalRate: 90,
          longRenewalRate: 90,
          longRenewalCount: 9,
          longRenewalBase: 10,
          shortToLongRate: 80,
          classCount: 1,
          campusCount: 1,
        },
      ],
    },
    {
      // 未入职与无机会样本不参与分母
      id: "t3",
      project: "双语故事",
      stage: "待入职",
      onboardDate: null,
      teachingMetrics: [{ period: "2026-11", trialCount: 5, trialBase: 5, trialConversionRate: 100 }],
    },
  ];

  const split = summarizeMetricRatesSplit(teachers, TODAY);
  const trial = split.trialConversionRate;
  assert.equal(trial.sampleSize, 2);
  assert.equal(trial.weightedRate, 17.3); // (10+9)/(100+10)=17.27%
  assert.equal(trial.teacherAverageRate, 50); // (10+90)/2
  assert.notEqual(trial.weightedRate, trial.teacherAverageRate);

  const renewal = split.renewalRate;
  assert.equal(renewal.sampleSize, 2);
  assert.equal(renewal.weightedRate, 9.1);
  assert.equal(renewal.teacherAverageRate, 45.5);

  const longRenewal = split.longRenewalRate;
  assert.equal(longRenewal.sampleSize, 2);
  assert.equal(longRenewal.weightedRate, 9.1);
  assert.equal(longRenewal.teacherAverageRate, 45.5);

  const multi = split.multiCampusRate;
  assert.equal(multi.sampleSize, 2);
  assert.equal(multi.weightedRate, 50);
  assert.equal(multi.teacherAverageRate, 50);

  const itemsJson = JSON.stringify(
    DEFAULT_RUBRIC_T3_INSPECTION.items.map((item) => ({
      ...item,
      capabilityCodes: [...item.capabilityCodes],
    }))
  );
  const qualityTeacher: LeaderTeacher = {
    ...teachers[0],
    qualityInspectionRecords: [
      {
        id: "q1",
        teacherId: "t1",
        scorePct: 75,
        itemScoresJson: JSON.stringify({
          c1_goal: 8,
          c2_design: 8,
          c3_flow: 8,
          c4_language: 8,
          c5_tools: 8,
          c6_management: 7,
          c7_interaction: 8,
        }),
        session: {
          inspectionDate: "2026-10-01",
          templateVersion: { gradeMode: "pct", itemsJson },
        },
      },
      {
        id: "q2",
        teacherId: "t1",
        scorePct: 55,
        session: { inspectionDate: "2026-10-02" },
      },
      {
        id: "q3",
        teacherId: "t2",
        scorePct: 62,
        session: { inspectionDate: "2026-10-03" },
      },
    ],
  };
  const combined = summarizeQualityAndRenewal([qualityTeacher], TODAY);
  assert.equal(combined.quality.sampleSize, 3);
  assert.equal(combined.quality.passCount, 2);
  assert.equal(combined.quality.passRate, 66.7);
  assert.equal(combined.quality.excellentCount, 1);
  assert.equal(combined.quality.attentionCount, 1);
  assert.equal(combined.quality.dimensions.length, 10);
  assert.equal(combined.quality.groupSummary.length, 2);
  const c1 = combined.quality.dimensions.find((d) => d.code === "c1_goal");
  assert.equal(c1?.avgPct, 80);
  assert.equal(c1?.metStandard, true);
  // 续班表现独立返回，与课检达标并列不混为一谈
  assert.equal(combined.renewal.longRenewalSample, 1);
  assert.equal(combined.renewal.longRenewalRate, 1);
  assert.equal(combined.renewal.shortToLongSample, 1);
  assert.equal(combined.renewal.shortToLongRate, 20);
});

test("new_teacher 仅本人视角：无 radarMentorAvg / scorePct / 评委原话 / 课检明细泄漏，返回 publicGrowth", () => {
  assert.equal(
    isNewTeacherOnlyViewer({ roles: ["new_teacher"], permissions: [] }),
    true
  );
  assert.equal(
    isNewTeacherOnlyViewer({
      roles: ["new_teacher"],
      permissions: ["view_analytics"],
    }),
    false
  );
  assert.equal(
    isNewTeacherOnlyViewer({ roles: ["mentor", "new_teacher"], permissions: ["record_mentorship"] }),
    false
  );

  const internalComment = "内部导师评语绝不可见";
  const judgeWords = "评委原话绝不可见";
  const qualityDetail = "课检原始明细绝不可见";
  const rawProfile = {
    id: "teacher-1",
    name: "合成新师",
    stage: "项目试用期",
    radarMentorAvg: 88,
    finalExams: [
      {
        judgeName: "评委甲",
        strengths: judgeWords,
        improvements: judgeWords,
        result: "通过",
      },
    ],
    probationReview: {
      status: "待主管审批",
      mentorComment: internalComment,
      supervisorComment: internalComment,
    },
    mentorshipLogs: [
      {
        id: "log-1",
        logType: "磨课记录",
        logDate: "2026-10-03",
        score: 88.5,
        scorePct: 88.5,
        rubricScoresJson: JSON.stringify({
          teachingGoal: 18,
          contentDesign: 17,
          materialsBoard: 17,
          languageAccuracy: 18,
          interactionMgmt: 18,
        }),
        sectionScoresJson: JSON.stringify({ classroom: { score: 88.5, max: 100 } }),
        strengths: "公开亮点：导入自然",
        improvements: "公开建议：指令更简洁",
        observation: { evidence: internalComment },
        isAlert: true,
        alertActionNote: internalComment,
        autoAlertReason: internalComment,
      },
      {
        id: "log-2",
        logType: "磨课记录",
        logDate: "2026-10-10",
        score: 82,
        scorePct: 82,
        strengths: "公开亮点：互动亲切",
        improvements: "公开建议：放慢语速",
      },
    ],
    qualityInspectionRecords: [
      {
        id: "q1",
        scorePct: 91,
        classroomStrengths: qualityDetail,
        classroomImprovements: qualityDetail,
        mentorSummaryFeedback: qualityDetail,
        feedbackPushedAt: "2026-10-12",
      },
    ],
    rubricPublicMode: "band_and_focus" as const,
    templateVersion: {
      publicMode: "band_and_focus",
      itemsJson: JSON.stringify(
        DEFAULT_RUBRIC_T3_INSPECTION.items.map((item) => ({
          ...item,
          capabilityCodes: [...item.capabilityCodes],
        }))
      ),
      gradeBandsJson: JSON.stringify(DEFAULT_RUBRIC_T3_INSPECTION.gradeBands),
    },
  };

  const safe = sanitizeTeacherProfileForNewTeacher(rawProfile, {
    publicMode: "band_and_focus",
  });
  const serialized = JSON.stringify(safe);

  assert.equal(Object.hasOwn(safe, "radarMentorAvg"), false);
  assert.equal(Object.hasOwn(safe, "qualityInspectionRecords"), false);
  assert.equal(Object.hasOwn(safe, "capabilityProfile"), false);
  assert.equal(serialized.includes("radarMentorAvg"), false);
  assert.equal(serialized.includes("88.5"), false);
  assert.equal(serialized.includes("scorePct"), false);
  assert.equal(serialized.includes("rubricScoresJson"), false);
  assert.equal(serialized.includes("sectionScoresJson"), false);
  assert.equal(serialized.includes(internalComment), false);
  assert.equal(serialized.includes(judgeWords), false);
  assert.equal(serialized.includes(qualityDetail), false);
  assert.equal(serialized.includes("评委甲"), false);
  assert.equal(safe.mentorshipLogs[0].score, null);
  assert.equal(safe.mentorshipLogs[0].strengths, "公开亮点：导入自然");
  assert.equal(safe.mentorshipLogs[0].improvements, "公开建议：指令更简洁");
  assert.equal(safe.publicGrowth.visible, true);
  assert.equal(typeof safe.publicGrowth.currentTier, "number");
  assert.ok(safe.publicGrowth.progressTag);
  assert.ok(Array.isArray(safe.publicGrowth.strengthDimensions));
  assert.ok(Array.isArray(safe.publicGrowth.focusDimensions));
});

test("teacher-growth-board 按受众隔离：新师端只有 publicGrowth，内部端保留 capabilityProfile 与课检记录", () => {
  const input: TeacherGrowthBoardInput = {
    id: "board-1",
    name: "合成新师",
    stage: "项目试用期",
    rubricPublicMode: "band_and_focus",
    mentorshipLogs: [
      {
        id: "l1",
        logType: "磨课记录",
        logDate: "2026-10-03",
        score: 72,
        scorePct: 72,
        rubricScoresJson: JSON.stringify({
          teachingGoal: 16,
          contentDesign: 14,
          materialsBoard: 15,
          languageAccuracy: 13,
          interactionMgmt: 14,
        }),
        strengths: "公开亮点",
        improvements: "公开建议",
      },
      {
        id: "l2",
        logType: "磨课记录",
        logDate: "2026-10-12",
        score: 82,
        scorePct: 82,
        rubricScoresJson: JSON.stringify({
          teachingGoal: 18,
          contentDesign: 16,
          materialsBoard: 17,
          languageAccuracy: 16,
          interactionMgmt: 15,
        }),
        strengths: "公开亮点二",
        improvements: "公开建议二",
      },
    ],
    qualityInspectionRecords: [
      {
        id: "q1",
        teacherId: "board-1",
        scorePct: 78,
        classroomStrengths: "课检亮点",
        classroomImprovements: "课检建议",
        mentorSummaryFeedback: "已推送摘要",
        feedbackPushedAt: "2026-10-15",
        session: { inspectionDate: "2026-10-14" },
      },
    ],
  };

  const teacherBoard = buildTeacherGrowthBoard(input, "teacher");
  const teacherJson = JSON.stringify(teacherBoard);
  assert.ok(teacherBoard.publicGrowth);
  assert.equal(teacherBoard.publicGrowth?.visible, true);
  assert.equal(teacherBoard.publicGrowth?.currentTier, 3);
  assert.equal(teacherBoard.capabilityProfile, undefined);
  assert.equal(teacherBoard.qualityInspectionRecords, undefined);
  assert.equal(teacherJson.includes("scorePct"), false);
  assert.equal(teacherJson.includes("radarMentorAvg"), false);
  assert.equal(teacherJson.includes("课检亮点"), false);

  const staffBoard = buildTeacherGrowthBoard(input, "staff", {
    includeQualityInspectionDetail: true,
    includePushedQualitySummary: true,
  });
  assert.equal(staffBoard.capabilityProfile?.length, 10);
  assert.equal(staffBoard.qualityInspectionRecords?.length, 1);
  assert.equal(staffBoard.qualityInspectionRecords?.[0].detailLevel, "full");
  assert.equal(staffBoard.qualityInspectionRecords?.[0].classroomStrengths, "课检亮点");
});

test("B1 兼岗新师本人：无论兼任导师/分析角色，本人档案强制走 A1 脱敏白名单", () => {
  const dualRoleViewer = {
    roles: ["new_teacher", "mentor", "project_manager"],
    permissions: [
      "view_quality_inspection_detail",
      "view_analytics",
      "record_mentorship",
    ],
    teacherProfileId: "teacher-self",
  };
  // 旧逻辑会把兼岗本人当成内部人员；本人档案判定必须只看 teacherProfileId 是否一致。
  assert.equal(isNewTeacherOnlyViewer(dualRoleViewer), false);
  assert.equal(isOwnTeacherProfileViewer(dualRoleViewer, "teacher-self"), true);
  assert.equal(isOwnTeacherProfileViewer(dualRoleViewer, "another-teacher"), false);
  assert.equal(isOwnTeacherProfileViewer({ teacherProfileId: null }, "teacher-self"), false);

  const internalComment = "兼岗本人也不可见的内部评语";
  const judgeWords = "评委原话不可见";
  const qualityDetail = "课检明细不可见";
  const rawProfile = {
    id: "teacher-self",
    name: "兼岗新师",
    stage: "项目试用期",
    radarMentorAvg: 91,
    finalExams: [
      { judgeName: "评委甲", strengths: judgeWords, improvements: judgeWords, result: "通过" },
    ],
    probationReview: { status: "待复核", mentorComment: internalComment },
    mentorshipLogs: [
      {
        id: "log-self",
        logType: "磨课记录",
        logDate: "2026-10-03",
        score: 88.5,
        scorePct: 88.5,
        rubricScoresJson: JSON.stringify({ teachingGoal: 18 }),
        sectionScoresJson: JSON.stringify({ classroom: { score: 88.5, max: 100 } }),
        strengths: "公开亮点：导入自然",
        improvements: "公开建议：指令更简洁",
        observation: { evidence: internalComment },
        isAlert: true,
        alertActionNote: internalComment,
      },
    ],
    qualityInspectionRecords: [
      {
        id: "q-self",
        scorePct: 92,
        classroomStrengths: qualityDetail,
        classroomImprovements: qualityDetail,
        itemScoresJson: JSON.stringify({ c1_goal: 9 }),
        mentorSummaryFeedback: qualityDetail,
        feedbackPushedAt: "2026-10-12",
      },
    ],
    rubricPublicMode: "band_and_focus" as const,
    templateVersion: {
      publicMode: "band_and_focus",
      gradeBandsJson: JSON.stringify(DEFAULT_RUBRIC_T3_INSPECTION.gradeBands),
    },
  };
  const safe = sanitizeTeacherProfileForNewTeacher(rawProfile, { publicMode: "band_and_focus" });
  const serialized = JSON.stringify(safe);
  assert.equal(Object.hasOwn(safe, "radarMentorAvg"), false);
  assert.equal(Object.hasOwn(safe, "qualityInspectionRecords"), false);
  assert.equal(Object.hasOwn(safe, "capabilityProfile"), false);
  assert.equal(serialized.includes("radarMentorAvg"), false);
  assert.equal(serialized.includes("88.5"), false);
  assert.equal(serialized.includes("scorePct"), false);
  assert.equal(serialized.includes("rubricScoresJson"), false);
  assert.equal(serialized.includes("sectionScoresJson"), false);
  assert.equal(serialized.includes(internalComment), false);
  assert.equal(serialized.includes(judgeWords), false);
  assert.equal(serialized.includes(qualityDetail), false);
  assert.equal(serialized.includes("q-self"), false);
  assert.equal(safe.mentorshipLogs[0].score, null);
  assert.equal(safe.mentorshipLogs[0].strengths, "公开亮点：导入自然");
  assert.ok(safe.publicGrowth);
});

test("B4 纯导师课检摘要：未推送记录不进入能力聚合，已推送摘要剥离裸分与记录 id", () => {
  const itemsJson = JSON.stringify(
    DEFAULT_RUBRIC_T3_INSPECTION.items.map((item) => ({
      ...item,
      capabilityCodes: [...item.capabilityCodes],
    }))
  );
  const pushedRecord = {
    id: "q-pushed-secret",
    teacherId: "teacher-b4",
    sessionId: "session-pushed",
    scorePct: 80,
    totalScore: 80,
    effectiveMaxScore: 100,
    classroomScore: 70,
    classroomMax: 70,
    serviceScore: 10,
    serviceMax: 30,
    rowStatus: "scored",
    conclusion: "通过",
    itemScoresJson: JSON.stringify({
      c1_goal: 8,
      c2_design: 8,
      c3_flow: 8,
      c4_language: 8,
      c5_tools: 8,
      c6_management: 8,
      c7_interaction: 8,
    }),
    mentorSummaryFeedback: "已推送摘要：课堂节奏稳",
    feedbackPushedAt: "2026-10-12",
    session: {
      inspectionDate: "2026-10-10",
      templateVersion: { gradeMode: "pct", itemsJson },
    },
  };
  const unpushedRecord = {
    id: "q-unpushed-secret",
    teacherId: "teacher-b4",
    sessionId: "session-unpushed",
    scorePct: 20,
    totalScore: 20,
    effectiveMaxScore: 100,
    rowStatus: "scored",
    conclusion: "暂未通过",
    itemScoresJson: JSON.stringify({
      c1_goal: 2,
      c2_design: 2,
      c3_flow: 2,
      c4_language: 2,
      c5_tools: 2,
      c6_management: 2,
      c7_interaction: 2,
    }),
    mentorSummaryFeedback: "内部未推送摘要",
    feedbackPushedAt: null,
    session: {
      inspectionDate: "2026-10-11",
      templateVersion: { gradeMode: "pct", itemsJson },
    },
  };
  const input = {
    id: "teacher-b4",
    mentorshipLogs: [],
    qualityInspectionRecords: [pushedRecord, unpushedRecord],
  };
  const mentorExtras = buildStaffGrowthExtras(input, {
    includeQualityInspectionDetail: false,
    includePushedQualitySummary: true,
  });
  const c1 = mentorExtras.capabilityProfile.find((item) => item.code === "c1_goal");
  assert.equal(c1?.sampleCount, 1);
  assert.equal(c1?.avgPct, 80);
  assert.equal(mentorExtras.qualityInspectionRecords.length, 1);
  const summaryView = mentorExtras.qualityInspectionRecords[0];
  assert.equal(summaryView.detailLevel, "pushed_summary");
  assert.equal(summaryView.mentorSummaryFeedback, "已推送摘要：课堂节奏稳");
  assert.equal(summaryView.inspectionDate, "2026-10-10");
  assert.equal(summaryView.conclusion, "通过");
  const serialized = JSON.stringify(mentorExtras.qualityInspectionRecords);
  assert.equal(serialized.includes("q-pushed-secret"), false);
  assert.equal(serialized.includes("q-unpushed-secret"), false);
  assert.equal(serialized.includes("scorePct"), false);
  assert.equal(serialized.includes("totalScore"), false);
  assert.equal(serialized.includes("classroomScore"), false);
  assert.equal(serialized.includes("serviceScore"), false);
  assert.equal(serialized.includes("itemScoresJson"), false);
  assert.equal(serialized.includes("内部未推送摘要"), false);

  const detailExtras = buildStaffGrowthExtras(input, {
    includeQualityInspectionDetail: true,
    includePushedQualitySummary: true,
  });
  assert.equal(detailExtras.qualityInspectionRecords.length, 2);
  assert.equal(
    detailExtras.capabilityProfile.find((item) => item.code === "c1_goal")?.sampleCount,
    2
  );
});

test("W10 漏斗去重、批次报名范围、逐轮日期判定与延期非稳定状态", () => {
  const duplicate = {
    id: "dup-teacher",
    project: "双语故事",
    stage: "项目试用期",
    onboardDate: "2026-01-10",
    enrollments: [
      {
        id: "dup-e1",
        cohortId: "c1",
        round: 1,
        status: "已入营",
        actualArrivalDate: "2026-02-01",
        createdAt: "2026-01-01",
      },
    ],
  };
  const deduped = summarizeFunnelMetrics([duplicate, { ...duplicate }], { today: TODAY });
  assert.equal(deduped.counts.unique_teachers.sign, 1);
  assert.equal(deduped.counts.unique_teachers.enroll, 1);
  assert.equal(deduped.counts.active_enrollments.sign, 1);
  assert.equal(deduped.counts.training_rounds.sign, 1);

  const multiCohort = {
    id: "multi-cohort",
    project: "双语故事",
    stage: "项目试用期",
    onboardDate: "2026-01-10",
    enrollments: [
      {
        id: "mc-1",
        cohortId: "c1",
        round: 1,
        status: "已入营",
        actualArrivalDate: "2026-01-15",
        createdAt: "2026-01-01",
      },
      {
        id: "mc-2",
        cohortId: "c2",
        round: 1,
        status: "已入营",
        actualArrivalDate: "2026-03-15",
        createdAt: "2026-03-01",
      },
    ],
  };
  const onlyCohort1 = summarizeFunnelMetrics([multiCohort], {
    today: TODAY,
    cohortId: "c1",
  });
  assert.equal(onlyCohort1.counts.unique_teachers.sign, 1);
  assert.equal(onlyCohort1.counts.active_enrollments.sign, 1);
  assert.equal(onlyCohort1.counts.training_rounds.sign, 1);
  assert.equal(onlyCohort1.counts.active_enrollments.enroll, 1);

  const cohort2March = summarizeFunnelMetrics([multiCohort], {
    today: TODAY,
    cohortId: "c2",
    startDate: "2026-03-01",
    endDate: "2026-03-31",
  });
  assert.equal(cohort2March.counts.unique_teachers.sign, 1);
  assert.equal(cohort2March.counts.unique_teachers.enroll, 1);
  const cohort1March = summarizeFunnelMetrics([multiCohort], {
    today: TODAY,
    cohortId: "c1",
    startDate: "2026-03-01",
    endDate: "2026-03-31",
  });
  assert.equal(cohort1March.counts.unique_teachers.sign, 0);
  assert.equal(cohort1March.counts.unique_teachers.enroll, 0);

  const twoRounds = {
    id: "two-rounds",
    project: "双语故事",
    stage: "项目试用期",
    onboardDate: "2026-01-10",
    enrollments: [
      {
        id: "tr-1",
        cohortId: "c1",
        round: 1,
        status: "已入营",
        actualArrivalDate: "2025-11-01",
        createdAt: "2025-10-01",
      },
      {
        id: "tr-2",
        cohortId: "c1",
        round: 2,
        status: "已入营",
        actualArrivalDate: "2026-02-15",
        createdAt: "2026-02-01",
      },
    ],
  };
  const february = summarizeFunnelMetrics([twoRounds], {
    today: TODAY,
    startDate: "2026-02-01",
    endDate: "2026-02-28",
  });
  assert.equal(february.counts.unique_teachers.sign, 1);
  assert.equal(february.counts.unique_teachers.enroll, 1);
  assert.equal(february.counts.active_enrollments.enroll, 1);
  assert.equal(february.counts.training_rounds.enroll, 1);

  const unstable = [
    {
      id: "unstable-delay",
      project: "双语故事",
      stage: "项目试用期",
      onboardDate: "2026-01-01",
      probationReview: { status: "延期观察中", approvedAt: null, reviewedAt: null },
    },
    {
      id: "unstable-review",
      project: "双语故事",
      stage: "项目试用期",
      onboardDate: "2026-01-01",
      probationReview: { status: "待复核", approvedAt: null, reviewedAt: "2026-02-01" },
    },
    {
      id: "unstable-terminate",
      project: "双语故事",
      stage: "项目试用期",
      onboardDate: "2026-01-01",
      probationReview: {
        status: "已锁定",
        supervisorDecision: "终止试用",
        approvedAt: "2026-02-01",
        reviewedAt: null,
      },
    },
    {
      id: "stable-regular",
      project: "双语故事",
      stage: "独立阶段",
      onboardDate: "2026-01-01",
      probationReview: {
        status: "已锁定",
        supervisorDecision: "同意转正",
        approvedAt: "2026-02-01",
        reviewedAt: null,
      },
    },
  ];
  const stability = summarizeFunnelMetrics(unstable, { today: TODAY });
  assert.equal(stability.counts.unique_teachers.stable, 1);
});

test("W11 课检均分排除 partial_scored/comment_only/absent；加权率不虚构 base=1", () => {
  const qualityTeacher: LeaderTeacher = {
    id: "w11-teacher",
    project: "双语故事",
    stage: "独立阶段",
    onboardDate: "2026-01-01",
    teachingMetrics: [{ period: "2026-11", longRenewalRate: 60, renewalRate: 50 }],
    qualityInspectionRecords: [
      { id: "scored", teacherId: "w11-teacher", rowStatus: "scored", scorePct: 80 },
      { id: "partial", teacherId: "w11-teacher", rowStatus: "partial_scored", scorePct: 20 },
      { id: "comment", teacherId: "w11-teacher", rowStatus: "comment_only", scorePct: 10 },
      { id: "absent", teacherId: "w11-teacher", rowStatus: "absent", scorePct: 0 },
    ],
  };
  const combined = summarizeQualityAndRenewal([qualityTeacher], TODAY);
  assert.equal(combined.quality.sampleSize, 1);
  assert.equal(combined.quality.averageScorePct, 80);
  assert.equal(combined.quality.passRate, 100);
  assert.equal(combined.quality.attentionCount, 0);

  const split = summarizeMetricRatesSplit([qualityTeacher], TODAY);
  assert.equal(split.longRenewalRate.weightedRate, null);
  assert.equal(split.longRenewalRate.weightedDenominator, null);
  assert.equal(split.longRenewalRate.weightedNumerator, null);
  assert.equal(split.longRenewalRate.teacherAverageRate, 60);
  assert.equal(split.longRenewalRate.sampleSize, 1);
  assert.equal(split.renewalRate.weightedRate, null);
  assert.equal(split.renewalRate.teacherAverageRate, 50);

  const mixed = summarizeMetricRatesSplit(
    [
      {
        ...qualityTeacher,
        id: "with-base",
        qualityInspectionRecords: [],
        teachingMetrics: [
          { period: "2026-11", renewalCount: 8, renewalBase: 10, renewalRate: 80 },
        ],
      },
      {
        ...qualityTeacher,
        id: "rate-only",
        qualityInspectionRecords: [],
        teachingMetrics: [{ period: "2026-11", renewalRate: 20 }],
      },
    ],
    TODAY
  );
  assert.equal(mixed.renewalRate.weightedRate, 80);
  assert.equal(mixed.renewalRate.weightedDenominator, 10);
  assert.equal(mixed.renewalRate.sampleSize, 2);
  assert.equal(mixed.renewalRate.teacherAverageRate, 50);
});
