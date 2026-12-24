import { CHURN_STAGES, parseStringListJson } from "./domain";
import { displayStageLabel } from "./ui-copy";
import type {
  AiInterviewEval,
  PreOfferCheckCategory,
  PreOfferCheckItem,
  TeacherEvalExtras,
  TrialVideoReview,
  VideoReviewSegment,
  VideoSegmentKind,
} from "./teacher-eval-extras";

export type {
  AiInterviewEval,
  PreOfferCheckCategory,
  PreOfferCheckItem,
  TeacherEvalExtras,
  TrialVideoReview,
  VideoReviewSegment,
  VideoSegmentKind,
};

export type CandidateEvalVerdictStatus =
  | "请复核终试"
  | "建议推进"
  | "建议核实后推进"
  | "待补资料"
  | "已入职跟进"
  | "暂未进入下一阶段";

export type CandidateEvalVerdictTone =
  | "success"
  | "warm"
  | "brand"
  | "danger"
  | "neutral";

export type JobFitStatus = "匹配" | "部分匹配" | "待验证" | "需重点确认";

export type CandidateReportMode = "process" | "final";

export interface ProcessProgressStep {
  key: string;
  label: string;
  done: boolean;
  statusText: string;
}

export interface JudgeCrossCheck {
  status: "disagreement" | "single_judge" | "consensus";
  tone: "warm" | "brand" | "success";
  title: string;
  detail: string;
  diffDims: string[];
  judgeCount: number;
  singleJudgeIsTrainer: boolean;
}

export interface CandidateEvalBriefInput {
  id: string;
  name: string;
  project?: string | null;
  classRole?: string | null;
  stage: string;
  trainerName?: string | null;
  trainingRound?: number | null;
  finalDecisionStatus?: string | null;
  finalDecisionNote?: string | null;
  onboardDate?: string | null;
  cohort?: { name?: string | null } | null;
  education?: string | null;
  university?: string | null;
  schoolTag?: string | null;
  major?: string | null;
  majorCategory?: string | null;
  graduationYear?: number | null;
  isUngraduated?: boolean | null;
  certStatus?: string | null;
  hasCivilServicePlan?: boolean | null;
  priorBackground?: string | null;
  commStyleSummary?: string | null;
  assessment?: {
    gpiRecommendation?: string | null;
    gpiRiskLevel?: string | null;
    gpiBaseScore?: number | null;
    gpiStressScore?: number | null;
    gpiWillpowerScore?: number | null;
    gpiEmpathyScore?: number | null;
    gpiLearningScore?: number | null;
    firstInterviewNotes?: string | null;
    secondContent?: string | null;
    secondForm?: string | null;
    secondState?: string | null;
  } | null;
  preService?: {
    totalPoints?: number | null;
    subjectTestScore?: number | null;
    first4WeeksFocus?: string | null;
    focusTagsJson?: string | null;
    trainerStageEval?: string | null;
    trainerAttitudeEval?: string | null;
    trainerSocialEval?: string | null;
  } | null;
  finalExams?: Array<{
    round?: number;
    isCurrent?: boolean;
    masked?: boolean;
    countsForAdmission?: boolean;
    judgeName?: string;
    teachingContent?: string;
    teachingForm?: string;
    teachingState?: string;
    grade?: string;
    result?: string;
    strengths?: string;
    improvements?: string;
  }> | null;
  mentorshipLogs?: Array<{
    logType?: string;
    strengths?: string;
    improvements?: string;
    logDate?: string;
  }> | null;
  evalExtras?: TeacherEvalExtras | null;
}

export interface CandidateEvalBrief {
  reportMode: CandidateReportMode;
  processProgress: ProcessProgressStep[];
  judgeCrossCheck: JudgeCrossCheck | null;
  verdictStatus: CandidateEvalVerdictStatus;
  verdictTone: CandidateEvalVerdictTone;
  positioningSummary: string;
  keyAnchors: Array<{ label: string; value: string; hint?: string }>;
  sanitizedMeta: {
    name: string;
    project: string;
    cohortName: string;
    classRole: string;
    stageLabel: string;
    backgroundSummary: string;
    certSummary: string;
  };
  strengths: string[];
  watchItems: string[];
  materialCompleteness: Array<{
    key: string;
    label: string;
    present: boolean;
    note: string;
  }>;
  jobFitRows: Array<{
    requirement: string;
    status: JobFitStatus;
    basis: string;
  }>;
  crossSourceInsights: Array<{
    title: string;
    detail: string;
    tone: "warm" | "brand";
  }>;
  actionClosure: {
    preOfferChecks: PreOfferCheckItem[];
    first4WeeksCoaching: string[];
    regularizationCriteria: string[];
  };
}

const PRE_SERVICE_STAGES = ["待入营", "职前培训中", "二培待分班"];
const PENDING_ADMISSION_STAGES = ["待总监审批", "待人力核验", "待校长终审", "待入职"];
const ONBOARDED_STAGES = ["岗前培训中", "项目试用期", "独立阶段"];
const ENDED_STAGES: readonly string[] = [
  ...CHURN_STAGES,
  "职前淘汰",
  "已放弃入职",
];

const INTERACTION_WATCH_PATTERN = /互动|控场|紧张|超时/;
const FORBIDDEN_COPY_PATTERN =
  /一票否决|淘汰|口径|样本量|留痕|签发|短离|司龄|\x47\x50\x49|心理风险|Gate\s*[1-4]|视图\s*B|幂等|产能|矩阵|字典|反写档案|\b(?:API|JSON|Webhook|HTTP|RBAC|SSO)\b/i;
const PII_SENSITIVE_PATTERN =
  /(?:父亲|母亲|父母|监护人|亲属|前直属上级|直属上级|家庭住址|详细住址|现住址|身份证号|紧急联系人)/;

const CHECK_CATEGORIES: readonly PreOfferCheckCategory[] = [
  "稳定性",
  "学科功底",
  "资质核验",
  "课堂试讲",
  "其他",
];

function finite(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function fmtScore(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function redactPii(text: string): string {
  return text
    .replace(/\b1[3-9]\d{9}\b/g, "（联系方式已隐去）")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "（联系方式已隐去）")
    .replace(/\b\d{17}[\dXx]\b/g, "（证件号已隐去）");
}

function cleanFreeText(raw: string | null | undefined, maxLength = 180): string {
  const trimmed = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  if (FORBIDDEN_COPY_PATTERN.test(trimmed)) return "";
  if (PII_SENSITIVE_PATTERN.test(trimmed)) return "";
  const redacted = redactPii(trimmed);
  return redacted.length > maxLength ? `${redacted.slice(0, maxLength)}…` : redacted;
}

export function sanitizeBriefText(
  raw: string | null | undefined,
  maxLength = 300
): string {
  return cleanFreeText(raw, maxLength);
}

function splitCopy(raw: string | null | undefined): string[] {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  return text
    .split(/[；;\n]+/)
    .map((part) => cleanFreeText(part))
    .filter(Boolean);
}

function pushUnique(list: string[], raw: string | null | undefined, max = 10): void {
  const text = cleanFreeText(raw);
  if (!text || list.includes(text) || list.length >= max) return;
  list.push(text);
}

function pushSplitUnique(list: string[], raw: string | null | undefined, max = 10): void {
  for (const part of splitCopy(raw)) {
    if (list.length >= max) break;
    if (!list.includes(part)) list.push(part);
  }
}

function hasFinite(value: number | null | undefined): boolean {
  return finite(value) !== null;
}

function majorMatchesProject(project: string, category: string): boolean {
  if (!category) return false;
  if (category === "教育师范") return true;
  if (/双语|英语|语言/.test(project)) return category === "语言专业";
  if (/科学|编程|思维|STEM/i.test(project)) return category === "理工科";
  if (/人文|阅读|国学|历史/.test(project)) return category === "人文社科";
  if (/宝贝|幼儿|素养/.test(project)) {
    return ["语言专业", "艺术其他", "人文社科", "教育师范"].includes(category);
  }
  return ["语言专业", "教育师范", "理工科", "人文社科", "艺术其他"].includes(
    category
  );
}

function displayExamResult(result: string | null | undefined): string {
  const raw = String(result ?? "").trim();
  if (!raw) return "";
  if (raw === "通过") return "通过";
  if (raw === "不通过") return "暂未通过";
  return cleanFreeText(raw);
}

function certSummaryFor(certStatus: string): string {
  if (certStatus === "已持证") return "已持证";
  if (certStatus === "笔试已通过") return "笔试已通过，面试与认定进度待跟进";
  if (certStatus === "无教资") return "暂未持证，需确认取证计划";
  return "教资情况待补充";
}

function certWatchFor(certStatus: string): string {
  if (certStatus === "无教资") return "暂未持教资，需确认取证计划与岗位资质要求";
  if (certStatus === "笔试已通过") return "教资笔试已通过，面试与认定进度待确认";
  if (!certStatus) return "教资情况待补充";
  return "";
}

function hasAiInterviewData(ai: AiInterviewEval | null | undefined): boolean {
  if (!ai) return false;
  return Boolean(
    hasFinite(ai.englishScore) ||
      hasFinite(ai.mandarinScore) ||
      hasFinite(ai.behaviorScore) ||
      hasFinite(ai.communicationScore) ||
      hasFinite(ai.logicScore) ||
      hasFinite(ai.resilienceScore) ||
      cleanFreeText(ai.recommendation) ||
      cleanFreeText(ai.strengths) ||
      cleanFreeText(ai.watchSummary) ||
      cleanFreeText(ai.stabilityNote) ||
      ai.stabilityFlag === true
  );
}

function hasVideoReviewData(
  video: TrialVideoReview | null | undefined
): boolean {
  if (!video) return false;
  if (
    String(video.videoUrl ?? "").trim() ||
    String(video.durationText ?? "").trim() ||
    String(video.overallSummary ?? "").trim() ||
    String(video.lessonTitle ?? "").trim()
  ) {
    return true;
  }
  return (
    Array.isArray(video.segments) &&
    video.segments.some((seg) =>
      Boolean(
        seg &&
          (seg.missingSegment ||
            String(seg.startTime ?? "").trim() ||
            String(seg.endTime ?? "").trim() ||
            String(seg.clipUrl ?? "").trim() ||
            String(seg.contentSummary ?? "").trim() ||
            String(seg.strengths ?? "").trim() ||
            String(seg.focusWatch ?? "").trim())
      )
    )
  );
}

function isCheckCategory(value: unknown): value is PreOfferCheckCategory {
  return (
    typeof value === "string" &&
    (CHECK_CATEGORIES as readonly string[]).includes(value)
  );
}

function sanitizePreOfferChecks(
  items: readonly PreOfferCheckItem[] | null | undefined
): PreOfferCheckItem[] {
  if (!Array.isArray(items)) return [];
  const result: PreOfferCheckItem[] = [];
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !item.id.trim()) continue;
    const title = cleanFreeText(item.title, 80) || "待核实事项";
    const note = cleanFreeText(item.note, 160);
    result.push({
      id: item.id,
      category: isCheckCategory(item.category) ? item.category : "其他",
      title,
      done: Boolean(item.done),
      ...(note ? { note } : {}),
    });
  }
  return result;
}

function buildAutoPreOfferChecks(params: {
  isUngraduated: boolean;
  civilPlan: boolean;
  aiStabilityFlag: boolean;
  aiStabilityNote: string;
  certStatus: string;
  subjectScore: number | null;
  interactionMentioned: boolean;
  hasTrainerEval: boolean;
  hasTotalPoints: boolean;
  hasFinalExams: boolean;
  hasAiInterview: boolean;
  hasVideoReview: boolean;
}): PreOfferCheckItem[] {
  const checks: PreOfferCheckItem[] = [];

  if (params.isUngraduated) {
    checks.push({
      id: "auto-graduation",
      category: "稳定性",
      title: "核实毕业时间与全职到岗安排",
      done: false,
      note: "确认可到岗日期与在校课程、论文答辩等安排是否冲突。",
    });
  }
  if (params.civilPlan) {
    checks.push({
      id: "auto-civil-service",
      category: "稳定性",
      title: "确认考公/备考意向与全职投入意愿",
      done: false,
      note: "录用前当面确认备考节奏是否影响带教与授课出勤。",
    });
  }
  if (params.aiStabilityFlag) {
    checks.push({
      id: "auto-ai-stability",
      category: "稳定性",
      title: "结合 AI 面试稳定性提示当面核实到岗意愿",
      done: false,
      note:
        params.aiStabilityNote ||
        "核对全职到岗时间、通勤与近期职业安排是否稳定。",
    });
  }
  if (params.certStatus !== "已持证") {
    checks.push({
      id: "auto-cert",
      category: "资质核验",
      title:
        params.certStatus === "笔试已通过"
          ? "核对教资面试与认定进度"
          : "核对教资取证计划与岗位资质要求",
      done: false,
      note:
        params.certStatus === "笔试已通过"
          ? "确认面试安排、认定批次与预计拿证时间。"
          : "确认是否已报名或计划报考，并明确取证时间节点。",
    });
  }
  if (params.subjectScore !== null && params.subjectScore < 70) {
    checks.push({
      id: "auto-subject",
      category: "学科功底",
      title: "安排学科功底复测与教法验证",
      done: false,
      note: `当前学科功底测试 ${fmtScore(params.subjectScore)} 分，低于 70 分关注线，建议复测并观察知识点讲解。`,
    });
  }
  if (params.interactionMentioned) {
    checks.push({
      id: "auto-classroom",
      category: "课堂试讲",
      title: "补充一次低幼课堂互动试讲观察",
      done: false,
      note: "重点观察孩子回应、课堂控场、时间节奏与紧张程度。",
    });
  }
  if (!params.hasTrainerEval) {
    checks.push({
      id: "auto-trainer-eval",
      category: "其他",
      title: "补齐培训期过程评价记录",
      done: false,
      note: "补充培训师阶段性评价或过程观察记录，再综合判断。",
    });
  }
  if (!params.hasFinalExams) {
    checks.push({
      id: "auto-final-exam",
      category: "课堂试讲",
      title: "补齐终试评委打分表",
      done: false,
      note: "确认本轮终试是否已完成打分与结论录入。",
    });
  }
  if (!params.hasAiInterview) {
    checks.push({
      id: "auto-ai-interview",
      category: "其他",
      title: "补录 AI 面试机评",
      done: false,
      note: "补齐英语、沟通与综合表现机评后再交叉核对。",
    });
  }
  if (!params.hasVideoReview) {
    checks.push({
      id: "auto-video-review",
      category: "其他",
      title: "补录终试视频三环节审核",
      done: false,
      note: "按朗诵、展课、答辩三个环节补充视频书签与观察要点。",
    });
  }
  if (checks.length === 0) {
    checks.push({
      id: "auto-onboarding",
      category: "稳定性",
      title: "确认到岗时间与入职安排",
      done: false,
      note: "录用前再次核对到岗日期、岗位与带教导师对接安排。",
    });
  }
  return checks;
}

function buildJudgeCrossCheck(
  finalExams: NonNullable<CandidateEvalBriefInput["finalExams"]>,
  trainerName: CandidateEvalBriefInput["trainerName"],
  grades: string[],
  results: string[]
): JudgeCrossCheck | null {
  const judgeCount = finalExams.length;
  if (judgeCount === 0) return null;
  if (judgeCount === 1) {
    const normalize = (s?: string | null) => String(s ?? "").replace(/\s+/g, "").trim();
    const judgeNameNorm = normalize(finalExams[0].judgeName);
    const trainerNameNorm = normalize(trainerName);
    const singleJudgeIsTrainer = Boolean(
      judgeNameNorm && trainerNameNorm && judgeNameNorm === trainerNameNorm
    );
    return {
      status: "single_judge",
      tone: "warm",
      title: "单评委复核提示",
      detail: singleJudgeIsTrainer
        ? "当前仅 1 位评委记录，且与负责培训师为同一人，缺少独立交叉复核；建议在体验课或试讲环节安排另一位评委复核。"
        : "当前仅 1 位评委记录，缺少交叉复核；建议在体验课或试讲环节补充独立复核。",
      diffDims: [],
      judgeCount,
      singleJudgeIsTrainer,
    };
  }

  const dimensions = [
    ["teachingContent", "教学内容"],
    ["teachingForm", "教学形式"],
    ["teachingState", "教学状态"],
  ] as const;
  const diffDims: string[] = [];
  for (const [key, label] of dimensions) {
    const values = finalExams.map((exam) => exam[key]?.trim()).filter(Boolean);
    if (new Set(values).size > 1) diffDims.push(label);
  }
  const differences = [...diffDims];
  if (grades.length > 1) differences.push("等级");
  if (results.length > 1) differences.push("结论");
  if (differences.length > 0) {
    return {
      status: "disagreement",
      tone: "warm",
      title: "评委分歧复核提示",
      detail: `评委对${differences.join("、")}的意见不一致，建议在体验课或试讲时对照评委原话复核。`,
      diffDims,
      judgeCount,
      singleJudgeIsTrainer: false,
    };
  }
  return {
    status: "consensus",
    tone: "success",
    title: "多评委一致验证",
    detail: `${judgeCount} 位评委在三维评定、等级与结论上均一致，现场表现较稳定。`,
    diffDims,
    judgeCount,
    singleJudgeIsTrainer: false,
  };
}

export function buildCandidateEvalBrief(
  teacher: CandidateEvalBriefInput,
  options: { showSensitiveGpi: boolean }
): CandidateEvalBrief {
  const showSensitiveGpi = Boolean(options.showSensitiveGpi);
  const stage = String(teacher.stage ?? "").trim();
  const finalDecisionStatus = String(teacher.finalDecisionStatus ?? "").trim();
  const project = cleanFreeText(teacher.project, 40) || "当前项目";
  const cohortName = cleanFreeText(teacher.cohort?.name, 60) || "期次待补充";
  const classRole = cleanFreeText(teacher.classRole, 30) || "岗位待补充";
  const stageLabel = displayStageLabel(stage, "staff");

  const education = cleanFreeText(teacher.education, 30);
  const university = cleanFreeText(teacher.university, 60);
  const schoolTag = cleanFreeText(teacher.schoolTag, 30);
  const major = cleanFreeText(teacher.major, 60);
  const majorCategory = cleanFreeText(teacher.majorCategory, 30);
  const rawGraduationYear = finite(teacher.graduationYear);
  const graduationYear =
    rawGraduationYear !== null && rawGraduationYear > 1900
      ? Math.trunc(rawGraduationYear)
      : null;
  const isUngraduated = teacher.isUngraduated === true;
  const civilPlan = teacher.hasCivilServicePlan === true;
  const certStatus = cleanFreeText(teacher.certStatus, 20);

  const pre = teacher.preService ?? null;
  const subjectScore = finite(pre?.subjectTestScore);
  const totalPoints = finite(pre?.totalPoints);
  const hasTotalPoints = Boolean(totalPoints);
  const trainerStageEval = cleanFreeText(pre?.trainerStageEval, 200);
  const trainerAttitudeEval = cleanFreeText(pre?.trainerAttitudeEval, 200);
  const trainerSocialEval = cleanFreeText(pre?.trainerSocialEval, 200);
  const hasTrainerEval = Boolean(
    trainerStageEval || trainerAttitudeEval || trainerSocialEval
  );

  const allExams = Array.isArray(teacher.finalExams) ? teacher.finalExams : [];
  const round = teacher.trainingRound ?? Math.max(1, ...allExams.map(ex => ex.round ?? 1));
  const finalExams = allExams.filter(ex => !ex.masked && ex.isCurrent !== false && (ex.round ?? 1) === round);
  const reportMode: CandidateReportMode =
    finalExams.length === 0 && PRE_SERVICE_STAGES.includes(stage) ? "process" : "final";
  const mentorshipLogs: NonNullable<CandidateEvalBriefInput["mentorshipLogs"]> =
    Array.isArray(teacher.mentorshipLogs) ? teacher.mentorshipLogs : [];
  const extras = teacher.evalExtras ?? null;
  const ai = extras?.aiInterview ?? null;
  const video = extras?.videoReview ?? null;
  const hasAiInterview = hasAiInterviewData(ai);
  const hasVideoReview = hasVideoReviewData(video);

  const assessment = teacher.assessment ?? null;
  const gpiRecommendation = cleanFreeText(
    assessment?.gpiRecommendation,
    30
  );
  const gpiRisk = cleanFreeText(assessment?.gpiRiskLevel, 30);
  const gpiBase = finite(assessment?.gpiBaseScore);
  const gpiStress = finite(assessment?.gpiStressScore);
  const gpiWillpower = finite(assessment?.gpiWillpowerScore);
  const gpiEmpathy = finite(assessment?.gpiEmpathyScore);
  const gpiLearning = finite(assessment?.gpiLearningScore);
  const hasGpiRecord = Boolean(
    gpiRecommendation ||
      gpiRisk ||
      gpiBase !== null ||
      gpiStress !== null ||
      gpiWillpower !== null ||
      gpiEmpathy !== null ||
      gpiLearning !== null
  );

  const aiEnglish = finite(ai?.englishScore);
  const aiMandarin = finite(ai?.mandarinScore);
  const aiCommunication = finite(ai?.communicationScore);
  const aiLogic = finite(ai?.logicScore);
  const aiRecommendation = cleanFreeText(ai?.recommendation, 20);
  const aiStrengths = cleanFreeText(ai?.strengths, 200);
  const aiWatchSummary = cleanFreeText(ai?.watchSummary, 200);
  const aiStabilityNote = cleanFreeText(ai?.stabilityNote, 160);
  const aiStabilityFlag = ai?.stabilityFlag === true;

  const grades = [...new Set(finalExams.map(ex => cleanFreeText(ex.grade, 10)).filter(Boolean))].sort();
  const results = [...new Set(finalExams.map(ex => (ex.result ?? "").trim()))];
  const judgeCrossCheck = buildJudgeCrossCheck(finalExams, teacher.trainerName, grades, results);
  const divided = results.length > 1 || grades.length > 1;
  const finalGrade = grades.join(" / ") || "待补充";
  const examResultLabel = divided ? "评委意见有分歧，请逐条核对" : displayExamResult(results[0]);
  const examText = finalExams
    .map((exam) =>
      [
        exam.teachingContent,
        exam.teachingForm,
        exam.teachingState,
        exam.grade,
        exam.strengths,
        exam.improvements,
      ]
        .map((item) => String(item ?? ""))
        .join(" ")
    )
    .join(" ");
  const interactionMentioned = INTERACTION_WATCH_PATTERN.test(examText);
  const failedExamDims: string[] = [];
  for (const exam of finalExams) {
    if (exam.teachingContent === "不合格" && !failedExamDims.includes("教学内容")) {
      failedExamDims.push("教学内容");
    }
    if (exam.teachingForm === "不合格" && !failedExamDims.includes("教学形式")) {
      failedExamDims.push("教学形式");
    }
    if (exam.teachingState === "不合格" && !failedExamDims.includes("教学状态")) {
      failedExamDims.push("教学状态");
    }
  }
  const hasFailedExamResult = finalExams.some((exam) => exam.result === "不通过");

  const highEdu =
    /硕士|博士/.test(education) ||
    ["211", "双一流", "指定师范类", "指定语言类"].includes(schoolTag);
  const relevantMajor = majorMatchesProject(project, majorCategory);

  const stabilitySignals: string[] = [];
  if (isUngraduated) stabilitySignals.push("在读未毕业");
  if (civilPlan) stabilitySignals.push("有考公/备考意向");
  if (aiStabilityFlag) {
    stabilitySignals.push(
      aiStabilityNote
        ? `AI 面试提示稳定性待确认（${aiStabilityNote}）`
        : "AI 面试提示稳定性待确认"
    );
  }

  const pendingFlags: string[] = [];
  if (isUngraduated) pendingFlags.push("未毕业");
  if (civilPlan) pendingFlags.push("考公意向");
  if (aiStabilityFlag) pendingFlags.push("稳定性提示");
  if (certStatus && certStatus !== "已持证") pendingFlags.push("教资待补");
  if (!certStatus) pendingFlags.push("教资待补");
  if (subjectScore !== null && subjectScore < 70) pendingFlags.push("功底测偏弱");

  // 1. 推荐结论与基调：只依据客观阶段、结论与待核查项自动判定，不合成主观总分。
  const endedByStage = ENDED_STAGES.includes(stage);
  const onboarded = ONBOARDED_STAGES.includes(stage);
  const hasAnyCoreRecord = Boolean(
    finalExams.length > 0 ||
      (pre &&
        (totalPoints !== null ||
          subjectScore !== null ||
          hasTrainerEval ||
          String(pre.first4WeeksFocus ?? "").trim() ||
          parseStringListJson(pre.focusTagsJson).length > 0)) ||
      (assessment &&
        (String(assessment.firstInterviewNotes ?? "").trim() ||
          String(assessment.secondContent ?? "").trim() ||
          String(assessment.secondForm ?? "").trim() ||
          String(assessment.secondState ?? "").trim() ||
          hasGpiRecord))
  );

  let verdictStatus: CandidateEvalVerdictStatus;
  if (onboarded) {
    verdictStatus = "已入职跟进";
  } else if (endedByStage || finalDecisionStatus === "不通过") {
    verdictStatus = "暂未进入下一阶段";
  } else if (divided || hasFailedExamResult) {
    verdictStatus = "请复核终试";
  } else if (
    !hasAnyCoreRecord ||
    (!finalExams.length &&
      (PRE_SERVICE_STAGES.includes(stage) ||
        PENDING_ADMISSION_STAGES.includes(stage)))
  ) {
    verdictStatus = "待补资料";
  } else if (
    finalExams.some(ex => ex.result !== "通过" || ex.countsForAdmission === false) ||
    pendingFlags.length > 0 ||
    finalDecisionStatus === "二培" ||
    finalDecisionStatus === "跨项目转岗"
  ) {
    verdictStatus = "建议核实后推进";
  } else {
    verdictStatus = "建议推进";
  }

  const verdictTone: CandidateEvalVerdictTone =
    verdictStatus === "建议推进" || verdictStatus === "已入职跟进"
      ? "success"
      : verdictStatus === "建议核实后推进" || verdictStatus === "请复核终试"
        ? "warm"
        : verdictStatus === "待补资料"
          ? "brand"
          : "neutral";

  // 2. 关键锚点：仅展示真实证据，无记录如实展示「待补充」。
  const aiAnchorParts: string[] = [];
  if (aiEnglish !== null) aiAnchorParts.push(`英语 ${fmtScore(aiEnglish)}`);
  if (aiCommunication !== null) {
    aiAnchorParts.push(`沟通 ${fmtScore(aiCommunication)}`);
  }
  if (aiAnchorParts.length < 2 && aiMandarin !== null) {
    aiAnchorParts.push(`普通话 ${fmtScore(aiMandarin)}`);
  }
  if (aiAnchorParts.length === 0 && aiLogic !== null) {
    aiAnchorParts.push(`逻辑 ${fmtScore(aiLogic)}`);
  }
  const aiAnchorValue =
    aiAnchorParts.length > 0
      ? aiAnchorParts.join(" · ")
      : aiRecommendation || "待补充";
  const aiAnchorHint = aiRecommendation
    ? `机评建议：${aiRecommendation}`
    : hasAiInterview && aiStabilityFlag
      ? "含稳定性待确认提示"
      : undefined;

  const subjectHint =
    subjectScore !== null
      ? subjectScore < 70
        ? "低于 70 分关注线，建议复测或补充教法验证"
        : subjectScore < 80
          ? "处于 70–79 分观察区间"
          : "达到 80 分以上"
      : "尚未录入学科功底测试";
  const gradeHint = finalExams.length
    ? [
        examResultLabel ? `结果：${examResultLabel}` : "",
        finalExams.length > 1 ? `共 ${finalExams.length} 条评委打分` : "",
      ]
        .filter(Boolean)
        .join(" · ") || undefined
    : "尚未录入终试评委打分";

  const keyAnchors: CandidateEvalBrief["keyAnchors"] = [
    {
      label: "终试等级",
      value: finalGrade,
      ...(gradeHint ? { hint: gradeHint } : {}),
    },
    {
      label: "功底测试",
      value: subjectScore !== null ? `${fmtScore(subjectScore)} 分` : "待补充",
      hint: subjectHint,
    },
    {
      label: "职前积分",
      value: totalPoints !== null ? `${fmtScore(totalPoints)} 分` : "待补充",
      hint:
        totalPoints !== null
          ? "职前培训累计积分"
          : "尚未录入职前培训积分",
    },
    {
      label: "AI 机评参考",
      value: aiAnchorValue,
      ...(aiAnchorHint ? { hint: aiAnchorHint } : {}),
    },
  ];

  // 3. 脱敏基础概况：只保留展示所需字段，绝不透出联系方式、住址、亲属与前上级信息。
  const backgroundParts: string[] = [];
  if (education) backgroundParts.push(education);
  if (university) {
    backgroundParts.push(schoolTag ? `${university}（${schoolTag}）` : university);
  }
  if (major || majorCategory) {
    const majorText = [major, majorCategory ? `（${majorCategory}）` : ""]
      .filter(Boolean)
      .join("");
    backgroundParts.push(majorText);
  }
  if (graduationYear !== null) {
    backgroundParts.push(`${graduationYear} 年毕业`);
  }
  if (isUngraduated) backgroundParts.push("在读未毕业");
  const backgroundSummary =
    backgroundParts.length > 0
      ? backgroundParts.join(" · ")
      : "基础背景信息待补充";

  const sanitizedMeta: CandidateEvalBrief["sanitizedMeta"] = {
    name: cleanFreeText(teacher.name, 40) || "待补充",
    project: cleanFreeText(teacher.project, 40) || "待补充",
    cohortName,
    classRole,
    stageLabel,
    backgroundSummary,
    certSummary: certSummaryFor(certStatus),
  };

  // 4. 一句话客观定位。
  const evidenceParts: string[] = [];
  if (finalGrade !== "待补充") evidenceParts.push(`终试等级 ${finalGrade}`);
  if (subjectScore !== null) {
    evidenceParts.push(`学科功底 ${fmtScore(subjectScore)} 分`);
  }
  if (totalPoints !== null) {
    evidenceParts.push(`职前积分 ${fmtScore(totalPoints)} 分`);
  }
  if (aiEnglish !== null) {
    evidenceParts.push(`AI 机评英语 ${fmtScore(aiEnglish)} 分`);
  } else if (aiCommunication !== null) {
    evidenceParts.push(`AI 机评沟通 ${fmtScore(aiCommunication)} 分`);
  }
  if (evidenceParts.length === 0 && aiRecommendation) {
    evidenceParts.push(`AI 机评建议为${aiRecommendation}`);
  }
  const summaryBackgroundParts: string[] = [];
  if (education) summaryBackgroundParts.push(education);
  if (university) {
    summaryBackgroundParts.push(
      schoolTag ? `${university}（${schoolTag}）` : university
    );
  } else if (schoolTag) {
    summaryBackgroundParts.push(schoolTag);
  }
  if (majorCategory || major) {
    summaryBackgroundParts.push(majorCategory || major);
  }
  const summaryBackground =
    summaryBackgroundParts.length > 0
      ? `${summaryBackgroundParts.join(" · ")}背景`
      : "基础背景待补充";

  const summaryWatch: string[] = [];
  if (isUngraduated) summaryWatch.push("未毕业到岗安排");
  if (civilPlan) summaryWatch.push("考公/备考意向");
  if (aiStabilityFlag) summaryWatch.push("全职稳定性");
  if (!certStatus || certStatus !== "已持证") {
    summaryWatch.push(
      certStatus === "笔试已通过" ? "教资认定进度" : "教资取证计划"
    );
  }
  if (subjectScore !== null && subjectScore < 70) summaryWatch.push("学科基础");
  if (!finalExams.length) summaryWatch.push("终试评委打分");
  if (failedExamDims.length > 0) {
    summaryWatch.push(`终试${failedExamDims.join("、")}未达标`);
  } else if (hasFailedExamResult) {
    summaryWatch.push("终试核心问题复盘");
  }

  const positioningSummary = `${summaryBackground}，${
    evidenceParts.length > 0
      ? evidenceParts.join("，")
      : "当前可核验评价记录有限"
  }；${
    summaryWatch.length > 0
      ? `建议重点核实${summaryWatch.slice(0, 4).join("、")}。`
      : "核心维度已齐备，可结合具体评语推进。"
  }`;

  const looksLikeCritiqueOnly = (exam: {
    result?: string;
    strengths?: string;
    improvements?: string;
  }): boolean => {
    const strengthsText = cleanFreeText(exam.strengths);
    const improvementsText = cleanFreeText(exam.improvements);
    if (exam.result !== "不通过" || improvementsText || !strengthsText) return false;
    const hasCritique = /过分紧张|超时|未讲完|不清楚|不合格|把控不好|不太有吸引力|较缺乏|偏弱|不足|有待打磨/.test(
      strengthsText
    );
    const hasPraise = /流畅|自然|优秀|亲切|扎实|清晰有感染力/.test(strengthsText);
    return hasCritique && !hasPraise;
  };

  // 5. 优势汇总。
  const strengths: string[] = [];
  if (highEdu || relevantMajor) {
    const bits = [
      education,
      university && schoolTag ? `${university}（${schoolTag}）` : university,
      major,
    ].filter(Boolean);
    if (bits.length > 0) {
      pushUnique(
        strengths,
        `${bits.join(" · ")}${relevantMajor ? "，专业方向与项目教学要求较为契合" : "，学习背景扎实"}`
      );
    }
  }
  for (const exam of finalExams) {
    if (!looksLikeCritiqueOnly(exam)) {
      pushSplitUnique(strengths, exam.strengths, 10);
    }
    if (cleanFreeText(exam.result) === "通过") {
      pushUnique(strengths, "终试评委结论为通过", 10);
    }
    const excellentDims: string[] = [];
    if (exam.teachingContent === "优秀") excellentDims.push("教学内容");
    if (exam.teachingForm === "优秀") excellentDims.push("教学形式");
    if (exam.teachingState === "优秀") excellentDims.push("教学状态");
    if (excellentDims.length > 0) {
      pushUnique(strengths, `终试${excellentDims.join("、")}获评优秀`, 10);
    }
  }
  if (aiRecommendation === "推荐") {
    pushUnique(strengths, "AI 面试机评综合建议为推荐", 10);
  }
  pushSplitUnique(strengths, aiStrengths, 10);
  if (trainerStageEval) pushUnique(strengths, trainerStageEval, 10);
  if (trainerAttitudeEval) pushUnique(strengths, trainerAttitudeEval, 10);
  if (trainerSocialEval) pushUnique(strengths, trainerSocialEval, 10);
  for (const log of mentorshipLogs) {
    if (String(log.strengths ?? "").trim() === "已完成今日出勤与磨课打卡") {
      continue;
    }
    pushSplitUnique(strengths, log.strengths, 10);
  }
  if (strengths.length === 0) {
    strengths.push("当前可确认的突出优势待补充，建议结合面谈与试讲观察继续记录。");
  }

  // 6. 待关注与待核实项。
  const watchItems: string[] = [];
  if (isUngraduated) {
    pushUnique(watchItems, "尚未毕业，需确认毕业时间与全职到岗安排", 12);
  }
  if (civilPlan) {
    pushUnique(watchItems, "有考公/备考意向，需核实全职投入意愿与到岗稳定性", 12);
  }
  if (aiStabilityFlag) {
    pushUnique(
      watchItems,
      aiStabilityNote
        ? `AI 面试提示稳定性待确认：${aiStabilityNote}`
        : "AI 面试提示稳定性待确认，录用前需当面核实",
      12
    );
  }
  const certWatch = certWatchFor(certStatus);
  if (certWatch) pushUnique(watchItems, certWatch, 12);
  if (majorCategory && !relevantMajor) {
    pushUnique(
      watchItems,
      `专业方向（${majorCategory}）与${project}项目匹配度一般，建议通过试讲进一步确认`,
      12
    );
  }
  if (subjectScore !== null && subjectScore < 70) {
    pushUnique(
      watchItems,
      `学科功底测试 ${fmtScore(subjectScore)} 分低于 70 分关注线，建议安排复测或补充教法验证`,
      12
    );
  }
  if (failedExamDims.length > 0) {
    pushUnique(
      watchItems,
      `终试${failedExamDims.join("、")}未达标，需围绕对应环节复盘打磨`,
      12
    );
  } else if (hasFailedExamResult) {
    pushUnique(watchItems, "本轮终试结论暂未通过，需复盘评委核心反馈", 12);
  }
  for (const exam of finalExams) {
    pushSplitUnique(watchItems, exam.improvements, 12);
    if (looksLikeCritiqueOnly(exam)) {
      pushSplitUnique(watchItems, exam.strengths, 12);
    }
  }
  for (const tag of parseStringListJson(pre?.focusTagsJson)) {
    pushUnique(watchItems, tag, 12);
  }
  if (!finalExams.length) {
    pushUnique(watchItems, "尚未录入终试评委打分表", 12);
  }
  if (!hasTrainerEval) {
    pushUnique(watchItems, "缺少培训师过程评价记录", 12);
  }
  if (!hasAiInterview) {
    pushUnique(watchItems, "尚未补录 AI 面试机评", 12);
  }
  if (!hasVideoReview) {
    pushUnique(watchItems, "尚未补录终试视频三环节审核", 12);
  }

  // 7. 材料完整性清单（7 项）。
  const basicProfilePresent = Boolean(
    cleanFreeText(teacher.name) &&
      (cleanFreeText(teacher.project) || education || university || major)
  );
  const videoSegments = Array.isArray(video?.segments)
    ? video!.segments
    : [];
  const materialCompleteness: CandidateEvalBrief["materialCompleteness"] = [
    {
      key: "basic_profile",
      label: "基础档案与背景",
      present: basicProfilePresent,
      note: basicProfilePresent
        ? "基础信息与学历背景已录入"
        : "姓名、项目或学历背景待补充",
    },
    {
      key: "personality_assessment",
      label: "北森性格适应测评",
      present: hasGpiRecord,
      note: !showSensitiveGpi
        ? "受权限保护，当前仅标记录入状态，不展示测评内容"
        : hasGpiRecord
          ? "已录入，可在岗位匹配度中查看参考结论"
          : "尚未录入",
    },
    {
      key: "subject_test",
      label: "学科功底测试",
      present: subjectScore !== null,
      note:
        subjectScore !== null
          ? `已录入：${fmtScore(subjectScore)} 分${
              subjectScore < 70 ? "（低于 70 分关注线）" : ""
            }`
          : "尚未录入",
    },
    {
      key: "trainer_observation",
      label: "培训师过程观察",
      present: hasTrainerEval,
      note: hasTrainerEval
        ? "已录入培训师过程评价"
        : "尚未录入培训师评价",
    },
    {
      key: "final_exam",
      label: "终试评委打分表",
      present: finalExams.length > 0,
      note:
        finalExams.length > 0
          ? `已录入 ${finalExams.length} 条评委打分${
              finalGrade !== "待补充" ? `，本轮等级 ${finalGrade}` : ""
            }`
          : "尚未录入",
    },
    {
      key: "ai_interview",
      label: "AI 面试机评",
      present: hasAiInterview,
      note: hasAiInterview ? "已补录 AI 面试机评" : "尚未补录",
    },
    {
      key: "video_review",
      label: "终试视频三环节审核",
      present: hasVideoReview,
      note: hasVideoReview
        ? `已录入${videoSegments.length > 0 ? ` ${videoSegments.length} 个环节记录` : "视频审核记录"}`
        : "尚未补录",
    },
  ];

  const processProgress: ProcessProgressStep[] = [
    {
      key: "basic_profile",
      label: "基础背景",
      done: basicProfilePresent,
      statusText: basicProfilePresent ? "已录入" : "待补充",
    },
    {
      key: "personality_assessment",
      label: "性格测评",
      done: hasGpiRecord,
      statusText: hasGpiRecord ? "已录入" : "待补充",
    },
    {
      key: "preservice_points",
      label: "职前记录",
      done: hasTotalPoints || subjectScore !== null,
      statusText: [
        totalPoints ? `积分 ${fmtScore(totalPoints)}` : "",
        subjectScore !== null ? `功底 ${fmtScore(subjectScore)}` : "",
      ].filter(Boolean).join(" · ") || "待录入",
    },
    {
      key: "trainer_observation",
      label: "培训师观察",
      done: hasTrainerEval,
      statusText: hasTrainerEval ? "已录入" : "待补充",
    },
    {
      key: "final_exam",
      label: "终试考核",
      done: finalExams.length > 0,
      statusText: finalExams.length > 0 ? `已录 ${finalExams.length} 条` : "待终试",
    },
  ];

  // 8. 岗位匹配度四态表。
  const jobFitRows: CandidateEvalBrief["jobFitRows"] = [];

  let eduStatus: JobFitStatus;
  if (!education && !university && !major && !majorCategory) {
    eduStatus = "待验证";
  } else if (highEdu && relevantMajor) {
    eduStatus = "匹配";
  } else if (highEdu || relevantMajor) {
    eduStatus = "部分匹配";
  } else {
    eduStatus = "需重点确认";
  }
  jobFitRows.push({
    requirement: "学历与专业方向",
    status: eduStatus,
    basis: [
      education || "学历待补充",
      university
        ? `${university}${schoolTag ? `（${schoolTag}）` : ""}`
        : schoolTag || "院校待补充",
      major || majorCategory || "专业方向待补充",
      graduationYear !== null ? `${graduationYear} 年毕业` : "",
      isUngraduated ? "在读未毕业" : "",
    ]
      .filter(Boolean)
      .join(" · "),
  });

  let certFit: JobFitStatus;
  if (certStatus === "已持证") certFit = "匹配";
  else if (certStatus === "笔试已通过") certFit = "部分匹配";
  else if (certStatus === "无教资") certFit = "需重点确认";
  else certFit = "待验证";
  jobFitRows.push({
    requirement: "教资与资质准备",
    status: certFit,
    basis:
      certStatus === "已持证"
        ? "已取得教师资格证"
        : certStatus === "笔试已通过"
          ? "教资笔试已通过，面试与认定进度待确认"
          : certStatus === "无教资"
            ? "暂未持有教资，需确认取证计划"
            : "教资情况待补充",
  });

  let subjectFit: JobFitStatus;
  if (subjectScore === null) subjectFit = "待验证";
  else if (subjectScore >= 80) subjectFit = "匹配";
  else if (subjectScore >= 70) subjectFit = "部分匹配";
  else subjectFit = "需重点确认";
  jobFitRows.push({
    requirement: "学科功底基础",
    status: subjectFit,
    basis:
      subjectScore !== null
        ? `学科功底测试 ${fmtScore(subjectScore)} 分${
            subjectScore < 70 ? "，低于 70 分关注线" : ""
          }`
        : "尚未录入学科功底测试成绩",
  });

  let stabilityFit: JobFitStatus;
  if (stabilitySignals.length > 0) stabilityFit = "需重点确认";
  else if (
    graduationYear === null &&
    !teacher.onboardDate &&
    teacher.hasCivilServicePlan == null &&
    !ai
  ) {
    stabilityFit = "待验证";
  } else {
    stabilityFit = "匹配";
  }
  jobFitRows.push({
    requirement: "稳定性与到岗预期",
    status: stabilityFit,
    basis:
      stabilitySignals.length > 0
        ? stabilitySignals.join("；")
        : teacher.onboardDate
          ? `已登记入职日期 ${cleanFreeText(teacher.onboardDate, 20)}，未见待确认稳定性因素`
          : hasAiInterview
            ? "档案未记录在读/备考等待确认因素，AI 面试未见稳定性提示"
            : "档案未记录在读或备考等待确认因素",
  });

  let classroomFit: JobFitStatus;
  if (finalExams.length === 0) {
    classroomFit = "待验证";
  } else {
    const levels = finalExams.flatMap((exam) => [
      exam.teachingContent,
      exam.teachingForm,
      exam.teachingState,
    ]);
    const hasFail = levels.some((level) => level === "不合格");
    const hasExcellent = levels.some((level) => level === "优秀");
    const hasPass = levels.some((level) => level === "合格");
    const anyGrade = finalExams.some((exam) =>
      String(exam.grade ?? "").trim()
    );
    if (hasFail) classroomFit = "需重点确认";
    else if (interactionMentioned) classroomFit = "部分匹配";
    else if (hasExcellent && hasPass) classroomFit = "匹配";
    else if (hasPass) classroomFit = "部分匹配";
    else if (anyGrade) {
      const gradeText = finalExams
        .map((exam) => String(exam.grade ?? "").trim().toUpperCase())
        .join(",");
      if (gradeText.includes("C")) classroomFit = "需重点确认";
      else if (gradeText.includes("B")) classroomFit = "部分匹配";
      else classroomFit = "匹配";
    } else {
      classroomFit = "待验证";
    }
  }
  const joinedLevels = finalExams
    .flatMap((exam) => [
      exam.teachingContent,
      exam.teachingForm,
      exam.teachingState,
    ])
    .filter(Boolean);
  const uniqueLevels = Array.from(new Set(joinedLevels));
  jobFitRows.push({
    requirement: "课堂呈现与互动",
    status: classroomFit,
    basis:
      finalExams.length > 0
        ? `终试 ${finalExams.length} 条评委记录${
            uniqueLevels.length > 0
              ? `：${["优秀", "合格", "不合格"]
                  .filter((level) => uniqueLevels.includes(level))
                  .join(" / ")}`
              : finalGrade !== "待补充"
                ? `，评定等级 ${finalGrade}`
                : ""
          }${
            interactionMentioned
              ? "；评语提及互动/控场/紧张/超时等课堂呈现关注点"
              : ""
          }`
        : "尚未录入终试评委打分",
  });

  let languageFit: JobFitStatus;
  if (aiEnglish === null && aiMandarin === null) {
    languageFit = "待验证";
  } else {
    const primary = aiEnglish ?? aiMandarin ?? 0;
    if (primary >= 85) languageFit = "匹配";
    else if (primary >= 70) languageFit = "部分匹配";
    else languageFit = "需重点确认";
  }
  jobFitRows.push({
    requirement: "语言与专项表达",
    status: languageFit,
    basis:
      aiEnglish !== null || aiMandarin !== null
        ? [
            aiEnglish !== null ? `英语 ${fmtScore(aiEnglish)} 分` : "",
            aiMandarin !== null ? `普通话 ${fmtScore(aiMandarin)} 分` : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : "尚未补录 AI 面试语言评分",
  });

  if (showSensitiveGpi && hasGpiRecord) {
    let gpiFit: JobFitStatus = "待验证";
    if (/不推荐/.test(gpiRecommendation) || /高/.test(gpiRisk)) {
      gpiFit = "需重点确认";
    } else if (/谨慎/.test(gpiRecommendation) || /中/.test(gpiRisk)) {
      gpiFit = "部分匹配";
    } else if (/推荐/.test(gpiRecommendation) || /低/.test(gpiRisk)) {
      gpiFit = "匹配";
    }
    const gpiParts: string[] = [];
    if (gpiRecommendation) gpiParts.push(`推荐等级 ${gpiRecommendation}`);
    if (gpiRisk) gpiParts.push(`风险倾向 ${gpiRisk}`);
    if (gpiBase !== null) gpiParts.push(`基础分 ${fmtScore(gpiBase)}`);
    const subScores: string[] = [];
    if (gpiStress !== null) subScores.push(`承压 ${fmtScore(gpiStress)}`);
    if (gpiWillpower !== null) {
      subScores.push(`意志 ${fmtScore(gpiWillpower)}`);
    }
    if (gpiEmpathy !== null) subScores.push(`共情 ${fmtScore(gpiEmpathy)}`);
    if (gpiLearning !== null) subScores.push(`学习 ${fmtScore(gpiLearning)}`);
    if (subScores.length > 0) gpiParts.push(subScores.join(" / "));
    jobFitRows.push({
      requirement: "性格适应与承压参考",
      status: gpiFit,
      basis: `北森性格适应测评：${gpiParts.join("，") || "已录入测评记录"}`,
    });
  }

  // 9. 跨源反差提醒。
  const crossSourceInsights: CandidateEvalBrief["crossSourceInsights"] = [];
  if (
    aiEnglish !== null &&
    aiEnglish >= 85 &&
    subjectScore !== null &&
    subjectScore < 70
  ) {
    crossSourceInsights.push({
      title: "语言应用与学科功底反差",
      detail:
        "语言应用流利，但学科教学知识（如拼读/语法框架）偏浅，建议复验实际教法。",
      tone: "warm",
    });
  }
  if (
    aiCommunication !== null &&
    aiCommunication >= 80 &&
    interactionMentioned
  ) {
    crossSourceInsights.push({
      title: "成人沟通与低幼课堂反差",
      detail:
        "成人沟通流畅与低幼真实课堂互动属于不同场景，带教期应重点练孩子互动。",
      tone: "warm",
    });
  }
  if (isUngraduated || civilPlan || aiStabilityFlag) {
    crossSourceInsights.push({
      title: "稳定性优先核实",
      detail:
        "存在学业/备考/全职稳定性待确认因素，录用前须优先核实全职到岗时间与意愿。",
      tone: "warm",
    });
  }
  if (finalExams.length > 0 && !trainerStageEval) {
    crossSourceInsights.push({
      title: "培训期评价缺失",
      detail:
        "当前缺少培训期过程评价记录，现阶段判断主要基于终试评委反馈与入营前资料。",
      tone: "brand",
    });
  }

  // 10. 三段行动清单：录用前待核实 → 入职 1–4 周带教 → 转正重点核验。
  const providedChecks = sanitizePreOfferChecks(extras?.preOfferChecks);
  const preOfferChecks =
    providedChecks.length > 0
      ? providedChecks
      : buildAutoPreOfferChecks({
          isUngraduated,
          civilPlan,
          aiStabilityFlag,
          aiStabilityNote,
          certStatus,
          subjectScore,
          interactionMentioned,
          hasTrainerEval,
          hasTotalPoints,
          hasFinalExams: finalExams.length > 0,
          hasAiInterview,
          hasVideoReview,
        });

  const first4WeeksCoaching: string[] = [];
  const first4WeeksFocus = cleanFreeText(pre?.first4WeeksFocus, 200);
  if (first4WeeksFocus) pushUnique(first4WeeksCoaching, first4WeeksFocus, 6);
  for (const tag of parseStringListJson(pre?.focusTagsJson)) {
    pushUnique(first4WeeksCoaching, `重点关注：${tag}`, 6);
  }
  for (const exam of finalExams) {
    for (const part of splitCopy(exam.improvements)) {
      pushUnique(first4WeeksCoaching, `结合终试反馈：${part}`, 6);
    }
  }
  if (subjectScore !== null && subjectScore < 70) {
    pushUnique(
      first4WeeksCoaching,
      "第 1–2 周补强学科基础：围绕核心知识点完成 2 次专项磨课与 1 次小测。",
      6
    );
  }
  if (interactionMentioned) {
    pushUnique(
      first4WeeksCoaching,
      "第 1–4 周每节课安排 2–3 个孩子互动环节，导师随堂观察回应与控场。",
      6
    );
  }
  if (aiWatchSummary) {
    pushUnique(first4WeeksCoaching, `带教期关注：${aiWatchSummary}`, 6);
  }
  if (first4WeeksCoaching.length === 0) {
    first4WeeksCoaching.push(
      "第 1–2 周：由带教导师陪听并复盘 2 节体验课，重点稳定课堂流程与孩子互动。",
      "第 3–4 周：独立完成 1 次磨课与 1 次课堂观察，形成下一阶段改进重点。"
    );
  }

  const regularizationCriteria: string[] = [];
  pushUnique(
    regularizationCriteria,
    `课堂呈现：能独立完成${project}体验课，教学内容、形式与状态均达到合格及以上`,
    6
  );
  pushUnique(
    regularizationCriteria,
    "孩子互动与课堂掌控：能持续关注低龄学员回应，课堂节奏与控场稳定",
    6
  );
  pushUnique(
    regularizationCriteria,
    "学科功底与教法：核心知识点讲解准确，能按教学设计完成课堂呈现",
    6
  );
  pushUnique(
    regularizationCriteria,
    "出勤与协作：按带教计划完成磨课、听课与日常打卡",
    6
  );
  if (certStatus !== "已持证") {
    pushUnique(
      regularizationCriteria,
      "资质准备：按约定时间完成教资取证或提交明确的取证进度",
      6
    );
  }
  if (stabilitySignals.length > 0) {
    pushUnique(
      regularizationCriteria,
      "稳定性与到岗：按约定全职投入带教与授课安排，无频繁请假或中途变动",
      6
    );
  }
  pushUnique(
    regularizationCriteria,
    `带班表现：${project}体验课转化、续班与家长反馈达到项目带班要求`,
    6
  );

  return {
    reportMode,
    processProgress,
    judgeCrossCheck,
    verdictStatus,
    verdictTone,
    positioningSummary,
    keyAnchors,
    sanitizedMeta,
    strengths,
    watchItems,
    materialCompleteness,
    jobFitRows,
    crossSourceInsights,
    actionClosure: {
      preOfferChecks,
      first4WeeksCoaching,
      regularizationCriteria,
    },
  };
}
