"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, FilterX, Layers, Sparkles } from "lucide-react";
import { BentoCard, SegmentedTabs } from "./Primitives";
import { CohortPicker } from "./CohortPicker";
import { useProjectScope } from "@/components/ProjectScopeContext";
import {
  formatCohortMeta,
  getProjectToneIndex,
  type CohortLike,
} from "@/lib/project-cohort";
import type { CohortPickerOption } from "@/lib/cohort-picker";

const SIZE_CLASSES = {
  xs: "px-2 py-0.5 text-[11px] gap-1",
  sm: "px-2.5 py-0.5 text-xs gap-1.5",
  md: "px-3 py-1 text-xs gap-1.5",
} as const;

export function ProjectBadge({
  project,
  size = "sm",
  className = "",
}: {
  project?: string | null;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const label = (project || "").trim() || "未设项目";
  const tone = getProjectToneIndex(label);
  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold whitespace-nowrap ${SIZE_CLASSES[size]} project-chip-${tone} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`size-1.5 shrink-0 rounded-full project-dot-${tone}`}
      />
      <span>{label}</span>
    </span>
  );
}

export function CohortBadge({
  kind = "preservice",
  name,
  mode,
  status,
  showPrefix = false,
  size = "sm",
  className = "",
}: {
  kind?: "preservice" | "onboarding" | "month";
  name?: string | null;
  mode?: string | null;
  status?: string | null;
  showPrefix?: boolean;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const cleanName = (name || "").trim();
  const Icon =
    kind === "onboarding" ? Sparkles : kind === "month" ? CalendarDays : Layers;
  const chipClass =
    kind === "onboarding"
      ? "cohort-chip-camp"
      : kind === "month"
        ? "cohort-chip-month"
        : "cohort-chip-pre";

  let text = cleanName || "未分批次";
  if (kind === "preservice" && cleanName) {
    text = formatCohortMeta({ name: cleanName, mode, status }).shortLabel;
  } else if (kind === "month" && cleanName) {
    text = `${cleanName} 入职`;
  }
  const prefix =
    showPrefix && cleanName
      ? kind === "onboarding"
        ? "岗前营期 · "
        : kind === "month"
          ? ""
          : "职前批次 · "
      : "";

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold whitespace-nowrap ${SIZE_CLASSES[size]} ${chipClass} ${className}`}
    >
      <Icon className="size-3 shrink-0 opacity-85" aria-hidden="true" />
      <span>
        {prefix}
        {text}
      </span>
    </span>
  );
}

export function ProjectCohortTags({
  project,
  cohort,
  onboardDate,
  showMonthFallback = false,
  size = "sm",
  className = "",
}: {
  project?: string | null;
  cohort?: CohortLike | null;
  onboardDate?: string | null;
  showMonthFallback?: boolean;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const hasCohort = Boolean(cohort?.name?.trim());
  const monthText = onboardDate ? onboardDate.slice(0, 7) : "";
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <ProjectBadge project={project} size={size} />
      {hasCohort ? (
        <CohortBadge
          kind="preservice"
          name={cohort?.name}
          mode={cohort?.mode}
          status={cohort?.status}
          size={size}
        />
      ) : showMonthFallback && monthText ? (
        <CohortBadge kind="month" name={monthText} size={size} />
      ) : null}
    </span>
  );
}

export function GroupHeader({
  kind,
  title,
  count,
  mode,
  status,
  className = "",
}: {
  kind: "project" | "cohort";
  title: string;
  count: number;
  mode?: string | null;
  status?: string | null;
  className?: string;
}) {
  const tone = kind === "project" ? getProjectToneIndex(title) : 0;
  return (
    <div
      className={`surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
        kind === "project" ? `project-group-${tone}` : ""
      } ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {kind === "project" ? (
          <ProjectBadge project={title} size="md" />
        ) : (
          <CohortBadge
            kind="preservice"
            name={title}
            mode={mode}
            status={status}
            showPrefix
            size="md"
          />
        )}
        {status && (
          <span className="text-xs font-medium text-muted">{status}</span>
        )}
      </div>
      <span className="text-xs font-semibold text-secondary tabular-nums">
        共 {count} 人
      </span>
    </div>
  );
}

export type GroupByMode = "none" | "project" | "cohort";

export interface ScopeCohortOption extends CohortPickerOption {}

export function ScopeFilterBar({
  projects,
  projectValue,
  onProjectChange,
  allProjectValue = "全部",
  allProjectLabel = "全部项目",
  projectCounts,
  showProjectPills = false,
  cohorts,
  cohortValue,
  onCohortChange,
  allCohortValue = "全部",
  allCohortLabel = "全部职前批次",
  includeUnassignedCohort = false,
  groupBy,
  onGroupByChange,
  allowCohortGroup = true,
  onResetAll,
  extraFiltered,
  extraActiveBadges,
  extraRight,
  cohortSelector,
  className = "",
}: {
  projects: readonly string[];
  projectValue: string;
  onProjectChange: (val: string) => void;
  allProjectValue?: string;
  allProjectLabel?: string;
  projectCounts?: Record<string, number>;
  showProjectPills?: boolean;
  cohorts?: readonly ScopeCohortOption[];
  cohortValue?: string;
  onCohortChange?: (val: string) => void;
  allCohortValue?: string;
  allCohortLabel?: string;
  includeUnassignedCohort?: boolean;
  groupBy?: GroupByMode;
  onGroupByChange?: (val: GroupByMode) => void;
  allowCohortGroup?: boolean;
  onResetAll?: () => void;
  extraFiltered?: boolean;
  extraActiveBadges?: React.ReactNode;
  extraRight?: React.ReactNode;
  cohortSelector?: React.ReactNode;
  className?: string;
}) {
  const { effectiveProject } = useProjectScope();
  const activeCohort = cohorts?.find((c) => c.id === cohortValue);
  const hasProjectFilter = showProjectPills && projectValue !== allProjectValue;
  const isSingleProjectSpace =
    projectValue !== allProjectValue ||
    (effectiveProject !== "全部" && Boolean(effectiveProject));
  const hasCohortFilter =
    Boolean(onCohortChange) &&
    cohortValue !== undefined &&
    cohortValue !== allCohortValue &&
    cohortValue !== "";
  const isFiltered = hasProjectFilter || hasCohortFilter || Boolean(extraFiltered);

  const hasCohortControl = Boolean(cohortSelector || (cohorts && onCohortChange));
  const groupOptions: ReadonlyArray<{ value: GroupByMode; label: string }> =
    isSingleProjectSpace
      ? allowCohortGroup
        ? [
            { value: "none", label: "不分组" },
            { value: "cohort", label: "按批次分组" },
          ]
        : [{ value: "none", label: "不分组" }]
      : allowCohortGroup
        ? [
            { value: "none", label: "不分组" },
            { value: "project", label: "按项目分组" },
            { value: "cohort", label: "按批次分组" },
          ]
        : [
            { value: "none", label: "不分组" },
            { value: "project", label: "按项目分组" },
          ];
  const hasGroupControl = Boolean(groupBy && onGroupByChange && groupOptions.length > 1);

  if (!showProjectPills && !hasCohortControl && !hasGroupControl && !extraRight && !isFiltered) {
    return null;
  }

  return (
    <BentoCard padding="sm" className={`space-y-2.5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {showProjectPills ? (
          <div
            role="group"
            aria-label="按项目快速筛选"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              aria-pressed={projectValue === allProjectValue}
              onClick={() => onProjectChange(allProjectValue)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                projectValue === allProjectValue
                  ? "border-(--brand-color) bg-(--brand-soft) text-brand ring-1 ring-(--brand-color)/30"
                  : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
              }`}
            >
              {allProjectLabel}
            </button>
            {projects.map((p) => {
              const active = projectValue === p;
              const tone = getProjectToneIndex(p);
              const cnt = projectCounts?.[p];
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onProjectChange(active ? allProjectValue : p)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                    active
                      ? `project-chip-${tone} ring-2 ring-(--brand-color)/35 shadow-xs`
                      : "border-(--border-subtle) bg-(--surface-card) text-secondary hover:bg-(--surface-hover)"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`size-2 shrink-0 rounded-full project-dot-${tone}`}
                  />
                  <span>{p}</span>
                  {cnt !== undefined && (
                    <span className="opacity-75 tabular-nums">{cnt}</span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {cohortSelector ??
              (cohorts && onCohortChange && (
                <CohortPicker
                  cohorts={cohorts}
                  value={cohortValue ?? allCohortValue}
                  onChange={onCohortChange}
                  allValue={allCohortValue}
                  allLabel={allCohortLabel}
                  allowAll={allCohortValue !== ""}
                  includeUnassigned={includeUnassignedCohort}
                />
              ))}
          </div>
        )}

        {/* Right controls: cohort selector (when pills visible) + grouping toggle + extra slot */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {showProjectPills &&
            (cohortSelector ??
              (cohorts && onCohortChange && (
                <CohortPicker
                  cohorts={cohorts}
                  value={cohortValue ?? allCohortValue}
                  onChange={onCohortChange}
                  allValue={allCohortValue}
                  allLabel={allCohortLabel}
                  allowAll={allCohortValue !== ""}
                  includeUnassigned={includeUnassignedCohort}
                />
              )))}
          {hasGroupControl && groupBy && onGroupByChange && (
            <SegmentedTabs<GroupByMode>
              size="sm"
              ariaLabel="列表分组方式"
              value={isSingleProjectSpace && groupBy === "project" ? "none" : groupBy}
              onChange={onGroupByChange}
              options={groupOptions}
            />
          )}
          {extraRight}
        </div>
      </div>

      {/* Active filter reminder strip */}
      {isFiltered && (
        <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 text-secondary">
            <span>当前筛选：</span>
            {hasProjectFilter && <ProjectBadge project={projectValue} size="xs" />}
            {hasCohortFilter && (
              <CohortBadge
                kind="preservice"
                name={cohortValue === "未分批次" ? "未分批次" : activeCohort?.name || cohortValue}
                mode={activeCohort?.mode}
                status={activeCohort?.status}
                className="max-w-full !whitespace-normal break-all"
                size="xs"
              />
            )}
            {extraActiveBadges}
          </div>
          {onResetAll && (
            <button
              type="button"
              onClick={onResetAll}
              className="text-brand inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold hover:bg-(--brand-soft)"
            >
              <FilterX className="size-3.5" aria-hidden="true" />
              清除本页筛选
            </button>
          )}
        </div>
      )}
    </BentoCard>
  );
}

/**
 * 轻量级跨页筛选记忆 Hook：
 * - 所有接入页面共享记住最近选择的「项目」
 * - 仅 syncCohort=true 的页面（档案/职前/终试/录用）之间互通「职前批次」
 * - 仅在客户端 useEffect 读取 sessionStorage 与 URL 参数，避免 SSR hydration 冲突；并在异步选项加载后自动校验重置无效值
 */
export function useScopedFilters({
  userId,
  allowedProjects,
  availableCohortIds,
  syncCohort = false,
  allProjectValue = "全部",
  allCohortValue = "全部",
  defaultCohortValue,
  allowUnassignedCohort = false,
  disableProjectMemory = false,
  visitFilters,
  freshScope = false,
}: {
  userId?: string | null;
  allowedProjects: readonly string[];
  availableCohortIds?: readonly string[];
  syncCohort?: boolean;
  allProjectValue?: string;
  allCohortValue?: string;
  defaultCohortValue?: string;
  allowUnassignedCohort?: boolean;
  disableProjectMemory?: boolean;
  /** A returning list takes priority over the last cross-page project preference. */
  visitFilters?: Record<string, string>;
  freshScope?: boolean;
}) {
  const globalScope = useProjectScope();
  const useGlobal = !disableProjectMemory && globalScope.hasProvider;

  const [localProject, setLocalProjectState] = useState<string>(allProjectValue);
  const [cohortId, setCohortIdState] = useState<string>(
    defaultCohortValue ?? allCohortValue
  );
  const [groupBy, setGroupBy] = useState<GroupByMode>(() => {
    const saved = visitFilters?.groupBy;
    return saved === "project" || saved === "cohort" ? saved : "none";
  });
  const restoredForUserRef = useRef<string | null>(null);

  const storageScope = userId || "anon";
  const projectKey = `kt_scope_project_${storageScope}`;
  const cohortKey = `kt_scope_cohort_${storageScope}`;

  const projectAllowedSet = useMemo(
    () => new Set(allowedProjects),
    [allowedProjects]
  );
  const cohortAllowedSet = useMemo(
    () => new Set(availableCohortIds || []),
    [availableCohortIds]
  );

  // 实际项目筛选值：优先同步 AppShell 全局项目空间
  const project = useGlobal
    ? globalScope.selectedProject === "全部"
      ? allProjectValue
      : projectAllowedSet.size === 0 || projectAllowedSet.has(globalScope.selectedProject)
        ? globalScope.selectedProject
        : allProjectValue
    : localProject;

  // 1. Mount-time restore from URL query (?project= / ?cohortId=) or sessionStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (restoredForUserRef.current === storageScope) return;
    restoredForUserRef.current = storageScope;

    const params = new URLSearchParams(window.location.search);
    if (!disableProjectMemory) {
      const urlProject = params.get("project");
      const savedProject =
        visitFilters?.project ?? (urlProject || (!freshScope && window.sessionStorage.getItem(projectKey)) || "");
      if (savedProject && savedProject !== allProjectValue) {
        if (projectAllowedSet.size === 0 || projectAllowedSet.has(savedProject)) {
          if (useGlobal) {
            if (urlProject || visitFilters?.project) {
              globalScope.setSelectedProject(savedProject);
            }
          } else {
            setLocalProjectState(savedProject);
          }
        }
      }
    }

    if (syncCohort) {
      const urlCohort = params.get("cohortId");
      const savedCohort =
        visitFilters?.cohortId ?? (urlCohort || (!freshScope && window.sessionStorage.getItem(cohortKey)) || "");
      if (savedCohort) {
        if (savedCohort === "未分批次" && !allowUnassignedCohort) {
          return;
        }
        if (
          savedCohort !== allCohortValue &&
          (cohortAllowedSet.size === 0 ||
            cohortAllowedSet.has(savedCohort) ||
            (savedCohort === "未分批次" && allowUnassignedCohort))
        ) {
          setCohortIdState(savedCohort);
        }
      }
    }
  }, [
    storageScope,
    projectKey,
    cohortKey,
    syncCohort,
    allProjectValue,
    allCohortValue,
    allowUnassignedCohort,
    disableProjectMemory,
    projectAllowedSet,
    cohortAllowedSet,
    visitFilters,
    freshScope,
    useGlobal,
    globalScope,
  ]);

  useEffect(() => {
    if (visitFilters) Object.assign(visitFilters, { groupBy, project, cohortId });
  }, [visitFilters, project, cohortId, groupBy]);

  // 2. Re-validate once async allowed lists load
  useEffect(() => {
    if (useGlobal) return;
    if (allowedProjects.length === 0) return;
    if (localProject !== allProjectValue && !projectAllowedSet.has(localProject)) {
      setLocalProjectState(allProjectValue);
      if (typeof window !== "undefined" && !disableProjectMemory) {
        window.sessionStorage.removeItem(projectKey);
      }
    }
  }, [useGlobal, allowedProjects, localProject, allProjectValue, projectAllowedSet, projectKey, disableProjectMemory]);

  useEffect(() => {
    if (!syncCohort || !availableCohortIds || availableCohortIds.length === 0) return;
    if (
      cohortId !== allCohortValue &&
      !(cohortId === "未分批次" && allowUnassignedCohort) &&
      !cohortAllowedSet.has(cohortId)
    ) {
      setCohortIdState(defaultCohortValue ?? allCohortValue);
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(cohortKey);
      }
    }
  }, [
    syncCohort,
    availableCohortIds,
    cohortId,
    allCohortValue,
    defaultCohortValue,
    allowUnassignedCohort,
    cohortAllowedSet,
    cohortKey,
  ]);

  const setProject = useCallback(
    (next: string) => {
      if (useGlobal) {
        globalScope.setSelectedProject(next === allProjectValue || !next ? "全部" : next);
        return;
      }
      setLocalProjectState(next);
      if (typeof window !== "undefined" && !disableProjectMemory) {
        if (next === allProjectValue || !next) {
          window.sessionStorage.removeItem(projectKey);
        } else {
          window.sessionStorage.setItem(projectKey, next);
        }
      }
    },
    [useGlobal, globalScope, allProjectValue, projectKey, disableProjectMemory]
  );

  const setCohortId = useCallback(
    (next: string) => {
      setCohortIdState(next);
      if (typeof window !== "undefined" && syncCohort) {
        if (next === allCohortValue || !next) {
          window.sessionStorage.removeItem(cohortKey);
        } else {
          window.sessionStorage.setItem(cohortKey, next);
        }
      }
    },
    [allCohortValue, cohortKey, syncCohort]
  );

  const resetScope = useCallback(() => {
    if (!useGlobal || globalScope.canSwitch) {
      setProject(allProjectValue);
    }
    if (syncCohort) {
      setCohortId(defaultCohortValue ?? allCohortValue);
    }
    setGroupBy("none");
  }, [useGlobal, globalScope.canSwitch, setProject, setCohortId, allProjectValue, syncCohort, defaultCohortValue, allCohortValue]);

  return {
    project,
    setProject,
    cohortId,
    setCohortId,
    groupBy,
    setGroupBy,
    resetScope,
  };
}
