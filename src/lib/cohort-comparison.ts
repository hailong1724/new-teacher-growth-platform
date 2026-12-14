import { MIN_GROUP_SIZE } from "./analytics-engine";
import { graduateStatuses, knownCategory } from "./hire-background";
import { hasStarted, isCalendarDate, retentionAt } from "./retention";

type Member = {
  stage:string; onboardDate:string|null; churnRecord:{leaveDate:string}|null;
  careerEvents:{project:string;hireMajor:string|null;hireSchool:string|null;graduateStatus:string|null}[];
  probationReview:{status:string;supervisorDecision:string;approvedAt:string|null;isExcellent:boolean}|null;
};
type Fact = {major:string|null;school:string|null;status:string|null;positive:boolean};
const axes = [
  ["专业类别","major"],["毕业身份","status"],["学校标签","school"],["专业类别 × 毕业身份","major","status"],
] as const;

function compare(samples:Fact[]) {
  return axes.map(([title,key,second])=>{
    const groups=new Map<string,{total:number;hits:number}>();
    let known=0, hits=0;
    for (const sample of samples) {
      const first=sample[key], other=second ? sample[second] : "";
      if (!first || other===null) continue;
      const label=second ? first+" × "+other : first;
      const item=groups.get(label) ?? {total:0,hits:0};
      known++;
      item.total++;
      if (sample.positive) {item.hits++;hits++;}
      groups.set(label,item);
    }
    const rows=Array.from(groups).flatMap(([label,item])=>{
      const rest=known-item.total;
      if (Math.min(rest,item.total)<MIN_GROUP_SIZE) return [];
      const rate=Number((100*item.hits/item.total).toFixed(1));
      const baseline=Number((100*(hits-item.hits)/rest).toFixed(1));
      return [{label,...item,rate,rest,restHits:hits-item.hits,baseline,gap:Number(((item.hits/item.total-(hits-item.hits)/rest)*100).toFixed(1))}];
    }).sort((a,b)=>b.total-a.total || a.label.localeCompare(b.label,"zh"));
    return {title,known,missing:samples.length-known,rows};
  });
}

// 输入已按访问范围、月份和期次过滤。转出人员仍受当前档案权限约束。
export function cohortComparison(people:Member[],today:string,project="全部") {
  const exits:Fact[]=[],awards:Fact[]=[];
  let pending=0, unknown=0, noHire=0, started=0, unmatched=0;
  for (const person of people) {
    if (!hasStarted(person,today)) continue;
    const event=person.careerEvents[0];
    if (project!=="全部" && event?.project!==project) {unmatched++;continue;}
    started++;
    if (!event) noHire++;
    const facts={major:knownCategory(event?.hireMajor),school:knownCategory(event?.hireSchool),
      status:event?.graduateStatus && graduateStatuses.includes(event.graduateStatus) ? event.graduateStatus : null};
    const w=retentionAt([person],90,today);
    pending+=w.pending;
    unknown+=w.unknown;
    if (w.sample) exits.push({...facts,positive:w.left===1});
    const r=person.probationReview;
    const leave=person.churnRecord?.leaveDate;
    if (r?.status==="已锁定" && r.supervisorDecision==="同意转正" &&
        isCalendarDate(r.approvedAt) && r.approvedAt>=person.onboardDate && r.approvedAt<=today &&
        (!person.churnRecord || (isCalendarDate(leave) && leave>=r.approvedAt && leave<=today))) {
      awards.push({...facts,positive:r.isExcellent});
    }
  }
  return {started,noHire,unmatched,pending,unknown,minimum:MIN_GROUP_SIZE,
    exits:{size:exits.length,axes:compare(exits)},awards:{size:awards.length,axes:compare(awards)}};
}
export type CohortComparison = ReturnType<typeof cohortComparison>;
