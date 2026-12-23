import { classHandoffs, isClassHandoff } from "./class-handoff";
import {observationItems, observationScenes, settingsFor} from "./capabilities";
import type { PracticeEvent } from "@prisma/client";
import type { SessionUser } from "./auth";
import { isCalendarDate } from "./retention";

export const dimensions = observationItems;
export const levels = ["待观察", "需要示范或接手", "提示后完成", "独立完成", "稳定复现"];
export const settings = observationScenes;
export const courses = ["体验课", "常规课", "S1", "S2", "L1", "一对一"];
export const milestones = ["建议独立试教", "首次真实授课", "首次独立授课", "首次持续带班", "稳定履职"];
export const supports = ["安排授课机会", "联合听课", "协调负荷", "接班回访", "课堂练习", "其他支持"];
export const outcomes = ["已改善", "仍需支持", "暂无观察机会"];
export type Observation = { dimension: string; setting: string; level: string; evidence: string };
export type PracticeRecord = Omit<PracticeEvent, "teacherId" | "actorId" | "createdAt">;
export type ObservationRecord = Observation & {
  project: string; classRole: string; course: string; date: string; author: string; rehearsal?: boolean;
};
export type PracticeData = {
  events: PracticeRecord[]; observations: ObservationRecord[]; revision: number;
  project: string; classRole: string; mentorName: string; mentorAvailable?: boolean; assignmentId: string;
  today: string; onboardDate: string | null; mentor: boolean; lead: boolean; self: boolean;
};
export function projectLead(user: Pick<SessionUser, "projects" | "roles" | "permissions">, project: string) {
  return user.roles.some(r => r === "project_manager" || r === "project_supervisor") &&
    user.projects.includes(project) && user.permissions.includes("manage_practice");
}

export function parseObservation(raw: unknown): Observation | null {
  if (raw == null || typeof raw !== "object") return null;
  const { dimension, setting, level, evidence } = raw as Observation;
  if (!dimensions.includes(dimension) || !levels.includes(level) || !settingsFor(dimension).includes(setting) ||
    typeof evidence !== "string" || !evidence.trim() || evidence.trim().length > 400) return null;
  return { dimension, setting, level, evidence: evidence.trim() };
}

// 仅对同一项目、岗位及课型归并，日期允许补录，版本决定撤销和复查顺序。
export type EventFields = Pick<PracticeRecord, "id" | "project" | "classRole" | "course" | "kind" | "relatedId" |
  "occurredOn" | "category" | "dueDate" | "owner" | "revision">;
export function courseState<T extends EventFields>(rows: T[]) {
  const reversed = new Set(rows.filter(e => e.kind === "撤销").map(e => e.relatedId));
  const live = rows.filter(e => !isClassHandoff(e.kind) && e.kind !== "撤销" && !reversed.has(e.id)).sort((a,b) => b.revision - a.revision);
  const facts = live.filter(e => milestones.includes(e.kind));
  const last = live.find(e => !milestones.includes(e.kind));
  const task = last?.owner ? last : undefined;
  const waiting = facts.some(e => e.kind === "建议独立试教") &&
    !facts.some(e => ["首次独立授课", "稳定履职"].includes(e.kind));
  // 一次回访可覆盖此前的同课型首次授课和接班。负荷、排课等其他复查独立计算。
  const visits = new Set<string>();
  let confirmed: T | undefined;
  for (const event of [...live].reverse()) {
    if ((event.kind === "安排支持" && event.category === "接班回访") ||
      (event.kind !== "安排支持" && visits.has(event.relatedId))) {
      visits.add(event.id);
      if (event.kind === "复查" && event.category === "已改善") confirmed = event;
    }
  }
  const visit = facts.some(e => ["首次持续带班", "首次独立授课"].includes(e.kind) &&
    (!confirmed || confirmed.revision < e.revision || confirmed.occurredOn < e.occurredOn));
  return { facts, task, waiting, visit };
}

export function practiceQueue(events: EventFields[], project: string, classRole: string, today: string, mentorAvailable = true) {
  const local = events.filter(e => e.project === project && e.classRole === classRole);
  const queue: PracticeQueue = courses.flatMap(course => {
    const { task, waiting, visit } = courseState(local.filter(e => e.course === course));
    if (!task && !visit && !waiting) return [];
    const fallback = task?.owner === "导师" && !mentorAvailable;
    return [{ course, owner: fallback ? "项目" : task?.owner || "项目", dueDate: task?.dueDate || "",
      due: !!task && task.dueDate <= today, waiting, visit,
      label: fallback ? "支持复查待接手" : task ? task.kind === "导师反馈" ? "待项目复核" : task.category : visit ? "待安排回访" : "待安排试教" }];
  });
  for (const { start, plan, receipt } of classHandoffs(local, project, classRole)) {
    if (!plan.owner) continue;
    const fallback = plan.owner === "导师" && !mentorAvailable;
    queue.push({ course: start.course, handoffId: start.id, handoffNumber: start.revision, owner: fallback ? "项目" : plan.owner, dueDate: plan.dueDate,
      helpRequested: receipt?.category === "需要帮助", due: plan.dueDate <= today, waiting: false, visit: false,
      label: fallback ? "班级回访待接手" : plan.kind === "接班反馈" ? "接班待复核" : receipt?.category === "需要帮助" ? "接班需协助" : "班级回访" });
  }
  return queue.sort((a,b) => Number(b.due) - Number(a.due) ||
    Number(!!b.helpRequested) - Number(!!a.helpRequested) || a.dueDate.localeCompare(b.dueDate));
}
export type PracticeQueue = Array<{
  course: string; owner: string; dueDate: string; due: boolean; waiting: boolean;
  visit: boolean; label: string; handoffId?: string; handoffNumber?: number; helpRequested?: boolean;
}>;

export function practiceTitle(item: PracticeQueue[number]) {
  const number = item.handoffNumber ? " · 交接单 " + item.handoffNumber : "";
  const help = item.helpRequested && item.label !== "接班需协助" ? "接班需协助 · " : "";
  return item.course + number + " · " + help + item.label;
}

export function practiceHref(teacherId: string, course: string, handoffId?: string) {
  const path = teacherId ? "/teachers/" + encodeURIComponent(teacherId) + "?tab=mentor" : "/my-growth?view=practice";
  return path + "&course=" + encodeURIComponent(course) +
    (handoffId ? "&handoff=" + encodeURIComponent(handoffId) : "") + "#practice";
}

export function canRecordPractice(stage: string, onboard: string | null, today: string) {
  return ["岗前培训中", "项目试用期", "独立阶段"].includes(stage) &&
    isCalendarDate(onboard) && onboard <= today;
}
