"use client";

import React, { useMemo } from "react";
import { CheckCircle2, Sparkles, Target } from "lucide-react";
import { BentoCard, StatusBadge } from "@/components/ui/Primitives";
import {
  buildTeacherGrowthBoard,
  type GrowthDimensionTone,
  type TeacherGrowthBoardAudience,
  type TeacherGrowthBoardInput,
} from "@/lib/teacher-growth-board";

type BadgeTone = "success" | "brand" | "warm" | "danger" | "neutral";

const TONE_TO_BADGE: Record<GrowthDimensionTone, BadgeTone> = {
  growth: "success",
  brand: "brand",
  warm: "warm",
  danger: "danger",
  neutral: "neutral",
};

const DIMENSION_ACCENT: Record<GrowthDimensionTone, string> = {
  growth: "border-t-2 border-t-(--growth-color)",
  brand: "border-t-2 border-t-(--brand-color)",
  warm: "border-t-2 border-t-(--warm-color)",
  danger: "border-t-2 border-t-(--danger-color)",
  neutral: "border-t-2 border-t-(--border-strong)",
};

export function TeacherGrowthBoard({
  teacher,
  audience,
  className = "",
}: {
  teacher: TeacherGrowthBoardInput;
  audience: TeacherGrowthBoardAudience;
  className?: string;
}) {
  const board = useMemo(() => buildTeacherGrowthBoard(teacher, audience), [teacher, audience]);

  return (
    <BentoCard
      as="section"
      ariaLabel="教师成长看板与能力评估"
      padding="md"
      className={`min-w-0 space-y-5 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-3">
        <div className="min-w-0 space-y-1">
          <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-(--page-text)">
            <Sparkles className="size-5 shrink-0 text-(--brand-color)" aria-hidden="true" />
            <span>成长路线与能力反馈</span>
          </h2>
          <p className="wrap-anywhere text-xs leading-5 text-secondary">
            {audience === "teacher"
              ? `记录你在每一阶段的进步与课堂收获 · 当前处于「${board.stageLabel}」`
              : `汇总已录入的课堂评定与带教反馈 · 当前处于「${board.stageLabel}」`}
          </p>
        </div>
        <StatusBadge
          tone={audience === "teacher" ? "success" : "brand"}
          label={board.stageLabel}
          className="max-w-full whitespace-normal wrap-anywhere"
        />
      </div>

      {/* 成长路线与阶段目标：清爽白底细线 */}
      <section aria-label="当前成长目标与转正里程碑" className="min-w-0 space-y-3">
        <div className="report-callout report-callout-brand flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-brand">当前成长目标</div>
            <p className="mt-0.5 wrap-anywhere text-sm font-bold leading-relaxed text-(--page-text)">
              {board.journeyGoal}
            </p>
          </div>
        </div>
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {board.regularizationChecklist.map((step, index) => (
            <li
              key={step.key}
              aria-current={step.current ? "step" : undefined}
              className={`min-w-0 rounded-xl border bg-(--surface-card) p-3 ${
                step.done
                  ? "border-(--growth-border) border-t-2 border-t-(--growth-color)"
                  : step.current
                    ? "border-(--brand-color) border-t-2 border-t-(--brand-color)"
                    : "border-(--border-subtle) text-muted"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-(--page-text)">
                {step.done ? (
                  <CheckCircle2 className="size-3.5 shrink-0 text-(--growth-color)" aria-hidden="true" />
                ) : (
                  <span
                    aria-hidden="true"
                    className={`grid size-4 shrink-0 place-items-center rounded-full text-[10px] tabular-nums ${
                      step.current
                        ? "bg-(--brand-color) text-white"
                        : "border border-(--border-strong) text-secondary"
                    }`}
                  >
                    {index + 1}
                  </span>
                )}
                <span className="min-w-0 wrap-anywhere">{step.label}</span>
              </div>
              <p className="mt-1.5 wrap-anywhere text-[11px] leading-4 text-secondary">{step.hint}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* 4 维能力评估 */}
      <section aria-label="能力评估" className="min-w-0 space-y-2.5">
        <h3 className="text-sm font-extrabold text-(--page-text)">核心能力评估</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {board.dimensions.map((dimension) => (
            <div
              key={dimension.label}
              className={`min-w-0 rounded-xl border border-(--border-subtle) bg-(--surface-card) p-3.5 ${DIMENSION_ACCENT[dimension.tone]}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="min-w-0 wrap-anywhere text-sm font-extrabold text-(--page-text)">
                  {dimension.label}
                </span>
                <StatusBadge
                  tone={TONE_TO_BADGE[dimension.tone]}
                  label={dimension.hasEvidence ? dimension.ratingText : "待评定"}
                  className="max-w-full whitespace-normal wrap-anywhere"
                />
              </div>
              <p className="mt-2 wrap-anywhere text-xs leading-5 text-secondary">
                {dimension.hasEvidence
                  ? dimension.detail
                  : "完成对应环节或带教观察后，这里会更新你的真实评定。"}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 亮点与近期打磨方向 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section
          aria-label="已展现亮点"
          className="report-callout report-callout-growth min-w-0 space-y-2.5"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-(--growth-color)" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-(--page-text)">已展现亮点</h3>
          </div>
          {board.strengths.length > 0 ? (
            <ul className="space-y-1.5">
              {board.strengths.map((item) => (
                <li key={item} className="flex min-w-0 gap-2 text-xs leading-6 text-(--page-text) sm:text-sm">
                  <CheckCircle2
                    className="mt-1 size-4 shrink-0 text-(--growth-color)"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 wrap-anywhere">{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs leading-5 text-secondary">
              收到试讲或导师带教反馈后，你在课堂上的闪光点会整理在这里。
            </p>
          )}
        </section>

        <section
          aria-label="当前重点提升"
          className="report-callout report-callout-warm min-w-0 space-y-2.5"
        >
          <div className="flex items-center gap-2">
            <Target className="size-4 shrink-0 text-(--warm-color)" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-(--page-text)">近期重点提升</h3>
          </div>
          {board.focusGaps.length > 0 ? (
            <ul className="space-y-1.5">
              {board.focusGaps.map((item) => (
                <li key={item} className="flex min-w-0 gap-2 text-xs leading-6 text-(--page-text) sm:text-sm">
                  <span
                    aria-hidden="true"
                    className="mt-2 size-1.5 shrink-0 rounded-full bg-(--warm-color)"
                  />
                  <span className="min-w-0 wrap-anywhere">{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs leading-5 text-secondary">
              后续试讲或带教中的具体打磨建议，会同步列在这里供练习参考。
            </p>
          )}
        </section>
      </div>
    </BentoCard>
  );
}
