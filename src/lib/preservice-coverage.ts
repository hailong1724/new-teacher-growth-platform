import { MIN_GROUP_SIZE } from "./analytics-engine";
import { currentExamScope, isAdmissionScore } from "./final-exam-score";
import { knownCategory } from "./hire-background";
import { monthAfter, type Study } from "./research";
import { businessDate, hasStarted, isCalendarDate, retentionAt } from "./retention";
import { CHURN_STAGES } from "./domain";

type Assignment = {project:string;classRole:string};
type Person = Parameters<typeof currentExamScope>[0] & Parameters<typeof hasStarted>[0] & Assignment & {
  careerEvents: (Assignment & {kind:string;occurredOn:string})[];
  finalExams: (Parameters<typeof isAdmissionScore>[1] & {judgeId:string|null;drawGroup:string;examRole:string})[];
  teachingMetrics:{period:string;renewalCount:number|null;renewalBase:number|null}[];
};

// 核对入职前是否已有同项目同岗位、有评委和明确期次的试讲记录。无日期先后、无批次或
// 没有实名评委的旧档都不推测；这里只统计资料覆盖，不给评委意见定权重或给人分档。
function hasTrial(t:Person, hire:Assignment, start:string) {
  const current=t.enrollments.filter(e=>e.cohortId===t.cohortId && e.round===t.trainingRound);
  if(current.length!==1) return false;
  const scope=currentExamScope(t);
  return t.finalExams.some(m=>m.cohortId===t.cohortId && !!m.judgeId?.trim() &&
    m.createdAt>=current[0].createdAt && businessDate(m.createdAt)<start &&
    m.drawGroup===hire.project && m.examRole===hire.classRole && isAdmissionScore(scope,m));
}

function renewalCoverage(t:Person,hire:Assignment,start:string,today:string) {
  const end=monthAfter(start,3), leave=t.churnRecord?.leaveDate;
  if(end>=today.slice(0,7)) return "未满三个完整月";
  if((t.churnRecord || (CHURN_STAGES as readonly string[]).includes(t.stage)) &&
    (!isCalendarDate(leave) || leave<start || leave>today || leave.slice(0,7)<=end)) return "期间离开或日期待核对";
  if(hire.project!==t.project || hire.classRole!==t.classRole ||
    t.careerEvents.some(e=>e.kind==="归属变更" && (!isCalendarDate(e.occurredOn) || e.occurredOn>=start)))
    return "项目或岗位变动";
  let opportunities=0, renewed=0;
  for(let i=1;i<=3;i++) {
    const rows=t.teachingMetrics.filter(m=>m.period===monthAfter(start,i));
    const base=rows[0]?.renewalBase, count=rows[0]?.renewalCount;
    if(rows.length!==1 || base==null || count==null || !Number.isSafeInteger(base) ||
      !Number.isSafeInteger(count) || count<0 || count>base) return "缺月报或原始人数";
    opportunities+=base; renewed+=count;
  }
  return !opportunities?"明确无机会":!renewed?"有机会且实续为零":"有机会且实续非零";
}

export function preHireCoverage(people:Person[],c:Study,today:string) {
  const renewals={未满三个完整月:0,期间离开或日期待核对:0,项目或岗位变动:0,缺月报或原始人数:0,明确无机会:0,有机会且实续为零:0,有机会且实续非零:0};
  let population=0, missingScope=0, verified=0, joined90=0, pending=0, early=0, left=0, sample=0, unknown=0;
  for(const t of people) {
    if(!hasStarted(t,today)) continue;
    const date=t.onboardDate, month=date.slice(0,7);
    if((c.from && month<c.from) || (c.to && month>c.to)) continue;
    const hires=t.careerEvents.filter(e=>e.kind==="入职"), h=hires[0];
    if(hires.length!==1 || !knownCategory(h.project) || !knownCategory(h.classRole) || h.occurredOn!==date) {
      missingScope++; continue;
    }
    if((c.project && h.project!==c.project) || (c.role && h.classRole!==c.role)) continue;
    population++;
    const trial=hasTrial(t,h,date), w=retentionAt([t],90,today);
    verified+=Number(trial); joined90+=Number(trial && w.sample>0);
    sample+=w.sample; left+=w.left; pending+=w.pending; unknown+=w.unknown;
    const leave=t.churnRecord?.leaveDate;
    if(w.pending && isCalendarDate(leave) && leave>=date && leave<=today) early++;
    renewals[renewalCoverage(t,h,date,today)]++;
  }
  // 只输出覆盖情况。人数很少时不回传个人离开、续班表现；项目、课型和评分版本无法
  // 从现有记录确认，不能把个人月报当作入职项目的实际贡献。
  const enough=population>=MIN_GROUP_SIZE;
  const publicCount=(count:number,base:number)=>Math.min(count,base-count)>=MIN_GROUP_SIZE?count:null;
  return {today,population,missingScope,preHireCoverage:{
    verified,joined90,sample,pending,unknown,early:publicCount(early,pending),left:publicCount(left,sample),
    renewals:enough?{...renewals,
      有机会且实续为零:publicCount(renewals.有机会且实续为零,renewals.有机会且实续为零+renewals.有机会且实续非零),
      有机会且实续非零:publicCount(renewals.有机会且实续非零,renewals.有机会且实续为零+renewals.有机会且实续非零),
      有机会:renewals.有机会且实续为零+renewals.有机会且实续非零}:null,
    comparableRenewals:0,limit:MIN_GROUP_SIZE,
  }};
}
export type CoverageResult=ReturnType<typeof preHireCoverage>;
