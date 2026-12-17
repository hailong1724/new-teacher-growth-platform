"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Check,
  ClipboardList,
  EyeOff,
  FileText,
  Flag,
  Link2,
  Printer,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { BentoCard, StatusBadge } from "@/components/ui/Primitives";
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

const SEGMENT_ORDER: VideoReviewSegment["kind"][] = [
  "朗诵环节",
  "展课环节",
  "答辩环节",
];

const FIT_TONE: Record<JobFitStatus, "success" | "warm" | "neutral" | "danger"> = {
  匹配: "success",
  部分匹配: "warm",
  待验证: "neutral",
  需重点确认: "danger",
};

const AI_SCORE_LABELS: Array<{
  key: keyof AiInterviewEval;
  label: string;
}> = [
  { key: "englishScore", label: "英语" },
  { key: "mandarinScore", label: "普通话" },
  { key: "communicationScore", label: "沟通" },
  { key: "behaviorScore", label: "行为表现" },
  { key: "logicScore", label: "逻辑" },
  { key: "resilienceScore", label: "抗压" },
];

const PRINT_STYLES = `
@media print {
  body > *:not(.candidate-eval-brief-print-portal) { display: none !important; }
  .candidate-eval-brief-print-portal {
    display: block !important;
    position: static !important;
    width: 100% !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    padding: 0 !important;
    color: var(--page-text) !important;
  }
  .candidate-eval-brief-no-print { display: none !important; }
  .candidate-eval-brief-print-portal .card-surface {
    box-shadow: none !important;
    break-inside: avoid;
  }
}
`;

function hasFiniteScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function fmtScore(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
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

function aiRecommendationTone(
  recommendation: string
): "success" | "warm" | "danger" | "neutral" {
  if (recommendation === "推荐") return "success";
  if (recommendation === "谨慎推荐") return "warm";
  if (recommendation === "不推荐") return "danger";
  return "neutral";
}

function SectionHeading({
  index,
  title,
  hint,
}: {
  index: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="space-y-1">
      <h3 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-(--page-text)">
        <span className="surface-brand-soft inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
          {index}
        </span>
        <span>{title}</span>
      </h3>
      {hint && <p className="text-xs leading-5 text-secondary">{hint}</p>}
    </div>
  );
}

export type CandidateEvalBriefCardProps = {
  teacher: CandidateEvalBriefInput;
  extras?: TeacherEvalExtras | null;
  showSensitiveGpi: boolean;
  onOpenModal: () => void;
  onOpenDrawer?: () => void;
  className?: string;
};

export function CandidateEvalBriefCard({
  teacher,
  extras,
  showSensitiveGpi,
  onOpenModal,
  onOpenDrawer,
  className = "",
}: CandidateEvalBriefCardProps) {
  const effectiveExtras = extras === undefined ? teacher.evalExtras ?? null : extras;
  const brief = useMemo(
    () =>
      buildCandidateEvalBrief(
        { ...teacher, evalExtras: effectiveExtras },
        { showSensitiveGpi }
      ),
    [teacher, effectiveExtras, showSensitiveGpi]
  );
  const presentCount = brief.materialCompleteness.filter((item) => item.present).length;

  return (
    <BentoCard
      as="section"
      ariaLabel="内部综合评估简报"
      padding="md"
      tone="brand"
      className={`min-w-0 space-y-4 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-(--page-text)">
              <Sparkles className="size-5 shrink-0 text-(--brand-color)" aria-hidden="true" />
              <span>内部综合评估简报</span>
            </h2>
            <StatusBadge
              label="仅内部可见，新师不可见"
              tone="danger"
              icon={<EyeOff aria-hidden="true" className="size-3.5" />}
            />
          </div>
          <p className="text-xs leading-5 text-secondary">
            汇总客观评价证据、岗位匹配参考与后续带教动作，不合成主观综合总分。
          </p>
        </div>
        <StatusBadge label={brief.verdictStatus} tone={brief.verdictTone} />
      </div>

      <p className="wrap-anywhere rounded-xl border border-(--border-subtle) bg-(--surface-elevated) px-3 py-2.5 text-sm font-medium leading-6 text-(--page-text)">
        {brief.positioningSummary}
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {brief.keyAnchors.map((anchor) => (
          <div
            key={anchor.label}
            className="surface-subtle min-w-0 rounded-xl border p-2.5"
          >
            <p className="text-[11px] font-semibold text-secondary">{anchor.label}</p>
            <p className="mt-0.5 wrap-anywhere text-sm font-extrabold text-(--page-text)">
              {anchor.value}
            </p>
            {anchor.hint && (
              <p className="mt-0.5 wrap-anywhere text-[11px] leading-4 text-secondary">
                {anchor.hint}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-secondary">
          材料完整性 {presentCount}/{brief.materialCompleteness.length}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {brief.materialCompleteness.map((item) => {
            const protectedItem =
              item.key === "personality_assessment" && !showSensitiveGpi;
            return (
              <span
                key={item.key}
                title={`${item.label}：${protectedItem ? "受权限保护" : item.present ? "已录入" : "待补充"}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  protectedItem
                    ? "surface-brand-soft"
                    : item.present
                      ? "surface-growth-soft"
                      : "surface-subtle text-secondary"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="inline-block size-1.5 rounded-full"
                  style={{
                    backgroundColor: protectedItem
                      ? "var(--brand-color)"
                      : item.present
                        ? "var(--growth-color)"
                        : "var(--border-strong)",
                  }}
                />
                {item.label}
              </span>
            );
          })}
        </div>
      </div>

      {brief.crossSourceInsights.length > 0 && (
        <div className="surface-warm-soft space-y-1.5 rounded-xl border p-3">
          <p className="flex items-center gap-1.5 text-xs font-bold">
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            <span>跨源反差提醒（{brief.crossSourceInsights.length}）</span>
          </p>
          {brief.crossSourceInsights.map((insight) => (
            <p key={insight.title} className="wrap-anywhere text-xs leading-5">
              <span className="font-semibold">{insight.title}：</span>
              {insight.detail}
            </p>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onOpenModal}
          className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold"
        >
          <FileText aria-hidden="true" className="size-4" />
          查看一页式综合评估简报
        </button>
        {onOpenDrawer && (
          <button
            type="button"
            onClick={onOpenDrawer}
            className="btn-secondary text-sm font-semibold"
          >
            <ClipboardList aria-hidden="true" className="size-4" />
            补录 AI 面试与视频审核
          </button>
        )}
      </div>
    </BentoCard>
  );
}

export type CandidateEvalBriefModalProps = {
  open: boolean;
  onClose: () => void;
  teacher: CandidateEvalBriefInput;
  extras?: TeacherEvalExtras | null;
  showSensitiveGpi: boolean;
  onOpenExtrasDrawer?: () => void;
  onTogglePreOfferCheck?: (itemId: string) => Promise<void> | void;
};

export function CandidateEvalBriefModal({
  open,
  onClose,
  teacher,
  extras,
  showSensitiveGpi,
  onOpenExtrasDrawer,
  onTogglePreOfferCheck,
}: CandidateEvalBriefModalProps) {
  const effectiveExtras = extras === undefined ? teacher.evalExtras ?? null : extras;
  const brief = useMemo(
    () =>
      buildCandidateEvalBrief(
        { ...teacher, evalExtras: effectiveExtras },
        { showSensitiveGpi }
      ),
    [teacher, effectiveExtras, showSensitiveGpi]
  );

  const [checks, setChecks] = useState<PreOfferCheckItem[]>([]);
  const [pendingCheckIds, setPendingCheckIds] = useState<string[]>([]);
  const [checkError, setCheckError] = useState("");
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState("");
  const [portalMounted, setPortalMounted] = useState(false);
  useEffect(() => {
    setPortalMounted(true);
  }, []);

  const generatedChecks = brief.actionClosure.preOfferChecks;
  const checksSignature = generatedChecks
    .map((item) => `${item.id}:${item.done ? "1" : "0"}:${item.title}`)
    .join("|");
  useEffect(() => {
    if (!open) return;
    setChecks(generatedChecks);
    setPendingCheckIds([]);
    setCheckError("");
    setPrintError("");
    // 仅在打开简报或清单内容变化时同步，避免父组件重渲染重置本地勾选状态。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, checksSignature]);

  const ai = effectiveExtras?.aiInterview ?? null;
  const video = effectiveExtras?.videoReview ?? null;
  const aiPresent =
    brief.materialCompleteness.find((item) => item.key === "ai_interview")?.present ??
    false;
  const videoPresent =
    brief.materialCompleteness.find((item) => item.key === "video_review")?.present ??
    false;
  const aiScores = ai
    ? AI_SCORE_LABELS.flatMap((item) => {
        const value = ai[item.key];
        return hasFiniteScore(value) ? [{ label: item.label, value }] : [];
      })
    : [];
  const aiRecommendation = sanitizeBriefText(ai?.recommendation, 40);
  const aiStabilityNote = sanitizeBriefText(ai?.stabilityNote, 200);
  const aiStrengths = sanitizeBriefText(ai?.strengths, 260);
  const aiWatchSummary = sanitizeBriefText(ai?.watchSummary, 260);
  const videoLessonTitle = sanitizeBriefText(video?.lessonTitle, 120);
  const videoDurationText = sanitizeBriefText(video?.durationText, 40);
  const videoOverallSummary = sanitizeBriefText(video?.overallSummary, 300);

  const safeVideoUrl = safeHttpUrl(video?.videoUrl);
  const videoSegmentsByKind = new Map<string, VideoReviewSegment>();
  for (const segment of video?.segments ?? []) {
    if (segment && !videoSegmentsByKind.has(segment.kind)) {
      videoSegmentsByKind.set(segment.kind, segment);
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
        let serverMessage = "";
        try {
          const payload = (await response.json()) as { error?: unknown };
          if (typeof payload?.error === "string") {
            serverMessage = payload.error.trim();
          }
        } catch {
          // 忽略无法解析的错误响应，使用默认提示。
        }
        setPrintError(
          serverMessage || "打印前记录未成功，已暂停打印，请确认权限或稍后重试。"
        );
        return;
      }
      window.print();
    } catch {
      setPrintError("网络连接异常，已暂停打印，请检查网络后重试。");
    } finally {
      setPrinting(false);
    }
  }

  async function handleToggleCheck(item: PreOfferCheckItem) {
    if (!onTogglePreOfferCheck || pendingCheckIds.length > 0) return;
    const nextDone = !item.done;
    setCheckError("");
    setChecks((prev) =>
      prev.map((entry) =>
        entry.id === item.id ? { ...entry, done: nextDone } : entry
      )
    );
    setPendingCheckIds((prev) => [...prev, item.id]);
    try {
      await onTogglePreOfferCheck(item.id);
    } catch {
      setChecks((prev) =>
        prev.map((entry) =>
          entry.id === item.id ? { ...entry, done: item.done } : entry
        )
      );
      setCheckError("未能保存核实项勾选状态，请稍后重试。");
    } finally {
      setPendingCheckIds((prev) => prev.filter((id) => id !== item.id));
    }
  }

  const headerBanner = (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-3">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-extrabold tracking-tight">
            内部综合评估简报
          </h2>
          <StatusBadge
            label="仅内部审批与带教协同可见，新师不可见"
            tone="danger"
            icon={<EyeOff aria-hidden="true" className="size-3.5" />}
          />
        </div>
        <p className="wrap-anywhere text-xs text-secondary">
          {brief.sanitizedMeta.name} · {brief.sanitizedMeta.project} ·{" "}
          {brief.sanitizedMeta.cohortName} · {brief.sanitizedMeta.stageLabel}
        </p>
      </div>
      <div className="candidate-eval-brief-no-print flex flex-wrap items-center gap-2">
        {onOpenExtrasDrawer && (
          <button
            type="button"
            onClick={onOpenExtrasDrawer}
            className="btn-secondary text-xs font-semibold sm:text-sm"
          >
            <ClipboardList aria-hidden="true" className="size-4" />
            补录扩展评价
          </button>
        )}
        <button
          type="button"
          onClick={() => void handlePrint()}
          disabled={printing}
          className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-60 sm:text-sm"
        >
          <Printer aria-hidden="true" className="size-4" />
          {printing ? "正在准备…" : "打印 / 另存 PDF"}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭简报"
          className="btn-secondary !p-2"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  );

  const reportSections = (
    <>

        <BentoCard tone="brand" padding="md" className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <SectionHeading
              index="1"
              title="结论先行"
              hint="基于阶段、终试记录、培训期数据与补充评价自动汇总，不生成加权综合总分。"
            />
            <StatusBadge label={brief.verdictStatus} tone={brief.verdictTone} />
          </div>
          <p className="wrap-anywhere rounded-xl border border-(--border-subtle) bg-(--surface-card) px-3 py-2.5 text-sm font-medium leading-6">
            {brief.positioningSummary}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {brief.keyAnchors.map((anchor) => (
              <div
                key={anchor.label}
                className="surface-subtle min-w-0 rounded-xl border p-2.5"
              >
                <p className="text-[11px] font-semibold text-secondary">
                  {anchor.label}
                </p>
                <p className="mt-0.5 wrap-anywhere text-sm font-extrabold">
                  {anchor.value}
                </p>
                {anchor.hint && (
                  <p className="mt-0.5 wrap-anywhere text-[11px] leading-4 text-secondary">
                    {anchor.hint}
                  </p>
                )}
              </div>
            ))}
          </div>
        </BentoCard>

        <BentoCard padding="md" className="space-y-3">
          <SectionHeading
            index="2"
            title="脱敏基础概况"
            hint="仅保留评估所需的基础信息，不展示手机号、详细住址、亲属信息与前直属上级等敏感内容。"
          />
          <dl className="grid gap-2 sm:grid-cols-2">
            {[
              ["姓名", brief.sanitizedMeta.name],
              ["项目", brief.sanitizedMeta.project],
              ["期次", brief.sanitizedMeta.cohortName],
              ["岗位", brief.sanitizedMeta.classRole],
              ["当前阶段", brief.sanitizedMeta.stageLabel],
              ["教资情况", brief.sanitizedMeta.certSummary],
            ].map(([label, value]) => (
              <div
                key={label}
                className="surface-subtle min-w-0 rounded-xl border px-3 py-2"
              >
                <dt className="text-[11px] font-semibold text-secondary">{label}</dt>
                <dd className="mt-0.5 wrap-anywhere text-sm font-semibold">{value}</dd>
              </div>
            ))}
            <div className="surface-subtle min-w-0 rounded-xl border px-3 py-2 sm:col-span-2">
              <dt className="text-[11px] font-semibold text-secondary">
                学历与专业背景
              </dt>
              <dd className="mt-0.5 wrap-anywhere text-sm font-semibold">
                {brief.sanitizedMeta.backgroundSummary}
              </dd>
            </div>
          </dl>
        </BentoCard>

        <BentoCard padding="md" className="space-y-3">
          <SectionHeading
            index="3"
            title="材料完整性状态"
            hint="帮助快速识别当前判断依赖哪些记录，哪些关键材料还需要补齐。"
          />
          <div className="grid gap-2 sm:grid-cols-2">
            {brief.materialCompleteness.map((item) => {
              const protectedItem =
                item.key === "personality_assessment" && !showSensitiveGpi;
              return (
                <div
                  key={item.key}
                  className={`min-w-0 rounded-xl border p-3 ${
                    protectedItem
                      ? "surface-brand-soft"
                      : item.present
                        ? "surface-growth-soft"
                        : "surface-subtle"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <span
                        aria-hidden="true"
                        className="inline-block size-2 rounded-full"
                        style={{
                          backgroundColor: protectedItem
                            ? "var(--brand-color)"
                            : item.present
                              ? "var(--growth-color)"
                              : "var(--border-strong)",
                        }}
                      />
                      {item.label}
                    </span>
                    <StatusBadge
                      label={
                        protectedItem
                          ? "受权限保护"
                          : item.present
                            ? "已录入"
                            : "待补充"
                      }
                      tone={
                        protectedItem ? "brand" : item.present ? "success" : "neutral"
                      }
                    />
                  </div>
                  <p className="mt-1.5 wrap-anywhere text-xs leading-5 text-secondary">
                    {item.note}
                  </p>
                </div>
              );
            })}
          </div>
        </BentoCard>

        <BentoCard padding="md" className="space-y-3">
          <SectionHeading
            index="4"
            title="岗位匹配度四态参考"
            hint="以「匹配 / 部分匹配 / 待验证 / 需重点确认」呈现各维度参考，不对未考察维度折算低分。"
          />
          <div className="overflow-hidden rounded-xl border border-(--border-subtle)">
            <div className="surface-subtle hidden gap-3 border-b border-(--border-subtle) px-3 py-2 text-xs font-bold text-secondary sm:grid sm:grid-cols-[minmax(0,1fr)_6.5rem_minmax(0,1.7fr)]">
              <span>考察维度</span>
              <span>四态判断</span>
              <span>客观依据</span>
            </div>
            <div className="divide-y divide-(--border-subtle)">
              {brief.jobFitRows.map((row) => (
                <div
                  key={row.requirement}
                  className="grid gap-1.5 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_6.5rem_minmax(0,1.7fr)] sm:items-start sm:gap-3"
                >
                  <p className="text-sm font-semibold">{row.requirement}</p>
                  <div>
                    <StatusBadge
                      label={row.status}
                      tone={FIT_TONE[row.status]}
                    />
                  </div>
                  <p className="wrap-anywhere text-xs leading-5 text-secondary">
                    {row.basis}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </BentoCard>

        <BentoCard padding="md" className="space-y-3">
          <SectionHeading
            index="5"
            title="跨源反差提醒"
            hint="不同评价来源之间出现明显差异时在此提示，供审批与带教重点核实。"
          />
          {brief.crossSourceInsights.length > 0 ? (
            <div className="space-y-2">
              {brief.crossSourceInsights.map((insight) => (
                <div
                  key={insight.title}
                  className={`rounded-xl border p-3 ${
                    insight.tone === "warm"
                      ? "surface-warm-soft"
                      : "surface-brand-soft"
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-sm font-bold">
                    <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                    <span>{insight.title}</span>
                  </p>
                  <p className="mt-1 wrap-anywhere text-xs leading-5">
                    {insight.detail}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="surface-subtle rounded-xl border px-3 py-2.5 text-xs leading-5 text-secondary">
              当前各评价来源之间未发现明显反差，建议继续结合面谈与课堂观察交叉印证。
            </p>
          )}
        </BentoCard>

        <BentoCard padding="md" className="space-y-4">
          <SectionHeading
            index="6"
            title="AI 面试机评与终试视频三环节书签"
            hint="仅作只读展示，便于审批与带教协同回看；视频链接仅支持可访问的网页地址。"
          />

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="surface-subtle min-w-0 space-y-2.5 rounded-xl border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold">AI 面试机评</p>
                <StatusBadge
                  label={aiPresent ? "已补录" : "待补充"}
                  tone={aiPresent ? "success" : "neutral"}
                />
              </div>
              {aiPresent && ai ? (
                <div className="space-y-2.5">
                  {aiScores.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {aiScores.map((score) => (
                        <div
                          key={score.label}
                          className="rounded-lg border border-(--border-subtle) bg-(--surface-card) px-2.5 py-2"
                        >
                          <p className="text-[11px] font-semibold text-secondary">
                            {score.label}
                          </p>
                          <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                            {fmtScore(score.value)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  {(aiRecommendation || ai.stabilityFlag) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {aiRecommendation && (
                        <StatusBadge
                          label={`机评建议：${aiRecommendation}`}
                          tone={aiRecommendationTone(aiRecommendation)}
                        />
                      )}
                      {ai.stabilityFlag && (
                        <StatusBadge label="稳定性待确认" tone="warm" />
                      )}
                    </div>
                  )}
                  {ai.stabilityFlag && aiStabilityNote && (
                    <p className="wrap-anywhere text-xs leading-5 text-secondary">
                      稳定性提示：{aiStabilityNote}
                    </p>
                  )}
                  {aiStrengths && (
                    <div>
                      <p className="text-xs font-semibold">机评优势</p>
                      <p className="mt-0.5 wrap-anywhere text-xs leading-5 text-secondary">
                        {aiStrengths}
                      </p>
                    </div>
                  )}
                  {aiWatchSummary && (
                    <div>
                      <p className="text-xs font-semibold">机评关注点</p>
                      <p className="mt-0.5 wrap-anywhere text-xs leading-5 text-secondary">
                        {aiWatchSummary}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="wrap-anywhere text-xs leading-5 text-secondary">
                  暂未补录 AI 面试机评。
                  {onOpenExtrasDrawer ? "可点击右上方「补录扩展评价」补充。" : ""}
                </p>
              )}
            </div>

            <div className="surface-subtle min-w-0 space-y-2.5 rounded-xl border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold">终试视频三环节审核</p>
                <StatusBadge
                  label={videoPresent ? "已补录" : "待补充"}
                  tone={videoPresent ? "success" : "neutral"}
                />
              </div>
              {videoPresent && video ? (
                <div className="space-y-2.5">
                  {(videoLessonTitle || videoDurationText) && (
                    <p className="wrap-anywhere text-xs font-semibold text-secondary">
                      {[videoLessonTitle, videoDurationText]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  {safeVideoUrl ? (
                    <a
                      href={safeVideoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2"
                    >
                      <Link2 aria-hidden="true" className="size-3.5" />
                      打开完整终试视频
                    </a>
                  ) : (
                    <p className="text-xs text-secondary">
                      {video.videoUrl
                        ? "视频链接格式不受支持，当前仅展示书签记录。"
                        : "尚未填写完整视频链接。"}
                    </p>
                  )}
                  {videoOverallSummary && (
                    <p className="wrap-anywhere text-xs leading-5 text-secondary">
                      {videoOverallSummary}
                    </p>
                  )}
                  <div className="space-y-2">
                    {SEGMENT_ORDER.map((kind) => {
                      const segment = videoSegmentsByKind.get(kind);
                      const clipUrl = safeHttpUrl(segment?.clipUrl);
                      const segStart = sanitizeBriefText(segment?.startTime, 20);
                      const segEnd = sanitizeBriefText(segment?.endTime, 20);
                      const segContent = sanitizeBriefText(segment?.contentSummary, 240);
                      const segStrengths = sanitizeBriefText(segment?.strengths, 220);
                      const segFocusWatch = sanitizeBriefText(segment?.focusWatch, 220);
                      return (
                        <div
                          key={kind}
                          className="rounded-lg border border-(--border-subtle) bg-(--surface-card) p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <p className="flex items-center gap-1.5 text-xs font-bold">
                              <Flag aria-hidden="true" className="size-3.5" />
                              <span>{kind}</span>
                              {segment && (segStart || segEnd) && (
                                <span className="font-normal text-secondary">
                                  {segStart || "--:--"}–{segEnd || "--:--"}
                                </span>
                              )}
                            </p>
                            {segment?.missingSegment ? (
                              <StatusBadge label="本场未呈现" tone="neutral" />
                            ) : clipUrl ? (
                              <a
                                href={clipUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-brand inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2"
                              >
                                <Link2 aria-hidden="true" className="size-3" />
                                打开片段
                              </a>
                            ) : null}
                          </div>
                          {segment ? (
                            <div className="mt-1 space-y-1 text-xs leading-5 text-secondary">
                              {segContent && (
                                <p className="wrap-anywhere">
                                  内容：{segContent}
                                </p>
                              )}
                              {segStrengths && (
                                <p className="wrap-anywhere">
                                  亮点：{segStrengths}
                                </p>
                              )}
                              {segFocusWatch && (
                                <p className="wrap-anywhere">
                                  关注：{segFocusWatch}
                                </p>
                              )}
                              {!segContent &&
                                !segStrengths &&
                                !segFocusWatch &&
                                !segment.missingSegment && (
                                  <p>该环节已记录书签，暂无文字摘要。</p>
                                )}
                            </div>
                          ) : (
                            <p className="mt-1 text-xs text-secondary">
                              暂无该环节书签记录。
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="wrap-anywhere text-xs leading-5 text-secondary">
                  暂未补录终试视频三环节审核。
                  {onOpenExtrasDrawer ? "可点击右上方「补录扩展评价」补充。" : ""}
                </p>
              )}
            </div>
          </div>
        </BentoCard>

        <BentoCard padding="md" className="space-y-4">
          <SectionHeading
            index="7"
            title="后续行动清单"
            hint="按「录用前待核实 → 入职第 1–4 周带教重点 → 转正重点核验」衔接推进。"
          />

          {checkError && (
            <div
              role="alert"
              className="surface-danger-soft flex items-start gap-2 rounded-xl border p-3 text-sm font-medium"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="wrap-anywhere">{checkError}</span>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck aria-hidden="true" className="size-4 text-brand" />
              <h4 className="text-sm font-bold">录用前待核实</h4>
              <span className="text-xs text-secondary">
                已完成 {checks.filter((item) => item.done).length}/{checks.length}
              </span>
            </div>
            <div className="space-y-2">
              {checks.map((item) => {
                const pending = pendingCheckIds.includes(item.id);
                const interactive = Boolean(onTogglePreOfferCheck);
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="checkbox"
                    aria-checked={item.done}
                    disabled={!interactive || pending || pendingCheckIds.length > 0}
                    onClick={() => void handleToggleCheck(item)}
                    className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors disabled:opacity-75 ${
                      item.done
                        ? "surface-growth-soft"
                        : "surface-subtle hover:border-(--brand-soft-border)"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border ${
                        item.done
                          ? "border-(--brand-color) bg-(--brand-soft)"
                          : "border-(--border-strong) bg-(--surface-card)"
                      }`}
                    >
                      {item.done && (
                        <Check aria-hidden="true" className="size-3.5 text-brand" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge label={item.category} tone="neutral" />
                        <span
                          className={`wrap-anywhere text-sm font-semibold ${
                            item.done ? "text-secondary line-through" : ""
                          }`}
                        >
                          {item.title}
                        </span>
                      </span>
                      {item.note && (
                        <span className="wrap-anywhere block text-xs leading-5 text-secondary">
                          {item.note}
                        </span>
                      )}
                      {pending && (
                        <span className="block text-[11px] text-secondary">
                          正在保存…
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="surface-subtle min-w-0 space-y-2 rounded-xl border p-3">
              <h4 className="text-sm font-bold">入职第 1–4 周带教重点</h4>
              <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-5 text-secondary">
                {brief.actionClosure.first4WeeksCoaching.map((item, index) => (
                  <li key={`${index}-${item}`} className="wrap-anywhere">
                    {item}
                  </li>
                ))}
              </ol>
            </div>
            <div className="surface-subtle min-w-0 space-y-2 rounded-xl border p-3">
              <h4 className="text-sm font-bold">转正重点核验</h4>
              <ul className="space-y-1.5 text-xs leading-5 text-secondary">
                {brief.actionClosure.regularizationCriteria.map((item, index) => (
                  <li key={`${index}-${item}`} className="flex items-start gap-1.5">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 inline-block size-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: "var(--brand-color)" }}
                    />
                    <span className="wrap-anywhere">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </BentoCard>
    </>
  );

  return (
    <>
      <ModalPortal open={open} onClose={onClose} maxWidth="max-w-4xl">
        <style>{PRINT_STYLES}</style>
        <div className="max-h-[85vh] space-y-4 overflow-y-auto pr-0.5 text-(--page-text)">
          {headerBanner}
          {printError && (
            <div
              role="alert"
              className="surface-danger-soft flex items-start gap-2 rounded-xl border p-3 text-sm font-medium"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="wrap-anywhere">{printError}</span>
            </div>
          )}
          {reportSections}
        </div>
      </ModalPortal>
      {portalMounted &&
        open &&
        createPortal(
          <div className="candidate-eval-brief-print-portal hidden space-y-4 text-(--page-text)">
            {headerBanner}
            {reportSections}
          </div>,
          document.body
        )}
    </>
  );
}
