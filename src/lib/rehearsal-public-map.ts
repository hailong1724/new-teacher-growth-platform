import {
  aggregateCapabilityScores,
  pickStrengthAndFocusCapabilities,
  type CapabilityObservationSample,
} from "./capability-taxonomy";
import {
  buildPureRehearsalSeries,
  summarizeRehearsalTrendDelta,
  type RehearsalLogCandidate,
} from "./rehearsal-series";
import type { RubricPublicMode } from "./rubric-template";

export type GrowthBandTier = 1 | 2 | 3 | 4;

export interface GrowthBandMeta {
  tier: GrowthBandTier;
  label: "起步探索" | "稳步进阶" | "流畅驾驭" | "示范标杆";
  description: string;
}

export const PUBLIC_GROWTH_BANDS: readonly GrowthBandMeta[] = [
  { tier: 1, label: "起步探索", description: "正在建立基本课堂节奏，跟着导师一起拆解要点。" },
  { tier: 2, label: "稳步进阶", description: "核心环节已能跑通，继续把细节练得更稳。" },
  { tier: 3, label: "流畅驾驭", description: "整体授课自然流畅，互动与引导逐步成熟。" },
  { tier: 4, label: "示范标杆", description: "课堂稳定且有亮点，可以尝试提炼可复用经验。" },
] as const;

export interface PublicGrowthStepPoint {
  date: string;
  label: string;
  tier: GrowthBandTier;
  tierLabel: GrowthBandMeta["label"];
}

/**
 * 新师端 A1 严格白名单 DTO：
 * 严禁包含任何 score / scorePct / radarMentorAvg / rubricScoresJson / 评委原话！
 */
export interface PublicRehearsalGrowthDTO {
  visible: boolean;
  currentTier: GrowthBandTier | null;
  currentTierLabel: string;
  progressTag: "稳步提升中" | "保持稳定" | "建议回看重点练习" | "持续累积中" | "待首次磨课";
  steps: PublicGrowthStepPoint[];
  strengthDimensions: string[];
  focusDimensions: string[];
  encouragementNote: string;
}

export function mapPctToGrowthBand(scorePct: number): GrowthBandMeta {
  if (scorePct >= 88) return PUBLIC_GROWTH_BANDS[3];
  if (scorePct >= 78) return PUBLIC_GROWTH_BANDS[2];
  if (scorePct >= 68) return PUBLIC_GROWTH_BANDS[1];
  return PUBLIC_GROWTH_BANDS[0];
}

/**
 * 根据模板自定义档位序号或默认得分率换算 4 档定性成长阶梯。
 */
export function resolvePublicTier(
  scorePct: number,
  templateBands?: readonly { min: number; publicTier?: GrowthBandTier }[],
  gradeMode: "pct" | "absolute_total" = "pct",
  rawScore?: number | null
): GrowthBandMeta {
  if (templateBands?.length) {
    const metric = gradeMode === "absolute_total" && typeof rawScore === "number" ? rawScore : scorePct;
    const hit = [...templateBands]
      .sort((a, b) => b.min - a.min)
      .find((b) => metric >= b.min);
    if (hit?.publicTier) {
      return PUBLIC_GROWTH_BANDS[hit.publicTier - 1];
    }
  }
  return mapPctToGrowthBand(scorePct);
}

/**
 * 服务端将内部磨课记录与能力映射样本转换为新师端 A1 安全白名单 DTO。
 */
export function buildPublicRehearsalGrowthDTO(options: {
  logs: readonly RehearsalLogCandidate[];
  capabilitySamples?: readonly CapabilityObservationSample[];
  publicMode?: RubricPublicMode;
  templateBands?: readonly { min: number; publicTier?: GrowthBandTier }[];
}): PublicRehearsalGrowthDTO {
  const mode =
    options.publicMode === "band_and_focus" || options.publicMode === "band_only"
      ? options.publicMode
      : "disabled";
  if (mode === "disabled") {
    return {
      visible: false,
      currentTier: null,
      currentTierLabel: "暂未开启展示",
      progressTag: "待首次磨课",
      steps: [],
      strengthDimensions: [],
      focusDimensions: [],
      encouragementNote: "当前项目未开启阶段成长阶梯展示，可查看导师的文字鼓励与练习建议。",
    };
  }

  const series = buildPureRehearsalSeries(options.logs);
  if (series.length === 0) {
    return {
      visible: true,
      currentTier: null,
      currentTierLabel: "待首次磨课",
      progressTag: "待首次磨课",
      steps: [],
      strengthDimensions: [],
      focusDimensions: [],
      encouragementNote: "完成第一次磨课后，这里会用轻松的成长阶梯陪你一起看见进步。",
    };
  }

  const steps: PublicGrowthStepPoint[] = series.map((pt, index) => {
    const band = resolvePublicTier(pt.scorePct, options.templateBands);
    return {
      date: pt.date,
      // 严禁拼入自由文本 unitTopic，防止内部评语或裸分通过标签泄漏给新师
      label: `${pt.date.slice(5)} · 第 ${index + 1} 次`,
      tier: band.tier,
      tierLabel: band.label,
    };
  });

  const latestStep = steps[steps.length - 1];
  const trend = summarizeRehearsalTrendDelta(series);
  const progressTag: PublicRehearsalGrowthDTO["progressTag"] =
    trend.direction === "up"
      ? "稳步提升中"
      : trend.direction === "steady"
        ? "保持稳定"
        : trend.direction === "down"
          ? "建议回看重点练习"
          : "持续累积中";

  let strengthDimensions: string[] = [];
  let focusDimensions: string[] = [];
  if (mode === "band_and_focus" && options.capabilitySamples?.length) {
    const aggregated = aggregateCapabilityScores(options.capabilitySamples);
    const picked = pickStrengthAndFocusCapabilities(aggregated, 2);
    strengthDimensions = picked.strengths.map((s) => s.label);
    focusDimensions = picked.focus.map((s) => s.label);
  }

  const bandMeta = PUBLIC_GROWTH_BANDS[latestStep.tier - 1];
  return {
    visible: true,
    currentTier: latestStep.tier,
    currentTierLabel: latestStep.tierLabel,
    progressTag,
    steps,
    strengthDimensions,
    focusDimensions,
    encouragementNote: bandMeta.description,
  };
}
