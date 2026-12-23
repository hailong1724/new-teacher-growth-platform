"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SegmentedTabs } from "@/components/ui/Primitives";
import {
  ChartEmptyCard,
  chartAxisLine,
  chartAxisTick,
  chartContainerClass,
  chartInnerCardClass,
  chartPlotClass,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  formatChartPct,
  useChartPalette,
} from "./ChartTheme";

export type FunnelUnitKey = "unique_teachers" | "active_enrollments" | "training_rounds";

const UNIT_OPTIONS: ReadonlyArray<{ value: FunnelUnitKey; label: string }> = [
  { value: "unique_teachers", label: "去重人数" },
  { value: "active_enrollments", label: "有效报名" },
  { value: "training_rounds", label: "培训轮次" },
];

const UNIT_NAMES: Record<FunnelUnitKey, string> = {
  unique_teachers: "去重人数",
  active_enrollments: "有效报名",
  training_rounds: "培训轮次",
};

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
  const palette = useChartPalette();
  const source = funnel ?? data ?? null;
  const [innerUnit, setInnerUnit] = useState<FunnelUnitKey>(unit ?? source?.unit ?? "unique_teachers");

  useEffect(() => {
    if (unit) setInnerUnit(unit);
  }, [unit]);

  useEffect(() => {
    if (!unit && source?.unit) setInnerUnit(source.unit);
  }, [source?.unit, unit]);

  const activeUnit = unit ?? innerUnit;

  const changeUnit = (next: FunnelUnitKey) => {
    if (!unit) setInnerUnit(next);
    onUnitChange?.(next);
  };

  const rows = useMemo<FunnelRow[]>(() => {
    if (!source) return [];
    const detailStages = source.byUnit?.[activeUnit]?.stages;
    if (Array.isArray(detailStages) && detailStages.length > 0) {
      return detailStages.map((stage, index) => ({
        key: stage.key ?? `${stage.label}-${index}`,
        label: stage.label,
        count: Number.isFinite(stage.count) ? stage.count : 0,
      }));
    }
    const stages = Array.isArray(source.stages) ? source.stages : [];
    return stages.map((stage, index) => {
      const fromUnit = stage.byUnit?.[activeUnit];
      return {
        key: stage.key ?? `${stage.label}-${index}`,
        label: stage.label,
        count: typeof fromUnit === "number" && Number.isFinite(fromUnit)
          ? fromUnit
          : Number.isFinite(stage.count)
            ? stage.count
            : 0,
      };
    });
  }, [source, activeUnit]);

  const withdrawn = resolveWithdrawn(source, activeUnit);
  const stepRates = useMemo(() => {
    return rows.map((row, index) => {
      if (index === 0) return null;
      const previous = rows[index - 1]?.count ?? 0;
      if (!Number.isFinite(previous) || previous <= 0) return null;
      const rate = Number(((row.count / previous) * 100).toFixed(1));
      return Number.isFinite(rate) ? rate : null;
    });
  }, [rows]);

  return (
    <section
      className={`${chartContainerClass} ${className}`}
      aria-label={title}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            从签培到稳定入职逐环节查看人数，可切换三种统计方式对照。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-(--warm-text)">
            已放弃入职 <b className="ml-1 tabular-nums">{withdrawn}</b> 人
          </span>
        </div>
      </div>

      <SegmentedTabs<FunnelUnitKey>
        size="sm"
        ariaLabel="招聘漏斗统计方式"
        value={activeUnit}
        onChange={changeUnit}
        options={UNIT_OPTIONS.map((option) => ({ ...option }))}
      />

      {rows.length === 0 ? (
        <ChartEmptyCard
          title="暂无可展示的招聘漏斗"
          description="有签培、入培、入职或留存记录后，这里会显示各环节人数与衔接情况。"
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-muted">
            <span>当前统计方式：{UNIT_NAMES[activeUnit]}</span>
            <span>零分母环节显示为「—」，不写成 0%</span>
          </div>
          <div className={`${chartPlotClass} h-56`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows}
                layout="vertical"
                margin={{ top: 4, right: 28, bottom: 4, left: 4 }}
              >
                <CartesianGrid
                  stroke={palette.grid}
                  strokeDasharray="3 3"
                  horizontal={false}
                  vertical
                />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={chartAxisLine(palette)}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={54}
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={chartTooltipStyle(palette)}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(value: number | string) => [`${value} 人`, UNIT_NAMES[activeUnit]]}
                />
                <Bar dataKey="count" name="人数" radius={[0, 6, 6, 0]} maxBarSize={34}>
                  {rows.map((row, index) => (
                    <Cell
                      key={row.key}
                      fill={palette.categorical[index % palette.categorical.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className={`${chartInnerCardClass} grid grid-cols-2 gap-2 sm:grid-cols-4`}>
            {rows.slice(1).map((row, offset) => {
              const index = offset + 1;
              const previous = rows[index - 1];
              const rate = stepRates[index];
              return (
                <div key={`${previous.key}-${row.key}`} className="min-w-0">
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
