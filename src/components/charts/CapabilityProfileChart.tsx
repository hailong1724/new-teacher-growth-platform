"use client";

import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SegmentedTabs } from "@/components/ui/Primitives";
import { CANONICAL_CAPABILITIES } from "@/lib/capability-taxonomy";
import {
  ChartEmptyCard,
  ChartLegend,
  chartAxisLine,
  chartAxisTick,
  chartContainerClass,
  chartGridProps,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  formatChartPct,
  useChartPalette,
} from "./ChartTheme";

export type CapabilityProfileItem = {
  code?: string;
  label?: string;
  shortLabel?: string;
  group?: "classroom" | "home_school" | string;
  groupLabel?: string;
  avgPct: number | null;
  sampleCount?: number;
};

export type CapabilityProfileChartProps = {
  items?: readonly CapabilityProfileItem[] | null;
  /** 与 items 等价的别名。 */
  data?: readonly CapabilityProfileItem[] | null;
  initialView?: "bar" | "radar";
  title?: string;
  description?: string;
  className?: string;
};

type NormalizedCapability = {
  key: string;
  label: string;
  shortLabel: string;
  group: "classroom" | "home_school";
  groupLabel: string;
  avgPct: number | null;
  sampleCount: number;
};

type CapabilityView = "bar" | "radar";

const VIEW_OPTIONS: ReadonlyArray<{ value: CapabilityView; label: string }> = [
  { value: "bar", label: "条形图" },
  { value: "radar", label: "雷达图" },
];

function normalizeCapabilities(
  items: readonly CapabilityProfileItem[] | null | undefined
): NormalizedCapability[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const byCode = new Map<string, CapabilityProfileItem>();
  const byLabel = new Map<string, CapabilityProfileItem>();
  for (const item of items) {
    if (!item) continue;
    if (typeof item.code === "string" && item.code) byCode.set(item.code, item);
    if (typeof item.label === "string" && item.label) byLabel.set(item.label, item);
  }

  const used = new Set<CapabilityProfileItem>();
  const rows: NormalizedCapability[] = CANONICAL_CAPABILITIES.map((meta) => {
    const hit = byCode.get(meta.code) ?? byLabel.get(meta.label);
    if (hit) used.add(hit);
    const avgPct =
      hit && typeof hit.avgPct === "number" && Number.isFinite(hit.avgPct)
        ? hit.avgPct
        : null;
    const sampleCount =
      hit && typeof hit.sampleCount === "number" && Number.isFinite(hit.sampleCount)
        ? hit.sampleCount
        : 0;
    return {
      key: meta.code,
      label: meta.label,
      shortLabel: meta.shortLabel,
      group: meta.group,
      groupLabel: meta.groupLabel,
      avgPct,
      sampleCount,
    };
  });

  for (const item of items) {
    if (!item || used.has(item)) continue;
    const label = typeof item.label === "string" && item.label.trim()
      ? item.label.trim()
      : typeof item.code === "string" && item.code
        ? item.code
        : "未命名能力";
    const group = item.group === "home_school" ? "home_school" : "classroom";
    rows.push({
      key: item.code || `extra-${label}`,
      label,
      shortLabel: item.shortLabel || label,
      group,
      groupLabel: item.groupLabel || (group === "home_school" ? "家校沟通" : "优质课堂"),
      avgPct:
        typeof item.avgPct === "number" && Number.isFinite(item.avgPct)
          ? item.avgPct
          : null,
      sampleCount:
        typeof item.sampleCount === "number" && Number.isFinite(item.sampleCount)
          ? item.sampleCount
          : 0,
    });
  }

  return rows;
}

export function CapabilityProfileChart({
  items,
  data,
  initialView = "bar",
  title = "10 维核心能力画像",
  description = "优质课堂 7 项与家校沟通 3 项分开配色；尚未评估的维度标记为待评，不按 0 分处理。",
  className = "",
}: CapabilityProfileChartProps) {
  const palette = useChartPalette();
  const [view, setView] = useState<CapabilityView>(initialView);
  const sourceItems = items ?? data;
  const rows = useMemo(() => normalizeCapabilities(sourceItems), [sourceItems]);
  const evaluatedRows = useMemo(
    () => rows.filter((row) => row.avgPct !== null),
    [rows]
  );
  const pendingRows = useMemo(
    () => rows.filter((row) => row.avgPct === null),
    [rows]
  );
  const pendingLabels = useMemo(
    () => pendingRows.map((row) => row.label),
    [pendingRows]
  );

  const radarData = useMemo(
    () =>
      rows.map((row) => ({
        label: row.shortLabel,
        fullLabel: row.label,
        classroomValue:
          row.group === "classroom" && row.avgPct !== null ? row.avgPct : null,
        homeSchoolValue:
          row.group === "home_school" && row.avgPct !== null ? row.avgPct : null,
        sampleCount: row.sampleCount,
      })),
    [rows]
  );

  const legendItems = [
    { name: "优质课堂（7 项）", color: palette.classroom },
    { name: "家校沟通（3 项）", color: palette.homeSchool },
  ];

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-secondary">{description}</p>
        </div>
        <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-secondary">
          已评 {evaluatedRows.length} / {rows.length} 项
        </span>
      </div>

      <SegmentedTabs<CapabilityView>
        size="sm"
        ariaLabel="能力画像展示方式"
        value={view}
        onChange={setView}
        options={VIEW_OPTIONS.map((option) => ({ ...option }))}
      />

      {rows.length === 0 || evaluatedRows.length === 0 ? (
        <ChartEmptyCard
          title="暂无能力评估记录"
          description="完成磨课或课检评分后，这里会汇总 10 项核心能力的表现，未评项保持待评。"
        />
      ) : (
        <>
          <ChartLegend items={legendItems} />
          {view === "bar" ? (
            <div className="h-80 min-w-0 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={rows}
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
                  <Bar dataKey="avgPct" name="平均得分率" radius={[0, 5, 5, 0]} maxBarSize={18}>
                    {rows.map((row) => (
                      <Cell
                        key={row.key}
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
          ) : (
            <div className="h-80 min-w-0 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} outerRadius="64%">
                  <PolarGrid stroke={palette.grid} />
                  <PolarAngleAxis
                    dataKey="label"
                    tick={{ fill: palette.textSecondary, fontSize: 10 }}
                  />
                  <PolarRadiusAxis
                    angle={90}
                    domain={[0, 100]}
                    tick={{ fill: palette.textMuted, fontSize: 9 }}
                    tickCount={5}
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
                  <Radar
                    name="优质课堂"
                    dataKey="classroomValue"
                    stroke={palette.classroom}
                    fill={palette.classroom}
                    fillOpacity={0.2}
                    strokeWidth={2}
                  />
                  <Radar
                    name="家校沟通"
                    dataKey="homeSchoolValue"
                    stroke={palette.homeSchool}
                    fill={palette.homeSchool}
                    fillOpacity={0.2}
                    strokeWidth={2}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}

          {pendingRows.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-dashed border-(--border-strong) bg-(--surface-subtle) px-3 py-2 text-[11px] leading-5 text-secondary">
              <span>待评维度（共 {pendingRows.length} 项，暂无评估记录）：</span>
              {pendingRows.map((row) => (
                <span
                  key={row.key}
                  className="rounded-full border border-dashed border-(--border-strong) bg-(--surface-card) px-2 py-0.5 text-muted"
                >
                  {row.label}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
