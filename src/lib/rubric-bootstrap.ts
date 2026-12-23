import type { PrismaClient } from "@prisma/client";
import {
  BUILTIN_RUBRIC_TEMPLATES,
  serializeSpecForDb,
  type RubricTemplateSpec,
} from "./rubric-template";

type DbLike = Pick<
  PrismaClient,
  "rubricTemplateFamily" | "rubricTemplateVersion" | "rubricDefaultBinding"
>;

/**
 * 幂等初始化 T1/T2/T3 三套内置评分模板家族、首版及默认场景绑定。
 * 绝不放在 SQL migration 内执行，以确保旧库升级校验时新表为空、运行期按需初始化。
 */
export async function ensureDefaultRubricTemplates(
  db: DbLike,
  createdBy = "system"
): Promise<Record<string, { familyId: string; versionId: string }>> {
  const result: Record<string, { familyId: string; versionId: string }> = {};

  for (const spec of BUILTIN_RUBRIC_TEMPLATES) {
    result[spec.code] = await upsertBuiltinSpec(db, spec, createdBy);
  }
  return result;
}

async function upsertBuiltinSpec(
  db: DbLike,
  spec: RubricTemplateSpec,
  createdBy: string
): Promise<{ familyId: string; versionId: string }> {
  const family = await db.rubricTemplateFamily.upsert({
    where: { code: spec.code },
    update: {},
    create: {
      code: spec.code,
      name: spec.name,
      scene: spec.scene,
      project: spec.project,
      description: spec.description,
      isActive: true,
    },
  });

  const serialized = serializeSpecForDb(spec);
  const version = await db.rubricTemplateVersion.upsert({
    where: {
      familyId_version: {
        familyId: family.id,
        version: 1,
      },
    },
    update: {},
    create: {
      familyId: family.id,
      version: 1,
      ...serialized,
      isPublished: true,
      createdBy,
    },
  });

  await db.rubricDefaultBinding.upsert({
    where: {
      scene_project_courseLevel: {
        scene: spec.scene,
        project: spec.project,
        courseLevel: "",
      },
    },
    update: {},
    create: {
      scene: spec.scene,
      project: spec.project,
      courseLevel: "",
      templateVersionId: version.id,
    },
  });

  return { familyId: family.id, versionId: version.id };
}
