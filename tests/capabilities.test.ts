import test from "node:test";
import assert from "node:assert/strict";
import {capabilities,guidance} from "../src/lib/capabilities";
import {parseObservation} from "../src/lib/practice";
import {defaults,readStudy,runStudy} from "../src/lib/research";

const c={...defaults,goal:"sustained",axis:"early",months:2,item:"家长沟通",setting:"家长反馈"};
const today="2026-05-01";
function log(date:string,level="独立完成"){
  return {logDate:date,createdAt:new Date(date),courseLevel:c.course,logType:"带教观察",scenarioSimulated:false,
    observation:{project:"甲",classRole:"主班",dimension:c.item,setting:c.setting,level}};
}
function teacher(i=0){
  return {stage:"独立阶段",onboardDate:"2026-01-01",churnRecord:null,
    careerEvents:[{project:"甲",classRole:"主班",hireMajor:null,graduateStatus:null,hireSchool:null}],
    teachingMetrics:[],probationReview:null,
    mentorshipLogs:[log("2026-01-14",i<5?"提示后完成":"独立完成"),log("2026-02-01"),
      log("2026-03-01",i===0?"提示后完成":"稳定复现")]};
}
test("六维按分工提示，兼容旧观察，拒绝错配场景",()=>{
  assert.equal(capabilities.length,6);
  assert.match(guidance("班级经营","配班","常规课"),/交接/);
  assert.match(guidance("班级经营","主班","一对一"),/个别/);
  const obs={...log(today).observation,evidence:"反馈"};
  assert.ok(parseObservation(obs));
  assert.ok(parseObservation({...obs,dimension:"教学效果",setting:"模拟磨课"}));
  assert.equal(parseObservation({...obs,setting:"独立整课"}),null);
});
test("旧配置可读取，连续至少两个月，早期分组只比较后续结果",()=>{
  const {item,course,setting,...old}=defaults;
  assert.deepEqual(readStudy(old),defaults);
  assert.equal(readStudy({...old,axis:"early"}),null);
  assert.equal(readStudy({...c,months:1}),null);
  assert.equal(readStudy({...c,goal:"exit",days:14}),null);
  assert.equal(readStudy({...c,item:"教学效果",setting:"模拟磨课"}),null);
});
test("每月末次需独立，待观察和缺月排除，同日取后录入",()=>{
  const group=Array.from({length:10},(_,i)=>teacher(i));
  const r=runStudy(group,c,today);
  assert.equal(r.rows.find(g=>g.label==="需协助")?.hits,4);
  assert.equal(r.rows.find(g=>g.label==="可独立")?.hits,5);
  group[0].mentorshipLogs.push({...log("2026-03-01","待观察"),createdAt:new Date("2026-03-01T05:00Z")});
  group[1].mentorshipLogs.pop();
  assert.equal(runStudy(group,c,today).excluded.缺连续有效观察,2);
});
test("演练、跨项目岗位课型、事后补录和待观察不能用于早期分组",()=>{
  const l=log("2026-01-14");
  for(const entry of [{...l,scenarioSimulated:true},{...l,logType:"磨课记录"},{...l,courseLevel:"常规课"},
    {...l,observation:{...l.observation,project:"乙"}},{...l,observation:{...l.observation,classRole:"配班"}},
    {...l,createdAt:new Date("2026-01-14T16:00Z")},log("2026-01-14","待观察")]){
    const t=teacher();t.mentorshipLogs[0]=entry;
    assert.equal(runStudy([t],c,today).excluded.缺早期有效观察,1);
  }
});
test("第14天离开或转正排除，第15天离开纳入，跨月时跳过分组所在月份",()=>{
  const rows=["14","15"].map(d=>({...teacher(),churnRecord:{leaveDate:"2026-01-"+d}}));
  const r=runStudy(rows,{...c,goal:"exit",days:15},today);
  assert.equal(r.excluded.分组期内离开,1);assert.equal(r.eligible,1);
  const award={...teacher(),probationReview:{status:"已锁定",supervisorDecision:"同意转正",approvedAt:"2026-01-14",isExcellent:true}};
  assert.equal(runStudy([award],{...c,goal:"award"},today).excluded.分组期内转正,1);
  const t={...teacher(),onboardDate:"2026-01-22"};
  assert.equal(runStudy([t],c,today).excluded.缺连续有效观察,1);
  t.mentorshipLogs.push(log("2026-04-01"));
  assert.equal(runStudy([t],c,today).eligible,1);
});
