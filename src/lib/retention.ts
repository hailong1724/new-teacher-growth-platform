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
