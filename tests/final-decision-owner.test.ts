import assert from "node:assert/strict";
import test from "node:test";
import {
  checkDecisionProof, decisionEnrollment, decisionVersion, eligibleDecisionOwner,
  matchesGateRequest, parseGateRequest, type GateGroup, type GateStaff,
} from "../src/lib/final-decision-owner";
import { parseRolePermissions } from "../src/lib/rbac";

const matrix = parseRolePermissions();
const staff: GateStaff = {id:"a",name:"同名",role:"trainer",rolesJson:'["trainer"]',
  project:"甲",projectsJson:'["甲"]',teacherProfileId:null,isActive:true};
const scope = {cohortId:"c",project:"甲",round:1};
const item = {teacherId:"t",enrollmentId:"e",observedAt:"2026-12-16T01:00:00.000Z",revision:0,ownerId:"a"};
const row = {...item,teacherName:"学员",ownerId:null,ownerName:null,options:[{id:"a",name:"同名"}],
  canDecide:true,decisionVersion:decisionVersion(scope,0,"e",0)};
const group: GateGroup = {...scope,policyRevision:0,enabled:false,canEnable:true,rows:[row]};
const enable = {...scope,action:"enable" as const,confirmed:true,reason:"本轮分工",policyRevision:0,items:[item]};

test("终试初判：须在岗、同项目、有培训师本岗位初判权限，不能借主带或评委身份", () => {
  assert.ok(eligibleDecisionOwner(staff,matrix,"甲","t"));
  for (const patch of [{isActive:false},{teacherProfileId:"t"},{name:" "},{projectsJson:'["乙"]'},
    {rolesJson:'["director"]'},{rolesJson:'["project_supervisor"]'},{roleProjectsJson:'{}'}])
    assert.ok(!eligibleDecisionOwner({...staff,...patch},matrix,"甲","t"));
  assert.ok(!eligibleDecisionOwner(staff,{...matrix,trainer:["judge_final_exam","score_preservice"]},"甲","t"));
  assert.ok(!eligibleDecisionOwner({...staff,rolesJson:'["trainer","director"]'},{...matrix,trainer:[]},"甲","t"));
});

test("终试初判：跨项目兼岗未确认前不可列为试点初判人；确认后按培训师本人项目判断", () => {
  const both = {...staff,projectsJson:'["甲","乙"]',rolesJson:'["trainer","mentor"]'};
  assert.ok(!eligibleDecisionOwner(both,matrix,"乙","t"));
  const checked = {...both,roleProjectsJson:JSON.stringify({trainer:["甲"],mentor:["乙"],revision:1})};
  assert.ok(eligibleDecisionOwner(checked,matrix,"甲","t"));
  assert.ok(!eligibleDecisionOwner(checked,matrix,"乙","t"));
});

test("终试初判：调期、二培、旧报名与已完成报名不沿用；同一报名转岗退回可重新办理", () => {
  const e = {id:"e",teacherId:"t",cohortId:"c",round:1,status:"已入营",uniqueKey:"t_c_1"};
  const t = {id:"t",cohortId:"c",trainingRound:1,admissionGate:"trainer",enrollments:[e],admissionApprovals:[]};
  assert.equal(decisionEnrollment(t),"e");
  for (const patch of [{cohortId:"d"},{trainingRound:2},{admissionGate:"director"},{enrollments:[]},
    {enrollments:[e,e]},{enrollments:[{...e,status:"退营"}]},{enrollments:[{...e,uniqueKey:"old"}]}])
    assert.equal(decisionEnrollment({...t,...patch}),null);
  const returned = {...t,enrollments:[{...e,status:"完成"}]};
  assert.equal(decisionEnrollment(returned),null);
  const a = {enrollmentId:"e",round:1,suggestedTransferProject:"乙"};
  assert.equal(decisionEnrollment({...returned,admissionApprovals:[a]}),"e");
  for (const patch of [{enrollmentId:"other"},{round:2},{suggestedTransferProject:""}])
    assert.equal(decisionEnrollment({...returned,admissionApprovals:[{...a,...patch}]}),null);
});

test("终试初判：仅接受显式确认、有原因、版本完整、没有重复报名或学员的请求", () => {
  assert.ok(parseGateRequest(enable));
  for (const patch of [{confirmed:false},{confirmed:"true"},{reason:" "},{reason:"a".repeat(301)},
      {items:[]},{items:[item,item]},{items:[item,{...item,enrollmentId:"other"}]},
      {policyRevision:0.5},{items:[{...item,revision:null}]},{action:"disable"}])
    assert.equal(parseGateRequest({...enable,...patch}),null);
});

test("终试初判：启用前覆盖全部人，换期、跨项目、旧版本、不在可选名单均不生效", () => {
  assert.ok(matchesGateRequest(group,enable));
  for (const patch of [{policyRevision:1},{project:"乙"},{round:2},{cohortId:"d"},{canEnable:false},
    {rows:[row,{...row,teacherId:"t2",enrollmentId:"e2"}]},{enabled:true},
    {rows:[{...row,revision:1}]},{rows:[{...row,observedAt:"later"}]},{rows:[{...row,options:[]}]}])
    assert.ok(!matchesGateRequest({...group,...patch},enable));
});

test("终试初判：仅已启用的同一范围可改派及恢复原方式；重新启用与改派不会接受旧凭据", () => {
  const active = {...group,enabled:true,policyRevision:1};
  const assign = {...enable,action:"assign" as const,policyRevision:1};
  const disable = {...assign,action:"disable" as const,items:[]};
  assert.ok(matchesGateRequest(active,assign));
  assert.ok(matchesGateRequest(active,disable));
  assert.ok(!matchesGateRequest({...active,enabled:false},assign));
  assert.ok(!matchesGateRequest({...active,enabled:false},disable));
  assert.ok(!matchesGateRequest({...active,policyRevision:3},disable));
  assert.ok(!matchesGateRequest({...active,rows:[{...row,ownerId:"a"}]},assign));
});

test("终试初判：未启用的旧入口兼容；启用过的范围须带姓名之外的完整当前版本", () => {
  assert.equal(checkDecisionProof(group,row,{}),"ok");
  const active = {...group,enabled:true,policyRevision:1};
  const owned = {...row,revision:2,decisionVersion:decisionVersion(scope,1,"e",2)};
  const proof = {observedAt:row.observedAt,trainingRound:1,cohortId:"c",decisionVersion:owned.decisionVersion};
  assert.equal(checkDecisionProof(active,owned,proof),"ok");
  assert.equal(checkDecisionProof(active,{...owned,canDecide:false},proof),"forbidden");
  for (const patch of [{trainingRound:2},{cohortId:"d"},{observedAt:undefined},{decisionVersion:undefined},
      {decisionVersion:row.decisionVersion},{decisionVersion:decisionVersion(scope,1,"other",2)},
      {decisionVersion:decisionVersion(scope,1,"e",1)},{decisionVersion:decisionVersion(scope,3,"e",2)}])
    assert.equal(checkDecisionProof(active,owned,{...proof,...patch}),"stale");
});
