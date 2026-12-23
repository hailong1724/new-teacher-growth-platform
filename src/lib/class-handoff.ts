import type { EventFields } from "./practice";

export const handoffFields = [
  ["progress", "教学进度", "上次讲到哪里，下节课从哪里开始？"],
  ["promises", "和家长的约定", "例如每周五反馈学习情况，没约定可写“暂无”"],
  ["issues", "待解决事项", "还有什么要核实或需要团队帮忙？"],
  ["nextStep", "下一步安排", "谁来做什么，回访时一起看什么？"],
] as const;

export const isClassHandoff = (kind: string) =>
  ["接班交接", "接班确认", "接班反馈", "接班回访"].includes(kind);

// 每个班使用独立的交接记录编号。新师回执不改变已约好的回访人和日期。
export function classHandoffs<T extends EventFields>(events: T[], project: string, classRole: string) {
  const groups = new Map<string, { start: T; plan: T; receipt?: T; history: T[] }>();
  const local = events.filter(e => e.project === project && e.classRole === classRole && isClassHandoff(e.kind));
  for (const e of local.sort((a,b) => a.revision - b.revision)) {
    if (e.kind === "接班交接") {
      groups.set(e.id, { start: e, plan: e, history: [] });
      continue;
    }
    const group = groups.get(e.relatedId);
    if (!group || group.start.course !== e.course || !group.plan.owner) continue;
    group.history.push(e);
    if (e.kind === "接班确认") group.receipt = e;
    else group.plan = e;
  }
  return Array.from(groups.values()).sort((a,b) =>
    Number(!!b.plan.owner) - Number(!!a.plan.owner) || a.plan.dueDate.localeCompare(b.plan.dueDate) ||
    b.plan.revision - a.plan.revision);
}

export function awaitingReceipt<T extends EventFields>(events: T[], project: string, classRole: string) {
  return classHandoffs(events, project, classRole).filter(h => h.plan.owner && !h.receipt);
}
