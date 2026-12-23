import type { CareerEvent, TeacherProfile } from "@prisma/client";
import { businessDate, hasStarted, isCalendarDate, retentionAt } from "./retention";
import { ONBOARDED_STAGES } from "./domain";
import { elapsed, median } from "./development";
import { milestones, type EventFields } from "./practice";

type Assignment = Pick<TeacherProfile,"project"|"classRole">;
type Change = Pick<CareerEvent,"kind"|"occurredOn"|"project"|"classRole"|"priorProject"|"priorRole"|"priorDate">;
export function careerEntry(t: Assignment, actorId: string, source: string, kind: string, occurredOn: string, priorDate = "") {
  return { project:t.project, classRole:t.classRole, actorId, source, kind, occurredOn, priorDate };
}

export function profileChanges(t: Assignment & {onboardDate:string|null}, actor: string,
  fields: { project?: string; classRole?: string; onboardDate?: string|null }, source = "profile") {
  const next = { project:fields.project ?? t.project, classRole:fields.classRole ?? t.classRole };
  const changes = [];
  if (next.project !== t.project || next.classRole !== t.classRole) {
    changes.push({ ...careerEntry(next,actor,source,"归属变更",businessDate()), priorProject:t.project, priorRole:t.classRole });
  }
  if (fields.onboardDate !== undefined && fields.onboardDate !== t.onboardDate) {
    changes.push(careerEntry(next,actor,source,"更正入职",fields.onboardDate ?? "",t.onboardDate ?? ""));
  }
  return changes.length ? { create:changes } : undefined;
}

type Person = {
  onboardDate:string|null; stage:string; project:string; churnRecord:{ leaveDate:string }|null;
  careerEvents:Change[]; practiceEvents:EventFields[];
  probationReview:{ status:string; supervisorDecision:string; approvedAt:string|null }|null;
  admissionApprovals:{ gate:string; decision:string; createdAt:Date }[];
};

// 事件按录入顺序追加。修订及撤销以业务源的当前有效状态为准，历史动作单独保留。
export function careerSnapshot(t: Person, today: string) {
  const events = t.careerEvents;
  const hire = events.find(e => e.kind === "入职");
  const start = t.onboardDate;
  const end = t.churnRecord?.leaveDate;
  const valid = (date: string|null|undefined): date is string => isCalendarDate(date) &&
    isCalendarDate(start) && date >= start && date <= today && (!isCalendarDate(end) || date <= end);
  const reversed = new Set(t.practiceEvents.filter(e => e.kind === "撤销").map(e => e.relatedId));
  const facts = t.practiceEvents.filter(e => !reversed.has(e.id) && milestones.includes(e.kind) && valid(e.occurredOn))
    .sort((a,b) => a.occurredOn.localeCompare(b.occurredOn));
  const first = (kind:string) => facts.find(e => e.kind === kind)?.occurredOn;
  const review = t.probationReview;
  const regular = review?.status === "已锁定" && review.supervisorDecision === "同意转正" && valid(review.approvedAt)
    ? review.approvedAt : undefined;
  const admission = t.admissionApprovals.filter(a => a.gate === "principal" && a.decision === "通过")
    .map(a => businessDate(a.createdAt)).filter(d => d <= today && (!start || d <= start)).sort().pop();
  return {
    hireProject: hire?.project, admission, regular, solo:first("首次独立授课"),
    assigned:first("首次持续带班"), stable:first("稳定履职"),
    changes: events.map(e => ({ kind:e.kind, date:e.occurredOn, project:e.project, role:e.classRole,
      prior:e.priorProject ? e.priorProject+" · "+e.priorRole : e.priorDate })),
    practice: facts.map(e => ({ kind:e.kind, date:e.occurredOn, project:e.project, role:e.classRole, course:e.course })),
  };
}
export type CareerSnapshot = ReturnType<typeof careerSnapshot>;
type Member = Pick<Person,"onboardDate"|"stage"|"project"|"churnRecord"> & {career?:CareerSnapshot};
export const unknownProject = "入职项目待核对";

export function careerCohort<T extends Member>(people:T[], month:string, project:string, days:number, today:string) {
  const scoped = people.filter(t => t.career && (!project || (t.career.hireProject || unknownProject) === project));
  const group = scoped.filter(t => hasStarted(t,today) && (!month || t.onboardDate.startsWith(month)));
  const windows = group.map(t => ({ t, status:retentionAt([t],days,today) }));
  const complete = windows.filter(w => w.status.sample).map(w => w.t);
  const pending = windows.filter(w => w.status.pending).length;
  const within = (t:T, date?:string) => {
    const diff = elapsed(t.onboardDate,date);
    return diff !== null && diff < days;
  };
  const select = (key:"solo"|"assigned"|"stable"|"regular") => complete.filter(t => within(t,t.career?.[key]));
  const solo = select("solo");
  const left = complete.filter(t => within(t,t.churnRecord?.leaveDate));
  const retained = complete.filter(t => !within(t,t.churnRecord?.leaveDate));
  const metrics = [
    { title:"已满观察窗", rows:complete },
    { title:"首次独立授课", rows:solo },
    { title:"首次持续带班", rows:select("assigned") },
    { title:"确认稳定履职", rows:select("stable") },
    { title:"已进入独立阶段", rows:select("regular") },
    { title:"期内离开", rows:left },
    { title:"期末留存", rows:retained },
    { title:"留存且有稳定记录", rows:retained.filter(t => within(t,t.career?.stable)) },
  ];
  // 所有分段用同一批已满最终观察窗的人。第 15 天开始单列接班关注期。
  const checkpoints = [7,14,30,60,90,180].filter(n => n < days).concat(days);
  const stages = checkpoints.map((end,i) => {
    const start = (checkpoints[i-1] ?? 0)+1;
    const label = start+"–"+end+" 天";
    const exits = left.filter(t => {
      const offset = elapsed(t.onboardDate,t.churnRecord?.leaveDate)!;
      return offset >= start-1 && offset < end;
    });
    const result = retentionAt(complete,end,today);
    const cumulative = (key:"solo"|"assigned"|"stable") =>
      complete.filter(t => (elapsed(t.onboardDate,t.career?.[key]) ?? Infinity) < end);
    return { label, end, retained:result.retained, retention:result.retention,
      cells:[
        {title:label+"离开", rows:exits},
        {title:"第 "+end+" 天前已独立授课（含当天）", rows:cumulative("solo")},
        {title:"第 "+end+" 天前已持续带班（含当天）", rows:cumulative("assigned")},
        {title:"第 "+end+" 天前已确认稳定（含当天）", rows:cumulative("stable")},
      ] };
  });
  const quality = [
    { title:"观察期未满",rows:windows.filter(w=>w.status.pending).map(w=>w.t) },
    { title:"离职日期待核对",rows:windows.filter(w=>w.status.unknown).map(w=>w.t) },
    { title:"缺入职项目快照",rows:group.filter(t=>!t.career?.hireProject) },
    { title:"期内无独立课、带班或稳定记录",rows:complete.filter(t =>
      !within(t,t.career?.solo) && !within(t,t.career?.assigned) && !within(t,t.career?.stable)) },
  ];
  if (!month) quality.push({title:"入职日期缺失、无效或在未来",rows:scoped.filter(t =>
    (ONBOARDED_STAGES as readonly string[]).includes(t.stage) && !hasStarted(t,today))});
  const duration = (key:"solo"|"assigned"|"stable") =>
    median(select(key).map(t => elapsed(t.onboardDate,t.career?.[key])!));
  return { metrics, stages, quality, total:group.length, pending, unknown:group.length-pending-complete.length,
    unassigned:group.filter(t=>!t.career?.hireProject).length,
    soloMedian:duration("solo"), assignedMedian:duration("assigned"), stableMedian:duration("stable") };
}
