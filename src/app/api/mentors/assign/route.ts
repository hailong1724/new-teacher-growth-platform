import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_mentors")) {
      return NextResponse.json({ error: "无权分配或改派带教导师" }, { status: 403 });
    }

    const { teacherId, mentorId, reason } = await req.json();
    if (!teacherId || !mentorId) {
      return NextResponse.json({ error: "请选择新师和目标导师" }, { status: 400 });
    }

    const [teacher, mentor] = await Promise.all([
      prisma.teacherProfile.findUnique({ where: { id: teacherId } }),
      prisma.mentorProfile.findUnique({
        where: { id: mentorId },
        include: { teachers: true },
      }),
    ]);

    if (!teacher || !mentor) {
      return NextResponse.json({ error: "新师或导师不存在" }, { status: 404 });
    }

    if (["暂停带教", "暂休", "停用"].includes(mentor.status)) {
      return NextResponse.json({ error: `${mentor.name} 当前处于「${mentor.status}」状态` }, { status: 400 });
    }

    const activeCount = mentor.teachers.filter((t) =>
      ["待入职", "岗前培训中", "项目试用期"].includes(t.stage)
    ).length;
    if (teacher.mentorId !== mentor.id && activeCount >= mentor.maxCapacity) {
      return NextResponse.json(
        { error: `${mentor.name} 当前已达带教上限（${activeCount}/${mentor.maxCapacity}人），请先调整上限或选择其他导师` },
        { status: 400 }
      );
    }

    const isReassign = Boolean(teacher.mentorName && teacher.mentorId !== mentor.id);
    const isCrossProjectBorrow = mentor.project !== teacher.project;
    const trimmedReason = String(reason || "").trim();

    if (isReassign && !trimmedReason) {
      return NextResponse.json({ error: "中途更换导师必须填写改派原因" }, { status: 400 });
    }
    if (isCrossProjectBorrow && !trimmedReason) {
      return NextResponse.json(
        { error: `跨项目借调导师（${mentor.project} → ${teacher.project}）必须填写借调说明` },
        { status: 400 }
      );
    }

    const finalReason = isCrossProjectBorrow
      ? `[跨项目借调] ${trimmedReason}`
      : trimmedReason || "新师初始分配";

    // 确认交接按分配记录生效，重复选择同一导师不应重置回执。
    if (teacher.mentorId !== mentor.id) {
      const assigned = await prisma.$transaction(async tx => {
        const updated = await tx.teacherProfile.updateMany({
          where: { id: teacher.id, mentorId: teacher.mentorId },
          data: { mentorId: mentor.id, mentorName: mentor.name },
        });
        if (!updated.count) return false;
        await tx.mentorAssignmentLog.create({
          data: {
            teacherId: teacher.id,
            fromMentor: teacher.mentorName || "",
            toMentorId: mentor.id,
            toMentorName: mentor.name,
            assignedBy: user.name,
            reason: finalReason,
          },
        });
        return true;
      });
      if (!assigned) return NextResponse.json({ error: "导师已变更，请刷新后重试" }, { status: 409 });
    }

    return NextResponse.json({ success: true, mentorName: mentor.name });
  } catch (err) {
    console.error("POST /api/mentors/assign error:", err);
    return NextResponse.json({ error: "分配导师失败" }, { status: 500 });
  }
}
