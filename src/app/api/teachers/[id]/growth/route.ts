import { releasedExamFeedback } from "@/lib/exam-feedback";
import { currentExamScope, inExamScope } from "@/lib/final-exam-score";
import { PREHIRE_BOOKING_CANCELLED } from "@/lib/offer-withdrawal";
import { onlineMentor } from "@/lib/formal-mentorship";
import { addPractice, readPractice } from "@/lib/practice-service";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { canAccessTeacher, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { businessDate, isCalendarDate } from "@/lib/retention";
import { goalSources, growthAccess, openGoals } from "@/lib/growth";
import { parseStringListJson } from "@/lib/domain";

type Context = { params: Promise<{ id: string }> };
const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const forbidden = () => error("无权查看或操作该培养计划", 403);
const conflict = () => error("交接或计划已有更新，请刷新后重试", 409);
const logFields = {
  id: true, logDate: true, logType: true, courseLevel: true, scenarioSimulated: true,
  observation: { select: {dimension: true, setting: true} },
} satisfies Prisma.MentorshipLogSelect;

function observationLabel(log: Prisma.MentorshipLogGetPayload<{select: typeof logFields}>) {
  const rehearsal = log.scenarioSimulated || log.logType === "磨课记录" || log.observation?.setting === "模拟磨课";
  return [log.logDate, log.logType, log.courseLevel, log.observation?.dimension,
    rehearsal ? "模拟练习" : log.observation?.setting].filter(Boolean).join(" · ");
}

const profile = {
  id: true, stage: true, mentorId: true, project: true, mentorName: true, classRole: true, onboardDate: true,
  assignmentLogs: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { id: true } },
} satisfies Prisma.TeacherProfileSelect;

export async function GET(_req: NextRequest, context: Context) {
  const user = await getSessionUser();
  if (!user) return error("请先登录", 401);
  const { id } = await context.params;
  const t = await prisma.teacherProfile.findUnique({ where: { id }, select: profile });
  if (!t || !canAccessTeacher(user, t)) return forbidden();
  const { self, staff, active, write: assigned } = growthAccess(user, t);
  if (!active || (!self && !staff)) return forbidden();
  const recipient = await onlineMentor(prisma, t);
  const write = assigned && recipient === user.id;
  const goals = await prisma.growthGoal.findMany({
    where: { teacherId: id }, orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    select: {
      id: true, title: true, practice: true, criterion: true, dueDate: true, version: true, status: true,
      source: staff, events: { orderBy: { version: "asc" }, select: {
        version: true, action: true, note: true, actorName: true, createdAt: true, dueDate: true, logLabel: staff,
      } },
    },
  });
  const today = businessDate();
  const practice = await readPractice(t, user, today);
  practice.mentorAvailable = !!recipient;
  practice.mentor = write;
  const shared = { goals, today, self, active, write, practice };
  if (self) return NextResponse.json(shared);

  const assignmentId = t.assignmentLogs[0]?.id ?? "";
  const handoff = await prisma.teacherProfile.findUnique({
    where: { id, mentorId: t.mentorId, project: t.project, stage: t.stage },
    select: {
      mentorName: true, priorBackground: true, commStyleSummary: true, trainingRound: true,
      preService: { select: { first4WeeksFocus: true, focusTagsJson: true, subjectTestScore: true } },
      id: true, stage: true, cohortId: true, finalDecisionStatus: true, pendingTransferProject: true,
      admissionApprovals: { where: {gate:"trainer"}, select: {
        enrollmentId: true, round: true, gate: true, decision: true, suggestedTransferProject: true, createdAt: true,
      }},
      careerEvents: { where: {kind:"归属变更"}, select: {kind:true, project:true, priorProject:true, createdAt:true} },
      enrollments: { select: { id: true, cohortId: true, round: true, status: true, createdAt: true, updatedAt: true } },
      finalExams: { select: {
        cohortId: true, createdAt: true, round: true, strengths: true, improvements: true,
        judgeId: true, judgeName: true, teachingContent: true, teachingForm: true, teachingState: true,
      }, orderBy: { createdAt: "desc" } },
      onboardingEnrollments: { where: { status: { not: PREHIRE_BOOKING_CANCELLED } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: {
        camp: { select: { name: true, status: true, contestScores: {
          where: { teacherId: id }, select: { strengths: true, improvements: true },
        } } },
      } },
      handoffReceipts: { where: { mentorId: t.mentorId ?? "", assignmentId }, select: { actorId: true, actorName: true, createdAt: true } },
    },
  });
  if (!handoff) return conflict();
  const logs = write ? await prisma.mentorshipLog.findMany({
    where: { teacherId:id, logType: { not: "新师自打卡" }, authorId: user.id },
    select: logFields, orderBy: [{logDate: "desc"}, {createdAt: "desc"}], take: 30,
  }) : [];
  const receipt = handoff.handoffReceipts[0];
  const review = !!t.mentorId && (!recipient || (receipt && receipt.actorId !== recipient));
  const pre = handoff.preService;
  const camp = handoff.onboardingEnrollments[0]?.camp;
  const scope = currentExamScope(handoff);
  const exam = handoff.finalExams.filter(e => inExamScope(scope, e));
  const sharedExam = releasedExamFeedback(handoff);
  const unique = (values: string[]) => [...new Set(values.map(v => v.trim()).filter(Boolean))];
  return NextResponse.json({
    ...shared, assignmentId, logs: logs.map(log => ({
      id:log.id, logDate:log.logDate, logType:log.logType, courseLevel:log.courseLevel, label:observationLabel(log),
    })),
    handoff: {
      mentorName: handoff.mentorName, review: !!review,
      receipt: receipt && !review ? { actorName: receipt.actorName, createdAt: receipt.createdAt } : null,
      background: handoff.priorBackground, communication: handoff.commStyleSummary,
      testScore: pre?.subjectTestScore, round: handoff.trainingRound, camp: camp?.name, campStatus: camp?.status,
      focus: unique([pre?.first4WeeksFocus ?? "", ...parseStringListJson(pre?.focusTagsJson)]),
      publicExam: { strengths: unique(sharedExam.map(e=>e.strengths)), focus: unique(sharedExam.map(e=>e.improvements)) },
      examStrengths: unique(exam.map(e => e.strengths)), examFocus: unique(exam.map(e => e.improvements)),
      camps: handoff.onboardingEnrollments.map(({camp}) => ({
        name: camp.name, status: camp.status,
        strengths: unique(camp.contestScores.map(e => e.strengths)),
        focus: unique(camp.contestScores.map(e => e.improvements)),
      })),
      campStrengths: unique(camp?.contestScores.map(e => e.strengths) ?? []),
      campFocus: unique(camp?.contestScores.map(e => e.improvements) ?? []),
    },
  });
}

export async function POST(req: NextRequest, context: Context) {
  const user = await getSessionUser();
  if (!user) return error("请先登录", 401);
  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") return error("操作无效");
  const { action, dueDate, version, goalId } = body;
  const text = (v: unknown) => typeof v === "string" ? v.trim() : "";
  const actor = { actorId: user.id, actorName: user.name };
  const today = businessDate();
  const validDate = isCalendarDate(dueDate) && dueDate >= today;
  try {
    return await prisma.$transaction(async tx => {
      if (action === "receive" || action === "create" || action === "continue" || action === "achieve" || action === "withdraw") {
        // 与改派串行，避免用旧分配签收、发布或反馈。
        await tx.$executeRaw`UPDATE "TeacherProfile" SET "stage" = "stage" WHERE "id" = ${id}`;
      }
      const t = await tx.teacherProfile.findUnique({ where: { id }, select: profile });
      if (!t || !canAccessTeacher(user, t)) return forbidden();
      const { self, write, active } = growthAccess(user, t);
      if (write && await onlineMentor(tx, t) !== user.id) return forbidden();
      if (action === "practice") return addPractice(tx, t, user, body, today);
      if (!active || (action === "submit" ? !self : !write)) return forbidden();
      const assignmentId = t.assignmentLogs[0]?.id ?? "";
      if (write && body.assignmentId !== assignmentId) return conflict();
      if (action === "receive" && t.mentorId) {
        const key = { teacherId: id, mentorId: t.mentorId, assignmentId };
        const receipt = await tx.handoffReceipt.upsert({
          where: { teacherId_mentorId_assignmentId: key }, create: { ...key, ...actor }, update: {},
        });
        if (receipt.actorId !== user.id) return error("原签收人与现关联员工不同，请导师主管核对后重新分配。", 409);
        return NextResponse.json({ ok: true });
      }
      if (action === "create") {
        const title = text(body.title), practice = text(body.practice), criterion = text(body.criterion);
        if (!title || title.length > 100 || !practice || practice.length > 500 || !criterion || criterion.length > 500 ||
            !goalSources.includes(body.source) || !validDate) return error("请填写目标、练习、验证标准和不早于今天的日期");
        const duplicate = await tx.growthGoal.findFirst({
          where: {teacherId: id, title, practice, criterion, dueDate, status: {in: openGoals}},
          select: {id: true},
        });
        if (duplicate) return error("已有相同的练习和日期，请刷新计划查看，或调整练习内容。", 409);
        const created = await tx.growthGoal.create({ data: {
          teacherId: id, title, practice, criterion, source: body.source, dueDate,
          events: { create: { ...actor, action: "制定目标", note: "", version: 1, dueDate } },
        } });
        return NextResponse.json({ id: created.id }, { status: 201 });
      }
      if (!["submit", "achieve", "continue", "withdraw"].includes(action) || !text(goalId) || !Number.isInteger(version)) {
        return error("无效的目标操作");
      }
      const note = text(body.note);
      if (!note || note.length > 500) return error("请填写 1–500 字的说明");
      const goal = await tx.growthGoal.findUnique({ where: { id: goalId, teacherId: id } });
      if (!goal) return forbidden();
      if (goal.version !== version || !openGoals.includes(goal.status)) return conflict();
      if (action === "submit" && goal.status === "待验证") return conflict();
      if (action === "continue" && !validDate) return error("请填写下一次验证日期");
      const status = action === "submit" ? "待验证" : action === "achieve" ? "已达成" :
        action === "continue" ? "继续练习" : "已撤回";
      const nextDue = action === "continue" ? dueDate : goal.dueDate;
      if (body.logId != null && typeof body.logId !== "string") return error("带教记录编号无效");
      let evidence;
      if ((action === "achieve" || action === "continue") && text(body.logId)) {
        const log = await tx.mentorshipLog.findFirst({
          where: { id: text(body.logId), teacherId: id, authorId: user.id, logType: { not: "新师自打卡" } },
          select: logFields,
        });
        if (!log) return error("请选择本人为该新师填写的带教记录");
        evidence = { logId: log.id, logLabel: observationLabel(log) };
      }
      const changed = await tx.growthGoal.updateMany({
        where: { id: goalId, teacherId: id, version },
        data: { status, dueDate: nextDue, version: { increment: 1 } },
      });
      if (!changed.count) return conflict();
      await tx.growthEvent.create({ data: {
        ...actor, goalId, version: version + 1, action: action === "submit" ? "提交练习" : status,
        note, dueDate: nextDue, ...evidence,
      } });
      return NextResponse.json({ status });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(e.code)) return conflict();
    throw e;
  }
}
