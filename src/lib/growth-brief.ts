import { monthlyHistory, supportComparisons, trajectories } from "./development";
import { isCalendarDate } from "./retention";
import { courseState, type PracticeData } from "./practice";
import type { projectInsights } from "./project-insights";

export type BriefItem = { fact: string; suggestion: string; metric?: string };
export type Evidence = Pick<BriefItem, "fact" | "metric">;

// 在本地生成事实句。模型只收到日期和枚举，不传观察原文、人员标识和交接信息。
export function personalEvidence(data: PracticeData, course: string): Evidence[] {
  const from = data.onboardDate;
  if (!from) return [];
  const local = (r: { project: string; classRole: string; course: string }) =>
    r.project === data.project && r.classRole === data.classRole && r.course === course;
  const valid = (date: string) => isCalendarDate(date) && date >= from && date <= data.today;
  const rows = data.events.filter(r => local(r) && (r.kind === "撤销" || valid(r.occurredOn)));
  const { facts, task, visit, waiting } = courseState(rows);
  const result: Evidence[] = [];
  const groups = trajectories(data.observations.filter(o => local(o) && valid(o.date)));
  for (const group of groups) {
    const { current: c, previous: p } = group;
    const { months, assisted, change } = monthlyHistory(group.history);
    if (months.length > 1) {
      const latest = months.slice(0, 4);
      const older = change && months.slice(4).find(m => m.date === change.earlierDate);
      if (older) latest.push(older);
      const trace = latest.reverse().map(m => m.date + " " + m.level).join(" → ");
      result.push({ fact: `${c.dimension} · ${c.setting}　${months.length} 个月有记录，其中 ${assisted} 个月的最后一次观察需要协助。${trace}` });
      continue;
    }
    const earlier = p ? p.date + " " + p.level + " → " : "";
    result.push({ fact: `${c.dimension} · ${c.setting}　${earlier}${c.date} ${c.level}` });
  }
  for (const f of facts) result.push({ fact: f.kind + " · " + f.occurredOn });
  if (waiting) result.push({ fact: "已建议试教，尚无独立授课或稳定履职记录" });
  if (visit) result.push({ fact: "上岗回访待确认" });
  for (const { title, pairs } of supportComparisons(rows, groups)) {
    result.push({ fact: pairs.length ? title + "。同期观察　" + pairs.slice(0, 2).join(" / ") : title });
  }
  if (task && isCalendarDate(task.dueDate) && ["导师", "项目"].includes(task.owner)) result.push({
    fact: (task.kind === "导师反馈" ? "导师已反馈，待项目确认 · " : "") + task.owner + "复查日期 " + task.dueDate,
  });
  return Array.from(new Map(result.map(e => [e.fact, e])).values());
}

export function boardEvidence(data: ReturnType<typeof projectInsights>): Evidence[] {
  if (!data.recorded) return [];
  // 每个能力名单都是需要教学支持名单的子集，人数相等时只保留具体难点。
  const cards = data.cards.filter(c => c.title !== "需要教学支持" ||
    !data.skills.some(s => s.rows.length > 0 && s.rows.length === c.rows.length));
  return [
    { fact: `已入职在岗 ${data.total} 人，本课型有记录 ${data.recorded} 人` },
    ...data.monthly.filter(m => m.rows.length).map(m => ({ metric: m.title, fact: m.title + " " + m.rows.length + " 人" })),
    ...cards.map(c => ({ metric: c.title, fact: c.title + " " + c.rows.length + " 人" })),
    ...data.skills.filter(s => s.sample).map(s => ({ metric: s.title,
      fact: `${s.title} · 需要帮助 ${s.rows.length} 人，有效观察 ${s.sample} 人` })),
    ...data.times.filter(t => t.days !== null).map(t => ({ metric: t.title,
      fact: `${t.title} · 中位数 ${t.days} 天，有效记录 ${t.rows.length} 人` })),
    ...data.measures.map(m => ({ metric: m.title,
      fact: `${m.title} · 安排 ${m.rows.length} 次，项目已复查 ${m.reviewed} 次，其中已改善 ${m.improved} 次，待复查 ${m.pending} 次，复查前调整 ${m.changed} 次，导师已反馈 ${m.feedback} 次，可判断 ${m.assessed} 次，暂无观察机会 ${m.unobserved} 次` })),
  ];
}
