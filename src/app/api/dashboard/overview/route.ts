import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSessionUser,
  getScopedProjects,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { getAllowedAnalysisProjects } from "@/lib/teacher-summary-access";
import {
  GLOBAL_SCOPE_ROLES,
  PROJECTS,
  calcTenureDays,
  classifyChurnWindow,
  type RoleKey,
} from "@/lib/domain";
import { businessDate, hasStarted, retentionAt } from "@/lib/retention";
import { validDeparture } from "@/lib/departure";
import { meanConversion } from "@/lib/analytics-engine";
import {
  dualSideAverage,
  dualSideRate,
  resolveAnalyticsPopulation,
  type AnalyticsPopulationTeacher,
} from "@/lib/analytics-population";
import { monthState } from "@/lib/month-report";
import { summarizeFunnelMetrics, type FunnelUnit } from "@/lib/funnel-metrics";
import {
  summarizeHiringTargets,
  summarizeQualityAndRenewal,
  type LeaderTeacher,
} from "@/lib/leader-metrics";
import {
  summarizeDemographics,
  summarizeMonthlyFlow,
  summarizeTenureBuckets,
} from "@/lib/dashboard-insights";
import type { DashboardTeacher } from "@/lib/workbench";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function parseCustomProjects(raw?: string | null): string[] {
  if (!raw) return [...PROJECTS];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .map((item) => String(item || "").trim())
        .filter((item) => item.length > 0);
      if (cleaned.length > 0) return Array.from(new Set(cleaned));
    }
  } catch {
    // 配置损坏时回退默认项目列表。
  }
  return [...PROJECTS];
}

function parseFiscalYear(raw: string | null, fallback: number): number {
  if (!raw || !/^\d{4}$/.test(raw.trim())) return fallback;
  const year = Number(raw.trim());
  return year >= 2020 && year <= 2035 ? year : fallback;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function conversionSampleSize(
  rows: Array<{
    teachingMetrics?: ReadonlyArray<{ period: string; trialConversionRate?: number | null }>;
  }>,
  today: string
): number {
  let count = 0;
  for (const row of rows) {
    const latestClosed = (Array.isArray(row.teachingMetrics) ? row.teachingMetrics : []).find(
      (month) => monthState(month.period, today) === "closed"
    );
    if (
      latestClosed &&
      typeof latestClosed.trialConversionRate === "number" &&
      Number.isFinite(latestClosed.trialConversionRate)
    ) {
      count += 1;
    }
  }
  return count;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: "请先登录。" }, 401);

    if (!userHasPermission(user, "view_analytics")) {
      return json({ error: "无权查看经营看板数据。" }, 403);
    }

    const params = req.nextUrl.searchParams;
    const config = await prisma.systemConfig.findUnique({
      where: { id: "default" },
      select: { projectsJson: true },
    });
    const customProjects = parseCustomProjects(config?.projectsJson);
    const allowedByPermission = getAllowedAnalysisProjects(user, customProjects);
    const globalScoped =
      hasGlobalTeacherScope(user) ||
      (user.roles ?? []).some((role) => (GLOBAL_SCOPE_ROLES as RoleKey[]).includes(role));
    const projectLeadLocked =
      userHasRole(user, "project_manager", "project_supervisor") && !globalScoped;
    const lockedProjects = projectLeadLocked
      ? (getScopedProjects(user) ?? user.projects ?? []).filter(Boolean)
      : allowedByPermission;

    const requestedProject = (params.get("project") || "").trim();
    if (
      requestedProject &&
      requestedProject !== "全部" &&
      !lockedProjects.includes(requestedProject)
    ) {
      return json({ error: "无权查看该项目的看板数据。" }, 403);
    }
    const targetProjects =
      requestedProject && requestedProject !== "全部"
        ? [requestedProject]
        : lockedProjects;
    if (projectLeadLocked && targetProjects.length === 0) {
      return json({ error: "当前账号尚未配置可查看的管辖项目。" }, 403);
    }

    const today = businessDate();
    const fiscalYear = parseFiscalYear(params.get("fiscalYear"), Number(today.slice(0, 4)));
    const cohortId = params.get("cohortId") || "";
    const startDate = params.get("startDate") || "";
    const endDate = params.get("endDate") || "";
    const scope = params.get("scope") || "";
    const unit = (params.get("unit") || "unique_teachers") as FunnelUnit;

    const [teachersRaw, churnsRaw, targets, supportTickets] = await Promise.all([
      targetProjects.length
        ? prisma.teacherProfile.findMany({
            where: { project: { in: targetProjects } },
            include: {
              mentorshipLogs: {
                select: {
                  logType: true,
                  logDate: true,
                  isAlert: true,
                  alertStatus: true,
                },
              },
              enrollments: {
                select: {
                  id: true,
                  cohortId: true,
                  round: true,
                  status: true,
                  actualArrivalDate: true,
                  arrivalSource: true,
                  createdAt: true,
                  updatedAt: true,
                },
                orderBy: { round: "asc" },
              },
              teachingMetrics: { orderBy: { period: "desc" } },
              probationReview: true,
              churnRecord: true,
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
            },
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      targetProjects.length
        ? prisma.churnRecord.findMany({
            where: { project: { in: targetProjects } },
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      prisma.projectAnnualTarget.findMany({
        where: {
          fiscalYear,
          ...(targetProjects.length ? { project: { in: targetProjects } } : {}),
        },
        orderBy: { project: "asc" },
      }),
      targetProjects.length
        ? prisma.teacherSupportTicket.findMany({
            where: { teacher: { project: { in: targetProjects } } },
            select: { status: true },
          })
        : Promise.resolve([]),
    ]);

    const population = resolveAnalyticsPopulation(
      teachersRaw as unknown as Array<AnalyticsPopulationTeacher & (typeof teachersRaw)[number]>,
      { cohortId, startDate, endDate, scope, today }
    );
    const teachers = population.teachers as unknown as typeof teachersRaw;
    const populationIds = new Set(teachers.map((t) => t.id));

    const churns = churnsRaw
      .filter((c) => {
        if (cohortId && cohortId !== "全部") {
          if (!c.teacherId || !populationIds.has(c.teacherId)) return false;
        }
        const refDate = c.onboardDate || c.leaveDate;
        if (startDate && refDate < startDate) return false;
        if (endDate && refDate > endDate) return false;
        return validDeparture(c.onboardDate, c.leaveDate, today);
      })
      .map((c) => {
        const tenureDays = calcTenureDays(c.onboardDate, c.leaveDate);
        return {
          ...c,
          tenureDays,
          churnWindow: classifyChurnWindow(tenureDays),
        };
      });

    const funnel = summarizeFunnelMetrics(teachers as never, {
      today,
      unit,
      cohortId: cohortId || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      guardDualSideSample: true,
    });

    const hiringTargets = summarizeHiringTargets(
      teachers as unknown as LeaderTeacher[],
      targets,
      fiscalYear,
      today,
      requestedProject && requestedProject !== "全部" ? requestedProject : undefined
    );

    const monthlyFlow = summarizeMonthlyFlow(
      teachers as unknown as DashboardTeacher[],
      today
    ).map((row) => ({ ...row, net: row.joined - row.left }));

    const tenureBuckets = summarizeTenureBuckets(
      teachers as unknown as DashboardTeacher[],
      today
    );
    const demographics = summarizeDemographics(
      teachers as unknown as DashboardTeacher[]
    );
    const qualityAndRenewal = summarizeQualityAndRenewal(
      teachers as unknown as LeaderTeacher[],
      today
    );

    const churnWindows = [
      "入职2周内",
      "接替班窗口(15-60天)",
      "试用中后期(61-120天)",
      "转正后(>120天)",
    ].map((window) => ({
      window,
      count: churns.filter((c) => c.churnWindow === window).length,
    }));

    const reasonMap = new Map<string, number>();
    for (const c of churns) {
      const reason =
        (c.leaveReasonSecondary || "").trim() ||
        (c.rawReason || "").trim() ||
        (c.leaveReasonPrimary || "").trim() ||
        "未注明";
      reasonMap.set(reason, (reasonMap.get(reason) ?? 0) + 1);
    }
    const churnReasons = Array.from(reasonMap.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, "zh-CN"))
      .slice(0, 10);

    const comparisonProjects =
      targetProjects.length > 0
        ? targetProjects
        : Array.from(new Set(teachers.map((t) => t.project).filter(Boolean)));
    const projectComparison = comparisonProjects.map((project) => {
      const rows = teachers.filter((t) => t.project === project);
      const onboarded = rows.filter((t) => hasStarted(t, today));
      const regularized = onboarded.filter((t) => t.stage === "独立阶段").length;
      const shortWindow = retentionAt(onboarded, 90, today);
      const shortChurnRate = dualSideRate(shortWindow.left, shortWindow.sample, shortWindow.lossRate);
      const retention90Rate = shortChurnRate === null ? null : round1(100 - shortChurnRate);
      const target = targets.find((t) => t.project === project);
      const projectHiring = summarizeHiringTargets(
        rows as unknown as LeaderTeacher[],
        target ? [target] : [],
        fiscalYear,
        today,
        project
      );
      const projectHiringRow = projectHiring.projects[0] ?? null;
      const onboardedRate = dualSideRate(
        onboarded.length,
        rows.length,
        rows.length ? round1((onboarded.length / rows.length) * 100) : null
      );
      const regularizeRate = dualSideRate(
        regularized,
        onboarded.length,
        onboarded.length ? round1((regularized / onboarded.length) * 100) : null
      );
      const avgConversion = dualSideAverage(
        conversionSampleSize(rows, today),
        meanConversion(rows as never)
      );
      const hiringAchieveRate = dualSideRate(
        projectHiringRow?.actualOnboarded ?? 0,
        rows.length,
        projectHiringRow?.achieveRate ?? null
      );
      return {
        project,
        total: rows.length,
        onboarded: onboarded.length,
        regularized,
        onboardedRate,
        regularizeRate,
        regRate: regularizeRate,
        shortChurnRate,
        retention90Rate,
        avgConversion,
        hiringTarget: projectHiringRow?.targetCount ?? target?.hiringTargetCount ?? 0,
        actualOnboarded: projectHiringRow?.actualOnboarded ?? 0,
        hiringGap: projectHiringRow?.gap ?? 0,
        hiringAchieveRate,
        metrics: {
          onboardedRate,
          regularizeRate,
          shortChurnRate,
          retention90Rate,
          hiringAchieveRate,
        },
      };
    });

    const pendingProbationApprovals = teachers.filter((t) =>
      ["待主管审批", "待复核"].includes(String(t.probationReview?.status || ""))
    ).length;
    const pendingMentorAlerts = teachers.reduce(
      (sum, t) =>
        sum +
        (t.mentorshipLogs ?? []).filter(
          (log) =>
            log.logType !== "新师自打卡" &&
            log.isAlert &&
            log.alertStatus === "待处理"
        ).length,
      0
    );
    const unassignedMentors = teachers.filter(
      (t) =>
        ["岗前培训中", "项目试用期"].includes(t.stage) &&
        !t.mentorId &&
        !t.churnRecord
    ).length;
    const pendingOnboarding = teachers.filter((t) => t.stage === "待入职").length;
    const pendingSupportTickets = supportTickets.filter(
      (ticket) => ticket.status === "待跟进"
    ).length;
    const todoCounts = {
      pendingProbationApprovals,
      pendingMentorAlerts,
      unassignedMentors,
      pendingOnboarding,
      pendingSupportTickets,
      total:
        pendingProbationApprovals +
        pendingMentorAlerts +
        unassignedMentors +
        pendingOnboarding +
        pendingSupportTickets,
    };

    return json({
      asOf: today,
      fiscalYear,
      project:
        requestedProject && requestedProject !== "全部" ? requestedProject : "全部",
      allowedProjects: lockedProjects,
      targetProjects,
      isProjectLocked: projectLeadLocked,
      filters: {
        project: requestedProject || "全部",
        cohortId: cohortId || "全部",
        startDate: startDate || null,
        endDate: endDate || null,
        scope: scope || null,
        unit,
      },
      funnel,
      hiringTargets,
      targets: hiringTargets.projects,
      monthlyFlow,
      tenureBuckets,
      qualityAndRenewal,
      quality: qualityAndRenewal.quality,
      renewal: qualityAndRenewal.renewal,
      demographics,
      churnWindows,
      churnReasons,
      projectComparison,
      todoCounts,
      todos: todoCounts,
    });
  } catch (err) {
    console.error("GET /api/dashboard/overview error:", err);
    return json({ error: "获取经营看板数据失败，请稍后重试。" }, 500);
  }
}
