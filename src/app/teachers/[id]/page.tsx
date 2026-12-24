"use client";

import { MentorAlertResolution } from "@/components/mentors/MentorAlertResolution";

import { useWorkItemNavigation } from "@/components/useWorkItemNavigation";

import styles from "./dossier.module.css";
import { changedProfileFields } from "@/lib/teacher-profile-edit";
import { dossierProgress, dossierStartLabel } from "@/lib/dossier-progress";
import { dossierBrief } from "@/lib/dossier-brief";
import type { TerminalDossier } from "@/lib/terminal-dossier";
import { qualityCheck, qualityText, complaintStatus, monthBefore, type QualityCheck } from "@/lib/quality";
import { monthForm, measures, counts, displayRate, type MonthData } from "@/lib/month-report";
import { MENTORSHIP_RUBRIC_ITEMS, parseRubricScoresJson } from "@/lib/mentorship-rubric";
import {graduateStatuses, majorTypes, schoolTypes, knownCategory} from "@/lib/hire-background";

import { GrowthPlan } from "@/components/GrowthPlan";
import { TeacherGrowthBoard } from "@/components/TeacherGrowthBoard";
import { CandidateEvalBriefModal } from "@/components/CandidateEvalBriefModal";
import { TeacherDossierReport } from "@/components/TeacherDossierReport";
import { TeacherEvalExtrasDrawer } from "@/components/TeacherEvalExtrasDrawer";
import { buildCandidateEvalBrief } from "@/lib/candidate-eval-brief";
import { EMPTY_TEACHER_EVAL_EXTRAS, type TeacherEvalExtras } from "@/lib/teacher-eval-extras";
import { DossierInteractionCard } from "@/components/DossierInteractionCard";
import type { DossierInteraction } from "@/lib/dossier-interaction";
import {
  CapabilityInspectionPanel,
  type QualityInspectionRecordView,
} from "@/components/teachers/CapabilityInspectionPanel";
import { DossierAutoSummaryStrip } from "@/components/teachers/DossierAutoSummaryStrip";
import type { CapabilityProfileItem } from "@/components/charts";
import {
  isNewTeacherOnlyViewer,
  isOwnTeacherProfileViewer,
} from "@/lib/teacher-growth-board";

import React, { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Clock3,
  Award,
  CheckCircle2,
  Edit3,
  FileText,
  HeartHandshake,
  Lock,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  Check,
  UserRound,
  UserMinus,
  UserPlus,
} from "lucide-react";
import {
  ResponsiveContainer,
  Tooltip,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  CAMPUSES,
  DRAW_GROUPS,
  LEAVE_REASON_TAXONOMY,
  MENTOR_ASSIST_OPTIONS,
  PROJECT_LEAD_ROLES,
  PROJECTS,
  TRAINING_OPS_ROLES,
  calcRecommendedBusinessScore,
  getTeacherRiskBadges,
} from "@/lib/domain";


const CLASS_ROLES = ["主班", "配班", "待定"];
import { ProjectBadge, CohortBadge } from "@/components/ui/ScopeBadges";
import { displayStageLabel, displayRoleLabel, displayRiskBadgeLabel } from "@/lib/ui-copy";
import { businessDate } from "@/lib/retention";
import { OFFER_WITHDRAWN, withdrawalReason } from "@/lib/offer-withdrawal";
import { teacherReviewProgress, probationBlock, probationReviewVersion, probationSubmissionWindow } from "@/lib/probation-schedule";
import { primaryLabel, useTrainerRead, type PrimaryContact } from "@/app/preservice/useTrainerRead";
import { DossierReturn } from "@/components/dashboard/ListVisit";
import { IssueActivationButton, useAuth } from "@/components/AuthContext";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import { BentoCard, InfoTip, SegmentedTabs, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";

const approvalSteps: Record<string, string> = {
  admin_unlock: "重新开放转正审批",
  mentor_submit: "导师提交评估",
  supervisor_return: "主管退回重评",
  supervisor_approve: "主管确认结论",
  manager_review: "项目与教管复核确认",
  "主管终审": "主管确认结论",
};

function approvalStepLabel(step: string) {
  if (typeof step !== "string" || !step) return "审批操作";
  if (step.endsWith("解锁")) return approvalSteps.admin_unlock;
  if (step.endsWith("复核锁定")) return approvalSteps.manager_review;
  return Object.hasOwn(approvalSteps, step) ? approvalSteps[step] : step;
}

interface FullTeacher {
  updatedAt: string;
  createdAt?: string | null;
  poolExitDate?: string | null;
  dossierInteraction?: DossierInteraction;
  id: string;
  candidateCode: string;
  name: string;
  gender: string;
  age: number;
  phone?: string;
  email?: string;
  hometown: string;
  residenceArea?: string;
  targetCampus?: string;
  university: string;
  schoolTag: string;
  education: string;
  major: string;
  majorCategory: string;
  graduationYear: number;
  isUngraduated: boolean;
  certStatus: string;
  channel: string;
  expectedSalary: string;
  hasCivilServicePlan: boolean | null;
  priorBackground?: string;
  commStyleSummary?: string;
  stage: string;
  canWithdrawOffer?: boolean;
  offerReviewReason?: string;
  withdrawalBlock?: string;
  projectActions?: { trainer: boolean; mentor: boolean; submit: boolean; unlock: boolean };
  offerWithdrawal?: { date: string; recordedBy: string; reason: string } | null;
  campStatus?: string;
  admissionGate?: string;
  project: string;
  classRole: string;
  contractType: string;
  drawGroup?: string;
  mentorName: string;
  trainerName: string;
  trainingRound?: number;
  supervisorName: string;
  onboardDate: string | null;
  growthEvidence?: { received: boolean; taught: boolean };
  onboardWeeks: number;
  isExcellent: boolean;
  specialExamOverride?: boolean;
  specialExamOverrideReason?: string | null;
  pendingTransferProject?: string | null;
  transferRequestedBy?: string | null;
  cohort?: { id?: string; name?: string | null; mode?: string | null; status?: string | null; pointsThreshold?: number } | null;
  matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
  assessment?: {
    firstInterviewer: string;
    firstInterviewDate: string;
    firstInterviewNotes: string;
    interviewPdfName: string;
    interviewPdfKey?: string;
    secondInterviewer: string;
    secondContent: string;
    secondForm: string;
    secondState: string;
    gpiPdfName: string;
    gpiPdfKey?: string;
    gpiRecommendation: string;
    gpiRiskLevel: string;
    gpiBaseScore: number | null;
    gpiStressScore: number | null;
    gpiWillpowerScore: number | null;
    gpiEmpathyScore: number | null;
    gpiLearningScore: number | null;
    gpiRiskDetailsJson?: string;
    gpiCompetencyJson?: string;
    gpiValuesJson?: string;
  } | null;
  preService?: {
    day1Attendance: number;
    day1Task: number;
    day1Video: number;
    day2Attendance: number;
    day2Task: number;
    day2Practice: number;
    day2Video: number;
    day3Attendance: number;
    totalPoints: number;
    subjectTestName: string;
    subjectTestScore: number | null;
    trainerStageEval: string;
    trainerAttitudeEval: string;
    trainerSocialEval: string;
    first4WeeksFocus: string;
  } | null;
  terminalDossier?: TerminalDossier;
  currentEntry?: string;
  finalExams: Array<{
    id: string;
    round?: number;
    drawGroup: string;
    drawOrder: number;
    judgeName: string;
    examRole: string;
    teachingContent: string;
    teachingForm: string;
    teachingState: string;
    grade: string;
    result: string;
    transferProject: string | null;
    strengths: string;
    improvements: string;
  }>;
  admissionApprovals?: Array<{
    id: string;
    round: number;
    gate: string;
    decision: string;
    comment: string;
    suggestedTransferProject?: string;
    actorName: string;
    actorRole: string;
    createdAt: string;
  }>;
  enrollments?: Array<{
    id: string;
    round: number;
    status: string;
    totalPoints: number;
    actualArrivalDate?: string | null;
    cohort?: { name: string } | null;
  }>;
  capabilityProfile?: CapabilityProfileItem[] | null;
  qualityInspectionRecords?: QualityInspectionRecordView[] | null;
  mentorshipLogs: Array<{
    id: string;
    logType: string;
    courseLevel: string;
    score: number | null;
    unitTopic?: string;
    studyReflection?: string;
    rubricScoresJson?: string;
    strengths: string;
    improvements: string;
    prevIssueImproved?: string;
    scenarioSimulated: boolean;
    assistType?: string;
    autoAlertReason?: string;
    isAlert: boolean;
    alertStatus?: string;
    alertActionNote?: string;
    alertResolvedBy?: string;
    alertResolvedAt?: string | null;
    mentorReply?: string;
    mentorReplyAt?: string | null;
    authorId?: string | null;
    authorName: string;
    logDate: string;
    createdAt: string;
  }>;
  teachingMetrics: Array<MonthData & {id:string}>;
  pendingMonthReports?: Array<MonthData & {id:string}>;
  probationDecisionVersion?: string;
  probationReview?: {
    status: string;
    mentorScore: number;
    businessScore: number;
    dailyScore: number;
    weightedTotal: number;
    mentorRecommend: string;
    mentorComment: string;
    mentorSubmittedAt: string | null;
    supervisorDecision: string;
    supervisorComment: string;
    extendDays?: number | null;
    extendUntil?: string | null;
    round?: number;
    reviewHistoryJson?: string;
    reviewedAt?: string | null;
    approvedBy: string;
    approvedAt: string | null;
    isExcellent: boolean;
  } | null;
  churnRecord?: {
    id: string;
    leaveDate: string;
    leaveCategory: string;
    leaveReasonPrimary: string;
    leaveReasonSecondary: string;
    rawReason: string;
    notes: string;
    onboardDate?: string;
    tenureDays?: number;
    churnWindow?: string;
  } | null;
  hasActiveCamp?: boolean;
  onboardingSummary?: {
    campId: string;
    campName: string;
    teamName: string;
    hasPassCard: boolean;
    totalEarned: number;
    availablePoints: number;
    confirmedObservations: number;
    contestAvgScore: number | null;
    contestAwards: string[];
  } | null;
}

function dateOnlyValue(value?: string | Date | null): string {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  const matched = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return matched ? matched[1] : "";
}

const GPI_RISK_KEYS = [
  "*抑郁",
  "*焦虑",
  "*反传统",
  "*标新立异",
  "*敏感多疑",
  "*过度情绪化",
  "过度自信",
  "过度表现",
  "苛刻强迫",
  "孤僻冷漠",
];

const GPI_COMP_KEYS = [
  "清晰化展示",
  "洞察的",
  "同理心",
  "责任感",
  "结果驱动",
  "成功愿望",
  "抗压性",
  "意志力",
  "积极期望",
  "乐观的",
  "支持性",
  "敏锐学习",
  "乐群性",
];

const GPI_VALUE_KEYS = [
  "经济",
  "安全",
  "舒适生活",
  "同事关系",
  "传统",
  "利他",
  "认可",
  "成就",
  "权力",
  "自主",
  "专业",
  "挑战",
];

function parseJsonToInputMap(jsonStr?: string, keys: string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) out[k] = "";
  if (!jsonStr) return out;
  try {
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (v !== null && v !== undefined && String(v).trim() !== "") {
          out[k] = String(v);
        }
      }
    }
  } catch {
    // ignore malformed json
  }
  return out;
}

function toNumericPayload(map: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(map)) {
    const trimmed = String(v).trim();
    if (trimmed !== "" && Number.isFinite(Number(trimmed))) {
      out[k] = Number(trimmed);
    }
  }
  return out;
}

function ExamHistory({ records, compact = false }: { records: FullTeacher["finalExams"]; compact?: boolean }) {
  return (
    <SmoothDisclosure className={compact ? "border-t border-(--border-subtle)" : "card-surface px-4 sm:px-6"}
      summaryClassName="min-h-11 justify-between" defaultOpen={!compact}
      summary={(compact ? "其他终试评分记录" : "终试评委打分记录") + " · " + records.length + " 条"}>
      <div className="divide-y divide-(--border-subtle) border-t border-(--border-subtle)">
        {records.map(ex => (
          <article key={ex.id} className="space-y-1 break-words py-3 text-sm">
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
              <strong>{ex.round ? "第 " + ex.round + " 轮 · " : ""}评委：{ex.judgeName}（{ex.examRole}）</strong>
              <span className="font-semibold text-secondary">等级 {ex.grade} · {ex.result}</span>
            </div>
            <p className="text-secondary">内容 {ex.teachingContent} · 形式 {ex.teachingForm} · 状态 {ex.teachingState}</p>
            {ex.strengths && <p className="whitespace-pre-wrap">优点：{ex.strengths}</p>}
            {ex.improvements && <p className="whitespace-pre-wrap">待改进：{ex.improvements}</p>}
          </article>
        ))}
      </div>
    </SmoothDisclosure>
  );
}

const STAGE_TONE: Record<string, "neutral" | "brand" | "warm" | "success" | "danger"> = {
  待入营: "neutral",
  职前培训中: "brand",
  二培待分班: "warm",
  待总监审批: "brand",
  待人力核验: "brand",
  待校长终审: "brand",
  职前未通过: "danger",
  待入职: "brand",
  岗前培训中: "brand",
  项目试用期: "brand",
  独立阶段: "success",
  短期离职: "danger",
  常规离职: "danger",
  试用期未通过: "danger",
  已放弃入职: "neutral",
};

const TABS = [
  { key: "profile", label: "综合档案" },
  { key: "preservice", label: "职前与终试" },
  { key: "mentor", label: "导师带教与授课" },
  { key: "probation", label: "阶段评估与转正" },
] as const;

const GROWTH_INSIGHT_METRIC_META: Record<string, { label: string; unit?: string }> = {
  tenureDays: { label: "已入职天数", unit: "天" },
  preserviceRecordCount: { label: "职前有效记录", unit: "条" },
  onboardingRecordCount: { label: "岗前有效报名", unit: "条" },
  mentorshipRecordCount: { label: "带教记录", unit: "条" },
  observationCount: { label: "结构化能力观察", unit: "条" },
  conversionAverage: { label: "最近完整月份体验课转化均值", unit: "%" },
  inspectionCount: { label: "课检记录", unit: "次" },
  latestInspectionConclusion: { label: "最新课检结论" },
  topStrengthCapability: { label: "突出优势维度" },
  topFocusCapability: { label: "优先提升维度" },
};

type RecordLink = { tab: (typeof TABS)[number]["key"]; anchor: string; label: string; visible: boolean };

export default function TeacherDossierPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id);
  const { user, can, hasRole } = useAuth();
  const [teacher, setTeacher] = useState<FullTeacher | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("profile");
  const { params: taskParams, visitKey } = useWorkItemNavigation();
  const requestedTab = taskParams.get("tab");
  const tabInitRef = useRef<string | undefined>(undefined);
  const requestedRecord = useRef<RecordLink | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const stopRecordScroll = useRef<(() => void) | undefined>(undefined);
  const reduceMotion = useReducedMotion();
  const [config, setConfig] = useState({
    mentorWeight: 60,
    businessWeight: 20,
    dailyWeight: 20,
    pointsThreshold: 50,
    probationReviewEnabled: false,
  });
  const probationReviewEnabled = config.probationReviewEnabled === true;
  const activeTab: (typeof TABS)[number]["key"] =
    !probationReviewEnabled && tab === "probation" ? "mentor" : tab;
  const visibleTabs = probationReviewEnabled
    ? TABS
    : TABS.filter((item) => item.key !== "probation");
  const [campuses, setCampuses] = useState<string[]>([...CAMPUSES]);
  const [projects, setProjects] = useState<string[]>([...PROJECTS]);

  // Two-step probation state
  const [mentorSubmitting, setMentorSubmitting] = useState(false);
  const [mentorSubmitError, setMentorSubmitError] = useState("");
  const [supSubmitting, setSupSubmitting] = useState<"approve" | "return" | null>(null);
  const [supErr, setSupErr] = useState("");
  const [mentorForm, setMentorForm] = useState({
    mentorScore: "",
    mentorRecommend: "",
    mentorComment: "",
  });
  const [supForm, setSupForm] = useState({
    businessScore: "",
    dailyScore: "",
    supervisorDecision: "",
    supervisorComment: "",
    extendDays: "" as number | "",
    isExcellent: false,
  });

  // HR Onboard, Churn & Edit Profile modals
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockReason, setUnlockReason] = useState("");
  const [unlockErr, setUnlockErr] = useState("");
  const [unlockSubmitting, setUnlockSubmitting] = useState(false);
  const [showDeleteTeacherModal, setShowDeleteTeacherModal] = useState(false);
  const [deleteTeacherErr, setDeleteTeacherErr] = useState("");
  const [deleteTeacherSubmitting, setDeleteTeacherSubmitting] = useState(false);
  const [showOnboard, setShowOnboard] = useState(false);
  const [showWithdrawal, setShowWithdrawal] = useState(false);
  const [withdrawalForm, setWithdrawalForm] = useState({ reason: "", confirmedByCandidate: false });
  const [withdrawalError, setWithdrawalError] = useState("");
  const [withdrawalSaving, setWithdrawalSaving] = useState(false);
  const [onboardForm, setOnboardForm] = useState({
    onboardDate: businessDate(),
    graduateStatus:"", confirmBackground:false,
    contractType: "正式",
  });
  const [showChurn, setShowChurn] = useState(false);
  const [churnErr, setChurnErr] = useState("");
  const [churnSubmitting, setChurnSubmitting] = useState(false);
  const primaryReasonKeys = Object.keys(LEAVE_REASON_TAXONOMY);
  const [churnForm, setChurnForm] = useState({
    leaveDate: businessDate(),
    leaveCategory: "主动离职",
    leaveReasonPrimary: primaryReasonKeys[0],
    leaveReasonSecondary: LEAVE_REASON_TAXONOMY[primaryReasonKeys[0]][0],
    rawReason: "",
    notes: "",
  });
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [evalExtras, setEvalExtras] = useState<TeacherEvalExtras>(EMPTY_TEACHER_EVAL_EXTRAS);
  const [evalExtrasCanEdit, setEvalExtrasCanEdit] = useState(false);
  const [growthInsight, setGrowthInsight] = useState<{
    mode?: string;
    modeLabel?: string;
    title?: string;
    summary?: string;
    highlights?: string[];
    suggestions?: string[];
    metrics?: Record<string, number | string | null>;
    scopeNote?: string;
  } | null>(null);
  const [growthInsightState, setGrowthInsightState] = useState<
    "idle" | "loading" | "ready" | "error" | "hidden"
  >("idle");
  const [growthInsightError, setGrowthInsightError] = useState("");
  const [growthInsightNonce, setGrowthInsightNonce] = useState(0);
  const [showEvalBriefModal, setShowEvalBriefModal] = useState(false);
  const [showEvalExtrasDrawer, setShowEvalExtrasDrawer] = useState(false);
  const evalExtrasRef = useRef<TeacherEvalExtras>(EMPTY_TEACHER_EVAL_EXTRAS);
  const checkToggleQueueRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    evalExtrasRef.current = evalExtras;
  }, [evalExtras]);
  const [profileForm, setProfileForm] = useState({
    name: "",
    gender: "待补录",
    age: 0,
    phone: "",
    email: "",
    hometown: "",
    residenceArea: "",
    targetCampus: "",
    university: "",
    schoolTag: "待补录",
    education: "待补录",
    major: "",
    majorCategory: "待补录",
    graduationYear: 0,
    certStatus: "待补录",
    channel: "待补录",
    expectedSalary: "待补录",
    hasCivilServicePlan: "",
    project: "双语故事",
    classRole: "主班",
    contractType: "正式",
    drawGroup: "双语故事+宝贝素养",
    priorBackground: "",
    commStyleSummary: "",
  });
  const canReadTrainer = !!(user && teacher && teacher.id === id && user.teacherProfileId !== id &&
    teacher.stage === "职前培训中" &&
    (hasRole("director", "teaching_center_mgr", "principal", "project_manager", "project_supervisor",
      "training_lead", "training_specialist") || (hasRole("trainer") && teacher.projectActions?.trainer !== false)));
  const currentTrainer = useTrainerRead<{ contact: PrimaryContact | null }>(
    JSON.stringify([user?.id, teacher?.cohort?.id, teacher?.trainingRound, teacher?.updatedAt]),
    canReadTrainer && activeTab === "profile" ? "view=profile&teacherId=" + encodeURIComponent(id) : null,
  );
  const primary = currentTrainer.data?.contact;
  const loadSequence = useRef(0);
  const initialProfile = useRef(profileForm);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [gpiParseNotice, setGpiParseNotice] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // 补录 GPI 与在线录入月度转化数据弹窗
  const [showAssessModal, setShowAssessModal] = useState(false);
  const [assessSubTab, setAssessSubTab] = useState<"core" | "risk" | "competency" | "values">("core");
  const [uploadingPdf, setUploadingPdf] = useState<"gpi" | "interview" | null>(null);
  const [assessErr, setAssessErr] = useState("");
  const [assessForm, setAssessForm] = useState({
    gpiPdfName: "",
    gpiPdfKey: "",
    interviewPdfName: "",
    interviewPdfKey: "",
    firstInterviewNotes: "",
    gpiRecommendation: "",
    gpiRiskLevel: "",
    gpiBaseScore: "",
    gpiStressScore: "",
    gpiWillpowerScore: "",
    gpiEmpathyScore: "",
    gpiLearningScore: "",
  });
  const [assessRiskMap, setAssessRiskMap] = useState<Record<string, string>>(() =>
    parseJsonToInputMap(undefined, GPI_RISK_KEYS)
  );
  const [assessCompMap, setAssessCompMap] = useState<Record<string, string>>(() =>
    parseJsonToInputMap(undefined, GPI_COMP_KEYS)
  );
  const [assessValuesMap, setAssessValuesMap] = useState<Record<string, string>>(() =>
    parseJsonToInputMap(undefined, GPI_VALUE_KEYS)
  );

  const [showMetricsModal, setShowMetricsModal] = useState(false);
  const [metricsForm,setMetricsForm]=useState(()=>monthForm(businessDate().slice(0,7)));

  // 月度业务数据误录删除
  const [deleteMetricsTarget, setDeleteMetricsTarget] = useState<FullTeacher["teachingMetrics"][number] | null>(null);

  // 带教日志 24 小时内本人修订 / 删除
  const [editLogTarget, setEditLogTarget] = useState<FullTeacher["mentorshipLogs"][number] | null>(null);
  const [editLogForm, setEditLogForm] = useState({
    courseLevel: "体验课",
    score: "",
    strengths: "",
    improvements: "",
    prevIssueImproved: "",
    assistType: "",
    logDate: "",
  });
  const [deleteLogTarget, setDeleteLogTarget] = useState<FullTeacher["mentorshipLogs"][number] | null>(null);
  const [editLogErr, setEditLogErr] = useState("");
  const [editLogSubmitting, setEditLogSubmitting] = useState(false);

  // 离职记录修改与撤销
  const [showUpdateChurn, setShowUpdateChurn] = useState(false);
  const [updateChurnErr, setUpdateChurnErr] = useState("");
  const [updateChurnSubmitting, setUpdateChurnSubmitting] = useState(false);
  const [updateChurnForm, setUpdateChurnForm] = useState({
    leaveDate: businessDate(),
    leaveCategory: "主动离职",
    leaveReasonPrimary: primaryReasonKeys[0],
    leaveReasonSecondary: LEAVE_REASON_TAXONOMY[primaryReasonKeys[0]][0],
    rawReason: "",
    notes: "",
  });
  const [showRevertChurn, setShowRevertChurn] = useState(false);
  const [revertingChurn, setRevertingChurn] = useState(false);
  const [revertError, setRevertError] = useState("");
  const [revertChurnForm, setRevertChurnForm] = useState({
    profileVersion: "",
    churnId: "",
    restoreStage: "项目试用期",
    reason: "",
  });

  const load = () => {
    const sequence = ++loadSequence.current;
    setErr("");
    fetch("/api/teachers/" + id, {signal:AbortSignal.timeout(20000), cache:"no-store"}).then(async res => {
      const payload = await res.json();
      if (sequence !== loadSequence.current) return;
      if (!res.ok || payload.teacher?.id !== id || !payload.teacher?.updatedAt) {
        setErr(payload.error || "暂时无法读取档案，请重试。");
        return;
      }
      const t: FullTeacher = payload.teacher;
      setTeacher(t);
      if (payload.profileOptions) {
        setConfig(payload.profileOptions);
        setCampuses(payload.profileOptions.campuses?.length ? payload.profileOptions.campuses : [...CAMPUSES]);
        setProjects(payload.profileOptions.projects?.length ? payload.profileOptions.projects : [...PROJECTS]);
      }
      if (t?.assessment) {
        setAssessForm({
          gpiPdfName: t.assessment.gpiPdfName,
          gpiPdfKey: t.assessment.gpiPdfKey || "",
          interviewPdfName: t.assessment.interviewPdfName,
          interviewPdfKey: t.assessment.interviewPdfKey || "",
          firstInterviewNotes: t.assessment.firstInterviewNotes,
          gpiRecommendation: t.assessment.gpiRecommendation,
          gpiRiskLevel: t.assessment.gpiRiskLevel,
          gpiBaseScore: String(t.assessment.gpiBaseScore ?? ""),
          gpiStressScore: String(t.assessment.gpiStressScore ?? ""),
          gpiWillpowerScore: String(t.assessment.gpiWillpowerScore ?? ""),
          gpiEmpathyScore: String(t.assessment.gpiEmpathyScore ?? ""),
          gpiLearningScore: String(t.assessment.gpiLearningScore ?? ""),
        });
        setAssessRiskMap(parseJsonToInputMap(t.assessment.gpiRiskDetailsJson, GPI_RISK_KEYS));
        setAssessCompMap(parseJsonToInputMap(t.assessment.gpiCompetencyJson, GPI_COMP_KEYS));
        setAssessValuesMap(parseJsonToInputMap(t.assessment.gpiValuesJson, GPI_VALUE_KEYS));
      } else {
        setAssessForm({
          gpiPdfName: "",
          gpiPdfKey: "",
          interviewPdfName: "",
          interviewPdfKey: "",
          firstInterviewNotes: "",
          gpiRecommendation: "",
          gpiRiskLevel: "",
          gpiBaseScore: "",
          gpiStressScore: "",
          gpiWillpowerScore: "",
          gpiEmpathyScore: "",
          gpiLearningScore: "",
        });
        setAssessRiskMap(parseJsonToInputMap(undefined, GPI_RISK_KEYS));
        setAssessCompMap(parseJsonToInputMap(undefined, GPI_COMP_KEYS));
        setAssessValuesMap(parseJsonToInputMap(undefined, GPI_VALUE_KEYS));
      }
      if (t) {
        const initial = {
          name: t.name || "",
          gender: t.gender || "待补录",
          age: t.age || 0,
          phone: t.phone || "",
          email: t.email || "",
          hometown: t.hometown || "",
          residenceArea: t.residenceArea || "",
          targetCampus: t.targetCampus || "",
          university: t.university || "",
          schoolTag: t.schoolTag || "待补录",
          education: t.education || "待补录",
          major: t.major || "",
          majorCategory: t.majorCategory || "待补录",
          graduationYear: t.graduationYear || 0,
          certStatus: t.certStatus || "待补录",
          channel: t.channel || "待补录",
          expectedSalary: t.expectedSalary || "待补录",
          hasCivilServicePlan: t.hasCivilServicePlan == null ? "" : t.hasCivilServicePlan ? "是" : "否",
          project: t.project || "双语故事",
          classRole: t.classRole || "主班",
          contractType: t.contractType || "正式",
          drawGroup: t.drawGroup || "双语故事+宝贝素养",
          priorBackground: t.priorBackground || "",
          commStyleSummary: t.commStyleSummary || "",
        };
        initialProfile.current = initial;
        setProfileForm(initial);
      }
      const review = t?.probationReview;
      // 退回补充仍用原稿，延期开始下一轮时只在下方提供上轮记录供参考。
      setMentorForm(review && review.status !== "延期观察中" && review.mentorScore != null
        ? { mentorScore: String(review.mentorScore), mentorRecommend: review.mentorRecommend, mentorComment: review.mentorComment }
        : { mentorScore: "", mentorRecommend: "", mentorComment: "" });
      if (t?.probationReview) {
        setSupForm({
          businessScore: t.probationReview.status==="待主管审批" ? "" : String(t.probationReview.businessScore),
          dailyScore: t.probationReview.status==="待主管审批" ? "" : String(t.probationReview.dailyScore),
          supervisorDecision:
            t.probationReview.status === "待复核" || t.probationReview.supervisorDecision === "待审批"
              ? ""
              : t.probationReview.supervisorDecision,
          supervisorComment: ["待复核","待主管审批"].includes(t.probationReview.status) ? "" : t.probationReview.supervisorComment,
          extendDays: "",
          isExcellent: t.probationReview.status === "已锁定" && t.probationReview.isExcellent,
        });
      } else {
        setSupForm({businessScore:"",dailyScore:"",supervisorDecision:"",supervisorComment:"",extendDays:"",isExcellent:false});
      }
    }).catch(() => {
      if (sequence === loadSequence.current) setErr("暂时无法读取档案，请检查网络后重试。");
    });
  };

  useEffect(() => {
    setTeacher(null);
    setShowEditProfile(false);
    setShowEvalBriefModal(false);
    setShowEvalExtrasDrawer(false);
    tabInitRef.current = undefined;
    requestedRecord.current = null;
    load();
    return () => {
      loadSequence.current++;
      stopRecordScroll.current?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const viewingSelf = Boolean(user && hasRole("new_teacher") && user.teacherProfileId === id);
    setEvalExtras(EMPTY_TEACHER_EVAL_EXTRAS);
    setEvalExtrasCanEdit(false);
    if (!user || viewingSelf) {
      return;
    }
    let cancelled = false;
    fetch(`/api/teachers/${id}/eval-extras`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setEvalExtras(EMPTY_TEACHER_EVAL_EXTRAS);
          setEvalExtrasCanEdit(false);
          return;
        }
        if (data.extras) setEvalExtras(data.extras as TeacherEvalExtras);
        setEvalExtrasCanEdit(Boolean(data.canEdit));
      })
      .catch(() => {
        if (cancelled) return;
        setEvalExtras(EMPTY_TEACHER_EVAL_EXTRAS);
        setEvalExtrasCanEdit(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user?.id, user?.teacherProfileId]);

  useEffect(() => {
    const isSelfView = Boolean(
      user &&
        user.teacherProfileId === id &&
        ((user.roles && user.roles.includes("new_teacher")) || user.role === "new_teacher")
    );
    setGrowthInsight(null);
    setGrowthInsightError("");
    if (!user) {
      setGrowthInsightState("idle");
      return;
    }
    if (isSelfView) {
      setGrowthInsightState("hidden");
      return;
    }
    let cancelled = false;
    setGrowthInsightState("loading");
    fetch("/api/analytics/ai-insight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "teacher", teacherId: id }),
      signal: AbortSignal.timeout(20000),
    })
      .then(async (res) => {
        if (res.status === 403) return { hidden: true as const };
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) throw new Error("insight");
        return { data };
      })
      .then((result) => {
        if (cancelled) return;
        if ("hidden" in result) {
          setGrowthInsightState("hidden");
          return;
        }
        setGrowthInsight(result.data);
        setGrowthInsightState("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setGrowthInsightError("暂未能生成成长分析与带教建议，请稍后重试。");
        setGrowthInsightState("error");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user?.id, user?.teacherProfileId, user?.role, user?.roles, growthInsightNonce]);

  useEffect(() => {
    if (!teacher || teacher.id !== id || !user || tabInitRef.current === visitKey) return;
    tabInitRef.current = visitKey;
    const urlTab = requestedTab;
    if (urlTab === "profile" || urlTab === "preservice" || urlTab === "mentor" || urlTab === "probation") {
      setTab(urlTab === "probation" && !probationReviewEnabled ? "mentor" : urlTab);
      return;
    }
    if (hasRole(...TRAINING_OPS_ROLES) || (hasRole("trainer") && teacher.projectActions?.trainer !== false)) {
      setTab("preservice");
    } else if (hasRole("mentor") && (!teacher.projectActions || teacher.projectActions.mentor || teacher.projectActions.submit)) {
      setTab("mentor");
    } else if (hasRole(...PROJECT_LEAD_ROLES)) {
      const isOnboarded =
        Boolean(teacher.onboardDate) ||
        ["岗前培训中", "项目试用期", "独立阶段"].includes(teacher.stage);
      const wantsProbation =
        teacher.probationReview?.status === "待主管审批" ||
        teacher.probationReview?.status === "待复核";
      setTab(
        wantsProbation
          ? probationReviewEnabled
            ? "probation"
            : "mentor"
          : isOnboarded
            ? "mentor"
            : "profile"
      );
    } else {
      setTab("profile");
    }
  }, [teacher, user, hasRole, id, requestedTab, visitKey, probationReviewEnabled]);

  useEffect(() => {
    if (tab === "probation" && !probationReviewEnabled) setTab("mentor");
  }, [tab, probationReviewEnabled]);

  if (err && (!teacher || teacher.id !== id)) {
    return (
      <div className="card-surface p-8 text-center space-y-3">
        <div role="alert" className="surface-danger-soft rounded-xl border p-3 font-bold">{err}</div>
        <button type="button" onClick={load} className="btn-secondary px-4 py-2">重新加载档案</button>{" "}
        <DossierReturn />
      </div>
    );
  }

  if (!teacher || teacher.id !== id || !user) {
    return <div className="py-12 text-center text-sm text-secondary">加载档案中...</div>;
  }

  const ownProfile = hasRole("new_teacher") && user.teacherProfileId === teacher.id;
  const isOwnProfile = isOwnTeacherProfileViewer(user, teacher.id);
  const canViewInternalDossier = !isOwnProfile && !isNewTeacherOnlyViewer(user);
  const isMentorFocusedViewer =
    canViewInternalDossier &&
    hasRole("mentor") &&
    !hasRole(
      "director",
      "teaching_center_mgr",
      "principal",
      "hr_lead",
      "hr_specialist",
      "training_lead",
      "training_specialist",
      "project_manager",
      "project_supervisor",
      "mentor_supervisor"
    );
  const actualArrivalDate =
    [...(teacher.enrollments || [])]
      .reverse()
      .map((item) => dateOnlyValue(item.actualArrivalDate))
      .find(Boolean) || "";
  const keyDateNodes = [
    { label: "签培建档日", value: dateOnlyValue(teacher.createdAt) },
    { label: "实际入培日", value: actualArrivalDate },
    { label: "出池日", value: dateOnlyValue(teacher.poolExitDate) },
    { label: "入职日", value: dateOnlyValue(teacher.onboardDate) },
  ];
  const canSeeRubricDetail =
    !ownProfile &&
    (can("record_mentorship") ||
      can("approve_probation") ||
      can("manage_teachers") ||
      can("manage_mentors") ||
      can("view_analytics"));
  const showSensitive = !ownProfile && can("view_sensitive_gpi");
  const isVisiblePreOfferCheck = (item: { title: string }) =>
    !/补录 AI 面试|补录终试视频/.test(item.title);
  const defaultPreOfferChecks = ownProfile
    ? []
    : buildCandidateEvalBrief(
        { ...teacher, evalExtras: { ...evalExtras, preOfferChecks: [] } },
        { showSensitiveGpi: showSensitive }
      ).actionClosure.preOfferChecks.filter(isVisiblePreOfferCheck);
  const handleTogglePreOfferCheck = async (itemId: string) => {
    if (ownProfile) return;
    const runTask = async () => {
      const latest = evalExtrasRef.current;
      const baseChecks =
        latest.preOfferChecks.length > 0
          ? latest.preOfferChecks
          : buildCandidateEvalBrief(
              { ...teacher, evalExtras: latest },
              { showSensitiveGpi: showSensitive }
            ).actionClosure.preOfferChecks.filter(isVisiblePreOfferCheck);
      const nextChecks = baseChecks.map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item
      );
      const res = await fetch(`/api/teachers/${teacher.id}/eval-extras`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...latest, preOfferChecks: nextChecks }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "更新录用前核实状态失败");
      }
      if (data.extras) {
        const saved = data.extras as TeacherEvalExtras;
        evalExtrasRef.current = saved;
        setEvalExtras(saved);
      }
    };
    const nextPromise = checkToggleQueueRef.current.then(runTask, runTask);
    checkToggleQueueRef.current = nextPromise.catch(() => {});
    return nextPromise;
  };
  const threshold = teacher.cohort?.pointsThreshold ?? config.pointsThreshold ?? 50;
  const risks = getTeacherRiskBadges(teacher, user.roles, showSensitive, threshold);
  const latestMetrics = teacher.teachingMetrics[0];
  const today = businessDate();
  const quality = qualityCheck(teacher.teachingMetrics,teacher.onboardDate,teacher.probationReview,today);
  const submissionWindow = probationSubmissionWindow(teacher.probationReview, today);
  const probStatus = teacher.probationReview?.status || "草稿";
  const isLocked = probStatus === "已锁定";
  const blocked = probationBlock(teacher, today);
  const canMentorEdit = !blocked && can("submit_probation") && teacher.projectActions?.submit !== false && !teacher.churnRecord && !isLocked && probStatus !== "待复核";
  const canMentorSubmit = canMentorEdit && submissionWindow.state === "open";
  const canSupervisorApprove = can("approve_probation") && probStatus === "待主管审批";
  const isManagerActor = hasRole("project_manager", "teaching_center_mgr", "director");
  const canManagerReview = can("approve_probation") && isManagerActor && probStatus === "待复核";
  const canApproveOrReview = !blocked && (canSupervisorApprove || canManagerReview);

  const handleMentorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canMentorSubmit || mentorSubmitting) return;
    setMsg("");
    setErr("");
    setMentorSubmitError("");
    setMentorSubmitting(true);
    try {
      const res = await fetch("/api/probation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: teacher.id,
          step: "mentor_submit",
          reviewVersion: probationReviewVersion(teacher.probationReview),
          ...mentorForm,
          mentorScore: mentorForm.mentorScore === "" ? null : Number(mentorForm.mentorScore),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMentorSubmitError(data.error || "转正评估暂未提交，请核对后重试。");
        return;
      }
      window.dispatchEvent(new Event("work-items-changed"));
      setMsg("导师带教评估已提交，等待项目主管审批");
      load();
    } catch {
      setMentorSubmitError("暂时没能确认提交结果。请先保留填写内容，刷新核对状态后再试。");
    } finally {
      setMentorSubmitting(false);
    }
  };

  const handleSupervisorApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supSubmitting) return;
    setMsg("");
    setSupErr("");
    setSupSubmitting("approve");
    try {
      const stepName = probStatus === "待复核" ? "manager_review" : "supervisor_approve";
      const res = await fetch("/api/probation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: teacher.id,
          step: stepName,
          decisionVersion: teacher.probationDecisionVersion,
          quality,
          ...supForm,
          businessScore: supForm.businessScore==="" ? null : Number(supForm.businessScore),
          dailyScore: supForm.dailyScore==="" ? null : Number(supForm.dailyScore),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSupErr(data.error || "审批失败，请核对后重试");
        return;
      }
      if (data.review?.status === "待复核") {
        setMsg("主管初审意见已保存，等待项目经理或教管中心经理复核确认。");
      } else {
        setMsg(
          supForm.supervisorDecision === "延期"
            ? `观察至 ${data.review.extendUntil}（北京时间），导师可在次日提交下一轮评估`
            : "转正审批结论已生效"
        );
      }
      window.dispatchEvent(new Event("work-items-changed"));
      load();
    } catch {
      setSupErr("网络异常，未能确认审批结果。请保留填写内容并刷新核对后再试。");
    } finally {
      setSupSubmitting(null);
    }
  };

  const handleSupervisorReturn = async () => {
    if (supSubmitting) return;
    const comment = supForm.supervisorComment.trim();
    if (!comment) {
      setSupErr("退回导师重评时请先在审批意见栏填写具体退回说明");
      return;
    }
    setMsg("");
    setSupErr("");
    setSupSubmitting("return");
    try {
      const res = await fetch("/api/probation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: teacher.id,
          step: "supervisor_return",
          decisionVersion: teacher.probationDecisionVersion,
          supervisorComment: comment,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSupErr(data.error || "退回失败，请稍后重试");
        return;
      }
      window.dispatchEvent(new Event("work-items-changed"));
      setMsg("已退回带教导师补充重评");
      load();
    } catch {
      setSupErr("网络异常，未能确认退回结果。请刷新核对状态后再试。");
    } finally {
      setSupSubmitting(null);
    }
  };

  const terminalDossier = ownProfile ? undefined : teacher.terminalDossier;
  const progress = ownProfile ? null : dossierProgress(teacher);
  const canReadDeparture = !ownProfile && (can("process_churn") || can("unlock_locked_records"));
  const brief = dossierBrief(teacher, today, ownProfile, canReadDeparture);
  const recordLinks: Array<RecordLink> = [
    { tab: "profile", anchor: "dossier-trainer", label: "查看本期培训师", visible: canReadTrainer },
    { tab: "preservice", anchor: "terminal-dossier-title", label: "查看本期终试", visible: !!terminalDossier },
    { tab: "preservice", anchor: "dossier-admissions", label: "查看审批记录", visible: !!teacher.admissionApprovals?.length },
    { tab: "mentor", anchor: "dossier-camp", label: "查看岗前营", visible: !!teacher.onboardingSummary },
    { tab: "mentor", anchor: "dossier-mentoring", label: "查看带教记录", visible: teacher.mentorshipLogs.length > 0 },
    { tab: "mentor", anchor: "dossier-months", label: "查看月报", visible: teacher.teachingMetrics.length > 0 },
    { tab: "probation", anchor: "dossier-review", label: "查看转正评估", visible: probationReviewEnabled && !!teacher.probationReview },
    { tab: "profile", anchor: "dossier-departure", label: "查看离职归档", visible: !!teacher.churnRecord && canReadDeparture },
  ];
  // Tab content unmounts while AnimatePresence switches panels. Focus a real
  // record only once its destination is mounted, without adding a history entry.
  const focusRecord = (panel: HTMLDivElement | null) => {
    const target = requestedRecord.current;
    if (!panel || !target || target.tab !== activeTab) return;
    const node = panel.querySelector<HTMLElement>("#" + target.anchor);
    if (!node) return;
    requestedRecord.current = null;
    node.focus({ preventScroll: true });
    const scrollToRecord = () => node.scrollIntoView({ block: "start", behavior: "instant" });
    scrollToRecord();

    // A request above this heading (e.g. the growth plan) can expand the
    // panel after the jump. Recover only while the user's original focus
    // remains here; never keep the page pinned while someone is interacting.
    if (target.tab !== "mentor") return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!node.isConnected || document.activeElement !== node) return stop();
        const { top, bottom } = node.getBoundingClientRect();
        const inset = parseFloat(getComputedStyle(node).scrollMarginTop) || 0;
        if (top < inset - 1 || bottom > window.innerHeight - 12) scrollToRecord();
      });
    });
    const cancelOn = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    const stop = () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      node.removeEventListener("blur", stop);
      for (const event of cancelOn) window.removeEventListener(event, stop, true);
      stopRecordScroll.current = undefined;
    };
    const timer = window.setTimeout(stop, 2500);
    stopRecordScroll.current = stop;
    node.addEventListener("blur", stop);
    for (const event of cancelOn) window.addEventListener(event, stop, { capture: true, passive: true });
    observer.observe(panel);
  };
  const openRecord = (link: RecordLink) => {
    stopRecordScroll.current?.();
    requestedRecord.current = link;
    if (link.tab === activeTab) focusRecord(panelRef.current);
    else setTab(link.tab);
  };

  const currentTerminal = terminalDossier?.status === "current" ? terminalDossier : null;
  const otherExamRecords = ownProfile ? [] : teacher.finalExams.filter(ex => !currentTerminal?.marks.some(mark => mark.id === ex.id));
  const editProfileLabel = teacher.onboardDate ? "编辑新师基础档案" : "编辑候选人基础档案";

  const handleAdminUnlock = async (event: React.FormEvent) => {
    event.preventDefault();
    if (unlockSubmitting) return;
    const reason = unlockReason.trim();
    if (!reason) {
      setUnlockErr("请填写重新开放审批的原因");
      return;
    }
    setUnlockSubmitting(true);
    setUnlockErr("");
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/probation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherId: teacher.id, step: "admin_unlock", reason }),
      });
      if (!res.ok) {
        const data = await res.json();
        setUnlockErr(data.error || "重新开放审批失败");
        return;
      }
      setShowUnlockModal(false);
      setMsg("已重新开放转正审批");
      load();
    } catch {
      setUnlockErr("无法确认审批状态，请刷新页面后重试。");
    } finally {
      setUnlockSubmitting(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileSaving) return;
    const changes = changedProfileFields(initialProfile.current,profileForm);
    if (!Object.keys(changes).length) {
      setShowEditProfile(false);
      return;
    }
    setMsg("");
    setProfileError("");
    setProfileSaving(true);
    try {
      const res = await fetch("/api/teachers/" + teacher.id, {
        method: "PATCH", signal:AbortSignal.timeout(20000),
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({action:"update_profile", profileVersion:teacher.updatedAt, ...changes}),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data.error || "保存失败，请核对资料。");
        return;
      }
      setShowEditProfile(false);
      setMsg(teacher.onboardDate ? "新师基础档案已更新" : "候选人基础档案已更新");
      load();
    } catch {
      setProfileError("未收到保存结果，请核对最新档案后再试。");
    } finally {
      setProfileSaving(false);
    }
  };

  const handleDeleteTeacher = async () => {
    if (deleteTeacherSubmitting) return;
    setDeleteTeacherSubmitting(true);
    setDeleteTeacherErr("");
    try {
      const res = await fetch(`/api/teachers/${teacher.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        setDeleteTeacherErr(data.error || "删除失败");
        return;
      }
      setShowDeleteTeacherModal(false);
      router.push("/teachers");
    } catch {
      setDeleteTeacherErr("无法确认删除结果，请刷新页面后重试。");
    } finally {
      setDeleteTeacherSubmitting(false);
    }
  };

  const handleWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacher.canWithdrawOffer || withdrawalSaving ||
        !withdrawalForm.confirmedByCandidate || !withdrawalReason(withdrawalForm.reason)) return;
    setWithdrawalError("");
    setWithdrawalSaving(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch(`/api/teachers/${teacher.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decline_offer", ...withdrawalForm }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWithdrawalError(data.error || "暂未登记，请先核对当前档案状态。");
        return;
      }
      setTeacher({ ...teacher, stage: OFFER_WITHDRAWN, canWithdrawOffer: false, mentorName: "" });
      setShowWithdrawal(false);
      window.dispatchEvent(new Event("work-items-changed"));
      setMsg(data.account === "unchanged"
        ? "已登记放弃入职，原录用审批保留。关联账号并非专属候选人账号，未自动停用。"
        : "已登记放弃入职，原录用审批保留，未使用的预排已解除。");
      load();
    } catch {
      setWithdrawalError("暂时未能确认结果。请保留说明，刷新核对档案后再操作。");
    } finally {
      setWithdrawalSaving(false);
    }
  };

  const handleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    const res = await fetch(`/api/teachers/${teacher.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action:"onboard", ...onboardForm,
        verifiedBackground:onboardForm.confirmBackground ? {majorCategory:teacher.majorCategory,
          schoolTag:teacher.schoolTag,graduationYear:teacher.graduationYear} : undefined }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setErr(data.error || "办理入职失败");
      return;
    }
    setShowOnboard(false);
    const { teacher: onboarded } = await res.json();
    window.dispatchEvent(new Event("work-items-changed"));
    setMsg(`已办理入职，状态更新为「${displayStageLabel(onboarded.stage)}」`);
    load();
  };

  const handleChurn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (churnSubmitting) return;
    setChurnErr("");
    setChurnSubmitting(true);
    try {
      const res = await fetch(`/api/teachers/${teacher.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "churn",
          ...churnForm,
          rawReason: churnForm.rawReason.trim() || churnForm.leaveReasonSecondary,
        }),
      });
      if (res.ok) {
        setShowChurn(false);
        setMsg("已登记离职并同步归档（对应新师登录账号已停用）");
        load();
      } else {
        const data = await res.json().catch(() => ({}));
        setChurnErr(data.error || "登记离职失败，请核对信息后重试");
      }
    } catch {
      setChurnErr("网络异常，未能确认离职登记结果。请刷新档案核对后再试。");
    } finally {
      setChurnSubmitting(false);
    }
  };

  const handleUploadPdf = async (kind: "gpi" | "interview", file?: File) => {
    if (!file) return;
    setAssessErr("");
    setGpiParseNotice("");
    setUploadingPdf(kind);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("teacherId", teacher.id);
      if (kind === "gpi") {
        const res = await fetch("/api/files/parse-gpi", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) {
          setAssessErr(data.error || "GPI PDF 上传解析失败");
          return;
        }
        const p = data.parsed || {};
        setAssessForm((prev) => ({
          ...prev,
          gpiPdfName: data.stored?.name || file.name,
          gpiPdfKey: data.stored?.key || "",
          gpiRecommendation: p.recommendation || prev.gpiRecommendation,
          gpiRiskLevel: p.riskLevel || prev.gpiRiskLevel,
          gpiBaseScore: p.baseScore != null ? String(p.baseScore) : prev.gpiBaseScore,
          gpiStressScore: p.stressScore != null ? String(p.stressScore) : prev.gpiStressScore,
          gpiWillpowerScore:
            p.willpowerScore != null ? String(p.willpowerScore) : prev.gpiWillpowerScore,
          gpiEmpathyScore: p.empathyScore != null ? String(p.empathyScore) : prev.gpiEmpathyScore,
          gpiLearningScore: p.learningScore != null ? String(p.learningScore) : prev.gpiLearningScore,
        }));
        if (p.riskDetails && Object.keys(p.riskDetails).length > 0) {
          setAssessRiskMap((prev) => ({
            ...prev,
            ...Object.fromEntries(
              Object.entries(p.riskDetails).map(([k, v]) => [k, String(v)])
            ),
          }));
        }
        if (p.competency && Object.keys(p.competency).length > 0) {
          setAssessCompMap((prev) => ({
            ...prev,
            ...Object.fromEntries(
              Object.entries(p.competency).map(([k, v]) => [k, String(v)])
            ),
          }));
        }
        if (p.values && Object.keys(p.values).length > 0) {
          setAssessValuesMap((prev) => ({
            ...prev,
            ...Object.fromEntries(
              Object.entries(p.values).map(([k, v]) => [k, String(v)])
            ),
          }));
        }
        setGpiParseNotice(
          data.matchedCount > 0
            ? `已自动上传并解析填充 ${data.matchedCount} 项北森 GPI 指标，请核对后保存`
            : "PDF 已存储；未自动匹配到标准北森中文维度，可切换下方页签手动核对补录"
        );
      } else {
        fd.append("kind", kind);
        const res = await fetch("/api/files/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) {
          setAssessErr(data.error || "PDF 上传失败");
          return;
        }
        setAssessForm((prev) => ({
          ...prev,
          interviewPdfName: data.name,
          interviewPdfKey: data.key,
        }));
      }
    } finally {
      setUploadingPdf(null);
    }
  };

  const handleSaveAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssessErr("");
    try {
      const res = await fetch(`/api/teachers/${teacher.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_assessment",
          gpiPdfName: assessForm.gpiPdfName,
          gpiPdfKey: assessForm.gpiPdfKey,
          interviewPdfName: assessForm.interviewPdfName,
          interviewPdfKey: assessForm.interviewPdfKey,
          firstInterviewNotes: assessForm.firstInterviewNotes,
          gpiRecommendation: assessForm.gpiRecommendation,
          gpiRiskLevel: assessForm.gpiRiskLevel,
          gpiBaseScore: assessForm.gpiBaseScore !== "" ? Number(assessForm.gpiBaseScore) : null,
          gpiStressScore: assessForm.gpiStressScore !== "" ? Number(assessForm.gpiStressScore) : null,
          gpiWillpowerScore:
            assessForm.gpiWillpowerScore !== "" ? Number(assessForm.gpiWillpowerScore) : null,
          gpiEmpathyScore: assessForm.gpiEmpathyScore !== "" ? Number(assessForm.gpiEmpathyScore) : null,
          gpiLearningScore:
            assessForm.gpiLearningScore !== "" ? Number(assessForm.gpiLearningScore) : null,
          gpiRiskDetails: toNumericPayload(assessRiskMap),
          gpiCompetency: toNumericPayload(assessCompMap),
          gpiValues: toNumericPayload(assessValuesMap),
        }),
      });
      if (res.ok) {
        setShowAssessModal(false);
        setMsg("GPI 测评全维明细与原件信息已更新");
        load();
      } else {
        const data = await res.json().catch(() => ({}));
        setAssessErr(data.error || "保存 GPI 测评信息失败");
      }
    } catch {
      setAssessErr("网络异常，未能保存测评信息，请稍后重试。");
    }
  };

  const handleSaveMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/teachers/${teacher.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "upsert_metrics", ...metricsForm }),
    });
    if (res.ok) {
      setShowMetricsModal(false);
      setMsg(`已保存 ${metricsForm.period} 月度带班与转化数据`);
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      setErr(data.error || "保存月度业务数据失败");
    }
  };

  const handleEditMonthMetrics = (m: FullTeacher["teachingMetrics"][number]) => {
    setMsg("");
    setErr("");
    setMetricsForm(monthForm(m.period,m));
    setShowMetricsModal(true);
  };

  const handleDeleteMetrics = async () => {
    if (!deleteMetricsTarget) return;
    setMsg("");
    setErr("");
    const res = await fetch(`/api/teachers/${teacher.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_metrics", metricsId: deleteMetricsTarget.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(data.error || "删除月度数据失败");
      setDeleteMetricsTarget(null);
      return;
    }
    setMsg(`已删除 ${deleteMetricsTarget.period} 月度带班与转化数据（操作已记录）`);
    setDeleteMetricsTarget(null);
    load();
  };

  const isLogEditable = (l: FullTeacher["mentorshipLogs"][number]) => {
    if (teacher.projectActions?.unlock ?? can("unlock_locked_records")) return true;
    if (teacher.projectActions && !teacher.projectActions.mentor && !(ownProfile && l.logType === "新师自打卡")) return false;
    const author = l.authorId ? l.authorId === user.id : Boolean(user.name && l.authorName === user.name);
    const within24h =
      Boolean(l.createdAt) && Date.now() - new Date(l.createdAt).getTime() <= 24 * 3600 * 1000;
    return author && within24h;
  };

  const handleOpenEditLog = (l: FullTeacher["mentorshipLogs"][number]) => {
    setMsg("");
    setEditLogErr("");
    setEditLogForm({
      courseLevel: l.courseLevel || "体验课",
      score: l.score != null ? String(l.score) : "",
      strengths: l.strengths || "",
      improvements: l.improvements || "",
      prevIssueImproved: l.prevIssueImproved || "",
      assistType: l.assistType || "",
      logDate: l.logDate || new Date().toISOString().slice(0, 10),
    });
    setEditLogTarget(l);
  };

  const handleEditLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLogTarget || editLogSubmitting) return;
    setMsg("");
    setEditLogErr("");
    setEditLogSubmitting(true);
    try {
      const res = await fetch("/api/mentorship", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_log",
          id: editLogTarget.id,
          courseLevel: editLogForm.courseLevel,
          score: editLogForm.score,
          strengths: editLogForm.strengths,
          improvements: editLogForm.improvements,
          prevIssueImproved: editLogForm.prevIssueImproved,
          assistType: editLogForm.assistType,
          logDate: editLogForm.logDate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditLogErr(data.error || "修订带教记录失败");
        return;
      }
      setEditLogTarget(null);
      setMsg(`已修订「${editLogTarget.logType}」带教记录`);
      load();
    } catch {
      setEditLogErr("网络异常，未能保存修订内容，请稍后重试。");
    } finally {
      setEditLogSubmitting(false);
    }
  };

  const handleDeleteLog = async () => {
    if (!deleteLogTarget) return;
    setMsg("");
    setErr("");
    const res = await fetch(`/api/mentorship?id=${encodeURIComponent(deleteLogTarget.id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(data.error || "删除带教记录失败");
      setDeleteLogTarget(null);
      return;
    }
    setMsg(`已删除「${deleteLogTarget.logType}」带教记录（操作已记录）`);
    setDeleteLogTarget(null);
    load();
  };

  const handleOpenUpdateChurn = () => {
    const c = teacher.churnRecord;
    setMsg("");
    setUpdateChurnErr("");
    setUpdateChurnForm({
      leaveDate: c?.leaveDate || businessDate(),
      leaveCategory: c?.leaveCategory || "主动离职",
      leaveReasonPrimary: c?.leaveReasonPrimary || primaryReasonKeys[0],
      leaveReasonSecondary:
        c?.leaveReasonSecondary ||
        (LEAVE_REASON_TAXONOMY[c?.leaveReasonPrimary || primaryReasonKeys[0]] || ["其他"])[0],
      rawReason: c?.rawReason || "",
      notes: c?.notes || "",
    });
    setShowUpdateChurn(true);
  };

  const handleUpdateChurn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (updateChurnSubmitting) return;
    setMsg("");
    setUpdateChurnErr("");
    setUpdateChurnSubmitting(true);
    try {
      const res = await fetch(`/api/teachers/${teacher.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_churn",
          ...updateChurnForm,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUpdateChurnErr(data.error || "修改离职记录失败");
        return;
      }
      setShowUpdateChurn(false);
      setMsg(`已修改离职归档并联动更新阶段为「${displayStageLabel(data.stage)}」（在职时长 ${data.tenureDays} 天）`);
      load();
    } catch {
      setUpdateChurnErr("网络异常，未能确认修改结果，请刷新档案核对后再试。");
    } finally {
      setUpdateChurnSubmitting(false);
    }
  };

  const handleRevertChurn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (revertingChurn) return;
    setRevertingChurn(true);
    setRevertError("");
    try {
      const res = await fetch(`/api/teachers/${teacher.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ action: "revert_churn", ...revertChurnForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setRevertError(data.error || "未确认撤销结果，请刷新档案后核对。");
        return;
      }
      setShowRevertChurn(false);
      const account = data.accountLinked ? "关联的新师账号已启用" : "未关联新师账号";
      const next = data.placement === "waiting" ? "，由导师主管在「待配对新师」中安排" : "";
      setMsg(`已恢复至「${displayStageLabel(data.stage)}」，${account}。${data.mentorResult ? data.mentorResult + next + "。" : ""}`);
      load();
    } catch {
      setRevertError("没有收到撤销结果，请刷新档案确认是否已恢复。");
    } finally {
      setRevertingChurn(false);
    }
  };

  const autoSummaryPreservicePoints =
    currentTerminal?.points ?? teacher.preService?.totalPoints ?? null;
  const autoSummarySubjectTestScore =
    currentTerminal?.subjectTestScore ?? teacher.preService?.subjectTestScore ?? null;
  const autoSummaryFinalDecision =
    currentTerminal?.conclusion?.decision ??
    (teacher.currentEntry && teacher.currentEntry !== "待核验" ? teacher.currentEntry : null);
  const latestMentorLog =
    [...teacher.mentorshipLogs]
      .filter((log) => log.logType !== "新师自打卡")
      .sort((a, b) => String(b.logDate ?? "").localeCompare(String(a.logDate ?? "")))[0] ?? null;

  const teacherDossierReportNode = (
    <TeacherDossierReport
      teacher={teacher}
      extras={evalExtras}
      showSensitive={showSensitive}
      canManageTeachers={can("manage_teachers")}
      canEditExtras={evalExtrasCanEdit}
      embedded
      primaryTrainerLine={
        currentTrainer.data ? (
          <span className="mt-0.5 block wrap-anywhere text-xs text-secondary">
            本期培训师：{!primary ? "待安排"
              : primary.round === (teacher.trainingRound || 1) && primary.cohortId === teacher.cohort?.id
                ? primaryLabel(primary) : "培训期次有变化，请刷新核对"}
          </span>
        ) : undefined
      }
      trainerErrorNode={
        currentTrainer.failed ? (
          <span role="alert" className="surface-danger-soft mt-1 block rounded-lg p-2 text-xs">
            本期培训师暂未查到。<button type="button" className="btn-secondary ml-2" onClick={currentTrainer.reload}>重试</button>
          </span>
        ) : undefined
      }
      onOpenAssessModal={() => {
        setAssessErr("");
        setGpiParseNotice("");
        setShowAssessModal(true);
      }}
      onOpenExtrasDrawer={() => setShowEvalExtrasDrawer(true)}
      onTogglePreOfferCheck={evalExtrasCanEdit ? handleTogglePreOfferCheck : undefined}
    />
  );

  const keyDateSectionNode = (
    <section
      aria-label="关键时间节点"
      className="card-surface min-w-0 space-y-2.5 p-3 sm:p-4"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <h2 className="text-base font-bold text-(--page-text)">
          关键时间节点
        </h2>
        <InfoTip
          label="节点说明"
          content="分别记录签培建档、实际入培、出池与入职四个时间节点；原始档案未记录时显示「待补充」，不推测或补写日期。"
        />
      </div>
      <dl className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {keyDateNodes.map((node) => (
          <div
            key={node.label}
            className="surface-subtle min-w-0 rounded-xl border p-2.5"
          >
            <dt className="text-xs font-semibold text-secondary">
              {node.label}
            </dt>
            <dd
              className={`mt-1 break-words text-sm font-bold tabular-nums ${
                node.value
                  ? "text-(--page-text)"
                  : "text-muted"
              }`}
            >
              {node.value || "待补充"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );

  return (
    <PageWrapper className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <DossierReturn />

        {/* Actions: Edit / Delete / Onboard / Churn */}
        <div aria-label="档案操作" role="group" className="flex min-w-0 flex-wrap items-center gap-2 [&_button]:min-h-11">
          {teacher.stage !== OFFER_WITHDRAWN && (
            <IssueActivationButton key={teacher.id} teacherProfileId={teacher.id} name={teacher.name} />
          )}
          {can("manage_teachers") && (
            <button
              type="button"
              onClick={() => { setProfileError(""); setProfileForm(initialProfile.current); setShowEditProfile(true); }}
              className="btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold"
            >
              <Edit3 className="w-3.5 h-3.5" /> {editProfileLabel}
            </button>
          )}
          {can("manage_teachers") && ["待入营", "职前培训中"].includes(teacher.stage) && (
            <button
              type="button"
              onClick={() => {
                setDeleteTeacherErr("");
                setShowDeleteTeacherModal(true);
              }}
              className="surface-danger-soft px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> 删除档案
            </button>
          )}
          {can("manage_teachers") && teacher.offerReviewReason === "" && (teacher.stage === "待入职" || (teacher.stage === "岗前培训中" && !teacher.onboardDate)) && (
            <button
              onClick={() => {setOnboardForm({...onboardForm,graduateStatus:"",confirmBackground:false});setErr("");setShowOnboard(true);}}
              className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" /> 办理入职
            </button>
          )}
          {teacher.canWithdrawOffer && (
            <button type="button"
              className="btn-secondary px-3.5 py-1.5 rounded-xl text-xs font-semibold"
              onClick={() => {
                setWithdrawalForm({ reason: "", confirmedByCandidate: false });
                setWithdrawalError("");
                setShowWithdrawal(true);
              }}>
              登记放弃入职
            </button>
          )}
          {(can("process_churn") || can("approve_probation")) &&
            ["项目试用期", "独立阶段", "岗前培训中"].includes(teacher.stage) && teacher.onboardDate && (
              <button
                onClick={() => {
                  setChurnErr("");
                  setShowChurn(true);
                }}
                className="surface-danger-soft px-3.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <UserMinus className="w-3.5 h-3.5" /> 登记离职
              </button>
            )}
        </div>
      </div>

      {msg && (
        <div role="status" className="surface-growth-soft p-3 rounded-xl border text-xs font-semibold">
          {msg}
        </div>
      )}
      {err && (
        <div role="alert" className="surface-danger-soft p-3 rounded-xl border text-xs font-semibold">
          {err}
        </div>
      )}
      {!probationReviewEnabled &&
        !ownProfile &&
        ["待主管审批", "待复核", "已退回重评", "延期观察中"].includes(
          teacher.probationReview?.status || ""
        ) && (
          <div role="status" className="surface-warm-soft rounded-xl border p-3 text-xs leading-5">
            已收起转正审批页签，如需办理请在系统设置 → 业务规则开启
          </div>
        )}

      {teacher.stage !== OFFER_WITHDRAWN && (teacher.offerReviewReason || teacher.withdrawalBlock) && (
        <section aria-label="录用核对" className="surface-warm-soft rounded-xl border p-4 text-sm space-y-1">
          <h2 className="font-semibold">{teacher.offerReviewReason ? "录用待核对 · 暂不能办理入职或登记放弃" : "登记放弃前需要核对"}</h2>
          <p>{teacher.offerReviewReason || teacher.withdrawalBlock}</p>
          <p className="text-xs text-secondary">
            {teacher.cohort?.name || "批次待核对"} · 第{teacher.trainingRound || 1}轮 · 原录用状态：
            {teacher.admissionGate === "approved" ? "已标记通过" : "待核对"}。原记录保留，核对前请勿重复建档。
          </p>
        </section>
      )}

      {teacher.stage === OFFER_WITHDRAWN && (
        <section aria-label="放弃入职记录" className="surface-subtle rounded-xl border p-4 text-sm space-y-2">
          <h2 className="font-semibold">本人已放弃入职</h2>
          <p className="text-secondary">原录用审批仍保留。这份档案已退出待入职清单，不作为入职或离职记录。</p>
          {teacher.offerWithdrawal && (
            <div className="text-xs space-y-1">
              <p>登记：{teacher.offerWithdrawal.date} · {teacher.offerWithdrawal.recordedBy}</p>
              <p className="font-semibold">内部登记说明（仅内部可见，新师不可见）</p>
              <p className="whitespace-pre-wrap break-words text-secondary">{teacher.offerWithdrawal.reason}</p>
            </div>
          )}
        </section>
      )}

      <header className="card-surface">
        <div className={styles.identity}>
          <svg aria-hidden="true" viewBox="0 0 310 140" className={styles.orbits} fill="none">
            <path d="M80 0c30 78 120 116 230 121M123 0c25 62 99 88 187 95M160 0c24 46 86 67 150 70M199 0c22 33 60 45 111 48M240 0c18 16 42 25 70 26" stroke="currentColor" />
            <circle cx="155" cy="72" r="4" fill="currentColor" />
            <circle cx="234" cy="62" r="3.5" fill="currentColor" />
            <circle cx="289" cy="68" r="3" fill="currentColor" />
          </svg>
          <div className={styles.portrait} aria-hidden="true">
            <UserRound className="size-6 sm:size-8" strokeWidth={1.7} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="mb-1 hidden text-xs font-semibold tracking-widest text-brand sm:block">新师档案</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="min-w-0 break-words text-2xl font-bold leading-tight tracking-tight text-(--page-text) sm:text-[28px]">{teacher.name}</h1>
              <StatusBadge
                tone={STAGE_TONE[displayStageLabel(teacher.stage, "staff")] || "neutral"}
                label={displayStageLabel(teacher.stage, ownProfile ? "teacher" : "staff")}
              />
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 break-words text-xs text-secondary sm:gap-x-3 sm:text-sm">
              <span className="font-semibold text-(--page-text)">{teacher.project} · {teacher.classRole}</span>
              {latestMetrics?.commuteCampuses
                ? <span>带班校区：{latestMetrics.commuteCampuses}</span>
                : teacher.targetCampus && <span>意向校区：{teacher.targetCampus}</span>}
              {autoSummaryPreservicePoints != null && <span>职前积分：{autoSummaryPreservicePoints}</span>}
              {autoSummarySubjectTestScore != null && <span>功底测：{autoSummarySubjectTestScore} 分</span>}
              <span className="border-l border-(--border-strong) pl-2 sm:pl-3">导师：{teacher.dossierInteraction ? teacher.dossierInteraction.mentor || "待核对" : teacher.mentorName || "待分配"}</span>
              <span className="border-l border-(--border-strong) pl-2 sm:pl-3">{dossierStartLabel(teacher, today)}</span>
            </p>
            {teacher.pendingTransferProject && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-secondary">
                待接收
                <ProjectBadge project={teacher.project} size="xs" /> →
                <ProjectBadge project={teacher.pendingTransferProject} size="xs" />
              </div>
            )}
          </div>
        </div>
        {brief && progress && (
          <section id="dossier-brief" aria-labelledby="dossier-progress" className="px-3 pt-3 sm:px-6 sm:pt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
              <h2 id="dossier-progress" className="text-sm font-bold sm:text-base">阶段进度</h2>
            </div>
            <dl className="grid overflow-hidden rounded-xl border border-(--border-subtle) sm:grid-cols-2">
              <div className="min-w-0 bg-(--brand-soft) px-3 py-2.5 sm:px-4 sm:py-3">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-brand">
                  <Clock3 aria-hidden="true" className="size-4" />目前能确认什么
                </dt>
                <dd className="mt-1 wrap-anywhere text-base font-bold leading-snug sm:text-lg">{brief.fact}</dd>
                <dd className="mt-1 wrap-anywhere text-xs text-secondary tabular-nums">{brief.source}</dd>
              </div>
              <div className="min-w-0 px-3 py-2.5 sm:px-4 sm:py-3">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-secondary">
                  <ArrowRight aria-hidden="true" className="size-4" />下一步
                </dt>
                <dd className="mt-1 wrap-anywhere text-base font-semibold leading-snug sm:text-lg">{brief.next}</dd>
              </div>
            </dl>
            <ol className={styles.steps}>
              {progress.map((step, index) => (
                <li key={step.title} aria-current={step.state === "current" ? "step" : undefined} data-state={step.state}>
                  <span aria-hidden="true" className={styles.dot}>
                    {step.state === "done" ? <Check className="size-4" strokeWidth={2.5} /> : String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold sm:text-sm">{step.title}</p>
                    <p className="mt-0.5 text-xs text-secondary">{step.label}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div role="group" aria-label="定位档案原记录" className="mt-1 flex flex-wrap items-center gap-x-4">
              {recordLinks.filter(link => link.visible).map(link => (
                <button key={link.anchor} type="button" onClick={() => openRecord(link)}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-brand underline-offset-4 hover:underline">
                  {link.label}<ChevronRight aria-hidden="true" className="size-4" />
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-(--border-subtle) px-2 sm:px-6">
          <SegmentedTabs
            ariaLabel="档案分区切换"
            value={activeTab}
            onChange={(key) => { stopRecordScroll.current?.(); requestedRecord.current = null; setTab(key); }}
            options={visibleTabs.map((t) => ({ value: t.key, label: t.label }))}
            className={styles.tabs}
          />
        </div>
      </header>

      {!ownProfile && growthInsightState !== "hidden" && growthInsightState !== "idle" && (
        <section aria-label="成长分析与带教建议" className="card-surface space-y-2.5 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-(--page-text)">
                <Sparkles className="size-4 shrink-0 text-brand" aria-hidden="true" />
                成长分析与带教建议
              </h2>
              <InfoTip
                label="分析说明"
                content="依据当前授权记录自动汇总，供导师与项目负责人安排下一步支持。"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge
                tone="warm"
                label="仅内部可见，新师不可见"
                className="px-2 py-0.5 text-[11px]"
              />
              <StatusBadge
                tone="brand"
                label={growthInsight?.modeLabel || "基于系统记录自动汇总"}
                className="px-2 py-0.5 text-[11px]"
              />
            </div>
          </div>

          {growthInsightState === "loading" && (
            <p role="status" className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
              正在汇总系统记录中的成长分析与带教建议…
            </p>
          )}

          {growthInsightState === "error" && (
            <div
              role="alert"
              className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
            >
              <span>{growthInsightError}</span>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs font-semibold"
                onClick={() => setGrowthInsightNonce((n) => n + 1)}
              >
                重新尝试
              </button>
            </div>
          )}

          {growthInsightState === "ready" && growthInsight && (
            <div className="space-y-3">
              {growthInsight.summary && (
                <div className="surface-subtle rounded-xl border p-3">
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-(--page-text)">
                    {growthInsight.summary}
                  </p>
                </div>
              )}

              {growthInsight.metrics &&
                Object.entries(growthInsight.metrics).some(
                  ([key]) => key in GROWTH_INSIGHT_METRIC_META
                ) && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {Object.entries(growthInsight.metrics)
                      .filter(([key]) => key in GROWTH_INSIGHT_METRIC_META)
                      .map(([key, value]) => {
                        const meta = GROWTH_INSIGHT_METRIC_META[key];
                        const display =
                          value == null
                            ? "—"
                            : typeof value === "number"
                              ? `${value}${meta.unit ?? ""}`
                              : String(value);
                        return (
                          <div key={key} className="surface-subtle rounded-xl border p-2.5">
                            <div className="text-[11px] font-semibold leading-snug text-secondary">
                              {meta.label}
                            </div>
                            <div className="mt-1 text-base font-extrabold tabular-nums text-(--page-text)">
                              {display}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {growthInsight.highlights && growthInsight.highlights.length > 0 && (
                  <div className="surface-brand-soft min-w-0 rounded-xl border p-3">
                    <h3 className="text-sm font-bold">发现亮点</h3>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-secondary">
                      {growthInsight.highlights.map((item, idx) => (
                        <li key={idx} className="flex min-w-0 gap-1.5">
                          <span aria-hidden="true" className="text-brand">
                            •
                          </span>
                          <span className="min-w-0 break-words">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {growthInsight.suggestions && growthInsight.suggestions.length > 0 && (
                  <div className="surface-warm-soft min-w-0 rounded-xl border p-3">
                    <h3 className="text-sm font-bold">可执行建议</h3>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-secondary">
                      {growthInsight.suggestions.map((item, idx) => (
                        <li key={idx} className="flex min-w-0 gap-1.5">
                          <span aria-hidden="true" className="text-(--warm-text)">
                            •
                          </span>
                          <span className="min-w-0 break-words">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {growthInsight.scopeNote && (
                <p className="text-[11px] leading-relaxed text-muted">
                  {growthInsight.scopeNote}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {activeTab !== "profile" && (risks.length > 0 || teacher.preService?.first4WeeksFocus) && (
        <SmoothDisclosure className="border-b border-(--border-subtle) px-1" summaryClassName="min-h-11"
          summary={<>成长关注与带教重点{risks.length ? " · " + risks.length + " 条提示" : ""}</>}>
          <div className="space-y-3 pb-3">
            {risks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {risks.map((r, i) => (
                  <StatusBadge key={i}
                    tone={r.severity === "positive" ? "success" : r.severity === "high" ? "danger" : "warm"}
                    label={displayRiskBadgeLabel(r.label)}
                    icon={r.severity === "positive" ? <Sparkles className="size-3" /> : <AlertTriangle className="size-3" />}
                  />
                ))}
              </div>
            )}
            {teacher.preService?.first4WeeksFocus && (
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-secondary">
                <strong className="text-(--page-text)">前 4 周带教重点：</strong>{teacher.preService.first4WeeksFocus}
              </p>
            )}
          </div>
        </SmoothDisclosure>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          ref={(node) => { panelRef.current = node; focusRecord(node); }}
          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: reduceMotion ? 1 : 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.18 }}
        >
          {activeTab === "profile" && (
            <div className="space-y-6">
              {ownProfile ? (
                <>
                  <TeacherGrowthBoard teacher={teacher} audience="teacher" />
                  <section className="report-sheet" aria-label="个人基础信息">
                    <div className="report-section">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-base font-extrabold tracking-tight text-(--page-text)">个人基础档案</h2>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {teacher.cohort?.name && (
                            <CohortBadge kind="preservice" name={teacher.cohort.name} mode={teacher.cohort.mode}
                              status={teacher.cohort.status} showPrefix size="sm" />
                          )}
                          {teacher.onboardDate && <CohortBadge kind="month" name={teacher.onboardDate.slice(0, 7)} size="sm" />}
                          {teacher.isExcellent && <StatusBadge tone="success" label="优秀新师" />}
                        </div>
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
                        <table className="report-kv">
                          <tbody>
                            <tr className="grid grid-cols-1 sm:table-row">
                              <td className="report-k">档案编号</td>
                              <td>{teacher.candidateCode}</td>
                              <td className="report-k">教资</td>
                              <td>{teacher.certStatus}</td>
                            </tr>
                            <tr className="grid grid-cols-1 sm:table-row">
                              <td className="report-k">学历与专业</td>
                              <td colSpan={3}>
                                {teacher.university}（{teacher.schoolTag}）· {teacher.education} · {teacher.major}
                                {teacher.graduationYear && teacher.graduationYear > 1900 ? ` · ${teacher.graduationYear}届` : ""}
                              </td>
                            </tr>
                            <tr className="grid grid-cols-1 sm:table-row">
                              <td className="report-k">合同培训</td>
                              <td id="dossier-trainer" tabIndex={-1}>
                                {teacher.contractType}
                                {currentTrainer.data && (
                                  <span className="mt-0.5 block wrap-anywhere text-xs text-secondary">
                                    本期培训师：{!primary ? "待安排"
                                      : primary.round === (teacher.trainingRound || 1) && primary.cohortId === teacher.cohort?.id
                                        ? primaryLabel(primary) : "培训期次有变化，请刷新核对"}
                                  </span>
                                )}
                              </td>
                              <td className="report-k">校区分组</td>
                              <td>{teacher.targetCampus || "不限"} · {teacher.drawGroup || "默认组"}</td>
                            </tr>
                            <tr className="grid grid-cols-1 sm:table-row">
                              <td className="report-k">户籍居住</td>
                              <td>{teacher.hometown} / {teacher.residenceArea || "-"}</td>
                              <td className="report-k">联系</td>
                              <td className="tabular-nums">{teacher.phone || "-"} / {teacher.email || "-"}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </section>
                  {keyDateSectionNode}
                </>
              ) : (
                <>
                  {isMentorFocusedViewer ? (
                    <>
                      <BentoCard padding="md" className="min-w-0 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <h2 className="text-sm font-bold text-(--page-text)">
                              带教视角速览
                            </h2>
                            <InfoTip
                              label="视图说明"
                              content="先看带教重点与最近一次磨课反馈，再按需展开完整资料。"
                            />
                          </div>
                          <StatusBadge tone="brand" label="带教优先视图" />
                        </div>
                        <div className="surface-subtle min-w-0 space-y-1 rounded-xl border p-2.5">
                          <p className="text-xs font-semibold text-secondary">
                            前 4 周带教重点
                          </p>
                          <p className="break-words text-sm leading-relaxed text-(--page-text)">
                            {teacher.preService?.first4WeeksFocus ||
                              "暂无特别重点，按常规带教节奏推进"}
                          </p>
                        </div>
                        <div className="surface-subtle min-w-0 space-y-1 rounded-xl border p-2.5">
                          <p className="text-xs font-semibold text-secondary">
                            最近一次磨课 / 带教记录
                          </p>
                          {latestMentorLog ? (
                            <>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-secondary">
                                <span className="font-bold tabular-nums text-(--page-text)">
                                  {latestMentorLog.logDate || "日期待补"}
                                </span>
                                {latestMentorLog.courseLevel && (
                                  <span className="surface-brand-soft inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold">
                                    {latestMentorLog.courseLevel}
                                  </span>
                                )}
                                {latestMentorLog.logType && (
                                  <span className="text-muted">{latestMentorLog.logType}</span>
                                )}
                              </div>
                              {latestMentorLog.strengths && (
                                <p className="break-words text-xs leading-relaxed text-secondary">
                                  <strong className="text-(--page-text)">亮点：</strong>
                                  {latestMentorLog.strengths}
                                </p>
                              )}
                              {latestMentorLog.improvements && (
                                <p className="break-words text-xs leading-relaxed text-secondary">
                                  <strong className="text-(--page-text)">待改进：</strong>
                                  {latestMentorLog.improvements}
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="text-xs text-muted">
                              暂无带教记录，完成首次磨课后来这里查看。
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setTab("mentor")}
                            className="btn-primary-glow px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                          >
                            去录入磨课 / 查看带教记录
                          </button>
                        </div>
                      </BentoCard>

                      {canViewInternalDossier && (
                        <CapabilityInspectionPanel
                          capabilityProfile={teacher.capabilityProfile}
                          qualityInspectionRecords={teacher.qualityInspectionRecords}
                          mentorshipLogs={teacher.mentorshipLogs}
                        />
                      )}

                      {keyDateSectionNode}

                      <SmoothDisclosure
                        summary="完整招聘与背景资料"
                        className="min-w-0"
                      >
                        {teacherDossierReportNode}
                      </SmoothDisclosure>
                    </>
                  ) : (
                    <>
                      {canViewInternalDossier && (
                        <DossierAutoSummaryStrip
                          preservicePoints={autoSummaryPreservicePoints}
                          subjectTestScore={autoSummarySubjectTestScore}
                          finalDecision={autoSummaryFinalDecision}
                          first4WeeksFocus={teacher.preService?.first4WeeksFocus ?? null}
                          onboardingSummary={teacher.onboardingSummary ?? null}
                          mentorshipLogs={teacher.mentorshipLogs}
                          capabilityProfile={teacher.capabilityProfile}
                          qualityInspectionRecords={teacher.qualityInspectionRecords}
                        />
                      )}

                      {canViewInternalDossier && (
                        <CapabilityInspectionPanel
                          capabilityProfile={teacher.capabilityProfile}
                          qualityInspectionRecords={teacher.qualityInspectionRecords}
                          mentorshipLogs={teacher.mentorshipLogs}
                        />
                      )}

                      {keyDateSectionNode}

                      {teacherDossierReportNode}
                    </>
                  )}
                </>
              )}

              {/* 离职归档编辑卡（人力主管 / 解锁权限角色可见） */}
              {teacher.churnRecord &&
                canReadDeparture && (() => {
                  const c = teacher.churnRecord!;
                  return (
                    <div className="card-surface p-6 space-y-4 border-(--danger-border)">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 id="dossier-departure" tabIndex={-1} className="scroll-mt-24 font-bold text-(--page-text) flex items-center gap-2 text-sm">
                          <UserMinus className="w-4 h-4 text-(--danger-text)" /> 离职归档记录（可修改 / 可撤销）
                        </h2>
                        <span className="text-xs px-2.5 py-0.5 rounded-full surface-danger-soft border font-bold">
                          {displayStageLabel(teacher.stage, "staff")}
                          {c.churnWindow ? ` · ${c.churnWindow}` : ""}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 rounded-xl surface-subtle border">
                          <div className="text-muted">离职日期</div>
                          <div className="font-bold text-(--page-text) mt-0.5">{c.leaveDate}</div>
                        </div>
                        <div className="p-3 rounded-xl surface-subtle border">
                          <div className="text-muted">离职类别</div>
                          <div className="font-bold text-(--page-text) mt-0.5">{c.leaveCategory}</div>
                        </div>
                        <div className="p-3 rounded-xl surface-subtle border">
                          <div className="text-muted">在职时长</div>
                          <div className="font-bold text-(--page-text) mt-0.5">
                            {c.tenureDays != null ? `${c.tenureDays} 天` : "-"}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl surface-subtle border">
                          <div className="text-muted">入职日期</div>
                          <div className="font-bold text-(--page-text) mt-0.5">
                            {c.onboardDate || teacher.onboardDate || "-"}
                          </div>
                        </div>
                      </div>
                      <div className="space-y-1.5 text-xs">
                        <div className="text-secondary">
                          <span className="text-muted font-semibold">标准归因：</span>
                          {c.leaveReasonPrimary}
                          {c.leaveReasonSecondary ? ` / ${c.leaveReasonSecondary}` : ""}
                        </div>
                        {c.rawReason && (
                          <div className="text-secondary">
                            <span className="text-muted font-semibold">具体原因：</span>
                            {c.rawReason}
                          </div>
                        )}
                        {c.notes && (
                          <div className="text-secondary">
                            <span className="text-muted font-semibold">访谈备注：</span>
                            {c.notes}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleOpenUpdateChurn}
                          className="px-3.5 py-1.5 rounded-xl border border-(--border-subtle) bg-(--surface-card) hover:border-(--brand-color) text-secondary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" /> 修改离职原因/日期
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMsg("");
                            setErr("");
                            const approved = teacher.probationReview?.status === "已锁定" &&
                              teacher.probationReview.supervisorDecision === "同意转正";
                            setRevertError("");
                            setRevertChurnForm({
                              profileVersion: teacher.updatedAt, churnId: c.id,
                              restoreStage: approved ? "独立阶段" : "项目试用期", reason: "",
                            });
                            setShowRevertChurn(true);
                          }}
                          className="px-3.5 py-1.5 rounded-xl btn-primary-glow text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> 撤销离职并恢复账号
                        </button>
                      </div>
                    </div>
                  );
                })()}
            </div>
          )}

          {activeTab === "preservice" && (
            <div className="space-y-4">
              {terminalDossier && (
                <section aria-labelledby="terminal-dossier-title" className="card-surface px-4 pt-4 sm:px-6 sm:pt-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
                    <h2 id="terminal-dossier-title" tabIndex={-1} className="scroll-mt-24 text-base font-bold">本期终试小结</h2>
                    <StatusBadge tone="warm" label="仅内部可见，新师不可见" className="px-2 py-0.5 text-[11px]" />
                  </div>
                  {currentTerminal ? (
                    <>
                      <div className={styles.overview}>
                        <div className={styles.outcome} data-passed={currentTerminal.conclusion?.decision === "通过"}>
                          <span className={styles.seal} aria-hidden="true">
                            {currentTerminal.conclusion?.decision === "通过" ? <Check className="size-6" strokeWidth={2.5} /> : <FileText className="size-5" />}
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-secondary">正式终试结论</p>
                            <p className="my-0.5 text-2xl font-bold leading-tight sm:text-3xl">
                              {currentTerminal.conclusion?.decision ?? (currentTerminal.conclusionUnverified ? "待核对" : "未记录")}
                            </p>
                            <p className="text-xs text-secondary">
                              {progress?.[1].state === "current" ? "录用仍待审批" : "终试结论与录用结果分开记录"}
                            </p>
                          </div>
                        </div>
                        <dl className="contents">
                          {([["本期记分（可能含预填）", currentTerminal.points], ["功底测", currentTerminal.subjectTestScore]] as const).map(([name, score]) => (
                            <div className={styles.metric} key={name}>
                              <dt className="text-xs font-semibold text-secondary">{name}</dt>
                              <dd className="my-0.5 font-bold tabular-nums">
                                {score == null ? <span className="text-lg text-secondary">待核对</span> : <span className="text-2xl sm:text-3xl">{score}</span>}
                              </dd>
                              <dd className="hidden text-xs text-secondary sm:block">{score == null ? "暂无结果" : "本期已记录"}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                      <p className="break-words py-3 text-xs leading-relaxed text-secondary">
                        {currentTerminal.cohortName} · 第 {currentTerminal.round} 轮
                        {currentTerminal.conclusion?.date && " · " + currentTerminal.conclusion.date}
                        <span className="block sm:ml-3 sm:inline sm:border-l sm:border-(--border-strong) sm:pl-3">来源：本期职前和终试记录</span>
                        {teacher.currentEntry && <span className="block">按当前规则核对终试资格：{teacher.currentEntry}。上方结论以当时审批为准。</span>}
                        {currentTerminal.points != null && <span className="block">职前积分可能含模板预置值，不代表每项都已实评。</span>}
                      </p>
                      {currentTerminal.marks.length === 0 ? (
                        <p className="border-t border-(--border-subtle) py-3 text-sm text-secondary">本期本轮暂无可核对的完整评委评分。</p>
                      ) : (
                        <SmoothDisclosure className="border-t border-(--border-subtle)" summaryClassName="min-h-11 justify-between"
                          summary={<>评委评分与原话 <span className="ml-1 text-xs font-medium text-secondary">{currentTerminal.marks.length} 条</span></>}>
                          <p className="mb-1 text-sm text-secondary">这是评委个人意见，不代表最终录用结果。</p>
                          <div className="max-w-3xl divide-y divide-(--border-subtle)">
                            {currentTerminal.marks.map(mark => (
                              <article key={mark.id} className="space-y-1 break-words py-3">
                                <p className="text-sm font-semibold text-(--page-text)">{mark.judgeName} · {mark.date}</p>
                                <p className="text-sm text-secondary">
                                  内容 {mark.teachingContent} · 形式 {mark.teachingForm} · 状态 {mark.teachingState}
                                  {mark.grade && " · 等级 " + mark.grade}{mark.result && <> · <span className="inline-block">建议 {mark.result}</span></>}
                                </p>
                                {mark.strengths && <p className="whitespace-pre-wrap text-sm leading-relaxed text-(--page-text)"><strong>优点：</strong>{mark.strengths}</p>}
                                {mark.improvements && <p className="whitespace-pre-wrap text-sm leading-relaxed text-(--page-text)"><strong>待改进：</strong>{mark.improvements}</p>}
                              </article>
                            ))}
                          </div>
                        </SmoothDisclosure>
                      )}
                    </>
                  ) : (
                    <p className="pb-4 text-sm text-secondary">本期报名或项目归属待核对，旧记录不作为本期结论。</p>
                  )}
                  {currentTerminal && otherExamRecords.length > 0 && <ExamHistory records={otherExamRecords} compact />}
                </section>
              )}
              {terminalDossier && teacher.dossierInteraction && (
                <DossierInteractionCard data={teacher.dossierInteraction} stage={teacher.stage} />
              )}
              {teacher.preService && (
                <SmoothDisclosure className="card-surface px-4 sm:px-6" summaryClassName="min-h-11 justify-between"
                  defaultOpen={false} summary="旧版三日积分记录（仅供核对）">
                  <p className="py-2 text-xs text-secondary">这里可能包含预填分或早期记录，不代表本轮观察结果，也不用于判断终试资格。</p>
                  <dl className="grid grid-cols-1 gap-3 border-t border-(--border-subtle) py-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    <div><dt className="font-semibold text-(--page-text)">原记录总积分</dt><dd className="text-secondary">{teacher.preService.totalPoints}</dd></div>
                    <div><dt className="font-semibold text-(--page-text)">第 1 日</dt><dd className="text-secondary">出勤 {teacher.preService.day1Attendance} · 任务 {teacher.preService.day1Task} · 视频 {teacher.preService.day1Video}</dd></div>
                    <div><dt className="font-semibold text-(--page-text)">第 2 日</dt><dd className="text-secondary">出勤 {teacher.preService.day2Attendance} · 任务 {teacher.preService.day2Task} · 演练 {teacher.preService.day2Practice} · 视频 {teacher.preService.day2Video}</dd></div>
                    <div><dt className="font-semibold text-(--page-text)">第 3 日考勤</dt><dd className="text-secondary">{teacher.preService.day3Attendance} / 5</dd></div>
                    <div><dt className="font-semibold text-(--page-text)">功底测</dt><dd className="text-secondary">{teacher.preService.subjectTestScore ?? "未记录"}</dd></div>
                  </dl>
                </SmoothDisclosure>
              )}

              {ownProfile ? (
                <p className="card-surface p-4 text-sm text-secondary">
                  终试后写给你的建议，可以在 <Link href="/my-growth" className="font-semibold text-(--brand-text) underline">我的成长</Link> 查看。
                </p>
              ) : !currentTerminal && (otherExamRecords.length ? (
                <ExamHistory records={otherExamRecords} />
              ) : (
                <p className="card-surface p-4 text-sm text-secondary">暂无终试记录</p>
              ))}

              {!ownProfile && (teacher.admissionApprovals?.length ?? 0) > 0 && (
                <div className="card-surface p-6 space-y-3">
                  <h2 id="dossier-admissions" tabIndex={-1} className="scroll-mt-24 font-bold text-(--page-text) text-sm">录用审批记录</h2>
                  <div className="space-y-2 text-xs">
                    {teacher.admissionApprovals!.map((ap) => {
                      const gateMap: Record<string, string> = {
                        trainer: "培训师初判",
                        director: "总监把关",
                        hr: "人力核验",
                        principal: "校长终审",
                      };
                      return (
                        <div
                          key={ap.id}
                          className="p-3 rounded-xl surface-subtle border border-(--border-subtle) flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <span className="px-2 py-0.5 rounded surface-brand-soft border font-bold mr-2">
                              第{ap.round}轮 · {gateMap[ap.gate] || ap.gate}
                            </span>
                            <strong className="text-(--page-text)">{ap.actorName}</strong>
                            <span className="text-secondary ml-1">({displayRoleLabel(ap.actorRole)})</span>
                            {ap.comment && <span className="text-secondary ml-2">— {ap.comment}</span>}
                          </div>
                          <span className="px-2 py-0.5 rounded-full font-bold bg-(--surface-card) border border-(--border-subtle)">
                            {ap.decision}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "mentor" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {!ownProfile && teacher.dossierInteraction && (
                <div className="lg:col-span-3">
                  <DossierInteractionCard data={teacher.dossierInteraction} stage={teacher.stage} />
                </div>
              )}
              {teacher.onboardingSummary && (
                <div
                  id="dossier-camp"
                  tabIndex={-1}
                  className="scroll-mt-24 card-surface p-4 space-y-2.5 border-(--warm-border) lg:col-span-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-(--page-text) flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-(--warm-color)" />
                      岗前训练营表现参考 · {teacher.onboardingSummary.campName}
                      <span className="text-muted font-semibold">
                        （{teacher.onboardingSummary.teamName}）
                      </span>
                    </span>
                    <span className="text-[11px] text-muted">
                      核定「项目日常分」时可参考营期表现
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-(--surface-card) border border-(--border-subtle) text-center">
                      <div className="text-muted">PASS 卡</div>
                      <div
                        className={`font-extrabold mt-0.5 ${
                          teacher.onboardingSummary.hasPassCard
                            ? "text-(--growth-text)"
                            : "text-(--danger-text)"
                        }`}
                      >
                        {teacher.onboardingSummary.hasPassCard ? "已持有 ✓" : "未兑换"}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-(--surface-card) border border-(--border-subtle) text-center">
                      <div className="text-muted">累计积分</div>
                      <div className="font-extrabold text-(--brand-text) mt-0.5">
                        {teacher.onboardingSummary.totalEarned} 分
                        <span className="text-[10px] text-muted font-semibold ml-1">
                          (余 {teacher.onboardingSummary.availablePoints})
                        </span>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-(--surface-card) border border-(--border-subtle) text-center">
                      <div className="text-muted">已确认听课</div>
                      <div className="font-extrabold text-(--page-text) mt-0.5">
                        {teacher.onboardingSummary.confirmedObservations} 次
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-(--surface-card) border border-(--border-subtle) text-center">
                      <div className="text-muted">结营赛课均分</div>
                      <div className="font-extrabold text-(--page-text) mt-0.5">
                        {teacher.onboardingSummary.contestAvgScore ?? "待评"}
                      </div>
                    </div>
                  </div>
                  {teacher.onboardingSummary.contestAwards.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {teacher.onboardingSummary.contestAwards.map((a) => (
                        <span
                          key={a}
                          className="px-2 py-0.5 rounded-full surface-warm-soft border text-[11px] font-bold"
                        >
                          🏅 {a}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <GrowthPlan key={teacher.id} teacherId={teacher.id} name={teacher.name} stage={teacher.stage}
                refreshKey={teacher.mentorshipLogs.length} className="lg:col-span-3"/>
              <div className="card-surface p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="dossier-months" tabIndex={-1} className="scroll-mt-24 font-bold text-(--page-text) whitespace-nowrap">带班与转化数据</h2>
                  {can("manage_metrics") && (
                    <button
                      type="button"
                      onClick={() => {
                        const period=businessDate().slice(0,7);
                        setMetricsForm(monthForm(period,teacher.teachingMetrics.find(m=>m.period===period)));
                        setErr(""); setShowMetricsModal(true);
                      }}
                      className="text-xs px-2.5 py-1 rounded-lg border border-(--border-subtle) hover:border-(--brand-color) text-secondary font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" /> 录入/更新月度数据
                    </button>
                  )}
                </div>
                {!!teacher.pendingMonthReports?.length && <details className="rounded-xl border surface-subtle p-3 text-xs">
                  <summary className="cursor-pointer font-semibold">有 {teacher.pendingMonthReports.length} 条月份异常的记录，未计入实绩</summary>
                  <p className="mt-2 text-secondary">请核对原始记录，按实际月份录入。旧记录不会自动迁移或删除。</p>
                  {teacher.pendingMonthReports.map(m=><div key={m.id} className="mt-2 flex flex-wrap items-center gap-2 break-all">
                    <strong>{m.period || "月份缺失"}</strong>
                    {measures.map(d=><span key={d.id}>{d.title} {displayRate(m,d)}</span>)}
                    <button type="button" className="btn-secondary" onClick={()=>setDeleteMetricsTarget(m)}>核对后删除</button>
                  </div>)}
                </details>}
                {latestMetrics ? (
                  <div className="space-y-3 text-sm">
                    <p className="text-xs font-semibold text-secondary">{latestMetrics.period}{latestMetrics.period===today.slice(0,7) ? " · 截至 "+today+"，当月待结算" : " · 最近已报月份"}</p>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2.5 rounded-xl surface-brand-soft border">
                        <div className="text-xs text-brand">S1</div>
                        <div className="font-extrabold text-(--page-text)">{latestMetrics.s1Students ?? "—"} 人</div>
                      </div>
                      <div className="p-2.5 rounded-xl surface-brand-soft border">
                        <div className="text-xs text-brand">S2</div>
                        <div className="font-extrabold">{latestMetrics.s2Students ?? "—"} 人</div>
                      </div>
                      <div className="p-2.5 rounded-xl surface-brand-soft border">
                        <div className="text-xs text-brand">L1</div>
                        <div className="font-extrabold">{latestMetrics.l1Students ?? "—"} 人</div>
                      </div>
                    </div>
                    <div className="flex justify-between py-1 border-b border-(--border-subtle)">
                      <span className="text-secondary">体验课转化率</span>
                      <strong className="text-(--brand-text)">{displayRate(latestMetrics,measures[0])}</strong>
                    </div>
                    <div className="flex justify-between py-1 border-b border-(--border-subtle)">
                      <span className="text-secondary">续班率</span>
                      <strong className="text-(--growth-text)">{displayRate(latestMetrics,measures[1])}</strong>
                    </div>
                    <div className="flex justify-between py-1 border-b border-(--border-subtle)">
                      <span className="text-secondary">退班率</span>
                      <strong>{displayRate(latestMetrics,measures[2])}</strong>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-secondary">最新月报客诉（教学 / 服务）</span>
                      <strong
                        className={
                          complaintStatus(latestMetrics).positive ? "text-(--danger-text)" : !complaintStatus(latestMetrics).complete ? "text-(--warm-text)" : "text-(--growth-text)"
                        }
                      >
                        {latestMetrics.teachingComplaints ?? "—"} 次教学 / {latestMetrics.serviceComplaints ?? "—"} 次服务
                      </strong>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                      <div className="surface-subtle rounded-lg border p-2">
                        <span className="text-muted">课头数</span>
                        <strong className="ml-1.5">{latestMetrics.classCount ?? "—"}</strong>
                      </div>
                      <div className="surface-subtle rounded-lg border p-2">
                        <span className="text-muted">跨校区数</span>
                        <strong className="ml-1.5">{latestMetrics.campusCount ?? "—"}</strong>
                      </div>
                      <div className="surface-subtle rounded-lg border p-2">
                        <span className="text-muted">长续班率(%)</span>
                        <strong className="ml-1.5">
                          {latestMetrics.longRenewalRate == null ? "—" : `${latestMetrics.longRenewalRate}%`}
                        </strong>
                      </div>
                      <div className="surface-subtle rounded-lg border p-2">
                        <span className="text-muted">短续长率(%)</span>
                        <strong className="ml-1.5">
                          {latestMetrics.shortToLongRate == null ? "—" : `${latestMetrics.shortToLongRate}%`}
                        </strong>
                      </div>
                      <div className="surface-subtle rounded-lg border p-2 col-span-2">
                        <span className="text-muted">涉及校区</span>
                        <strong className="ml-1.5 break-words">
                          {latestMetrics.commuteCampuses || "—"}
                        </strong>
                      </div>
                    </div>
                    {latestMetrics.complaintSummary && (
                      <div className="p-2.5 rounded-lg surface-warm-soft border text-xs">
                        客诉/家长反馈摘要：{latestMetrics.complaintSummary}
                      </div>
                    )}
                    {teacher.teachingMetrics.length >= 2 && (
                      <div className="pt-3 border-t border-(--border-subtle)">
                        <div className="text-xs font-bold text-secondary mb-2">
                          月度转化 / 续班走势（{teacher.teachingMetrics.length} 个周期）
                        </div>
                        <div className="h-44 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart
                              data={[...teacher.teachingMetrics].reverse()}
                              margin={{ top: 5, right: 8, left: -18, bottom: 0 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                              <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                              <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                              <Tooltip />
                              <Line
                                type="monotone"
                                dataKey="trialConversionRate"
                                name="体验转化%"
                                stroke="var(--chart-primary)"
                                strokeWidth={2}
                                dot={{ r: 3 }}
                              />
                              <Line
                                type="monotone"
                                dataKey="renewalRate"
                                name="续班率%"
                                stroke="var(--chart-primary-light)"
                                strokeWidth={2}
                                dot={{ r: 3 }}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}
                    <div className="pt-3 border-t border-(--border-subtle) space-y-1.5">
                      <div className="text-xs font-bold text-secondary">
                        历史月度数据（{teacher.teachingMetrics.length} 个周期）
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] text-left text-xs">
                          <thead className="text-muted">
                            <tr>
                              <th className="px-2 py-2 font-semibold">月份</th>
                              <th className="px-2 py-2 font-semibold">课头数</th>
                              <th className="px-2 py-2 font-semibold">跨校区数</th>
                              <th className="px-2 py-2 font-semibold">涉及校区</th>
                              <th className="px-2 py-2 font-semibold">体验转化</th>
                              <th className="px-2 py-2 font-semibold">续班率</th>
                              <th className="px-2 py-2 font-semibold">长续班率(%)</th>
                              <th className="px-2 py-2 font-semibold">短续长率(%)</th>
                              <th className="px-2 py-2 font-semibold">客诉</th>
                              {can("manage_metrics") && <th className="px-2 py-2 font-semibold">操作</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {teacher.teachingMetrics.map((m) => (
                              <tr key={m.id} className="border-t border-(--border-subtle)">
                                <td className="px-2 py-2 font-bold text-(--page-text) whitespace-nowrap">{m.period}</td>
                                <td className="px-2 py-2 tabular-nums">{m.classCount ?? "—"}</td>
                                <td className="px-2 py-2 tabular-nums">{m.campusCount ?? "—"}</td>
                                <td className="max-w-[180px] px-2 py-2 break-words">{m.commuteCampuses || "—"}</td>
                                <td className="px-2 py-2">
                                  <strong className="text-(--brand-text)">{displayRate(m,measures[0])}</strong>
                                </td>
                                <td className="px-2 py-2">
                                  <strong className="text-(--growth-text)">{displayRate(m,measures[1])}</strong>
                                </td>
                                <td className="px-2 py-2 tabular-nums">{m.longRenewalRate == null ? "—" : `${m.longRenewalRate}%`}</td>
                                <td className="px-2 py-2 tabular-nums">{m.shortToLongRate == null ? "—" : `${m.shortToLongRate}%`}</td>
                                <td className="px-2 py-2">
                                  <strong
                                    className={
                                      complaintStatus(m).positive ? "text-(--danger-text)" : !complaintStatus(m).complete ? "text-(--warm-text)" : "text-(--growth-text)"
                                    }
                                  >
                                    {m.teachingComplaints ?? "—"} 教学 / {m.serviceComplaints ?? "—"} 服务
                                  </strong>
                                </td>
                                {can("manage_metrics") && (
                                  <td className="px-2 py-2">
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleEditMonthMetrics(m)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-(--border-subtle) bg-(--surface-card) hover:border-(--brand-color) text-secondary text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                      >
                                        <Pencil className="w-3 h-3" /> 编辑此月
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setMsg("");
                                          setErr("");
                                          setDeleteMetricsTarget(m);
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border surface-danger-soft text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                      >
                                        <Trash2 className="w-3 h-3" /> 删除
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-8 text-center text-sm text-muted">暂无带班转化数据</div>
                )}
              </div>

              <div className="lg:col-span-2 card-surface p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="dossier-mentoring" tabIndex={-1} className="scroll-mt-24 font-bold text-(--page-text) flex items-center gap-2">
                    <HeartHandshake className="w-4 h-4 text-(--warm-color)" /> 带教与打卡记录
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone="success" label="反馈新师可见" className="px-2 py-0.5 text-[11px]" />
                    <StatusBadge tone="warm" label="协同提醒仅内部" className="px-2 py-0.5 text-[11px]" />
                    <InfoTip
                      label="可见范围"
                      content="反馈正文新师可在成长页看到；内部协同提醒仅管理团队可见。"
                    />
                  </div>
                </div>
                {teacher.mentorshipLogs.length === 0 ? (
                  <div className="py-8 text-center text-sm text-muted">暂无记录</div>
                ) : (
                  teacher.mentorshipLogs.map((l) => (
                    <div
                      key={l.id}
                      className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                        l.isAlert && l.alertStatus === "待处理"
                          ? "border surface-danger-soft"
                          : "border-(--border-subtle)"
                      }`}
                    >
                      <div className="flex flex-wrap justify-between gap-2 text-muted">
                        <div className="flex items-center gap-2">
                          <strong className="text-(--page-text)">
                            {l.logType} · {l.courseLevel}
                          </strong>
                          {l.prevIssueImproved && (
                            <span className="px-2 py-0.5 rounded-full surface-subtle border text-secondary text-[11px]">
                              上次问题：{l.prevIssueImproved}
                            </span>
                          )}
                          {l.assistType && (
                            <span className="px-2 py-0.5 rounded-full surface-brand-soft border text-[11px] font-semibold">
                              需协助：{l.assistType}
                            </span>
                          )}
                          {l.autoAlertReason && (
                            <span className="px-2 py-0.5 rounded-full surface-warm-soft border text-[11px] font-semibold">
                              系统协同提醒：{l.autoAlertReason}
                            </span>
                          )}
                          {l.isAlert && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                l.alertStatus === "已解除"
                                  ? "surface-growth-soft border"
                                  : "surface-warm-soft border"
                              }`}
                            >
                              {l.alertStatus === "已解除" ? "✓ 已处理" : "协同跟进中"}
                            </span>
                          )}
                        </div>
                        <span>
                          {l.authorName} · {l.logDate}
                          {l.score != null && <strong className="ml-2 text-(--brand-text)">{l.score}分</strong>}
                        </span>
                      </div>
                      {isLogEditable(l) && (
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditLog(l)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-(--border-subtle) bg-(--surface-card) hover:border-(--brand-color) text-secondary text-[11px] font-semibold cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" /> 修订
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMsg("");
                              setErr("");
                              setDeleteLogTarget(l);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border surface-danger-soft text-[11px] font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> 删除
                          </button>
                        </div>
                      )}
                      {l.unitTopic && (
                        <div className="text-secondary break-words">单元主题：{l.unitTopic}</div>
                      )}
                      {l.studyReflection && (
                        <div className="text-secondary break-words whitespace-pre-wrap">
                          学习心得与复盘：{l.studyReflection}
                        </div>
                      )}
                      {canSeeRubricDetail && l.rubricScoresJson && (() => {
                        const scores = parseRubricScoresJson(l.rubricScoresJson);
                        if (!scores) return null;
                        return (
                          <div className="surface-subtle rounded-lg border p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-secondary">
                                5 维磨课评分
                              </span>
                              <StatusBadge
                                tone="warm"
                                label="仅内部可见"
                                className="px-2 py-0.5 text-[11px]"
                              />
                            </div>
                            <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-5">
                              {MENTORSHIP_RUBRIC_ITEMS.map((item) => (
                                <div key={item.key} className="min-w-0">
                                  <dt className="text-[11px] text-muted">{item.label}</dt>
                                  <dd className="font-bold text-(--page-text) tabular-nums">
                                    {scores[item.key]} / {item.max}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                        );
                      })()}
                      {l.strengths && <div className="text-secondary">优势：{l.strengths}</div>}
                      {l.improvements && <div className="text-(--warm-text)">待改进：{l.improvements}</div>}
                      {l.mentorReply && (
                        <div className="p-2 rounded-lg surface-brand-soft border">
                          导师回应（{l.mentorReplyAt || ""}）：{l.mentorReply}
                        </div>
                      )}
                      {l.alertActionNote && (
                        <div className="p-2 rounded-lg surface-growth-soft border">
                          协助跟进（{l.alertResolvedBy}）：{l.alertActionNote}
                        </div>
                      )}
                      {l.isAlert &&
                        l.alertStatus === "待处理" &&
                        (can("manage_mentors") || can("approve_probation")) && (
                          <MentorAlertResolution key={l.id} id={l.id} onRefresh={() => load()} onSaved={() => {
                            setMsg("协助记录已保存，这条待办已完成。");
                            load();
                          }}/>
                        )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Tab 4: 5-Step Locked Probation Review */}
          {activeTab === "probation" && ownProfile && (
            <section id="dossier-review" tabIndex={-1} className="card-surface scroll-mt-24 space-y-2 p-4">
              <h2 className="font-semibold">转正进度</h2>
              <p className="text-sm text-secondary">{teacherReviewProgress(teacher.probationReview, teacher.stage, today)}</p>
            </section>
          )}
          {activeTab === "probation" && !ownProfile && (() => {
            const reference = teacher.teachingMetrics.find(m=>m.period===quality.period && teacher.onboardDate && m.period>=teacher.onboardDate.slice(0,7));
            const recommendedBiz = calcRecommendedBusinessScore(reference);
            const escalation = !isManagerActor && (quality.needsReview || supForm.supervisorDecision!=="同意转正");
            let historyList: Array<{
              round: number;
              step: string;
              actor: string;
              actorRole: string;
              decision?: string;
              score?: number;
              comment: string;
              extendDays?: number;
              quality?: QualityCheck;
              at: string;
            }> = [];
            if (teacher.probationReview?.reviewHistoryJson) {
              try {
                const parsed = JSON.parse(teacher.probationReview.reviewHistoryJson);
                if (Array.isArray(parsed)) historyList = parsed;
              } catch {
                // ignore
              }
            }
            return (
              <div className="space-y-5 max-w-3xl">
                {blocked && !isLocked && <p className="surface-warm-soft rounded-xl p-4 text-sm">{blocked}</p>}
                {!blocked && !isLocked && !teacher.growthEvidence?.taught && (
                  <p className="surface-warm-soft rounded-xl p-4 text-sm leading-relaxed">
                    还没有本项目、本岗位的真实授课确认。请先核实是否有授课机会，结合课堂观察作出判断。缺少记录不代表能力不足。
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge tone="success" label="评估进度新师可见" className="px-2 py-0.5 text-[11px]" />
                  <StatusBadge tone="warm" label="评分与审批仅内部可见" className="px-2 py-0.5 text-[11px]" />
                  <InfoTip
                    label="可见范围"
                    content="新师可见评估进度和已确认的观察日期。以下评分、建议和审批意见仅内部可见，新师不可见。"
                  />
                </div>
                {/* Status Banner */}
                <div id="dossier-review" tabIndex={-1} className="scroll-mt-24 card-surface p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 text-sm font-bold text-(--page-text)">
                    {isLocked ? (
                      <Lock className="w-4 h-4 text-(--growth-color)" />
                    ) : (
                      <UserCheck className="w-4 h-4 text-brand" />
                    )}
                    <span>当前审批状态：{isLocked ? "已确认" : probStatus === "延期观察中" && submissionWindow.state === "open" ? "待导师提交下一轮评估" : probStatus}</span>
                    {teacher.probationReview?.round && teacher.probationReview.round > 1 && (
                      <span className="text-xs px-2 py-0.5 rounded-full surface-warm-soft border">
                        第 {teacher.probationReview.round} 轮评估
                      </span>
                    )}
                    {submissionWindow.state !== "check_date" && teacher.probationReview?.extendUntil && probStatus === "延期观察中" && (
                      <span className="text-xs px-2 py-0.5 rounded-full surface-brand-soft border">
                        观察至 {teacher.probationReview.extendUntil}（北京时间）
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-xs text-secondary">
                      权重：导师 {config.mentorWeight}% / 转化 {config.businessWeight}% / 日常 {config.dailyWeight}%
                    </div>
                    {isLocked && !teacher.churnRecord && can("unlock_locked_records") && (
                      <button
                        type="button"
                        onClick={() => {
                          setUnlockReason("");
                          setUnlockErr("");
                          setShowUnlockModal(true);
                        }}
                        className="px-2.5 py-1 rounded-lg border surface-warm-soft text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Unlock className="w-3 h-3" /> 重新开放转正审批
                      </button>
                    )}
                  </div>
                </div>

                {probStatus === "待主管审批" && canMentorEdit && (
                  <div className="flex items-center gap-1.5 text-xs text-secondary">
                    <span>评估已提交，下一步由项目主管审批，仅在需要更正时更新。</span>
                    <InfoTip
                      label="提交说明"
                      content="评估已提交后仍可在需要更正时重新保存，保存后由项目主管审批。"
                    />
                  </div>
                )}
                {probStatus === "延期观察中" && (
                  <div role="status" className="p-3.5 rounded-xl surface-warm-soft border text-sm leading-relaxed">
                    {submissionWindow.state === "open"
                      ? "延期观察已到期，导师可以提交本轮评估。"
                      : submissionWindow.message}
                  </div>
                )}

                {probStatus === "已退回重评" && teacher.probationReview?.supervisorComment && (
                  <div className="p-3.5 rounded-xl surface-warm-soft border text-xs">
                    <strong>主管退回重评说明：</strong>
                    {teacher.probationReview.supervisorComment}
                  </div>
                )}

                {probStatus === "延期观察中" && teacher.probationReview?.mentorSubmittedAt && (
                  <SmoothDisclosure className="surface-subtle rounded-xl border px-4 py-2 text-sm"
                    summary="查看上轮导师评估（仅内部可见，新师不可见）">
                    <p className="mt-2">上轮评分 {teacher.probationReview.mentorScore} 分　{teacher.probationReview.mentorRecommend}</p>
                    <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-secondary">{teacher.probationReview.mentorComment}</p>
                  </SmoothDisclosure>
                )}

                {/* Step 1: Mentor Section */}
                <form onSubmit={handleMentorSubmit} className="card-surface p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-1.5 font-bold text-(--page-text) text-sm">
                      <span>第一步：带教导师提交评估（权重 {config.mentorWeight}%）</span>
                      <InfoTip
                        label="提交说明"
                        content="评估已提交后由项目主管审批；仅在需要更正时更新。"
                      />
                    </h2>
                    {teacher.probationReview?.mentorSubmittedAt && (
                      <span className="text-xs text-(--growth-text) font-semibold">
                        {probStatus === "延期观察中" ? "上轮已提交" : "已提交"}（{teacher.probationReview.mentorSubmittedAt}）
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div>
                      <label className="block text-xs font-semibold text-secondary mb-1">
                        带教评分
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!canMentorSubmit}
                        required placeholder="0-100 实际评分" value={mentorForm.mentorScore}
                        onChange={(e) =>
                          setMentorForm({ ...mentorForm, mentorScore: e.target.value })
                        }
                        className="input-refined w-full h-11 px-3.5 text-base font-bold tabular-nums disabled:bg-(--surface-subtle)"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-secondary mb-1">
                        推荐意见
                      </label>
                      <select
                        disabled={!canMentorSubmit}
                        required value={mentorForm.mentorRecommend}
                        onChange={(e) =>
                          setMentorForm({ ...mentorForm, mentorRecommend: e.target.value })
                        }
                        className="select-refined w-full px-3 py-2 disabled:bg-(--surface-subtle)"
                      >
                        <option value="" disabled>请选择推荐意见</option>
                        <option value="强烈推荐转正">强烈推荐转正</option>
                        <option value="建议转正">建议转正</option>
                        <option value="延期观察">延期观察</option>
                        <option value="不予转正">不予转正</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-secondary mb-1">导师评语</label>
                    <textarea
                      rows={2}
                      disabled={!canMentorSubmit}
                      value={mentorForm.mentorComment}
                      onChange={(e) =>
                        setMentorForm({ ...mentorForm, mentorComment: e.target.value })
                      }
                      className="input-refined w-full px-3 py-2 text-sm disabled:bg-(--surface-subtle)"
                    />
                  </div>

                  {mentorSubmitError && <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-sm">{mentorSubmitError}</p>}
                  {canMentorEdit && (
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!canMentorSubmit || mentorSubmitting}
                        className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {mentorSubmitting ? "提交中…" : probStatus === "待主管审批" ? "更新已提交的评估" : "提交至项目主管审批"}
                      </button>
                    </div>
                  )}
                </form>

                <section className="card-surface space-y-3 p-4 text-xs">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold">转正月报核查 · {quality.period}</h3>
                    <InfoTip
                      label="核查说明"
                      content="取初审前一个自然月，复核沿用初审月份。后续已登记客诉一并核实。空白项不按零处理。"
                    />
                  </div>
                  <p className={quality.needsReview?"font-semibold text-(--warm-text)":"text-(--growth-text)"}>{qualityText(quality)}</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {[0,1,2].map(i=>{
                      const period=monthBefore(quality.period,i);
                      const m=teacher.teachingMetrics.find(row=>row.period===period);
                      const active=teacher.onboardDate && teacher.onboardDate.slice(0,7)<=period;
                      const status=complaintStatus(m);
                      return <div key={period} className="rounded-xl surface-subtle border p-3 leading-5">
                        <strong>{period}</strong>
                        {active ? <>
                          <p className={status.positive?"text-(--danger-text)":status.complete?"text-(--growth-text)":"text-(--warm-text)"}>{status.label}</p>
                          <p>教学 {m?.teachingComplaints??"—"} · 服务 {m?.serviceComplaints??"—"}</p>
                          {m?.complaintSummary && <p className="break-words">{m.complaintSummary}</p>}
                        </> : <p>不在入职范围</p>}
                      </div>;
                    })}
                  </div>
                  {teacher.teachingMetrics.filter(m=>quality.later.includes(m.period)).map(m=>
                    <p key={m.period} className="break-words text-(--danger-text)">{m.period} 教学 {m.teachingComplaints??"—"} · 服务 {m.serviceComplaints??"—"} {m.complaintSummary}</p>)}
                  {reference && <p className="leading-5">{quality.period} · {quality.rates.join(" · ")}</p>}
                  {recommendedBiz===null && <p>四项比例未齐或暂无业务机会，不生成业务参考分。</p>}
                  {quality.needsReview && !isLocked && <p className="leading-5 text-(--warm-text)">主管提交后由项目经理、教管经理或总监核实。可先补录月报，已进入复核时可退回重评。</p>}
                </section>

                {/* Step 2: Project Supervisor Approval & Lock */}
                <form onSubmit={handleSupervisorApprove} className="card-surface p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-1.5 font-bold text-(--page-text) text-sm">
                      <span>
                        {probStatus === "待复核"
                          ? "第三步：争议 / 延期 / 含客诉转正 · 项目与教管复核确认"
                          : "第二步：项目主管最终确认结论"}
                      </span>
                      <InfoTip
                        label="审批说明"
                        content="确认后审批结论即生效，如需调整可由管理者重新开放。"
                      />
                    </h2>
                    {isLocked && (
                      <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full surface-growth-soft border font-bold">
                        <Lock className="w-3 h-3" /> 已由 {teacher.probationReview?.approvedBy} 确认
                      </span>
                    )}
                  </div>

                  {["草稿", "已退回重评", "延期观察中"].includes(probStatus) ? (
                    <div className="text-xs text-muted py-4 text-center">
                      {probStatus === "已退回重评"
                        ? "已退回给带教导师补充修改，等待导师重新提交"
                        : probStatus === "延期观察中"
                          ? submissionWindow.state === "open" ? "观察期已结束，等待导师提交下一轮评估" : "待确认观察期结束后由导师提交本轮评估"
                          : "等待带教导师完成第一步提交后开启审批"}
                    </div>
                  ) : (
                    <>
                      {probStatus === "待复核" && (
                        <div className="p-3 rounded-xl surface-warm-soft border text-xs">
                          {quality.needsReview ? qualityText(quality) : "延期或终止试用需复核"}。
                          {isManagerActor
                            ? "请您（项目经理/教管中心/总监）复核并确认结论。"
                            : "当前等待项目经理、教学管理中心经理或总监复核确认。"}
                        </div>
                      )}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-semibold text-secondary">
                              授课转化分 ({config.businessWeight}%)
                            </label>
                            {canApproveOrReview && recommendedBiz !== null && (
                              <button
                                type="button"
                                onClick={() => setSupForm({ ...supForm, businessScore: String(recommendedBiz) })}
                                className="text-[11px] surface-brand-soft rounded-full px-2.5 py-0.5 font-semibold cursor-pointer"
                              >
                                测算参考：{recommendedBiz}分
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={!canApproveOrReview}
                            required step="any" placeholder="请核实后评分"
                            value={supForm.businessScore}
                            onChange={(e) =>
                              setSupForm({ ...supForm, businessScore: e.target.value })
                            }
                            className="input-refined w-full h-11 px-3.5 text-base font-bold tabular-nums disabled:bg-(--surface-subtle)"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-secondary mb-1">
                            项目日常分 ({config.dailyWeight}%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={!canApproveOrReview}
                            required step="any" placeholder="请核实后评分"
                            value={supForm.dailyScore}
                            onChange={(e) =>
                              setSupForm({ ...supForm, dailyScore: e.target.value })
                            }
                            className="input-refined w-full h-11 px-3.5 text-base font-bold tabular-nums disabled:bg-(--surface-subtle)"
                          />
                        </div>
                        <div>
                          <div className="mb-1 flex items-center gap-1">
                            <label className="text-xs font-semibold text-secondary">
                              审批结论
                            </label>
                            <InfoTip
                              label="结论说明"
                              content={
                                !supForm.supervisorDecision
                                  ? "请结合课堂表现和带教记录独立判断。"
                                  : supForm.supervisorDecision === "同意转正"
                                    ? "提交通过后，新师将正式进入「独立阶段」，并在成长页点亮「绽放」里程碑。"
                                    : supForm.supervisorDecision === "延期"
                                      ? "延长观察期期间将继续保留导师带教与支持记录。"
                                      : "终止后档案将归入离职记录并停用日常跟进。"
                              }
                            />
                          </div>
                          <select
                            disabled={!canApproveOrReview}
                            required value={supForm.supervisorDecision}
                            onChange={(e) =>
                              setSupForm({ ...supForm, supervisorDecision: e.target.value })
                            }
                            className="select-refined w-full px-3 py-2 font-semibold disabled:bg-(--surface-subtle)"
                          >
                            <option value="" disabled>请选择审批结论</option>
                            <option value="同意转正">同意转正</option>
                            <option value="延期">延期观察</option>
                            <option value="终止试用">终止试用</option>
                          </select>
                        </div>
                      </div>

                      {supForm.supervisorDecision === "延期" && (
                        <div>
                          <label className="block text-xs font-semibold text-secondary mb-1">
                            观察天数
                          </label>
                          <input
                            type="number"
                            required min={7}
                            max={90}
                            disabled={!canApproveOrReview}
                            placeholder="如 14 / 30"
                            value={supForm.extendDays}
                            onChange={(e) =>
                              setSupForm({ ...supForm, extendDays: e.target.value === "" ? "" : Number(e.target.value) })
                            }
                            className="input-refined w-40 h-11 px-3.5 text-base font-bold tabular-nums disabled:bg-(--surface-subtle)"
                          />
                        </div>
                      )}

                      <div>
                        <div className="mb-1 flex items-center gap-1">
                          <label className="text-xs font-semibold text-secondary">
                            审批意见
                          </label>
                          <InfoTip
                            label="意见说明"
                            content={
                              isManagerActor && quality.needsReview
                                ? "退回重评时必填；需填写核实依据。"
                                : "退回重评时必填。"
                            }
                          />
                        </div>
                        <input
                          disabled={!canApproveOrReview}
                          required={isManagerActor && quality.needsReview}
                          placeholder={
                            isManagerActor && quality.needsReview
                              ? "退回重评时必填，请填写核实依据"
                              : "退回重评时必填"
                          }
                          value={supForm.supervisorComment}
                          onChange={(e) =>
                            setSupForm({ ...supForm, supervisorComment: e.target.value })
                          }
                          className="input-refined w-full px-3 py-2 text-sm disabled:bg-(--surface-subtle)"
                        />
                      </div>

                      <label className="flex items-center gap-2 text-xs text-secondary">
                        <input
                          type="checkbox"
                          disabled={!canApproveOrReview}
                          checked={supForm.isExcellent}
                          onChange={(e) =>
                            setSupForm({ ...supForm, isExcellent: e.target.checked })
                          }
                        />
                        <span>标记为优秀新师</span>
                      </label>

                      {supErr && (
                        <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                          {supErr}
                        </p>
                      )}
                      {canApproveOrReview && (
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            disabled={supSubmitting !== null}
                            onClick={handleSupervisorReturn}
                            className="px-4 py-2 rounded-xl border surface-warm-soft text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> {supSubmitting === "return" ? "退回中…" : "退回导师重评"}
                          </button>
                          <button
                            type="submit"
                            disabled={supSubmitting !== null}
                            className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-4 h-4" />{" "}
                            {supSubmitting === "approve"
                              ? "提交中…"
                              : escalation ? "提交经理复核" : canManagerReview
                                ? "确认复核结论"
                                : supForm.supervisorDecision === "延期"
                                  ? "确认延期观察"
                                  : "确认审批结果"}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </form>

                {historyList.length > 0 && (
                  <div className="card-surface p-5 space-y-2.5">
                    <h3 className="text-xs font-bold text-secondary">审批记录</h3>
                    <div className="space-y-1.5 text-xs">
                      {historyList.map((h, idx) => (
                        <div key={idx} className="flex flex-wrap items-start gap-2 text-secondary">
                          <span className="font-mono text-[11px] text-muted shrink-0">
                            {h.at}
                          </span>
                          <strong className="text-(--page-text) shrink-0">
                            {h.actor}（{displayRoleLabel(h.actorRole)}）
                          </strong>
                          <span className="px-1.5 py-0.5 rounded surface-subtle border text-secondary font-semibold shrink-0">
                            第{h.round}轮 · {approvalStepLabel(h.step)}
                          </span>
                          {h.decision && (
                            <span className="px-1.5 py-0.5 rounded surface-brand-soft border font-semibold shrink-0">
                              {h.decision}
                              {h.extendDays ? ` (${h.extendDays}天)` : ""}
                            </span>
                          )}
                          {h.quality && <span className="w-full text-(--growth-text)">{qualityText(h.quality)} {h.quality.rates?.join(" · ")}</span>}
                          {h.comment && <span className="text-secondary">{h.comment}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </motion.div>
      </AnimatePresence>

      <ModalPortal open={showUnlockModal} onClose={() => !unlockSubmitting && setShowUnlockModal(false)} maxWidth="max-w-md">
        <form onSubmit={handleAdminUnlock} className="space-y-4" role="dialog" aria-modal="true" aria-labelledby="unlock-title">
          <div className="flex items-center gap-1.5">
            <h2 id="unlock-title" className="text-lg font-extrabold">重新开放转正审批</h2>
            <InfoTip
              label="重新开放说明"
              content={`${teacher.name} 的转正审批将回到待主管审批。请说明需要调整的原因，方便复核人员了解情况。原因将保存在审批记录中。`}
            />
          </div>
          <div>
            <label htmlFor="unlock-reason" className="block text-xs font-semibold text-secondary mb-1">重新开放原因 *</label>
            <textarea id="unlock-reason" required autoFocus rows={3} disabled={unlockSubmitting}
              className="input-refined w-full p-3 text-sm" value={unlockReason}
              onChange={(e) => {
                setUnlockReason(e.target.value);
                setUnlockErr("");
              }}
              onInvalid={(e) => {
                e.preventDefault();
                setUnlockErr("请填写重新开放审批的原因");
              }}
            />
            {unlockErr && <p role="alert" className="text-xs text-(--danger-text)">{unlockErr}</p>}
          </div>
          <div className="flex justify-end gap-2 text-sm">
            <button type="button" className="btn-secondary rounded-xl px-4 py-2" disabled={unlockSubmitting} onClick={() => setShowUnlockModal(false)}>取消</button>
            <button type="submit" className="btn-primary-glow rounded-xl px-4 py-2" disabled={unlockSubmitting}>
              {unlockSubmitting ? "提交中…" : "确认重新开放"}
            </button>
          </div>
        </form>
      </ModalPortal>

      <ModalPortal open={showDeleteTeacherModal} onClose={() => !deleteTeacherSubmitting && setShowDeleteTeacherModal(false)} maxWidth="max-w-md">
        <div role="alertdialog" aria-modal="true" aria-labelledby="delete-teacher-title" className="space-y-4">
          <h2 id="delete-teacher-title" className="text-lg font-extrabold">确认删除未入职档案？</h2>
          <p className="text-sm text-secondary">
            将一并删除「{teacher.name}」的测评与训练营记录。删除后不可恢复，操作将记入系统日志。
          </p>
          {deleteTeacherErr && <p role="alert" className="text-sm text-(--danger-text)">{deleteTeacherErr}</p>}
          <div className="flex justify-end gap-2 text-sm">
            <button type="button" autoFocus className="btn-secondary rounded-xl px-4 py-2" disabled={deleteTeacherSubmitting} onClick={() => setShowDeleteTeacherModal(false)}>取消</button>
            <button type="button" className="rounded-xl px-4 py-2 bg-(--danger-color) text-white" disabled={deleteTeacherSubmitting} onClick={handleDeleteTeacher}>
              {deleteTeacherSubmitting ? "删除中…" : "确认删除"}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* HR Onboard Modal */}
      <ModalPortal open={showWithdrawal} onClose={() => { if (!withdrawalSaving) setShowWithdrawal(false); }}>
        <form onSubmit={handleWithdrawal} aria-label="放弃入职登记" className="space-y-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-lg font-extrabold text-(--page-text)">确认登记放弃入职</h2>
            <InfoTip
              label="登记说明"
              content={`仅在 ${teacher.name} 本人已明确表示不再办理入职时使用。延期报到或暂未回复都不应登记为放弃。`}
            />
          </div>
          <p className="surface-warm-soft rounded-xl border p-3 text-xs leading-relaxed">
            确认后将退出待入职清单，解除未使用的导师与岗前预排，并停用专属候选人账号。
            原录用审批仍保留，本页不能撤销这项登记。
          </p>
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label htmlFor="withdrawal-reason" className="text-xs font-semibold">登记说明</label>
              <StatusBadge
                tone="warm"
                label="仅内部可见，新师不可见"
                className="px-2 py-0.5 text-[11px]"
              />
            </div>
            <textarea id="withdrawal-reason" maxLength={300} rows={3} disabled={withdrawalSaving}
              className="input-refined w-full px-3 py-2 text-sm"
              placeholder="请简要记录明确放弃的情况，不要填写无关的个人信息。"
              value={withdrawalForm.reason}
              onChange={e => setWithdrawalForm({ ...withdrawalForm, reason: e.target.value })} />
          </div>
          <label className="flex gap-2 items-start text-sm">
            <input type="checkbox" className="mt-1" checked={withdrawalForm.confirmedByCandidate} disabled={withdrawalSaving}
              onChange={e => setWithdrawalForm({ ...withdrawalForm, confirmedByCandidate: e.target.checked })} />
            已核实是本人明确放弃，而不是延期或未回复
          </label>
          {withdrawalError && <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-sm">{withdrawalError}</p>}
          <div className="flex flex-wrap justify-end gap-2 text-sm">
            <button type="button" disabled={withdrawalSaving} onClick={() => setShowWithdrawal(false)}
              className="btn-secondary rounded-xl px-4 py-2">取消</button>
            <button type="submit" disabled={withdrawalSaving || !withdrawalForm.confirmedByCandidate || !withdrawalReason(withdrawalForm.reason)}
              className="surface-danger-soft border rounded-xl px-4 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-50">
              {withdrawalSaving ? "登记中…" : "确认放弃入职"}
            </button>
          </div>
        </form>
      </ModalPortal>

      <ModalPortal open={showOnboard} onClose={() => setShowOnboard(false)}>
        <form onSubmit={handleOnboard} className="space-y-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-lg font-extrabold text-(--page-text)">办理入职：{teacher.name}</h2>
            <InfoTip
              label="入职规则"
              content="已排入进行中岗前营的新师进入岗前培训，其余直接进入项目试用期。请按实际到岗日期办理。"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">入职日期</label>
              <input
                type="date"
                required
                max={businessDate()}
                value={onboardForm.onboardDate}
                onChange={(e) => setOnboardForm({ ...onboardForm, onboardDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">合同类型</label>
              <select
                value={onboardForm.contractType}
                onChange={(e) => setOnboardForm({ ...onboardForm, contractType: e.target.value })}
                className="select-refined w-full px-3 py-2"
              >
                <option value="正式">正式劳动合同</option>
                <option value="劳务">劳务协议（未毕业）</option>
              </select>
            </div>
          </div>
          <div className="space-y-3 rounded-xl surface-subtle border p-3 text-sm">
            <div className="flex items-center gap-1.5">
              <label htmlFor="onboard-graduate-status" className="font-semibold">入职时毕业身份</label>
              <InfoTip
                label="毕业身份说明"
                content="毕业身份单独记录。未核实的资料可留空，不影响入职。首次入职记录不随后续改档变化。"
              />
            </div>
            <select id="onboard-graduate-status" aria-label="入职时毕业身份" value={onboardForm.graduateStatus}
              onChange={e=>setOnboardForm({...onboardForm,graduateStatus:e.target.value})}
              className="select-refined w-full px-3 py-2">
              <option value="">暂未核实</option>
              {graduateStatuses.map(x=><option key={x}>{x}</option>)}
            </select>
            <p>专业类别 · {teacher.majorCategory || "待补录"}　学校标签 · {teacher.schoolTag || "待补录"}　毕业年份 · {teacher.graduationYear || "待补录"}</p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={onboardForm.confirmBackground}
                disabled={!knownCategory(teacher.majorCategory) && !knownCategory(teacher.schoolTag) && !teacher.graduationYear}
                onChange={e=>setOnboardForm({...onboardForm,confirmBackground:e.target.checked})}/>
              已核实以上档案中有值的项目
            </label>
          </div>
          {err && <p role="alert" className="text-sm text-(--danger-text)">{err}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowOnboard(false)}
              className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              确认入职
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* HR Churn Modal */}
      <ModalPortal open={showChurn} onClose={() => { if (!churnSubmitting) setShowChurn(false); }}>
        <form onSubmit={handleChurn} className="space-y-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-lg font-extrabold text-(--page-text)">登记离职：{teacher.name}</h2>
            <InfoTip
              label="登记说明"
              content="登记后成长档案将完整留存，日常跟进同步停止。建议提前与导师和项目做好班级与学员交接沟通，让交接更平稳。"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">离职日期</label>
              <input
                type="date"
                required
                min={teacher.onboardDate || undefined}
                max={businessDate()}
                value={churnForm.leaveDate}
                onChange={(e) => setChurnForm({ ...churnForm, leaveDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">离职类别</label>
              <select
                value={churnForm.leaveCategory}
                onChange={(e) => setChurnForm({ ...churnForm, leaveCategory: e.target.value })}
                className="select-refined w-full px-3 py-2"
              >
                <option value="主动离职">主动离职</option>
                <option value="被动离职">被动离职</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">一级归因</label>
              <select
                value={churnForm.leaveReasonPrimary}
                onChange={(e) => {
                  const p = e.target.value;
                  const subs = LEAVE_REASON_TAXONOMY[p] || ["其他"];
                  setChurnForm({
                    ...churnForm,
                    leaveReasonPrimary: p,
                    leaveReasonSecondary: subs[0],
                  });
                }}
                className="select-refined w-full px-3 py-2"
              >
                {Object.keys(LEAVE_REASON_TAXONOMY).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">二级原因</label>
              <select
                value={churnForm.leaveReasonSecondary}
                onChange={(e) =>
                  setChurnForm({ ...churnForm, leaveReasonSecondary: e.target.value })
                }
                className="select-refined w-full px-3 py-2"
              >
                {(LEAVE_REASON_TAXONOMY[churnForm.leaveReasonPrimary] || ["其他"]).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">补充原因</label>
            <input
              value={churnForm.rawReason}
              onChange={(e) => setChurnForm({ ...churnForm, rawReason: e.target.value })}
              className="input-refined w-full px-3 py-2 text-sm"
              placeholder="可选，默认取二级原因；如：回老家发展 / 通勤超 1.5 小时"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">访谈备注</label>
            <textarea
              rows={2}
              value={churnForm.notes}
              onChange={(e) => setChurnForm({ ...churnForm, notes: e.target.value })}
              className="input-refined w-full px-3 py-2 text-sm"
            />
          </div>
          {churnErr && (
            <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
              {churnErr}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={churnSubmitting}
              onClick={() => setShowChurn(false)}
              className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={churnSubmitting}
              className="px-5 py-2 rounded-xl bg-(--danger-color) text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {churnSubmitting ? "正在登记…" : "确认归档离职"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Edit Basic Profile Modal */}
      <ModalPortal open={showEditProfile} onClose={() => { if (!profileSaving) setShowEditProfile(false); }} maxWidth="max-w-2xl">
        <form onSubmit={handleUpdateProfile} className="space-y-4">
          <h2 className="text-lg font-extrabold text-(--page-text)">{editProfileLabel}：{teacher.name}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-secondary mb-1">姓名</label>
              <input
                required
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">性别</label>
              <select
                value={profileForm.gender}
                onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                <option value="待补录">待补录</option>
                <option value="女">女</option>
                <option value="男">男</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">年龄</label>
              <input
                type="number"
                placeholder="待补录" value={profileForm.age || ""}
                onChange={(e) => setProfileForm({ ...profileForm, age: Number(e.target.value) })}
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">手机号</label>
              <input
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">邮箱</label>
              <input
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">户籍地</label>
              <input
                value={profileForm.hometown}
                onChange={(e) => setProfileForm({ ...profileForm, hometown: e.target.value })}
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">现居住区域</label>
              <input
                value={profileForm.residenceArea}
                onChange={(e) => setProfileForm({ ...profileForm, residenceArea: e.target.value })}
                placeholder="如：海淀上地"
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">意向校区</label>
              <select
                value={profileForm.targetCampus}
                onChange={(e) => setProfileForm({ ...profileForm, targetCampus: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                <option value="">不限</option>
                {campuses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">终试抽签组别</label>
              <select
                value={profileForm.drawGroup}
                onChange={(e) => setProfileForm({ ...profileForm, drawGroup: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                {DRAW_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">毕业院校</label>
              <input
                value={profileForm.university}
                onChange={(e) => setProfileForm({ ...profileForm, university: e.target.value })}
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">院校层次</label>
              <select
                value={profileForm.schoolTag}
                onChange={(e) => setProfileForm({ ...profileForm, schoolTag: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                {Array.from(new Set(["待补录",...schoolTypes,profileForm.schoolTag])).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">最高学历</label>
              <select
                value={profileForm.education}
                onChange={(e) => setProfileForm({ ...profileForm, education: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                {Array.from(new Set(["待补录", "本科", "硕士", "博士", "大专", profileForm.education].filter(Boolean))).map((ed) => (
                  <option key={ed} value={ed}>
                    {ed}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">专业</label>
              <input
                value={profileForm.major}
                placeholder="待补录"
                onChange={(e) => setProfileForm({ ...profileForm, major: e.target.value })}
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <label className="block text-xs font-semibold text-secondary mb-1">专业类别
              <select value={profileForm.majorCategory} className="select-refined w-full px-2.5 py-1.5"
                onChange={e=>setProfileForm({...profileForm,majorCategory:e.target.value})}>
                {Array.from(new Set(["待补录",...majorTypes,profileForm.majorCategory])).map(v=><option key={v}>{v}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-secondary mb-1">毕业年份
              <input type="number" min={1900} max={2099} placeholder="待补录" value={profileForm.graduationYear || ""}
                className="input-refined w-full px-2.5 py-1.5"
                onChange={e=>setProfileForm({...profileForm,graduationYear:Number(e.target.value)})}/>
            </label>
            <div>
              <label className="block font-semibold text-secondary mb-1">意向项目</label>
              <select
                value={profileForm.project}
                onChange={(e) => setProfileForm({ ...profileForm, project: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                {Array.from(new Set([...projects, teacher.project, profileForm.project].filter(Boolean))).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">班型定位</label>
              <select
                value={profileForm.classRole}
                onChange={(e) => setProfileForm({ ...profileForm, classRole: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                {CLASS_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">教师资格证</label>
              <select
                value={profileForm.certStatus}
                onChange={(e) => setProfileForm({ ...profileForm, certStatus: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                {Array.from(new Set(["待补录", "已持证", "笔试已通过", "无教资", profileForm.certStatus].filter(Boolean))).map((cs) => (
                  <option key={cs} value={cs}>
                    {cs}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">招聘渠道</label>
              <select
                value={profileForm.channel}
                onChange={(e) => setProfileForm({ ...profileForm, channel: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                {Array.from(new Set(["待补录", "BOSS直聘", "智联", "校招", "内推", "公众号", profileForm.channel].filter(Boolean))).map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">期望薪资</label>
              <input
                value={profileForm.expectedSalary}
                placeholder="待补录"
                onChange={(e) => setProfileForm({ ...profileForm, expectedSalary: e.target.value })}
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">合同类型</label>
              <select
                value={profileForm.contractType}
                onChange={(e) => setProfileForm({ ...profileForm, contractType: e.target.value })}
                className="select-refined w-full px-2.5 py-1.5"
              >
                {Array.from(new Set(["正式", "劳务", profileForm.contractType].filter(Boolean))).map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <span>考公 / 考研计划</span>
                <select value={profileForm.hasCivilServicePlan} className="select-refined w-auto px-2 py-1.5"
                  onChange={e => setProfileForm({...profileForm, hasCivilServicePlan:e.target.value})}>
                  <option value="">待补录</option>
                  <option value="是">有</option>
                  <option value="否">无</option>
                </select>
              </label>
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-secondary mb-1">
                过往经历与特长
              </label>
              <input
                value={profileForm.priorBackground}
                onChange={(e) => setProfileForm({ ...profileForm, priorBackground: e.target.value })}
                placeholder="交接给导师参考，如：曾任儿童绘本馆助教1年..."
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
            <div className="col-span-2">
              <div className="mb-1 flex items-center gap-1">
                <label className="font-semibold text-secondary">带教沟通参考</label>
                <InfoTip
                  label="可见范围"
                  content="仅内部团队可见，新师不可见。"
                />
              </div>
              <input
                value={profileForm.commStyleSummary}
                onChange={(e) => setProfileForm({ ...profileForm, commStyleSummary: e.target.value })}
                placeholder="如：温和细腻型，前两周建议先共情鼓励再给动作示范"
                className="input-refined w-full px-2.5 py-1.5"
              />
            </div>
          </div>
          {profileError && (
            <div role="alert" className="surface-danger-soft rounded-xl p-3 text-sm">
              {profileError} 本次输入仍保留在这里。
              <a className="underline" href={"/teachers/" + teacher.id} target="_blank" rel="noopener noreferrer">在新窗口核对最新档案</a>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={profileSaving} onClick={() => setShowEditProfile(false)}
              className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit" disabled={profileSaving}
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              {profileSaving ? "正在保存…" : "保存修改"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* HR/Training Ops: Update GPI Assessment Modal */}
      <ModalPortal open={showAssessModal} onClose={() => setShowAssessModal(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleSaveAssessment} className="space-y-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-lg font-extrabold text-(--page-text)">补录/更新 GPI 与测评原件：{teacher.name}</h2>
            <InfoTip
              label="录入说明"
              content="分值均为 0–10 分制。GPI 报告上传后自动识别填充，未匹配到标准维度时可切换页签手动核对。"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 surface-subtle border p-1 rounded-xl text-xs">
            {[
              { key: "core", label: "核心与原件" },
              { key: "risk", label: `风险项明细 (${GPI_RISK_KEYS.length})` },
              { key: "competency", label: `胜任力明细 (${GPI_COMP_KEYS.length})` },
              { key: "values", label: `价值观明细 (${GPI_VALUE_KEYS.length})` },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setAssessSubTab(t.key as typeof assessSubTab)}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${
                  assessSubTab === t.key
                    ? "bg-(--surface-card) text-brand shadow-xs"
                    : "text-secondary hover:text-(--page-text)"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {assessErr && (
            <div role="alert" className="surface-danger-soft p-2.5 rounded-lg border text-xs font-semibold">
              {assessErr}
            </div>
          )}
          {gpiParseNotice && (
            <div role="status" className="surface-growth-soft p-2.5 rounded-lg border text-xs font-semibold">
              {gpiParseNotice}
            </div>
          )}

          {assessSubTab === "core" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-secondary mb-1">
                    GPI 报告 PDF
                  </label>
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={(e) => handleUploadPdf("gpi", e.target.files?.[0])}
                    className="w-full"
                  />
                  {uploadingPdf === "gpi" && (
                    <div className="text-[11px] text-brand mt-0.5">正在上传并解析北森报告...</div>
                  )}
                  {assessForm.gpiPdfName && (
                    <div className="text-[11px] text-brand mt-0.5 truncate">
                      {assessForm.gpiPdfKey ? "✓ 已存储：" : ""}
                      {assessForm.gpiPdfName}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">初复试评价 PDF</label>
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={(e) => handleUploadPdf("interview", e.target.files?.[0])}
                    className="w-full"
                  />
                  {uploadingPdf === "interview" && (
                    <div className="text-[11px] text-brand mt-0.5">正在上传 PDF...</div>
                  )}
                  {assessForm.interviewPdfName && (
                    <div className="text-[11px] text-brand mt-0.5 truncate">
                      {assessForm.interviewPdfKey ? "✓ 已存储：" : ""}
                      {assessForm.interviewPdfName}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">推荐等级</label>
                  <select
                    value={assessForm.gpiRecommendation}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiRecommendation: e.target.value })}
                    className="select-refined w-full px-2.5 py-1.5"
                  >
                    <option value="">待补录</option>
                    <option value="强烈推荐">强烈推荐</option>
                    <option value="比较推荐">比较推荐</option>
                    <option value="谨慎推荐">谨慎推荐</option>
                    <option value="不推荐">不推荐</option>
                  </select>
                </div>
                <div>
                  <div className="mb-1 flex items-center gap-1">
                    <label className="font-semibold text-secondary">承压参考</label>
                    <InfoTip label="可见范围" content="仅内部评估参考。" />
                  </div>
                  <select
                    value={assessForm.gpiRiskLevel}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiRiskLevel: e.target.value })}
                    className="select-refined w-full px-2.5 py-1.5"
                  >
                    <option value="">待补录</option>
                    <option value="低">低</option>
                    <option value="中">中</option>
                    <option value="高">高</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">教师基础分</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiBaseScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiBaseScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">抗压性</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiStressScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiStressScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">意志力</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiWillpowerScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiWillpowerScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-secondary mb-1">同理心</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiEmpathyScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiEmpathyScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-secondary mb-1">敏锐学习</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="暂无"
                    value={assessForm.gpiLearningScore}
                    onChange={(e) => setAssessForm({ ...assessForm, gpiLearningScore: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">初复试关键备注</label>
                <textarea
                  rows={2}
                  value={assessForm.firstInterviewNotes}
                  onChange={(e) => setAssessForm({ ...assessForm, firstInterviewNotes: e.target.value })}
                  className="input-refined w-full px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {assessSubTab === "risk" && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1 text-xs">
              {Object.keys(assessRiskMap).map((k) => (
                <div key={k}>
                  <label className="block font-semibold text-secondary mb-1">{k}</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="未填"
                    value={assessRiskMap[k]}
                    onChange={(e) => setAssessRiskMap({ ...assessRiskMap, [k]: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          {assessSubTab === "competency" && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1 text-xs">
              {Object.keys(assessCompMap).map((k) => (
                <div key={k}>
                  <label className="block font-semibold text-secondary mb-1">{k}</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="未填"
                    value={assessCompMap[k]}
                    onChange={(e) => setAssessCompMap({ ...assessCompMap, [k]: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          {assessSubTab === "values" && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1 text-xs">
              {Object.keys(assessValuesMap).map((k) => (
                <div key={k}>
                  <label className="block font-semibold text-secondary mb-1">{k}</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10}
                    placeholder="未填"
                    value={assessValuesMap[k]}
                    onChange={(e) => setAssessValuesMap({ ...assessValuesMap, [k]: e.target.value })}
                    className="input-refined w-full px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAssessModal(false)}
              className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              保存测评信息
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Supervisor/Mentor: Upsert Teaching Metrics Modal */}
      <ModalPortal open={showMetricsModal} onClose={() => setShowMetricsModal(false)} maxWidth="max-w-lg">
        <form onSubmit={handleSaveMetrics} className="space-y-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-lg font-extrabold text-(--page-text)">录入/更新月度带班与转化：{teacher.name}</h2>
            <InfoTip
              label="填报说明"
              content="只能填写本月及以前的实绩，本月数据待结算。空白为未知，机会数填 0 表示无机会。填写人数后自动计算比例。只有百分比时可单填，无法用于跨月研究。切换月份将载入该月已保存的数据。"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <label className="block font-semibold text-secondary mb-1">统计月份</label>
              <input
                required
                type="month" max={today.slice(0,7)} aria-label="统计月份" value={metricsForm.period}
                onChange={e=>setMetricsForm(monthForm(e.target.value,teacher.teachingMetrics.find(m=>m.period===e.target.value)))}
                className="input-refined w-full px-3 py-2 font-bold"
              />
            </div>
            {counts.map(([key,label])=><label key={key}>{label}
              <input className="input-refined mt-1 w-full h-11 px-3.5 text-base font-bold tabular-nums" type="number" min="0" placeholder="待补录"
                value={metricsForm[key]} onChange={e=>setMetricsForm({...metricsForm,[key]:e.target.value})}/>
            </label>)}
            <label>课头数
              <input className="input-refined mt-1 w-full h-11 px-3.5 text-base font-bold tabular-nums" type="number" min="0" step="1" placeholder="待补录"
                value={metricsForm.classCount} onChange={e=>setMetricsForm({...metricsForm,classCount:e.target.value})}/>
            </label>
            <label>跨校区数
              <input className="input-refined mt-1 w-full h-11 px-3.5 text-base font-bold tabular-nums" type="number" min="0" step="1" placeholder="待补录"
                value={metricsForm.campusCount} onChange={e=>setMetricsForm({...metricsForm,campusCount:e.target.value})}/>
            </label>
            <label className="col-span-2">涉及校区
              <input className="input-refined mt-1 w-full px-3 py-2 text-xs" type="text" maxLength={80} placeholder="如：海淀中关村校区、朝阳望京校区"
                value={metricsForm.commuteCampuses} onChange={e=>setMetricsForm({...metricsForm,commuteCampuses:e.target.value})}/>
            </label>
            <label>长续班率(%)
              <input className="input-refined mt-1 w-full h-11 px-3.5 text-base font-bold tabular-nums" type="number" min="0" max="100" step="0.1" placeholder="待补录"
                value={metricsForm.longRenewalRate} onChange={e=>setMetricsForm({...metricsForm,longRenewalRate:e.target.value})}/>
            </label>
            <label>短续长率(%)
              <input className="input-refined mt-1 w-full h-11 px-3.5 text-base font-bold tabular-nums" type="number" min="0" max="100" step="0.1" placeholder="待补录"
                value={metricsForm.shortToLongRate} onChange={e=>setMetricsForm({...metricsForm,shortToLongRate:e.target.value})}/>
            </label>
          </div>
          {measures.map(d=>{
            const hasPair=metricsForm[d.base]!=="" || metricsForm[d.count]!=="";
            const rate=Number(metricsForm[d.base])>0 && metricsForm[d.count]!=="" ? String(Number((100*Number(metricsForm[d.count])/Number(metricsForm[d.base])).toFixed(2))) : "";
            return <fieldset key={d.id} className="grid grid-cols-3 gap-2 text-xs">
              {([[d.count,d.hit],[d.base,d.total],[d.rate,d.title+" %"]] as const).map(([key,label])=>{
                const auto=key===d.rate && hasPair;
                return <label key={key} className="min-w-0">{label}
                  <input type="number" min={0} step={key===d.rate?"any":1} max={key===d.rate?100:undefined}
                    className="input-refined mt-1 w-full h-11 px-3.5 text-base font-bold tabular-nums read-only:bg-(--surface-subtle)" readOnly={auto}
                    aria-label={label} value={auto?rate:metricsForm[key]} placeholder={auto && metricsForm[d.base]==="0"?"无机会":"待补录"}
                    onChange={e=>setMetricsForm({...metricsForm,[d.rate]:"",[key]:e.target.value})}/>
                </label>;
              })}
            </fieldset>;
          })}
          {err && <p role="alert" className="text-xs text-(--danger-text)">{err}</p>}
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">客诉摘要</label>
            <input
              value={metricsForm.complaintSummary}
              onChange={(e) => setMetricsForm({ ...metricsForm, complaintSummary: e.target.value })}
              placeholder="有客诉时必填，如：家长反馈课堂节奏偏快/已回访沟通安抚..."
              className="input-refined w-full px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">反馈摘要</label>
            <textarea
              rows={2}
              value={metricsForm.parentFeedback}
              onChange={(e) => setMetricsForm({ ...metricsForm, parentFeedback: e.target.value })}
              className="input-refined w-full px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowMetricsModal(false)}
              className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              保存月度数据
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 删除误录月度数据确认 Modal */}
      <ModalPortal
        open={Boolean(deleteMetricsTarget)}
        onClose={() => setDeleteMetricsTarget(null)}
        maxWidth="max-w-md"
      >
        {deleteMetricsTarget && (
          <div className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text)">确认删除月度业务数据？</h2>
            <div className="p-3 rounded-xl surface-subtle border border-(--border-subtle) text-xs text-secondary">
              即将删除 {teacher.name} 的 <strong>{deleteMetricsTarget.period}</strong> 月度数据
              （体验转化 {displayRate(deleteMetricsTarget,measures[0])} · 续班 {displayRate(deleteMetricsTarget,measures[1])} ·
              客诉 {deleteMetricsTarget.teachingComplaints ?? "—"} 教学 / {deleteMetricsTarget.serviceComplaints ?? "—"} 服务）。
              该操作仅用于误录删除，删除后不可恢复，操作将记入系统日志。
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteMetricsTarget(null)}
                className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleDeleteMetrics}
                className="px-5 py-2 rounded-xl bg-(--danger-color) hover:opacity-90 text-white text-sm font-semibold cursor-pointer"
              >
                确认删除
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* 修订带教记录 Modal */}
      <ModalPortal open={Boolean(editLogTarget)} onClose={() => { if (!editLogSubmitting) setEditLogTarget(null); }}>
        {editLogTarget && (
          <form onSubmit={handleEditLogSubmit} className="space-y-4">
            <div className="flex items-center gap-1.5">
              <h2 className="text-lg font-extrabold text-(--page-text)">修订带教记录：{teacher.name}</h2>
              <InfoTip
                label="修订说明"
                content="本人提交后 24 小时内可自行修订，超时需总监/教管经理处理。"
              />
            </div>
            <div className="text-xs text-secondary">
              {editLogTarget.logType} · 原提交人：{editLogTarget.authorName} · {editLogTarget.logDate}
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block font-semibold text-secondary mb-1">课级</label>
                <select
                  value={editLogForm.courseLevel}
                  onChange={(e) => setEditLogForm({ ...editLogForm, courseLevel: e.target.value })}
                  className="select-refined w-full px-2 py-2"
                >
                  {["体验课", "S1", "S2", "L1", "常规课"].map((lv) => (
                    <option key={lv} value={lv}>{lv}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">评分</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editLogForm.score}
                  onChange={(e) => setEditLogForm({ ...editLogForm, score: e.target.value })}
                  className="input-refined w-full px-2 py-2 font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">记录日期</label>
                <input
                  type="date"
                  required
                  value={editLogForm.logDate}
                  onChange={(e) => setEditLogForm({ ...editLogForm, logDate: e.target.value })}
                  className="input-refined w-full px-2 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block font-semibold text-secondary mb-1">问题跟进</label>
                <select
                  value={editLogForm.prevIssueImproved}
                  onChange={(e) =>
                    setEditLogForm({ ...editLogForm, prevIssueImproved: e.target.value })
                  }
                  className="select-refined w-full px-2 py-2"
                >
                  <option value="">首次记录 / 不适用</option>
                  <option value="明显改善">明显改善</option>
                  <option value="部分改善">部分改善</option>
                  <option value="仍需跟进">仍需跟进</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">协助需求</label>
                <select
                  value={editLogForm.assistType}
                  onChange={(e) => setEditLogForm({ ...editLogForm, assistType: e.target.value })}
                  className="select-refined w-full px-2 py-2"
                >
                  <option value="">无需协助（正常带教推进）</option>
                  {MENTOR_ASSIST_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">优势亮点</label>
              <textarea
                rows={2}
                required
                value={editLogForm.strengths}
                onChange={(e) => setEditLogForm({ ...editLogForm, strengths: e.target.value })}
                className="input-refined w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">待改进项</label>
              <textarea
                rows={2}
                required
                value={editLogForm.improvements}
                onChange={(e) => setEditLogForm({ ...editLogForm, improvements: e.target.value })}
                className="input-refined w-full px-3 py-2 text-xs"
              />
            </div>
            {editLogErr && (
              <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                {editLogErr}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={editLogSubmitting}
                onClick={() => setEditLogTarget(null)}
                className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={editLogSubmitting}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {editLogSubmitting ? "正在保存…" : "保存修订"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {/* 删除带教记录确认 Modal */}
      <ModalPortal
        open={Boolean(deleteLogTarget)}
        onClose={() => setDeleteLogTarget(null)}
        maxWidth="max-w-md"
      >
        {deleteLogTarget && (
          <div className="space-y-4">
            <h2 className="text-lg font-extrabold text-(--page-text)">确认删除该带教记录？</h2>
            <div className="p-3 rounded-xl surface-subtle border border-(--border-subtle) text-xs text-secondary">
              即将删除 {teacher.name} 的「{deleteLogTarget.logType}」
              （{deleteLogTarget.logDate} · 提交人：{deleteLogTarget.authorName}），删除后不可恢复，操作将记入系统日志。
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteLogTarget(null)}
                className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleDeleteLog}
                className="px-5 py-2 rounded-xl bg-(--danger-color) hover:opacity-90 text-white text-sm font-semibold cursor-pointer"
              >
                确认删除
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* 修改离职原因/日期 Modal */}
      <ModalPortal open={showUpdateChurn} onClose={() => { if (!updateChurnSubmitting) setShowUpdateChurn(false); }}>
        <form onSubmit={handleUpdateChurn} className="space-y-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-lg font-extrabold text-(--page-text)">修改离职归档：{teacher.name}</h2>
            <InfoTip
              label="修改说明"
              content="保存后将按新离职日期重算在职时长、离职窗口并联动更新新师当前阶段。"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">离职日期</label>
              <input
                type="date"
                required
                min={teacher.churnRecord?.onboardDate || teacher.onboardDate || undefined}
                max={businessDate()}
                value={updateChurnForm.leaveDate}
                onChange={(e) => setUpdateChurnForm({ ...updateChurnForm, leaveDate: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">离职类别</label>
              <select
                value={updateChurnForm.leaveCategory}
                onChange={(e) =>
                  setUpdateChurnForm({ ...updateChurnForm, leaveCategory: e.target.value })
                }
                className="select-refined w-full px-3 py-2"
              >
                <option value="主动离职">主动离职</option>
                <option value="被动离职">被动离职</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">一级归因</label>
              <select
                value={updateChurnForm.leaveReasonPrimary}
                onChange={(e) => {
                  const p = e.target.value;
                  const subs = LEAVE_REASON_TAXONOMY[p] || ["其他"];
                  setUpdateChurnForm({
                    ...updateChurnForm,
                    leaveReasonPrimary: p,
                    leaveReasonSecondary: subs[0],
                  });
                }}
                className="select-refined w-full px-3 py-2"
              >
                {Object.keys(LEAVE_REASON_TAXONOMY).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">二级原因</label>
              <select
                value={updateChurnForm.leaveReasonSecondary}
                onChange={(e) =>
                  setUpdateChurnForm({
                    ...updateChurnForm,
                    leaveReasonSecondary: e.target.value,
                  })
                }
                className="select-refined w-full px-3 py-2"
              >
                {(LEAVE_REASON_TAXONOMY[updateChurnForm.leaveReasonPrimary] || ["其他"]).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">补充原因</label>
            <input
              value={updateChurnForm.rawReason}
              onChange={(e) => setUpdateChurnForm({ ...updateChurnForm, rawReason: e.target.value })}
              className="input-refined w-full px-3 py-2 text-sm"
              placeholder="可选，如：回老家发展 / 通勤超 1.5 小时"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">访谈备注</label>
            <textarea
              rows={2}
              value={updateChurnForm.notes}
              onChange={(e) => setUpdateChurnForm({ ...updateChurnForm, notes: e.target.value })}
              className="input-refined w-full px-3 py-2 text-sm"
            />
          </div>
          {updateChurnErr && (
            <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
              {updateChurnErr}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={updateChurnSubmitting}
              onClick={() => setShowUpdateChurn(false)}
              className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={updateChurnSubmitting}
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {updateChurnSubmitting ? "正在保存…" : "保存修改"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 撤销离职并恢复账号 Modal */}
      <ModalPortal open={showRevertChurn} onClose={() => { if (!revertingChurn) setShowRevertChurn(false); }} maxWidth="max-w-md">
        <form onSubmit={handleRevertChurn} className="space-y-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-lg font-extrabold text-(--page-text)">撤销离职并恢复账号：{teacher.name}</h2>
            <InfoTip
              label="撤销说明"
              content={
                revertChurnForm.restoreStage !== "独立阶段"
                  ? "撤销将移除这条离职记录，并启用已关联的新师账号。请确认恢复阶段。原导师能继续带教时保留原安排；若已满员或暂时无法带教，新师先恢复在岗，再由导师主管安排。原有带教记录保留。"
                  : "撤销将移除这条离职记录，并启用已关联的新师账号。请确认恢复阶段。"
              }
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">恢复至阶段 *</label>
            <select
              disabled={revertingChurn}
              value={revertChurnForm.restoreStage}
              onChange={(e) =>
                setRevertChurnForm({ ...revertChurnForm, restoreStage: e.target.value })
              }
              className="select-refined w-full px-3 py-2 text-sm"
            >
              {teacher.hasActiveCamp && <option value="岗前培训中">岗前培训中（仍在营）</option>}
              <option value="项目试用期">项目试用期（继续带教观察）</option>
              <option value="独立阶段">独立阶段（已转正状态）</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1">撤销原因 *</label>
            <textarea
              rows={3}
              required
              disabled={revertingChurn}
              value={revertChurnForm.reason}
              onChange={(e) => setRevertChurnForm({ ...revertChurnForm, reason: e.target.value })}
              className="input-refined w-full px-3 py-2 text-sm"
              placeholder="如：离职登记误操作 / 当事人撤回离职申请并返岗..."
            />
          </div>
          {revertError && <div role="alert" className="surface-danger-soft p-3 rounded-xl border text-xs">{revertError}</div>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              disabled={revertingChurn}
              type="button"
              onClick={() => setShowRevertChurn(false)}
              className="px-4 py-2 rounded-xl border border-(--border-subtle) text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              disabled={revertingChurn}
              type="submit"
              className="px-5 py-2 rounded-xl btn-primary-glow text-sm font-semibold cursor-pointer"
            >
              {revertingChurn ? "正在恢复…" : "确认撤销离职"}
            </button>
          </div>
        </form>
      </ModalPortal>
      {!ownProfile && (
        <>
          <CandidateEvalBriefModal
            open={showEvalBriefModal}
            onClose={() => setShowEvalBriefModal(false)}
            teacher={teacher}
            extras={evalExtras}
            showSensitiveGpi={showSensitive}
            onOpenExtrasDrawer={
              evalExtrasCanEdit
                ? () => {
                    setShowEvalBriefModal(false);
                    setShowEvalExtrasDrawer(true);
                  }
                : undefined
            }
            onTogglePreOfferCheck={evalExtrasCanEdit ? handleTogglePreOfferCheck : undefined}
          />
          <TeacherEvalExtrasDrawer
            open={showEvalExtrasDrawer}
            onClose={() => setShowEvalExtrasDrawer(false)}
            teacherId={teacher.id}
            teacherName={teacher.name}
            initialExtras={evalExtras}
            defaultPreOfferChecks={defaultPreOfferChecks}
            canEdit={evalExtrasCanEdit}
            onSaved={(saved) => setEvalExtras(saved)}
          />
        </>
      )}
    </PageWrapper>
  );
}
