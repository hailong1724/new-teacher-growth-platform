import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getSessionUser,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import {
  getAllowedAnalysisProjects,
} from "@/lib/teacher-summary-access";
import { PROJECTS, ROLES } from "@/lib/domain";
import { businessDate } from "@/lib/retention";

const TARGET_EDIT_ROLES = [
  "principal",
  "director",
  "teaching_center_mgr",
  "hr_lead",
  "project_manager",
] as const;

const RATE_FIELDS = [
  "targetOnboardRate",
  "targetRetention90",
  "targetChurnRate",
  "yoyRetention90",
  "yoyRenewalRate",
  "prevMonthRetention90",
] as const;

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
    // 配置损坏时按默认项目列表回退，保持旧数据可用。
  }
  return [...PROJECTS];
}

function canEditTargets(user: Awaited<ReturnType<typeof getSessionUser>>): boolean {
  return Boolean(
    user &&
      userHasPermission(user, "view_analytics") &&
      userHasRole(user, ...TARGET_EDIT_ROLES)
  );
}

function parseFiscalYear(raw: unknown, fallback?: number): number | null {
  if (raw === undefined || raw === null || raw === "") {
    return typeof fallback === "number" &&
      Number.isInteger(fallback) &&
      fallback >= 2020 &&
      fallback <= 2035
      ? fallback
      : null;
  }
  const value =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && /^\d{4}$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;
  if (!Number.isInteger(value) || value < 2020 || value > 2035) return null;
  return value;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: "请先登录。" }, 401);
    if (!userHasPermission(user, "view_analytics")) {
      return json({ error: "无权查看年度项目目标。" }, 403);
    }

    const config = await prisma.systemConfig.findUnique({
      where: { id: "default" },
      select: { projectsJson: true },
    });
    const customProjects = parseCustomProjects(config?.projectsJson);
    const allowedProjects = getAllowedAnalysisProjects(user, customProjects);

    const searchParams = req.nextUrl.searchParams;
    const defaultYear = Number(businessDate().slice(0, 4));
    const fiscalYear = parseFiscalYear(searchParams.get("fiscalYear"), defaultYear);
    if (fiscalYear === null) {
      return json({ error: "请填写 2020 至 2035 之间的年度。" }, 400);
    }

    const requestedProject = (searchParams.get("project") || "").trim();
    if (
      requestedProject &&
      requestedProject !== "全部" &&
      !allowedProjects.includes(requestedProject)
    ) {
      return json({ error: "无权查看该项目的年度目标。" }, 403);
    }
    const projectFilter =
      requestedProject && requestedProject !== "全部" ? requestedProject : null;
    const targetProjects = projectFilter
      ? allowedProjects.filter((project) => project === projectFilter)
      : allowedProjects;

    const targets = targetProjects.length
      ? await prisma.projectAnnualTarget.findMany({
          where: {
            fiscalYear,
            project: { in: targetProjects },
          },
          orderBy: { project: "asc" },
        })
      : [];

    return json({
      fiscalYear,
      targets,
      canEditTargets: canEditTargets(user),
      allowedProjects,
    });
  } catch (err) {
    console.error("GET /api/dashboard/targets error:", err);
    return json({ error: "获取年度项目目标失败" }, 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: "请先登录。" }, 401);
    if (
      !userHasPermission(user, "view_analytics") ||
      !userHasRole(user, ...TARGET_EDIT_ROLES)
    ) {
      return json({ error: "当前账号无权维护年度项目目标。" }, 403);
    }

    let body: Record<string, unknown>;
    try {
      const parsed = (await req.json()) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return json({ error: "提交内容无法识别，请刷新页面后重试。" }, 400);
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return json({ error: "提交内容无法识别，请刷新页面后重试。" }, 400);
    }

    const config = await prisma.systemConfig.findUnique({
      where: { id: "default" },
      select: { projectsJson: true },
    });
    const customProjects = parseCustomProjects(config?.projectsJson);
    const allowedProjects = getAllowedAnalysisProjects(user, customProjects);

    const project = typeof body.project === "string" ? body.project.trim() : "";
    if (!project) {
      return json({ error: "请选择要维护的项目。" }, 400);
    }
    if (!allowedProjects.includes(project)) {
      return json({ error: "无权维护该项目的年度目标。" }, 403);
    }

    const fiscalYear = parseFiscalYear(body.fiscalYear);
    if (fiscalYear === null) {
      return json({ error: "请填写 2020 至 2035 之间的年度。" }, 400);
    }
    if (
      typeof body.hiringTargetCount !== "number" ||
      !Number.isInteger(body.hiringTargetCount) ||
      body.hiringTargetCount < 0 ||
      body.hiringTargetCount > 2147483647
    ) {
      return json({ error: "招聘目标人数应为非负整数。" }, 400);
    }
    if (
      typeof body.currentStagePlanPct !== "number" ||
      !Number.isInteger(body.currentStagePlanPct) ||
      body.currentStagePlanPct < 0 ||
      body.currentStagePlanPct > 100
    ) {
      return json({ error: "当前阶段计划进度应为 0 至 100 的整数。" }, 400);
    }

    const updates: Record<string, number | string | null> = {
      hiringTargetCount: body.hiringTargetCount,
      currentStagePlanPct: body.currentStagePlanPct,
    };

    for (const field of RATE_FIELDS) {
      if (!(field in body) || body[field] === undefined) continue;
      const value = body[field];
      if (value === null) {
        updates[field] = null;
        continue;
      }
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 100
      ) {
        return json({ error: "各项比率应为 0 至 100 之间的数字，或留空。" }, 400);
      }
      updates[field] = value;
    }

    if ("yoyOnboardCount" in body && body.yoyOnboardCount !== undefined) {
      const value = body.yoyOnboardCount;
      if (value === null) {
        updates.yoyOnboardCount = null;
      } else if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 2147483647
      ) {
        return json({ error: "去年同期入职人数应为非负整数，或留空。" }, 400);
      } else {
        updates.yoyOnboardCount = value;
      }
    }

    if ("prevPeriodLabel" in body && body.prevPeriodLabel !== undefined) {
      if (typeof body.prevPeriodLabel !== "string") {
        return json({ error: "环比周期应为文本。" }, 400);
      }
      const label = body.prevPeriodLabel.trim();
      if (label.length > 40) {
        return json({ error: "环比周期不能超过 40 字。" }, 400);
      }
      updates.prevPeriodLabel = label;
    }

    let expectedUpdatedAt: number | null = null;
    if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== null && body.expectedUpdatedAt !== "") {
      if (typeof body.expectedUpdatedAt !== "string") {
        return json({ error: "目标记录版本格式不正确，请刷新后重试。" }, 400);
      }
      const parsedTime = new Date(body.expectedUpdatedAt).getTime();
      if (!Number.isFinite(parsedTime)) {
        return json({ error: "目标记录版本格式不正确，请刷新后重试。" }, 400);
      }
      expectedUpdatedAt = parsedTime;
    }

    const operatorRole = user.roles
      .map((role) => ROLES[role]?.shortLabel || role)
      .join("/");

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.projectAnnualTarget.findUnique({
        where: { project_fiscalYear: { project, fiscalYear } },
        select: { id: true, updatedAt: true },
      });
      // updatedBy 由会话身份写入，绝不采用客户端提交的值。
      let saved;
      if (existing) {
        if (
          expectedUpdatedAt !== null &&
          existing.updatedAt.getTime() !== expectedUpdatedAt
        ) {
          return { conflict: true as const };
        }
        const matchTime =
          expectedUpdatedAt !== null ? new Date(expectedUpdatedAt) : existing.updatedAt;
        const updated = await tx.projectAnnualTarget.updateMany({
          where: {
            id: existing.id,
            updatedAt: matchTime,
          },
          data: {
            ...(updates as Prisma.ProjectAnnualTargetUncheckedUpdateInput),
            updatedBy: user.name,
          },
        });
        if (updated.count === 0) {
          return { conflict: true as const };
        }
        saved = await tx.projectAnnualTarget.findUniqueOrThrow({
          where: { id: existing.id },
        });
      } else {
        if (expectedUpdatedAt !== null) {
          return { conflict: true as const };
        }
        saved = await tx.projectAnnualTarget.create({
          data: {
            project,
            fiscalYear,
            ...(updates as Omit<Prisma.ProjectAnnualTargetUncheckedCreateInput, "project" | "fiscalYear">),
            updatedBy: user.name,
          },
        });
      }
      await tx.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole,
          summary: `更新 ${project} ${fiscalYear} 年度目标配置`,
        },
      });
      return { saved };
    });

    if ("conflict" in result) {
      return json({ error: "目标配置已被其他人更新，请刷新后重新核对。" }, 409);
    }
    return json({ success: true, target: result.saved });
  } catch (err) {
    console.error("PUT /api/dashboard/targets error:", err);
    return json({ error: "保存年度项目目标失败，请稍后重试。" }, 500);
  }
}
