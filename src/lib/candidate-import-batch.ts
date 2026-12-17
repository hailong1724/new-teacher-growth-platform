const candidateCohortFields = ["职前批次", "期次", "批次"] as const;

export const candidateBatchMessages = {
  explicit_conflict: "表中填写的期次互相矛盾，或与当前所选期次不同。这一行不会导入，请核对原表和所选期次。",
  missing_batch: "这行不是待入营，不能猜所属期次。请在表中补上期次，或选择确定的目标期次。",
} as const;
export type CandidateBatchIssue = keyof typeof candidateBatchMessages;
export type CandidateBatch = { cohortName: string; issue: CandidateBatchIssue | null };

export function candidateCohortValues(row: Record<string, unknown>) {
  return [...new Set(candidateCohortFields.map(field => String(row[field] ?? "").trim()).filter(Boolean))];
}

export function candidateImportStage(row: Record<string, unknown>) {
  return String(row["当前阶段"] || row["阶段"] || "").trim() || "待入营";
}

export function resolveCandidateBatch(
  explicit: readonly string[], selected: string, inferred: string, requiresCohort: boolean,
): CandidateBatch {
  if (explicit.length > 1 || (selected && explicit[0] && explicit[0] !== selected)) {
    return { cohortName: "", issue: "explicit_conflict" };
  }
  // Only real cells can conflict with a user's choice. Filename guesses never take precedence.
  const cohortName = explicit[0] || selected || inferred || "";
  return { cohortName, issue: !cohortName && requiresCohort ? "missing_batch" : null };
}

export function planCandidateRow(row: Record<string, unknown>, selected = "", inferred = "") {
  return resolveCandidateBatch(candidateCohortValues(row), selected, inferred, candidateImportStage(row) !== "待入营");
}

export function summarizeCandidateBatches(rows: readonly CandidateBatch[]) {
  const counts = new Map<string, number>();
  for (const { cohortName, issue } of rows) {
    if (!issue) counts.set(cohortName, (counts.get(cohortName) ?? 0) + 1);
  }
  return [...counts].map(([cohortName, count]) => ({ cohortName, count }));
}
