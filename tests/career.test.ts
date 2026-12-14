import test from "node:test";
import assert from "node:assert/strict";
import { careerCohort, careerSnapshot, profileChanges, unknownProject } from "../src/lib/career";

const today = "2026-12-13";
const profile = { stage:"常规离职", onboardDate:"2026-08-01", project:"乙", churnRecord:{ leaveDate:"2026-09-15" } };
const fact = { project:"甲", classRole:"主班", course:"体验课", owner:"", category:"", dueDate:"", relatedId:"",
  occurredOn:"2026-08-11", kind:"首次独立授课", revision:1, id:"a" };
const input = { ...profile, practiceEvents:[fact], admissionApprovals:[],
  careerEvents:[{kind:"入职",project:"甲",classRole:"主班",priorProject:"",priorRole:"",priorDate:"",occurredOn:"2026-08-01"}],
  probationReview:{status:"已锁定",supervisorDecision:"同意转正",approvedAt:"2026-09-10"} };

test("入职项目不随转岗变化，同人多课型只计一次，转正后离职保留转正",()=>{
  const career=careerSnapshot({...input,practiceEvents:[fact,{...fact,id:"b",course:"常规课",occurredOn:"2026-08-26"}]},today);
  const list=[{...profile,career}];
  const report=careerCohort(list,"2026-08","甲",90,today);
  assert.equal(careerCohort(list,"","乙",90,today).total,0);
  assert.equal(report.soloMedian,10);
  assert.deepEqual(report.metrics.map(m=>m.rows.length),[1,1,0,0,1,1,0,0]);
  assert.deepEqual(careerCohort(list,"","",30,today).metrics.map(m=>m.rows.length),[1,1,0,0,0,0,1,0]);
});

test("撤销、离职后补错、未锁定、无入职项目及未满观察期不误计",()=>{
  const career=careerSnapshot({...input,careerEvents:[],probationReview:{...input.probationReview,status:"待主管审批"},
    practiceEvents:[fact,{...fact,kind:"撤销",relatedId:"a",revision:2,id:"b"},
      {...fact,id:"c",kind:"稳定履职",occurredOn:"2026-10-01"}]},today);
  assert.equal(career.regular,undefined);
  assert.equal(career.practice.length,0);
  const report=careerCohort([{...profile,career},{...profile,career,onboardDate:"2026-12-12",churnRecord:null},
    {...profile,career,churnRecord:null}],"",unknownProject,90,today);
  assert.equal(report.pending,1);
  assert.equal(report.unknown,1);
  assert.equal(report.unassigned,3);
  assert.equal(report.metrics[0].rows.length,1);
  const old={...profile,classRole:"主班"};
  assert.equal(profileChanges(old,"operator",old),undefined);
  assert.equal(profileChanges(old,"operator",{classRole:"配班"})?.create.length,1);
});

test("第90天离开计期内，第91天离开计期末留存，稳定需有窗口内有效确认",()=>{
  const career=careerSnapshot({...input,churnRecord:null,practiceEvents:[{...fact,kind:"稳定履职",occurredOn:"2026-10-29"}]},today);
  const list=["2026-10-29","2026-10-30"].map(leaveDate=>({...profile,churnRecord:{leaveDate},career}));
  assert.deepEqual(careerCohort(list,"","",90,today).metrics.slice(-3).map(m=>m.rows.length),[1,1,1]);
});

test("固定样本分段互斥，15 日开始计入重点期，未满窗口者在每一段都排除",()=>{
  const career=careerSnapshot(input,today);
  const date=(day:number)=>new Date(Date.parse(profile.onboardDate)+(day-1)*86400000).toISOString().slice(0,10);
  const list=[1,7,8,14,15,30,31,60,61,90,91].map(day=>({...profile,career:{...career,solo:undefined},churnRecord:{leaveDate:date(day)}}));
  const pending={...profile,career,onboardDate:"2026-12-01",churnRecord:{leaveDate:"2026-12-02"}};
  const report=careerCohort([...list,pending],"","",90,today);
  assert.equal(report.pending,1);
  assert.deepEqual(report.stages.map(s=>s.cells[0].rows.length),[2,2,2,2,2]);
  assert.deepEqual(report.stages.map(s=>s.retained),[9,7,5,3,1]);
  assert.equal(report.stages.at(-1)?.retention,9.1);
  assert.equal(new Set(report.stages.flatMap(s=>s.cells[0].rows)).size,10);
});

test("期内履职按人累计，后续离职仍保留，用时从零开始，跨窗不计",()=>{
  const career=careerSnapshot({...input,practiceEvents:[
    {...fact,occurredOn:profile.onboardDate},
    {...fact,id:"b",kind:"首次持续带班",occurredOn:"2026-08-15"},
    {...fact,id:"c",kind:"稳定履职",occurredOn:"2026-09-01"}]},today);
  const list=[{...profile,career}];
  const report=careerCohort(list,"","",60,today);
  assert.deepEqual(report.stages.map(s=>s.cells.slice(1).map(c=>c.rows.length)),[[1,0,0],[1,0,0],[1,1,0],[1,1,1]]);
  assert.equal(report.soloMedian,0);
  assert.equal(report.assignedMedian,14);
  assert.equal(report.stableMedian,31);
  assert.equal(careerCohort(list,"","",30,today).stableMedian,null);
  const empty=careerCohort(list,"","",180,today);
  assert.equal(empty.stages.at(-1)?.retention,null);
  assert.equal(empty.soloMedian,null);
});

test("核对清单限定入职项目，未知入职月不混入指定月份，未来离职不算留存",()=>{
  const career=careerSnapshot({...input,practiceEvents:[]},today);
  const list=[{...profile,career},{...profile,career,onboardDate:null},
    {...profile,career,churnRecord:{leaveDate:"2027-01-01"}},
    {...profile,career:{...career,hireProject:"乙"},onboardDate:"2026-02-30"}];
  const check=careerCohort(list,"","甲",90,today);
  assert.deepEqual(check.quality.map(q=>q.rows.length),[0,1,0,1,1]);
  assert.equal(check.metrics[0].rows.length,1);
  assert.equal(check.stages.at(-1)?.retention,0);
  assert.equal(careerCohort(list,"2026-08","甲",90,today).quality.length,4);
});
