import { CHURN_STAGES, ONBOARDED_STAGES, calcTenureDays } from "./domain";

export const retentionDays = [7, 15, 30, 60, 90] as const;

export function businessDate(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(now);
}

export function isCalendarDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

type Person = {
  stage: string;
  onboardDate: string | null;
  churnRecord: { leaveDate: string } | null;
};

export function hasStarted(t: Person, today: string): t is Person & { onboardDate: string } {
  return (ONBOARDED_STAGES as readonly string[]).includes(t.stage) &&
    isCalendarDate(t.onboardDate) && t.onboardDate <= today;
}

// 入职为第 1 天。第 N 天结束后才纳入，提前离开的人也等到相同观察期。
export function retentionAt(people: Person[], days: number, today: string) {
  let sample = 0, left = 0, pending = 0, unknown = 0;
  for (const t of people) {
    if (!hasStarted(t, today)) continue;
    if (calcTenureDays(t.onboardDate, today) <= days) {
      pending++;
      continue;
    }
    const leave = t.churnRecord?.leaveDate;
    if (t.churnRecord || (CHURN_STAGES as readonly string[]).includes(t.stage)) {
      if (!isCalendarDate(leave) || leave < t.onboardDate || leave > today) {
        unknown++;
        continue;
      }
      if (calcTenureDays(t.onboardDate, leave) <= days) left++;
    }
    sample++;
  }
  const lossRate = sample ? Math.round(left * 1000 / sample) / 10 : null;
  return { days, sample, pending, unknown, left, lossRate, retained: sample - left,
    retention: lossRate === null ? null : Number((100 - lossRate).toFixed(1)) };
}

export type RetentionStatus = "retained" | "left" | "pending" | "unknown";
export type RetentionGroup = "sample" | RetentionStatus;
export const retentionLabels: Record<RetentionGroup, string> = {
  sample: "可统计", retained: "期末留存", left: "期内离开", pending: "观察中", unknown: "待核对",
};

function retentionReason(t: Person, group: RetentionStatus, days: number, today: string) {
  const leave = t.churnRecord?.leaveDate;
  if (group === "unknown") {
    if (!leave) return "未记录离职日期";
    if (!isCalendarDate(leave)) return "离职日期无效";
    return leave < t.onboardDate! ? "离职日期早于入职日" : "离职日期晚于统计日";
  }
  if (group === "pending") {
    // 已经离开的人也要等满相同天数；不把不可靠或未来的日期显示成事实。
    const knownExit = isCalendarDate(leave) && leave >= t.onboardDate! && leave <= today;
    return `${knownExit ? `已于 ${leave} 离开，` : ""}观察期未满 ${days} 天`;
  }
  if (group === "left") return `第 ${calcTenureDays(t.onboardDate, leave)} 天离开（${leave}）`;
  return leave ? `第 ${days} 天末仍在职，${leave} 离开` : `第 ${days} 天末仍在职`;
}

// 仅传入已授权、按项目与入职月筛好的档案（一人一行）。每人的分组与总数都复用同一留存规则。
export function retentionLedger<T extends Person & { id: string }>(people: T[], days: number, today: string) {
  const groups: Record<RetentionGroup, T[]> = { sample: [], retained: [], left: [], pending: [], unknown: [] };
  const byId = new Map<string, { group: RetentionStatus; reason: string }>();
  for (const t of people) {
    const w = retentionAt([t], days, today);
    const group = w.pending ? "pending" : w.unknown ? "unknown" : w.left ? "left" : w.retained ? "retained" : null;
    if (!group) continue; // 未实际入职或入职日期不可用，不进入任何留存名单。
    groups[group].push(t);
    if (w.sample) groups.sample.push(t);
    byId.set(t.id, { group, reason: retentionReason(t, group, days, today) });
  }
  return { groups, byId, stats: retentionAt(people, days, today) };
}

export function monthlyRetention(people: Person[], today: string) {
  const groups = new Map<string, Person[]>();
  for (const t of people) {
    if (!hasStarted(t, today)) continue;
    const month = t.onboardDate.slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month)!.push(t);
  }
  return [...groups].sort(([a], [b]) => b.localeCompare(a)).map(([month, rows]) => ({
    month, total: rows.length, windows: [...retentionDays, 180].map(days => retentionAt(rows, days, today)),
  }));
}
