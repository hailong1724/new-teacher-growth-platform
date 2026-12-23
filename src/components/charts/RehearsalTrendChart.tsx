"use client";

import React, { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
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
  chartPlotClass,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  formatChartPct,
  useChartPalette,
} from "./ChartTheme";

export type RehearsalTrendPoint = {
  id?: string;
  date: string;
  label?: string;
  scorePct: number;
  courseLevel?: string | null;
  unitTopic?: string | null;
};

export type RehearsalTrendChartProps = {
  points?: readonly RehearsalTrendPoint[] | null;
  /** 与 points 等价的别名。 */
  series?: readonly RehearsalTrendPoint[] | null;
  data?: readonly RehearsalTrendPoint[] | null;
  /** 可选的模板预警参考线（0–100）。 */
  alertThresholdPct?: number | null;
  showAlertThreshold?: boolean;
  title?: string;
  description?: string;
  className?: string;
};

type TrendDatum = {
  id: string;
  date: string;
  label: string;
  scorePct: number;
  courseLevel: string;
  unitTopic: string;
};

function shortDate(date: string): string {
  return date.length >= 10 ? date.slice(5, 10) : date;
}

export function RehearsalTrendChart({
  points,
  series,
  data: dataProp,
  alertThresholdPct,
  showAlertThreshold = true,
  title = "磨课得分率走势",
  description = "仅统计磨课记录，按日期先后查看每次磨课的得分率变化。",
  className = "",
}: RehearsalTrendChartProps) {
  const palette = useChartPalette();
  const sourcePoints = points ?? series ?? dataProp;

  const data = useMemo<TrendDatum[]>(() => {
    if (!Array.isArray(sourcePoints)) return [];
    return sourcePoints
      .filter(
        (point) =>
          point &&
          typeof point.date === "string" &&
          point.date.trim() !== "" &&
          typeof point.scorePct === "number" &&
          Number.isFinite(point.scorePct)
      )
      .map((point, index) => {
        const date = point.date.trim().slice(0, 10);
        const unitTopic = typeof point.unitTopic === "string" ? point.unitTopic.trim() : "";
        return {
          id: point.id || `${date}-${index}`,
          date,
          label: point.label?.trim() || shortDate(date),
          scorePct: Math.max(0, Math.min(100, Math.round(point.scorePct * 10) / 10)),
          courseLevel: typeof point.courseLevel === "string" ? point.courseLevel.trim() : "",
          unitTopic,
        };
      });
  }, [sourcePoints]);

  const threshold =
    typeof alertThresholdPct === "number" && Number.isFinite(alertThresholdPct)
      ? Math.max(0, Math.min(100, alertThresholdPct))
      : null;
  const showThresholdLine = showAlertThreshold && threshold !== null;
  const latest = data[data.length - 1];

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-secondary">{description}</p>
        </div>
        {latest && (
          <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-secondary">
            最近一次 <b className="ml-1 text-brand tabular-nums">{formatChartPct(latest.scorePct)}</b>
          </span>
        )}
      </div>

      {data.length === 0 ? (
        <ChartEmptyCard
          title="还没有磨课记录"
          description="完成磨课并记录得分率后，这里会显示逐次走势。"
        />
      ) : (
        <>
          <ChartLegend
            items={[
              { name: "磨课得分率", color: palette.primary },
              ...(showThresholdLine
                ? [{ name: `模板预警线 ${threshold}%`, color: palette.warm }]
                : []),
            ]}
          />
          <div className={`${chartPlotClass} h-64`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 14, bottom: 4, left: -16 }}>
                <CartesianGrid {...chartGridProps(palette)} />
                <XAxis
                  dataKey="label"
                  tick={chartAxisTick(palette)}
                  tickLine={false}
                  axisLine={chartAxisLine(palette)}
                  interval="preserveStartEnd"
                  minTickGap={10}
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
                  labelFormatter={(label) => String(label)}
                  formatter={(value: number | string) => [
                    formatChartPct(Number(value)),
                    "磨课得分率",
                  ]}
                />
                {showThresholdLine && threshold !== null && (
                  <ReferenceLine
                    y={threshold}
                    stroke={palette.warm}
                    strokeDasharray="5 4"
                    label={{
                      value: `预警线 ${threshold}%`,
                      fill: palette.warmText,
                      fontSize: 10,
                      position: "insideBottomRight",
                    }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="scorePct"
                  name="磨课得分率"
                  stroke={palette.primary}
                  strokeWidth={2.5}
                  dot={{ r: 3.5, strokeWidth: 1.5, fill: palette.surface, stroke: palette.primary }}
                  activeDot={{ r: 5.5 }}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] leading-5 text-muted">
            共 {data.length} 次磨课记录；如有缺测日期会按日期顺序连接相邻记录。
          </p>
        </>
      )}
    </section>
  );
}
