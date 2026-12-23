"use client";

import React from "react";
import { InfoTip } from "./Primitives";

export type CompactStatTone = "default" | "brand" | "success" | "warm" | "danger";

export type CompactStatItem = {
  key?: string;
  label: string;
  value: React.ReactNode;
  unit?: string;
  delta?: string;
  deltaTone?: CompactStatTone;
  tone?: CompactStatTone;
  infoTip?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
};

export type CompactStatStripProps = {
  items: readonly CompactStatItem[];
  ariaLabel?: string;
  className?: string;
};

const VALUE_TONE_CLASS: Record<CompactStatTone, string> = {
  default: "text-(--page-text)",
  brand: "text-brand",
  success: "text-(--growth-text)",
  warm: "text-(--warm-text)",
  danger: "text-(--danger-text)",
};

const DELTA_TONE_CLASS: Record<CompactStatTone, string> = {
  default: "surface-subtle text-secondary",
  brand: "surface-brand-soft",
  success: "surface-growth-soft",
  warm: "surface-warm-soft",
  danger: "surface-danger-soft",
};

const GRID_COLS_BY_COUNT: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5",
};

/**
 * 单行紧凑 KPI 条（最多 5 项）：
 * 每项仅保留「指标名 + 可选 ? 说明图标 + 数值 + 可选同比/状态 Tag」，严禁堆砌文字解释。
 */
export function CompactStatStrip({
  items,
  ariaLabel = "核心指标",
  className = "",
}: CompactStatStripProps) {
  const safeItems = items.slice(0, 5);
  const gridClass = GRID_COLS_BY_COUNT[safeItems.length] ?? "grid-cols-2 lg:grid-cols-4";

  return (
    <section
      aria-label={ariaLabel}
      className={`grid min-w-0 divide-y divide-(--border-subtle) overflow-hidden rounded-xl border border-(--border-subtle) bg-(--surface-card) sm:divide-x sm:divide-y-0 ${gridClass} ${className}`}
    >
      {safeItems.map((item, idx) => {
        const key = item.key ?? `${item.label}-${idx}`;
        const valueClass = VALUE_TONE_CLASS[item.tone ?? "brand"];
        const deltaClass = DELTA_TONE_CLASS[item.deltaTone ?? "default"];
        const content = (
          <>
            <div className="flex min-w-0 items-center justify-between gap-1">
              <span className="truncate text-[11px] font-semibold text-secondary">
                {item.label}
              </span>
              {item.infoTip != null && (
                <InfoTip
                  content={item.infoTip}
                  label={`${item.label}说明`}
                  className="shrink-0"
                />
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
              <span className={`text-xl font-extrabold leading-none tabular-nums ${valueClass}`}>
                {item.value}
              </span>
              {item.unit && (
                <span className="text-[11px] font-medium text-muted">{item.unit}</span>
              )}
              {item.delta && (
                <span
                  className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${deltaClass}`}
                >
                  {item.delta}
                </span>
              )}
            </div>
          </>
        );

        if (item.onClick) {
          return (
            <button
              key={key}
              type="button"
              aria-pressed={item.active}
              onClick={item.onClick}
              className={`min-w-0 cursor-pointer px-3.5 py-2.5 text-left transition-colors hover:bg-(--surface-hover) ${
                item.active ? "bg-(--brand-soft)" : ""
              }`}
            >
              {content}
            </button>
          );
        }

        return (
          <div key={key} className="min-w-0 px-3.5 py-2.5">
            {content}
          </div>
        );
      })}
    </section>
  );
}
