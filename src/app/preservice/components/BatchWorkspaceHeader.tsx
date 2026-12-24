"use client";

import React from "react";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { StatusBadge } from "@/components/ui/Primitives";

export type WorkspaceTabOption<T extends string> = {
  value: T;
  label: string;
  badge?: number;
  icon?: React.ReactNode;
};

type BatchOption = {
  id: string;
  name: string;
  status: string;
};

type BatchWorkspaceHeaderProps<T extends string> = {
  batchId: string;
  batchName: string;
  batches: readonly BatchOption[];
  onBatchChange: (batchId: string) => void;
  onBack: () => void;
  tabs: readonly WorkspaceTabOption<T>[];
  activeTab: T;
  onTabChange: (tab: T) => void;
  viewSwitch?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  switchDisabled?: boolean;
  switchHint?: string;
};

export function BatchWorkspaceHeader<T extends string>({
  batchId,
  batchName,
  batches,
  onBatchChange,
  onBack,
  tabs,
  activeTab,
  onTabChange,
  viewSwitch,
  meta,
  actions,
  switchDisabled = false,
  switchHint,
}: BatchWorkspaceHeaderProps<T>) {
  return (
    <header className="min-w-0 space-y-2">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-(--border-subtle) pb-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            disabled={switchDisabled}
            title={switchHint}
            className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            返回
          </button>
          <nav aria-label="面包屑" className="flex min-w-0 items-center gap-1.5 text-xs text-secondary">
            <span className="shrink-0 font-semibold">职前培训</span>
            <span aria-hidden="true">/</span>
          </nav>
          <label className="min-w-0">
            <span className="sr-only">当前批次</span>
            <span className="relative block min-w-0">
              <select
                aria-label="当前批次"
                value={batchId}
                disabled={switchDisabled}
                title={switchHint}
                onChange={(event) => onBatchChange(event.target.value)}
                className="select-refined h-8 min-w-[11rem] max-w-[min(32rem,70vw)] !py-0 pr-8 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {batches.map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    {batch.name} · {batch.status}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
            </span>
          </label>
          {meta}
          <span className="sr-only">{batchName}</span>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {actions}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-(--border-subtle)">
        <div
          role="tablist"
          aria-label="职前培训模块"
          className="-mb-px flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const selected = tab.value === activeTab;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onTabChange(tab.value)}
                className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors ${
                  selected
                    ? "border-(--brand-color) text-brand"
                    : "border-transparent text-secondary hover:border-(--border-strong) hover:text-(--page-text)"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge != null && tab.badge > 0 && (
                  <StatusBadge
                    tone={selected ? "brand" : "neutral"}
                    label={String(tab.badge)}
                    className="!px-1.5 !py-0 text-[10px] tabular-nums"
                  />
                )}
              </button>
            );
          })}
        </div>
        {viewSwitch && (
          <div className="flex shrink-0 items-center gap-2 pb-1.5">
            {viewSwitch}
          </div>
        )}
      </div>
    </header>
  );
}
