import { permitsProject } from "@/lib/role-projects";
import { normalizeRoles } from "@/lib/domain";
import { formalTarget, FormalConflict } from "@/lib/formal-mentorship";
import { mentorshipDay } from "@/lib/mentorship-day";
import { createHash } from "node:crypto";
import { growthAccess } from "@/lib/growth";
import { courses, parseObservation } from "@/lib/practice";
import { businessDate, isCalendarDate } from "@/lib/retention";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  canAccessTeacher,
  canMentorTeacher,
  getSessionUser,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { ROLES } from "@/lib/domain";
import { notifyBusinessEvent, sendWebhookNotification } from "@/lib/notifications";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const rawBody = await req.text();
    const body = JSON.parse(rawBody);
    const requestedSelfCheckin = body.logType === "新师自打卡";
    const isOnlyNewTeacher =
      userHasRole(user, "new_teacher") && !userHasPermission(user, "record_mentorship");

    if (isOnlyNewTeacher || requestedSelfCheckin) {
      if (body.observation != null) return NextResponse.json({ error: "打卡不能填写带教观察" }, { status: 403 });
      if (!userHasRole(user, "new_teacher") || !user.teacherProfileId) {
        return NextResponse.json({ error: "无权代提交新师自打卡" }, { status: 403 });
      }
      if (body.teacherId != null && body.teacherId !== user.teacherProfileId)
        return NextResponse.json({ error: "只能为本人打卡。" }, { status: 403 });
      const questionNote = String(body.improvements || "").trim();
      const logDate = mentorshipDay(body.logDate);
      if (!logDate || logDate > businessDate()) {
        return NextResponse.json({ error: "请核对打卡日期，不能晚于今天。" }, { status: 400 });
      }
      const teacherId = user.teacherProfileId;
      const key = req.headers.get("X-Checkin-Attempt");
      if (key !== null && !/^[0-9a-f]{32}$/.test(key)) {
        return NextResponse.json({ error: "请刷新后重新打卡。" }, { status: 400 });
      }
      // Reuse the log's primary key. Only a retry of this teacher's same
      // submission is replayed; an intentional second check-in gets a new key.
      const id = key ? "checkin_" + createHash("sha256")
        .update(JSON.stringify([user.id, teacherId, key])).digest("hex") : undefined;
      const entry = {
        teacherId, logType: "新师自打卡", courseLevel: body.courseLevel || "常规课", score: null,
        strengths: body.strengths || "已完成今日出勤与磨课打卡", improvements: questionNote,
        scenarioSimulated: false, isAlert: false, alertStatus: "",
        authorName: user.name, authorId: user.id, authorRole: "新教师", logDate,
      };
      const create = () => prisma.$transaction(async tx => {
        const { mentor } = await formalTarget(tx, teacherId, logDate, { id: user.id, self: true });
        if (questionNote && !mentor) throw new FormalConflict("导师还在安排中，暂不能发送附言。可先去掉附言打卡，或到成长小树洞反馈安排问题。");
        const saved = await tx.mentorshipLog.create({ data: { ...entry, ...(id ? { id } : {}) } });
        // 和本次带教分配在同一事务写入；提醒不携带私密附言，阅读时按当前归属校验。
        if (questionNote && mentor) await tx.notification.create({ data: {
          eventType: "checkin_question", title: "新师每日打卡有新附言", targetUserId: mentor,
          body: "请在带教工作台查看当前带教新师的附言。", linkUrl: "/mentor", severity: "info",
        } });
        return saved;
      });
      let log: Awaited<ReturnType<typeof create>>;
      try {
        log = await create();
      } catch (err) {
        if (!id || !(err instanceof Error) || !("code" in err) || err.code !== "P2002") throw err;
        const prior = await prisma.mentorshipLog.findFirst({
          where: { id, teacherId, authorId: user.id, logType: "新师自打卡" },
        });
        if (!prior || prior.improvements !== questionNote || prior.courseLevel !== entry.courseLevel ||
            prior.strengths !== entry.strengths || (body.logDate && prior.logDate !== logDate)) {
          return NextResponse.json({ error: "这次打卡内容已变化，请先核对打卡记录。" }, { status: 409 });
        }
        return NextResponse.json({ log: prior });
      }
      if (questionNote) await sendWebhookNotification({
        eventType: "checkin_question", title: "新师每日打卡有新附言", linkPath: "/mentor",
        lines: ["请带教导师登录工作台查看并跟进新师附言。"],
      });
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

    const observation = parseObservation(body.observation);
    const logDate = mentorshipDay(body.logDate);
    if (!logDate || logDate > businessDate()) {
      return NextResponse.json({ error: "请核对带教日期，不能晚于今天。" }, { status: 400 });
    }
    if (body.observation != null) {
      if (!growthAccess(user, teacher).write) return NextResponse.json({ error: "仅当前导师可以填写能力观察" }, { status: 403 });
      if (!observation || !courses.includes(body.courseLevel) || !["磨课记录", "带教观察", "线上督课", "线下督课"].includes(body.logType))
        return NextResponse.json({ error: "请完整填写观察场景、能力、表现、事实和有效日期" }, { status: 400 });
    }
    const assistType = String(body.assistType || "").trim();
    const prevIssueImproved = String(body.prevIssueImproved || "");
    const numericScore =
      body.score !== undefined && body.score !== "" && body.score !== null
        ? Number(body.score)
        : null;
    if (
      numericScore !== null &&
      (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100)
    ) {
      return NextResponse.json({ error: "评分须为 0-100 之间的数字" }, { status: 400 });
    }

    // Stable only for this authenticated author, teacher and exact quick-save attempt.
    const attempt = req.headers.get("X-Mentorship-Attempt");
    let attemptId: string | undefined;
    if (attempt !== null) {
      const digest = createHash("sha256").update(rawBody).digest("hex");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[0-9a-f]{64}$/.test(attempt)
          || !attempt.endsWith("." + digest)) {
        return NextResponse.json({ error: "保存请求和草稿不一致，请核对后再试。" }, { status: 400 });
      }
      attemptId = "quick_" + createHash("sha256").update(JSON.stringify([user.id, teacherId, attempt])).digest("hex");
    }
    const replay = async () => attemptId && prisma.mentorshipLog.findFirst({
      where: { id: attemptId, authorId: user.id, teacherId },
    });
    const alreadySaved = await replay();
    if (alreadySaved) return NextResponse.json({ log: alreadySaved });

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

    const createLog = () => prisma.$transaction(async tx => {
      const current = await formalTarget(tx, teacherId, logDate, { id: user.id, self: false });
      if (current.teacher.project !== teacher.project || current.teacher.classRole !== teacher.classRole ||
          current.teacher.mentorId !== teacher.mentorId) throw new FormalConflict("带教分工有变化，请刷新后核对。");
      return tx.mentorshipLog.create({
      data: {
        ...(attemptId ? { id: attemptId } : {}),
        teacherId,
        observation: observation ? { create: { ...observation, project: teacher.project, classRole: teacher.classRole } } : undefined,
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
        authorId: user.id,
        authorRole: "导师",
        logDate,
      },
      });
    });
    let log: Awaited<ReturnType<typeof createLog>>;
    try {
      log = await createLog();
    } catch (err) {
      if (attemptId && err instanceof Error && "code" in err && err.code === "P2002") {
        const saved = await replay();
        if (saved) return NextResponse.json({ log: saved });
      }
      throw err;
    }

    if (isAlert) {
      const linkUrl = `/teachers/${teacherId}?tab=mentor`;
      const reasonTags = [
        assistType ? `请求协助：${assistType}` : "",
        autoAlertReason ? `系统自动亮灯：${autoAlertReason}` : "",
      ].filter(Boolean);
      const targets = [
        { role: "project_supervisor", project: teacher.project },
        { role: "mentor_supervisor" },
        { role: "teaching_center_mgr" },
        { role: "director" },
        ...(assistType === "需主管/HR协助沟通稳留" ? [{ role: "hr_lead" }] : []),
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
    if (err instanceof FormalConflict) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("POST /api/mentorship error:", err);
    return NextResponse.json({ error: "保存记录失败" }, { status: 500 });
  }
}

/**
 * PATCH /api/mentorship
 * - action="resolve_alert": 主管/导师主管填写干预方案并解除动态上课预警
 * - action="reply_checkin": 带教导师回复新师自打卡提问
 * - action="edit_log": 作者本人 24 小时内修订，或解锁权限角色留痕超时修订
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
      include: { teacher: true, observation: true },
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
      const note = String(body.alertActionNote || "").trim();
      const updated = await prisma.mentorshipLog.update({
        where: { id },
        data: {
          alertStatus: "已解除",
          alertActionNote: note,
          alertResolvedBy: user.name,
          alertResolvedAt: businessDate(),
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
      if (existing.logType !== "新师自打卡" || !existing.improvements?.trim())
        return NextResponse.json({ error: "请选择带有附言的新师打卡。" }, { status: 400 });
      const reply = String(body.mentorReply || "").trim();
      if (!reply) {
        return NextResponse.json({ error: "请输入回复内容" }, { status: 400 });
      }
      const updated = await prisma.$transaction(async tx => {
        await formalTarget(tx, existing.teacherId, existing.logDate, { id: user.id, self: false });
        const saved = await tx.mentorshipLog.update({
          where: { id }, data: { mentorReply: reply, mentorReplyAt: businessDate() },
        });
        const linkedUser = await tx.user.findFirst({
          where: { teacherProfileId: existing.teacherId, isActive: true },
          select: { id: true, role: true, rolesJson: true },
        });
        if (linkedUser && normalizeRoles(linkedUser.rolesJson, linkedUser.role).includes("new_teacher")) {
          await tx.notification.create({ data: {
            eventType: "checkin_reply", title: `带教导师 ${user.name} 回复了你的每日打卡`,
            body: "点此查看这次打卡的回复。", linkUrl: `/my-growth?reply=${encodeURIComponent(id)}`,
            severity: "info", targetUserId: linkedUser.id,
          } });
        }
        return saved;
      });
      return NextResponse.json({ log: updated });
    }

    if (action === "edit_log") {
      if (!canAccessTeacher(user, existing.teacher)) {
        return NextResponse.json(
          { error: "无权操作非管辖项目的新师带教记录" },
          { status: 403 }
        );
      }
      const privilegedOverride = permitsProject(user, "unlock_locked_records", existing.teacher.project);
      if (user.roleProjects && !privilegedOverride &&
          !(existing.logType === "新师自打卡" && user.roles.includes("new_teacher") && user.teacherProfileId === existing.teacherId) &&
          !canMentorTeacher(user, existing.teacher)) {
        return NextResponse.json({ error: "当前项目的带教分工已变化，请刷新后核对。" }, { status: 403 });
      }
      const isAuthor = existing.authorId
        ? existing.authorId === user.id
        : existing.authorName === user.name;
      const within24h = Date.now() - existing.createdAt.getTime() <= 24 * 3600 * 1000;
      if (!privilegedOverride && !(isAuthor && within24h)) {
        return NextResponse.json(
          { error: "仅支持本人于提交后 24 小时内修改，超过时限请联系总监或教管经理处理" },
          { status: 403 }
        );
      }

      const logType = body.logType !== undefined ? String(body.logType) : existing.logType;
      const validLogTypes = ["磨课记录", "带教观察", "线上督课", "线下督课", "AI督课预警", "新师自打卡"];
      if (!validLogTypes.includes(logType)) {
        return NextResponse.json({ error: "带教记录类型不合法" }, { status: 400 });
      }
      const courseLevel =
        body.courseLevel !== undefined ? String(body.courseLevel) : existing.courseLevel;
      const numericScore =
        body.score !== undefined
          ? body.score === "" || body.score === null
            ? null
            : Number(body.score)
          : existing.score;
      if (
        numericScore !== null &&
        (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100)
      ) {
        return NextResponse.json({ error: "评分须为 0-100 之间的数字" }, { status: 400 });
      }
      const strengths =
        body.strengths !== undefined ? String(body.strengths) : existing.strengths;
      const improvements =
        body.improvements !== undefined ? String(body.improvements) : existing.improvements;
      const scenarioSimulated =
        body.scenarioSimulated !== undefined
          ? Boolean(body.scenarioSimulated)
          : existing.scenarioSimulated;
      const prevIssueImproved =
        body.prevIssueImproved !== undefined
          ? String(body.prevIssueImproved)
          : existing.prevIssueImproved;
      const assistType =
        body.assistType !== undefined
          ? String(body.assistType || "").trim()
          : existing.assistType;
      const logDate = body.logDate !== undefined ? String(body.logDate) : existing.logDate;

      // 新师自打卡 / 无导师写权限者不得篡改评分、类型、日期等敏感字段，防止越权提分
      const hasMentorWrite =
        userHasPermission(user, "record_mentorship") || privilegedOverride;
      const changedRestricted =
        logType !== existing.logType ||
        (numericScore ?? null) !== (existing.score ?? null) ||
        prevIssueImproved !== existing.prevIssueImproved ||
        assistType !== existing.assistType ||
        logDate !== existing.logDate;
      if ((existing.logType === "新师自打卡" || !hasMentorWrite) && changedRestricted) {
        return NextResponse.json(
          {
            error:
              existing.logType === "新师自打卡"
                ? "新师自打卡仅允许在 24 小时内修改改进内容"
                : "无权修改带教记录的评分、类型、日期等敏感字段",
          },
          { status: 403 }
        );
      }

      const observation = parseObservation(body.observation);
      if (body.observation !== undefined) {
        if (!growthAccess(user, existing.teacher).write || existing.logType === "新师自打卡")
          return NextResponse.json({ error: "仅当前导师可以修改能力观察" }, { status: 403 });
        if (body.observation !== null && !observation)
          return NextResponse.json({ error: "请完整填写能力观察" }, { status: 400 });
      }
      if ((observation || existing.observation) && (!courses.includes(courseLevel) || logType === "新师自打卡" ||
        !isCalendarDate(logDate) || logDate > businessDate()))
        return NextResponse.json({ error: "请核对观察课型与记录日期" }, { status: 400 });

      // 重新按最新提交内容计算自动亮灯原因（对比该新师上一条非打卡带教记录）
      const prevMentorLog = await prisma.mentorshipLog.findFirst({
        where: {
          teacherId: existing.teacherId,
          id: { not: id },
          logType: { not: "新师自打卡" },
        },
        orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
      });
      const autoReasons: string[] = [];
      if (
        prevIssueImproved === "仍需跟进" &&
        prevMentorLog?.prevIssueImproved === "仍需跟进"
      ) {
        autoReasons.push("连续2次待改进问题仍需跟进");
      }
      if (numericScore !== null && numericScore < 75) {
        autoReasons.push("督课/磨课评分低于75分");
      }
      if (
        numericScore !== null &&
        prevMentorLog?.score != null &&
        prevMentorLog.score - numericScore >= 10
      ) {
        autoReasons.push("较上次评分骤降≥10分");
      }
      const autoAlertReason = autoReasons.join("；");
      const isAlert = Boolean(assistType) || autoReasons.length > 0;
      const nextAlertStatus = isAlert
        ? existing.alertStatus === "已解除"
          ? "已解除"
          : existing.alertStatus || "待处理"
        : "";

      if (logType === "新师自打卡" && existing.logType !== logType) {
        return NextResponse.json({ error: "带教记录不能改成新师本人的打卡。" }, { status: 400 });
      }
      const updated = await prisma.$transaction(async (tx) => {
        if (!privilegedOverride) {
          const self = existing.logType === "新师自打卡";
          const current = await formalTarget(tx, existing.teacherId, logDate, { id: user.id, self });
          if (self && improvements.trim() && !current.mentor) throw new FormalConflict("导师还在安排中，暂不能发送附言。");
        }
        const upd = await tx.mentorshipLog.update({
          where: { id },
          data: {
            logType,
            courseLevel,
            score: numericScore,
            strengths,
            improvements,
            scenarioSimulated,
            prevIssueImproved,
            assistType,
            autoAlertReason,
            isAlert,
            observation: observation ? { upsert: {
              create: { ...observation, project: existing.teacher.project, classRole: existing.teacher.classRole },
              update: observation,
            } } : body.observation === null && existing.observation ? { delete: true } : undefined,
            alertStatus: nextAlertStatus,
            logDate,
          },
        });
        // 特权解锁 / 超时修订必须留痕审计
        if (!(isAuthor && within24h)) {
          await tx.configAuditLog.create({
            data: {
              operatorName: user.name,
              operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
              summary: `管理者留痕修订带教记录：新师「${existing.teacher?.name || existing.teacherId}」${logType}（${logDate}，原提交人：${existing.authorName}）`,
            },
          });
        }
        return upd;
      });

      // 由未亮灯转为亮灯时补发业务预警
      if (!existing.isAlert && isAlert) {
        await notifyBusinessEvent({
          eventType: "teaching_alert",
          title: `带教记录更新触发亮灯：${existing.teacher?.name || existing.teacherId}`,
          body: `导师 ${user.name} 修订记录后触发：${autoAlertReason || "请求协助"}`,
          linkUrl: `/teachers/${existing.teacherId}?tab=mentor`,
          severity: assistType ? "urgent" : "warning",
          targets: [
            { role: "project_supervisor", project: existing.teacher?.project || "" },
            { role: "mentor_supervisor" },
            { role: "teaching_center_mgr" },
          ],
        });
      }

      return NextResponse.json({ log: updated });
    }

    return NextResponse.json({ error: "不支持的操作类型" }, { status: 400 });
  } catch (err) {
    if (err instanceof FormalConflict) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("PATCH /api/mentorship error:", err);
    return NextResponse.json({ error: "更新带教记录失败" }, { status: 500 });
  }
}

/**
 * DELETE /api/mentorship?id=...
 * 作者本人 24 小时内可删除；unlock_locked_records 权限角色可留痕删除。
 */
export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const id = String(req.nextUrl.searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "缺少记录 ID" }, { status: 400 });
    }

    const existing = await prisma.mentorshipLog.findUnique({
      where: { id },
      include: { teacher: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "带教记录不存在" }, { status: 404 });
    }

    if (!canAccessTeacher(user, existing.teacher)) {
      return NextResponse.json(
        { error: "无权操作非管辖项目的新师带教记录" },
        { status: 403 }
      );
    }
    const privilegedOverride = permitsProject(user, "unlock_locked_records", existing.teacher.project);
    if (user.roleProjects && !privilegedOverride &&
        !(existing.logType === "新师自打卡" && user.roles.includes("new_teacher") && user.teacherProfileId === existing.teacherId) &&
        !canMentorTeacher(user, existing.teacher)) {
      return NextResponse.json({ error: "当前项目的带教分工已变化，请刷新后核对。" }, { status: 403 });
    }
    const isAuthor = existing.authorId
      ? existing.authorId === user.id
      : existing.authorName === user.name;
    const within24h = Date.now() - existing.createdAt.getTime() <= 24 * 3600 * 1000;
    if (!privilegedOverride && !(isAuthor && within24h)) {
      return NextResponse.json(
        { error: "仅支持本人于提交后 24 小时内删除，超过时限请联系总监或教管经理处理" },
        { status: 403 }
      );
    }

    const deleted = await prisma.$transaction(async (tx) => {
      const del = await tx.mentorshipLog.deleteMany({ where: { id } });
      if (del.count === 0) return false;
      // 特权解锁删除必须留痕审计；本人 24 小时内删除也统一留痕备查
      await tx.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary: `删除带教记录：新师「${existing.teacher?.name || existing.teacherId}」${existing.logType}（${existing.logDate}，原提交人：${existing.authorName}${isAuthor && within24h ? "，本人24小时内删除" : "，管理者留痕删除"}）`,
        },
      });
      return true;
    });
    if (!deleted) {
      return NextResponse.json({ error: "带教记录不存在" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/mentorship error:", err);
    return NextResponse.json({ error: "删除带教记录失败" }, { status: 500 });
  }
}
