import { elapsed, intervals, median, needsHelp } from "./development";
import { dimensions, supports } from "./practice";
import type { DashboardTeacher } from "./workbench";

export function projectInsights<T extends Pick<DashboardTeacher, "development" | "onboardDate" | "practiceQueue">>(people: T[], course: string, today: string) {
  const entries = people.flatMap(t => {
    if (!t.development || !t.onboardDate) return [];
    const snapshot = t.development.find(c => c.course === course);
    const dates = snapshot?.dates ?? {};
    const latest = snapshot?.latest ?? [];
    const help = latest.filter(o => needsHelp(o.level));
    const observed = latest.filter(o => o.level !== "待观察");
    const wait = snapshot?.waiting ? elapsed(dates.ready, today) : null;
    const time = intervals(t.onboardDate, dates);
    return [{ teacher:t, dates, time, help, observed, wait, changes:snapshot?.changes ?? [], support:snapshot?.support ?? [], recorded: !!snapshot }];
  });
  type Entry = (typeof entries)[number];
  const forPerson = (row: Entry, text: string) => ({ teacher: row.teacher, text });
  const helpText = (row: Entry, dim?: string) => row.help.filter(o => !dim || o.dimension === dim)
    .map(o => [o.dimension, o.setting, o.level, o.date].join(" · ")).join(" / ");
  const waiting = entries.filter(e => e.wait !== null).sort((a,b) => b.wait! - a.wait!);
  const cards = [
    { title:"需要教学支持", rows:entries.filter(e => e.help.length).map(e => forPerson(e, helpText(e))) },
    { title:"建议后待试教", rows:waiting.map(e => {
      const task = e.teacher.practiceQueue?.find(item => !item.handoffId && item.course === course && item.dueDate);
      const followup = task ? `${task.label} · ${task.owner} ${task.dueDate} 复查` : "暂无待复查安排";
      return forPerson(e, `${e.dates.ready} 建议试教 · 已等 ${e.wait} 天 · ${followup}`);
    }) },
    { title:"已独立授课", rows:entries.filter(e => e.dates.solo).map(e => forPerson(e, `${e.dates.solo} · 入职后 ${e.time["入职 → 独立授课"]} 天`)) },
    { title:"已持续带班", rows:entries.filter(e => e.dates.assigned).map(e => forPerson(e, `${e.dates.assigned} 首次持续带班`)) },
    { title:"已确认稳定履职", rows:entries.filter(e => e.dates.stable).map(e => forPerson(e, `${e.dates.stable} · 入职后 ${e.time["入职 → 稳定履职"]} 天`)) },
    { title:"暂无有效观察", rows:entries.filter(e => !e.observed.length)
      .map(e => forPerson(e, e.recorded ? "有相关记录，暂无可判断的能力表现" : "尚无本课型记录，需核实是否已安排课程")) },
  ];
  const monthly = ["跨月需要协助", "曾需协助，最近独立完成"].map((title, index) => ({
    title, rows: entries.flatMap(e => {
      const matches = e.changes.filter(c => needsHelp(c.level) === (index === 0));
      if (!matches.length) return [];
      const text = matches.map(c =>
        `${c.dimension} · ${c.setting}　${c.earlierDate} ${c.earlierLevel} → ${c.date} ${c.level}`).join(" / ");
      return [forPerson(e, text)];
    }),
  }));
  const skills = dimensions.map(dimension => {
    const sample = entries.filter(e => e.observed.some(o => o.dimension === dimension)).length;
    const rows = entries.filter(e => e.help.some(o => o.dimension === dimension))
      .map(e => forPerson(e, helpText(e, dimension)));
    return { title:dimension, rows, sample };
  }).sort((a,b) => b.rows.length - a.rows.length);
  const times = (Object.keys(intervals("", {})) as (keyof Entry["time"])[]).map(title => {
    const valid = entries.filter(e => e.time[title] !== null).sort((a,b) => a.time[title]! - b.time[title]!);
    return { title, days:median(valid.map(e => e.time[title]!)),
      rows:valid.map(e => forPerson(e, `${title} · ${e.time[title]} 天`)) };
  });
  const measures = supports.map(title => {
    const cases = entries.flatMap(e => e.support.filter(s => s.type === title).map(item => ({ e, item })));
    const reviewed = cases.filter(c => c.item.reviewedOn);
    const improved=reviewed.filter(c=>c.item.result==="已改善").length;
    const needsHelp=reviewed.filter(c=>c.item.result==="仍需支持").length;
    return { title, reviewed: reviewed.length, improved, needsHelp, assessed:improved+needsHelp,
      feedback: cases.filter(c=>c.item.feedbackOn).length,
      unobserved: reviewed.filter(c=>c.item.result==="暂无观察机会").length,
      pending: cases.filter(c => c.item.result === "待复查").length,
      changed: cases.filter(c => c.item.result === "已调整").length,
      rows:cases.map(({ e, item }) => forPerson(e, [
        item.date+" 安排",
        item.feedbackOn && item.feedbackOn+" 导师反馈 "+item.feedback,
        item.reviewedOn ? item.reviewedOn+" 项目复查 "+item.result : item.result,
        item.owner && item.dueDate && item.owner+" 待办 "+item.dueDate,
      ].filter(Boolean).join(" · "))) };
  }).filter(m => m.rows.length).sort((a,b) => b.rows.length - a.rows.length);
  return { cards, monthly, skills, times, measures, waitDays:median(waiting.map(e => e.wait!)), total:entries.length, recorded:entries.filter(e => e.recorded).length };
}
