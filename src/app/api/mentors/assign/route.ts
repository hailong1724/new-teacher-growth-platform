import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSelfTeacherProfile } from "@/lib/self-teacher-profile";
import { onlineMentor } from "@/lib/formal-mentorship";
import { currentOfferReason } from "@/lib/offer-withdrawal-service";
import { pendingOnboarding, OFFER_WITHDRAWN } from "@/lib/offer-withdrawal";
import { canAccessTeacher, getScopedProjects, getSessionUser, userHasPermission } from "@/lib/auth";
import { activeMentorStages, lockMentors, MentorConflict, requireMentorSpace } from "@/lib/mentor-capacity";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_mentors")) {
      return NextResponse.json({ error: "无权分配或改派带教导师" }, { status: 403 });
    }
    const { teacherId, mentorId, reason, previousMentorId } = await req.json();
    if (typeof teacherId !== "string" || typeof mentorId !== "string" || !teacherId || !mentorId) {
      return NextResponse.json({ error: "请选择新师和目标导师" }, { status: 400 });
    }
    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
    if (!teacher) return NextResponse.json({ error: "新师不存在" }, { status: 404 });
    const projects = getScopedProjects(user);
    if (isSelfTeacherProfile(user, teacher) || !canAccessTeacher(user, teacher) || (projects && !projects.includes(teacher.project))) {
      return NextResponse.json({ error: "无权为该新师安排带教" }, { status: 403 });
    }
    if (teacher.stage === OFFER_WITHDRAWN) throw new MentorConflict("该候选人已放弃入职，不再安排带教。");
    if (!activeMentorStages.includes(teacher.stage)) throw new MentorConflict("当前阶段不需要分配导师，请刷新名单。");
    if (previousMentorId !== undefined && previousMentorId !== teacher.mentorId && teacher.mentorId !== mentorId) {
      throw new MentorConflict();
    }
    const result = await prisma.$transaction(async tx => {
      await lockMentors(tx, teacher.mentorId, mentorId);
      const mentor = await tx.mentorProfile.findUnique({ where: { id: mentorId } });
      if (!mentor) throw new MentorConflict();
      if (projects && !projects.includes(mentor.project)) throw new MentorConflict("无权分配该项目的导师", 403);
      const current = await tx.teacherProfile.findUnique({
        where: { id: teacher.id }, select: { mentorId: true, updatedAt: true, stage: true },
      });
      if (!current || current.stage !== teacher.stage || current.updatedAt.getTime() !== teacher.updatedAt.getTime() ||
          current.mentorId !== teacher.mentorId) throw new MentorConflict();

      if (pendingOnboarding(teacher) && await currentOfferReason(tx, teacher))
        throw new MentorConflict("本轮录用凭据待核对，请人力确认后再安排导师。");
      if (["暂停带教", "暂休", "停用"].includes(mentor.status)) {
        throw new MentorConflict(`${mentor.name} 当前处于「${mentor.status}」状态，请改选其他导师。`, 400);
      }
      if (!await onlineMentor(tx, { id: teacher.id, mentorId: mentor.id, project: teacher.project })) {
        throw new MentorConflict("这位导师还不能在本项目签收。请管理员核对现有员工的导师身份、关联档案和项目分工，或改选其他导师。");
      }
      // 重选同一导师不重置交接、不新增日志，也不占用第二个名额。
      if (teacher.mentorId === mentor.id) return { mentorName: mentor.name, unchanged: true };
      const detail = typeof reason === "string" ? reason.trim() : "";
      const borrow = mentor.project !== teacher.project;
      if ((teacher.mentorId || teacher.mentorName) && !detail) throw new MentorConflict("中途更换导师必须填写改派原因", 400);
      if (borrow && !detail) throw new MentorConflict("跨项目借调导师必须填写借调说明", 400);
      await requireMentorSpace(tx, mentor);
      const updated = await tx.teacherProfile.updateMany({
        where: { id: teacher.id, mentorId: teacher.mentorId, stage: teacher.stage, updatedAt: teacher.updatedAt },
        data: { mentorId: mentor.id, mentorName: mentor.name },
      });
      if (!updated.count) throw new MentorConflict();
      await tx.mentorAssignmentLog.create({ data: {
        teacherId: teacher.id, fromMentor: teacher.mentorName || "", toMentorId: mentor.id,
        toMentorName: mentor.name, assignedBy: user.name,
        reason: borrow ? `[跨项目借调] ${detail}` : detail || "新师初始分配",
      } });
      return { mentorName: mentor.name, unchanged: false };
    });
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof MentorConflict) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof Error && "code" in err && ["P2025", "P2034", "P2028"].includes(String(err.code))) {
      return NextResponse.json({ error: "带教安排已变化，请刷新后重试。" }, { status: 409 });
    }
    console.error("POST /api/mentors/assign error:", err);
    return NextResponse.json({ error: "分配导师失败" }, { status: 500 });
  }
}
