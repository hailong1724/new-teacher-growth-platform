"use client";

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

export function PageWrapper({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 1 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerGrid({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: reduce ? 0 : 0.055 },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      variants={{
        hidden: reduce ? { opacity: 1 } : { opacity: 0, y: 14 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedNumber({
  value,
  suffix = "",
  decimals = 0,
}: {
  value: number;
  suffix?: string;
  decimals?: number;
}) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(reduce ? value : 0);

  useEffect(() => {
    if (reduce) {
      setDisplay(value);
      return;
    }
    let start: number | null = null;
    const duration = 650;
    const from = 0;
    let raf = 0;

    const tick = (ts: number) => {
      if (!start) start = ts;
      const p = Math.min((ts - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(from + (value - from) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);

  return (
    <span>
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}

export function ScoreRing({
  value,
  max = 100,
  size = 64,
  strokeWidth = 6,
  color = "var(--brand-color)",
  trackColor = "var(--border-subtle)",
  label,
}: {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(1, value / max));
  const offset = circumference * (1 - pct);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={label || `${value}/${max}`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: reduce ? offset : circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: reduce ? 0 : 0.85, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-xs font-bold text-(--page-text)">{value}</span>
        <span className="text-[9px] text-(--text-muted) mt-0.5">/{max}</span>
      </div>
    </div>
  );
}

const openDialogs: HTMLElement[] = [];
const dialogFocusable = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable="true"]';

function dialogStops(dialog: HTMLElement) {
  return Array.from(dialog.querySelectorAll<HTMLElement>(dialogFocusable)).filter(
    (el) => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert], [aria-hidden=true]") &&
      el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible"
  );
}

export function ModalPortal({
  open,
  onClose,
  children,
  maxWidth = "max-w-xl",
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const reduce = useReducedMotion();

  const dialogRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);

  // Remember the trigger before React mounts an auto-focused child.
  useLayoutEffect(() => {
    if (open) return;
    const remember = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const focusTarget = event.type === "pointerdown"
        ? target.closest<HTMLElement>(dialogFocusable) : target;
      if (focusTarget) opener.current = focusTarget;
    };
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      opener.current = document.activeElement;
    }
    document.addEventListener("focusin", remember);
    document.addEventListener("pointerdown", remember, true);
    return () => {
      document.removeEventListener("focusin", remember);
      document.removeEventListener("pointerdown", remember, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    dialog.inert = false;
    const namedPanel = dialog.querySelector<HTMLElement>('[role="dialog"],[role="alertdialog"]');
    if (namedPanel) {
      // A few callers already name their inner panel; keep only one dialog role.
      for (const attr of ["role", "aria-modal", "aria-label", "aria-labelledby"]) dialog.removeAttribute(attr);
    } else {
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-label", "对话框");
    }
    const heading = namedPanel ? null : dialog.querySelector<HTMLElement>("h1,h2,h3,h4,h5,h6,[role=heading]");
    if (heading) {
      if (!heading.id) heading.id = titleId;
      dialog.setAttribute("aria-labelledby", heading.id);
    } else {
      dialog.removeAttribute("aria-labelledby");
    }
    const activeElement = document.activeElement;
    const previous = opener.current || (activeElement instanceof HTMLElement &&
      activeElement !== document.body && !dialog.contains(activeElement) ? activeElement : null);
    openDialogs.push(dialog);
    const isTop = () => openDialogs.at(-1) === dialog;
    const focusFirst = () => (dialogStops(dialog)[0] || dialog).focus({ preventScroll: true });
    if (!dialog.contains(document.activeElement)) focusFirst();
    const onFocus = (event: FocusEvent) => {
      if (isTop() && !dialog.contains(event.target as Node)) focusFirst();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!isTop()) return;
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const stops = dialogStops(dialog);
      const active = document.activeElement;
      if (!stops.length || !stops.includes(active as HTMLElement) ||
          (event.shiftKey ? active === stops[0] : active === stops.at(-1))) {
        event.preventDefault();
        ((event.shiftKey ? stops.at(-1) : stops[0]) || dialog).focus({ preventScroll: true });
      }
    };
    document.addEventListener("focusin", onFocus);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("focusin", onFocus);
      window.removeEventListener("keydown", onKey);
      const wasTop = isTop();
      const index = openDialogs.lastIndexOf(dialog);
      if (index !== -1) openDialogs.splice(index, 1);
      dialog.inert = true;
      if (wasTop && previous?.isConnected && !previous.matches(":disabled") && !previous.closest("[inert]")) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open, titleId]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: "none" }}
          transition={{ duration: reduce ? 0 : 0.12 }}
          onClick={() => { if (openDialogs.at(-1) === dialogRef.current) closeRef.current(); }}
          className="fixed inset-0 z-50 bg-(--scrim) backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="对话框"
            tabIndex={-1}
            initial={reduce ? { opacity: 1 } : { opacity: 0.92, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: "var(--surface-card)",
              borderColor: "var(--border-subtle)",
              color: "var(--page-text)",
            }}
            className={`my-auto rounded-2xl border shadow-2xl w-full ${maxWidth} p-4 sm:p-6 relative z-10`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const petalColors = ["var(--brand-color)", "var(--growth-color)", "var(--warm-color)"];

export function CelebrateBurst({ active, className = "" }: { active: boolean; className?: string }) {
  const reduce = useReducedMotion();
  if (!active || reduce) return null;

  return (
    <span aria-hidden="true" className={`pointer-events-none absolute inset-0 ${className}`}>
      {Array.from({ length: 8 }, (_, i) => {
        const angle = i * Math.PI / 4;
        const distance = i % 2 ? 32 : 42;
        return (
          <motion.span
            key={i}
            className="absolute top-1/2 left-1/2 -mt-1 -ml-0.5 h-2 w-1 rounded-tl-full rounded-br-full"
            style={{ backgroundColor: petalColors[i % petalColors.length] }}
            initial={{ x: 0, y: 0, opacity: 0, scale: 0.5 }}
            animate={{
              x: Math.cos(angle) * distance,
              y: Math.sin(angle) * distance,
              rotate: i * 45 + 70,
              scale: [0.5, 1, 0.7],
              opacity: [0, 1, 0],
            }}
            transition={{ duration: 0.65, ease: "easeOut" }}
          />
        );
      })}
    </span>
  );
}
