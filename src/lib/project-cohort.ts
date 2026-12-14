export type ProjectToneIndex = 0 | 1 | 2 | 3 | 4 | 5;

const CORE_PROJECT_TONE: Record<string, ProjectToneIndex> = {
  双语故事: 0,
  宝贝素养: 1,
  科学素养: 2,
  人文素养: 3,
};

/**
 * 返回项目对应的固定色板索引（0–5），核心项目固定映射，自定义新增项目按名称哈希归入 4 或 5。
 */
export function getProjectToneIndex(project?: string | null): ProjectToneIndex {
  const key = (project || "").trim();
  if (!key) return 4;
  if (key in CORE_PROJECT_TONE) {
    return CORE_PROJECT_TONE[key];
  }
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return hash % 2 === 0 ? 4 : 5;
}

export interface CohortLike {
  id?: string | null;
  name?: string | null;
  mode?: string | null;
  status?: string | null;
  startDate?: string | null;
}

export interface FormattedCohortMeta {
  name: string;
  modeLabel: "专班" | "联办" | "";
  statusLabel: string;
  shortLabel: string;
  optionLabel: string;
}

/**
 * 统一格式化职前批次名称与「专班 / 联办」模式标签，方便各页面列表与下拉选单一眼看懂。
 */
export function formatCohortMeta(cohort?: CohortLike | null): FormattedCohortMeta {
  const name = (cohort?.name || "").trim();
  if (!name) {
    return {
      name: "未分批次",
      modeLabel: "",
      statusLabel: "",
      shortLabel: "未分批次",
      optionLabel: "未分批次",
    };
  }
  const modeLabel: "专班" | "联办" | "" =
    cohort?.mode === "single" ? "专班" : cohort?.mode === "multi" ? "联办" : "";
  const statusLabel = (cohort?.status || "").trim();
  const shortLabel = modeLabel ? `${name} · ${modeLabel}` : name;
  const optionLabel = statusLabel ? `${shortLabel}（${statusLabel}）` : shortLabel;
  return {
    name,
    modeLabel,
    statusLabel,
    shortLabel,
    optionLabel,
  };
}

export interface ProjectGroup<T> {
  key: string;
  label: string;
  items: T[];
}

/**
 * 按项目分组，优先遵循 knownOrder 的顺序，其余项目按名称自然排序并保留全量条目。
 */
export function groupByProject<T>(
  items: readonly T[],
  getProject: (item: T) => string | null | undefined,
  knownOrder: readonly string[] = []
): Array<ProjectGroup<T>> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const label = (getProject(item) || "").trim() || "未设项目";
    const bucket = map.get(label);
    if (bucket) bucket.push(item);
    else map.set(label, [item]);
  }
  const orderMap = new Map(knownOrder.map((p, i) => [p, i]));
  return [...map.entries()]
    .sort(([a], [b]) => {
      const ia = orderMap.get(a);
      const ib = orderMap.get(b);
      if (ia !== undefined && ib !== undefined) return ia - ib;
      if (ia !== undefined) return -1;
      if (ib !== undefined) return 1;
      return a.localeCompare(b, "zh-CN");
    })
    .map(([label, groupItems]) => ({
      key: label,
      label,
      items: groupItems,
    }));
}

export interface CohortGroup<T> {
  key: string;
  label: string;
  mode?: string | null;
  status?: string | null;
  items: T[];
}

/**
 * 按职前批次分组，进行中批次排前，「未分批次」始终排在最后。
 */
export function groupByCohort<T>(
  items: readonly T[],
  getCohort: (item: T) => CohortLike | null | undefined
): Array<CohortGroup<T>> {
  const map = new Map<string, CohortGroup<T>>();
  for (const item of items) {
    const c = getCohort(item);
    const name = (c?.name || "").trim();
    const key = (c?.id || "").trim() || name || "__unassigned__";
    const label = name || "未分批次";
    const existing = map.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(key, {
        key,
        label,
        mode: c?.mode,
        status: c?.status,
        items: [item],
      });
    }
  }
  return [...map.values()].sort((a, b) => {
    const aUnassigned = a.key === "__unassigned__" || a.label === "未分批次";
    const bUnassigned = b.key === "__unassigned__" || b.label === "未分批次";
    if (aUnassigned !== bUnassigned) return aUnassigned ? 1 : -1;
    const aActive = a.status === "进行中" ? 0 : 1;
    const bActive = b.status === "进行中" ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return b.label.localeCompare(a.label, "zh-CN");
  });
}
