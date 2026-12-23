import { permitsProject } from "@/lib/role-projects";
import { normalizeRoles } from "@/lib/domain";
import { isSelfTeacherProfile } from "@/lib/self-teacher-profile";
import { formalTarget, FormalConflict } from "@/lib/formal-mentorship";
import { mentorshipDay } from "@/lib/mentorship-day";
import { parseRubricScoresJson, sumRubricScores, validateRubricScores } from "@/lib/mentorship-rubric";
import { hydrateTemplateVersionFromRow } from "@/lib/rubric-template";
import { isScoreBelowAlertThreshold, scoreTemplateItems } from "@/lib/rubric-scoring";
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

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, round1(value)));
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

const MENTORSHIP_TEMPLATE_SCENES = ["rehearsal", "inspection"] as const;

function validateMentorshipTemplateFamily(
  family: { scene: string; project: string },
  teacherProject: string
): string | null {
  if (!(MENTORSHIP_TEMPLATE_SCENES as readonly string[]).includes(family.scene)) {
    return "磨课与督课只能使用磨课或课检场景的评分模板。";
  }
  const templateProject = String(family.project ?? "").trim();
  const targetProject = String(teacherProject ?? "").trim();
  if (templateProject && templateProject !== targetProject) {
    return "所选评分模板不适用于该新师所在项目。";
  }
  return null;
}

function normalizedScorePct(
  scorePct: number | null | undefined,
  score: number | null | undefined
): number | null {
  if (scorePct !== null && scorePct !== undefined && Number.isFinite(scorePct)) {
    return scorePct;
  }
  if (score !== null && score !== undefined && Number.isFinite(score)) {
    return clampPct(score);
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const rawBody = await req.text();
    const body = JSON.parse(rawBody);
    if ([body.isAlert, body.scenarioSimulated].some(v => v !== undefined && typeof v !== "boolean")) {
      return NextResponse.json({error:"请核对协助和模拟练习选项"}, {status:400});
    }
    const requestedSelfCheckin = body.logType === "新师自打卡";
    const isOnlyNewTeacher =
      userHasRole(user, "new_teacher") && !userHasPermission(user, "record_mentorship");

    if (isOnlyNewTeacher || requestedSelfCheckin) {
      const forbiddenSelfFields = ["rubricScores", "rubricScoresJson", "unitTopic", "score"].filter((key) => {
        const value = (body as Record<string, unknown>)[key];
        return value !== undefined && value !== null && value !== "";
      });
      if (forbiddenSelfFields.length > 0) {
        return NextResponse.json(
          { error: "新师自打卡不能填写导师评课表、分项评分或单元主题。" },
          { status: 403 }
        );
      }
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
        strengths: body.strengths || "已提交今日打卡", improvements: questionNote,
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
    if (body.rubricScoresJson !== undefined) {
      return NextResponse.json({ error: "分项评分须通过分项表单提交，不能直接传入保存内容。" }, { status: 400 });
    }
    const unitTopic = String(body.unitTopic ?? "").trim();
    if (unitTopic.length > 120) {
      return NextResponse.json({ error: "单元课型不能超过 120 字" }, { status: 400 });
    }
    const logType =
      typeof body.logType === "string" && body.logType.trim()
        ? body.logType.trim()
        : "磨课记录";
    if (body.studyReflection !== undefined && body.studyReflection !== null &&
        typeof body.studyReflection !== "string") {
      return NextResponse.json({ error: "学习心得与复盘笔记须为文本" }, { status: 400 });
    }
    const studyReflection =
      typeof body.studyReflection === "string" ? body.studyReflection.trim() : "";
    if (studyReflection.length > 2000) {
      return NextResponse.json({ error: "学习心得与复盘笔记不能超过 2000 字" }, { status: 400 });
    }
    if (studyReflection && logType !== "磨课记录") {
      return NextResponse.json({ error: "仅磨课记录可填写学习心得与复盘笔记" }, { status: 400 });
    }
    if (body.isHistoricalImport !== undefined && typeof body.isHistoricalImport !== "boolean") {
      return NextResponse.json({ error: "历史补录标记格式不正确" }, { status: 400 });
    }
    const isHistoricalImport = body.isHistoricalImport === true;
    let numericScore =
      body.score !== undefined && body.score !== "" && body.score !== null
        ? (typeof body.score === "number" || (typeof body.score === "string" && body.score.trim()) ? Number(body.score) : NaN)
        : null;
    if (
      numericScore !== null &&
      (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100)
    ) {
      return NextResponse.json({ error: "评分须为 0-100 之间的数字" }, { status: 400 });
    }
    let rubricScoresJson = "";
    let sectionScoresJson = "";
    let templateVersionId: string | null = null;
    let scorePct: number | null = null;
    let templateAlert = false;
    let templateAlertReason = "";
    const templateVersionIdInput =
      body.templateVersionId !== undefined && body.templateVersionId !== null
        ? String(body.templateVersionId).trim()
        : "";
    if (templateVersionIdInput) {
      if (body.rubricScores !== undefined && body.rubricScores !== null) {
        return NextResponse.json(
          { error: "不能同时提交模板分项评分与旧版 5 维分项评分。" },
          { status: 400 }
        );
      }
      const templateRow = await prisma.rubricTemplateVersion.findUnique({
        where: { id: templateVersionIdInput },
        include: { family: true },
      });
      if (!templateRow) {
        return NextResponse.json({ error: "评分模板版本不存在" }, { status: 404 });
      }
      if (!templateRow.isPublished) {
        return NextResponse.json({ error: "评分模板版本尚未发布" }, { status: 400 });
      }
      const familyError = validateMentorshipTemplateFamily(templateRow.family, teacher.project);
      if (familyError) {
        return NextResponse.json({ error: familyError }, { status: 400 });
      }
      const hydrated = hydrateTemplateVersionFromRow(templateRow);
      if (!hydrated) {
        return NextResponse.json({ error: "评分模板内容不完整，无法评分" }, { status: 400 });
      }
      const enabled = parseEnabledSectionKeys(body.enabledSectionKeys);
      if (!enabled.ok) return NextResponse.json({ error: enabled.error }, { status: 400 });
      const scored = scoreTemplateItems(hydrated, body.itemScores, enabled.value);
      if (!scored.ok) return NextResponse.json({ error: scored.error }, { status: 400 });
      templateVersionId = templateRow.id;
      numericScore = scored.computed.totalScore;
      scorePct = scored.computed.scorePct;
      sectionScoresJson = scored.sectionScoresJson;
      rubricScoresJson = scored.itemScoresJson;
      templateAlert = scored.computed.isAlert;
      if (templateAlert) {
        templateAlertReason = `评分低于模板预警线（${hydrated.alertThresholdPct}%）`;
      }
    } else {
      if (body.itemScores !== undefined && body.itemScores !== null) {
        return NextResponse.json({ error: "使用分项评分前请先选择评分模板。" }, { status: 400 });
      }
      const rubric = validateRubricScores(body.rubricScores, numericScore);
      if (!rubric.ok) return NextResponse.json({ error: rubric.error }, { status: 400 });
      if (rubric.scores && rubric.total !== null) numericScore = rubric.total;
      rubricScoresJson = rubric.json;
      scorePct = numericScore !== null && !Number.isNaN(numericScore)
        ? clampPct(numericScore)
        : null;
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
    if (templateVersionId) {
      if (templateAlert && templateAlertReason) autoReasons.push(templateAlertReason);
    } else if (numericScore !== null && !Number.isNaN(numericScore) && numericScore < 75) {
      autoReasons.push("督课/磨课评分低于75分");
    }
    const currentScorePct = normalizedScorePct(scorePct, numericScore);
    const prevScorePct = normalizedScorePct(prevMentorLog?.scorePct, prevMentorLog?.score);
    if (
      currentScorePct !== null &&
      prevScorePct !== null &&
      prevScorePct - currentScorePct >= 10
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
        logType,
        courseLevel: body.courseLevel || "体验课",
        unitTopic,
        rubricScoresJson,
        sectionScoresJson,
        templateVersionId,
        scorePct,
        isHistoricalImport,
        studyReflection,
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
        skipWebhook: isHistoricalImport,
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
    if ([body.isAlert, body.scenarioSimulated].some(v => v !== undefined && typeof v !== "boolean")) {
      return NextResponse.json({error:"请核对协助和模拟练习选项"}, {status:400});
    }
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
      if (isSelfTeacherProfile(user, existing.teacher) || !canAccessTeacher(user, existing.teacher)) {
        return NextResponse.json({ error: "请由负责该项目的其他主管处理这条协助记录。" }, { status: 403 });
      }
      const note = String(body.alertActionNote || "").trim();
      const updated = await prisma.$transaction(async tx => {
        const saved = await tx.mentorshipLog.updateMany({
          where: { id, isAlert: true, alertStatus: "待处理" },
          data: {
            alertStatus: "已解除",
            alertActionNote: note,
            alertResolvedBy: user.name,
            alertResolvedAt: businessDate(),
          },
        });
        if (!saved.count) throw new FormalConflict("这条协助已处理或有变动，你的说明没有覆盖原记录。请刷新查看。");
        return tx.mentorshipLog.findUniqueOrThrow({ where: { id } });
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
        const previous = typeof body.previousReply === "string" ? body.previousReply : "";
        const current = await tx.mentorshipLog.findUnique({ where: { id } });
        if (!current || current.logType !== "新师自打卡" || current.logDate !== existing.logDate ||
            current.improvements !== (body.question ?? existing.improvements)) {
          throw new FormalConflict("新师的留言有变化，请刷新核对后再回复。");
        }
        if (current.mentorReply === reply) return current;
        if (current.mentorReply !== previous) {
          throw new FormalConflict("这条留言已有新回复，你的文字没有覆盖原回复。请刷新查看。");
        }
        const saved = await tx.mentorshipLog.update({
          where: { id, mentorReply: previous, improvements: current.improvements },
          data: { mentorReply: reply, mentorReplyAt: businessDate() },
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
      if (body.rubricScoresJson !== undefined) {
        return NextResponse.json({ error: "分项评分须通过分项表单提交，不能直接传入保存内容。" }, { status: 400 });
      }
      if (!canAccessTeacher(user, existing.teacher)) {
        return NextResponse.json(
          { error: "无权操作非管辖项目的新师带教记录" },
          { status: 403 }
        );
      }
      const isSelfRecord = Boolean(user.teacherProfileId && user.teacherProfileId === existing.teacherId);
      if (isSelfRecord && existing.logType !== "新师自打卡") {
        return NextResponse.json(
          { error: "不能修改本人的导师带教记录与评分" },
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
      let numericScore =
        body.score !== undefined
          ? body.score === "" || body.score === null
            ? null
            : (typeof body.score === "number" || (typeof body.score === "string" && body.score.trim()) ? Number(body.score) : NaN)
          : existing.score;
      if (
        numericScore !== null &&
        (body.score !== undefined || !existing.templateVersionId) &&
        (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100)
      ) {
        return NextResponse.json({ error: "评分须为 0-100 之间的数字" }, { status: 400 });
      }
      const unitTopic =
        body.unitTopic !== undefined ? String(body.unitTopic ?? "").trim() : (existing.unitTopic ?? "");
      if (unitTopic.length > 120) {
        return NextResponse.json({ error: "单元课型不能超过 120 字" }, { status: 400 });
      }
      if (body.studyReflection !== undefined && body.studyReflection !== null &&
          typeof body.studyReflection !== "string") {
        return NextResponse.json({ error: "学习心得与复盘笔记须为文本" }, { status: 400 });
      }
      const studyReflection =
        body.studyReflection !== undefined
          ? typeof body.studyReflection === "string"
            ? body.studyReflection.trim()
            : ""
          : (existing.studyReflection ?? "");
      if (studyReflection.length > 2000) {
        return NextResponse.json({ error: "学习心得与复盘笔记不能超过 2000 字" }, { status: 400 });
      }
      if (studyReflection && logType !== "磨课记录") {
        return NextResponse.json({ error: "仅磨课记录可填写学习心得与复盘笔记" }, { status: 400 });
      }
      if (body.isHistoricalImport !== undefined && typeof body.isHistoricalImport !== "boolean") {
        return NextResponse.json({ error: "历史补录标记格式不正确" }, { status: 400 });
      }
      const isHistoricalImport =
        body.isHistoricalImport !== undefined
          ? Boolean(body.isHistoricalImport)
          : existing.isHistoricalImport;
      let templateVersionId: string | null = existing.templateVersionId ?? null;
      let sectionScoresJson = existing.sectionScoresJson ?? "";
      let scorePct: number | null = existing.scorePct ?? null;
      let rubricScoresJson = existing.rubricScoresJson ?? "";
      let templateAlert = false;
      let templateAlertReason = "";
      const templateVersionIdInput =
        body.templateVersionId !== undefined && body.templateVersionId !== null
          ? String(body.templateVersionId).trim()
          : "";
      const hasTemplateInput =
        body.templateVersionId !== undefined ||
        body.itemScores !== undefined ||
        body.enabledSectionKeys !== undefined;
      const existingTemplateVersionId = existing.templateVersionId ?? "";
      if (existingTemplateVersionId) {
        if (body.templateVersionId !== undefined && !templateVersionIdInput) {
          return NextResponse.json(
            { error: "已绑定评分模板的记录不能清除模板绑定。" },
            { status: 400 }
          );
        }
        if (body.rubricScores !== undefined && body.rubricScores !== null) {
          return NextResponse.json(
            { error: "不能同时提交模板分项评分与旧版 5 维分项评分。" },
            { status: 400 }
          );
        }
        if (body.rubricScores === null && !hasTemplateInput) {
          return NextResponse.json(
            { error: "已使用评分模板的记录不能清除模板绑定或回退旧版评分。" },
            { status: 400 }
          );
        }
      }
      if (hasTemplateInput) {
        const targetTemplateId = templateVersionIdInput || existing.templateVersionId || "";
        if (!targetTemplateId) {
          return NextResponse.json({ error: "使用分项评分前请先选择评分模板。" }, { status: 400 });
        }
        if (body.rubricScores !== undefined && body.rubricScores !== null) {
          return NextResponse.json(
            { error: "不能同时提交模板分项评分与旧版 5 维分项评分。" },
            { status: 400 }
          );
        }
        const templateRow = await prisma.rubricTemplateVersion.findUnique({
          where: { id: targetTemplateId },
          include: { family: true },
        });
        if (!templateRow) {
          return NextResponse.json({ error: "评分模板版本不存在" }, { status: 404 });
        }
        if (!templateRow.isPublished) {
          return NextResponse.json({ error: "评分模板版本尚未发布" }, { status: 400 });
        }
        const familyError = validateMentorshipTemplateFamily(
          templateRow.family,
          existing.teacher.project
        );
        if (familyError) {
          return NextResponse.json({ error: familyError }, { status: 400 });
        }
        const hydrated = hydrateTemplateVersionFromRow(templateRow);
        if (!hydrated) {
          return NextResponse.json({ error: "评分模板内容不完整，无法评分" }, { status: 400 });
        }
        const enabled = parseEnabledSectionKeys(body.enabledSectionKeys);
        if (!enabled.ok) return NextResponse.json({ error: enabled.error }, { status: 400 });
        const scored = scoreTemplateItems(hydrated, body.itemScores, enabled.value);
        if (!scored.ok) return NextResponse.json({ error: scored.error }, { status: 400 });
        templateVersionId = templateRow.id;
        numericScore = scored.computed.totalScore;
        scorePct = scored.computed.scorePct;
        sectionScoresJson = scored.sectionScoresJson;
        rubricScoresJson = scored.itemScoresJson;
        templateAlert = scored.computed.isAlert;
        if (templateAlert) {
          templateAlertReason = `评分低于模板预警线（${hydrated.alertThresholdPct}%）`;
        }
      } else if (body.rubricScores !== undefined && !existingTemplateVersionId) {
        templateVersionId = null;
        sectionScoresJson = "";
        const rubric = validateRubricScores(
          body.rubricScores,
          body.score !== undefined ? numericScore : undefined
        );
        if (!rubric.ok) return NextResponse.json({ error: rubric.error }, { status: 400 });
        if (rubric.scores && rubric.total !== null) {
          numericScore = rubric.total;
          rubricScoresJson = rubric.json;
        } else {
          rubricScoresJson = "";
        }
        scorePct = numericScore === null ? null : clampPct(numericScore);
      } else {
        if (templateVersionId) {
          if (body.score !== undefined) {
            return NextResponse.json(
              { error: "这条记录已使用评分模板，请通过分项评分调整总分。" },
              { status: 400 }
            );
          }
          const templateRow = await prisma.rubricTemplateVersion.findUnique({
            where: { id: templateVersionId },
            include: { family: true },
          });
          if (templateRow) {
            const hydrated = hydrateTemplateVersionFromRow(templateRow);
            if (hydrated) {
              templateAlert = isScoreBelowAlertThreshold(hydrated, scorePct);
              if (templateAlert) {
                templateAlertReason = `评分低于模板预警线（${hydrated.alertThresholdPct}%）`;
              }
            }
          }
        } else {
          const existingRubric = parseRubricScoresJson(rubricScoresJson);
          if (existingRubric && body.score !== undefined) {
            const existingTotal = sumRubricScores(existingRubric);
            if (numericScore === null || Math.abs(numericScore - existingTotal) > 0.01) {
              return NextResponse.json(
                { error: "这条记录已保存 5 项分项评分，请通过分项评分调整总分，或先清空分项。" },
                { status: 400 }
              );
            }
          }
          scorePct = numericScore === null ? null : clampPct(numericScore);
        }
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
        rubricScoresJson !== (existing.rubricScoresJson ?? "") ||
        (templateVersionId ?? null) !== (existing.templateVersionId ?? null) ||
        sectionScoresJson !== (existing.sectionScoresJson ?? "") ||
        isHistoricalImport !== existing.isHistoricalImport ||
        unitTopic !== (existing.unitTopic ?? "") ||
        studyReflection !== (existing.studyReflection ?? "") ||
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
      if (templateVersionId) {
        if (templateAlert && templateAlertReason) autoReasons.push(templateAlertReason);
      } else if (numericScore !== null && numericScore < 75) {
        autoReasons.push("督课/磨课评分低于75分");
      }
      const currentScorePct = normalizedScorePct(scorePct, numericScore);
      const prevScorePct = normalizedScorePct(prevMentorLog?.scorePct, prevMentorLog?.score);
      if (
        currentScorePct !== null &&
        prevScorePct !== null &&
        prevScorePct - currentScorePct >= 10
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
            unitTopic,
            rubricScoresJson,
            sectionScoresJson,
            templateVersionId,
            scorePct,
            isHistoricalImport,
            studyReflection,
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
          skipWebhook: isHistoricalImport,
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
    const isSelfRecord = Boolean(user.teacherProfileId && user.teacherProfileId === existing.teacherId);
    if (isSelfRecord && existing.logType !== "新师自打卡") {
      return NextResponse.json(
        { error: "不能删除本人的导师带教记录与评分" },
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
