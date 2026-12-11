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

    if (mentor.status === "暂停带教") {
      return NextResponse.json({ error: `${mentor.name} 当前处于「暂停带教」状态` }, { status: 400 });
    }

    const activeCount = mentor.teachers.filter((t) =>
      ["待入职", "项目试用期"].includes(t.stage)
    ).length;
    if (teacher.mentorId !== mentor.id && activeCount >= mentor.maxCapacity) {
      return NextResponse.json(
        { error: `${mentor.name} 当前已达带教上限（${activeCount}/${mentor.maxCapacity}人），请先调整上限或选择其他导师` },
        { status: 400 }
      );
    }

    const isReassign = Boolean(teacher.mentorName && teacher.mentorId !== mentor.id);
    if (isReassign && !String(reason || "").trim()) {
      return NextResponse.json({ error: "中途更换导师必须填写改派原因" }, { status: 400 });
    }

    await prisma.teacherProfile.update({
      where: { id: teacherId },
      data: {
        mentorId: mentor.id,
        mentorName: mentor.name,
      },
    });

    await prisma.mentorAssignmentLog.create({
      data: {
        teacherId: teacher.id,
        fromMentor: teacher.mentorName || "",
        toMentorId: mentor.id,
        toMentorName: mentor.name,
        assignedBy: user.name,
        reason: String(reason || "").trim() || "新师初始分配",
      },
    });

    return NextResponse.json({ success: true, mentorName: mentor.name });
  } catch (err) {
    console.error("POST /api/mentors/assign error:", err);
    return NextResponse.json({ error: "分配导师失败" }, { status: 500 });
  }
}
