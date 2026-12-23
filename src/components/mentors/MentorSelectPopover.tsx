"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, MapPin, Search, X } from "lucide-react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { ProjectBadge } from "@/components/ui/ScopeBadges";
import { StatusBadge } from "@/components/ui/Primitives";

export interface MentorSelectOption {
  id: string;
  name: string;
  project: string;
  campus?: string | null;
  specialty?: string | null;
  maxCapacity: number;
  activeCount: number;
  status?: string | null;
  onlineProjects?: string[];
}

export interface MentorSelectPopoverProps {
  value: string;
  onChange: (mentorId: string) => void;
  mentors: MentorSelectOption[];
  targetProject?: string;
  ariaLabel: string;
  placeholder?: string;
  compact?: boolean;
}

const UNAVAILABLE_STATUSES = ["暂停带教", "暂休", "停用"];

function isUnavailableStatus(status?: string | null): boolean {
  return UNAVAILABLE_STATUSES.includes(status || "");
}

function remainingOf(mentor: MentorSelectOption): number {
  return Math.max(0, mentor.maxCapacity - mentor.activeCount);
}

function specialtyTags(specialty?: string | null): string[] {
  if (!specialty) return [];
  return Array.from(
    new Set(
      specialty
        .split(/[\/、,，·;；\s]+/)
        .map((tag) => tag.trim())
        .filter(Boolean)
    )
  ).slice(0, 4);
}

type QuickFilter = "all" | "same" | "free";

export function MentorSelectPopover({
  value,
  onChange,
  mentors,
  targetProject,
  ariaLabel,
  placeholder = "选择带教导师",
  compact = false,
}: MentorSelectPopoverProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<QuickFilter>("all");

  const selected = mentors.find((mentor) => mentor.id === value) ?? null;

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setFilter("all");
  }, [open]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return mentors.filter((mentor) => {
      if (filter === "same" && targetProject && mentor.project !== targetProject) {
        return false;
      }
      if (filter === "free" && (isUnavailableStatus(mentor.status) || remainingOf(mentor) <= 0)) {
        return false;
      }
      if (!keyword) return true;
      return [mentor.name, mentor.project, mentor.campus, mentor.specialty].some((field) =>
        (field || "").toLowerCase().includes(keyword)
      );
    });
  }, [mentors, query, filter, targetProject]);

  const hasUnavailableOrFull = useMemo(
    () => mentors.some((mentor) => isUnavailableStatus(mentor.status) || remainingOf(mentor) <= 0),
    [mentors]
  );

  const filterPills: Array<{ key: QuickFilter; label: string }> = [
    { key: "all", label: "全部" },
    ...(targetProject ? [{ key: "same" as const, label: "仅同项目" }] : []),
    ...(hasUnavailableOrFull ? [{ key: "free" as const, label: "仅看有空余" }] : []),
  ];

  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={`input-refined flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl font-semibold ${
          compact ? "px-2 py-1 text-xs" : "px-3 py-2 text-sm"
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {selected ? (
            <>
              <span className="min-w-0 truncate font-bold text-(--page-text)">{selected.name}</span>
              <ProjectBadge project={selected.project} size="xs" />
              <span className="shrink-0 text-[11px] font-medium text-secondary">
                还可带 {remainingOf(selected)} 位
              </span>
            </>
          ) : (
            <span className="truncate text-muted">{placeholder}</span>
          )}
        </span>
        <ChevronDown className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
      </button>

      <ModalPortal open={open} onClose={() => setOpen(false)} maxWidth="max-w-lg">
        <div className="space-y-3" role="group" aria-label={ariaLabel}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-(--page-text)">选择带教导师</h2>
              <p className="mt-0.5 text-xs text-secondary">
                {targetProject
                  ? `优先看 ${targetProject} 项目导师；按姓名、校区或擅长领域搜索，点击即可选中。`
                  : "按姓名、项目、校区或擅长领域搜索，点击即可选中。"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭导师选择"
              className="btn-secondary shrink-0 rounded-lg p-1.5 text-secondary"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="搜索导师姓名、项目、校区或擅长领域"
              placeholder="搜索姓名 / 项目 / 校区 / 擅长领域"
              className="input-refined w-full py-2 pl-8 pr-2.5 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {filterPills.map((pill) => (
              <button
                key={pill.key}
                type="button"
                aria-pressed={filter === pill.key}
                onClick={() => setFilter(pill.key)}
                className={`cursor-pointer rounded-full border px-3 py-1 font-semibold transition-colors ${
                  filter === pill.key
                    ? "surface-brand-soft border-(--brand-color) text-brand"
                    : "border-(--border-subtle) text-secondary hover:border-(--brand-color)"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-0.5"
          >
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-(--border-subtle) surface-subtle px-3 py-6 text-center text-xs text-secondary">
                没有匹配的导师，试试更短的关键词或切换筛选。
              </div>
            ) : (
              filtered.map((mentor) => {
                const remaining = remainingOf(mentor);
                const unavailable = isUnavailableStatus(mentor.status);
                const disabled = unavailable || remaining <= 0;
                const active = mentor.id === value;
                const tags = specialtyTags(mentor.specialty);
                return (
                  <button
                    key={mentor.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    disabled={disabled}
                    onClick={() => {
                      onChange(mentor.id);
                      setOpen(false);
                    }}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? "surface-brand-soft border-(--brand-color)"
                        : "surface-subtle border-(--border-subtle)"
                    } ${
                      disabled
                        ? "cursor-not-allowed opacity-60"
                        : "cursor-pointer hover:border-(--brand-color)"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-(--page-text)">
                            {mentor.name}
                          </span>
                          <ProjectBadge project={mentor.project} size="xs" />
                          {targetProject && (
                            <StatusBadge
                              tone={mentor.project === targetProject ? "success" : "warm"}
                              label={mentor.project === targetProject ? "同项目" : "跨项目"}
                              className="!px-2 !py-0.5 !text-[11px]"
                            />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-secondary">
                          {mentor.campus && (
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin className="size-3" aria-hidden="true" />
                              {mentor.campus}
                            </span>
                          )}
                          <span className="tabular-nums">
                            当前 {mentor.activeCount} / {mentor.maxCapacity} 位 · 还可带{" "}
                            {remaining} 位
                          </span>
                        </div>
                        {tags.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full border border-(--border-subtle) px-2 py-0.5 text-[11px] text-secondary"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 self-center">
                        {active ? (
                          <Check className="size-4 text-brand" aria-label="当前已选" />
                        ) : disabled ? (
                          <StatusBadge
                            tone={unavailable ? "warm" : "danger"}
                            label={unavailable ? mentor.status || "暂停带教" : "已满"}
                            className="!px-2 !py-0.5 !text-[11px]"
                          />
                        ) : null}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </ModalPortal>
    </>
  );
}

export default MentorSelectPopover;
