import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureDefaultRubricTemplates } from "@/lib/rubric-bootstrap";
import {
  hydrateTemplateVersionFromRow,
  validateRubricTemplateDraft,
  type RubricScene,
} from "@/lib/rubric-template";

const VALID_SCENES: readonly RubricScene[] = ["rehearsal", "inspection", "parent_meeting"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isRubricScene(value: unknown): value is RubricScene {
  return typeof value === "string" && (VALID_SCENES as readonly string[]).includes(value);
}

function serializeVersion(
  version: {
    id: string;
    familyId: string;
    version: number;
    itemsJson: string;
    sectionsJson: string;
    gradeMode: string;
    gradeBandsJson: string;
    alertThresholdPct: number;
    publicMode: string;
    isPublished: boolean;
    createdBy: string;
    createdAt: Date;
  },
  family: { id: string; code: string; name: string; scene: string; project: string }
) {
  const hydrated = hydrateTemplateVersionFromRow({ ...version, family });
  return {
    id: version.id,
    familyId: version.familyId,
    familyCode: family.code,
    familyName: family.name,
    scene: family.scene,
    project: family.project,
    version: version.version,
    isPublished: version.isPublished,
    createdBy: version.createdBy,
    createdAt: version.createdAt,
    gradeMode: version.gradeMode,
    alertThresholdPct: version.alertThresholdPct,
    publicMode: version.publicMode,
    itemsJson: version.itemsJson,
    sectionsJson: version.sectionsJson,
    gradeBandsJson: version.gradeBandsJson,
    sections: hydrated?.sections ?? [],
    items: hydrated?.items ?? [],
    gradeBands: hydrated?.gradeBands ?? [],
    hydrated,
  };
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (userHasRole(user, "new_teacher")) {
      return NextResponse.json({ error: "无权查看评分模板" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const sceneParam = searchParams.get("scene");
    if (sceneParam && !isRubricScene(sceneParam)) {
      return NextResponse.json({ error: "不支持的评分场景。" }, { status: 400 });
    }
    const scene = sceneParam && isRubricScene(sceneParam) ? sceneParam : undefined;
    const project = (searchParams.get("project") || "").trim();

    const familyCount = await prisma.rubricTemplateFamily.count();
    if (familyCount === 0) {
      await ensureDefaultRubricTemplates(prisma, user.name);
    }

    const families = await prisma.rubricTemplateFamily.findMany({
      where: {
        ...(scene ? { scene } : {}),
        ...(project ? { OR: [{ project: "" }, { project }] } : {}),
      },
      include: {
        versions: { orderBy: { version: "desc" } },
      },
      orderBy: [{ scene: "asc" }, { createdAt: "asc" }],
    });

    const defaultBindings = await prisma.rubricDefaultBinding.findMany({
      where: {
        ...(scene ? { scene } : {}),
        ...(project ? { OR: [{ project: "" }, { project }] } : {}),
      },
      include: {
        templateVersion: {
          include: { family: true },
        },
      },
      orderBy: [{ scene: "asc" }, { project: "asc" }, { courseLevel: "asc" }],
    });

    return NextResponse.json({
      families: families.map((family) => {
        const versions = family.versions.map((version) =>
          serializeVersion(version, {
            id: family.id,
            code: family.code,
            name: family.name,
            scene: family.scene,
            project: family.project,
          })
        );
        return {
          id: family.id,
          code: family.code,
          name: family.name,
          scene: family.scene,
          project: family.project,
          description: family.description,
          isActive: family.isActive,
          createdAt: family.createdAt,
          updatedAt: family.updatedAt,
          versionCount: versions.length,
          latestVersion: versions[0] ?? null,
          versions,
        };
      }),
      defaultBindings,
    });
  } catch (err) {
    console.error("GET /api/rubric-templates error:", err);
    return NextResponse.json({ error: "获取评分模板失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (userHasRole(user, "new_teacher") || !userHasPermission(user, "manage_rubric_templates")) {
      return NextResponse.json({ error: "无权维护评分模板" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!isRecord(body)) return NextResponse.json({ error: "提交内容无效" }, { status: 400 });
    const specPart = isRecord(body.spec)
      ? body.spec
      : isRecord(body.template)
        ? body.template
        : {};
    const data: Record<string, unknown> = { ...body, ...specPart };

    const name = String(data.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "请填写评分模板名称。" }, { status: 400 });
    const scene = data.scene;
    if (!isRubricScene(scene)) {
      return NextResponse.json({ error: "评分场景须为 rehearsal / inspection / parent_meeting。" }, { status: 400 });
    }
    const project = String(data.project ?? "").trim();
    const description = String(data.description ?? "").trim();
    const rawCode = String(data.code ?? "").trim();
    const code = rawCode || `custom_${scene}_${Date.now().toString(36)}`;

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

    const duplicate = await prisma.rubricTemplateFamily.findUnique({ where: { code } });
    if (duplicate) {
      return NextResponse.json({ error: `模板编码「${code}」已存在。` }, { status: 409 });
    }

    const isPublished = data.isPublished === undefined ? true : Boolean(data.isPublished);

    const created = await prisma.$transaction(async (tx) => {
      const family = await tx.rubricTemplateFamily.create({
        data: {
          code,
          name,
          scene,
          project,
          description,
          isActive: true,
        },
      });
      const version = await tx.rubricTemplateVersion.create({
        data: {
          familyId: family.id,
          version: 1,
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
      return { family, version };
    });

    return NextResponse.json(
      {
        family: created.family,
        version: serializeVersion(created.version, {
          id: created.family.id,
          code: created.family.code,
          name: created.family.name,
          scene: created.family.scene,
          project: created.family.project,
        }),
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "P2002") {
      return NextResponse.json({ error: "模板编码已存在，请更换后重试。" }, { status: 409 });
    }
    console.error("POST /api/rubric-templates error:", err);
    return NextResponse.json({ error: "新建评分模板失败" }, { status: 500 });
  }
}
