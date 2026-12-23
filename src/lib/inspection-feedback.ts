/**
 * 多评委课检反馈聚合与导师可读化纯逻辑。
 *
 * 聚合规则（严格遵循业务口径）：
 * - 仅 rowStatus === "scored" 的记录进入均分分母；
 * - comment_only 仅汇总定性评语，不拉低均分；
 * - absent 标记为请假，不计 0 分；
 * - partial_scored 标记 hasPartialWarning，同样不进入均分分母；
 * - 所有输出给导师的文字都经过 sanitizeFeedbackForMentor 过滤过激/污名化原词，
 *   保留具体教学事实与可执行的改进行动。
 */

export type InspectionRowStatus = "scored" | "partial_scored" | "comment_only" | "absent";

export const INSPECTION_ROW_STATUSES: readonly InspectionRowStatus[] = [
  "scored",
  "partial_scored",
  "comment_only",
  "absent",
] as const;

export interface InspectionFeedbackRecord {
  id?: string;
  teacherId: string;
  teacherName?: string;
  project?: string;
  stageLabel?: string;
  judgeName?: string;
  judgeId?: string | null;
  rowStatus: string;
  hasServiceSection?: boolean;
  classroomScore?: number | null;
  classroomMax?: number | null;
  serviceScore?: number | null;
  serviceMax?: number | null;
  totalScore?: number | null;
  effectiveMaxScore?: number | null;
  scorePct?: number | null;
  itemScoresJson?: string;
  classroomStrengths?: string;
  classroomImprovements?: string;
  serviceStrengths?: string;
  serviceImprovements?: string;
  conclusion?: string;
  isPotentialModel?: boolean;
  mentorSummaryFeedback?: string;
  feedbackPushedAt?: string | null;
}

export interface TeacherInspectionFeedbackAggregate {
  teacherId: string;
  teacherName: string;
  project: string;
  stageLabel: string;
  totalRecords: number;
  scoredCount: number;
  commentOnlyCount: number;
  absentCount: number;
  partialScoredCount: number;
  hasPartialWarning: boolean;
  /** 当所有有效评委均请假时，标为请假，绝不按 0 分处理。 */
  isOnLeave: boolean;
  classroomAvgPct: number | null;
  serviceAvgPct: number | null;
  overallAvgPct: number | null;
  itemAverages: Record<string, number>;
  strengths: string[];
  improvements: string[];
  conclusions: string[];
  isPotentialModel: boolean;
  /** 场次记录上已确认/编辑保存的导师反馈摘要（取第一条非空内容）。 */
  confirmedFeedback: string;
  /** 按聚合结果自动生成的结构化「优点 / 待提升」摘要。 */
  suggestedSummaryFeedback: string;
  pushedAt: string | null;
}

const SANITIZE_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/一票否决/g, "需重点复核"],
  [/无药可救/g, "需要更多支持"],
  [/一无是处/g, "还有较大提升空间"],
  [/拖后腿/g, "需要更多支持"],
  [/淘汰/g, "调整安排"],
  [/开除/g, "调整安排"],
  [/废物/g, "暂未发挥优势"],
  [/垃圾/g, "有待提升"],
  [/差劲/g, "有待提升"],
  [/最差/g, "有待提升"],
  [/垫底/g, "有待提升"],
  [/没用/g, "有待提升"],
  [/不配/g, "尚需历练"],
  [/没救/g, "需要更多支持"],
  [/弱智|智障|愚蠢|蠢货/g, "有待提升"],
  [/滚蛋/g, "结束当前环节"],
  [/烂透|稀烂|很烂|太烂/g, "有待提升"],
];

/**
 * 过滤明显过激/污名化原词，替换为中性、面向改进的表述，保留具体教学事实。
 */
export function sanitizeFeedbackForMentor(text: unknown): string {
  if (typeof text !== "string") return "";
  let cleaned = text;
  for (const [pattern, replacement] of SANITIZE_RULES) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  return cleaned.replace(/[ \t]{2,}/g, " ").replace(/\s+\n/g, "\n").trim();
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function pctOf(score: number | null | undefined, max: number | null | undefined): number | null {
  if (!isFiniteNumber(score) || !isFiniteNumber(max) || max <= 0) return null;
  return round1(clampPct((score / max) * 100));
}

function overallPctOf(record: InspectionFeedbackRecord): number | null {
  if (isFiniteNumber(record.scorePct)) return round1(clampPct(record.scorePct));
  const fromTotals = pctOf(record.totalScore, record.effectiveMaxScore);
  if (fromTotals !== null) return fromTotals;
  return pctOf(record.classroomScore, record.classroomMax);
}

function classroomPctOf(record: InspectionFeedbackRecord, overallPct: number | null): number | null {
  const direct = pctOf(record.classroomScore, record.classroomMax);
  return direct !== null ? direct : overallPct;
}

function servicePctOf(record: InspectionFeedbackRecord): number | null {
  const hasService =
    record.hasServiceSection ||
    (isFiniteNumber(record.serviceMax) && record.serviceMax > 0) ||
    isFiniteNumber(record.serviceScore);
  if (!hasService) return null;
  return pctOf(record.serviceScore, record.serviceMax);
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return round1(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function parseItemScores(raw: string | undefined): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (isFiniteNumber(value)) result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

function splitCommentPoints(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  return raw
    .split(/[\r\n;；]+/)
    .map((part) =>
      part
        .replace(/^\s*(?:[-*•·]+|\d+[.、)）])\s*/, "")
        .trim()
    )
    .filter(Boolean);
}

function mergeUniquePoints(rawPoints: readonly string[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const raw of rawPoints) {
    const sanitized = sanitizeFeedbackForMentor(raw);
    if (!sanitized) continue;
    const key = sanitized.replace(/\s+/g, " ").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(sanitized);
  }
  return merged;
}

export function buildMentorSummaryFeedback(
  aggregate: Pick<
    TeacherInspectionFeedbackAggregate,
    | "scoredCount"
    | "commentOnlyCount"
    | "absentCount"
    | "partialScoredCount"
    | "hasPartialWarning"
    | "classroomAvgPct"
    | "serviceAvgPct"
    | "overallAvgPct"
    | "strengths"
    | "improvements"
    | "isOnLeave"
  >
): string {
  const lines: string[] = [];
  if (aggregate.isOnLeave) {
    lines.push("【总体表现】本次课检记录为请假，暂不计入评分。");
  } else if (aggregate.scoredCount > 0 && aggregate.overallAvgPct !== null) {
    const parts = [`有效评委 ${aggregate.scoredCount} 位`, `平均得分率 ${aggregate.overallAvgPct}%`];
    if (aggregate.classroomAvgPct !== null) parts.push(`磨课 ${aggregate.classroomAvgPct}%`);
    if (aggregate.serviceAvgPct !== null) parts.push(`磨服 ${aggregate.serviceAvgPct}%`);
    if (aggregate.commentOnlyCount > 0) parts.push(`另有 ${aggregate.commentOnlyCount} 位评委仅填写评语`);
    if (aggregate.absentCount > 0) parts.push(`有 ${aggregate.absentCount} 位评委请假`);
    if (aggregate.hasPartialWarning) parts.push("存在部分评分记录，请结合完整评委意见查看");
    lines.push(`【总体表现】${parts.join("，")}。`);
  } else {
    const parts: string[] = [];
    if (aggregate.commentOnlyCount > 0) parts.push(`${aggregate.commentOnlyCount} 位评委仅填写评语`);
    if (aggregate.absentCount > 0) parts.push(`${aggregate.absentCount} 位评委请假`);
    if (aggregate.partialScoredCount > 0) parts.push(`${aggregate.partialScoredCount} 位评委仅完成部分评分`);
    lines.push(`【总体表现】${parts.length ? parts.join("，") : "暂未形成完整评分"}。`);
  }

  lines.push("【优点】");
  if (aggregate.strengths.length > 0) {
    for (const item of aggregate.strengths) lines.push(`- ${item}`);
  } else {
    lines.push("- 暂未填写具体优点");
  }

  lines.push("【待提升】");
  if (aggregate.improvements.length > 0) {
    for (const item of aggregate.improvements) lines.push(`- ${item}`);
  } else {
    lines.push("- 暂未填写具体待提升项");
  }

  return sanitizeFeedbackForMentor(lines.join("\n"));
}

/**
 * 按 teacherId 聚合同一场次的多位评委记录。
 */
export function aggregateInspectionTeacherFeedback(
  records: readonly InspectionFeedbackRecord[]
): TeacherInspectionFeedbackAggregate[] {
  const groups = new Map<string, InspectionFeedbackRecord[]>();
  for (const record of records) {
    if (!record || typeof record.teacherId !== "string" || !record.teacherId) continue;
    const list = groups.get(record.teacherId);
    if (list) list.push(record);
    else groups.set(record.teacherId, [record]);
  }

  const aggregates: TeacherInspectionFeedbackAggregate[] = [];

  for (const [teacherId, group] of groups) {
    const scored = group.filter((record) => record.rowStatus === "scored");
    const commentOnly = group.filter((record) => record.rowStatus === "comment_only");
    const absent = group.filter((record) => record.rowStatus === "absent");
    const partial = group.filter((record) => record.rowStatus === "partial_scored");

    const overallValues: number[] = [];
    const classroomValues: number[] = [];
    const serviceValues: number[] = [];
    const itemBuckets = new Map<string, number[]>();

    for (const record of scored) {
      const overall = overallPctOf(record);
      if (overall !== null) overallValues.push(overall);

      const classroom = classroomPctOf(record, overall);
      if (classroom !== null) classroomValues.push(classroom);

      const service = servicePctOf(record);
      if (service !== null) serviceValues.push(service);

      const items = parseItemScores(record.itemScoresJson);
      for (const [key, value] of Object.entries(items)) {
        const bucket = itemBuckets.get(key);
        if (bucket) bucket.push(value);
        else itemBuckets.set(key, [value]);
      }
    }

    const itemAverages: Record<string, number> = {};
    for (const [key, values] of itemBuckets) {
      const avg = average(values);
      if (avg !== null) itemAverages[key] = avg;
    }

    const strengthPoints: string[] = [];
    const improvementPoints: string[] = [];
    for (const record of group) {
      strengthPoints.push(
        ...splitCommentPoints(record.classroomStrengths),
        ...splitCommentPoints(record.serviceStrengths)
      );
      improvementPoints.push(
        ...splitCommentPoints(record.classroomImprovements),
        ...splitCommentPoints(record.serviceImprovements)
      );
    }

    const conclusions: string[] = [];
    for (const record of group) {
      const text = typeof record.conclusion === "string" ? record.conclusion.trim() : "";
      if (text && !conclusions.includes(text)) conclusions.push(text);
    }

    const confirmedFeedback =
      group
        .map((record) => sanitizeFeedbackForMentor(record.mentorSummaryFeedback))
        .find((text) => text.length > 0) || "";

    const pushedAt =
      group
        .map((record) => (typeof record.feedbackPushedAt === "string" ? record.feedbackPushedAt : ""))
        .filter(Boolean)
        .sort()
        .pop() || null;

    const first = group[0];
    const teacherName =
      group.find((record) => record.teacherName && record.teacherName.trim())?.teacherName?.trim() ||
      "";
    const project =
      group.find((record) => record.project && record.project.trim())?.project?.trim() ||
      first.project ||
      "";
    const stageLabel =
      group.find((record) => record.stageLabel && record.stageLabel.trim())?.stageLabel?.trim() ||
      first.stageLabel ||
      "";

    const aggregateBase = {
      teacherId,
      teacherName,
      project,
      stageLabel,
      totalRecords: group.length,
      scoredCount: scored.length,
      commentOnlyCount: commentOnly.length,
      absentCount: absent.length,
      partialScoredCount: partial.length,
      hasPartialWarning: partial.length > 0,
      isOnLeave: group.length > 0 && scored.length === 0 && absent.length === group.length,
      classroomAvgPct: average(classroomValues),
      serviceAvgPct: average(serviceValues),
      overallAvgPct: average(overallValues),
      itemAverages,
      strengths: mergeUniquePoints(strengthPoints),
      improvements: mergeUniquePoints(improvementPoints),
      conclusions,
      isPotentialModel: group.some((record) => Boolean(record.isPotentialModel)),
      confirmedFeedback,
      pushedAt,
    };

    aggregates.push({
      ...aggregateBase,
      suggestedSummaryFeedback: buildMentorSummaryFeedback(aggregateBase),
    });
  }

  return aggregates;
}
