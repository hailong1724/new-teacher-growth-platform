import { CHURN_STAGES, parseStringListJson } from "./domain";
import { businessDate, isCalendarDate } from "./retention";
import { teacherReviewProgress } from "./probation-schedule";
import { displayStageLabel } from "./ui-copy";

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
    logType?: string;
    score?: number | null;
    strengths?: string;
    improvements?: string;
    mentorReply?: string;
    logDate?: string;
  }> | null;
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

export function buildTeacherGrowthBoard(
  input: TeacherGrowthBoardInput,
  audience: TeacherGrowthBoardAudience = "staff"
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

  return {
    audience,
    stageLabel,
    journeyGoal: journeyGoalFor(stage, teacherLabel),
    dataSourcesLabel: buildDataSourcesLabel(input, audience),
    dimensions,
    strengths,
    focusGaps,
    regularizationChecklist: buildChecklist(input, teacherLabel, probationStatus, audience),
  };
}
