"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { PageWrapper } from "./MotionPrimitives";
import { InfoTip } from "./Primitives";
import { CohortPicker } from "./CohortPicker";
import type { CohortPickerOption } from "@/lib/cohort-picker";
import type { GroupByMode } from "./ScopeBadges";

export type PageHeaderBarProps = {
  title: React.ReactNode;
  icon?: React.ReactNode;
  count?: number | string | null;
  infoTip?: React.ReactNode;
  infoTipLabel?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
};

/**
 * B 端极简标题行（目标高度 ≤ 44px）：
 * 左侧「页面标题 + 轻量总数胶囊 + 可选 ? 说明图标 + 紧凑状态」，右侧操作按钮。
 * 严格禁止解释性副标题。
 */
export function PageHeaderBar({
  title,
  icon,
  count,
  infoTip,
  infoTipLabel = "查看说明",
  meta,
  actions,
  className = "",
}: PageHeaderBarProps) {
  return (
    <header
      className={`flex min-h-10 flex-wrap items-center justify-between gap-2 ${className}`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h1 className="flex min-w-0 items-center gap-1.5 text-lg font-extrabold tracking-tight text-(--page-text) sm:text-xl">
          {icon}
          <span className="truncate">{title}</span>
        </h1>
        {count !== undefined && count !== null && count !== "" && (
          <span className="surface-subtle inline-flex min-h-5 items-center rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums text-secondary">
            {count}
          </span>
        )}
        {infoTip != null && (
          <InfoTip content={infoTip} label={infoTipLabel} align="left" />
        )}
        {meta}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}

export type MoreFiltersPopoverProps = {
  children: React.ReactNode;
  activeCount?: number;
  label?: string;
  className?: string;
};

/**
 * 收纳第 4 个及之后的低频筛选项，保证主工具栏维持单行高密度。
 */
export function MoreFiltersPopover({
  children,
  activeCount = 0,
  label = "更多筛选",
  className = "",
}: MoreFiltersPopoverProps) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
          open || activeCount > 0
            ? "border-(--brand-color) bg-(--brand-soft) text-brand"
            : "border-(--control-border) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
        }`}
      >
        <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
        {activeCount > 0 && (
          <span className="surface-brand-soft rounded-full px-1.5 text-[10px] font-bold tabular-nums">
            {activeCount}
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          className="absolute left-0 sm:left-auto sm:right-0 top-full z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-(--control-border) bg-(--surface-elevated) p-3.5 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-(--border-subtle) pb-2">
            <span className="text-xs font-bold text-(--page-text)">{label}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="收起更多筛选"
              className="grid size-6 cursor-pointer place-items-center rounded-md text-muted hover:bg-(--surface-hover) hover:text-(--page-text)"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-2.5 text-xs">{children}</div>
        </div>
      )}
    </div>
  );
}

export type FilterToolbarProps = {
  children?: React.ReactNode;
  moreFilters?: React.ReactNode;
  moreFiltersActiveCount?: number;
  right?: React.ReactNode;
  onReset?: () => void;
  resetActive?: boolean;
  resetLabel?: string;
  className?: string;
};

/**
 * 单行无外框工具栏（目标高度 ≤ 44px）：
 * 紧贴主表格或主视图，禁止套独立 Card 阴影边框。
 */
export function FilterToolbar({
  children,
  moreFilters,
  moreFiltersActiveCount = 0,
  right,
  onReset,
  resetActive = false,
  resetLabel = "重置筛选",
  className = "",
}: FilterToolbarProps) {
  return (
    <div
      className={`flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-(--border-subtle) pb-2.5 ${className}`}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {children}
        {moreFilters && (
          <MoreFiltersPopover activeCount={moreFiltersActiveCount}>
            {moreFilters}
          </MoreFiltersPopover>
        )}
      </div>
      {(right || onReset) && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {right}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              aria-label={resetLabel}
              title={resetLabel}
              className={`inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                resetActive
                  ? "border-(--brand-color) bg-(--brand-soft) text-brand"
                  : "border-(--border-subtle) bg-(--surface-card) text-muted hover:bg-(--surface-hover) hover:text-(--page-text)"
              }`}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export type CompactScopeInlineProps = {
  projects?: readonly string[];
  projectValue?: string;
  onProjectChange?: (next: string) => void;
  allProjectValue?: string;
  allProjectLabel?: string;
  cohorts?: readonly CohortPickerOption[];
  cohortValue?: string;
  onCohortChange?: (next: string) => void;
  allCohortValue?: string;
  allCohortLabel?: string;
  includeUnassignedCohort?: boolean;
  groupBy?: GroupByMode;
  onGroupByChange?: (next: GroupByMode) => void;
  allowCohortGroup?: boolean;
  className?: string;
};

/**
 * 替代占屏卡片版 ScopeFilterBar 的单行 inline 项目 / 批次 / 分组筛选控件。
 */
export function CompactScopeInline({
  projects,
  projectValue,
  onProjectChange,
  allProjectValue = "全部",
  allProjectLabel = "全部项目",
  cohorts,
  cohortValue,
  onCohortChange,
  allCohortValue = "全部",
  allCohortLabel = "全部批次",
  includeUnassignedCohort = false,
  groupBy,
  onGroupByChange,
  allowCohortGroup = false,
  className = "",
}: CompactScopeInlineProps) {
  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {projects && projects.length > 1 && onProjectChange && (
        <select
          aria-label="筛选项目"
          value={projectValue ?? allProjectValue}
          onChange={(e) => onProjectChange(e.target.value)}
          className="select-refined h-8 !w-auto min-w-[6.5rem] !px-2.5 !py-0 text-xs font-medium"
        >
          <option value={allProjectValue}>{allProjectLabel}</option>
          {projects.map((proj) => (
            <option key={proj} value={proj}>
              {proj}
            </option>
          ))}
        </select>
      )}
      {cohorts && onCohortChange && (
        <CohortPicker
          cohorts={cohorts}
          value={cohortValue ?? allCohortValue}
          onChange={onCohortChange}
          projectFilter={projectValue && projectValue !== allProjectValue ? projectValue : undefined}
          allValue={allCohortValue}
          allLabel={allCohortLabel}
          includeUnassigned={includeUnassignedCohort}
          ariaLabel="筛选批次"
          className="min-w-0"
        />
      )}
      {groupBy !== undefined && onGroupByChange && (
        <select
          aria-label="分组方式"
          value={groupBy}
          onChange={(e) => onGroupByChange(e.target.value as GroupByMode)}
          className="select-refined h-8 !w-auto !px-2.5 !py-0 text-xs font-medium"
        >
          <option value="none">不分组</option>
          <option value="project">按项目</option>
          {allowCohortGroup && <option value="cohort">按批次</option>}
        </select>
      )}
    </div>
  );
}

export type TablePaginationFooterProps = {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  loading?: boolean;
  unitLabel?: string;
  className?: string;
};

/**
 * 统一表格沉底分页条（严禁置于表格上方）。
 */
export function TablePaginationFooter({
  total,
  page,
  pageSize,
  onPageChange,
  loading = false,
  unitLabel = "条",
  className = "",
}: TablePaginationFooterProps) {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const safePage = Math.min(Math.max(1, page), totalPages);
  return (
    <footer
      className={`flex flex-wrap items-center justify-between gap-2 border-t border-(--border-subtle) px-3.5 py-2 text-xs text-secondary ${className}`}
    >
      <span className="tabular-nums">
        共 {total} {unitLabel} · 第 {safePage} / {totalPages} 页
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={loading || safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="btn-secondary inline-flex h-7 items-center gap-0.5 rounded-md px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          上一页
        </button>
        <button
          type="button"
          disabled={loading || safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          className="btn-secondary inline-flex h-7 items-center gap-0.5 rounded-md px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
        >
          下一页
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}

export type StandardListPageProps = {
  header: PageHeaderBarProps;
  tabs?: React.ReactNode;
  toolbar?: React.ReactNode;
  alerts?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  bare?: boolean;
};

/**
 * B 端标准列表页骨架：标题行 + 可选 Tabs + 单行无外框工具栏 + 通栏主视图 + 沉底分页。
 */
export function StandardListPage({
  header,
  tabs,
  toolbar,
  alerts,
  footer,
  children,
  className = "",
  bodyClassName = "",
  bare = false,
}: StandardListPageProps) {
  return (
    <PageWrapper className={`space-y-3 ${className}`}>
      <PageHeaderBar {...header} />
      {alerts}
      {tabs && <div className="flex flex-wrap items-center gap-2">{tabs}</div>}
      {toolbar}
      {bare ? (
        <div className={`min-w-0 ${bodyClassName}`}>
          {children}
          {footer}
        </div>
      ) : (
        <section
          className={`min-w-0 overflow-hidden rounded-xl border border-(--border-subtle) bg-(--surface-card) ${bodyClassName}`}
        >
          {children}
          {footer}
        </section>
      )}
    </PageWrapper>
  );
}
