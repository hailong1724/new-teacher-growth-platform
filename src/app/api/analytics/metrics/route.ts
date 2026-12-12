import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
import { OFFICIAL_METRIC_ROLES } from "@/lib/domain";
import { ANALYTICS_DIMENSIONS } from "@/lib/analytics-engine";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasPermission(user, "view_analytics")) {
      return NextResponse.json({ error: "无权查看追踪指标" }, { status: 403 });
    }
    const metrics = await prisma.savedAnalyticsMetric.findMany({
      where: {
        OR: [{ scope: "official" }, { ownerId: user.id }],
      },
      orderBy: [{ scope: "asc" }, { createdAt: "desc" }],
    });
    return NextResponse.json({ metrics });
  } catch (err) {
    console.error("GET /api/analytics/metrics error:", err);
    return NextResponse.json({ error: "获取追踪指标失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasPermission(user, "view_analytics")) {
      return NextResponse.json({ error: "无权创建追踪指标" }, { status: 403 });
    }

    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const dimension1 = typeof body.dimension1 === "string" ? body.dimension1.trim() : "";
    const targetValue1 = typeof body.targetValue1 === "string" ? body.targetValue1.trim() : "";

    if (!name || !dimension1 || !targetValue1) {
      return NextResponse.json(
        { error: "指标名称、主维度和目标分组值不能为空" },
        { status: 400 }
      );
    }

    const cohortScope = ["all_onboarded", "closed_only", "full_lifecycle"].includes(
      body.cohortScope
    )
      ? body.cohortScope
      : "all_onboarded";
    const focusTarget = body.focusTarget === "retention" ? "retention" : "churn";
    const canManageOfficial = userHasRole(user, ...OFFICIAL_METRIC_ROLES);
    const requestedScope = body.scope === "personal" ? "personal" : "official";
    if (requestedScope === "official" && !canManageOfficial) {
      return NextResponse.json(
        { error: "仅总监、教管经理、招聘主管或培训主管可创建官方全局追踪标签" },
        { status: 403 }
      );
    }

    const metric = await prisma.savedAnalyticsMetric.create({
      data: {
        name,
        dimension1,
        dimension2: typeof body.dimension2 === "string" ? body.dimension2.trim() : "",
        targetValue1,
        targetValue2: typeof body.targetValue2 === "string" ? body.targetValue2.trim() : "",
        cohortScope,
        focusTarget,
        scope: requestedScope,
        ownerId: user.id,
        note: typeof body.note === "string" ? body.note.trim() : "",
        createdBy: user.name,
      },
    });

    return NextResponse.json({ metric }, { status: 201 });
  } catch (err) {
    console.error("POST /api/analytics/metrics error:", err);
    return NextResponse.json({ error: "保存追踪指标失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasPermission(user, "view_analytics")) {
      return NextResponse.json({ error: "无权编辑追踪指标" }, { status: 403 });
    }

    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "缺少指标 ID" }, { status: 400 });
    }

    const existing = await prisma.savedAnalyticsMetric.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "追踪指标不存在" }, { status: 404 });
    }

    // 与 DELETE 完全一致的权限规则
    const canManageOfficial = userHasRole(user, ...OFFICIAL_METRIC_ROLES);
    if (existing.scope === "official") {
      if (!canManageOfficial) {
        return NextResponse.json(
          { error: "仅总监、教管经理、招聘主管或培训主管可编辑官方全局追踪标签" },
          { status: 403 }
        );
      }
    } else if (
      existing.ownerId !== user.id &&
      !userHasRole(user, "director", "teaching_center_mgr", "sys_admin")
    ) {
      return NextResponse.json(
        { error: "无权编辑他人创建的个人追踪视角" },
        { status: 403 }
      );
    }

    const name =
      typeof body.name === "string" && body.name.trim() ? body.name.trim() : existing.name;
    const dimension1 =
      typeof body.dimension1 === "string" && body.dimension1.trim()
        ? body.dimension1.trim()
        : existing.dimension1;
    const targetValue1 =
      typeof body.targetValue1 === "string" && body.targetValue1.trim()
        ? body.targetValue1.trim()
        : existing.targetValue1;
    if (!name || !dimension1 || !targetValue1) {
      return NextResponse.json(
        { error: "指标名称、主维度和目标分组值不能为空" },
        { status: 400 }
      );
    }
    if (!ANALYTICS_DIMENSIONS.some((d) => d.key === dimension1)) {
      return NextResponse.json({ error: "主维度不合法" }, { status: 400 });
    }

    const cohortScope = ["all_onboarded", "closed_only", "full_lifecycle"].includes(
      body.cohortScope
    )
      ? body.cohortScope
      : existing.cohortScope;
    const focusTarget =
      body.focusTarget === "retention" || body.focusTarget === "churn"
        ? body.focusTarget
        : existing.focusTarget;
    // 治理层级（official/personal）仅 canManageOfficial 可切换
    const scope =
      canManageOfficial &&
      (body.scope === "official" || body.scope === "personal")
        ? body.scope
        : existing.scope;
    const nextDimension2 =
      typeof body.dimension2 === "string" ? body.dimension2.trim() : existing.dimension2;
    // 无副维度时必须清空副维度目标值，避免脏数据残留
    const nextTargetValue2 =
      nextDimension2 === ""
        ? ""
        : typeof body.targetValue2 === "string"
          ? body.targetValue2.trim()
          : existing.targetValue2;
    // 官方标签降级为个人视角时归属当前操作人，避免成为无主记录
    const nextOwnerId =
      existing.scope === "official" && scope === "personal" ? user.id : existing.ownerId;

    const updated = await prisma.savedAnalyticsMetric.update({
      where: { id },
      data: {
        name,
        dimension1,
        dimension2: nextDimension2,
        targetValue1,
        targetValue2: nextTargetValue2,
        cohortScope,
        focusTarget,
        scope,
        ownerId: nextOwnerId,
        note: typeof body.note === "string" ? body.note.trim() : existing.note,
      },
    });

    return NextResponse.json({ metric: updated });
  } catch (err) {
    console.error("PATCH /api/analytics/metrics error:", err);
    return NextResponse.json({ error: "更新追踪指标失败" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasPermission(user, "view_analytics")) {
      return NextResponse.json({ error: "无权删除追踪指标" }, { status: 403 });
    }

    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "缺少指标 ID" }, { status: 400 });
    }

    const existing = await prisma.savedAnalyticsMetric.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "追踪指标不存在" }, { status: 404 });
    }

    const canManageOfficial = userHasRole(user, ...OFFICIAL_METRIC_ROLES);
    if (existing.scope === "official") {
      if (!canManageOfficial) {
        return NextResponse.json(
          { error: "仅总监、教管经理、招聘主管或培训主管可删除官方全局追踪标签" },
          { status: 403 }
        );
      }
    } else if (
      existing.ownerId !== user.id &&
      !userHasRole(user, "director", "teaching_center_mgr", "sys_admin")
    ) {
      return NextResponse.json(
        { error: "无权删除他人创建的个人追踪视角" },
        { status: 403 }
      );
    }

    await prisma.savedAnalyticsMetric.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/analytics/metrics error:", err);
    return NextResponse.json({ error: "删除追踪指标失败" }, { status: 500 });
  }
}
