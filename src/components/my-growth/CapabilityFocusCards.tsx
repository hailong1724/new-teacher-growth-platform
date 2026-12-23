"use client";

import React from "react";
import { Eye, Sparkles, Target } from "lucide-react";
import { BentoCard } from "@/components/ui/Primitives";
import type { PublicRehearsalGrowthDTO } from "@/lib/rehearsal-public-map";

type CapabilityFocusCardsProps = {
  publicGrowth?: PublicRehearsalGrowthDTO | null;
  strengths?: readonly string[] | null;
  focus?: readonly string[] | null;
  className?: string;
};

function normalizeDimensions(input: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(input)) return [];
  const cleaned = input
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  return Array.from(new Set(cleaned));
}

/**
 * 并列展示服务端归集的定性能力名称（仅文字标签，不含任何分值）。
 */
export function CapabilityFocusCards({
  publicGrowth,
  strengths,
  focus,
  className = "",
}: CapabilityFocusCardsProps) {
  const strengthList = normalizeDimensions(
    strengths ?? publicGrowth?.strengthDimensions ?? []
  );
  const focusList = normalizeDimensions(focus ?? publicGrowth?.focusDimensions ?? []);
  const empty = strengthList.length === 0 && focusList.length === 0;

  return (
    <section
      aria-label="近期亮点与下阶段一起练"
      className={`min-w-0 space-y-3 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold">近期亮点与下阶段一起练</h2>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            根据最近的磨课表现自动整理，只列方向，不打分。
          </p>
        </div>
        <span className="surface-brand-soft inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold">
          <Eye className="size-3" aria-hidden="true" /> 你和导师可见
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <BentoCard
          as="article"
          ariaLabel="近期亮点"
          tone="growth"
          className="min-w-0 space-y-3"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="size-4 text-(--growth-color)" aria-hidden="true" />
            近期亮点
          </h3>
          {strengthList.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {strengthList.map((item) => (
                <li
                  key={item}
                  className="surface-growth-soft max-w-full rounded-full border px-3 py-1 text-xs font-semibold wrap-anywhere"
                >
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs leading-5 text-secondary">
              亮点还在慢慢被发现，继续保持现在的练习节奏就好。
            </p>
          )}
        </BentoCard>

        <BentoCard
          as="article"
          ariaLabel="下阶段一起练"
          tone="brand"
          className="min-w-0 space-y-3"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Target className="size-4 text-brand" aria-hidden="true" />
            下阶段一起练
          </h3>
          {focusList.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {focusList.map((item) => (
                <li
                  key={item}
                  className="surface-brand-soft max-w-full rounded-full border px-3 py-1 text-xs font-semibold wrap-anywhere"
                >
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs leading-5 text-secondary">
              下一次磨课后，这里会整理出可以一起练的小目标。
            </p>
          )}
        </BentoCard>
      </div>

      {empty && (
        <p className="surface-subtle rounded-xl border p-3 text-xs leading-5 text-secondary">
          完成几次磨课后，这里会自动整理你的亮点与小目标。
        </p>
      )}
    </section>
  );
}
