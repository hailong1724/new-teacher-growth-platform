import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { PROJECTS, ROLES } from "@/lib/domain";

function parseProjects(raw?: string | null): string[] {
  if (!raw) return [...PROJECTS];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .map((x) => String(x || "").trim())
        .filter((x) => x.length > 0);
      if (cleaned.length > 0) return Array.from(new Set(cleaned));
    }
  } catch {
    // ignore malformed json
  }
  return [...PROJECTS];
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export async function GET() {
  try {
    const [config, cohorts, auditLogs] = await Promise.all([
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
      prisma.cohort.findMany({ orderBy: { startDate: "desc" } }),
      prisma.configAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 15 }),
    ]);
    const projects = parseProjects(config?.projectsJson);
    return NextResponse.json({
      config: {
        id: config?.id ?? "default",
        mentorWeight: config?.mentorWeight ?? 60,
        businessWeight: config?.businessWeight ?? 20,
        dailyWeight: config?.dailyWeight ?? 20,
        pointsThreshold: config?.pointsThreshold ?? 50,
        shortChurnDays: config?.shortChurnDays ?? 90,
        mentorOverdueDays: config?.mentorOverdueDays ?? 7,
        projects,
      },
      projects,
      cohorts,
      auditLogs,
    });
  } catch (err) {
    console.error("GET /api/config error:", err);
    return NextResponse.json({ error: "获取配置失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!userHasPermission(user, "manage_config") || !user) {
      return NextResponse.json(
        { error: "当前账号无权修改系统配置与业务字典" },
        { status: 403 }
      );
    }

    const existing = await prisma.systemConfig.findUnique({ where: { id: "default" } });
    const body = await req.json();
    const mentorWeight = Number(body.mentorWeight ?? existing?.mentorWeight ?? 60);
    const businessWeight = Number(body.businessWeight ?? existing?.businessWeight ?? 20);
    const dailyWeight = Number(body.dailyWeight ?? existing?.dailyWeight ?? 20);
    if (mentorWeight + businessWeight + dailyWeight !== 100) {
      return NextResponse.json({ error: "三项评价权重之和必须等于 100%" }, { status: 400 });
    }

    const pointsThreshold = clampInt(
      body.pointsThreshold,
      existing?.pointsThreshold ?? 50,
      1,
      55
    );
    const shortChurnDays = clampInt(
      body.shortChurnDays,
      existing?.shortChurnDays ?? 90,
      7,
      365
    );
    const mentorOverdueDays = clampInt(
      body.mentorOverdueDays,
      existing?.mentorOverdueDays ?? 7,
      1,
      60
    );

    let nextProjects = parseProjects(existing?.projectsJson);
    if (Array.isArray(body.projects)) {
      const cleaned = Array.from(
        new Set(
          (body.projects as unknown[])
            .map((x) => String(x || "").trim())
            .filter((x) => x.length > 0)
        )
      );
      if (cleaned.length === 0) {
        return NextResponse.json({ error: "业务项目至少需保留一个项目" }, { status: 400 });
      }
      nextProjects = cleaned;
    }

    const projectsJson = JSON.stringify(nextProjects);

    const updated = await prisma.systemConfig.upsert({
      where: { id: "default" },
      update: {
        mentorWeight,
        businessWeight,
        dailyWeight,
        pointsThreshold,
        shortChurnDays,
        mentorOverdueDays,
        projectsJson,
      },
      create: {
        id: "default",
        mentorWeight,
        businessWeight,
        dailyWeight,
        pointsThreshold,
        shortChurnDays,
        mentorOverdueDays,
        projectsJson,
      },
    });

    await prisma.configAuditLog.create({
      data: {
        operatorName: user.name,
        operatorRole: ROLES[user.role]?.shortLabel || user.role,
        summary: `调整权重为 ${mentorWeight}%/${businessWeight}%/${dailyWeight}%，积分线 ${pointsThreshold} 分，短离 ${shortChurnDays} 天，导师督办 ${mentorOverdueDays} 天，业务项目 ${nextProjects.length} 个`,
      },
    });

    return NextResponse.json({
      config: { ...updated, projects: nextProjects },
      projects: nextProjects,
    });
  } catch (err) {
    console.error("PATCH /api/config error:", err);
    return NextResponse.json({ error: "更新配置失败" }, { status: 500 });
  }
}
