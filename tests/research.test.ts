import test from "node:test";
import assert from "node:assert/strict";
import {parseReport,protectedMonth,displayRate,measures,monthForm} from "../src/lib/month-report";
import {defaults,readStudy,runStudy} from "../src/lib/research";
import {calcRecommendedBusinessScore} from "../src/lib/domain";

const period="2026-01";
test("月报零转化与无机会不同，空值不计入建议分，编辑保留分子分母",()=>{
  const r=parseReport({period,trialBase:5,trialCount:0,renewalBase:0,refundRate:"",attendanceRate:85});
  assert.ok(r.data);
  const m={...r.data,period} as Parameters<typeof displayRate>[0];
  assert.equal(displayRate(m,measures[0]),"0%");
  assert.equal(displayRate(m,measures[1]),"无机会");
  assert.equal(displayRate(m,measures[2]),"待补录");
  assert.equal(calcRecommendedBusinessScore(m),null);
  assert.equal(monthForm(period,m).trialCount,"0");
});
test("空白导入保留原值，原始计数必须成对且与比例一致",()=>{
  const report=parseReport({月份:period,成交人数:2,体验到课人数:3,续班率:"",教学客诉:0},true);
  assert.deepEqual(report.data,{trialBase:3,trialCount:2,trialConversionRate:66.67,teachingComplaints:0});
  for(const raw of [{trialBase:10},{renewalCount:3,renewalBase:2},{attendanceRate:101},
    {refundBase:0,refundRate:0},{s1Students:1.5},{trialCount:1,trialBase:2,trialConversionRate:10},
    {period:"2026-13",s1Students:3}]){
    assert.ok(parseReport({period,...raw}).error);
  }
});
test("审批保护期包括审批当月，待复核和淘汰不能放开",()=>{
  const r={status:"已锁定",supervisorDecision:"同意转正",approvedAt:"2026-01-02"};
  assert.ok(protectedMonth(r,period));
  assert.equal(protectedMonth(r,"2026-02"),false);
  assert.ok(protectedMonth({...r,status:"待复核"},"2026-02"));
  assert.ok(protectedMonth({...r,supervisorDecision:"淘汰"},"2026-02"));
});
const c={...defaults,goal:"renewal",months:2,minimum:10,threshold:80,anchor:"转正"};
function person(i:number) {
  return {stage:"独立阶段",onboardDate:"2025-11-01",churnRecord:null,
    careerEvents:[{project:"甲",hireMajor:i<5?"A":"B",hireSchool:null,graduateStatus:null,classRole:"主班"}],
    probationReview:{status:"已锁定",approvedAt:"2025-12-20",supervisorDecision:"同意转正",isExcellent:i===0},
    teachingMetrics:[1,2].map(n=>({period:"2026-0"+n,renewalBase:n===1?1:9,renewalCount:n===1?0:i<5?8:6,
      trialBase:null,trialCount:null,attendanceBase:null,attendanceCount:null,refundBase:null,refundCount:null}))};
}
test("跨年完整月以原始人数加权，按教师达标，独立对照与总体基准",()=>{
  const list=Array.from({length:10},(_,i)=>person(i));
  assert.equal(runStudy(list,c,"2026-02-28").excluded.未满观察期,10);
  const r=runStudy(list,c,"2026-03-01");
  assert.equal(r.eligible,10);
  assert.deepEqual(r.rows.map(x=>x.gap),[100,-100]);
  assert.equal(runStudy(list,{...c,control:"总体"},"2026-03-01").rows[0].gap,50);
  assert.deepEqual(runStudy(list.slice(1),c,"2026-03-01").rows,[]);
  assert.equal(runStudy(list,{...c,goal:"award"},"2026-03-01").rows[0].hits,1);
  assert.equal(runStudy(list,{...c,goal:"exit",days:14},"2026-03-01").rows[0].hits,0);
});
test("观察期离开、缺数、无机会、机会不足分开排除，非法配置拒绝",()=>{
  const p=person(0);
  const zero={...p,teachingMetrics:p.teachingMetrics.map(m=>({...m,renewalBase:0,renewalCount:0}))};
  const r=runStudy([p,zero,{...p,teachingMetrics:[]},{...p,churnRecord:{leaveDate:"2026-01-03"}}],{...c,minimum:11},"2026-03-01");
  assert.equal(r.eligible,0);
  assert.equal(Object.values(r.excluded).filter(n=>n===1).length,4);
  assert.equal(readStudy({...c,axis:"phone"}),null);
  assert.equal(readStudy({...c,months:0}),null);
  assert.deepEqual(readStudy(c),c);
});
