import { candidateCohortValues, candidateImportStage, resolveCandidateBatch } from "./candidate-import-batch";

export const CANDIDATE_PREVIEW_LIMIT = 1000;
export const PREVIEW_FIELD_LIMIT = 128;

export const candidatePreviewMessages = {
  missing_id: "缺少候选人编号。请用原始招聘名单核对，别用姓名代替编号。",
  missing_name: "缺少姓名。请回原表补全后重新检查。",
  id_columns_conflict: "同一行的编号字段不一致。请核对原表用的是哪个编号。",
  name_columns_conflict: "同一行的姓名字段不一致。请核对是否混入了别人的资料。",
  batch_conflict: "表内批次、所选批次或已有档案的批次不一致，请核对归属。",
  missing_batch: "当前阶段需要明确期次。请核对表中期次，或选择确定的目标期次。",
  id_identity_conflict: "同一个编号对应了不同姓名或批次，请核对原始招聘名单。",
  name_collision: "有同名或无法区分的记录，请用已核实的编号区分，不要按姓名合并。",
  duplicate_in_selection: "本次选择的表格里重复出现了这个编号，请确认只保留正确的一行。",
  existing_id: "已有可查看的档案使用这个编号，可能是重复导入，请先核对原档案。",
  attachment_unverified: "表中有附件引用。请从原始材料核对来源和归属；此次没有打开或上传附件。",
} as const;

export type CandidatePreviewIssue = keyof typeof candidatePreviewMessages;
export type CandidatePreviewInput = {
  ids: string[];
  names: string[];
  cohorts: string[];
  inferredCohort?: string;
  requiresCohort?: boolean;
  hasAttachment: boolean;
};
export type CandidatePreviewReport = {
  total: number;
  rows: { index: number; issues: CandidatePreviewIssue[] }[];
};
type KnownCandidate = { candidateCode: string; name: string; cohort: { name: string } | null };

const idFields = ["候选人编号", "编号", "candidateCode"];
const nameFields = ["姓名", "name", "新师姓名", "candidateName"];
const attachmentField = /^(?:gpiPdf(?:Key|Name)|interviewPdf(?:Key|Name)|(?:GPI|北森|测评|初试|复试|初复试|面试|简历|申请表)?(?:附件|PDF|原件)(?:名(?:称)?|来源|地址|链接|路径|编号)?)$/i;
function text(value: unknown): string {
  return (typeof value === "string" || typeof value === "number") ? String(value).trim() : "";
}
function values(raw: Record<string, unknown>, keys: string[]) {
  return [...new Set(keys.map(key => text(raw[key])).filter(Boolean))];
}

/** Minimize the preview payload: no contact details, comments, scores, filenames, or attachment paths. */
export function candidatePreviewInput(raw: Record<string, unknown>, inferredCohort = ""): CandidatePreviewInput {
  return {
    ids: values(raw, idFields),
    names: values(raw, nameFields),
    cohorts: candidateCohortValues(raw),
    ...(inferredCohort ? { inferredCohort } : {}),
    ...(candidateImportStage(raw) !== "待入营" ? { requiresCohort: true } : {}),
    hasAttachment: Object.entries(raw).some(([key, value]) => attachmentField.test(key.trim()) && Boolean(text(value))),
  };
}

function validatedStrings(raw: unknown, cap: number): string[] | null {
  if (!Array.isArray(raw) || raw.length > cap ||
      raw.some(value => typeof value !== "string" || value.length > PREVIEW_FIELD_LIMIT)) return null;
  return [...new Set(raw.map(value => value.trim()).filter(Boolean))];
}

export function validateCandidatePreview(body: unknown) {
  if (!body || typeof body !== "object" || !("rows" in body) || !Array.isArray(body.rows) ||
      !body.rows.length || body.rows.length > CANDIDATE_PREVIEW_LIMIT) return null;
  const chosen = "selectedCohort" in body ? body.selectedCohort : "";
  if (typeof chosen !== "string" || chosen.length > PREVIEW_FIELD_LIMIT) return null;
  const rows: CandidatePreviewInput[] = [];
  for (const raw of body.rows) {
    if (!raw || typeof raw !== "object" || typeof raw.hasAttachment !== "boolean") return null;
    const ids = validatedStrings(raw.ids, idFields.length);
    const names = validatedStrings(raw.names, nameFields.length);
    const cohorts = validatedStrings(raw.cohorts, 3);
    const inferred = raw.inferredCohort ?? "";
    if (!ids || !names || !cohorts || typeof inferred !== "string" || inferred.length > PREVIEW_FIELD_LIMIT ||
      (raw.requiresCohort !== undefined && typeof raw.requiresCohort !== "boolean")) return null;
    rows.push({
      ids, names, cohorts, hasAttachment: raw.hasAttachment,
      ...(inferred.trim() ? { inferredCohort: inferred.trim() } : {}),
      ...(raw.requiresCohort ? { requiresCohort: true } : {}),
    });
  }
  return { rows, selectedCohort: chosen.trim() };
}

type RowIdentity = { id: string; name: string; cohort: string };
function insert<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const existing = map.get(key);
  if (existing) existing.push(value);
  else map.set(key, [value]);
}

export function assessCandidatePreview(
  rows: CandidatePreviewInput[], visible: KnownCandidate[], selectedCohort = "",
): CandidatePreviewReport {
  const existingId = new Map(visible.map(row => [row.candidateCode, row]));
  const existingName = new Map<string, KnownCandidate[]>();
  for (const row of visible) insert(existingName, row.name, row);
  const batches = rows.map(row => resolveCandidateBatch(row.cohorts, selectedCohort, row.inferredCohort ?? "", !!row.requiresCohort));
  const identity = rows.map((row, index): RowIdentity => ({
    id: row.ids[0] || "", name: row.names[0] || "", cohort: batches[index].cohortName,
  }));
  const byId = new Map<string, RowIdentity[]>();
  const byName = new Map<string, RowIdentity[]>();
  for (const row of identity) {
    if (row.id) insert(byId, row.id, row);
    if (row.name) insert(byName, row.name, row);
  }

  const findings: CandidatePreviewReport["rows"] = [];
  for (const [index, raw] of rows.entries()) {
    const row = identity[index];
    const issues = new Set<CandidatePreviewIssue>();
    if (!row.id) issues.add("missing_id");
    if (!row.name) issues.add("missing_name");
    if (raw.ids.length > 1) issues.add("id_columns_conflict");
    if (raw.names.length > 1) issues.add("name_columns_conflict");
    if (batches[index].issue === "explicit_conflict") issues.add("batch_conflict");
    if (batches[index].issue === "missing_batch") issues.add("missing_batch");
    if (raw.hasAttachment) issues.add("attachment_unverified");

    const sameCode = byId.get(row.id) ?? [];
    if (sameCode.length > 1) {
      if (sameCode.some(peer => (row.name && peer.name && peer.name !== row.name) ||
          (row.cohort && peer.cohort && peer.cohort !== row.cohort))) {
        issues.add("id_identity_conflict");
      } else {
        issues.add("duplicate_in_selection");
      }
    }

    const match = existingId.get(row.id);
    if (match) {
      const namesDisagree = row.name && row.name !== match.name;
      const batchesDisagree = row.cohort && match.cohort?.name && row.cohort !== match.cohort.name;
      if (namesDisagree || batchesDisagree) issues.add("id_identity_conflict");
      else issues.add("existing_id");
      if (batchesDisagree) issues.add("batch_conflict");
    }

    const sameName = byName.get(row.name) ?? [];
    if (sameName.some(peer => peer !== row && (!row.id || row.id !== peer.id)) ||
        existingName.get(row.name)?.some(peer => !row.id || row.id !== peer.candidateCode)) {
      issues.add("name_collision");
    }
    if (issues.size) findings.push({ index, issues: [...issues] });
  }
  return { total: rows.length, rows: findings };
}
