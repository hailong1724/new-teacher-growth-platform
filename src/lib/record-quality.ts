export type ArchiveRow = {
  id: string; candidateCode: string; name: string; university: string; project: string;
  cohort: string; stage: string; exams: number; opinions: number;
};
export type MatchRow = ArchiveRow & { phone: string; history: boolean };
export const decisions = ["待核对", "同一人", "不同人"] as const;
export type Decision = typeof decisions[number];
export type Match = {
  key: string; version: string; decision: Decision;
  records: (ArchiveRow & { history: boolean })[];
};
export type QualityData = {
  current: number; pending: number; verified: number; review: number;
  history: number; flagged: number; scored: number; disputed: number; missingApproval: number;
  archive?: ArchiveRow[]; matches?: Match[];
};

export function needsReview(row: ArchiveRow) {
  // This legacy index contains no principal approvals. A stage alone is not proof.
  return !Number.isSafeInteger(row.exams) || row.exams < 1 || row.opinions !== 1 || row.stage === "待入职";
}

export function archiveNote(row: ArchiveRow) {
  const reasons = [];
  if (!row.exams) reasons.push("缺终试评分");
  if (row.opinions > 1) reasons.push("评委意见有分歧");
  if (row.stage === "待入职") reasons.push("缺录用终审凭据");
  return reasons.length ? "待核实 · " + reasons.join("、") : "仅供回顾 · 未核验最终结果";
}

// 同名本身不足以识别同一个人。仅使用明确的国内手机号，忽略空号、占位符和格式差异。
export function possibleMatches(rows: MatchRow[]) {
  const byPerson = new Map<string, MatchRow[]>();
  for (const row of rows) {
    const name = row.name.normalize("NFKC").trim().replace(/\s+/gu, "").toLowerCase();
    const phone = row.phone.normalize("NFKC").replace(/[\s()-]/g, "").replace(/^(?:\+86|0086)/, "");
    if (!name || !/^1[3-9]\d{9}$/.test(phone) || /^(\d)\1+$/.test(phone)) continue;
    const key = JSON.stringify([name, phone]);
    const list = byPerson.get(key) ?? [];
    list.push(row);
    byPerson.set(key, list);
  }
  return Array.from(byPerson.values()).filter(list => list.length > 1)
    .map(list => list.sort((a,b) => Number(b.history)-Number(a.history) || a.id.localeCompare(b.id)));
}
