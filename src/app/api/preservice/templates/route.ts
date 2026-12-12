import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { PreServiceTemplateItem, parsePreServiceTemplateItems } from "@/lib/domain";

function sanitizeItems(raw: unknown): PreServiceTemplateItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PreServiceTemplateItem[] = [];
  for (let i = 0; i < raw.length; i++) {
    const obj = raw[i] as Partial<PreServiceTemplateItem>;
    const code = String(obj.code || `item_${i + 1}`).trim().replace(/\s+/g, "_");
    const label = String(obj.label || "").trim();
    if (!code || !label || seen.has(code)) continue;
    seen.add(code);
    const maxScore = Math.max(1, Number(obj.maxScore) || 5);
    const defaultScore = Math.max(0, Math.min(maxScore, Number(obj.defaultScore ?? maxScore)));
    const category = (["出勤", "任务", "演练", "视频"].includes(String(obj.category))
      ? obj.category
      : "任务") as PreServiceTemplateItem["category"];
    out.push({
      code,
      label,
      day: String(obj.day || "Day1").trim(),
      maxScore,
      defaultScore,
      category,
    });
  }
  return out;
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const templates = await prisma.preServiceTemplate.findMany({
      include: { _count: { select: { cohorts: true } } },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });

    return NextResponse.json({
      templates: templates.map((t) => ({
        ...t,
        items: parsePreServiceTemplateItems(t.itemsJson, []),
      })),
    });
  } catch (err) {
    console.error("GET /api/preservice/templates error:", err);
    return NextResponse.json({ error: "获取职前方案模板失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_preservice_templates")) {
      return NextResponse.json({ error: "仅师训主管/教管经理可新建职前方案模板" }, { status: 403 });
    }

    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "请输入方案模板名称" }, { status: 400 });

    const items = sanitizeItems(body.items);
    if (items.length === 0) {
      return NextResponse.json({ error: "请至少配置 1 项考核维度" }, { status: 400 });
    }

    const passMode = body.passMode === "none" ? "none" : "points";
    const pointsThreshold = Math.max(0, Number(body.pointsThreshold) || 0);

    const created = await prisma.preServiceTemplate.create({
      data: {
        name,
        description: String(body.description || "").trim(),
        hasOpening: body.hasOpening !== false,
        passMode,
        pointsThreshold,
        itemsJson: JSON.stringify(items),
        isDefault: false,
        isActive: true,
        createdBy: user.name,
      },
    });

    return NextResponse.json(
      { template: { ...created, items } },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/preservice/templates error:", err);
    return NextResponse.json({ error: "新建方案模板失败（名称可能重复）" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_preservice_templates")) {
      return NextResponse.json({ error: "无权修改职前方案模板" }, { status: 403 });
    }

    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) return NextResponse.json({ error: "缺少模板 ID" }, { status: 400 });

    const existing = await prisma.preServiceTemplate.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "模板不存在" }, { status: 404 });

    const items = body.items !== undefined ? sanitizeItems(body.items) : undefined;
    if (items !== undefined && items.length === 0) {
      return NextResponse.json({ error: "方案模板至少保留 1 项考核维度" }, { status: 400 });
    }

    const updated = await prisma.preServiceTemplate.update({
      where: { id },
      data: {
        name: body.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
        description:
          body.description !== undefined ? String(body.description).trim() : existing.description,
        hasOpening: body.hasOpening !== undefined ? Boolean(body.hasOpening) : existing.hasOpening,
        passMode:
          body.passMode !== undefined
            ? body.passMode === "none"
              ? "none"
              : "points"
            : existing.passMode,
        pointsThreshold:
          body.pointsThreshold !== undefined
            ? Math.max(0, Number(body.pointsThreshold) || 0)
            : existing.pointsThreshold,
        itemsJson: items !== undefined ? JSON.stringify(items) : existing.itemsJson,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
      },
    });

    return NextResponse.json({
      template: {
        ...updated,
        items: parsePreServiceTemplateItems(updated.itemsJson, []),
      },
    });
  } catch (err) {
    console.error("PATCH /api/preservice/templates error:", err);
    return NextResponse.json({ error: "更新方案模板失败" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_preservice_templates")) {
      return NextResponse.json({ error: "无权删除职前方案模板" }, { status: 403 });
    }

    const id = req.nextUrl.searchParams.get("id") || "";
    if (!id) return NextResponse.json({ error: "缺少模板 ID" }, { status: 400 });

    const existing = await prisma.preServiceTemplate.findUnique({
      where: { id },
      include: { _count: { select: { cohorts: true } } },
    });
    if (!existing) return NextResponse.json({ error: "模板不存在" }, { status: 404 });

    if (existing.isDefault) {
      return NextResponse.json({ error: "系统内置标准模板不可删除，可编辑或停用" }, { status: 400 });
    }
    if (existing._count.cohorts > 0) {
      return NextResponse.json(
        { error: `该模板已被 ${existing._count.cohorts} 个期次引用，不可删除，请改为「停用」` },
        { status: 400 }
      );
    }

    await prisma.preServiceTemplate.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/preservice/templates error:", err);
    return NextResponse.json({ error: "删除方案模板失败" }, { status: 500 });
  }
}
