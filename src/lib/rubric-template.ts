import {
  isCanonicalCapabilityCode,
  type CanonicalCapabilityCode,
} from "./capability-taxonomy";

export type RubricScene = "rehearsal" | "inspection" | "parent_meeting";
export type RubricGradeMode = "pct" | "absolute_total";
export type RubricPublicMode = "disabled" | "band_only" | "band_and_focus";
export type RubricInputMode = "numeric" | "dropdown_level";

export interface RubricSectionDef {
  key: string;
  label: string;
  optional: boolean;
  isBonus?: boolean;
}

export interface RubricLevelOption {
  label: string;
  score: number;
}

export interface RubricItemDef {
  key: string;
  label: string;
  section: string;
  max: number;
  capabilityCodes: CanonicalCapabilityCode[];
  isBonus?: boolean;
  options?: RubricLevelOption[];
}

export interface RubricGradeBand {
  /** 百分比模式为 0–100；绝对总分模式为总分阈值（如 90/80/70/60）。 */
  min: number;
  label: string;
  /** 新师端 4 档温和阶梯映射序号（1=起步探索, 2=稳步进阶, 3=流畅驾驭, 4=示范标杆）。 */
  publicTier?: 1 | 2 | 3 | 4;
  tone?: "growth" | "brand" | "warm" | "danger" | "neutral";
}

export interface RubricTemplateSpec {
  code: string;
  name: string;
  scene: RubricScene;
  project: string; // "" 表示全项目通用
  description: string;
  inputMode: RubricInputMode;
  gradeMode: RubricGradeMode;
  alertThresholdPct: number;
  publicMode: RubricPublicMode;
  sections: RubricSectionDef[];
  items: RubricItemDef[];
  gradeBands: RubricGradeBand[];
}

/**
 * 模板 T1：批磨课互评表（5 项 × 20 分 = 100 分，映射至优质课堂能力 1–7）。
 * 对应附件 1《双语寒假备课教师互评表》。
 */
export const DEFAULT_RUBRIC_T1_REHEARSAL: RubricTemplateSpec = {
  code: "rehearsal_t1_v1",
  name: "批磨课互评表（5 项 100 分）",
  scene: "rehearsal",
  project: "",
  description: "适用于日常集体批磨课与同伴互评，含表级共同学习心得（不复制到个人）。",
  inputMode: "numeric",
  gradeMode: "pct",
  alertThresholdPct: 70,
  publicMode: "band_and_focus",
  sections: [{ key: "classroom", label: "磨课互评", optional: false }],
  items: [
    { key: "teachingGoal", label: "教学目标", section: "classroom", max: 20, capabilityCodes: ["c1_goal"] },
    { key: "contentDesign", label: "教学内容设计", section: "classroom", max: 20, capabilityCodes: ["c2_design", "c3_flow"] },
    { key: "materialsBoard", label: "教具与板书设计", section: "classroom", max: 20, capabilityCodes: ["c5_tools"] },
    { key: "languageAccuracy", label: "教师语言准确性", section: "classroom", max: 20, capabilityCodes: ["c4_language"] },
    { key: "interactionMgmt", label: "互动与课堂管理", section: "classroom", max: 20, capabilityCodes: ["c6_management", "c7_interaction"] },
  ],
  gradeBands: [
    { min: 88, label: "示范标杆", publicTier: 4, tone: "growth" },
    { min: 78, label: "流畅驾驭", publicTier: 3, tone: "brand" },
    { min: 68, label: "稳步进阶", publicTier: 2, tone: "warm" },
    { min: 0, label: "起步探索", publicTier: 1, tone: "neutral" },
  ],
};

/**
 * 模板 T2：家长会课检评分表（6 主项 100 + 2 附加项 4 = 104 分，绝对总分制）。
 * 对应附件 2《家长会课检评分表》。
 */
export const DEFAULT_RUBRIC_T2_PARENT_MEETING: RubricTemplateSpec = {
  code: "parent_meeting_t2_v1",
  name: "家长会课检评分表（100+4 附加分）",
  scene: "parent_meeting",
  project: "",
  description: "适用于家长会展示与答辩应变专项课检，支持下拉档位与附加分，绝对总分制。",
  inputMode: "dropdown_level",
  gradeMode: "absolute_total",
  alertThresholdPct: 60,
  publicMode: "disabled",
  sections: [
    { key: "presentation", label: "家长会展示", optional: false },
    { key: "qa", label: "答辩应变", optional: false },
    { key: "bonus", label: "附加加分", optional: true, isBonus: true },
  ],
  items: [
    {
      key: "professionalTrust",
      label: "专业与信服",
      section: "presentation",
      max: 20,
      capabilityCodes: ["c2_design"],
      options: [
        { label: "优秀", score: 20 },
        { label: "合格", score: 14 },
        { label: "待提升", score: 8 },
      ],
    },
    {
      key: "expressionFluency",
      label: "表达与流畅",
      section: "presentation",
      max: 15,
      capabilityCodes: ["c4_language", "c8_empathy"],
      options: [
        { label: "优秀", score: 15 },
        { label: "合格", score: 10 },
        { label: "待提升", score: 6 },
      ],
    },
    {
      key: "contentStructure",
      label: "内容结构",
      section: "presentation",
      max: 15,
      capabilityCodes: ["c2_design", "c3_flow"],
      options: [
        { label: "优秀", score: 15 },
        { label: "合格", score: 10 },
        { label: "待提升", score: 6 },
      ],
    },
    {
      key: "interactionDesign",
      label: "互动设计",
      section: "presentation",
      max: 10,
      capabilityCodes: ["c7_interaction"],
      options: [
        { label: "优秀", score: 10 },
        { label: "合格", score: 7 },
        { label: "待提升", score: 4 },
      ],
    },
    {
      key: "renewalComm",
      label: "续费沟通",
      section: "presentation",
      max: 25,
      capabilityCodes: ["c9_problem_solving", "c10_actionable_advice"],
      options: [
        { label: "优秀", score: 25 },
        { label: "合格", score: 18 },
        { label: "待提升", score: 10 },
      ],
    },
    {
      key: "qaAgility",
      label: "答辩应变",
      section: "qa",
      max: 15,
      capabilityCodes: ["c9_problem_solving"],
      options: [
        { label: "优秀", score: 15 },
        { label: "合格", score: 10 },
        { label: "待提升", score: 6 },
      ],
    },
    {
      key: "bonusAppeal",
      label: "现场感染力",
      section: "bonus",
      max: 2,
      isBonus: true,
      capabilityCodes: ["c8_empathy"],
    },
    {
      key: "bonusInnovation",
      label: "创新设计",
      section: "bonus",
      max: 2,
      isBonus: true,
      capabilityCodes: ["c5_tools"],
    },
  ],
  gradeBands: [
    { min: 90, label: "优秀", publicTier: 4, tone: "growth" },
    { min: 80, label: "良好", publicTier: 3, tone: "brand" },
    { min: 70, label: "合格", publicTier: 2, tone: "warm" },
    { min: 60, label: "待提升", publicTier: 1, tone: "warm" },
    { min: 0, label: "不合格", publicTier: 1, tone: "danger" },
  ],
};

/**
 * 模板 T3：新教师课检评分表（磨课 70 + 磨服 30 = 100 分，1 对 1 完整覆盖 10 维核心能力）。
 * 对应附件 3《新教师课检多评委打分与导师反馈工作簿》。
 * 默认得分率档位（已获业务确认）：≥70% 优秀标杆 / ≥60% 达标通过 / ≥50% 关注复检 / <50% 重点预警。
 */
export const DEFAULT_RUBRIC_T3_INSPECTION: RubricTemplateSpec = {
  code: "inspection_t3_v1",
  name: "新教师课检表（磨课 70 + 磨服 30）",
  scene: "inspection",
  project: "",
  description: "1 对 1 覆盖优质课堂 7 项与家校沟通 3 项，支持按人开启或关闭磨服分块。",
  inputMode: "numeric",
  gradeMode: "pct",
  alertThresholdPct: 50,
  publicMode: "band_and_focus",
  sections: [
    { key: "classroom", label: "磨课部分", optional: false },
    { key: "service", label: "磨服部分", optional: true },
  ],
  items: [
    { key: "c1_goal", label: "1.教学目标", section: "classroom", max: 10, capabilityCodes: ["c1_goal"] },
    { key: "c2_design", label: "2.教学内容与设计", section: "classroom", max: 10, capabilityCodes: ["c2_design"] },
    { key: "c3_flow", label: "3.教学流程", section: "classroom", max: 10, capabilityCodes: ["c3_flow"] },
    { key: "c4_language", label: "4.教学语言", section: "classroom", max: 10, capabilityCodes: ["c4_language"] },
    { key: "c5_tools", label: "5.教学工具", section: "classroom", max: 10, capabilityCodes: ["c5_tools"] },
    { key: "c6_management", label: "6.课堂管理", section: "classroom", max: 10, capabilityCodes: ["c6_management"] },
    { key: "c7_interaction", label: "7.教学互动", section: "classroom", max: 10, capabilityCodes: ["c7_interaction"] },
    { key: "c8_empathy", label: "8.情感表达能力", section: "service", max: 10, capabilityCodes: ["c8_empathy"] },
    { key: "c9_problem_solving", label: "9.解决问题能力", section: "service", max: 10, capabilityCodes: ["c9_problem_solving"] },
    { key: "c10_actionable_advice", label: "10.建议可操作性", section: "service", max: 10, capabilityCodes: ["c10_actionable_advice"] },
  ],
  gradeBands: [
    { min: 70, label: "优秀标杆", publicTier: 4, tone: "growth" },
    { min: 60, label: "达标通过", publicTier: 3, tone: "brand" },
    { min: 50, label: "关注复检", publicTier: 2, tone: "warm" },
    { min: 0, label: "重点预警", publicTier: 1, tone: "danger" },
  ],
};

export const BUILTIN_RUBRIC_TEMPLATES: readonly RubricTemplateSpec[] = [
  DEFAULT_RUBRIC_T1_REHEARSAL,
  DEFAULT_RUBRIC_T2_PARENT_MEETING,
  DEFAULT_RUBRIC_T3_INSPECTION,
] as const;

export function getBuiltinTemplateByCode(code: string): RubricTemplateSpec | undefined {
  return BUILTIN_RUBRIC_TEMPLATES.find((t) => t.code === code);
}

export interface HydratedRubricVersion {
  id?: string;
  familyId?: string;
  familyCode: string;
  familyName: string;
  scene: RubricScene;
  project: string;
  version: number;
  gradeMode: RubricGradeMode;
  alertThresholdPct: number;
  publicMode: RubricPublicMode;
  sections: RubricSectionDef[];
  items: RubricItemDef[];
  gradeBands: RubricGradeBand[];
}

export function hydrateTemplateVersionFromRow(row: {
  id?: string;
  familyId?: string;
  version: number;
  itemsJson: string;
  sectionsJson: string;
  gradeMode: string;
  gradeBandsJson: string;
  alertThresholdPct: number;
  publicMode: string;
  family: { code: string; name: string; scene: string; project: string };
}): HydratedRubricVersion | null {
  try {
    const items = JSON.parse(row.itemsJson) as RubricItemDef[];
    const sections = JSON.parse(row.sectionsJson) as RubricSectionDef[];
    const gradeBands = JSON.parse(row.gradeBandsJson) as RubricGradeBand[];
    if (!Array.isArray(items) || items.length === 0) return null;
    if (!Array.isArray(sections) || sections.length === 0) return null;
    if (!Array.isArray(gradeBands) || gradeBands.length === 0) return null;
    const scene: RubricScene =
      row.family.scene === "inspection" || row.family.scene === "parent_meeting"
        ? row.family.scene
        : "rehearsal";
    const gradeMode: RubricGradeMode =
      row.gradeMode === "absolute_total" ? "absolute_total" : "pct";
    const publicMode: RubricPublicMode =
      row.publicMode === "band_and_focus" || row.publicMode === "band_only" || row.publicMode === "disabled"
        ? row.publicMode
        : "disabled";
    return {
      id: row.id,
      familyId: row.familyId,
      familyCode: row.family.code,
      familyName: row.family.name,
      scene,
      project: row.family.project,
      version: row.version,
      gradeMode,
      alertThresholdPct: Number.isFinite(row.alertThresholdPct) ? row.alertThresholdPct : 60,
      publicMode,
      sections,
      items,
      gradeBands,
    };
  } catch {
    return null;
  }
}

export function validateRubricTemplateDraft(input: {
  items: unknown;
  sections: unknown;
  gradeBands: unknown;
  gradeMode: unknown;
  alertThresholdPct: unknown;
  publicMode: unknown;
}): { ok: true; items: RubricItemDef[]; sections: RubricSectionDef[]; gradeBands: RubricGradeBand[]; gradeMode: RubricGradeMode; alertThresholdPct: number; publicMode: RubricPublicMode } | { ok: false; error: string } {
  if (!Array.isArray(input.sections) || input.sections.length === 0) {
    return { ok: false, error: "评分模板至少需要 1 个分块。" };
  }
  const sectionKeys = new Set<string>();
  const sections: RubricSectionDef[] = [];
  for (const s of input.sections) {
    const obj = (s ?? {}) as Partial<RubricSectionDef>;
    const key = String(obj.key ?? "").trim();
    const label = String(obj.label ?? "").trim();
    if (!key || !label) return { ok: false, error: "每个分块都必须填写键名与显示名称。" };
    if (sectionKeys.has(key)) return { ok: false, error: `分块键名「${key}」重复。` };
    sectionKeys.add(key);
    sections.push({ key, label, optional: Boolean(obj.optional), isBonus: Boolean(obj.isBonus) });
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { ok: false, error: "评分模板至少需要 1 个评分项。" };
  }
  const itemKeys = new Set<string>();
  const items: RubricItemDef[] = [];
  for (const it of input.items) {
    const obj = (it ?? {}) as Partial<RubricItemDef>;
    const key = String(obj.key ?? "").trim();
    const label = String(obj.label ?? "").trim();
    const section = String(obj.section ?? "").trim();
    const max = Number(obj.max);
    if (!key || !label) return { ok: false, error: "每个评分项都必须填写键名与名称。" };
    if (itemKeys.has(key)) return { ok: false, error: `评分项键名「${key}」重复。` };
    if (!sectionKeys.has(section)) return { ok: false, error: `评分项「${label}」引用了不存在的分块。` };
    if (!Number.isFinite(max) || max <= 0 || max > 1000) {
      return { ok: false, error: `评分项「${label}」满分须为正数且不超过 1000。` };
    }
    const rawCaps = Array.isArray(obj.capabilityCodes) ? obj.capabilityCodes : [];
    const invalidCap = rawCaps.find((c) => !isCanonicalCapabilityCode(String(c)));
    if (invalidCap !== undefined) {
      return { ok: false, error: `评分项「${label}」包含无效的能力编码：${String(invalidCap)}。` };
    }
    const capabilityCodes = rawCaps.map((c) => String(c) as CanonicalCapabilityCode);
    itemKeys.add(key);
    items.push({
      key,
      label,
      section,
      max,
      capabilityCodes,
      isBonus: Boolean(obj.isBonus),
      options: Array.isArray(obj.options)
        ? obj.options
            .map((o) => ({ label: String(o?.label ?? "").trim(), score: Number(o?.score) }))
            .filter((o) => o.label && Number.isFinite(o.score) && o.score >= 0 && o.score <= max)
        : undefined,
    });
  }

  if (!Array.isArray(input.gradeBands) || input.gradeBands.length === 0) {
    return { ok: false, error: "至少需要配置 1 条分档线。" };
  }
  const gradeBands: RubricGradeBand[] = [];
  for (const b of input.gradeBands) {
    const obj = (b ?? {}) as Partial<RubricGradeBand>;
    const min = Number(obj.min);
    const label = String(obj.label ?? "").trim();
    if (!Number.isFinite(min) || min < 0 || !label) {
      return { ok: false, error: "分档线必须包含有效的下限分数和名称。" };
    }
    const publicTier =
      obj.publicTier === 1 || obj.publicTier === 2 || obj.publicTier === 3 || obj.publicTier === 4
        ? obj.publicTier
        : undefined;
    gradeBands.push({ min, label, publicTier, tone: obj.tone });
  }
  gradeBands.sort((a, b) => b.min - a.min);

  const gradeMode: RubricGradeMode =
    input.gradeMode === "absolute_total" ? "absolute_total" : "pct";
  const alertThresholdPct = Number(input.alertThresholdPct);
  if (!Number.isFinite(alertThresholdPct) || alertThresholdPct < 0 || alertThresholdPct > 100) {
    return { ok: false, error: "预警得分率阈值须在 0–100 之间。" };
  }
  if (
    input.publicMode !== "disabled" &&
    input.publicMode !== "band_only" &&
    input.publicMode !== "band_and_focus"
  ) {
    return { ok: false, error: "公开展示模式须为 disabled / band_only / band_and_focus。" };
  }
  const publicMode: RubricPublicMode = input.publicMode;

  return { ok: true, items, sections, gradeBands, gradeMode, alertThresholdPct, publicMode };
}

export function serializeSpecForDb(spec: RubricTemplateSpec) {
  return {
    itemsJson: JSON.stringify(spec.items),
    sectionsJson: JSON.stringify(spec.sections),
    gradeMode: spec.gradeMode,
    gradeBandsJson: JSON.stringify(spec.gradeBands),
    alertThresholdPct: spec.alertThresholdPct,
    publicMode: spec.publicMode,
  };
}
