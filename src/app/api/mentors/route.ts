import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getScopedProjects, getSessionUser, userHasPermission } from "@/lib/auth";
import {
  ROLES,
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
      stage: { in: ["待入职", "岗前培训中", "项目试用期"] },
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
        ["待入职", "岗前培训中", "项目试用期"].includes(t.stage)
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
    const name = String(body.name || "").trim();
    if (!name) {
      return NextResponse.json({ error: "导师姓名不能为空" }, { status: 400 });
    }
    const project = String(body.project || "宝贝素养").trim() || "宝贝素养";
    const scopedProjects = getScopedProjects(user);
    if (scopedProjects && !scopedProjects.includes(project)) {
      return NextResponse.json({ error: "无权在非管辖项目下新增导师" }, { status: 403 });
    }
    const maxCapacity = body.maxCapacity !== undefined ? Number(body.maxCapacity) : 3;
    if (!Number.isInteger(maxCapacity) || maxCapacity < 1 || maxCapacity > 20) {
      return NextResponse.json({ error: "带教上限须为 1-20 的整数" }, { status: 400 });
    }
    const status = String(body.status || "可带教");
    if (!["可带教", "暂休", "停用"].includes(status)) {
      return NextResponse.json({ error: "导师状态不合法" }, { status: 400 });
    }
    let created;
    try {
      created = await prisma.mentorProfile.create({
        data: {
          name,
          project,
          campus: String(body.campus || ""),
          level: body.level || "认证导师",
          specialty: body.specialty || "",
          maxCapacity,
          status,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return NextResponse.json({ error: "导师姓名已存在" }, { status: 400 });
      }
      throw e;
    }
    return NextResponse.json({ mentor: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/mentors error:", err);
    return NextResponse.json({ error: "新增导师失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_mentors")) {
      return NextResponse.json({ error: "无权维护导师配置" }, { status: 403 });
    }
    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "缺少导师 ID" }, { status: 400 });
    }
    const existing = await prisma.mentorProfile.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "导师不存在" }, { status: 404 });
    }
    const scopedProjects = getScopedProjects(user);
    if (scopedProjects && !scopedProjects.includes(existing.project)) {
      return NextResponse.json({ error: "无权维护非管辖项目的导师" }, { status: 403 });
    }

    const newName =
      body.name !== undefined ? String(body.name).trim() : existing.name;
    if (body.name !== undefined && !newName) {
      return NextResponse.json({ error: "导师姓名不能为空" }, { status: 400 });
    }
    const newProject =
      body.project !== undefined
        ? String(body.project).trim() || existing.project
        : existing.project;
    if (scopedProjects && !scopedProjects.includes(newProject)) {
      return NextResponse.json({ error: "无权维护非管辖项目的导师" }, { status: 403 });
    }
    const newMaxCapacity =
      body.maxCapacity !== undefined ? Number(body.maxCapacity) : existing.maxCapacity;
    if (!Number.isInteger(newMaxCapacity) || newMaxCapacity < 1 || newMaxCapacity > 20) {
      return NextResponse.json({ error: "带教上限须为 1-20 的整数" }, { status: 400 });
    }
    const newStatus = body.status !== undefined ? String(body.status) : existing.status;
    if (!["可带教", "暂休", "停用"].includes(newStatus)) {
      return NextResponse.json({ error: "导师状态不合法" }, { status: 400 });
    }

    let updated;
    try {
      updated = await prisma.$transaction(async (tx) => {
        const upd = await tx.mentorProfile.update({
          where: { id },
          data: {
            ...(body.name !== undefined ? { name: newName } : {}),
            ...(body.project !== undefined ? { project: newProject } : {}),
            ...(body.campus !== undefined ? { campus: String(body.campus) } : {}),
            ...(body.level !== undefined ? { level: String(body.level) } : {}),
            ...(body.specialty !== undefined ? { specialty: String(body.specialty) } : {}),
            ...(body.maxCapacity !== undefined ? { maxCapacity: newMaxCapacity } : {}),
            ...(body.status !== undefined ? { status: newStatus } : {}),
          },
        });

        // 导师改名时，同步反写其名下新师档案 mentorName 与绑定员工账号姓名
        if (newName && newName !== existing.name) {
          await tx.teacherProfile.updateMany({
            where: { mentorId: id },
            data: { mentorName: newName },
          });
          await tx.user.updateMany({
            where: { mentorProfileId: id },
            data: { name: newName },
          });
        }

        await tx.configAuditLog.create({
          data: {
            operatorName: user.name,
            operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
            summary: `更新导师「${existing.name}」档案（${upd.project}）：姓名→${upd.name}，等级 ${upd.level}，校区 ${upd.campus || "未设"}，带教上限 ${upd.maxCapacity} 人，状态 ${upd.status}`,
          },
        });
        return upd;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return NextResponse.json({ error: "导师姓名已存在" }, { status: 400 });
      }
      throw e;
    }

    return NextResponse.json({ mentor: updated });
  } catch (err) {
    console.error("PATCH /api/mentors error:", err);
    return NextResponse.json({ error: "更新导师信息失败" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_mentors")) {
      return NextResponse.json({ error: "无权删除导师" }, { status: 403 });
    }

    let id = req.nextUrl.searchParams.get("id") || "";
    if (!id) {
      try {
        const body = await req.json();
        id = String(body?.id || "").trim();
      } catch {
        // 空 body 时忽略
      }
    }
    id = id.trim();
    if (!id) {
      return NextResponse.json({ error: "缺少导师 ID" }, { status: 400 });
    }

    const existing = await prisma.mentorProfile.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "导师不存在" }, { status: 404 });
    }
    const scopedProjects = getScopedProjects(user);
    if (scopedProjects && !scopedProjects.includes(existing.project)) {
      return NextResponse.json({ error: "无权删除非管辖项目的导师" }, { status: 403 });
    }

    // 事务内完成：在带新师 / 任意绑定员工账号检查 -> 清理历史 mentorId -> 删除 -> 审计
    const blocked = await prisma.$transaction(async (tx) => {
      const [activeMenteeCount, boundUserCount] = await Promise.all([
        tx.teacherProfile.count({
          where: {
            mentorId: id,
            stage: { in: ["待入职", "岗前培训中", "项目试用期"] },
          },
        }),
        tx.user.count({ where: { mentorProfileId: id } }),
      ]);
      if (activeMenteeCount > 0 || boundUserCount > 0) {
        return true;
      }
      // 历史带教引用清理：保留 mentorName 文本，仅解除 mentorId 外键
      await tx.teacherProfile.updateMany({
        where: { mentorId: id },
        data: { mentorId: null },
      });
      await tx.mentorProfile.delete({ where: { id } });
      await tx.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary: `删除导师「${existing.name}」档案（${existing.project} · ${existing.level}），历史带教关系已自动解除`,
        },
      });
      return false;
    });
    if (blocked) {
      return NextResponse.json(
        { error: "请先解除或转派该导师名下在带新师，并解除全部绑定员工账号后再删除" },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/mentors error:", err);
    return NextResponse.json({ error: "删除导师失败" }, { status: 500 });
  }
}
