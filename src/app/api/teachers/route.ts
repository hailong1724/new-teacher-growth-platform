import { formalAttendanceReason, mentorDirectory, mentorRecipient } from "@/lib/formal-mentorship";
import { claimOpenCohort } from "@/lib/cohort-lifecycle";
import { selfCheckinState } from "@/lib/formal-mentorship";
import { isSelfTeacherProfile, selfTeacherProfile } from "@/lib/self-teacher-profile";
import { canSeeStageSummary } from "@/lib/teacher-summary-access";
import { buildStageSummary } from "@/lib/teacher-stage-summary";
import { personalExamFeedback } from "@/lib/exam-feedback";
import { reviewFor } from "@/lib/judge-review";
import { examEntry } from "@/lib/exam-entry";
import { trainingEvidence } from "@/lib/preservice-evidence";
import { randomUUID } from "node:crypto";
import { candidateAssessment, candidateBackground, CandidateInputError, intakeStageError } from "@/lib/candidate-intake";
import { graduationYear } from "@/lib/hire-background";
import { careerSnapshot } from "@/lib/career";
import { developmentSnapshot } from "@/lib/development";
import { practiceQueue, canRecordPractice } from "@/lib/practice";
import { growthEvidence, growthAccess, growthSummary } from "@/lib/growth";
import { businessDate } from "@/lib/retention";
import { reportedMonths } from "@/lib/month-report";
import { OFFER_WITHDRAWN, offerReviewReason, pendingOnboarding } from "@/lib/offer-withdrawal";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  buildTeacherWhereForUser,
  canMentorTeacher,
  canSuperviseTeacherProject,
  getScopedProjects,
  getSessionUser,
  hideOwnHandoffNotes,
  sanitizeTeacherForRole,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import {
  PROJECT_LEAD_ROLES,
  isGraduationYearUngraduated,
  resolveDynamicOnboardWeeks,
} from "@/lib/domain";
import { getTeacherMatchedTrackingBadges } from "@/lib/analytics-engine";
import { ensureNewTeacherAccount } from "@/lib/teacher-account";
import {
  buildPublicGrowthForTeacher,
  buildStaffGrowthExtras,
  isOwnTeacherProfileViewer,
  isNewTeacherOnlyViewer,
  resolveRubricDefaultBinding,
  resolveRubricPublicMode,
  resolveTeacherCourseLevel,
  sanitizeTeacherProfileForNewTeacher,
} from "@/lib/teacher-growth-board";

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
    const requestedCourseLevel = (searchParams.get("courseLevel") || "").trim();

    const onlyNewTeacherViewer = isNewTeacherOnlyViewer(user);
    const canViewQualityDetail = userHasPermission(user, "view_quality_inspection_detail");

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
      if (!user.roleProjects && scopedProjects && !scopedProjects.includes(project)) {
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

    const executive = userHasRole(user,"principal","director","teaching_center_mgr") && userHasPermission(user,"view_analytics");
    const ownTeacherId = userHasRole(user, "new_teacher") ? user.teacherProfileId : null;
    const [teachers, config, rehearsalBindings] = await Promise.all([
      prisma.teacherProfile.findMany({
        where,
        include: {
          cohort: { include: { template: true } },
          assessment: true,
          preService: true,
          enrollments: { include: { cohort: { include: { template: true } } }, orderBy: { round: "asc" } },
          submissions: { orderBy: { createdAt: "desc" } },
          leaveRequests: { orderBy: { createdAt: "desc" } },
          admissionApprovals: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
          finalExams: { orderBy: { createdAt: "desc" } },
          mentorshipLogs: {
            orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
            include: {
              observation: true,
              templateVersion: { include: { family: true } },
            },
          },
          careerEvents: {
            where: executive ? undefined : { kind: "归属变更" },
            orderBy: { id: "asc" }, select: {
              kind: true, occurredOn: true, project: true, classRole: true,
              priorProject: true, priorRole: true, priorDate: true, createdAt: true,
            },
          },
          practiceEvents: { select: {
            id: true, project: true, classRole: true, revision: true, course: true, kind: true,
            occurredOn: true, relatedId: true, owner: true, dueDate: true, category: true,
          } },
          teachingMetrics: { orderBy: { period: "desc" } },
          probationReview: true,
          churnRecord: true,
          assignmentLogs: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
          growthGoals: { select: { status: true, dueDate: true } },
          handoffReceipts: { select: { mentorId: true, assignmentId: true, actorId: true } },
          onboardingEnrollments: {
            where: { status: { not: "已取消预排" } },
            select: { attendanceJson: true, status: true, camp: { select: { status: true } } },
          },
          contestScores: {
            select: { totalScore: true },
          },
          qualityInspectionRecords: {
            orderBy: { createdAt: "desc" },
            include: {
              session: {
                include: {
                  templateVersion: { include: { family: true } },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
      prisma.rubricDefaultBinding.findMany({
        where: { scene: "rehearsal" },
        include: { templateVersion: { include: { family: true } } },
      }),
    ]);

    const globalThreshold = config?.pointsThreshold ?? 50;
    const showSensitive = userHasPermission(user, "view_sensitive_gpi");
    const savedRules = showSensitive
      ? await prisma.savedAnalyticsMetric.findMany({
          where: { scope: "official" },
          orderBy: { createdAt: "desc" },
        })
      : [];

    const isOnlyNewTeacher = onlyNewTeacherViewer;
    const today = businessDate();
    const projectView = userHasRole(user, ...PROJECT_LEAD_ROLES) && userHasPermission(user, "view_analytics");
    const mentorIds = [...new Set(teachers.flatMap(t => t.mentorId && (t.handoffReceipts.length || t.practiceEvents.some(e => e.owner === "导师")) ? [t.mentorId] : []))];
    if (user.mentorProfileId && userHasRole(user, "mentor")) mentorIds.push(user.mentorProfileId);
    const directory = mentorIds.length ? await mentorDirectory(prisma, mentorIds) : null;
    const mentor = user.mentorProfileId && userHasRole(user, "mentor") ? directory?.get(user.mentorProfileId) : null;
    const self = ownTeacherId && teachers.find(t => t.id === ownTeacherId);
    const selfCheckin = self ? await selfCheckinState(prisma,self) : undefined;
    const sanitized = teachers.map((t) => {
      const isOwnProfile = isOwnTeacherProfileViewer(user, t.id);
      const courseLevel = requestedCourseLevel || resolveTeacherCourseLevel(t);
      const rehearsalTemplate =
        resolveRubricDefaultBinding(rehearsalBindings, {
          scene: "rehearsal",
          project: t.project,
          courseLevel,
        })?.templateVersion ?? null;
      const publicMode = resolveRubricPublicMode(rehearsalBindings, {
        scene: "rehearsal",
        project: t.project,
        courseLevel,
      });
      const publicGrowth = buildPublicGrowthForTeacher({
        mentorshipLogs: t.mentorshipLogs as never,
        qualityInspectionRecords: t.qualityInspectionRecords as never,
        templateVersion: rehearsalTemplate as never,
        rubricPublicMode: publicMode,
      });
      const canSeeCommuteCampuses =
        ownTeacherId === t.id ||
        isOwnProfile ||
        canMentorTeacher(user, t) ||
        canSuperviseTeacherProject(user, t) ||
        userHasRole(
          user,
          "director",
          "teaching_center_mgr",
          "principal",
          "mentor_supervisor",
          "hr_lead",
          "hr_specialist",
          "training_lead",
          "training_specialist"
        ) ||
        userHasPermission(user, "manage_metrics") ||
        userHasPermission(user, "manage_teachers");
      t.teachingMetrics = reportedMonths(t.teachingMetrics, today).map((m) =>
        canSeeCommuteCampuses ? m : { ...m, commuteCampuses: "" }
      );
      const dynamicWeeks = resolveDynamicOnboardWeeks(t);
      const threshold = t.cohort?.pointsThreshold ?? globalThreshold;

      // 内部人员可保留磨课均分；仅新师视角绝不计算/返回 radarMentorAvg 整数均分。
      const mentorScores = t.mentorshipLogs
        .map((l) => l.score)
        .filter((s): s is number => typeof s === "number");
      const radarMentorAvg = mentorScores.length >= (ownTeacherId === t.id || isOwnProfile ? 2 : 1)
        ? Math.round(mentorScores.reduce((a, b) => a + b, 0) / mentorScores.length)
        : null;

      const { growthGoals, handoffReceipts: receipts, practiceEvents, careerEvents, onboardingEnrollments, contestScores, qualityInspectionRecords: _qualityInspectionRecords, ...safeProfile } = t;
      const recipient = t.mentorId ? directory?.get(t.mentorId) : null;
      const handoffReceipts = receipts.filter(r => recipient?.userId === r.actorId &&
        recipient.ownTeacherId !== t.id && recipient.projects.includes(t.project));
      const access = growthAccess(user, t);
      const pendingReason = pendingOnboarding(t) ? offerReviewReason(t, t.admissionApprovals) : undefined;
      const hideForTeacherView = isOnlyNewTeacher || isOwnProfile;
      const safeLogs = hideForTeacherView
        ? t.mentorshipLogs.map((l) => ({
            ...l,
            observation: undefined,
            score: null,
            rubricScoresJson: "",
            isAlert: false,
            alertStatus: "",
            assistType: "",
            autoAlertReason: "",
            alertActionNote: "",
            alertResolvedBy: "",
          }))
        : access.write ? t.mentorshipLogs : t.mentorshipLogs.map(l => ({ ...l, observation: undefined }));

      const { finalExams, hasCurrentScore, blindReviewLocked } = reviewFor(user, t);
      const training = trainingEvidence(
        t,
        careerEvents.findLast(e => e.kind === "归属变更" && !!e.priorProject && e.project !== e.priorProject)?.createdAt
      );
      const selfProfile = isSelfTeacherProfile(user, t);
      const stageSummary = buildStageSummary(
        { finalDecisionStatus: t.finalDecisionStatus, training, finalExams, onboardingEnrollments, contestScores, mentorshipLogs: t.mentorshipLogs },
        canSeeStageSummary(user, t),
        blindReviewLocked
      );
      const base = sanitizeTeacherForRole(
        {
          ...hideOwnHandoffNotes(user, safeProfile),
          onboardWeeks: dynamicWeeks,
          mentorshipLogs: safeLogs,
          finalExams,
          ...(hideForTeacherView ? {} : { radarMentorAvg }),
          blindReviewLocked,
        } as unknown as Record<string, unknown>,
        user.roles,
        user.permissions
      );
      const view = selfTeacherProfile(user, {
        ...base,
        id: t.id,
        growthEvidence: growthEvidence({ ...t, handoffReceipts }, today),
        formalRecordReason: !isOwnProfile && t.id !== ownTeacherId && t.mentorId && t.mentorId === user.mentorProfileId
          ? (mentor?.userId === user.id && mentor.projects.includes(t.project)
            ? formalAttendanceReason(t, today, today) : "请联系导师主管核对本项目的带教分工。") : undefined,
        bookingBlocked: !isOwnProfile && t.id !== ownTeacherId && pendingReason ? true : undefined,
        offerReviewReason: !isOwnProfile && t.id !== ownTeacherId && userHasPermission(user, "manage_teachers") ? pendingReason : undefined,
        ...(t.id === ownTeacherId ? {selfCheckin} : {}),
        examEntry: { ...examEntry(t), hasCurrentScore },
        ...(t.id===ownTeacherId ? {learningScores:{points:training.points,subject:training.subject}} : {training}),
        examFeedback: personalExamFeedback(user, t),
        career: executive ? careerSnapshot(t, today) : undefined,
        development: projectView && access.staff && user.projects.includes(t.project) &&
          canRecordPractice(t.stage, t.onboardDate, today) && !t.churnRecord
          ? developmentSnapshot(t, today) : undefined,
        practiceQueue: access.staff && canRecordPractice(t.stage, t.onboardDate, today)
          ? practiceQueue(practiceEvents, t.project, t.classRole, today, !!mentorRecipient(directory, t)) : undefined,
        growthSummary: access.staff && access.active && !pendingReason
          ? growthSummary({ ...safeProfile, growthGoals, handoffReceipts }, today) : undefined,
        matchedTrackingBadges: showSensitive
          ? getTeacherMatchedTrackingBadges(t, savedRules, threshold)
          : [],
        ...(!selfProfile && stageSummary ? { stageSummary } : {}),
      });
      if (hideForTeacherView) {
        return sanitizeTeacherProfileForNewTeacher(view as Record<string, unknown>, {
          publicMode,
          templateVersion: rehearsalTemplate as never,
          publicGrowth,
        });
      }
      const staffExtras = !isOwnProfile
        ? buildStaffGrowthExtras(
            {
              id: t.id,
              mentorshipLogs: t.mentorshipLogs as never,
              qualityInspectionRecords: t.qualityInspectionRecords as never,
            },
            {
              includeQualityInspectionDetail: canViewQualityDetail,
              includePushedQualitySummary:
                canViewQualityDetail || canMentorTeacher(user, t),
            }
          )
        : null;
      return {
        ...view,
        ...(isOwnProfile ? { publicGrowth } : {}),
        ...(staffExtras
          ? {
              capabilityProfile: staffExtras.capabilityProfile,
              qualityInspectionRecords: staffExtras.qualityInspectionRecords,
            }
          : {}),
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
    const targetProject = String(body?.project ?? "").trim() || "待分配";
    if (typeof body?.name !== "string" || !body.name.trim()) {
      return NextResponse.json({error:"请填写候选人姓名。"}, {status:400});
    }
    if (scopedProjects && !scopedProjects.includes(targetProject)) {
      return NextResponse.json({ error: "无权在非管辖项目下建档" }, { status: 403 });
    }

    const code = String(body.candidateCode ?? "").trim() || "C" + randomUUID();
    const gradYear = graduationYear(body.graduationYear);
    const stage = String(body.stage || "待入营").trim();
    if (stage === OFFER_WITHDRAWN)
      return NextResponse.json({ error: "请在已经终审的候选人档案登记放弃入职。" }, { status: 400 });
    const error = intakeStageError(body);
    if (error || !stage) return NextResponse.json({error:error || "请核对建档阶段。"}, {status:400});
    const cohortId = String(body.cohortId || "").trim() || null;
    const cohort = cohortId ? await prisma.cohort.findUnique({ where:{id:cohortId} }) : null;
    if ((cohortId && !cohort) || cohort?.status === "已结营" || (stage === "职前培训中" && (!cohort || targetProject === "待分配"))) {
      return NextResponse.json({error:"请确认报考项目，并选择进行中的职前批次。"}, {status:400});
    }
    const campStatus = body.campStatus || (stage === "待入营" ? "待确认" : "已报到");
    const assessment = candidateAssessment(body);
    const background = candidateBackground(body);
    const data = {
        candidateCode: code,
        name: body.name.trim(),
        gender: String(body.gender || "").trim() || "待补录",
        ...background,
        phone: String(body.phone || ""),
        email: String(body.email || ""),
        hometown: body.hometown || "",
        residenceArea: String(body.residenceArea || ""),
        targetCampus: String(body.targetCampus || ""),
        university: body.university || "待补录",
        schoolTag: String(body.schoolTag || "").trim() || "待补录",
        education: body.education || "待补录",
        isHighQualityEdu: ["指定语言类", "指定师范类", "211", "双一流"].includes(body.schoolTag),
        major: body.major || "",
        majorCategory: String(body.majorCategory || "").trim() || "待补录",
        graduationYear: gradYear,
        isUngraduated: body.isUngraduated ?? isGraduationYearUngraduated(gradYear),
        certStatus: body.certStatus || "待补录",
        channel: body.channel || "待补录",
        expectedSalary: body.expectedSalary || "待补录",
        priorBackground: String(body.priorBackground || ""),
        commStyleSummary: String(body.commStyleSummary || ""),
        stage,
        campStatus,
        drawGroup: String(body.drawGroup || "素养综合组"),
        project: targetProject,
        classRole: body.classRole || "主班",
        trainerName: body.trainerName || "",
        supervisorName: body.supervisorName || "",
        cohortId,
        ...(assessment ? {assessment:{create:assessment}} : {}),
    };

    const {created, autoAccount} = await prisma.$transaction(async tx => {
      if (cohortId && !await claimOpenCohort(tx,cohortId)) {
        throw new CandidateInputError("请重新选择进行中的职前批次。");
      }
      const created = await tx.teacherProfile.create({
        data, include:{cohort:true, preService:true, assessment:userHasPermission(user,"view_sensitive_gpi")},
      });
      if (stage !== "职前培训中" || !cohortId) return {created, autoAccount:null};
      await tx.preServiceEnrollment.create({data:{
        uniqueKey: created.id + "_" + cohortId + "_1", teacherId:created.id, cohortId, round:1, status:"已入营",
      }});
      return {created, autoAccount:await ensureNewTeacherAccount(created, tx)};
    }, {isolationLevel:"Serializable"});
    return NextResponse.json({ teacher: created, autoAccount }, { status: 201 });
  } catch (err) {
    if (err instanceof CandidateInputError) return NextResponse.json({error:err.message}, {status:400});
    if (err && typeof err === "object" && "code" in err && ["P2002","P2034"].includes(String(err.code))) {
      return NextResponse.json({error:"编号重复或资料刚刚变化，请先核对是否已建档。"}, {status:409});
    }
    console.error("POST /api/teachers error:", err);
    return NextResponse.json({ error: "新建新师档案失败" }, { status: 500 });
  }
}
