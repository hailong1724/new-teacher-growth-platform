"use client";

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown, HelpCircle, X } from "lucide-react";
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
      <button ref={trigger} type="button" aria-label={label || "查看说明"}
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
    <div className={`flex flex-col items-center text-center ${compact ? "gap-1 p-3" : "gap-1.5 p-5"} ${className}`}>
      <Illustration className={compact ? "w-14" : "w-24"} />
      <p className={`font-semibold ${compact ? "text-xs" : "text-sm"}`}>{title}</p>
      {description && <p className="text-secondary max-w-sm text-xs">{description}</p>}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}

type SlideDrawerProps = {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: string;
};

export function SlideDrawer({
  open, onClose, title, subtitle, headerExtra, footer, children, maxWidth,
}: SlideDrawerProps) {
  const [mounted, setMounted] = useState(false);
  const reduce = useReducedMotion();
  const titleId = useId();

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduce ? 0 : 0.15 }}
        onClick={onClose}
        className="fixed inset-0 z-[90] bg-(--scrim) backdrop-blur-xs flex"
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          initial={reduce ? { opacity: 1 } : { x: "100%" }}
          animate={reduce ? { opacity: 1, x: 0 } : { x: 0 }}
          exit={reduce ? { opacity: 0 } : { x: "100%" }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 38 }}
          onClick={(e) => e.stopPropagation()}
          className={`ml-auto flex h-full w-full ${maxWidth ?? "max-w-xl"} flex-col border-l border-(--border-subtle) bg-(--surface-card) text-(--page-text) shadow-2xl`}
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-(--border-subtle) bg-(--surface-card) px-5 py-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-extrabold leading-snug">{title}</h2>
              {subtitle != null && <p className="text-secondary mt-0.5 text-xs">{subtitle}</p>}
              {headerExtra != null && <div className="mt-2">{headerExtra}</div>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭抽屉"
              className="btn-secondary !p-2 shrink-0"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
          {footer != null && (
            <div className="border-t border-(--border-subtle) bg-(--surface-elevated) px-5 py-3.5">{footer}</div>
          )}
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

type ScoreStepperProps = {
  value: number | "";
  onChange: (value: number | "") => void;
  min?: number;
  max?: number;
  step?: number;
  label?: React.ReactNode;
  hint?: React.ReactNode;
  disabled?: boolean;
  allowEmpty?: boolean;
  preserveInput?: boolean;
  quickValues?: ReadonlyArray<{ label: string; value: number }>;
  placeholder?: string;
  className?: string;
  id?: string;
};

export function ScoreStepper({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  label,
  hint,
  disabled,
  allowEmpty,
  preserveInput,
  quickValues,
  placeholder,
  className = "",
  id,
}: ScoreStepperProps) {
  const generated = useId();
  const inputId = id ?? `score-${generated}`;
  const numVal = value === "" ? NaN : Number(value);
  const round = (n: number) => Math.round(n * 100) / 100;
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  const decrement = () => {
    if (disabled) return;
    if (value === "") {
      onChange(round(min));
      return;
    }
    const next = clamp(numVal - step);
    onChange(round(next));
  };

  const increment = () => {
    if (disabled) return;
    if (value === "") {
      const start = min > 0 ? min : step === 0.5 ? 0.5 : min;
      onChange(round(Math.min(max, Math.max(min, start))));
      return;
    }
    const next = clamp(numVal + step);
    onChange(round(next));
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.value === "") {
      if (allowEmpty) onChange("");
      return;
    }
    const parsed = Number(e.target.value);
    if (Number.isNaN(parsed)) return;
    onChange(preserveInput ? parsed : round(clamp(parsed)));
  };

  return (
    <div className={className}>
      {(label != null || quickValues != null) && (
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-baseline">
            {label != null && (
              <label htmlFor={inputId} className="text-sm font-semibold text-(--page-text)">{label}</label>
            )}
            {hint != null && <span className="text-muted ml-1.5 text-xs">{hint}</span>}
          </div>
          {quickValues != null && quickValues.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {quickValues.map((q) => (
                <button
                  key={`${q.label}-${q.value}`}
                  type="button"
                  disabled={disabled}
                  aria-label={preserveInput && typeof label === "string" ? label + "填入" + q.label : undefined}
                  onClick={() => onChange(q.value)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                    value !== "" && numVal === q.value
                      ? "surface-brand-soft border-(--brand-color)"
                      : "border-(--border-subtle) hover:border-(--brand-color) hover:bg-(--brand-soft)"
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || value !== "" && numVal <= min}
          onClick={decrement}
          aria-label={preserveInput && typeof label === "string" ? "减少" + label : "减少分值"}
          className="btn-secondary !h-11 !min-w-11 !px-0 shrink-0 cursor-pointer text-base font-bold"
        >
          −
        </button>
        <input
          id={inputId}
          type="number"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          placeholder={placeholder}
          value={value}
          onChange={handleInputChange}
          className="input-refined h-11 min-w-[4.75rem] flex-1 px-2 text-center text-base font-extrabold tabular-nums"
        />
        <button
          type="button"
          disabled={disabled || value !== "" && numVal >= max}
          onClick={increment}
          aria-label={preserveInput && typeof label === "string" ? "增加" + label : "增加分值"}
          className="btn-secondary !h-11 !min-w-11 !px-0 shrink-0 cursor-pointer text-base font-bold"
        >
          +
        </button>
      </div>
    </div>
  );
}
