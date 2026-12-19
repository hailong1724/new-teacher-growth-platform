"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

export interface SearchableOption {
  value: string;
  label: string;
  meta?: string;
  disabled?: boolean;
  disabledReason?: string;
}

type SearchableOptionPickerProps = {
  label: string;
  placeholder?: string;
  emptyOptionLabel: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  className?: string;
};

/**
 * 可搜索的单选下拉：选项多时按名称或补充信息过滤，避免长列表里逐条寻找。
 * 面板采用内联展开，在弹窗内也不会被裁切。
 */
export function SearchableOptionPicker({
  label,
  placeholder,
  emptyOptionLabel,
  value,
  onChange,
  options,
  className = "",
}: SearchableOptionPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const instance = useId();
  const labelId = `${instance}-label`;
  const listId = `${instance}-list`;
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((option) =>
      `${option.label} ${option.meta ?? ""}`.toLowerCase().includes(term)
    );
  }, [options, query]);

  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  };

  const choose = (next: string, disabled?: boolean) => {
    if (disabled) return;
    onChange(next);
    close(true);
  };

  const clear = () => {
    onChange("");
    close(true);
  };

  return (
    <div
      ref={rootRef}
      className={`relative min-w-0 ${className}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          close(true);
        }
      }}
    >
      <span id={labelId} className="mb-1.5 block text-sm font-medium text-secondary">
        {label}
      </span>
      <div className="flex items-center gap-1">
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-labelledby={`${labelId} ${instance}-value`}
          onClick={() => setOpen((prev) => !prev)}
          className="input-refined flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs"
        >
          <span
            id={`${instance}-value`}
            className={`truncate ${selected ? "text-(--page-text)" : "text-muted"}`}
          >
            {selected ? selected.label : emptyOptionLabel}
          </span>
          <ChevronDown
            aria-hidden
            className={`size-4 shrink-0 text-secondary transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
        {value && (
          <button
            type="button"
            onClick={clear}
            aria-label="清除选择"
            title="清除选择"
            className="surface-subtle inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-(--border-subtle) text-secondary hover:text-(--page-text)"
          >
            <X aria-hidden className="size-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="mt-1 overflow-hidden rounded-xl border border-(--border-subtle) bg-(--surface-card) shadow-lg">
          <div className="border-b border-(--border-subtle) p-2">
            <div className="relative">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted"
              />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={placeholder ?? "输入关键词搜索"}
                aria-label={`搜索${label}`}
                className="input-refined w-full py-1.5 pr-3 pl-8 text-xs"
              />
            </div>
          </div>
          <div id={listId} role="listbox" aria-label={label} className="max-h-60 overflow-y-auto p-1">
            <button
              type="button"
              role="option"
              aria-selected={!value}
              onClick={() => choose("")}
              className={`block w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-xs ${
                !value ? "surface-brand-soft font-semibold" : "text-secondary hover:bg-(--surface-hover)"
              }`}
            >
              {emptyOptionLabel}
            </button>
            {filtered.map((option) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                disabled={option.disabled}
                title={option.disabled ? option.disabledReason ?? "不可选择" : undefined}
                onClick={() => choose(option.value, option.disabled)}
                className={`mt-0.5 flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                  option.disabled
                    ? "cursor-not-allowed text-muted opacity-60"
                    : option.value === value
                      ? "surface-brand-soft cursor-pointer font-semibold"
                      : "cursor-pointer text-(--page-text) hover:bg-(--surface-hover)"
                }`}
              >
                <span className="min-w-0 truncate">{option.label}</span>
                <span className="flex shrink-0 items-center gap-1 text-[11px] font-normal">
                  {option.meta && <span className="max-w-40 truncate text-secondary">{option.meta}</span>}
                  {option.disabled && (
                    <span className="surface-subtle rounded-full border border-(--border-subtle) px-1.5 py-0.5">
                      {option.disabledReason ?? "不可选"}
                    </span>
                  )}
                </span>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="px-3 py-4 text-center text-xs text-secondary">没有匹配的选项</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
