"use client";

import { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Feather, Sprout } from "lucide-react";
import { THEMES, useTheme } from "./ThemeContext";

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  const pillId = useId();
  const reduce = useReducedMotion();

  return (
    <div role="group" aria-label="切换页面视觉风格"
      className="surface-subtle inline-flex shrink-0 rounded-full border p-0.5">
      {THEMES.map(({ key, name, description, swatches }) => {
        const active = theme === key;
        const Icon = key === "sprout" ? Sprout : Feather;
        return (
          <button
            key={key}
            type="button"
            title={description}
            aria-label={name}
            aria-pressed={active}
            onClick={() => setTheme(key)}
            className={`relative isolate flex h-8 cursor-pointer items-center gap-1 rounded-full px-2 text-xs whitespace-nowrap sm:gap-1.5 sm:px-3 ${
              active ? "text-brand font-bold" : "text-secondary font-medium hover:text-(--page-text)"
            }`}
          >
            {active && (
              <motion.span
                layoutId={reduce ? undefined : pillId}
                transition={{ type: "spring", stiffness: 480, damping: 36 }}
                className="absolute inset-0 -z-10 rounded-full border border-(--brand-color) bg-(--surface-card) shadow-xs"
              />
            )}
            <Icon aria-hidden="true" className="hidden size-4 sm:block" color={swatches[1]} />
            <span aria-hidden="true" className="size-2 rounded-full sm:hidden" style={{ background: swatches[1] }} />
            <span className="hidden sm:inline">{name}</span>
            <span className="sm:hidden">{key === "sprout" ? "萌芽" : "青墨"}</span>
          </button>
        );
      })}
    </div>
  );
}
