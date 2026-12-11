import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  canAccessTeacher,
  canMentorTeacher,
  getSessionUser,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { notifyBusinessEvent } from "@/lib/notifications";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const requestedSelfCheckin = body.logType === "新师自打卡";
    const isOnlyNewTeacher =
      userHasRole(user, "new_teacher") && !userHasPermission(user, "record_mentorship");

    if (isOnlyNewTeacher || requestedSelfCheckin) {
      if (!userHasRole(user, "new_teacher") || !user.teacherProfileId) {
        return NextResponse.json({ error: "无权代提交新师自打卡" }, { status: 403 });
      }
      const questionNote = String(body.improvements || "").trim();
      const log = await prisma.mentorshipLog.create({
        data: {
          teacherId: user.teacherProfileId,
          logType: "新师自打卡",
          courseLevel: body.courseLevel || "常规课",
          score: null,
          strengths: body.strengths || "已完成今日出勤与磨课打卡",
          improvements: questionNote,
          scenarioSimulated: false,
          isAlert: false,
          alertStatus: "",
          authorName: user.name,
          authorRole: "新教师",
          logDate: body.logDate || new Date().toISOString().slice(0, 10),
        },
      });
      if (questionNote) {
        const selfProfile = await prisma.teacherProfile.findUnique({
          where: { id: user.teacherProfileId },
          select: { mentorId: true, project: true },
        });
        const mentorUser = selfProfile?.mentorId
          ? await prisma.user.findFirst({
              where: { mentorProfileId: selfProfile.mentorId, isActive: true },
              select: { id: true },
            })
          : null;
        await notifyBusinessEvent({
          eventType: "checkin_question",
          title: `新师 ${user.name} 每日打卡提问`,
          body: questionNote.slice(0, 150),
          linkUrl: "/mentor",
          severity: "info",
          targets: mentorUser ? [{ userId: mentorUser.id }] : [],
          webhookLines: [
            `新师：${user.name}（${selfProfile?.project || "新教师"}）`,
            `打卡附言/提问：${questionNote}`,
            "建议直接在企微/钉钉中与新师跟进沟通",
          ],
        });
      }
      return NextResponse.json({ log }, { status: 201 });
    }

    if (!userHasPermission(user, "record_mentorship")) {
      return NextResponse.json({ error: "无权记录磨课与督课日志" }, { status: 403 });
    }

    const teacherId = String(body.teacherId || "").trim();
    if (!teacherId) {
      return NextResponse.json({ error: "缺少关联新师档案" }, { status: 400 });
    }

    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
    if (!teacher) {
      return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
    }
    if (!canMentorTeacher(user, teacher)) {
      return NextResponse.json({ error: "仅可为本人带教新师填写磨课/督课记录" }, { status: 403 });
    }

    const assistType = String(body.assistType || "").trim();
    const prevIssueImproved = String(body.prevIssueImproved || "");
    const numericScore =
      body.score !== undefined && body.score !== "" && body.score !== null
        ? Number(body.score)
        : null;

    const prevMentorLog = await prisma.mentorshipLog.findFirst({
      where: { teacherId, logType: { not: "新师自打卡" } },
      orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
    });

    const autoReasons: string[] = [];
    if (
      prevIssueImproved === "仍需跟进" &&
      prevMentorLog?.prevIssueImproved === "仍需跟进"
    ) {
      autoReasons.push("连续2次待改进问题仍需跟进");
    }
    if (numericScore !== null && !Number.isNaN(numericScore) && numericScore < 75) {
      autoReasons.push("督课/磨课评分低于75分");
    }
    if (
      numericScore !== null &&
      !Number.isNaN(numericScore) &&
      prevMentorLog?.score != null &&
      prevMentorLog.score - numericScore >= 10
    ) {
      autoReasons.push("较上次评分骤降≥10分");
    }

    const autoAlertReason = autoReasons.join("；");
    const isAlert =
      Boolean(body.isAlert) || Boolean(assistType) || autoReasons.length > 0;

    const log = await prisma.mentorshipLog.create({
      data: {
        teacherId,
        logType: body.logType || "磨课记录",
        courseLevel: body.courseLevel || "体验课",
        score: numericScore,
        strengths: body.strengths || "",
        improvements: body.improvements || "",
        scenarioSimulated: Boolean(body.scenarioSimulated),
        prevIssueImproved,
        assistType,
        autoAlertReason,
        isAlert,
        alertStatus: isAlert ? "待处理" : "",
        authorName: user.name,
        authorRole: "导师",
        logDate: body.logDate || new Date().toISOString().slice(0, 10),
      },
    });

    if (isAlert) {
      const linkUrl = `/teachers/${teacherId}?tab=mentor`;
      const reasonTags = [
        assistType ? `请求协助：${assistType}` : "",
        autoAlertReason ? `系统自动亮灯：${autoAlertReason}` : "",
      ].filter(Boolean);
      const targets = [
        { role: "project_supervisor", project: teacher.project },
        { role: "mentor_supervisor" },
        { role: "executive" },
        ...(assistType === "需主管/HR协助沟通稳留" ? [{ role: "hr" }] : []),
      ];
      await notifyBusinessEvent({
        eventType: "teaching_alert",
        title: `需协助与自动亮灯提醒：${teacher.name}（${teacher.project}）`,
        body: `${reasonTags.join("；") || "触发重点跟进"} · 导师 ${user.name}：${log.improvements || "请查看带教记录"}`,
        linkUrl,
        severity: assistType ? "urgent" : "warning",
        targets,
        webhookLines: [
          `新师：${teacher.name}（${teacher.project}） · 导师：${user.name}`,
          `触发原因：${reasonTags.join("；") || "需重点关注"}`,
          `带教反馈：${log.improvements || "请直接在企微或平台查看跟进"}`,
        ],
      });
    }

    return NextResponse.json({ log }, { status: 201 });
  } catch (err) {
    console.error("POST /api/mentorship error:", err);
    return NextResponse.json({ error: "保存记录失败" }, { status: 500 });
  }
}

/**
 * PATCH /api/mentorship
 * - action="resolve_alert": 主管/导师主管填写干预方案并解除动态上课预警
 * - action="reply_checkin": 带教导师回复新师自打卡提问
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const id = String(body.id || "").trim();
    const action = String(body.action || "");
    if (!id) return NextResponse.json({ error: "缺少记录 ID" }, { status: 400 });

    const existing = await prisma.mentorshipLog.findUnique({
      where: { id },
      include: { teacher: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "带教记录不存在" }, { status: 404 });
    }

    if (action === "resolve_alert") {
      if (
        !userHasPermission(user, "approve_probation") &&
        !userHasPermission(user, "manage_mentors")
      ) {
        return NextResponse.json({ error: "仅项目主管、导师主管或管理者可解除上课预警" }, { status: 403 });
      }
      if (!canAccessTeacher(user, existing.teacher)) {
        return NextResponse.json({ error: "无权处理非管辖项目的预警记录" }, { status: 403 });
      }
      const note = String(body.alertActionNote || "").trim() || "已企微沟通并跟进";
      const updated = await prisma.mentorshipLog.update({
        where: { id },
        data: {
          alertStatus: "已解除",
          alertActionNote: note,
          alertResolvedBy: user.name,
          alertResolvedAt: new Date().toISOString().slice(0, 10),
        },
      });
      return NextResponse.json({ log: updated });
    }

    if (action === "reply_checkin") {
      if (
        !userHasPermission(user, "record_mentorship") ||
        !canMentorTeacher(user, existing.teacher)
      ) {
        return NextResponse.json({ error: "仅本人带教导师或管理者可回复打卡提问" }, { status: 403 });
      }
      const reply = String(body.mentorReply || "").trim();
      if (!reply) {
        return NextResponse.json({ error: "请输入回复内容" }, { status: 400 });
      }
      const updated = await prisma.mentorshipLog.update({
        where: { id },
        data: {
          mentorReply: reply,
          mentorReplyAt: new Date().toISOString().slice(0, 10),
        },
      });
      const linkedUser = await prisma.user.findFirst({
        where: { teacherProfileId: existing.teacherId, isActive: true },
        select: { id: true },
      });
      if (linkedUser) {
        await notifyBusinessEvent({
          eventType: "checkin_reply",
          title: `带教导师 ${user.name} 回复了你的每日打卡`,
          body: reply.slice(0, 120),
          linkUrl: "/my-growth",
          severity: "info",
          targets: [{ userId: linkedUser.id }],
          skipWebhook: true,
        });
      }
      return NextResponse.json({ log: updated });
    }

    return NextResponse.json({ error: "不支持的操作类型" }, { status: 400 });
  } catch (err) {
    console.error("PATCH /api/mentorship error:", err);
    return NextResponse.json({ error: "更新带教记录失败" }, { status: 500 });
  }
}
