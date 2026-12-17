import type { Cohort, Prisma } from "@prisma/client";

type DB = Prisma.TransactionClient;
type RuleContext = Pick<Cohort, "id" | "status" | "pointsThreshold" | "templateId" | "drawLocked">;
type RulePatch = { templateId?: unknown; pointsThreshold?: unknown };

// Hold the template row until the caller binds the new cohort. Preserve updatedAt:
// selecting a template is not a revision of its rules. The same lock is used by
// template edits, which check references *after* acquiring it.
export async function lockTemplateRevision(tx: DB, id: string, updatedAt: Date) {
  const lock = await tx.preServiceTemplate.updateMany({
    where: { id, updatedAt }, data: { updatedAt },
  });
  return lock.count === 1;
}

export async function lockNewCohortTemplate(tx: DB, templateId: string | null) {
  const template = await tx.preServiceTemplate.findFirst({
    where: templateId ? { id: templateId, isActive: true } : { isDefault: true, isActive: true },
    select: { id: true, pointsThreshold: true, updatedAt: true },
  });
  if (!template) return null;
  if (!await lockTemplateRevision(tx, template.id, template.updatedAt)) {
    throw new RuleConflict("方案刚刚有变，请刷新后重新选择。");
  }
  return template;
}

export class RuleConflict extends Error {}

const statusMarker = "培训期次变更【";
export const cohortStatusAuditPrefix = (id: string) => statusMarker + id + "】";

// Withdrawals can remove the last enrollment without erasing the original
// trainer / exam history. Read only exact cohort IDs, never names or labels.
// Older, not-yet-upgraded installations may not have these columns: only a
// confirmed absence is skipped; a failed query is not a clean history.
export async function cohortTraceIds(tx: DB, includeStatus = true): Promise<string[]> {
  const pg = /^postgres(ql)?:/.test(process.env.DATABASE_URL ?? "");
  const columns = pg
    ? await tx.$queryRaw<{name:string}[]>`SELECT table_name AS name FROM information_schema.columns
        WHERE table_schema = current_schema() AND column_name = 'cohortId'
        AND table_name IN ('FinalExamRecord','PreServiceTrainerChange','TrainerGatePolicy','TrainerGateChange')`
    : await tx.$queryRaw<{name:string}[]>`SELECT t.name FROM sqlite_master t
        JOIN pragma_table_info(t.name) col ON col.name = 'cohortId'
        WHERE t.type = 'table' AND t.name IN ('FinalExamRecord','PreServiceTrainerChange','TrainerGatePolicy','TrainerGateChange')`;
  const has = new Set(columns.map(c => c.name));
  const ids = new Set<string>();
  const evidence = await Promise.all([
    has.has("FinalExamRecord") ? tx.$queryRaw<{cohortId:string}[]>`SELECT DISTINCT "cohortId" FROM "FinalExamRecord" WHERE "cohortId" IS NOT NULL` : [],
    has.has("PreServiceTrainerChange") ? tx.$queryRaw<{cohortId:string}[]>`SELECT DISTINCT "cohortId" FROM "PreServiceTrainerChange"` : [],
    has.has("TrainerGateChange") ? tx.$queryRaw<{cohortId:string}[]>`SELECT DISTINCT "cohortId" FROM "TrainerGateChange"` : [],
    has.has("TrainerGatePolicy") ? tx.$queryRaw<{cohortId:string}[]>`SELECT DISTINCT "cohortId" FROM "TrainerGatePolicy"` : [],
  ]);
  for (const rows of evidence) for (const {cohortId} of rows) if (cohortId) ids.add(cohortId);
  if (includeStatus) {
    // A reopen is itself evidence of an earlier closure, even if it predates
    // explicit event tracking. Ignore earlier logs without stable IDs.
    const changes = await tx.configAuditLog.findMany({
      where: { summary:{ startsWith:statusMarker } }, select: {summary:true},
    });
    for (const {summary} of changes) {
      const end = summary.indexOf("】",statusMarker.length);
      if (end > statusMarker.length) ids.add(summary.slice(statusMarker.length,end));
    }
  }
  return [...ids];
}

export async function cohortHasTrace(tx: DB, id: string, includeStatus = true) {
  return (await cohortTraceIds(tx, includeStatus)).includes(id);
}

// Call inside the same transaction *after* taking the cohort row lock shared
// with enrollment, transfer, closing and reopening. A metadata-only edit must
// neither fill in missing legacy values nor require an inactive template.
export async function cohortRuleChangeBlocked(tx: DB, current: RuleContext, patch: RulePatch) {
  const changingTemplate = patch.templateId !== undefined &&
    (patch.templateId || null) !== current.templateId;
  const changingThreshold = patch.pointsThreshold !== undefined &&
    Number(patch.pointsThreshold) !== current.pointsThreshold;
  if (!changingTemplate && !changingThreshold) return false;
  if (current.status !== "进行中" || current.drawLocked) return true;
  if (changingThreshold && (typeof patch.pointsThreshold !== "number" ||
      !Number.isSafeInteger(patch.pointsThreshold) || patch.pointsThreshold < 0)) return true;
  const inUse = await tx.cohort.count({
    where: { id: current.id, OR: [{ teachers: { some: {} } }, { enrollments: { some: {} } }] },
  });
  if (inUse || await cohortHasTrace(tx, current.id)) return true;
  if (changingTemplate && (typeof patch.templateId !== "string" || !patch.templateId ||
      !await lockNewCohortTemplate(tx, patch.templateId))) return true;
  return false;
}

