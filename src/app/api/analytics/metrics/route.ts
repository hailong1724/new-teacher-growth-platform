import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!userHasPermission(user, "view_analytics")) {
      return NextResponse.json({ error: "无权查看追踪指标" }, { status: 403 });
    }
    const metrics = await prisma.savedAnalyticsMetric.findMany({
      orderBy: { createdAt: "desc" },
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
    if (!userHasPermission(user, "view_analytics") || !user) {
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

    const metric = await prisma.savedAnalyticsMetric.create({
      data: {
        name,
        dimension1,
        dimension2: typeof body.dimension2 === "string" ? body.dimension2.trim() : "",
        targetValue1,
        targetValue2: typeof body.targetValue2 === "string" ? body.targetValue2.trim() : "",
        cohortScope,
        focusTarget,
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

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!userHasPermission(user, "view_analytics")) {
      return NextResponse.json({ error: "无权删除追踪指标" }, { status: 403 });
    }

    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "缺少指标 ID" }, { status: 400 });
    }

    await prisma.savedAnalyticsMetric.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/analytics/metrics error:", err);
    return NextResponse.json({ error: "删除追踪指标失败" }, { status: 500 });
  }
}
