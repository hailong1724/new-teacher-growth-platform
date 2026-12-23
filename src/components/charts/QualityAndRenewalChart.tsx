"use client";

import React, { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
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
  chartInnerCardClass,
  chartPlotClass,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  formatChartPct,
  useChartPalette,
} from "./ChartTheme";

export type QualityDimensionChartItem = {
  code: string;
  label: string;
  group: "classroom" | "home_school" | string;
  groupLabel?: string;
  avgPct: number | null;
  sampleCount: number;
  metStandard?: boolean | null;
  statusLabel?: string;
};

export type QualityGroupChartSummary = {
  key: string;
  label: string;
  dimensionCount: number;
  evaluatedDimensionCount: number;
  metCount: number;
  metRate: number | null;
  avgPct: number | null;
};

export type QualityChartData = {
  recordCount?: number;
  sampleSize?: number;
  teacherCount?: number;
  averageScorePct?: number | null;
  passThresholdPct?: number;
  passCount?: number;
  passRate?: number | null;
  excellentRate?: number | null;
  attentionRate?: number | null;
  dimensions?: readonly QualityDimensionChartItem[];
  groupSummary?: readonly QualityGroupChartSummary[];
};

export type RenewalChartData = {
  longRenewalRate?: number | null;
  shortToLongRate?: number | null;
  weightedLongRenewalRate?: number | null;
  weightedShortToLongRate?: number | null;
  teacherAverageLongRenewalRate?: number | null;
  teacherAverageShortToLongRate?: number | null;
  longRenewalSample?: number;
  shortToLongSample?: number;
};

export type QualityAndRenewalChartData = {
  quality?: QualityChartData | null;
  renewal?: RenewalChartData | null;
  qualityInspection?: QualityChartData | null;
  renewalPerformance?: RenewalChartData | null;
};

export type QualityAndRenewalChartProps = {
  data?: QualityAndRenewalChartData | null;
  quality?: QualityChartData | null;
  renewal?: RenewalChartData | null;
  title?: string;
  className?: string;
};

type DimensionRow = {
  label: string;
  avgPct: number | null;
  sampleCount: number;
  group: "classroom" | "home_school";
  metStandard: boolean | null;
  statusLabel: string;
};

type RenewalRow = {
  metric: string;
  overall: number | null;
  teacherAvg: number | null;
  sampleCount: number;
};

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeDimensionRows(quality: QualityChartData | null | undefined): DimensionRow[] {
  if (!quality) return [];
  const dimensions = Array.isArray(quality.dimensions) ? quality.dimensions : [];
  if (dimensions.length > 0) {
    return dimensions.map((item) => {
      const avgPct = finiteOrNull(item.avgPct);
      return {
        label: item.label,
        avgPct,
        sampleCount: Number.isFinite(item.sampleCount) ? item.sampleCount : 0,
        group: item.group === "home_school" ? "home_school" : "classroom",
        metStandard: avgPct === null ? null : item.metStandard ?? null,
        statusLabel:
          item.statusLabel ??
          (avgPct === null ? "暂无记录" : item.metStandard ? "达标" : "待提升"),
      };
    });
  }
  const groups = Array.isArray(quality.groupSummary) ? quality.groupSummary : [];
  return groups.map((group) => {
    const avgPct = finiteOrNull(group.avgPct);
    return {
      label: group.label,
      avgPct,
      sampleCount: Number.isFinite(group.evaluatedDimensionCount)
        ? group.evaluatedDimensionCount
        : 0,
      group: group.key === "home_school" ? "home_school" : "classroom",
      metStandard: avgPct === null ? null : null,
      statusLabel: avgPct === null ? "暂无记录" : "已评估",
    };
  });
}

export function QualityAndRenewalChart({
  data,
  quality,
  renewal,
  title = "课检达标与续班表现",
  className = "",
}: QualityAndRenewalChartProps) {
  const palette = useChartPalette();
  const qualityData = quality ?? data?.quality ?? data?.qualityInspection ?? null;
  const renewalData = renewal ?? data?.renewal ?? data?.renewalPerformance ?? null;

  const dimensionRows = useMemo(
    () => normalizeDimensionRows(qualityData),
    [qualityData]
  );
  const pendingLabels = useMemo(
    () => dimensionRows.filter((row) => row.avgPct === null).map((row) => row.label),
    [dimensionRows]
  );
  const passThresholdPct = finiteOrNull(qualityData?.passThresholdPct) ?? 60;
  const qualitySummaryText = useMemo(() => {
    if (!qualityData) return "";
    const average = formatChartPct(qualityData.averageScorePct);
    const passRate = formatChartPct(qualityData.passRate);
    return `平均得分率 ${average} · 达标率 ${passRate}（达标线 ${passThresholdPct}%）`;
  }, [qualityData, passThresholdPct]);

  const renewalRows = useMemo<RenewalRow[]>(() => {
    if (!renewalData) return [];
    return [
      {
        metric: "长续班率",
        overall: finiteOrNull(renewalData.longRenewalRate),
        teacherAvg: finiteOrNull(renewalData.teacherAverageLongRenewalRate),
        sampleCount: renewalData.longRenewalSample ?? 0,
      },
      {
        metric: "短续长转化率",
        overall: finiteOrNull(renewalData.shortToLongRate),
        teacherAvg: finiteOrNull(renewalData.teacherAverageShortToLongRate),
        sampleCount: renewalData.shortToLongSample ?? 0,
      },
    ];
  }, [renewalData]);

  const hasRenewalData = renewalRows.some(
    (row) => row.overall !== null || row.teacherAvg !== null
  );
  const hasQualityData = dimensionRows.length > 0;

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            左侧看 10 维课检达标情况，右侧看续班表现；两者来自独立记录，分别统计、不能互相替代。
          </p>
        </div>
        <span className="surface-warm-soft inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold">
          课检与续班独立统计
        </span>
      </div>

      <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        <div className={`${chartInnerCardClass} space-y-2`}>
          <div className="flex flex-wrap items-baseline justify-between gap-1.5">
            <h4 className="text-xs font-bold text-(--page-text)">10 维课检达标情况</h4>
            {qualitySummaryText && (
              <span className="text-[11px] text-secondary">{qualitySummaryText}</span>
            )}
          </div>
          {!hasQualityData ? (
            <ChartEmptyCard
              title="暂无课检记录"
              description="完成课检评分后，这里会展示 10 项核心能力的平均得分率与达标情况。"
            />
          ) : (
            <>
              <ChartLegend
                items={[
                  { name: "优质课堂（7 项）", color: palette.classroom },
                  { name: "家校沟通（3 项）", color: palette.homeSchool },
                ]}
              />
              <div className="h-80 min-w-0 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dimensionRows}
                    layout="vertical"
                    margin={{ top: 4, right: 20, bottom: 4, left: 8 }}
                  >
                    <CartesianGrid
                      stroke={palette.grid}
                      strokeDasharray="3 3"
                      horizontal={false}
                      vertical
                    />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      tickFormatter={(value: number | string) => `${value}%`}
                      tick={chartAxisTick(palette)}
                      tickLine={false}
                      axisLine={chartAxisLine(palette)}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={112}
                      tick={chartAxisTick(palette)}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value: string) =>
                        pendingLabels.includes(value) ? `${value}（待评）` : value
                      }
                    />
                    <Tooltip
                      contentStyle={chartTooltipStyle(palette)}
                      labelStyle={chartTooltipLabelStyle}
                      itemStyle={chartTooltipItemStyle}
                      formatter={(value: number | string) => [
                        formatChartPct(Number(value)),
                        "平均得分率",
                      ]}
                    />
                    <ReferenceLine
                      x={passThresholdPct}
                      stroke={palette.warm}
                      strokeDasharray="5 4"
                      label={{
                        value: `达标线 ${passThresholdPct}%`,
                        fill: palette.warmText,
                        fontSize: 10,
                        position: "insideTopRight",
                      }}
                    />
                    <Bar dataKey="avgPct" name="平均得分率" radius={[0, 5, 5, 0]} maxBarSize={18}>
                      {dimensionRows.map((row) => (
                        <Cell
                          key={row.label}
                          fill={
                            row.avgPct === null
                              ? "transparent"
                              : row.group === "home_school"
                                ? palette.homeSchool
                                : palette.classroom
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {pendingLabels.length > 0 && (
                <p className="flex flex-wrap items-center gap-1 rounded-lg border border-dashed border-(--border-subtle) bg-(--surface-card) px-2.5 py-2 text-[11px] leading-5 text-secondary">
                  <span>待评维度（暂无评估记录，不按 0 分计）：</span>
                  {pendingLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-full border border-dashed border-(--border-strong) px-1.5 text-muted"
                    >
                      {label}
                    </span>
                  ))}
                </p>
              )}
            </>
          )}
        </div>

        <div className={`${chartInnerCardClass} space-y-2`}>
          <div className="flex flex-wrap items-baseline justify-between gap-1.5">
            <h4 className="text-xs font-bold text-(--page-text)">续班表现</h4>
            <span className="text-[11px] text-muted">长续班与短续长转化分别统计</span>
          </div>
          {!hasRenewalData ? (
            <ChartEmptyCard
              title="暂无续班表现数据"
              description="有月报续班记录后，这里会展示长续班率与短续长转化率。"
            />
          ) : (
            <>
              <ChartLegend
                items={[
                  { name: "整体表现", color: palette.secondary },
                  { name: "教师平均", color: palette.growth },
                ]}
              />
              <div className={`${chartPlotClass} h-64`}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={renewalRows}
                    margin={{ top: 8, right: 8, bottom: 4, left: -16 }}
                  >
                    <CartesianGrid {...chartGridProps(palette)} />
                    <XAxis
                      dataKey="metric"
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
                    <Bar
                      dataKey="overall"
                      name="整体表现"
                      fill={palette.secondary}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={42}
                    />
                    <Bar
                      dataKey="teacherAvg"
                      name="教师平均"
                      fill={palette.growth}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={42}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-[11px] text-secondary sm:grid-cols-2">
                {renewalRows.map((row) => (
                  <span
                    key={row.metric}
                    className="rounded-lg border border-(--border-subtle) bg-(--surface-card) px-2.5 py-1.5"
                  >
                    {row.metric} · 统计 {row.sampleCount} 人
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
