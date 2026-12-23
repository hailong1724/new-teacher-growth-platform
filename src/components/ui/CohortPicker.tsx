"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Layers, Search, X } from "lucide-react";
import { ModalPortal } from "./MotionPrimitives";
import { useProjectScope } from "@/components/ProjectScopeContext";
import { formatCohortMeta } from "@/lib/project-cohort";
import {
  buildCohortPickerSections,
  type CohortPickerOption,
} from "@/lib/cohort-picker";

export interface CohortPickerProps {
  cohorts: readonly CohortPickerOption[];
  value: string;
  onChange: (id: string) => void;
  allValue?: string;
  allLabel?: string;
  allowAll?: boolean;
  includeUnassigned?: boolean;
  /** 不传时自动读取顶层业务项目空间；若传 "全部" 或具体项目则按指定范围过滤 */
  projectFilter?: string | null;
  ariaLabel?: string;
  placeholder?: string;
  emptyText?: string;
  selectLabel?: string;
  className?: string;
}

/**
 * 全站统一的分层可搜「职前批次 / 营期选择器」：
 * 1. 自动联动全局/当前业务项目裁剪专班批次；
 * 2. 「进行中」批次卡片高亮置顶，高频操作一眼直达；
 * 3. 「历史已结营」自动按财季（FY27Q1/FY26Q4…）折叠归组，哪怕未来 100+ 期依然清爽；
 * 4. 顶部即时搜索框支持中文期号（九期/9期）、财季、项目与日期穿透检索。
 */
export function CohortPicker({
  cohorts,
  value,
  onChange,
  allValue = "全部",
  allLabel = "全部职前批次",
  allowAll = true,
  includeUnassigned = false,
  projectFilter,
  ariaLabel = "按职前批次筛选",
  placeholder = "搜期号（如 九期）、财季（FY27Q1）、项目或日期",
  emptyText = "未找到匹配的职前批次，可尝试输入期号（如「九期」）或财季（如「FY27Q1」）。",
  selectLabel = "请选择职前批次",
  className = "",
}: CohortPickerProps) {
  const { effectiveProject } = useProjectScope();
  const activeProject =
    projectFilter !== undefined ? projectFilter : effectiveProject;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [ignoreProjectFilter, setIgnoreProjectFilter] = useState(false);
  const [expandedQuarters, setExpandedQuarters] = useState<Record<string, boolean>>({});
  const [isMobile, setIsMobile] = useState(false);
  const [anchorRect, setAnchorRect] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedCohort = useMemo(
    () => cohorts.find((c) => c.id === value),
    [cohorts, value]
  );
  const isAllSelected = allowAll && (value === allValue || value === "");
  const isUnassignedSelected = includeUnassigned && value === "未分批次";

  const sections = useMemo(
    () =>
      buildCohortPickerSections(cohorts, {
        query,
        activeProject,
        ignoreProjectFilter,
      }),
    [cohorts, query, activeProject, ignoreProjectFilter]
  );

  const openPicker = () => {
    const mobile =
      typeof window !== "undefined" ? window.innerWidth < 640 : false;
    setIsMobile(mobile);
    setQuery("");
    setIgnoreProjectFilter(false);

    // 计算默认展开的财季：仅当当前选中的是历史批次，或当前完全没有进行中批次时默认展开最新 1 个财季
    const initialSections = buildCohortPickerSections(cohorts, {
      activeProject,
      ignoreProjectFilter: false,
    });
    const nextExpanded: Record<string, boolean> = {};
    const selectedGroup = initialSections.historyGroups.find((g) =>
      g.items.some((item) => item.id === value)
    );
    if (selectedGroup) {
      nextExpanded[selectedGroup.key] = true;
    } else if (
      initialSections.active.length === 0 &&
      initialSections.historyGroups.length > 0
    ) {
      nextExpanded[initialSections.historyGroups[0].key] = true;
    }
    setExpandedQuarters(nextExpanded);

    if (!mobile && triggerRef.current && typeof window !== "undefined") {
      const rect = triggerRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const panelWidth = Math.min(392, vw - 24);
      const spaceBelow = vh - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const openUpward = spaceBelow < 280 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(240, Math.min(460, (openUpward ? spaceAbove : spaceBelow) - 8));
      const left = Math.max(12, Math.min(rect.left, vw - panelWidth - 12));
      const top = openUpward
        ? Math.max(12, rect.top - maxHeight - 6)
        : rect.bottom + 6;
      setAnchorRect({ top, left, width: panelWidth, maxHeight });
    } else {
      setAnchorRect(null);
    }

    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => searchInputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (isMobile) return;
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onResize = () => {
      if (typeof window !== "undefined" && window.innerWidth < 640 !== isMobile) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onResize);
    };
  }, [open, isMobile]);

  const choose = (nextId: string) => {
    onChange(nextId);
    setOpen(false);
  };

  const toggleQuarter = (key: string) => {
    setExpandedQuarters((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const triggerText = isAllSelected
    ? allLabel
    : isUnassignedSelected
      ? "未分批次"
      : selectedCohort
        ? formatCohortMeta(selectedCohort).shortLabel
        : selectLabel;

  const hasQuery = query.trim().length > 0;
  const projectTruncated =
    !ignoreProjectFilter &&
    Boolean(activeProject) &&
    activeProject !== "全部" &&
    sections.totalInProject < sections.totalAll;

  const panelBody = (
    <div className="flex flex-col min-h-0 gap-2.5">
      {/* 顶部即时搜索 */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-2.5 size-3.5 text-muted"
          aria-hidden="true"
        />
        <input
          ref={searchInputRef}
          type="search"
          aria-label={ariaLabel === "按职前批次筛选" ? "搜索职前批次" : `搜索（${ariaLabel}）`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="input-refined w-full py-1.5 pl-8 pr-8 text-xs"
        />
        {hasQuery && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="清空搜索词"
            className="absolute right-2 top-1.5 rounded-md p-1 text-muted hover:text-(--page-text) cursor-pointer"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* 快捷选项 + 项目裁剪提示 */}
      {(allowAll || includeUnassigned || projectTruncated) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {allowAll && (
              <button
                type="button"
                aria-pressed={isAllSelected}
                onClick={() => choose(allValue)}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 font-semibold transition-colors ${
                  isAllSelected
                    ? "surface-brand-soft border-(--brand-color) text-brand"
                    : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                }`}
              >
                {allLabel}
              </button>
            )}
            {includeUnassigned && (
              <button
                type="button"
                aria-pressed={isUnassignedSelected}
                onClick={() => choose("未分批次")}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 font-semibold transition-colors ${
                  isUnassignedSelected
                    ? "surface-brand-soft border-(--brand-color) text-brand"
                    : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                }`}
              >
                未分批次
              </button>
            )}
          </div>
          {projectTruncated && (
            <button
              type="button"
              onClick={() => setIgnoreProjectFilter(true)}
              className="text-[11px] text-brand hover:underline cursor-pointer"
            >
              已按「{activeProject}」筛选（{sections.totalInProject}/{sections.totalAll}）· 查看全部
            </button>
          )}
        </div>
      )}

      {/* 分层列表区域 */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-3 pr-0.5">
        {sections.matchedCount === 0 ? (
          <div className="surface-subtle rounded-xl border p-4 text-center text-xs text-secondary">
            {emptyText}
          </div>
        ) : (
          <>
            {/* 分区一：进行中置顶卡片 */}
            {sections.active.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1 text-[11px] font-bold text-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full bg-(--growth-color)"
                    />
                    正在进行中 · {sections.active.length} 期
                  </span>
                </div>
                <div className="space-y-1.5">
                  {sections.active.map((c) => {
                    const selected = c.id === value;
                    const meta = formatCohortMeta(c);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => choose(c.id)}
                        className={`w-full rounded-xl border p-2.5 text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                          selected
                            ? "surface-brand-soft border-(--brand-color) ring-1 ring-(--brand-color)/30"
                            : "border-(--border-subtle) bg-(--surface-card) hover:bg-(--surface-hover)"
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-(--page-text) wrap-anywhere">
                              {c.name}
                            </span>
                            {meta.modeLabel && (
                              <span className="rounded-md bg-(--surface-subtle) px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                                {meta.modeLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-secondary flex flex-wrap gap-x-2">
                            {(c.startDate || c.endDate) && (
                              <span>
                                {c.startDate || "—"} 至 {c.endDate || "—"}
                              </span>
                            )}
                            {c.projects && c.projects.length > 0 && (
                              <span>{c.projects.join(" / ")}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                          <span className="surface-growth-soft rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap">
                            进行中
                          </span>
                          {selected && (
                            <Check
                              className="size-4 text-brand"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 分区二：历史已结营按财季折叠 */}
            {sections.historyGroups.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1 text-[11px] font-bold text-secondary">
                  <span>
                    历史已结营 · 共{" "}
                    {sections.historyGroups.reduce(
                      (sum, g) => sum + g.items.length,
                      0
                    )}{" "}
                    期
                  </span>
                  <span className="text-[10px] font-medium text-muted">
                    按财季折叠
                  </span>
                </div>
                <div className="space-y-1.5">
                  {sections.historyGroups.map((group) => {
                    const expanded = hasQuery || Boolean(expandedQuarters[group.key]);
                    const hasSelectedInGroup = group.items.some(
                      (item) => item.id === value
                    );
                    return (
                      <div
                        key={group.key}
                        className="rounded-xl border border-(--border-subtle) bg-(--surface-subtle) overflow-hidden"
                      >
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => toggleQuarter(group.key)}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-bold text-(--page-text) hover:bg-(--surface-hover) cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <span>{group.label}</span>
                            <span className="rounded-full bg-(--surface-card) border border-(--border-subtle) px-1.5 py-0.5 text-[10px] font-semibold text-secondary tabular-nums">
                              共 {group.items.length} 期
                            </span>
                            {hasSelectedInGroup && (
                              <span className="size-1.5 rounded-full bg-(--brand-color)" />
                            )}
                          </span>
                          <ChevronDown
                            className={`size-3.5 text-secondary motion-safe:transition-transform ${
                              expanded ? "rotate-180" : ""
                            }`}
                            aria-hidden="true"
                          />
                        </button>

                        {expanded && (
                          <div className="border-t border-(--border-subtle) bg-(--surface-card) divide-y divide-(--border-subtle)">
                            {group.items.map((c) => {
                              const selected = c.id === value;
                              const meta = formatCohortMeta(c);
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => choose(c.id)}
                                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                    selected
                                      ? "surface-brand-soft font-bold"
                                      : "hover:bg-(--surface-hover)"
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-(--page-text) truncate">
                                      {c.name}
                                    </div>
                                    <div className="text-[11px] text-muted flex flex-wrap gap-x-2">
                                      {meta.modeLabel && <span>{meta.modeLabel}</span>}
                                      {c.startDate && <span>{c.startDate}</span>}
                                      {c.projects && c.projects.length > 0 && (
                                        <span>{c.projects.join(" / ")}</span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    {c.status && (
                                      <span className="text-[10px] text-muted whitespace-nowrap">
                                        {c.status}
                                      </span>
                                    )}
                                    {selected && (
                                      <Check
                                        className="size-3.5 text-brand"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className={`inline-flex items-center gap-1 max-w-full ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openPicker())}
        className={`inline-flex min-h-9 max-w-full items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
          !isAllSelected && (selectedCohort || isUnassignedSelected)
            ? "surface-brand-soft border-(--brand-color) text-brand"
            : "border-(--border-subtle) bg-(--surface-card) text-(--page-text) hover:border-(--brand-color)"
        }`}
      >
        {selectedCohort?.status === "进行中" ? (
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-(--growth-color)"
          />
        ) : (
          <Layers className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
        )}
        <span className="truncate max-w-[230px] sm:max-w-[280px]">
          {triggerText}
        </span>
        <ChevronDown
          className={`size-3.5 shrink-0 opacity-75 motion-safe:transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {allowAll && !isAllSelected && (
        <button
          type="button"
          onClick={() => onChange(allValue)}
          aria-label={ariaLabel === "按职前批次筛选" ? "重置职前批次筛选" : `重置${ariaLabel}`}
          title={`查看${allLabel}`}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-(--border-subtle) bg-(--surface-card) text-secondary hover:border-(--brand-color) hover:text-brand cursor-pointer"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}

      {/* 桌面端定位浮层 */}
      {open &&
        !isMobile &&
        anchorRect &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              top: anchorRect.top,
              left: anchorRect.left,
              width: anchorRect.width,
              maxHeight: anchorRect.maxHeight,
              zIndex: 80,
            }}
            className="flex flex-col rounded-2xl border border-(--card-border) bg-(--surface-card) p-3 shadow-2xl text-(--page-text)"
          >
            {panelBody}
          </div>,
          document.body
        )}

      {/* 移动端居中弹层 */}
      {open && isMobile && (
        <ModalPortal open={open} onClose={() => setOpen(false)} maxWidth="max-w-md">
          <div className="flex max-h-[75dvh] flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-(--page-text)">
                {ariaLabel}
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                关闭
              </button>
            </div>
            {panelBody}
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
