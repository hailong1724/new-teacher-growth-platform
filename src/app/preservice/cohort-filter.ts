/** 职前批次：只用已经返回给当前用户的选项，不在搜索时另取人员或扩展范围。 */
export type Period = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  projects: string[];
  businessLine: string;
  status: string;
};

export type PeriodStatus = "进行中" | "已结营" | "全部";

function ordinal(text: string) {
  if (/^\d+$/.test(text)) return String(Number(text));
  const digit = (s: string) => "零一二三四五六七八九".indexOf(s);
  if (/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(text)) {
    const [tens, units] = text.split("十");
    return String((tens ? digit(tens) : 1) * 10 + (units ? digit(units) : 0));
  }
  return text.length === 1 && digit(text) >= 0 ? String(digit(text)) : text;
}

function normalize(value: string) {
  return value.normalize("NFKC").toLowerCase()
    .replace(/(\d{4})[-./年](\d{1,2})(?:[-./月](\d{1,2})日?|月)?/g,
      (_, year: string, month: string, day?: string) =>
        year + "-" + month.padStart(2, "0") + (day ? "-" + day.padStart(2, "0") : ""))
    .replace(/(\d{4})年/g, "$1")
    .replace(/第?([0-9一二三四五六七八九十]+)期/g, (_, n: string) => "第" + ordinal(n) + "期");
}

// 保留接口的日期倒序，在同一份数据上将进行中稳定排在前面。
export function findPeriods<T extends Period>(rows: readonly T[], query: string): T[] {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  const active: T[] = [], past: T[] = [];
  for (const row of rows) {
    if (words.length) {
      const fields = normalize([row.name, row.startDate, row.endDate,
        ...(row.projects.length ? row.projects : [row.businessLine])].join(" "));
      if (!words.every(word => fields.includes(word))) continue;
    }
    (row.status === "进行中" ? active : past).push(row);
  }
  return active.concat(past);
}

export type BatchFields = {
  name: string;
  businessLine: string;
  startDate: string;
  endDate: string;
  mode: "multi" | "single";
  projects: string[];
  opsOwnerName: string;
  templateId: string | null;
  pointsThreshold: number;
};

export function batchChanges(previous: BatchFields, current: BatchFields, locked: boolean) {
  // 比较打开弹窗时的原值。并发加载的名单不能把其他人已改过的字段重新提交。
  const keys: (keyof BatchFields)[] = [
    "name", "businessLine", "startDate", "endDate", "mode", "projects", "opsOwnerName",
  ];
  if (!locked) keys.push("templateId", "pointsThreshold");
  return Object.fromEntries(keys.filter(key => {
    if (key === "projects") return JSON.stringify([...previous.projects].sort()) !== JSON.stringify([...current.projects].sort());
    return previous[key] !== current[key];
  }).map(key => [key, current[key]]));
}

export function rulesLocked(batch: {status: string; drawLocked?: boolean; rulesProtected?: boolean; _count?: {teachers: number; enrollments: number}}) {
  return batch.status !== "进行中" || batch.drawLocked === true || batch.rulesProtected === true || batch._count?.teachers !== 0 || batch._count?.enrollments !== 0;
}

export function reflectionScope(params: URLSearchParams) {
  if (params.get("view") !== "my-reflections") return null;
  return {project: params.get("project") || "全部", cohortId: params.get("cohortId") || "全部"};
}

