"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ClipboardList,
  Edit3,
  FileText,
  Flag,
  Link2,
  Lock,
  Printer,
  ShieldCheck,
} from "lucide-react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { CohortBadge } from "@/components/ui/ScopeBadges";
import { InfoTip, StatusBadge } from "@/components/ui/Primitives";
import {
  buildCandidateEvalBrief,
  sanitizeBriefText,
  type AiInterviewEval,
  type CandidateEvalBriefInput,
  type JobFitStatus,
  type PreOfferCheckItem,
  type TeacherEvalExtras,
  type VideoReviewSegment,
} from "@/lib/candidate-eval-brief";
import { buildGpiDisplayModel, type GpiDisplayInput } from "@/lib/gpi-display";
import { CHURN_STAGES } from "@/lib/domain";
import { displayStageLabel } from "@/lib/ui-copy";

const ENDED_STAGES: readonly string[] = [
  ...CHURN_STAGES,
  "职前淘汰",
  "已放弃入职",
];
const ONBOARDED_OR_LATER_STAGES: readonly string[] = [
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  ...ENDED_STAGES,
];

export type ReportTeacherShape = Omit<CandidateEvalBriefInput, "finalExams" | "mentorshipLogs"> & {
  candidateCode?: string | null;
  gender?: string | null;
  age?: number | null;
  phone?: string | null;
  email?: string | null;
  hometown?: string | null;
  residenceArea?: string | null;
  targetCampus?: string | null;
  drawGroup?: string | null;
  channel?: string | null;
  expectedSalary?: string | null;
  contractType?: string | null;
  trainingRound?: number | null;
  isExcellent?: boolean | null;
  cohort?: {
    id?: string | null;
    name?: string | null;
    mode?: string | null;
    status?: string | null;
  } | null;
  terminalDossier?: {
    status?: string;
    points?: number | null;
    subjectTestScore?: number | null;
  } | null;
  assessment?:
    | (GpiDisplayInput & {
        firstInterviewer?: string | null;
        firstInterviewDate?: string | null;
        firstInterviewNotes?: string | null;
        interviewPdfName?: string | null;
        interviewPdfKey?: string | null;
        secondInterviewer?: string | null;
        secondContent?: string | null;
        secondForm?: string | null;
        secondState?: string | null;
        gpiPdfName?: string | null;
        gpiPdfKey?: string | null;
      })
    | null;
  teachingMetrics?: Array<{
    period?: string | null;
    attendanceRate?: number | null;
    trialConversionRate?: number | null;
    renewalRate?: number | null;
  }> | null;
  finalExams?: Array<{
    round?: number;
    judgeName?: string;
    examRole?: string | null;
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
    score?: number | null;
    strengths?: string;
    improvements?: string;
    logDate?: string;
  }> | null;
};

export type TeacherDossierReportProps = {
  teacher: ReportTeacherShape;
  extras?: TeacherEvalExtras | null;
  showSensitive: boolean;
  canManageTeachers: boolean;
  canEditExtras: boolean;
  embedded?: boolean;
  primaryTrainerLine?: React.ReactNode;
  trainerErrorNode?: React.ReactNode;
  onOpenAssessModal?: () => void;
  onOpenExtrasDrawer?: () => void;
  onTogglePreOfferCheck?: (itemId: string) => Promise<void> | void;
};

const FIT_TONE: Record<JobFitStatus, "success" | "warm" | "neutral" | "danger"> = {
  匹配: "success",
  部分匹配: "warm",
  待验证: "neutral",
  需重点确认: "danger",
};

const SEGMENT_ORDER: VideoReviewSegment["kind"][] = [
  "朗诵环节",
  "展课环节",
  "答辩环节",
];

const AI_SCORE_LABELS: Array<{ key: keyof AiInterviewEval; label: string }> = [
  { key: "englishScore", label: "英语" },
  { key: "mandarinScore", label: "普通话" },
  { key: "communicationScore", label: "沟通" },
  { key: "behaviorScore", label: "行为表现" },
  { key: "logicScore", label: "逻辑" },
  { key: "resilienceScore", label: "抗压" },
];

const REPORT_PRINT_STYLES = `
@media print {
  body > *:not(.teacher-dossier-print-portal) { display: none !important; }
  .teacher-dossier-print-portal {
    display: block !important;
    position: static !important;
    width: 100% !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    padding: 0 !important;
    color: var(--page-text) !important;
  }
  .teacher-dossier-no-print { display: none !important; }
  .teacher-dossier-print-portal .report-sheet {
    box-shadow: none !important;
    border-radius: 0 !important;
  }
  .teacher-dossier-print-portal .report-section {
    break-inside: avoid;
  }
}
`;

function fmtNum(val: number): string {
  return Number.isInteger(val) ? String(val) : String(Math.round(val * 10) / 10);
}

function safeHttpUrl(raw?: string | null): string | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    return null;
  }
  return null;
}

function rubricTone(val?: string | null): "success" | "brand" | "danger" | "neutral" {
  if (val === "优秀") return "success";
  if (val === "合格") return "brand";
  if (val === "不合格") return "danger";
  return "neutral";
}

function barFillClass(tone: "growth" | "brand" | "warm" | "danger"): string {
  if (tone === "growth") return "report-bar-growth";
  if (tone === "warm") return "report-bar-warm";
  if (tone === "danger") return "report-bar-danger";
  return "report-bar-brand";
}

function SectionHeading({ index, title, right }: { index: string; title: string; right?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-(--page-text)">
        <span className="report-idx" aria-hidden="true">
          {index}
        </span>
        <span>{title}</span>
      </h2>
      {right}
    </div>
  );
}

export function TeacherDossierReport({
  teacher,
  extras,
  showSensitive,
  canManageTeachers,
  canEditExtras,
  embedded = false,
  primaryTrainerLine,
  trainerErrorNode,
  onOpenAssessModal,
  onOpenExtrasDrawer,
  onTogglePreOfferCheck,
}: TeacherDossierReportProps) {
  const effectiveExtras = extras === undefined ? teacher.evalExtras ?? null : extras;
  const brief = useMemo(
    () => buildCandidateEvalBrief({ ...teacher, evalExtras: effectiveExtras }, { showSensitiveGpi: showSensitive }),
    [teacher, effectiveExtras, showSensitive]
  );
  const gpiModel = useMemo(
    () =>
      showSensitive
        ? buildGpiDisplayModel(teacher.assessment ?? null, teacher.commStyleSummary ?? null)
        : buildGpiDisplayModel(null, null),
    [showSensitive, teacher.assessment, teacher.commStyleSummary]
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState("");
  const [portalMounted, setPortalMounted] = useState(false);
  const [checks, setChecks] = useState<PreOfferCheckItem[]>([]);
  const [pendingCheckIds, setPendingCheckIds] = useState<string[]>([]);
  const [checkError, setCheckError] = useState("");

  useEffect(() => {
    setPortalMounted(true);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const generatedChecks = brief.actionClosure.preOfferChecks;
  const checksSignature = generatedChecks
    .map((item) => `${item.id}:${item.done ? "1" : "0"}:${item.title}`)
    .join("|");
  useEffect(() => {
    setChecks(generatedChecks);
    setPendingCheckIds([]);
    setCheckError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checksSignature]);

  const ai = effectiveExtras?.aiInterview ?? null;
  const video = effectiveExtras?.videoReview ?? null;
  const aiPresent = brief.materialCompleteness.find((item) => item.key === "ai_interview")?.present ?? false;
  const videoPresent = brief.materialCompleteness.find((item) => item.key === "video_review")?.present ?? false;

  const finalExams = useMemo(
    () =>
      [...(teacher.finalExams ?? [])].sort(
        (a, b) => (Number(b.round) || 0) - (Number(a.round) || 0)
      ),
    [teacher.finalExams]
  );

  const isEndedStage = ENDED_STAGES.includes(teacher.stage);
  const showPreOfferChecks = !ONBOARDED_OR_LATER_STAGES.includes(teacher.stage);
  const showCoachingAndRegularization = !(teacher.stage === "独立阶段" || isEndedStage);

  const currentTerminal = teacher.terminalDossier?.status === "current" ? teacher.terminalDossier : null;
  const subjectScore =
    currentTerminal &&
    typeof currentTerminal.subjectTestScore === "number" &&
    Number.isFinite(currentTerminal.subjectTestScore)
      ? currentTerminal.subjectTestScore
      : typeof teacher.preService?.subjectTestScore === "number" &&
          Number.isFinite(teacher.preService.subjectTestScore)
        ? teacher.preService.subjectTestScore
        : null;
  const totalPoints =
    currentTerminal &&
    typeof currentTerminal.points === "number" &&
    Number.isFinite(currentTerminal.points)
      ? currentTerminal.points
      : typeof teacher.preService?.totalPoints === "number" &&
          Number.isFinite(teacher.preService.totalPoints)
        ? teacher.preService.totalPoints
        : null;
  const latestMetric = (teacher.teachingMetrics ?? []).find(
    (m) =>
      typeof m.attendanceRate === "number" ||
      typeof m.trialConversionRate === "number" ||
      typeof m.renewalRate === "number"
  );
  const mentorLogs = (teacher.mentorshipLogs ?? []).filter((l) => l.logType !== "新师自打卡");
  const mentorScores = mentorLogs
    .map((l) => l.score)
    .filter((s): s is number => typeof s === "number" && Number.isFinite(s));
  const mentorAvg = mentorScores.length
    ? Math.round(mentorScores.reduce((sum, s) => sum + s, 0) / mentorScores.length)
    : null;

  // 顶部真实客观指标卡（绝不捏造综合总分，也绝不显示「待补充」空块）
  const heroMetrics = useMemo(() => {
    const list: Array<{ label: string; value: string; sub?: string }> = [];
    const gradeAnchor = brief.keyAnchors[0];
    if (gradeAnchor) {
      const hasDividedHint = Boolean(gradeAnchor.hint?.includes("分歧"));
      if (gradeAnchor.value !== "待补充" || (finalExams.length > 0 && hasDividedHint)) {
        const subText = hasDividedHint
          ? `意见有分歧${finalExams.length > 1 ? ` · ${finalExams.length} 位评委` : ""}`
          : (gradeAnchor.hint?.replace(/^结果：/, "") || "");
        list.push({
          label: "终试等级",
          value: gradeAnchor.value !== "待补充" ? gradeAnchor.value : "意见有分歧",
          sub: subText || undefined,
        });
      }
    }
    if (showSensitive && typeof teacher.assessment?.gpiBaseScore === "number") {
      list.push({
        label: "教师基础分",
        value: fmtNum(teacher.assessment.gpiBaseScore),
        sub: gpiModel.recommendation || "性格测评参考",
      });
    }
    if (subjectScore !== null) {
      list.push({
        label: "学科功底",
        value: `${fmtNum(subjectScore)} 分`,
        sub: subjectScore < 70 ? "低于 70 关注线" : "已达标",
      });
    }
    if (totalPoints !== null) {
      list.push({
        label: "职前积分",
        value: `${fmtNum(totalPoints)} 分`,
        sub: currentTerminal?.points != null ? "本期核算" : "职前累计",
      });
    }
    if (latestMetric && typeof latestMetric.attendanceRate === "number") {
      list.push({
        label: "近期出勤率",
        value: `${Math.round(latestMetric.attendanceRate)}%`,
        sub: latestMetric.period || "最近月度",
      });
    }
    return list;
  }, [brief.keyAnchors, finalExams.length, showSensitive, teacher.assessment, gpiModel.recommendation, subjectScore, totalPoints, currentTerminal?.points, latestMetric]);

  // 顶部 3 条实话结论：优势底子 / 重点关注 / 下一步推进
  const heroStrengthLine = useMemo(() => {
    const parts: string[] = [];
    for (const s of brief.strengths) {
      if (s.startsWith("当前可确认的突出优势待补充")) continue;
      parts.push(s);
      if (parts.length >= 2) break;
    }
    if (showSensitive && gpiModel.topStrengthTraits.length > 0) {
      parts.push(
        `性格优势突出：${gpiModel.topStrengthTraits
          .map((t) => `${t.label} ${fmtNum(t.score)}`)
          .join("、")}`
      );
    }
    return parts.join("；");
  }, [brief.strengths, showSensitive, gpiModel.topStrengthTraits]);

  const heroWatchLine = useMemo(() => {
    const filtered = brief.watchItems.filter(
      (w) =>
        !/尚未补录 AI 面试机评|尚未补录终试视频|缺少培训师过程评价记录|尚未录入终试评委打分表/.test(
          w
        )
    );
    const parts = filtered.slice(0, 3);
    if (showSensitive && gpiModel.lowWatchTraits.length > 0) {
      parts.push(
        `胜任力偏低项：${gpiModel.lowWatchTraits
          .map((t) => `${t.label} ${fmtNum(t.score)}`)
          .join("、")}`
      );
    }
    if (showSensitive && gpiModel.elevatedRisks.length > 0) {
      parts.push(
        `适应关注项：${gpiModel.elevatedRisks
          .map((r) => `${r.label} ${fmtNum(r.score)}`)
          .join("、")}`
      );
    }
    return parts.join("；");
  }, [brief.watchItems, showSensitive, gpiModel.lowWatchTraits, gpiModel.elevatedRisks]);

  // 仅保留真正需要关注的待核实项，剔除空补录提示
  const actionableChecks = useMemo(
    () =>
      checks.filter(
        (item) => !/补录 AI 面试|补录终试视频/.test(item.title)
      ),
    [checks]
  );

  const heroNextLine = useMemo(() => {
    if (showPreOfferChecks) {
      const openChecks = actionableChecks.filter((c) => !c.done);
      if (openChecks.length > 0) {
        return `先完成${openChecks
          .slice(0, 2)
          .map((c) => `「${c.title}」`)
          .join("、")}，再结合下方评语确认培养节奏。`;
      }
    }
    if (showCoachingAndRegularization) {
      if (teacher.preService?.first4WeeksFocus?.trim()) {
        return `重点推进：${teacher.preService.first4WeeksFocus.trim()}`;
      }
      if (brief.actionClosure.first4WeeksCoaching.length > 0) {
        return brief.actionClosure.first4WeeksCoaching[0];
      }
    }
    return "";
  }, [showPreOfferChecks, showCoachingAndRegularization, actionableChecks, teacher.preService?.first4WeeksFocus, brief.actionClosure.first4WeeksCoaching]);

  // 过滤掉纯粹提示缺材料的跨源提醒，保留真正有信息价值的反差提醒
  const meaningfulCrossInsights = useMemo(
    () =>
      brief.crossSourceInsights.filter(
        (item) => !/培训期评价缺失/.test(item.title)
      ),
    [brief.crossSourceInsights]
  );

  const hasTrainerEval = Boolean(
    teacher.preService?.trainerStageEval?.trim() ||
      teacher.preService?.trainerAttitudeEval?.trim() ||
      teacher.preService?.trainerSocialEval?.trim()
  );
  const hasTeachingSection = Boolean(
    finalExams.length > 0 || hasTrainerEval || latestMetric || mentorLogs.length > 0
  );

  const aiScores = ai
    ? AI_SCORE_LABELS.flatMap((item) => {
        const value = ai[item.key];
        return typeof value === "number" && Number.isFinite(value)
          ? [{ label: item.label, value }]
          : [];
      })
    : [];
  const videoSegmentsByKind = new Map<string, VideoReviewSegment>();
  for (const seg of video?.segments ?? []) {
    if (seg && !videoSegmentsByKind.has(seg.kind)) {
      videoSegmentsByKind.set(seg.kind, seg);
    }
  }

  async function handlePrint() {
    if (printing) return;
    setPrinting(true);
    setPrintError("");
    try {
      const response = await fetch(
        `/api/teachers/${encodeURIComponent(teacher.id)}/eval-extras`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "print_brief" }),
        }
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        setPrintError(
          typeof payload?.error === "string" && payload.error.trim()
            ? payload.error.trim()
            : "打印记录未确认，已暂停打印，请检查权限后重试。"
        );
        return;
      }
      window.print();
    } catch {
      setPrintError("网络异常，已暂停打印，请稍后重试。");
    } finally {
      setPrinting(false);
    }
  }

  async function handleToggleCheck(item: PreOfferCheckItem) {
    if (!onTogglePreOfferCheck || pendingCheckIds.length > 0) return;
    const nextDone = !item.done;
    setCheckError("");
    setChecks((prev) =>
      prev.map((entry) => (entry.id === item.id ? { ...entry, done: nextDone } : entry))
    );
    setPendingCheckIds((prev) => [...prev, item.id]);
    try {
      await onTogglePreOfferCheck(item.id);
    } catch {
      setChecks((prev) =>
        prev.map((entry) => (entry.id === item.id ? { ...entry, done: item.done } : entry))
      );
      setCheckError("未能保存核实状态，请稍后重试。");
    } finally {
      setPendingCheckIds((prev) => prev.filter((id) => id !== item.id));
    }
  }

  const gradText =
    typeof teacher.graduationYear === "number" && teacher.graduationYear > 1900
      ? `${teacher.graduationYear} 届`
      : teacher.isUngraduated
        ? "在读未毕业"
        : "";
  const eduFullText = [
    teacher.university
      ? teacher.schoolTag
        ? `${teacher.university}（${teacher.schoolTag}）`
        : teacher.university
      : "",
    teacher.education,
    teacher.major,
    gradText,
  ]
    .filter(Boolean)
    .join(" · ");

  const hasActionMenu =
    (canManageTeachers && Boolean(onOpenAssessModal)) ||
    (canEditExtras && Boolean(onOpenExtrasDrawer));

  const renderReportBody = (isPrintMode: boolean) => {
    let sectionNum = 0;
    const nextSec = () => {
      sectionNum += 1;
      return ["一", "二", "三", "四", "五", "六", "七"][sectionNum - 1] ?? String(sectionNum);
    };

    const showAttachmentRow = Boolean(
      !isPrintMode &&
        showSensitive &&
        teacher.assessment &&
        (teacher.assessment.firstInterviewer ||
          teacher.assessment.secondInterviewer ||
          teacher.assessment.firstInterviewNotes ||
          teacher.assessment.gpiPdfName ||
          teacher.assessment.interviewPdfName)
    );

    const visibleChecks = showPreOfferChecks ? actionableChecks : [];
    const visibleFirst4Weeks = showCoachingAndRegularization ? brief.actionClosure.first4WeeksCoaching : [];
    const visibleRegularization = showCoachingAndRegularization ? brief.actionClosure.regularizationCriteria : [];
    const hasClosureSection = Boolean(
      visibleChecks.length > 0 ||
        visibleFirst4Weeks.length > 0 ||
        visibleRegularization.length > 0
    );
    const showHeroNextLine = Boolean(heroNextLine && (isPrintMode || !embedded));

    return (
      <article className="report-sheet min-w-0">
        {/* 顶部深色结论横幅 */}
        <header className="hero-aurora px-4 py-4 text-white sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                  {embedded && !isPrintMode
                    ? "综合评估摘要"
                    : `${teacher.name} · 综合评估档案`}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-(--surface-subtle)/12 px-2.5 py-0.5 text-[11px] font-semibold text-white/95">
                  <Lock className="size-3" aria-hidden="true" />
                  内部视角 · 新师不可见
                </span>
                {brief.reportMode === "process" && (
                  <span className="surface-warm-soft inline-flex rounded-full border border-(--warm-border) px-2.5 py-0.5 text-[11px] font-semibold text-(--warm-text) opacity-95 print:opacity-100">
                    过程版 · 待终试
                  </span>
                )}
              </div>
              {(!embedded || isPrintMode) && (
                <p className="text-xs text-white/85 sm:text-sm">
                  {[
                    teacher.project,
                    teacher.classRole,
                    teacher.cohort?.name,
                    displayStageLabel(teacher.stage, "staff"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>

            {!isPrintMode && (
              <div className="teacher-dossier-no-print flex flex-wrap items-center gap-2">
                <StatusBadge label={brief.verdictStatus} tone={brief.verdictTone} />
                {hasActionMenu && (
                  <div ref={menuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setMenuOpen((prev) => !prev)}
                      aria-expanded={menuOpen}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-white/30 bg-(--surface-subtle)/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-(--surface-subtle)/25"
                    >
                      <Edit3 className="size-3.5" aria-hidden="true" />
                      补录资料
                      <ChevronDown className="size-3.5" aria-hidden="true" />
                    </button>
                    {menuOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 z-30 mt-1.5 w-52 overflow-hidden rounded-xl border border-(--border-subtle) bg-(--surface-card) py-1 text-xs text-(--page-text) shadow-lg"
                      >
                        {canManageTeachers && onOpenAssessModal && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpen(false);
                              onOpenAssessModal();
                            }}
                            className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left font-semibold hover:bg-(--surface-subtle)"
                          >
                            <FileText className="size-3.5 text-brand" aria-hidden="true" />
                            补录 / 更新 GPI 与原件
                          </button>
                        )}
                        {canEditExtras && onOpenExtrasDrawer && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpen(false);
                              onOpenExtrasDrawer();
                            }}
                            className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left font-semibold hover:bg-(--surface-subtle)"
                          >
                            <ClipboardList className="size-3.5 text-brand" aria-hidden="true" />
                            补录 AI 面试与视频审核
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handlePrint()}
                  disabled={printing}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-white/30 bg-(--surface-subtle)/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-(--surface-subtle)/25 disabled:opacity-60"
                >
                  <Printer className="size-3.5" aria-hidden="true" />
                  {printing ? "正在准备…" : "打印 / PDF"}
                </button>
              </div>
            )}
          </div>

          {isPrintMode && (
            <p className="mt-2 text-xs text-white/80">
              脱敏打印版本 · 隐去手机、邮箱与详址等个人隐私 · 仅限内部评估与带教查阅
            </p>
          )}

          {heroMetrics.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-3">
              {heroMetrics.map((metric) => (
                <div
                  key={metric.label}
                  className="min-w-[6.5rem] rounded-xl border border-white/20 bg-(--surface-subtle)/10 px-3.5 py-2"
                >
                  <div className="text-[11px] font-semibold text-white/80">{metric.label}</div>
                  <div className="mt-0.5 text-xl font-extrabold leading-tight tabular-nums sm:text-2xl">
                    {metric.value}
                  </div>
                  {metric.sub && <div className="mt-0.5 text-[11px] text-white/80">{metric.sub}</div>}
                </div>
              ))}
            </div>
          )}

          {(heroStrengthLine || heroWatchLine || showHeroNextLine) && (
            <div className="mt-4 space-y-1.5 rounded-r-xl border-l-3 border-white/65 bg-(--surface-subtle)/10 px-3.5 py-3 text-xs leading-6 sm:text-[13px]">
              {heroStrengthLine && (
                <p className="wrap-anywhere">
                  <strong className="font-bold">▸ 优势底子：</strong>
                  <span>{heroStrengthLine}</span>
                </p>
              )}
              {heroWatchLine && (
                <p className="wrap-anywhere">
                  <strong className="font-bold">▸ 重点关注：</strong>
                  <span>{heroWatchLine}</span>
                </p>
              )}
              {showHeroNextLine && (
                <p className="wrap-anywhere">
                  <strong className="font-bold">▸ 下一步：</strong>
                  <span>{heroNextLine}</span>
                </p>
              )}
            </div>
          )}
        </header>

        {!isPrintMode && printError && (
          <div role="alert" className="surface-danger-soft mx-6 mt-4 flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>{printError}</span>
          </div>
        )}

        {/* 第一节：基本信息与原件资料 */}
        <section className="report-section" aria-label="基本信息与原件资料">
          <SectionHeading
            index={nextSec()}
            title="基本信息"
            right={
              !isPrintMode && teacher.cohort?.name ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <CohortBadge
                    kind="preservice"
                    name={teacher.cohort.name}
                    mode={teacher.cohort.mode}
                    status={teacher.cohort.status}
                    showPrefix
                    size="sm"
                  />
                  {teacher.onboardDate && (
                    <CohortBadge kind="month" name={teacher.onboardDate.slice(0, 7)} size="sm" />
                  )}
                  {teacher.isExcellent && <StatusBadge tone="success" label="优秀新师" />}
                </div>
              ) : undefined
            }
          />
          <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
            <table className="report-kv">
              <tbody>
                <tr className="grid grid-cols-1 sm:table-row">
                  <td className="report-k">编号</td>
                  <td>{teacher.candidateCode || "-"}</td>
                  <td className="report-k">教资意向</td>
                  <td>
                    {teacher.certStatus || "待补充"}
                    {teacher.hasCivilServicePlan === true
                      ? " · 有考公/考研计划"
                      : teacher.hasCivilServicePlan === false
                        ? " · 无考公/考研计划"
                        : ""}
                  </td>
                </tr>
                <tr className="grid grid-cols-1 sm:table-row">
                  <td className="report-k">学历与专业</td>
                  <td colSpan={3}>{eduFullText || "待补充"}</td>
                </tr>
                <tr className="grid grid-cols-1 sm:table-row">
                  <td className="report-k">合同培训</td>
                  <td id={isPrintMode ? undefined : "dossier-trainer"} tabIndex={isPrintMode ? undefined : -1}>
                    <span>{teacher.contractType || "正式"}</span>
                    {!isPrintMode && primaryTrainerLine}
                    {!isPrintMode && trainerErrorNode}
                    {teacher.trainerName && (
                      <span className="mt-0.5 block text-xs text-secondary">
                        原记录：{teacher.trainerName}
                      </span>
                    )}
                  </td>
                  <td className="report-k">校区分组</td>
                  <td>
                    {teacher.targetCampus || "不限"} · {teacher.drawGroup || "默认组"}
                  </td>
                </tr>
                {!isPrintMode && (
                  <>
                    <tr className="grid grid-cols-1 sm:table-row">
                      <td className="report-k">户籍居住</td>
                      <td>
                        {teacher.hometown || "-"}
                        {teacher.residenceArea ? ` / ${teacher.residenceArea}` : ""}
                      </td>
                      <td className="report-k">联系</td>
                      <td className="tabular-nums">
                        {teacher.phone || "-"}
                        {teacher.email ? ` / ${teacher.email}` : ""}
                      </td>
                    </tr>
                    <tr className="grid grid-cols-1 sm:table-row">
                      <td className="report-k">渠道薪资</td>
                      <td colSpan={3}>
                        {teacher.channel || "-"}
                        {teacher.expectedSalary ? ` · ${teacher.expectedSalary}` : ""}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>

          {showAttachmentRow && teacher.assessment && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) px-3.5 py-2.5 text-xs">
              <div className="min-w-0 space-y-1">
                <div className="font-semibold text-(--page-text)">
                  初复试记录：初试（{teacher.assessment.firstInterviewer || "未登记"}） · 复试（
                  {teacher.assessment.secondInterviewer || "未登记"}）
                </div>
                {teacher.assessment.firstInterviewNotes && (
                  <p className="wrap-anywhere text-secondary">
                    {teacher.assessment.firstInterviewNotes}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {teacher.assessment.gpiPdfName && (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-(--border-subtle) bg-(--surface-card) px-2.5 py-1 text-secondary">
                    <FileText className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span className="max-w-52 truncate font-medium" title={teacher.assessment.gpiPdfName}>
                      {teacher.assessment.gpiPdfName}
                    </span>
                    {teacher.assessment.gpiPdfKey && (
                      <span className="inline-flex items-center gap-1.5 border-l border-(--border-subtle) pl-2">
                        <a
                          href={`/api/files?teacherId=${teacher.id}&kind=gpi`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-brand hover:underline"
                        >
                          预览
                        </a>
                        <a
                          href={`/api/files?teacherId=${teacher.id}&kind=gpi&download=1`}
                          className="font-semibold text-secondary hover:text-(--page-text)"
                        >
                          下载
                        </a>
                      </span>
                    )}
                  </div>
                )}
                {teacher.assessment.interviewPdfName && (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-(--border-subtle) bg-(--surface-card) px-2.5 py-1 text-secondary">
                    <FileText className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                    <span
                      className="max-w-52 truncate font-medium"
                      title={teacher.assessment.interviewPdfName}
                    >
                      {teacher.assessment.interviewPdfName}
                    </span>
                    {teacher.assessment.interviewPdfKey && (
                      <span className="inline-flex items-center gap-1.5 border-l border-(--border-subtle) pl-2">
                        <a
                          href={`/api/files?teacherId=${teacher.id}&kind=interview`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-brand hover:underline"
                        >
                          预览
                        </a>
                        <a
                          href={`/api/files?teacherId=${teacher.id}&kind=interview&download=1`}
                          className="font-semibold text-secondary hover:text-(--page-text)"
                        >
                          下载
                        </a>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {brief.reportMode === "process" && (
          <section className="report-section" aria-label="阶段进度">
            <SectionHeading index={nextSec()} title="阶段进度" />
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5 print:grid-cols-5">
              {brief.processProgress.map((step) => (
                <li
                  key={step.key}
                  className={`min-w-0 rounded-lg border px-2.5 py-2 text-xs ${
                    step.done
                      ? "surface-growth-soft border-(--growth-border) text-(--growth-text)"
                      : "surface-subtle border-(--border-subtle) text-secondary"
                  }`}
                >
                  <span className="flex items-center gap-1 font-semibold">
                    {step.done && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                    {step.label}
                  </span>
                  <span className="mt-0.5 block wrap-anywhere tabular-nums">{step.statusText}</span>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-xs leading-5 text-secondary">
              尚未完成终试考核，当前仅呈现过程进度，不作为最终录用结论。
            </p>
          </section>
        )}

        {/* 终试评委原话与教学表现（有记录才展示） */}
        {hasTeachingSection && (
          <section className="report-section" aria-label="终试与教学表现">
            <SectionHeading index={nextSec()} title="终试与教学表现" />
            {(finalExams.length > 0 || hasTrainerEval) && (
              <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
                <table className="report-table min-w-[36rem]">
                  <thead>
                    <tr>
                      <th className="w-32">评价主体</th>
                      <th className="w-44">分项评定</th>
                      <th>评委原话与过程观察</th>
                      <th className="w-24 text-center">结论</th>
                    </tr>
                  </thead>
                  <tbody>
                    {finalExams.map((exam, idx) => {
                      const strengthsText = sanitizeBriefText(exam.strengths, 400);
                      const improveText = sanitizeBriefText(exam.improvements, 400);
                      const resultLabel =
                        exam.result === "不通过" ? "暂未通过" : exam.result || "-";
                      return (
                        <tr key={`${exam.judgeName ?? "judge"}-${idx}`}>
                          <td>
                            <div className="font-bold text-(--page-text)">
                              {exam.judgeName || "终试评委"}
                            </div>
                            <div className="text-[11px] text-secondary">
                              {exam.round ? `第 ${exam.round} 轮` : "终试"}
                              {exam.examRole ? ` · ${exam.examRole}` : ""}
                            </div>
                          </td>
                          <td>
                            <div className="flex flex-wrap gap-1">
                              {exam.teachingContent && (
                                <StatusBadge
                                  tone={rubricTone(exam.teachingContent)}
                                  label={`内容 ${exam.teachingContent}`}
                                />
                              )}
                              {exam.teachingForm && (
                                <StatusBadge
                                  tone={rubricTone(exam.teachingForm)}
                                  label={`形式 ${exam.teachingForm}`}
                                />
                              )}
                              {exam.teachingState && (
                                <StatusBadge
                                  tone={rubricTone(exam.teachingState)}
                                  label={`状态 ${exam.teachingState}`}
                                />
                              )}
                            </div>
                          </td>
                          <td className="space-y-1 text-xs leading-5">
                            {strengthsText && <p className="text-(--page-text)">{strengthsText}</p>}
                            {improveText && (
                              <p className="text-(--warm-text)">
                                <span className="font-semibold">改进建议：</span>
                                {improveText}
                              </p>
                            )}
                            {!strengthsText && !improveText && (
                              <span className="text-muted">未填写文字评语</span>
                            )}
                          </td>
                          <td className="text-center">
                            {exam.grade && (
                              <div className="text-base font-extrabold text-brand">{exam.grade}</div>
                            )}
                            <span
                              className={`text-xs font-bold ${
                                exam.result === "通过"
                                  ? "text-(--growth-text)"
                                  : exam.result === "不通过"
                                    ? "text-(--danger-text)"
                                    : "text-secondary"
                              }`}
                            >
                              {resultLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {hasTrainerEval && (
                      <tr>
                        <td>
                          <div className="font-bold text-(--page-text)">培训师观察</div>
                          <div className="text-[11px] text-secondary">职前培训期</div>
                        </td>
                        <td>
                          <StatusBadge tone="brand" label="过程观察" />
                        </td>
                        <td colSpan={2} className="space-y-1 text-xs leading-5 text-(--page-text)">
                          {teacher.preService?.trainerStageEval && (
                            <p>阶段表现：{teacher.preService.trainerStageEval}</p>
                          )}
                          {teacher.preService?.trainerAttitudeEval && (
                            <p>学习态度：{teacher.preService.trainerAttitudeEval}</p>
                          )}
                          {teacher.preService?.trainerSocialEval && (
                            <p>班级互动：{teacher.preService.trainerSocialEval}</p>
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {brief.judgeCrossCheck && (
              <div
                className={`mt-2 flex break-inside-avoid items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-5 ${
                  brief.judgeCrossCheck.tone === "success"
                    ? "surface-growth-soft border-(--growth-border) text-(--growth-text)"
                    : "surface-warm-soft border-(--warm-border) text-(--warm-text)"
                }`}
              >
                {brief.judgeCrossCheck.tone === "success" ? (
                  <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                )}
                <p className="min-w-0 wrap-anywhere">
                  <strong className="mr-2 inline-block">{brief.judgeCrossCheck.title}</strong>
                  {brief.judgeCrossCheck.detail}
                </p>
              </div>
            )}

            {(latestMetric || mentorLogs.length > 0) && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {mentorLogs.length > 0 && (
                  <div className="rounded-xl border border-(--border-subtle) px-3 py-2 text-xs">
                    <div className="text-secondary">带教反馈</div>
                    <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                      {mentorLogs.length} 条{mentorAvg !== null ? ` · 均分 ${mentorAvg}` : ""}
                    </div>
                  </div>
                )}
                {latestMetric && typeof latestMetric.attendanceRate === "number" && (
                  <div className="rounded-xl border border-(--border-subtle) px-3 py-2 text-xs">
                    <div className="text-secondary">近月出勤率</div>
                    <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                      {Math.round(latestMetric.attendanceRate)}%
                    </div>
                  </div>
                )}
                {latestMetric && typeof latestMetric.trialConversionRate === "number" && (
                  <div className="rounded-xl border border-(--border-subtle) px-3 py-2 text-xs">
                    <div className="text-secondary">体验课转化</div>
                    <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                      {Math.round(latestMetric.trialConversionRate)}%
                    </div>
                  </div>
                )}
                {latestMetric && typeof latestMetric.renewalRate === "number" && (
                  <div className="rounded-xl border border-(--border-subtle) px-3 py-2 text-xs">
                    <div className="text-secondary">续班率</div>
                    <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                      {Math.round(latestMetric.renewalRate)}%
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* 第三节：北森性格与胜任力全貌（仅 showSensitive 且有数据时渲染） */}
        {showSensitive && gpiModel.hasAnyGpi && (
          <section className="report-section" aria-label="北森性格与胜任力">
            <SectionHeading
              index={nextSec()}
              title="性格与胜任力"
              right={
                <div className="flex flex-wrap items-center gap-1.5">
                  <InfoTip
                    label="评分说明"
                    content="0–10 分制。适应关注项分值越低越平稳；胜任力维度分值越高越突出。"
                  />
                  {gpiModel.recommendation && (
                    <StatusBadge
                      tone={gpiModel.recommendation.includes("不") ? "danger" : "success"}
                      label={`推荐等级：${gpiModel.recommendation}`}
                    />
                  )}
                  {gpiModel.riskLevel && (
                    <StatusBadge
                      tone={
                        gpiModel.riskLevel === "高"
                          ? "danger"
                          : gpiModel.riskLevel === "中"
                            ? "warm"
                            : "brand"
                      }
                      label={`承压与节奏参考：${gpiModel.riskLevel}`}
                    />
                  )}
                </div>
              }
            />

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
              {/* 左栏：雷达图 + 风险细项 */}
              <div className="min-w-0 space-y-4">
                {gpiModel.radarAxes.length >= 3 && !isPrintMode && (
                  <div className="rounded-xl border border-(--border-subtle) p-3">
                    <div className="mb-1 text-xs font-bold text-secondary">维度轮廓</div>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart data={gpiModel.radarAxes} outerRadius="68%">
                          <PolarGrid stroke="var(--border-subtle)" />
                          <PolarAngleAxis
                            dataKey="subject"
                            tick={{ fontSize: 11, fill: "var(--text-secondary)", fontWeight: 600 }}
                          />
                          <PolarRadiusAxis angle={30} domain={[0, 10]} tick={{ fontSize: 10 }} />
                          <Radar
                            name="测评得分"
                            dataKey="score"
                            stroke="var(--chart-primary)"
                            strokeWidth={2}
                            fill="var(--chart-primary)"
                            fillOpacity={0.26}
                          />
                          <Tooltip />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {gpiModel.riskItems.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-(--border-subtle)">
                    <table className="report-table">
                      <thead>
                        <tr>
                          <th>适应关注项</th>
                          <th className="w-24">分布</th>
                          <th className="w-12 text-right">分值</th>
                          <th className="w-20 whitespace-nowrap text-center">状态</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gpiModel.riskItems.map((item) => (
                          <tr key={item.key}>
                            <td className="font-semibold text-(--page-text)">{item.label}</td>
                            <td className="align-middle">
                              <div className="report-bar-track">
                                <div
                                  className={`h-full rounded-full ${barFillClass(item.tone)}`}
                                  style={{ width: `${Math.max(4, Math.min(100, item.score * 10))}%` }}
                                />
                              </div>
                            </td>
                            <td className="text-right font-extrabold tabular-nums">
                              {fmtNum(item.score)}
                            </td>
                            <td className="whitespace-nowrap text-center">
                              <StatusBadge
                                tone={item.tone === "growth" ? "success" : item.tone}
                                label={item.level}
                                className="whitespace-nowrap"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 右栏：胜任力全量细项表 */}
              <div className="min-w-0">
                {gpiModel.competencies.length > 0 ? (
                  <div className="overflow-hidden rounded-xl border border-(--border-subtle)">
                    <table className="report-table">
                      <thead>
                        <tr>
                          <th>胜任力维度</th>
                          <th className="w-32">分值分布</th>
                          <th className="w-14 text-right">分值</th>
                          <th className="w-20 whitespace-nowrap text-center">档位</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gpiModel.competencies.map((item) => (
                          <tr key={item.key}>
                            <td className="font-semibold text-(--page-text)">{item.label}</td>
                            <td className="align-middle">
                              <div className="report-bar-track">
                                <div
                                  className={`h-full rounded-full ${barFillClass(item.tone)}`}
                                  style={{ width: `${Math.max(4, Math.min(100, item.score * 10))}%` }}
                                />
                              </div>
                            </td>
                            <td className="text-right text-sm font-extrabold tabular-nums text-(--page-text)">
                              {fmtNum(item.score)}
                            </td>
                            <td className="whitespace-nowrap text-center">
                              <StatusBadge
                                tone={item.tone === "growth" ? "success" : item.tone}
                                label={item.level}
                                className="whitespace-nowrap"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : gpiModel.coreScores.length > 0 ? (
                  <div className="overflow-hidden rounded-xl border border-(--border-subtle)">
                    <table className="report-table">
                      <thead>
                        <tr>
                          <th>核心维度</th>
                          <th className="w-32">分值分布</th>
                          <th className="w-16 text-right">分值</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gpiModel.coreScores.map((item) => (
                          <tr key={item.label}>
                            <td className="font-semibold text-(--page-text)">{item.label}</td>
                            <td className="align-middle">
                              <div className="report-bar-track">
                                <div
                                  className="report-bar-brand h-full rounded-full"
                                  style={{ width: `${Math.max(4, Math.min(100, item.score * 10))}%` }}
                                />
                              </div>
                            </td>
                            <td className="text-right font-extrabold tabular-nums">
                              {fmtNum(item.score)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            </div>

            {(gpiModel.commItems.length > 0 || teacher.priorBackground) && (
              <div className="report-callout report-callout-brand mt-4 space-y-2 text-xs leading-5">
                <div className="font-bold text-(--page-text)">带教沟通参考</div>
                {teacher.priorBackground && (
                  <p className="text-secondary">
                    <strong className="text-(--page-text)">过往经历与特长：</strong>
                    {teacher.priorBackground}
                  </p>
                )}
                {gpiModel.commItems.length > 0 && (
                  <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                    {gpiModel.commItems.map((item, idx) => (
                      <p key={`${item.title}-${idx}`} className="wrap-anywhere text-secondary">
                        <strong className="text-(--page-text)">{item.title}：</strong>
                        {item.detail}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* 第四节：岗位匹配度 */}
        <section className="report-section" aria-label="岗位匹配度">
          <SectionHeading index={nextSec()} title="岗位匹配度" />
          <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
            <table className="report-table">
              <thead>
                <tr>
                  <th className="w-40">考察维度</th>
                  <th className="w-28">判断</th>
                  <th>客观依据</th>
                </tr>
              </thead>
              <tbody>
                {brief.jobFitRows.map((row) => (
                  <tr key={row.requirement}>
                    <td className="font-semibold text-(--page-text)">{row.requirement}</td>
                    <td>
                      <StatusBadge label={row.status} tone={FIT_TONE[row.status]} />
                    </td>
                    <td className="text-xs leading-5 text-secondary">{row.basis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meaningfulCrossInsights.length > 0 && (
            <div className="report-callout report-callout-warm mt-3 space-y-1 text-xs leading-5">
              {meaningfulCrossInsights.map((insight) => (
                <p key={insight.title} className="wrap-anywhere text-(--page-text)">
                  <strong className="text-(--warm-text)">{insight.title}：</strong>
                  {insight.detail}
                </p>
              ))}
            </div>
          )}
        </section>

        {/* 第五节：后续核实与带教动作 */}
        {hasClosureSection && (
          <section className="report-section" aria-label="后续核实与带教动作">
            <SectionHeading index={nextSec()} title="后续核实与带教重点" />
            {!isPrintMode && checkError && (
              <div role="alert" className="surface-danger-soft mb-3 rounded-xl border p-2.5 text-xs font-semibold">
                {checkError}
              </div>
            )}
            {visibleChecks.length > 0 && (
              <div className="mb-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-(--page-text)">
                  <ShieldCheck className="size-4 text-brand" aria-hidden="true" />
                  <span>
                    录用前重点核实（已完成 {visibleChecks.filter((c) => c.done).length}/
                    {visibleChecks.length}）
                  </span>
                </div>
                <div className="divide-y divide-(--border-subtle) rounded-xl border border-(--border-subtle)">
                  {visibleChecks.map((item) => {
                    const pending = pendingCheckIds.includes(item.id);
                    const interactive = Boolean(onTogglePreOfferCheck) && !isPrintMode;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="checkbox"
                        aria-checked={item.done}
                        disabled={!interactive || pending || pendingCheckIds.length > 0}
                        onClick={() => void handleToggleCheck(item)}
                        className="flex w-full cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left hover:bg-(--surface-subtle) disabled:cursor-default"
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded border ${
                            item.done
                              ? "border-(--brand-color) bg-(--brand-soft)"
                              : "border-(--border-strong) bg-(--surface-card)"
                          }`}
                        >
                          {item.done && <Check className="size-3 text-brand" />}
                        </span>
                        <span className="min-w-0 flex-1 text-xs leading-5">
                          <span className="font-semibold text-(--page-text)">
                            [{item.category}] {item.title}
                          </span>
                          {item.note && (
                            <span className="block text-secondary">{item.note}</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(visibleFirst4Weeks.length > 0 || visibleRegularization.length > 0) && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {visibleFirst4Weeks.length > 0 && (
                  <div className="report-callout report-callout-brand space-y-1.5 text-xs leading-5">
                    <div className="font-bold text-(--page-text)">入职第 1–4 周带教重点</div>
                    <ol className="list-decimal space-y-1 pl-4 text-secondary">
                      {visibleFirst4Weeks.map((item, idx) => (
                        <li key={`${idx}-${item}`}>{item}</li>
                      ))}
                    </ol>
                  </div>
                )}
                {visibleRegularization.length > 0 && (
                  <div className="report-callout report-callout-growth space-y-1.5 text-xs leading-5">
                    <div className="font-bold text-(--page-text)">转正核心关注项</div>
                    <ul className="list-disc space-y-1 pl-4 text-secondary">
                      {visibleRegularization.map((item, idx) => (
                        <li key={`${idx}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* 第六节：AI 面试评估（仅已补录才显示，未录入完全隐藏） */}
        {aiPresent && ai && (
          <section className="report-section" aria-label="AI 面试评估">
            <SectionHeading
              index={nextSec()}
              title="AI 面试机评"
              right={
                ai.recommendation ? (
                  <StatusBadge
                    tone={
                      ai.recommendation === "推荐"
                        ? "success"
                        : ai.recommendation === "不推荐"
                          ? "danger"
                          : "warm"
                    }
                    label={`结论：${ai.recommendation}`}
                  />
                ) : undefined
              }
            />
            {aiScores.length > 0 && (
              <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {aiScores.map((s) => (
                  <div key={s.label} className="rounded-xl border border-(--border-subtle) px-3 py-2">
                    <div className="text-[11px] text-secondary">{s.label}</div>
                    <div className="mt-0.5 text-base font-extrabold tabular-nums">
                      {fmtNum(s.value)}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1.5 text-xs leading-5 text-secondary">
              {ai.stabilityFlag && (
                <p className="text-(--warm-text)">
                  <strong>稳定性提示：</strong>
                  {sanitizeBriefText(ai.stabilityNote, 200) || "待面谈确认稳定性"}
                </p>
              )}
              {ai.strengths && (
                <p>
                  <strong className="text-(--page-text)">优势总结：</strong>
                  {sanitizeBriefText(ai.strengths, 260)}
                </p>
              )}
              {ai.watchSummary && (
                <p>
                  <strong className="text-(--page-text)">需关注点：</strong>
                  {sanitizeBriefText(ai.watchSummary, 260)}
                </p>
              )}
            </div>
          </section>
        )}

        {/* 第七节：终试视频三环节审核（仅已补录才显示，未录入完全隐藏） */}
        {videoPresent && video && (
          <section className="report-section" aria-label="终试视频审核">
            <SectionHeading
              index={nextSec()}
              title="终试视频三环节审核"
              right={
                safeHttpUrl(video.videoUrl) ? (
                  <a
                    href={safeHttpUrl(video.videoUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                  >
                    <Link2 className="size-3.5" aria-hidden="true" />
                    打开完整视频
                  </a>
                ) : undefined
              }
            />
            {(video.lessonTitle || video.durationText || video.overallSummary) && (
              <p className="mb-3 text-xs leading-5 text-secondary">
                {[sanitizeBriefText(video.lessonTitle, 120), sanitizeBriefText(video.durationText, 40)]
                  .filter(Boolean)
                  .join(" · ")}
                {video.overallSummary ? ` — ${sanitizeBriefText(video.overallSummary, 300)}` : ""}
              </p>
            )}
            <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
              <table className="report-table">
                <thead>
                  <tr>
                    <th className="w-36">环节</th>
                    <th>实讲内容与评析</th>
                    <th className="w-28">片段</th>
                  </tr>
                </thead>
                <tbody>
                  {SEGMENT_ORDER.map((kind) => {
                    const seg = videoSegmentsByKind.get(kind);
                    const clipUrl = safeHttpUrl(seg?.clipUrl);
                    return (
                      <tr key={kind}>
                        <td>
                          <div className="flex items-center gap-1 font-bold text-(--page-text)">
                            <Flag className="size-3.5 text-brand" aria-hidden="true" />
                            {kind}
                          </div>
                          {seg && (seg.startTime || seg.endTime) && (
                            <div className="text-[11px] text-secondary tabular-nums">
                              {seg.startTime || "--:--"}–{seg.endTime || "--:--"}
                            </div>
                          )}
                        </td>
                        <td className="space-y-1 text-xs leading-5 text-secondary">
                          {seg?.missingSegment ? (
                            <StatusBadge tone="neutral" label="本场未呈现" />
                          ) : (
                            <>
                              {seg?.contentSummary && (
                                <p>{sanitizeBriefText(seg.contentSummary, 240)}</p>
                              )}
                              {seg?.strengths && (
                                <p className="text-(--growth-text)">
                                  亮点：{sanitizeBriefText(seg.strengths, 220)}
                                </p>
                              )}
                              {seg?.focusWatch && (
                                <p className="text-(--warm-text)">
                                  关注：{sanitizeBriefText(seg.focusWatch, 220)}
                                </p>
                              )}
                            </>
                          )}
                        </td>
                        <td>
                          {clipUrl ? (
                            <a
                              href={clipUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                            >
                              <Link2 className="size-3" aria-hidden="true" />
                              打开片段
                            </a>
                          ) : (
                            <span className="text-[11px] text-muted">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </article>
    );
  };

  return (
    <>
      <style>{REPORT_PRINT_STYLES}</style>
      {renderReportBody(false)}
      {portalMounted &&
        createPortal(
          <div className="teacher-dossier-print-portal hidden text-(--page-text)">
            {renderReportBody(true)}
          </div>,
          document.body
        )}
    </>
  );
}
