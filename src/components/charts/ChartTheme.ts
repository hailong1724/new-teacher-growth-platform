"use client";

import { createElement, useSyncExternalStore, type CSSProperties, type ReactElement } from "react";

export type ChartThemeName = "sprout" | "ink";

/**
 * 图表统一调色盘：所有颜色均通过 globals.css 的语义变量提供，
 * 切换「温润萌芽 / 青墨专注」时由主题监听自动触发重绘。
 */
export interface ChartPalette {
  theme: ChartThemeName;
  primary: string;
  primaryLight: string;
  secondary: string;
  tertiary: string;
  muted: string;
  grid: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  surface: string;
  surfaceSubtle: string;
  surfaceElevated: string;
  border: string;
  brand: string;
  brandText: string;
  growth: string;
  growthText: string;
  warm: string;
  warmText: string;
  danger: string;
  dangerText: string;
  classroom: string;
  homeSchool: string;
  categorical: readonly string[];
}

function paletteFor(theme: ChartThemeName): ChartPalette {
  return {
    theme,
    primary: "var(--chart-primary)",
    primaryLight: "var(--chart-primary-light)",
    secondary: "var(--chart-secondary)",
    tertiary: "var(--chart-tertiary)",
    muted: "var(--chart-muted)",
    grid: "var(--chart-grid)",
    text: "var(--page-text)",
    textSecondary: "var(--text-secondary)",
    textMuted: "var(--text-muted)",
    surface: "var(--surface-card)",
    surfaceSubtle: "var(--surface-subtle)",
    surfaceElevated: "var(--surface-elevated)",
    border: "var(--border-subtle)",
    brand: "var(--brand-color)",
    brandText: "var(--brand-text)",
    growth: "var(--growth-color)",
    growthText: "var(--growth-text)",
    warm: "var(--warm-color)",
    warmText: "var(--warm-text)",
    danger: "var(--danger-color)",
    dangerText: "var(--danger-text)",
    classroom: "var(--chart-primary)",
    homeSchool: "var(--chart-tertiary)",
    categorical: [
      "var(--chart-primary)",
      "var(--chart-secondary)",
      "var(--chart-tertiary)",
      "var(--growth-color)",
      "var(--warm-color)",
      "var(--danger-color)",
      "var(--chart-primary-light)",
      "var(--chart-muted)",
    ],
  };
}

export const CHART_PALETTES: Record<ChartThemeName, ChartPalette> = {
  sprout: paletteFor("sprout"),
  ink: paletteFor("ink"),
};

function readTheme(): ChartThemeName {
  if (typeof document === "undefined") return "sprout";
  const attr = document.documentElement.getAttribute("data-theme");
  return attr === "ink" ? "ink" : "sprout";
}

function getServerTheme(): ChartThemeName {
  return "sprout";
}

function subscribeTheme(onChange: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

/**
 * 订阅当前主题名（sprout / ink）。首屏服务端渲染固定为 sprout，
 * 客户端挂载后若为 ink 会自动更新；主题切换时也会立即更新。
 */
export function useChartTheme(): ChartThemeName {
  return useSyncExternalStore(subscribeTheme, readTheme, getServerTheme);
}

export function useChartPalette(): ChartPalette {
  const theme = useChartTheme();
  return CHART_PALETTES[theme];
}

/** 统一的 Recharts Tooltip 容器样式。 */
export function chartTooltipStyle(_palette?: ChartPalette): CSSProperties {
  return {
    background: "var(--surface-elevated)",
    border: "1px solid var(--border-subtle)",
    borderRadius: "0.75rem",
    boxShadow: "var(--card-shadow)",
    color: "var(--page-text)",
    fontSize: "12px",
    lineHeight: 1.6,
    padding: "8px 10px",
  };
}

export const chartTooltipLabelStyle: CSSProperties = {
  color: "var(--text-secondary)",
  fontWeight: 600,
  marginBottom: 2,
};

export const chartTooltipItemStyle: CSSProperties = {
  color: "var(--page-text)",
};

export const CHART_LEGEND_WRAPPER_STYLE: CSSProperties = {
  paddingTop: 4,
  fontSize: 11,
  color: "var(--text-secondary)",
};

export const CHART_LEGEND_TEXT_STYLE: CSSProperties = {
  color: "var(--text-secondary)",
  fontSize: 11,
};

/** 统一的网格线配置（横向虚线，不画竖向网格）。 */
export function chartGridProps(palette?: ChartPalette) {
  return {
    stroke: palette?.grid ?? "var(--chart-grid)",
    vertical: false,
    horizontal: true,
    strokeDasharray: "3 3",
  } as const;
}

/** 统一的坐标轴刻度文字样式。 */
export function chartAxisTick(_palette?: ChartPalette) {
  return { fontSize: 11, fill: "var(--text-secondary)" } as const;
}

/** 统一的坐标轴基线样式。 */
export function chartAxisLine(palette?: ChartPalette) {
  return { stroke: palette?.grid ?? "var(--chart-grid)" } as const;
}

export const chartContainerClass =
  "card-surface min-w-0 w-full space-y-3 p-4 sm:p-5";

export const chartInnerCardClass =
  "min-w-0 w-full rounded-xl border border-(--border-subtle) bg-(--surface-subtle)/40 p-3.5";

export const chartPlotClass = "min-w-0 w-full";

export const chartEmptyClass =
  "flex min-w-0 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-(--border-subtle) bg-(--surface-subtle) px-4 py-8 text-center";

export const chartEmptyTitleClass = "text-sm font-semibold text-(--page-text)";

export const chartEmptyDescClass = "mt-0.5 max-w-sm text-xs leading-5 text-secondary";

export interface ChartEmptyCardProps {
  title: string;
  description?: string;
  className?: string;
}

/** 图表通用空态卡片：统一留白、文案层级与无障碍状态提示。 */
export function ChartEmptyCard({
  title,
  description,
  className = "",
}: ChartEmptyCardProps): ReactElement {
  return createElement(
    "div",
    {
      className: `${chartEmptyClass} ${className}`,
      role: "status",
    },
    createElement("p", { className: chartEmptyTitleClass }, title),
    description
      ? createElement("p", { className: chartEmptyDescClass }, description)
      : null
  );
}

export interface ChartLegendItem {
  name: string;
  color: string;
}

/** 图表通用图例，颜色圆点与柱体/折线颜色保持一致。 */
export function ChartLegend({
  items,
  className = "",
}: {
  items: readonly ChartLegendItem[];
  className?: string;
}): ReactElement {
  return createElement(
    "div",
    {
      className: `flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-secondary ${className}`,
    },
    items.map((item) =>
      createElement(
        "span",
        {
          key: item.name,
          className: "inline-flex items-center gap-1.5",
        },
        createElement("span", {
          "aria-hidden": true,
          className: "inline-block size-2.5 shrink-0 rounded-sm",
          style: { backgroundColor: item.color },
        }),
        item.name
      )
    )
  );
}

/** 百分比展示：缺失时统一显示 —，不把缺失写成 0%。 */
export function formatChartPct(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 10) / 10}%`;
}

/** 人数展示：缺失时统一显示 —。 */
export function formatChartCount(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 10) / 10}`;
}
