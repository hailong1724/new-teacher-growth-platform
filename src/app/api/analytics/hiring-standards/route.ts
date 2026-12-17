import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
import { ROLES } from "@/lib/domain";
import {
  HIRING_STANDARDS_CONFIG_ID,
  normalizeHiringStandards,
  parseHiringStandards,
} from "@/lib/hiring-standards";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "请先登录" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    const canEdit =
      userHasPermission(user, "manage_config") ||
      userHasRole(user, "director", "hr_lead", "training_lead");
    if (
      !userHasPermission(user, "view_analytics") &&
      !userHasPermission(user, "manage_teachers") &&
      !canEdit
    ) {
      return NextResponse.json(
        { error: "无权查看选人标准" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const config = await prisma.systemConfig.findUnique({
      where: { id: HIRING_STANDARDS_CONFIG_ID },
      select: { teachingResourcesJson: true },
    });
    const standards = parseHiringStandards(config?.teachingResourcesJson);

    return NextResponse.json(
      {
        standards,
        canEdit,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("GET /api/analytics/hiring-standards error:", err);
    return NextResponse.json(
      { error: "选人标准加载失败" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "请先登录" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    if (
      !userHasPermission(user, "manage_config") &&
      !userHasRole(user, "director", "hr_lead", "training_lead")
    ) {
      return NextResponse.json(
        { error: "无权修改选人标准" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "提交内容格式不正确" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const payload =
      body && typeof body === "object" && "standards" in body
        ? (body as { standards?: unknown }).standards
        : body;
    const normalized = normalizeHiringStandards(payload);
    const withUpdatedAt = {
      ...normalized,
      updatedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(withUpdatedAt);

    await prisma.systemConfig.upsert({
      where: { id: HIRING_STANDARDS_CONFIG_ID },
      update: { teachingResourcesJson: serialized },
      create: {
        id: HIRING_STANDARDS_CONFIG_ID,
        teachingResourcesJson: serialized,
      },
    });

    await prisma.configAuditLog.create({
      data: {
        operatorName: user.name,
        operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
        summary: "更新「四项目选人标准与面试尺子」配置",
      },
    });

    return NextResponse.json(
      { standards: withUpdatedAt },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("PATCH /api/analytics/hiring-standards error:", err);
    return NextResponse.json(
      { error: "选人标准保存失败" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
