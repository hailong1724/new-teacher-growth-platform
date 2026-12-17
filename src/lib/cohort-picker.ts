/**
 * 职前批次选择器纯函数模块：
 * - 按当前全局/页面项目空间裁剪专班批次（保留联办与所属专班）
 * - 自动按财季（FY27Q2 / FY27Q1 / 公历季度）对历史已结营批次分组并降序排列
 * - 兼容中文数字期号、日期格式及项目名的多关键词即时搜索
 */
export interface CohortPickerOption {
  id: string;
  name: string;
  mode?: string | null;
  status?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  projects?: readonly string[] | null;
  businessLine?: string | null;
}

export interface CohortQuarterMeta {
  key: string;
  label: string;
  sortKey: number;
}

export interface CohortHistoryQuarterGroup<T extends CohortPickerOption> {
  key: string;
  label: string;
  sortKey: number;
  items: T[];
}

export interface CohortPickerSections<T extends CohortPickerOption> {
  active: T[];
  historyGroups: CohortHistoryQuarterGroup<T>[];
  totalInProject: number;
  totalAll: number;
  matchedCount: number;
}

function ordinal(text: string): string {
  if (/^\d+$/.test(text)) return String(Number(text));
  const digit = (s: string) => "零一二三四五六七八九".indexOf(s);
  if (/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(text)) {
    const [tens, units] = text.split("十");
    return String((tens ? digit(tens) : 1) * 10 + (units ? digit(units) : 0));
  }
  return text.length === 1 && digit(text) >= 0 ? String(digit(text)) : text;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /(\d{4})[-./年](\d{1,2})(?:[-./月](\d{1,2})日?|月)?/g,
      (_, year: string, month: string, day?: string) =>
        `${year}-${month.padStart(2, "0")}${day ? `-${day.padStart(2, "0")}` : ""}`
    )
    .replace(/(\d{4})年/g, "$1")
    .replace(/第?([0-9一二三四五六七八九十]+)期/g, (_, n: string) => `第${ordinal(n)}期`);
}

/** 按当前业务项目过滤可用批次：专班严格匹配项目，联办班默认保留。 */
export function filterCohortsByProject<T extends CohortPickerOption>(
  cohorts: readonly T[],
  activeProject?: string | null
): T[] {
  const project = (activeProject || "").trim();
  if (!project || project === "全部") return [...cohorts];
  return cohorts.filter((c) => {
    const list = Array.isArray(c.projects)
      ? c.projects.map((p) => p.trim()).filter(Boolean)
      : [];
    if (list.length > 0) {
      return list.includes(project) || c.name.includes(project);
    }
    if (c.name.includes(project)) return true;
    if (c.mode === "single") {
      return Boolean(c.businessLine?.includes(project));
    }
    // 未填项目列表的联办/历史期次保持可见，避免误隐藏跨项目期次
    return true;
  });
}

/** 提取批次所属财季（优先识别 FY27Q2 等财年财季命名，其次按开班日期计算公历季度）。 */
export function extractCohortQuarter(
  cohort: Pick<CohortPickerOption, "name" | "startDate">
): CohortQuarterMeta {
  const fyqMatch = cohort.name.match(/FY\s*(\d{2})\s*Q\s*([1-4])/i);
  if (fyqMatch) {
    const fy = Number(fyqMatch[1]);
    const q = Number(fyqMatch[2]);
    return {
      key: `FY${fyqMatch[1]}Q${q}`,
      label: `FY${fyqMatch[1]} Q${q}`,
      sortKey: (2000 + fy) * 10 + q,
    };
  }

  const fyMatch = cohort.name.match(/FY\s*(\d{2})/i);
  if (fyMatch) {
    const fy = Number(fyMatch[1]);
    return {
      key: `FY${fyMatch[1]}`,
      label: `FY${fyMatch[1]} 其他`,
      sortKey: (2000 + fy) * 10,
    };
  }

  const dateMatch = (cohort.startDate || "").match(/^(\d{4})-(\d{1,2})/);
  if (dateMatch) {
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const q = Math.max(1, Math.min(4, Math.ceil(month / 3)));
    return {
      key: `${year}Q${q}`,
      label: `${year}年 Q${q}`,
      sortKey: year * 10 + q,
    };
  }

  return {
    key: "other",
    label: "更早批次",
    sortKey: 0,
  };
}

/** 多关键词智能检索批次，支持期号（九期/9期/09期）、日期、项目与专班/联办。 */
export function searchCohorts<T extends CohortPickerOption>(
  cohorts: readonly T[],
  query: string
): T[] {
  const words = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...cohorts];
  return cohorts.filter((c) => {
    const modeLabel = c.mode === "single" ? "专班" : c.mode === "multi" ? "联办" : "";
    const fields = normalizeSearchText(
      [
        c.name,
        c.startDate || "",
        c.endDate || "",
        ...(c.projects || []),
        c.businessLine || "",
        modeLabel,
        c.status || "",
      ].join(" ")
    );
    return words.every((w) => fields.includes(w));
  });
}

/**
 * 构建分层批次面板数据：
 * - active: 正在进行中的期次（置顶卡片区）
 * - historyGroups: 历史已结营（或其他非进行中）按财季降序分组
 */
export function buildCohortPickerSections<T extends CohortPickerOption>(
  cohorts: readonly T[],
  options: {
    query?: string;
    activeProject?: string | null;
    ignoreProjectFilter?: boolean;
  } = {}
): CohortPickerSections<T> {
  const totalAll = cohorts.length;
  const scoped = options.ignoreProjectFilter
    ? [...cohorts]
    : filterCohortsByProject(cohorts, options.activeProject);
  const totalInProject = scoped.length;
  const matched = searchCohorts(scoped, options.query || "");

  const active: T[] = [];
  const historyMap = new Map<string, CohortHistoryQuarterGroup<T>>();

  for (const item of matched) {
    if (item.status === "进行中") {
      active.push(item);
      continue;
    }
    const q = extractCohortQuarter(item);
    const existing = historyMap.get(q.key);
    if (existing) {
      existing.items.push(item);
    } else {
      historyMap.set(q.key, {
        key: q.key,
        label: q.label,
        sortKey: q.sortKey,
        items: [item],
      });
    }
  }

  const historyGroups = [...historyMap.values()].sort((a, b) => {
    if (a.sortKey !== b.sortKey) return b.sortKey - a.sortKey;
    return b.label.localeCompare(a.label, "zh-CN");
  });

  return {
    active,
    historyGroups,
    totalInProject,
    totalAll,
    matchedCount: matched.length,
  };
}
