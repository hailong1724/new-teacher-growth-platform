import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getScopedProjects,
  getSessionUser,
  userHasPermission,
} from "@/lib/auth";
import {
  buildHiringPortrait,
  DEFAULT_PORTRAIT_SHORT_CHURN_DAYS,
  type HiringPortraitChurnInput,
  type HiringPortraitTeacherInput,
} from "@/lib/hiring-portrait";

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
      project: true,
      stage: true,
      education: true,
      schoolTag: true,
      majorCategory: true,
      isUngraduated: true,
      isLocal: true,
      certStatus: true,
      channel: true,
      isExcellent: true,
      onboardDate: true,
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
              },
            },
          }
        : {}),
    };

    const [config, teachers, churnRecords] = await Promise.all([
      prisma.systemConfig.findUnique({
        where: { id: "default" },
        select: { shortChurnDays: true },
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

    const teacherInputs: HiringPortraitTeacherInput[] = teachers.map((t) => ({
      id: t.id,
      project: t.project,
      stage: t.stage,
      education: t.education,
      schoolTag: t.schoolTag,
      majorCategory: t.majorCategory,
      isUngraduated: t.isUngraduated,
      isLocal: t.isLocal,
      certStatus: t.certStatus,
      channel: t.channel,
      isExcellent: t.isExcellent,
      onboardDate: t.onboardDate,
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

    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("GET /api/analytics/hiring-portrait error:", err);
    return NextResponse.json(
      { error: "招人参考画像加载失败" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
