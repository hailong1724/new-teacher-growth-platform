"use client";

import React, { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DEFAULT_RUBRIC_T3_INSPECTION } from "@/lib/rubric-template";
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

export type InspectionSummaryRecord = {
  id?: string;
  judgeName?: string;
  rowStatus?: string | null;
  scorePct?: number | null;
  totalScore?: number | null;
  effectiveMaxScore?: number | null;
  classroomScore?: number | null;
  classroomMax?: number | null;
  serviceScore?: number | null;
  serviceMax?: number | null;
  conclusion?: string | null;
  itemScoresJson?: string | null;
  templateVersion?: { itemsJson?: string | null } | null;
  session?: {
    templateVersion?: { itemsJson?: string | null } | null;
    [key: string]: unknown;
  } | null;
  [key: string]: unknown;
};

export type InspectionSummaryChartProps = {
  records?: readonly InspectionSummaryRecord[] | null;
  /** 与 records 等价的别名。 */
  data?: readonly InspectionSummaryRecord[] | null;
  title?: string;
  description?: string;
  className?: string;
};

type SubscoreRow = {
  key: string;
  label: string;
  value: number;
  count: number;
};

type ConclusionRow = {
  name: string;
  value: number;
};

type ItemMeta = {
  key: string;
  label: string;
  max: number;
  isBonus: boolean;
  order: number;
};

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function isScoredStatus(status: string | null | undefined): boolean {
  const text = (status ?? "").trim();
  return text === "" || text === "scored";
}

function parseItemMetas(raw: string | null | undefined): ItemMeta[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const metas: ItemMeta[] = [];
    parsed.forEach((entry, index) => {
      if (!entry || typeof entry !== "object") return;
      const obj = entry as Record<string, unknown>;
      const key = typeof obj.key === "string" ? obj.key.trim() : "";
      const label = typeof obj.label === "string" ? obj.label.trim() : "";
      const max = Number(obj.max);
      if (!key || !Number.isFinite(max) || max <= 0) return;
      metas.push({
        key,
        label: label || key,
        max,
        isBonus: Boolean(obj.isBonus),
        order: index,
      });
    });
    return metas;
  } catch {
    return [];
  }
}

function parseItemScores(raw: string | null | undefined): Record<string, number> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

const DEFAULT_METAS: ItemMeta[] = DEFAULT_RUBRIC_T3_INSPECTION.items.map((item, index) => ({
  key: item.key,
  label: item.label,
  max: item.max,
  isBonus: Boolean(item.isBonus),
  order: index,
}));

function buildSubscoreRows(records: readonly InspectionSummaryRecord[]): SubscoreRow[] {
  const itemBuckets = new Map<
    string,
    { label: string; order: number; pctSum: number; count: number }
  >();

  for (const record of records) {
    if (!isScoredStatus(record.rowStatus)) continue;
    const itemScores = parseItemScores(record.itemScoresJson);
    const scoreKeys = Object.keys(itemScores);
    if (scoreKeys.length === 0) continue;
    const parsedMetas = parseItemMetas(
      record.templateVersion?.itemsJson ?? record.session?.templateVersion?.itemsJson ?? null
    );
    let metas = parsedMetas.length > 0 ? parsedMetas : DEFAULT_METAS;
    if (!metas.some((meta) => Object.hasOwn(itemScores, meta.key))) {
      metas = DEFAULT_METAS;
    }
    for (const meta of metas) {
      if (meta.isBonus) continue;
      const score = itemScores[meta.key];
      if (typeof score !== "number" || !Number.isFinite(score)) continue;
      const pct = clampPct((score / meta.max) * 100);
      const bucket = itemBuckets.get(meta.key);
      if (bucket) {
        bucket.pctSum += pct;
        bucket.count += 1;
      } else {
        itemBuckets.set(meta.key, {
          label: meta.label.replace(/^\d+[.、]\s*/, ""),
          order: meta.order,
          pctSum: pct,
          count: 1,
        });
      }
    }
  }

  if (itemBuckets.size > 0) {
    return Array.from(itemBuckets.entries())
      .map(([key, bucket]) => ({
        key,
        label: bucket.label,
        value: round1(bucket.pctSum / bucket.count),
        count: bucket.count,
        order: bucket.order,
      }))
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "zh-CN"))
      .map(({ order: _order, ...row }) => row);
  }

  const classroomParts: number[] = [];
  const serviceParts: number[] = [];
  const overallParts: number[] = [];
  for (const record of records) {
    if (!isScoredStatus(record.rowStatus)) continue;
    const classroomScore = finiteOrNull(record.classroomScore);
    const classroomMax = finiteOrNull(record.classroomMax);
    const serviceScore = finiteOrNull(record.serviceScore);
    const serviceMax = finiteOrNull(record.serviceMax);
    const overall =
      finiteOrNull(record.scorePct) ??
      (finiteOrNull(record.totalScore) !== null &&
      finiteOrNull(record.effectiveMaxScore) !== null &&
      (finiteOrNull(record.effectiveMaxScore) as number) > 0
        ? clampPct(
            ((finiteOrNull(record.totalScore) as number) /
              (finiteOrNull(record.effectiveMaxScore) as number)) *
              100
          )
        : null) ??
      (classroomScore !== null && classroomMax !== null && classroomMax > 0
        ? clampPct((classroomScore / classroomMax) * 100)
        : null);
    if (overall !== null) overallParts.push(clampPct(overall));
    if (classroomScore !== null && classroomMax !== null && classroomMax > 0) {
      classroomParts.push(clampPct((classroomScore / classroomMax) * 100));
    } else if (overall !== null) {
      classroomParts.push(clampPct(overall));
    }
    if (serviceScore !== null && serviceMax !== null && serviceMax > 0) {
      serviceParts.push(clampPct((serviceScore / serviceMax) * 100));
    }
  }

  const average = (values: number[]): number | null =>
    values.length > 0
      ? round1(values.reduce((sum, value) => sum + value, 0) / values.length)
      : null;

  const rows: Array<SubscoreRow & { order: number }> = [];
  const classroomAvg = average(classroomParts);
  if (classroomAvg !== null) {
    rows.push({
      key: "classroom",
      label: "课堂授课",
      value: classroomAvg,
      count: classroomParts.length,
      order: 0,
    });
  }
  const serviceAvg = average(serviceParts);
  if (serviceAvg !== null) {
    rows.push({
      key: "service",
      label: "家校沟通",
      value: serviceAvg,
      count: serviceParts.length,
      order: 1,
    });
  }
  const overallAvg = average(overallParts);
  if (overallAvg !== null) {
    rows.push({
      key: "overall",
      label: "综合得分",
      value: overallAvg,
      count: overallParts.length,
      order: 2,
    });
  }
  return rows.sort((a, b) => a.order - b.order).map(({ order: _order, ...row }) => row);
}

function buildConclusionRows(records: readonly InspectionSummaryRecord[]): ConclusionRow[] {
  const counts = new Map<string, number>();
  for (const record of records) {
    const raw = typeof record.conclusion === "string" ? record.conclusion.trim() : "";
    const label = raw || "未填写结论";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "zh-CN"));
}

export function InspectionSummaryChart({
  records,
  data: dataProp,
  title = "课检分项均分与结论分布",
  description = "按多评委完整评分记录汇总分项均分与结论分布；仅评语或请假记录不拉低均分。",
  className = "",
}: InspectionSummaryChartProps) {
  const palette = useChartPalette();
  const sourceRecords = records ?? dataProp;
  const recordList = useMemo(
    () => (Array.isArray(sourceRecords) ? sourceRecords.filter(Boolean) : []),
    [sourceRecords]
  );
  const scoredCount = useMemo(
    () => recordList.filter((record) => isScoredStatus(record.rowStatus)).length,
    [recordList]
  );
  const subscoreRows = useMemo(() => buildSubscoreRows(recordList), [recordList]);
  const conclusionRows = useMemo(() => buildConclusionRows(recordList), [recordList]);

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-secondary">{description}</p>
        </div>
        <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-secondary">
          有效评分 <b className="mx-1 text-brand tabular-nums">{scoredCount}</b> / 共 {recordList.length} 份
        </span>
      </div>

      <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        <div className={`${chartInnerCardClass} space-y-2`}>
          <h4 className="text-xs font-bold text-(--page-text)">分项均分</h4>
          {subscoreRows.length === 0 ? (
            <ChartEmptyCard
              title="暂无可汇总的分项均分"
              description="有完整评分的课检记录后，这里会展示各项分项的平均得分率。"
            />
          ) : (
            <div className="h-64 min-w-0 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={subscoreRows}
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
                    width={86}
                    tick={chartAxisTick(palette)}
                    tickLine={false}
                    axisLine={false}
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
                  <Bar dataKey="value" name="平均得分率" radius={[0, 5, 5, 0]} maxBarSize={22}>
                    {subscoreRows.map((row, index) => (
                      <Cell
                        key={row.key}
                        fill={palette.categorical[index % palette.categorical.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className={`${chartInnerCardClass} space-y-2`}>
          <h4 className="text-xs font-bold text-(--page-text)">结论分布</h4>
          {conclusionRows.length === 0 ? (
            <ChartEmptyCard
              title="暂无结论记录"
              description="评委填写课检结论后，这里会按结论统计分布。"
            />
          ) : (
            <>
              <div className={`${chartPlotClass} h-52`}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={conclusionRows}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="52%"
                      outerRadius="80%"
                      paddingAngle={2}
                      stroke={palette.surface}
                      strokeWidth={2}
                    >
                      {conclusionRows.map((row, index) => (
                        <Cell
                          key={row.name}
                          fill={palette.categorical[index % palette.categorical.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={chartTooltipStyle(palette)}
                      labelStyle={chartTooltipLabelStyle}
                      itemStyle={chartTooltipItemStyle}
                      formatter={(value: number | string) => [`${value} 份`, "场次记录"]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ChartLegend
                items={conclusionRows.map((row, index) => ({
                  name: `${row.name} · ${row.value} 份`,
                  color: palette.categorical[index % palette.categorical.length],
                }))}
              />
            </>
          )}
        </div>
      </div>
    </section>
  );
}
