import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { ROLES, parsePreServiceTemplateItems } from "@/lib/domain";
import { createTemplate, editTemplate, TemplateInputError } from "@/lib/preservice-template-write";
import { RuleConflict } from "@/lib/preservice-rule-lock";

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

async function saveTemplate(req: NextRequest, creating: boolean) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_preservice_templates")) {
      return NextResponse.json({ error: "无权维护职前培训方案" }, { status: 403 });
    }

    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new TemplateInputError("请核对方案内容。");
    }
    const actor = {
      operatorName: user.name,
      operatorRole: user.roles.map(r => ROLES[r].shortLabel).join("/"),
    };
    const save = creating ? createTemplate : editTemplate;
    const template = await prisma.$transaction(tx => save(tx, body, actor));
    return NextResponse.json({
      template: { ...template, items: parsePreServiceTemplateItems(template.itemsJson, []) },
    }, { status: creating ? 201 : 200 });
  } catch (err) {
    if (err instanceof TemplateInputError || err instanceof RuleConflict) {
      return NextResponse.json({ error: err.message }, { status: err instanceof RuleConflict ? 409 : 400 });
    }
    if (err && typeof err === "object" && "code" in err) {
      if (err.code === "P2002") {
        return NextResponse.json({ error: "已有同名方案，请换一个名称。" }, { status: 409 });
      }
      if (err.code === "P2034" || err.code === "P2025") {
        return NextResponse.json({ error: "方案有变化，请刷新后再操作。" }, { status: 409 });
      }
    }
    console.error("Save training template failed");
    return NextResponse.json({ error: "保存方案失败，请刷新核对。" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) { return saveTemplate(req, true); }
export async function PATCH(req: NextRequest) { return saveTemplate(req, false); }

export async function DELETE(req: NextRequest) {
  const changed = new Error("delete target changed");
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
    const expectedName = req.nextUrl.searchParams.get("confirmedName");
    if (expectedName !== null && existing.name !== expectedName) throw changed;

    if (existing.isDefault) {
      return NextResponse.json({ error: "系统内置标准模板不可删除，需要新标准请复制为新方案。" }, { status: 400 });
    }
    if (existing._count.cohorts > 0) {
      return NextResponse.json(
        { error: `该模板已被 ${existing._count.cohorts} 个期次引用，不可删除，请改为「停用」` },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      const locked = await tx.preServiceTemplate.updateMany({
        where: { id, name: existing.name, isDefault: false }, data: { id },
      });
      if (locked.count !== 1) throw changed;
      const deleted = await tx.preServiceTemplate.deleteMany({
        where: { id, name: existing.name, isDefault: false, cohorts: { none: {} } },
      });
      if (deleted.count !== 1) throw changed;
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err === changed || (err instanceof Error && "code" in err && err.code === "P2034")) {
      return NextResponse.json({ error: "这项资料已变化，没有删除。请刷新列表后重新核对。" }, { status: 409 });
    }
    console.error("DELETE /api/preservice/templates error:", err);
    return NextResponse.json({ error: "删除方案模板失败" }, { status: 500 });
  }
}

