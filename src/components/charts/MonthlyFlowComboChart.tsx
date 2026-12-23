"use client";

import React, { useMemo } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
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
  useChartPalette,
} from "./ChartTheme";

export type MonthlyFlowChartRow = {
  month: string;
  joined: number;
  left: number;
  net?: number;
};

export type MonthlyFlowComboChartProps = {
  rows?: readonly MonthlyFlowChartRow[] | null;
  /** 与 rows 等价的别名。 */
  data?: readonly MonthlyFlowChartRow[] | null;
  title?: string;
  description?: string;
  className?: string;
};

type FlowDatum = {
  month: string;
  monthLabel: string;
  joined: number;
  left: number;
  net: number;
};

function monthLabel(month: string): string {
  const [, m] = month.split("-");
  if (!m) return month;
  const num = Number(m);
  return Number.isFinite(num) ? `${num}月` : month;
}

function fullMonthLabel(month: string): string {
  const [y, m] = month.split("-");
  if (!y || !m) return month;
  return `${y} 年 ${Number(m)} 月`;
}

function safeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function MonthlyFlowComboChart({
  rows,
  data: dataProp,
  title = "近 6 个月入职、离开与净增",
  description = "按月对照新师入职、离开与净增人数，观察队伍流动节奏。",
  className = "",
}: MonthlyFlowComboChartProps) {
  const palette = useChartPalette();
  const sourceRows = rows ?? dataProp;
  const data = useMemo<FlowDatum[]>(() => {
    if (!Array.isArray(sourceRows)) return [];
    return sourceRows
      .filter((row) => row && typeof row.month === "string" && row.month.trim())
      .map((row) => {
        const joined = safeNumber(row.joined);
        const left = safeNumber(row.left);
        const net = typeof row.net === "number" && Number.isFinite(row.net)
          ? row.net
          : joined - left;
        return {
          month: row.month,
          monthLabel: monthLabel(row.month),
          joined,
          left,
          net,
        };
      });
  }, [sourceRows]);

  const legendItems = [
    { name: "入职", color: palette.primary },
    { name: "离开", color: palette.secondary },
    { name: "净增", color: palette.tertiary },
  ];

  const allZero = data.length > 0 && data.every((row) => row.joined === 0 && row.left === 0 && row.net === 0);

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
        <p className="mt-0.5 text-xs leading-5 text-secondary">{description}</p>
      </div>

      {data.length === 0 ? (
        <ChartEmptyCard
          title="暂无可展示的人员流动数据"
          description="有入职或离职记录后，这里会按月展示入职、离开与净增趋势。"
        />
      ) : (
        <>
          <ChartLegend
            items={legendItems}
            className="justify-between"
          />
          {allZero && (
            <p className="rounded-lg border border-(--border-subtle) bg-(--surface-subtle) px-2.5 py-2 text-xs text-secondary">
              这 6 个月暂未记录入职或离开，曲线会保持在 0。
            </p>
          )}
          <div className={`${chartPlotClass} h-64`}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: -16 }}>
                <CartesianGrid {...chartGridProps(palette)} />
                <XAxis
                  dataKey="monthLabel"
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
                  labelFormatter={(label, payload) => {
                    const month = payload?.[0]?.payload?.month;
                    return typeof month === "string" ? fullMonthLabel(month) : String(label);
                  }}
                  formatter={(value: number | string, name: string) => [`${value} 人`, name]}
                />
                <ReferenceLine y={0} stroke={palette.muted} strokeDasharray="3 3" />
                <Bar dataKey="joined" name="入职" fill={palette.primary} radius={[6, 6, 0, 0]} maxBarSize={28} />
                <Bar dataKey="left" name="离开" fill={palette.secondary} radius={[6, 6, 0, 0]} maxBarSize={28} />
                <Line
                  type="monotone"
                  dataKey="net"
                  name="净增"
                  stroke={palette.tertiary}
                  strokeWidth={2}
                  dot={{ r: 3, strokeWidth: 1.5, fill: palette.tertiary }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
}
