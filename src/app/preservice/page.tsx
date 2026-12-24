"use client";
import { subjects, plans, columns, endFor, validateList } from "@/lib/training-intake";

import { useWorkItemNavigation } from "@/components/useWorkItemNavigation";


import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PeriodSearch, PeriodTabs } from "./CohortFilter";
import { batchChanges, findPeriods, reflectionScope, rulesLocked, type PeriodStatus } from "./cohort-filter";
import { filterCohortsByProject } from "@/lib/cohort-picker";
import {
  applyBatchScoreFill,
  buildPreserviceExportRows,
  pickDefaultPreserviceCohortId,
  type CohortLikeWithThreshold,
} from "@/lib/preservice-ops";
import {
  applyTrainerEvalLevel,
  extractTrainerEvalLevel,
  summarizeMissingReadiness,
  TRAINER_QUICK_LEVELS,
  type PreserviceReadiness,
  type ReadinessKey,
  type TrainerQuickLevel,
} from "@/lib/preservice-readiness";
import { calcFiscalQuarter } from "@/lib/domain";
import { RemoveBatchDialog } from "./components/RemoveBatchDialog";
import { CohortStatusDialog } from "./CohortStatusDialog";
import { TrainerAssignments, type Roster } from "./TrainerAssignments";
import { primaryLabel, reflectionDay, useTrainerRead } from "./useTrainerRead";
import { CohortBadge, GroupHeader, ProjectBadge, useScopedFilters } from "@/components/ui/ScopeBadges";
import { groupByCohort, groupByProject, type CohortGroup } from "@/lib/project-cohort";
import { displayStageLabel } from "@/lib/ui-copy";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  ArrowRightLeft,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Download,
  Edit3,
  Eraser,
  Hourglass,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { useAuth, IssueActivationButton } from "@/components/AuthContext";
import { useProjectScope } from "@/components/ProjectScopeContext";
import { ContextualImportModal } from "@/components/ContextualImportModal";
import { allowedImportKinds } from "@/lib/rbac";
import { downloadSheetsAsXlsx } from "@/lib/excel-download";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import {
  BentoCard,
  EmptyState,
  InfoTip,
  SegmentedTabs,
  ScoreStepper,
  SelectField,
  SlideDrawer,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import type { TrainingRosterRow } from "@/lib/preservice-roster";
import {
  CompactScopeInline,
  FilterToolbar,
  StandardListPage,
  TablePaginationFooter,
} from "@/components/ui/StandardListPage";
import {
  DEFAULT_STANDARD_TEMPLATE_ITEMS,
  PRESERVICE_FOCUS_TAGS,
  PROJECTS,
  PreServiceTemplateItem,
  calcDynamicPreServicePoints,
  parsePreServiceTemplateItems,
  parseStringListJson,
} from "@/lib/domain";
import {
  BatchListView,
  type BatchListRow,
} from "./components/BatchListView";
import {
  BatchWorkspaceHeader,
  type WorkspaceTabOption,
} from "./components/BatchWorkspaceHeader";

interface TemplateItem {
  id: string;
  updatedAt: string;
  name: string;
  description: string;
  hasOpening: boolean;
  passMode: "points" | "none";
  pointsThreshold: number;
  items: PreServiceTemplateItem[];
  isDefault: boolean;
  isActive: boolean;
  _count?: { cohorts: number };
}

interface CohortItem {
  id: string;
  name: string;
  businessLine: string;
  startDate: string;
  endDate: string;
  drawLocked?: boolean;
  rulesProtected?: boolean;
  pointsThreshold: number;
  status: string;
  mode: "multi" | "single";
  projects: string[];
  opsOwnerName: string;
  leadTrainers: string[];
  templateId: string | null;
  template: TemplateItem | null;
  _count?: { teachers: number; enrollments: number };
}

type ClosedItem = { id:string; cohortId:string; cohortName:string; mine:boolean; kind:"心得"|"请假"; project:string };

interface ScoreRow {
  templateOnly:string[];
  currentScores:boolean;
  teacherId: string;
  candidateCode: string;
  name: string;
  project: string;
  stage: string;
  trainingRound: number;
  cohortId: string | null;
  enrollmentId: string | null;
  readiness: PreserviceReadiness;
  specialExamOverride: boolean;
  scores: Record<string, number>;
  totalPoints: number;
  subjectTestScore: number | "";
  trainerStageEval: string;
  trainerAttitudeEval: string;
  trainerSocialEval: string;
  first4WeeksFocus: string;
  focusTags: string[];
  examCount: number;
}

interface PendingCandidate {
  id: string;
  candidateCode: string;
  name: string;
  project: string;
  stage: string;
  trainingRound: number;
  university: string;
  schoolTag: string;
  targetCampus?: string;
  finalDecisionNote?: string;
  admissionApprovals?: Array<{
    gate: string;
    decision: string;
    comment: string;
    actorName: string;
  }>;
}

interface SubmissionItem {
  enrollmentVerified?:boolean;
  id: string;
  teacherId: string;
  courseTitle: string;
  dayLabel: string;
  content: string;
  reviewerComment: string;
  reviewedBy: string;
  reviewedAt: string | null;
  createdAt: string;
  enrollmentId?: string | null;
  teacher: { id: string; name: string; project: string; cohortName?: string };
}

interface LeaveItem {
  enrollmentVerified?:boolean;
  id: string;
  teacherId: string;
  leaveDate: string;
  reason: string;
  proofNote: string;
  status: string;
  reviewerName: string;
  reviewerNote: string;
  createdAt: string;
  teacher: { id: string; name: string; project: string };
}

interface ExamDirectoryTeacher {
  id: string;
  name: string;
  project: string;
  stage: string;
  cohortId?: string | null;
  finalDecisionStatus?: string;
  drawGroup?: string;
  drawOrder?: number | null;
  pendingTransferProject?: string | null;
  blindReviewLocked?: boolean;
  enrollments?: Array<{ cohortId?: string; round?: number; status?: string }>;
  examEntry?: { eligible?: boolean; points?: number; hasCurrentScore?: boolean };
  finalExams?: Array<{
    id?: string;
    result?: string;
    grade?: string;
    isCurrent?: boolean;
    countsForAdmission?: boolean;
    masked?: boolean;
    judgeName?: string;
  }>;
}

const PRESERVICE_PROGRESS_STAGES = [
  "职前培训中",
  "职前淘汰",
  "二培待分班",
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
  "已放弃入职",
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  "短期离职",
  "常规离职",
  "试用期淘汰",
];
const PRESERVICE_COMPLETED_STAGES = new Set([
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
  "岗前培训中",
  "项目试用期",
  "独立阶段",
]);

type MainTab = "scoring" | "enrollment" | "inbox" | "final_exam" | "manage";
type EnrollmentStatusFilter = "all" | "active" | "dropped";

const SCORING_PAGE_SIZE = 20;
const ENROLLMENT_PAGE_SIZE = 15;
const INBOX_PAGE_SIZE = 10;

const ENROLLMENT_STATUS_OPTIONS: ReadonlyArray<{
  value: EnrollmentStatusFilter;
  label: string;
}> = [
  { value: "all", label: "全部" },
  { value: "active", label: "在训中" },
  { value: "dropped", label: "未通过" },
];

/** 心得审阅暖心话术：一键填入回复草稿，帮助培训师快速给出有温度的回应 */
const REFLECTION_REPLY_STARTERS = [
  "观察很细致，继续保持这份课堂敏锐度！",
  "复盘思路很清晰，明天试讲可以把这个亮点放大",
  "辛苦啦，有疑问随时课后找培训师一起磨课",
] as const;

/** 请假反馈暖心话术：结论中立，方便配合同意或驳回意见一并使用 */
const LEAVE_REPLY_STARTERS = [
  "已收到请假申请，请提前做好课程资料与工作衔接",
  "请假事由已阅，如有补充说明或补课安排可随时反馈",
] as const;

function parseScores(raw?: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
      }
      return out;
    }
  } catch {
    // ignore
  }
  return {};
}

function reflectionNeedsReview(row: SubmissionItem) {
  return row.reviewedAt === null && row.reviewerComment === "";
}

/** 仅用于展示：把模板里的 Day1/Day2/Day3 转成更口语的「第 1 天」，存储键保持不变。 */
function formatDayHint(day: string): string {
  const matched = /^Day\s*(\d+)$/i.exec(day.trim());
  return matched ? `第 ${Number(matched[1])} 天` : day;
}

const EMPTY_READINESS: PreserviceReadiness = {
  applyForm: false,
  gpi: false,
  material: false,
  applyFormManual: false,
  gpiManual: false,
  materialManual: false,
  readyCount: 0,
  totalCount: 3,
  isComplete: false,
};

const READINESS_CHIPS: ReadonlyArray<{ key: ReadinessKey; mark: string; name: string }> = [
  { key: "applyForm", mark: "表", name: "申请表" },
  { key: "gpi", mark: "测", name: "性格测评" },
  { key: "material", mark: "料", name: "开营物料" },
];

const TRAINER_LEVEL_ACTIVE_CLASS: Record<TrainerQuickLevel, string> = {
  优秀: "surface-growth-soft border-(--growth-border) text-(--growth-text)",
  合格: "surface-brand-soft border-(--brand-soft-border) text-brand",
  不合格: "surface-warm-soft border-(--warm-border) text-(--warm-text)",
};

function ReadinessChips({
  readiness,
  editable,
  onToggle,
}: {
  readiness: PreserviceReadiness;
  editable: boolean;
  onToggle?: (field: ReadinessKey) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {READINESS_CHIPS.map((chip) => {
        const done = readiness[chip.key];
        const title = `${chip.name} · ${done ? "已齐" : "待补"}${editable ? " · 点击切换" : ""}`;
        const tone = done
          ? "surface-growth-soft border-(--growth-border) text-(--growth-text)"
          : "surface-warm-soft border-(--warm-border) text-(--warm-text)";
        const className = `inline-flex h-5 w-5 items-center justify-center rounded-md border text-[10px] font-bold leading-none ${tone}`;
        if (!editable) {
          return (
            <span key={chip.key} title={title} className={className}>
              {chip.mark}
            </span>
          );
        }
        return (
          <button
            key={chip.key}
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={done}
            onClick={() => onToggle?.(chip.key)}
            className={`${className} cursor-pointer transition-opacity hover:opacity-80`}
          >
            {chip.mark}
          </button>
        );
      })}
    </div>
  );
}

function TrainerEvalQuickLevels({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (level: TrainerQuickLevel) => void;
}) {
  const activeLevel = extractTrainerEvalLevel(value);
  return (
    <div className="flex items-center gap-1">
      {TRAINER_QUICK_LEVELS.map((level) => {
        const active = activeLevel === level;
        return (
          <button
            key={level}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(level)}
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              active
                ? TRAINER_LEVEL_ACTIVE_CLASS[level]
                : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
            } ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
          >
            {level}
          </button>
        );
      })}
    </div>
  );
}

function withReadiness(
  base: PreserviceReadiness,
  field: ReadinessKey,
  value: boolean
): PreserviceReadiness {
  const applyForm = field === "applyForm" ? value : base.applyForm;
  const gpi = field === "gpi" ? value : base.gpi;
  const material = field === "material" ? value : base.material;
  const readyCount = Number(applyForm) + Number(gpi) + Number(material);
  return {
    ...base,
    applyForm,
    gpi,
    material,
    applyFormManual: base.applyFormManual || field === "applyForm",
    gpiManual: base.gpiManual || field === "gpi",
    materialManual: base.materialManual || field === "material",
    readyCount,
    isComplete: readyCount === 3,
  };
}

export default function PreServicePage() {
  return <React.Suspense fallback={<p className="p-6 text-sm text-secondary">正在加载工作台…</p>}>
    <PreServiceDesk/>
  </React.Suspense>;
}

function PreServiceDesk() {
  const { user, can, hasRole } = useAuth();
  const canScore = can("score_preservice");
  const canExport = can("export_reports");
  const canToggleReadiness = user ? can("manage_cohorts") || can("manage_teachers") : false;
  const [exporting, setExporting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "cohort" | "template"; id: string; name: string } | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deleteBusy = useRef(false);
  const [activeTab, setActiveTab] = useState<MainTab>("scoring");
  const { params: taskParams, visitKey } = useWorkItemNavigation();
  const [removalId,setRemovalId] = useState("");
  const [managingBatches, setManagingBatches] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState("");
  const requestedTab = taskParams.get("tab");
  useEffect(() => {
    if (requestedTab === "enrollment" && can("manage_cohorts")) setActiveTab("enrollment");
    if (requestedTab === "inbox" && canScore) {
      setActiveTab("inbox");
      setInboxView("recent");
    }
  }, [requestedTab, canScore, can, visitKey]);
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    dirtyIdsRef.current = dirtyIds;
  }, [dirtyIds]);
  const [yearFilter, setYearFilter] = useState("全部");
  const [phaseFilter, setPhaseFilter] = useState("全部");
  const [initialStatus, setInitialStatus] = useState("进行中");
  const [intake, setIntake] = useState<string[][]>([]);
  const [readingList, setReadingList] = useState(false);
  const [detailId, setDetailId] = useState("");
  const [scoreChoice, setScoreChoice] = useState("");
  const [scoringView, setScoringView] = useState<"grid" | "summary">(() =>
    canScore ? "grid" : "summary"
  );
  const scoringViewUserSetRef = useRef(false);
  useEffect(() => {
    if (!scoringViewUserSetRef.current && canScore) {
      setScoringView("grid");
    }
  }, [canScore]);
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [batchFillTarget, setBatchFillTarget] = useState("all_items");
  const [scoringPage, setScoringPage] = useState(1);
  const [importOpen, setImportOpen] = useState(false);
  const [pendingSearch, setPendingSearch] = useState("");
  const [enrollmentSearch, setEnrollmentSearch] = useState("");
  const [enrollmentStatus, setEnrollmentStatus] = useState<EnrollmentStatusFilter>("all");
  const [enrollmentPage, setEnrollmentPage] = useState(1);
  const [recentPendingOnly, setRecentPendingOnly] = useState(false);
  const [recentSearch, setRecentSearch] = useState("");
  const [recentPage, setRecentPage] = useState(1);
  const [leavePendingOnly, setLeavePendingOnly] = useState(false);
  const [leaveSearch, setLeaveSearch] = useState("");
  const [leavePage, setLeavePage] = useState(1);
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [managementStatus, setManagementStatus] = useState<PeriodStatus>("进行中");
  const [managementQuery, setManagementQuery] = useState("");
  const [pageCount, setPageCount] = useState(1);
  const matchingPeriods = useMemo(() => findPeriods(cohorts, managementQuery), [cohorts, managementQuery]);
  const managementPeriods = managementStatus === "全部" ? matchingPeriods :
    matchingPeriods.filter(c => c.status === managementStatus);
  const [inboxView, setInboxView] = useState<"mine" | "recent">("mine");
  const [personalScope, setPersonalScope] = useState<ReturnType<typeof reflectionScope>>(null);
  const { selectedProject: globalProject } = useProjectScope();
  const prevGlobalProjectRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevGlobalProjectRef.current === null) {
      prevGlobalProjectRef.current = globalProject;
      return;
    }
    if (prevGlobalProjectRef.current === globalProject) return;
    prevGlobalProjectRef.current = globalProject;
    setPersonalScope((prev) => (prev ? { ...prev, project: globalProject } : prev));
  }, [globalProject]);
  const shared = useScopedFilters({
    userId: user?.id,
    allowedProjects: projects,
    availableCohortIds: cohorts.map((c) => c.id),
    syncCohort: true,
    allProjectValue: "全部",
    allCohortValue: "全部",
  });
  // 从首页直达个人待办时独立筛选，不继承也不清空档案、分班、终试等页面记住的范围。
  const trainer = hasRole("trainer") && (can("score_preservice") || can("approve_preservice_exception"));
  const showMine = trainer && inboxView === "mine";
  const ownScope = showMine && activeTab === "inbox" ? personalScope : null;
  const { cohortId, project } = ownScope ?? shared;
  const { groupBy } = shared;
  const activeBatch = cohorts.find((c) => c.id === activeBatchId && c.status !== "已归档") ?? null;
  const openCohorts = cohorts.filter(c => c.status === "进行中");
  const scoreCohort = (activeBatchId
    ? cohorts.find((c) => c.id === activeBatchId)
    : undefined)
    ?? openCohorts.find(c => c.id === scoreChoice)
    ?? openCohorts.find(c => c.id === cohortId)
    ?? openCohorts[0];
  const scoreId = scoreCohort?.id ?? "";
  useEffect(() => {
    setSelectedRowIds([]);
    setScoringPage(1);
    setBatchFillTarget("all_items");
  }, [scoreId]);
  const setProject = (value: string) => ownScope
    ? setPersonalScope({ ...ownScope, project: value }) : shared.setProject(value);
  const setCohortId = (value: string) => ownScope
    ? setPersonalScope({ ...ownScope, cohortId: value }) : shared.setCohortId(value);
  const resetScope = () => ownScope
    ? setPersonalScope({project:"全部", cohortId:"全部"}) : shared.resetScope();

  const defaultCohortInitRef = useRef(false);
  const autoPickedCohortRef = useRef<string | null>(null);
  const prevProjectRef = useRef<string | null>(null);

  useEffect(() => {
    if (cohortId === "全部" || cohorts.length === 0) {
      prevProjectRef.current = project;
      return;
    }
    const projectChanged = prevProjectRef.current !== null && prevProjectRef.current !== project;
    prevProjectRef.current = project;
    const hit = cohorts.find((c) => c.id === cohortId);
    if (hit && filterCohortsByProject([hit], project).length === 0) {
      if (!projectChanged && hit.status === "进行中" && autoPickedCohortRef.current === hit.id) {
        return;
      }
      autoPickedCohortRef.current = null;
      setCohortId("全部");
    }
  }, [project, cohortId, cohorts, setCohortId]);

  // 首次加载后默认聚焦当前项目的进行中期次，避免一打开就是大量已结营历史数据。
  useEffect(() => {
    if (defaultCohortInitRef.current || cohorts.length === 0 || !user?.id) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("view") === "my-reflections" || ownScope) {
      defaultCohortInitRef.current = true;
      return;
    }
    if (params.get("cohortId")) {
      defaultCohortInitRef.current = true;
      return;
    }
    const storageKey = `kt_scope_cohort_${user.id}`;
    const saved = window.sessionStorage.getItem(storageKey);
    if (saved && (saved === "全部" || cohorts.some((c) => c.id === saved))) {
      defaultCohortInitRef.current = true;
      return;
    }
    if (cohortId !== "全部") {
      defaultCohortInitRef.current = true;
      return;
    }
    defaultCohortInitRef.current = true;
    const picked = pickDefaultPreserviceCohortId(cohorts, project);
    if (picked !== "全部" && picked !== cohortId) {
      autoPickedCohortRef.current = picked;
      setCohortId(picked);
    }
  }, [cohorts, project, cohortId, ownScope, user?.id, setCohortId]);


  useEffect(() => {
    setScoringPage(1);
    setEnrollmentPage(1);
    setRecentPage(1);
    setLeavePage(1);
  }, [cohortId, project, inboxView]);
  const [rows, setRows] = useState<ScoreRow[]>([]);
  const [trainingMembers, setTrainingMembers] = useState<TrainingRosterRow[]>([]);
  const [overviewTeachers, setOverviewTeachers] = useState<ExamDirectoryTeacher[] | null>(null);
  const [finalExamTeachers, setFinalExamTeachers] = useState<ExamDirectoryTeacher[]>([]);
  const [finalExamLoading, setFinalExamLoading] = useState(false);
  const [finalExamError, setFinalExamError] = useState("");
  const [finalExamDraw, setFinalExamDraw] = useState<{
    drawLocked: boolean;
    status?: string;
    drawLockedAt?: string | null;
  } | null>(null);
  const [finalExamDrawError, setFinalExamDrawError] = useState("");
  const [allPending, setPendingPool] = useState<PendingCandidate[]>([]);
  const [closedPending,setClosedPending] = useState<ClosedItem[]>([]);
  const [original,setOriginal] = useState<ClosedItem|null>(null);
  const [allSubmissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [allLeaves, setLeaveRequests] = useState<LeaveItem[]>([]);
  const [submissionsTotal, setSubmissionsTotal] = useState(0);
  const [leaveRequestsTotal, setLeaveRequestsTotal] = useState(0);
  const [checkedIds, setSelectedPendingIds] = useState<string[]>([]);
  const matchesProject = (item: { project: string }) => project === "全部" || item.project === project;
  const pendingPool = allPending.filter(matchesProject);
  const selectedPendingIds = checkedIds.filter((id) => pendingPool.some((p) => p.id === id));
  const submissions = allSubmissions.filter((s) => matchesProject(s.teacher));
  const leaveRequests = allLeaves.filter((l) => matchesProject(l.teacher));
  const [enrollCohortId, setEnrollCohortId] = useState("");
  const [createdAccounts, setCreatedAccounts] = useState<
    Array<{ name: string; username: string }>
  >([]);

  const [savingReview, setSavingReview] = useState("");
  const reviewKey = (s: SubmissionItem) => JSON.stringify([s.id,s.reviewedAt,s.reviewerComment]);
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [leaveNotes, setLeaveNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Action modal (transfer_cohort / drop_out / mark_noshow / override_exam_entry / eliminate)
  const [actionModal, setActionModal] = useState<{
    type: "transfer_cohort" | "drop_out" | "override_exam_entry" | "mark_noshow" | "eliminate_below_threshold";
    teacherId: string;
    name: string;
    teacherIds?: string[];
  } | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [transferTargetCohortId, setTransferTargetCohortId] = useState("");
  const [actionSubmitting, setActionSubmitting] = useState(false);

  // Cohort create/edit modal
  const [cohortModalOpen, setCohortModalOpen] = useState(false);
  const [editingCohort, setEditingCohort] = useState<CohortItem | null>(null);
  const editingCohortId = editingCohort?.id;
  const frozenRules = !!editingCohort && rulesLocked(editingCohort);
  const [cohortError, setCohortError] = useState("");
  const [savingCohort, setSavingCohort] = useState(false);
  const [cohortForm, setCohortForm] = useState({
    name: "",
    businessLine: "素养四项目",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    mode: "multi" as "multi" | "single",
    projects: ["双语故事", "宝贝素养"] as string[],
    opsOwnerName: "",
    leadTrainersText: "",
    templateId: "",
    pointsThreshold: 50,
  });

  // Template create/edit modal
  const [copyTemplateFrom, setCopyTemplateFrom] = useState<TemplateItem | null>(null);
  const [templateRevision, setTemplateRevision] = useState("");
  const [templateError, setTemplateError] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const templateBusy = useRef(false);
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplForm, setTplForm] = useState({
    name: "",
    description: "",
    hasOpening: true,
    passMode: "points" as "points" | "none",
    pointsThreshold: 50,
    items: [...DEFAULT_STANDARD_TEMPLATE_ITEMS] as PreServiceTemplateItem[],
  });

  const canManageCohort = can("manage_cohorts");
  const canManageTemplates = can("manage_preservice_templates");
  const canException = can("approve_preservice_exception");
  const canImportCandidates = allowedImportKinds(can).includes("candidates");
  const batchSwitchLocked = saving || dirtyIds.size > 0;
  const batchSwitchHint = dirtyIds.size > 0
    ? "先保存或放弃修改后再切换批次"
    : saving
      ? "正在保存评分"
      : undefined;

  const enterBatch = (batchId: string) => {
    if (!cohorts.some((cohort) => cohort.id === batchId)) return;
    setActiveBatchId(batchId);
    setScoreChoice(batchId);
    shared.setCohortId(batchId);
    setPersonalScope((prev) => (prev ? { ...prev, cohortId: batchId } : prev));
    setSelectedRowIds([]);
    setDetailId("");
  };

  const leaveWorkspace = () => {
    if (batchSwitchLocked) return;
    setActiveBatchId("");
    shared.setCohortId("全部");
    setPersonalScope((prev) => (prev ? { ...prev, cohortId: "全部" } : prev));
    setSelectedRowIds([]);
    setDetailId("");
  };

  const switchWorkspaceBatch = (batchId: string) => {
    if (batchSwitchLocked || batchId === activeBatchId) return;
    enterBatch(batchId);
  };

  const requestedCohortId = taskParams.get("cohortId") || "";
  const appliedDeepLinkRef = useRef("");
  useEffect(() => {
    if (!requestedCohortId || appliedDeepLinkRef.current === requestedCohortId) return;
    const target = cohorts.find((cohort) => cohort.id === requestedCohortId);
    if (!target) return;
    appliedDeepLinkRef.current = requestedCohortId;
    enterBatch(target.id);
  }, [requestedCohortId, cohorts]);

  const canSeeRoster = trainer || (canManageCohort && hasRole(
    "training_lead", "training_specialist", "director", "teaching_center_mgr",
  ));
  const [rosterVersion, setRosterVersion] = useState(0);
  const trainerCohort = activeTab === "scoring" ? scoreId : cohortId;
  const rosterScope = JSON.stringify([user?.id, activeTab, trainerCohort, project, rosterVersion]);
  const cohortQuery = !trainerCohort || trainerCohort === "全部" ? "" : "&cohortId=" + encodeURIComponent(trainerCohort);
  const roster = useTrainerRead<Roster>(rosterScope, canSeeRoster
    ? "view=roster" + (activeTab === "manage" ? "" : cohortQuery) : null);
  const visibleMembers = activeTab === "manage" || activeTab === "scoring"
    ? roster.data?.rows ?? [] : (roster.data?.rows ?? []).filter(matchesProject);
  const byTeacher = new Map(visibleMembers.map(m => [m.teacherId, m]));
  const primaryFor = (row: ScoreRow | SubmissionItem) => {
    const member = byTeacher.get(row.teacherId);
    if ("stage" in row) {
      if (row.stage !== "职前培训中" || row.teacherId === user?.teacherProfileId || !roster.data) return null;
      if (!member || member.cohortId !== row.cohortId || member.round !== row.trainingRound) {
        return <span className="block text-xs">本期培训师：报名待核对</span>;
      }
    } else if (!member || member.enrollmentId !== row.enrollmentId) return null;
    return <span className="block text-xs wrap-anywhere">本期培训师：{primaryLabel(member)}
      {member.isMine && <strong className="ml-1 text-brand">我负责</strong>}</span>;
  };

  const [minePage, setMinePage] = useState(1);
  const mine = useTrainerRead<{
    total: number; assignedCount: number; page: number; pageSize: number; submissions: SubmissionItem[];
  }>(user?.id || "", showMine && activeTab === "inbox"
    ? "view=mine" + cohortQuery + (project === "全部" ? "" : "&project=" + encodeURIComponent(project)) +
      "&page=" + minePage + "&pageSize=20" : null);
  const shownSubmissions = showMine ? mine.data?.submissions ?? [] : submissions;
  const minePages = mine.data ? Math.max(1, Math.ceil(mine.data.total / mine.data.pageSize)) : 1;
  useEffect(() => { setMinePage(1); }, [user?.id, cohortId, project, activeTab, inboxView]);
  useEffect(() => {
    if (mine.data && minePage > minePages) setMinePage(minePages);
  }, [mine.data, minePage, minePages]);
  useEffect(() => {
    const linkScope = trainer ? reflectionScope(new URLSearchParams(window.location.search)) : null;
    setPersonalScope(linkScope);
    if (linkScope) {
      setActiveTab("inbox");
      setInboxView("mine");
    }
  }, [trainer, user?.id]);

  const requestId = React.useRef(0);
  const selectedCohort = React.useRef(cohortId);
  const load = useCallback((cid: string, refreshRoster = true, preserveDirty = false) => {
    if (cid !== selectedCohort.current) return;
    const request = ++requestId.current;
    Promise.all([
      fetch(`/api/preservice?allParticipants=1${cid !== "全部" ? `&cohortId=${encodeURIComponent(cid)}` : ""}`).then(
        (r) => r.json()
      ),
      fetch("/api/config").then((r) => r.json()),
      fetch("/api/teachers", { cache: "no-store" })
        .then(async (r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([preRes, cfgRes, directoryRes]) => {
      if (request !== requestId.current) return;
      const directoryTeachers = Array.isArray(
        (directoryRes as { teachers?: unknown } | null)?.teachers
      )
        ? ((directoryRes as { teachers: ExamDirectoryTeacher[] }).teachers)
        : null;
      setOverviewTeachers(directoryTeachers);
      setTrainingMembers(preRes.roster ?? []);
      setProjects(Array.isArray(cfgRes.projects) && cfgRes.projects.length ? cfgRes.projects : [...PROJECTS]);
      const cList = (preRes.cohorts || []) as CohortItem[];
      const tList = (preRes.templates || []) as TemplateItem[];
      setCohorts(cList);
      if (refreshRoster) setRosterVersion(version => version + 1);
      setTemplates(tList);
      setClosedPending(preRes.closedPending || []);
      setSubmissions(preRes.submissions || []);
      setLeaveRequests(preRes.leaveRequests || []);
      setSubmissionsTotal(Number(preRes.submissionsTotal) || 0);
      setLeaveRequestsTotal(Number(preRes.leaveRequestsTotal) || 0);
      setPendingPool(preRes.pendingCandidates || []);

      const active = cList.filter((c) => c.status === "进行中");
      setEnrollCohortId(prev => {
        // 旧目标被结营或不再匹配时，不静默把已勾选的学员指向别的一期。
        if (refreshRoster && prev) return active.some(c => c.id === prev) ? prev : "";
        return active.find(c => c.id === cid)?.id || "";
      });

      const rawTeachers = (preRes.teachers || []) as Array<{
        id: string;
        candidateCode: string;
        name: string;
        project: string;
        stage: string;
        trainingRound: number;
        cohortId: string | null;
        activeEnrollmentId?: string | null;
        readiness?: PreserviceReadiness;
        specialExamOverride?: boolean;
        cohort?: { template?: { itemsJson?: string } | null } | null;
        preService: Record<string, unknown> | null;
        enrollments?: Array<{
          id: string;
          cohortId: string;
          round: number;
          scoresJson: string;
          overrideReason?:string;
          totalPoints: number;
          subjectTestScore: number | null;
          focusTagsJson: string;
          first4WeeksFocus: string;
          trainerStageEval: string;
          trainerAttitudeEval: string;
          trainerSocialEval: string;
        }>;
        finalExams?: Array<{ round: number }>;
      }>;

      const campTeachers = rawTeachers.filter((t) =>
        ["职前培训中", "职前淘汰"].includes(t.stage)
      );

      const mappedRows: ScoreRow[] = campTeachers.map((t) => {
        const curRound = t.trainingRound || 1;
        const activeEnr = t.enrollments?.find(e => e.round === curRound && e.cohortId === t.cohortId);
        const p = (!activeEnr && curRound === 1 && !t.enrollments?.length ? t.preService || {} : {}) as Record<string, unknown>;
        const tplItems = t.cohort?.template?.itemsJson
          ? parsePreServiceTemplateItems(t.cohort.template.itemsJson, DEFAULT_STANDARD_TEMPLATE_ITEMS)
          : DEFAULT_STANDARD_TEMPLATE_ITEMS;

        const enrScores = parseScores(activeEnr?.scoresJson);
        const mergedScores: Record<string, number> = { ...enrScores };
        for (const item of tplItems) {
          const legacy = p[item.code];
          if (typeof legacy === "number") mergedScores[item.code] = legacy;
        }

        return {
          teacherId: t.id,
          candidateCode: t.candidateCode,
          name: t.name,
          project: t.project,
          stage: t.stage,
          trainingRound: curRound,
          cohortId: t.cohortId,
          enrollmentId: t.activeEnrollmentId ?? activeEnr?.id ?? null,
          readiness: t.readiness ?? EMPTY_READINESS,
          specialExamOverride: Boolean(t.specialExamOverride && activeEnr?.overrideReason?.trim()),
          currentScores: !!activeEnr && tplItems.length > 0 && tplItems.every(item => enrScores[item.code] !== undefined),
          scores: mergedScores,
          templateOnly:tplItems.filter(item => enrScores[item.code] === undefined && typeof p[item.code] !== "number").map(item => item.code),
          totalPoints: activeEnr?.totalPoints ?? Number(p.totalPoints ?? 0),
          subjectTestScore:
            typeof (activeEnr?.subjectTestScore ?? p.subjectTestScore) === "number"
              ? ((activeEnr?.subjectTestScore ?? p.subjectTestScore) as number)
              : "",
          trainerStageEval: String(activeEnr?.trainerStageEval ?? p.trainerStageEval ?? ""),
          trainerAttitudeEval: String(activeEnr?.trainerAttitudeEval ?? p.trainerAttitudeEval ?? ""),
          trainerSocialEval: String(activeEnr?.trainerSocialEval ?? p.trainerSocialEval ?? ""),
          first4WeeksFocus: String(activeEnr?.first4WeeksFocus ?? p.first4WeeksFocus ?? ""),
          focusTags: parseStringListJson(
            activeEnr?.focusTagsJson ?? (p.focusTagsJson as string | undefined)
          ),
          examCount: (t.finalExams || []).filter((ex) => ex.round === curRound).length,
        };
      });

      if (preserveDirty) {
        setRows((prev) => {
          const prevMap = new Map(prev.map((r) => [r.teacherId, r]));
          return mappedRows.map((row) =>
            dirtyIdsRef.current.has(row.teacherId) && row.stage === "职前培训中"
              ? (prevMap.get(row.teacherId) ?? row)
              : row
          );
        });
      } else {
        dirtyIdsRef.current = new Set();
        setDirtyIds(new Set());
        setRows(mappedRows);
      }
    }).catch(() => {
      if (request === requestId.current) {
        setErr("加载训练营数据失败，请刷新重试");
      }
    });
  }, []);

  useEffect(() => {
    selectedCohort.current = cohortId;
    setEnrollCohortId("");
    setSelectedPendingIds([]);
    setDirtyIds(new Set());
    setSelectedRowIds([]);
    setScoringPage(1);
    setEnrollmentPage(1);
    setRecentPage(1);
    setLeavePage(1);
    load(cohortId, false);
  }, [cohortId, load]);

  const canDrawFinalExam = can("draw_final_exam");
  useEffect(() => {
    if (activeTab !== "final_exam") return;
    let cancelled = false;
    const query = cohortId !== "全部" ? `?cohortId=${encodeURIComponent(cohortId)}` : "";
    setFinalExamLoading(true);
    setFinalExamError("");
    setFinalExamDrawError("");
    fetch(`/api/teachers${query}`, { cache: "no-store", signal: AbortSignal.timeout(20000) })
      .then(async (res) => {
        if (!res.ok) throw new Error("teachers");
        return res.json();
      })
      .then((payload: { teachers?: ExamDirectoryTeacher[] }) => {
        if (cancelled) return;
        setFinalExamTeachers(Array.isArray(payload.teachers) ? payload.teachers : []);
      })
      .catch(() => {
        if (cancelled) return;
        setFinalExamTeachers([]);
        setFinalExamError("暂时无法读取本批次学员的终试数据，请稍后重试。");
      })
      .finally(() => {
        if (!cancelled) setFinalExamLoading(false);
      });

    if (canDrawFinalExam && cohortId !== "全部") {
      fetch(`/api/final-exam?cohortId=${encodeURIComponent(cohortId)}`, { cache: "no-store" })
        .then(async (res) => {
          if (!res.ok) throw new Error("draw");
          return res.json();
        })
        .then((payload: { drawLocked?: boolean; status?: string; drawLockedAt?: string | null }) => {
          if (cancelled) return;
          setFinalExamDraw({
            drawLocked: Boolean(payload.drawLocked),
            status: payload.status,
            drawLockedAt: payload.drawLockedAt ?? null,
          });
        })
        .catch(() => {
          if (cancelled) return;
          setFinalExamDraw(null);
          setFinalExamDrawError("暂未读到抽签锁定状态，可前往终试考核页核对。");
        });
    } else {
      setFinalExamDraw(null);
    }
    return () => {
      cancelled = true;
    };
  }, [activeTab, cohortId, project, canDrawFinalExam, rosterVersion]);

  const pendingGroups = new Map<string,{first:ClosedItem;count:number}>();
  for (const item of closedPending) {
    if (showMine && !item.mine) continue;
    const key = JSON.stringify([item.cohortId,item.project,item.kind]);
    const group = pendingGroups.get(key);
    if (group) group.count++;
    else pendingGroups.set(key,{first:item,count:1});
  }
  const inspectPending = (item:ClosedItem) => {
    setOriginal(item);
    setSelectedPendingIds([]);
    setInboxView("recent");
    setActiveTab("inbox");
    shared.setProject(item.project);
    shared.setCohortId(item.cohortId);
    if (item.cohortId === cohortId) load(cohortId,false);
  };
  useEffect(() => {
    if (!original || activeTab !== "inbox" || showMine || original.cohortId !== cohortId) return;
    const target = document.getElementById("review-" + original.id);
    if (!target) return;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"center"});
    setOriginal(null);
  },[activeTab,showMine,original,cohortId,allSubmissions,allLeaves]);

  const activeCohort = activeBatch
    ?? (activeTab === "scoring" ? scoreCohort : cohorts.find((c) => c.id === cohortId) || null);
  const activeTemplateItems: PreServiceTemplateItem[] = useMemo(() => {
    if (activeCohort?.template?.items && activeCohort.template.items.length > 0) {
      return activeCohort.template.items;
    }
    return DEFAULT_STANDARD_TEMPLATE_ITEMS;
  }, [activeCohort]);
  const isNoThresholdMode = activeCohort?.template?.passMode === "none";


  const markDirty = useCallback((teacherId: string) => {
    setDirtyIds((prev) => {
      if (prev.has(teacherId)) return prev;
      const next = new Set(prev);
      next.add(teacherId);
      return next;
    });
  }, []);

  const markDirtyMany = useCallback((teacherIds: readonly string[]) => {
    if (teacherIds.length === 0) return;
    setDirtyIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const id of teacherIds) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  function scorePayload(row: ScoreRow) {
    // 页面提交整行。显式传空表示清除，其他调用方省略的项目仍保留原分。
    return {...row, scores:{...row.scores, ...Object.fromEntries(row.templateOnly.map(code => [code, null]))}};
  }

  const updateRowScoreById = (
    teacherId: string,
    code: string,
    val: number | "",
    maxScore: number,
    items: PreServiceTemplateItem[] = activeTemplateItems
  ) => {
    if (val !== "" && (!Number.isFinite(val) || val < 0 || val > maxScore)) return;
    markDirty(teacherId);
    setRows((prev) =>
      prev.map((r) => {
        if (r.teacherId !== teacherId) return r;
        const nextScores = { ...r.scores };
        if (val === "") delete nextScores[code];
        else nextScores[code] = val;
        return {
          ...r,
          templateOnly: items.filter(item => nextScores[item.code] === undefined).map(item => item.code),
          currentScores: items.every(item => nextScores[item.code] !== undefined),
          scores: nextScores,
          totalPoints: calcDynamicPreServicePoints(items, nextScores),
        };
      })
    );
  };

  const updateRowScore = (
    idx: number,
    code: string,
    val: number | "",
    maxScore: number,
    items: PreServiceTemplateItem[] = activeTemplateItems
  ) => {
    const target = rows[idx];
    if (!target) return;
    updateRowScoreById(target.teacherId, code, val, maxScore, items);
  };

  const fillFullPointsById = (
    teacherId: string,
    items: PreServiceTemplateItem[] = activeTemplateItems
  ) => {
    markDirty(teacherId);
    setRows((prev) =>
      prev.map((r) => {
        if (r.teacherId !== teacherId) return r;
        const nextScores: Record<string, number> = { ...r.scores };
        for (const item of items) nextScores[item.code] = item.maxScore;
        return {
          ...r,
          templateOnly: [],
          currentScores: true,
          scores: nextScores,
          totalPoints: calcDynamicPreServicePoints(items, nextScores),
        };
      })
    );
  };

  const fillFullPoints = (idx: number, items: PreServiceTemplateItem[] = activeTemplateItems) => {
    const target = rows[idx];
    if (!target) return;
    fillFullPointsById(target.teacherId, items);
  };

  const updateRowField = (idx: number, key: keyof ScoreRow, val: unknown) => {
    const target = rows[idx];
    if (target) markDirty(target.teacherId);
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)));
  };

  const updateSubjectScoreById = (teacherId: string, raw: string) => {
    let next: number | "";
    if (raw.trim() === "") {
      next = "";
    } else {
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) return;
      next = Math.max(0, Math.min(100, parsed));
    }
    markDirty(teacherId);
    setRows((prev) =>
      prev.map((r) => (r.teacherId === teacherId ? { ...r, subjectTestScore: next } : r))
    );
  };

  const toggleRowTag = (idx: number, tag: string) => {
    const target = rows[idx];
    if (target) markDirty(target.teacherId);
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const has = r.focusTags.includes(tag);
        return {
          ...r,
          focusTags: has ? r.focusTags.filter((x) => x !== tag) : [...r.focusTags, tag],
        };
      })
    );
  };

  const toggleReadiness = async (row: ScoreRow, field: ReadinessKey) => {
    if (!canToggleReadiness || !row.enrollmentId) return;
    const previous = row.readiness;
    const value = !previous[field];
    const applyReadiness = (readiness: PreserviceReadiness) => {
      setRows((prev) =>
        prev.map((r) =>
          r.teacherId === row.teacherId ? { ...r, readiness } : r
        )
      );
    };
    applyReadiness(withReadiness(previous, field, value));
    try {
      const response = await fetch("/api/preservice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_readiness",
          teacherId: row.teacherId,
          enrollmentId: row.enrollmentId,
          field,
          value,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: unknown;
        readiness?: PreserviceReadiness;
      };
      if (!response.ok) {
        throw new Error(
          typeof data.error === "string" && data.error
            ? data.error
            : "材料核验状态保存失败，请重试"
        );
      }
      if (data.readiness) applyReadiness(data.readiness);
    } catch (error) {
      applyReadiness(previous);
      setErr(
        error instanceof Error && error.message
          ? error.message
          : "材料核验状态保存失败，请重试"
      );
    }
  };

  const handleGridKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    col: string
  ) => {
    const isDown = e.key === "Enter" || e.key === "ArrowDown";
    const isUp = e.key === "ArrowUp";
    if (!isDown && !isUp) return;
    e.preventDefault();
    const inputs = Array.from(
      document.querySelectorAll<HTMLInputElement>(`[data-grid-col="${col}"]`)
    ).filter((el) => !el.disabled && el.offsetParent !== null);
    const current = inputs.indexOf(e.currentTarget);
    if (current < 0) return;
    const next = inputs[current + (isDown ? 1 : -1)];
    if (next) {
      next.focus();
      next.select();
    }
  };

  const handleSaveAll = async () => {
    const dirtyRows = rows.filter(
      (r) => dirtyIds.has(r.teacherId) && r.stage === "职前培训中"
    );
    if (dirtyRows.length === 0) {
      setMsg("当前没有需要保存的修改");
      return;
    }
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/preservice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: dirtyRows.map(scorePayload) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "保存失败");
      } else {
        setMsg(`已同步保存 ${data.saved} 名在营学员的动态考核积分与带教关注点${data.stale ? "，状态变化跳过 " + data.stale + " 人" : ""}`);
        dirtyIdsRef.current = new Set();
        setDirtyIds(new Set());
        load(cohortId);
      }
    } catch {
      setErr("网络请求失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardChanges = () => {
    dirtyIdsRef.current = new Set();
    setDirtyIds(new Set());
    setSelectedRowIds([]);
    setErr("");
    setMsg("已放弃未保存修改");
    load(cohortId);
  };

  const projectCounts = Object.fromEntries(projects.map((p) => [p, 0]));
  for (const r of rows) projectCounts[r.project] = (projectCounts[r.project] ?? 0) + 1;
  const filteredRows = rows.filter((r) =>
    (cohortId === "全部" || r.cohortId === cohortId) && (project === "全部" || r.project === project)
  );
  const cohortFor = (r: ScoreRow) => cohorts.find((c) => c.id === r.cohortId);
  const cohortMap = new Map<string, CohortLikeWithThreshold>();
  for (const c of cohorts) {
    cohortMap.set(c.id, {
      name: c.name,
      pointsThreshold: c.pointsThreshold,
      template: c.template,
    });
  }
  const rowIsDirect = (r: ScoreRow) => cohortFor(r)?.template?.passMode === "none";
  const rowThreshold = (r: ScoreRow) => cohortFor(r)?.pointsThreshold ?? 0;
  const rowBelowThreshold = (r: ScoreRow) => {
    return (
      r.stage === "职前培训中" &&
      !rowIsDirect(r) && r.currentScores && !r.templateOnly.length &&
      r.totalPoints < rowThreshold(r) &&
      !r.specialExamOverride
    );
  };
  const liveScores = new Map(rows.map(row => [row.teacherId, row]));
  const fiscalYear = (c: CohortItem) => c.startDate ? calcFiscalQuarter(c.startDate).split("Q")[0] : "未设置";
  const fiscalYears = Array.from(new Set(cohorts.map(fiscalYear))).sort().reverse();
  const visibleBatches = cohorts.filter(c => (yearFilter === "全部" || fiscalYear(c) === yearFilter) &&
    (phaseFilter === "全部" ? c.status !== "已归档" : c.status === phaseFilter));
  const batchRows: BatchListRow[] = visibleBatches.map((cohort) => ({
    id: cohort.id,
    fiscalYear: fiscalYear(cohort),
    name: cohort.name,
    dateRange: `${cohort.startDate || "—"} 至 ${cohort.endDate || "—"}`,
    subjects: cohort.projects.join("、") || cohort.businessLine || "—",
    status: cohort.status,
  }));
  const detail = cohorts.find(c => c.id === detailId);
  const batchRoster = trainingMembers.filter(r => r.cohortId === detailId);
  const participantCount = new Set(batchRoster.map(r => r.teacherId)).size;
  const scoringRows = rows.filter(r => r.cohortId === scoreId && r.stage === "职前培训中");
  const missingReadiness = summarizeMissingReadiness(
    scoringRows.map((r) => ({ name: r.name, stage: r.stage, readiness: r.readiness }))
  );
  const scoringTotalPages = Math.max(1, Math.ceil(scoringRows.length / SCORING_PAGE_SIZE));
  const scoringSafePage = Math.min(scoringPage, scoringTotalPages);
  const pagedScoringRows = scoringRows.slice(
    (scoringSafePage - 1) * SCORING_PAGE_SIZE,
    scoringSafePage * SCORING_PAGE_SIZE
  );
  const groupScoringRows = (list: ScoreRow[]): CohortGroup<ScoreRow>[] =>
    groupBy === "project"
      ? groupByProject(list, (r) => r.project, projects)
      : groupBy === "cohort"
        ? groupByCohort(list, cohortFor)
        : [{ key: "all", label: "", items: list }];
  const sections = groupScoringRows(scoringRows);
  const pageSections = groupScoringRows(pagedScoringRows);
  const queue = sections.flatMap((section) => section.items);
  const selectedScoringInCampIds = selectedRowIds.filter((id) =>
    scoringRows.some((r) => r.teacherId === id && r.stage === "职前培训中")
  );
  const pageInCampIds = pagedScoringRows
    .filter((r) => r.stage === "职前培训中")
    .map((r) => r.teacherId);
  const belowSelectedIds = scoringRows
    .filter(
      (r) =>
        r.stage === "职前培训中" &&
        selectedScoringInCampIds.includes(r.teacherId) &&
        rowBelowThreshold(r)
    )
    .map((r) => r.teacherId);
  const fillIds = pagedScoringRows.filter(r => selectedScoringInCampIds.includes(r.teacherId) &&
    cohortFor(r)?.status === "进行中").map(r => r.teacherId);
  const toggleRowSelected = (teacherId: string, checked: boolean) => {
    setSelectedRowIds((prev) =>
      checked ? (prev.includes(teacherId) ? prev : [...prev, teacherId]) : prev.filter((x) => x !== teacherId)
    );
  };

  const togglePageSelection = (checked: boolean) => {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (checked) pageInCampIds.forEach((id) => next.add(id));
      else pageInCampIds.forEach((id) => next.delete(id));
      return [...next];
    });
  };

  const handleBatchFill = () => {
    let codes: string[];
    if (batchFillTarget === "all_items") {
      codes = activeTemplateItems.map((item) => item.code);
    } else if (batchFillTarget === "all_attendance") {
      codes = activeTemplateItems
        .filter((item) => item.category === "出勤" || item.label.includes("出勤"))
        .map((item) => item.code);
    } else {
      codes = [batchFillTarget];
    }
    if (codes.length === 0) {
      setErr("当前模板没有可批量填满的评分项");
      return;
    }
    const targetIds = fillIds;
    if (!targetIds.length) {
      setErr("请在同一评分模板下，勾选本页进行中期次的学员。");
      return;
    }
    const { nextRows, touchedIds } = applyBatchScoreFill(
      rows,
      targetIds,
      codes,
      activeTemplateItems
    );
    if (touchedIds.length === 0) {
      setErr("没有匹配到可填写分数的在训学员");
      return;
    }
    setErr("");
    setRows(nextRows);
    markDirtyMany(touchedIds);
    setMsg(`已填入 ${touchedIds.length} 人分数，点击「保存已改评分」确认保存`);
  };

  const openBelowThresholdModal = () => {
    if (belowSelectedIds.length === 0) return;
    if (belowSelectedIds.some((id) => dirtyIds.has(id))) {
      setErr("选中学员中有尚未保存的积分修改，请先点击「保存已改评分」后再执行未达标结案");
      return;
    }
    setErr("");
    setActionReason("");
    setActionModal({
      type: "eliminate_below_threshold",
      teacherId: belowSelectedIds[0] || "",
      name: `${belowSelectedIds.length} 名未达门槛学员`,
      teacherIds: belowSelectedIds,
    });
  };

  const handleExportScores = async () => {
    if (!canExport || exporting) return;
    const exportRows = buildPreserviceExportRows(scoringRows, cohortMap, activeTemplateItems);
    if (exportRows.length === 0) {
      setErr("当前没有可导出的学员");
      return;
    }
    setExporting(true);
    setErr("");
    setMsg("");
    try {
      const auditRes = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export_preservice",
          targetId: scoreId,
          targetName: activeCohort?.name || "职前训练营全部期次",
          detail: `导出职前训练营成绩表（${exportRows.length} 人）`,
        }),
      });
      if (!auditRes.ok) {
        const auditData = await auditRes.json().catch(() => null);
        setErr(auditData?.error || "记录导出审计失败，已取消导出");
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadSheetsAsXlsx(`${activeCohort?.name || "职前训练营"}_成绩表_${stamp}.xlsx`, [
        { name: "职前成绩", rows: exportRows },
      ]);
      setMsg(`已导出 ${exportRows.length} 名学员的成绩表`);
    } catch {
      setErr("网络请求失败，导出已取消");
    } finally {
      setExporting(false);
    }
  };

  // Navigate in display order, but edit the original row even after a reload.
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [drawerSaving, setDrawerSaving] = useState(false);
  const [drawerErr, setDrawerErr] = useState("");
  const [confirmAction, setConfirmAction] = useState<{
    kind: "clear_scores" | "revert_enroll" | "restore_dropout";
    row: ScoreRow;
    title: string;
    description: string;
    confirmLabel: string;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmErr, setConfirmErr] = useState("");
  useEffect(() => {
    setDrawerErr("");
  }, [drawerId]);
  const position = queue.findIndex((r) => r.teacherId === drawerId);
  const activeRow = queue[position];
  const canEditDrawerRow = Boolean(canScore && activeRow && activeRow.stage === "职前培训中");
  const drawerIdx = rows.indexOf(activeRow);
  const activeRowCohort = activeRow ? cohortFor(activeRow) : null;
  const drawerTemplateItems: PreServiceTemplateItem[] =
    activeRowCohort?.template?.items && activeRowCohort.template.items.length > 0
      ? activeRowCohort.template.items
      : activeTemplateItems;

  const handleDrawerSave = async (opts?: { advance?: boolean }) => {
    if (!activeRow || !canEditDrawerRow) return;
    const row = rows[drawerIdx];
    setSaving(true);
    setDrawerSaving(true);
    setDrawerErr("");
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/preservice", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: [scorePayload(row)] }),
      });
      const data = await res.json();
      if (!res.ok) {
        const message = data.error || "保存失败";
        setDrawerErr(message);
        setErr(message);
        return;
      }
      setMsg(`已保存「${row.name}」的动态考核积分与带教关注点`);
      if (dirtyIdsRef.current.has(row.teacherId)) {
        const nextRef = new Set(dirtyIdsRef.current);
        nextRef.delete(row.teacherId);
        dirtyIdsRef.current = nextRef;
      }
      setDirtyIds((prev) => {
        if (!prev.has(row.teacherId)) return prev;
        const next = new Set(prev);
        next.delete(row.teacherId);
        return next;
      });
      setDrawerId(opts?.advance ? queue[position + 1]?.teacherId ?? null : null);
      load(cohortId, true, true);
    } catch {
      const message = "网络请求失败，请稍后重试";
      setDrawerErr(message);
      setErr(message);
    } finally {
      setSaving(false);
      setDrawerSaving(false);
    }
  };

  const handleClearScores = async (row: ScoreRow): Promise<boolean> => {
    setErr("");
    setDrawerErr("");
    setMsg("");
    try {
      const res = await fetch("/api/preservice", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherId: row.teacherId, action: "clear_scores", cohortId: row.cohortId, trainingRound: row.trainingRound }),
      });
      const d = await res.json();
      if (!res.ok) {
        const message = d.error || "清空失败";
        setConfirmErr(message);
        setDrawerErr(message);
        return false;
      }
      if (dirtyIdsRef.current.has(row.teacherId)) {
        const nextRef = new Set(dirtyIdsRef.current);
        nextRef.delete(row.teacherId);
        dirtyIdsRef.current = nextRef;
      }
      setDirtyIds((prev) => {
        if (!prev.has(row.teacherId)) return prev;
        const next = new Set(prev);
        next.delete(row.teacherId);
        return next;
      });
      setMsg(`已清空「${row.name}」的误录分项，等待重新打分`);
      load(cohortId, true, true);
      return true;
    } catch {
      setConfirmErr("网络请求失败，请稍后重试");
      return false;
    }
  };

  const handleBatchEnroll = async () => {
    if (selectedPendingIds.length === 0 || !enrollCohortId) return;
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/preservice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "batch_enroll",
          teacherIds: selectedPendingIds,
          rounds: Object.fromEntries(pendingPool.map(t => [t.id, t.trainingRound])),
          cohortId: enrollCohortId,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "批量入营失败");
        return;
      }
      setCreatedAccounts(d.createdAccounts || []);
      setSelectedPendingIds([]);
      setCohortId(enrollCohortId);
      window.dispatchEvent(new Event("work-items-changed"));
      setMsg(`「${d.cohortName}」新入营 ${d.enrolled} 人，已在本期 ${d.unchanged} 人，状态变化或无权限跳过 ${d.rejected} 人`);
      if (cohortId === enrollCohortId) load(cohortId);
    } catch {
      setErr("网络请求失败，请稍后重试");
    }
  };

  const handleRevertEnroll = async (row: ScoreRow): Promise<boolean> => {
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/preservice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revert_enroll", teacherId: row.teacherId, sourceCohortId: row.cohortId, trainingRound: row.trainingRound }),
      });
      const d = await res.json();
      if (!res.ok) {
        setConfirmErr(d.error || "撤回入营失败");
        return false;
      }
      setMsg(`已撤回「${row.name}」的入营记录，退回至「${displayStageLabel(d.stage)}」池`);
      load(cohortId);
      return true;
    } catch {
      setConfirmErr("网络请求失败，请稍后重试");
      return false;
    }
  };

  const handleRestoreDropout = async (row: ScoreRow): Promise<boolean> => {
    setErr("");
    setMsg("");
    try {
      const res = await fetch("/api/preservice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_dropout", teacherId: row.teacherId, sourceCohortId: row.cohortId, trainingRound: row.trainingRound }),
      });
      const d = await res.json();
      if (!res.ok) {
        setConfirmErr(d.error || "恢复失败");
        return false;
      }
      setMsg(`已恢复「${row.name}」在训状态（当前阶段：${displayStageLabel(d.stage)}）`);
      load(cohortId);
      return true;
    } catch {
      setConfirmErr("网络请求失败，请稍后重试");
      return false;
    }
  };

  const runConfirmAction = async () => {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmErr("");
    try {
      const ok =
        confirmAction.kind === "clear_scores"
          ? await handleClearScores(confirmAction.row)
          : confirmAction.kind === "revert_enroll"
            ? await handleRevertEnroll(confirmAction.row)
            : await handleRestoreDropout(confirmAction.row);
      if (ok) setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleSubmitRowAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal || actionSubmitting) return;
    const modal = actionModal;
    const isBatchEliminate = modal.type === "eliminate_below_threshold";
    const eliminatedIds = modal.teacherIds ?? [];
    if (isBatchEliminate && eliminatedIds.some((id) => dirtyIds.has(id))) {
      setErr("选中学员中有尚未保存的积分修改，请先点击「保存已改评分」后再执行未达标结案");
      return;
    }
    setActionSubmitting(true);
    setErr("");
    setMsg("");
    try {
      const payload = isBatchEliminate
        ? {
            action: modal.type,
            teacherIds: eliminatedIds,
            sourceCohortId: scoreId,
            reason: actionReason,
          }
        : {
            action: modal.type,
            sourceCohortId: rows.find((r) => r.teacherId === modal.teacherId)?.cohortId,
            trainingRound: rows.find((r) => r.teacherId === modal.teacherId)?.trainingRound,
            teacherId: modal.teacherId,
            reason: actionReason,
            cohortId: transferTargetCohortId,
          };
      const res = await fetch("/api/preservice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "操作失败");
        return;
      }
      setActionModal(null);
      setActionReason("");
      if (isBatchEliminate) {
        setSelectedRowIds((prev) => prev.filter((id) => !eliminatedIds.includes(id)));
        setMsg(`已为 ${d.count ?? eliminatedIds.length} 名学员完成未达标结案`);
      } else {
        setMsg(`已完成「${modal.name}」的训练营状态调整`);
      }
      load(cohortId);
    } catch {
      setErr("网络请求失败，请稍后重试");
    } finally {
      setActionSubmitting(false);
    }
  };

  const applyReplyStarter = (
    setter: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    id: string,
    text: string,
    fallback = ""
  ) => {
    setter((prev) => {
      const cur = (prev[id] ?? fallback).trim();
      if (cur.includes(text)) return prev;
      return { ...prev, [id]: cur ? `${cur}；${text}` : text };
    });
  };

  const handleReviewSubmission = async (entry: SubmissionItem) => {
    const key = reviewKey(entry);
    const reviewerComment = reviewComments[key]?.trim();
    if (savingReview || !reviewerComment || reviewerComment === entry.reviewerComment.trim()) return;
    setErr("");
    setMsg("");
    setSavingReview(entry.id);
    try {
      const res = await fetch("/api/preservice", {
        method:"POST", signal:AbortSignal.timeout(20000),
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({
          action:"review_reflection", id:entry.id, reviewerComment,
          previousComment: entry.reviewerComment, previousReviewedAt: entry.reviewedAt,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.submission?.id !== entry.id) {
        setErr(data.error || "未能保存批注，请核对后重试。");
        return;
      }
      setClosedPending(items => items.filter(item => item.id !== entry.id));
      setSubmissions(rows => rows.map(row => row.id === entry.id ? {...row, ...data.submission} : row));
      setReviewComments(prev => {
        const next = {...prev};
        delete next[key];
        return next;
      });
      mine.reload();
      window.dispatchEvent(new Event("work-items-changed"));
      if (selectedCohort.current === cohortId) {
        setMsg((data.unchanged ? "批注未变化。" : "批注已保存，新师可见。") +
          "点评人：" + (data.submission.reviewedBy || "待核对"));
      }
    } catch {
      setErr("未收到批注保存结果，请刷新核对。");
    } finally {
      setSavingReview("");
    }
  };

  const handleReviewLeave = async (entry: LeaveItem, status: "已批准" | "已驳回") => {
    if (savingReview || entry.status !== "待审批") return;
    setErr("");
    setMsg("");
    setSavingReview(entry.id);
    try {
      const res = await fetch("/api/preservice", {
        method:"POST", signal:AbortSignal.timeout(20000),
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({
          action:"review_leave", id:entry.id, status,
          reviewerNote:leaveNotes[entry.id] ?? entry.reviewerNote ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok || data.leave?.id !== entry.id) {
        setErr(data.error || "请假审批失败，请核对后重试。");
        return;
      }
      setClosedPending(items => items.filter(item => item.id !== entry.id));
      setLeaveRequests(rows => rows.map(row => row.id === entry.id ? {...row, ...data.leave} : row));
      window.dispatchEvent(new Event("work-items-changed"));
      if (selectedCohort.current === cohortId) setMsg("请假申请已处理：" + data.leave.status);
    } catch {
      setErr("未收到处理结果，请刷新核对。");
    } finally {
      setSavingReview("");
    }
  };

  // Cohort Modal Handlers
  const openCreateCohort = () => {
    const defTpl = plans[0];
    setInitialStatus("进行中"); setIntake([]);
    setEditingCohort(null);
    setCohortError("");
    setCohortForm({
      name: "",
      businessLine: "通识",
      startDate: new Date().toISOString().slice(0, 10),
      endDate: endFor(new Date().toISOString().slice(0, 10),defTpl.id),
      mode: "multi",
      projects: [...subjects],
      opsOwnerName: user?.name || "",
      leadTrainersText: "",
      templateId: defTpl?.id || "",
      pointsThreshold: defTpl?.pointsThreshold ?? 50,
    });
    setCohortModalOpen(true);
  };

  const openEditCohort = (c: CohortItem) => {
    setInitialStatus(c.status); setIntake([]);
    setEditingCohort(c);
    setCohortError("");
    setCohortForm({
      name: c.name,
      businessLine: c.businessLine,
      startDate: c.startDate,
      endDate: c.endDate,
      mode: c.mode === "single" ? "single" : "multi",
      projects: [...c.projects],
      opsOwnerName: c.opsOwnerName,
      leadTrainersText: c.leadTrainers.join(", "),
      templateId: c.templateId || "",
      pointsThreshold: c.pointsThreshold,
    });
    setCohortModalOpen(true);
  };

  const downloadIntake = async () => {
    try {
      const { Workbook } = await import("exceljs");
      const book = new Workbook();
      const sheet = book.addWorksheet("通识");
      sheet.columns = columns.map(header => ({header,width:22}));
      sheet.getRow(1).font = {bold:true};
      sheet.views = [{state:"frozen",ySplit:1}];
      for (let i=2;i<=501;i++) {
        sheet.getCell("B"+i).dataValidation = {type:"list", formulae:['"'+cohortForm.projects.join(",")+'"']};
        sheet.getCell("F"+i).dataValidation = {type:"list", formulae:['"是,否"']};
      }
      const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
      const link = document.createElement("a");
      link.href=url; link.download="通识学员导入模板.xlsx"; link.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    } catch { setCohortError("模板下载失败，请重试。"); }
  };
  const readList = async (file: File) => {
    setReadingList(true);
    setIntake([]);
    setCohortError("");
    try {
      const matrix:string[][]=[];
      if (/\.xlsx$/i.test(file.name)) {
        const { Workbook } = await import("exceljs");
        const book = new Workbook();
        await book.xlsx.load(await file.arrayBuffer());
        book.worksheets[0]?.eachRow(row => {
          const values = Array.from({length:Math.max(row.cellCount,7)},(_,i)=>row.getCell(i+1).text.trim());
          while(values.length>7 && !values.at(-1)) values.pop();
          if (values.some(Boolean)) matrix.push(values);
        });
      } else {
        for (const line of (await file.text()).split(/\r?\n/)) {
          if (line.trim()) matrix.push(line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(v=>v.trim().replace(/^"|"$/g,"").replace(/""/g,'"')));
        }
      }
      setIntake(validateList(matrix,cohortForm.projects));
    } catch(e) { setCohortError(e instanceof Error && /^(第|表头|名单|请导入)/.test(e.message) ? e.message : "文件无法读取，请使用通识模板。"); }
    finally { setReadingList(false); }
  };

  const handleSaveCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    if (savingCohort || readingList) return;
    if (!cohortForm.projects.length) return setCohortError("请至少选择一个培养科目。");
    if (intake.length) {
      try { validateList(intake,cohortForm.projects); }
      catch(e) { return setCohortError((e as Error).message); }
    }
    if (!cohortForm.name.trim()) return setCohortError("请填写期次名称。");
    const dateChanged = cohortForm.startDate !== editingCohort?.startDate || cohortForm.endDate !== editingCohort?.endDate;
    if (dateChanged && (!cohortForm.startDate || !cohortForm.endDate || cohortForm.endDate < cohortForm.startDate)) {
      return setCohortError("请填写起止日期，结营日期不能早于开始日期。");
    }
    if (!editingCohort && !plans.some(t => t.id === cohortForm.templateId)) {
      return setCohortError("请选择启用中的培养方案；暂无可选方案时请联系师训主管。");
    }
    const fields = {
      name: cohortForm.name, businessLine: cohortForm.businessLine,
      startDate: cohortForm.startDate, endDate: cohortForm.endDate,
      mode: cohortForm.mode, projects: cohortForm.projects, opsOwnerName: cohortForm.opsOwnerName,
      templateId: cohortForm.templateId || null, pointsThreshold: cohortForm.pointsThreshold,
    };
    const changes = editingCohort ? batchChanges(editingCohort, fields, frozenRules) : null;
    const startTraining = editingCohort?.status === "未开始" && initialStatus === "进行中";
    if (changes && !Object.keys(changes).length && !startTraining && !intake.length) {
      setCohortModalOpen(false);
      return;
    }
    setSavingCohort(true);
    try {
      const res = await fetch("/api/cohorts", {
        method: editingCohortId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(changes ? { id: editingCohortId, ...changes, startTraining } : { ...fields, status: initialStatus, leadTrainers: [] }), intake: intake.length ? intake : undefined }),
      });
      const d = await res.json();
      if (!res.ok || !d.cohort?.id) {
        setCohortError(d.error || "保存期次失败，请重新核对。");
        return;
      }
      setCohortModalOpen(false);
      setMsg(editingCohortId ? "已更新培训期次配置" : `已新建培训期次「${d.cohort.name}」`);
      if (intake.length) setMsg("批次已保存，已建档并入营 "+(intake.length-1)+" 人。");
      setYearFilter("全部");
      setPhaseFilter("全部");
      if (!editingCohortId) {
        // Register the new option before the shared hook validates the selection.
        setCohorts(prev => [{
          ...d.cohort,
          projects: fields.projects,
          leadTrainers: [],
          template: templates.find(t => t.id === d.cohort.templateId) ?? null,
        }, ...prev]);
        setManagementStatus("进行中");
        setManagementQuery("");
        setPageCount(1);
        if (initialStatus === "进行中" && !dirtyIds.size) setScoreChoice(d.cohort.id);
      }
      load(cohortId, true, true);
    } catch {
      setCohortError("尚未收到保存结果。请刷新核对后再操作。");
    } finally {
      setSavingCohort(false);
    }
  };

  const [statusTarget, setStatusTarget] = useState<CohortItem | null>(null);

  // Template Modal Handlers
  const openCreateTemplate = () => {
    setTemplateError("");
    setCopyTemplateFrom(null);
    setTemplateRevision("");
    setEditingTplId(null);
    setTplForm({
      name: "",
      description: "",
      hasOpening: true,
      passMode: "points",
      pointsThreshold: 50,
      items: DEFAULT_STANDARD_TEMPLATE_ITEMS.map((x) => ({ ...x })),
    });
    setTplModalOpen(true);
  };

  const openEditTemplate = (t: TemplateItem, copy = false) => {
    setTemplateError("");
    setCopyTemplateFrom(copy ? t : null);
    setTemplateRevision(t.updatedAt);
    setEditingTplId(copy ? null : t.id);
    setTplForm({
      name: copy ? t.name + " · 副本" : t.name,
      description: t.description,
      hasOpening: t.hasOpening,
      passMode: t.passMode,
      pointsThreshold: t.pointsThreshold,
      items: t.items.map((x) => ({ ...x })),
    });
    setTplModalOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (templateBusy.current) return;
    templateBusy.current = true;
    setSavingTemplate(true);
    setTemplateError("");
    setErr("");
    setMsg("");
    try {
      const copy = copyTemplateFrom;
      const payload = {
        ...tplForm,
        ...(editingTplId ? { id: editingTplId, expectedUpdatedAt: templateRevision } : {}),
        ...(copy ? {
          copyFromId: copy.id,
          expectedUpdatedAt: copy.updatedAt,
          // Leave unchanged scoring items to the server, preserving the original codes.
          items: JSON.stringify(copy.items) === JSON.stringify(tplForm.items) ? undefined : tplForm.items,
        } : {}),
      };
      const res = await fetch("/api/preservice/templates", {
        method: editingTplId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        setTemplateError(d.error || "保存方案失败，请刷新列表核对。");
        return;
      }
      setTplModalOpen(false);
      setMsg(copy ? "已保存「" + d.template.name + "」。新建期次时可选用，不影响原期次。" :
        editingTplId ? "已更新职前方案模板" : "已新建方案模板「" + d.template.name + "」");
      load(cohortId);
    } catch {
      setTemplateError("没收到保存结果，请先刷新列表核对，避免重复新建。");
    } finally {
      templateBusy.current = false;
      setSavingTemplate(false);
    }
  };

  const askDelete = (kind: "cohort" | "template", item: { id: string; name: string }) => {
    setDeleteError("");
    setDeleteTarget({ kind, id: item.id, name: item.name });
  };
  const closeDelete = () => {
    if (!deleteBusy.current) setDeleteTarget(null);
  };
  const confirmDelete = async () => {
    if (!deleteTarget || deleteBusy.current) return;
    const { kind, id, name } = deleteTarget;
    const endpoint = kind === "cohort" ? "/api/cohorts" : "/api/preservice/templates";
    deleteBusy.current = true;
    setDeleting(true);
    setDeleteError("");
    setErr("");
    setMsg("");
    try {
      const params = new URLSearchParams({ id, confirmedName: name });
      const res = await fetch(`${endpoint}?${params}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setDeleteError(res.status >= 500
          ? "暂时未能确认删除结果，请关闭并刷新列表核对。"
          : data?.error || "没有删除，请刷新列表核对这项资料是否仍可删除。");
        return;
      }
      setDeleteTarget(null);
      setMsg(`已删除${kind === "cohort" ? "空培训期次" : "方案模板"}「${name}」`);
      if (kind === "cohort" && cohortId === id) setCohortId("全部");
      else load(cohortId);
    } catch {
      setDeleteError("没收到删除结果，请关闭并刷新列表核对。");
    } finally {
      deleteBusy.current = false;
      setDeleting(false);
    }
  };

  const pendingWait = pendingPool.filter((p) => p.stage === "待入营");
  const pendingRetrain = pendingPool.filter((p) => p.stage === "二培待分班");
  const pendingQuery = pendingSearch.trim().toLowerCase();
  const matchesPendingSearch = (p: PendingCandidate) =>
    !pendingQuery ||
    p.name.toLowerCase().includes(pendingQuery) ||
    p.project.toLowerCase().includes(pendingQuery);
  const filteredPendingPool = pendingPool.filter(matchesPendingSearch);
  const pendingWaitFiltered = pendingWait.filter(matchesPendingSearch);
  const pendingRetrainFiltered = pendingRetrain.filter(matchesPendingSearch);

  const enrollmentQuery = enrollmentSearch.trim().toLowerCase();
  const enrollmentFiltered = filteredRows.filter((r) => {
    if (enrollmentQuery && !r.name.toLowerCase().includes(enrollmentQuery)) return false;
    if (enrollmentStatus === "active") return r.stage === "职前培训中";
    if (enrollmentStatus === "dropped") return r.stage === "职前淘汰";
    return true;
  });
  const enrollmentTotalPages = Math.max(
    1,
    Math.ceil(enrollmentFiltered.length / ENROLLMENT_PAGE_SIZE)
  );
  const enrollmentSafePage = Math.min(enrollmentPage, enrollmentTotalPages);
  const pagedEnrollmentRows = enrollmentFiltered.slice(
    (enrollmentSafePage - 1) * ENROLLMENT_PAGE_SIZE,
    enrollmentSafePage * ENROLLMENT_PAGE_SIZE
  );

  const recentQuery = recentSearch.trim().toLowerCase();
  const recentFilteredSubmissions = submissions.filter(
    (s) =>
      (!recentPendingOnly || reflectionNeedsReview(s)) &&
      (!recentQuery || s.teacher.name.toLowerCase().includes(recentQuery))
  );
  const recentTotalPages = Math.max(
    1,
    Math.ceil(recentFilteredSubmissions.length / INBOX_PAGE_SIZE)
  );
  const recentSafePage = Math.min(recentPage, recentTotalPages);
  const pagedRecentSubmissions = recentFilteredSubmissions.slice(
    (recentSafePage - 1) * INBOX_PAGE_SIZE,
    recentSafePage * INBOX_PAGE_SIZE
  );
  const displayedSubmissions = showMine ? shownSubmissions : pagedRecentSubmissions;

  const leaveQuery = leaveSearch.trim().toLowerCase();
  const filteredLeaveRequests = leaveRequests.filter(
    (lv) =>
      (!leavePendingOnly || lv.status === "待审批") &&
      (!leaveQuery || lv.teacher.name.toLowerCase().includes(leaveQuery))
  );
  const leaveTotalPages = Math.max(
    1,
    Math.ceil(filteredLeaveRequests.length / INBOX_PAGE_SIZE)
  );
  const leaveSafePage = Math.min(leavePage, leaveTotalPages);
  const pagedLeaveRequests = filteredLeaveRequests.slice(
    (leaveSafePage - 1) * INBOX_PAGE_SIZE,
    leaveSafePage * INBOX_PAGE_SIZE
  );

  const droppedInCampCount = filteredRows.filter((r) => r.stage === "职前淘汰").length;
  const recentPendingSubmissionCount = submissions.filter(reflectionNeedsReview).length;
  const passedCount = filteredRows.filter((r) => {
    const rowCohort = cohorts.find((c) => c.id === r.cohortId);
    return r.currentScores && rowCohort && rowCohort.template?.passMode !== "none" &&
      r.totalPoints >= rowCohort.pointsThreshold;
  }).length;
  const waivedCount = filteredRows.filter(r => cohortFor(r)?.template?.passMode === "none").length;
  const pendingReviews =
    recentPendingSubmissionCount +
    leaveRequests.filter((l) => l.status === "待审批").length;

  const participantIds = new Set<string>();
  if (overviewTeachers) {
    for (const teacher of overviewTeachers) {
      if (
        teacher.cohortId ||
        (teacher.enrollments?.length ?? 0) > 0 ||
        PRESERVICE_PROGRESS_STAGES.includes(teacher.stage)
      ) {
        participantIds.add(teacher.id);
      }
    }
  }
  const totalBatches = cohorts.filter(c => c.status !== "已归档").length;
  const totalParticipants = overviewTeachers
    ? participantIds.size
    : cohorts.reduce(
        (sum, cohort) =>
          sum + (cohort._count?.enrollments ?? cohort._count?.teachers ?? 0),
        0
      );
  const participantNote = overviewTeachers
    ? "按全部可见批次去重，跨期复训不重复计入"
    : "接口仅返回各期报名人次，跨期复训可能重复计入";
  const completedPreserviceCount = overviewTeachers
    ? overviewTeachers.filter(
        (teacher) =>
          PRESERVICE_COMPLETED_STAGES.has(teacher.stage) ||
          ["短期离职", "常规离职", "试用期淘汰"].includes(teacher.stage) ||
          (teacher.enrollments ?? []).some((e) => e.status === "完成") ||
          (teacher.stage === "职前培训中" && teacher.finalDecisionStatus === "通过")
      ).length
    : null;
  const activePreserviceCount = overviewTeachers
    ? overviewTeachers.filter((teacher) => teacher.stage === "职前培训中").length
    : rows.filter(r => r.stage === "职前培训中").length;

  const examProjectMatched = finalExamTeachers.filter(
    (teacher) =>
      project === "全部" ||
      teacher.project === project ||
      teacher.pendingTransferProject === project
  );
  const finalExamQueue = examProjectMatched
    .filter(
      (teacher) =>
        teacher.examEntry?.eligible &&
        !["待入营", "二培待分班"].includes(teacher.stage)
    )
    .slice()
    .sort((a, b) => {
      const groupA = a.drawGroup || "";
      const groupB = b.drawGroup || "";
      if (groupA !== groupB) return groupA.localeCompare(groupB);
      return (a.drawOrder ?? 9999) - (b.drawOrder ?? 9999);
    });
  const finalExamScoredCount = finalExamQueue.filter(
    (teacher) => teacher.examEntry?.hasCurrentScore
  ).length;
  const finalExamEligibleCount = finalExamQueue.length;
  const finalExamProgress = finalExamEligibleCount
    ? Math.min(
        100,
        Math.round((finalExamScoredCount / finalExamEligibleCount) * 100)
      )
    : 0;
  const finalExamGroups = new Map<string, ExamDirectoryTeacher[]>();
  for (const teacher of finalExamQueue) {
    const group = teacher.drawGroup || teacher.project || "素养综合组";
    const members = finalExamGroups.get(group) ?? [];
    members.push(teacher);
    finalExamGroups.set(group, members);
  }
  const finalExamGroupList = Array.from(finalExamGroups.entries())
    .map(([group, members]) => ({
      group,
      members: members
        .slice()
        .sort(
          (a, b) =>
            (a.drawOrder ?? 9999) - (b.drawOrder ?? 9999) ||
            a.name.localeCompare(b.name)
        ),
    }))
    .sort((a, b) => a.group.localeCompare(b.group));
  const finalExamHref = `/final-exam${
    cohortId !== "全部" ? `?cohortId=${encodeURIComponent(cohortId)}&` : "?"
  }project=${encodeURIComponent(project === "全部" ? "全部" : project)}`;
  const workspaceTabs: WorkspaceTabOption<MainTab>[] = [
    {
      value: "scoring",
      label: "成绩快捷录入",
      badge: scoringRows.length,
      icon: <ShieldCheck className="size-3.5" aria-hidden="true" />,
    },
    {
      value: "enrollment",
      label: "学员分班",
      badge: pendingPool.length,
      icon: <Users className="size-3.5" aria-hidden="true" />,
    },
    {
      value: "final_exam",
      label: "终试考核",
      badge: finalExamEligibleCount || undefined,
      icon: <UserCheck className="size-3.5" aria-hidden="true" />,
    },
    {
      value: "inbox",
      label: "心得与请假",
      badge: pendingReviews,
      icon: <BookOpen className="size-3.5" aria-hidden="true" />,
    },
    {
      value: "manage",
      label: "班期与模板管理",
      badge: cohorts.length,
      icon: <Layers className="size-3.5" aria-hidden="true" />,
    },
  ];

  const cohortModal = (
    <ModalPortal open={cohortModalOpen} onClose={() => { if (!savingCohort && !readingList) setCohortModalOpen(false); }}>
      <form onSubmit={handleSaveCohort} className="space-y-4">
        <h2 className="text-lg font-extrabold">
          {editingCohortId ? "编辑批次" : "增加批次"}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="text-secondary mb-1 block font-semibold">批次名称 *</label>
            <input
              aria-label="批次名称"
              required
              value={cohortForm.name}
              onChange={(e) => setCohortForm({ ...cohortForm, name: e.target.value })}
              placeholder="如 FY27Q3-二期"
              className="input-refined w-full px-3 py-2"
            />
          </div>
          <SelectField
            label="培养方案"
            disabled={frozenRules || savingCohort}
            value={cohortForm.templateId}
            onChange={e => {
              const plan = plans.find(p => p.id === e.target.value);
              if (plan) setCohortForm({...cohortForm, templateId:plan.id, pointsThreshold:plan.pointsThreshold,
                endDate:endFor(cohortForm.startDate,plan.id)});
            }}
          >
            {editingCohort && !plans.some(p=>p.id===editingCohort.templateId) &&
              <option value={editingCohort.templateId ?? ""}>{editingCohort.template?.name || "原方案"}</option>}
            {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
          </SelectField>
          <SelectField
            label="开班模式"
            value={cohortForm.mode}
            onChange={(e) =>
              setCohortForm({ ...cohortForm, mode: e.target.value as "multi" | "single" })
            }
          >
            <option value="multi">多项目合营（通识+分科）</option>
            <option value="single">单项目直通 / 专班</option>
          </SelectField>
          <div>
            <label className="text-secondary mb-1 block font-semibold">达标积分</label>
            <input
              type="number"
              min={0}
              max={plans.find(p => p.id === cohortForm.templateId)?.scores.reduce((sum,n) => sum+n,0) ?? Math.max(200, editingCohort?.pointsThreshold ?? 0)}
              disabled={frozenRules || savingCohort}
              value={cohortForm.pointsThreshold}
              onChange={(e) =>
                setCohortForm({ ...cohortForm, pointsThreshold: Number(e.target.value) })
              }
              className="input-refined w-full h-11 px-3 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="text-secondary mb-1 block font-semibold">开始日期</label>
            <input
              type="date"
              aria-label="开始日期" required={!editingCohort}
              value={cohortForm.startDate}
              onChange={(e) => setCohortForm({ ...cohortForm, startDate: e.target.value, endDate: plans.some(p=>p.id===cohortForm.templateId) ? endFor(e.target.value,cohortForm.templateId) : cohortForm.endDate })}
              className="input-refined w-full px-3 py-2"
            />
          </div>
          <div>
            <label className="text-secondary mb-1 block font-semibold">结营日期</label>
            <input
              type="date"
              aria-label="结营日期" required={!editingCohort}
              value={cohortForm.endDate}
              onChange={(e) => setCohortForm({ ...cohortForm, endDate: e.target.value })}
              className="input-refined w-full px-3 py-2"
            />
          </div>
          <div>
            <label className="text-secondary mb-1 block font-semibold">师训运营负责人</label>
            <input
              aria-label="师训运营负责人" placeholder="待确认"
              value={cohortForm.opsOwnerName}
              onChange={(e) => setCohortForm({ ...cohortForm, opsOwnerName: e.target.value })}
              className="input-refined w-full px-3 py-2"
            />
          </div>
          {cohortForm.leadTrainersText && <div>
            <span className="text-secondary font-semibold">原培训师</span>
            <p className="wrap-anywhere">{cohortForm.leadTrainersText}</p>
          </div>}
        </div>
        {frozenRules && <p className="surface-subtle rounded-xl p-3 text-xs text-secondary">
          本期已使用或已锁定，不能改培养方案和门槛。新标准请用于新期次。
        </p>}
        <div className="text-xs space-y-1.5">
          <label className="text-secondary block font-semibold">培养科目</label>
          <div className="flex flex-wrap gap-2">
            {Array.from(new Set([...subjects,...(editingCohort?.projects ?? [])])).map((p) => {
              const checked = cohortForm.projects.includes(p);
              return (
                <TactileCheckbox
                  key={p}
                  checked={checked}
                  onChange={() =>
                    setCohortForm({
                      ...cohortForm,
                      projects: checked
                        ? cohortForm.projects.filter((x) => x !== p)
                        : [...cohortForm.projects, p],
                    })
                  }
                  label={p}
                  className="surface-subtle rounded-lg border border-(--border-subtle) px-2.5 py-1"
                />
              );
            })}
          </div>
        </div>
        <SelectField label="培养状态" value={initialStatus}
          disabled={!!editingCohort && editingCohort.status !== "未开始"}
          onChange={e => { setInitialStatus(e.target.value); setIntake([]); }}>
          <option>未开始</option><option>进行中</option>
          {((!editingCohort && canException) || editingCohort?.status === "已结营") && <option>已结营</option>}
        </SelectField>
        {initialStatus === "进行中" ? (
          <fieldset className="space-y-2 text-xs" disabled={readingList || savingCohort}>
            <legend className="font-bold">导入名单 <InfoTip label="名单说明" content="使用通识模板，七列必填。优质学历填是或否。保存时自动建档并入营，已有档案请通过学员分班办理。" /></legend>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary rounded-lg px-3 py-2" onClick={downloadIntake}>下载模板</button>
              <label className="btn-secondary relative cursor-pointer rounded-lg px-3 py-2">
                选择文件
                <input aria-label="导入学员名单" type="file" accept=".xlsx,.csv" className="absolute inset-0 w-full cursor-pointer opacity-0"
                  onChange={e => { const file=e.target.files?.[0]; e.target.value=""; if(file) void readList(file); }} />
              </label>
              {readingList ? "读取中…" : intake.length > 0 && <>
                <span>保存后建档 {intake.length-1} 人</span>
                <button type="button" className="text-brand" onClick={()=>setIntake([])}>移除</button>
              </>}
            </div>
          </fieldset>
        ) : initialStatus === "未开始" && <p className="text-xs text-secondary">开营时可导入学员名单。</p>}
        {cohortError && <p role="alert" className="surface-danger-soft rounded-lg p-3 text-sm">{cohortError}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={savingCohort}
            onClick={() => { if (!readingList) setCohortModalOpen(false); }}
            className="btn-secondary px-4 py-2 rounded-xl text-xs"
          >
            取消
          </button>
          <button type="submit" disabled={savingCohort || readingList} className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-bold cursor-pointer">
            {savingCohort ? "保存中…" : "保存期次"}
          </button>
        </div>
      </form>
    </ModalPortal>
  );

  const batchDialogs = (
    <>
        <ModalPortal open={!!detail} onClose={() => setDetailId("")} maxWidth="max-w-5xl">
          {detail && <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-bold wrap-anywhere">{detail.name}</h2>
              {detail.status !== "已归档" && canManageCohort && <button type="button" className="btn-secondary rounded-lg px-3 py-2 text-xs" onClick={() => {setDetailId(""); openEditCohort(detail);}}>编辑批次</button>}
              {detail.status !== "已归档" && canException && canManageCohort && detail.status !== "未开始" && <button type="button" className="btn-secondary rounded-lg px-3 py-2 text-xs" onClick={() => {setDetailId(""); setStatusTarget(detail);}}>{detail.status === "进行中" ? "结营" : "重新开营"}</button>}
              <button type="button" className="btn-secondary rounded-lg px-3 py-2 text-xs" onClick={() => setDetailId("")}>关闭</button>
            </div>
          <section aria-label="批次学员名单" className="card-surface min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <h2 className="text-sm font-bold">本批次学员</h2>
              <StatusBadge label={participantCount + " 人"} />
              <span className="text-xs text-secondary">仅内部可见，新师不可见</span>
              {detail.status !== "已归档" && <Link href={"/final-exam?cohortId=" + encodeURIComponent(detail.id)} className="ml-auto text-xs font-semibold text-brand hover:underline">
                前往终试抽签 →
              </Link>}
            </div>
            <div className="max-h-[55vh] overflow-auto">
              <table className="preservice-roster w-full table-fixed text-left text-xs">
                <thead className="sticky top-0 z-10 bg-(--surface-subtle) text-secondary">
                  <tr className="[&>th]:px-3 [&>th]:py-2">
                    <th className="w-[15%]">姓名</th>
                    <th className="w-[14%]">科目</th>
                    <th className="w-24">当前状态</th>
                    <th className="w-24 text-right">累计积分</th>
                    <th>当前评价</th>
                    <th>备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--border-subtle)">
                  {batchRoster.map(r => {
                    const live = liveScores.get(r.teacherId);
                    const score = live?.cohortId === r.cohortId && live.trainingRound === r.round ? live : r;
                    const evaluation = [score.trainerStageEval, score.trainerAttitudeEval, score.trainerSocialEval]
                      .map(value => value.trim()).filter(Boolean).join(" · ");
                    return (
                      <tr key={[r.teacherId, r.cohortId, r.round].join(":")}
                        className="hover:bg-(--surface-hover) [&>td]:px-3 [&>td]:py-2 wrap-anywhere">
                        <td className="font-bold">{r.name}
                          {r.round > 1 && <div className="text-[11px] text-secondary">第{r.round}轮</div>}
                        </td>
                        <td>{r.project}</td>
                        <td><StatusBadge label={r.status} className="whitespace-nowrap"
                          tone={r.status === "在训" ? "success" : r.status === "淘汰" ? "danger" : r.status === "主动退出" ? "warm" : "neutral"} /></td>
                        <td className="text-right font-bold tabular-nums text-brand">{score.totalPoints ?? "—"}<span className="sm:hidden"> 分</span></td>
                        <td data-label="当前评价">{evaluation || "—"}</td>
                        <td data-label="备注" className="text-secondary">{[r.reason, score.first4WeeksFocus].filter(Boolean).join(" · ") || "—"}</td>
                      </tr>
                    );
                  })}
                  {!batchRoster.length && <tr><td colSpan={6} className="p-4 text-center text-secondary">暂无学员</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          </div>}
        </ModalPortal>
      <CohortStatusDialog
        target={statusTarget}
        onDismiss={() => setStatusTarget(null)}
        onInspect={(id,tab) => {
          setStatusTarget(null);
          setSelectedPendingIds([]);
          setProject("全部");
          if (!activeBatch) enterBatch(id);
          else setCohortId(id);
          if (tab === "inbox") setInboxView("recent");
          else setEnrollCohortId(id);
          setActiveTab(tab);
          if (id === cohortId) load(id);
        }}
        onSaved={(name,status) => {
          setStatusTarget(null);
          setManagementStatus(status);
          setMsg("「" + name + "」已" + (status === "已结营" ? "结营，仍可选择本期处理心得与请假。" : "重开，请核对本期培训师与终试安排。"));
          load(cohortId);
        }}
      />

      <ModalPortal open={Boolean(deleteTarget)} onClose={closeDelete} maxWidth="max-w-md">
        <h2 className="text-lg font-bold">删除{deleteTarget?.kind === "cohort" ? "空培训期次" : "职前方案模板"}？</h2>
        <p className="mt-2 text-sm text-muted break-words">
          将删除「{deleteTarget?.name}」。
          {deleteTarget?.kind === "cohort"
            ? "只会删除没有学员和参训记录的期次。"
            : "只会删除未被任何期次使用的非内置模板。"}
          删除后无法恢复。
        </p>
        {deleteError && <p role="alert" className="surface-danger-soft mt-3 rounded-lg p-2 text-sm">{deleteError}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={closeDelete} disabled={deleting}>取消</button>
          <button type="button" className="surface-danger-soft rounded-lg border border-(--danger-border) px-3 py-2 font-semibold"
            disabled={deleting || Boolean(deleteError)} onClick={confirmDelete}>
            {deleting ? "正在删除…" : "确认删除"}
          </button>
        </div>
      </ModalPortal>

    </>
  );

  if (!activeBatch) {
    return (
      <StandardListPage
        bare
        className="space-y-3"
        header={{
          title: "职前培训",
          infoTip: "管理培训期次，进入批次后处理成绩、分班、终试、心得和模板。",
          actions: canManageCohort ? (
            <>
            <button type="button" aria-pressed={managingBatches}
              className="btn-secondary inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold"
              onClick={() => {setManagingBatches(!managingBatches); setMsg(""); setErr("");}}>
              {managingBatches ? "完成管理" : "批次管理"}
            </button>
            <button
              type="button"
              onClick={openCreateCohort}
              className="btn-primary-glow inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              增加批次
            </button>
            </>
          ) : undefined,
        }}
      >
        <BatchListView
          rows={batchRows}
          fiscalYears={fiscalYears}
          yearFilter={yearFilter}
          phaseFilter={phaseFilter}
          stats={{
            totalBatches,
            totalParticipants,
            completed: completedPreserviceCount,
            active: activePreserviceCount,
            participantNote,
          }}
          onYearFilterChange={setYearFilter}
          onPhaseFilterChange={setPhaseFilter}
          onEnterBatch={id => cohorts.find(c=>c.id===id)?.status === "已归档" ? setDetailId(id) : enterBatch(id)}
          managementActions={managingBatches && canManageCohort ? id => {
            const c = cohorts.find(item => item.id === id);
            if (!c) return null;
            if (c.status === "已归档") return <button type="button" className="text-brand" onClick={()=>setDetailId(id)}>查看</button>;
            const blocked = !canException ? "需师训主管或教管经理确认" : "";
            return <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
              <button type="button" className="font-bold text-brand hover:underline" onClick={() => openEditCohort(c)}>编辑</button>
              {canException && c.status !== "未开始" && <button type="button" className="font-bold text-brand hover:underline"
                onClick={() => setStatusTarget(c)}>{c.status === "进行中" ? "结营" : "重新开营"}</button>}
              <button type="button" className="font-bold text-(--danger-text) disabled:cursor-not-allowed disabled:text-muted"
                disabled={!!blocked} onClick={() => setRemovalId(c.id)}>删除</button>
              {blocked && <InfoTip label="删除限制" content={blocked} />}
            </div>;
          } : undefined}
        />
        {err && <p role="alert" className="surface-danger-soft rounded-lg p-2 text-xs">{err}</p>}
        {msg && !err && <p role="status" className="text-xs text-secondary">{msg}</p>}
        {removalId && <RemoveBatchDialog key={removalId} id={removalId} onClose={()=>setRemovalId("")}
          onDone={message=>{
            setRemovalId("");
            setErr("");
            setMsg(message);
            if (cohortId === removalId) setCohortId("全部");
            else load(cohortId);
          }} />}
        {batchDialogs}
        {cohortModal}
      </StandardListPage>
    );
  }

  return (
    <PageWrapper className="space-y-3">
      <BatchWorkspaceHeader
        batchId={activeBatch.id}
        batchName={activeBatch.name}
        batches={cohorts.filter(c => c.status !== "已归档").map((cohort) => ({
          id: cohort.id,
          name: cohort.name,
          status: cohort.status,
        }))}
        onBatchChange={switchWorkspaceBatch}
        onBack={leaveWorkspace}
        switchDisabled={batchSwitchLocked}
        switchHint={batchSwitchHint}
        tabs={workspaceTabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        meta={
          activeTab !== "manage" ? (
            <span className="inline-flex items-center gap-1">
              <StatusBadge
                tone={isNoThresholdMode ? "success" : "brand"}
                label={isNoThresholdMode ? "免门槛" : `门槛 ${activeBatch.pointsThreshold} 分`}
              />
              <InfoTip
                label="达标条件说明"
                content={
                  isNoThresholdMode
                    ? "该期次绑定免门槛方案，学员无需积分达标即可直接参试抽签。"
                    : `学员动态考核积分 ≥ ${activeBatch.pointsThreshold} 分即达标；未达标者可由有特批权限的管理者特批参试。`
                }
              />
            </span>
          ) : undefined
        }
        viewSwitch={
          activeTab === "scoring" ? (
            <div className="flex flex-wrap items-center gap-2">
              {missingReadiness.missingCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <StatusBadge
                    tone="warm"
                    label={`缺材料 ${missingReadiness.missingCount}`}
                  />
                  <InfoTip
                    label="查看缺材料名单"
                    content={
                      <div className="space-y-1.5 text-left">
                        {[
                          { label: "缺申请表", names: missingReadiness.missingApplyFormNames },
                          { label: "缺性格测评", names: missingReadiness.missingGpiNames },
                          { label: "缺物料", names: missingReadiness.missingMaterialNames },
                        ].map((group) =>
                          group.names.length > 0 ? (
                            <p key={group.label}>
                              <span className="font-bold">
                                {group.label}（{group.names.length}）：
                              </span>
                              {group.names.join("、")}
                            </p>
                          ) : null
                        )}
                      </div>
                    }
                  />
                </span>
              )}
              <SegmentedTabs<"grid" | "summary">
                size="sm"
                ariaLabel="成绩录入视图切换"
                value={scoringView}
                onChange={(value) => {
                  scoringViewUserSetRef.current = true;
                  setScoringView(value);
                }}
                options={[
                  { value: "grid", label: "全班快录表" },
                  { value: "summary", label: "摘要总览" },
                ]}
              />
            </div>
          ) : undefined
        }
        actions={
          <>
            {canImportCandidates && activeTab !== "manage" && (
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold cursor-pointer"
              >
                <Upload className="size-3.5" aria-hidden="true" />
                导入
              </button>
            )}
            {canExport && activeTab === "scoring" && scoringRows.length > 0 && (
              <button
                type="button"
                onClick={handleExportScores}
                disabled={exporting}
                className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="size-3.5" aria-hidden="true" />
                {exporting ? "导出中…" : "导出"}
              </button>
            )}
            {activeTab === "manage" && canManageCohort && (
              <button
                type="button"
                onClick={() => setDetailId(activeBatch.id)}
                className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold cursor-pointer"
              >
                批次详情
              </button>
            )}
            {canScore && activeTab === "scoring" && (
              <>
                {dirtyIds.size > 0 && (
                  <button
                    type="button"
                    onClick={handleDiscardChanges}
                    disabled={saving}
                    className="btn-secondary inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    放弃修改
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveAll}
                  disabled={saving || dirtyIds.size === 0}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                    dirtyIds.size > 0 && !saving
                      ? "btn-primary-glow cursor-pointer"
                      : "btn-secondary opacity-50 cursor-not-allowed"
                  }`}
                >
                  <Save className="size-3.5" aria-hidden="true" />
                  {saving ? "保存中…" : `保存评分${dirtyIds.size > 0 ? `（${dirtyIds.size}）` : ""}`}
                </button>
              </>
            )}
          </>
        }
      />

      <div className="min-w-0 space-y-3">

        {activeTab !== "manage" && pendingGroups.size > 0 && (
          <div className="surface-warm-soft rounded-xl border p-3 text-xs">
            <strong>{showMine ? "我负责 · " : ""}已结营仍待处理（跨期）</strong>
            <div className="mt-2 flex flex-wrap gap-2 max-h-32 overflow-auto">
              {[...pendingGroups].map(([key, { first, count }]) =>
                <button type="button" key={key} className="btn-secondary max-w-full text-left wrap-anywhere"
                  disabled={!!savingReview} onClick={() => inspectPending(first)}>
                  {first.cohortName} · {first.project} · {first.kind} {count} 份，查看原单 →
                </button>)}
            </div>
          </div>
        )}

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
        {createdAccounts.length > 0 && (
          <div className="surface-brand-soft p-3.5 rounded-xl border text-xs space-y-1">
            <div className="font-bold">已创建以下账号。可使用企业登录，本地设密请联系账号管理员单独领取激活码。</div>
            <div className="flex flex-wrap gap-2">
              {createdAccounts.map((a) => (
                <span
                  key={a.username}
                  className="px-2.5 py-1 rounded-lg bg-(--surface-card) border border-(--border-subtle) font-mono"
                >
                  {a.name}：{a.username}
                </span>
              ))}
            </div>
          </div>
        )}



      </div>

      {activeTab !== "scoring" && activeTab !== "manage" && (
        <FilterToolbar
          onReset={() => {
            setSelectedPendingIds([]);
            setProject("全部");
          }}
          resetActive={project !== "全部"}
        >
          <CompactScopeInline
            projects={projects}
            projectValue={project}
            onProjectChange={(value) => {
              setSelectedPendingIds([]);
              setProject(value);
            }}
          />
        </FilterToolbar>
      )}

      {/* TAB 1: 成绩录入实操驾驶舱 */}
      {activeTab === "scoring" && (
        <div className="space-y-3">
          {scoringView === "grid" && canScore && selectedScoringInCampIds.length > 0 && (
            <div className="surface-brand-soft sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-(--brand-soft-border) px-3 py-2 text-xs shadow-sm">
              <span className="font-semibold tabular-nums">
                已选 {selectedScoringInCampIds.length} 人
              </span>
              <button
                type="button"
                onClick={() => setSelectedRowIds([])}
                className="btn-secondary h-7 rounded-lg px-2.5 text-xs font-semibold"
              >
                清空选择
              </button>
              <SelectField
                value={batchFillTarget}
                onChange={(event) => setBatchFillTarget(event.target.value)}
                aria-label="批量快填项"
                wrapperClassName="min-w-0 max-w-full"
                className="!w-auto max-w-full text-xs font-semibold"
              >
                <option value="all_items">全项满分</option>
                <option value="all_attendance">全部出勤满分</option>
                {activeTemplateItems.map((item) => (
                  <option key={item.code} value={item.code}>
                    {`${formatDayHint(item.day)} · ${item.label} (满分${item.maxScore})`}
                  </option>
                ))}
              </SelectField>
              <button
                type="button"
                disabled={saving || !fillIds.length}
                onClick={handleBatchFill}
                className="btn-primary-glow inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="size-3" aria-hidden="true" />
                批量满分（{fillIds.length}）
              </button>
              {canException && belowSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={openBelowThresholdModal}
                  className="surface-danger-soft inline-flex h-7 items-center gap-1 rounded-lg border border-(--danger-border) px-2.5 text-xs font-semibold cursor-pointer"
                >
                  <UserX className="size-3" aria-hidden="true" />
                  未达标结案（{belowSelectedIds.length} 人）
                </button>
              )}
            </div>
          )}

          {scoringView === "summary" ? (
        <div className="card-surface">
          <table className="w-full table-fixed text-left text-xs border-collapse max-lg:block">
            <thead className="max-lg:sr-only">
              <tr className="border-b border-(--border-subtle) surface-subtle text-secondary font-bold">
                <th className="py-2.5 px-3 w-[15%]">学员</th>
                <th className="py-2.5 px-3 w-[8%]">材料</th>
                <th className="py-2.5 px-3 w-[15%]">积分</th>
                <th className="py-2.5 px-3 w-[10%]">功底测</th>
                <th className="py-2.5 px-3 w-[21%]">带教摘要</th>
                <th className="py-2.5 px-3 w-[18%]">观察</th>
                <th className="py-2.5 px-3 w-[14%]">操作</th>
              </tr>
            </thead>
            <tbody className="max-lg:block max-lg:[&>tr]:block max-lg:[&>tr>td]:block divide-y divide-(--border-subtle)">
              {scoringRows.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      illustration="garden"
                      title="暂无学员"
                    />
                  </td>
                </tr>
              ) : (
                pageSections.map((section) => (
                  <React.Fragment key={section.key}>
                    {groupBy !== "none" && (
                      <tr>
                        <td colSpan={7}>
                          <GroupHeader kind={groupBy} title={section.label} count={section.items.length}
                            mode={section.mode} status={section.status} />
                        </td>
                      </tr>
                    )}
                    {section.items.map((r) => {
                      const rowCohort = cohortFor(r);
                      const direct = rowCohort?.template?.passMode === "none";
                      const passed = direct || (rowCohort && r.totalPoints >= rowCohort.pointsThreshold);
                      const threshold = rowCohort?.pointsThreshold ?? 0;
                      const pct = direct
                        ? 100
                        : threshold > 0
                          ? Math.min(100, Math.round((r.totalPoints / threshold) * 100))
                          : 100;
                      return (
                        <tr key={r.teacherId} className="hover:bg-(--surface-hover)/60 align-top max-lg:!grid max-lg:grid-cols-2 max-lg:[&>td]:min-w-0 max-lg:[&>td]:py-2">
                          <td className="py-2.5 px-3 max-lg:col-span-2">
                            <Link
                              href={`/teachers/${r.teacherId}?tab=preservice`}
                              className="font-bold hover:text-brand hover:underline"
                            >
                              {r.name}
                            </Link>
                            <div className="text-[11px] text-muted mt-0.5">
                              <div className="flex flex-wrap gap-1">
                                <ProjectBadge project={r.project} size="xs" className="max-w-full !whitespace-normal break-all" />
                                <CohortBadge kind="preservice" name={rowCohort?.name} mode={rowCohort?.mode} size="xs"
                                  className="max-w-full !whitespace-normal break-all" />
                              </div>
                              第{r.trainingRound}轮
                              {primaryFor(r)}
                            </div>
                            {r.stage === "职前淘汰" && (
                              <StatusBadge tone="danger" label="未通过" className="mt-1" />
                            )}
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="mb-1 text-muted lg:hidden">材料</div>
                            <ReadinessChips
                              readiness={r.readiness}
                              editable={Boolean(canToggleReadiness && r.enrollmentId)}
                              onToggle={(field) => void toggleReadiness(r, field)}
                            />
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="mb-1 text-muted lg:hidden">积分 / 门槛</div>
                            <StatusBadge
                              tone={direct || !r.currentScores ? "neutral" : passed ? "success" : r.specialExamOverride ? "brand" : "danger"}
                              icon={
                                direct || !r.currentScores ? undefined : passed ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                )
                              }
                              label={
                                direct
                                  ? (r.currentScores ? `${r.totalPoints} 分 · 免门槛` : "免门槛 · 分数待核对")
                                  : !rowCohort || !r.currentScores
                                    ? (r.specialExamOverride ? "特批 · 分数待核对" : "本期积分待核对")
                                    : !passed && r.specialExamOverride
                                      ? `${r.totalPoints} / ${threshold} 分 · 特批`
                                      : `${r.totalPoints} / ${threshold} 分`
                              }
                            />
                            {!direct && rowCohort && r.currentScores && <div className="mt-1.5 h-1.5 w-full max-w-[180px] overflow-hidden rounded-full bg-(--surface-subtle)">
                              <div
                                className={`h-full rounded-full ${passed ? "bg-(--growth-color)" : "bg-(--brand-color)"}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>}
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="mb-1 text-muted lg:hidden">功底测</div>
                            <span className="inline-flex items-center rounded-lg border border-(--border-subtle) surface-subtle px-2 py-1 font-bold tabular-nums whitespace-nowrap">
                              {r.subjectTestScore !== "" ? `${r.subjectTestScore} 分` : "待录"}
                            </span>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="mb-1 text-muted lg:hidden">带教重点摘要</div>
                            <div className="flex flex-wrap gap-1">
                              {r.focusTags.slice(0, 2).map((tag) => (
                                <span
                                  key={tag}
                                  className="surface-warm-soft border border-(--warm-border) rounded-md px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap"
                                >
                                  {tag}
                                </span>
                              ))}
                              {r.focusTags.length > 2 && (
                                <span className="inline-flex items-center rounded-md border border-(--border-subtle) surface-subtle px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                                  +{r.focusTags.length - 2}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 truncate text-[11px] text-secondary" title={r.first4WeeksFocus}>
                              {r.first4WeeksFocus || "暂无重点建议"}
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="mb-1 text-muted lg:hidden">阶段观察</div>
                            <StatusBadge
                              tone={
                                r.trainerStageEval || r.trainerAttitudeEval || r.trainerSocialEval
                                  ? "success"
                                  : "neutral"
                              }
                              label={
                                r.trainerStageEval || r.trainerAttitudeEval || r.trainerSocialEval
                                  ? "已填写"
                                  : "待补充"
                              }
                            />
                            <div className="mt-1 truncate text-[11px] text-secondary" title={r.trainerStageEval}>
                              {r.trainerStageEval || "—"}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 space-y-1.5 max-lg:col-span-2">
                            <button
                              type="button"
                              onClick={() => setDrawerId(r.teacherId)}
                              className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                                canScore
                                  ? "btn-primary-glow"
                                  : "btn-secondary"
                              }`}
                            >
                              {canScore ? "打分与评价" : "查看详情"}
                              <ChevronRight className="w-3.5 h-3.5 inline ml-0.5" aria-hidden="true" />
                            </button>
                            {r.stage === "职前培训中" && (
                              <IssueActivationButton teacherProfileId={r.teacherId} name={r.name} />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
          {scoringRows.length > 0 && (
            <TablePaginationFooter
              total={scoringRows.length}
              page={scoringSafePage}
              pageSize={SCORING_PAGE_SIZE}
              onPageChange={setScoringPage}
              unitLabel="人"
            />
          )}
        </div>
          ) : (
            <div className="card-surface">
              <div className="overflow-x-auto">
                <table className="w-full min-w-max text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-30">
                    <tr className="border-b border-(--border-subtle) surface-subtle text-secondary font-bold">
                      <th className="preservice-sticky-head preservice-sticky-left-0 w-10 py-2.5 px-2">
                        <TactileCheckbox
                          checked={
                            pageInCampIds.length > 0 &&
                            pageInCampIds.every((id) =>
                              selectedScoringInCampIds.includes(id)
                            )
                          }
                          onChange={togglePageSelection}
                          disabled={pageInCampIds.length === 0}
                          name="全选本页在训"
                          className="items-center"
                        />
                      </th>
                      <th className="preservice-sticky-head preservice-sticky-left-select preservice-sticky-edge-left min-w-[190px] py-2.5 px-3">
                        学员
                      </th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">材料</th>
                      {activeTemplateItems.map((item) => (
                        <th key={item.code} className="py-2.5 px-2 text-center whitespace-nowrap">
                          <span className="block">{item.label}</span>
                          <span className="block text-[10px] font-normal text-muted">
                            满分 {item.maxScore}
                          </span>
                        </th>
                      ))}
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">功底测</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">资格</th>
                      <th className="preservice-sticky-head preservice-sticky-right-0 preservice-sticky-edge-right py-2.5 px-2 whitespace-nowrap">
                        操作
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {scoringRows.length === 0 ? (
                      <tr>
                        <td colSpan={activeTemplateItems.length + 6}>
                          <EmptyState
                            illustration="garden"
                            title="暂无学员"
                          />
                        </td>
                      </tr>
                    ) : (
                      pageSections.map((section) => (
                        <React.Fragment key={section.key}>
                          {groupBy !== "none" && (
                            <tr>
                              <td colSpan={activeTemplateItems.length + 6}>
                                <GroupHeader
                                  kind={groupBy}
                                  title={section.label}
                                  count={section.items.length}
                                  mode={section.mode}
                                  status={section.status}
                                />
                              </td>
                            </tr>
                          )}
                          {section.items.map((r) => {
                            const rowCohort = cohortFor(r);
                            const direct = rowCohort?.template?.passMode === "none";
                            const threshold = rowCohort?.pointsThreshold ?? 0;
                            const passed = direct || Boolean(rowCohort && r.totalPoints >= threshold);
                            const dropped = r.stage === "职前淘汰";
                            const inCamp = r.stage === "职前培训中";
                            const selected =
                              inCamp && selectedScoringInCampIds.includes(r.teacherId);
                            return (
                              <tr
                                key={r.teacherId}
                                className={`group align-top hover:bg-(--surface-hover)/60 ${
                                  dropped ? "opacity-80" : ""
                                }`}
                              >
                                <td className="preservice-sticky-cell preservice-sticky-left-0 py-2.5 px-2">
                                  <TactileCheckbox
                                    checked={selected}
                                    disabled={!inCamp}
                                    onChange={(checked) => toggleRowSelected(r.teacherId, checked)}
                                    name={`选择${r.name}`}
                                    className="items-center"
                                  />
                                </td>
                                <td className="preservice-sticky-cell preservice-sticky-left-select preservice-sticky-edge-left py-2.5 px-3">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Link
                                      href={`/teachers/${r.teacherId}?tab=preservice`}
                                      className="font-bold hover:text-brand hover:underline"
                                    >
                                      {r.name}
                                    </Link>
                                    {dirtyIds.has(r.teacherId) && (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-(--warm-text)">
                                        <span
                                          aria-hidden="true"
                                          className="size-1.5 rounded-full bg-(--warm-color)"
                                        />
                                        未保存
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted">
                                    <ProjectBadge
                                      project={r.project}
                                      size="xs"
                                      className="max-w-full !whitespace-normal break-all"
                                    />
                                    <CohortBadge
                                      kind="preservice"
                                      name={rowCohort?.name}
                                      mode={rowCohort?.mode}
                                      size="xs"
                                      className="max-w-full !whitespace-normal break-all"
                                    />
                                    <span>第{r.trainingRound}轮</span>
                                  </div>
                                  {primaryFor(r)}
                                  {dropped && (
                                    <StatusBadge tone="danger" label="未通过" className="mt-1" />
                                  )}
                                </td>
                                <td className="py-2.5 px-2">
                                  <ReadinessChips
                                    readiness={r.readiness}
                                    editable={Boolean(canToggleReadiness && r.enrollmentId)}
                                    onToggle={(field) => void toggleReadiness(r, field)}
                                  />
                                </td>
                                {activeTemplateItems.map((item) => (
                                  <td key={item.code} className="py-2.5 px-1.5 text-center">
                                    <input
                                      type="number"
                                      min={0}
                                      max={item.maxScore}
                                      step={1}
                                      disabled={!canScore || !inCamp}
                                      placeholder="待评" value={r.scores[item.code] ?? ""}
                                      data-grid-col={item.code}
                                      aria-label={`${r.name} ${item.label}`}
                                      title={
                                        r.templateOnly.includes(item.code)
                                          ? "尚未评分"
                                          : undefined
                                      }
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        updateRowScoreById(
                                          r.teacherId,
                                          item.code,
                                          raw === "" ? "" : Number(raw),
                                          item.maxScore,
                                          activeTemplateItems
                                        );
                                      }}
                                      onKeyDown={(e) => handleGridKeyDown(e, item.code)}
                                      className={`input-refined w-14 px-1 py-1 text-center text-xs tabular-nums ${
                                        r.templateOnly.includes(item.code)
                                          ? "border-(--warm-border)"
                                          : ""
                                      }`}
                                    />
                                  </td>
                                ))}
                                <td className="py-2.5 px-1.5 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    disabled={!canScore || !inCamp}
                                    value={r.subjectTestScore === "" ? "" : r.subjectTestScore}
                                    data-grid-col="subjectTestScore"
                                    aria-label={`${r.name} 功底测成绩`}
                                    placeholder="待录"
                                    onChange={(e) =>
                                      updateSubjectScoreById(r.teacherId, e.target.value)
                                    }
                                    onKeyDown={(e) =>
                                      handleGridKeyDown(e, "subjectTestScore")
                                    }
                                    className="input-refined w-16 px-1 py-1 text-center text-xs tabular-nums"
                                  />
                                </td>
                                <td className="py-2.5 px-2 whitespace-nowrap">
                                  <div className="font-bold tabular-nums">
                                    {direct
                                      ? `${r.totalPoints} 分`
                                      : `${r.totalPoints} / ${threshold} 分`}
                                  </div>
                                  <StatusBadge
                                    className="mt-1"
                                    tone={
                                      dropped
                                        ? "danger"
                                        : direct || !rowCohort || !r.currentScores
                                          ? "neutral"
                                          : passed
                                            ? "success"
                                            : r.specialExamOverride
                                              ? "brand"
                                              : "danger"
                                    }
                                    label={
                                      dropped
                                        ? "已结束未通过"
                                        : direct
                                          ? (r.currentScores ? "免门槛" : "免门槛 · 分数待核对")
                                          : !rowCohort || !r.currentScores
                                            ? (r.specialExamOverride ? "特批 · 分数待核对" : "本期积分待核对")
                                            : passed
                                              ? "已达标"
                                              : r.specialExamOverride
                                                ? "已特批"
                                                : "未达标"
                                    }
                                  />
                                  {inCamp && r.templateOnly.length > 0 && (
                                    <div className="mt-1 text-[10px] text-muted">
                                      还有项目待评
                                    </div>
                                  )}
                                </td>
                                <td className="preservice-sticky-cell preservice-sticky-right-0 preservice-sticky-edge-right py-2.5 px-2">
                                  <div className="flex flex-col items-start gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setDrawerId(r.teacherId)}
                                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                                        canScore ? "btn-primary-glow" : "btn-secondary"
                                      }`}
                                    >
                                      详细评价
                                      <ChevronRight
                                        className="w-3.5 h-3.5 inline ml-0.5"
                                        aria-hidden="true"
                                      />
                                    </button>
                                    {inCamp && (
                                      <IssueActivationButton
                                        teacherProfileId={r.teacherId}
                                        name={r.name}
                                      />
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {scoringRows.length > 0 && (
                <TablePaginationFooter
                  total={scoringRows.length}
                  page={scoringSafePage}
                  pageSize={SCORING_PAGE_SIZE}
                  onPageChange={setScoringPage}
                  unitLabel="人"
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* Spacious Scoring SlideDrawer */}
      {activeRow && (
        <SlideDrawer
          open={activeRow != null}
          onClose={() => setDrawerId(null)}
          maxWidth="max-w-2xl"
          title={
            <span className="flex flex-wrap items-center gap-2">
              {activeRow.name}
              <ProjectBadge project={activeRow.project} />
              <CohortBadge kind="preservice" name={cohortFor(activeRow)?.name} mode={cohortFor(activeRow)?.mode} showPrefix />
              <StatusBadge
                tone={
                  (() => {
                    const rc = cohorts.find(c => c.id === activeRow.cohortId);
                    const direct = rc?.template?.passMode === "none";
                    const passed = direct || (rc && activeRow.totalPoints >= rc.pointsThreshold);
                    return direct || !activeRow.currentScores ? "neutral" : passed ? "success" : activeRow.specialExamOverride ? "brand" : "danger";
                  })()
                }
                label={`${activeRow.totalPoints} 分${activeRowCohort?.template?.passMode === "none" ? " · 免门槛" : !activeRow.currentScores ? " · 待核对" : ""}`}
              />
            </span>
          }
          subtitle={`第 ${activeRow.trainingRound} 轮 · ${displayStageLabel(activeRow.stage)}`}
          headerExtra={
            canEditDrawerRow ? (
              <button
                type="button"
                onClick={() => fillFullPoints(drawerIdx, drawerTemplateItems)}
                className="btn-secondary border !py-1 !px-2.5 text-xs cursor-pointer"
              >
                <Sparkles className="w-3 h-3 inline mr-1" aria-hidden="true" />
                一键全项满分
              </button>
            ) : undefined
          }
          footer={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={position === 0}
                  onClick={() => setDrawerId(queue[position - 1].teacherId)}
                  className="btn-secondary px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ← 上一位
                </button>
                <span className="text-xs font-bold tabular-nums text-secondary">
                  {position + 1} / {queue.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerId(null)}
                  className="btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  关闭
                </button>
                {canEditDrawerRow && (
                  <>
                    <button
                      type="button"
                      disabled={drawerSaving}
                      onClick={() => handleDrawerSave()}
                      className="btn-secondary border px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {drawerSaving ? "保存中..." : "保存并关闭"}
                    </button>
                    {position < queue.length - 1 && (
                      <button
                        type="button"
                        disabled={drawerSaving}
                        onClick={() => handleDrawerSave({ advance: true })}
                        className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        保存并切下一位 →
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-5">
            {drawerErr && (
              <div role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                {drawerErr}
              </div>
            )}
            {activeRow.stage !== "职前培训中" && (
              <div className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
                该学员已结束培训（{displayStageLabel(activeRow.stage)}），当前仅支持只读查看记录。
              </div>
            )}
            {/* Section 1: 分项积分打分 */}
            <section className="space-y-3">
              <h3 className="text-sm font-extrabold">分项积分打分</h3>
              <p className="text-xs text-secondary">没观察到的项目可以留空。填写 0 分表示已经评过，保存评语不会替其他项目打分。</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {drawerTemplateItems.map((item) => (
                  <ScoreStepper
                    key={item.code}
                    allowEmpty placeholder="待评" value={activeRow.scores[item.code] ?? ""}
                    onChange={(v) =>
                      updateRowScore(drawerIdx, item.code, v, item.maxScore, drawerTemplateItems)
                    }
                    min={0}
                    max={item.maxScore}
                    disabled={!canEditDrawerRow}
                    label={item.label}
                    hint={`${formatDayHint(item.day)} · 满分 ${item.maxScore}${activeRow.templateOnly.includes(item.code) ? " · 待评" : ""}`}
                    quickValues={[{ label: "0", value: 0 }, { label: "满分", value: item.maxScore }]}
                  />
                ))}
              </div>
            </section>

            {/* Section 2: 学科功底测 */}
            <section className="space-y-3 border-t border-(--border-subtle) pt-4">
              <h3 className="text-sm font-extrabold">学科功底测</h3>
              <ScoreStepper
                value={activeRow.subjectTestScore}
                onChange={(v) => updateRowField(drawerIdx, "subjectTestScore", v)}
                min={0}
                max={100}
                allowEmpty
                disabled={!canEditDrawerRow}
                label="学科功底测成绩"
                hint="0–100 分"
                placeholder="未录入"
                quickValues={[{ label: "60", value: 60 }, { label: "80", value: 80 }, { label: "90", value: 90 }]}
              />
            </section>

            {/* Section 3: 重点关注标签 & 前 4 周带教建议 */}
            <section className="space-y-3 border-t border-(--border-subtle) pt-4">
              <h3 className="text-sm font-extrabold">重点关注标签与前 4 周带教建议 · 新师可见</h3>
              <div className="flex flex-wrap gap-2">
                {PRESERVICE_FOCUS_TAGS.map((tag) => {
                  const selected = activeRow.focusTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={!canEditDrawerRow}
                      onClick={() => toggleRowTag(drawerIdx, tag)}
                      className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        selected
                          ? "surface-warm-soft border-(--warm-border) font-bold"
                          : "bg-(--surface-card) border-(--border-subtle) text-secondary hover:border-(--warm-border)"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <textarea
                rows={3}
                disabled={!canEditDrawerRow}
                value={activeRow.first4WeeksFocus}
                onChange={(e) => updateRowField(drawerIdx, "first4WeeksFocus", e.target.value)}
                placeholder="前 4 周带教重点建议（如课堂节奏、家校沟通、板书规范...）"
                className="input-refined w-full p-3 text-sm"
              />
            </section>

            {/* Section 4: 阶段观察与评价 */}
            <section className="space-y-3 border-t border-(--border-subtle) pt-4">
              <h3 className="text-sm font-extrabold">阶段观察与评价 · 仅内部可见，新师不可见</h3>
              <div className="space-y-3">
                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <label className="text-secondary block text-xs font-semibold">课堂 / 阶段表现</label>
                    <TrainerEvalQuickLevels
                      value={activeRow.trainerStageEval}
                      disabled={!canEditDrawerRow}
                      onChange={(level) =>
                        updateRowField(
                          drawerIdx,
                          "trainerStageEval",
                          applyTrainerEvalLevel(activeRow.trainerStageEval, level)
                        )
                      }
                    />
                  </div>
                  <textarea
                    rows={2}
                    disabled={!canEditDrawerRow}
                    value={activeRow.trainerStageEval}
                    onChange={(e) => updateRowField(drawerIdx, "trainerStageEval", e.target.value)}
                    placeholder="课堂/阶段表现观察..."
                    className="input-refined w-full h-11 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <label className="text-secondary block text-xs font-semibold">态度与抗压能力</label>
                    <TrainerEvalQuickLevels
                      value={activeRow.trainerAttitudeEval}
                      disabled={!canEditDrawerRow}
                      onChange={(level) =>
                        updateRowField(
                          drawerIdx,
                          "trainerAttitudeEval",
                          applyTrainerEvalLevel(activeRow.trainerAttitudeEval, level)
                        )
                      }
                    />
                  </div>
                  <input
                    disabled={!canEditDrawerRow}
                    value={activeRow.trainerAttitudeEval}
                    onChange={(e) => updateRowField(drawerIdx, "trainerAttitudeEval", e.target.value)}
                    placeholder="态度与抗压能力观察..."
                    className="input-refined w-full h-11 px-3 text-sm"
                  />
                </div>
                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <label className="text-secondary block text-xs font-semibold">沟通与团队融入</label>
                    <TrainerEvalQuickLevels
                      value={activeRow.trainerSocialEval}
                      disabled={!canEditDrawerRow}
                      onChange={(level) =>
                        updateRowField(
                          drawerIdx,
                          "trainerSocialEval",
                          applyTrainerEvalLevel(activeRow.trainerSocialEval, level)
                        )
                      }
                    />
                  </div>
                  <input
                    disabled={!canEditDrawerRow}
                    value={activeRow.trainerSocialEval}
                    onChange={(e) => updateRowField(drawerIdx, "trainerSocialEval", e.target.value)}
                    placeholder="沟通与团队融入观察..."
                    className="input-refined w-full h-11 px-3 text-sm"
                  />
                </div>
              </div>
            </section>

            {/* Section 5: 例外与清理 */}
            {(canEditDrawerRow || (canException && activeRow.stage === "职前培训中")) && (
              <section className="space-y-3 border-t border-(--border-subtle) pt-4">
                <h3 className="text-sm font-extrabold">例外与清理</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {canEditDrawerRow && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmErr("");
                        setConfirmAction({
                          kind: "clear_scores",
                          row: activeRow,
                          title: `确认清空「${activeRow.name}」的误录分项？`,
                          description: "将清空该学员本轮已录入的分项积分，等待重新打分；不会影响快录表中其他学员尚未保存的改动。",
                          confirmLabel: "确认清空",
                        });
                      }}
                      className="btn-secondary border px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Eraser className="w-3 h-3 inline mr-1" aria-hidden="true" /> 清空误录
                    </button>
                  )}
                  {(() => {
                    const rc = cohorts.find(c => c.id === activeRow.cohortId);
                    const direct = rc?.template?.passMode === "none";
                    const passed = direct || (rc && activeRow.totalPoints >= rc.pointsThreshold);
                    return (
                      !passed &&
                      canException &&
                      activeRow.stage === "职前培训中" &&
                      !activeRow.specialExamOverride
                    );
                  })() && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionReason("");
                        setActionModal({
                          type: "override_exam_entry",
                          teacherId: activeRow.teacherId,
                          name: activeRow.name,
                        });
                      }}
                      className="surface-brand-soft border border-(--brand-soft-border) px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      特批参试
                    </button>
                  )}
                </div>
              </section>
            )}
          </div>
        </SlideDrawer>
      )}

      {/* 终试考核 */}
      {activeTab === "final_exam" && (
        <div className="space-y-4">
          <BentoCard className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-1.5 text-sm font-bold">
                  <UserCheck className="h-4 w-4 text-brand" aria-hidden="true" />
                  终试考核总览
                </h2>
                <p className="mt-1 text-xs text-secondary">
                  当前范围：{project === "全部" ? "全部项目" : project}
                  {activeCohort ? ` · ${activeCohort.name}` : ""}
                </p>
              </div>
              <Link
                href={finalExamHref}
                className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
              >
                进入完整评委打分台 →
              </Link>
            </div>

            <div
              className={`grid gap-3 ${
                canDrawFinalExam ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"
              }`}
            >
              <div className="surface-brand-soft rounded-xl border p-3">
                <div className="text-[11px] font-semibold text-secondary">终试资格人数</div>
                <div className="mt-1 text-xl font-extrabold tabular-nums">
                  {finalExamEligibleCount}
                </div>
                <p className="text-[11px] text-secondary">已完成本期报名并取得终试资格</p>
              </div>
              <div className="surface-growth-soft rounded-xl border p-3">
                <div className="text-[11px] font-semibold text-secondary">已评分人数</div>
                <div className="mt-1 text-xl font-extrabold tabular-nums">
                  {finalExamScoredCount}
                  <span className="ml-1 text-xs font-semibold text-secondary">
                    / {finalExamEligibleCount} 人
                  </span>
                </div>
                <p className="text-[11px] text-secondary">至少收到一份当轮评委评分</p>
              </div>
              {canDrawFinalExam && (
                <div className="surface-subtle rounded-xl border p-3">
                  <div className="text-[11px] font-semibold text-secondary">抽签锁定状态</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {cohortId === "全部" ? (
                      <span className="text-xs text-secondary">请选择具体批次查看</span>
                    ) : finalExamDraw ? (
                      <StatusBadge
                        tone={finalExamDraw.drawLocked ? "success" : "warm"}
                        label={finalExamDraw.drawLocked ? "抽签已锁定" : "尚未锁定"}
                      />
                    ) : (
                      <span className="text-xs text-secondary">状态待核对</span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-secondary">
                    {finalExamDraw?.drawLocked && finalExamDraw.drawLockedAt
                      ? `锁定时间：${String(finalExamDraw.drawLockedAt).replace("T", " ").slice(0, 16)}`
                      : "锁定后按顺位开展评分"}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
                <span>评分进度</span>
                <span className="font-bold tabular-nums text-(--page-text)">
                  {finalExamProgress}%
                </span>
              </div>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full border border-(--border-subtle) bg-(--surface-subtle)"
                role="progressbar"
                aria-label="终试评分进度"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={finalExamProgress}
              >
                <div
                  className="h-full rounded-full bg-(--brand-color)"
                  style={{ width: `${finalExamProgress}%` }}
                />
              </div>
            </div>
            {canDrawFinalExam && finalExamDrawError && (
              <p role="alert" className="surface-danger-soft rounded-xl border p-2.5 text-xs">
                {finalExamDrawError}
              </p>
            )}
          </BentoCard>

          {finalExamError && (
            <div
              role="alert"
              className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
            >
              <span>{finalExamError}</span>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs font-semibold"
                onClick={() => setActiveTab("scoring")}
              >
                返回成绩录入
              </button>
            </div>
          )}

          {finalExamLoading ? (
            <BentoCard>
              <p role="status" className="py-8 text-center text-sm text-secondary">
                正在读取本批次终试数据…
              </p>
            </BentoCard>
          ) : finalExamGroupList.length === 0 ? (
            <BentoCard>
              <EmptyState
                compact
                illustration="caught-up"
                title="暂无考生"
              />
            </BentoCard>
          ) : (
            <div className="space-y-4">
              {finalExamGroupList.map(({ group, members }) => {
                const pendingCount = members.filter((t) => !t.examEntry?.hasCurrentScore).length;
                return (
                  <BentoCard key={group} padding="sm" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">{group}</h3>
                      <span className="text-xs text-secondary tabular-nums">
                        共 {members.length} 人 · 待评分 {pendingCount} 人
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[560px] text-xs">
                        <thead>
                          <tr className="border-b border-(--border-subtle) text-left text-secondary">
                            <th className="py-2 pr-3 font-bold">顺位</th>
                            <th className="py-2 pr-3 font-bold">学员</th>
                            <th className="py-2 pr-3 font-bold">项目</th>
                            <th className="py-2 pr-3 font-bold">资格</th>
                            <th className="py-2 pr-3 font-bold">评分进度</th>
                            <th className="py-2 font-bold">结论汇总</th>
                          </tr>
                        </thead>
                        <tbody>
                          {members.map((t) => {
                            const locked = Boolean(t.blindReviewLocked);
                            const currentExams = locked
                              ? []
                              : (t.finalExams || []).filter(
                                  (exam) => exam.isCurrent && !exam.masked && exam.countsForAdmission !== false
                                );
                            const passCount = currentExams.filter(
                              (exam) => exam.result === "通过"
                            ).length;
                            const conclusion = locked
                              ? "盲评进行中"
                              : t.finalDecisionStatus &&
                                  t.finalDecisionStatus !== "待定"
                                ? t.finalDecisionStatus === "待目标项目确认接收"
                                  ? "待目标项目确认接收"
                                  : t.finalDecisionStatus
                                : currentExams.length > 0
                                  ? `已收 ${currentExams.length} 份评定（通过 ${passCount} 份）`
                                  : "待评分";
                            return (
                              <tr key={t.id} className="border-b border-(--border-subtle) last:border-b-0">
                                <td className="py-2.5 pr-3 font-bold tabular-nums text-secondary">
                                  {t.drawOrder ?? "—"}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <Link
                                    href={`/teachers/${t.id}?tab=preservice`}
                                    className="font-bold text-(--page-text) hover:text-brand hover:underline"
                                  >
                                    {t.name}
                                  </Link>
                                </td>
                                <td className="py-2.5 pr-3 text-secondary">{t.project}</td>
                                <td className="py-2.5 pr-3">
                                  <StatusBadge
                                    tone={t.examEntry?.eligible ? "brand" : "neutral"}
                                    label={t.examEntry?.eligible ? "已具资格" : "待核对"}
                                  />
                                </td>
                                <td className="py-2.5 pr-3">
                                  <StatusBadge
                                    tone={
                                      t.examEntry?.hasCurrentScore ? "success" : "warm"
                                    }
                                    label={
                                      t.examEntry?.hasCurrentScore ? "已评分" : "待评分"
                                    }
                                  />
                                </td>
                                <td className="py-2.5">
                                  {locked ? (
                                    <span className="surface-warm-soft inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold">
                                      盲评进行中，暂不展示其他评委意见与结论
                                    </span>
                                  ) : (
                                    <span className="font-semibold">{conclusion}</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </BentoCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 分班与二培待入营池 */}
      {activeTab === "enrollment" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {canSeeRoster && (roster.failed ? (
            <div role="alert" className="surface-danger-soft flex flex-wrap items-center gap-2 rounded-xl p-3 text-xs lg:col-span-2">
              培训师名单暂未加载，分班仍可照常办理。
              <button type="button" className="btn-secondary" onClick={roster.reload}>重试</button>
            </div>
          ) : roster.data ? (
            <TrainerAssignments key={rosterScope} roster={{ ...roster.data, rows: visibleMembers }}
              trainer={trainer} reload={roster.reload} />
          ) : <p role="status" className="text-secondary text-xs lg:col-span-2">正在核对本期培训师…</p>)}
          {/* Left: 待入营 + 二培待分班 */}
          <BentoCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm">
                待入营 & 二培回流池（{pendingPool.length} 人）
              </h2>
              {canManageCohort && (
                <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                  <SelectField
                    value={enrollCohortId}
                    onChange={e => setEnrollCohortId(e.target.value)}
                    aria-label="入营目标期次"
                    wrapperClassName="min-w-0 max-w-full"
                    className="!w-auto max-w-full text-xs font-semibold"
                  >
                    <option value="">请选择入营目标期次</option>
                    {cohorts
                      .filter((c) => c.status === "进行中")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </SelectField>
                  <button
                    type="button"
                    disabled={selectedPendingIds.length === 0 || !enrollCohortId}
                    onClick={handleBatchEnroll}
                    className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    批量入营 ({selectedPendingIds.length})
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={pendingSearch}
                  onChange={(e) => setPendingSearch(e.target.value)}
                  placeholder="搜索姓名 / 项目"
                  aria-label="搜索待入营学员姓名或项目"
                  className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              {canManageCohort && (
                <>
                  <button
                    type="button"
                    disabled={filteredPendingPool.length === 0}
                    onClick={() => setSelectedPendingIds(filteredPendingPool.map((p) => p.id))}
                    className="btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    全选当前候选
                  </button>
                  <button
                    type="button"
                    disabled={selectedPendingIds.length === 0}
                    onClick={() => setSelectedPendingIds([])}
                    className="btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    清空选择
                  </button>
                </>
              )}
            </div>

            <div className="max-h-[460px] space-y-4 overflow-y-auto pr-1">
            {pendingRetrainFiltered.length > 0 && (
              <div className="space-y-2">
                <div className="surface-warm-soft text-xs font-bold flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> 二培待分班池（{pendingRetrainFiltered.length} 人，将保留前轮记录进入下一轮）
                </div>
                {pendingRetrainFiltered.map((p) => (
                  <TactileCheckbox
                    key={p.id}
                    checked={selectedPendingIds.includes(p.id)}
                    onChange={() =>
                      setSelectedPendingIds((prev) =>
                        prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                      )
                    }
                    className="surface-warm-soft rounded-xl border border-(--warm-border) p-3"
                    label={
                      <span>
                        <span className="font-bold">
                          {p.name}（{p.project} · 即将第 {p.trainingRound} 轮）
                        </span>
                        <span className="block text-(--warm-text) mt-0.5 font-normal">
                          {p.finalDecisionNote || "二培打磨"}
                        </span>
                      </span>
                    }
                  />
                ))}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-bold text-secondary">初试待入营池（{pendingWaitFiltered.length} 人）</div>
              {pendingWaitFiltered.length === 0 ? (
                <EmptyState
                  compact
                  illustration="caught-up"
                  title={pendingQuery ? "无匹配候选" : "暂无待入营"}
                />
              ) : (
                pendingWaitFiltered.map((p) => (
                  <TactileCheckbox
                    key={p.id}
                    checked={selectedPendingIds.includes(p.id)}
                    onChange={() =>
                      setSelectedPendingIds((prev) =>
                        prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                      )
                    }
                    className="surface-subtle rounded-xl border border-(--border-subtle) p-3"
                    label={
                      <span>
                        <span className="font-bold">
                          {p.name} · {p.project} · {p.schoolTag}
                        </span>
                        <span className="text-secondary mt-0.5 block font-normal">
                          {p.university} · 意向：{p.targetCampus || "-"}
                        </span>
                      </span>
                    }
                  />
                ))
              )}
            </div>
            </div>
          </BentoCard>

          {/* Right: 当前在营异动与撤回/恢复 */}
          <BentoCard className="space-y-3">
            <h2 className="font-bold text-sm">
              在营学员调度、误拉撤回与恢复在训（{filteredRows.length} 人）
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={enrollmentSearch}
                  onChange={(e) => {
                    setEnrollmentSearch(e.target.value);
                    setEnrollmentPage(1);
                  }}
                  placeholder="搜索学员姓名"
                  aria-label="搜索在营学员姓名"
                  className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="按状态筛选在营学员"
              >
                {ENROLLMENT_STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={enrollmentStatus === opt.value}
                    onClick={() => {
                      setEnrollmentStatus(opt.value);
                      setEnrollmentPage(1);
                    }}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                      enrollmentStatus === opt.value
                        ? "border-(--brand-color) bg-(--brand-soft) text-brand ring-1 ring-(--brand-color)/30"
                        : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {filteredRows.length === 0 ? (
              <EmptyState
                illustration="garden"
                title="暂无学员"
              />
            ) : enrollmentFiltered.length === 0 ? (
              <EmptyState
                illustration="garden"
                title="无匹配学员"
              />
            ) : (
              <>
              <div className="space-y-2.5">
                {pagedEnrollmentRows.map((r) => (
                  <div
                    key={r.teacherId}
                    className="p-3 rounded-xl border border-(--border-subtle) surface-subtle flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <strong>{r.name}</strong>
                      <span className="text-secondary ml-2">
                        {r.project} · 第{r.trainingRound}轮 · {displayStageLabel(r.stage)} · {r.totalPoints}分
                      </span>
                      {primaryFor(r)}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.stage === "职前淘汰" ? (
                        canException && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmErr("");
                              setConfirmAction({
                                kind: "restore_dropout",
                                row: r,
                                title: `确认恢复「${r.name}」在训状态？`,
                                description: "将恢复该学员在当前期次的在训资格，可继续参与后续评分与终试。",
                                confirmLabel: "确认恢复",
                              });
                            }}
                            className="btn-secondary px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3 inline mr-1" /> 恢复误标
                          </button>
                        )
                      ) : (
                        <>
                          <IssueActivationButton teacherProfileId={r.teacherId} name={r.name} />
                          {canManageCohort && r.examCount === 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmErr("");
                                setConfirmAction({
                                  kind: "revert_enroll",
                                  row: r,
                                  title: `确认撤回「${r.name}」的入营记录？`,
                                  description: "将把该学员从当前期次移出，并退回到待入营或二培待分班池。",
                                  confirmLabel: "确认撤回",
                                });
                              }}
                              className="btn-secondary px-2 py-1 rounded-lg font-semibold cursor-pointer"
                            >
                              撤回入营
                            </button>
                          )}
                          {canManageCohort && (
                            <button
                              type="button"
                              onClick={() => {
                                setTransferTargetCohortId("");
                                setActionReason("");
                                setActionModal({
                                  type: "transfer_cohort",
                                  teacherId: r.teacherId,
                                  name: r.name,
                                });
                              }}
                              className="surface-brand-soft border border-(--brand-soft-border) px-2 py-1 rounded-lg font-semibold cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3 h-3 inline mr-1" /> 调期
                            </button>
                          )}
                          {canException && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionReason("");
                                  setActionModal({
                                    type: "mark_noshow",
                                    teacherId: r.teacherId,
                                    name: r.name,
                                  });
                                }}
                                className="surface-warm-soft border border-(--warm-border) px-2 py-1 rounded-lg font-semibold cursor-pointer"
                              >
                                <UserX className="w-3 h-3 inline mr-1" /> 爽约
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionReason("");
                                  setActionModal({
                                    type: "drop_out",
                                    teacherId: r.teacherId,
                                    name: r.name,
                                  });
                                }}
                                className="surface-danger-soft border border-(--danger-border) px-2 py-1 rounded-lg font-semibold cursor-pointer"
                              >
                                <Ban className="w-3 h-3 inline mr-1" /> 办理退营
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <TablePaginationFooter
                total={enrollmentFiltered.length}
                page={enrollmentSafePage}
                pageSize={ENROLLMENT_PAGE_SIZE}
                onPageChange={setEnrollmentPage}
                unitLabel="人"
              />
              </>
            )}
          </BentoCard>
        </div>
      )}

      {/* TAB 3: 心得与请假在线审阅 */}
      {activeTab === "inbox" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <BentoCard className="space-y-3">
            {trainer && (
              <SegmentedTabs<"mine" | "recent"> value={inboxView} size="sm" ariaLabel="心得范围"
                onChange={setInboxView}
                options={[
                  { value: "mine", label: "我负责 · 待点评心得" },
                  { value: "recent", label: "项目近期心得" },
                ]} />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-brand" aria-hidden="true" />
                {showMine ? (mine.data
                  ? "我负责 " + mine.data.assignedCount + " 人 · 待点评 " + mine.data.total + " 份"
                  : "我负责的心得") : "学员培训心得提交列表（" + recentFilteredSubmissions.length + " 份）"}
              </h2>
              {showMine && <button type="button" className="btn-secondary text-xs" onClick={mine.reload}>刷新心得</button>}
            </div>
            {!showMine && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-1 sm:max-w-xs">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={recentSearch}
                    onChange={(e) => {
                      setRecentSearch(e.target.value);
                      setRecentPage(1);
                    }}
                    placeholder="搜索学员姓名"
                    aria-label="搜索心得学员姓名"
                    className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
                <button
                  type="button"
                  aria-pressed={recentPendingOnly}
                  onClick={() => {
                    setRecentPendingOnly((prev) => !prev);
                    setRecentPage(1);
                  }}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                    recentPendingOnly
                      ? "border-(--brand-color) bg-(--brand-soft) text-brand ring-1 ring-(--brand-color)/30"
                      : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                  }`}
                >
                  仅看待处理
                </button>
              </div>
            )}
            {!showMine && cohortId === "全部" && submissionsTotal > allSubmissions.length && (
              <p className="surface-subtle rounded-xl px-3 py-2 text-xs leading-5 text-secondary">
                当前共拉取最近 {allSubmissions.length} 条记录（总计 {submissionsTotal} 条）；请切换到具体期次查看更早记录。
              </p>
            )}
            {showMine && (
              <div className="space-y-1 text-xs text-secondary wrap-anywhere">
                <p>当前范围：{project === "全部" ? "全部授权项目" : project} · {cohortId === "全部"
                  ? "全部在训期次" : activeCohort ? activeCohort.name + "（" + activeCohort.status + "）" : "期次待核对"}</p>
                {(cohortId !== "全部" || project !== "全部") && (
                  <button type="button" className="text-brand py-1 font-semibold hover:underline"
                    onClick={() => setPersonalScope({project: "全部", cohortId: "全部"})}>查看我负责的全部在训期次</button>
                )}
              </div>
            )}
            {showMine && mine.failed ? (
              <div role="alert" className="surface-danger-soft rounded-xl p-3 text-xs">待点评心得加载失败，请点击刷新心得重试。</div>
            ) : showMine && !mine.data ? (
              <p role="status" className="text-secondary text-xs">正在核对待点评心得…</p>
            ) : displayedSubmissions.length === 0 ? (
              <EmptyState
                illustration="caught-up"
                title={!showMine
                  ? (submissions.length > 0 ? "无匹配心得" : "暂无心得")
                  : mine.data?.assignedCount ? "暂无待点评" : "暂无学员"}
                action={
                  showMine && mine.data && mine.data.total === 0 && recentPendingSubmissionCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setInboxView("recent")}
                      className="btn-primary-glow px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      切到项目心得（{recentPendingSubmissionCount}）
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div key={showMine ? "mine-" + minePage : "recent-" + recentSafePage} className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {displayedSubmissions.map((s) => (
                  <BentoCard key={s.id} tone="subtle" padding="sm" className="text-xs space-y-2 wrap-anywhere">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong id={"review-" + s.id} tabIndex={-1}>{s.teacher.name}</strong>
                        <span className="text-secondary ml-2">
                          {s.teacher.project} · {s.teacher.cohortName && s.teacher.cohortName + " · "}{reflectionDay(s.dayLabel)} · {s.courseTitle}
                        </span>
                      </div>
                      <StatusBadge
                        tone={reflectionNeedsReview(s) ? "warm" : "success"}
                        label={reflectionNeedsReview(s) ? "待点评" : s.reviewedBy ? `点评人：${s.reviewedBy}` : "已点评 · 点评人待核对"}
                        icon={
                          !reflectionNeedsReview(s) ? (
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Hourglass className="w-3 h-3" aria-hidden="true" />
                          )
                        }
                      />
                    </div>
                    {primaryFor(s)}
                    <p className="leading-relaxed wrap-anywhere">{s.content}</p>
                    {s.reviewerComment && (
                      <div className="surface-brand-soft p-2 rounded">
                        现有批注（新师可见）：{s.reviewerComment}
                      </div>
                    )}
                    {s.enrollmentVerified === false && <p className="text-secondary">原报名待核对，暂不能点评。</p>}
                    {s.enrollmentVerified !== false && (canScore || canException) && (
                      <>
                      <p className="text-secondary">批注提交后新师可见。</p>
                      {!s.reviewedAt && (
                        <div className="flex flex-wrap gap-1.5">
                          {REFLECTION_REPLY_STARTERS.map((tip) => (
                            <button
                              key={tip}
                              type="button"
                              onClick={() =>
                                applyReplyStarter(setReviewComments, reviewKey(s), tip, s.reviewerComment ?? "")
                              }
                              className="surface-brand-soft inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold hover:border-(--brand-soft-border)"
                            >
                              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                              {tip}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          aria-label={s.teacher.name + "的心得批注，新师可见"}
                          disabled={savingReview === s.id}
                          value={reviewComments[reviewKey(s)] ?? s.reviewerComment ?? ""}
                          onChange={(e) =>
                            setReviewComments((prev) => ({ ...prev, [reviewKey(s)]: e.target.value }))
                          }
                          placeholder="填写审阅点评与改进建议..."
                          className="input-refined flex-1 px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          disabled={!!savingReview || !reviewComments[reviewKey(s)]?.trim() ||
                            reviewComments[reviewKey(s)]?.trim() === s.reviewerComment.trim()}
                          onClick={() => handleReviewSubmission(s)}
                          className="btn-primary-glow px-3 py-1.5 rounded-lg font-semibold cursor-pointer whitespace-nowrap"
                        >
                          保存批注
                        </button>
                      </div>
                      </>
                    )}
                  </BentoCard>
                ))}
              </div>
            )}
            {showMine && mine.data && minePages > 1 && (
              <TablePaginationFooter
                total={mine.data.total}
                page={minePage}
                pageSize={mine.data.pageSize}
                onPageChange={setMinePage}
                loading={!!savingReview}
                unitLabel="份"
              />
            )}
            {!showMine && recentFilteredSubmissions.length > 0 && (
              <TablePaginationFooter
                total={recentFilteredSubmissions.length}
                page={recentSafePage}
                pageSize={INBOX_PAGE_SIZE}
                onPageChange={setRecentPage}
                unitLabel="份"
              />
            )}
          </BentoCard>

          <BentoCard className="space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-(--warm-color)" aria-hidden="true" />
              职前在线请假审批（{filteredLeaveRequests.length} 条）
            </h2>
            {cohortId === "全部" && leaveRequestsTotal > allLeaves.length && (
              <p className="surface-subtle rounded-xl px-3 py-2 text-xs leading-5 text-secondary">
                当前共拉取最近 {allLeaves.length} 条记录（总计 {leaveRequestsTotal} 条）；请切换到具体期次查看更早记录。
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={leaveSearch}
                  onChange={(e) => {
                    setLeaveSearch(e.target.value);
                    setLeavePage(1);
                  }}
                  placeholder="搜索学员姓名"
                  aria-label="搜索请假学员姓名"
                  className="input-refined w-full py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <button
                type="button"
                aria-pressed={leavePendingOnly}
                onClick={() => {
                  setLeavePendingOnly((prev) => !prev);
                  setLeavePage(1);
                }}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                  leavePendingOnly
                    ? "border-(--brand-color) bg-(--brand-soft) text-brand ring-1 ring-(--brand-color)/30"
                    : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                }`}
              >
                仅看待处理
              </button>
            </div>
            {filteredLeaveRequests.length === 0 ? (
              <EmptyState
                illustration="caught-up"
                title={leaveRequests.length > 0 ? "无匹配申请" : "暂无请假"}
              />
            ) : (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {pagedLeaveRequests.map((lv) => (
                  <BentoCard key={lv.id} tone="subtle" padding="sm" className="text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong id={"review-" + lv.id} tabIndex={-1}>{lv.teacher.name}</strong>
                        <span className="text-secondary ml-2">
                          {lv.teacher.project} · 请假日期：{lv.leaveDate}
                        </span>
                      </div>
                      <StatusBadge
                        tone={
                          lv.status === "已批准"
                            ? "success"
                            : lv.status === "已驳回"
                              ? "danger"
                              : "warm"
                        }
                        label={lv.status}
                        icon={
                          lv.status === "已批准" ? (
                            <UserCheck className="w-3 h-3" aria-hidden="true" />
                          ) : lv.status === "已驳回" ? (
                            <UserX className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Hourglass className="w-3 h-3" aria-hidden="true" />
                          )
                        }
                      />
                    </div>
                    <div className="leading-relaxed">事由：{lv.reason}</div>
                    {lv.proofNote && <div className="text-secondary">说明：{lv.proofNote}</div>}
                    {lv.status !== "待审批" && (
                      <p className="text-secondary break-words">处理结果：{lv.status} · {lv.reviewerName || "处理人待核对"}
                        {lv.reviewerNote && " · 意见：" + lv.reviewerNote}
                      </p>
                    )}
                    {lv.enrollmentVerified === false && <p className="text-secondary">原报名待核对，暂不能审批。</p>}
                    {lv.enrollmentVerified !== false && (canScore || canException) && lv.status === "待审批" && (
                      <>
                      <p className="text-secondary">处理结果和审批意见新师可见，提交前请确认。</p>
                        <div className="flex flex-wrap gap-1.5">
                          {LEAVE_REPLY_STARTERS.map((tip) => (
                            <button
                              key={tip}
                              type="button"
                              onClick={() =>
                                applyReplyStarter(setLeaveNotes, lv.id, tip, lv.reviewerNote ?? "")
                              }
                              className="surface-brand-soft inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold hover:border-(--brand-soft-border)"
                            >
                              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                              {tip}
                            </button>
                          ))}
                        </div>
                      <div className="flex flex-wrap gap-2">
                        <input
                          aria-label={lv.teacher.name + "的请假审批意见，新师可见"}
                          disabled={savingReview === lv.id}
                          value={leaveNotes[lv.id] ?? lv.reviewerNote ?? ""}
                          onChange={(e) =>
                            setLeaveNotes((prev) => ({ ...prev, [lv.id]: e.target.value }))
                          }
                          placeholder="审批意见（如补课要求）..."
                          className="input-refined flex-1 px-2.5 py-1.5 min-w-[160px]"
                        />
                        <button
                          type="button"
                          disabled={!!savingReview}
                          onClick={() => handleReviewLeave(lv, "已批准")}
                          className="btn-primary-glow px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
                        >
                          <UserCheck className="w-3 h-3 inline mr-1" /> 批准
                        </button>
                        <button
                          type="button"
                          disabled={!!savingReview}
                          onClick={() => handleReviewLeave(lv, "已驳回")}
                          className="surface-danger-soft border border-(--danger-border) px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
                        >
                          驳回
                        </button>
                      </div>
                      </>
                    )}
                  </BentoCard>
                ))}
              </div>
            )}
            {filteredLeaveRequests.length > 0 && (
              <TablePaginationFooter
                total={filteredLeaveRequests.length}
                page={leaveSafePage}
                pageSize={INBOX_PAGE_SIZE}
                onPageChange={setLeavePage}
                unitLabel="条"
              />
            )}
          </BentoCard>
          </div>
        </div>
      )}

      {/* TAB 4: 期次与方案模板 CRUD */}
      {activeTab === "manage" && (
        <div className="space-y-6">
          {/* Cohort CRUD */}
          <BentoCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm">培训期次管理</h2>
              {canManageCohort && (
                <button
                  type="button"
                  onClick={openCreateCohort}
                  className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 新建培训期次
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <PeriodTabs matches={matchingPeriods} value={managementStatus}
                onChange={value => { setManagementStatus(value); setPageCount(1); }} />
              <PeriodSearch label="搜索培训期次" value={managementQuery}
                onChange={value => { setManagementQuery(value); setPageCount(1); }} />
            </div>
            {!managementPeriods.length && (
              <div role="status" className="surface-subtle rounded-xl p-4 text-sm text-secondary">
                当前条件下没有期次。
                {managementStatus !== "全部" && matchingPeriods.length > 0 && (
                  <button type="button" className="ml-2 text-brand font-semibold"
                    onClick={() => setManagementStatus("全部")}>查看其他状态的匹配期次</button>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {managementPeriods.slice(0, 12 * pageCount).map((c) => {
                const count = c._count?.teachers ?? 0;
                const enrCount = c._count?.enrollments ?? 0;
                const members = visibleMembers.filter(m => m.cohortId === c.id);
                return (
                  <BentoCard key={c.id} tone="subtle" padding="sm" className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CohortBadge kind="preservice" name={c.name} mode={c.mode} status={c.status} showPrefix className="max-w-full !whitespace-normal break-all" />
                        <div className="text-secondary mt-0.5">
                          {c.startDate} ~ {c.endDate}
                        </div>
                      </div>
                      <StatusBadge
                        tone={c.status === "进行中" ? "success" : "neutral"}
                        label={c.status}
                      />
                    </div>
                    <div className="text-secondary">
                      方案：{c.template?.name || "默认标准版"} · 门槛：
                      {c.template?.passMode === "none" ? "免门槛" : `${c.pointsThreshold}分`}
                    </div>
                    <div className="text-muted">
                      <div className="flex flex-wrap gap-1 mb-1">
                        {(c.projects.length ? c.projects : [c.businessLine]).map((p) =>
                          <ProjectBadge key={p} project={p} size="xs" className="max-w-full !whitespace-normal break-all" />)}
                      </div>
                      班务联系人：{c.opsOwnerName || "待确认"}
                      <div className="mt-1">
                        <Link className="font-semibold text-brand hover:underline" prefetch={false}
                          href={"/teachers?cohortId=" + encodeURIComponent(c.id) + "&project=全部&stage=全部"}>
                          查看本期关联档案 →
                        </Link>
                      </div>
                    </div>
                    {canSeeRoster && c.status === "进行中" && (
                      <div className="space-y-1 text-secondary wrap-anywhere">
                        {members.length > 0 && <p>本期培训师：{[...new Set(members.map(m => m.trainerName).filter(Boolean))].join("、") || "待安排"}</p>}
                        <button type="button" className="text-brand font-semibold hover:underline"
                          onClick={() => {
                            setSelectedPendingIds([]);
                            setEnrollCohortId(c.id);
                            setProject("全部");
                            setCohortId(c.id);
                            setActiveTab("enrollment");
                          }}>
                          {members.length > 0 && <>可见在训 {members.length} 人 · 待安排 {members.filter(m => !m.trainerName).length} 人，</>}去学员分班 →
                        </button>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {canManageCohort && (
                        <button
                          type="button"
                          onClick={() => openEditCohort(c)}
                          className="btn-secondary px-2.5 py-1 rounded-lg font-semibold"
                        >
                          <Edit3 className="w-3 h-3 inline mr-1" /> 编辑
                        </button>
                      )}
                      {canException && canManageCohort && ["进行中","已结营"].includes(c.status) && (
                        <button
                          type="button"
                          onClick={() => { setErr(""); setMsg(""); setStatusTarget(c); }}
                          className="btn-secondary px-2.5 py-1 rounded-lg font-semibold"
                        >
                          <Archive className="w-3 h-3 inline mr-1" />
                          {c.status === "进行中" ? "结营归档" : "重开期次"}
                        </button>
                      )}
                      {canException && count === 0 && enrCount === 0 && (
                        <button
                          type="button"
                          onClick={() => askDelete("cohort", c)}
                          className="surface-danger-soft border border-(--danger-border) px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 inline mr-1" /> 删除空期次
                        </button>
                      )}
                    </div>
                  </BentoCard>
                );
              })}
            </div>
            {managementPeriods.length > pageCount * 12 && (
              <button type="button" className="btn-secondary rounded-xl px-3 py-2 text-xs font-semibold"
                onClick={() => setPageCount(value => value + 1)}>继续显示（还有 {managementPeriods.length - pageCount * 12} 期）</button>
            )}
          </BentoCard>

          {/* Template CRUD */}
          <BentoCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-sm">职前培训方案模板</h2>
                <p className="text-[11px] text-secondary mt-0.5">
                  已有期次使用的方案保留原标准。需要调整时，请复制为新方案，开新班时再选用。
                </p>
              </div>
              {canManageTemplates && (
                <button
                  type="button"
                  onClick={openCreateTemplate}
                  className="btn-primary-glow px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 新建方案模板
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {templates.map((t) => (
                <BentoCard key={t.id} tone="subtle" padding="sm" className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-sm">{t.name}</div>
                      <div className="text-secondary mt-0.5">{t.description || "无描述"}</div>
                    </div>
                    <StatusBadge
                      tone={t.passMode === "none" ? "success" : "brand"}
                      label={t.passMode === "none" ? "直通免卡" : `门槛 ${t.pointsThreshold}分`}
                      className="whitespace-nowrap"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {t.items.map((it) => (
                      <span key={it.code} className="px-2 py-0.5 rounded bg-(--surface-card) border border-(--border-subtle) text-secondary">
                        {formatDayHint(it.day)}·{it.label}({it.maxScore})
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 items-center justify-between pt-1 text-muted">
                    <span>
                      {t.isActive ? "" : "已停用 · "}
                      {t._count?.cohorts === 0 ? "尚未使用" :
                        t._count ? t._count.cohorts + " 个期次使用 · 原方案已保护" : "使用情况待核对"}
                    </span>
                    {canManageTemplates && (
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => openEditTemplate(t, true)}
                          className="btn-secondary px-2.5 py-1 rounded-lg font-semibold">
                          复制为新方案
                        </button>
                        {t._count?.cohorts === 0 && (
                          <button type="button" onClick={() => openEditTemplate(t)}
                            className="btn-secondary px-2.5 py-1 rounded-lg font-semibold">
                            编辑
                          </button>
                        )}
                        {!t.isDefault && t._count?.cohorts === 0 && (
                          <button
                            type="button"
                            onClick={() => askDelete("template", t)}
                            className="surface-danger-soft border border-(--danger-border) px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                          >
                            删除
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </BentoCard>
              ))}
            </div>
          </BentoCard>
        </div>
      )}

      {batchDialogs}
      <ModalPortal open={Boolean(confirmAction)} onClose={() => { if (!confirmBusy) setConfirmAction(null); }} maxWidth="max-w-md">
        {confirmAction && (
          <div role="alertdialog" aria-modal="true" className="space-y-4">
            <h2 className="text-lg font-extrabold">{confirmAction.title}</h2>
            <p className="text-sm text-secondary leading-relaxed">{confirmAction.description}</p>
            {confirmErr && (
              <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                {confirmErr}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="btn-secondary px-4 py-2 rounded-xl text-sm cursor-pointer disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void runConfirmAction()}
                className="surface-danger-soft rounded-xl border border-(--danger-border) px-4 py-2 text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {confirmBusy ? "处理中…" : confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* Action Modal (调期 / 爽约 / 退营 / 特批) */}
      <ModalPortal open={Boolean(actionModal)} onClose={() => { if (!actionSubmitting) setActionModal(null); }}>
        {actionModal && (
          <form onSubmit={handleSubmitRowAction} className="space-y-4">
            <h2 className="text-lg font-extrabold">
              {actionModal.type === "transfer_cohort" && `请假调期：${actionModal.name}`}
              {actionModal.type === "drop_out" && `中途退营 / 劝退：${actionModal.name}`}
              {actionModal.type === "mark_noshow" && `标记爽约未到：${actionModal.name}`}
              {actionModal.type === "override_exam_entry" && `低分特批参试：${actionModal.name}`}
              {actionModal.type === "eliminate_below_threshold" &&
                `未达标结案确认（${actionModal.teacherIds?.length ?? 1} 人）`}
            </h2>
            {err && (
              <div role="alert" className="surface-danger-soft rounded-xl px-3 py-2 text-xs">
                {err}
              </div>
            )}
            {actionModal.type === "eliminate_below_threshold" && (
              <div className="surface-danger-soft space-y-1 rounded-xl border border-(--danger-border) p-3 text-xs leading-5">
                <p className="font-semibold">
                  确认未通过并结束本期培训，结束后新师账号将停用
                </p>
                {(() => {
                  const names = rows
                    .filter((r) => (actionModal.teacherIds ?? []).includes(r.teacherId))
                    .map((r) => r.name);
                  return names.length > 0 ? (
                    <p className="text-secondary">涉及学员：{names.join("、")}</p>
                  ) : null;
                })()}
              </div>
            )}
            {actionModal.type === "transfer_cohort" && (
              <SelectField
                label="调入目标期次 *"
                required
                value={transferTargetCohortId}
                onChange={(e) => setTransferTargetCohortId(e.target.value)}
              >
                <option value="">请选择调入期次</option>
                {cohorts
                  .filter(c => c.status === "进行中" && c.id !== rows.find(r => r.teacherId === actionModal.teacherId)?.cohortId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </SelectField>
            )}
            <div>
              <label className="text-secondary mb-1 block text-xs font-semibold">
                {actionModal.type === "eliminate_below_threshold" ? "未通过原因 *" : "操作理由 *"}
              </label>
              <textarea
                rows={3}
                required
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder={
                  actionModal.type === "eliminate_below_threshold"
                    ? "请填写未通过原因..."
                    : "请填写明确原因..."
                }
                className="input-refined w-full px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={actionSubmitting}
                onClick={() => setActionModal(null)}
                className="btn-secondary px-4 py-2 rounded-xl text-sm disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={actionSubmitting}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {actionSubmitting
                  ? "处理中..."
                  : actionModal.type === "eliminate_below_threshold"
                    ? "确认结案"
                    : "确认执行"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      {cohortModal}

      {/* Template Create / Edit Modal */}
      <ModalPortal open={tplModalOpen} onClose={() => { if (!templateBusy.current) setTplModalOpen(false); }}>
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <h2 className="text-lg font-extrabold">
            {copyTemplateFrom ? "复制为新方案" : editingTplId ? "编辑职前方案模板" : "新建职前方案模板"}
          </h2>
          {copyTemplateFrom && <p className="surface-brand-soft text-xs leading-5 p-3 rounded-xl wrap-anywhere">
            来源：「{copyTemplateFrom.name}」。可在这里调整打分项。保存后单独选用，不会替换任何期次的原方案。
          </p>}
          {templateError && <p role="alert" className="surface-danger-soft rounded-xl p-3 text-sm">{templateError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-secondary mb-1 block font-semibold">模板名称 *</label>
              <input
                required
                aria-label="模板名称"
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                placeholder="如：周末两天精华营"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <SelectField
              label="达标校验方式"
              value={tplForm.passMode}
              onChange={(e) =>
                setTplForm({ ...tplForm, passMode: e.target.value as "points" | "none" })
              }
            >
              <option value="points">积分达标制（须满门槛分抽签）</option>
              <option value="none">直通免门槛（直接参试抽签）</option>
            </SelectField>
            <div>
              <label className="text-secondary mb-1 block font-semibold">积分门槛（分）</label>
              <input
                type="number"
                min={0}
                max={200}
                disabled={tplForm.passMode === "none"}
                value={tplForm.passMode === "none" ? 0 : tplForm.pointsThreshold}
                onChange={(e) =>
                  setTplForm({ ...tplForm, pointsThreshold: Number(e.target.value) })
                }
                className="input-refined w-full h-11 px-3 text-sm font-semibold disabled:bg-(--surface-subtle)"
              />
            </div>
            <div className="pt-3">
              <TactileCheckbox
                checked={tplForm.hasOpening}
                onChange={(checked) => setTplForm({ ...tplForm, hasOpening: checked })}
                label="包含统一开营培训仪式"
              />
            </div>
          </div>
          <div className="text-xs">
            <label className="text-secondary mb-1 block font-semibold">方案说明</label>
            <input
              value={tplForm.description}
              onChange={(e) => setTplForm({ ...tplForm, description: e.target.value })}
              className="input-refined w-full px-3 py-2"
            />
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-secondary">考核评分项列表</span>
              <button
                type="button"
                onClick={() =>
                  setTplForm({
                    ...tplForm,
                    items: [
                      ...tplForm.items,
                      {
                        code: Array.from({ length: tplForm.items.length + 1 }, (_, i) => "item_" + (i + 1))
                          .find(code => !tplForm.items.some(item => item.code === code))!,
                        label: "新考核项",
                        day: "Day1",
                        maxScore: 10,
                        defaultScore: 8,
                        category: "任务",
                      },
                    ],
                  })
                }
                className="text-brand font-semibold hover:underline cursor-pointer"
              >
                + 新增维度
              </button>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {tplForm.items.map((it, i) => (
                <div key={i} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    value={it.day}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.map((x, idx) =>
                          idx === i ? { ...x, day: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="如 第 1 天"
                    className="input-refined col-span-2 px-2 py-1"
                  />
                  <input
                    value={it.label}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.map((x, idx) =>
                          idx === i ? { ...x, label: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="维度名称"
                    className="input-refined col-span-4 px-2 py-1"
                  />
                  <input
                    type="number"
                    min={1}
                    value={it.maxScore}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.map((x, idx) =>
                          idx === i ? { ...x, maxScore: Number(e.target.value) } : x
                        ),
                      })
                    }
                    title="满分"
                    className="input-refined col-span-2 h-11 px-3 text-sm font-semibold text-center"
                  />
                  <input
                    type="number"
                    min={0}
                    value={it.defaultScore}
                    onChange={(e) =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.map((x, idx) =>
                          idx === i ? { ...x, defaultScore: Number(e.target.value) } : x
                        ),
                      })
                    }
                    max={it.maxScore}
                    title="默认分"
                    className="input-refined col-span-2 h-11 px-3 text-sm font-semibold text-center"
                  />
                  <button
                    type="button"
                    disabled={tplForm.items.length <= 1}
                    onClick={() =>
                      setTplForm({
                        ...tplForm,
                        items: tplForm.items.filter((_, idx) => idx !== i),
                      })
                    }
                    className="col-span-2 text-(--danger-text) hover:underline disabled:opacity-30 cursor-pointer"
                  >
                    移除
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingTemplate}
              onClick={() => setTplModalOpen(false)}
              className="btn-secondary px-4 py-2 rounded-xl text-xs"
            >
              取消
            </button>
            <button type="submit" disabled={savingTemplate}
              className="btn-primary-glow px-5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50">
              {savingTemplate ? "正在保存…" : copyTemplateFrom ? "保存新方案" : "保存方案模板"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {canImportCandidates && (
        <ContextualImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          title="导入新师名单"
          subtitle="支持候选人名单批量导入；导入后会自动刷新当前期次的学员名单。"
          allowedKinds={["candidates"]}
          defaultKind="candidates"
          onImported={() => load(cohortId)}
        />
      )}
    </PageWrapper>
  );
}
