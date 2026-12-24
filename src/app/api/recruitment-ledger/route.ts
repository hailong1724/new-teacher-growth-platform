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
import { GLOBAL_SCOPE_ROLES, PROJECTS, type RoleKey } from "@/lib/domain";
import { businessDate } from "@/lib/retention";
import {
  buildCohortReconciliationLedger,
  buildGapEnrollmentPlan,
  type LedgerCohortInput,
  type PlanningTeacherInput,
} from "@/lib/recruitment-planning";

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

/**
 * GET /api/recruitment-ledger?project=...&fiscalYear=...
 * 岗位缺口反推参培测算 + 期次 × 项目招培对账台账。
 * 权限与项目范围与经营看板总览保持一致；档案字段最小化返回，不含联系方式与测评原始分。
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: "请先登录。" }, 401);

    if (!userHasPermission(user, "view_analytics")) {
      return json({ error: "无权查看招培测算数据。" }, 403);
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
      return json({ error: "无权查看该项目的招培测算数据。" }, 403);
    }
    const targetProjects =
      requestedProject && requestedProject !== "全部"
        ? [requestedProject]
        : lockedProjects;
    if (targetProjects.length === 0) {
      return json({ error: "当前账号尚未配置可查看的管辖项目。" }, 403);
    }

    const today = businessDate();
    const fiscalYear = parseFiscalYear(params.get("fiscalYear"), Number(today.slice(0, 4)));

    const [cohortsRaw, teachersRaw, targets] = await Promise.all([
      prisma.cohort.findMany({
        where: {
          OR: [
            { enrollments: { some: { teacher: { project: { in: targetProjects } } } } },
            { teachers: { some: { project: { in: targetProjects } } } },
          ],
        },
        orderBy: [{ startDate: "desc" }, { name: "desc" }],
        select: {
          id: true,
          name: true,
          startDate: true,
          endDate: true,
          status: true,
          mode: true,
          projectsJson: true,
        },
      }),
      prisma.teacherProfile.findMany({
        where: { project: { in: targetProjects } },
        select: {
          id: true,
          name: true,
          project: true,
          stage: true,
          cohortId: true,
          campStatus: true,
          trainingRound: true,
          onboardDate: true,
          poolExitDate: true,
          finalDecisionStatus: true,
          enrollments: {
            select: {
              id: true,
              cohortId: true,
              round: true,
              status: true,
              actualArrivalDate: true,
              createdAt: true,
            },
            orderBy: { round: "asc" },
          },
          finalExams: {
            select: { round: true, cohortId: true, result: true, grade: true },
            orderBy: { createdAt: "asc" },
          },
          admissionApprovals: {
            select: { round: true, enrollmentId: true, gate: true, decision: true },
            orderBy: { createdAt: "asc" },
          },
          careerEvents: {
            select: { kind: true, occurredOn: true },
            orderBy: { id: "asc" },
          },
          churnRecord: { select: { leaveDate: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.projectAnnualTarget.findMany({
        where: {
          fiscalYear,
          project: { in: targetProjects },
        },
        orderBy: { project: "asc" },
      }),
    ]);

    const teachers = teachersRaw as unknown as PlanningTeacherInput[];
    const cohorts = cohortsRaw as unknown as LedgerCohortInput[];

    const gapPlan = buildGapEnrollmentPlan({
      projects: targetProjects,
      teachers,
      targets,
      fiscalYear,
      today,
    });
    const ledger = buildCohortReconciliationLedger({ cohorts, teachers });

    return json({
      fiscalYear,
      asOf: today,
      projects: targetProjects,
      gapPlan,
      ledger,
      qualityChecks: ledger.qualityChecks,
    });
  } catch (err) {
    console.error("GET /api/recruitment-ledger error:", err);
    return json({ error: "获取招培测算数据失败，请稍后重试。" }, 500);
  }
}
