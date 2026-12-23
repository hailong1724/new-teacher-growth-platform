import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { CAMPUSES, DRAW_GROUPS, PROJECTS, ROLES, parseStringListJson, parseWebhookEvents } from "@/lib/domain";
import { normalizeModuleFlags, parseModuleFlags } from "@/lib/module-flags";

function parseCampuses(raw?: string | null): string[] {
  if (!raw) return [...CAMPUSES];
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
  return [...CAMPUSES];
}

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

// Next.js 路由文件不允许额外运行时导出：纯校验函数放在 lib，这里仅做类型转出。
export type { TeachingResourceItem } from "@/lib/growth-assistant";
import {
  parseTeachingResources,
  validateTeachingResources,
  type TeachingResourceItem,
} from "@/lib/growth-assistant";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }

    const canManageConfig = userHasPermission(user, "manage_config");
    const canSeeConfigAudit =
      canManageConfig || userHasPermission(user, "view_audit_logs");

    const [config, flagsRow, cohorts, templates, auditLogs, webhookLogs, configAuditTotal, webhookLogsTotal] = await Promise.all([
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
      prisma.systemConfig.findUnique({ where: { id: "module_flags" } }),
      prisma.cohort.findMany({ include: { template: true }, orderBy: { startDate: "desc" } }),
      prisma.preServiceTemplate.findMany({
        include: { _count: { select: { cohorts: true } } },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      }),
      canSeeConfigAudit
        ? prisma.configAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 15 })
        : Promise.resolve([]),
      canManageConfig
        ? prisma.webhookDeliveryLog.findMany({ orderBy: { createdAt: "desc" }, take: 15 })
        : Promise.resolve([]),
      canSeeConfigAudit ? prisma.configAuditLog.count() : Promise.resolve(0),
      canManageConfig ? prisma.webhookDeliveryLog.count() : Promise.resolve(0),
    ]);
    const projects = parseProjects(config?.projectsJson);
    const campuses = parseCampuses(config?.campusesJson);
    const drawGroups = (() => {
      const list = parseStringListJson(config?.drawGroupsJson);
      return list.length > 0 ? list : [...DRAW_GROUPS];
    })();
    const webhookEvents = parseWebhookEvents(config?.webhookEventsJson);
    const teachingResources = parseTeachingResources(config?.teachingResourcesJson);
    const moduleFlags = parseModuleFlags(flagsRow?.teachingResourcesJson);
    return NextResponse.json({
      config: {
        id: config?.id ?? "default",
        mentorWeight: config?.mentorWeight ?? 60,
        businessWeight: config?.businessWeight ?? 20,
        dailyWeight: config?.dailyWeight ?? 20,
        pointsThreshold: config?.pointsThreshold ?? 50,
        shortChurnDays: config?.shortChurnDays ?? 90,
        mentorOverdueDays: config?.mentorOverdueDays ?? 7,
        mentorOverdueDaysLate: config?.mentorOverdueDaysLate ?? 14,
        maxRetrainRounds: config?.maxRetrainRounds ?? 1,
        projects,
        campuses,
        drawGroups,
        webhookEnabled: config?.webhookEnabled ?? false,
        webhookPlatform: config?.webhookPlatform ?? "wecom",
        webhookUrl: canManageConfig ? (config?.webhookUrl ?? "") : "",
        webhookEvents,
        teachingResources,
      },
      projects,
      campuses,
      drawGroups,
      teachingResources,
      moduleFlags,
      cohorts: cohorts.map((c) => ({
        ...c,
        projects: parseStringListJson(c.projectsJson),
      })),
      templates,
      auditLogs,
      webhookLogs,
      configAuditTotal,
      webhookLogsTotal,
    });
  } catch (err) {
    console.error("GET /api/config error:", err);
    return NextResponse.json({ error: "获取配置失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_config")) {
      return NextResponse.json(
        { error: "当前账号无权修改系统配置与业务字典" },
        { status: 403 }
      );
    }

    const [existing, flagsRow] = await Promise.all([
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
      prisma.systemConfig.findUnique({ where: { id: "module_flags" } }),
    ]);
    const body = await req.json();
    const moduleFlagsProvided = body.moduleFlags !== undefined;
    const onlyModuleFlags =
      moduleFlagsProvided &&
      body !== null &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      Object.keys(body).every((k) => k === "moduleFlags");
    const nextModuleFlags = moduleFlagsProvided
      ? normalizeModuleFlags(body.moduleFlags)
      : parseModuleFlags(flagsRow?.teachingResourcesJson);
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
    const mentorOverdueDaysLate = clampInt(
      body.mentorOverdueDaysLate,
      existing?.mentorOverdueDaysLate ?? 14,
      1,
      90
    );
    const maxRetrainRounds = clampInt(
      body.maxRetrainRounds,
      existing?.maxRetrainRounds ?? 1,
      0,
      5
    );

    let nextDrawGroups = (() => {
      const list = parseStringListJson(existing?.drawGroupsJson);
      return list.length > 0 ? list : [...DRAW_GROUPS];
    })();
    if (Array.isArray(body.drawGroups)) {
      const cleaned = Array.from(
        new Set(
          (body.drawGroups as unknown[])
            .map((x) => String(x || "").trim())
            .filter((x) => x.length > 0)
        )
      );
      if (cleaned.length > 0) nextDrawGroups = cleaned;
    }
    const drawGroupsJson = JSON.stringify(nextDrawGroups);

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

    let nextCampuses = parseCampuses(existing?.campusesJson);
    if (Array.isArray(body.campuses)) {
      const cleaned = Array.from(
        new Set(
          (body.campuses as unknown[])
            .map((x) => String(x || "").trim())
            .filter((x) => x.length > 0)
        )
      );
      if (cleaned.length === 0) {
        return NextResponse.json({ error: "校区字典至少需保留一个校区" }, { status: 400 });
      }
      nextCampuses = cleaned;
    }
    const campusesJson = JSON.stringify(nextCampuses);

    const webhookEnabled =
      body.webhookEnabled !== undefined
        ? Boolean(body.webhookEnabled)
        : existing?.webhookEnabled ?? false;
    const webhookPlatform = ["wecom", "dingtalk", "generic"].includes(
      String(body.webhookPlatform)
    )
      ? String(body.webhookPlatform)
      : existing?.webhookPlatform ?? "wecom";
    const webhookUrl =
      body.webhookUrl !== undefined
        ? String(body.webhookUrl || "").trim()
        : existing?.webhookUrl ?? "";
    const webhookEventsJson = Array.isArray(body.webhookEvents)
      ? JSON.stringify(
          parseWebhookEvents(JSON.stringify(body.webhookEvents))
        )
      : existing?.webhookEventsJson ?? JSON.stringify(parseWebhookEvents(undefined));

    let nextTeachingResources = parseTeachingResources(existing?.teachingResourcesJson);
    let resourcesChanged = false;
    if (body.teachingResources !== undefined) {
      const checked = validateTeachingResources(body.teachingResources);
      if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
      nextTeachingResources = checked.items;
      resourcesChanged = true;
    }
    const teachingResourcesJson = JSON.stringify(nextTeachingResources);

    const updated = onlyModuleFlags
      ? existing
      : await prisma.systemConfig.upsert({
          where: { id: "default" },
          update: {
            mentorWeight,
            businessWeight,
            dailyWeight,
            pointsThreshold,
            shortChurnDays,
            mentorOverdueDays,
            mentorOverdueDaysLate,
            maxRetrainRounds,
            projectsJson,
            drawGroupsJson,
            campusesJson,
            webhookEnabled,
            webhookPlatform,
            webhookUrl,
            webhookEventsJson,
            teachingResourcesJson,
          },
          create: {
            id: "default",
            mentorWeight,
            businessWeight,
            dailyWeight,
            pointsThreshold,
            shortChurnDays,
            mentorOverdueDays,
            mentorOverdueDaysLate,
            maxRetrainRounds,
            projectsJson,
            drawGroupsJson,
            campusesJson,
            webhookEnabled,
            webhookPlatform,
            webhookUrl,
            webhookEventsJson,
            teachingResourcesJson,
          },
        });

    if (!onlyModuleFlags) {
      await prisma.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary: `调整权重为 ${mentorWeight}%/${businessWeight}%/${dailyWeight}%，积分线 ${pointsThreshold} 分，二培上限 ${maxRetrainRounds} 次，短离 ${shortChurnDays} 天，导师督办 ${mentorOverdueDays}/${mentorOverdueDaysLate} 天，项目 ${nextProjects.length} 个 / 校区 ${nextCampuses.length} 个` +
            (resourcesChanged ? `，教学资源链接 ${nextTeachingResources.length} 条` : ""),
        },
      });
    }

    if (moduleFlagsProvided) {
      await prisma.systemConfig.upsert({
        where: { id: "module_flags" },
        update: { teachingResourcesJson: JSON.stringify(nextModuleFlags) },
        create: {
          id: "module_flags",
          teachingResourcesJson: JSON.stringify(nextModuleFlags),
        },
      });
      const modeLabel =
        nextModuleFlags.mode === "lightweight" ? "轻量成长看板模式" : "全流程完整模式";
      await prisma.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary:
            `更新平台运行模式与模块开关（${modeLabel}：` +
            [
              `岗前训练营${nextModuleFlags.onboardingCamp ? "开" : "关"}`,
              `求助处理台${nextModuleFlags.supportDesk ? "开" : "关"}`,
              `入职初期关怀卡${nextModuleFlags.adaptationCheck ? "开" : "关"}`,
              `进阶管控${nextModuleFlags.advancedGovernance ? "开" : "关"}`,
              `新师端聚焦成长看板${nextModuleFlags.focusedNewTeacherMode ? "开" : "关"}`,
              `阶段评估与转正审批${nextModuleFlags.probationReview ? "开" : "关"}`,
            ].join("、") +
            "）",
        },
      });
    }

    return NextResponse.json({
      config: { ...updated, projects: nextProjects, campuses: nextCampuses, drawGroups: nextDrawGroups, teachingResources: nextTeachingResources },
      projects: nextProjects,
      campuses: nextCampuses,
      drawGroups: nextDrawGroups,
      teachingResources: nextTeachingResources,
      moduleFlags: nextModuleFlags,
    });
  } catch (err) {
    console.error("PATCH /api/config error:", err);
    return NextResponse.json({ error: "更新配置失败" }, { status: 500 });
  }
}
