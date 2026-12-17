import { isAnsweredClosure } from "./support-ticket";
import { canRecordPractice, courses, courseState } from "./practice";
import { businessDate, isCalendarDate } from "./retention";
import type { EventFields } from "./practice";

export const topics = ["备课与教学", "排课与负荷", "导师支持", "团队融入", "岗位预期", "通勤与生活", "其他困难"];
export const categories = ["备课与上课脱轨/缺听示范课", "代课/排课压力", "带教磨合", "团队融入",
  "预期落差与试用期节奏", "通勤压力", "其他困惑"];
export const regularAnswers = ["进展顺利", "忙但能适应", "有些吃力", "需要帮助"];
export const followAnswers = ["有帮助", "还需观察", "仍有困难"];
export function answersFor(prompt:Prompt) {
  if (prompt.key.startsWith("retry:") && !prompt.ticketId) return ["已缓解", "还需观察", "仍有困难"];
  return prompt.follow ? followAnswers : regularAnswers;
}
export type Prompt = { key:string; title:string; follow:boolean; topic?:string; ticketId?:string; anonymous?:boolean; reply?:string };
type Profile = {
  stage:string; project:string; classRole:string; onboardDate:string|null; practiceEvents:EventFields[];
  adaptationResponses:{id:string;triggerKey:string;answeredOn:string;answer:string;topic:string;ticketId:string}[];
  supportTickets:{id:string;category:string;status:string;updatedAt:Date;isAnonymous:boolean;replyToTeacher:string}[];
};
const days = (date:string, today:string) => (Date.parse(today)-Date.parse(date))/86400000;

// 采用上海日历日。只展示仍在窗口内的问题，不补发积压问卷。
export function nextPrompt(t:Profile, today:string): Prompt|null {
  if (!canRecordPractice(t.stage,t.onboardDate,today)) return null;
  const history = t.adaptationResponses;
  if (history.some(r=>r.answeredOn===today)) return null;
  const answered = new Set(history.map(r=>r.triggerKey));
  for (const ticket of t.supportTickets) {
    if (!isAnsweredClosure(ticket)) continue;
    const age = days(businessDate(ticket.updatedAt),today);
    const key = "reply:"+ticket.id+":"+ticket.updatedAt.getTime();
    if (age >= 0 && age < 14 && !answered.has(key)) return {
      key, title:"上次关于「"+ticket.category+"」的支持有帮助吗？",follow:true,
      topic:topics[categories.indexOf(ticket.category)] || "其他困难",
      ticketId:ticket.id, anonymous:ticket.isAnonymous, reply:ticket.replyToTeacher,
    };
  }
  const local = t.practiceEvents.filter(e=>e.project===t.project && e.classRole===t.classRole &&
    isCalendarDate(e.occurredOn) && e.occurredOn>=t.onboardDate! && e.occurredOn<=today);
  const due:{date:string;priority:number;prompt:Prompt}[] = [];
  for (const course of courses) {
    const events = local.filter(e=>e.course===course);
    const {facts}=courseState(events);
    for (const f of facts) {
      if (!["首次持续带班","首次独立授课"].includes(f.kind)) continue;
      const age=days(f.occurredOn,today);
      if (age<1 || age>9) continue;
      const assigned=f.kind==="首次持续带班";
      const week=assigned && age>=7;
      if (!week && age>3) continue;
      const title=assigned ? (week ? "带班一周了，工作量和家长沟通还适应吗？" : "刚开始带班，交接和备课顺利吗？")
        : "第一次独立授课后，感觉怎么样？";
      due.push({date:f.occurredOn,priority:assigned?2:1,prompt:{key:"class:"+f.occurredOn+(week?":week":""),title:course+" · "+title,follow:false}});
    }
    const review = events.filter(e=>e.kind==="复查").sort((a,b)=>b.revision-a.revision)[0];
    if (review && days(review.occurredOn,today)<7 && !events.some(e=>e.revision>review.revision && e.kind==="安排支持"))
      due.push({date:review.occurredOn,priority:3,prompt:{key:"review:"+review.id,title:course+" · 最近的支持对你有帮助吗？",follow:true}});
  }
  // 每个问题最多再问一次，其他节点的回答不覆盖之前的困难。
  const seen = new Set<string>();
  for (const r of history) {
    if (seen.has(r.topic)) continue;
    seen.add(r.topic);
    const age = days(r.answeredOn,today);
    if (r.ticketId || r.triggerKey.startsWith("retry:") || age<3 || age>=10 ||
        !["有些吃力","仍有困难","还需观察"].includes(r.answer)) continue;
    const ticket=t.supportTickets.find(t=>r.triggerKey==="reply:"+t.id+":"+t.updatedAt.getTime());
    if (r.triggerKey.startsWith("reply:") && (!ticket || !isAnsweredClosure(ticket))) continue;
    due.push({date:r.answeredOn,priority:4,prompt:{
      key:"retry:"+r.id, topic:r.topic || undefined, follow:true,
      title:r.topic ? "上次提到的「"+r.topic+"」现在怎么样了？" : "上次的支持有改善你的工作情况吗？",
      ...(ticket ? {ticketId:ticket.id, anonymous:ticket.isAnonymous, reply:ticket.replyToTeacher} : {}),
    }});
  }
  const day=days(t.onboardDate!,today)+1;
  const checkpoint=[90,60,30,15,7,3].find(n=>day>=n && day<n+3);
  if (checkpoint) due.push({date:today,priority:0,prompt:{key:"start:"+t.onboardDate+":"+checkpoint,follow:false,
    title:checkpoint===3?"入职后，实际工作和预期相符吗？":checkpoint===7?"入职一周了，能找到需要的帮助吗？":"最近的教学节奏和工作量还适应吗？"}});
  return due.filter(d=>!answered.has(d.prompt.key)).sort((a,b)=>b.priority-a.priority||b.date.localeCompare(a.date))[0]?.prompt ?? null;
}
