import { NextRequest, NextResponse } from "next/server";
import {
  getScopedProjects,
  getSessionUser,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
  type SessionUser,
} from "@/lib/auth";
import { normalizeRoles } from "@/lib/domain";
import { mentorDirectory, mentorRecipient } from "@/lib/formal-mentorship";
import { prisma } from "@/lib/prisma";
import { businessDate } from "@/lib/retention";
import {
  aggregateInspectionTeacherFeedback,
  sanitizeFeedbackForMentor,
  type InspectionFeedbackRecord,
} from "@/lib/inspection-feedback";

type Context = { params: Promise<{ id: string }> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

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

export async function POST(req: NextRequest, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (userHasRole(user, "new_teacher") || !userHasPermission(user, "import_quality_inspection")) {
      return NextResponse.json({ error: "无权推送课检反馈" }, { status: 403 });
    }

    const { id } = await context.params;
    const session = await prisma.qualityInspectionSession.findUnique({
      where: { id },
      include: {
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
    if (recordsOutsideProjectScope(session.records, scopedProjects)) {
      return NextResponse.json({ error: "无权推送非管辖项目的课检反馈" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const payload = isRecord(body) ? body : {};
    const requestedTeacherIds: string[] = Array.isArray(payload.teacherIds)
      ? payload.teacherIds
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
      : typeof payload.teacherId === "string" && payload.teacherId.trim()
        ? [payload.teacherId.trim()]
        : [];

    const groups = new Map<string, typeof session.records>();
    for (const record of session.records) {
      const list = groups.get(record.teacherId);
      if (list) list.push(record);
      else groups.set(record.teacherId, [record]);
    }

    const targetTeacherIds =
      requestedTeacherIds.length > 0
        ? Array.from(new Set(requestedTeacherIds))
        : Array.from(groups.keys());

    // 先校验全部待推送教师的项目归属，避免部分推送后再返回 403。
    const extraTeacherIds = targetTeacherIds.filter((teacherId) => !groups.has(teacherId));
    const extraTeachers = extraTeacherIds.length
      ? await prisma.teacherProfile.findMany({
          where: { id: { in: extraTeacherIds } },
          select: { id: true, name: true, project: true },
        })
      : [];
    const extraTeacherMap = new Map(extraTeachers.map((teacher) => [teacher.id, teacher]));
    if (scopedProjects !== null) {
      for (const teacher of extraTeachers) {
        const project = String(teacher.project ?? "").trim();
        if (project !== "" && !scopedProjects.includes(project)) {
          return NextResponse.json(
            { error: "无权推送非管辖项目教师的课检反馈" },
            { status: 403 }
          );
        }
      }
    }

    const pushedAt = businessDate();
    const results: Array<{
      teacherId: string;
      teacherName: string;
      notified: boolean;
      reason?: string;
    }> = [];

    for (const teacherId of targetTeacherIds) {
      const records = groups.get(teacherId);
      if (!records || records.length === 0) {
        results.push({
          teacherId,
          teacherName: extraTeacherMap.get(teacherId)?.name ?? "",
          notified: false,
          reason: "该教师不在本次课检场次中",
        });
        continue;
      }

      const aggregate = aggregateInspectionTeacherFeedback(
        records as unknown as InspectionFeedbackRecord[]
      )[0];
      const confirmed = sanitizeFeedbackForMentor(aggregate?.confirmedFeedback || "");
      const feedback = confirmed || aggregate?.suggestedSummaryFeedback || "";
      const teacher = records[0].teacher;
      const teacherName = teacher?.name || aggregate?.teacherName || "";

      let mentorUserId: string | null = null;
      let skipReason: string | undefined;
      if (teacher?.mentorId) {
        const directory = await mentorDirectory(prisma, [teacher.mentorId]);
        const candidateId = mentorRecipient(directory, {
          id: teacher.id,
          project: teacher.project,
          mentorId: teacher.mentorId,
        });
        if (candidateId) {
          const candidate = await prisma.user.findUnique({
            where: { id: candidateId },
            select: { id: true, role: true, rolesJson: true, isActive: true },
          });
          const roles = candidate
            ? normalizeRoles(candidate.rolesJson, candidate.role)
            : [];
          if (!candidate || !candidate.isActive) {
            skipReason = "带教导师账号不可用";
          } else if (roles.includes("new_teacher")) {
            // 严禁向 new_teacher 推送课检反馈。
            skipReason = "接收账号包含新师身份，已跳过推送";
          } else {
            mentorUserId = candidate.id;
          }
        } else {
          skipReason = "未找到当前在带导师";
        }
      } else {
        skipReason = "新师尚未分配当前在带导师";
      }

      // 仅当有效导师账号存在且站内通知创建成功时，才写入 feedbackPushedAt。
      if (mentorUserId) {
        await prisma.$transaction(async (tx) => {
          await tx.qualityInspectionRecord.updateMany({
            where: { sessionId: session.id, teacherId },
            data: {
              mentorSummaryFeedback: feedback,
              feedbackPushedAt: pushedAt,
            },
          });
          await tx.notification.create({
            data: {
              eventType: "inspection_feedback",
              title: `课检反馈已送达：${teacherName}`,
              body: `请到带教工作台查看 ${teacherName} 在「${session.title}」中的课检反馈摘要。`,
              linkUrl: "/mentor",
              severity: "info",
              targetUserId: mentorUserId,
              isRead: false,
              readByIdsJson: "[]",
            },
          });
        });
      }

      results.push({
        teacherId,
        teacherName,
        notified: Boolean(mentorUserId),
        ...(skipReason ? { reason: skipReason } : {}),
      });
    }

    const pushedCount = results.filter((item) => item.notified).length;
    const skippedCount = results.length - pushedCount;
    if (pushedCount > 0) {
      await prisma.qualityInspectionSession.update({
        where: { id: session.id },
        data: { status: "已汇总推送" },
      });
    }

    return NextResponse.json({
      pushedCount,
      skippedCount,
      results,
    });
  } catch (err) {
    console.error("POST /api/quality-inspections/[id]/push-feedback error:", err);
    return NextResponse.json({ error: "推送课检反馈失败" }, { status: 500 });
  }
}
