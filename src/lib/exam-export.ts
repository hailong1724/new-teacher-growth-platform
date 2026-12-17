// 导出前核对名单，不把姓名、分数或评语写入操作记录。调用方只传本期本轮可见评分。
type ExamRow = {
  id: string;
  trainingRound?: number;
  updatedAt: string | Date;
  blindReviewLocked?: boolean;
  examEntry: { points: number };
  finalExams: { id: string }[];
};

export function examExportSnapshot(rows: ExamRow[]) {
  return JSON.stringify(rows.map(t => [
    t.id, t.trainingRound, t.updatedAt, t.examEntry.points,
    Boolean(t.blindReviewLocked), t.finalExams.map(e => e.id).sort(),
  ] as const).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

export function examExportMatches(t: {project: string; drawGroup?: string}, project: string, group: string) {
  return (project === "全部" || t.project === project) &&
    (group === "全部组别" || (t.drawGroup || "默认组") === group);
}
