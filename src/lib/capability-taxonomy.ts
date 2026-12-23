/**
 * 新师核心能力 10 维统一标准（优质课堂 7 项 + 家校沟通 3 项）。
 * 所有评分模板（T1 批磨课互评 / T2 家长会课检 / T3 新教师课检 磨课+磨服）的分项
 * 均通过 capabilityCodes 映射到这 10 维标准能力，实现跨场景成长归集与横向对比。
 */

export type CapabilityGroupKey = "classroom" | "home_school";

export type CanonicalCapabilityCode =
  | "c1_goal"
  | "c2_design"
  | "c3_flow"
  | "c4_language"
  | "c5_tools"
  | "c6_management"
  | "c7_interaction"
  | "c8_empathy"
  | "c9_problem_solving"
  | "c10_actionable_advice";

export interface CanonicalCapabilityMeta {
  code: CanonicalCapabilityCode;
  order: number;
  label: string;
  shortLabel: string;
  group: CapabilityGroupKey;
  groupLabel: string;
  guide: string;
}

export const CANONICAL_CAPABILITIES: readonly CanonicalCapabilityMeta[] = [
  {
    code: "c1_goal",
    order: 1,
    label: "教学目标",
    shortLabel: "教学目标",
    group: "classroom",
    groupLabel: "优质课堂",
    guide: "目标清晰可观测，课末能检验学员实际掌握情况。",
  },
  {
    code: "c2_design",
    order: 2,
    label: "教学内容与设计",
    shortLabel: "内容设计",
    group: "classroom",
    groupLabel: "优质课堂",
    guide: "重难点准确、贴合学情，活动紧扣教学目标。",
  },
  {
    code: "c3_flow",
    order: 3,
    label: "教学流程",
    shortLabel: "教学流程",
    group: "classroom",
    groupLabel: "优质课堂",
    guide: "环节过渡自然，时间分配合理，节奏稳而不拖沓。",
  },
  {
    code: "c4_language",
    order: 4,
    label: "教学语言",
    shortLabel: "教学语言",
    group: "classroom",
    groupLabel: "优质课堂",
    guide: "发音准确、语速适中、表达简洁清晰，适合学员理解。",
  },
  {
    code: "c5_tools",
    order: 5,
    label: "教学工具",
    shortLabel: "教学工具",
    group: "classroom",
    groupLabel: "优质课堂",
    guide: "教具、课件、板书大小合适、使用规范且服务于目标。",
  },
  {
    code: "c6_management",
    order: 6,
    label: "课堂管理",
    shortLabel: "课堂管理",
    group: "classroom",
    groupLabel: "优质课堂",
    guide: "指令清楚、规则明确、有序组织活动并能及时拉回注意力。",
  },
  {
    code: "c7_interaction",
    order: 7,
    label: "教学互动",
    shortLabel: "教学互动",
    group: "classroom",
    groupLabel: "优质课堂",
    guide: "控制教师讲授占比，增加全员参与、有效提问与正向激励。",
  },
  {
    code: "c8_empathy",
    order: 8,
    label: "情感表达能力",
    shortLabel: "情感表达",
    group: "home_school",
    groupLabel: "家校沟通",
    guide: "先接住家长情绪与关切，沟通有温度、有亲和力。",
  },
  {
    code: "c9_problem_solving",
    order: 9,
    label: "解决问题能力",
    shortLabel: "解决问题",
    group: "home_school",
    groupLabel: "家校沟通",
    guide: "准确识别家长核心疑虑，结合学情给出专业回应。",
  },
  {
    code: "c10_actionable_advice",
    order: 10,
    label: "建议可操作性",
    shortLabel: "建议落地",
    group: "home_school",
    groupLabel: "家校沟通",
    guide: "给出家长回家就能照做的具体步骤和后续跟进节点。",
  },
] as const;

export const CAPABILITY_MAP: Record<CanonicalCapabilityCode, CanonicalCapabilityMeta> =
  Object.fromEntries(CANONICAL_CAPABILITIES.map((c) => [c.code, c])) as Record<
    CanonicalCapabilityCode,
    CanonicalCapabilityMeta
  >;

export const CLASSROOM_CAPABILITY_CODES: readonly CanonicalCapabilityCode[] =
  CANONICAL_CAPABILITIES.filter((c) => c.group === "classroom").map((c) => c.code);

export const HOME_SCHOOL_CAPABILITY_CODES: readonly CanonicalCapabilityCode[] =
  CANONICAL_CAPABILITIES.filter((c) => c.group === "home_school").map((c) => c.code);

export interface CapabilityObservationSample {
  capabilityCodes: readonly CanonicalCapabilityCode[];
  /** 得分率 0–100 */
  scorePct: number;
  date?: string;
  weight?: number;
}

export interface CapabilityAggregateItem {
  code: CanonicalCapabilityCode;
  order: number;
  label: string;
  shortLabel: string;
  group: CapabilityGroupKey;
  groupLabel: string;
  avgPct: number | null;
  sampleCount: number;
}

export function isCanonicalCapabilityCode(value: string): value is CanonicalCapabilityCode {
  return typeof value === "string" && Object.hasOwn(CAPABILITY_MAP, value);
}

export function displayCapabilityLabel(code: string): string {
  return isCanonicalCapabilityCode(code) ? CAPABILITY_MAP[code].label : code;
}

/**
 * 将来自 T1/T2/T3 不同模板的分项得分率聚合到 10 维标准能力。
 * 未被评估到的维度保持 avgPct: null、sampleCount: 0，绝不伪造默认分。
 */
export function aggregateCapabilityScores(
  samples: readonly CapabilityObservationSample[]
): CapabilityAggregateItem[] {
  const buckets = new Map<CanonicalCapabilityCode, { weightedSum: number; weightSum: number; count: number }>();
  for (const cap of CANONICAL_CAPABILITIES) {
    buckets.set(cap.code, { weightedSum: 0, weightSum: 0, count: 0 });
  }

  for (const sample of samples) {
    if (!Number.isFinite(sample.scorePct)) continue;
    const pct = Math.max(0, Math.min(100, sample.scorePct));
    const weight = Number.isFinite(sample.weight) && (sample.weight ?? 0) > 0 ? (sample.weight as number) : 1;
    const uniqueCodes = new Set(sample.capabilityCodes.filter((c) => isCanonicalCapabilityCode(c)));
    for (const code of uniqueCodes) {
      const bucket = buckets.get(code)!;
      bucket.weightedSum += pct * weight;
      bucket.weightSum += weight;
      bucket.count += 1;
    }
  }

  return CANONICAL_CAPABILITIES.map((cap) => {
    const bucket = buckets.get(cap.code)!;
    const avgPct = bucket.weightSum > 0 ? Math.round((bucket.weightedSum / bucket.weightSum) * 10) / 10 : null;
    return {
      code: cap.code,
      order: cap.order,
      label: cap.label,
      shortLabel: cap.shortLabel,
      group: cap.group,
      groupLabel: cap.groupLabel,
      avgPct,
      sampleCount: bucket.count,
    };
  });
}

/**
 * 根据聚合后的 10 维得分率提取亮点维度与下阶段聚焦维度名称（用于内部画像与新师端 A1 温和映射）。
 */
export function pickStrengthAndFocusCapabilities(
  aggregates: readonly CapabilityAggregateItem[],
  limit = 2
): { strengths: CapabilityAggregateItem[]; focus: CapabilityAggregateItem[] } {
  const scored = aggregates.filter((item) => item.avgPct !== null && item.sampleCount > 0);
  if (scored.length === 0) return { strengths: [], focus: [] };

  const effectiveLimit = scored.length >= 2 ? Math.min(limit, Math.floor(scored.length / 2)) : 1;
  const sortedDesc = [...scored].sort(
    (a, b) => (b.avgPct ?? 0) - (a.avgPct ?? 0) || a.order - b.order
  );
  const strengths = sortedDesc.slice(0, effectiveLimit);
  const strengthCodes = new Set(strengths.map((s) => s.code));

  const sortedAsc = [...scored]
    .filter((item) => !strengthCodes.has(item.code))
    .sort((a, b) => (a.avgPct ?? 0) - (b.avgPct ?? 0) || a.order - b.order);

  const focus = sortedAsc.slice(0, effectiveLimit);

  return { strengths, focus };
}
