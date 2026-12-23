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
import {
  aggregateInspectionTeacherFeedback,
  sanitizeFeedbackForMentor,
  type InspectionFeedbackRecord,
} from "@/lib/inspection-feedback";

type Context = { params: Promise<{ id: string }> };

const VALID_STATUSES = ["草稿", "已导入", "已汇总推送"] as const;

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function GET(_req: NextRequest, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (userHasRole(user, "new_teacher")) {
      return NextResponse.json({ error: "无权查看课检明细" }, { status: 403 });
    }
    if (!userHasPermission(user, "view_quality_inspection_detail")) {
      return NextResponse.json({ error: "无权查看课检原始明细" }, { status: 403 });
    }

    const { id } = await context.params;
    const session = await prisma.qualityInspectionSession.findUnique({
      where: { id },
      include: {
        templateVersion: { include: { family: true } },
        records: {
          include: {
            teacher: {
              select: { id: true, name: true, project: true, mentorId: true, mentorName: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!session) {
      return NextResponse.json({ error: "课检场次不存在" }, { status: 404 });
    }

    const scopedProjects = operatorProjectScope(user);
    let records = session.records;
    if (scopedProjects !== null) {
      records = session.records.filter((record) => {
        const recordProject = String(record.project ?? "").trim();
        const teacherProject = String(record.teacher?.project ?? "").trim();
        return (
          (recordProject === "" || scopedProjects.includes(recordProject)) &&
          (teacherProject === "" || scopedProjects.includes(teacherProject))
        );
      });
      if (session.records.length > 0 && records.length === 0) {
        return NextResponse.json({ error: "无权查看非管辖项目的课检明细" }, { status: 403 });
      }
    }

    const teacherFeedback = aggregateInspectionTeacherFeedback(
      records as unknown as InspectionFeedbackRecord[]
    );

    return NextResponse.json({
      session: { ...session, records },
      records,
      teacherFeedback,
    });
  } catch (err) {
    console.error("GET /api/quality-inspections/[id] error:", err);
    return NextResponse.json({ error: "获取课检场次详情失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (userHasRole(user, "new_teacher") || !userHasPermission(user, "import_quality_inspection")) {
      return NextResponse.json({ error: "无权修改课检记录" }, { status: 403 });
    }

    const { id } = await context.params;
    const scopedProjects = operatorProjectScope(user);
    const session = await prisma.qualityInspectionSession.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        records: {
          select: {
            project: true,
            teacher: { select: { project: true } },
          },
        },
      },
    });
    if (!session) {
      return NextResponse.json({ error: "课检场次不存在" }, { status: 404 });
    }
    // 即使只改场次状态，也必须校验整场记录的新师归属，禁止跨项目操作。
    if (recordsOutsideProjectScope(session.records, scopedProjects)) {
      return NextResponse.json({ error: "无权修改非管辖项目的课检场次" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!isRecord(body)) return NextResponse.json({ error: "提交内容无效" }, { status: 400 });

    const recordId = String(body.recordId ?? "").trim();
    const hasRecordFields =
      body.conclusion !== undefined ||
      body.isPotentialModel !== undefined ||
      body.mentorSummaryFeedback !== undefined;
    const hasStatus = body.status !== undefined;

    if (!recordId && hasRecordFields) {
      return NextResponse.json({ error: "请指定要更新的评委记录。" }, { status: 400 });
    }
    if (!recordId && !hasStatus) {
      return NextResponse.json({ error: "请提供要更新的内容。" }, { status: 400 });
    }

    let updatedRecord = null;
    if (recordId) {
      const record = await prisma.qualityInspectionRecord.findFirst({
        where: { id: recordId, sessionId: id },
        include: {
          teacher: {
            select: { id: true, name: true, project: true, mentorId: true, mentorName: true },
          },
        },
      });
      if (!record) {
        return NextResponse.json({ error: "评委记录不存在" }, { status: 404 });
      }
      if (!canAccessTeacher(user, record.teacher)) {
        return NextResponse.json({ error: "无权修改非管辖项目的课检记录" }, { status: 403 });
      }

      const data: Record<string, unknown> = {};
      if (body.conclusion !== undefined) {
        if (body.conclusion !== null && typeof body.conclusion !== "string") {
          return NextResponse.json({ error: "结论须为文本。" }, { status: 400 });
        }
        data.conclusion = String(body.conclusion ?? "").trim();
      }
      if (body.isPotentialModel !== undefined) {
        if (typeof body.isPotentialModel !== "boolean") {
          return NextResponse.json({ error: "潜力标杆标记格式不正确。" }, { status: 400 });
        }
        data.isPotentialModel = body.isPotentialModel;
      }
      if (body.mentorSummaryFeedback !== undefined) {
        if (body.mentorSummaryFeedback !== null && typeof body.mentorSummaryFeedback !== "string") {
          return NextResponse.json({ error: "导师反馈摘要须为文本。" }, { status: 400 });
        }
        data.mentorSummaryFeedback = sanitizeFeedbackForMentor(
          String(body.mentorSummaryFeedback ?? "")
        );
      }
      if (Object.keys(data).length === 0) {
        return NextResponse.json({ error: "没有可更新的记录字段。" }, { status: 400 });
      }
      updatedRecord = await prisma.qualityInspectionRecord.update({
        where: { id: record.id },
        data,
      });
    }

    let updatedSession = null;
    if (hasStatus) {
      const status = String(body.status ?? "").trim();
      if (!(VALID_STATUSES as readonly string[]).includes(status)) {
        return NextResponse.json({ error: "场次状态不合法。" }, { status: 400 });
      }
      updatedSession = await prisma.qualityInspectionSession.update({
        where: { id },
        data: { status },
      });
    }

    return NextResponse.json({ record: updatedRecord, session: updatedSession });
  } catch (err) {
    console.error("PATCH /api/quality-inspections/[id] error:", err);
    return NextResponse.json({ error: "更新课检记录失败" }, { status: 500 });
  }
}
