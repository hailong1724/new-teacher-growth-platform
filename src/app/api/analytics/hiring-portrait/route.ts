import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getScopedProjects,
  getSessionUser,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import {
  buildHiringPortrait,
  selectHiringBatch,
  DEFAULT_PORTRAIT_SHORT_CHURN_DAYS,
  type HiringPortraitChurnInput,
  type HiringPortraitTeacherInput,
} from "@/lib/hiring-portrait";
import { PROJECTS } from "@/lib/domain";
import { OFFER_WITHDRAWAL_AUDIT } from "@/lib/offer-withdrawal";
import {
  buildPreHireExitBreakdown,
  computeProjectRadarComparison,
  DEFAULT_HIRING_STANDARDS,
  HIRING_STANDARDS_CONFIG_ID,
  parseHiringStandards,
} from "@/lib/hiring-standards";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (
      !userHasPermission(user, "view_analytics") &&
      !userHasPermission(user, "manage_teachers")
    ) {
      return NextResponse.json(
        { error: "无权查看招人参考画像" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const rawProject = (req.nextUrl.searchParams.get("project") || "").trim();
    const projectFilter = rawProject && rawProject !== "全部" ? rawProject : "";
    const scopedProjects = getScopedProjects(user);
    if (projectFilter && scopedProjects !== null && !scopedProjects.includes(projectFilter)) {
      return NextResponse.json(
        { error: "无权查看该项目的招人参考画像" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    // 招人参考画像按归属项目严格隔离，不包含其他项目的跨项目待接收转岗教师。
    const teacherWhere: Prisma.TeacherProfileWhereInput = projectFilter
      ? { project: projectFilter }
      : scopedProjects !== null
        ? { project: { in: scopedProjects } }
        : {};

    const churnWhere: Prisma.ChurnRecordWhereInput = projectFilter
      ? { project: projectFilter }
      : scopedProjects !== null
        ? { project: { in: scopedProjects } }
        : {};

    const showSensitiveGpi = userHasPermission(user, "view_sensitive_gpi");

    const teacherSelect: Prisma.TeacherProfileSelect = {
      id: true,
      candidateCode: true,
      project: true,
      stage: true,
      age: true,
      education: true,
      schoolTag: true,
      majorCategory: true,
      isUngraduated: true,
      isLocal: true,
      certStatus: true,
      channel: true,
      isExcellent: true,
      onboardDate: true,
      hasCivilServicePlan: true,
      finalDecisionStatus: true,
      finalExams: {
        select: {
          teachingContent: true,
          teachingForm: true,
          teachingState: true,
          result: true,
          strengths: true,
          improvements: true,
        },
      },
      enrollments: {
        select: {
          status: true,
          overrideReason: true,
        },
      },
      churnRecord: {
        select: {
          onboardDate: true,
          leaveDate: true,
          tenureDays: true,
          churnWindow: true,
        },
      },
      ...(showSensitiveGpi
        ? {
            assessment: {
              select: {
                gpiRecommendation: true,
                gpiRiskLevel: true,
                gpiBaseScore: true,
                gpiStressScore: true,
                gpiWillpowerScore: true,
                gpiEmpathyScore: true,
                gpiLearningScore: true,
                gpiRiskDetailsJson: true,
                gpiCompetencyJson: true,
                gpiValuesJson: true,
              },
            },
          }
        : {}),
    };

    const batch = req.nextUrl.searchParams.get("batch")?.trim() || "";
    const [config, standardsConfig, scopedTeachers, scopedChurn] = await Promise.all([
      prisma.systemConfig.findUnique({
        where: { id: "default" },
        select: { shortChurnDays: true },
      }),
      prisma.systemConfig.findUnique({
        where: { id: HIRING_STANDARDS_CONFIG_ID },
        select: { teachingResourcesJson: true },
      }),
      prisma.teacherProfile.findMany({
        where: teacherWhere,
        select: teacherSelect,
      }),
      prisma.churnRecord.findMany({
        where: churnWhere,
        select: {
          id: true,
          teacherId: true,
          project: true,
          schoolTag: true,
          education: true,
          isUngraduated: true,
          certStatus: true,
          tenureDays: true,
          churnWindow: true,
          leaveReasonPrimary: true,
        },
      }),
    ]);

    const { teachers, options, evaluated } = selectHiringBatch(scopedTeachers, batch);
    const selectedIds = new Set(teachers.map(t => t.id));
    const churnRecords = batch ? scopedChurn.filter(c => c.teacherId && selectedIds.has(c.teacherId)) : scopedChurn;
    const hiringStandards = parseHiringStandards(standardsConfig?.teachingResourcesJson);

    const withdrawnTeacherIds = teachers
      .filter((t) => t.stage === "已放弃入职")
      .map((t) => t.id);
    const withdrawalLogs =
      withdrawnTeacherIds.length > 0
        ? await prisma.sensitiveAuditLog.findMany({
            where: {
              action: OFFER_WITHDRAWAL_AUDIT,
              targetType: "teacher",
              targetId: { in: withdrawnTeacherIds },
            },
            select: { targetId: true, detail: true },
            orderBy: { createdAt: "desc" },
          })
        : [];
    const withdrawalDetailsByTeacherId: Record<string, string> = {};
    for (const log of withdrawalLogs) {
      if (!log.targetId || withdrawalDetailsByTeacherId[log.targetId] != null) continue;
      const detail = (log.detail || "").trim();
      if (detail) withdrawalDetailsByTeacherId[log.targetId] = detail;
    }

    const teacherInputs: HiringPortraitTeacherInput[] = teachers.map((t) => ({
      id: t.id,
      project: t.project,
      stage: t.stage,
      age: t.age,
      education: t.education,
      schoolTag: t.schoolTag,
      majorCategory: t.majorCategory,
      isUngraduated: t.isUngraduated,
      isLocal: t.isLocal,
      certStatus: t.certStatus,
      channel: t.channel,
      isExcellent: t.isExcellent,
      onboardDate: t.onboardDate,
      hasCivilServicePlan: t.hasCivilServicePlan,
      finalDecisionStatus: t.finalDecisionStatus,
      finalExams: (t.finalExams || []).map((e) => ({ result: e.result })),
      churnRecord: t.churnRecord
        ? {
            onboardDate: t.churnRecord.onboardDate,
            leaveDate: t.churnRecord.leaveDate,
            tenureDays: t.churnRecord.tenureDays,
            churnWindow: t.churnRecord.churnWindow,
          }
        : null,
      assessment:
        showSensitiveGpi && "assessment" in t && t.assessment
          ? {
              gpiRecommendation: t.assessment.gpiRecommendation,
              gpiRiskLevel: t.assessment.gpiRiskLevel,
              gpiBaseScore: t.assessment.gpiBaseScore,
              gpiStressScore: t.assessment.gpiStressScore,
              gpiWillpowerScore: t.assessment.gpiWillpowerScore,
              gpiEmpathyScore: t.assessment.gpiEmpathyScore,
              gpiLearningScore: t.assessment.gpiLearningScore,
              gpiRiskDetailsJson: t.assessment.gpiRiskDetailsJson,
              gpiCompetencyJson: t.assessment.gpiCompetencyJson,
              gpiValuesJson: t.assessment.gpiValuesJson,
            }
          : null,
    }));

    const churnInputs: HiringPortraitChurnInput[] = churnRecords.map((c) => ({
      id: c.id,
      teacherId: c.teacherId,
      project: c.project,
      schoolTag: c.schoolTag,
      education: c.education,
      isUngraduated: c.isUngraduated,
      certStatus: c.certStatus,
      tenureDays: c.tenureDays,
      churnWindow: c.churnWindow,
      leaveReasonPrimary: c.leaveReasonPrimary,
    }));

    const result = buildHiringPortrait({
      teachers: teacherInputs,
      churnRecords: churnInputs,
      showSensitiveGpi,
      shortChurnDays: config?.shortChurnDays ?? DEFAULT_PORTRAIT_SHORT_CHURN_DAYS,
    });

    const coreProjects = [...PROJECTS] as string[];
    const projectNames = projectFilter
      ? [projectFilter]
      : scopedProjects !== null
        ? coreProjects.filter((name) => scopedProjects.includes(name))
        : coreProjects;

    const projectRadars = projectNames.map((project) => {
      const standard =
        hiringStandards.projects.find((item) => item.project === project) ||
        DEFAULT_HIRING_STANDARDS.projects.find((item) => item.project === project) ||
        DEFAULT_HIRING_STANDARDS.projects[0];
      const projectTeachers = teachers
        .filter((t) => t.project === project)
        .map((t) => ({
          stage: t.stage,
          isUngraduated: t.isUngraduated,
          hasCivilServicePlan: t.hasCivilServicePlan,
          onboardDate: t.onboardDate,
          churnRecord: t.churnRecord,
          finalExams: t.finalExams || [],
        }));
      return computeProjectRadarComparison({
        project,
        standard,
        teachers: projectTeachers,
      });
    });

    const preHireExitSummary = buildPreHireExitBreakdown({
      teachers: teachers.map((t) => ({
        id: t.id,
        stage: t.stage,
        project: t.project,
        enrollments: (t.enrollments || []).map((e) => ({
          status: e.status,
          overrideReason: e.overrideReason || undefined,
        })),
      })),
      withdrawalDetailsByTeacherId,
    });

    return NextResponse.json(
      {
        ...result,
        batchOptions: options,
        evaluatedCount: evaluated,
        projectRadars,
        preHireExitSummary,
        hiringStandards,
        canEditStandards:
          userHasPermission(user, "manage_config") ||
          userHasRole(user, "director", "hr_lead", "training_lead"),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("GET /api/analytics/hiring-portrait error:", err);
    return NextResponse.json(
      { error: "招人参考画像加载失败" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
