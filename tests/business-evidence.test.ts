import test from "node:test";
import assert from "node:assert/strict";
import { buildCandidateEvalBrief } from "../src/lib/candidate-eval-brief";
import { buildTeacherGrowthBoard } from "../src/lib/teacher-growth-board";
import { growthEvidence } from "../src/lib/growth";
import { probationBlock } from "../src/lib/probation-schedule";
import { computeProjectRadarComparison, DEFAULT_HIRING_STANDARDS } from "../src/lib/hiring-standards";

const today = "2026-12-20";
const person = { id:"demo", name:"示例", project:"双语故事", stage:"项目试用期", onboardDate:"2026-05-01" };

test("转正只受理已实际到岗且在试用期的人员", () => {
  for (const stage of ["待入职", "岗前培训中", "独立阶段"]) assert.ok(probationBlock({...person,stage},today));
  for (const onboardDate of [null,"2026-02-30","2026-12-21"]) assert.ok(probationBlock({...person,onboardDate},today));
  assert.equal(probationBlock(person,today),"");
});

test("分配导师、提交转正不等于签收或真实授课", () => {
  const input = {...person, mentorName:"示例", probationReview:{status:"待主管审批"}};
  for (const audience of ["teacher","staff"] as const) {
    const steps = (received:boolean,taught:boolean) => buildTeacherGrowthBoard({
      ...input, growthEvidence:{received,taught}
    },audience).regularizationChecklist.slice(2,4).map(s=>s.done);
    assert.deepEqual(steps(false,false),[false,false]);
    assert.deepEqual(steps(true,false),[true,false]);
    assert.deepEqual(steps(false,true),[false,true]);
  }
});

test("本轮评委分歧不依赖排序，未通过和只有上轮记录都不建议直接推进", () => {
  const pass = {round:2,grade:"B+",result:"通过"};
  const fail = {round:2,grade:"C",result:"不通过"};
  const brief = (finalExams:typeof pass[])=>buildCandidateEvalBrief({...person,stage:"职前培训中",
    onboardDate:null,trainingRound:2,certStatus:"已持证",finalExams},{showSensitiveGpi:false});
  const mixed = brief([pass,fail]);
  assert.deepEqual(mixed.keyAnchors,brief([fail,pass]).keyAnchors);
  assert.match(JSON.stringify(mixed.keyAnchors),/分歧/);
  assert.notEqual(mixed.verdictStatus,"建议推进");
  assert.notEqual(brief([fail]).verdictStatus,"建议推进");
  assert.equal(brief([{...pass,round:1}]).verdictStatus,"待补资料");
  assert.equal(brief([pass,{...fail,round:1}]).verdictStatus,"建议推进");
});

test("稳定性只统计完整观察期的真实入职，待入职和日期不明的人不算留任", () => {
  const row = {...person,isUngraduated:false,finalExams:[{teachingContent:"合格",teachingForm:"合格",teachingState:"合格",result:"通过",strengths:"",improvements:""}]};
  const rows = Array.from({length:5},()=>row);
  const radar = (teachers:Parameters<typeof computeProjectRadarComparison>[0]["teachers"]) =>
    computeProjectRadarComparison({project:person.project,standard:DEFAULT_HIRING_STANDARDS.projects.find(s=>s.project===person.project)!,teachers,today})
      .dimensions.find(d=>d.key==="stability")!;
  for (const change of [{stage:"待入职",onboardDate:null},{onboardDate:today},{stage:"短期离职"},{onboardDate:null}]) {
    const dim = radar(rows.map(t=>({...t,...change})));
    assert.equal(dim.actualScore,null);
    assert.equal(dim.evidenceCount,0);
  }
  const dim = radar([...rows.slice(0,4),{...row,stage:"短期离职",churnRecord:{leaveDate:"2026-05-03"}}]);
  assert.equal(dim.actualScore,4.2);
});

test("建议试教、已撤销的课堂、其他岗位的课堂不点亮真实授课", () => {
  const event={project:person.project,classRole:"主班",course:"体验课",kind:"首次真实授课",revision:1,
    id:"1",relatedId:"",category:"",occurredOn:"2026-12-01",owner:"",dueDate:""};
  const taught=(...practiceEvents:typeof event[])=>growthEvidence({...person,classRole:"主班",mentorId:null,
    assignmentLogs:[],handoffReceipts:[],practiceEvents},today).taught;
  assert.ok(taught(event));
  assert.ok(!taught(event,{...event,id:"2",revision:2,kind:"撤销",relatedId:"1"}));
  assert.ok(!taught({...event,kind:"建议独立试教"}));
  assert.ok(!taught({...event,classRole:"助教"}));
  assert.ok(!taught({...event,occurredOn:"2026-04-01"}));
});
