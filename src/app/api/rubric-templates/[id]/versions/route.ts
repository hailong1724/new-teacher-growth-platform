import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  hydrateTemplateVersionFromRow,
  validateRubricTemplateDraft,
} from "@/lib/rubric-template";

type Context = { params: Promise<{ id: string }> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function POST(req: NextRequest, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (userHasRole(user, "new_teacher") || !userHasPermission(user, "manage_rubric_templates")) {
      return NextResponse.json({ error: "无权维护评分模板" }, { status: 403 });
    }

    const { id } = await context.params;
    const family = await prisma.rubricTemplateFamily.findFirst({
      where: { OR: [{ id }, { code: id }] },
    });
    if (!family) {
      return NextResponse.json({ error: "评分模板家族不存在" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    if (!isRecord(body)) return NextResponse.json({ error: "提交内容无效" }, { status: 400 });
    const specPart = isRecord(body.spec)
      ? body.spec
      : isRecord(body.template)
        ? body.template
        : {};
    const data: Record<string, unknown> = { ...body, ...specPart };

    const validation = validateRubricTemplateDraft({
      items: data.items,
      sections: data.sections,
      gradeBands: data.gradeBands,
      gradeMode: data.gradeMode,
      alertThresholdPct: data.alertThresholdPct,
      publicMode: data.publicMode,
    });
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const latest = await prisma.rubricTemplateVersion.findFirst({
      where: { familyId: family.id },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const nextVersion = (latest?.version ?? 0) + 1;
    const isPublished = data.isPublished === undefined ? true : Boolean(data.isPublished);

    // 仅追加不可变新版本，绝不更新任何历史已发布版本。
    const created = await prisma.rubricTemplateVersion.create({
      data: {
        familyId: family.id,
        version: nextVersion,
        itemsJson: JSON.stringify(validation.items),
        sectionsJson: JSON.stringify(validation.sections),
        gradeMode: validation.gradeMode,
        gradeBandsJson: JSON.stringify(validation.gradeBands),
        alertThresholdPct: validation.alertThresholdPct,
        publicMode: validation.publicMode,
        isPublished,
        createdBy: user.name,
      },
    });

    const hydrated = hydrateTemplateVersionFromRow({ ...created, family });
    return NextResponse.json(
      {
        familyId: family.id,
        version: {
          ...created,
          familyCode: family.code,
          familyName: family.name,
          scene: family.scene,
          project: family.project,
          sections: hydrated?.sections ?? [],
          items: hydrated?.items ?? [],
          gradeBands: hydrated?.gradeBands ?? [],
          hydrated,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "P2002") {
      return NextResponse.json({ error: "版本号冲突，请刷新后重试。" }, { status: 409 });
    }
    console.error("POST /api/rubric-templates/[id]/versions error:", err);
    return NextResponse.json({ error: "追加评分模板版本失败" }, { status: 500 });
  }
}
