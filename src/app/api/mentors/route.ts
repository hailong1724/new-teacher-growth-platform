import { verifiedRoster } from "@/lib/offer-withdrawal-service";
import { mentorDirectory } from "@/lib/formal-mentorship";
import { activeMentorStages, activeTrainees, lockMentors, MentorConflict } from "@/lib/mentor-capacity";
import { supervisionDelay } from "@/lib/workbench";
import { businessDate, hasStarted } from "@/lib/retention";
import { meanConversion } from "@/lib/analytics-engine";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getScopedProjects, getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
import {
  ROLES,
  calcTenureDays,
  getMentorOverdueThresholdDays,
  resolveDynamicOnboardWeeks,
} from "@/lib/domain";
import { buildStaffGrowthExtras } from "@/lib/teacher-growth-board";
import { displayInspectionConclusionLabel } from "@/lib/ui-copy";

export async function GET(req: NextRequest) {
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
    const ownId = userHasRole(user, "new_teacher") ? user.teacherProfileId : null;
    const canViewQualityDetail = userHasPermission(
      user,
      "view_quality_inspection_detail"
    );
    const mentorWhere = scopedProjects ? { project: { in: scopedProjects } } : undefined;
    const unassignedWhere = {
      stage: { in: activeMentorStages },
      churnRecord: null,
      ...(ownId ? { id: { not: ownId } } : {}),
      mentorId: null,
      ...(scopedProjects ? { project: { in: scopedProjects } } : {}),
    };

    const logsPageRaw = Number.parseInt(req.nextUrl.searchParams.get("logsPage") || "1", 10);
    const logsPage = Number.isFinite(logsPageRaw) && logsPageRaw >= 1 ? logsPageRaw : 1;
    const logsPageSizeRaw = Number.parseInt(
      req.nextUrl.searchParams.get("logsPageSize") || "20",
      10
    );
    const logsPageSize = Number.isFinite(logsPageSizeRaw)
      ? Math.min(100, Math.max(1, logsPageSizeRaw))
      : 20;
    const logsWhere = {
      ...(scopedProjects ? { teacher: { project: { in: scopedProjects } } } : {}),
      ...(ownId ? { teacherId: { not: ownId } } : {}),
    };

    const canViewAlerts =
      userHasPermission(user, "manage_mentors") ||
      userHasPermission(user, "approve_probation") ||
      userHasPermission(user, "record_mentorship");
    const canViewAssignOps = userHasPermission(user, "manage_mentors");

    const [mentors, unassignedTeachers, assignmentLogs, assignmentLogsTotal, pendingAlertLogs, config] =
      await Promise.all([
        prisma.mentorProfile.findMany({
          where: mentorWhere,
          include: {
            teachers: {
              include: {
                assignmentLogs: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { id: true, createdAt: true } },
                handoffReceipts: { select: { actorId: true, mentorId: true, assignmentId: true } },
                mentorshipLogs: {
                  where: { logType: { not: "新师自打卡" } },
                  orderBy: { logDate: "desc" },
                  take: 20,
                  include: { templateVersion: { include: { family: true } } },
                },
                qualityInspectionRecords: {
                  orderBy: { createdAt: "desc" },
                  include: {
                    session: {
                      include: {
                        templateVersion: { include: { family: true } },
                      },
                    },
                  },
                },
                teachingMetrics: { orderBy: { period: "desc" }, select: {period:true,trialConversionRate:true} },
                preService: true,
                churnRecord: true,
                _count: {
                  select: {
                    mentorshipLogs: { where: { logType: { not: "新师自打卡" } } },
                  },
                },
              },
            },
          },
          orderBy: { name: "asc" },
        }),
        prisma.teacherProfile.findMany({
          where: unassignedWhere,
          include: {
            preService: true,
            cohort: { select: { id: true, name: true, mode: true, status: true } },
          },
          orderBy: { updatedAt: "desc" },
        }),
        canViewAssignOps
          ? prisma.mentorAssignmentLog.findMany({
              where: logsWhere,
              include: { teacher: { select: { name: true, project: true } } },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              skip: (logsPage - 1) * logsPageSize,
              take: logsPageSize,
            })
          : Promise.resolve([]),
        canViewAssignOps ? prisma.mentorAssignmentLog.count({ where: logsWhere }) : Promise.resolve(0),
        canViewAlerts
          ? prisma.mentorshipLog.findMany({
              where: {
                isAlert: true,
                alertStatus: "待处理",
                ...logsWhere,
              },
              select: {
                id: true,
                logType: true,
                courseLevel: true,
                assistType: true,
                autoAlertReason: true,
                improvements: true,
                strengths: true,
                authorName: true,
                logDate: true,
                teacher: {
                  select: { id: true, name: true, project: true, mentorName: true, onboardDate: true, stage: true },
                },
              },
              orderBy: { createdAt: "desc" },
            })
          : Promise.resolve([]),
        prisma.systemConfig.findUnique({ where: { id: "default" } }),
      ]);

    const mentorOverdueDays = config?.mentorOverdueDays ?? 7;
    const mentorOverdueDaysLate = config?.mentorOverdueDaysLate ?? 14;
    const today = businessDate();

    const directory = await mentorDirectory(prisma, mentors.map(m => m.id));
    const enrichedMentors = mentors.map((m) => {
      const linked = directory.get(m.id);
      const onlineProjects = linked?.projects.filter(p => !scopedProjects || scopedProjects.includes(p)) ?? [];
      const allActiveMentees = m.teachers.filter((t) =>
        activeMentorStages.includes(t.stage)
      );
      const visibleTeachers = m.teachers.filter((t) => {
        if (ownId && t.id === ownId) return false;
        if (scopedProjects && !scopedProjects.includes(t.project)) return false;
        return true;
      });
      const activeMentees = visibleTeachers.filter((t) =>
        activeMentorStages.includes(t.stage)
      );
      const regularized = visibleTeachers.filter((t) => t.stage === "独立阶段");
      const churned = visibleTeachers.filter((t) =>
        ["短期离职", "常规离职", "试用期淘汰"].includes(t.stage)
      );
      const finished = regularized.length + churned.length;

      // 两段式督办频率：前 4 周用 mentorOverdueDays，第 5 周起用 mentorOverdueDaysLate
      const overdueMentees = activeMentees
        .filter((t) => t.stage === "项目试用期" && !t.churnRecord && hasStarted(t, today))
        .filter((t) => {
          const weeks = resolveDynamicOnboardWeeks(t);
          return supervisionDelay(t.mentorshipLogs[0]?.logDate, weeks, mentorOverdueDays, mentorOverdueDaysLate, today);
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

      const avgConversion = meanConversion(visibleTeachers, today);

      return {
        id: m.id,
        name: m.name,
        project: m.project,
        campus: m.campus || "",
        level: m.level,
        specialty: m.specialty,
        maxCapacity: m.maxCapacity,
        status: m.status,
        onlineProjects,
        activeCount: allActiveMentees.length,
        activeMentees: activeMentees.map((t) => {
          const staffExtras = buildStaffGrowthExtras(
            {
              id: t.id,
              mentorshipLogs: t.mentorshipLogs as never,
              qualityInspectionRecords: t.qualityInspectionRecords as never,
            },
            {
              includeQualityInspectionDetail: canViewQualityDetail,
              includePushedQualitySummary: true,
            }
          );
          const nonAbsentInspections = staffExtras.qualityInspectionRecords
            .filter(
              (r) =>
                r.rowStatus !== "absent" &&
                displayInspectionConclusionLabel(r.conclusion) !== "请假"
            )
            .sort((a, b) =>
              (b.inspectionDate || "").localeCompare(a.inspectionDate || "")
            );
          const latestInsp = nonAbsentInspections[0] ?? null;
          const isPotentialModel =
            canViewQualityDetail &&
            latestInsp?.detailLevel === "full" &&
            displayInspectionConclusionLabel(latestInsp.conclusion) === "通过" &&
            typeof latestInsp.scorePct === "number" &&
            latestInsp.scorePct >= 90;
          const validCaps = staffExtras.capabilityProfile.filter(
            (c) =>
              c.sampleCount > 0 &&
              typeof c.avgPct === "number" &&
              Number.isFinite(c.avgPct)
          );
          const topStrengthCapabilities = validCaps
            .filter((c) => (c.avgPct as number) >= 80)
            .sort((a, b) => (b.avgPct as number) - (a.avgPct as number))
            .slice(0, 2)
            .map((c) => c.shortLabel || c.label);
          const topFocusCapabilities = validCaps
            .filter((c) => (c.avgPct as number) < 80)
            .sort((a, b) => (a.avgPct as number) - (b.avgPct as number))
            .slice(0, 2)
            .map((c) => c.shortLabel || c.label);
          return {
            id: t.id,
            name: t.name,
            project: t.project,
            targetCampus: t.targetCampus,
            stage: t.stage,
            onboardDate: t.onboardDate ?? null,
            mentorshipLogCount: t._count.mentorshipLogs,
            mentoringStartDate: t.assignmentLogs[0]?.createdAt
              ? businessDate(t.assignmentLogs[0].createdAt)
              : null,
            halfYearStatus: !hasStarted(t, today)
              ? "待入职"
              : calcTenureDays(t.onboardDate, today) >= 180
                ? "已满半年"
                : "半年内",
            latestConversionRate: meanConversion([t], today),
            handoffStatus: !onlineProjects.includes(t.project) || linked?.ownTeacherId === t.id ? "身份待关联"
              : t.handoffReceipts.some(r => r.mentorId === m.id && r.actorId === linked?.userId &&
                  r.assignmentId === (t.assignmentLogs[0]?.id ?? "")) ? "已签收" : "待签收",
            onboardWeeks: resolveDynamicOnboardWeeks(t),
            lastLogDate: t.mentorshipLogs[0]?.logDate || "暂无",
            latestInspectionConclusion: latestInsp
              ? displayInspectionConclusionLabel(latestInsp.conclusion)
              : null,
            latestInspectionDate: latestInsp?.inspectionDate || null,
            inspectionCount: staffExtras.qualityInspectionRecords.length,
            isPotentialModel,
            topStrengthCapabilities,
            topFocusCapabilities,
          };
        }),
        overdueMentees,
        totalMentored: visibleTeachers.length,
        regularizedCount: regularized.length,
        churnedCount: churned.length,
        regularizationRate: finished ? Math.round((regularized.length / finished) * 100) : null,
        avgConversion,
      };
    });

    return NextResponse.json({
      mentors: enrichedMentors,
      unassignedTeachers: (await verifiedRoster(prisma, unassignedTeachers)).map(t => ({
        id: t.id,
        name: t.name,
        project: t.project,
        cohort: t.cohort,
        targetCampus: t.targetCampus,
        classRole: t.classRole,
        stage: t.stage,
        started: hasStarted({ ...t, churnRecord: null }, today),
        finalDecisionNote: "",
        preService: canViewAssignOps && t.preService ? { first4WeeksFocus: t.preService.first4WeeksFocus } : null,
      })),
      assignmentLogs,
      assignmentLogsTotal,
      assignmentLogsPage: logsPage,
      assignmentLogsPageSize: logsPageSize,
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
    if (!["可带教", "暂停带教", "暂休", "停用"].includes(status)) {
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
    if (!["可带教", "暂停带教", "暂休", "停用"].includes(newStatus)) {
      return NextResponse.json({ error: "导师状态不合法" }, { status: 400 });
    }

    let updated;
    try {
      updated = await prisma.$transaction(async (tx) => {
        await lockMentors(tx, id);
        if (body.maxCapacity !== undefined && newMaxCapacity < await activeTrainees(tx, id)) {
          throw new MentorConflict("带教上限不能低于当前在带人数，请先改派部分新师。");
        }
        const upd = await tx.mentorProfile.update({
          where: { id, updatedAt: existing.updatedAt },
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
    if (err instanceof MentorConflict) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034", "P2028"].includes(err.code))
      return NextResponse.json({ error: "导师资料已变化，请刷新后重试。" }, { status: 409 });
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
      await lockMentors(tx, id);
      const [activeMenteeCount, boundUserCount] = await Promise.all([
        activeTrainees(tx, id),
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
      await tx.mentorProfile.delete({ where: { id, updatedAt: existing.updatedAt } });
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
    if (err instanceof MentorConflict) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034", "P2028"].includes(err.code))
      return NextResponse.json({ error: "导师资料已变化，请刷新后重试。" }, { status: 409 });
    console.error("DELETE /api/mentors error:", err);
    return NextResponse.json({ error: "删除导师失败" }, { status: 500 });
  }
}
