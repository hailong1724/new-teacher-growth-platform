import { cohortTraceIds } from "@/lib/preservice-rule-lock";
import { trainingRoster } from "@/lib/preservice-roster";
import { claimOpenCohort } from "@/lib/cohort-lifecycle";
import { permitsProject } from "@/lib/role-projects";
import { createHash } from "node:crypto";
import { closedTrainingWork, retireTrainer } from "@/lib/preservice-trainer-service";
import { selfTeacherProfile } from "@/lib/self-teacher-profile";
import { isCalendarDate } from "@/lib/retention";
import type { Prisma, PreServiceEnrollment } from "@prisma/client";
import { scoreEntryInclude } from "@/lib/final-exam-score";
import { trainingEvidence } from "@/lib/preservice-evidence";
import {
  parseReadinessOverride,
  readinessConfigId,
  resolvePreserviceReadiness,
} from "@/lib/preservice-readiness";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_STANDARD_TEMPLATE_ITEMS,
  PreServiceTemplateItem,
  ROLES,
  calcDynamicPreServicePoints,
  parsePreServiceTemplateItems,
  parseStringListJson,
} from "@/lib/domain";
import { canAccessTeacher, getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
import { deactivateTeacherAccount, ensureNewTeacherAccount } from "@/lib/teacher-account";
import { notifyBusinessEvent } from "@/lib/notifications";

class InvalidScore extends Error {}
function scoreValue(value: unknown, max: number) {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) throw new InvalidScore();
  const score = Number(value);
  if (!Number.isFinite(score) || score < 0 || score > max) throw new InvalidScore();
  return score;
}

function normalizeFocusTagsJson(raw: unknown, fallback?: string): string {
  if (Array.isArray(raw)) {
    const clean = Array.from(
      new Set(raw.map((x) => String(x || "").trim()).filter((x) => x.length > 0))
    );
    return JSON.stringify(clean);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return JSON.stringify(parsed);
    } catch {
      // ignore
    }
  }
  return fallback ?? "[]";
}

function parseScoresMap(raw?: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
      }
      return out;
    }
  } catch {
    // ignore
  }
  return {};
}

async function resolveTeacherTemplateItems(cohortId?: string | null): Promise<PreServiceTemplateItem[]> {
  if (!cohortId) return DEFAULT_STANDARD_TEMPLATE_ITEMS;
  const cohort = await prisma.cohort.findUnique({
    where: { id: cohortId },
    include: { template: true },
  });
  if (cohort?.template) {
    return parsePreServiceTemplateItems(cohort.template.itemsJson, DEFAULT_STANDARD_TEMPLATE_ITEMS);
  }
  return DEFAULT_STANDARD_TEMPLATE_ITEMS;
}

async function upsertEnrollmentAndSyncSnapshot(tx: Prisma.TransactionClient, params: {
  teacherId: string;
  cohortId: string | null;
  round: number;
  templateItems: PreServiceTemplateItem[];
  scoresPatch?: Record<string, unknown>;
  clearScores?: boolean;
  subjectTestScore?: unknown;
  focusTags?: unknown;
  first4WeeksFocus?: unknown;
  trainerStageEval?: unknown;
  trainerAttitudeEval?: unknown;
  trainerSocialEval?: unknown;
}) {
  let existingEnrollment = params.cohortId
    ? await tx.preServiceEnrollment.findUnique({
        where: { uniqueKey: `${params.teacherId}_${params.cohortId}_${params.round}` },
      })
    : await tx.preServiceEnrollment.findFirst({
        where: { teacherId: params.teacherId, round: params.round },
        orderBy: { createdAt: "desc" },
      });

  // 仅无报名历史的首轮旧档可沿用旧汇总。新轮次的空项不能从上轮补入。
  const existingSnapshot = !existingEnrollment && params.round === 1 &&
    !await tx.preServiceEnrollment.count({where:{teacherId:params.teacherId}})
    ? await tx.preServiceScore.findUnique({where:{teacherId:params.teacherId}}) : null;
  const baseMap: Record<string, number> = params.clearScores
    ? {}
    : existingEnrollment
      ? parseScoresMap(existingEnrollment.scoresJson)
      : existingSnapshot
        ? {
            day1Attendance: existingSnapshot.day1Attendance,
            day1Task: existingSnapshot.day1Task,
            day1Video: existingSnapshot.day1Video,
            day2Attendance: existingSnapshot.day2Attendance,
            day2Task: existingSnapshot.day2Task,
            day2Practice: existingSnapshot.day2Practice,
            day2Video: existingSnapshot.day2Video,
            day3Attendance: existingSnapshot.day3Attendance,
          }
        : {};

  if (!params.clearScores && params.scoresPatch) {
    for (const item of params.templateItems) {
      const value = params.scoresPatch[item.code];
      if (value === undefined) continue;
      if (value === "" || value === null) delete baseMap[item.code];
      else baseMap[item.code] = scoreValue(value, item.maxScore);
    }
  }

  const totalPoints = calcDynamicPreServicePoints(params.templateItems, baseMap);
  const focusTagsJson = normalizeFocusTagsJson(
    params.focusTags,
    existingEnrollment?.focusTagsJson ?? existingSnapshot?.focusTagsJson
  );

  const subTestScore = params.clearScores || params.subjectTestScore === "" || params.subjectTestScore === null
    ? null
    : params.subjectTestScore === undefined
      ? (existingEnrollment?.subjectTestScore ?? existingSnapshot?.subjectTestScore ?? null)
      : scoreValue(params.subjectTestScore, 100);

  const f4 =
    params.first4WeeksFocus !== undefined
      ? String(params.first4WeeksFocus)
      : (existingEnrollment?.first4WeeksFocus ?? existingSnapshot?.first4WeeksFocus ?? "");
  const stEval =
    params.trainerStageEval !== undefined
      ? String(params.trainerStageEval)
      : (existingEnrollment?.trainerStageEval ?? existingSnapshot?.trainerStageEval ?? "");
  const atEval =
    params.trainerAttitudeEval !== undefined
      ? String(params.trainerAttitudeEval)
      : (existingEnrollment?.trainerAttitudeEval ?? existingSnapshot?.trainerAttitudeEval ?? "");
  const soEval =
    params.trainerSocialEval !== undefined
      ? String(params.trainerSocialEval)
      : (existingEnrollment?.trainerSocialEval ?? existingSnapshot?.trainerSocialEval ?? "");

  if (params.cohortId) {
    existingEnrollment = await tx.preServiceEnrollment.upsert({
      where: { uniqueKey: `${params.teacherId}_${params.cohortId}_${params.round}` },
      update: {
        scoresJson: JSON.stringify(baseMap),
        totalPoints,
        subjectTestScore: subTestScore,
        focusTagsJson,
        first4WeeksFocus: f4,
        trainerStageEval: stEval,
        trainerAttitudeEval: atEval,
        trainerSocialEval: soEval,
      },
      create: {
        uniqueKey: `${params.teacherId}_${params.cohortId}_${params.round}`,
        teacherId: params.teacherId,
        cohortId: params.cohortId,
        round: params.round,
        status: "已入营",
        scoresJson: JSON.stringify(baseMap),
        totalPoints,
        subjectTestScore: subTestScore,
        focusTagsJson,
        first4WeeksFocus: f4,
        trainerStageEval: stEval,
        trainerAttitudeEval: atEval,
        trainerSocialEval: soEval,
      },
    });
  }

  const d1a = baseMap.day1Attendance ?? 0;
  const d1t = baseMap.day1Task ?? 0;
  const d1v = baseMap.day1Video ?? 0;
  const d2a = baseMap.day2Attendance ?? 0;
  const d2t = baseMap.day2Task ?? 0;
  const d2p = baseMap.day2Practice ?? 0;
  const d2v = baseMap.day2Video ?? 0;
  const d3a = baseMap.day3Attendance ?? 0;

  const snapshot = await tx.preServiceScore.upsert({
    where: { teacherId: params.teacherId },
    update: {
      day1Attendance: d1a,
      day1Task: d1t,
      day1Video: d1v,
      day2Attendance: d2a,
      day2Task: d2t,
      day2Practice: d2p,
      day2Video: d2v,
      day3Attendance: d3a,
      totalPoints,
      subjectTestScore: subTestScore,
      trainerStageEval: stEval,
      trainerAttitudeEval: atEval,
      trainerSocialEval: soEval,
      first4WeeksFocus: f4,
      focusTagsJson,
    },
    create: {
      teacherId: params.teacherId,
      day1Attendance: d1a,
      day1Task: d1t,
      day1Video: d1v,
      day2Attendance: d2a,
      day2Task: d2t,
      day2Practice: d2p,
      day2Video: d2v,
      day3Attendance: d3a,
      totalPoints,
      subjectTestScore: subTestScore,
      trainerStageEval: stEval,
      trainerAttitudeEval: atEval,
      trainerSocialEval: soEval,
      first4WeeksFocus: f4,
      focusTagsJson,
    },
  });

  return { enrollment: existingEnrollment, snapshot };
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const cohortId = req.nextUrl.searchParams.get("cohortId") || "";
    // The roster and score picker are independent of the activity inbox scope.
    const participantScope = req.nextUrl.searchParams.get("allParticipants") === "1" ? "" : cohortId;
    // Submitted records belong to the enrollment at submission, not the teacher's live cohort.
    // Legacy records without an enrollment stay in the all-cohort view for manual reconciliation.
    const activityCohort = cohortId && cohortId !== "全部" ? { enrollment: { cohortId } } : undefined;
    const activityTeacher = {
      id: true, name: true, project: true, pendingTransferProject: true, mentorId: true, mentorName: true,
    } as const;

    const [cohorts, templates, allTeachers, pendingRaw, submissions, leaveRequests, submissionsTotal, leaveRequestsTotal] = await Promise.all([
      prisma.cohort.findMany({
        include: {
          template: true,
          _count: { select: { teachers: true, enrollments: true } },
        },
        orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
      }),
      prisma.preServiceTemplate.findMany({
        include: { _count: { select: { cohorts: true } } },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      }),
      prisma.teacherProfile.findMany({
        where: participantScope && participantScope !== "全部"
          ? { OR: [{ cohortId: participantScope }, { enrollments: { some: { cohortId: participantScope } } }] } : undefined,
        include: {
          cohort: { include: { template: true } },
          preService: true,
          assessment: {
            select: {
              interviewPdfName: true,
              firstInterviewer: true,
              gpiPdfName: true,
              gpiRecommendation: true,
              gpiBaseScore: true,
            },
          },
          _count: { select: { submissions: true } },
          enrollments: {
            include: { cohort: { include: { template: true } } },
            orderBy: { round: "desc" },
          },
          finalExams: { select: { round: true }, orderBy: { createdAt: "desc" } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.teacherProfile.findMany({
        where: { stage: { in: ["待入营", "二培待分班"] } },
        include: {
          enrollments: {
            include: { cohort: true },
            orderBy: { round: "desc" },
          },
          admissionApprovals: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.preServiceSubmission.findMany({
        where: activityCohort,
        include: { teacher: { select: activityTeacher }, enrollment: { select: { cohortId: true, teacherId:true } } },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      prisma.leaveRequest.findMany({
        where: activityCohort,
        include: { teacher: { select: activityTeacher }, enrollment: { select: { cohortId: true, teacherId:true } } },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      prisma.preServiceSubmission.count({ where: activityCohort }),
      prisma.leaveRequest.count({ where: activityCohort }),
    ]);

    // 带教关系允许看档案，不等于可以在职前工作台查看、处理其他项目的待办。
    const trainingView = (t: typeof allTeachers[number] | typeof submissions[number]["teacher"]) =>
      canAccessTeacher(user, t) && (!user.roleProjects || user.roleProjects.trainer.includes(t.project) ||
        user.roles.some(r => r !== "sys_admin" && r !== "trainer" && r !== "mentor" && (r !== "new_teacher" || user.teacherProfileId === t.id)));
    // A single cohort's old, linked outstanding work must remain reachable after
    // close even when newer entries fill the recent-60 window. Do not enlarge the
    // all-cohort feed or expose extra records to observers without review rights.
    if (activityCohort && (userHasPermission(user,"score_preservice") ||
        userHasPermission(user,"approve_preservice_exception"))) {
      const include = {teacher:{select:activityTeacher}, enrollment:{select:{cohortId:true,teacherId:true}}} as const;
      const [pendingReflections, pendingLeaves] = await Promise.all([
        prisma.preServiceSubmission.findMany({
          where:{...activityCohort,reviewedAt:null,reviewerComment:""}, include,
          orderBy:[{createdAt:"desc"},{id:"asc"}],
        }),
        prisma.leaveRequest.findMany({
          where:{...activityCohort,status:"待审批"}, include,
          orderBy:[{createdAt:"desc"},{id:"asc"}],
        }),
      ]);
      const addPending = <T extends {id:string;teacher:typeof submissions[number]["teacher"]}>(items:T[], pending:T[]) => {
        const authorized = pending.filter(row => trainingView(row.teacher) &&
          (permitsProject(user,"score_preservice",row.teacher.project) ||
           permitsProject(user,"approve_preservice_exception",row.teacher.project)));
        const ids = new Set(authorized.map(row => row.id));
        const recent = items.filter(row => !ids.has(row.id));
        items.length = 0;
        for (const row of authorized) items.push(row);
        for (const row of recent) items.push(row);
      };
      addPending(submissions,pendingReflections);
      addPending(leaveRequests,pendingLeaves);
    }
    const protectedRules = new Set(userHasPermission(user,"manage_cohorts") ? await cohortTraceIds(prisma) : []);
    const visibleProfiles = allTeachers.filter(trainingView).map(t => selfTeacherProfile(user, t));
    const accessibleTeachers = visibleProfiles.filter(t =>
      !participantScope || participantScope === "全部" || t.cohortId === participantScope);
    const pendingCandidates = pendingRaw.filter(trainingView);

    // 材料核验只读取三项评估的最少字段推导布尔值，原始评估与计数不得下发给前端。
    const activeEnrollmentFor = (teacher: (typeof accessibleTeachers)[number]) =>
      (teacher.cohortId
        ? teacher.enrollments.find(
            (e) => e.cohortId === teacher.cohortId && e.round === (teacher.trainingRound || 1)
          )
        : undefined) ?? teacher.enrollments[0];
    const activeEnrollmentIds = Array.from(new Set(
      accessibleTeachers
        .map((t) => activeEnrollmentFor(t)?.id)
        .filter((id): id is string => Boolean(id))
    ));
    const readinessConfigs = activeEnrollmentIds.length
      ? await prisma.systemConfig.findMany({
          where: { id: { in: activeEnrollmentIds.map(readinessConfigId) } },
          select: { id: true, teachingResourcesJson: true },
        })
      : [];
    const readinessOverrides = new Map(
      readinessConfigs.map(
        (config) => [config.id, parseReadinessOverride(config.teachingResourcesJson)] as const
      )
    );
    const teacherWithReadiness = (t: (typeof accessibleTeachers)[number]) => {
      const enrollment = activeEnrollmentFor(t);
      const readiness = resolvePreserviceReadiness({
        assessment: t.assessment,
        submissionCount: t._count?.submissions ?? 0,
        totalPoints: enrollment?.totalPoints ?? 0,
        override: enrollment
          ? readinessOverrides.get(readinessConfigId(enrollment.id)) ?? null
          : null,
      });
      const { assessment: _assessment, _count: _count, ...profile } = t;
      return {
        ...selfTeacherProfile(user, profile),
        activeEnrollmentId: enrollment?.id ?? null,
        readiness,
      };
    };

    const activityForViewer = <T extends (typeof submissions)[number] | (typeof leaveRequests)[number]>(items: T[]) =>
      items.filter(item => trainingView(item.teacher)).map(({teacher, enrollment, ...item}) => ({
        ...item,
        enrollmentVerified: !!enrollment && item.teacherId === enrollment.teacherId,
        teacher: {id: teacher.id, name: teacher.name, project: teacher.project, cohortId: enrollment?.cohortId ?? null},
      }));

    return NextResponse.json({
      closedPending: userHasPermission(user,"score_preservice") || userHasPermission(user,"approve_preservice_exception")
        ? await prisma.$transaction(tx => closedTrainingWork(tx, user),{isolationLevel:"Serializable"}) : [],
      cohorts: cohorts.map((c) => ({
        ...c,
        ...(userHasPermission(user,"manage_cohorts") ? {rulesProtected:protectedRules.has(c.id)} : {}),
        projects: parseStringListJson(c.projectsJson),
        leadTrainers: parseStringListJson(c.leadTrainersJson),
        template: c.template
          ? { ...c.template, items: parsePreServiceTemplateItems(c.template.itemsJson, []) }
          : null,
      })),
      templates: templates.map((t) => ({
        ...t,
        items: parsePreServiceTemplateItems(t.itemsJson, []),
      })),
      teachers: accessibleTeachers.map(teacherWithReadiness),
      roster: trainingRoster(visibleProfiles, participantScope),
      pendingCandidates: pendingCandidates.map(t => selfTeacherProfile(user, t)),
      submissions: activityForViewer(submissions),
      leaveRequests: activityForViewer(leaveRequests),
      submissionsTotal,
      leaveRequestsTotal,
    });
  } catch (err) {
    console.error("GET /api/preservice error:", err);
    return NextResponse.json({ error: "获取职前培训数据失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "score_preservice")) {
      return NextResponse.json({ error: "无权录入或清空职前培训评分" }, { status: 403 });
    }

    const body = await req.json();
    const { teacherId } = body;
    if (!teacherId) return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });
    if (user.teacherProfileId && teacherId === user.teacherProfileId) {
      return NextResponse.json({ error: "不能审批或评分自己的职前记录" }, { status: 403 });
    }

    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
    if (!teacher) return NextResponse.json({ error: "学员档案不存在" }, { status: 404 });
    if (!canAccessTeacher(user, teacher) || !permitsProject(user, "score_preservice", teacher.project)) {
      return NextResponse.json({ error: "无权为非管辖项目学员录入职前评分" }, { status: 403 });
    }

    if (teacher.stage !== "职前培训中" || teacher.pendingTransferProject ||
        (body.cohortId !== undefined && body.cohortId !== teacher.cohortId) ||
        (body.trainingRound !== undefined && body.trainingRound !== teacher.trainingRound)) return conflict();
    const templateItems = await resolveTeacherTemplateItems(teacher.cohortId);
    const scoresPatch =
      body.scores && typeof body.scores === "object"
        ? (body.scores as Record<string, unknown>)
        : (body as Record<string, unknown>);

    const result = await saveCurrentScores(teacher, {
      teacherId: teacher.id,
      cohortId: teacher.cohortId,
      round: teacher.trainingRound || 1,
      templateItems,
      scoresPatch,
      clearScores: body.action === "clear_scores",
      subjectTestScore: body.subjectTestScore,
      focusTags: body.focusTags ?? body.focusTagsJson,
      first4WeeksFocus: body.first4WeeksFocus,
      trainerStageEval: body.trainerStageEval,
      trainerAttitudeEval: body.trainerAttitudeEval,
      trainerSocialEval: body.trainerSocialEval,
    });

    if (!result) return conflict();
    return NextResponse.json({
      preService: result.snapshot,
      enrollment: result.enrollment,
    });
  } catch (err) {
    if (err instanceof InvalidScore) return NextResponse.json({error:"请填写范围内的分数，未评项目留空。"}, {status:400});
    console.error("PATCH /api/preservice error:", err);
    return NextResponse.json({ error: "更新职前评分失败" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "score_preservice")) {
      return NextResponse.json({ error: "无权批量保存职前积分" }, { status: 403 });
    }

    const { rows } = (await req.json()) as {
      rows: Array<Record<string, unknown>>;
    };
    if (!Array.isArray(rows)) {
      return NextResponse.json({ error: "参数格式错误" }, { status: 400 });
    }
    if (
      user.teacherProfileId &&
      rows.some((r) => String(r.teacherId || "") === user.teacherProfileId)
    ) {
      return NextResponse.json({ error: "不能审批或评分自己的职前记录" }, { status: 403 });
    }

    let saved = 0, stale = 0;
    for (const r of rows) {
      const teacherId = String(r.teacherId || "");
      if (!teacherId) continue;

      const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!teacher || !canAccessTeacher(user, teacher) || !permitsProject(user, "score_preservice", teacher.project)) continue;

      if (teacher.stage !== "职前培训中" || teacher.pendingTransferProject ||
          (r.cohortId !== undefined && r.cohortId !== teacher.cohortId) ||
          (r.trainingRound !== undefined && r.trainingRound !== teacher.trainingRound)) {
        stale++;
        continue;
      }
      const templateItems = await resolveTeacherTemplateItems(teacher.cohortId);
      const scoresPatch =
        r.scores && typeof r.scores === "object"
          ? (r.scores as Record<string, unknown>)
          : r;

      const result = await saveCurrentScores(teacher, {
        teacherId: teacher.id,
        cohortId: teacher.cohortId,
        round: teacher.trainingRound || 1,
        templateItems,
        scoresPatch,
        subjectTestScore: r.subjectTestScore,
        focusTags: r.focusTags ?? r.focusTagsJson,
        first4WeeksFocus: r.first4WeeksFocus,
        trainerStageEval: r.trainerStageEval,
        trainerAttitudeEval: r.trainerAttitudeEval,
        trainerSocialEval: r.trainerSocialEval,
      });
      if (result) saved++; else stale++;
    }

    if (!saved && stale) return conflict();
    return NextResponse.json({ success: true, saved, stale });
  } catch (err) {
    if (err instanceof InvalidScore) return NextResponse.json({error:"存在无效分数，请刷新核对已保存的记录。"}, {status:400});
    console.error("PUT /api/preservice error:", err);
    return NextResponse.json({ error: "批量保存失败" }, { status: 500 });
  }
}

// 先锁定仍在原轮次的档案，避免旧页面在分班或拍板后覆盖当前汇总。
function saveCurrentScores(teacher: {id:string;updatedAt:Date}, params: Parameters<typeof upsertEnrollmentAndSyncSnapshot>[1]) {
  return prisma.$transaction(async tx => {
    if (params.cohortId && !await claimOpenCohort(tx,params.cohortId)) {
      // Historical corrections may update the original enrollment, never fabricate a new one.
      const key = params.teacherId + "_" + params.cohortId + "_" + params.round;
      const original = await tx.preServiceEnrollment.findUnique({where:{uniqueKey:key},select:{id:true,updatedAt:true}});
      if (!original || !(await tx.preServiceEnrollment.updateMany({
        where:{id:original.id,uniqueKey:key,teacherId:params.teacherId,cohortId:params.cohortId,round:params.round,
          updatedAt:original.updatedAt},data:{updatedAt:original.updatedAt},
      })).count) return null;
    }
    const claim = await tx.teacherProfile.updateMany({
      where: {id:teacher.id, updatedAt:teacher.updatedAt, stage:"职前培训中",
        cohortId:params.cohortId, trainingRound:params.round, pendingTransferProject:""},
      data: {updatedAt:new Date()},
    });
    if (!claim.count) return null;
    return upsertEnrollmentAndSyncSnapshot(tx,params);
  });
}

// 调期和二培只切换当前快照，原报名和分项保留在对应期次、轮次。
async function switchEnrollment(tx: Prisma.TransactionClient, e: PreServiceEnrollment) {
  const scores = parseScoresMap(e.scoresJson);
  const data = {
    day1Attendance: scores.day1Attendance ?? 0, day1Task: scores.day1Task ?? 0, day1Video: scores.day1Video ?? 0,
    day2Attendance: scores.day2Attendance ?? 0, day2Task: scores.day2Task ?? 0,
    day2Practice: scores.day2Practice ?? 0, day2Video: scores.day2Video ?? 0, day3Attendance: scores.day3Attendance ?? 0,
    totalPoints: e.totalPoints, subjectTestScore: e.subjectTestScore, focusTagsJson: e.focusTagsJson,
    first4WeeksFocus: e.first4WeeksFocus, trainerStageEval: e.trainerStageEval,
    trainerAttitudeEval: e.trainerAttitudeEval, trainerSocialEval: e.trainerSocialEval,
  };
  await tx.preServiceScore.upsert({
    where: {teacherId: e.teacherId}, create: {teacherId: e.teacherId, ...data}, update: data,
  });
}

const conflict = () => NextResponse.json({error:"阶段、期次或轮次已变化，请刷新后重试"}, {status:409});

export async function POST(req: NextRequest) {
  let reviewing = false;
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const action = String(body.action || "");
    reviewing = action === "review_leave" || action === "review_reflection";

    // 1. 新师本人在线提交心得 / 请假（替代 163 邮件手工抄送 7 人）
    if (action === "submit_reflection" || action === "submit_leave") {
      if (!userHasRole(user, "new_teacher") || !user.teacherProfileId) {
        return NextResponse.json({ error: "仅在训新师本人可在线提交心得与请假" }, { status: 403 });
      }
      const teacherId = user.teacherProfileId;
      const expectedCohortId = typeof body.cohortId === "string" ? body.cohortId.trim() : "";
      const expectedRound = body.trainingRound;
      if (!expectedCohortId || !Number.isSafeInteger(expectedRound) || expectedRound < 1) {
        return NextResponse.json({ error: "缺少职前期次或轮次，请刷新页面后重新填写。" }, { status: 409 });
      }
      const key = body.idempotencyKey;
      if (key !== undefined && (typeof key !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(key)))
        return NextResponse.json({error:"未能核对这次提交，请重新打开页面。"}, {status:400});
      const receiptId = key ? "pre_" + createHash("sha256")
        .update(JSON.stringify([user.id, teacherId, action, key])).digest("hex") : undefined;
      const changed = () => ({response:NextResponse.json({error:"内容或期次已变化，请先核对上一次提交。"}, {status:409})});
      const result = await prisma.$transaction(async tx => {
        // 首次写入和结营共用写锁。同一单据原样重试只返回原记录，不再发通知。
        const open = await claimOpenCohort(tx, expectedCohortId);
        const selfTeacher = await tx.teacherProfile.findUnique({
          where: { id: teacherId },
        });
        if (!selfTeacher) {
          return { response: NextResponse.json({ error: "未关联新师档案" }, { status: 404 }) };
        }

        if (selfTeacher.stage !== "职前培训中" || !selfTeacher.cohortId) {
          return { response: NextResponse.json({ error: "当前没有可提交的职前报名，请刷新或联系师训老师核对。" }, { status: 409 }) };
        }

        if (selfTeacher.cohortId !== expectedCohortId || (selfTeacher.trainingRound || 1) !== expectedRound) {
          return { response: NextResponse.json({ error: "职前期次或轮次已变更，请刷新页面、核对新期次后重新填写。" }, { status: 409 }) };
        }
        const activeEnrollment = await tx.preServiceEnrollment.findUnique({
          where: { uniqueKey: `${selfTeacher.id}_${expectedCohortId}_${expectedRound}` },
        });
        if (!activeEnrollment || activeEnrollment.status !== "已入营") {
          return { response: NextResponse.json({ error: "当前没有可提交的职前报名，请刷新或联系师训老师核对。" }, { status: 409 }) };
        }

        const targets = [
          { role: "trainer", project: selfTeacher.project },
          { role: "training_lead" },
          { role: "training_specialist" },
        ];

        if (action === "submit_reflection") {
          const courseTitle = String(body.courseTitle || "").trim();
          const content = String(body.content || "").trim();
          if (!courseTitle || !content) {
            return { response: NextResponse.json({ error: "请填写课程主题与学习心得" }, { status: 400 }) };
          }
          if (receiptId) {
            const submission = await tx.preServiceSubmission.findUnique({where:{id:receiptId}});
            if (submission) {
              if (submission.teacherId !== teacherId || submission.enrollmentId !== activeEnrollment.id ||
                  submission.content !== content || submission.courseTitle !== courseTitle ||
                  submission.dayLabel !== String(body.dayLabel || "Day1") ||
                  submission.attachmentUrl !== String(body.attachmentUrl || "") ||
                  submission.attachmentName !== String(body.attachmentName || "")) return changed();
              return {response:NextResponse.json({submission,replayed:true})};
            }
          }
          if (!open) return {response:NextResponse.json({error:"本期已结营，不能提交新心得。"}, {status:409})};
          const submission = await tx.preServiceSubmission.create({
            data: {
              id:receiptId,
              teacherId: selfTeacher.id,
              enrollmentId: activeEnrollment.id,
              courseTitle,
              dayLabel: String(body.dayLabel || "Day1"),
              content,
              attachmentUrl: String(body.attachmentUrl || ""),
              attachmentName: String(body.attachmentName || ""),
            },
          });
          return { response: NextResponse.json({ submission }, { status: 201 }), notify: () => notifyBusinessEvent({
            eventType: "preservice_submission",
            title: `新师培训心得提交：${selfTeacher.name}（${selfTeacher.project}）`,
            body: `${body.dayLabel || "Day1"} · 《${courseTitle}》`,
            linkUrl: "/preservice",
            severity: "info",
            targets,
            webhookLines: [
              `新师：${selfTeacher.name}（${selfTeacher.project}）`,
              `课程：《${courseTitle}》（${body.dayLabel || "Day1"}）`,
              "已在线提交至职前工作台，无需手工查收 163 邮件",
            ],
          }) };
        } else {
          const leaveDate = String(body.leaveDate ?? "").trim();
          if (!isCalendarDate(leaveDate)) {
            return {response: NextResponse.json({error:"请核对请假日期。"}, {status:400})};
          }
          const reason = String(body.reason || "").trim();
          if (!reason) {
            return { response: NextResponse.json({ error: "请填写请假原因" }, { status: 400 }) };
          }
          if (receiptId) {
            const leave = await tx.leaveRequest.findUnique({where:{id:receiptId}});
            if (leave) {
              if (leave.teacherId !== teacherId || leave.enrollmentId !== activeEnrollment.id ||
                  leave.leaveDate !== leaveDate || leave.reason !== reason ||
                  leave.proofNote !== String(body.proofNote || "")) return changed();
              return {response:NextResponse.json({leave,replayed:true})};
            }
          }
          if (!open) return {response:NextResponse.json({error:"本期已结营，不能提交新请假申请。"}, {status:409})};
          const leave = await tx.leaveRequest.create({
            data: {
              id:receiptId,
              teacherId: selfTeacher.id,
              enrollmentId: activeEnrollment.id,
              leaveDate,
              reason,
              proofNote: String(body.proofNote || ""),
            },
          });
          return { response: NextResponse.json({ leave }, { status: 201 }), notify: () => notifyBusinessEvent({
            eventType: "preservice_leave",
            title: `职前请假申请待批：${selfTeacher.name}（${selfTeacher.project} · ${leaveDate}）`,
            body: "请在职前训练营工作台查看安排。",
            linkUrl: "/preservice",
            severity: "warning",
            targets,
            webhookLines: [
              `申请人：${selfTeacher.name}（${selfTeacher.project}）`,
              `请假日期：${leaveDate}`,
              "请在职前训练营工作台核对安排。",
            ],
          }) };
        }
      }, { isolationLevel: "Serializable" });
      if (result.notify) await result.notify();
      return result.response;
    }

    // 2. 培训师 / 师训点评心得与审批请假
    if (action === "review_reflection" || action === "review_leave") {
      if (
        !userHasPermission(user, "score_preservice") &&
        !userHasPermission(user, "approve_preservice_exception")
      ) {
        return NextResponse.json({ error: "无权批改心得或审批请假" }, { status: 403 });
      }
      const id = String(body.id || "").trim();
      if (!id) return NextResponse.json({ error: "缺少记录 ID" }, { status: 400 });
      const now = new Date().toISOString().slice(0, 16).replace("T", " ");

      const missingEnrollment = () => NextResponse.json({error:"这条旧记录未能对应到本人的原报名，请联系师训核对。"}, {status:409});
      if (action === "review_reflection") {
        const existing = await prisma.preServiceSubmission.findUnique({
          where: { id },
          include: { teacher: true, enrollment:{select:{teacherId:true}} },
        });
        if (!existing || !canAccessTeacher(user, existing.teacher) ||
            !(permitsProject(user, "score_preservice", existing.teacher.project) ||
              permitsProject(user, "approve_preservice_exception", existing.teacher.project))) {
          return NextResponse.json({ error: "记录不存在或无权操作" }, { status: 404 });
        }
        if (user.teacherProfileId && existing.teacherId === user.teacherProfileId) {
          return NextResponse.json({ error: "不能审批或评分自己的职前记录" }, { status: 403 });
        }
        if (existing.enrollment?.teacherId !== existing.teacherId) return missingEnrollment();
        const reviewerComment = typeof body.reviewerComment === "string" ? body.reviewerComment.trim() : "";
        if (!reviewerComment) return NextResponse.json({error:"请先填写批注，原批注未修改。"}, {status:400});
        if (reviewerComment === existing.reviewerComment.trim()) {
          const {teacher: _teacher, enrollment: _enrollment, ...submission} = existing;
          return NextResponse.json({submission, unchanged:true});
        }
        if ((body.previousComment ?? "") !== existing.reviewerComment ||
            (body.previousReviewedAt ?? null) !== existing.reviewedAt) {
          return NextResponse.json({error:"这份心得已有新批注，请刷新核对后再修改。"}, {status:409});
        }
        const updated = await prisma.preServiceSubmission.update({
          where: {id, enrollmentId:existing.enrollmentId, reviewerComment:existing.reviewerComment, reviewedAt:existing.reviewedAt},
          data: {reviewerComment, reviewedBy:user.name, reviewedAt:new Date().toISOString()},
        });
        return NextResponse.json({ submission: updated });
      } else {
        const existing = await prisma.leaveRequest.findUnique({
          where: { id },
          include: { teacher: true, enrollment:{select:{teacherId:true}} },
        });
        if (!existing || !canAccessTeacher(user, existing.teacher) ||
            !(permitsProject(user, "score_preservice", existing.teacher.project) ||
              permitsProject(user, "approve_preservice_exception", existing.teacher.project))) {
          return NextResponse.json({ error: "请假申请不存在或无权操作" }, { status: 404 });
        }
        if (user.teacherProfileId && existing.teacherId === user.teacherProfileId) {
          return NextResponse.json({ error: "不能审批或评分自己的职前记录" }, { status: 403 });
        }
        if (existing.enrollment?.teacherId !== existing.teacherId) return missingEnrollment();
        if (body.status !== "已批准" && body.status !== "已驳回") {
          return NextResponse.json({error:"请明确选择批准或驳回。"}, {status:400});
        }
        if (existing.status !== "待审批") {
          return NextResponse.json({error:"这条请假已处理，未重复通知。请刷新核对结果。"}, {status:409});
        }
        const nextStatus = body.status;
        // Only the successful write may send a result notification.
        const updated = await prisma.leaveRequest.update({
          where: { id, enrollmentId:existing.enrollmentId, status:"待审批" },
          data: {
            status: nextStatus,
            reviewerName: user.name,
            reviewerNote: String(body.reviewerNote || "").trim(),
            reviewedAt: now,
          },
        });
        const ntUser = await prisma.user.findUnique({
          where: { teacherProfileId: existing.teacherId },
          select: { id: true },
        });
        if (ntUser) {
          await notifyBusinessEvent({
            eventType: "preservice_leave",
            title: `请假审批结果：${nextStatus}`,
            body: `${user.name} 处理了您 ${existing.leaveDate} 的请假申请${updated.reviewerNote ? `（${updated.reviewerNote}）` : ""}`,
            linkUrl: "/my-growth",
            severity: "info",
            targets: [{ userId: ntUser.id }],
            skipWebhook: true,
          });
        }
        return NextResponse.json({ leave: updated });
      }
    }

    // 3. 开营材料齐备核验（培训管理员可逐项纠正，仅保存在独立配置记录）
    if (action === "toggle_readiness") {
      if (
        !userHasPermission(user, "manage_cohorts") &&
        !userHasPermission(user, "manage_teachers")
      ) {
        return NextResponse.json({ error: "无权修改材料核验状态" }, { status: 403 });
      }
      const teacherId = typeof body.teacherId === "string" ? body.teacherId.trim() : "";
      if (!teacherId) return NextResponse.json({ error: "缺少学员" }, { status: 400 });
      if (user.teacherProfileId && user.teacherProfileId === teacherId) {
        return NextResponse.json({ error: "不能修改自己的材料核验状态" }, { status: 403 });
      }
      const field = body.field;
      if (
        (field !== "applyForm" && field !== "gpi" && field !== "material") ||
        typeof body.value !== "boolean"
      ) {
        return NextResponse.json({ error: "材料核验参数不完整" }, { status: 400 });
      }

      const teacher = await prisma.teacherProfile.findUnique({
        where: { id: teacherId },
        include: {
          assessment: {
            select: {
              interviewPdfName: true,
              firstInterviewer: true,
              gpiPdfName: true,
              gpiRecommendation: true,
              gpiBaseScore: true,
            },
          },
          _count: { select: { submissions: true } },
        },
      });
      if (!teacher) {
        return NextResponse.json({ error: "学员档案不存在" }, { status: 404 });
      }
      if (
        !canAccessTeacher(user, teacher) ||
        !(
          permitsProject(user, "manage_cohorts", teacher.project) ||
          permitsProject(user, "manage_teachers", teacher.project)
        )
      ) {
        return NextResponse.json({ error: "无权修改该学员的材料核验状态" }, { status: 403 });
      }

      const requestedEnrollmentId =
        typeof body.enrollmentId === "string" ? body.enrollmentId.trim() : "";
      const enrollment = requestedEnrollmentId
        ? await prisma.preServiceEnrollment.findUnique({ where: { id: requestedEnrollmentId } })
        : teacher.cohortId
          ? await prisma.preServiceEnrollment.findUnique({
              where: {
                uniqueKey: `${teacher.id}_${teacher.cohortId}_${teacher.trainingRound || 1}`,
              },
            })
          : null;
      if (requestedEnrollmentId && enrollment?.teacherId !== teacher.id) {
        return NextResponse.json({ error: "报名记录不存在或无权操作" }, { status: 404 });
      }
      if (!enrollment) {
        return NextResponse.json(
          { error: "当前学员暂无对应期次报名记录，无法保存材料核验状态" },
          { status: 409 }
        );
      }

      const configId = readinessConfigId(enrollment.id);
      const existing = await prisma.systemConfig.findUnique({
        where: { id: configId },
        select: { teachingResourcesJson: true },
      });
      const override = {
        ...parseReadinessOverride(existing?.teachingResourcesJson),
        [field]: body.value,
        updatedBy: user.name,
        updatedAt: new Date().toISOString(),
      };
      const serialized = JSON.stringify(override);
      await prisma.systemConfig.upsert({
        where: { id: configId },
        update: { teachingResourcesJson: serialized },
        create: { id: configId, teachingResourcesJson: serialized },
      });

      return NextResponse.json({
        success: true,
        enrollmentId: enrollment.id,
        readiness: resolvePreserviceReadiness({
          assessment: teacher.assessment,
          submissionCount: teacher._count?.submissions ?? 0,
          totalPoints: enrollment.totalPoints,
          override,
        }),
      });
    }

    // 4. 班期分班、撤回与异动管理
    if (
      !userHasPermission(user, "manage_cohorts") &&
      !userHasPermission(user, "approve_preservice_exception")
    ) {
      return NextResponse.json({ error: "无权执行训练营期次调度操作" }, { status: 403 });
    }

    if (action === "batch_enroll") {
      if (!userHasPermission(user, "manage_cohorts")) {
        return NextResponse.json({ error: "无权分班入营" }, { status: 403 });
      }
      const teacherIds = Array.isArray(body.teacherIds)
        ? body.teacherIds.map((x: unknown) => String(x))
        : [];
      const cohortId = String(body.cohortId || "").trim();
      if (teacherIds.length === 0 || !cohortId) {
        return NextResponse.json({ error: "请选择要入营的学员与目标培训期次" }, { status: 400 });
      }
      const cohort = await prisma.cohort.findUnique({
        where: { id: cohortId },
        include: { template: true },
      });
      if (!cohort) return NextResponse.json({ error: "目标期次不存在" }, { status: 404 });
      if (cohort.status !== "进行中") return conflict();

      const accounts: Array<{ name: string; username: string }> = [];
      let enrolled = 0, unchanged = 0, rejected = 0;
      for (const tid of new Set<string>(teacherIds)) {
        const result = await prisma.$transaction(async tx => {
          if (!await claimOpenCohort(tx,cohortId)) return "rejected";
          const t = await tx.teacherProfile.findUnique({where:{id:tid}});
          if (!t || !canAccessTeacher(user,t) || !permitsProject(user,"manage_cohorts",t.project)) return "rejected";
          if (body.rounds && body.rounds[tid] !== t.trainingRound) return "rejected";
          if (t.stage === "职前培训中" && t.cohortId === cohortId) return "unchanged";
          if (!["待入营","二培待分班"].includes(t.stage)) return "rejected";
          const round = t.trainingRound;
          const changed = await tx.teacherProfile.updateMany({
            where: {id:tid, stage:t.stage, trainingRound:round, updatedAt:t.updatedAt},
            data: {stage:"职前培训中", campStatus:"已报到", cohortId, drawOrder:null,
              finalDecisionStatus:"待定", admissionGate:"trainer", specialExamOverride:false,
              specialExamOverrideReason:"", pendingTransferProject:""},
          });
          if (!changed.count) return "rejected";
          const uniqueKey = `${tid}_${cohortId}_${round}`;
          const enrollment = await tx.preServiceEnrollment.upsert({
            where: {uniqueKey}, update: {status:"已入营"},
            create: {uniqueKey, teacherId:tid, cohortId, round},
          });
          await retireTrainer(tx,{...t,cohortId},user,"重新分班",true);
          await switchEnrollment(tx,enrollment);
          return {name:t.name, account:await ensureNewTeacherAccount(t,tx)};
        });
        if (result === "unchanged") { unchanged++; continue; }
        if (result === "rejected") { rejected++; continue; }
        const acc = result.account;
        if (acc.created) accounts.push({name:result.name, username:acc.username});
        enrolled++;
      }
      if (!enrolled && !unchanged && rejected) return conflict();
      return NextResponse.json({
        success: true, enrolled, unchanged, rejected,
        cohortName: cohort.name,
        createdAccounts: accounts,
      });
    }

    const teacherId = String(body.teacherId || "").trim();
    if (!teacherId && action !== "eliminate_below_threshold") {
      return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });
    }

    return await prisma.$transaction(async tx => {
      // 例外特批 / 淘汰 / 恢复需 approve_preservice_exception
      if (
        [
          "mark_noshow",
          "drop_out",
          "eliminate_below_threshold",
          "override_exam_entry",
          "restore_dropout",
        ].includes(action) &&
        !userHasPermission(user, "approve_preservice_exception")
      ) {
        return NextResponse.json(
          { error: "该操作涉及淘汰、退营恢复或低分特批，仅师训主管或教管经理有权限执行" },
          { status: 403 }
        );
      }

      if (action === "eliminate_below_threshold") {
        const ids: string[] = Array.isArray(body.teacherIds)
          ? body.teacherIds.map((x: unknown) => String(x))
          : teacherId
            ? [teacherId]
            : [];
        let count = 0;
        const targets = await tx.teacherProfile.findMany({where:{id:{in:ids}}, include:{
          ...scoreEntryInclude,
          cohort:{select:{pointsThreshold:true,template:{select:{passMode:true,itemsJson:true}}}},
          enrollments:{select:{...scoreEntryInclude.enrollments.select,scoresJson:true,subjectTestScore:true}},
        }});
        if (targets.length !== new Set(ids).size || targets.some(t => !canAccessTeacher(user,t) ||
          !permitsProject(user,"approve_preservice_exception",t.project) ||
          t.stage !== "职前培训中" || t.pendingTransferProject || !t.cohort ||
          (body.sourceCohortId !== undefined && t.cohortId !== body.sourceCohortId) ||
          (body.trainingRound !== undefined && t.trainingRound !== body.trainingRound) || trainingEvidence(t).eligible !== false)) return conflict();
        for (const t of targets) {
          const tid = t.id;
          await tx.teacherProfile.update({
            where: { id: tid, updatedAt:t.updatedAt },
            data: {
              stage: "职前淘汰",
              finalDecisionStatus: "不通过",
              finalDecisionBy: user.name,
              finalDecisionNote: String(body.reason || "职前积分未达门槛确认淘汰"),
              finalDecisionAt: new Date().toISOString().slice(0, 10),
            },
          });
          await retireTrainer(tx,t,user,"结束职前培训");
          await deactivateTeacherAccount(tid, tx);
          count++;
        }
        return NextResponse.json({ success: true, count });
      }

      const t = await tx.teacherProfile.findUnique({where:{id:teacherId}});
      if (!t || !canAccessTeacher(user,t) || !permitsProject(user,
          action === "revert_enroll" || action === "transfer_cohort" ? "manage_cohorts" : "approve_preservice_exception", t.project))
        return NextResponse.json({error:"学员不存在或无权操作"}, {status:404});
      const expected = action === "restore_dropout" ? "职前淘汰" : "职前培训中";
      if (t.stage !== expected || t.pendingTransferProject || t.admissionGate === "rejected" ||
          (body.sourceCohortId !== undefined && t.cohortId !== body.sourceCohortId) ||
          (body.trainingRound !== undefined && t.trainingRound !== body.trainingRound)) return conflict();

      // 误拉入班撤回
      if (action === "revert_enroll") {
        if (!userHasPermission(user, "manage_cohorts")) {
          return NextResponse.json({ error: "无权撤回入班操作" }, { status: 403 });
        }
        const round = t.trainingRound || 1;
        const existingExams = await tx.finalExamRecord.count({
          where: { teacherId, round },
        });
        if (existingExams > 0) {
          return NextResponse.json(
            { error: "该学员本轮已录入终试评委打分，不可直接撤回入班；请先删除评委打分或走退营流程" },
            { status: 400 }
          );
        }
        const revertedStage = round > 1 ? "二培待分班" : "待入营";
        await tx.teacherProfile.update({
          where: { id: teacherId, updatedAt:t.updatedAt },
          data: {
            stage: revertedStage,
            campStatus: round > 1 ? "已确认" : "待确认",
            cohortId: null,
            drawOrder: null,
            admissionGate: "",
          },
        });
        await retireTrainer(tx,t,user,"撤回入班",true);
        if (t.cohortId) {
          await tx.preServiceEnrollment.deleteMany({
            where: { teacherId, cohortId: t.cohortId, round },
          });
        }
        return NextResponse.json({ success: true, stage: revertedStage });
      }

      if (action === "mark_noshow") {
        if (t.cohortId) {
          await tx.preServiceEnrollment.updateMany({
            where: { teacherId, cohortId: t.cohortId, round: t.trainingRound || 1 },
            data: { status: "爽约" },
          });
        }
        await tx.teacherProfile.update({
          where: { id: teacherId, updatedAt:t.updatedAt },
          data: {
            campStatus: "爽约未到",
            stage: "职前淘汰",
            finalDecisionStatus: "不通过",
            finalDecisionBy: user.name,
            finalDecisionNote: String(body.reason || "已确认入营但未到营报到"),
            finalDecisionAt: new Date().toISOString().slice(0, 10),
          },
        });
        await retireTrainer(tx,t,user,"未入营");
        await deactivateTeacherAccount(teacherId, tx);
        return NextResponse.json({ success: true });
      }

      if (action === "transfer_cohort") {
        const targetCohortId = String(body.cohortId || "").trim();
        if (!targetCohortId) {
          return NextResponse.json({ error: "请选择调入期次" }, { status: 400 });
        }
        const cohort = await tx.cohort.findUnique({ where: { id: targetCohortId } });
        if (!cohort) {
          return NextResponse.json({ error: "学员或目标期次不存在" }, { status: 404 });
        }
        if (!userHasPermission(user, "manage_cohorts")) return NextResponse.json({error:"无权调期"}, {status:403});
        if (!await claimOpenCohort(tx,targetCohortId)) return conflict();
        if (targetCohortId === t.cohortId) return NextResponse.json({success:true,cohortName:cohort.name});
        const round = t.trainingRound || 1;
        const previous = t.cohortId && await tx.preServiceEnrollment.updateMany({
          where: { teacherId, cohortId: t.cohortId, round },
          data: { status: "请假调期" },
        });
        if ((!previous || !previous.count) && await tx.finalExamRecord.count({ where: { teacherId, round } })) {
          return NextResponse.json({ error: "原报名缺失，无法区分已有评分的期次，请先核对原报名再调期" }, { status: 409 });
        }
        const target = await tx.preServiceEnrollment.upsert({
          where: { uniqueKey: `${teacherId}_${targetCohortId}_${round}` },
          update: { status: "已入营" },
          create: {
            uniqueKey: `${teacherId}_${targetCohortId}_${round}`,
            teacherId,
            cohortId: targetCohortId,
            round,
            status: "已入营",
          },
        });
        await tx.teacherProfile.update({
          where: { id: teacherId, updatedAt:t.updatedAt },
          data: {
            cohortId: targetCohortId,
            specialExamOverride: !!target.overrideReason, specialExamOverrideReason: target.overrideReason,
            drawOrder: null,
            stage: "职前培训中",
            campStatus: "已报到",
          },
        });
        await retireTrainer(tx,t,user,"调出原期次");
        await retireTrainer(tx,{...t,cohortId:targetCohortId},user,"重新调入",true);
        await switchEnrollment(tx,target);
        await tx.configAuditLog.create({
          data: {
            operatorName: user.name,
            operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
            summary: `将学员 ${t.name} 调期至「${cohort.name}」（原因：${body.reason || "请假/延期下期"}）`,
          },
        });
        return NextResponse.json({ success: true, cohortName: cohort.name });
      }

      if (action === "drop_out") {
        const reason = String(body.reason || "训练营中途退营/劝退").trim();
        if (t.cohortId) {
          await tx.preServiceEnrollment.updateMany({
            where: { teacherId, cohortId: t.cohortId, round: t.trainingRound || 1 },
            data: { status: "退营" },
          });
        }
        await tx.teacherProfile.update({
          where: { id: teacherId, updatedAt:t.updatedAt },
          data: {
            stage: "职前淘汰",
            finalDecisionStatus: "不通过",
            finalDecisionBy: user.name,
            finalDecisionNote: reason,
            finalDecisionAt: new Date().toISOString().slice(0, 10),
          },
        });
        await retireTrainer(tx,t,user,"退营");
        await deactivateTeacherAccount(teacherId, tx);
        return NextResponse.json({ success: true });
      }

      if (action === "restore_dropout") {
        if (t.cohortId && !await claimOpenCohort(tx,t.cohortId)) return conflict();
        const nextStage = t.cohortId ? "职前培训中" : t.trainingRound > 1 ? "二培待分班" : "待入营";
        if (t.cohortId) {
          await tx.preServiceEnrollment.updateMany({
            where: { teacherId, cohortId: t.cohortId, round: t.trainingRound || 1 },
            data: { status: "已入营" },
          });
        }
        await tx.teacherProfile.update({
          where: { id: teacherId, updatedAt:t.updatedAt },
          data: {
            stage: nextStage,
            campStatus: t.cohortId ? "已报到" : "待确认",
            finalDecisionStatus: "待定",
          },
        });
        await retireTrainer(tx,t,user,"退营后重新入营",true);
        await ensureNewTeacherAccount({
          id: t.id,
          candidateCode: t.candidateCode,
          name: t.name,
          project: t.project,
          email: t.email,
        }, tx);
        return NextResponse.json({ success: true, stage: nextStage });
      }

      if (action === "override_exam_entry") {
        const reason = String(body.reason || "").trim();
        if (!reason) {
          return NextResponse.json({ error: "未达积分线特批参试必须填写理由" }, { status: 400 });
        }
        await tx.teacherProfile.update({
          where: { id: teacherId, updatedAt:t.updatedAt },
          data: {
            specialExamOverride: true,
            specialExamOverrideReason: reason,
          },
        });
        if (t.cohortId) {
          await tx.preServiceEnrollment.updateMany({
            where: { teacherId, cohortId: t.cohortId, round: t.trainingRound || 1 },
            data: { overrideReason: reason },
          });
        }
        await tx.configAuditLog.create({
          data: {
            operatorName: user.name,
            operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
            summary: `特批未达线学员 ${t.name} 进入终试（理由：${reason}）`,
          },
        });
        return NextResponse.json({ success: true });
      }

      return NextResponse.json({ error: "不支持的训练营操作类型" }, { status: 400 });
    });
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && (err.code === "P2025" || err.code === "P2034" || err.code === "P2002")) {
      return reviewing ? NextResponse.json({error:"记录已经变化，请刷新核对最新结果。"}, {status:409}) : conflict();
    }
    console.error("POST /api/preservice error:", err);
    return NextResponse.json({ error: "执行训练营调度失败" }, { status: 500 });
  }
}
