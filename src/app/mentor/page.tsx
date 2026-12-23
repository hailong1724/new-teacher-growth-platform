"use client";

import { useWorkItemNavigation } from "@/components/useWorkItemNavigation";

import { MentorDraft } from "@/components/GrowthAssistant";
import { ObservationFields } from "@/components/ObservationFields";
import { courses, practiceHref, practiceTitle, type Observation, type PracticeQueue } from "@/lib/practice";
import { displayRate, measures, type MonthData } from "@/lib/month-report";
import { supervisionDelay } from "@/lib/workbench";
import { businessDate, isCalendarDate } from "@/lib/retention";
import { probationBlock, isMentorProbationDue, probationSubmissionWindow } from "@/lib/probation-schedule";
import {
  MENTORSHIP_RUBRIC_ITEMS,
  parseRubricScoresJson,
  sumRubricScores,
  validateRubricScores,
  type RubricKey,
  type RubricScores,
} from "@/lib/mentorship-rubric";
import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import { GrowthPlan } from "@/components/GrowthPlan";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  BookOpenCheck,
  ClipboardCheck,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  HeartHandshake,
  Lock,
  MessageSquareReply,
  Pencil,
  Plus,
  PlusCircle,
  Search,
  Target,
  Trash2,
  Zap,
} from "lucide-react";
import { RehearsalTrendChart } from "@/components/charts";
import { buildPureRehearsalSeries } from "@/lib/rehearsal-series";
import { CANONICAL_CAPABILITIES } from "@/lib/capability-taxonomy";
import {
  MentorRubricForm,
  type MentorRubricInitial,
  type MentorRubricResult,
} from "@/components/mentor/MentorRubricForm";
import { MentorInspectionFeedbackCard } from "@/components/mentor/MentorInspectionFeedbackCard";
import { useAuth } from "@/components/AuthContext";
import {
  MENTOR_ASSIST_OPTIONS,
  MENTOR_QUICK_IMPROVEMENTS,
  MENTOR_QUICK_STRENGTHS,
} from "@/lib/domain";
import { AnimatedNumber, PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import { PageHeaderBar } from "@/components/ui/StandardListPage";
import {
  BentoCard,
  EmptyState,
  InfoTip,
  SmoothDisclosure,
  ScoreStepper,
  SegmentedTabs,
  SelectField,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import { displayInspectionConclusionLabel, displayStageLabel } from "@/lib/ui-copy";
import { needsFirstPractice, growthStages, type GrowthSummary } from "@/lib/growth";

interface MentorTeacher {
  mentorId: string | null;
  formalRecordReason?: string;
  bookingBlocked?: boolean;
  growthSummary?: GrowthSummary;
  practiceQueue?: PracticeQueue;
  id: string;
  name: string;
  project: string;
  classRole: string;
  stage: string;
  onboardWeeks: number;
  onboardDate?: string | null;
  targetCampus?: string | null;
  isUngraduated: boolean;
  majorCategory: string;
  hasCivilServicePlan: boolean;
  probationReview?: { status: string; extendUntil?: string | null } | null;
  teachingMetrics: MonthData[];
  qualityInspectionRecords?: Array<{
    inspectionDate?: string;
    rowStatus?: string;
    conclusion?: string;
    feedbackPushedAt?: string | null;
    detailLevel?: string;
  }> | null;
  mentorshipLogs: Array<{
    observation?: Observation | null;
    id: string;
    logType: string;
    courseLevel: string;
    unitTopic?: string;
    rubricScoresJson?: string;
    sectionScoresJson?: string;
    scorePct?: number | null;
    templateVersionId?: string | null;
    templateVersion?: {
      id?: string;
      version?: number;
      itemsJson?: string;
      sectionsJson?: string;
      family?: { name?: string; scene?: string } | null;
    } | null;
    studyReflection?: string;
    score: number | null;
    strengths: string;
    improvements: string;
    prevIssueImproved?: string;
    assistType?: string;
    autoAlertReason?: string;
    isAlert: boolean;
    alertStatus?: string;
    mentorReply?: string;
    mentorReplyAt?: string | null;
    authorName: string;
    logDate: string;
    createdAt: string;
  }>;
}

type MenteeFocus = "all" | "reply" | "follow" | "month" | "eval" | "plan" | "overdue";
const menteeFocusOptions = [
  ["all", "全部"],
  ["follow", "待跟进"],
  ["month", "本月入职"],
] as const;

function MenteeBadges({ teacher: t }: { teacher: MentorTeacher }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <ProjectBadge project={t.project} size="xs" />
      {t.onboardDate && <CohortBadge kind="month" name={t.onboardDate.slice(0, 7)} size="xs" />}
    </span>
  );
}

const stageToneOf = (stage: string) =>
  stage === "项目试用期" ? "warm" : stage === "独立阶段" ? "success" : "brand";

function latestPushedInspectionLabel(
  records: MentorTeacher["qualityInspectionRecords"]
): string {
  const pushed = (Array.isArray(records) ? records : [])
    .filter(
      (record) =>
        Boolean(record) &&
        Boolean(record.feedbackPushedAt) &&
        record.rowStatus !== "absent" &&
        displayInspectionConclusionLabel(record.conclusion) !== "请假"
    )
    .slice()
    .sort((a, b) =>
      String(b.inspectionDate ?? "").localeCompare(String(a.inspectionDate ?? ""))
    );
  if (!pushed[0]) return "暂无";
  const label = displayInspectionConclusionLabel(pushed[0].conclusion);
  return label && label !== "待确认" ? label : "暂无";
}

/** 新师待办数 = 未交接或待安排首次练习 + 待验证目标 + 导师负责的上岗复查任务 */
function mentorTodoCount(t: MentorTeacher): number {
  return (
    (needsFirstPractice(t) || (t.growthSummary && !t.growthSummary.received) ? 1 : 0) +
    (t.growthSummary?.pending ?? 0) +
    (t.practiceQueue?.filter((item) => item.owner === "导师").length ?? 0)
  );
}

type RubricDraft = Record<RubricKey, number | "">;
type ScoreMode = "template" | "rubric" | "total";

const emptyRubric: RubricDraft = {
  teachingGoal: "",
  contentDesign: "",
  materialsBoard: "",
  languageAccuracy: "",
  interactionMgmt: "",
};

const emptyQuick = {
  observation: null as Observation | null,
  logType: "磨课记录",
  courseLevel: "体验课",
  unitTopic: "",
  scoreMode: "template" as ScoreMode,
  score: "",
  rubric: emptyRubric,
  rubricTemplate: null as MentorRubricInitial | null,
  rubricResult: null as MentorRubricResult | null,
  strengths: "",
  improvements: "",
  studyReflection: "",
  prevIssueImproved: "",
  scenarioSimulated: false,
  assistType: "",
};

function rubricScoresFromDraft(draft: RubricDraft): RubricScores | null {
  if (MENTORSHIP_RUBRIC_ITEMS.some((item) => draft[item.key] === "")) return null;
  const scores = {} as RubricScores;
  for (const item of MENTORSHIP_RUBRIC_ITEMS) {
    scores[item.key] = draft[item.key] as number;
  }
  return scores;
}

const KNOWN_SCORE_LABELS: Record<string, string> = {
  ...Object.fromEntries(MENTORSHIP_RUBRIC_ITEMS.map((item) => [item.key, item.label])),
  ...Object.fromEntries(CANONICAL_CAPABILITIES.map((item) => [item.code, item.label])),
};

const OLD_RUBRIC_MAX: Record<string, number> = Object.fromEntries(
  MENTORSHIP_RUBRIC_ITEMS.map((item) => [item.key, item.max])
);

function parseScoreMap(raw?: string): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || !raw.trim()) return out;
  const pattern = /"([^"]+)"\s*:\s*(-?\d+(?:\.\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    const value = Number(match[2]);
    if (Number.isFinite(value)) out[match[1]] = value;
  }
  return out;
}

function parseSectionKeys(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  const keys: string[] = [];
  const pattern = /"([^"]+)"\s*:\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    if (!keys.includes(match[1])) keys.push(match[1]);
  }
  return keys;
}

function parseItemLabelMap(raw?: string): Record<string, { label: string; max: number | null }> {
  const out: Record<string, { label: string; max: number | null }> = {};
  if (!raw || !raw.trim()) return out;
  const pattern = /"key"\s*:\s*"([^"]+)"[\s\S]*?"label"\s*:\s*"([^"]+)"[\s\S]*?"max"\s*:\s*(\d+(?:\.\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    const max = Number(match[3]);
    out[match[1]] = { label: match[2], max: Number.isFinite(max) ? max : null };
  }
  return out;
}

function LogRubricDetail({
  rubricScoresJson,
  templateVersion,
}: {
  rubricScoresJson?: string;
  templateVersion?: MentorTeacher["mentorshipLogs"][number]["templateVersion"];
}) {
  const parsedFallback = parseRubricScoresJson(rubricScoresJson ?? "");
  const scoreMap = parseScoreMap(rubricScoresJson);
  if (Object.keys(scoreMap).length === 0 && parsedFallback) {
    for (const item of MENTORSHIP_RUBRIC_ITEMS) {
      scoreMap[item.key] = parsedFallback[item.key];
    }
  }
  const entries = Object.entries(scoreMap);
  if (entries.length === 0) return <span className="text-muted">未记录分项</span>;
  const itemMeta = parseItemLabelMap(templateVersion?.itemsJson);
  const total = Math.round(entries.reduce((sum, [, value]) => sum + value, 0) * 10) / 10;
  const templateLabel = templateVersion?.family?.name
    ? `${templateVersion.family.name}${templateVersion.version ? ` · 第 ${templateVersion.version} 版` : ""}`
    : "";
  return (
    <SmoothDisclosure
      summary={`展开查看分项得分明细 · 合计 ${total} 分`}
      summaryClassName="py-1 !text-xs text-brand"
    >
      {templateLabel && (
        <p className="mt-1 text-[11px] text-secondary">评分模板：{templateLabel}</p>
      )}
      <dl className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
        {entries.map(([key, value]) => {
          const meta = itemMeta[key];
          const label = meta?.label ?? KNOWN_SCORE_LABELS[key] ?? key;
          const max = meta?.max ?? OLD_RUBRIC_MAX[key] ?? null;
          return (
            <div
              key={key}
              className="flex items-center justify-between gap-2 rounded-lg border border-(--border-subtle) px-2 py-1"
            >
              <dt className="min-w-0 break-words text-secondary">{label}</dt>
              <dd className="shrink-0 font-bold tabular-nums">
                {value}
                {max !== null ? ` / ${max}` : ""}
              </dd>
            </div>
          );
        })}
      </dl>
    </SmoothDisclosure>
  );
}

const CLASSROOM_GUIDANCE = [
  { key: "content", label: "教学内容", phrase: "教学内容：知识点讲解清晰，能结合学生易错点举例" },
  { key: "form", label: "教学形式", phrase: "教学形式：活动设计贴合目标，环节衔接自然" },
  { key: "state", label: "课堂状态", phrase: "课堂状态：关注每位学生状态，节奏把控从容" },
  { key: "rhythm", label: "互动节奏", phrase: "互动节奏：提问与回应留出等待时间，互动充分" },
] as const;

export default function MentorWorkbenchPage() {
  return <React.Suspense fallback={<p className="p-6 text-sm text-secondary">加载中…</p>}>
    <MentorDesk/>
  </React.Suspense>;
}

function MentorDesk() {
  const { params: taskParams, visitKey } = useWorkItemNavigation();
  const replyRequested = taskParams.get("focus") === "reply";
  const { user, can } = useAuth();
  const [teachers, setTeachers] = useState<MentorTeacher[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [stageGroup, setStageGroup] = useState<
    "全部" | "待入职" | "岗前培训中" | "项目试用期" | "独立阶段"
  >("全部");
  const [menteeQuery, setMenteeQuery] = useState("");
  const [menteeFocus, setMenteeFocus] = useState<MenteeFocus>(replyRequested ? "reply" : "all");
  useEffect(() => {
    if (replyRequested) {
      setStageGroup("全部");
      setProjectFilter("");
      setMenteeFocus("reply");
      setMenteeQuery("");
    }
  }, [replyRequested, visitKey]);
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);
  const [mentorOverdueDaysLate, setMentorOverdueDaysLate] = useState(14);
  const [probationReviewEnabled, setProbationReviewEnabled] = useState(false);
  const workspace = useRef<HTMLDivElement>(null);
  const resultMessage = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState("");
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [mentorTab, setMentorTab] = useState<"quick" | "plan">("quick");
  const [editVersion, setEditVersion] = useState(0);
  const [rubricFormEpoch, setRubricFormEpoch] = useState(0);
  const quickSending = useRef(false);
  const pendingQuickAttempts = useRef(new Map<string, string>());
  const [savingQuick, setSavingQuick] = useState(false);
  const router = useRouter();
  const [draft, setDraft] = useState<{ owner: string; form: typeof emptyQuick } | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<{ from: string; proceed: () => void } | null>(null);
  const [replySaving, setReplySaving] = useState("");
  const [replyDraftMap, setReplyDraftMap] = useState<Record<string, string>>({});
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");
  const [guidanceTarget, setGuidanceTarget] = useState<"strengths" | "improvements">("strengths");

  // 带教日志 24 小时内本人修订 / 删除（或 unlock_locked_records 权限处理）
  const canUnlockLogs = can("unlock_locked_records");
  const isLogEditable = (l: MentorTeacher["mentorshipLogs"][number]) => {
    const within24h =
      Boolean(l.createdAt) && Date.now() - new Date(l.createdAt).getTime() <= 24 * 3600 * 1000;
    return Boolean(
      (user?.name && l.authorName === user.name && within24h) || canUnlockLogs
    );
  };
  const [editLogTarget, setEditLogTarget] = useState<{
    log: MentorTeacher["mentorshipLogs"][number];
    teacherName: string;
  } | null>(null);
  const [editLogErr, setEditLogErr] = useState("");
  const [editLogSaving, setEditLogSaving] = useState(false);
  const [editLogForm, setEditLogForm] = useState({
    observation: null as Observation | null,
    courseLevel: "体验课",
    unitTopic: "",
    studyReflection: "",
    scoreMode: "total" as ScoreMode,
    score: "",
    rubric: emptyRubric as RubricDraft,
    rubricTemplate: null as MentorRubricInitial | null,
    rubricResult: null as MentorRubricResult | null,
    strengths: "",
    improvements: "",
    prevIssueImproved: "",
    assistType: "",
    logDate: "",
  });
  const [deleteLogTarget, setDeleteLogTarget] = useState<{
    log: MentorTeacher["mentorshipLogs"][number];
    teacherName: string;
  } | null>(null);

  const load = () => {
    setLoadError("");
    return Promise.all([
      fetch("/api/teachers").then(async (r) => {
        if (!r.ok) throw new Error("teachers");
        return r.json();
      }),
      fetch("/api/config").then(async (r) => {
        if (!r.ok) throw new Error("config");
        return r.json();
      }),
    ])
      .then(([tRes, cRes]) => {
        const list = ((tRes.teachers || []) as MentorTeacher[]).filter((t) =>
          !t.bookingBlocked && growthStages.includes(t.stage) && !!user?.mentorProfileId && t.mentorId === user.mentorProfileId &&
          (!user.roleProjects || user.roleProjects.mentor.includes(t.project))
        );
        setTeachers(list);
        if ((!activeId || !list.some((t) => t.id === activeId)) && list[0]) {
          setActiveId(list[0].id);
        }
        if (typeof cRes?.config?.mentorOverdueDays === "number") {
          setMentorOverdueDays(cRes.config.mentorOverdueDays);
        }
        if (typeof cRes?.config?.mentorOverdueDaysLate === "number") {
          setMentorOverdueDaysLate(cRes.config.mentorOverdueDaysLate);
        }
        const flags = cRes?.moduleFlags ?? cRes?.config?.moduleFlags;
        setProbationReviewEnabled(flags?.probationReview === true);
      })
      .catch(() => {
        setLoadError("暂时无法读取带教名单，请检查网络后重试。");
      })
      .finally(() => {
        setLoaded(true);
      });
  };

  useEffect(() => {
    if (user) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const projects = Array.from(new Set(teachers.map((t) => t.project).filter(Boolean)));
  const project = projects.length > 1 && projects.includes(projectFilter) ? projectFilter : "";
  const projectTeachers = project ? teachers.filter((t) => t.project === project) : teachers;
  const visibleTeachers = stageGroup === "全部"
    ? projectTeachers
    : projectTeachers.filter((t) => t.stage === stageGroup);
  const activeTeacher = visibleTeachers.find((t) => t.id === activeId) || visibleTeachers[0];

  // Bind every draft to its teacher, even if a refreshed list changes the
  // active row before effects run. Nothing is written to browser storage.
  const owner = activeTeacher?.id ?? "";
  const logForm = draft?.owner === owner ? draft.form : emptyQuick;
  const setLogForm = (next: React.SetStateAction<typeof emptyQuick>) => {
    setDraft(prev => {
      const form = prev?.owner === owner ? prev.form : emptyQuick;
      const changed = typeof next === "function" ? next(form) : next;
      return { owner, form: changed };
    });
  };
  const dirty =
    (Object.keys(emptyQuick) as (keyof typeof emptyQuick)[])
      .filter((key) => key !== "rubricResult" && key !== "rubricTemplate")
      .some((key) => logForm[key] !== emptyQuick[key]) ||
    Object.values(logForm.rubricTemplate?.itemScores ?? {}).some(
      (value) => typeof value === "number" && Number.isFinite(value)
    );
  const logRubricScores = rubricScoresFromDraft(logForm.rubric);
  const filledRubricCount = MENTORSHIP_RUBRIC_ITEMS.filter(item => logForm.rubric[item.key] !== "").length;
  const logRubricTotal = logRubricScores ? sumRubricScores(logRubricScores) : null;
  const requestSwitch = (nextId: string | undefined, proceed: () => void) => {
    if (quickSending.current || replySaving) return;
    if (!dirty || nextId === owner) return proceed();
    setPendingSwitch({ from: activeTeacher.name, proceed });
  };
  const chooseTeacher = (id: string) => requestSwitch(id, () => {
    setActiveId(id);
    requestAnimationFrame(() => {
      const section = workspace.current;
      if (!section) return;
      const top = section.getBoundingClientRect().top;
      if (top < 64 || top > window.innerHeight / 2) section.scrollIntoView({block:"start"});
    });
  });
  useEffect(() => {
    if (!toast && !err) return;
    const rect = resultMessage.current?.getBoundingClientRect();
    if (rect && (rect.top < 64 || rect.bottom > window.innerHeight)) {
      resultMessage.current?.scrollIntoView({block:"start"});
    }
  }, [toast,err]);
  const filterTeachers = (nextProject: string, nextStage: typeof stageGroup) => {
    const matches = teachers.filter(t =>
      (!nextProject || t.project === nextProject) && (nextStage === "全部" || t.stage === nextStage));
    const next = matches.find(t => t.id === owner) ?? matches[0];
    requestSwitch(next?.id, () => {
      setProjectFilter(nextProject);
      setStageGroup(nextStage);
      setActiveId(next?.id ?? "");
    });
  };
  const openProfile = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (!dirty && !quickSending.current && !replySaving) return;
    event.preventDefault();
    const href = event.currentTarget.getAttribute("href");
    if (href) requestSwitch(undefined, () => router.push(href));
  };

  useEffect(() => {
    setDraft(prev => prev?.owner === owner ? prev : null);
    setShowAllLogs(false);
    setPendingSwitch(null);
    setToast("");
    setErr("");
    setGuidanceTarget("strengths");
  }, [owner]);

  const today = businessDate();
  const isMentorOverdue = (t: MentorTeacher) => {
    const latest = t.mentorshipLogs.find(l => l.logType !== "新师自打卡");
    return !probationBlock(t, today) && supervisionDelay(latest?.logDate, t.onboardWeeks,
      mentorOverdueDays, mentorOverdueDaysLate, today);
  };
  const currentMonth = today.slice(0, 7);
  const menteeNeedle = menteeQuery.trim().toLowerCase();
  const matchesMenteeSearch = (t: MentorTeacher) =>
    !menteeNeedle || [t.name, t.project, t.targetCampus || ""]
      .some(value => value.toLowerCase().includes(menteeNeedle));
  // 与页面内已有的待回复入口、超期指标和待办动作保持同一套判断。
  const canReply = (t: MentorTeacher, l: MentorTeacher["mentorshipLogs"][number]) =>
    !t.formalRecordReason && !!t.onboardDate && isCalendarDate(l.logDate) &&
    l.logDate >= t.onboardDate && l.logDate <= today && l.logType === "新师自打卡" && !!l.improvements?.trim();
  const needsMentorReply = (t: MentorTeacher) => t.mentorshipLogs.some(l => canReply(t,l) && !l.mentorReply);
  const needsProbationEval = (t: MentorTeacher) =>
    can("submit_probation") && !probationBlock(t, today) && isMentorProbationDue(t.probationReview, today);
  const needsMentorFollowUp = (t: MentorTeacher) =>
    isMentorOverdue(t) || mentorTodoCount(t) > 0;
  const joinedThisMonth = (t: MentorTeacher) =>
    (t.onboardDate || "").startsWith(currentMonth);
  const matchesMenteeFocus = (t: MentorTeacher) => {
    if (menteeFocus === "eval") return needsProbationEval(t);
    if (menteeFocus === "overdue") return isMentorOverdue(t);
    if (menteeFocus === "plan") return mentorTodoCount(t) > 0;
    if (menteeFocus === "reply") return needsMentorReply(t);
    if (menteeFocus === "follow") return needsMentorFollowUp(t);
    if (menteeFocus === "month") return joinedThisMonth(t);
    return true;
  };
  const focusTeachers = visibleTeachers.filter(t => matchesMenteeSearch(t) && matchesMenteeFocus(t));
  const activeVisible = focusTeachers.some(t => t.id === owner);
  const firstFocusId = focusTeachers[0]?.id ?? "";
  useEffect(() => {
    if (!dirty && !activeVisible && firstFocusId) {
      setActiveId(firstFocusId);
    }
  }, [dirty, activeVisible, firstFocusId]);
  const focusCounts = {
    all: visibleTeachers.length,
    reply: visibleTeachers.filter(needsMentorReply).length,
    follow: visibleTeachers.filter(needsMentorFollowUp).length,
    month: visibleTeachers.filter(joinedThisMonth).length,
  };
  const activeWindow = probationSubmissionWindow(activeTeacher?.probationReview, today);
  const showProbationShortcut = can("submit_probation") && probationReviewEnabled;
  const shortcuts = [
    {value:"reply", icon:MessageSquareReply, label:"回复留言", count:focusCounts.reply},
    {value:"plan", icon:Target, label:"练习复查", count:visibleTeachers.filter(t => mentorTodoCount(t) > 0).length},
    {value:"eval", icon:ClipboardCheck, label:"转正评估", count:visibleTeachers.filter(needsProbationEval).length},
    {value:"overdue", icon:BookOpenCheck, label:"更新记录", count:visibleTeachers.filter(isMentorOverdue).length},
  ] as const;
  const report = activeTeacher?.teachingMetrics[0];
  const currentPlan = activeTeacher?.growthSummary;
  const activeLogs = activeTeacher?.mentorshipLogs ?? [];
  const displayLogs = menteeFocus === "reply" && activeTeacher
    ? activeLogs.filter(l => canReply(activeTeacher, l) && !l.mentorReply)
    : mentorTab === "quick" && !showAllLogs ? activeLogs.slice(0, 5) : activeLogs;
  const rehearsalSeries = buildPureRehearsalSeries(activeLogs);
  const latestRehearsal = rehearsalSeries[rehearsalSeries.length - 1];
  const nextRehearsalNumber = activeLogs.filter((log) => log.logType === "磨课记录").length + 1;

  // 课堂维度引导只向所选文本框末尾追加短语，不覆盖已有输入，也不进入提交字段。
  const appendGuidance = (phrase: string) => {
    setLogForm((prev) => {
      const current = prev[guidanceTarget];
      if (current.includes(phrase)) return prev;
      if (!current.trim()) return { ...prev, [guidanceTarget]: phrase };
      const separator = /[；;]\s*$/.test(current) ? "" : "；";
      return { ...prev, [guidanceTarget]: `${current}${separator}${phrase}` };
    });
  };

  const togglePhrase = (field: "strengths" | "improvements", phrase: string) => {
    setLogForm((prev) => {
      const cur = prev[field].trim();
      const parts = cur.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
      if (parts.includes(phrase)) {
        return {
          ...prev,
          [field]: parts.filter((p) => p !== phrase).join("；"),
        };
      }
      if (cur.includes(phrase)) {
        return {
          ...prev,
          [field]: cur
            .replace(phrase, "")
            .replace(/^[；;\s]+|[；;\s]+$/g, "")
            .replace(/[；;]{2,}/g, "；"),
        };
      }
      return {
        ...prev,
        [field]: cur ? `${cur}；${phrase}` : phrase,
      };
    });
  };

  const handleReplyCheckin = async (log: MentorTeacher["mentorshipLogs"][number]) => {
    const logId = log.id;
    const mentorReply = replyDraftMap[logId]?.trim();
    if (!mentorReply || replySaving) return;
    setReplySaving(logId);
    setErr("");
    setToast("");
    try {
      const res = await fetch("/api/mentorship", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reply_checkin", id: logId, mentorReply,
          previousReply: log.mentorReply ?? "", question: log.improvements }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error || "回复未发送，请核对后再试。");
        return;
      }
      setToast("已回复，新师可以在自己的打卡记录中查看。");
      window.dispatchEvent(new Event("work-items-changed"));
      setReplyDraftMap(prev => ({ ...prev, [logId]: "" }));
      await load().catch(() => setErr("已回复，待办列表暂时无法更新，请刷新查看。"));
    } catch {
      setErr("暂时无法确认回复是否成功，已保留内容。请先核对记录。");
    } finally {
      setReplySaving("");
    }
  };

  const handleOpenEditLog = (
    l: MentorTeacher["mentorshipLogs"][number],
    teacherName: string
  ) => {
    setEditLogErr("");
    const parsedRubric = parseRubricScoresJson(l.rubricScoresJson ?? "");
    const rubricDraft: RubricDraft = parsedRubric
      ? {
          teachingGoal: parsedRubric.teachingGoal,
          contentDesign: parsedRubric.contentDesign,
          materialsBoard: parsedRubric.materialsBoard,
          languageAccuracy: parsedRubric.languageAccuracy,
          interactionMgmt: parsedRubric.interactionMgmt,
        }
      : emptyRubric;
    const isTemplateBound = Boolean(l.templateVersionId);
    const templateScores = isTemplateBound ? parseScoreMap(l.rubricScoresJson) : {};
    const sectionKeys = isTemplateBound ? parseSectionKeys(l.sectionScoresJson) : [];
    const templateInitial: MentorRubricInitial | null = isTemplateBound
      ? {
          templateVersionId: l.templateVersionId,
          enabledSectionKeys: sectionKeys.length > 0 ? sectionKeys : [],
          itemScores: templateScores,
        }
      : null;
    setEditLogForm({
      observation: l.observation ?? null,
      courseLevel: l.courseLevel || "体验课",
      unitTopic: l.unitTopic || "",
      studyReflection: l.studyReflection || "",
      scoreMode: isTemplateBound ? "template" : parsedRubric ? "rubric" : l.score != null ? "total" : "template",
      score: l.score != null ? String(l.score) : "",
      rubric: rubricDraft,
      rubricTemplate: templateInitial,
      rubricResult: null,
      strengths: l.strengths || "",
      improvements: l.improvements || "",
      prevIssueImproved: l.prevIssueImproved || "",
      assistType: l.assistType || "",
      logDate: l.logDate || new Date().toISOString().slice(0, 10),
    });
    setEditLogTarget({ log: l, teacherName });
  };

  const handleEditLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLogTarget || editLogSaving) return;
    setEditLogErr("");
    const isSelfCheckin = editLogTarget.log.logType === "新师自打卡";
    let scorePayload: string | number = editLogForm.score;
    let rubricPayload: RubricScores | null | undefined = undefined;
    let templatePayload:
      | {
          templateVersionId: string;
          itemScores: Record<string, number>;
          enabledSectionKeys: string[];
        }
      | undefined = undefined;
    if (!isSelfCheckin) {
      if (editLogForm.scoreMode === "template") {
        const result = editLogForm.rubricResult;
        if (!result || result.loading) {
          setEditLogErr("评分模板正在读取，请稍候再保存。");
          return;
        }
        if (!result.templateVersionId) {
          setEditLogErr("请先选择评分模板。");
          return;
        }
        if (!result.complete) {
          setEditLogErr(
            result.error ||
              `请完整填写评分模板中的评分项（当前已填 ${result.filledCount}/${result.requiredCount} 项）。`
          );
          return;
        }
        templatePayload = {
          templateVersionId: result.templateVersionId,
          itemScores: result.itemScores,
          enabledSectionKeys: result.enabledSectionKeys,
        };
      } else if (editLogForm.scoreMode === "rubric") {
        const filled = MENTORSHIP_RUBRIC_ITEMS.filter((item) => editLogForm.rubric[item.key] !== "").length;
        if (filled > 0 && filled < MENTORSHIP_RUBRIC_ITEMS.length) {
          setEditLogErr(`请补齐 5 项分项评分（当前已填 ${filled}/5 项），或切换到其他评分方式。`);
          return;
        }
        const parsed = rubricScoresFromDraft(editLogForm.rubric);
        if (parsed) {
          const check = validateRubricScores(parsed);
          if (!check.ok || !check.scores || check.total === null) {
            setEditLogErr(check.ok ? "分项评分格式有误，请核对后重试。" : check.error);
            return;
          }
          rubricPayload = check.scores;
          scorePayload = check.total;
        } else {
          rubricPayload = null;
          scorePayload = "";
        }
      } else {
        rubricPayload = null;
      }
    }
    const studyReflection =
      editLogTarget.log.logType === "磨课记录" ? editLogForm.studyReflection.trim() : "";
    if (studyReflection.length > 2000) {
      setEditLogErr("学习心得与复盘笔记不能超过 2000 字。");
      return;
    }
    setEditLogSaving(true);
    try {
      const res = await fetch("/api/mentorship", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_log",
          observation: isSelfCheckin ? undefined : editLogForm.observation,
          id: editLogTarget.log.id,
          courseLevel: editLogForm.courseLevel,
          unitTopic: editLogForm.unitTopic,
          studyReflection,
          score: isSelfCheckin ? undefined : templatePayload ? undefined : scorePayload,
          ...(templatePayload
            ? {
                templateVersionId: templatePayload.templateVersionId,
                itemScores: templatePayload.itemScores,
                enabledSectionKeys: templatePayload.enabledSectionKeys,
              }
            : {}),
          ...(rubricPayload !== undefined ? { rubricScores: rubricPayload } : {}),
          strengths: editLogForm.strengths,
          improvements: editLogForm.improvements,
          prevIssueImproved: editLogForm.prevIssueImproved,
          assistType: editLogForm.assistType,
          logDate: editLogForm.logDate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditLogErr(data.error || "修改带教记录失败，请核对内容后重试。");
        return;
      }
      setEditLogTarget(null);
      setEditLogErr("");
      setEditVersion(v => v + 1);
      setToast(`已修订 ${editLogTarget.teacherName} 的「${editLogTarget.log.logType}」`);
      load();
    } catch {
      setEditLogErr("网络异常，暂时无法确认修订结果，请稍后重试。");
    } finally {
      setEditLogSaving(false);
    }
  };

  const handleDeleteLog = async () => {
    if (!deleteLogTarget) return;
    const res = await fetch(`/api/mentorship?id=${encodeURIComponent(deleteLogTarget.log.id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(data.error || "删除带教记录失败");
      setDeleteLogTarget(null);
      return;
    }
    setToast(`已删除 ${deleteLogTarget.teacherName} 的「${deleteLogTarget.log.logType}」`);
    setDeleteLogTarget(null);
    load();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = activeTeacher?.id;
    if (!targetId || !activeVisible) return;
    if (!logForm.observation && !logForm.strengths.trim() && !logForm.improvements.trim()) {
      document.getElementById("feedback-strengths")?.focus();
      setErr("请至少填写一项观察、亮点或建议。");
      return;
    }
    if (quickSending.current || replySaving) return;
    const templateResult = logForm.scoreMode === "template" ? logForm.rubricResult : null;
    if (logForm.scoreMode === "template") {
      if (!templateResult || templateResult.loading) {
        setErr("评分模板正在读取，请稍候再保存。");
        return;
      }
      if (!templateResult.templateVersionId) {
        setErr("请先选择评分模板。");
        return;
      }
      if (!templateResult.complete) {
        setErr(
          templateResult.error ||
            `请完整填写评分模板中的评分项（当前已填 ${templateResult.filledCount}/${templateResult.requiredCount} 项）。`
        );
        return;
      }
    }
    const studyReflection =
      logForm.logType === "磨课记录" ? logForm.studyReflection.trim() : "";
    if (studyReflection.length > 2000) {
      setErr("学习心得与复盘笔记不能超过 2000 字。");
      return;
    }
    const rubricDraftScores = rubricScoresFromDraft(logForm.rubric);
    if (logForm.scoreMode === "rubric" && filledRubricCount > 0 && !rubricDraftScores) {
      setErr("请完整填写 5 项分项评分，或切换到其他评分方式。");
      return;
    }
    if (logForm.scoreMode === "rubric" && rubricDraftScores) {
      const check = validateRubricScores(rubricDraftScores);
      if (!check.ok) {
        setErr(check.error);
        return;
      }
    }
    quickSending.current = true;
    setSavingQuick(true);
    setToast("");
    setErr("");
    const requestBody = {
      teacherId: targetId,
      observation: logForm.observation,
      logType: logForm.logType,
      courseLevel: logForm.courseLevel,
      unitTopic: logForm.unitTopic,
      studyReflection,
      strengths: logForm.strengths,
      improvements: logForm.improvements,
      prevIssueImproved: logForm.prevIssueImproved,
      scenarioSimulated: logForm.scenarioSimulated,
      assistType: logForm.assistType,
      ...(logForm.scoreMode === "template" && templateResult
        ? {
            templateVersionId: templateResult.templateVersionId,
            itemScores: templateResult.itemScores,
            enabledSectionKeys: templateResult.enabledSectionKeys,
          }
        : logForm.scoreMode === "rubric"
          ? rubricDraftScores
            ? { rubricScores: rubricDraftScores }
            : {}
          : { score: logForm.score }),
    };
    const payload = JSON.stringify(requestBody);
    try {
      let attempt = pendingQuickAttempts.current.get(payload);
      if (!attempt) {
        if (!globalThis.crypto?.subtle) {
          setErr("这次还没有发送。请通过安全连接打开平台，再保存这份草稿。");
          return;
        }
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
        const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        attempt = crypto.randomUUID() + "." + hex;
        pendingQuickAttempts.current.set(payload, attempt);
      }
      const res = await fetch("/api/mentorship", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Mentorship-Attempt": attempt },
        body: payload,
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        pendingQuickAttempts.current.delete(payload);
        window.dispatchEvent(new Event("work-items-changed"));
        setToast(`已保存 ${activeTeacher?.name} 的「${logForm.logType}」`);
        setDraft(prev => prev?.owner === targetId && prev.form === logForm ? null : prev);
        setRubricFormEpoch((epoch) => epoch + 1);
        load();
      } else if (res.status >= 500) {
        setErr("还没有收到保存确认，草稿仍在。请保持原内容再点一次保存，不会重复记入。");
      } else {
        const data = await res.json().catch(() => ({}));
        setErr((data as { error?: string }).error || "没有保存这条记录。草稿仍在，请核对后重试。");
      }
    } catch {
      setErr("还没有收到保存确认，草稿仍在。请保持原内容再点一次保存，不会重复记入。");
    } finally {
      quickSending.current = false;
      setSavingQuick(false);
    }
  };

  const quickChip = (field: "strengths" | "improvements", active: boolean) =>
    `inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold text-left transition-colors ${
      active
        ? field === "strengths"
          ? "surface-growth-soft font-bold"
          : "surface-warm-soft font-bold"
        : "surface-subtle text-secondary hover:border-(--brand-soft-border)"
    }`;

  return (
    <PageWrapper className="space-y-3 sm:space-y-4">
      <PageHeaderBar
        title="我的带教工作台"
        icon={<HeartHandshake className="size-5 shrink-0 text-brand" aria-hidden="true" />}
        count={loaded ? `${teachers.length} 人` : undefined}
        meta={<StatusBadge tone="warm" label="仅内部可见" />}
        actions={
          <>
            {(can("import_rehearsal_delegate") || can("import_data")) && (
              <Link
                href="/settings/import"
                className="btn-secondary inline-flex h-8 items-center gap-1 px-2.5 text-xs font-semibold"
              >
                <FileSpreadsheet className="size-3.5" aria-hidden="true" />
                导入互评表
              </Link>
            )}
            {projects.length > 1 && (
              <select
                aria-label="按项目筛选带教新师"
                value={project}
                onChange={(e) => filterTeachers(e.target.value, stageGroup)}
                className="select-refined h-8 !w-auto min-w-[6.5rem] !px-2.5 !py-0 text-xs font-medium"
              >
                <option value="">全部项目</option>
                {projects.map((p) => <option key={p}>{p}</option>)}
              </select>
            )}
            <select
              aria-label="按阶段筛选带教新师"
              value={stageGroup}
              onChange={(e) => filterTeachers(project, e.target.value as typeof stageGroup)}
              className="select-refined h-8 !w-auto min-w-[7.5rem] !px-2.5 !py-0 text-xs font-medium"
            >
              <option value="全部">全部阶段 · {projectTeachers.length}</option>
              {["待入职", "岗前培训中", "项目试用期", "独立阶段"].map((stage) => (
                <option key={stage} value={stage}>
                  {displayStageLabel(stage, "staff")} · {projectTeachers.filter((t) => t.stage === stage).length}
                </option>
              ))}
            </select>
          </>
        }
      />
      {loadError && (
        <div role="alert" className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
          <span>{loadError}</span>
          <button type="button" className="btn-secondary text-xs" onClick={load}>重试</button>
        </div>
      )}
      {!loaded ? (
        <BentoCard as="section" ariaLabel="正在加载带教工作台">
          <p role="status" className="py-10 text-center text-sm text-secondary">加载中…</p>
        </BentoCard>
      ) : (
      <>
      <section aria-label="我的带教待办" className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-semibold text-secondary">待我处理</span>
        {shortcuts.filter(s => s.value !== "eval" || showProbationShortcut).map(({value,label,count,icon:Icon}) => {
          const active = menteeFocus === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                const next = menteeFocus === value ? "all" : value;
                setMenteeQuery("");
                setMenteeFocus(next);
                if (next === "plan") setMentorTab("plan");
              }}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "border-(--brand-color) bg-(--brand-soft) text-brand"
                  : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
              }`}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
              <span className="surface-subtle inline-flex min-w-5 items-center justify-center rounded-full border px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                <AnimatedNumber value={count} />
              </span>
            </button>
          );
        })}
      </section>

      {visibleTeachers.length === 0 ? (
        <BentoCard as="section" ariaLabel="当前分组暂无带教新师">
          <EmptyState illustration="garden" title="暂无带教新师" />
        </BentoCard>
      ) : (
        <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)] xl:gap-5">
          <BentoCard as="section" ariaLabel="聚焦筛选带教新师" padding="none"
            className="min-w-0 overflow-hidden lg:sticky lg:top-20">
            <div className="space-y-2 p-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">带教名单 <span className="ml-1 text-xs font-medium text-muted">{focusTeachers.length} / {visibleTeachers.length} 人</span></h2>
                {(menteeQuery || menteeFocus !== "all") &&
                  <button type="button" className="text-xs font-semibold text-brand" onClick={() => {
                    setMenteeQuery(""); setMenteeFocus("all");
                  }}>重置筛选</button>}
              </div>
              <label className="relative block">
                <Search aria-hidden="true" className="text-muted pointer-events-none absolute left-2.5 top-3 size-4"/>
                <input type="search" value={menteeQuery} onChange={e => setMenteeQuery(e.target.value)}
                  aria-label="搜索带教新师的姓名、校区或项目" placeholder="搜索姓名、校区或项目"
                  className="input-refined w-full py-2 pl-9 pr-2 text-base lg:text-sm"/>
              </label>
              <div role="group" aria-label="按关注重点筛选带教新师" className="flex flex-wrap gap-1">
                {menteeFocusOptions.map(([value,label]) => <button key={value} type="button"
                  aria-pressed={menteeFocus === value} onClick={() => setMenteeFocus(value)}
                  className="rounded-lg px-2 py-1.5 text-xs text-secondary hover:bg-(--surface-hover) aria-pressed:bg-(--brand-soft) aria-pressed:font-bold aria-pressed:text-(--brand-text)">
                  {label} {focusCounts[value]}
                </button>)}
              </div>
            </div>
            {!focusTeachers.length ? (
              <EmptyState compact illustration="compass" title="无匹配新师"/>
            ) : <div className="flex snap-x gap-2 overflow-x-auto border-t border-(--border-subtle) p-2 lg:block lg:max-h-[max(15rem,calc(100dvh-16rem))] lg:space-y-1 lg:overflow-y-auto"
              role="group" aria-label="选择带教新师">
              {focusTeachers.map(t => {
                const selected = t.id === owner;
                const plan = t.growthSummary;
                const tasks = t.practiceQueue?.filter(item => item.owner === "导师") ?? [];
                const summary = tasks.some(item => item.helpRequested) ? "接班需要帮忙" :
                  needsMentorReply(t) ? "有留言待回复" :
                  plan?.pending ? `${plan.pending} 项练习待反馈` :
                  tasks.length ? `${tasks.length} 项待复查` :
                  needsFirstPractice(t) ? "待安排首次练习" :
                  plan && !plan.received ? "待确认交接" :
                  isMentorOverdue(t) ? "待更新记录" : displayStageLabel(t.stage,"staff");
                return <div key={t.id} className={`w-40 shrink-0 snap-start rounded-xl border lg:w-full ${selected ?
                  "surface-brand-soft border-(--brand-color)" : "border-(--border-subtle) hover:bg-(--surface-hover) lg:border-transparent"}`}>
                  <button type="button" aria-pressed={selected} className="flex w-full items-center gap-2 rounded-xl p-2.5 text-left"
                    onClick={() => chooseTeacher(t.id)}>
                    <span aria-hidden="true" className={`hidden size-8 shrink-0 place-items-center rounded-full text-sm font-bold lg:grid ${selected ? "bg-(--brand-color) text-white" : "surface-subtle text-secondary"}`}>{t.name.slice(0,1)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{t.name}</span>
                      <span className="mt-1 block truncate text-xs text-secondary">{summary}</span>
                      <span className="mt-1 hidden truncate text-xs text-muted lg:block">{t.targetCampus || t.project} · {t.onboardDate ? `第 ${t.onboardWeeks} 周` : "待核实入职"}</span>
                    </span>
                    {selected ? <Check className="size-4 text-brand" aria-hidden="true"/> : <ChevronRight className="size-4 text-muted" aria-hidden="true"/>}
                  </button>
                  {tasks.length > 0 && !selected && <div className="hidden px-3 pb-2 lg:block">
                    {tasks.map(item => <Link key={item.handoffId ?? item.course}
                      href={practiceHref(t.id,item.course,item.handoffId)} onClick={openProfile}
                      className="block py-1 text-xs text-brand hover:underline">{practiceTitle(item)} →</Link>)}
                  </div>}
                </div>;
              })}
            </div>}
          </BentoCard>
          <div className="min-w-0">
          {(toast || err) && <div ref={resultMessage} className="mb-3 scroll-mt-20">
            {err ? <p role="alert" className="surface-danger-soft flex items-center gap-2 rounded-xl border p-3 text-sm">
              <AlertTriangle className="size-4 shrink-0"/>{err}</p> :
              <p role="status" className="surface-growth-soft flex items-center gap-2 rounded-xl border p-3 text-sm">
                <CheckCircle2 className="size-4 shrink-0"/>{toast}</p>}
          </div>}
          {activeTeacher && !activeVisible && <p role="status" className="surface-subtle rounded-xl border p-3 text-sm">
            {focusTeachers.length ? "请选择要处理的新师。" : "可重置筛选查看其他新师。"}
            {dirty && "草稿已保留。"}
          </p>}
          {activeTeacher && (
            <div ref={workspace} hidden={!activeVisible} className="min-w-0 scroll-mt-20 space-y-3">
              <BentoCard padding="sm" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold [overflow-wrap:anywhere]">{activeTeacher.name}</h2>
                    <StatusBadge label={displayStageLabel(activeTeacher.stage,"staff")} tone={stageToneOf(activeTeacher.stage)} />
                    <MenteeBadges teacher={activeTeacher}/>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    {menteeFocus === "reply" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenteeFocus("all");
                          setMenteeQuery("");
                          if (replyRequested) router.replace("/mentor", { scroll: false });
                        }}
                        className="btn-secondary cursor-pointer"
                      >
                        返回全部
                      </button>
                    )}
                    <Link href={`/teachers/${activeTeacher.id}?tab=profile`} className="btn-secondary" onClick={openProfile} title="打开带教视角完整成长档案">查看档案</Link>
                    {menteeFocus !== "reply" && probationReviewEnabled && needsProbationEval(activeTeacher) &&
                      <Link href={`/teachers/${activeTeacher.id}?tab=probation`} onClick={openProfile}
                        className="surface-warm-soft rounded-lg border px-3 py-2">
                        {activeTeacher.probationReview?.status === "已退回重评" ? "补充转正评估" : "填写转正评估"} →
                      </Link>}
                  </div>
                </div>
                <div className="surface-subtle flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-(--border-subtle) px-2.5 py-1.5 text-xs text-secondary">
                  <StatusBadge
                    tone="neutral"
                    label="仅内部可见"
                    icon={<Lock className="size-3" aria-hidden="true" />}
                  />
                  <span className="tabular-nums">
                    纯磨课 {rehearsalSeries.length} 次
                    {latestRehearsal ? ` · 最近 ${Math.round(latestRehearsal.scorePct)}%` : ""}
                  </span>
                  <span>课检：{latestPushedInspectionLabel(activeTeacher.qualityInspectionRecords)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMentorTab("plan");
                      requestAnimationFrame(() => {
                        document.getElementById("mentor-rehearsal-curve")?.scrollIntoView({ block: "start" });
                      });
                    }}
                    className="ml-auto inline-flex cursor-pointer items-center gap-0.5 font-semibold text-brand hover:underline"
                  >
                    查看曲线 <ChevronRight className="size-3" aria-hidden="true" />
                  </button>
                </div>
                {menteeFocus !== "reply" && can("submit_probation") && !probationBlock(activeTeacher,today) &&
                  probationReviewEnabled &&
                  activeWindow.state !== "open" && <p className="text-xs text-secondary">{activeWindow.message}</p>}
                {menteeFocus !== "reply" && <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedTabs ariaLabel="带教工作模式切换" value={mentorTab} onChange={setMentorTab} size="sm"
                    options={[
                      {value:"quick", label:"带教快录", icon:<Zap size={15} aria-hidden="true"/>},
                      {value:"plan", label:"培养计划", icon:<Target size={15} aria-hidden="true"/>},
                    ]}/>
                  {currentPlan && mentorTab === "quick" && <button type="button"
                    className="py-1 text-xs font-semibold text-brand hover:underline" onClick={() => setMentorTab("plan")}>
                    {!currentPlan.received ? "确认带教交接" : needsFirstPractice(activeTeacher) ? "安排首次练习" :
                      currentPlan.pending ? `${currentPlan.pending} 项练习待反馈` :
                      currentPlan.open ? `${currentPlan.open} 项练习中${currentPlan.due ? " · " + currentPlan.due + " 项到期" : ""}` : "查看已交接资料"} →
                  </button>}
                </div>}
                {menteeFocus !== "reply" && activeTeacher.practiceQueue?.some(item => item.owner === "导师") &&
                  <div className="flex flex-wrap gap-2 border-t border-(--border-subtle) pt-2">
                    {activeTeacher.practiceQueue.some(item => item.owner === "导师" && item.helpRequested) &&
                      <InfoTip content="新师接班时提出了求助。点对应交接单填写反馈，回访进展会直接交给项目主管。" label="接班求助说明" />}
                    {activeTeacher.practiceQueue.filter(item => item.owner === "导师").map(item =>
                      <Link key={item.handoffId ?? item.course} href={practiceHref(activeTeacher.id,item.course,item.handoffId)}
                        onClick={openProfile} className="text-xs font-semibold text-brand underline underline-offset-2">
                        {practiceTitle(item)} · {item.dueDate} →
                      </Link>)}
                  </div>}
                {report && <SmoothDisclosure key={owner} summary={report.period + " 月报" +
                  (report.period === today.slice(0,7) ? " · 当月待结算" : "")} summaryClassName="text-xs text-secondary">
                  <div className="mt-2 flex flex-wrap gap-4 text-xs">
                    <span>学员量　{report.s1Students != null && report.s2Students != null && report.l1Students != null ?
                      (report.s1Students + report.s2Students + report.l1Students) + " 人" : "—"}</span>
                    <span>体验转化　{displayRate(report,measures[0])}</span><span>续班率　{displayRate(report,measures[1])}</span>
                  </div>
                </SmoothDisclosure>}
              </BentoCard>
              <section id="mentor-rehearsal-curve" className="min-w-0 scroll-mt-20 space-y-2" aria-label="历次磨课分数进步曲线">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <InfoTip content="仅统计磨课记录，线上督课、线下督课、预警与自打卡不计入曲线。" label="曲线统计说明" />
                  <StatusBadge
                    tone="neutral"
                    label="仅内部可见"
                    icon={<Lock className="size-3.5" aria-hidden="true" />}
                  />
                </div>
                <RehearsalTrendChart
                  points={rehearsalSeries}
                  title="磨课曲线"
                  description="仅统计磨课记录，统一换算为得分率。"
                />
              </section>
              {menteeFocus !== "reply" && (
                <MentorInspectionFeedbackCard
                  teacherId={activeTeacher.id}
                  teacherName={activeTeacher.name}
                  refreshKey={`${activeTeacher.id}:${editVersion}`}
                />
              )}
            <div className="min-w-0 space-y-3">
              {menteeFocus !== "reply" && mentorTab === "plan" && (
                <GrowthPlan key={activeTeacher.id} teacherId={activeTeacher.id} stage={activeTeacher.stage}
                  name={activeTeacher.name} className="lg:col-span-5" onChanged={load}
                  refreshKey={activeTeacher.mentorshipLogs.length + ":" + editVersion}/>
              )}
              {mentorTab === "quick" && activeTeacher.formalRecordReason && (
                <div className="lg:col-span-2 surface-warm-soft rounded-xl border p-4 text-sm">
                  {activeTeacher.formalRecordReason}
                </div>
              )}
              {menteeFocus !== "reply" && mentorTab === "quick" && !activeTeacher.formalRecordReason && (
              <form onSubmit={handleSubmit} key={owner}
                className="card-surface min-w-0 space-y-3 p-3.5 pt-1.5 sm:p-5 sm:pt-3 [&_input]:scroll-mt-36 [&_select]:scroll-mt-36 [&_textarea]:scroll-mt-36">
                <div className="sticky top-16 z-10 flex items-center justify-between gap-2 border-b border-(--border-subtle) bg-(--surface-card) py-2">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold sm:text-base">
                      <PlusCircle size={16} className="shrink-0 text-brand" aria-hidden="true"/>评课记录
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-secondary">
                      第 {nextRehearsalNumber} 次 · 评课人 {user?.name || "带教导师"} · {activeTeacher.name}{dirty && " · 未保存"}
                    </p>
                  </div>
                  <button type="submit" disabled={savingQuick} className="btn-primary-glow shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold sm:px-6">
                    {savingQuick ? "正在保存…" : "保存记录"}
                  </button>
                </div>
                <fieldset disabled={savingQuick} className="min-w-0 space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <SelectField label="记录类型" value={logForm.logType} onChange={e => setLogForm({...logForm,logType:e.target.value})}>
                      <option>磨课记录</option><option>带教观察</option><option>线下督课</option><option>线上督课</option>
                    </SelectField>
                    <SelectField label="课型" value={logForm.courseLevel} onChange={e => setLogForm({...logForm,courseLevel:e.target.value})}>
                      {courses.map(course => <option key={course}>{course}</option>)}
                    </SelectField>
                  </div>
                  <div>
                    <label htmlFor="mentorship-unit-topic" className="mb-1.5 block text-sm font-medium text-secondary">单元课型</label>
                    <input
                      id="mentorship-unit-topic"
                      type="text"
                      maxLength={120}
                      value={logForm.unitTopic}
                      onChange={e => setLogForm({...logForm, unitTopic: e.target.value})}
                      placeholder="如：Unit 1 故事课"
                      className="input-refined block w-full px-3 py-2 text-base sm:text-sm"
                    />
                  </div>
                  <div className="space-y-3 rounded-xl border border-(--brand-soft-border) p-3.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge
                      tone="brand"
                      label="新师可见"
                      icon={<Eye size={13} aria-hidden="true" />}
                    />
                    <InfoTip content="磨课按演练记录。优势、建议、学习心得或能力观察，至少写一项。" label="填写说明" />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(["strengths","improvements"] as const).map(field => {
                      const positive = field === "strengths";
                      const title = positive ? "亮点" : "建议";
                      return <div key={field} className="min-w-0 space-y-1">
                        <label htmlFor={"feedback-"+field} className="block text-sm font-semibold">{title}</label>
                        <textarea id={"feedback-"+field} rows={3} value={logForm[field]}
                          onChange={e => setLogForm({...logForm, [field]:e.target.value})}
                          placeholder={positive ? "哪个具体做法帮助了学生？" : "给新师一个下次上课就能用的建议。"}
                          className="input-refined block w-full scroll-mt-24 px-3 py-2 text-base sm:text-sm"/>
                        <SmoothDisclosure summary={positive ? "常用鼓励语" : "常用建议"} summaryClassName="py-1 !text-xs text-brand">
                          <div className="flex flex-wrap gap-1.5 py-2">
                            {(positive ? MENTOR_QUICK_STRENGTHS : MENTOR_QUICK_IMPROVEMENTS).map(phrase => {
                              const included = logForm[field].includes(phrase);
                              return <button key={phrase} type="button" aria-pressed={included}
                                onClick={() => togglePhrase(field,phrase)} className={quickChip(field,included)}>
                                {included ? <Check size={13}/> : <Plus size={13}/>}{phrase}
                              </button>;
                            })}
                          </div>
                        </SmoothDisclosure>
                      </div>;
                    })}
                  </div>
                  {logForm.logType === "磨课记录" && (
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="feedback-study-reflection" className="block text-sm font-semibold">复盘笔记</label>
                      <textarea
                        id="feedback-study-reflection"
                        rows={2}
                        maxLength={2000}
                        value={logForm.studyReflection}
                        onChange={e => setLogForm({...logForm, studyReflection: e.target.value})}
                        placeholder="记录新师这次备课与磨课后的收获、反思和下一步练习计划（最多 2000 字）。"
                        className="input-refined block w-full scroll-mt-24 px-3 py-2 text-base sm:text-sm"
                      />
                    </div>
                  )}
                  <div className="surface-subtle space-y-2 rounded-xl border border-(--border-subtle) p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-secondary">
                        课堂维度
                        <InfoTip content="点选后追加到所选文字末尾。" label="课堂维度说明" />
                      </span>
                      <div role="group" aria-label="选择追加位置" className="flex flex-wrap gap-1">
                        {(["strengths", "improvements"] as const).map((target) => (
                          <button
                            key={target}
                            type="button"
                            aria-pressed={guidanceTarget === target}
                            aria-label={`追加到${target === "strengths" ? "亮点" : "建议"}`}
                            onClick={() => setGuidanceTarget(target)}
                            className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                              guidanceTarget === target
                                ? "surface-brand-soft border-(--brand-color) text-brand"
                                : "border-(--border-subtle) text-secondary hover:bg-(--surface-hover)"
                            }`}
                          >
                            {target === "strengths" ? "亮点" : "建议"}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CLASSROOM_GUIDANCE.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => appendGuidance(item.phrase)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-(--border-subtle) bg-(--surface-card) px-3 py-1.5 text-xs font-semibold text-secondary transition-colors hover:border-(--brand-color) hover:text-brand"
                        >
                          <Plus size={13} aria-hidden="true" />{item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                {can("record_mentorship") && <MentorDraft
                  key={activeTeacher.id + ":" + activeTeacher.mentorshipLogs.length}
                  teacherId={activeTeacher.id} course={logForm.courseLevel}
                  apply={draft => setLogForm(prev => {
                    const hasObs = Boolean(
                      prev.observation &&
                        (prev.observation.dimension.trim() ||
                          prev.observation.setting.trim() ||
                          prev.observation.level.trim() ||
                          prev.observation.evidence.trim())
                    );
                    return {
                      ...prev,
                      strengths: prev.strengths.trim() ? prev.strengths : draft.strengths,
                      improvements: prev.improvements.trim() ? prev.improvements : draft.improvements,
                      observation: hasObs ? prev.observation : draft.observation,
                    };
                  })}/>}
                  <ObservationFields role={activeTeacher.classRole} course={logForm.courseLevel}
                    value={logForm.observation} change={observation => setLogForm({...logForm,observation})}/>
                  <div className="grid items-center gap-3 sm:grid-cols-2">
                    <SelectField label="上次改善" value={logForm.prevIssueImproved}
                      onChange={e => setLogForm({...logForm,prevIssueImproved:e.target.value})}>
                      <option value="">首次记录 / 不适用</option>
                      <option>明显改善</option><option>部分改善</option><option>仍需跟进</option>
                    </SelectField>
                    <TactileCheckbox checked={logForm.scenarioSimulated}
                      onChange={checked => setLogForm({...logForm,scenarioSimulated:checked})} label="已演练课堂突发情况"/>
                  </div>
                  </div>
                  <div className="surface-subtle space-y-2 rounded-xl border p-3">
                    <StatusBadge
                      tone="neutral"
                      label="仅内部可见"
                      icon={<Lock className="size-3" aria-hidden="true" />}
                    />
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-secondary">
                          评分方式
                          <InfoTip content="新师只能看到汇总表现。低于 75 分或比上次下降 10 分及以上会提醒主管。已开启群提醒时，建议也会发到群里。" label="评分说明" />
                        </span>
                        <SegmentedTabs
                          ariaLabel="评课评分方式"
                          size="sm"
                          value={logForm.scoreMode}
                          onChange={(mode) => setLogForm({...logForm, scoreMode: mode})}
                          options={[
                            { value: "template", label: "评分模板（T1 / T3）" },
                            { value: "rubric", label: "旧版分项（5 项 × 20 分）" },
                            { value: "total", label: "仅填总分" },
                          ]}
                        />
                      </div>
                      {logForm.scoreMode === "template" ? (
                        <MentorRubricForm
                          key={`${owner}:${rubricFormEpoch}`}
                          value={logForm.rubricTemplate}
                          teacherProject={activeTeacher.project}
                          preferredFamilyCode={
                            logForm.logType === "磨课记录" ? "rehearsal_t1_v1" : "inspection_t3_v1"
                          }
                          disabled={savingQuick}
                          compact
                          onChange={(result) =>
                            setLogForm((prev) => ({
                              ...prev,
                              rubricResult: result,
                              rubricTemplate: result.templateVersionId
                                ? {
                                    templateVersionId: result.templateVersionId,
                                    enabledSectionKeys: result.enabledSectionKeys,
                                    itemScores: result.itemScores,
                                  }
                                : prev.rubricTemplate,
                            }))
                          }
                        />
                      ) : logForm.scoreMode === "rubric" ? (
                        <div className="space-y-3">
                          <div className="grid gap-3 sm:grid-cols-2">
                            {MENTORSHIP_RUBRIC_ITEMS.map((item) => (
                              <ScoreStepper
                                key={item.key}
                                allowEmpty
                                preserveInput
                                min={0}
                                max={item.max}
                                step={0.5}
                                label={item.label}
                                hint={`满分 ${item.max} 分`}
                                placeholder="未评分"
                                value={logForm.rubric[item.key]}
                                onChange={(v) =>
                                  setLogForm({
                                    ...logForm,
                                    rubric: { ...logForm.rubric, [item.key]: v },
                                  })
                                }
                              />
                            ))}
                          </div>
                          <div className="surface-card flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) px-3 py-2 text-xs">
                            <span className="font-semibold text-secondary">分项合计（自动计算，不可手动改写）</span>
                            {logRubricScores && logRubricTotal !== null ? (
                              <strong className="text-sm tabular-nums">合计 {logRubricTotal} / 100 分</strong>
                            ) : (
                              <span className="text-muted">已填 {filledRubricCount}/5 项</span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <ScoreStepper allowEmpty preserveInput min={0} max={100} label="总分" placeholder="未评分"
                            value={logForm.score === "" ? "" : Number(logForm.score)}
                            onChange={v => setLogForm({...logForm,score:v === "" ? "" : String(v)})}
                            quickValues={[80,90,95].map(value => ({label:String(value), value}))}/>
                        </div>
                      )}
                    </div>
                    <SmoothDisclosure summary={"请团队协助" + (logForm.assistType ? " · " + logForm.assistType : "（选填）")}
                      className="border-t border-(--border-subtle) pt-1" summaryClassName="justify-between py-1.5">
                      <SelectField
                        label={
                          <span className="inline-flex items-center gap-1">
                            需要支持
                            <InfoTip content="会提醒项目主管、导师主管、教管经理及总监，涉及人力协助时也会通知人力负责人。开启群提醒后，建议也会发到群里，请勿填写个人隐私。连续两次选“仍需跟进”也会触发提醒。" label="协助说明" />
                          </span>
                        }
                        value={logForm.assistType}
                        onChange={e => setLogForm({...logForm,assistType:e.target.value})}>
                        <option value="">暂不需要</option>
                        {MENTOR_ASSIST_OPTIONS.map(option => <option key={option}>{option}</option>)}
                      </SelectField>
                    </SmoothDisclosure>
                  </div>
                </fieldset>
              </form>
              )}

              <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
                <BentoCard as="section" ariaLabel="带教与打卡记录" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">
                      {activeTeacher.name} · {menteeFocus === "reply" ? "待回复" : mentorTab === "quick"
                        ? showAllLogs ? "全部记录" : "最近 5 条"
                        : "全部记录"}
                    </h3>
                    {mentorTab === "quick" && menteeFocus !== "reply" && activeTeacher.mentorshipLogs.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setShowAllLogs((current) => !current)}
                        className="text-(--brand-text) hover:underline text-xs font-semibold cursor-pointer"
                      >
                        {showAllLogs ? "收起" : `展开全部（${activeTeacher.mentorshipLogs.length}）`}
                      </button>
                    )}
                  </div>
                  {(activeTeacher.mentorshipLogs.length === 0 || displayLogs.length === 0) && (
                    <EmptyState
                      illustration="caught-up"
                      compact
                      title={menteeFocus === "reply" ? "暂无待回复" : "暂无记录"}
                    />
                  )}
                  <div className="divide-y divide-(--border-subtle)">
                  {displayLogs.map((l) => (
                    <div
                      key={l.id}
                      className="space-y-2 py-3 text-sm"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="bg-(--page-text) text-(--page-bg) px-2 py-0.5 rounded font-bold">
                            {l.logType}
                          </span>
                          <span>{l.courseLevel}</span>
                          {l.unitTopic && (
                            <span className="text-secondary">{l.unitTopic}</span>
                          )}
                          {l.prevIssueImproved && (
                            <span className="border-(--border-subtle) bg-(--surface-card) text-secondary px-2 py-0.5 rounded-full border text-[11px]">
                              上次问题：{l.prevIssueImproved}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-muted">
                          {l.authorName} · {l.logDate}
                        </span>
                      </div>
                      <div className="flex justify-end gap-1.5">
                        {isLogEditable(l) && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenEditLog(l, activeTeacher.name)}
                              className="btn-secondary gap-1 text-[11px] font-semibold"
                            >
                              <Pencil className="size-3" /> 修订
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteLogTarget({ log: l, teacherName: activeTeacher.name })}
                              className="surface-danger-soft inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="size-3" /> 删除
                            </button>
                          </>
                        )}
                      </div>
                      {(l.score != null || l.rubricScoresJson || l.assistType || l.autoAlertReason || l.isAlert) &&
                        <div className="surface-subtle flex flex-wrap items-center gap-2 rounded-xl border p-3 text-xs">
                          <StatusBadge
                            tone="neutral"
                            label="仅内部可见"
                            icon={<Lock className="size-3" aria-hidden="true" />}
                          />
                          {l.score != null && <strong>评分 {l.score} 分</strong>}
                          {(l.score != null || l.rubricScoresJson) && (
                            <div className="w-full">
                              <LogRubricDetail rubricScoresJson={l.rubricScoresJson} templateVersion={l.templateVersion} />
                            </div>
                          )}
                          {l.assistType && (
                            <span className="surface-brand-soft px-2 py-0.5 rounded-full border text-[11px] font-semibold">
                              需协助：{l.assistType}
                            </span>
                          )}
                          {l.autoAlertReason && (
                            <span className="surface-warm-soft px-2 py-0.5 rounded-full border text-[11px] font-semibold">
                              系统提醒：{l.autoAlertReason}
                            </span>
                          )}
                          {l.isAlert && (
                            <span className="text-(--warm-text) inline-flex items-center gap-1 font-bold">
                              <AlertTriangle className="size-3.5" aria-hidden="true" />{" "}
                              {l.alertStatus === "已解除" ? "已协助跟进" : "需协同支持跟进中"}
                            </span>
                          )}
                        </div>}
                      <div className="space-y-2 rounded-xl border border-(--brand-soft-border) p-3">
                      <StatusBadge
                        tone="brand"
                        label="新师可见"
                        icon={<Eye className="size-3" aria-hidden="true" />}
                      />
                      {l.observation && <p className="text-(--growth-text) break-words">
                        {l.observation.dimension} · {l.observation.setting} · {l.observation.level}　{l.observation.evidence}
                      </p>}
                      {!(l.logType === "新师自打卡" && l.mentorReply) && (
                        <>
                          {l.strengths && <p>{l.strengths}</p>}
                          {l.improvements && <p>{l.improvements}</p>}
                        </>
                      )}
                      {l.studyReflection && (
                        <p className="whitespace-pre-wrap">
                          <span className="font-semibold">学习心得 / 复盘：</span>
                          {l.studyReflection}
                        </p>
                      )}
                      {l.mentorReply && (
                        <div className="space-y-1.5">
                          {l.logType === "新师自打卡" && (
                            <div className="surface-subtle max-w-[85%] rounded-2xl rounded-tl-sm border p-2.5">
                              <strong className="text-secondary">{l.authorName}：</strong>
                              <span>{[l.strengths, l.improvements].filter(Boolean).join("；") || "今日打卡"}</span>
                            </div>
                          )}
                          <div className="surface-warm-soft ml-auto max-w-[85%] rounded-2xl rounded-tr-sm border border-(--warm-border) p-2.5">
                            <strong className="flex items-center gap-1 text-(--warm-text)">
                              <HeartHandshake className="size-3.5 shrink-0" aria-hidden="true" />
                              导师回应{l.mentorReplyAt ? `（${l.mentorReplyAt}）` : ""}：
                            </strong>
                            <p className="mt-0.5 whitespace-pre-wrap leading-relaxed text-(--page-text)">{l.mentorReply}</p>
                          </div>
                        </div>
                      )}
                      {canReply(activeTeacher, l) && (
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            disabled={replySaving === l.id} value={replyDraftMap[l.id] || ""}
                            onChange={(e) =>
                              setReplyDraftMap({ ...replyDraftMap, [l.id]: e.target.value })
                            }
                            aria-label={l.mentorReply ? "更新给新师的回复" : "回复新师留言"}
                            placeholder={l.mentorReply ? "更新后替换原回复，新师将在成长页直接看到" : "回复内容新师将在成长页直接看到"}
                            className="input-refined min-w-0 flex-1 px-2.5 py-2 text-base sm:text-sm"
                          />
                          <button
                            type="button" disabled={!!replySaving || !replyDraftMap[l.id]?.trim()}
                            onClick={() => handleReplyCheckin(l)}
                            className="btn-primary-glow rounded-lg px-2.5 py-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquareReply className="size-3" /> {replySaving === l.id ? "发送中…" : l.mentorReply ? "更新回复" : "回复"}
                          </button>
                        </div>
                      )}
                      </div>
                    </div>
                  ))}
                  </div>
                  {mentorTab === "quick" && menteeFocus !== "reply" && activeTeacher.mentorshipLogs.length > 5 && (
                    <div className="flex justify-center border-t border-(--border-subtle) pt-3">
                      <button
                        type="button"
                        onClick={() => setShowAllLogs((current) => !current)}
                        className="btn-secondary rounded-full px-3 py-1.5 text-xs font-semibold"
                      >
                        {showAllLogs ? "收起" : `展开全部（${activeTeacher.mentorshipLogs.length}）`}
                      </button>
                    </div>
                  )}
                </BentoCard>
              </div>
            </div>
            </div>
          )}
          </div>
        </div>
      )}
      </>
      )}
      {/* 修订带教记录 Modal */}
      <ModalPortal open={Boolean(editLogTarget)} onClose={() => { if (!editLogSaving) { setEditLogTarget(null); setEditLogErr(""); } }}>
        {editLogTarget && (
          <form onSubmit={handleEditLogSubmit} className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold">
                修订带教记录：{editLogTarget.teacherName}
              </h2>
              <div className="text-secondary mt-1 text-xs">
                {editLogTarget.log.logType} · 原提交人：{editLogTarget.log.authorName} · {editLogTarget.log.logDate}
              </div>
            </div>
            {editLogErr && (
              <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold">
                {editLogErr}
              </p>
            )}
            <fieldset disabled={editLogSaving} className="space-y-4">
              <div className="space-y-3 rounded-xl border border-(--brand-soft-border) p-3.5">
                <StatusBadge
                  tone="brand"
                  label="新师可见"
                  icon={<Eye className="size-3" aria-hidden="true" />}
                />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <SelectField
                    label="课型"
                    value={editLogForm.courseLevel}
                    onChange={(e) => setEditLogForm({ ...editLogForm, courseLevel: e.target.value })}
                  >
                    {courses.map((lv) => (
                      <option key={lv} value={lv}>{lv}</option>
                    ))}
                  </SelectField>
                  <label className="block">
                    <span className="text-secondary mb-1 block text-xs font-semibold">记录日期</span>
                    <input
                      type="date"
                      required
                      value={editLogForm.logDate}
                      onChange={(e) => setEditLogForm({ ...editLogForm, logDate: e.target.value })}
                      className="input-refined h-11 w-full px-3 text-sm"
                    />
                  </label>
                </div>
                {editLogTarget.log.logType !== "新师自打卡" && (
                  <div>
                    <label className="text-secondary mb-1 block text-xs font-semibold">单元课型</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={editLogForm.unitTopic}
                      onChange={(e) => setEditLogForm({ ...editLogForm, unitTopic: e.target.value })}
                      placeholder="如：Unit 1 故事课"
                      className="input-refined w-full px-3 py-2 text-xs"
                    />
                  </div>
                )}
                {editLogTarget.log.logType !== "新师自打卡" && (
                  <ObservationFields
                    role={activeTeacher?.classRole ?? ""}
                    course={editLogForm.courseLevel}
                    value={editLogForm.observation}
                    change={observation => setEditLogForm({ ...editLogForm, observation })}
                  />
                )}
                <SelectField
                  label="上次改善"
                  value={editLogForm.prevIssueImproved}
                  onChange={(e) =>
                    setEditLogForm({ ...editLogForm, prevIssueImproved: e.target.value })
                  }
                >
                  <option value="">首次记录 / 不适用</option>
                  <option value="明显改善">明显改善</option>
                  <option value="部分改善">部分改善</option>
                  <option value="仍需跟进">仍需跟进</option>
                </SelectField>
                <div>
                  <label className="text-secondary block text-xs font-semibold mb-1">亮点</label>
                  <textarea
                    rows={2}
                    required={!editLogForm.observation && !editLogForm.improvements.trim()}
                    value={editLogForm.strengths}
                    onChange={(e) => setEditLogForm({ ...editLogForm, strengths: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-secondary block text-xs font-semibold mb-1">建议</label>
                  <textarea
                    rows={2}
                    required={!editLogForm.observation && !editLogForm.strengths.trim()}
                    value={editLogForm.improvements}
                    onChange={(e) => setEditLogForm({ ...editLogForm, improvements: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  />
                </div>
                {editLogTarget.log.logType === "磨课记录" && (
                  <div>
                    <label className="text-secondary mb-1 block text-xs font-semibold">复盘笔记</label>
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={editLogForm.studyReflection}
                      onChange={(e) => setEditLogForm({ ...editLogForm, studyReflection: e.target.value })}
                      placeholder="仅磨课记录可填写学习心得，最多 2000 字。"
                      className="input-refined w-full px-3 py-2 text-xs"
                    />
                  </div>
                )}
              </div>
              <div className="surface-subtle space-y-3 rounded-xl border p-3.5">
                <StatusBadge
                  tone="neutral"
                  label="仅内部可见"
                  icon={<Lock className="size-3" aria-hidden="true" />}
                />
                {editLogTarget.log.logType !== "新师自打卡" && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-secondary">评分方式</span>
                    <SegmentedTabs
                      ariaLabel="修订评分方式"
                      size="sm"
                      value={editLogForm.scoreMode}
                      onChange={(mode) => setEditLogForm({ ...editLogForm, scoreMode: mode })}
                      options={
                        editLogTarget.log.templateVersionId
                          ? [{ value: "template", label: "评分模板（T1 / T3）" }]
                          : [
                              { value: "template", label: "评分模板（T1 / T3）" },
                              { value: "rubric", label: "旧版分项（5 项 × 20 分）" },
                              { value: "total", label: "仅填总分" },
                            ]
                      }
                    />
                  </div>
                )}
                {editLogTarget.log.logType !== "新师自打卡" && editLogForm.scoreMode === "template" ? (
                  <MentorRubricForm
                    key={editLogTarget.log.id}
                    value={editLogForm.rubricTemplate}
                    teacherProject={activeTeacher?.project ?? ""}
                    preferredFamilyCode={
                      editLogTarget.log.logType === "磨课记录"
                        ? "rehearsal_t1_v1"
                        : "inspection_t3_v1"
                    }
                    disabled={editLogSaving}
                    compact
                    onChange={(result) =>
                      setEditLogForm((prev) => ({
                        ...prev,
                        rubricResult: result,
                        rubricTemplate: result.templateVersionId
                          ? {
                              templateVersionId: result.templateVersionId,
                              enabledSectionKeys: result.enabledSectionKeys,
                              itemScores: result.itemScores,
                            }
                          : prev.rubricTemplate,
                      }))
                    }
                  />
                ) : editLogTarget.log.logType !== "新师自打卡" && editLogForm.scoreMode === "rubric" ? (() => {
                  const filledCount = MENTORSHIP_RUBRIC_ITEMS.filter((item) => editLogForm.rubric[item.key] !== "").length;
                  const parsedEditRubric = rubricScoresFromDraft(editLogForm.rubric);
                  const editTotal = parsedEditRubric ? sumRubricScores(parsedEditRubric) : null;
                  return (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {MENTORSHIP_RUBRIC_ITEMS.map((item) => (
                          <ScoreStepper
                            key={item.key}
                            allowEmpty
                            preserveInput
                            min={0}
                            max={item.max}
                            step={0.5}
                            label={<span className="text-xs">{item.label}</span>}
                            hint={`满分 ${item.max} 分`}
                            placeholder="未评分"
                            value={editLogForm.rubric[item.key]}
                            onChange={(v) =>
                              setEditLogForm({
                                ...editLogForm,
                                rubric: { ...editLogForm.rubric, [item.key]: v },
                              })
                            }
                          />
                        ))}
                      </div>
                      <div className="surface-card flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) px-3 py-2 text-xs">
                        <span className="font-semibold text-secondary">分项合计（自动计算）</span>
                        {editTotal !== null ? (
                          <strong className="text-sm tabular-nums">合计 {editTotal} / 100 分</strong>
                        ) : (
                          <span className="text-muted">已填 {filledCount}/5 项</span>
                        )}
                      </div>
                    </div>
                  );
                })() : (
                  <ScoreStepper
                    allowEmpty
                    preserveInput
                    min={0}
                    max={100}
                    label={<span className="text-xs">内部评分</span>}
                    placeholder="未评分"
                    value={editLogForm.score === "" ? "" : Number(editLogForm.score)}
                    onChange={(v) => setEditLogForm({ ...editLogForm, score: v === "" ? "" : String(v) })}
                    quickValues={[
                      { label: "80", value: 80 },
                      { label: "90", value: 90 },
                      { label: "95", value: 95 },
                    ]}
                  />
                )}
                <SelectField
                  label="团队协助"
                  value={editLogForm.assistType}
                  onChange={(e) => setEditLogForm({ ...editLogForm, assistType: e.target.value })}
                >
                  <option value="">暂不需要</option>
                  {MENTOR_ASSIST_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </SelectField>
              </div>
            </fieldset>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={editLogSaving}
                onClick={() => { setEditLogTarget(null); setEditLogErr(""); }}
                className="btn-secondary rounded-xl px-4 py-2 text-sm cursor-pointer disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={editLogSaving}
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {editLogSaving ? "保存中…" : "保存修订"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>

      <ModalPortal open={Boolean(pendingSwitch)} onClose={() => setPendingSwitch(null)} maxWidth="max-w-md">
        {pendingSwitch && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold">给{pendingSwitch.from}的快录还没保存</h2>
            <p className="text-sm text-secondary">现在切换会丢弃这份草稿。你可以先留下来写完并保存。</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" autoFocus className="btn-secondary rounded-xl px-4 py-2 text-sm"
                onClick={() => {
                  setPendingSwitch(null);
                  if (!activeVisible || menteeFocus === "reply") {
                    setMenteeQuery("");
                    setMenteeFocus("all");
                  }
                  setMentorTab("quick");
                  chooseTeacher(owner);
                }}>
                继续填写
              </button>
              <button type="button" className="surface-danger-soft rounded-xl border px-4 py-2 text-sm"
                onClick={() => {
                  if (quickSending.current || replySaving) return;
                  setDraft(null);
                  setRubricFormEpoch((epoch) => epoch + 1);
                  setPendingSwitch(null);
                  pendingSwitch.proceed();
                }}>
                放弃并切换
              </button>
            </div>
          </div>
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
            <h2 className="text-lg font-extrabold">确认删除？</h2>
            <div className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
              即将删除 {deleteLogTarget.teacherName} 的「{deleteLogTarget.log.logType}」
              （{deleteLogTarget.log.logDate} · 提交人：{deleteLogTarget.log.authorName}），删除后将记入操作记录，且不可恢复。
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteLogTarget(null)}
                className="btn-secondary rounded-xl px-4 py-2 text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleDeleteLog}
                className="surface-danger-soft hover:opacity-80 rounded-xl border px-5 py-2 text-sm font-semibold cursor-pointer"
              >
                确认删除
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
