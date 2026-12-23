"use client";

import React, { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartEmptyCard,
  ChartLegend,
  chartAxisLine,
  chartAxisTick,
  chartContainerClass,
  chartGridProps,
  chartPlotClass,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  formatChartPct,
  useChartPalette,
} from "./ChartTheme";

export type RateComparisonMetricConfig = {
  key: string;
  label: string;
};

export type RateComparisonProjectRow = {
  project: string;
  onboardedRate?: number | null;
  regularizeRate?: number | null;
  regRate?: number | null;
  shortChurnRate?: number | null;
  retention90Rate?: number | null;
  avgConversion?: number | null;
  hiringAchieveRate?: number | null;
  metrics?: Partial<Record<string, number | null>> | null;
};

export type RateComparisonGroupChartProps = {
  rows?: readonly RateComparisonProjectRow[] | null;
  /** 与 rows 等价的别名。 */
  data?: readonly RateComparisonProjectRow[] | null;
  projects?: readonly RateComparisonProjectRow[] | null;
  metrics?: readonly RateComparisonMetricConfig[];
  title?: string;
  description?: string;
  className?: string;
};

export const DEFAULT_RATE_COMPARISON_METRICS: readonly RateComparisonMetricConfig[] = [
  { key: "onboardedRate", label: "入职率" },
  { key: "regularizeRate", label: "独立/转正率" },
  { key: "retention90Rate", label: "90 天留存率" },
  { key: "avgConversion", label: "体验课转化率" },
];

const FALLBACK_KEYS: Record<string, readonly string[]> = {
  regularizeRate: ["regularizeRate", "regRate"],
  retention90Rate: ["retention90Rate"],
  onboardedRate: ["onboardedRate"],
  avgConversion: ["avgConversion"],
  shortChurnRate: ["shortChurnRate"],
  hiringAchieveRate: ["hiringAchieveRate"],
};

type ChartRow = {
  project: string;
  [metricKey: string]: string | number | null;
};

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function resolveMetricValue(
  row: RateComparisonProjectRow,
  metricKey: string
): number | null {
  const directMetrics = row.metrics && typeof row.metrics === "object" ? row.metrics : null;
  const direct = directMetrics ? finiteOrNull(directMetrics[metricKey]) : null;
  if (direct !== null) return direct;
  const keys = FALLBACK_KEYS[metricKey] ?? [metricKey];
  const record = row as unknown as Record<string, unknown>;
  for (const key of keys) {
    const value = finiteOrNull(record[key]);
    if (value !== null) return value;
  }
  return null;
}

export function RateComparisonGroupChart({
  rows,
  data: dataProp,
  projects,
  metrics = DEFAULT_RATE_COMPARISON_METRICS,
  title = "跨项目关键率指标对比",
  description = "各项目关键率指标并排对比（分组柱图，不堆叠）；每项指标独立计算，缺少人数条件时留空不补 0。",
  className = "",
}: RateComparisonGroupChartProps) {
  const palette = useChartPalette();
  const sourceRows = rows ?? dataProp ?? projects;
  const activeMetrics = useMemo(
    () => (Array.isArray(metrics) && metrics.length > 0 ? metrics : DEFAULT_RATE_COMPARISON_METRICS),
    [metrics]
  );

  const data = useMemo<ChartRow[]>(() => {
    if (!Array.isArray(sourceRows)) return [];
    const out: ChartRow[] = [];
    const seen = new Set<string>();
    for (const row of sourceRows) {
      if (!row || typeof row.project !== "string" || !row.project.trim()) continue;
      const project = row.project.trim();
      if (seen.has(project)) continue;
      seen.add(project);
      const chartRow: ChartRow = { project };
      for (const metric of activeMetrics) {
        chartRow[metric.key] = resolveMetricValue(row, metric.key);
      }
      out.push(chartRow);
    }
    return out;
  }, [sourceRows, activeMetrics]);

  const hasAnyValue = data.some((row) =>
    activeMetrics.some((metric) => typeof row[metric.key] === "number")
  );

  const legendItems = activeMetrics.map((metric, index) => ({
    name: metric.label,
    color: palette.categorical[index % palette.categorical.length],
  }));

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
        <p className="mt-0.5 text-xs leading-5 text-secondary">{description}</p>
      </div>

      {data.length === 0 ? (
        <ChartEmptyCard
          title="暂无可对比的项目指标"
          description="当前范围内有多个项目的入职、留存或转化记录后，这里会按项目并排展示关键率指标。"
        />
      ) : (
        <>
          <ChartLegend items={legendItems} />
          {!hasAnyValue && (
            <p className="rounded-lg border border-(--border-subtle) bg-(--surface-subtle) px-2.5 py-2 text-xs text-secondary">
              当前项目暂未形成可计算的率指标，柱体会保持留空而不是写成 0%。
            </p>
          )}
          <div className={`${chartPlotClass} h-72`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                margin={{ top: 8, right: 8, bottom: 4, left: -16 }}
                barGap={3}
                barCategoryGap="22%"
              >
                <CartesianGrid {...chartGridProps(palette)} />
                <XAxis
                  dataKey="project"
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={chartAxisLine(palette)}
                  interval={0}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(value: number | string) => `${value}%`}
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={chartTooltipStyle(palette)}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(value: number | string, name: string) => [
                    formatChartPct(Number(value)),
                    name,
                  ]}
                />
                {activeMetrics.map((metric, index) => (
                  <Bar
                    key={metric.key}
                    dataKey={metric.key}
                    name={metric.label}
                    fill={palette.categorical[index % palette.categorical.length]}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={22}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
}
