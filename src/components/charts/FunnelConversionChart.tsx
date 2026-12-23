"use client";

import React, { useEffect, useMemo, useState } from "react";
import { InfoTip, SegmentedTabs } from "@/components/ui/Primitives";
import {
  ChartEmptyCard,
  chartContainerClass,
  chartInnerCardClass,
  formatChartPct,
} from "./ChartTheme";

export type FunnelUnitKey = "unique_teachers" | "active_enrollments" | "training_rounds";

const UNIT_OPTIONS: ReadonlyArray<{ value: FunnelUnitKey; label: string }> = [
  { value: "unique_teachers", label: "去重人数" },
  { value: "active_enrollments", label: "有效报名" },
  { value: "training_rounds", label: "培训轮次" },
];

const FUNNEL_TIER_FILLS: readonly string[] = [
  "var(--brand-strong)",
  "var(--chart-primary)",
  "color-mix(in oklab, var(--chart-primary) 78%, var(--chart-primary-light))",
  "var(--chart-primary-light)",
  "var(--growth-color)",
];

export type FunnelStageDatum = {
  key?: string;
  label: string;
  count: number;
  byUnit?: Partial<Record<FunnelUnitKey, number>>;
};

export type FunnelUnitDetail = {
  stages: ReadonlyArray<{ key?: string; label: string; count: number }>;
  conversions?: ReadonlyArray<{
    key: string;
    label: string;
    rate: number | null;
    numerator: number;
    denominator: number;
  }>;
  withdrawn?: number;
};

export type FunnelChartData = {
  unit?: FunnelUnitKey;
  stages?: ReadonlyArray<FunnelStageDatum>;
  byUnit?: Partial<Record<FunnelUnitKey, FunnelUnitDetail>>;
  withdrawn?:
    | number
    | {
        count?: number;
        byUnit?: Partial<Record<FunnelUnitKey, number>>;
      };
  withdrawnCount?: number;
};

export type FunnelConversionChartProps = {
  funnel?: FunnelChartData | null;
  /** 与 funnel 等价的别名，方便直接传入接口返回的漏斗数据。 */
  data?: FunnelChartData | null;
  /** 受控计数方式；不传时由组件内部切换。 */
  unit?: FunnelUnitKey;
  onUnitChange?: (unit: FunnelUnitKey) => void;
  title?: string;
  className?: string;
};

type FunnelRow = {
  key: string;
  label: string;
  count: number;
};

function resolveWithdrawn(funnel: FunnelChartData | null | undefined, unit: FunnelUnitKey): number {
  if (!funnel) return 0;
  const withdrawn = funnel.withdrawn;
  if (typeof withdrawn === "number") return withdrawn;
  const byUnit = withdrawn?.byUnit?.[unit];
  if (typeof byUnit === "number") {
    return byUnit;
  }
  if (typeof withdrawn?.count === "number") return withdrawn.count;
  if (typeof funnel.withdrawnCount === "number") return funnel.withdrawnCount;
  return 0;
}

export function FunnelConversionChart({
  funnel,
  data,
  unit,
  onUnitChange,
  title = "招聘与培训转化漏斗",
  className = "",
}: FunnelConversionChartProps) {
  const source = funnel ?? data ?? null;
  const [innerUnit, setInnerUnit] = useState<FunnelUnitKey>(unit ?? source?.unit ?? "unique_teachers");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    if (unit) setInnerUnit(unit);
  }, [unit]);

  useEffect(() => {
    if (!unit && source?.unit) setInnerUnit(source.unit);
  }, [source?.unit, unit]);

  const activeUnit = unit ?? innerUnit;

  const changeUnit = (next: FunnelUnitKey) => {
    if (!unit) setInnerUnit(next);
    setActiveIndex(null);
    onUnitChange?.(next);
  };

  const rows = useMemo<FunnelRow[]>(() => {
    if (!source) return [];
    const detailStages = source.byUnit?.[activeUnit]?.stages;
    if (Array.isArray(detailStages) && detailStages.length > 0) {
      return detailStages.map((stage, index) => ({
        key: stage.key ?? `${stage.label}-${index}`,
        label: stage.label,
        count: Number.isFinite(stage.count) ? Math.max(0, stage.count) : 0,
      }));
    }
    const stages = Array.isArray(source.stages) ? source.stages : [];
    return stages.map((stage, index) => {
      const fromUnit = stage.byUnit?.[activeUnit];
      const raw =
        typeof fromUnit === "number" && Number.isFinite(fromUnit)
          ? fromUnit
          : Number.isFinite(stage.count)
            ? stage.count
            : 0;
      return {
        key: stage.key ?? `${stage.label}-${index}`,
        label: stage.label,
        count: Math.max(0, raw),
      };
    });
  }, [source, activeUnit]);

  const withdrawn = resolveWithdrawn(source, activeUnit);

  const { maxCount, firstCount, stepRates, geometry } = useMemo(() => {
    const max = rows.reduce((acc, row) => (row.count > acc ? row.count : acc), 0);
    const first = rows[0]?.count ?? 0;
    const rates = rows.map((row, index) => {
      if (index === 0) return null;
      const previous = rows[index - 1]?.count ?? 0;
      if (!Number.isFinite(previous) || previous <= 0) return null;
      const rate = Number(((row.count / previous) * 100).toFixed(1));
      return Number.isFinite(rate) ? rate : null;
    });
    const topPcts = rows.map((row, index) => {
      if (max <= 0) return Math.max(28, 72 - index * 10);
      if (row.count <= 0) return 22;
      return 24 + (Math.min(row.count, max) / max) * 76;
    });
    const geo = rows.map((_, index) => {
      const topPct = topPcts[index];
      const bottomPct =
        index < rows.length - 1
          ? topPcts[index + 1]
          : Math.max(18, topPct * 0.86);
      const topHalf = (topPct / 100) * 200;
      const botHalf = (bottomPct / 100) * 200;
      return {
        topPct,
        points: `${(200 - topHalf).toFixed(2)},1 ${(200 + topHalf).toFixed(2)},1 ${(200 + botHalf).toFixed(2)},43 ${(200 - botHalf).toFixed(2)},43`,
      };
    });
    return { maxCount: max, firstCount: first, stepRates: rates, geometry: geo };
  }, [rows]);

  return (
    <section
      className={`${chartContainerClass} ${className}`}
      aria-label={title}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
          <InfoTip
            label="漏斗统计说明"
            content="按签培、入培、出池、入职、稳定展示各环节人数；支持切换去重人数、有效报名、培训轮次，零分母环节显示「—」。"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-(--warm-text)">
            已放弃入职 <b className="ml-1 tabular-nums">{withdrawn}</b> 人
          </span>
          <SegmentedTabs<FunnelUnitKey>
            size="sm"
            ariaLabel="招聘漏斗统计方式"
            value={activeUnit}
            onChange={changeUnit}
            options={UNIT_OPTIONS.map((option) => ({ ...option }))}
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <ChartEmptyCard
          title="暂无可展示的招聘漏斗"
          description="有签培、入培、入职或留存记录后，这里会显示各环节人数与衔接情况。"
        />
      ) : (
        <>
          <div
            className="mx-auto flex w-full max-w-2xl flex-col gap-1 py-1"
            onMouseLeave={() => setActiveIndex(null)}
          >
            {rows.map((row, index) => {
              const isEmpty = row.count <= 0;
              const isActive = activeIndex === index;
              const fill = isEmpty
                ? "var(--surface-subtle)"
                : FUNNEL_TIER_FILLS[index % FUNNEL_TIER_FILLS.length];
              const overallPct =
                firstCount > 0 ? formatChartPct((row.count / firstCount) * 100) : "—";
              const prevLabel = index > 0 ? rows[index - 1].label : "";
              const stepRateText =
                index === 0
                  ? firstCount > 0
                    ? "基准 100%"
                    : "基准 —"
                  : `↓ ${formatChartPct(stepRates[index])}`;

              return (
                <div
                  key={row.key}
                  tabIndex={0}
                  onMouseEnter={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                  onBlur={() => setActiveIndex(null)}
                  aria-label={`${row.label} ${row.count} 人${index === 0 ? "" : `，${prevLabel}到${row.label}转化率 ${formatChartPct(stepRates[index])}`}`}
                  className="group grid grid-cols-[54px_minmax(0,1fr)_74px] items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-(--brand-color) sm:grid-cols-[72px_minmax(0,1fr)_96px]"
                >
                  <div className="truncate text-right text-xs font-semibold text-(--page-text) sm:text-sm">
                    {row.label}
                  </div>

                  <div className="relative flex h-11 w-full items-center justify-center">
                    <svg
                      viewBox="0 0 400 44"
                      preserveAspectRatio="none"
                      aria-hidden
                      className={`h-full w-full transition-opacity duration-150 ${
                        activeIndex !== null && !isActive ? "opacity-75" : "opacity-100"
                      }`}
                    >
                      <polygon
                        points={geometry[index].points}
                        fill={fill}
                        stroke={
                          isActive
                            ? "var(--page-text)"
                            : isEmpty
                              ? "var(--border-strong)"
                              : "none"
                        }
                        strokeWidth={isActive ? 2 : isEmpty ? 1.5 : 0}
                        strokeDasharray={isEmpty && !isActive ? "4 3" : undefined}
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                    <span
                      className={`pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 px-2 text-xs font-bold tabular-nums sm:text-sm ${
                        isEmpty || (maxCount > 0 && geometry[index].topPct < 24)
                          ? "text-secondary"
                          : "text-(--surface-card)"
                      }`}
                    >
                      <span>{row.count} 人</span>
                      {index > 0 && firstCount > 0 && (
                        <span className="hidden text-[11px] font-medium opacity-90 sm:inline">
                          · {overallPct}
                        </span>
                      )}
                    </span>
                  </div>

                  <div
                    title={index === 0 ? "首环节基准" : `${prevLabel} → ${row.label} 转化率`}
                    className={`truncate text-left text-[11px] font-semibold tabular-nums sm:text-xs ${
                      index === 0
                        ? "text-muted"
                        : isActive
                          ? "text-brand"
                          : "text-secondary"
                    }`}
                  >
                    {stepRateText}
                  </div>
                </div>
              );
            })}
          </div>

          <div className={`${chartInnerCardClass} grid grid-cols-2 gap-2 sm:grid-cols-4`}>
            {rows.slice(1).map((row, offset) => {
              const index = offset + 1;
              const previous = rows[index - 1];
              const rate = stepRates[index];
              const highlighted = activeIndex === index || activeIndex === index - 1;
              return (
                <div
                  key={`${previous.key}-${row.key}`}
                  className={`min-w-0 rounded-lg px-2 py-1.5 transition-colors ${
                    highlighted
                      ? "bg-(--brand-soft) ring-1 ring-(--brand-soft-border)"
                      : ""
                  }`}
                >
                  <div className="text-[11px] leading-4 text-secondary wrap-anywhere">
                    {previous.label} → {row.label}
                  </div>
                  <div className="mt-0.5 text-sm font-extrabold text-brand tabular-nums">
                    {formatChartPct(rate)}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
