import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, sanitizeTeacherForRole, userHasPermission } from "@/lib/auth";
import { calcFiscalQuarter, classifyChurnWindow } from "@/lib/domain";
import { getTeacherMatchedTrackingBadges, safeParseScoreMap } from "@/lib/analytics-engine";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const { id } = await context.params;
    const teacher = await prisma.teacherProfile.findUnique({
      where: { id },
      include: {
        cohort: true,
        assessment: true,
        preService: true,
        finalExams: { orderBy: { createdAt: "desc" } },
        mentorshipLogs: { orderBy: { logDate: "desc" } },
        teachingMetrics: { orderBy: { period: "desc" } },
        probationReview: true,
        churnRecord: true,
        assignmentLogs: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!teacher) {
      return NextResponse.json({ error: "未找到该新师档案" }, { status: 404 });
    }

    if (user.role === "new_teacher" && teacher.id !== user.teacherProfileId) {
      return NextResponse.json({ error: "无权查看他人档案" }, { status: 403 });
    }
    if (
      user.role === "mentor" &&
      teacher.mentorId !== user.mentorProfileId &&
      teacher.mentorName !== user.name
    ) {
      return NextResponse.json({ error: "仅可查看本人带教新师档案" }, { status: 403 });
    }
    if (
      user.role === "project_supervisor" &&
      user.project &&
      teacher.project !== user.project
    ) {
      return NextResponse.json({ error: "仅可查看本项目新师档案" }, { status: 403 });
    }

    const showSensitive = userHasPermission(user, "view_sensitive_gpi");
    const savedRules = showSensitive
      ? await prisma.savedAnalyticsMetric.findMany({ orderBy: { createdAt: "desc" } })
      : [];

    return NextResponse.json({
      teacher: {
        ...sanitizeTeacherForRole(
          teacher as unknown as Record<string, unknown>,
          user.role,
          user.permissions
        ),
        matchedTrackingBadges: showSensitive
          ? getTeacherMatchedTrackingBadges(teacher, savedRules)
          : [],
      },
    });
  } catch (err) {
    console.error("GET /api/teachers/[id] error:", err);
    return NextResponse.json({ error: "获取档案详情失败" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const { id } = await context.params;
    const body = await req.json();

    // 动作 1：办理入职
    if (body.action === "onboard") {
      if (!userHasPermission(user, "manage_teachers")) {
        return NextResponse.json({ error: "无权办理入职" }, { status: 403 });
      }
      const updated = await prisma.teacherProfile.update({
        where: { id },
        data: {
          stage: "项目试用期",
          onboardDate: body.onboardDate || new Date().toISOString().slice(0, 10),
          contractType: body.contractType || "正式",
          onboardWeeks: 1,
        },
      });
      return NextResponse.json({ teacher: updated });
    }

    // 动作 2：登记离职
    if (body.action === "churn") {
      if (!userHasPermission(user, "manage_teachers") && !userHasPermission(user, "approve_probation")) {
        return NextResponse.json({ error: "无权登记离职" }, { status: 403 });
      }
      const existing = await prisma.teacherProfile.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "档案不存在" }, { status: 404 });

      const leaveDate = body.leaveDate || new Date().toISOString().slice(0, 10);
      const onboardDate = existing.onboardDate || leaveDate;
      const days = Math.max(
        1,
        Math.round(
          (new Date(leaveDate).getTime() - new Date(onboardDate).getTime()) /
            (1000 * 86400)
        )
      );

      await prisma.teacherProfile.update({
        where: { id },
        data: { stage: "短期离职" },
      });

      const uKey = `${existing.name}_${onboardDate}_${leaveDate}`;
      await prisma.churnRecord.upsert({
        where: { uniqueKey: uKey },
        update: {
          rawReason: body.rawReason || "个人原因",
          leaveCategory: body.leaveCategory || "主动离职",
          tenureDays: days,
          churnWindow: classifyChurnWindow(days),
          notes: body.notes || "",
        },
        create: {
          uniqueKey: uKey,
          teacherId: existing.id,
          project: existing.project,
          name: existing.name,
          gender: existing.gender,
          university: existing.university,
          schoolTag: existing.schoolTag,
          education: existing.education,
          isHighQualityEdu: existing.isHighQualityEdu,
          graduationYear: existing.graduationYear,
          isUngraduated: existing.isUngraduated,
          certStatus: existing.certStatus,
          fiscalQuarter: body.fiscalQuarter || calcFiscalQuarter(leaveDate),
          onboardDate,
          leaveDate,
          tenureDays: days,
          churnWindow: classifyChurnWindow(days),
          rawReason: body.rawReason || "个人原因",
          leaveCategory: body.leaveCategory || "主动离职",
          notes: body.notes || "",
        },
      });

      return NextResponse.json({ success: true });
    }

    // 动作 3：在线补录或更新 GPI 测评与原件附件
    if (body.action === "update_assessment") {
      if (!userHasPermission(user, "manage_teachers")) {
        return NextResponse.json({ error: "无权补录测评信息" }, { status: 403 });
      }
      const existing = await prisma.assessmentRecord.findUnique({ where: { teacherId: id } });
      const today = new Date().toISOString().slice(0, 10);

      const filterNumericMap = (raw: unknown): Record<string, number> => {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
          if (v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v))) {
            out[k] = Number(v);
          }
        }
        return out;
      };

      const baseScore = Number(body.gpiBaseScore ?? existing?.gpiBaseScore ?? 0);
      const stressScore = Number(body.gpiStressScore ?? existing?.gpiStressScore ?? 0);
      const willpowerScore = Number(body.gpiWillpowerScore ?? existing?.gpiWillpowerScore ?? 0);
      const empathyScore = Number(body.gpiEmpathyScore ?? existing?.gpiEmpathyScore ?? 0);
      const learningScore = Number(body.gpiLearningScore ?? existing?.gpiLearningScore ?? 0);

      const mergedRisk = {
        ...safeParseScoreMap(existing?.gpiRiskDetailsJson),
        ...filterNumericMap(body.gpiRiskDetails),
      };
      const mergedComp = {
        ...safeParseScoreMap(existing?.gpiCompetencyJson),
        ...filterNumericMap(body.gpiCompetency),
        ...(stressScore > 0 ? { 抗压性: stressScore } : {}),
        ...(willpowerScore > 0 ? { 意志力: willpowerScore } : {}),
        ...(empathyScore > 0 ? { 同理心: empathyScore } : {}),
        ...(learningScore > 0 ? { 敏锐学习: learningScore } : {}),
      };
      const mergedValues = {
        ...safeParseScoreMap(existing?.gpiValuesJson),
        ...filterNumericMap(body.gpiValues),
      };

      const updated = await prisma.assessmentRecord.upsert({
        where: { teacherId: id },
        update: {
          gpiPdfName: body.gpiPdfName !== undefined ? String(body.gpiPdfName) : existing?.gpiPdfName ?? "",
          interviewPdfName: body.interviewPdfName !== undefined ? String(body.interviewPdfName) : existing?.interviewPdfName ?? "",
          firstInterviewNotes: body.firstInterviewNotes !== undefined ? String(body.firstInterviewNotes) : existing?.firstInterviewNotes ?? "",
          gpiRecommendation: body.gpiRecommendation ?? existing?.gpiRecommendation ?? "比较推荐",
          gpiRiskLevel: body.gpiRiskLevel ?? existing?.gpiRiskLevel ?? "低",
          gpiBaseScore: baseScore,
          gpiStressScore: stressScore,
          gpiWillpowerScore: willpowerScore,
          gpiEmpathyScore: empathyScore,
          gpiLearningScore: learningScore,
          gpiRiskDetailsJson: JSON.stringify(mergedRisk),
          gpiCompetencyJson: JSON.stringify(mergedComp),
          gpiValuesJson: JSON.stringify(mergedValues),
        },
        create: {
          teacherId: id,
          firstInterviewer: user.name,
          firstInterviewDate: today,
          firstInterviewNotes: String(body.firstInterviewNotes || ""),
          interviewPdfName: String(body.interviewPdfName || ""),
          secondInterviewer: "",
          secondInterviewDate: today,
          gpiPdfName: String(body.gpiPdfName || ""),
          gpiRecommendation: body.gpiRecommendation || "比较推荐",
          gpiRiskLevel: body.gpiRiskLevel || "低",
          gpiBaseScore: baseScore,
          gpiStressScore: stressScore,
          gpiWillpowerScore: willpowerScore,
          gpiEmpathyScore: empathyScore,
          gpiLearningScore: learningScore,
          gpiRiskDetailsJson: JSON.stringify(mergedRisk),
          gpiCompetencyJson: JSON.stringify(mergedComp),
          gpiValuesJson: JSON.stringify(mergedValues),
        },
      });
      return NextResponse.json({ assessment: updated });
    }

    // 动作 4：项目主管/导师在线录入或更新月度带班与转化数据
    if (body.action === "upsert_metrics") {
      if (!["project_supervisor", "mentor", "executive"].includes(user.role)) {
        return NextResponse.json({ error: "仅项目主管、导师或管理者可维护带班转化数据" }, { status: 403 });
      }
      const period = String(body.period || new Date().toISOString().slice(0, 7)).trim();
      const uniqueKey = `${id}_${period}`;
      const attendanceRate =
        body.attendanceRate !== undefined &&
        body.attendanceRate !== "" &&
        !Number.isNaN(Number(body.attendanceRate))
          ? Number(body.attendanceRate)
          : 0;
      const metrics = await prisma.teachingMetrics.upsert({
        where: { uniqueKey },
        update: {
          s1Students: Number(body.s1Students) || 0,
          s2Students: Number(body.s2Students) || 0,
          l1Students: Number(body.l1Students) || 0,
          attendanceRate,
          trialConversionRate: Number(body.trialConversionRate) || 0,
          renewalRate: Number(body.renewalRate) || 0,
          refundRate: Number(body.refundRate) || 0,
          parentFeedback: String(body.parentFeedback || ""),
        },
        create: {
          uniqueKey,
          teacherId: id,
          period,
          s1Students: Number(body.s1Students) || 0,
          s2Students: Number(body.s2Students) || 0,
          l1Students: Number(body.l1Students) || 0,
          attendanceRate,
          trialConversionRate: Number(body.trialConversionRate) || 0,
          renewalRate: Number(body.renewalRate) || 0,
          refundRate: Number(body.refundRate) || 0,
          parentFeedback: String(body.parentFeedback || ""),
        },
      });
      return NextResponse.json({ metrics });
    }

    // 常规字段更新
    const allowedFields = [
      "stage",
      "project",
      "classRole",
      "contractType",
      "onboardDate",
      "onboardWeeks",
      "isExcellent",
    ];
    const data: Record<string, unknown> = {};
    for (const k of allowedFields) {
      if (body[k] !== undefined) data[k] = body[k];
    }

    const updated = await prisma.teacherProfile.update({
      where: { id },
      data,
    });

    return NextResponse.json({ teacher: updated });
  } catch (err) {
    console.error("PATCH /api/teachers/[id] error:", err);
    return NextResponse.json({ error: "更新档案失败" }, { status: 500 });
  }
}
