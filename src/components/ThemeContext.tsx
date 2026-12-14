"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeKey = "sprout" | "ink";

export interface ThemeMeta {
  key: ThemeKey;
  name: string;
  tag: string;
  description: string;
  swatches: [string, string, string];
}

export const THEMES: ThemeMeta[] = [
  {
    key: "sprout",
    name: "温润萌芽",
    tag: "默认",
    description: "暖纸画布 · 松石青绿 · 琥珀点缀",
    swatches: ["#ede7d8", "#0f766e", "#faf8f3"],
  },
  {
    key: "ink",
    name: "青墨专注",
    tag: "理性",
    description: "深青墨侧栏 · 净白画布 · 专注阅读",
    swatches: ["#13223d", "#1e40af", "#f5f7fb"],
  },
];

const STORAGE_KEY = "ntgp-theme";

function resolveTheme(saved: string | null): ThemeKey {
  // aurora、academy、forest 及未知值均迁移到默认主题。
  return saved === "ink" || saved === "linear" || saved === "executive" ? "ink" : "sprout";
}

interface ThemeContextValue {
  theme: ThemeKey;
  themeMeta: ThemeMeta;
  setTheme: (next: ThemeKey) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "sprout",
  themeMeta: THEMES[0],
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [selection, setTheme] = useState<ThemeKey | null>(null);
  const theme = selection ?? "sprout";

  useEffect(() => {
    try {
      setTheme(resolveTheme(window.localStorage.getItem(STORAGE_KEY)));
    } catch {
      setTheme("sprout");
    }
  }, []);

  useEffect(() => {
    if (!selection) return;
    document.documentElement.setAttribute("data-theme", selection);
    try {
      window.localStorage.setItem(STORAGE_KEY, selection);
    } catch {
      // 隐私模式下仍可在本次访问中切换主题。
    }
  }, [selection]);

  const themeMeta = THEMES.find((item) => item.key === theme) ?? THEMES[0];
  return (
    <ThemeContext.Provider value={{ theme, themeMeta, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
