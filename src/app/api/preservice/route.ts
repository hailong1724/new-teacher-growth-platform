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

function clamp(val: number, max: number): number {
  if (Number.isNaN(val)) return 0;
  return Math.max(0, Math.min(max, val));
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
        const n = Number(v);
        if (Number.isFinite(n)) out[k] = n;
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

async function upsertEnrollmentAndSyncSnapshot(params: {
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
  const existingSnapshot = await prisma.preServiceScore.findUnique({
    where: { teacherId: params.teacherId },
  });

  let existingEnrollment = params.cohortId
    ? await prisma.preServiceEnrollment.findUnique({
        where: { uniqueKey: `${params.teacherId}_${params.cohortId}_${params.round}` },
      })
    : await prisma.preServiceEnrollment.findFirst({
        where: { teacherId: params.teacherId, round: params.round },
        orderBy: { createdAt: "desc" },
      });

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
      if (params.scoresPatch[item.code] !== undefined && params.scoresPatch[item.code] !== "") {
        baseMap[item.code] = clamp(Number(params.scoresPatch[item.code]), item.maxScore);
      } else if (baseMap[item.code] === undefined) {
        baseMap[item.code] = item.defaultScore;
      }
    }
  } else if (params.clearScores) {
    for (const item of params.templateItems) {
      baseMap[item.code] = 0;
    }
  }

  const totalPoints = calcDynamicPreServicePoints(params.templateItems, baseMap);
  const focusTagsJson = normalizeFocusTagsJson(
    params.focusTags,
    existingEnrollment?.focusTagsJson ?? existingSnapshot?.focusTagsJson
  );

  const subTestScore = params.clearScores
    ? null
    : params.subjectTestScore !== undefined && params.subjectTestScore !== "" && params.subjectTestScore !== null
      ? clamp(Number(params.subjectTestScore), 100)
      : (existingEnrollment?.subjectTestScore ?? existingSnapshot?.subjectTestScore ?? null);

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
    existingEnrollment = await prisma.preServiceEnrollment.upsert({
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

  const snapshot = await prisma.preServiceScore.upsert({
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

    const [cohorts, templates, allTeachers, pendingRaw, submissions, leaveRequests] = await Promise.all([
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
        where: cohortId && cohortId !== "全部" ? { cohortId } : undefined,
        include: {
          cohort: { include: { template: true } },
          preService: true,
          enrollments: {
            include: { cohort: { include: { template: true } } },
            orderBy: { round: "desc" },
          },
          finalExams: { orderBy: { createdAt: "desc" } },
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
        include: {
          teacher: { select: { id: true, name: true, project: true, cohortId: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      prisma.leaveRequest.findMany({
        include: {
          teacher: { select: { id: true, name: true, project: true, cohortId: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
    ]);

    const accessibleTeachers = allTeachers.filter((t) => canAccessTeacher(user, t));
    const pendingCandidates = pendingRaw.filter((t) => canAccessTeacher(user, t));
    const accessibleIds = new Set(accessibleTeachers.map((t) => t.id));

    return NextResponse.json({
      cohorts: cohorts.map((c) => ({
        ...c,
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
      teachers: accessibleTeachers,
      pendingCandidates,
      submissions: submissions.filter((s) => accessibleIds.has(s.teacherId)),
      leaveRequests: leaveRequests.filter((l) => accessibleIds.has(l.teacherId)),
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

    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
    if (!teacher) return NextResponse.json({ error: "学员档案不存在" }, { status: 404 });
    if (!canAccessTeacher(user, teacher)) {
      return NextResponse.json({ error: "无权为非管辖项目学员录入职前评分" }, { status: 403 });
    }

    const templateItems = await resolveTeacherTemplateItems(teacher.cohortId);
    const scoresPatch =
      body.scores && typeof body.scores === "object"
        ? (body.scores as Record<string, unknown>)
        : (body as Record<string, unknown>);

    const result = await upsertEnrollmentAndSyncSnapshot({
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

    return NextResponse.json({
      preService: result.snapshot,
      enrollment: result.enrollment,
    });
  } catch (err) {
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

    let saved = 0;
    for (const r of rows) {
      const teacherId = String(r.teacherId || "");
      if (!teacherId) continue;

      const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!teacher || !canAccessTeacher(user, teacher)) continue;

      const templateItems = await resolveTeacherTemplateItems(teacher.cohortId);
      const scoresPatch =
        r.scores && typeof r.scores === "object"
          ? (r.scores as Record<string, unknown>)
          : r;

      await upsertEnrollmentAndSyncSnapshot({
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
      saved++;
    }

    return NextResponse.json({ success: true, saved });
  } catch (err) {
    console.error("PUT /api/preservice error:", err);
    return NextResponse.json({ error: "批量保存失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const action = String(body.action || "");

    // 1. 新师本人在线提交心得 / 请假（替代 163 邮件手工抄送 7 人）
    if (action === "submit_reflection" || action === "submit_leave") {
      if (!userHasRole(user, "new_teacher") || !user.teacherProfileId) {
        return NextResponse.json({ error: "仅在训新师本人可在线提交心得与请假" }, { status: 403 });
      }
      const selfTeacher = await prisma.teacherProfile.findUnique({
        where: { id: user.teacherProfileId },
      });
      if (!selfTeacher) {
        return NextResponse.json({ error: "未关联新师档案" }, { status: 404 });
      }

      const activeEnrollment = selfTeacher.cohortId
        ? await prisma.preServiceEnrollment.findUnique({
            where: {
              uniqueKey: `${selfTeacher.id}_${selfTeacher.cohortId}_${selfTeacher.trainingRound || 1}`,
            },
          })
        : null;

      const targets = [
        { role: "trainer", project: selfTeacher.project },
        { role: "training_lead" },
        { role: "training_specialist" },
        { role: "project_supervisor", project: selfTeacher.project },
        { role: "project_manager", project: selfTeacher.project },
        { role: "teaching_center_mgr" },
      ];

      if (action === "submit_reflection") {
        const courseTitle = String(body.courseTitle || "").trim();
        const content = String(body.content || "").trim();
        if (!courseTitle || !content) {
          return NextResponse.json({ error: "请填写课程主题与学习心得" }, { status: 400 });
        }
        const submission = await prisma.preServiceSubmission.create({
          data: {
            teacherId: selfTeacher.id,
            enrollmentId: activeEnrollment?.id ?? null,
            courseTitle,
            dayLabel: String(body.dayLabel || "Day1"),
            content,
            attachmentUrl: String(body.attachmentUrl || ""),
            attachmentName: String(body.attachmentName || ""),
          },
        });
        await notifyBusinessEvent({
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
        });
        return NextResponse.json({ submission }, { status: 201 });
      } else {
        const leaveDate = String(body.leaveDate || new Date().toISOString().slice(0, 10)).trim();
        const reason = String(body.reason || "").trim();
        if (!reason) {
          return NextResponse.json({ error: "请填写请假原因" }, { status: 400 });
        }
        const leave = await prisma.leaveRequest.create({
          data: {
            teacherId: selfTeacher.id,
            enrollmentId: activeEnrollment?.id ?? null,
            leaveDate,
            reason,
            proofNote: String(body.proofNote || ""),
          },
        });
        await notifyBusinessEvent({
          eventType: "preservice_leave",
          title: `职前请假申请待批：${selfTeacher.name}（${selfTeacher.project} · ${leaveDate}）`,
          body: reason,
          linkUrl: "/preservice",
          severity: "warning",
          targets,
          webhookLines: [
            `申请人：${selfTeacher.name}（${selfTeacher.project}）`,
            `请假日期：${leaveDate} · 原因：${reason}`,
            "已按项目抄送链自动提醒培训师、师训中心、项目负责及教管经理",
          ],
        });
        return NextResponse.json({ leave }, { status: 201 });
      }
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

      if (action === "review_reflection") {
        const existing = await prisma.preServiceSubmission.findUnique({
          where: { id },
          include: { teacher: true },
        });
        if (!existing || !canAccessTeacher(user, existing.teacher)) {
          return NextResponse.json({ error: "记录不存在或无权操作" }, { status: 404 });
        }
        const updated = await prisma.preServiceSubmission.update({
          where: { id },
          data: {
            reviewerComment: String(body.reviewerComment || "").trim() || "已阅，继续加油",
            reviewedBy: user.name,
            reviewedAt: now,
          },
        });
        return NextResponse.json({ submission: updated });
      } else {
        const existing = await prisma.leaveRequest.findUnique({
          where: { id },
          include: { teacher: true },
        });
        if (!existing || !canAccessTeacher(user, existing.teacher)) {
          return NextResponse.json({ error: "请假申请不存在或无权操作" }, { status: 404 });
        }
        const nextStatus = body.status === "已驳回" ? "已驳回" : "已批准";
        const updated = await prisma.leaveRequest.update({
          where: { id },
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

    // 3. 班期分班、撤回与异动管理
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

      const accounts: Array<{ name: string; username: string; initialPassword?: string }> = [];
      let enrolled = 0;

      for (const tid of teacherIds) {
        const t = await prisma.teacherProfile.findUnique({ where: { id: tid } });
        if (!t || !canAccessTeacher(user, t)) continue;
        const round = t.trainingRound || 1;
        await prisma.teacherProfile.update({
          where: { id: tid },
          data: {
            stage: "职前培训中",
            campStatus: "已报到",
            cohortId,
            drawOrder: null,
            finalDecisionStatus: "待定",
            admissionGate: "trainer",
            specialExamOverride: false,
            specialExamOverrideReason: "",
          },
        });
        await prisma.preServiceEnrollment.upsert({
          where: { uniqueKey: `${tid}_${cohortId}_${round}` },
          update: { status: "已入营" },
          create: {
            uniqueKey: `${tid}_${cohortId}_${round}`,
            teacherId: tid,
            cohortId,
            round,
            status: "已入营",
          },
        });
        await prisma.preServiceScore.upsert({
          where: { teacherId: tid },
          update: { totalPoints: 0 },
          create: { teacherId: tid, totalPoints: 0 },
        });
        const acc = await ensureNewTeacherAccount({
          id: t.id,
          candidateCode: t.candidateCode,
          name: t.name,
          project: t.project,
          email: t.email,
        });
        if (acc.created) {
          accounts.push({
            name: t.name,
            username: acc.username,
            initialPassword: acc.initialPassword,
          });
        }
        enrolled++;
      }

      return NextResponse.json({
        success: true,
        enrolled,
        cohortName: cohort.name,
        createdAccounts: accounts,
      });
    }

    const teacherId = String(body.teacherId || "").trim();
    if (!teacherId && action !== "eliminate_below_threshold") {
      return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });
    }

    // 误拉入班撤回
    if (action === "revert_enroll") {
      if (!userHasPermission(user, "manage_cohorts")) {
        return NextResponse.json({ error: "无权撤回入班操作" }, { status: 403 });
      }
      const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!t || !canAccessTeacher(user, t)) {
        return NextResponse.json({ error: "学员不存在或无权操作" }, { status: 404 });
      }
      const round = t.trainingRound || 1;
      const existingExams = await prisma.finalExamRecord.count({
        where: { teacherId, round },
      });
      if (existingExams > 0) {
        return NextResponse.json(
          { error: "该学员本轮已录入终试评委打分，不可直接撤回入班；请先删除评委打分或走退营流程" },
          { status: 400 }
        );
      }
      if (t.cohortId) {
        await prisma.preServiceEnrollment.deleteMany({
          where: { teacherId, cohortId: t.cohortId, round },
        });
      }
      const revertedStage = round > 1 ? "二培待分班" : "待入营";
      await prisma.teacherProfile.update({
        where: { id: teacherId },
        data: {
          stage: revertedStage,
          campStatus: round > 1 ? "已确认" : "待确认",
          cohortId: null,
          drawOrder: null,
          admissionGate: "",
        },
      });
      return NextResponse.json({ success: true, stage: revertedStage });
    }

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

    if (action === "mark_noshow") {
      const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!t || !canAccessTeacher(user, t)) {
        return NextResponse.json({ error: "学员不存在或无权操作" }, { status: 404 });
      }
      if (t.cohortId) {
        await prisma.preServiceEnrollment.updateMany({
          where: { teacherId, cohortId: t.cohortId, round: t.trainingRound || 1 },
          data: { status: "爽约" },
        });
      }
      await prisma.teacherProfile.update({
        where: { id: teacherId },
        data: {
          campStatus: "爽约未到",
          stage: "职前淘汰",
          finalDecisionStatus: "不通过",
          finalDecisionBy: user.name,
          finalDecisionNote: String(body.reason || "已确认入营但未到营报到"),
          finalDecisionAt: new Date().toISOString().slice(0, 10),
        },
      });
      await deactivateTeacherAccount(teacherId);
      return NextResponse.json({ success: true });
    }

    if (action === "transfer_cohort") {
      const targetCohortId = String(body.cohortId || "").trim();
      if (!targetCohortId) {
        return NextResponse.json({ error: "请选择调入期次" }, { status: 400 });
      }
      const [t, cohort] = await Promise.all([
        prisma.teacherProfile.findUnique({ where: { id: teacherId } }),
        prisma.cohort.findUnique({ where: { id: targetCohortId } }),
      ]);
      if (!t || !cohort || !canAccessTeacher(user, t)) {
        return NextResponse.json({ error: "学员或目标期次不存在" }, { status: 404 });
      }
      const round = t.trainingRound || 1;
      if (t.cohortId && t.cohortId !== targetCohortId) {
        await prisma.preServiceEnrollment.updateMany({
          where: { teacherId, cohortId: t.cohortId, round },
          data: { status: "请假调期" },
        });
      }
      await prisma.preServiceEnrollment.upsert({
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
      await prisma.teacherProfile.update({
        where: { id: teacherId },
        data: {
          cohortId: targetCohortId,
          drawOrder: null,
          stage: "职前培训中",
          campStatus: "已报到",
        },
      });
      await prisma.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary: `将学员 ${t.name} 调期至「${cohort.name}」（原因：${body.reason || "请假/延期下期"}）`,
        },
      });
      return NextResponse.json({ success: true, cohortName: cohort.name });
    }

    if (action === "drop_out") {
      const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!t || !canAccessTeacher(user, t)) {
        return NextResponse.json({ error: "学员不存在或无权操作" }, { status: 404 });
      }
      const reason = String(body.reason || "训练营中途退营/劝退").trim();
      if (t.cohortId) {
        await prisma.preServiceEnrollment.updateMany({
          where: { teacherId, cohortId: t.cohortId, round: t.trainingRound || 1 },
          data: { status: "退营" },
        });
      }
      await prisma.teacherProfile.update({
        where: { id: teacherId },
        data: {
          stage: "职前淘汰",
          finalDecisionStatus: "不通过",
          finalDecisionBy: user.name,
          finalDecisionNote: reason,
          finalDecisionAt: new Date().toISOString().slice(0, 10),
        },
      });
      await deactivateTeacherAccount(teacherId);
      return NextResponse.json({ success: true });
    }

    if (action === "restore_dropout") {
      const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!t || !canAccessTeacher(user, t)) {
        return NextResponse.json({ error: "学员不存在或无权操作" }, { status: 404 });
      }
      const nextStage = t.cohortId ? "职前培训中" : t.trainingRound > 1 ? "二培待分班" : "待入营";
      if (t.cohortId) {
        await prisma.preServiceEnrollment.updateMany({
          where: { teacherId, cohortId: t.cohortId, round: t.trainingRound || 1 },
          data: { status: "已入营" },
        });
      }
      await prisma.teacherProfile.update({
        where: { id: teacherId },
        data: {
          stage: nextStage,
          campStatus: t.cohortId ? "已报到" : "待确认",
          finalDecisionStatus: "待定",
        },
      });
      await ensureNewTeacherAccount({
        id: t.id,
        candidateCode: t.candidateCode,
        name: t.name,
        project: t.project,
        email: t.email,
      });
      return NextResponse.json({ success: true, stage: nextStage });
    }

    if (action === "eliminate_below_threshold") {
      const ids: string[] = Array.isArray(body.teacherIds)
        ? body.teacherIds.map((x: unknown) => String(x))
        : teacherId
          ? [teacherId]
          : [];
      let count = 0;
      for (const tid of ids) {
        const t = await prisma.teacherProfile.findUnique({ where: { id: tid } });
        if (!t || !canAccessTeacher(user, t)) continue;
        await prisma.teacherProfile.update({
          where: { id: tid },
          data: {
            stage: "职前淘汰",
            finalDecisionStatus: "不通过",
            finalDecisionBy: user.name,
            finalDecisionNote: String(body.reason || "职前积分未达门槛确认淘汰"),
            finalDecisionAt: new Date().toISOString().slice(0, 10),
          },
        });
        await deactivateTeacherAccount(tid);
        count++;
      }
      return NextResponse.json({ success: true, count });
    }

    if (action === "override_exam_entry") {
      const reason = String(body.reason || "").trim();
      if (!reason) {
        return NextResponse.json({ error: "未达积分线特批参试必须填写理由" }, { status: 400 });
      }
      const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!t || !canAccessTeacher(user, t)) {
        return NextResponse.json({ error: "学员不存在或无权操作" }, { status: 404 });
      }
      await prisma.teacherProfile.update({
        where: { id: teacherId },
        data: {
          specialExamOverride: true,
          specialExamOverrideReason: reason,
        },
      });
      if (t.cohortId) {
        await prisma.preServiceEnrollment.updateMany({
          where: { teacherId, cohortId: t.cohortId, round: t.trainingRound || 1 },
          data: { overrideReason: reason },
        });
      }
      await prisma.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary: `特批未达线学员 ${t.name} 进入终试（理由：${reason}）`,
        },
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "不支持的训练营操作类型" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/preservice error:", err);
    return NextResponse.json({ error: "执行训练营调度失败" }, { status: 500 });
  }
}
