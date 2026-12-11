"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Palette } from "lucide-react";
import { THEMES, useTheme } from "./ThemeContext";

export function ThemeSwitcher() {
  const { theme, themeMeta, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="切换页面视觉风格"
        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white/85 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
      >
        <Palette className="w-3.5 h-3.5 text-slate-500" />
        <span className="hidden md:inline">外观：{themeMeta.name}</span>
        <span className="inline-flex items-center gap-0.5">
          <span
            className="w-2.5 h-2.5 rounded-full border border-black/15"
            style={{ backgroundColor: themeMeta.swatches[0] }}
          />
          <span
            className="w-2.5 h-2.5 rounded-full border border-black/15"
            style={{ backgroundColor: themeMeta.swatches[1] }}
          />
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white border border-slate-200 shadow-xl p-2 z-50">
          <div className="px-2.5 py-1.5 text-[11px] font-bold text-slate-500 flex items-center justify-between">
            <span>视觉风格探索（实时生效）</span>
            <span className="text-[10px] font-medium text-slate-400">刷新自动记住</span>
          </div>
          <div className="space-y-1 mt-1">
            {THEMES.map((item) => {
              const active = item.key === theme;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setTheme(item.key);
                    setOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-xl transition-colors flex items-start justify-between gap-2.5 cursor-pointer ${
                    active
                      ? "bg-slate-100 text-slate-900"
                      : "hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-0.5 flex flex-col gap-0.5 shrink-0 p-1 rounded-lg bg-slate-100 border border-slate-200/80">
                      <div className="flex items-center gap-0.5">
                        <span
                          className="w-3 h-3 rounded-xs border border-black/10"
                          style={{ backgroundColor: item.swatches[0] }}
                        />
                        <span
                          className="w-3 h-3 rounded-xs border border-black/10"
                          style={{ backgroundColor: item.swatches[1] }}
                        />
                      </div>
                      <span
                        className="w-6.5 h-1.5 rounded-xs border border-black/10"
                        style={{ backgroundColor: item.swatches[2] }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900">
                          {item.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 font-semibold">
                          {item.tag}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {item.description}
                      </div>
                    </div>
                  </div>
                  {active && (
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
