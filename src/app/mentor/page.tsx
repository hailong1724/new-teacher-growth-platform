"use client";

import { MentorDraft } from "@/components/GrowthAssistant";
import { ObservationFields } from "@/components/ObservationFields";
import { courses, type Observation, type PracticeQueue } from "@/lib/practice";
import { displayRate, measures, type MonthData } from "@/lib/month-report";
import { businessDate } from "@/lib/retention";
import { isMentorProbationDue, probationSubmissionWindow } from "@/lib/probation-schedule";
import { CohortBadge, ProjectBadge } from "@/components/ui/ScopeBadges";
import { GrowthPlan } from "@/components/GrowthPlan";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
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
import { useAuth } from "@/components/AuthContext";
import {
  MENTOR_ASSIST_OPTIONS,
  MENTOR_QUICK_IMPROVEMENTS,
  MENTOR_QUICK_STRENGTHS,
  getMentorOverdueThresholdDays,
} from "@/lib/domain";
import { AnimatedNumber, PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import {
  BentoCard,
  EmptyState,
  InfoTip,
  ScoreStepper,
  SegmentedTabs,
  SelectField,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import { growthStages, type GrowthSummary } from "@/lib/growth";

interface MentorTeacher {
  mentorId: string | null;
  formalRecordReason?: string;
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
  mentorshipLogs: Array<{
    observation?: Observation | null;
    id: string;
    logType: string;
    courseLevel: string;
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

type MenteeFocus = "all" | "reply" | "follow" | "month";
const menteeFocusOptions = [
  ["all", "全部"],
  ["reply", "待我回复"],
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

/** 新师待办数 = 未交接 + 待验证目标 + 导师负责的上岗复查任务 */
function mentorTodoCount(t: MentorTeacher): number {
  return (
    (t.growthSummary && !t.growthSummary.received ? 1 : 0) +
    (t.growthSummary?.pending ?? 0) +
    (t.practiceQueue?.filter((item) => item.owner === "导师").length ?? 0)
  );
}

const emptyQuick = {
  observation: null as Observation | null,
  logType: "磨课记录",
  courseLevel: "体验课",
  score: "",
  strengths: "",
  improvements: "",
  prevIssueImproved: "",
  scenarioSimulated: false,
  assistType: "",
};

export default function MentorWorkbenchPage() {
  const { user, can } = useAuth();
  const [teachers, setTeachers] = useState<MentorTeacher[]>([]);
  const [projectFilter, setProjectFilter] = useState("");
  const [stageGroup, setStageGroup] = useState<
    "全部" | "待入职" | "岗前培训中" | "项目试用期" | "独立阶段"
  >("全部");
  const [menteeQuery, setMenteeQuery] = useState("");
  const [menteeFocus, setMenteeFocus] = useState<MenteeFocus>("all");
  const [mentorOverdueDays, setMentorOverdueDays] = useState(7);
  const [mentorOverdueDaysLate, setMentorOverdueDaysLate] = useState(14);
  const [activeId, setActiveId] = useState("");
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [mentorTab, setMentorTab] = useState<"quick" | "plan">("quick");
  const [editVersion, setEditVersion] = useState(0);
  const quickSending = useRef(false);
  const pendingQuickAttempts = useRef(new Map<string, string>());
  const [savingQuick, setSavingQuick] = useState(false);
  const router = useRouter();
  const [draft, setDraft] = useState<{ owner: string; form: typeof emptyQuick } | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<{ from: string; proceed: () => void } | null>(null);
  const [replyDraftMap, setReplyDraftMap] = useState<Record<string, string>>({});
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");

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
  const [editLogForm, setEditLogForm] = useState({
    observation: null as Observation | null,
    courseLevel: "体验课",
    score: "",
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
    Promise.all([
      fetch("/api/teachers").then((r) => r.json()),
      fetch("/api/config").then((r) => r.json()),
    ]).then(([tRes, cRes]) => {
      const list = ((tRes.teachers || []) as MentorTeacher[]).filter((t) =>
        growthStages.includes(t.stage) && !!user?.mentorProfileId && t.mentorId === user.mentorProfileId &&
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
  const dirty = (Object.keys(emptyQuick) as (keyof typeof emptyQuick)[]).some(k => logForm[k] !== emptyQuick[k]);
  const requestSwitch = (nextId: string | undefined, proceed: () => void) => {
    if (quickSending.current) return;
    if (!dirty || nextId === owner) return proceed();
    setPendingSwitch({ from: activeTeacher.name, proceed });
  };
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
    if (!dirty && !quickSending.current) return;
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
  }, [owner]);

  const nowMs = Date.now();
  const probationTeachers = projectTeachers.filter((t) => t.stage === "项目试用期");
  // 与「超期未交记录」指标保持一致：项目试用期新师按两段式阈值判断。
  const isMentorOverdue = (t: MentorTeacher) => {
    if (t.stage !== "项目试用期") return false;
    const threshold = getMentorOverdueThresholdDays(
      t.onboardWeeks,
      mentorOverdueDays,
      mentorOverdueDaysLate
    );
    const latest = t.mentorshipLogs.find(l => l.logType !== "新师自打卡");
    if (!latest) return true;
    const diffDays = (nowMs - new Date(latest.logDate).getTime()) / (1000 * 86400);
    return diffDays > threshold;
  };
  const overdueCount = probationTeachers.filter(isMentorOverdue).length;
  const today = businessDate();
  const currentMonth = today.slice(0, 7);
  const menteeNeedle = menteeQuery.trim().toLowerCase();
  const matchesMenteeSearch = (t: MentorTeacher) =>
    !menteeNeedle || [t.name, t.project, t.targetCampus || ""]
      .some(value => value.toLowerCase().includes(menteeNeedle));
  // 与页面内已有的待回复入口、超期指标和待办动作保持同一套判断。
  const needsMentorReply = (t: MentorTeacher) =>
    !t.formalRecordReason && t.mentorshipLogs.some(l =>
      l.logType === "新师自打卡" && !!l.improvements?.trim() && !l.mentorReply);
  const needsMentorFollowUp = (t: MentorTeacher) =>
    isMentorOverdue(t) || mentorTodoCount(t) > 0;
  const joinedThisMonth = (t: MentorTeacher) =>
    (t.onboardDate || "").startsWith(currentMonth);
  const matchesMenteeFocus = (t: MentorTeacher) => {
    if (menteeFocus === "reply") return needsMentorReply(t);
    if (menteeFocus === "follow") return needsMentorFollowUp(t);
    if (menteeFocus === "month") return joinedThisMonth(t);
    return true;
  };
  const focusTeachers = visibleTeachers.filter(t => matchesMenteeSearch(t) && matchesMenteeFocus(t));
  const focusCounts: Record<MenteeFocus, number> = {
    all: visibleTeachers.length,
    reply: visibleTeachers.filter(needsMentorReply).length,
    follow: visibleTeachers.filter(needsMentorFollowUp).length,
    month: visibleTeachers.filter(joinedThisMonth).length,
  };
  const needsProbationEval = (t: MentorTeacher) =>
    t.stage === "项目试用期" && isMentorProbationDue(t.probationReview, today);
  const pendingEvalCount = can("submit_probation") ? probationTeachers.filter(needsProbationEval).length : 0;
  const activeWindow = probationSubmissionWindow(activeTeacher?.probationReview, today);
  // 待办动作 = 未交接 + 待验证目标 + 导师负责的上岗复查任务（按名下在途新师实时汇总）
  const todoActionCount = projectTeachers.reduce(
    (sum, t) => sum + mentorTodoCount(t),
    0
  );

  const appendPhrase = (field: "strengths" | "improvements", phrase: string) => {
    setLogForm((prev) => {
      const cur = prev[field].trim();
      if (cur.includes(phrase)) return prev;
      return {
        ...prev,
        [field]: cur ? `${cur}；${phrase}` : phrase,
      };
    });
  };

  const handleReplyCheckin = async (logId: string) => {
    const mentorReply = replyDraftMap[logId]?.trim();
    if (!mentorReply) return;
    setErr("");
    const res = await fetch("/api/mentorship", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reply_checkin",
        id: logId,
        mentorReply,
      }),
    });
    if (res.ok) {
      setToast("已回复新师自打卡疑问");
      setReplyDraftMap((prev) => ({ ...prev, [logId]: "" }));
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      setErr((data as { error?: string }).error || "回复打卡提问失败");
    }
  };

  const handleOpenEditLog = (
    l: MentorTeacher["mentorshipLogs"][number],
    teacherName: string
  ) => {
    setEditLogForm({
      observation: l.observation ?? null,
      courseLevel: l.courseLevel || "体验课",
      score: l.score != null ? String(l.score) : "",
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
    if (!editLogTarget) return;
    const res = await fetch("/api/mentorship", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "edit_log",
        observation: editLogTarget.log.logType === "新师自打卡" ? undefined : editLogForm.observation,
        id: editLogTarget.log.id,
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
      setToast(data.error || "修改带教记录失败");
      return;
    }
    setEditLogTarget(null);
    setEditVersion(v => v + 1);
    setToast(`已修订 ${editLogTarget.teacherName} 的「${editLogTarget.log.logType}」`);
    load();
  };

  const handleDeleteLog = async () => {
    if (!deleteLogTarget) return;
    const res = await fetch(`/api/mentorship?id=${encodeURIComponent(deleteLogTarget.log.id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setToast(data.error || "删除带教记录失败");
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
    if (!targetId) return;
    if (!logForm.observation && !logForm.strengths.trim() && !logForm.improvements.trim()) {
      setErr("请至少填写一项观察、亮点或待改进项。");
      return;
    }
    if (quickSending.current) return;
    quickSending.current = true;
    setSavingQuick(true);
    setErr("");
    const payload = JSON.stringify({ teacherId: targetId, ...logForm });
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
        setToast(`已保存 ${activeTeacher?.name} 的「${logForm.logType}」`);
        setDraft(prev => prev?.owner === targetId && prev.form === logForm ? null : prev);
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
    `inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors md:px-2 md:py-0.5 md:text-[10px] ${
      active
        ? field === "strengths"
          ? "surface-growth-soft font-bold"
          : "surface-warm-soft font-bold"
        : "surface-subtle text-secondary hover:border-(--brand-soft-border)"
    }`;

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <HeartHandshake className="size-6 text-(--warm-color)" />
            我的带教工作台（{teachers.length} 人）
          </h1>
          <p className="mt-1.5 text-sm text-secondary">选择新师查看成长进度，记录带教或回复打卡。</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {projects.length > 1 && (
          <div role="group" aria-label="按项目筛选带教新师" className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={!project}
              onClick={() => filterTeachers("", stageGroup)}
              className="btn-secondary rounded-full px-3 py-1 text-xs font-semibold aria-pressed:ring-2 aria-pressed:ring-(--brand-color)"
            >
              全部
            </button>
            {projects.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={project === p}
                onClick={() => filterTeachers(project === p ? "" : p, stageGroup)}
                className="cursor-pointer rounded-full hover:shadow-sm aria-pressed:ring-2 aria-pressed:ring-(--brand-color)"
              >
                <ProjectBadge project={p} size="sm" />
              </button>
            ))}
          </div>
        )}
        <SegmentedTabs
          ariaLabel="按阶段筛选带教新师"
          size="sm"
          value={stageGroup}
          onChange={value => filterTeachers(project, value)}
          options={[
            { value: "全部", label: "全部", badge: projectTeachers.length },
            {
              value: "待入职",
              label: "待入职",
              badge: projectTeachers.filter((t) => t.stage === "待入职").length,
            },
            {
              value: "岗前培训中",
              label: "岗前培训中",
              badge: projectTeachers.filter((t) => t.stage === "岗前培训中").length,
            },
            {
              value: "项目试用期",
              label: "试用期在带",
              badge: probationTeachers.length,
            },
            {
              value: "独立阶段",
              label: "已转正归档",
              badge: projectTeachers.filter((t) => t.stage === "独立阶段").length,
            },
          ]}
        />
      </div>

      {/* 导师专属 4 KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <BentoCard as="section" tone="brand" ariaLabel="名下试用期在带">
          <div className="text-secondary text-xs font-semibold">名下试用期在带</div>
          <div className="text-2xl font-extrabold mt-1">
            <AnimatedNumber value={probationTeachers.length} suffix=" 人" />
          </div>
        </BentoCard>
        <BentoCard as="section" ariaLabel="超期未交记录人数">
          <div className="text-secondary text-xs font-semibold">
            超期未交记录（两段式：{mentorOverdueDays}/{mentorOverdueDaysLate}天）
          </div>
          <div className="text-(--danger-text) text-2xl font-extrabold mt-1">
            <AnimatedNumber value={overdueCount} suffix=" 人" />
          </div>
        </BentoCard>
        <BentoCard as="section" tone="warm" ariaLabel="待我提交或重评转正人数">
          <div className="text-secondary text-xs font-semibold">待我提交/重评转正</div>
          <div className="text-2xl font-extrabold mt-1">
            <AnimatedNumber value={pendingEvalCount} suffix=" 人" />
          </div>
        </BentoCard>
        <BentoCard as="section" tone="growth" ariaLabel="待办动作数量">
          <div className="text-secondary text-xs font-semibold">待办动作（交接/验证/复查）</div>
          <div className="text-2xl font-extrabold mt-1">
            <AnimatedNumber value={todoActionCount} suffix=" 项" />
          </div>
        </BentoCard>
      </div>

      {visibleTeachers.length === 0 ? (
        <BentoCard as="section" ariaLabel="当前分组暂无带教新师">
          <EmptyState
            illustration="garden"
            title="当前分组下暂无带教新师"
            description={
              stageGroup === "全部"
                ? "名下还没有带教新师，分配后这里会显示他们的成长看板。"
                : "试试切换项目或阶段，查看其他新师。"
            }
          />
        </BentoCard>
      ) : (
        <>
          <BentoCard as="section" ariaLabel="聚焦筛选带教新师" padding="sm" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:max-w-sm">
                <Search
                  aria-hidden="true"
                  className="text-muted pointer-events-none absolute left-2.5 top-3 size-3.5"
                />
                <input
                  type="search"
                  value={menteeQuery}
                  onChange={(e) => setMenteeQuery(e.target.value)}
                  aria-label="搜索带教新师的姓名、校区或项目"
                  placeholder="搜索姓名 / 校区 / 项目"
                  className="input-refined w-full py-2 pl-8 pr-3 text-sm"
                />
              </div>
              <p className="text-muted text-xs">
                当前显示 {focusTeachers.length} / {visibleTeachers.length} 位新师
              </p>
              {(menteeQuery || menteeFocus !== "all") && (
                <button
                  type="button"
                  className="btn-secondary px-3 py-2 text-xs font-semibold"
                  onClick={() => {
                    setMenteeQuery("");
                    setMenteeFocus("all");
                  }}
                >
                  重置筛选
                </button>
              )}
            </div>
            <div role="group" aria-label="按关注重点筛选带教新师" className="flex flex-wrap items-center gap-1.5">
              {menteeFocusOptions.map(([value, label]) => {
                const active = menteeFocus === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMenteeFocus(value)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "surface-brand-soft border-(--brand-color) text-brand font-bold"
                        : "surface-subtle text-secondary hover:border-(--brand-soft-border)"
                    }`}
                  >
                    {label}
                    <span className="tabular-nums opacity-70">{focusCounts[value]}</span>
                  </button>
                );
              })}
            </div>
          </BentoCard>

          {focusTeachers.length === 0 ? (
            <BentoCard as="section" ariaLabel="没有匹配的带教新师">
              <EmptyState
                illustration="compass"
                title="没有找到匹配的新师"
                description="换个姓名、校区或关注重点试试，也可以重置筛选查看全部新师。"
                action={
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setMenteeQuery("");
                      setMenteeFocus("all");
                    }}
                  >
                    重置筛选
                  </button>
                }
              />
            </BentoCard>
          ) : <>
          {/* 手机端 H5 快速横向切人条 */}
          <div className="snap-strip md:hidden -mx-1 px-1 gap-2 pb-2">
            {focusTeachers.map((t) => {
              const selected = t.id === activeTeacher?.id;
              const todo = mentorTodoCount(t);
              const mentorQueue = t.practiceQueue?.filter((item) => item.owner === "导师") ?? [];
              return (
                <button
                  key={`m-${t.id}`}
                  type="button"
                  onClick={() => requestSwitch(t.id, () => setActiveId(t.id))}
                  aria-pressed={selected}
                  className={`w-44 cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? "surface-brand-soft border-(--brand-color) shadow-xs"
                      : "border-(--control-border) bg-(--surface-card) hover:border-(--brand-soft-border)"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold">{t.name}</span>
                    {todo > 0 ? (
                      <span className="surface-warm-soft inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold">
                        <AlertTriangle className="size-3" aria-hidden="true" />
                        {todo}
                      </span>
                    ) : (
                      <span className="text-muted text-[10px] font-semibold shrink-0">第{t.onboardWeeks}周</span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <MenteeBadges teacher={t} />
                    <StatusBadge label={t.stage} tone={stageToneOf(t.stage)} />
                  </div>
                  <div className="text-secondary mt-1.5 truncate text-[10px]">
                    {mentorQueue.length
                      ? `${mentorQueue[0].course} · ${mentorQueue[0].label}`
                      : t.growthSummary?.pending
                        ? `待验证 ${t.growthSummary.pending}`
                        : t.growthSummary?.due
                          ? `到期 ${t.growthSummary.due}`
                          : t.growthSummary && !t.growthSummary.received
                            ? "待交接"
                            : `第${t.onboardWeeks}周`}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden md:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {focusTeachers.map((t) => {
              const m = t.teachingMetrics[0];
              const selected = t.id === activeTeacher?.id;
              return (
                <div
                  key={t.id}
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      requestSwitch(t.id, () => setActiveId(t.id));
                    }
                  }}
                  onClick={() => requestSwitch(t.id, () => setActiveId(t.id))}
                  className={`card-surface card-interactive p-4 cursor-pointer transition-all ${
                    selected ? "border-(--brand-color) ring-2 ring-(--brand-color)" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="from-(--brand-color) to-(--growth-color) w-10 h-10 rounded-xl bg-gradient-to-br text-white font-bold flex items-center justify-center shrink-0">
                        {t.name.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">{t.name}</div>
                        <div className="text-muted text-[11px] truncate">
                          第{t.onboardWeeks}周
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {can("submit_probation") && needsProbationEval(t) && (
                        <Link
                          href={`/teachers/${t.id}?tab=probation`}
                          onClick={openProfile}
                          className="surface-warm-soft hover:border-(--warm-color) text-[11px] px-2 py-1 rounded-md border font-semibold whitespace-nowrap"
                        >
                          {t.probationReview?.status === "已退回重评" ? "退回待改" : "去填转正评估"}
                        </Link>
                      )}
                      <Link
                        href={`/teachers/${t.id}?tab=mentor`}
                        onClick={openProfile}
                        className="surface-subtle hover:bg-(--brand-color) hover:text-white text-[11px] px-2.5 py-1 rounded-md border font-semibold whitespace-nowrap transition-colors"
                      >
                        详情
                      </Link>
                    </div>
                  </div>

                  <div className="mt-2"><MenteeBadges teacher={t} /></div>
                  {m && <p className="mt-2 text-xs text-secondary">{m.period} 月报{m.period===today.slice(0,7) && " · 截至 "+today+"，当月待结算"}</p>}
                  <div className="grid grid-cols-3 gap-1.5 mt-3 text-center text-[11px]">
                    <div className="surface-subtle rounded-lg border p-2">
                      <div className="text-muted">学员量</div>
                      <div className="font-bold">
                        {m && m.s1Students!=null && m.s2Students!=null && m.l1Students!=null ? (m.s1Students+m.s2Students+m.l1Students)+"人":"—"}
                      </div>
                    </div>
                    <div className="surface-brand-soft rounded-lg border p-2">
                      <div>体验转化</div>
                      <div className="font-bold">
                        {m ? displayRate(m,measures[0]) : "暂无月报"}
                      </div>
                    </div>
                    <div className="surface-growth-soft rounded-lg border p-2">
                      <div>续班率</div>
                      <div className="font-bold">
                        {m ? displayRate(m,measures[1]) : "暂无月报"}
                      </div>
                    </div>
                  </div>

                  {t.growthSummary && <p className="text-brand mt-3 text-xs font-semibold">
                    {t.growthSummary.received ? "已交接" : "待交接"} · {t.growthSummary.open} 项进行中
                    {t.growthSummary.pending > 0 && ` · ${t.growthSummary.pending} 项待验证`}
                    {t.growthSummary.due > 0 && ` · ${t.growthSummary.due} 项到期`}
                  </p>}
                  {t.practiceQueue?.filter(item => item.owner === "导师").map(item =>
                    <p key={item.course} className="text-(--warm-text) mt-2 text-xs font-semibold">
                      {item.course} · {item.label} · {item.dueDate} 复查
                    </p>)}
                  {/* 徽章降噪：只保留阶段 + 至多 1 条最紧要的待办徽章（转正评估已由右上角入口承载） */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <StatusBadge label={t.stage} tone={stageToneOf(t.stage)} />
                    {mentorTodoCount(t) > 0 && (
                      <span className="surface-warm-soft text-[10px] px-2 py-0.5 rounded-full border font-semibold">
                        {mentorTodoCount(t)} 项待办
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </>}

          {activeTeacher && (
            <div className="space-y-4">
              {!focusTeachers.some((t) => t.id === activeTeacher.id) && (
                <p role="status" className="surface-subtle rounded-xl border border-(--border-subtle) p-3 text-xs text-secondary">
                  当前选中的 {activeTeacher.name} 不在筛选结果中，这里仍保留这位新师的详情。可重置筛选查看全部新师，或从上方列表选择其他新师。
                </p>
              )}
              <h2 className="flex flex-wrap items-center gap-2 font-bold">
                {activeTeacher.name}
                <MenteeBadges teacher={activeTeacher} />
              </h2>
              {can("submit_probation") && activeTeacher.stage === "项目试用期" && (
                activeWindow.state !== "open" ? (
                  <p className="surface-warm-soft rounded-xl border p-3 text-xs leading-relaxed">{activeWindow.message}</p>
                ) : needsProbationEval(activeTeacher) && (
                  <Link href={`/teachers/${activeTeacher.id}?tab=probation`} onClick={openProfile}
                    className="btn-secondary inline-flex rounded-xl px-3 py-2 text-xs font-semibold md:hidden">
                    {activeTeacher.probationReview?.status === "已退回重评" ? "退回待改" : "去填转正评估"}
                  </Link>
                )
              )}
              {/* 2 Tab 切换：切换徒弟时保留当前 Tab */}
              <SegmentedTabs
                ariaLabel="带教工作模式切换"
                value={mentorTab}
                onChange={setMentorTab}
                options={[
                  { value: "quick", label: "1 分钟快录与今日待办", icon: <Zap className="size-4" aria-hidden="true" /> },
                  { value: "plan", label: "培养计划与成长轨迹", icon: <Target className="size-4" aria-hidden="true" /> },
                ]}
              />

              {/* 当前徒弟待办提示条 */}
              {mentorTab === "quick" &&
                (Boolean(activeTeacher.growthSummary && !activeTeacher.growthSummary.received) ||
                  (activeTeacher.growthSummary?.pending ?? 0) > 0 ||
                  activeTeacher.practiceQueue?.some((item) => item.owner === "导师")) && (
                  <BentoCard tone="warm" className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 font-semibold">
                      <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                      <span>{activeTeacher.name} 的待办：</span>
                      {activeTeacher.growthSummary && !activeTeacher.growthSummary.received && (
                        <span>待确认带教交接</span>
                      )}
                      {(activeTeacher.growthSummary?.pending ?? 0) > 0 && (
                        <span>{activeTeacher.growthSummary!.pending} 项目标待验证</span>
                      )}
                      {activeTeacher.practiceQueue
                        ?.filter((item) => item.owner === "导师")
                        .map((item) => (
                          <span key={item.course}>
                            {item.course} · {item.label} · {item.dueDate} 复查
                          </span>
                        ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setMentorTab("plan")}
                      className="btn-primary-glow rounded-lg px-3 py-1.5 font-bold cursor-pointer whitespace-nowrap"
                    >
                      切换到培养计划处理 →
                    </button>
                  </BentoCard>
                )}

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              {mentorTab === "plan" && (
                <GrowthPlan key={activeTeacher.id} teacherId={activeTeacher.id} stage={activeTeacher.stage}
                  name={activeTeacher.name} className="lg:col-span-5" onChanged={load}
                  refreshKey={activeTeacher.mentorshipLogs.length + ":" + editVersion}/>
              )}
              {mentorTab === "quick" && activeTeacher.formalRecordReason && (
                <div className="lg:col-span-2 surface-warm-soft rounded-xl border p-4 text-sm">
                  {activeTeacher.formalRecordReason}
                </div>
              )}
              {mentorTab === "quick" && !activeTeacher.formalRecordReason && (
              <form onSubmit={handleSubmit} className="lg:col-span-2 card-surface p-5 space-y-4">
                <h2 className="font-extrabold flex items-center gap-2">
                  <PlusCircle className="size-4 text-(--brand-color)" />
                  新增带教记录：{activeTeacher.name}
                </h2>

                {toast && (
                  <div className="surface-growth-soft rounded-xl border p-3 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0" /> {toast}
                  </div>
                )}
                {err && (
                  <div role="alert" className="surface-danger-soft rounded-xl border p-3 text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="size-4 shrink-0" /> {err}
                  </div>
                )}

                <fieldset disabled={savingQuick} className="min-w-0 space-y-3.5">
                <div className="surface-brand-soft space-y-3.5 rounded-xl border p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">写给新师的反馈与鼓励</h3>
                    <StatusBadge
                      tone="brand"
                      icon={<Eye className="size-3" aria-hidden="true" />}
                      label="新师将在成长页直接看到"
                    />
                  </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <SelectField
                    label="类型"
                    value={logForm.logType}
                    onChange={(e) => setLogForm({ ...logForm, logType: e.target.value })}
                  >
                    <option value="磨课记录">磨课记录</option>
                    <option value="带教观察">带教观察</option>
                    <option value="线下督课">线下督课</option>
                    <option value="线上督课">线上督课</option>
                  </SelectField>
                  <SelectField
                    label="课级"
                    value={logForm.courseLevel}
                    onChange={(e) => setLogForm({ ...logForm, courseLevel: e.target.value })}
                  >
                    {courses.map((lv) => (
                      <option key={lv} value={lv}>{lv}</option>
                    ))}
                  </SelectField>
                </div>

                {can("record_mentorship") && <MentorDraft
                  key={activeTeacher.id + ":" + activeTeacher.mentorshipLogs.length}
                  teacherId={activeTeacher.id} course={logForm.courseLevel}
                  apply={draft => setLogForm(prev => ({ ...prev,
                    strengths: prev.strengths.trim() ? prev.strengths : draft.strengths,
                    improvements: prev.improvements.trim() ? prev.improvements : draft.improvements,
                    observation: prev.observation ?? draft.observation,
                  }))}/>}
                <p className="text-secondary text-xs">能力观察、亮点和待改进项至少填写一项，未观察到的内容可以留空。</p>
                {logForm.logType==="磨课记录" && <p className="text-(--warm-text) text-xs leading-5">磨课按演练记录。观察实际家长反馈、协同交接等任务时，请将类型改为“带教观察”。</p>}
                <ObservationFields role={activeTeacher.classRole} course={logForm.courseLevel} value={logForm.observation} change={observation => setLogForm({ ...logForm, observation })}/>
                <div>
                  <SelectField
                    label="上次重点问题跟进改善情况"
                    value={logForm.prevIssueImproved}
                    onChange={(e) => setLogForm({ ...logForm, prevIssueImproved: e.target.value })}
                    className="text-xs"
                  >
                    <option value="">首次记录 / 不适用</option>
                    <option value="明显改善">明显改善</option>
                    <option value="部分改善">部分改善</option>
                    <option value="仍需跟进">仍需跟进</option>
                  </SelectField>
                </div>

                <div>
                  <label className="text-secondary block text-xs font-semibold mb-1">优势亮点（可点击下方短语快填）</label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {MENTOR_QUICK_STRENGTHS.map((p) => {
                      const active = logForm.strengths.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={active}
                          onClick={() => appendPhrase("strengths", p)}
                          className={quickChip("strengths", active)}
                        >
                          {active ? <Check className="size-3" aria-hidden="true" /> : <Plus className="size-3" aria-hidden="true" />}
                          {p}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    rows={2}
                    required={!logForm.observation && !logForm.improvements.trim()}
                    value={logForm.strengths}
                    onChange={(e) => setLogForm({ ...logForm, strengths: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="text-secondary block text-xs font-semibold mb-1">待改进项（可点击下方短语快填）</label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {MENTOR_QUICK_IMPROVEMENTS.map((p) => {
                      const active = logForm.improvements.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={active}
                          onClick={() => appendPhrase("improvements", p)}
                          className={quickChip("improvements", active)}
                        >
                          {active ? <Check className="size-3" aria-hidden="true" /> : <Plus className="size-3" aria-hidden="true" />}
                          {p}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    rows={2}
                    required={!logForm.observation && !logForm.strengths.trim()}
                    value={logForm.improvements}
                    onChange={(e) => setLogForm({ ...logForm, improvements: e.target.value })}
                    className="input-refined w-full px-3 py-2 text-xs"
                  />
                </div>

                  <TactileCheckbox
                    checked={logForm.scenarioSimulated}
                    onChange={(checked) => setLogForm({ ...logForm, scenarioSimulated: checked })}
                    label="已演练课堂突发情景模拟"
                  />
                </div>

                <div className="surface-subtle space-y-2 rounded-xl border border-(--border-subtle) p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">内部带教评分（选填）</h3>
                    <StatusBadge
                      tone="neutral"
                      icon={<Lock className="size-3" aria-hidden="true" />}
                      label="单次分对新师隐藏"
                    />
                  </div>
                  <p className="leading-5 text-secondary">
                    单次评分仅用于内部能力雷达统计，新师不会看到本次具体分数。
                  </p>
                  <ScoreStepper
                    allowEmpty
                    min={0}
                    max={100}
                    label="评分"
                    hint="（选填）"
                    placeholder="未评分"
                    value={logForm.score === "" ? "" : Number(logForm.score)}
                    onChange={(v) => setLogForm({ ...logForm, score: v === "" ? "" : String(v) })}
                    quickValues={[
                      { label: "80", value: 80 },
                      { label: "90", value: 90 },
                      { label: "95", value: 95 },
                    ]}
                  />
                </div>

                <div className="surface-warm-soft space-y-2.5 rounded-xl border p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">需要团队一起帮忙？</h3>
                    <StatusBadge
                      tone="warm"
                      icon={<Lock className="size-3" aria-hidden="true" />}
                      label="对新师隐藏 · 内部管理协同可见"
                    />
                  </div>
                  <p className="leading-5 text-secondary">
                    遇到排班压力、教研难点或情绪波动时选一项，将同步给项目主管、导师主管、教管及总监团队协同跟进（若已开启群机器人提醒也会同步推送），新师本人不可见。
                  </p>
                  <div>
                    <SelectField
                      label="需要哪类协同支持？（选填，默认无需协助）"
                      value={logForm.assistType}
                      onChange={(e) => setLogForm({ ...logForm, assistType: e.target.value })}
                      className="text-xs"
                    >
                      <option value="">无需协助（正常带教推进）</option>
                      {MENTOR_ASSIST_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </SelectField>
                    <p className="text-muted text-[11px] leading-4 mt-1">
                      选择后会自动进入管理协同待办提醒，无需另填表单。
                    </p>
                    <div className="mt-1">
                      <InfoTip
                        content="若连续 2 次“仍需跟进”或评分 < 75 / 骤降 ≥ 10 分，系统会自动提醒主管协同支持，无需导师手动点红。"
                        label="带教协同说明"
                      />
                    </div>
                  </div>
                </div>

                <div className="sticky bottom-3 z-20 md:static pt-1">
                  <button
                    type="submit"
                    className="btn-primary-glow w-full py-3 md:py-2.5 rounded-xl text-sm font-semibold cursor-pointer shadow-lg md:shadow-none"
                  >
                    {savingQuick ? "正在保存…" : "保存记录"}
                  </button>
                </div>
                </fieldset>
              </form>
              )}

              <div className="lg:col-span-3 space-y-4">
                <BentoCard as="section" ariaLabel="带教与打卡记录" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">
                      {activeTeacher.name} · {mentorTab === "quick"
                        ? showAllLogs ? "近期打卡与全部记录" : "近期打卡与最近 5 条记录"
                        : "全部历史带教与自打卡记录"}
                    </h3>
                    {mentorTab === "quick" && activeTeacher.mentorshipLogs.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setMentorTab("plan")}
                        className="text-(--brand-text) hover:underline text-xs font-semibold cursor-pointer"
                      >
                        查看全部历史 →
                      </button>
                    )}
                  </div>
                  {mentorTab === "quick" && activeTeacher.mentorshipLogs.length === 0 && (
                    <EmptyState
                      illustration="caught-up"
                      compact
                      title="暂无带教与打卡记录"
                      description="保存第一条后这里会实时更新。"
                    />
                  )}
                  <div className="divide-y divide-(--border-subtle)">
                  {(mentorTab === "quick" && !showAllLogs
                    ? activeTeacher.mentorshipLogs.slice(0, 5)
                    : activeTeacher.mentorshipLogs
                  ).map((l) => (
                    <div
                      key={l.id}
                      className={`text-xs space-y-1.5 ${
                        l.isAlert ? "surface-warm-soft my-1.5 rounded-xl p-3.5" : "py-3"
                      }`}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="bg-(--page-text) text-(--page-bg) px-2 py-0.5 rounded font-bold">
                            {l.logType}
                          </span>
                          <span>{l.courseLevel}</span>
                          {l.prevIssueImproved && (
                            <span className="border-(--border-subtle) bg-(--surface-card) text-secondary px-2 py-0.5 rounded-full border text-[11px]">
                              上次问题：{l.prevIssueImproved}
                            </span>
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
                        </div>
                        <span className="text-muted">
                          {l.authorName} · {l.logDate}
                          {l.score != null && (
                            <strong className="text-brand ml-2">{l.score}分</strong>
                          )}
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
                      {l.observation && <p className="text-(--growth-text) break-words">
                        {l.observation.dimension} · {l.observation.setting} · {l.observation.level}　{l.observation.evidence}
                      </p>}
                      {!(l.logType === "新师自打卡" && l.mentorReply) && (
                        <>
                          {l.strengths && <p>{l.strengths}</p>}
                          {l.improvements && <p>{l.improvements}</p>}
                        </>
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
                              我的暖心回应{l.mentorReplyAt ? `（${l.mentorReplyAt}）` : ""}：
                            </strong>
                            <p className="mt-0.5 whitespace-pre-wrap leading-relaxed text-(--page-text)">{l.mentorReply}</p>
                          </div>
                        </div>
                      )}
                      {l.logType === "新师自打卡" && !!l.improvements?.trim() && !activeTeacher.formalRecordReason && (
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            value={replyDraftMap[l.id] || ""}
                            onChange={(e) =>
                              setReplyDraftMap({ ...replyDraftMap, [l.id]: e.target.value })
                            }
                            placeholder={l.mentorReply ? "补充/更新回复该打卡..." : "回复新师本条打卡与疑问..."}
                            className="input-refined flex-1 px-2.5 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleReplyCheckin(l.id)}
                            className="btn-primary-glow rounded-lg px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquareReply className="size-3" /> 回复
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  </div>
                  {mentorTab === "quick" && activeTeacher.mentorshipLogs.length > 5 && (
                    <div className="flex justify-center border-t border-(--border-subtle) pt-3">
                      <button
                        type="button"
                        onClick={() => setShowAllLogs((current) => !current)}
                        className="btn-secondary rounded-full px-3 py-1.5 text-xs font-semibold"
                      >
                        {showAllLogs ? "收起历史记录" : `展开全部记录（共 ${activeTeacher.mentorshipLogs.length} 条）`}
                      </button>
                    </div>
                  )}
                </BentoCard>
              </div>
            </div>
            </div>
          )}
        </>
      )}
      {/* 修订带教记录 Modal */}
      <ModalPortal open={Boolean(editLogTarget)} onClose={() => setEditLogTarget(null)}>
        {editLogTarget && (
          <form onSubmit={handleEditLogSubmit} className="space-y-4">
            <h2 className="text-lg font-extrabold">
              修订带教记录：{editLogTarget.teacherName}
            </h2>
            <div className="text-secondary text-xs">
              {editLogTarget.log.logType} · 原提交人：{editLogTarget.log.authorName} · {editLogTarget.log.logDate}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <SelectField
                label="课级"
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
              <div className="col-span-2">
                <ScoreStepper
                  allowEmpty
                  min={0}
                  max={100}
                  label={<span className="text-xs">评分</span>}
                  placeholder="未评分"
                  value={editLogForm.score === "" ? "" : Number(editLogForm.score)}
                  onChange={(v) => setEditLogForm({ ...editLogForm, score: v === "" ? "" : String(v) })}
                  quickValues={[
                    { label: "80", value: 80 },
                    { label: "90", value: 90 },
                    { label: "95", value: 95 },
                  ]}
                />
              </div>
            </div>
            {editLogTarget?.log.logType !== "新师自打卡" && <ObservationFields role={activeTeacher?.classRole??""} course={editLogForm.courseLevel} value={editLogForm.observation}
              change={observation => setEditLogForm({ ...editLogForm, observation })}/>}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <SelectField
                label="上次重点问题跟进"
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
              <SelectField
                label="需要跨角色协助？"
                value={editLogForm.assistType}
                onChange={(e) => setEditLogForm({ ...editLogForm, assistType: e.target.value })}
              >
                <option value="">无需协助（正常带教推进）</option>
                {MENTOR_ASSIST_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </SelectField>
            </div>
            <div>
              <label className="text-secondary block text-xs font-semibold mb-1">优势亮点</label>
              <textarea
                rows={2}
                required={!editLogForm.observation && !editLogForm.improvements.trim()}
                value={editLogForm.strengths}
                onChange={(e) => setEditLogForm({ ...editLogForm, strengths: e.target.value })}
                className="input-refined w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-secondary block text-xs font-semibold mb-1">待改进项</label>
              <textarea
                rows={2}
                required={!editLogForm.observation && !editLogForm.strengths.trim()}
                value={editLogForm.improvements}
                onChange={(e) => setEditLogForm({ ...editLogForm, improvements: e.target.value })}
                className="input-refined w-full px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditLogTarget(null)}
                className="btn-secondary rounded-xl px-4 py-2 text-sm cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                保存修订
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
                onClick={() => { setPendingSwitch(null); setMentorTab("quick"); }}>
                继续填写
              </button>
              <button type="button" className="surface-danger-soft rounded-xl border px-4 py-2 text-sm"
                onClick={() => {
                  if (quickSending.current) return;
                  setDraft(null);
                  setPendingSwitch(null);
                  pendingSwitch.proceed();
                }}>
                放弃草稿并切换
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
            <h2 className="text-lg font-extrabold">确认删除该带教记录？</h2>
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
