import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { RubricScene } from "@/lib/rubric-template";

const VALID_SCENES: readonly RubricScene[] = ["rehearsal", "inspection", "parent_meeting"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isRubricScene(value: unknown): value is RubricScene {
  return typeof value === "string" && (VALID_SCENES as readonly string[]).includes(value);
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (userHasRole(user, "new_teacher") || !userHasPermission(user, "manage_rubric_templates")) {
      return NextResponse.json({ error: "无权维护评分模板默认绑定" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!isRecord(body)) return NextResponse.json({ error: "提交内容无效" }, { status: 400 });

    const scene = body.scene;
    if (!isRubricScene(scene)) {
      return NextResponse.json({ error: "评分场景须为 rehearsal / inspection / parent_meeting。" }, { status: 400 });
    }
    const templateVersionId = String(body.templateVersionId ?? "").trim();
    if (!templateVersionId) {
      return NextResponse.json({ error: "请选择要绑定的已发布模板版本。" }, { status: 400 });
    }
    const project = String(body.project ?? "").trim();
    const courseLevel = String(body.courseLevel ?? "").trim();

    const version = await prisma.rubricTemplateVersion.findUnique({
      where: { id: templateVersionId },
      include: { family: true },
    });
    if (!version) {
      return NextResponse.json({ error: "指定的模板版本不存在。" }, { status: 404 });
    }
    if (!version.isPublished) {
      return NextResponse.json({ error: "只能绑定已发布的模板版本。" }, { status: 400 });
    }
    if (version.family.scene !== scene) {
      return NextResponse.json({ error: "模板版本所属场景与绑定场景不一致。" }, { status: 400 });
    }

    const binding = await prisma.rubricDefaultBinding.upsert({
      where: {
        scene_project_courseLevel: { scene, project, courseLevel },
      },
      update: { templateVersionId },
      create: { scene, project, courseLevel, templateVersionId },
      include: {
        templateVersion: { include: { family: true } },
      },
    });

    return NextResponse.json({ binding });
  } catch (err) {
    console.error("PUT /api/rubric-templates/bindings error:", err);
    return NextResponse.json({ error: "保存模板默认绑定失败" }, { status: 500 });
  }
}
