import assert from "node:assert/strict";
import test from "node:test";
import type { PreServiceTrainerChange } from "@prisma/client";
import { parseRolePermissions } from "../src/lib/rbac";
import {
  activeAssignmentScope, canAssignTrainer, canReadTrainerRoster, canReviewAsTrainer,
  currentTrainer, editDecision, eligibleTrainer, parseTrainerRequest, safeStaffLabel,
  type Assignment, type StaffAccount,
} from "../src/lib/preservice-trainer";

const scope:Assignment = {enrollmentId:"e",teacherId:"t",cohortId:"c",round:1,project:"甲",classRole:"主班"};
const actor = {id:"lead",name:"主管"};
const staff:StaffAccount = {
  id:"a",name:"同名",role:"mentor",rolesJson:'["mentor","trainer"]',
  project:"乙",projectsJson:'["乙","甲"]',teacherProfileId:null,isActive:true,
};
const assigned:PreServiceTrainerChange = {
  ...scope,revision:1,actorUserId:actor.id,actorName:actor.name,
  previousTrainerName:null,previousTrainerUserId:null,trainerUserId:staff.id,trainerName:staff.name,
  createdAt:new Date(10),reason:"",
};
const item = {...scope,expectedRevision:0};
const matrix = parseRolePermissions(null);

test("职前分工：任命仅师训主管且须有期次管理权限；仅授课和仅管期次不能任命", () => {
  assert.ok(canAssignTrainer({roles:["training_lead"],permissions:["manage_cohorts"]}));
  assert.ok(!canAssignTrainer({roles:["training_lead"],permissions:["score_preservice"]}));
  for (const role of ["training_specialist","trainer","sys_admin","director","project_supervisor"] as const) {
    assert.ok(!canAssignTrainer({roles:[role],permissions:["manage_cohorts","approve_preservice_exception"]}));
  }
  assert.ok(canReadTrainerRoster({roles:["training_specialist"],permissions:["manage_cohorts"]}));
  assert.ok(!canReadTrainerRoster({roles:["new_teacher"],permissions:[]}));
  assert.ok(!canReadTrainerRoster({roles:["trainer"],permissions:["judge_final_exam"]}));
  assert.ok(!canReviewAsTrainer({roles:["training_lead"],permissions:["score_preservice"]}));
});

test("职前分工：兼岗培训师可在明示项目内任职；旧姓名、其他职务、停用、项目不符和本人均不行", () => {
  assert.ok(eligibleTrainer(staff,scope,matrix));
  for (const changes of [{rolesJson:'["mentor"]'},{rolesJson:'["training_specialist"]'},
      {isActive:false},{teacherProfileId:"t"},{projectsJson:'["乙"]'},
      {rolesJson:'["trainer","hr_lead"]',projectsJson:'["乙"]'}]) {
    assert.ok(!eligibleTrainer({...staff,...changes},scope,matrix));
  }
  assert.ok(!eligibleTrainer(staff,scope,{...matrix,trainer:[]}));
  assert.ok(!eligibleTrainer(staff,{...scope,project:"待分配"},matrix));
});

test("职前分工：本期本轮已入营才可指派，不能由旧报名、抽签、同名或迁移文本猜测", () => {
  const teacher = {id:"t",cohortId:"c",trainingRound:1,project:"甲",classRole:"主班",
    stage:"职前培训中",admissionGate:"trainer",pendingTransferProject:"",trainerName:staff.name,drawGroup:"抽签组"};
  const enrollment = {id:"e",teacherId:"t",cohortId:"c",round:1,status:"已入营",uniqueKey:"t_c_1",
    cohort:{status:"进行中"},teacher};
  assert.deepEqual(activeAssignmentScope(enrollment),scope);
  for (const patch of [{round:2},{cohortId:"d"},{teacherId:"wrong"},{uniqueKey:"wrong"},{cohort:{status:"已结营"}},
      {status:"退营"},{status:"完成"},{status:"请假调期"},{teacher:{...teacher,pendingTransferProject:"乙"}},
      {teacher:{...teacher,stage:"二培待分班"}},{teacher:{...teacher,trainingRound:2}}]) {
    assert.equal(activeAssignmentScope({...enrollment,...patch}),null);
  }
  assert.equal(currentTrainer(scope,undefined,staff,matrix),null);
  assert.equal(currentTrainer(scope,assigned,{...staff,id:"b"},matrix),null);
  assert.deepEqual(currentTrainer(scope,assigned,{...staff,name:"新名字"},matrix),{id:"a",name:"新名字"});
  assert.equal(assigned.trainerName,"同名");
});

test("职前分工：换报名、换人、调期、跨项目、换班型、二培与解除后不能露出旧主训", () => {
  for (const patch of [{teacherId:"other"},{enrollmentId:"new"},{cohortId:"d"},{round:2},
      {project:"乙"},{classRole:"配班"}]) {
    assert.equal(currentTrainer({...scope,...patch},assigned,staff,matrix),null);
  }
  const release = {...assigned,trainerUserId:null,trainerName:null,revision:2};
  assert.equal(currentTrainer(scope,release,staff,matrix),null);
  assert.equal(editDecision(scope,release,item,actor.id,staff.id,"",null),"stale");
  assert.equal(editDecision(scope,release,{...item,expectedRevision:2},actor.id,staff.id,"",null),"change");
});

test("职前分工：批量仅接受同期同项目同班型、唯一报名并显式带版本；不接受少字段/重复/异组项", () => {
  const request = {items:[item,{...item,enrollmentId:"other"}],trainerUserId:staff.id};
  assert.ok(parseTrainerRequest(request));
  assert.ok(parseTrainerRequest({...request,trainerUserId:null,reason:"调整"}));
  for (const patch of [{items:[]},{items:[item,item]},{trainerUserId:undefined},{trainerUserId:" "},{reason:{}},
    {items:[{...item,expectedRevision:undefined}]},{items:[{...item,expectedRevision:-1}]},
    {items:[{...item,round:0}]},{items:[{...item,round:"1"}]},
    {items:Array.from({length:201},(_,n)=>({...item,enrollmentId:String(n)}))}]) {
    assert.equal(parseTrainerRequest({...request,...patch}),null);
  }
  for (const changes of [{classRole:"配班"},{project:"乙"},{cohortId:"d"}]) {
    assert.equal(parseTrainerRequest({...request,items:[item,{...item,enrollmentId:"other",...changes}]}),null);
  }
});

test("职前分工：重复提交不写两次，过期或回绕版本不能覆盖，替换和撤回必须说明原因", () => {
  assert.equal(editDecision(scope,undefined,item,actor.id,"a","",null),"change");
  assert.equal(editDecision(scope,assigned,item,actor.id,"a","","a"),"unchanged");
  assert.equal(editDecision(scope,assigned,item,"another","a","","a"),"stale");
  assert.equal(editDecision(scope,assigned,item,actor.id,"b","换班","a"),"stale");
  assert.equal(editDecision(scope,{...assigned,revision:3},item,actor.id,"a","","a"),"stale");
  const next = {...item,expectedRevision:1};
  for (const target of ["b",null]) {
    assert.equal(editDecision(scope,assigned,next,actor.id,target,"","a"),"reason");
    assert.equal(editDecision(scope,assigned,next,actor.id,target,"改派","a"),"change");
  }
  assert.equal(editDecision(scope,assigned,{...next,project:"乙"},actor.id,"b","原因","a"),"stale");
  assert.equal(editDecision(scope,assigned,next,actor.id,null,"撤销失效安排",null),"change");
});

test("职前分工：联系人只显示姓名，历史自由文本里的号码、邮箱和链接不作姓名展示", () => {
  assert.equal(safeStaffLabel(" 王老师 "),"王老师");
  assert.equal(safeStaffLabel("A. Li"),"A. Li");
  for (const label of ["电话 12345678901","a@example.invalid","https://example.invalid","  ","甲老师\n乙老师"]) {
    assert.equal(safeStaffLabel(label),null);
  }
});

