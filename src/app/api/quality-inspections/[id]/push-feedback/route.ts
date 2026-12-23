import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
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

    const pushedAt = businessDate();
    const results: Array<{
      teacherId: string;
      teacherName: string;
      feedback: string;
      notified: boolean;
      mentorUserId: string | null;
      reason?: string;
    }> = [];

    for (const teacherId of targetTeacherIds) {
      const records = groups.get(teacherId);
      if (!records || records.length === 0) {
        results.push({
          teacherId,
          teacherName: "",
          feedback: "",
          notified: false,
          mentorUserId: null,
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

      await prisma.$transaction(async (tx) => {
        await tx.qualityInspectionRecord.updateMany({
          where: { sessionId: session.id, teacherId },
          data: {
            mentorSummaryFeedback: feedback,
            feedbackPushedAt: pushedAt,
          },
        });
        if (mentorUserId) {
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
        }
      });

      results.push({
        teacherId,
        teacherName,
        feedback,
        notified: Boolean(mentorUserId),
        mentorUserId,
        ...(skipReason ? { reason: skipReason } : {}),
      });
    }

    const pushedCount = results.filter((item) => item.notified).length;
    const updatedSession =
      pushedCount > 0
        ? await prisma.qualityInspectionSession.update({
            where: { id: session.id },
            data: { status: "已汇总推送" },
          })
        : session;

    return NextResponse.json({
      session: updatedSession,
      results,
      pushedCount,
    });
  } catch (err) {
    console.error("POST /api/quality-inspections/[id]/push-feedback error:", err);
    return NextResponse.json({ error: "推送课检反馈失败" }, { status: 500 });
  }
}
