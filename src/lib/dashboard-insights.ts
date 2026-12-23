import { calcTenureDays } from "./domain";
import { validDeparture } from "./departure";
import { hasStarted } from "./retention";
import type { DashboardTeacher } from "./workbench";

export type TenureBuckets = {
  /** 当前范围内建档总数（不过滤是否已入职）。 */
  totalArchived: number;
  /** 实际入职人数（复用 hasStarted）。 */
  startedCount: number;
  /** 入职未满/满 365 天。 */
  withinOneYear: number;
  /** 入职 180 天内。 */
  withinHalfYear: number;
  /** 近 30 天内入职。 */
  within30Days: number;
  /** 近 30 天内离开（按离职日期距今天数统计）。 */
  leftLast30Days: number;
  /** 入职 30 天内离开（按入职日到离职日天数统计，全历史）。 */
  leftWithin30DaysOfJoin: number;
  /** 近 30 天内离开的人中，入职 30 天内离开的人数（严格为 leftLast30Days 的子集）。 */
  recentLeftWithin30DaysOfJoin: number;
};

export function summarizeTenureBuckets(allTeachers: DashboardTeacher[], today: string): TenureBuckets {
  const started = allTeachers.filter((t) => hasStarted(t, today));
  const tenureToToday = (t: DashboardTeacher & { onboardDate: string }) =>
    calcTenureDays(t.onboardDate, today);
  const departed = allTeachers.filter((t) =>
    validDeparture(t.onboardDate, t.churnRecord?.leaveDate, today));
  const recentDeparted = departed.filter((t) =>
    calcTenureDays(t.churnRecord?.leaveDate, today) <= 30);
  return {
    totalArchived: allTeachers.length,
    startedCount: started.length,
    withinOneYear: started.filter((t) => tenureToToday(t) <= 365).length,
    withinHalfYear: started.filter((t) => tenureToToday(t) <= 180).length,
    within30Days: started.filter((t) => tenureToToday(t) <= 30).length,
    leftLast30Days: recentDeparted.length,
    leftWithin30DaysOfJoin: departed.filter((t) =>
      calcTenureDays(t.onboardDate, t.churnRecord?.leaveDate) <= 30).length,
    recentLeftWithin30DaysOfJoin: recentDeparted.filter((t) =>
      calcTenureDays(t.onboardDate, t.churnRecord?.leaveDate) <= 30).length,
  };
}

export type DemographicBucket = { label: string; count: number };

export type Demographics = {
  ageBuckets: DemographicBucket[];
  educationBuckets: DemographicBucket[];
  highQualityEduCount: number;
  excellentCount: number;
};

const AGE_LABELS = ["22 岁及以下", "23–25 岁", "26–28 岁", "29 岁及以上", "待补录"] as const;
const EDUCATION_LABELS = ["本科", "硕士", "其他", "待补录"] as const;

export function summarizeDemographics(rows: DashboardTeacher[]): Demographics {
  const ageCounts = new Map<string, number>(AGE_LABELS.map((label) => [label, 0]));
  const educationCounts = new Map<string, number>(EDUCATION_LABELS.map((label) => [label, 0]));

  for (const row of rows) {
    const age = row.age;
    if (age == null || !Number.isFinite(age) || age <= 0) {
      ageCounts.set("待补录", (ageCounts.get("待补录") ?? 0) + 1);
    } else if (age <= 22) {
      ageCounts.set("22 岁及以下", (ageCounts.get("22 岁及以下") ?? 0) + 1);
    } else if (age <= 25) {
      ageCounts.set("23–25 岁", (ageCounts.get("23–25 岁") ?? 0) + 1);
    } else if (age <= 28) {
      ageCounts.set("26–28 岁", (ageCounts.get("26–28 岁") ?? 0) + 1);
    } else {
      ageCounts.set("29 岁及以上", (ageCounts.get("29 岁及以上") ?? 0) + 1);
    }

    const education = typeof row.education === "string" ? row.education.trim() : "";
    if (!education || education === "待补录") {
      educationCounts.set("待补录", (educationCounts.get("待补录") ?? 0) + 1);
    } else if (education === "本科") {
      educationCounts.set("本科", (educationCounts.get("本科") ?? 0) + 1);
    } else if (education === "硕士") {
      educationCounts.set("硕士", (educationCounts.get("硕士") ?? 0) + 1);
    } else {
      educationCounts.set("其他", (educationCounts.get("其他") ?? 0) + 1);
    }
  }

  return {
    ageBuckets: AGE_LABELS.map((label) => ({ label, count: ageCounts.get(label) ?? 0 })),
    educationBuckets: EDUCATION_LABELS.map((label) => ({ label, count: educationCounts.get(label) ?? 0 })),
    highQualityEduCount: rows.filter((row) => row.isHighQualityEdu === true).length,
    excellentCount: rows.filter((row) => row.isExcellent === true).length,
  };
}

export type MonthlyFlow = { month: string; joined: number; left: number };

function monthKeyOffset(today: string, offsetFromCurrent: number): string {
  const [year, month] = today.slice(0, 7).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offsetFromCurrent, 1));
  return date.toISOString().slice(0, 7);
}

export function summarizeMonthlyFlow(
  allTeachers: DashboardTeacher[],
  today: string,
  monthsCount = 6
): MonthlyFlow[] {
  const count = Math.max(1, Math.floor(monthsCount));
  const months = Array.from({ length: count }, (_, i) => monthKeyOffset(today, i - (count - 1)));
  const flow = new Map(months.map((month) => [month, { month, joined: 0, left: 0 }]));

  for (const teacher of allTeachers) {
    if (hasStarted(teacher, today)) {
      const joinedMonth = teacher.onboardDate.slice(0, 7);
      const row = flow.get(joinedMonth);
      if (row) row.joined += 1;
    }
    const leaveDate = teacher.churnRecord?.leaveDate;
    if (leaveDate && validDeparture(teacher.onboardDate, leaveDate, today)) {
      const leftMonth = leaveDate.slice(0, 7);
      const row = flow.get(leftMonth);
      if (row) row.left += 1;
    }
  }

  return months.map((month) => flow.get(month)!);
}
