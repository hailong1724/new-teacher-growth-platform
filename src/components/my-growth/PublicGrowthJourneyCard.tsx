"use client";

import React from "react";
import { Eye, Sparkles } from "lucide-react";
import { DiscreteGrowthStepChart } from "@/components/charts/DiscreteGrowthStepChart";
import { BentoCard, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import type { PublicRehearsalGrowthDTO } from "@/lib/rehearsal-public-map";

type PublicGrowthJourneyCardProps = {
  publicGrowth?: PublicRehearsalGrowthDTO | null;
  className?: string;
};

/**
 * 新师端 A1 成长阶段卡：只展示 4 档定性成长阶梯与阶段标签，
 * 不展示任何单次磨课裸分、得分率或内部评分。
 */
export function PublicGrowthJourneyCard({
  publicGrowth,
  className = "",
}: PublicGrowthJourneyCardProps) {
  const visible = Boolean(publicGrowth && publicGrowth.visible !== false);

  if (!visible || !publicGrowth) {
    return (
      <BentoCard
        as="section"
        ariaLabel="我的成长阶段"
        className={`min-w-0 space-y-3 ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="size-4 text-brand" aria-hidden="true" />
            我的成长阶段
          </h2>
          <span className="surface-brand-soft inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold">
            <Eye className="size-3" aria-hidden="true" /> 你和导师可见
          </span>
        </div>
        <p className="text-xs leading-5 text-secondary">
          每一次磨课和练习，都在慢慢积累成属于你的课堂节奏。
        </p>
        <EmptyState
          illustration="garden"
          compact
          title="成长阶梯正在准备中"
          description={
            publicGrowth?.encouragementNote ||
            "等成长记录准备好后，这里会用 4 档成长阶段陪你一起看见进步。"
          }
        />
      </BentoCard>
    );
  }

  // 严格白名单映射：只取日期、展示标签与 4 档阶段序号，绝不透传任何评分字段。
  const steps = Array.isArray(publicGrowth.steps)
    ? publicGrowth.steps.map((step) => ({
        date: String(step.date ?? "").trim(),
        label: String(step.label ?? "").trim(),
        tier: step.tier,
        tierLabel: step.tierLabel,
      }))
    : [];

  const currentTierLabel =
    typeof publicGrowth.currentTierLabel === "string" && publicGrowth.currentTierLabel.trim()
      ? publicGrowth.currentTierLabel.trim()
      : "";
  const progressTag =
    typeof publicGrowth.progressTag === "string" && publicGrowth.progressTag.trim()
      ? publicGrowth.progressTag.trim()
      : "";
  const encouragementNote =
    typeof publicGrowth.encouragementNote === "string" && publicGrowth.encouragementNote.trim()
      ? publicGrowth.encouragementNote.trim()
      : "按自己的节奏往前走，每一次练习都在让你更从容。";

  return (
    <BentoCard
      as="section"
      ariaLabel="我的成长阶段"
      className={`min-w-0 space-y-3 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="size-4 text-brand" aria-hidden="true" />
            我的成长阶段
          </h2>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            用 4 档成长阶段，看见每次磨课后的变化；有起伏也没关系。
          </p>
        </div>
        <span className="surface-brand-soft inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold">
          <Eye className="size-3" aria-hidden="true" /> 你和导师可见
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {currentTierLabel && (
          <StatusBadge label={`当前阶段：${currentTierLabel}`} tone="success" />
        )}
        {progressTag && <StatusBadge label={progressTag} tone="brand" />}
      </div>

      <p className="surface-warm-soft rounded-xl border p-3 text-xs leading-5">
        {encouragementNote}
      </p>

      <DiscreteGrowthStepChart
        steps={steps}
        title="我的成长阶梯"
        description="纵向只显示 4 档成长阶段，不展示内部评分；每一次练习都算数。"
      />
    </BentoCard>
  );
}
