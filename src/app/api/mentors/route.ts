import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getScopedProjects, getSessionUser, userHasPermission } from "@/lib/auth";
import {
  getMentorOverdueThresholdDays,
  resolveDynamicOnboardWeeks,
} from "@/lib/domain";

export async function GET() {
  try {
    const user = await getSessionUser();
    const canView =
      user &&
      (userHasPermission(user, "manage_mentors") ||
        userHasPermission(user, "view_analytics") ||
        userHasPermission(user, "approve_probation"));
    if (!canView) {
      return NextResponse.json({ error: "无权访问导师资源库" }, { status: 403 });
    }

    const scopedProjects = getScopedProjects(user);
    const mentorWhere = scopedProjects ? { project: { in: scopedProjects } } : undefined;
    const unassignedWhere = {
      stage: { in: ["待入职", "项目试用期"] },
      mentorId: null,
      ...(scopedProjects ? { project: { in: scopedProjects } } : {}),
    };

    const [mentors, unassignedTeachers, assignmentLogs, pendingAlertLogs, config] =
      await Promise.all([
        prisma.mentorProfile.findMany({
          where: mentorWhere,
          include: {
            teachers: {
              include: {
                mentorshipLogs: { orderBy: { logDate: "desc" }, take: 1 },
                teachingMetrics: { orderBy: { createdAt: "desc" }, take: 1 },
                preService: true,
                churnRecord: true,
              },
            },
          },
          orderBy: { name: "asc" },
        }),
        prisma.teacherProfile.findMany({
          where: unassignedWhere,
          include: { preService: true },
          orderBy: { updatedAt: "desc" },
        }),
        prisma.mentorAssignmentLog.findMany({
          where: scopedProjects
            ? { teacher: { project: { in: scopedProjects } } }
            : undefined,
          include: { teacher: { select: { name: true, project: true } } },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
        prisma.mentorshipLog.findMany({
          where: {
            isAlert: true,
            alertStatus: "待处理",
            ...(scopedProjects ? { teacher: { project: { in: scopedProjects } } } : {}),
          },
          include: {
            teacher: {
              select: { id: true, name: true, project: true, mentorName: true, onboardDate: true, stage: true },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.systemConfig.findUnique({ where: { id: "default" } }),
      ]);

    const mentorOverdueDays = config?.mentorOverdueDays ?? 7;
    const mentorOverdueDaysLate = config?.mentorOverdueDaysLate ?? 14;
    const nowMs = Date.now();

    const enrichedMentors = mentors.map((m) => {
      const activeMentees = m.teachers.filter((t) =>
        ["待入职", "项目试用期"].includes(t.stage)
      );
      const regularized = m.teachers.filter((t) => t.stage === "独立阶段");
      const churned = m.teachers.filter((t) =>
        ["短期离职", "常规离职", "试用期淘汰"].includes(t.stage)
      );
      const finished = regularized.length + churned.length;

      // 两段式督办频率：前 4 周用 mentorOverdueDays，第 5 周起用 mentorOverdueDaysLate
      const overdueMentees = activeMentees
        .filter((t) => t.stage === "项目试用期")
        .filter((t) => {
          const weeks = resolveDynamicOnboardWeeks(t);
          const thresholdDays = getMentorOverdueThresholdDays(
            weeks,
            mentorOverdueDays,
            mentorOverdueDaysLate
          );
          const lastLog = t.mentorshipLogs[0];
          if (!lastLog) return true;
          const diffDays = (nowMs - new Date(lastLog.logDate).getTime()) / (1000 * 86400);
          return diffDays > thresholdDays;
        })
        .map((t) => {
          const weeks = resolveDynamicOnboardWeeks(t);
          return {
            id: t.id,
            name: t.name,
            onboardWeeks: weeks,
            thresholdDays: getMentorOverdueThresholdDays(
              weeks,
              mentorOverdueDays,
              mentorOverdueDaysLate
            ),
            lastLogDate: t.mentorshipLogs[0]?.logDate || "从未记录",
          };
        });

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
        campus: m.campus || "",
        level: m.level,
        specialty: m.specialty,
        maxCapacity: m.maxCapacity,
        status: m.status,
        activeCount: activeMentees.length,
        activeMentees: activeMentees.map((t) => ({
          id: t.id,
          name: t.name,
          project: t.project,
          targetCampus: t.targetCampus,
          stage: t.stage,
          onboardWeeks: resolveDynamicOnboardWeeks(t),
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
      pendingAlerts: pendingAlertLogs,
      mentorOverdueDays,
      mentorOverdueDaysLate,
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
        campus: String(body.campus || ""),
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
        ...(body.campus !== undefined ? { campus: String(body.campus) } : {}),
      },
    });
    return NextResponse.json({ mentor: updated });
  } catch (err) {
    console.error("PATCH /api/mentors error:", err);
    return NextResponse.json({ error: "更新导师信息失败" }, { status: 500 });
  }
}
