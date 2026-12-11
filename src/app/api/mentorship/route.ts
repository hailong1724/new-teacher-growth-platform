import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const isSelfCheckin = user.role === "new_teacher" || body.logType === "新师自打卡";
    const teacherId =
      user.role === "new_teacher" ? user.teacherProfileId : body.teacherId;

    if (!teacherId) {
      return NextResponse.json({ error: "缺少关联新师档案" }, { status: 400 });
    }

    const log = await prisma.mentorshipLog.create({
      data: {
        teacherId,
        logType: isSelfCheckin ? "新师自打卡" : body.logType || "磨课记录",
        courseLevel: body.courseLevel || (isSelfCheckin ? "常规课" : "体验课"),
        score:
          !isSelfCheckin &&
          body.score !== undefined &&
          body.score !== "" &&
          body.score !== null
            ? Number(body.score)
            : null,
        strengths: body.strengths || (isSelfCheckin ? "已完成今日出勤与磨课打卡" : ""),
        improvements: body.improvements || "",
        scenarioSimulated: Boolean(body.scenarioSimulated),
        isAlert: Boolean(body.isAlert),
        authorName: user.name,
        authorRole: user.role === "new_teacher" ? "新教师" : "导师",
        logDate: body.logDate || new Date().toISOString().slice(0, 10),
      },
    });

    return NextResponse.json({ log }, { status: 201 });
  } catch (err) {
    console.error("POST /api/mentorship error:", err);
    return NextResponse.json({ error: "保存记录失败" }, { status: 500 });
  }
}
