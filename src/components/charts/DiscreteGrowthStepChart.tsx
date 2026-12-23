"use client";

import React, { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartEmptyCard,
  chartAxisLine,
  chartAxisTick,
  chartContainerClass,
  chartPlotClass,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  useChartPalette,
} from "./ChartTheme";

export type GrowthStepTier = 1 | 2 | 3 | 4;
export type GrowthStepTierLabel = "起步探索" | "稳步进阶" | "流畅驾驭" | "示范标杆";

const TIER_LABELS: Record<GrowthStepTier, GrowthStepTierLabel> = {
  1: "起步探索",
  2: "稳步进阶",
  3: "流畅驾驭",
  4: "示范标杆",
};

const TIER_TICKS: readonly GrowthStepTier[] = [1, 2, 3, 4];

/**
 * 新师端成长阶梯数据：只包含日期、展示标签与 4 档成长阶段序号，
 * 不包含任何内部评分字段。
 */
export type DiscreteGrowthStepPoint = {
  date: string;
  label?: string;
  tier: GrowthStepTier;
  tierLabel?: GrowthStepTierLabel;
};

export type DiscreteGrowthStepChartProps = {
  steps?: readonly DiscreteGrowthStepPoint[] | null;
  /** 与 steps 等价的别名。 */
  data?: readonly DiscreteGrowthStepPoint[] | null;
  points?: readonly DiscreteGrowthStepPoint[] | null;
  title?: string;
  description?: string;
  className?: string;
};

type StepDatum = {
  date: string;
  label: string;
  tier: GrowthStepTier;
  tierLabel: GrowthStepTierLabel;
};

function normalizeTier(value: unknown): GrowthStepTier {
  if (value === 2 || value === 3 || value === 4) return value;
  return 1;
}

function tierLabelFor(tier: GrowthStepTier): GrowthStepTierLabel {
  return TIER_LABELS[tier];
}

export function DiscreteGrowthStepChart({
  steps,
  data: dataProp,
  points,
  title = "我的成长阶梯",
  description = "用 4 档成长阶段记录每次磨课的进步，不展示内部评分。",
  className = "",
}: DiscreteGrowthStepChartProps) {
  const palette = useChartPalette();
  const sourceSteps = steps ?? dataProp ?? points;

  const data = useMemo<StepDatum[]>(() => {
    if (!Array.isArray(sourceSteps)) return [];
    return sourceSteps
      .filter((step) => step && typeof step.date === "string" && step.date.trim())
      .map((step) => {
        const tier = normalizeTier(step.tier);
        const tierLabel = step.tierLabel ?? tierLabelFor(tier);
        const date = step.date.trim();
        return {
          date,
          label: step.label?.trim() || date,
          tier,
          tierLabel,
        };
      });
  }, [sourceSteps]);

  const latest = data[data.length - 1];

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-secondary">{description}</p>
        </div>
        {latest && (
          <span className="surface-growth-soft inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold">
            当前阶段
            <b className="ml-0.5">{latest.tierLabel}</b>
          </span>
        )}
      </div>

      {data.length === 0 ? (
        <ChartEmptyCard
          title="还没有成长阶梯记录"
          description="完成第一次磨课后，这里会用 4 档成长阶段陪你看到自己的进步。"
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-secondary">
            <span>纵向只显示 4 档成长阶段</span>
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="inline-block size-2.5 rounded-full"
                style={{ backgroundColor: palette.growth }}
              />
              每次磨课后的阶段位置
            </span>
          </div>
          <div className={`${chartPlotClass} h-60`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 12, right: 16, bottom: 4, left: 8 }}>
                <CartesianGrid
                  stroke={palette.grid}
                  strokeDasharray="3 3"
                  vertical={false}
                  horizontal
                />
                <XAxis
                  dataKey="label"
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={chartAxisLine(palette)}
                  interval="preserveStartEnd"
                  minTickGap={12}
                />
                <YAxis
                  type="number"
                  domain={[1, 4]}
                  ticks={[...TIER_TICKS]}
                  tickFormatter={(value: number | string) => {
                    const tier = normalizeTier(Number(value));
                    return tierLabelFor(tier);
                  }}
                  allowDecimals={false}
                  width={72}
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={chartTooltipStyle(palette)}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  labelFormatter={(label) => String(label)}
                  formatter={(value: number | string) => [
                    tierLabelFor(normalizeTier(Number(value))),
                    "成长阶段",
                  ]}
                />
                <Line
                  type="stepAfter"
                  dataKey="tier"
                  name="成长阶段"
                  stroke={palette.growth}
                  strokeWidth={2.5}
                  dot={{ r: 4, strokeWidth: 2, fill: palette.surface, stroke: palette.growth }}
                  activeDot={{ r: 6, strokeWidth: 2, fill: palette.growth }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TIER_TICKS.map((tier) => {
              const active = latest?.tier === tier;
              return (
                <div
                  key={tier}
                  className={`rounded-xl border px-2.5 py-2 text-xs ${
                    active
                      ? "surface-growth-soft border-(--growth-border) font-bold"
                      : "border-(--border-subtle) bg-(--surface-subtle) text-secondary"
                  }`}
                >
                  {tierLabelFor(tier)}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
