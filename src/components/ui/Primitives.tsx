"use client";

import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronDown, HelpCircle } from "lucide-react";
import { AllCaughtUpIllustration, CompassIllustration, EmptyGardenIllustration } from "./Illustrations";

type SegmentedTabsProps<T> = {
  options: ReadonlyArray<{ value: T; label: string; badge?: string | number; icon?: React.ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  id?: string;
  size?: "sm" | "md";
  className?: string;
  ariaLabel?: string;
};

export function SegmentedTabs<T extends string | number>({
  options, value, onChange, id, size = "md", className = "", ariaLabel,
}: SegmentedTabsProps<T>) {
  const instance = useId();
  const pillId = `tabs-${id ?? instance}`;
  const reduce = useReducedMotion();
  return (
    <div id={id} role="group" aria-label={ariaLabel}
      className={`surface-subtle inline-flex max-w-full flex-wrap gap-1 rounded-2xl border p-1 ${className}`}>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button key={opt.value} type="button" aria-pressed={active} onClick={() => onChange(opt.value)}
            className={`relative isolate inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl ${
              size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm"
            } ${active ? "text-brand font-bold" : "text-secondary font-medium hover:bg-(--surface-hover)"}`}>
            {active && (
              <motion.span
                layoutId={reduce ? undefined : pillId}
                transition={{ type: "spring", stiffness: 460, damping: 36 }}
                className="absolute inset-0 -z-10 rounded-xl border border-(--brand-color) bg-(--surface-card) shadow-xs"
              />
            )}
            {opt.icon}
            {opt.label}
            {opt.badge != null && (
              <span className="surface-brand-soft rounded-full px-1.5 text-xs tabular-nums">{opt.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const paddingClasses = { none: "p-0", sm: "p-3", md: "p-4 sm:p-5", lg: "p-5 sm:p-7" };
const cardTints = {
  brand: "var(--brand-soft)",
  warm: "var(--warm-soft)",
  growth: "var(--growth-soft)",
  subtle: "var(--surface-subtle)",
};

type BentoCardProps = {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  tone?: "default" | keyof typeof cardTints;
  padding?: keyof typeof paddingClasses;
  id?: string;
  as?: "section" | "div" | "article";
  ariaLabel?: string;
};

export function BentoCard({
  children, className = "", interactive, tone = "default", padding = "md", id, as: Tag = "div", ariaLabel,
}: BentoCardProps) {
  return (
    <Tag id={id} aria-label={ariaLabel}
      className={`card-surface ${interactive ? "card-interactive" : ""} ${paddingClasses[padding]} ${className}`}
      style={tone === "default" ? undefined : {
        background: `linear-gradient(135deg, color-mix(in oklab, ${cardTints[tone]} 78%, var(--surface-card)), var(--surface-card))`,
      }}>
      {children}
    </Tag>
  );
}

type SmoothDisclosureProps = {
  /** Inline label content, without heading elements. */
  summary: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  summaryClassName?: string;
  id?: string;
};

export function SmoothDisclosure({
  summary, children, defaultOpen = false, className = "", summaryClassName = "", id,
}: SmoothDisclosureProps) {
  return (
    <details id={id} open={defaultOpen} className={`disclosure-refined ${className}`}>
      <summary className={`text-sm font-semibold ${summaryClassName}`}>
        <span>{summary}</span>
        <ChevronDown aria-hidden="true" className="disclosure-chevron size-4 shrink-0" />
      </summary>
      <div className="disclosure-body">{children}</div>
    </details>
  );
}

type InfoTipProps = {
  content: React.ReactNode;
  label?: string;
  triggerText?: string;
  className?: string;
  align?: "left" | "right" | "center";
};

export function InfoTip({ content, label, triggerText, className = "", align = "center" }: InfoTipProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const button = trigger.current;
    const tip = panel.current;
    if (!open || !button || !tip) return;

    // Portal outside scrolling cards and transformed ancestors, using viewport coordinates.
    const position = () => {
      const rect = button.getBoundingClientRect();
      const { clientWidth, clientHeight } = document.documentElement;
      const offset = align === "left" ? 0 : align === "right" ? 1 : 0.5;
      const left = rect.left + (rect.width - tip.offsetWidth) * offset;
      const above = rect.top - 24;
      const below = clientHeight - rect.bottom - 24;
      const flip = below < tip.scrollHeight && above > below;
      tip.style.maxHeight = `${Math.max(0, flip ? above : below)}px`;
      tip.style.left = `${Math.max(16, Math.min(left, clientWidth - tip.offsetWidth - 16))}px`;
      tip.style.top = `${flip ? rect.top - tip.offsetHeight - 8 : rect.bottom + 8}px`;
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!button.contains(target) && !tip.contains(target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      button.focus();
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(button);
    observer.observe(tip);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", position, { capture: true, passive: true });
    window.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [open, align]);

  return (
    <>
      <button ref={trigger} type="button" aria-label={label || "查看口径说明"}
        aria-expanded={open} aria-controls={open ? id : undefined} aria-describedby={open ? id : undefined}
        onClick={() => setOpen((shown) => !shown)}
        className={`text-brand inline-flex min-h-6 min-w-6 cursor-pointer items-center justify-center gap-1 rounded-md text-xs hover:underline ${className}`}>
        <HelpCircle aria-hidden="true" className="size-4" />{triggerText}
      </button>
      {open && createPortal(
        <div id={id} ref={panel} role="status"
          className="fixed z-[100] w-[min(20rem,calc(100vw-2rem))] max-w-[calc(100%-32px)] overflow-auto rounded-xl border border-(--control-border) bg-(--surface-elevated) p-3 text-sm leading-relaxed wrap-anywhere text-(--page-text) shadow-lg">
          {content}
        </div>,
        document.body
      )}
    </>
  );
}

type TactileCheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
};

export function TactileCheckbox({
  checked, onChange, label, description, disabled, className = "", id, name,
}: TactileCheckboxProps) {
  const generated = useId();
  const inputId = id ?? generated;
  const reduce = useReducedMotion();
  return (
    <label htmlFor={inputId} className={`relative inline-flex items-start gap-2.5 ${disabled ? "cursor-not-allowed" : "cursor-pointer"} ${className}`}>
      <input type="checkbox" id={inputId} name={name} checked={checked} disabled={disabled}
        aria-label={label == null ? name : undefined}
        aria-labelledby={label != null ? `${inputId}-label` : undefined}
        aria-describedby={description != null ? `${inputId}-description` : undefined}
        onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <motion.span aria-hidden="true" initial={false}
        animate={{ scale: checked && !reduce ? [0.9, 1.08, 1] : 1 }}
        transition={{ duration: reduce ? 0 : 0.22 }}
        className="checkbox-box grid size-5 shrink-0 place-items-center rounded-md border border-(--control-border) bg-(--surface-card) peer-checked:border-(--brand-color) peer-checked:bg-(--brand-soft) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--brand-color) peer-disabled:border-dashed peer-disabled:bg-(--surface-subtle)">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="var(--brand-color)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <motion.path d="m3 8 3.25 3.25L13 4.5" strokeDasharray="16" initial={false}
            animate={{ strokeDashoffset: checked ? 0 : 16 }} transition={{ duration: reduce ? 0 : 0.22 }} />
        </svg>
      </motion.span>
      <span className="text-sm font-medium">
        {label != null && <span id={`${inputId}-label`}>{label}</span>}
        {description != null && <span id={`${inputId}-description`} className="text-secondary mt-1 block text-xs font-normal">{description}</span>}
      </span>
    </label>
  );
}

type SelectFieldProps = {
  label?: React.ReactNode;
  wrapperClassName?: string;
} & React.SelectHTMLAttributes<HTMLSelectElement>;

export function SelectField({ label, wrapperClassName, className = "", id, ...props }: SelectFieldProps) {
  const generated = useId();
  const selectId = id ?? generated;
  return (
    <div className={wrapperClassName}>
      {label != null && <label htmlFor={selectId} className="text-secondary mb-1.5 block text-sm font-medium">{label}</label>}
      <select {...props} id={selectId} className={`select-refined ${className}`} />
    </div>
  );
}

const badgeTones = {
  brand: "surface-brand-soft",
  success: "surface-growth-soft",
  warm: "surface-warm-soft",
  danger: "surface-danger-soft",
  neutral: "surface-subtle text-secondary",
};

type StatusBadgeProps = {
  label: string;
  tone?: keyof typeof badgeTones;
  icon?: React.ReactNode;
  className?: string;
};

export function StatusBadge({ label, tone = "brand", icon, className = "" }: StatusBadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${badgeTones[tone]} ${className}`}>
      {icon}{label}
    </span>
  );
}

const illustrations = {
  garden: EmptyGardenIllustration,
  "caught-up": AllCaughtUpIllustration,
  compass: CompassIllustration,
};

type EmptyStateProps = {
  illustration?: keyof typeof illustrations;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
};

export function EmptyState({
  illustration = "garden", title, description, action, compact, className = "",
}: EmptyStateProps) {
  const Illustration = illustrations[illustration];
  return (
    <div className={`flex flex-col items-center text-center ${compact ? "gap-1 p-3" : "gap-2 p-8"} ${className}`}>
      <Illustration className={compact ? "w-16" : "w-32"} />
      <p className={`font-semibold ${compact ? "text-xs" : "text-base"}`}>{title}</p>
      {description && <p className="text-secondary max-w-sm text-sm">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
