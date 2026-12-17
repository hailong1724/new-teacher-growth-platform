import type { CareerEvent, TeachingMetrics, ProbationReview } from "@prisma/client";
import { MIN_GROUP_SIZE } from "./analytics-engine";
import { courses, levels } from "./practice";
import { settingsFor } from "./capabilities";
import { businessDate, hasStarted, isCalendarDate, retentionAt } from "./retention";
import { knownCategory } from "./hire-background";
import { measures, validMonth } from "./month-report";

export const goals = [
  {id:"exit",title:"入职后离开"}, {id:"award",title:"转正时获评优秀"}, ...measures, {id:"sustained",title:"连续独立表现"},
];
export const dimensions = {preservice_evidence:"职前试讲与入职后表现（核对资料）",early:"入职头14天观察",hireMajor:"专业类别",graduateStatus:"毕业身份",hireSchool:"学校标签",
  project:"入职项目",classRole:"入职岗位",pair:"专业类别 × 毕业身份",batch:"入职月份"};
export const defaults = {goal:"exit",course:"体验课",item:"课堂组织",setting:"独立整课",axis:"hireMajor",anchor:"入职",days:90,months:3,minimum:1,
  threshold:70,operator:"≥",project:"",role:"",from:"",to:"",control:"其余组"};
export type Study=typeof defaults;
type Teacher={
  mentorshipLogs?:Array<{
    courseLevel:string;logDate:string;createdAt:Date;logType:string;scenarioSimulated:boolean;
    observation:{dimension:string;setting:string;project:string;classRole:string;level:string}|null;
  }>;
  stage:string;onboardDate:string|null;churnRecord:{leaveDate:string}|null;
  careerEvents:Pick<CareerEvent,"project"|"classRole"|"hireMajor"|"graduateStatus"|"hireSchool">[];
  probationReview:Pick<ProbationReview,"status"|"approvedAt"|"supervisorDecision"|"isExcellent">|null;
  teachingMetrics:Pick<TeachingMetrics,"period"|typeof measures[number]["base"|"count"]>[];
};

export function readStudy(raw:unknown):Study|null {
  if (!raw || typeof raw!=="object") return null;
  const c={...defaults};
  for(const key of Object.keys(c) as (keyof Study)[]) {
    const v=(raw as Record<string,unknown>)[key];
    if(v===undefined && ["item","course","setting"].includes(key) && c.goal!=="sustained" && (raw as Study).axis!=="early")continue;
    if(typeof v!==typeof defaults[key] || (typeof v==="string" && v.length>100)) return null;
    Object.assign(c,{[key]:v});
  }
  if (!goals.some(g=>g.id===c.goal) || !Object.hasOwn(dimensions,c.axis) ||
    !["入职","转正"].includes(c.anchor) || !["≥","≤"].includes(c.operator) ||
    !["其余组","总体"].includes(c.control) || !Number.isInteger(c.days) || c.days<1 || c.days>730 ||
    !Number.isInteger(c.months) || c.months<1 || c.months>24 ||
    !Number.isInteger(c.minimum) || c.minimum<1 || c.minimum>1000000 ||
    !Number.isFinite(c.threshold) || c.threshold<0 || c.threshold>100 ||
    (c.from && !validMonth(c.from)) || (c.to && !validMonth(c.to)) || (c.from && c.to && c.to<c.from)) return null;
  if(!courses.includes(c.course) || !researchScenes(c.item).includes(c.setting) ||
    (c.goal==="sustained" && c.months<2) || (c.goal==="exit" && c.axis==="early" && c.days<=14))return null;
  if(c.axis==="preservice_evidence" && (c.goal!=="exit" || c.days!==90 || c.months!==3 || c.anchor!=="入职")) return null;
  return c;
}
export const realLogTypes=["线上督课","线下督课","带教观察"];
export const researchScenes=(item:string)=>settingsFor(item).filter(v=>v!=="模拟磨课");

// 以入职岗位为准，按业务日和录入顺序取最新记录。待观察不回退到旧结论。
function comparable(t:Teacher,c:Study,today:string) {
  const h=t.careerEvents[0];
  if(!h?.project || !h.classRole)return [];
  return (t.mentorshipLogs??[]).flatMap(l=>{
    const o=l.observation;
    if(!o || o.project!==h.project || o.classRole!==h.classRole || l.courseLevel!==c.course ||
      o.setting!==c.setting || o.dimension!==c.item || !levels.includes(o.level) ||
      !realLogTypes.includes(l.logType) || l.scenarioSimulated || !isCalendarDate(l.logDate) ||
      l.logDate<t.onboardDate! || l.logDate>today)return [];
    const recorded=businessDate(l.createdAt);
    if(recorded<l.logDate || recorded>today)return [];
    return [{date:l.logDate,recorded,time:l.createdAt.getTime(),
      independent:o.level==="待观察"?null:["独立完成","稳定复现"].includes(o.level)}];
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.time-a.time);
}
export function monthAfter(date:string,n:number) {
  const d=new Date(date.slice(0,7)+"-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth()+n);
  return d.toISOString().slice(0,7);
}
export function runStudy(teachers:Teacher[],c:Study,today:string) {
  const measure=measures.find(m=>m.id===c.goal);
  const groups=new Map<string,{people:number;hits:number}>();
  const excluded={分组期内离开:0,分组期内转正:0,缺早期有效观察:0,缺连续有效观察:0,未满观察期:0,离职日期异常:0,无有效转正:0,期内离开:0,缺月报或原始人数:0,无业务机会:0,机会数不足:0,缺分组信息:0};
  let population=0,eligible=0,hits=0,missingScope=0;
  for(const t of teachers) {
    if(!hasStarted(t,today)) continue;
    const batch=t.onboardDate.slice(0,7), h=t.careerEvents[0];
    if((c.from && batch<c.from) || (c.to && batch>c.to)) continue;
    if((c.project || c.role) && !h){missingScope++;continue;}
    if((c.project && h?.project!==c.project) || (c.role && h?.classRole!==c.role)) continue;
    population++;
    const early=c.axis==="early";
    const cutoff=early?new Date(Date.parse(t.onboardDate)+13*86400000).toISOString().slice(0,10):"";
    const logs=early || c.goal==="sustained"?comparable(t,c,today):[];
    let earlyLabel="";
    if(early){
      if(today<=cutoff){excluded.未满观察期++;continue;}
      const first=retentionAt([t],14,today);
      if(first.unknown){excluded.离职日期异常++;continue;}
      if(first.left){excluded.分组期内离开++;continue;}
      const baseline=logs.find(l=>l.recorded<=cutoff)?.independent;
      if(baseline==null){excluded.缺早期有效观察++;continue;}
      earlyLabel=baseline?"可独立":"需协助";
    }
    let positive:boolean;
    if(c.goal==="exit") {
      const w=retentionAt([t],c.days,today);
      if(w.pending){excluded.未满观察期++;continue;}
      if(w.unknown){excluded.离职日期异常++;continue;}
      positive=w.left===1;
    } else {
      const leave=t.churnRecord?.leaveDate, r=t.probationReview;
      if((t.churnRecord || ["短期离职","常规离职","试用期淘汰"].includes(t.stage)) &&
         (!isCalendarDate(leave)||leave<t.onboardDate||leave>today)){excluded.离职日期异常++;continue;}
      const approved=r?.status==="已锁定" && r.supervisorDecision==="同意转正" &&
        isCalendarDate(r.approvedAt) && r.approvedAt>=t.onboardDate && r.approvedAt<=today &&
        (!leave || r.approvedAt<=leave) ? r.approvedAt:null;
      if((c.goal==="award" || c.anchor==="转正") && !approved){excluded.无有效转正++;continue;}
      if(c.goal==="award" && approved && approved<=cutoff){excluded.分组期内转正++;continue;}
      if(c.goal==="award") positive=r!.isExcellent;
      else {
        const anchor=c.anchor==="转正"?approved!:t.onboardDate;
        const start=anchor>cutoff?anchor:cutoff;
        const end=monthAfter(start,c.months);
        if(end>=today.slice(0,7)){excluded.未满观察期++;continue;}
        if(leave && leave.slice(0,7)<=end){excluded.期内离开++;continue;}
        if(c.goal==="sustained"){
          const months=Array.from({length:c.months},(_,i)=>monthAfter(start,i+1));
          const results=months.map(m=>logs.find(l=>l.date.startsWith(m))?.independent);
          if(results.some(v=>v==null)){excluded.缺连续有效观察++;continue;}
          positive=results.every(Boolean);
        }else{
          if(!measure) throw Error("无效研究目标");
          const reports=new Map(t.teachingMetrics.map(m=>[m.period,m]));
          let base=0,count=0,complete=true;
          for(let i=1;i<=c.months;i++){
            const m=reports.get(monthAfter(start,i));
            const b=m?.[measure.base],n=m?.[measure.count];
            if(b==null || n==null || b<0 || n<0 || n>b){complete=false;break;}
            base+=b;count+=n;
          }
          if(!complete){excluded.缺月报或原始人数++;continue;}
          if(!base){excluded.无业务机会++;continue;}
          if(base<c.minimum){excluded.机会数不足++;continue;}
          positive=c.operator==="≥"?100*count>=c.threshold*base:100*count<=c.threshold*base;
        }
      }
    }
    const major=knownCategory(h?.hireMajor),status=knownCategory(h?.graduateStatus);
    const label=early?earlyLabel:c.axis==="batch"?batch:c.axis==="pair"?major && status && major+" × "+status:
      knownCategory(h?.[c.axis as keyof typeof h]);
    if(!label){excluded.缺分组信息++;continue;}
    eligible++;hits+=Number(positive);
    const bucket=groups.get(label)??{people:0,hits:0};
    bucket.people++;bucket.hits+=Number(positive);
    groups.set(label,bucket);
  }
  const rows=Array.from(groups).flatMap(([label,g])=>{
    if(Math.min(g.people,eligible-g.people)<MIN_GROUP_SIZE) return [];
    const other=c.control==="总体"?eligible:eligible-g.people;
    const otherHits=c.control==="总体"?hits:hits-g.hits;
    const a=g.hits/g.people,b=otherHits/other;
    return [{label,...g,other,otherHits,rate:+(a*100).toFixed(1),baseline:+(b*100).toFixed(1),gap:+((a-b)*100).toFixed(1)}];
  }).sort((a,b)=>b.people-a.people||a.label.localeCompare(b.label,"zh"));
  return {today,population,eligible,excluded,missingScope,rows,limit:MIN_GROUP_SIZE};
}
export type StudyResult=ReturnType<typeof runStudy>;
