import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (
      !user ||
      (!userHasPermission(user, "manage_mentors") &&
        !["project_supervisor", "training_ops", "executive"].includes(user.role))
    ) {
      return NextResponse.json({ error: "无权访问导师资源库" }, { status: 403 });
    }

    const [mentors, unassignedTeachers, assignmentLogs, config] = await Promise.all([
      prisma.mentorProfile.findMany({
        include: {
          teachers: {
            include: {
              mentorshipLogs: { orderBy: { logDate: "desc" }, take: 1 },
              teachingMetrics: { orderBy: { createdAt: "desc" }, take: 1 },
              preService: true,
            },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.teacherProfile.findMany({
        where: {
          stage: { in: ["待入职", "项目试用期"] },
          mentorId: null,
        },
        include: { preService: true },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.mentorAssignmentLog.findMany({
        include: { teacher: { select: { name: true, project: true } } },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
    ]);

    const mentorOverdueDays = config?.mentorOverdueDays ?? 7;
    const nowMs = Date.now();
    const enrichedMentors = mentors.map((m) => {
      const activeMentees = m.teachers.filter((t) =>
        ["待入职", "项目试用期"].includes(t.stage)
      );
      const regularized = m.teachers.filter((t) => t.stage === "独立阶段");
      const churned = m.teachers.filter((t) => t.stage === "短期离职");
      const finished = regularized.length + churned.length;

      // 检查超设定天数未提交磨课/督课记录的在带新师
      const overdueMentees = activeMentees
        .filter((t) => t.stage === "项目试用期")
        .filter((t) => {
          const lastLog = t.mentorshipLogs[0];
          if (!lastLog) return true;
          const diffDays = (nowMs - new Date(lastLog.logDate).getTime()) / (1000 * 86400);
          return diffDays > mentorOverdueDays;
        })
        .map((t) => ({
          id: t.id,
          name: t.name,
          lastLogDate: t.mentorshipLogs[0]?.logDate || "从未记录",
        }));

      const convRates = m.teachers
        .map((t) => t.teachingMetrics[0]?.trialConversionRate)
        .filter((v): v is number => typeof v === "number" && v > 0);
      const avgConversion = convRates.length
        ? Number((convRates.reduce((a, b) => a + b, 0) / convRates.length).toFixed(1))
        : 0;

      return {
        id: m.id,
        name: m.name,
        project: m.project,
        level: m.level,
        specialty: m.specialty,
        maxCapacity: m.maxCapacity,
        status: m.status,
        activeCount: activeMentees.length,
        activeMentees: activeMentees.map((t) => ({
          id: t.id,
          name: t.name,
          project: t.project,
          stage: t.stage,
          onboardWeeks: t.onboardWeeks,
          lastLogDate: t.mentorshipLogs[0]?.logDate || "暂无",
        })),
        overdueMentees,
        totalMentored: m.teachers.length,
        regularizedCount: regularized.length,
        churnedCount: churned.length,
        regularizationRate: finished ? Math.round((regularized.length / finished) * 100) : null,
        avgConversion,
      };
    });

    return NextResponse.json({
      mentors: enrichedMentors,
      unassignedTeachers,
      assignmentLogs,
      mentorOverdueDays,
    });
  } catch (err) {
    console.error("GET /api/mentors error:", err);
    return NextResponse.json({ error: "加载导师库失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_mentors")) {
      return NextResponse.json({ error: "无权新增导师" }, { status: 403 });
    }
    const body = await req.json();
    const created = await prisma.mentorProfile.create({
      data: {
        name: body.name,
        project: body.project || "宝贝素养",
        level: body.level || "认证导师",
        specialty: body.specialty || "",
        maxCapacity: Number(body.maxCapacity) || 3,
        status: body.status || "可带教",
      },
    });
    return NextResponse.json({ mentor: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/mentors error:", err);
    return NextResponse.json({ error: "新增导师失败（姓名可能重复）" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_mentors")) {
      return NextResponse.json({ error: "无权维护导师配置" }, { status: 403 });
    }
    const body = await req.json();
    const updated = await prisma.mentorProfile.update({
      where: { id: body.id },
      data: {
        ...(body.maxCapacity !== undefined ? { maxCapacity: Number(body.maxCapacity) } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.level !== undefined ? { level: body.level } : {}),
        ...(body.specialty !== undefined ? { specialty: body.specialty } : {}),
      },
    });
    return NextResponse.json({ mentor: updated });
  } catch (err) {
    console.error("PATCH /api/mentors error:", err);
    return NextResponse.json({ error: "更新导师信息失败" }, { status: 500 });
  }
}
