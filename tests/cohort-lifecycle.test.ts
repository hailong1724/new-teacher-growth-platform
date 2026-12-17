import test from "node:test";
import assert from "node:assert/strict";
import type { Cohort, Prisma } from "@prisma/client";
import type { SessionUser } from "../src/lib/auth";
import {
  canChangeStatus, claimOpenCohort, parseStatusChange, readCohortImpact, validCohortDates,
} from "../src/lib/cohort-lifecycle";

const user = {
  id:"manager", roles:["training_lead"], projects:[],
  permissions:["manage_cohorts","approve_preservice_exception"],
} as unknown as SessionUser;
const cohort = {
  id:"cohort", name:"期次", status:"进行中", projectsJson:'["甲"]', startDate:"2028-02-29", endDate:"2028-03-01",
} as Cohort;

test("日期变更必须真实有序，旧的异常日期不波及只改联系人", () => {
  assert.ok(validCohortDates("2028-02-29","2028-02-29"));
  assert.equal(validCohortDates("2027-02-29","2027-03-01"),false);
  assert.equal(validCohortDates("2027-03-01","2027-02-28"),false);
  assert.ok(validCohortDates("旧日期","",{startDate:"旧日期",endDate:""}));
  assert.equal(validCohortDates("旧日期","2027-03-01",{startDate:"旧日期",endDate:""}),false);
});

test("结营与重开使用同一对权限，必须先核对、确认、说明原因，不能夹带配置", () => {
  assert.ok(canChangeStatus(user));
  for (const permission of user.permissions) {
    assert.equal(canChangeStatus({...user, permissions:[permission]}),false);
  }
  for (const status of ["进行中","已结营"]) {
    const next = {id:cohort.id, status, expectedStatus:status === "进行中" ? "已结营" : "进行中",
      version:"a".repeat(64), confirmed:true, reason:" 已核对交接 "};
    assert.equal(parseStatusChange(next)?.reason,"已核对交接");
    for (const patch of [{status:"其他"},{expectedStatus:status},{version:""},{confirmed:false},
      {reason:"  "},{reason:"a".repeat(201)},{startDate:"2028-02-27"},{pointsThreshold:0}]) {
      assert.equal(parseStatusChange({...next,...patch}),null);
    }
  }
});

test("同一事务有条件锁定进行中期次，已结营目标拒绝新入营", async () => {
  for (const status of ["进行中","已结营"]) {
    const db = {cohort:{updateMany:async (args:unknown) => {
      assert.deepEqual(args,{where:{id:cohort.id,status:"进行中"},data:{status:"进行中"}});
      return {count:status === "进行中" ? 1 : 0};
    }}} as unknown as Prisma.TransactionClient;
    assert.equal(await claimOpenCohort(db,cohort.id),status === "进行中");
  }
});

test("整期未办不受近期 60 条限制，同数换人、重开、操作人变化一律重新核对", async () => {
  const teacher = {id:"id",project:"甲"};
  let revision = 0;
  let id = "first";
  const tx = {
    teacherProfile:{findMany:async () => [
      {...teacher,stage:"职前培训中",admissionGate:"trainer",finalDecisionStatus:"待定"},
      {...teacher,id:"next",stage:"待总监审批",admissionGate:"director"},
    ]},
    preServiceSubmission:{findMany:async ({where,take}:{where:unknown;take?:number}) => {
      assert.equal(take,undefined);
      assert.deepEqual(where,{enrollment:{cohortId:cohort.id},reviewedAt:null,reviewerComment:""});
      return Array.from({length:61},(_,index) => ({id:String(index),teacher}));
    }},
    leaveRequest:{findMany:async ({where}:{where:unknown}) => {
      assert.deepEqual(where,{enrollment:{cohortId:cohort.id},status:"待审批"});
      return [{id,teacher}];
    }},
    configAuditLog:{count:async () => revision},
  } as unknown as Prisma.TransactionClient;
  const before = await readCohortImpact(tx,cohort,user);
  assert.ok(before);
  assert.deepEqual([before.inTraining,before.undecided,before.pendingReflections,before.pendingLeaves],[1,1,61,1]);
  id = "second";
  assert.notEqual((await readCohortImpact(tx,cohort,user))?.version,before.version);
  id = "first";
  assert.notEqual((await readCohortImpact(tx,cohort,{...user,id:"other"}))?.version,before.version);
  revision = 2;
  assert.notEqual((await readCohortImpact(tx,cohort,user))?.version,before.version);
  const outsider:SessionUser = {...user,roles:["trainer"],projects:["乙"]};
  assert.equal(await readCohortImpact(tx,cohort,outsider),null);
  assert.equal(await readCohortImpact(tx,{...cohort,projectsJson:'["乙"]'},outsider),null);
});

