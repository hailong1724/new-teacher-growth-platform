import test from "node:test";
import assert from "node:assert/strict";
import { parseReport, reportedMonths } from "../src/lib/month-report";
import { businessDate } from "../src/lib/retention";
import { examEntry } from "../src/lib/exam-entry";
import { defaults, readStudy } from "../src/lib/research";
import { preHireCoverage } from "../src/lib/preservice-coverage";
import { trainingEvidence } from "../src/lib/preservice-evidence";
import { computePivotTable, discoverSignificantFactors, evaluateSavedMetrics, getTeacherMatchedTrackingBadges,
  meanConversion, resolveDimension, type TeacherAnalyticsInput } from "../src/lib/analytics-engine";

test("月报录入与表格按北京时间跨年，同月允许补录、未来月拒绝、旧异常不改写",()=>{
  const before=businessDate(new Date("2026-12-31T15:59:59Z")), after=businessDate(new Date("2026-12-31T16:00:00Z"));
  const period="2027-01", manual={period,renewalBase:10,renewalCount:0}, sheet={月份:period,应续班人数:10,续班人数:0};
  assert.match(parseReport(manual,false,before).error!,/未来月份/);
  assert.match(parseReport(sheet,true,before).error!,/未来月份/);
  assert.equal(parseReport(sheet,true,after).data!.renewalRate,0);
  assert.equal(parseReport(manual,false,after).data!.renewalRate,0);
  assert.equal(parseReport({...manual,period:"2026-12"},false,after).data!.renewalBase,10);
  const rows=[{period:"2099-12",trialConversionRate:50},{period:"2026-13",trialConversionRate:88},
    {period,trialConversionRate:70},{period:"2026-12",trialConversionRate:0}];
  assert.deepEqual(reportedMonths(rows,after),rows.slice(2));
  assert.equal(meanConversion([{teachingMetrics:rows}],after),0);
  assert.equal(meanConversion([{teachingMetrics:rows.slice(0,3)}],after),null);
  assert.equal(rows.length,4);
});

const when=new Date("2026-01-01T02:00:00Z");
const enrollment={round:2,cohortId:"new",status:"已入营",totalPoints:54,overrideReason:"",subjectTestScore:81,
  scoresJson:'{"trial":54}',createdAt:when,updatedAt:when};
const template={passMode:"points",itemsJson:'[{"code":"trial","label":"任务","maxScore":60,"defaultScore":46}]'};
const person={cohortId:"new",trainingRound:2,stage:"独立阶段",pendingTransferProject:"",
  cohort:{pointsThreshold:60,template},specialExamOverride:false,specialExamOverrideReason:"",
  preService:{totalPoints:99},enrollments:[{...enrollment,round:1,totalPoints:99},enrollment]};

test("二次参训仅取本轮，54 分在不同期次分别低于 60 或达到 50，不能认定优秀",()=>{
  const low=trainingEvidence(person), passed=trainingEvidence({...person,cohort:{pointsThreshold:50,template}});
  assert.deepEqual([low.points,low.threshold,low.eligible,passed.eligible],[54,"低于本期 60 分线",false,true]);
  assert.equal(low.eligible,examEntry(person).eligible);
  assert.equal(trainingEvidence({...person,specialExamOverride:true,specialExamOverrideReason:"上一轮"}).eligible,false);
  const approved=trainingEvidence({...person,specialExamOverride:true,enrollments:[{...enrollment,overrideReason:"本期另有依据"}]});
  assert.deepEqual([approved.threshold,approved.entry,approved.eligible],[low.threshold,"本轮特批",true]);
  const free=trainingEvidence({...person,cohort:{pointsThreshold:60,template:{...template,passMode:"none"}},
    enrollments:[{...enrollment,totalPoints:0,scoresJson:'{"trial":0}'}]});
  assert.deepEqual([free.points,free.threshold,free.eligible],[0,"本期免积分门槛",true]);
});

test("首轮旧汇总、缺方案、积分不符、调岗、作废报名均不能断言达线或不达线",()=>{
  const cases=[{...person,enrollments:[],trainingRound:1},{...person,cohort:{pointsThreshold:60,template:null}},
    {...person,enrollments:[{...enrollment,status:"请假调期"}]},{...person,enrollments:[enrollment,enrollment]},
    {...person,enrollments:[{...enrollment,scoresJson:'{"trial":56}'}]},
    {...person,enrollments:[{...enrollment,scoresJson:"{}"}]}];
  for(const t of cases) {
    const result=trainingEvidence(t);
    assert.deepEqual([result.points,result.entry,result.threshold],[null,"待核验","待核验"]);
  }
  assert.equal(trainingEvidence(person,when).eligible,null);
});

test("统计按报名记分，不回退全局线；旧分段停算，系统预填不生成发现或个人风险",()=>{
  const key="preservice_points_band";
  function teacher(i:number):TeacherAnalyticsInput {
    const n=i<5?54:46;
    return {id:String(i),name:"合成",project:"甲",stage:i<5?"独立阶段":"常规离职",schoolTag:"",education:"",
      majorCategory:"",isUngraduated:false,certStatus:"",channel:"",isLocal:null,mentorName:"",isExcellent:false,
      assessment:null,examSummary:undefined,preService:{totalPoints:64,subjectTestScore:9},finalExams:[],teachingMetrics:[],
      training:trainingEvidence({...person,enrollments:[{...enrollment,totalPoints:n,scoresJson:JSON.stringify({trial:n})}]})};
  }
  const people=Array.from({length:10},(_,i)=>teacher(i));
  const result=computePivotTable(people,key,"","all_onboarded",50);
  assert.match(result.dim1.label,/预填/);
  assert.deepEqual(result.rows.map(r=>r.label).sort(),["46 分","54 分"]);
  assert.equal(resolveDimension("subject_test_band").extract(people[0]),"80–87 分");
  assert.equal(resolveDimension("preservice_threshold").extract(people[0]),"低于本期 60 分线");
  assert.equal(resolveDimension("preservice_exam_entry").extract(people[0]),"暂未取得资格");
  assert.equal(resolveDimension(key).extract({...people[0],training:undefined}),"待核验");
  const rule={id:"x",name:"旧记录",dimension1:key,dimension2:"",targetValue1:"≥ 53 优秀",targetValue2:"",
    cohortScope:"all_onboarded",focusTarget:"retention",note:"",createdAt:when,createdBy:""};
  const [old,fresh]=evaluateSavedMetrics(people,[rule,{...rule,targetValue1:"54 分"}]);
  assert.deepEqual([old.obsoletePoints,old.total,fresh.total],[true,null,5]);
  const findings=discoverSignificantFactors(people,"all_onboarded");
  assert.doesNotMatch(JSON.stringify(findings),/preservice_points_band/);
  assert.deepEqual(getTeacherMatchedTrackingBadges(people[0],[{...rule,targetValue1:"54 分"}]),[]);
});

const cfg={...defaults,axis:"preservice_evidence"};
type Profile=Parameters<typeof preHireCoverage>[0][number];
function hire():Profile {
  return {...person,project:"甲",classRole:"主班",onboardDate:"2026-02-01",churnRecord:null,
    careerEvents:[{kind:"入职",occurredOn:"2026-02-01",project:"甲",classRole:"主班"}],
    finalExams:[{round:2,cohortId:"new",createdAt:new Date("2026-01-02T02:00:00Z"),judgeId:"judge",judgeName:"评委甲",
      drawGroup:"甲",examRole:"主班",teachingContent:"合格",teachingState:"合格",teachingForm:"优秀"}],
    teachingMetrics:[3,4,5].map(n=>({period:"2026-0"+n,renewalCount:0,renewalBase:5}))};
}
test("职前观察要求本轮有评委和明确期次且早于入职，同人调岗仍只计入职项目一次",()=>{
  assert.deepEqual(readStudy(cfg),cfg);
  assert.equal(readStudy({...cfg,days:14}),null);
  assert.equal(readStudy({...cfg,goal:"renewal"}),null);
  const p=hire(), mark=p.finalExams[0];
  const invalid=[{...mark,judgeId:null},{...mark,cohortId:null},{...mark,examRole:"配班"},{...mark,round:1},
    {...mark,teachingForm:""},{...mark,createdAt:new Date("2026-01-31T16:00:00Z")}].map(m=>({...p,finalExams:[m]}));
  const moved={...p,project:"乙"};
  const r=preHireCoverage([moved,...invalid,{...p,stage:"录用后放弃入职"}],{...cfg,project:"甲"},"2026-06-01");
  assert.equal(r.population,7);
  assert.deepEqual([r.preHireCoverage.verified,r.preHireCoverage.joined90,r.preHireCoverage.renewals?.项目或岗位变动],[1,1,1]);
  assert.equal(preHireCoverage([moved],{...cfg,project:"乙"},"2026-06-01").population,0);
  assert.doesNotMatch(JSON.stringify(r),/judge|评委甲|renewalRate/);
});
test("90 天到期、提前离开、无机会、实续为零、缺原始人数与未满三个月不混用",()=>{
  const p=hire(),left={...p,stage:"常规离职",churnRecord:{leaveDate:"2026-02-12"}};
  const missing={...p,teachingMetrics:[]};
  const none={...p,teachingMetrics:p.teachingMetrics.map(m=>({...m,renewalBase:0}))};
  const renewed={...p,teachingMetrics:p.teachingMetrics.map(m=>({...m,renewalCount:1}))};
  const many=(x:Profile)=>Array.from({length:5},()=>x);
  const list=[...many(left),...many(p),...many(renewed),none,missing];
  const early=preHireCoverage(list,cfg,"2026-05-01").preHireCoverage;
  assert.deepEqual([early.sample,early.pending,early.early,early.renewals?.未满三个完整月],[0,17,5,17]);
  const mature=preHireCoverage(list,cfg,"2026-06-01").preHireCoverage;
  assert.deepEqual([mature.sample,mature.left,mature.renewals?.缺月报或原始人数,mature.renewals?.明确无机会,
    mature.renewals?.有机会且实续为零,mature.renewals?.有机会且实续非零,mature.comparableRenewals],[17,5,1,1,5,5,0]);
  assert.equal(preHireCoverage([left],cfg,"2026-06-01").preHireCoverage.left,null);
});
