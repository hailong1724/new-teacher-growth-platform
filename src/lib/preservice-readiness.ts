/**
 * 职前开营材料齐备核验。
 *
 * 三项材料（申请表 / 性格测评 / 开营物料）默认由已有档案与报名记录自动推导，
 * 培训管理者可在工作台逐项纠正。纠正值只保存在 SystemConfig 的
 * `preservice_readiness:<enrollmentId>` 记录里，绝不写入报名成绩 JSON。
 */

export type ReadinessKey = "applyForm" | "gpi" | "material";

export type ReadinessOverride = {
  applyForm?: boolean;
  gpi?: boolean;
  material?: boolean;
  updatedBy?: string;
  updatedAt?: string;
};

export type PreserviceReadiness = {
  applyForm: boolean;
  gpi: boolean;
  material: boolean;
  applyFormManual: boolean;
  gpiManual: boolean;
  materialManual: boolean;
  readyCount: number;
  totalCount: 3;
  isComplete: boolean;
};

export function readinessConfigId(enrollmentId: string): string {
  return `preservice_readiness:${enrollmentId}`;
}

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function parseReadinessOverride(raw?: string | null): ReadinessOverride {
  if (typeof raw !== "string" || !raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const source = parsed as Record<string, unknown>;
  const result: ReadinessOverride = {};
  if (typeof source.applyForm === "boolean") result.applyForm = source.applyForm;
  if (typeof source.gpi === "boolean") result.gpi = source.gpi;
  if (typeof source.material === "boolean") result.material = source.material;
  if (typeof source.updatedBy === "string") result.updatedBy = source.updatedBy;
  if (typeof source.updatedAt === "string") result.updatedAt = source.updatedAt;
  return result;
}

export function resolvePreserviceReadiness(input: {
  assessment?: {
    interviewPdfName?: string | null;
    firstInterviewer?: string | null;
    gpiPdfName?: string | null;
    gpiRecommendation?: string | null;
    gpiBaseScore?: number | null;
  } | null;
  submissionCount: number;
  totalPoints: number;
  override?: ReadinessOverride | null;
}): PreserviceReadiness {
  const assessment = input.assessment ?? null;
  const autoApplyForm = Boolean(
    hasText(assessment?.interviewPdfName) || hasText(assessment?.firstInterviewer)
  );
  const autoGpi = Boolean(
    hasText(assessment?.gpiPdfName) ||
      hasText(assessment?.gpiRecommendation) ||
      (typeof assessment?.gpiBaseScore === "number" && Number.isFinite(assessment.gpiBaseScore))
  );
  const autoMaterial = Boolean(input.submissionCount > 0 || input.totalPoints > 0);

  const applyFormManual = typeof input.override?.applyForm === "boolean";
  const gpiManual = typeof input.override?.gpi === "boolean";
  const materialManual = typeof input.override?.material === "boolean";
  const applyForm = applyFormManual ? (input.override?.applyForm as boolean) : autoApplyForm;
  const gpi = gpiManual ? (input.override?.gpi as boolean) : autoGpi;
  const material = materialManual ? (input.override?.material as boolean) : autoMaterial;
  const readyCount = Number(applyForm) + Number(gpi) + Number(material);

  return {
    applyForm,
    gpi,
    material,
    applyFormManual,
    gpiManual,
    materialManual,
    readyCount,
    totalCount: 3,
    isComplete: readyCount === 3,
  };
}

export function summarizeMissingReadiness(
  rows: ReadonlyArray<{ name: string; stage?: string; readiness: PreserviceReadiness }>
): {
  missingCount: number;
  missingApplyFormNames: string[];
  missingGpiNames: string[];
  missingMaterialNames: string[];
} {
  const missingApplyFormNames: string[] = [];
  const missingGpiNames: string[] = [];
  const missingMaterialNames: string[] = [];
  for (const row of rows) {
    if (!row.readiness.applyForm) missingApplyFormNames.push(row.name);
    if (!row.readiness.gpi) missingGpiNames.push(row.name);
    if (!row.readiness.material) missingMaterialNames.push(row.name);
  }
  return {
    missingCount: missingApplyFormNames.length + missingGpiNames.length + missingMaterialNames.length,
    missingApplyFormNames,
    missingGpiNames,
    missingMaterialNames,
  };
}

export const TRAINER_QUICK_LEVELS = ["优秀", "合格", "不合格"] as const;
export type TrainerQuickLevel = (typeof TRAINER_QUICK_LEVELS)[number];

const TRAINER_LEVEL_PREFIX = /^【(优秀|合格|不合格)】/;

export function extractTrainerEvalLevel(text?: string | null): TrainerQuickLevel | null {
  if (typeof text !== "string") return null;
  const matched = TRAINER_LEVEL_PREFIX.exec(text.trimStart());
  return matched ? (matched[1] as TrainerQuickLevel) : null;
}

export function applyTrainerEvalLevel(
  text: string | null | undefined,
  level: TrainerQuickLevel
): string {
  const body = (text ?? "").trimStart();
  const current = extractTrainerEvalLevel(body);
  if (current === level) {
    return body.replace(new RegExp(`^【${level}】 ?`), "");
  }
  if (current) {
    return body.replace(TRAINER_LEVEL_PREFIX, `【${level}】`);
  }
  if (!body) return `【${level}】`;
  return `【${level}】 ${body}`;
}
