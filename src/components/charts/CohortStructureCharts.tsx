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
import {
  ChartEmptyCard,
  chartAxisLine,
  chartAxisTick,
  chartContainerClass,
  chartGridProps,
  chartInnerCardClass,
  chartPlotClass,
  chartTooltipItemStyle,
  chartTooltipLabelStyle,
  chartTooltipStyle,
  useChartPalette,
} from "./ChartTheme";

export type TenureBucketsLike = {
  totalArchived?: number;
  startedCount?: number;
  withinOneYear?: number;
  withinHalfYear?: number;
  within30Days?: number;
  leftLast30Days?: number;
  leftWithin30DaysOfJoin?: number;
  recentLeftWithin30DaysOfJoin?: number;
};

export type TenureBucketItem = {
  label: string;
  count: number;
};

export type TenureDistributionChartProps = {
  data?: TenureBucketsLike | null;
  buckets?: readonly TenureBucketItem[] | null;
  title?: string;
  className?: string;
};

function safeCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function deriveTenureBuckets(
  data: TenureBucketsLike | null | undefined,
  buckets: readonly TenureBucketItem[] | null | undefined
): TenureBucketItem[] {
  if (Array.isArray(buckets) && buckets.length > 0) {
    return buckets.map((bucket) => ({
      label: bucket.label,
      count: safeCount(bucket.count),
    }));
  }
  if (!data) return [];
  const within30Days = safeCount(data.within30Days);
  const withinHalfYear = Math.max(within30Days, safeCount(data.withinHalfYear));
  const withinOneYear = Math.max(withinHalfYear, safeCount(data.withinOneYear));
  const startedCount = Math.max(withinOneYear, safeCount(data.startedCount));
  return [
    { label: "近 30 天入职", count: within30Days },
    { label: "31 天–半年", count: withinHalfYear - within30Days },
    { label: "半年–1 年", count: withinOneYear - withinHalfYear },
    { label: "1 年以上", count: startedCount - withinOneYear },
  ];
}

export function TenureDistributionChart({
  data,
  buckets,
  title = "在职时长结构",
  className = "",
}: TenureDistributionChartProps) {
  const palette = useChartPalette();
  const rows = useMemo(() => deriveTenureBuckets(data, buckets), [data, buckets]);
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const leftLast30Days = safeCount(data?.leftLast30Days);
  const recentLeftWithin30Days = data?.recentLeftWithin30DaysOfJoin;

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            按入职日期距今天数分段查看队伍构成；分段来自累计人数逐层相减，不重复计人。
          </p>
        </div>
        <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-secondary">
          已入职 <b className="mx-1 text-brand tabular-nums">{total}</b> 人
        </span>
      </div>

      {total === 0 ? (
        <ChartEmptyCard
          title="暂无在职时长数据"
          description="有已入职新师后，这里会按入职时长分段展示队伍构成。"
        />
      ) : (
        <>
          <div className={`${chartPlotClass} h-56`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 4, left: -16 }}>
                <CartesianGrid {...chartGridProps(palette)} />
                <XAxis
                  dataKey="label"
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
                  formatter={(value: number | string) => [`${value} 人`, "人数"]}
                />
                <Bar dataKey="count" name="人数" radius={[6, 6, 0, 0]} maxBarSize={46}>
                  {rows.map((row, index) => (
                    <Cell
                      key={row.label}
                      fill={palette.categorical[index % palette.categorical.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="rounded-lg border border-(--border-subtle) bg-(--surface-subtle) px-2.5 py-2 text-[11px] leading-5 text-secondary">
            近 30 天离开 <b className="text-(--page-text)">{leftLast30Days}</b> 人
            {recentLeftWithin30Days != null && (
              <>
                ，其中入职 30 天内离开{" "}
                <b className="text-(--warm-text)">{safeCount(recentLeftWithin30Days)}</b> 人
              </>
            )}
            。
          </p>
        </>
      )}
    </section>
  );
}

export type DemographicBucketItem = {
  label: string;
  count: number;
};

export type DemographicsLike = {
  ageBuckets?: readonly DemographicBucketItem[];
  educationBuckets?: readonly DemographicBucketItem[];
  highQualityEduCount?: number;
  excellentCount?: number;
};

export type DemographicsDualPieChartProps = {
  demographics?: DemographicsLike | null;
  ageBuckets?: readonly DemographicBucketItem[] | null;
  educationBuckets?: readonly DemographicBucketItem[] | null;
  title?: string;
  className?: string;
};

type PieBucket = {
  label: string;
  count: number;
  color: string;
};

function normalizePieBuckets(
  items: readonly DemographicBucketItem[] | null | undefined,
  colors: readonly string[]
): PieBucket[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && typeof item.label === "string")
    .map((item, index) => ({
      label: item.label,
      count: safeCount(item.count),
      color: colors[index % colors.length],
    }));
}

function DonutBlock({
  heading,
  buckets,
  emptyText,
}: {
  heading: string;
  buckets: readonly PieBucket[];
  emptyText: string;
}) {
  const palette = useChartPalette();
  const slices = buckets.filter((bucket) => bucket.count > 0);
  const total = slices.reduce((sum, bucket) => sum + bucket.count, 0);

  return (
    <div className={`${chartInnerCardClass} min-w-0 space-y-2`}>
      <h4 className="text-xs font-bold text-(--page-text)">{heading}</h4>
      {total === 0 ? (
        <p className="rounded-xl border border-dashed border-(--border-subtle) px-3 py-6 text-center text-xs text-secondary">
          {emptyText}
        </p>
      ) : (
        <>
          <div className="relative h-48 min-w-0 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="count"
                  nameKey="label"
                  innerRadius="54%"
                  outerRadius="82%"
                  paddingAngle={2}
                  stroke={palette.surface}
                  strokeWidth={2}
                >
                  {slices.map((slice) => (
                    <Cell key={slice.label} fill={slice.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={chartTooltipStyle(palette)}
                  labelStyle={chartTooltipLabelStyle}
                  itemStyle={chartTooltipItemStyle}
                  formatter={(value: number | string) => [`${value} 人`, "人数"]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-extrabold text-(--page-text) tabular-nums">{total}</span>
              <span className="text-[10px] text-muted">人</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-secondary">
            {buckets.map((bucket) => (
              <span key={bucket.label} className="flex min-w-0 items-center justify-between gap-1.5">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: bucket.color }}
                  />
                  <span className="truncate">{bucket.label}</span>
                </span>
                <b className="shrink-0 text-(--page-text) tabular-nums">{bucket.count}</b>
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function DemographicsDualPieChart({
  demographics,
  ageBuckets,
  educationBuckets,
  title = "学历与年龄分布",
  className = "",
}: DemographicsDualPieChartProps) {
  const palette = useChartPalette();
  const ageRows = useMemo(
    () =>
      normalizePieBuckets(
        ageBuckets ?? demographics?.ageBuckets,
        palette.categorical
      ),
    [ageBuckets, demographics?.ageBuckets, palette.categorical]
  );
  const educationRows = useMemo(
    () =>
      normalizePieBuckets(
        educationBuckets ?? demographics?.educationBuckets,
        palette.categorical
      ),
    [educationBuckets, demographics?.educationBuckets, palette.categorical]
  );
  const hasAny =
    ageRows.some((bucket) => bucket.count > 0) ||
    educationRows.some((bucket) => bucket.count > 0);

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
        <p className="mt-0.5 text-xs leading-5 text-secondary">
          双环分别展示年龄与学历构成；缺失信息单独归入「待补录」，不混入其他分段。
        </p>
      </div>

      {!hasAny ? (
        <ChartEmptyCard
          title="暂无学历与年龄数据"
          description="档案补充年龄与学历信息后，这里会用双环图呈现队伍构成。"
        />
      ) : (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <DonutBlock heading="年龄分布" buckets={ageRows} emptyText="暂无年龄记录" />
          <DonutBlock heading="学历分布" buckets={educationRows} emptyText="暂无学历记录" />
        </div>
      )}
    </section>
  );
}

export type ChurnWindowChartRow = {
  window?: string;
  label?: string;
  count: number;
};

export type ChurnReasonChartRow = {
  reason: string;
  count: number;
};

export type ChurnWindowReasonChartProps = {
  windows?: readonly ChurnWindowChartRow[] | null;
  reasons?: readonly ChurnReasonChartRow[] | null;
  title?: string;
  className?: string;
};

type HorizontalBarRow = {
  label: string;
  count: number;
};

function shortWindowLabel(raw: string): string {
  const text = raw.trim();
  const map: Record<string, string> = {
    "入职2周内": "2 周内",
    "接替班窗口(15-60天)": "15–60 天",
    "试用中后期(61-120天)": "61–120 天",
    "转正后(>120天)": "转正后",
  };
  return map[text] ?? text;
}

function truncateLabel(value: string, max = 9): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max)}…`;
}

function EmptyHorizontal({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return <ChartEmptyCard title={title} description={description} />;
}

function HorizontalCountChart({
  data,
  palette,
  color,
  maxLabel,
  yWidth,
}: {
  data: readonly HorizontalBarRow[];
  palette: ReturnType<typeof useChartPalette>;
  color: string;
  maxLabel: number;
  yWidth: number;
}) {
  return (
    <div className="h-60 min-w-0 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[...data]}
          layout="vertical"
          margin={{ top: 4, right: 24, bottom: 4, left: 4 }}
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
            width={yWidth}
            tick={chartAxisTick(palette)}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: string) => truncateLabel(String(value), maxLabel)}
          />
          <Tooltip
            contentStyle={chartTooltipStyle(palette)}
            labelStyle={chartTooltipLabelStyle}
            itemStyle={chartTooltipItemStyle}
            formatter={(value: number | string) => [`${value} 人`, "人数"]}
          />
          <Bar dataKey="count" name="人数" fill={color} radius={[0, 6, 6, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChurnWindowReasonChart({
  windows,
  reasons,
  title = "离职窗口与主要原因",
  className = "",
}: ChurnWindowReasonChartProps) {
  const palette = useChartPalette();
  const windowRows = useMemo<HorizontalBarRow[]>(() => {
    if (!Array.isArray(windows)) return [];
    return windows
      .filter((row) => row && typeof (row.window ?? row.label) === "string")
      .map((row) => {
        const raw = (row.window ?? row.label ?? "").trim();
        return { label: shortWindowLabel(raw), count: safeCount(row.count) };
      });
  }, [windows]);
  const reasonRows = useMemo<HorizontalBarRow[]>(() => {
    if (!Array.isArray(reasons)) return [];
    return reasons
      .filter((row) => row && typeof row.reason === "string" && row.reason.trim())
      .map((row) => ({ label: row.reason.trim(), count: safeCount(row.count) }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "zh-CN"))
      .slice(0, 10);
  }, [reasons]);

  const windowTotal = windowRows.reduce((sum, row) => sum + row.count, 0);
  const reasonTotal = reasonRows.reduce((sum, row) => sum + row.count, 0);
  const hasAny = windowTotal > 0 || reasonTotal > 0;

  return (
    <section className={`${chartContainerClass} ${className}`} aria-label={title}>
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-(--page-text)">{title}</h3>
        <p className="mt-0.5 text-xs leading-5 text-secondary">
          分别统计离职发生的入职阶段与主要原因，帮助团队提前关注对应带教节点。
        </p>
      </div>

      {!hasAny ? (
        <ChartEmptyCard
          title="暂无离职记录"
          description="登记离职窗口与原因后，这里会展示分布情况。"
        />
      ) : (
        <div className="grid min-w-0 gap-3 xl:grid-cols-2">
          <div className={`${chartInnerCardClass} min-w-0 space-y-2`}>
            <div className="flex flex-wrap items-baseline justify-between gap-1.5">
              <h4 className="text-xs font-bold text-(--page-text)">离职发生阶段</h4>
              <span className="text-[11px] text-muted">共 {windowTotal} 人</span>
            </div>
            {windowRows.length === 0 || windowTotal === 0 ? (
              <EmptyHorizontal
                title="暂无离职窗口记录"
                description="有离职登记后，这里会按入职阶段展示分布。"
              />
            ) : (
              <HorizontalCountChart
                data={windowRows}
                palette={palette}
                color={palette.secondary}
                maxLabel={10}
                yWidth={84}
              />
            )}
          </div>

          <div className={`${chartInnerCardClass} min-w-0 space-y-2`}>
            <div className="flex flex-wrap items-baseline justify-between gap-1.5">
              <h4 className="text-xs font-bold text-(--page-text)">主要原因</h4>
              <span className="text-[11px] text-muted">共 {reasonTotal} 人</span>
            </div>
            {reasonRows.length === 0 || reasonTotal === 0 ? (
              <EmptyHorizontal
                title="暂无离职原因记录"
                description="填写离职原因后，这里会展示主要原因排行。"
              />
            ) : (
              <HorizontalCountChart
                data={reasonRows}
                palette={palette}
                color={palette.primary}
                maxLabel={10}
                yWidth={92}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
