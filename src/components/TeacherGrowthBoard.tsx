"use client";

import React, { useMemo } from "react";
import { CheckCircle2, Sparkles, Target } from "lucide-react";
import { BentoCard, EmptyState, StatusBadge } from "@/components/ui/Primitives";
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

const DIMENSION_BOX: Record<GrowthDimensionTone, string> = {
  growth: "surface-growth-soft",
  brand: "surface-brand-soft",
  warm: "surface-warm-soft",
  danger: "surface-danger-soft",
  neutral: "surface-subtle border-dashed",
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
  const sources = board.dataSourcesLabel.split("、").filter(Boolean);

  return (
    <BentoCard
      as="section"
      ariaLabel="教师成长看板与能力评估"
      padding="md"
      className={`min-w-0 space-y-5 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-(--page-text)">
            <Sparkles className="size-5 shrink-0 text-(--brand-color)" aria-hidden="true" />
            <span>教师成长看板与能力评估</span>
          </h2>
          <p className="wrap-anywhere text-xs leading-5 text-secondary">
            {audience === "teacher"
              ? `结合个人成长轨迹与已公开反馈整理 · 当前阶段：${board.stageLabel}`
              : `依据导入评委表/带教记录自动生成 · 当前阶段：${board.stageLabel}`}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {sources.map((source) => (
              <span
                key={source}
                className="surface-subtle rounded-full border border-(--border-subtle) px-2 py-0.5 text-[11px] font-semibold text-secondary wrap-anywhere"
              >
                来源：{source}
              </span>
            ))}
          </div>
        </div>
        <StatusBadge
          tone={audience === "teacher" ? "success" : "brand"}
          label={
            audience === "teacher"
              ? "个人成长专属视图 · 聚焦亮点与转正目标"
              : "导入即得 · 能力评估与成长看板（部分内部维度仅团队可见）"
          }
          className="max-w-full whitespace-normal wrap-anywhere"
        />
      </div>

      <BentoCard
        as="section"
        ariaLabel="当前成长目标与转正里程碑"
        tone="subtle"
        padding="md"
        className="min-w-0 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-semibold text-brand">当前成长目标</div>
            <p className="wrap-anywhere text-sm font-bold leading-relaxed text-(--page-text)">
              {board.journeyGoal}
            </p>
          </div>
          <StatusBadge tone="brand" label={board.stageLabel} className="max-w-full whitespace-normal wrap-anywhere" />
        </div>
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {board.regularizationChecklist.map((step, index) => (
            <li
              key={step.key}
              aria-current={step.current ? "step" : undefined}
              className={`min-w-0 rounded-xl border p-3 ${
                step.done
                  ? "surface-growth-soft border-(--border-subtle)"
                  : step.current
                    ? "surface-brand-soft border-(--brand-color)"
                    : "surface-subtle border-(--border-subtle) text-muted"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold">
                {step.done ? (
                  <CheckCircle2 className="size-3.5 shrink-0 text-(--growth-color)" aria-hidden="true" />
                ) : (
                  <span
                    aria-hidden="true"
                    className={`grid size-4 shrink-0 place-items-center rounded-full text-[10px] tabular-nums ${
                      step.current ? "bg-(--brand-color) text-white" : "surface-subtle"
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
      </BentoCard>

      <section aria-label="能力评估" className="min-w-0 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-(--page-text)">能力评估</h3>
          <span className="text-[11px] text-muted">仅展示已录入的真实评定，缺失项如实标注</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {board.dimensions.map((dimension) => (
            <div
              key={dimension.label}
              className={`min-w-0 rounded-2xl border border-(--border-subtle) p-4 ${DIMENSION_BOX[dimension.tone]}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="min-w-0 wrap-anywhere text-sm font-extrabold text-(--page-text)">
                  {dimension.label}
                </span>
                <StatusBadge
                  tone={TONE_TO_BADGE[dimension.tone]}
                  label={dimension.ratingText}
                  className="max-w-full whitespace-normal wrap-anywhere"
                />
              </div>
              <p className="mt-2 wrap-anywhere text-xs leading-5 text-secondary">{dimension.detail}</p>
              <p className="mt-2 text-[11px] font-semibold text-muted">
                {dimension.hasEvidence ? "已录入真实评定" : "暂未录入"}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BentoCard
          as="section"
          ariaLabel="已展现亮点"
          tone="growth"
          padding="md"
          className="min-w-0 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-(--growth-color)" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-(--page-text)">已展现亮点</h3>
          </div>
          {board.strengths.length > 0 ? (
            <ul className="space-y-2">
              {board.strengths.map((item) => (
                <li key={item} className="flex min-w-0 gap-2 text-sm leading-6 text-(--page-text)">
                  <CheckCircle2
                    className="mt-1 size-4 shrink-0 text-(--growth-color)"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 wrap-anywhere">{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              illustration="garden"
              title="亮点会从反馈中自动沉淀"
              description="完成终试或带教反馈后，这里会自动汇总你的闪光点。"
            />
          )}
        </BentoCard>

        <BentoCard
          as="section"
          ariaLabel="当前重点提升"
          tone="warm"
          padding="md"
          className="min-w-0 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Target className="size-4 shrink-0 text-(--warm-color)" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-(--page-text)">
              当前重点提升（自身问题与练习方向）
            </h3>
          </div>
          {board.focusGaps.length > 0 ? (
            <ul className="space-y-2">
              {board.focusGaps.map((item) => (
                <li key={item} className="flex min-w-0 gap-2 text-sm leading-6 text-(--page-text)">
                  <span
                    aria-hidden="true"
                    className="mt-2 size-1.5 shrink-0 rounded-full bg-(--warm-color)"
                  />
                  <span className="min-w-0 wrap-anywhere">{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              illustration="compass"
              title="练习方向会随反馈逐步清晰"
              description="收到带教或课堂反馈后，这里会自动整理下一步的练习重点。"
            />
          )}
        </BentoCard>
      </div>
    </BentoCard>
  );
}
