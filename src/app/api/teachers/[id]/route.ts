import { teacherDepartureKey, validDeparture } from "@/lib/departure";
import {parseReport, protectedMonth} from "@/lib/month-report";
import { captureBackground, graduationYear } from "@/lib/hire-background";
import { careerEntry, profileChanges } from "@/lib/career";
import { businessDate, isCalendarDate } from "@/lib/retention";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  canAccessTeacher,
  getSessionUser,
  hideOwnHandoffNotes,
  sanitizeTeacherForRole,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { recordSensitiveAudit } from "@/lib/audit";
import { notifyBusinessEvent } from "@/lib/notifications";
import {
  CHURN_STAGES,
  ROLES,
  calcFiscalQuarter,
  calcTenureDays,
  classifyChurnWindow,
  classifyLeaveStage,
  isGraduationYearUngraduated,
  resolveDynamicOnboardWeeks,
} from "@/lib/domain";
import { getTeacherMatchedTrackingBadges, safeParseScoreMap } from "@/lib/analytics-engine";
import {
  deactivateTeacherAccount,
  ensureNewTeacherAccount,
} from "@/lib/teacher-account";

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
          cohort: { include: { template: true } },
          assessment: true,
          preService: true,
          enrollments: { include: { cohort: { include: { template: true } } }, orderBy: { round: "asc" } },
          submissions: { orderBy: { createdAt: "desc" } },
          leaveRequests: { orderBy: { createdAt: "desc" } },
          admissionApprovals: { orderBy: { createdAt: "asc" } },
          finalExams: { orderBy: { createdAt: "desc" } },
          mentorshipLogs: { orderBy: { logDate: "desc" } },
          teachingMetrics: { orderBy: { period: "desc" } },
          probationReview: true,
          churnRecord: true,
          assignmentLogs: { orderBy: { createdAt: "desc" } },
          supportTickets: { orderBy: { createdAt: "desc" } },
          onboardingEnrollments: { include: { camp: true }, orderBy: { createdAt: "desc" } },
          onboardingPointLogs: { orderBy: { createdAt: "desc" } },
          onboardingRedemptions: { orderBy: { createdAt: "desc" } },
          observationTasks: { orderBy: { createdAt: "desc" } },
          contestScores: { orderBy: { createdAt: "desc" } },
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

    const canSeePrivateTickets = userHasPermission(user, "handle_support_tickets");
    // 匿名工单严禁在个人档案下透出，防止通过页面/接口反向识别提交者身份
    const visibleTickets = isOnlyNewTeacher
      ? teacher.supportTickets.map((tk) => ({ ...tk, handlerNote: "" }))
      : canSeePrivateTickets
        ? teacher.supportTickets.filter((tk) => !tk.isAnonymous)
        : teacher.supportTickets.filter((tk) => !tk.hideFromMentor && !tk.isAnonymous);

    // 岗前训练营摘要：供转正审批 Tab 旁侧参考（PASS卡/累计积分/听课/赛课）
    const latestCampEnrollment = teacher.onboardingEnrollments[0] || null;
    let onboardingSummary: Record<string, unknown> | null = null;
    if (latestCampEnrollment) {
      const campId = latestCampEnrollment.campId;
      const campLogs = teacher.onboardingPointLogs.filter((l) => l.campId === campId);
      const campRedemptions = teacher.onboardingRedemptions.filter((r) => r.campId === campId);
      const campObservations = teacher.observationTasks.filter((o) => o.campId === campId);
      const campScores = teacher.contestScores.filter((s) => s.campId === campId);
      const totalEarned = campLogs.reduce((sum, l) => sum + (l.points > 0 ? l.points : 0), 0);
      const totalSpent = campRedemptions
        .filter((r) => r.status !== "已撤销")
        .reduce((sum, r) => sum + r.totalCost, 0);
      onboardingSummary = {
        campId,
        campName: latestCampEnrollment.camp?.name || "",
        teamName: latestCampEnrollment.teamName,
        hasPassCard:
          latestCampEnrollment.hasPassCard ||
          campRedemptions.some((r) => r.itemKey === "pass_card" && r.status !== "已撤销"),
        totalEarned,
        availablePoints: totalEarned - totalSpent,
        confirmedObservations: campObservations.filter((o) => o.status === "已确认").length,
        contestAvgScore: campScores.length
          ? Number(
              (campScores.reduce((sum, s) => sum + s.totalScore, 0) / campScores.length).toFixed(1)
            )
          : null,
        contestAwards: Array.from(new Set(campScores.map((s) => s.awardTag).filter(Boolean))),
      };
    }

    return NextResponse.json({
      teacher: {
        ...sanitizeTeacherForRole(
          {
            ...hideOwnHandoffNotes(user, teacher),
            onboardingSummary,
            hasActiveCamp: teacher.onboardingEnrollments.some(e => e.status === "在营" && e.camp.status === "进行中"),
            onboardWeeks: dynamicWeeks,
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
          ? graduationYear(body.graduationYear)
          : existing.graduationYear;
      const schoolTag =
        body.schoolTag !== undefined ? String(body.schoolTag) : existing.schoolTag;
      const updated = await prisma.teacherProfile.update({
        where: { id, updatedAt:existing.updatedAt },
        data: {
          careerEvents: profileChanges(existing, user.id, {
            project: body.project !== undefined ? String(body.project) : existing.project,
            classRole: body.classRole !== undefined ? String(body.classRole) : existing.classRole,
          }),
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
      // 兼容旧版排营误改阶段、未写入职日期的档案。
      if (existing.stage !== "待入职" && !(existing.stage === "岗前培训中" && !existing.onboardDate)) {
        return NextResponse.json({ error: "此档案不在待入职队列" }, { status: 400 });
      }
      const today = businessDate();
      const onboardDate = body.onboardDate ?? today;
      if (!isCalendarDate(onboardDate) || onboardDate > today) {
        return NextResponse.json({ error: "请填写有效且不晚于今天的实际入职日期" }, { status: 400 });
      }
      const background = captureBackground(existing,body);
      if (!background) return NextResponse.json({error:"请刷新档案并核对毕业身份及入职背景"},{status:400});
      const updated = await prisma.$transaction(async (tx) => {
        const changed = await tx.teacherProfile.updateMany({
          where: { id, updatedAt:existing.updatedAt, stage: existing.stage, onboardDate: existing.onboardDate, project:existing.project, classRole:existing.classRole },
          data: { onboardDate, contractType: body.contractType || "正式" },
        });
        if (!changed.count) return null;
        const enrollment = await tx.onboardingEnrollment.findFirst({
          where: { teacherId: id, status: "在营", camp: { status: "进行中" } },
        });
        const stage = enrollment || body.enterOnboardingCamp === true ? "岗前培训中" : "项目试用期";
        await ensureNewTeacherAccount(existing, tx);
        const prior = await tx.careerEvent.findFirst({
          where: { teacherId:id, kind:{ in:["入职","更正入职"] } }, orderBy:{id:"desc"},
        });
        const hire = !prior ? {...careerEntry(existing,user.id,"onboard","入职",onboardDate),...background}
          : prior.occurredOn === onboardDate ? null
          : careerEntry(existing,user.id,"onboard","更正入职",onboardDate,prior.occurredOn);
        return tx.teacherProfile.update({
          where: { id },
          data: { stage, onboardWeeks: resolveDynamicOnboardWeeks({ stage, onboardDate }),
            careerEvents:hire ? { create:hire } : undefined },
        });
      });
      if (!updated) return NextResponse.json({ error: "档案已变化，请刷新后重试" }, { status: 409 });
      return NextResponse.json({ teacher: updated });
    }

    // 动作 2：登记离职（标准化一二级原因 + 三分类阶段 + 自动停用新师账号）
    if (body.action === "churn") {
      if (
        !userHasPermission(user, "process_churn") &&
        !userHasPermission(user, "approve_probation")
      ) {
        return NextResponse.json({ error: "无权登记离职（需人力主管或审批权限）" }, { status: 403 });
      }

      if (["短期离职", "常规离职", "试用期淘汰", "职前淘汰"].includes(existing.stage)) {
        return NextResponse.json({ error: "该新师已登记离职，请勿重复操作" }, { status: 400 });
      }

      const config = await prisma.systemConfig.findUnique({ where: { id: "default" } });
      const shortChurnDays = config?.shortChurnDays ?? 90;

      const today = businessDate();
      const leaveDate = String(body.leaveDate ?? today).trim();
      const onboardDate = existing.onboardDate;
      if (!["项目试用期", "独立阶段", "岗前培训中"].includes(existing.stage) ||
          !onboardDate || !validDeparture(onboardDate, leaveDate, today))
        return NextResponse.json({ error:"仅能为已入职新师登记，离职日期须在入职日至今天之间" }, {status:400});
      const days = calcTenureDays(onboardDate, leaveDate);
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

      const uKey = teacherDepartureKey(id);
      await prisma.$transaction(async (tx) => {
        await tx.teacherProfile.update({
          where: { id, updatedAt: existing.updatedAt, stage: existing.stage, churnRecord:null },
          data: { stage: nextStage, careerEvents:{ create:careerEntry(existing,user.id,"churn","离职",leaveDate) } },
        });

        await tx.churnRecord.create({
          data: {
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

        await deactivateTeacherAccount(id, tx);
      });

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
      const parsed=parseReport(body);
      if (!parsed.data) return NextResponse.json({error:parsed.error},{status:400});
      const {period,data}=parsed;
      const uniqueKey=id+"_"+period;
      const metrics=await prisma.$transaction(async tx=>{
        const review=await tx.probationReview.findUnique({where:{teacherId:id}});
        if(protectedMonth(review,period) && !userHasPermission(user,"unlock_locked_records")) return null;
        return tx.teachingMetrics.upsert({where:{uniqueKey},update:data,create:{uniqueKey,teacherId:id,period,...data}});
      });
      if(!metrics) return NextResponse.json({error:"评审保护期内的月报需解锁权限才能修改"},{status:400});
      const teachingComplaints=metrics.teachingComplaints??0, serviceComplaints=metrics.serviceComplaints??0;
      const complaintSummary=metrics.complaintSummary;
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
            { role: "project_manager", project: existing.project },
            { role: "mentor_supervisor" },
            { role: "teaching_center_mgr" },
            { role: "director" },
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

    // 动作 4.5：删除误录的月度业务数据
    if (body.action === "delete_metrics") {
      if (!userHasPermission(user, "manage_metrics")) {
        return NextResponse.json({ error: "无权维护带班与转化数据" }, { status: 403 });
      }
      const metricsId = String(body.metricsId || "").trim();
      if (!metricsId) {
        return NextResponse.json({ error: "缺少月度数据记录 ID" }, { status: 400 });
      }
      const metric = await prisma.teachingMetrics.findUnique({ where: { id: metricsId } });
      if (!metric || metric.teacherId !== id) {
        return NextResponse.json({ error: "未找到该新师名下的月度业务数据" }, { status: 404 });
      }
      const deleted = await prisma.$transaction(async (tx) => {
        const metric=await tx.teachingMetrics.findFirst({where:{id:metricsId,teacherId:id}});
        if(!metric) return false;
        const review=await tx.probationReview.findUnique({where:{teacherId:id}});
        if(protectedMonth(review,metric.period) && !userHasPermission(user,"unlock_locked_records"))return "locked";
        const del = await tx.teachingMetrics.deleteMany({
          where: { id: metricsId, teacherId: id },
        });
        if (del.count === 0) return false;
        await tx.configAuditLog.create({
          data: {
            operatorName: user.name,
            operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
            summary: `删除 ${existing.name} 月度业务数据（周期 ${metric.period}）`,
          },
        });
        return true;
      });
      if(deleted==="locked")return NextResponse.json({error:"评审保护期内的月报需解锁权限才能删除"},{status:400});
      if (!deleted) {
        return NextResponse.json({ error: "未找到该新师名下的月度业务数据" }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    }

    // 动作 2.5：修改离职归档（离职日期/原因/备注），并联动重算司龄与阶段
    if (body.action === "update_churn") {
      if (
        !userHasPermission(user, "process_churn") &&
        !userHasPermission(user, "unlock_locked_records")
      ) {
        return NextResponse.json(
          { error: "无权修改离职记录（需人力主管或管理者解锁权限）" },
          { status: 403 }
        );
      }
      const churn = await prisma.churnRecord.findUnique({ where: { teacherId: id } });
      if (!churn) {
        return NextResponse.json({ error: "未找到该新师的离职归档记录" }, { status: 404 });
      }
      const probationReview = await prisma.probationReview.findUnique({ where: { teacherId: id } });

      const config = await prisma.systemConfig.findUnique({ where: { id: "default" } });
      const shortChurnDays = config?.shortChurnDays ?? 90;

      const leaveDate = body.leaveDate !== undefined && String(body.leaveDate).trim()
        ? String(body.leaveDate).trim()
        : churn.leaveDate;
      if (!validDeparture(churn.onboardDate, leaveDate, businessDate())) {
        return NextResponse.json({ error: "离职日期须在入职日至今天之间" }, { status: 400 });
      }
      const leaveCategory =
        body.leaveCategory !== undefined ? String(body.leaveCategory) : churn.leaveCategory;
      const leaveReasonPrimary =
        body.leaveReasonPrimary !== undefined
          ? String(body.leaveReasonPrimary).trim()
          : churn.leaveReasonPrimary;
      const leaveReasonSecondary =
        body.leaveReasonSecondary !== undefined
          ? String(body.leaveReasonSecondary).trim()
          : churn.leaveReasonSecondary;
      const rawReason =
        body.rawReason !== undefined ? String(body.rawReason).trim() : churn.rawReason;
      const notes = body.notes !== undefined ? String(body.notes) : churn.notes;

      const tenureDays = calcTenureDays(churn.onboardDate, leaveDate) || churn.tenureDays;
      const churnWindow = classifyChurnWindow(tenureDays);
      let nextStage = classifyLeaveStage({
        currentStage: existing.stage,
        tenureDays,
        leaveCategory,
        shortChurnDays,
      });
      // 已按试用期淘汰结案或主管已拍板终止试用时，修订离岗信息不得回退淘汰口径
      if (
        leaveCategory === "被动离职" &&
        (existing.stage === "试用期淘汰" || probationReview?.supervisorDecision === "终止试用")
      ) {
        nextStage = "试用期淘汰";
      }
      const fiscalQuarter = calcFiscalQuarter(leaveDate);
      const uniqueKey = teacherDepartureKey(id);

      await prisma.$transaction(async (tx) => {
        await tx.churnRecord.update({
          where: { id: churn.id },
          data: {
            uniqueKey,
            leaveDate,
            leaveCategory,
            leaveReasonPrimary,
            leaveReasonSecondary,
            rawReason,
            notes,
            tenureDays,
            churnWindow,
            fiscalQuarter,
          },
        });
        await tx.teacherProfile.update({
          where: { id, updatedAt: existing.updatedAt },
          data: { stage: nextStage, careerEvents:leaveDate === churn.leaveDate ? undefined :
            { create:careerEntry(existing,user.id,"update_churn","更正离职",leaveDate,churn.leaveDate) } },
        });
        await tx.configAuditLog.create({
          data: {
            operatorName: user.name,
            operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
            summary: `修改 ${existing.name} 离职归档：离职日期 ${leaveDate} · ${leaveCategory} · ${leaveReasonPrimary}${leaveReasonSecondary ? " / " + leaveReasonSecondary : ""}，司龄 ${tenureDays} 天（${churnWindow}），归属 ${fiscalQuarter}，阶段 → ${nextStage}`,
          },
        });
      });

      return NextResponse.json({ success: true, stage: nextStage, tenureDays });
    }

    // 动作 2.6：撤销离职归档并恢复新师账号
    if (body.action === "revert_churn") {
      if (
        !userHasPermission(user, "process_churn") &&
        !userHasPermission(user, "unlock_locked_records")
      ) {
        return NextResponse.json({ error: "无权撤销离职归档" }, { status: 403 });
      }
      const reason = String(body.reason || "").trim();
      if (!reason) {
        return NextResponse.json({ error: "请填写撤销离职的原因（必填留痕）" }, { status: 400 });
      }
      const churn = await prisma.churnRecord.findUnique({ where: { teacherId: id } });
      if (!churn) {
        return NextResponse.json({ error: "未找到该新师的离职归档记录" }, { status: 404 });
      }

      const restoreStage = ["独立阶段", "项目试用期", "岗前培训中"].includes(String(body.restoreStage))
        ? String(body.restoreStage)
        : "项目试用期";
      const probationReview = await prisma.probationReview.findUnique({ where: { teacherId: id } });
      if (
        restoreStage === "独立阶段" &&
        (probationReview?.supervisorDecision !== "同意转正" || probationReview.status !== "已锁定")
      ) {
        return NextResponse.json(
          { error: "未完成转正审批（主管未同意转正），不可恢复至「独立阶段」" },
          { status: 400 }
        );
      }

      if (restoreStage === "岗前培训中" && !await prisma.onboardingEnrollment.findFirst({
        where:{teacherId:id, status:"在营", camp:{status:"进行中"}}, select:{id:true},
      })) return NextResponse.json({error:"当前没有进行中的在营记录"}, {status:400});
      await prisma.$transaction(async (tx) => {
        await tx.churnRecord.delete({ where: { id: churn.id } });
        await tx.teacherProfile.update({
          where: { id, updatedAt: existing.updatedAt },
          data: { stage: restoreStage, careerEvents:{ create:careerEntry(existing,user.id,"revert_churn","撤销离职",businessDate(),churn.leaveDate) } },
        });
        await tx.user.updateMany({
          where: { teacherProfileId: id },
          data: { isActive: true },
        });
        // 解锁因终止试用而锁定的转正审批，退回主管待审批
        await tx.probationReview.updateMany({
          where: { teacherId: id, status: "已锁定", supervisorDecision: "终止试用" },
          data: { status: "待主管审批", supervisorDecision: "待审批", approvedAt:null, approvedBy:"" },
        });
        await tx.configAuditLog.create({
          data: {
            operatorName: user.name,
            operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
            summary: `撤销 ${existing.name} 离职归档，恢复至「${restoreStage}」（原因：${reason}）`,
          },
        });
      });

      return NextResponse.json({ ok: true, stage: restoreStage });
    }

    // 动作 5：常规字段更新
    if (!userHasPermission(user, "manage_teachers")) {
      return NextResponse.json({ error: "无权直接修改新师档案状态或属性" }, { status: 403 });
    }

    // stage / isExcellent 影响转正生命周期与评优口径，仅解锁权限角色可直接改写
    const allowedFields = [
      "project",
      "classRole",
      "contractType",
      "onboardDate",
      "onboardWeeks",
    ];
    if (userHasPermission(user, "unlock_locked_records")) {
      allowedFields.push("stage", "isExcellent");
    }
    const data: Record<string, unknown> = {};
    for (const k of allowedFields) {
      if (body[k] !== undefined) data[k] = body[k];
    }

    const departed = (value: unknown) => CHURN_STAGES.some(stage => stage === value);
    if ((data.stage !== undefined && data.stage !== existing.stage && (departed(data.stage) || departed(existing.stage))) ||
        (departed(existing.stage) && data.onboardDate !== undefined && data.onboardDate !== existing.onboardDate))
      return NextResponse.json({error:"请通过离职登记、更正或撤销流程维护离职档案"}, {status:409});
    if (data.onboardDate != null && (!isCalendarDate(data.onboardDate) || data.onboardDate > businessDate()))
      return NextResponse.json({ error:"请核对入职日期" }, {status:400});
    const updated = await prisma.teacherProfile.update({
      where: { id, updatedAt:existing.updatedAt },
      data: { ...data, careerEvents:profileChanges(existing,user.id,data) },
    });

    return NextResponse.json({ teacher: updated });
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "P2025")
      return NextResponse.json({error:"档案已变化，请刷新后重试"}, {status:409});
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
