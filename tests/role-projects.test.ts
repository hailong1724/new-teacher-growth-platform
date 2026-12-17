import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaClient } from "@prisma/client";
import { afterAccountChange, roleProjectStorageReady, withRoleProjects } from "../src/lib/role-project-store";
import { buildTeacherWhereForUser, canAccessTeacher, canMentorTeacher, canTrainTeacherProject,
  getScopedProjects, type SessionUser } from "../src/lib/auth";
import { growthAccess } from "../src/lib/growth";
import { reviewFor } from "../src/lib/judge-review";
import { eligibleTrainer } from "../src/lib/preservice-trainer";
import { confirmedScope, isRoleProjects, permitsAccountProject, permitsProject, projectSession,
  retainedScope } from "../src/lib/role-projects";
import { normalizeRoles } from "../src/lib/domain";
import { parseRolePermissions } from "../src/lib/rbac";

const row = {
  id:"staff", name:"老师", isActive:true, teacherProfileId:null, role:"trainer",
  rolesJson:'["trainer","mentor"]', project:"甲", projectsJson:'["甲","乙"]',
  roleProjectsJson:'{"revision":1,"trainer":["甲"],"mentor":["乙"]}' as string | null,
};
const matrix = parseRolePermissions(null);
function session(account=row, config=matrix): SessionUser {
  const roles = normalizeRoles(account.rolesJson,account.role);
  return { id:account.id, name:account.name, isActive:true, teacherProfileId:null, mentorProfileId:"m",
    roles, role:roles[0], projects:["甲","乙"], project:"甲", ...projectSession(account,config),
    username:"staff", employeeCode:"", department:"", email:"", authSource:"password" };
}
const a = {id:"a",project:"甲",mentorId:"m",mentorName:"老师",stage:"项目试用期"};
const b = {...a,id:"b",project:"乙"};

test("已核对的培训师甲、导师乙：按操作所属岗位校验，不能跨项目借权", () => {
  const viewer = session();
  for (const permission of ["judge_final_exam","decide_final_exam","score_preservice"] as const) {
    assert.ok(permitsProject(viewer,permission,a.project));
    assert.ok(!permitsProject(viewer,permission,b.project));
    assert.ok(!permitsAccountProject(row,matrix,permission,b.project,"trainer"));
  }
  assert.ok(canTrainTeacherProject(viewer,a));
  assert.ok(!canTrainTeacherProject(viewer,b));
  assert.ok(!canMentorTeacher(viewer,a));
  assert.ok(!canMentorTeacher(viewer,a,"submit_probation"));
  assert.ok(canMentorTeacher(viewer,b));
  assert.ok(canMentorTeacher(viewer,b,"submit_probation"));
  assert.ok(!growthAccess(viewer,a).write);
  assert.ok(growthAccess(viewer,b).write);
  assert.ok(eligibleTrainer(row,{project:"甲",teacherId:"a"},matrix));
  assert.ok(!eligibleTrainer(row,{project:"乙",teacherId:"b"},matrix));
});

test("档案列表与明细同一范围：甲项目可看，乙只看本人在带，不按同名认领", () => {
  const user = session();
  assert.deepEqual(getScopedProjects(user),["甲"]);
  assert.deepEqual(buildTeacherWhereForUser(user),{ OR:[
    {project:{in:["甲"]}}, {mentorId:"m",project:{in:["乙"]}},
  ]});
  assert.ok(canAccessTeacher(user,{...a,mentorId:null}));
  assert.ok(canAccessTeacher(user,b));
  assert.ok(!canAccessTeacher(user,{...b,mentorId:"another"}));
  assert.ok(!canMentorTeacher(user,{...b,mentorId:null}));
  assert.ok(!canAccessTeacher(user,{...b,project:"丙"}));
});

test("未核对账号不改变原流程；已核对但空项目、坏数据不会退回旧的共享范围", () => {
  const unconfirmed = session({...row,roleProjectsJson:null});
  assert.equal(unconfirmed.roleProjects,undefined);
  assert.ok(canTrainTeacherProject(unconfirmed,b));
  assert.ok(canMentorTeacher(unconfirmed,a));
  for (const data of ["","{}","null",'{"trainer":["甲"],"mentor":[]}', '{"revision":1,"trainer":[],"mentor":[]}']) {
    const viewer = session({...row,roleProjectsJson:data});
    assert.deepEqual(viewer.permissions,[]);
    assert.ok(!canAccessTeacher(viewer,a));
    assert.ok(!canAccessTeacher(viewer,b));
  }
  assert.ok(!isRoleProjects({trainer:["甲","甲"],mentor:[]}));
  assert.ok(!isRoleProjects({trainer:["待分配"],mentor:[]}));
});

test("撤岗、退出项目或停用后重新加回，不自动恢复旧分工；仅撤导师档案不动培训职责", () => {
  for (const change of [{rolesJson:'["mentor"]'}, {project:"乙",projectsJson:'["乙"]'}, {isActive:false}]) {
    const roleProjectsJson = retainedScope({...row,...change},false);
    const scope = confirmedScope({...row,roleProjectsJson});
    assert.deepEqual(scope?.trainer,[]);
    assert.deepEqual(scope?.mentor,"isActive" in change ? [] : ["乙"]);
  }
  assert.deepEqual(confirmedScope({...row,roleProjectsJson:retainedScope(row,true)}),
    {revision:2,trainer:["甲"],mentor:[]});
  assert.equal(retainedScope({...row,roleProjectsJson:null},false),null);
});

test("其他岗位的独立权限保留，只有全局查看权不能提供培训师的操作权限", () => {
  const hr = session({...row,rolesJson:'["trainer","mentor","hr_lead"]'});
  assert.ok(canAccessTeacher(hr,{...b,mentorId:null}));
  assert.ok(!canTrainTeacherProject(hr,b));
  assert.ok(!canMentorTeacher(hr,a));
  assert.ok(!permitsProject(hr,"score_preservice","乙"));
  const director = session({...row,rolesJson:'["trainer","mentor","director"]'});
  assert.ok(canTrainTeacherProject(director,b));
  assert.ok(canMentorTeacher(director,a,"submit_probation"));
  assert.ok(!permitsProject(director,"decide_final_exam","乙","trainer"));
  assert.ok(!eligibleTrainer({...row,rolesJson:'["trainer","training_lead"]'},
    {project:"甲",teacherId:"a"},{...matrix,trainer:[]}));
});

test("乙项目的导师单独获准评分，不能借甲项目的初判权限跳过盲评", () => {
  const user = session(row,{...matrix,mentor:[...matrix.mentor,"judge_final_exam"]});
  const exam = {id:"b",project:"乙",cohortId:"c",trainingRound:1,enrollments:[],finalExams:[],finalDecisionStatus:"待定"};
  assert.ok(permitsProject(user,"judge_final_exam","乙"));
  assert.ok(!permitsProject(user,"decide_final_exam","乙"));
  assert.ok(reviewFor(user,exam).blindReviewLocked);
});

test("旧库未开通时登录可用，半迁移不能回退；单人和批量均按账号 ID 读取，撤岗只清对应项目", async t => {
  const temp = mkdtempSync(join(tmpdir(),"kt-role-scope-"));
  const db = new PrismaClient({datasourceUrl:"file:" + join(temp,"check.db")});
  t.after(async () => {await db.$disconnect(); rmSync(temp,{recursive:true,force:true});});
  const staff = {...row,roleProjectsJson:null,mentorProfileId:"m"};
  assert.equal(await roleProjectStorageReady(db),false);
  assert.equal((await withRoleProjects(db,staff)).roleProjectsJson,null);
  await db.$executeRaw`CREATE TABLE TrainerGatePolicy (id TEXT PRIMARY KEY)`;
  await assert.rejects(withRoleProjects(db,staff),/升级未完成/);
  await db.$executeRaw`CREATE TABLE RoleProjectPolicy (userId TEXT PRIMARY KEY, roleProjectsJson TEXT NOT NULL)`;
  assert.equal(await roleProjectStorageReady(db),true);
  await db.roleProjectPolicy.create({data:{userId:row.id,roleProjectsJson:row.roleProjectsJson!}});
  const [mine,other] = await withRoleProjects(db,[staff,{...staff,id:"another"}]);
  assert.equal(mine.roleProjectsJson,row.roleProjectsJson);
  assert.equal(other.roleProjectsJson,null);
  const removed = await db.$transaction(tx =>
    afterAccountChange(tx,{...staff,rolesJson:'["mentor"]'},"m"));
  assert.deepEqual(confirmedScope(removed),{revision:2,trainer:[],mentor:["乙"]});
  assert.equal((await withRoleProjects(db,staff)).roleProjectsJson,removed.roleProjectsJson);
});
