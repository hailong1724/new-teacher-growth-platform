import { normalizeScorePct } from "./rubric-scoring";

export interface RehearsalLogCandidate {
  id: string;
  logType: string;
  logDate: string;
  courseLevel?: string | null;
  unitTopic?: string | null;
  score?: number | null;
  scorePct?: number | null;
  rubricScoresJson?: string | null;
  sectionScoresJson?: string | null;
  templateVersionId?: string | null;
  createdAt?: string | Date | null;
}

export interface RehearsalSeriesPoint {
  id: string;
  date: string;
  label: string;
  courseLevel: string;
  unitTopic: string;
  score: number | null;
  scorePct: number;
  hasRubric: boolean;
  templateVersionId: string | null;
}

/**
 * 提取纯粹的磨课走势序列（修复 Defect #1）：
 * - 严格只保留 `logType === "磨课记录"`，绝不混入线上督课、线下督课、AI督课预警或新师自打卡；
 * - 统一输出 0–100 归一化 `scorePct`，确保 70 分制（无磨服 T3）与 100 分制（T1/含磨服 T3）可安全同图比较；
 * - 按 `logDate` 升序排列。
 */
function resolveEffectiveMaxFromSections(sectionScoresJson?: string | null): number {
  if (!sectionScoresJson || !sectionScoresJson.trim()) return 100;
  try {
    const parsed = JSON.parse(sectionScoresJson) as Record<string, { max?: unknown; isBonus?: unknown }>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return 100;
    let sum = 0;
    for (const sec of Object.values(parsed)) {
      if (!sec || sec.isBonus) continue;
      const max = Number(sec.max);
      if (Number.isFinite(max) && max > 0) sum += max;
    }
    return sum > 0 ? sum : 100;
  } catch {
    return 100;
  }
}

export function buildPureRehearsalSeries(
  logs: readonly RehearsalLogCandidate[]
): RehearsalSeriesPoint[] {
  const filtered = logs
    .filter((log) => log && log.logType === "磨课记录")
    .map((log) => {
      const effectiveMax = resolveEffectiveMaxFromSections(log.sectionScoresJson);
      const pct = normalizeScorePct(log.score, log.scorePct, effectiveMax);
      if (pct === null) return null;
      const date = String(log.logDate || "").slice(0, 10);
      if (!date) return null;
      const courseLevel = String(log.courseLevel || "").trim();
      const unitTopic = String(log.unitTopic || "").trim();
      return {
        id: log.id,
        date,
        label: unitTopic ? `${date.slice(5)} · ${unitTopic}` : date.slice(5),
        courseLevel,
        unitTopic,
        score: typeof log.score === "number" && Number.isFinite(log.score) ? log.score : null,
        scorePct: pct,
        hasRubric: Boolean(log.rubricScoresJson && log.rubricScoresJson.trim()),
        templateVersionId: log.templateVersionId ?? null,
        _sortTime: log.createdAt ? new Date(log.createdAt).getTime() : 0,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.date.localeCompare(b.date) || a._sortTime - b._sortTime);

  return filtered.map(({ _sortTime: _ignored, ...rest }) => rest);
}

/**
 * 判断某批日志中磨课得分率是否呈改善/稳定/需关注趋势（纯内部辅助，不透传给新师裸分）。
 */
export function summarizeRehearsalTrendDelta(series: readonly RehearsalSeriesPoint[]): {
  latestPct: number | null;
  previousPct: number | null;
  deltaPct: number | null;
  direction: "up" | "steady" | "down" | "insufficient";
} {
  if (series.length === 0) {
    return { latestPct: null, previousPct: null, deltaPct: null, direction: "insufficient" };
  }
  const latestPct = series[series.length - 1].scorePct;
  if (series.length < 2) {
    return { latestPct, previousPct: null, deltaPct: null, direction: "insufficient" };
  }
  const previousPct = series[series.length - 2].scorePct;
  const deltaPct = Math.round((latestPct - previousPct) * 10) / 10;
  const direction = deltaPct >= 3 ? "up" : deltaPct <= -3 ? "down" : "steady";
  return { latestPct, previousPct, deltaPct, direction };
}
