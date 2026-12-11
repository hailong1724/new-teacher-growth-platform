import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ROLES, calcPreServiceTotal } from "@/lib/domain";
import { canAccessTeacher, getSessionUser, userHasPermission } from "@/lib/auth";
import { ensureNewTeacherAccount } from "@/lib/teacher-account";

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

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "score_preservice")) {
      return NextResponse.json({ error: "无权录入职前训练营积分" }, { status: 403 });
    }

    const body = await req.json();
    const { teacherId } = body;
    if (!teacherId) return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });

    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
    if (!teacher) return NextResponse.json({ error: "学员档案不存在" }, { status: 404 });
    if (!canAccessTeacher(user, teacher)) {
      return NextResponse.json({ error: "无权为该学员录入职前评分" }, { status: 403 });
    }

    const existing = await prisma.preServiceScore.findUnique({ where: { teacherId } });

    const d1a = clamp(Number(body.day1Attendance ?? existing?.day1Attendance ?? 5), 5);
    const d1t = clamp(Number(body.day1Task ?? existing?.day1Task ?? 5), 5);
    const d1v = clamp(Number(body.day1Video ?? existing?.day1Video ?? 8), 10);
    const d2a = clamp(Number(body.day2Attendance ?? existing?.day2Attendance ?? 5), 5);
    const d2t = clamp(Number(body.day2Task ?? existing?.day2Task ?? 5), 5);
    const d2p = clamp(Number(body.day2Practice ?? existing?.day2Practice ?? 8), 10);
    const d2v = clamp(Number(body.day2Video ?? existing?.day2Video ?? 8), 10);
    const d3a = clamp(Number(body.day3Attendance ?? existing?.day3Attendance ?? 5), 5);

    const totalPoints = calcPreServiceTotal({
      day1Attendance: d1a,
      day1Task: d1t,
      day1Video: d1v,
      day2Attendance: d2a,
      day2Task: d2t,
      day2Practice: d2p,
      day2Video: d2v,
      day3Attendance: d3a,
    });

    const focusTagsJson = normalizeFocusTagsJson(
      body.focusTags ?? body.focusTagsJson,
      existing?.focusTagsJson
    );

    const updated = await prisma.preServiceScore.upsert({
      where: { teacherId },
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
        subjectTestScore:
          body.subjectTestScore !== undefined && body.subjectTestScore !== ""
            ? clamp(Number(body.subjectTestScore), 100)
            : existing?.subjectTestScore,
        trainerStageEval: body.trainerStageEval ?? existing?.trainerStageEval ?? "",
        trainerAttitudeEval: body.trainerAttitudeEval ?? existing?.trainerAttitudeEval ?? "",
        trainerSocialEval: body.trainerSocialEval ?? existing?.trainerSocialEval ?? "",
        first4WeeksFocus: body.first4WeeksFocus ?? existing?.first4WeeksFocus ?? "",
        focusTagsJson,
      },
      create: {
        teacherId,
        day1Attendance: d1a,
        day1Task: d1t,
        day1Video: d1v,
        day2Attendance: d2a,
        day2Task: d2t,
        day2Practice: d2p,
        day2Video: d2v,
        day3Attendance: d3a,
        totalPoints,
        subjectTestScore: body.subjectTestScore ? clamp(Number(body.subjectTestScore), 100) : null,
        trainerStageEval: body.trainerStageEval ?? "",
        trainerAttitudeEval: body.trainerAttitudeEval ?? "",
        trainerSocialEval: body.trainerSocialEval ?? "",
        first4WeeksFocus: body.first4WeeksFocus ?? "",
        focusTagsJson,
      },
    });

    return NextResponse.json({ preService: updated });
  } catch (err) {
    console.error("PATCH /api/preservice error:", err);
    return NextResponse.json({ error: "更新职前积分失败" }, { status: 500 });
  }
}

/**
 * 批量表格式保存（培训师按天在全班表格里一次性保存）
 */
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

      const existing = await prisma.preServiceScore.findUnique({ where: { teacherId } });
      const d1a = clamp(Number(r.day1Attendance ?? existing?.day1Attendance ?? 5), 5);
      const d1t = clamp(Number(r.day1Task ?? existing?.day1Task ?? 5), 5);
      const d1v = clamp(Number(r.day1Video ?? existing?.day1Video ?? 8), 10);
      const d2a = clamp(Number(r.day2Attendance ?? existing?.day2Attendance ?? 5), 5);
      const d2t = clamp(Number(r.day2Task ?? existing?.day2Task ?? 5), 5);
      const d2p = clamp(Number(r.day2Practice ?? existing?.day2Practice ?? 8), 10);
      const d2v = clamp(Number(r.day2Video ?? existing?.day2Video ?? 8), 10);
      const d3a = clamp(Number(r.day3Attendance ?? existing?.day3Attendance ?? 5), 5);

      const totalPoints = calcPreServiceTotal({
        day1Attendance: d1a,
        day1Task: d1t,
        day1Video: d1v,
        day2Attendance: d2a,
        day2Task: d2t,
        day2Practice: d2p,
        day2Video: d2v,
        day3Attendance: d3a,
      });

      const focusTagsJson = normalizeFocusTagsJson(
        r.focusTags ?? r.focusTagsJson,
        existing?.focusTagsJson
      );

      await prisma.preServiceScore.upsert({
        where: { teacherId },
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
          subjectTestScore:
            r.subjectTestScore !== undefined && r.subjectTestScore !== "" && r.subjectTestScore !== null
              ? clamp(Number(r.subjectTestScore), 100)
              : existing?.subjectTestScore,
          trainerStageEval: r.trainerStageEval !== undefined ? String(r.trainerStageEval) : existing?.trainerStageEval ?? "",
          trainerAttitudeEval: r.trainerAttitudeEval !== undefined ? String(r.trainerAttitudeEval) : existing?.trainerAttitudeEval ?? "",
          trainerSocialEval: r.trainerSocialEval !== undefined ? String(r.trainerSocialEval) : existing?.trainerSocialEval ?? "",
          first4WeeksFocus: r.first4WeeksFocus !== undefined ? String(r.first4WeeksFocus) : existing?.first4WeeksFocus ?? "",
          focusTagsJson,
        },
        create: {
          teacherId,
          day1Attendance: d1a,
          day1Task: d1t,
          day1Video: d1v,
          day2Attendance: d2a,
          day2Task: d2t,
          day2Practice: d2p,
          day2Video: d2v,
          day3Attendance: d3a,
          totalPoints,
          subjectTestScore:
            r.subjectTestScore !== undefined && r.subjectTestScore !== "" && r.subjectTestScore !== null
              ? clamp(Number(r.subjectTestScore), 100)
              : null,
          trainerStageEval: r.trainerStageEval !== undefined ? String(r.trainerStageEval) : "",
          trainerAttitudeEval: r.trainerAttitudeEval !== undefined ? String(r.trainerAttitudeEval) : "",
          trainerSocialEval: r.trainerSocialEval !== undefined ? String(r.trainerSocialEval) : "",
          first4WeeksFocus: r.first4WeeksFocus !== undefined ? String(r.first4WeeksFocus) : "",
          focusTagsJson,
        },
      });
      saved++;
    }

    return NextResponse.json({ success: true, saved });
  } catch (err) {
    console.error("PUT /api/preservice error:", err);
    return NextResponse.json({ error: "批量保存失败" }, { status: 500 });
  }
}

/**
 * POST /api/preservice
 * 训练营调度动作：batch_enroll | mark_noshow | transfer_cohort | drop_out | eliminate_below_threshold | override_exam_entry
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (
      !user ||
      (!userHasPermission(user, "manage_cohorts") &&
        !userHasPermission(user, "score_preservice"))
    ) {
      return NextResponse.json({ error: "无权执行训练营期次调度操作" }, { status: 403 });
    }

    const body = await req.json();
    const action = String(body.action || "");

    if (action === "batch_enroll") {
      const teacherIds = Array.isArray(body.teacherIds)
        ? body.teacherIds.map((x: unknown) => String(x))
        : [];
      const cohortId = String(body.cohortId || "").trim();
      if (teacherIds.length === 0 || !cohortId) {
        return NextResponse.json({ error: "请选择要入营的学员与目标培训期次" }, { status: 400 });
      }
      const cohort = await prisma.cohort.findUnique({ where: { id: cohortId } });
      if (!cohort) {
        return NextResponse.json({ error: "目标期次不存在" }, { status: 404 });
      }

      const accounts: Array<{ name: string; username: string; initialPassword?: string }> = [];
      let enrolled = 0;

      for (const tid of teacherIds) {
        const t = await prisma.teacherProfile.findUnique({ where: { id: tid } });
        if (!t || !canAccessTeacher(user, t)) continue;
        await prisma.teacherProfile.update({
          where: { id: tid },
          data: {
            stage: "职前培训中",
            campStatus: "已报到",
            cohortId,
          },
        });
        await prisma.preServiceScore.upsert({
          where: { teacherId: tid },
          update: {},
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

    if (action === "mark_noshow") {
      const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!t || !canAccessTeacher(user, t)) {
        return NextResponse.json({ error: "学员不存在或无权操作" }, { status: 404 });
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
      return NextResponse.json({ success: true });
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
