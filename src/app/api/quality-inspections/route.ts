import { NextRequest, NextResponse } from "next/server";
import {
  canAccessTeacher,
  getScopedProjects,
  getSessionUser,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
  type SessionUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isCalendarDate } from "@/lib/retention";
import { hydrateTemplateVersionFromRow } from "@/lib/rubric-template";
import { scoreTemplateItems } from "@/lib/rubric-scoring";
import {
  aggregateInspectionTeacherFeedback,
  sanitizeFeedbackForMentor,
  type InspectionFeedbackRecord,
} from "@/lib/inspection-feedback";

const VALID_ROW_STATUSES = ["scored", "partial_scored", "comment_only", "absent"] as const;
const VALID_SCENES = ["inspection", "parent_meeting"] as const;
const VALID_STATUSES = ["草稿", "已导入", "已汇总推送"] as const;
const INSPECTION_TEMPLATE_SCENES = ["inspection", "parent_meeting"] as const;

function operatorProjectScope(user: SessionUser): string[] | null {
  if (hasGlobalTeacherScope(user)) return null;
  const allowed = user.projects ?? [];
  if (userHasRole(user, "sys_admin")) return allowed;
  const scoped = getScopedProjects(user);
  if (scoped === null) return allowed;
  return scoped.filter((project) => allowed.includes(project));
}

function recordsOutsideProjectScope(
  records: Array<{
    project?: string | null;
    teacher?: { project?: string | null } | null;
  }>,
  scope: string[] | null
): boolean {
  if (scope === null) return false;
  return records.some((record) => {
    const recordProject = String(record.project ?? "").trim();
    const teacherProject = String(record.teacher?.project ?? "").trim();
    return (
      (recordProject !== "" && !scope.includes(recordProject)) ||
      (teacherProject !== "" && !scope.includes(teacherProject))
    );
  });
}

function validateInspectionTemplateFamily(
  family: { scene: string; project: string },
  teacherProject?: string | null
): string | null {
  if (!(INSPECTION_TEMPLATE_SCENES as readonly string[]).includes(family.scene)) {
    return "课检只能使用课检或家长会场景的评分模板。";
  }
  if (teacherProject === undefined || teacherProject === null) return null;
  const templateProject = String(family.project ?? "").trim();
  const targetProject = String(teacherProject ?? "").trim();
  if (templateProject && templateProject !== targetProject) {
    return "所选评分模板不适用于该新师所在项目。";
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseEnabledSectionKeys(
  raw: unknown
): { ok: true; value: string[] | undefined } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (!Array.isArray(raw) || raw.some((item) => typeof item !== "string")) {
    return { ok: false, error: "启用的评分分块格式不正确。" };
  }
  return {
    ok: true,
    value: raw.map((item) => String(item).trim()).filter(Boolean),
  };
}

export async function GET(_req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (userHasRole(user, "new_teacher")) {
      return NextResponse.json({ error: "无权查看课检信息" }, { status: 403 });
    }

    const canViewDetail = userHasPermission(user, "view_quality_inspection_detail");
    const canRecordMentorship = userHasPermission(user, "record_mentorship");
    if (!canViewDetail && !canRecordMentorship) {
      return NextResponse.json({ error: "无权查看课检信息" }, { status: 403 });
    }

    // 纯导师（无明细查看权限）：仅返回已推送给本人当前在带新师的反馈摘要，
    // 绝不暴露未推送记录、评委姓名或原始逐条评分。
    if (!canViewDetail) {
      if (!user.mentorProfileId) {
        return NextResponse.json({ mode: "mentor_summary", summaries: [] });
      }
      const mentorProjects = user.roleProjects ? user.roleProjects.mentor : null;
      const records = await prisma.qualityInspectionRecord.findMany({
        where: {
          feedbackPushedAt: { not: null },
          mentorSummaryFeedback: { not: "" },
          teacher: {
            mentorId: user.mentorProfileId,
            ...(mentorProjects ? { project: { in: mentorProjects } } : {}),
          },
        },
        include: {
          session: {
            select: {
              id: true,
              title: true,
              inspectionDate: true,
              scene: true,
              campus: true,
              venue: true,
              status: true,
            },
          },
          teacher: { select: { id: true, name: true, project: true } },
        },
        orderBy: [{ feedbackPushedAt: "desc" }, { createdAt: "desc" }],
      });

      const seen = new Set<string>();
      const summaries = [];
      for (const record of records) {
        const key = `${record.sessionId}:${record.teacherId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        summaries.push({
          sessionId: record.sessionId,
          sessionTitle: record.session.title,
          inspectionDate: record.session.inspectionDate,
          scene: record.session.scene,
          campus: record.session.campus,
          venue: record.session.venue,
          sessionStatus: record.session.status,
          teacherId: record.teacherId,
          teacherName: record.teacher?.name ?? "",
          project: record.project || record.teacher?.project || "",
          conclusion: record.conclusion,
          mentorSummaryFeedback: sanitizeFeedbackForMentor(record.mentorSummaryFeedback),
          feedbackPushedAt: record.feedbackPushedAt,
        });
      }
      return NextResponse.json({ mode: "mentor_summary", summaries });
    }

    const scopedProjects = operatorProjectScope(user);
    const scopedRecordWhere = scopedProjects
      ? {
          project: { in: scopedProjects },
          teacher: { project: { in: scopedProjects } },
        }
      : undefined;
    const sessions = await prisma.qualityInspectionSession.findMany({
      where: scopedProjects
        ? { records: { some: scopedRecordWhere! } }
        : undefined,
      include: {
        templateVersion: { include: { family: true } },
        records: {
          where: scopedRecordWhere,
          include: {
            teacher: { select: { id: true, name: true, project: true, mentorId: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({
      sessions: sessions.map((session) => ({
        ...session,
        teacherFeedback: aggregateInspectionTeacherFeedback(
          session.records as unknown as InspectionFeedbackRecord[]
        ),
      })),
    });
  } catch (err) {
    console.error("GET /api/quality-inspections error:", err);
    return NextResponse.json({ error: "获取课检场次失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (
      userHasRole(user, "new_teacher") ||
      (!userHasPermission(user, "import_quality_inspection") &&
        !userHasPermission(user, "manage_rubric_templates"))
    ) {
      return NextResponse.json({ error: "无权导入或新建课检场次" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!isRecord(body)) return NextResponse.json({ error: "提交内容无效" }, { status: 400 });

    const sessionIdInput =
      typeof body.sessionId === "string" ? body.sessionId.trim() : "";
    const recordInput = isRecord(body.record) ? body.record : body;
    const hasRecordPayload = Boolean(
      recordInput.teacherId !== undefined ||
        recordInput.itemScores !== undefined ||
        recordInput.rowStatus !== undefined ||
        recordInput.judgeName !== undefined
    );

    const scopedProjects = operatorProjectScope(user);

    let existingSession: {
      id: string;
      templateVersionId: string | null;
      records?: Array<{
        project: string;
        teacher: { project: string } | null;
      }>;
    } | null = null;
    if (sessionIdInput) {
      existingSession = await prisma.qualityInspectionSession.findUnique({
        where: { id: sessionIdInput },
        select: {
          id: true,
          templateVersionId: true,
          records: {
            select: {
              project: true,
              teacher: { select: { project: true } },
            },
          },
        },
      });
      if (!existingSession) {
        return NextResponse.json({ error: "课检场次不存在" }, { status: 404 });
      }
      if (recordsOutsideProjectScope(existingSession.records ?? [], scopedProjects)) {
        return NextResponse.json(
          { error: "无权为其他项目的课检场次追加记录" },
          { status: 403 }
        );
      }
      if (!hasRecordPayload) {
        return NextResponse.json({ error: "请填写要追加的评委打分记录。" }, { status: 400 });
      }
    }

    const sessionSource = isRecord(body.session) ? body.session : body;
    const sessionTemplateVersionIdInput = String(
      (existingSession
        ? existingSession.templateVersionId || body.templateVersionId || ""
        : sessionSource.templateVersionId ?? body.templateVersionId ?? "")
    ).trim();

    type TemplateVersionWithFamily = NonNullable<
      Awaited<ReturnType<typeof prisma.rubricTemplateVersion.findUnique>>
    > & {
      family: { id: string; code: string; name: string; scene: string; project: string };
    };
    let templateRow: TemplateVersionWithFamily | null = null;

    if (!existingSession) {
      const title = String(sessionSource.title ?? "").trim();
      if (!title) return NextResponse.json({ error: "请填写课检场次名称。" }, { status: 400 });
      const inspectionDate = String(sessionSource.inspectionDate ?? "").trim();
      if (!isCalendarDate(inspectionDate)) {
        return NextResponse.json({ error: "请填写有效的课检日期。" }, { status: 400 });
      }
      const sceneRaw = String(sessionSource.scene ?? "inspection").trim();
      if (!(VALID_SCENES as readonly string[]).includes(sceneRaw)) {
        return NextResponse.json({ error: "课检场景须为 inspection 或 parent_meeting。" }, { status: 400 });
      }
      const statusRaw = String(sessionSource.status ?? "已导入").trim();
      if (!(VALID_STATUSES as readonly string[]).includes(statusRaw)) {
        return NextResponse.json({ error: "场次状态不合法。" }, { status: 400 });
      }
    }

    if (sessionTemplateVersionIdInput) {
      const found = await prisma.rubricTemplateVersion.findUnique({
        where: { id: sessionTemplateVersionIdInput },
        include: { family: true },
      });
      if (!found) return NextResponse.json({ error: "指定的评分模板版本不存在。" }, { status: 404 });
      if (!found.isPublished) {
        return NextResponse.json({ error: "只能使用已发布的评分模板版本。" }, { status: 400 });
      }
      const familyError = validateInspectionTemplateFamily(found.family);
      if (familyError) return NextResponse.json({ error: familyError }, { status: 400 });
      templateRow = found;
    }

    let recordData:
      | {
          teacherId: string;
          teacherProject: string;
          project: string;
          judgeName: string;
          judgeId: string | null;
          stageLabel: string;
          rowStatus: string;
          hasServiceSection: boolean;
          classroomScore: number | null;
          classroomMax: number | null;
          serviceScore: number | null;
          serviceMax: number | null;
          totalScore: number | null;
          effectiveMaxScore: number | null;
          scorePct: number | null;
          itemScoresJson: string;
          classroomStrengths: string;
          classroomImprovements: string;
          serviceStrengths: string;
          serviceImprovements: string;
          conclusion: string;
          isPotentialModel: boolean;
          mentorSummaryFeedback: string;
        }
      | null = null;

    if (hasRecordPayload) {
      const teacherId = String(recordInput.teacherId ?? "").trim();
      if (!teacherId) {
        return NextResponse.json({ error: "请选择参与课检的新师。" }, { status: 400 });
      }
      const teacher = await prisma.teacherProfile.findUnique({
        where: { id: teacherId },
        select: { id: true, name: true, project: true, mentorId: true, mentorName: true },
      });
      if (!teacher) {
        return NextResponse.json({ error: "新师档案不存在。" }, { status: 404 });
      }
      if (!canAccessTeacher(user, teacher) && !userHasRole(user, "sys_admin")) {
        return NextResponse.json({ error: "无权为该新师记录课检评分。" }, { status: 403 });
      }
      if (
        scopedProjects !== null &&
        !scopedProjects.includes(String(teacher.project ?? "").trim())
      ) {
        return NextResponse.json({ error: "无权为该新师记录课检评分。" }, { status: 403 });
      }

      const rowStatusRaw = String(recordInput.rowStatus ?? "scored").trim();
      if (!(VALID_ROW_STATUSES as readonly string[]).includes(rowStatusRaw)) {
        return NextResponse.json({ error: "评委记录状态不合法。" }, { status: 400 });
      }

      let classroomScore: number | null = null;
      let classroomMax: number | null = null;
      let serviceScore: number | null = null;
      let serviceMax: number | null = null;
      let totalScore: number | null = null;
      let effectiveMaxScore: number | null = null;
      let scorePct: number | null = null;
      let itemScoresJson = "{}";
      let hasServiceSection = Boolean(recordInput.hasServiceSection);

      if (rowStatusRaw === "scored" || rowStatusRaw === "partial_scored") {
        const requestedRecordTemplateId =
          String(recordInput.templateVersionId ?? "").trim() ||
          String(body.templateVersionId ?? "").trim() ||
          sessionTemplateVersionIdInput;
        const recordTemplateId = existingSession?.templateVersionId
          ? existingSession.templateVersionId
          : requestedRecordTemplateId;
        if (!recordTemplateId) {
          return NextResponse.json({ error: "请先选择评分模板版本。" }, { status: 400 });
        }
        if (!templateRow || templateRow.id !== recordTemplateId) {
          const found = await prisma.rubricTemplateVersion.findUnique({
            where: { id: recordTemplateId },
            include: { family: true },
          });
          if (!found) return NextResponse.json({ error: "指定的评分模板版本不存在。" }, { status: 404 });
          if (!found.isPublished) {
            return NextResponse.json({ error: "只能使用已发布的评分模板版本。" }, { status: 400 });
          }
          templateRow = found;
        }
        const familyError = validateInspectionTemplateFamily(
          templateRow.family,
          teacher.project
        );
        if (familyError) return NextResponse.json({ error: familyError }, { status: 400 });
        const hydrated = hydrateTemplateVersionFromRow(templateRow);
        if (!hydrated) {
          return NextResponse.json({ error: "评分模板内容不完整，无法评分。" }, { status: 400 });
        }
        const enabled = parseEnabledSectionKeys(recordInput.enabledSectionKeys);
        if (!enabled.ok) return NextResponse.json({ error: enabled.error }, { status: 400 });
        const scored = scoreTemplateItems(hydrated, recordInput.itemScores, enabled.value);
        if (!scored.ok) return NextResponse.json({ error: scored.error }, { status: 400 });

        const summaries = scored.computed.sectionSummaries;
        const serviceSummary = summaries.service ?? null;
        if (serviceSummary) {
          serviceScore = serviceSummary.score;
          serviceMax = serviceSummary.max;
          hasServiceSection = true;
        }
        const classroomSummaries = Object.values(summaries).filter(
          (summary) => summary.key !== "service" && !summary.isBonus
        );
        if (summaries.classroom) {
          classroomScore = summaries.classroom.score;
          classroomMax = summaries.classroom.max;
        } else if (classroomSummaries.length > 0) {
          classroomScore = Math.round(
            classroomSummaries.reduce((sum, summary) => sum + summary.score, 0) * 10
          ) / 10;
          classroomMax = Math.round(
            classroomSummaries.reduce((sum, summary) => sum + summary.max, 0) * 10
          ) / 10;
        } else {
          classroomScore = scored.computed.totalScore;
          classroomMax = scored.computed.effectiveMaxScore;
        }

        totalScore = scored.computed.totalScore;
        effectiveMaxScore = scored.computed.effectiveMaxScore;
        scorePct = scored.computed.scorePct;
        itemScoresJson = scored.itemScoresJson;
      } else if (rowStatusRaw === "absent") {
        hasServiceSection = Boolean(recordInput.hasServiceSection);
      }

      const defaultConclusion =
        rowStatusRaw === "absent" ? "请假" : "";
      recordData = {
        teacherId,
        teacherProject: teacher.project,
        project: teacher.project,
        judgeName: String(recordInput.judgeName ?? "").trim(),
        judgeId:
          recordInput.judgeId === undefined || recordInput.judgeId === null
            ? null
            : String(recordInput.judgeId).trim() || null,
        stageLabel: String(recordInput.stageLabel ?? "").trim(),
        rowStatus: rowStatusRaw,
        hasServiceSection,
        classroomScore,
        classroomMax,
        serviceScore,
        serviceMax,
        totalScore,
        effectiveMaxScore,
        scorePct,
        itemScoresJson,
        classroomStrengths: String(recordInput.classroomStrengths ?? "").trim(),
        classroomImprovements: String(recordInput.classroomImprovements ?? "").trim(),
        serviceStrengths: String(recordInput.serviceStrengths ?? "").trim(),
        serviceImprovements: String(recordInput.serviceImprovements ?? "").trim(),
        conclusion:
          recordInput.conclusion === undefined
            ? defaultConclusion
            : String(recordInput.conclusion ?? "").trim(),
        isPotentialModel: Boolean(recordInput.isPotentialModel),
        mentorSummaryFeedback: sanitizeFeedbackForMentor(
          String(recordInput.mentorSummaryFeedback ?? "")
        ),
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      let session = existingSession;
      if (!session) {
        const sessionSource = isRecord(body.session) ? body.session : body;
        session = await tx.qualityInspectionSession.create({
          data: {
            title: String(sessionSource.title ?? "").trim(),
            inspectionDate: String(sessionSource.inspectionDate ?? "").trim(),
            campus: String(sessionSource.campus ?? "").trim(),
            venue: String(sessionSource.venue ?? "").trim(),
            scene: String(sessionSource.scene ?? "inspection").trim(),
            templateVersionId: sessionTemplateVersionIdInput || null,
            organizerName: String(sessionSource.organizerName ?? "").trim(),
            importedBy: user.name,
            status: String(sessionSource.status ?? "已导入").trim(),
            sourceFileHash: String(sessionSource.sourceFileHash ?? "").trim(),
          },
        });
      }
      if (!recordData) {
        return { session, record: null };
      }
      const record = await tx.qualityInspectionRecord.create({
        data: {
          sessionId: session.id,
          teacherId: recordData.teacherId,
          judgeName: recordData.judgeName,
          judgeId: recordData.judgeId,
          project: recordData.project,
          stageLabel: recordData.stageLabel,
          rowStatus: recordData.rowStatus,
          hasServiceSection: recordData.hasServiceSection,
          classroomScore: recordData.classroomScore,
          classroomMax: recordData.classroomMax,
          serviceScore: recordData.serviceScore,
          serviceMax: recordData.serviceMax,
          totalScore: recordData.totalScore,
          effectiveMaxScore: recordData.effectiveMaxScore,
          scorePct: recordData.scorePct,
          itemScoresJson: recordData.itemScoresJson,
          classroomStrengths: recordData.classroomStrengths,
          classroomImprovements: recordData.classroomImprovements,
          serviceStrengths: recordData.serviceStrengths,
          serviceImprovements: recordData.serviceImprovements,
          conclusion: recordData.conclusion,
          isPotentialModel: recordData.isPotentialModel,
          mentorSummaryFeedback: recordData.mentorSummaryFeedback,
        },
      });
      return { session, record };
    });

    return NextResponse.json(
      { session: created.session, record: created.record },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/quality-inspections error:", err);
    return NextResponse.json({ error: "保存课检场次或记录失败" }, { status: 500 });
  }
}
