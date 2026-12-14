import { courses, courseState, dimensions, levels, outcomes, settings, supports, type EventFields, type ObservationRecord } from "./practice";
import { isCalendarDate } from "./retention";

type Sample = Pick<ObservationRecord, "dimension" | "level" | "setting" | "date">;
type Scope = { project: string; classRole: string };
type Log = { courseLevel: string; logDate: string; observation: (Scope & Omit<Sample, "date">) | null };
export const helpLevels = levels.slice(1, 3);
export const needsHelp = (level: string) => helpLevels.includes(level);

// 输入已限定项目、岗位和课型。相同日期沿用接口的录入时间倒序。
export function trajectories<T extends Sample>(records: T[]) {
  const groups = new Map<string, T[]>();
  for (const item of [...records].sort((a,b) => b.date.localeCompare(a.date))) {
    if (!dimensions.includes(item.dimension) || !settings.includes(item.setting) ||
      !levels.includes(item.level) || !isCalendarDate(item.date)) continue;
    const key = item.dimension + "/" + item.setting;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  return Array.from(groups, ([key, history]) => {
    const current = history[0];
    const previous = current.level === "待观察" ? undefined : history.slice(1).find(h => h.level !== "待观察");
    return { key, current, previous, history };
  });
}

// history 已按日期、录入时间倒序。只取各月最后一次观察，包括“待观察”。
export function monthlyHistory(history: Sample[]) {
  const byMonth = new Map<string, Sample>();
  for (const item of history) {
    const month = item.date.slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, item);
  }
  const months = [...byMonth.values()];
  const current = months[0];
  const earlierHelp = months.slice(1).find(m => needsHelp(m.level));
  const assisted = months.filter(m => needsHelp(m.level)).length;
  const change = current && earlierHelp && current.level !== "待观察"
    ? { dimension: current.dimension, setting: current.setting, earlierDate: earlierHelp.date,
        earlierLevel: earlierHelp.level, date: current.date, level: current.level } : undefined;
  return { months, assisted, change };
}

export function elapsed(from?: string | null, to?: string | null) {
  return isCalendarDate(from) && isCalendarDate(to) && from <= to
    ? (Date.parse(to) - Date.parse(from)) / 86400000 : null;
}
export function median(values: number[]) {
  if (!values.length) return null;
  const ordered = [...values].sort((a,b) => a - b);
  return (ordered[Math.floor((ordered.length-1)/2)] + ordered[Math.floor(ordered.length/2)]) / 2;
}

export type Milestones = { ready?: string; solo?: string; assigned?: string; stable?: string };
export function milestoneDates(rows: EventFields[]): Milestones {
  return datesFromFacts(courseState(rows).facts);
}
function datesFromFacts(facts: EventFields[]): Milestones {
  const date = (kind: string) => facts.find(f => f.kind === kind)?.occurredOn;
  return { ready: date("建议独立试教"), solo: date("首次独立授课"), assigned: date("首次持续带班"), stable: date("稳定履职") };
}

export function intervals(onboard: string, dates: Milestones) {
  return {
    "入职 → 建议试教": elapsed(onboard, dates.ready),
    "建议试教 → 独立授课": elapsed(dates.ready, dates.solo),
    "入职 → 独立授课": elapsed(onboard, dates.solo),
    "独立授课 → 稳定履职": elapsed(dates.solo, dates.stable),
    "入职 → 稳定履职": elapsed(onboard, dates.stable),
  };
}

type Arrangement = { type: string; date: string; result: string; reviewedOn?: string; feedbackOn?: string; feedback?: string; owner?: string; dueDate?: string };
// 一次安排只取最近一次项目复查。转派或改计划不自动视为改善。
export function arrangements(events: EventFields[]) {
  const items: Arrangement[] = [];
  const reversed = new Set(events.filter(e=>e.kind==="撤销").map(e=>e.relatedId));
  const byId = new Map<string, Arrangement>();
  for (const e of [...events].sort((a,b) => a.revision - b.revision)) {
    if (reversed.has(e.id) || e.kind==="撤销") continue;
    const parent = byId.get(e.relatedId);
    if (e.kind === "安排支持") {
      if (parent) {
        parent.owner = parent.dueDate = "";
        if (!parent.reviewedOn) parent.result = "已调整";
      }
      const item = { type: e.category, date: e.occurredOn, owner:e.owner, dueDate:e.dueDate, result: "待复查" };
      byId.set(e.id, item);
      items.push(item);
    } else if (parent && (e.kind === "复查" || e.kind === "导师反馈")) {
      byId.set(e.id, parent);
      parent.owner=e.owner;
      parent.dueDate=e.dueDate;
      if (e.kind==="导师反馈") {
        parent.feedback=e.category;
        parent.feedbackOn=e.occurredOn;
      }
      if (e.kind === "复查") {
        parent.result = e.category;
        parent.reviewedOn = e.occurredOn;
      }
    }
  }
  return items;
}

// 安排时间不是执行时间。只对照严格早于和晚于安排日的同场景观察，下一项安排开始即截断。
export function supportComparisons(events: EventFields[], groups: ReturnType<typeof trajectories>) {
  const plans = arrangements(events).slice(-3);
  return plans.flatMap((plan, i) => {
    if (!supports.includes(plan.type) || ![...outcomes, "已调整", "待复查"].includes(plan.result)) return [];
    const title = `${plan.date} 安排${plan.type} · ${plan.reviewedOn ? plan.reviewedOn + " 项目复查" : ""}${plan.result}`;
    const next = plans[i+1]?.date;
    const pairs = groups.flatMap(({ history }) => {
      const before = history.find(o => o.date < plan.date);
      const after = history.find(o => o.date > plan.date && (!next || o.date < next));
      if (!before || !after || before.level === "待观察" || after.level === "待观察") return [];
      return [`${before.dimension} · ${before.setting}　${before.date} ${before.level} → ${after.date} ${after.level}`];
    });
    return [{ title, pairs }];
  }).reverse();
}

export type CourseSnapshot = {
  course: string; latest: Sample[]; dates: Milestones;
  support: Arrangement[]; waiting: boolean;
  changes?: NonNullable<ReturnType<typeof monthlyHistory>["change"]>[];
};

export function developmentSnapshot(t: Scope & { onboardDate: string | null; mentorshipLogs: Log[]; practiceEvents: EventFields[] }, today: string) {
  const local = (item: Scope) => item.project === t.project && item.classRole === t.classRole;
  const valid = (date: string) => isCalendarDate(date) && !!t.onboardDate && date >= t.onboardDate && date <= today;
  const result: CourseSnapshot[] = [];
  for (const course of courses) {
    const samples: Sample[] = [];
    for (const log of t.mentorshipLogs) {
      const o = log.observation;
      if (!o || !local(o) || log.courseLevel !== course || !valid(log.logDate)) continue;
      samples.push({ dimension: o.dimension, setting: o.setting, level: o.level, date: log.logDate });
    }
    const events = t.practiceEvents.filter(e => local(e) && e.course === course && (e.kind === "撤销" || valid(e.occurredOn)));
    const groups = trajectories(samples);
    const latest = groups.map(g => g.current);
    const changes = groups.flatMap(g => monthlyHistory(g.history).change ?? []);
    const { facts, waiting } = courseState(events);
    const support = arrangements(events);
    if (latest.length || facts.length || support.length) {
      result.push({ course, latest, changes, dates: datesFromFacts(facts), support, waiting });
    }
  }
  return result;
}
