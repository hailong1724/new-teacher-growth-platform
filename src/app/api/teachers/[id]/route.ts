import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  canAccessTeacher,
  getSessionUser,
  sanitizeTeacherForRole,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { recordSensitiveAudit } from "@/lib/audit";
import { notifyBusinessEvent } from "@/lib/notifications";
import {
  calcFiscalQuarter,
  calcTenureDays,
  classifyChurnWindow,
  classifyLeaveStage,
  isGraduationYearUngraduated,
  resolveDynamicOnboardWeeks,
} from "@/lib/domain";
import { getTeacherMatchedTrackingBadges, safeParseScoreMap } from "@/lib/analytics-engine";
import { deactivateTeacherAccount } from "@/lib/teacher-account";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const { id } = await context.params;
    const [teacher, config] = await Promise.all([
      prisma.teacherProfile.findUnique({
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
          supportTickets: { orderBy: { createdAt: "desc" } },
        },
      }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
    ]);
    if (!teacher) {
      return NextResponse.json({ error: "未找到该新师档案" }, { status: 404 });
    }

    if (!canAccessTeacher(user, teacher)) {
      return NextResponse.json({ error: "无权查看该新师档案" }, { status: 403 });
    }

    const showSensitive = userHasPermission(user, "view_sensitive_gpi");
    const savedRules = showSensitive
      ? await prisma.savedAnalyticsMetric.findMany({
          where: { scope: "official" },
          orderBy: { createdAt: "desc" },
        })
      : [];

    if (showSensitive && teacher.assessment) {
      await recordSensitiveAudit({
        user,
        action: "view_gpi",
        targetType: "teacher",
        targetId: teacher.id,
        targetName: teacher.name,
        detail: `查看新师档案及北森 GPI 测评详情（${teacher.project}）`,
      });
    }

    const threshold = teacher.cohort?.pointsThreshold ?? config?.pointsThreshold ?? 50;
    const dynamicWeeks = resolveDynamicOnboardWeeks(teacher);

    const isOnlyNewTeacher =
      userHasRole(user, "new_teacher") &&
      !userHasPermission(user, "record_mentorship") &&
      !userHasPermission(user, "manage_teachers");

    const mentorScores = teacher.mentorshipLogs
      .map((l) => l.score)
      .filter((s): s is number => typeof s === "number");
    const radarMentorAvg = mentorScores.length
      ? Math.round(mentorScores.reduce((a, b) => a + b, 0) / mentorScores.length)
      : null;

    const safeLogs = isOnlyNewTeacher
      ? teacher.mentorshipLogs.map((l) => ({
          ...l,
          score: null,
          isAlert: false,
          alertStatus: "",
          assistType: "",
          autoAlertReason: "",
          alertActionNote: "",
          alertResolvedBy: "",
        }))
      : teacher.mentorshipLogs;

    const canSeePrivateTickets = userHasRole(user, "hr", "mentor_supervisor", "executive");
    // 匿名工单严禁在个人档案下透出，防止通过页面/接口反向识别提交者身份
    const visibleTickets = isOnlyNewTeacher
      ? teacher.supportTickets.map((tk) => ({ ...tk, handlerNote: "" }))
      : canSeePrivateTickets
        ? teacher.supportTickets.filter((tk) => !tk.isAnonymous)
        : teacher.supportTickets.filter((tk) => !tk.hideFromMentor && !tk.isAnonymous);

    return NextResponse.json({
      teacher: {
        ...sanitizeTeacherForRole(
          {
            ...teacher,
            onboardWeeks: dynamicWeeks,
            commStyleSummary: isOnlyNewTeacher ? "" : teacher.commStyleSummary,
            mentorshipLogs: safeLogs,
            supportTickets: visibleTickets,
            radarMentorAvg,
          } as unknown as Record<string, unknown>,
          user.roles,
          user.permissions
        ),
        matchedTrackingBadges: showSensitive
          ? getTeacherMatchedTrackingBadges(teacher, savedRules, threshold)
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
    const existing = await prisma.teacherProfile.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "档案不存在" }, { status: 404 });
    }
    if (!canAccessTeacher(user, existing)) {
      return NextResponse.json({ error: "无权操作该新师档案" }, { status: 403 });
    }

    const body = await req.json();

    // 动作 0：编辑基础信息
    if (body.action === "update_profile") {
      if (!userHasPermission(user, "manage_teachers")) {
        return NextResponse.json({ error: "无权编辑新师基础信息" }, { status: 403 });
      }
      const gradYear =
        body.graduationYear !== undefined
          ? Number(body.graduationYear) || existing.graduationYear
          : existing.graduationYear;
      const schoolTag =
        body.schoolTag !== undefined ? String(body.schoolTag) : existing.schoolTag;
      const updated = await prisma.teacherProfile.update({
        where: { id },
        data: {
          name: body.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
          gender: body.gender !== undefined ? String(body.gender) : existing.gender,
          age: body.age !== undefined ? Number(body.age) || existing.age : existing.age,
          phone: body.phone !== undefined ? String(body.phone) : existing.phone,
          email: body.email !== undefined ? String(body.email) : existing.email,
          hometown: body.hometown !== undefined ? String(body.hometown) : existing.hometown,
          isLocal: body.isLocal !== undefined ? Boolean(body.isLocal) : existing.isLocal,
          residenceArea:
            body.residenceArea !== undefined ? String(body.residenceArea) : existing.residenceArea,
          targetCampus:
            body.targetCampus !== undefined ? String(body.targetCampus) : existing.targetCampus,
          university: body.university !== undefined ? String(body.university) : existing.university,
          schoolTag,
          isHighQualityEdu: ["指定语言类", "指定师范类", "211", "双一流"].includes(schoolTag),
          education: body.education !== undefined ? String(body.education) : existing.education,
          major: body.major !== undefined ? String(body.major) : existing.major,
          majorCategory:
            body.majorCategory !== undefined ? String(body.majorCategory) : existing.majorCategory,
          graduationYear: gradYear,
          isUngraduated:
            body.isUngraduated !== undefined
              ? Boolean(body.isUngraduated)
              : isGraduationYearUngraduated(gradYear),
          certStatus: body.certStatus !== undefined ? String(body.certStatus) : existing.certStatus,
          channel: body.channel !== undefined ? String(body.channel) : existing.channel,
          expectedSalary:
            body.expectedSalary !== undefined ? String(body.expectedSalary) : existing.expectedSalary,
          hasCivilServicePlan:
            body.hasCivilServicePlan !== undefined
              ? Boolean(body.hasCivilServicePlan)
              : existing.hasCivilServicePlan,
          priorBackground:
            body.priorBackground !== undefined
              ? String(body.priorBackground)
              : existing.priorBackground,
          commStyleSummary:
            body.commStyleSummary !== undefined
              ? String(body.commStyleSummary)
              : existing.commStyleSummary,
          project: body.project !== undefined ? String(body.project) : existing.project,
          classRole: body.classRole !== undefined ? String(body.classRole) : existing.classRole,
          contractType:
            body.contractType !== undefined ? String(body.contractType) : existing.contractType,
          drawGroup: body.drawGroup !== undefined ? String(body.drawGroup) : existing.drawGroup,
          campStatus: body.campStatus !== undefined ? String(body.campStatus) : existing.campStatus,
          cohortId: body.cohortId !== undefined ? body.cohortId || null : existing.cohortId,
        },
      });
      return NextResponse.json({ teacher: updated });
    }

    // 动作 1：办理入职
    if (body.action === "onboard") {
      if (!userHasPermission(user, "manage_teachers")) {
        return NextResponse.json({ error: "无权办理入职" }, { status: 403 });
      }
      const onboardDate = body.onboardDate || new Date().toISOString().slice(0, 10);
      const updated = await prisma.teacherProfile.update({
        where: { id },
        data: {
          stage: "项目试用期",
          onboardDate,
          contractType: body.contractType || "正式",
          onboardWeeks: resolveDynamicOnboardWeeks({
            stage: "项目试用期",
            onboardDate,
          }),
        },
      });
      return NextResponse.json({ teacher: updated });
    }

    // 动作 2：登记离职（标准化一二级原因 + 三分类阶段 + 自动停用新师账号）
    if (body.action === "churn") {
      if (
        !userHasPermission(user, "manage_teachers") &&
        !userHasPermission(user, "approve_probation")
      ) {
        return NextResponse.json({ error: "无权登记离职" }, { status: 403 });
      }

      const config = await prisma.systemConfig.findUnique({ where: { id: "default" } });
      const shortChurnDays = config?.shortChurnDays ?? 90;

      const leaveDate = body.leaveDate || new Date().toISOString().slice(0, 10);
      const onboardDate = existing.onboardDate || leaveDate;
      const days = calcTenureDays(onboardDate, leaveDate) || 1;
      const leaveCategory = String(body.leaveCategory || "主动离职");
      const leaveReasonPrimary = String(body.leaveReasonPrimary || "").trim();
      const leaveReasonSecondary = String(body.leaveReasonSecondary || "").trim();
      const composedReason =
        String(body.rawReason || "").trim() ||
        [leaveReasonPrimary, leaveReasonSecondary].filter(Boolean).join(" · ") ||
        "个人原因";

      const nextStage = classifyLeaveStage({
        currentStage: existing.stage,
        tenureDays: days,
        leaveCategory,
        shortChurnDays,
      });

      await prisma.teacherProfile.update({
        where: { id },
        data: { stage: nextStage },
      });

      const uKey = `${existing.name}_${onboardDate}_${leaveDate}`;
      await prisma.churnRecord.upsert({
        where: { uniqueKey: uKey },
        update: {
          rawReason: composedReason,
          leaveReasonPrimary,
          leaveReasonSecondary,
          leaveCategory,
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
          rawReason: composedReason,
          leaveReasonPrimary,
          leaveReasonSecondary,
          leaveCategory,
          notes: body.notes || "",
        },
      });

      await deactivateTeacherAccount(id);

      return NextResponse.json({ success: true, stage: nextStage, tenureDays: days });
    }

    // 动作 3：在线补录或更新 GPI 测评与原件附件
    if (body.action === "update_assessment") {
      if (!userHasPermission(user, "manage_teachers")) {
        return NextResponse.json({ error: "无权补录测评信息" }, { status: 403 });
      }
      const existingAssess = await prisma.assessmentRecord.findUnique({
        where: { teacherId: id },
      });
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

      const baseScore = Number(body.gpiBaseScore ?? existingAssess?.gpiBaseScore ?? 0);
      const stressScore = Number(body.gpiStressScore ?? existingAssess?.gpiStressScore ?? 0);
      const willpowerScore = Number(
        body.gpiWillpowerScore ?? existingAssess?.gpiWillpowerScore ?? 0
      );
      const empathyScore = Number(body.gpiEmpathyScore ?? existingAssess?.gpiEmpathyScore ?? 0);
      const learningScore = Number(body.gpiLearningScore ?? existingAssess?.gpiLearningScore ?? 0);

      const mergedRisk = {
        ...safeParseScoreMap(existingAssess?.gpiRiskDetailsJson),
        ...filterNumericMap(body.gpiRiskDetails),
      };
      const mergedComp = {
        ...safeParseScoreMap(existingAssess?.gpiCompetencyJson),
        ...filterNumericMap(body.gpiCompetency),
        ...(stressScore > 0 ? { 抗压性: stressScore } : {}),
        ...(willpowerScore > 0 ? { 意志力: willpowerScore } : {}),
        ...(empathyScore > 0 ? { 同理心: empathyScore } : {}),
        ...(learningScore > 0 ? { 敏锐学习: learningScore } : {}),
      };
      const mergedValues = {
        ...safeParseScoreMap(existingAssess?.gpiValuesJson),
        ...filterNumericMap(body.gpiValues),
      };

      const updated = await prisma.assessmentRecord.upsert({
        where: { teacherId: id },
        update: {
          gpiPdfName:
            body.gpiPdfName !== undefined
              ? String(body.gpiPdfName)
              : existingAssess?.gpiPdfName ?? "",
          gpiPdfKey:
            body.gpiPdfKey !== undefined
              ? String(body.gpiPdfKey)
              : existingAssess?.gpiPdfKey ?? "",
          interviewPdfName:
            body.interviewPdfName !== undefined
              ? String(body.interviewPdfName)
              : existingAssess?.interviewPdfName ?? "",
          interviewPdfKey:
            body.interviewPdfKey !== undefined
              ? String(body.interviewPdfKey)
              : existingAssess?.interviewPdfKey ?? "",
          firstInterviewNotes:
            body.firstInterviewNotes !== undefined
              ? String(body.firstInterviewNotes)
              : existingAssess?.firstInterviewNotes ?? "",
          gpiRecommendation:
            body.gpiRecommendation ?? existingAssess?.gpiRecommendation ?? "比较推荐",
          gpiRiskLevel: body.gpiRiskLevel ?? existingAssess?.gpiRiskLevel ?? "低",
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
          interviewPdfKey: String(body.interviewPdfKey || ""),
          secondInterviewer: "",
          secondInterviewDate: today,
          gpiPdfName: String(body.gpiPdfName || ""),
          gpiPdfKey: String(body.gpiPdfKey || ""),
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

    // 动作 4：录入或更新月度带班与转化数据
    if (body.action === "upsert_metrics") {
      if (!userHasPermission(user, "manage_metrics")) {
        return NextResponse.json({ error: "无权维护带班与转化数据" }, { status: 403 });
      }
      const period = String(body.period || new Date().toISOString().slice(0, 7)).trim();
      const uniqueKey = `${id}_${period}`;
      const attendanceRate =
        body.attendanceRate !== undefined &&
        body.attendanceRate !== "" &&
        !Number.isNaN(Number(body.attendanceRate))
          ? Number(body.attendanceRate)
          : 0;
      const teachingComplaints = Math.max(0, Number(body.teachingComplaints) || 0);
      const serviceComplaints = Math.max(0, Number(body.serviceComplaints) || 0);
      const complaintSummary = String(body.complaintSummary || "");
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
          teachingComplaints,
          serviceComplaints,
          complaintSummary,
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
          teachingComplaints,
          serviceComplaints,
          complaintSummary,
          parentFeedback: String(body.parentFeedback || ""),
        },
      });

      if (teachingComplaints + serviceComplaints > 0) {
        await notifyBusinessEvent({
          eventType: "teaching_alert",
          title: `月度客诉亮灯：${existing.name}（${existing.project} · ${period}）`,
          body: `本月新增教学客诉 ${teachingComplaints} 次、服务客诉 ${serviceComplaints} 次${
            complaintSummary ? `：${complaintSummary}` : ""
          }`,
          linkUrl: `/teachers/${id}?tab=probation`,
          severity: "urgent",
          targets: [
            { role: "project_supervisor", project: existing.project },
            { role: "mentor_supervisor" },
            { role: "executive" },
          ],
          webhookLines: [
            `新师：${existing.name}（${existing.project} · ${existing.targetCampus || "未设校区"}）`,
            `周期 ${period}：教学客诉 ${teachingComplaints} 次 / 服务客诉 ${serviceComplaints} 次`,
            `说明：${complaintSummary || "请登录平台核查近3月客诉变化并协同整改"}`,
          ],
        });
      }

      return NextResponse.json({ metrics });
    }

    // 动作 5：常规字段更新
    if (!userHasPermission(user, "manage_teachers")) {
      return NextResponse.json({ error: "无权直接修改新师档案状态或属性" }, { status: 403 });
    }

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

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasPermission(user, "manage_teachers")) {
      return NextResponse.json({ error: "无权删除新师档案" }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await prisma.teacherProfile.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
    }
    if (!canAccessTeacher(user, existing)) {
      return NextResponse.json({ error: "无权删除该新师档案" }, { status: 403 });
    }
    if (!["待入营", "职前培训中"].includes(existing.stage)) {
      return NextResponse.json(
        { error: "仅支持删除「待入营」或「职前培训中」的误建档案；已入职人员请走离职/淘汰归档" },
        { status: 400 }
      );
    }

    await prisma.user.deleteMany({ where: { teacherProfileId: id } });
    await prisma.teacherProfile.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/teachers/[id] error:", err);
    return NextResponse.json({ error: "删除档案失败" }, { status: 500 });
  }
}
