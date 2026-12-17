import type { Prisma, PreServiceTemplate } from "@prisma/client";
import { parsePreServiceTemplateItems, type PreServiceTemplateItem } from "./domain";
import { lockTemplateRevision, RuleConflict } from "./preservice-rule-lock";

type DB = Prisma.TransactionClient;
type Input = Record<string, unknown>;
type Operator = { operatorName: string; operatorRole: string };
export class TemplateInputError extends Error {}

function itemList(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TemplateInputError("请至少保留一项考核内容。");
  }
  const codes = new Set<string>();
  return value.map((raw, index): PreServiceTemplateItem => {
    if (!raw || typeof raw !== "object") throw new TemplateInputError("请核对考核内容。");
    const code = String(raw.code || "item_" + (index + 1)).trim().replace(/\s+/g, "_");
    const label = String(raw.label || "").trim();
    const day = String(raw.day || "").trim();
    const maxScore = Number(raw.maxScore);
    const defaultScore = Number(raw.defaultScore ?? maxScore);
    const category = raw.category ?? "任务";
    if (!code || codes.has(code) || !label || !day || !["出勤","任务","演练","视频"].includes(category) ||
        !Number.isFinite(maxScore) || maxScore < 1 || !Number.isFinite(defaultScore) ||
        defaultScore < 0 || defaultScore > maxScore) {
      throw new TemplateInputError("请核对第 " + (index + 1) + " 项的日期、名称和分数，默认分不能高于满分。");
    }
    codes.add(code);
    return { code, label, day, maxScore, defaultScore, category };
  });
}

// On copy, inherit source values from the locked row, not a client-side template
// snapshot. Preserve the raw scoring list byte-for-byte unless explicitly edited.
function fields(body: Input, source?: PreServiceTemplate) {
  const name = String(body.name ?? source?.name ?? "").trim();
  if (!name) throw new TemplateInputError("请输入方案名称。");
  const passMode = body.passMode ?? source?.passMode ?? "points";
  const pointsThreshold = Number(body.pointsThreshold ?? source?.pointsThreshold ?? 0);
  const hasOpening = body.hasOpening ?? source?.hasOpening ?? true;
  if (!["none", "points"].includes(String(passMode)) || typeof passMode !== "string" ||
      typeof hasOpening !== "boolean" || !Number.isSafeInteger(pointsThreshold) ||
      pointsThreshold < 0 || pointsThreshold > 2147483647) {
    throw new TemplateInputError("请核对达标方式、开营安排和积分门槛。");
  }
  const itemsJson = source && body.items === undefined
    ? source.itemsJson : JSON.stringify(itemList(body.items));
  if (!parsePreServiceTemplateItems(itemsJson, []).length) {
    throw new TemplateInputError("请至少保留一项考核内容。");
  }
  return {
    name, passMode, hasOpening, pointsThreshold, itemsJson,
    description: String(body.description ?? source?.description ?? "").trim(),
  };
}

async function sourceForWrite(tx: DB, id: string, expected: unknown) {
  const source = await tx.preServiceTemplate.findUnique({ where: { id } });
  if (!source || source.updatedAt.toISOString() !== expected ||
      !await lockTemplateRevision(tx, id, source.updatedAt)) {
    throw new RuleConflict("原方案有变化，请刷新列表核对后再操作。");
  }
  return source;
}

export async function createTemplate(tx: DB, body: Input, actor: Operator) {
  const copy = body.copyFromId !== undefined;
  const source = copy ? await sourceForWrite(tx, String(body.copyFromId), body.expectedUpdatedAt) : undefined;
  const data = fields(body, source);
  if (source && data.name === source.name) throw new TemplateInputError("请为新方案起一个不同的名称。");
  const created = await tx.preServiceTemplate.create({
    data: { ...data, isDefault: false, isActive: true, createdBy: actor.operatorName },
  });
  await tx.configAuditLog.create({data: {
    ...actor, summary: source
      ? "从「" + source.name + "」复制为新培训方案「" + created.name + "」，未改动原方案和期次"
      : "新建职前培训方案「" + created.name + "」",
  }});
  return created;
}

export async function editTemplate(tx: DB, body: Input, actor: Operator) {
  const id = String(body.id ?? "").trim();
  if (!id) throw new TemplateInputError("请指定要编辑的方案。");
  const current = await sourceForWrite(tx, id, body.expectedUpdatedAt);
  const statusOnly = body.isActive !== undefined &&
    Object.keys(body).every(k => ["id", "expectedUpdatedAt", "isActive"].includes(k));
  if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
    throw new TemplateInputError("请明确选择启用或停用。");
  }
  if (!statusOnly && await tx.cohort.count({where:{templateId: id}})) {
    throw new RuleConflict("已有期次使用这份方案，不能覆盖原标准。请复制为新方案。");
  }
  const changed = await tx.preServiceTemplate.update({
    where: { id },
    data: {
      ...(statusOnly ? {} : fields(body, current)),
      isActive: typeof body.isActive === "boolean" ? body.isActive : current.isActive,
      updatedAt: new Date(Math.max(Date.now(), current.updatedAt.valueOf() + 1)),
    },
  });
  await tx.configAuditLog.create({data: {
    ...actor, summary: (statusOnly ? (changed.isActive ? "启用" : "停用") : "编辑") +
      "职前培训方案「" + changed.name + "」",
  }});
  return changed;
}

