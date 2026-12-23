import { CHURN_STAGES, parseStringListJson } from "./domain";
import { businessDate, isCalendarDate } from "./retention";
import { teacherReviewProgress } from "./probation-schedule";
import { displayStageLabel } from "./ui-copy";
import {
  aggregateCapabilityScores,
  isCanonicalCapabilityCode,
  type CanonicalCapabilityCode,
  type CapabilityAggregateItem,
  type CapabilityObservationSample,
} from "./capability-taxonomy";
import {
  buildPublicRehearsalGrowthDTO,
  type PublicRehearsalGrowthDTO,
} from "./rehearsal-public-map";
import {
  DEFAULT_RUBRIC_T1_REHEARSAL,
  DEFAULT_RUBRIC_T3_INSPECTION,
  type RubricPublicMode,
} from "./rubric-template";

export type TeacherGrowthBoardAudience = "teacher" | "staff";

export type GrowthDimensionTone = "growth" | "brand" | "warm" | "danger" | "neutral";

export type GrowthExamRecord = {
  isCurrent?: boolean;
  masked?: boolean;
  round?: number;
  judgeName?: string;
  grade?: string;
  teachingContent?: string;
  teachingForm?: string;
  teachingState?: string;
  result?: string;
  strengths?: string;
  improvements?: string;
};

export type GrowthRubricVersionLike = {
  id?: string;
  gradeMode?: string | null;
  publicMode?: string | null;
  gradeBandsJson?: string | null;
  itemsJson?: string | null;
  sectionsJson?: string | null;
  alertThresholdPct?: number | null;
  family?: { code?: string | null; scene?: string | null; project?: string | null } | null;
};

export type GrowthQualityInspectionRecordInput = {
  id?: string;
  teacherId?: string;
  sessionId?: string;
  scorePct?: number | null;
  totalScore?: number | null;
  effectiveMaxScore?: number | null;
  classroomScore?: number | null;
  classroomMax?: number | null;
  serviceScore?: number | null;
  serviceMax?: number | null;
  rowStatus?: string | null;
  conclusion?: string | null;
  itemScoresJson?: string | null;
  classroomStrengths?: string | null;
  classroomImprovements?: string | null;
  serviceStrengths?: string | null;
  serviceImprovements?: string | null;
  mentorSummaryFeedback?: string | null;
  feedbackPushedAt?: string | null;
  judgeName?: string | null;
  createdAt?: Date | string | null;
  session?: {
    inspectionDate?: string | null;
    scene?: string | null;
    templateVersion?: GrowthRubricVersionLike | null;
  } | null;
  templateVersion?: GrowthRubricVersionLike | null;
  [key: string]: unknown;
};

export type TeacherGrowthBoardInput = {
  id: string;
  name: string;
  project?: string | null;
  classRole?: string | null;
  stage: string;
  trainingRound?: number | null;
  finalDecisionStatus?: string | null;
  onboardDate?: string | null;
  onboardWeeks?: number | null;
  mentorName?: string | null;
  growthEvidence?: { received: boolean; taught: boolean };
  cohort?: { name?: string | null; status?: string | null } | null;
  learningScores?: {
    points?: number | null;
    subject?: number | null;
  } | null;
  preService?: {
    totalPoints?: number | null;
    subjectTestScore?: number | null;
    first4WeeksFocus?: string | null;
    focusTagsJson?: string | null;
    trainerStageEval?: string | null;
    trainerAttitudeEval?: string | null;
  } | null;
  finalExams?: GrowthExamRecord[] | null;
  examFeedback?: GrowthExamRecord[] | null;
  mentorshipLogs?: Array<{
    id?: string;
    logType?: string;
    score?: number | null;
    scorePct?: number | null;
    strengths?: string;
    improvements?: string;
    mentorReply?: string;
    logDate?: string;
    courseLevel?: string | null;
    unitTopic?: string | null;
    rubricScoresJson?: string | null;
    sectionScoresJson?: string | null;
    templateVersionId?: string | null;
    templateVersion?: GrowthRubricVersionLike | null;
    createdAt?: Date | string | null;
    [key: string]: unknown;
  }> | null;
  qualityInspectionRecords?: ReadonlyArray<GrowthQualityInspectionRecordInput> | null;
  capabilitySamples?: ReadonlyArray<CapabilityObservationSample> | null;
  publicMode?: RubricPublicMode | null;
  rubricPublicMode?: RubricPublicMode | null;
  rubricTemplateBands?: ReadonlyArray<{ min: number; publicTier?: 1 | 2 | 3 | 4 }> | null;
  templateVersion?: GrowthRubricVersionLike | null;
  teachingMetrics?: Array<{
    period?: string;
    attendanceRate?: number | null;
    trialConversionRate?: number | null;
    renewalRate?: number | null;
  }> | null;
  probationReview?: {
    status: string;
    mentorRecommend?: string | null;
    mentorComment?: string | null;
    extendUntil?: string | null;
  } | null;
};

export type GrowthDimension = {
  label: string;
  ratingText: string;
  tone: GrowthDimensionTone;
  detail: string;
  hasEvidence: boolean;
};

export type RegularizationChecklistItem = {
  key: string;
  label: string;
  done: boolean;
  current: boolean;
  hint: string;
};

export type TeacherGrowthBoardData = {
  audience: TeacherGrowthBoardAudience;
  stageLabel: string;
  journeyGoal: string;
  dataSourcesLabel: string;
  dimensions: GrowthDimension[];
  strengths: string[];
  focusGaps: string[];
  regularizationChecklist: RegularizationChecklistItem[];
  /** 新师端 A1 严格白名单成长阶梯 DTO（无任何裸分/评语/均分）。 */
  publicGrowth?: PublicRehearsalGrowthDTO;
  /** 内部人员可见的 10 维能力聚合画像。 */
  capabilityProfile?: CapabilityAggregateItem[];
  /** 内部人员可见的课检记录（按查看权限决定明细或已推送摘要）。 */
  qualityInspectionRecords?: GrowthQualityInspectionRecordView[];
};

export type GrowthQualityInspectionRecordView = {
  id?: string;
  teacherId?: string;
  sessionId?: string;
  inspectionDate: string;
  scorePct?: number | null;
  totalScore?: number | null;
  effectiveMaxScore?: number | null;
  classroomScore?: number | null;
  classroomMax?: number | null;
  serviceScore?: number | null;
  serviceMax?: number | null;
  conclusion: string;
  rowStatus: string;
  classroomStrengths?: string;
  classroomImprovements?: string;
  serviceStrengths?: string;
  serviceImprovements?: string;
  itemScoresJson?: string;
  mentorSummaryFeedback?: string;
  feedbackPushedAt?: string | null;
  judgeName?: string;
  sessionTitle?: string;
  scene?: string;
  createdAt?: Date | string | null;
  detailLevel: "full" | "pushed_summary";
};

export type GrowthBoardOptions = {
  includeQualityInspectionDetail?: boolean;
  includePushedQualitySummary?: boolean;
};

export type RubricDefaultBindingLike = {
  scene?: string | null;
  project?: string | null;
  courseLevel?: string | null;
  templateVersion?: GrowthRubricVersionLike | null;
};

type RubricLevel = "优秀" | "合格" | "不合格";

const LEVEL_RANK: Record<RubricLevel, number> = {
  不合格: 1,
  合格: 2,
  优秀: 3,
};

const PRE_SERVICE_STAGES = ["待入营", "职前培训中", "二培待分班"];
const ADMISSION_STAGES = ["待总监审批", "待人力核验", "待校长终审", "待入职"];
const ONBOARDED_STAGES = ["岗前培训中", "项目试用期", "独立阶段"];
const EMPTY_VALUES = "暂未录入，待补充";

// 只在反馈文本汇总时过滤明显不适合展示的内部/生硬词，避免把底层字段原样带到界面。
const OUTPUT_BLOCK_PATTERN =
  /\u6dd8\u6c70|\u4e00\u7968\u5426\u51b3|\u7559\u75d5|\u53e3\u5f84|\u77ed\u79bb|\u53f8\u9f84|\x47\x50\x49|\u5fc3\u7406\u98ce\u9669|\u6d41\u6c34|\u7b7e\u53d1|\u5e42\u7b49|\u4ea7\u80fd|\u77e9\u9635|\u5b57\u5178|day[12]/i;
// Filter tags with internal or negative labels for the teacher audience.
const TEACHER_TAG_BLOCK_PATTERN =
  /\u6dd8\u6c70|\u4e00\u7968\u5426\u51b3|\u98ce\u9669|\x47\x50\x49|\u5fc3\u7406|\u79bb\u804c|\u77ed\u79bb|\u4e0d\u5408\u683c|\u529d\u9000|\u8f9e\u9000/i;

function asRubricLevel(value: unknown): RubricLevel | null {
  return value === "优秀" || value === "合格" || value === "不合格" ? value : null;
}

function currentRoundRecords<T extends { round?: number }>(
  records: readonly T[],
  trainingRound?: number | null
): T[] {
  if (!records.length) return [];
  let round: number | null = typeof trainingRound === "number" && trainingRound > 0 ? trainingRound : null;
  if (round === null) {
    const rounds = records
      .map((record) => record.round)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    if (rounds.length) round = Math.max(...rounds);
  }
  if (round === null) return [...records];
  return records.filter((record) => record.round == null || record.round === round);
}

function aggregateLevel(levels: readonly RubricLevel[]): RubricLevel {
  const counts = new Map<RubricLevel, number>();
  for (const level of levels) counts.set(level, (counts.get(level) ?? 0) + 1);
  return [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || LEVEL_RANK[b[0]] - LEVEL_RANK[a[0]]
  )[0][0];
}

function buildExamDimension(
  label: string,
  field: "teachingContent" | "teachingForm" | "teachingState",
  records: readonly GrowthExamRecord[],
  audience: TeacherGrowthBoardAudience
): GrowthDimension {
  const levels = records
    .map((record) => asRubricLevel(record[field]))
    .filter((level): level is RubricLevel => level !== null);
  if (!levels.length) {
    return {
      label,
      ratingText: "待终试评定",
      tone: "neutral",
      detail: `${EMPTY_VALUES}。完成本轮终试评定后会自动更新。`,
      hasEvidence: false,
    };
  }
  const level = aggregateLevel(levels);
  return {
    label,
    ratingText: level,
    tone: level === "优秀" ? "growth" : level === "不合格" ? "danger" : "brand",
    detail:
      audience === "teacher"
        ? `依据已公开的终试评委反馈汇总（共 ${levels.length} 项记录）。`
        : `依据本轮 ${records.length} 条评委打分汇总（有效分项 ${levels.length} 项）。`,
    hasEvidence: true,
  };
}

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function qualityFeedbackPushed(record: GrowthQualityInspectionRecordInput): boolean {
  const value = record.feedbackPushedAt;
  if (typeof value === "string") return value.trim().length > 0;
  return Boolean(value);
}

function buildClassroomDimension(
  input: TeacherGrowthBoardInput,
  audience: TeacherGrowthBoardAudience
): GrowthDimension {
  const label = "带班与课堂成长";
  const logs = input.mentorshipLogs ?? [];
  const selfCheckins = logs.filter((log) => log.logType === "新师自打卡");
  const mentorLogs = logs.filter((log) => log.logType !== "新师自打卡");
  const metrics = (input.teachingMetrics ?? [])
    .filter(
      (metric) =>
        finiteNumber(metric.attendanceRate) !== null ||
        finiteNumber(metric.trialConversionRate) !== null ||
        finiteNumber(metric.renewalRate) !== null
    )
    .slice()
    .sort((a, b) => String(b.period ?? "").localeCompare(String(a.period ?? "")));

  if (audience === "teacher") {
    if (!logs.length && !metrics.length) {
      return {
        label,
        ratingText: "待补充",
        tone: "neutral",
        detail: `${EMPTY_VALUES}。入职后的带教记录与日常打卡会在这里汇总。`,
        hasEvidence: false,
      };
    }
    const parts: string[] = [];
    if (selfCheckins.length) parts.push(`已完成日常打卡 ${selfCheckins.length} 次`);
    if (mentorLogs.length) parts.push(`收到导师带教反馈 ${mentorLogs.length} 条`);
    if (metrics.length) parts.push("月度课堂表现记录已同步");
    const ratingText =
      mentorLogs.length && selfCheckins.length
        ? "打卡与带教反馈持续累积"
        : mentorLogs.length
          ? "导师带教反馈持续记录中"
          : selfCheckins.length
            ? "日常出勤打卡持续中"
            : "课堂出勤记录已同步";
    return {
      label,
      ratingText,
      tone: "growth",
      detail: `${parts.join("，")}。`,
      hasEvidence: true,
    };
  }

  if (!mentorLogs.length && !metrics.length) {
    return {
      label,
      ratingText: "待补充",
      tone: "neutral",
      detail: `${EMPTY_VALUES}。导师带教记录与月度授课反馈同步后会在这里汇总。`,
      hasEvidence: false,
    };
  }

  const latest = metrics[0];
  const scores = mentorLogs
    .map((log) => finiteNumber(log.score))
    .filter((score): score is number => score !== null);
  const averageScore = scores.length
    ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
    : null;

  if (latest) {
    const attendance = finiteNumber(latest.attendanceRate);
    const conversion = finiteNumber(latest.trialConversionRate);
    const renewal = finiteNumber(latest.renewalRate);
    const ratingText =
      attendance !== null
        ? `近月出勤 ${Math.round(attendance)}%`
        : conversion !== null
          ? `体验课转化 ${Math.round(conversion)}%`
          : renewal !== null
            ? `续班 ${Math.round(renewal)}%`
            : "课堂记录已同步";
    const detailParts = [`已汇总 ${metrics.length} 个月授课反馈`];
    detailParts.push(
      mentorLogs.length
        ? `导师带教记录 ${mentorLogs.length} 条`
        : `导师带教记录${EMPTY_VALUES}`
    );
    if (averageScore !== null) detailParts.push(`带教均分约 ${averageScore} 分`);
    return {
      label,
      ratingText,
      tone: "brand",
      detail: `${detailParts.join("，")}。`,
      hasEvidence: true,
    };
  }

  const detailParts = [`已汇总导师带教记录 ${mentorLogs.length} 条`];
  if (averageScore !== null) detailParts.push(`带教均分约 ${averageScore} 分`);
  detailParts.push(`月度授课反馈${EMPTY_VALUES}`);
  return {
    label,
    ratingText: `带教记录 ${mentorLogs.length} 条`,
    tone: "brand",
    detail: `${detailParts.join("，")}。`,
    hasEvidence: true,
  };
}

function isDisplayableCopy(raw: string | null | undefined): boolean {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return false;
  return !OUTPUT_BLOCK_PATTERN.test(text);
}

function pushUniqueCopy(list: string[], raw: string | null | undefined, max = 6): void {
  if (list.length >= max) return;
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text || !isDisplayableCopy(text) || list.includes(text)) return;
  list.push(text);
}

function journeyGoalFor(stage: string, teacherLabel: string): string {
  if (stage === "待入营") return "做好入营准备，了解培训安排与学习节奏";
  if (stage === "职前培训中") return "吸收 3 天培训内容，准备终试试讲展示";
  if (stage === "二培待分班") return "复盘上一轮重点，等待下一轮培训安排";
  if (ADMISSION_STAGES.includes(stage)) return "终试已完成，安心等待入职审核结果";
  if (stage === "岗前培训中") return "熟悉校区与班级情况，把首课准备扎实";
  if (stage === "项目试用期") return "结合带教建议打磨课堂，稳步迈向独立带班";
  if (stage === "独立阶段") return "已进入独立带班阶段，持续沉淀课堂口碑";
  if (teacherLabel === "本轮培训已结束") return "本轮培训已结束，回顾收获，有需要随时联系师训老师";
  if (teacherLabel === "试用期已结束") return "试用期已结束，感谢这段成长的付出，档案会继续保留";
  if (teacherLabel === "已离职") return "感谢在岗位上的付出，这里保留了历史成长足迹";
  if (stage === "已放弃入职") return "已记录放弃入职，档案与成长足迹会继续保留";
  return "按当前节奏积累课堂经验，稳步走好每一步成长";
}

function buildDataSourcesLabel(
  input: TeacherGrowthBoardInput,
  audience: TeacherGrowthBoardAudience
): string {
  const sources: string[] = [];
  const examRecords = audience === "teacher" ? input.examFeedback ?? [] : input.finalExams ?? [];
  if (examRecords.length) {
    sources.push(audience === "teacher" ? "终试评委反馈" : "终试评委打分表");
  }
  const subject =
    finiteNumber(input.learningScores?.subject) ?? finiteNumber(input.preService?.subjectTestScore);
  if (subject !== null) sources.push("学科功底");
  const focusTags = parseStringListJson(input.preService?.focusTagsJson);
  if (input.preService?.first4WeeksFocus?.trim() || focusTags.length) {
    sources.push("职前培训记录");
  }
  if ((input.mentorshipLogs ?? []).length) sources.push("导师带教记录");
  if (
    (input.teachingMetrics ?? []).some(
      (metric) =>
        finiteNumber(metric.attendanceRate) !== null ||
        finiteNumber(metric.trialConversionRate) !== null ||
        finiteNumber(metric.renewalRate) !== null
    )
  ) {
    sources.push("月度授课反馈");
  }
  if (
    input.probationReview &&
    (input.probationReview.status?.trim() || input.probationReview.mentorComment?.trim())
  ) {
    sources.push("转正评估记录");
  }
  return (sources.length ? sources : ["基础档案"]).join("、");
}

function canShowMentorComment(
  _input: TeacherGrowthBoardInput,
  audience: TeacherGrowthBoardAudience
): boolean {
  return audience === "staff";
}

function buildChecklist(
  input: TeacherGrowthBoardInput,
  teacherLabel: string,
  probationStatus: string,
  audience: TeacherGrowthBoardAudience
): RegularizationChecklistItem[] {
  const stage = (input.stage || "").trim();
  const isPreService = PRE_SERVICE_STAGES.includes(stage);
  const isAdmission = ADMISSION_STAGES.includes(stage);
  const isAdmitted = ONBOARDED_STAGES.includes(stage);
  const wasOnboarded = (CHURN_STAGES as readonly string[]).includes(stage);
  const isEndedPreservice = teacherLabel === "本轮培训已结束";
  const isAbandoned = stage === "已放弃入职";
  const mentorAssigned = Boolean(input.mentorName?.trim());
  const probationApproved = stage === "独立阶段";

  const examSource =
    audience === "teacher" ? (input.examFeedback ?? []) : (input.finalExams ?? []);
  const current = currentRoundRecords(examSource.filter(ex => ex.isCurrent !== false && !ex.masked), input.trainingRound);
  const examPassedByRecord = current.length > 0 && current.every(ex => ex.result === "通过");
  const step0Done =
    isAdmission ||
    isAdmitted ||
    wasOnboarded ||
    (!isPreService && !isEndedPreservice && !isAbandoned &&
      (input.finalDecisionStatus === "通过" || examPassedByRecord));
  const step1Done = (isAdmitted || wasOnboarded) && isCalendarDate(input.onboardDate) && input.onboardDate <= businessDate();
  const step2Done = input.growthEvidence?.received === true;
  const step3Done = input.growthEvidence?.taught === true;
  const step4Done = probationApproved && step1Done;

  const doneFlags = [step0Done, step1Done, step2Done, step3Done, step4Done];

  const hints: Array<{ key: string; label: string; done: string; current: string; pending: string }> = [
    {
      key: "preservice-exam",
      label: "职前与终试",
      done: "已完成职前培训与终试评定",
      current: isEndedPreservice
        ? "本轮培训已结束，可以回看成长记录与反馈"
        : "吸收培训内容，准备终试试讲展示",
      pending: "完成职前培训与终试评定后自动点亮",
    },
    {
      key: "onboard",
      label: "办理入职",
      done: "已完成入职办理",
      current: "等待入职审核与办理入职",
      pending: "顺利入职后自动点亮",
    },
    {
      key: "mentor",
      label: "导师对接",
      done: "导师已确认接收带教资料",
      current: mentorAssigned ? "已安排导师，等待确认接收带教资料" : "等待安排带教导师",
      pending: "入职并完成导师对接后自动点亮",
    },
    {
      key: "classroom",
      label: "真实授课",
      done: "项目已确认真实授课经历",
      current: "暂未收到真实授课记录，可以和导师一起确认安排",
      pending: "项目确认实际授课后，这里会更新",
    },
    {
      key: "regularization",
      label: "独立带班阶段",
      done: "已进入独立授课与带班阶段",
      current: probationStatus
        ? teacherReviewProgress(input.probationReview, stage, businessDate())
        : "按带教计划积累课堂表现，稳步迈向独立授课",
      pending: probationStatus && stage === "项目试用期"
        ? teacherReviewProgress(input.probationReview, stage, businessDate())
        : "完成带教练习后逐步进入独立带班",
    },
  ];

  let currentIndex = doneFlags.findIndex((done) => !done);
  if (step4Done || wasOnboarded || isAbandoned) currentIndex = -1;

  return hints.map((item, index) => {
    const done = doneFlags[index];
    const current = index === currentIndex;
    return {
      key: item.key,
      label: item.label,
      done,
      current,
      hint: done ? item.done : current ? item.current : item.pending,
    };
  });
}


export const NEW_TEACHER_INTERNAL_PERMISSIONS = [
  "view_analytics",
  "record_mentorship",
  "manage_teachers",
  "manage_metrics",
  "manage_mentors",
  "manage_onboarding_camp",
  "view_quality_inspection_detail",
  "import_quality_inspection",
  "import_rehearsal_delegate",
  "process_churn",
  "handle_support_tickets",
  "manage_cohorts",
  "score_preservice",
  "approve_probation",
  "submit_probation",
  "manage_practice",
  "unlock_locked_records",
  "export_reports",
  "view_sensitive_gpi",
  "manage_rubric_templates",
  "manage_users",
  "manage_config",
  "manage_rbac",
  "view_audit_logs",
] as const;

type ViewerLike = {
  role?: string | null;
  roles?: readonly string[] | null;
  permissions?: readonly string[] | null;
};

/**
 * 判断查看者是否为「仅新师本人」视角：拥有 new_teacher 角色，且不具备任何内部管理/带教权限。
 */
export function isNewTeacherOnlyViewer(viewer: ViewerLike | null | undefined): boolean {
  if (!viewer) return false;
  const roles = viewer.roles?.length
    ? [...viewer.roles]
    : viewer.role
      ? [viewer.role]
      : [];
  if (!roles.includes("new_teacher")) return false;
  const permissions = new Set(viewer.permissions ?? []);
  return !NEW_TEACHER_INTERNAL_PERMISSIONS.some((perm) => permissions.has(perm));
}

/**
 * 只要访问的是本人档案（无论是否兼任导师/分析等内部角色），一律强制走 A1 脱敏白名单。
 */
export function isOwnTeacherProfileViewer(
  viewer: { teacherProfileId?: string | null } | null | undefined,
  teacherId: string | null | undefined
): boolean {
  return Boolean(viewer?.teacherProfileId && teacherId && viewer.teacherProfileId === teacherId);
}

/**
 * 按 (scene, project, courseLevel) 精确匹配默认绑定，逐级回退到空课型与全项目默认；
 * 没有匹配绑定则返回 null（由调用方默认关闭展示）。
 */
export function resolveRubricDefaultBinding<T extends RubricDefaultBindingLike>(
  bindings: readonly T[],
  query: { scene: string; project?: string | null; courseLevel?: string | null }
): T | null {
  const scene = String(query.scene ?? "").trim();
  const project = String(query.project ?? "").trim();
  const courseLevel = String(query.courseLevel ?? "").trim();
  const candidates: Array<{ project: string; courseLevel: string }> = [];
  const push = (p: string, c: string) => {
    if (!candidates.some((item) => item.project === p && item.courseLevel === c)) {
      candidates.push({ project: p, courseLevel: c });
    }
  };
  push(project, courseLevel);
  if (courseLevel) push(project, "");
  if (project) {
    if (courseLevel) push("", courseLevel);
    push("", "");
  }
  const list = Array.isArray(bindings) ? bindings : [];
  for (const candidate of candidates) {
    const match = list.find(
      (binding) =>
        String(binding?.scene ?? "").trim() === scene &&
        String(binding?.project ?? "").trim() === candidate.project &&
        String(binding?.courseLevel ?? "").trim() === candidate.courseLevel
    );
    if (match) return match;
  }
  return null;
}

export function resolveRubricPublicMode(
  bindings: readonly RubricDefaultBindingLike[],
  query: { scene: string; project?: string | null; courseLevel?: string | null }
): RubricPublicMode {
  const mode = resolveRubricDefaultBinding(bindings, query)?.templateVersion?.publicMode;
  return mode === "band_and_focus" || mode === "band_only" || mode === "disabled"
    ? mode
    : "disabled";
}

/** 教师档案未单独存课型，按最近一条带教/磨课记录的课型参与绑定匹配。 */
export function resolveTeacherCourseLevel(
  teacher: { mentorshipLogs?: ReadonlyArray<{ courseLevel?: string | null }> | null } | null | undefined
): string {
  const logs = Array.isArray(teacher?.mentorshipLogs) ? teacher!.mentorshipLogs : [];
  for (const log of logs) {
    const value = typeof log?.courseLevel === "string" ? log.courseLevel.trim() : "";
    if (value) return value;
  }
  return "";
}

function parseRubricItems(raw: string | null | undefined): Array<{
  key: string;
  max: number;
  isBonus?: boolean;
  capabilityCodes: CanonicalCapabilityCode[];
}> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const obj = item as Record<string, unknown>;
      const key = typeof obj.key === "string" ? obj.key : "";
      const max = Number(obj.max);
      if (!key || !Number.isFinite(max) || max <= 0) return [];
      const codes = Array.isArray(obj.capabilityCodes)
        ? obj.capabilityCodes
            .map((code) => String(code))
            .filter((code): code is CanonicalCapabilityCode => isCanonicalCapabilityCode(code))
        : [];
      return [{ key, max, isBonus: Boolean(obj.isBonus), capabilityCodes: codes }];
    });
  } catch {
    return [];
  }
}

function parseScoreMapJson(raw: string | null | undefined): Record<string, number> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function defaultRubricItems(): Array<{
  key: string;
  max: number;
  isBonus?: boolean;
  capabilityCodes: CanonicalCapabilityCode[];
}> {
  return DEFAULT_RUBRIC_T3_INSPECTION.items.map((item) => ({
    key: item.key,
    max: item.max,
    isBonus: item.isBonus,
    capabilityCodes: [...item.capabilityCodes],
  }));
}

function legacyRubricItems(): Array<{
  key: string;
  max: number;
  isBonus?: boolean;
  capabilityCodes: CanonicalCapabilityCode[];
}> {
  return DEFAULT_RUBRIC_T1_REHEARSAL.items.map((item) => ({
    key: item.key,
    max: item.max,
    isBonus: item.isBonus,
    capabilityCodes: [...item.capabilityCodes],
  }));
}

function samplesFromScoreMap(
  itemScores: Record<string, number>,
  items: Array<{
    key: string;
    max: number;
    isBonus?: boolean;
    capabilityCodes: CanonicalCapabilityCode[];
  }>,
  date?: string
): CapabilityObservationSample[] {
  const samples: CapabilityObservationSample[] = [];
  for (const item of items) {
    const score = itemScores[item.key];
    if (typeof score !== "number" || !Number.isFinite(score)) continue;
    if (!item.capabilityCodes.length) continue;
    samples.push({
      capabilityCodes: item.capabilityCodes,
      scorePct: Math.round(Math.max(0, Math.min(100, (score / item.max) * 100)) * 10) / 10,
      date,
      weight: item.isBonus ? 0.5 : 1,
    });
  }
  return samples;
}

/**
 * 从磨课日志与课检记录中抽取 10 维能力映射样本（内部画像与新师端亮点/聚焦维度共用）。
 */
export function buildCapabilitySamplesFromGrowthInput(
  input: Pick<TeacherGrowthBoardInput, "mentorshipLogs" | "qualityInspectionRecords" | "capabilitySamples">,
  options: { includeQualityInspectionDetail?: boolean; includePushedQualitySummary?: boolean } = {}
): CapabilityObservationSample[] {
  if (input.capabilitySamples?.length) {
    return [...input.capabilitySamples];
  }
  const includeUnpushedQualityInspections = options.includeQualityInspectionDetail ?? true;
  const includePushedQualitySummary =
    options.includePushedQualitySummary ?? includeUnpushedQualityInspections;
  const samples: CapabilityObservationSample[] = [];
  for (const log of input.mentorshipLogs ?? []) {
    const scoreMap = parseScoreMapJson(log.rubricScoresJson);
    if (!Object.keys(scoreMap).length) continue;
    let items = parseRubricItems(log.templateVersion?.itemsJson);
    if (!items.length) {
      const t3 = defaultRubricItems();
      items = t3.some((item) => Object.hasOwn(scoreMap, item.key)) ? t3 : legacyRubricItems();
    }
    samples.push(
      ...samplesFromScoreMap(
        scoreMap,
        items,
        typeof log.logDate === "string" ? log.logDate.slice(0, 10) : undefined
      )
    );
  }
  for (const record of input.qualityInspectionRecords ?? []) {
    if (!record || typeof record !== "object") continue;
    // 无课检明细权限的查看者：未推送课检绝不参与；无推送摘要权限时全部跳过。
    if (!includeUnpushedQualityInspections && (!includePushedQualitySummary || !qualityFeedbackPushed(record))) continue;
    const scoreMap = parseScoreMapJson(record.itemScoresJson);
    if (!Object.keys(scoreMap).length) continue;
    const version = record.templateVersion ?? record.session?.templateVersion ?? null;
    let items = parseRubricItems(version?.itemsJson);
    if (!items.length) {
      const t3 = defaultRubricItems();
      items = t3.some((item) => Object.hasOwn(scoreMap, item.key)) ? t3 : legacyRubricItems();
    }
    samples.push(
      ...samplesFromScoreMap(
        scoreMap,
        items,
        typeof record.session?.inspectionDate === "string"
          ? record.session.inspectionDate.slice(0, 10)
          : undefined
      )
    );
  }
  return samples;
}

function resolvePublicModeFromInput(input: TeacherGrowthBoardInput): RubricPublicMode {
  const direct = input.rubricPublicMode ?? input.publicMode;
  if (direct === "band_and_focus" || direct === "band_only" || direct === "disabled") {
    return direct;
  }
  const versionMode =
    input.templateVersion?.publicMode ??
    input.mentorshipLogs?.find((log) => log.templateVersion?.publicMode)?.templateVersion
      ?.publicMode;
  if (versionMode === "band_and_focus" || versionMode === "band_only" || versionMode === "disabled") {
    return versionMode;
  }
  // 安全默认：未明确配置时默认关闭展示。
  return "disabled";
}

function resolveTemplateBandsFromInput(
  input: TeacherGrowthBoardInput
): Array<{ min: number; publicTier?: 1 | 2 | 3 | 4 }> | undefined {
  if (input.rubricTemplateBands?.length) return [...input.rubricTemplateBands];
  const version =
    input.templateVersion ??
    input.mentorshipLogs?.find((log) => log.templateVersion?.gradeBandsJson)?.templateVersion;
  if (!version?.gradeBandsJson) return undefined;
  try {
    const parsed = JSON.parse(version.gradeBandsJson) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    const bands = parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const obj = item as Record<string, unknown>;
      const min = Number(obj.min);
      if (!Number.isFinite(min)) return [];
      const publicTier: 1 | 2 | 3 | 4 | undefined =
        obj.publicTier === 1 || obj.publicTier === 2 || obj.publicTier === 3 || obj.publicTier === 4
          ? (obj.publicTier as 1 | 2 | 3 | 4)
          : undefined;
      return [{ min, publicTier }];
    });
    return bands.length ? bands : undefined;
  } catch {
    return undefined;
  }
}

export function buildPublicGrowthForTeacher(
  input: Pick<
    TeacherGrowthBoardInput,
    | "mentorshipLogs"
    | "qualityInspectionRecords"
    | "capabilitySamples"
    | "publicMode"
    | "rubricPublicMode"
    | "rubricTemplateBands"
    | "templateVersion"
  >
): PublicRehearsalGrowthDTO {
  const fullInput = input as TeacherGrowthBoardInput;
  // 新师端只看已推送的课检反馈，未推送记录不得影响公开亮点/聚焦维度。
  const samples = buildCapabilitySamplesFromGrowthInput(fullInput, {
    includeQualityInspectionDetail: false,
  });
  const logs = (input.mentorshipLogs ?? []).map((log, index) => ({
    id: log.id ?? `log-${index}`,
    logType: log.logType ?? "",
    logDate: log.logDate ?? "",
    courseLevel: log.courseLevel ?? null,
    unitTopic: log.unitTopic ?? null,
    score: finiteNumber(log.score),
    scorePct: finiteNumber(log.scorePct),
    rubricScoresJson: log.rubricScoresJson ?? null,
    sectionScoresJson: log.sectionScoresJson ?? null,
    templateVersionId: log.templateVersionId ?? null,
    createdAt: log.createdAt ?? null,
  }));
  return buildPublicRehearsalGrowthDTO({
    logs,
    capabilitySamples: samples,
    publicMode: resolvePublicModeFromInput(fullInput),
    templateBands: resolveTemplateBandsFromInput(fullInput),
  });
}

function normalizeQualityScorePct(record: GrowthQualityInspectionRecordInput): number | null {
  const explicit = finiteNumber(record.scorePct);
  if (explicit !== null) return Math.max(0, Math.min(100, Math.round(explicit * 10) / 10));
  const total = finiteNumber(record.totalScore);
  const max = finiteNumber(record.effectiveMaxScore);
  if (total !== null && max !== null && max > 0) {
    return Math.max(0, Math.min(100, Math.round((total / max) * 1000) / 10));
  }
  const cScore = finiteNumber(record.classroomScore) ?? 0;
  const sScore = finiteNumber(record.serviceScore) ?? 0;
  const cMax = finiteNumber(record.classroomMax) ?? 0;
  const sMax = finiteNumber(record.serviceMax) ?? 0;
  if (cMax + sMax > 0 && (finiteNumber(record.classroomScore) !== null || finiteNumber(record.serviceScore) !== null)) {
    return Math.max(0, Math.min(100, Math.round(((cScore + sScore) / (cMax + sMax)) * 1000) / 10));
  }
  return null;
}

export function buildStaffQualityInspectionViews(
  input: Pick<TeacherGrowthBoardInput, "id" | "qualityInspectionRecords">,
  options: GrowthBoardOptions = {}
): GrowthQualityInspectionRecordView[] {
  const includeDetail = options.includeQualityInspectionDetail ?? true;
  const includePushed = options.includePushedQualitySummary ?? true;
  const views: GrowthQualityInspectionRecordView[] = [];
  for (const record of input.qualityInspectionRecords ?? []) {
    if (!record || typeof record !== "object") continue;
    const pushedAt = qualityFeedbackPushed(record)
      ? String(record.feedbackPushedAt ?? "").trim()
      : null;
    const canUsePushed = includePushed && Boolean(pushedAt);
    if (!includeDetail && !canUsePushed) continue;
    if (!includeDetail) {
      // 纯导师仅看已推送摘要：剥离记录 id 与任何裸分/分项明细。
      views.push({
        inspectionDate: String(record.session?.inspectionDate ?? "").slice(0, 10),
        conclusion: String(record.conclusion ?? ""),
        rowStatus: String(record.rowStatus ?? ""),
        mentorSummaryFeedback: String(record.mentorSummaryFeedback ?? ""),
        feedbackPushedAt: pushedAt,
        detailLevel: "pushed_summary",
      });
      continue;
    }
    const base: GrowthQualityInspectionRecordView = {
      id: String(record.id ?? ""),
      teacherId: String(record.teacherId ?? input.id),
      sessionId: String(record.sessionId ?? ""),
      inspectionDate: String(record.session?.inspectionDate ?? "").slice(0, 10),
      scorePct: normalizeQualityScorePct(record),
      totalScore: finiteNumber(record.totalScore),
      conclusion: String(record.conclusion ?? ""),
      rowStatus: String(record.rowStatus ?? ""),
      feedbackPushedAt: pushedAt,
      detailLevel: includeDetail ? "full" : "pushed_summary",
    };
    if (includeDetail) {
      base.effectiveMaxScore = finiteNumber(record.effectiveMaxScore);
      base.classroomScore = finiteNumber(record.classroomScore);
      base.classroomMax = finiteNumber(record.classroomMax);
      base.serviceScore = finiteNumber(record.serviceScore);
      base.serviceMax = finiteNumber(record.serviceMax);
      base.classroomStrengths = String(record.classroomStrengths ?? "");
      base.classroomImprovements = String(record.classroomImprovements ?? "");
      base.serviceStrengths = String(record.serviceStrengths ?? "");
      base.serviceImprovements = String(record.serviceImprovements ?? "");
      base.itemScoresJson = String(record.itemScoresJson ?? "");
      base.mentorSummaryFeedback = String(record.mentorSummaryFeedback ?? "");
      base.judgeName = String(record.judgeName ?? "");
      base.scene = String(record.session?.scene ?? "");
      base.sessionTitle = String(
        (record.session as { title?: unknown } | undefined)?.title ?? ""
      );
      base.createdAt = record.createdAt ?? null;
    }
    views.push(base);
  }
  return views;
}

/**
 * 新师端 A1 脱敏视图：彻底移除 radarMentorAvg 整数均分、单次 score/scorePct、
 * rubricScoresJson/sectionScoresJson、内部评语、评委原话与 QualityInspectionRecord 明细，
 * 仅保留经白名单映射的 publicGrowth 与公开反馈字段。
 */
export function sanitizeTeacherProfileForNewTeacher<
  T extends Record<string, unknown>,
>(
  teacher: T,
  options: {
    publicMode?: RubricPublicMode;
    templateBands?: ReadonlyArray<{ min: number; publicTier?: 1 | 2 | 3 | 4 }>;
    templateVersion?: GrowthRubricVersionLike | null;
    publicGrowth?: PublicRehearsalGrowthDTO;
  } = {}
): Omit<
  T,
  | "radarMentorAvg"
  | "qualityInspectionRecords"
  | "qualityInspections"
  | "capabilityProfile"
  | "onboardingEnrollments"
  | "contestScores"
  | "stageSummary"
> & { publicGrowth: PublicRehearsalGrowthDTO } {
  const source = teacher as unknown as TeacherGrowthBoardInput & Record<string, unknown>;
  const publicGrowth =
    options.publicGrowth ??
    buildPublicGrowthForTeacher({
      mentorshipLogs: source.mentorshipLogs,
      qualityInspectionRecords: source.qualityInspectionRecords,
      capabilitySamples: source.capabilitySamples,
      publicMode: options.publicMode ?? source.publicMode,
      rubricPublicMode: options.publicMode ?? source.rubricPublicMode,
      rubricTemplateBands: options.templateBands ?? source.rubricTemplateBands,
      templateVersion: options.templateVersion ?? source.templateVersion,
    });

  const {
    radarMentorAvg: _radarMentorAvg,
    qualityInspectionRecords: _qualityInspectionRecords,
    qualityInspections: _qualityInspections,
    capabilityProfile: _capabilityProfile,
    onboardingEnrollments: _onboardingEnrollments,
    contestScores: _contestScores,
    stageSummary: _stageSummary,
    assessment: _assessment,
    admissionApprovals: _admissionApprovals,
    ...rest
  } = source as Record<string, unknown>;

  const logs = Array.isArray(source.mentorshipLogs)
    ? source.mentorshipLogs.map((log) => {
        const {
          scorePct: _scorePct,
          rubricScoresJson: _rubricScoresJson,
          sectionScoresJson: _sectionScoresJson,
          templateVersion: _templateVersion,
          templateVersionId: _templateVersionId,
          observation: _observation,
          isAlert: _isAlert,
          alertStatus: _alertStatus,
          assistType: _assistType,
          autoAlertReason: _autoAlertReason,
          alertActionNote: _alertActionNote,
          alertResolvedBy: _alertResolvedBy,
          alertResolvedAt: _alertResolvedAt,
          ...safeLog
        } = log as Record<string, unknown>;
        return {
          ...safeLog,
          score: null,
          isAlert: false,
          alertStatus: "",
          assistType: "",
          autoAlertReason: "",
          alertActionNote: "",
          alertResolvedBy: "",
        };
      })
    : source.mentorshipLogs;

  const hideInternalTraining = (value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const obj = { ...(value as Record<string, unknown>) };
    for (const key of [
      "trainerStageEval",
      "trainerAttitudeEval",
      "trainerSocialEval",
      "overrideReason",
      "day1Note",
      "day2Note",
    ]) {
      if (Object.hasOwn(obj, key)) obj[key] = "";
    }
    return obj;
  };
  const preService = hideInternalTraining(source.preService);
  const enrollments = Array.isArray(source.enrollments)
    ? source.enrollments.map(hideInternalTraining)
    : source.enrollments;

  const probationReview = source.probationReview
    ? (() => {
        const review = source.probationReview as Record<string, unknown>;
        return {
          status: typeof review.status === "string" ? review.status : "",
          extendUntil:
            review.status === "延期观察中" && isCalendarDate(review.extendUntil)
              ? review.extendUntil
              : null,
        };
      })()
    : source.probationReview;

  return {
    ...rest,
    mentorshipLogs: logs,
    probationReview,
    finalExams: [],
    admissionApprovals: [],
    assessment: null,
    finalDecisionNote: "",
    finalDecisionBy: "",
    hrVerifyNote: "",
    hrVerifiedBy: "",
    hrVerifiedAt: null,
    hrReviewId: null,
    hrDispute: null,
    pendingSupplement: null,
    transferRequestNote: "",
    transferRequestedBy: "",
    specialExamOverrideReason: "",
    priorBackground: "",
    commStyleSummary: "",
    canWithdrawOffer: false,
    offerWithdrawal: null,
    matchedTrackingBadges: [],
    preService,
    enrollments,
    publicGrowth,
  } as unknown as Omit<
    T,
    | "radarMentorAvg"
    | "qualityInspectionRecords"
    | "qualityInspections"
    | "capabilityProfile"
    | "onboardingEnrollments"
    | "contestScores"
    | "stageSummary"
  > & { publicGrowth: PublicRehearsalGrowthDTO };
}

export function buildTeacherGrowthBoard(
  input: TeacherGrowthBoardInput,
  audience: TeacherGrowthBoardAudience = "staff",
  options: GrowthBoardOptions = {}
): TeacherGrowthBoardData {
  const stage = (input.stage || "").trim();
  const stageLabel = displayStageLabel(stage, audience);
  const teacherLabel = displayStageLabel(stage, "teacher");
  const probationStatus = (input.probationReview?.status || "").trim();

  const examRecords =
    audience === "teacher"
      ? currentRoundRecords(input.examFeedback ?? [], input.trainingRound)
      : currentRoundRecords((input.finalExams ?? []).filter(ex => ex.isCurrent !== false && !ex.masked), input.trainingRound);

  const dimensions: GrowthDimension[] = [
    buildExamDimension("教学内容", "teachingContent", examRecords, audience),
    buildExamDimension("教学形式", "teachingForm", examRecords, audience),
    buildExamDimension("教学状态", "teachingState", examRecords, audience),
    buildClassroomDimension(input, audience),
  ];

  const strengths: string[] = [];
  for (const exam of examRecords) pushUniqueCopy(strengths, exam.strengths);
  for (const log of input.mentorshipLogs ?? []) {
    if (log.logType === "新师自打卡") continue;
    pushUniqueCopy(strengths, log.strengths);
  }
  if (canShowMentorComment(input, audience)) {
    pushUniqueCopy(strengths, input.probationReview?.mentorComment);
  }

  const focusGaps: string[] = [];
  for (const exam of examRecords) pushUniqueCopy(focusGaps, exam.improvements);
  pushUniqueCopy(focusGaps, input.preService?.first4WeeksFocus);
  for (const tag of parseStringListJson(input.preService?.focusTagsJson)) {
    if (audience === "teacher" && TEACHER_TAG_BLOCK_PATTERN.test(tag)) continue;
    pushUniqueCopy(focusGaps, tag);
  }
  for (const log of input.mentorshipLogs ?? []) {
    if (log.logType === "新师自打卡") continue;
    pushUniqueCopy(focusGaps, log.improvements);
  }

  const board: TeacherGrowthBoardData = {
    audience,
    stageLabel,
    journeyGoal: journeyGoalFor(stage, teacherLabel),
    dataSourcesLabel: buildDataSourcesLabel(input, audience),
    dimensions,
    strengths,
    focusGaps,
    regularizationChecklist: buildChecklist(input, teacherLabel, probationStatus, audience),
  };

  if (audience === "teacher") {
    board.publicGrowth = buildPublicGrowthForTeacher(input);
    return board;
  }

  const samples = buildCapabilitySamplesFromGrowthInput(input, options);
  board.capabilityProfile = aggregateCapabilityScores(samples);
  board.qualityInspectionRecords = buildStaffQualityInspectionViews(input, options);
  return board;
}

export function buildStaffGrowthExtras(
  input: Pick<
    TeacherGrowthBoardInput,
    "id" | "mentorshipLogs" | "qualityInspectionRecords" | "capabilitySamples"
  >,
  options: GrowthBoardOptions = {}
): {
  capabilityProfile: CapabilityAggregateItem[];
  qualityInspectionRecords: GrowthQualityInspectionRecordView[];
} {
  const samples = buildCapabilitySamplesFromGrowthInput(input, {
    includeQualityInspectionDetail: options.includeQualityInspectionDetail ?? true,
    includePushedQualitySummary:
      options.includePushedQualitySummary ?? (options.includeQualityInspectionDetail ?? true),
  });
  return {
    capabilityProfile: aggregateCapabilityScores(samples),
    qualityInspectionRecords: buildStaffQualityInspectionViews(input, options),
  };
}
