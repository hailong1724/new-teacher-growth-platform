import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, sanitizeTeacherForRole, userHasPermission } from "@/lib/auth";
import { isGraduationYearUngraduated } from "@/lib/domain";
import { getTeacherMatchedTrackingBadges } from "@/lib/analytics-engine";

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const stage = searchParams.get("stage");
    const project = searchParams.get("project");
    const cohortId = searchParams.get("cohortId");
    const q = searchParams.get("q");

    const where: Record<string, unknown> = {};

    // 严格行级权限隔离
    if (user.role === "new_teacher") {
      if (!user.teacherProfileId) return NextResponse.json({ teachers: [] });
      where.id = user.teacherProfileId;
    } else if (user.role === "mentor") {
      where.OR = [
        ...(user.mentorProfileId ? [{ mentorId: user.mentorProfileId }] : []),
        { mentorName: user.name },
      ];
    } else if (user.role === "project_supervisor" && user.project) {
      where.project = user.project;
    }

    if (stage && stage !== "全部") where.stage = stage;
    if (project && project !== "全部" && user.role !== "project_supervisor") {
      where.project = project;
    }
    if (cohortId && cohortId !== "全部") where.cohortId = cohortId;
    if (q && user.role !== "new_teacher") {
      const searchCond = [
        { name: { contains: q } },
        { candidateCode: { contains: q } },
        { university: { contains: q } },
        { major: { contains: q } },
      ];
      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: searchCond }];
        delete where.OR;
      } else {
        where.OR = searchCond;
      }
    }

    const teachers = await prisma.teacherProfile.findMany({
      where,
      include: {
        cohort: true,
        assessment: true,
        preService: true,
        finalExams: { orderBy: { createdAt: "desc" } },
        mentorshipLogs: { orderBy: { logDate: "desc" } },
        teachingMetrics: { orderBy: { createdAt: "desc" } },
        probationReview: true,
        churnRecord: true,
        assignmentLogs: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    const showSensitive = userHasPermission(user, "view_sensitive_gpi");
    const savedRules = showSensitive
      ? await prisma.savedAnalyticsMetric.findMany({ orderBy: { createdAt: "desc" } })
      : [];

    const sanitized = teachers.map((t) => ({
      ...sanitizeTeacherForRole(
        t as unknown as Record<string, unknown>,
        user.role,
        user.permissions
      ),
      matchedTrackingBadges: showSensitive ? getTeacherMatchedTrackingBadges(t, savedRules) : [],
    }));

    return NextResponse.json({ teachers: sanitized });
  } catch (err) {
    console.error("GET /api/teachers error:", err);
    return NextResponse.json({ error: "获取新师列表失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_teachers")) {
      return NextResponse.json({ error: "无权新建候选人档案" }, { status: 403 });
    }

    const body = await req.json();
    const code = body.candidateCode || `C${Date.now().toString().slice(-8)}`;
    const gradYear = Number(body.graduationYear) || new Date().getFullYear();
    const isUngraduated = body.isUngraduated ?? isGraduationYearUngraduated(gradYear);

    const cohort = body.cohortId
      ? await prisma.cohort.findUnique({ where: { id: body.cohortId } })
      : await prisma.cohort.findFirst({ orderBy: { createdAt: "desc" } });

    const hasAssessmentInput = Boolean(
      body.gpiPdfName ||
        body.interviewPdfName ||
        body.firstInterviewNotes ||
        (body.gpiBaseScore !== undefined && String(body.gpiBaseScore).trim() !== "") ||
        (body.gpiStressScore !== undefined && String(body.gpiStressScore).trim() !== "")
    );

    const baseScore =
      body.gpiBaseScore !== undefined && String(body.gpiBaseScore).trim() !== ""
        ? Number(body.gpiBaseScore)
        : 0;
    const stressScore =
      body.gpiStressScore !== undefined && String(body.gpiStressScore).trim() !== ""
        ? Number(body.gpiStressScore)
        : 0;
    const willpowerScore =
      body.gpiWillpowerScore !== undefined && String(body.gpiWillpowerScore).trim() !== ""
        ? Number(body.gpiWillpowerScore)
        : 0;
    const empathyScore =
      body.gpiEmpathyScore !== undefined && String(body.gpiEmpathyScore).trim() !== ""
        ? Number(body.gpiEmpathyScore)
        : 0;
    const learningScore =
      body.gpiLearningScore !== undefined && String(body.gpiLearningScore).trim() !== ""
        ? Number(body.gpiLearningScore)
        : 0;

    const initialComp: Record<string, number> = {};
    if (stressScore > 0) initialComp["抗压性"] = stressScore;
    if (willpowerScore > 0) initialComp["意志力"] = willpowerScore;
    if (empathyScore > 0) initialComp["同理心"] = empathyScore;
    if (learningScore > 0) initialComp["敏锐学习"] = learningScore;

    const created = await prisma.teacherProfile.create({
      data: {
        candidateCode: code,
        name: body.name,
        gender: body.gender || "女",
        age: Number(body.age) || 23,
        hometown: body.hometown || "",
        isLocal: body.isLocal ?? true,
        university: body.university || "待补充",
        schoolTag: body.schoolTag || "普通本科",
        education: body.education || "本科",
        isHighQualityEdu: ["指定语言类", "指定师范类", "211", "双一流"].includes(body.schoolTag),
        major: body.major || "",
        majorCategory: body.majorCategory || "教育师范",
        graduationYear: gradYear,
        isUngraduated,
        certStatus: body.certStatus || "无教资",
        channel: body.channel || "BOSS直聘",
        expectedSalary: body.expectedSalary || "",
        hasCivilServicePlan: Boolean(body.hasCivilServicePlan),
        stage: body.stage || "职前培训中",
        project: body.project || "宝贝素养",
        classRole: body.classRole || "主班",
        trainerName: body.trainerName || "",
        supervisorName: body.supervisorName || "",
        cohortId: cohort?.id || null,
        ...(hasAssessmentInput
          ? {
              assessment: {
                create: {
                  firstInterviewer: user.name,
                  firstInterviewDate: new Date().toISOString().slice(0, 10),
                  firstInterviewNotes: body.firstInterviewNotes || "",
                  interviewPdfName: body.interviewPdfName || "",
                  secondInterviewer: body.secondInterviewer || "",
                  secondInterviewDate: new Date().toISOString().slice(0, 10),
                  gpiPdfName: body.gpiPdfName || "",
                  gpiRecommendation: body.gpiRecommendation || "比较推荐",
                  gpiRiskLevel: body.gpiRiskLevel || "低",
                  gpiBaseScore: baseScore,
                  gpiStressScore: stressScore,
                  gpiWillpowerScore: willpowerScore,
                  gpiEmpathyScore: empathyScore,
                  gpiLearningScore: learningScore,
                  gpiRiskDetailsJson: "{}",
                  gpiCompetencyJson: JSON.stringify(initialComp),
                  gpiValuesJson: "{}",
                },
              },
            }
          : {}),
      },
      include: { cohort: true, preService: true, assessment: true },
    });

    return NextResponse.json({ teacher: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/teachers error:", err);
    return NextResponse.json({ error: "新建新师档案失败" }, { status: 500 });
  }
}
