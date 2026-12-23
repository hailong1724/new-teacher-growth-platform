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
  useChartPalette,
} from "./ChartTheme";

export type HiringTargetChartRow = {
  project: string;
  targetCount?: number;
  hiringTargetCount?: number;
  actualOnboarded?: number;
  actual?: number;
  gap?: number;
  gapCount?: number;
  hiringGap?: number;
  achieveRate?: number | null;
};

export type HiringTargetGroupChartProps = {
  rows?: readonly HiringTargetChartRow[] | null;
  /** 与 rows 等价的别名。 */
  data?: readonly HiringTargetChartRow[] | null;
  projects?: readonly HiringTargetChartRow[] | null;
  fiscalYear?: number;
  title?: string;
  className?: string;
};

type NormalizedHiringRow = {
  project: string;
  target: number;
  actual: number;
  gap: number;
  achieveRate: number | null;
};

function safeCount(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function normalizeRows(rows: readonly HiringTargetChartRow[] | null | undefined): NormalizedHiringRow[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const out: NormalizedHiringRow[] = [];
  for (const row of rows) {
    if (!row || typeof row.project !== "string" || !row.project.trim()) continue;
    const project = row.project.trim();
    if (seen.has(project)) continue;
    seen.add(project);
    const target = safeCount(row.targetCount ?? row.hiringTargetCount);
    const actual = safeCount(row.actualOnboarded ?? row.actual);
    const gapProvided = row.gap ?? row.gapCount ?? row.hiringGap;
    const gap = typeof gapProvided === "number" && Number.isFinite(gapProvided)
      ? Math.max(0, gapProvided)
      : Math.max(target - actual, 0);
    const achieveRate = typeof row.achieveRate === "number" && Number.isFinite(row.achieveRate)
      ? row.achieveRate
      : target > 0
        ? Math.round((actual / target) * 1000) / 10
        : null;
    out.push({ project, target, actual, gap, achieveRate });
  }
  return out;
}

export function HiringTargetGroupChart({
  rows,
  data: dataProp,
  projects,
  fiscalYear,
  title,
  className = "",
}: HiringTargetGroupChartProps) {
  const palette = useChartPalette();
  const sourceRows = rows ?? dataProp ?? projects;
  const data = useMemo(() => normalizeRows(sourceRows), [sourceRows]);
  const totals = useMemo(
    () =>
      data.reduce(
        (sum, row) => ({
          target: sum.target + row.target,
          actual: sum.actual + row.actual,
          gap: sum.gap + row.gap,
        }),
        { target: 0, actual: 0, gap: 0 }
      ),
    [data]
  );
  const heading = title ?? (fiscalYear ? `${fiscalYear} 年各项目招聘目标对比` : "各项目招聘目标对比");
  const legendItems = [
    { name: "年度目标", color: palette.primary },
    { name: "实际入职", color: palette.growth },
    { name: "待补缺口", color: palette.warm },
  ];

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={heading}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-(--page-text)">{heading}</h3>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            并排查看各项目年度招聘目标、本年实际入职与待补缺口，缺口按项目分别统计。
          </p>
        </div>
        <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-secondary">
          合计缺口 <b className="ml-1 text-brand tabular-nums">{totals.gap}</b> 人
        </span>
      </div>

      {data.length === 0 ? (
        <ChartEmptyCard
          title="暂无可对比的项目招聘目标"
          description="维护年度项目目标后，这里会并排显示目标、实际入职与待补缺口。"
        />
      ) : (
        <>
          <ChartLegend items={legendItems} />
          <div className={`${chartPlotClass} h-64`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: -12 }}>
                <CartesianGrid {...chartGridProps(palette)} />
                <XAxis
                  dataKey="project"
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={chartAxisLine(palette)}
                  interval={0}
                />
                <YAxis
                  allowDecimals={false}
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={chartTooltipStyle(palette)}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(value: number | string, name: string) => [`${value} 人`, name]}
                />
                <Bar dataKey="target" name="年度目标" fill={palette.primary} radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="actual" name="实际入职" fill={palette.growth} radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="gap" name="待补缺口" fill={palette.warm} radius={[6, 6, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-secondary sm:grid-cols-3">
            <span className="surface-subtle rounded-lg border border-(--border-subtle) px-2.5 py-2">
              目标合计 <b className="ml-1 text-(--page-text) tabular-nums">{totals.target}</b> 人
            </span>
            <span className="surface-subtle rounded-lg border border-(--border-subtle) px-2.5 py-2">
              已入职 <b className="ml-1 text-(--page-text) tabular-nums">{totals.actual}</b> 人
            </span>
            <span className="surface-subtle rounded-lg border border-(--border-subtle) px-2.5 py-2">
              待补缺口 <b className="ml-1 text-(--warm-text) tabular-nums">{totals.gap}</b> 人
            </span>
          </div>
        </>
      )}
    </section>
  );
}
