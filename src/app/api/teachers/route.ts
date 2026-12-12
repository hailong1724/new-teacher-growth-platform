import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  buildTeacherWhereForUser,
  getScopedProjects,
  getSessionUser,
  sanitizeTeacherForRole,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import {
  isGraduationYearUngraduated,
  resolveDynamicOnboardWeeks,
} from "@/lib/domain";
import { getTeacherMatchedTrackingBadges } from "@/lib/analytics-engine";
import { ensureNewTeacherAccount } from "@/lib/teacher-account";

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

    const baseScopeWhere = buildTeacherWhereForUser(user);
    const andClauses: Array<Record<string, unknown>> = [];
    if (Object.keys(baseScopeWhere).length > 0) {
      andClauses.push(baseScopeWhere);
    }

    if (stage && stage !== "全部") {
      andClauses.push({ stage });
    }

    const scopedProjects = getScopedProjects(user);
    if (project && project !== "全部") {
      if (scopedProjects && !scopedProjects.includes(project)) {
        return NextResponse.json({ teachers: [] });
      }
      andClauses.push({ project });
    }

    if (cohortId && cohortId !== "全部") {
      andClauses.push({ cohortId });
    }

    if (q && user.role !== "new_teacher") {
      andClauses.push({
        OR: [
          { name: { contains: q } },
          { candidateCode: { contains: q } },
          { university: { contains: q } },
          { major: { contains: q } },
        ],
      });
    }

    const where = andClauses.length > 0 ? { AND: andClauses } : {};

    const [teachers, config] = await Promise.all([
      prisma.teacherProfile.findMany({
        where,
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
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
    ]);

    const globalThreshold = config?.pointsThreshold ?? 50;
    const showSensitive = userHasPermission(user, "view_sensitive_gpi");
    const savedRules = showSensitive
      ? await prisma.savedAnalyticsMetric.findMany({
          where: { scope: "official" },
          orderBy: { createdAt: "desc" },
        })
      : [];

    const isOnlyNewTeacher =
      userHasRole(user, "new_teacher") &&
      !userHasPermission(user, "record_mentorship") &&
      !userHasPermission(user, "manage_teachers");
    const canBypassBlindReview =
      userHasPermission(user, "approve_probation") ||
      userHasPermission(user, "decide_final_exam") ||
      userHasRole(user, "director", "principal", "teaching_center_mgr");

    const sanitized = teachers.map((t) => {
      const dynamicWeeks = resolveDynamicOnboardWeeks(t);
      const threshold = t.cohort?.pointsThreshold ?? globalThreshold;

      // 计算导师磨课均分（供新师端雷达图使用，隐藏单次原始分）
      const mentorScores = t.mentorshipLogs
        .map((l) => l.score)
        .filter((s): s is number => typeof s === "number");
      const radarMentorAvg = mentorScores.length
        ? Math.round(mentorScores.reduce((a, b) => a + b, 0) / mentorScores.length)
        : null;

      const safeLogs = isOnlyNewTeacher
        ? t.mentorshipLogs.map((l) => ({
            ...l,
            score: null,
            isAlert: false,
            alertStatus: "",
            assistType: "",
            autoAlertReason: "",
            alertActionNote: "",
            alertResolvedBy: "",
          }))
        : t.mentorshipLogs;

      // 盲评防锚定：处于待拍板期次且未提交本人打分的评委，暂屏蔽其他评委具体评分
      const hasSubmittedOwn = t.finalExams.some((ex) => ex.judgeName === user.name);
      const shouldMaskPeers =
        !canBypassBlindReview &&
        userHasPermission(user, "judge_final_exam") &&
        t.finalDecisionStatus === "待定" &&
        !hasSubmittedOwn;

      const safeFinalExams = shouldMaskPeers
        ? t.finalExams.map((ex) => ({
            id: ex.id,
            drawGroup: ex.drawGroup,
            drawOrder: ex.drawOrder,
            judgeName: "已评分评委（盲评保密）",
            examRole: ex.examRole,
            teachingContent: "盲评中",
            teachingForm: "盲评中",
            teachingState: "盲评中",
            grade: "-",
            result: "提交本人评分后可见",
            transferProject: null,
            overrideReason: "",
            strengths: "",
            improvements: "",
            masked: true,
          }))
        : t.finalExams;

      const base = sanitizeTeacherForRole(
        {
          ...t,
          onboardWeeks: dynamicWeeks,
          commStyleSummary: isOnlyNewTeacher ? "" : t.commStyleSummary,
          mentorshipLogs: safeLogs,
          finalExams: safeFinalExams,
          radarMentorAvg,
          blindReviewLocked: shouldMaskPeers,
        } as unknown as Record<string, unknown>,
        user.roles,
        user.permissions
      );
      return {
        ...base,
        matchedTrackingBadges: showSensitive
          ? getTeacherMatchedTrackingBadges(t, savedRules, threshold)
          : [],
      };
    });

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
    const scopedProjects = getScopedProjects(user);
    const targetProject = String(body.project || "宝贝素养");
    if (scopedProjects && !scopedProjects.includes(targetProject)) {
      return NextResponse.json({ error: "无权在非管辖项目下建档" }, { status: 403 });
    }

    const code = body.candidateCode || `C${Date.now().toString().slice(-8)}`;
    const gradYear = Number(body.graduationYear) || new Date().getFullYear();
    const isUngraduated = body.isUngraduated ?? isGraduationYearUngraduated(gradYear);

    const cohort = body.cohortId
      ? await prisma.cohort.findUnique({ where: { id: body.cohortId } })
      : await prisma.cohort.findFirst({ orderBy: { createdAt: "desc" } });

    const stage = String(body.stage || "待入营");
    const campStatus =
      body.campStatus || (stage === "待入营" ? "待确认" : "已报到");

    const hasAssessmentInput = Boolean(
      body.gpiPdfName ||
        body.gpiPdfKey ||
        body.interviewPdfName ||
        body.interviewPdfKey ||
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

    const filterNumObj = (raw: unknown): Record<string, number> => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v))) {
          out[k] = Number(v);
        }
      }
      return out;
    };

    const initialComp: Record<string, number> = {
      ...filterNumObj(body.gpiCompetency),
    };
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
        phone: String(body.phone || ""),
        email: String(body.email || ""),
        hometown: body.hometown || "",
        isLocal: body.isLocal ?? true,
        residenceArea: String(body.residenceArea || ""),
        targetCampus: String(body.targetCampus || ""),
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
        expectedSalary: body.expectedSalary || "8K-10K",
        hasCivilServicePlan: Boolean(body.hasCivilServicePlan),
        priorBackground: String(body.priorBackground || ""),
        commStyleSummary: String(body.commStyleSummary || ""),
        stage,
        campStatus,
        drawGroup: String(body.drawGroup || "素养综合组"),
        project: targetProject,
        classRole: body.classRole || "主班",
        trainerName: body.trainerName || "",
        supervisorName: body.supervisorName || "",
        cohortId: stage === "待入营" ? body.cohortId || null : cohort?.id || null,
        ...(hasAssessmentInput
          ? {
              assessment: {
                create: {
                  firstInterviewer: user.name,
                  firstInterviewDate: new Date().toISOString().slice(0, 10),
                  firstInterviewNotes: body.firstInterviewNotes || "",
                  interviewPdfName: body.interviewPdfName || "",
                  interviewPdfKey: String(body.interviewPdfKey || ""),
                  secondInterviewer: body.secondInterviewer || "",
                  secondInterviewDate: new Date().toISOString().slice(0, 10),
                  gpiPdfName: body.gpiPdfName || "",
                  gpiPdfKey: String(body.gpiPdfKey || ""),
                  gpiRecommendation: body.gpiRecommendation || "比较推荐",
                  gpiRiskLevel: body.gpiRiskLevel || "低",
                  gpiBaseScore: baseScore,
                  gpiStressScore: stressScore,
                  gpiWillpowerScore: willpowerScore,
                  gpiEmpathyScore: empathyScore,
                  gpiLearningScore: learningScore,
                  gpiRiskDetailsJson: JSON.stringify(filterNumObj(body.gpiRiskDetails)),
                  gpiCompetencyJson: JSON.stringify(initialComp),
                  gpiValuesJson: JSON.stringify(filterNumObj(body.gpiValues)),
                },
              },
            }
          : {}),
      },
      include: { cohort: true, preService: true, assessment: true },
    });

    let autoAccount: { created: boolean; username: string; initialPassword?: string } | null =
      null;
    if (stage === "职前培训中") {
      autoAccount = await ensureNewTeacherAccount({
        id: created.id,
        candidateCode: created.candidateCode,
        name: created.name,
        project: created.project,
        email: created.email,
      });
    }

    return NextResponse.json({ teacher: created, autoAccount }, { status: 201 });
  } catch (err) {
    console.error("POST /api/teachers error:", err);
    return NextResponse.json({ error: "新建新师档案失败" }, { status: 500 });
  }
}
