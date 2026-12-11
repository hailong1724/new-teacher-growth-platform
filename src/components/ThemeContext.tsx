"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeKey = "aurora" | "academy" | "linear" | "forest" | "executive";

export interface ThemeMeta {
  key: ThemeKey;
  name: string;
  tag: string;
  description: string;
  /** [侧边栏底色, 主题强调色, 页面背景色] */
  swatches: [string, string, string];
}

export const THEMES: ThemeMeta[] = [
  {
    key: "aurora",
    name: "靛青极光",
    tag: "当前默认",
    description: "深曜石侧边栏 · 靛紫极光渐变 · 轻磨砂质感",
    swatches: ["#11172b", "#4f46e5", "#f4f6fb"],
  },
  {
    key: "academy",
    name: "温润书院",
    tag: "方案 A",
    description: "暖米白纸感 · 浅雾灰侧边栏 · 深松石青主色",
    swatches: ["#f2eee6", "#0f766e", "#faf8f4"],
  },
  {
    key: "linear",
    name: "极简办公",
    tag: "方案 B",
    description: "飞书/Linear 风格 · 纯净浅白边栏 · 克莱因蓝",
    swatches: ["#f8fafc", "#2563eb", "#f7f8fa"],
  },
  {
    key: "forest",
    name: "青绿成长",
    tag: "方案 C",
    description: "深墨绿护眼侧边栏 · 翡翠绿主色 · 育人辨识度",
    swatches: ["#0f2922", "#059669", "#f4f8f6"],
  },
  {
    key: "executive",
    name: "典雅海蓝",
    tag: "方案 D",
    description: "深海蓝中台侧边栏 · 商务宝蓝 · 鎏金细节",
    swatches: ["#0f1e3a", "#1d4ed8", "#f2f5f9"],
  },
];

const STORAGE_KEY = "ntgp-theme";
const VALID_KEYS = new Set<ThemeKey>(THEMES.map((t) => t.key));

interface ThemeContextValue {
  theme: ThemeKey;
  themeMeta: ThemeMeta;
  setTheme: (next: ThemeKey) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "aurora",
  themeMeta: THEMES[0],
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeKey>("aurora");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as ThemeKey | null;
      if (saved && VALID_KEYS.has(saved)) {
        setThemeState(saved);
        document.documentElement.setAttribute("data-theme", saved);
      } else {
        document.documentElement.setAttribute("data-theme", "aurora");
      }
    } catch {
      document.documentElement.setAttribute("data-theme", "aurora");
    }
  }, []);

  const setTheme = (next: ThemeKey) => {
    setThemeState(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage quota / privacy mode errors
    }
  };

  const themeMeta = THEMES.find((t) => t.key === theme) ?? THEMES[0];

  return (
    <ThemeContext.Provider value={{ theme, themeMeta, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
