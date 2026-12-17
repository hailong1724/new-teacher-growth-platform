import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_STANDARD_TEMPLATE_ITEMS } from "../src/lib/domain";
import { cohortTraceIds, cohortHasTrace, cohortStatusAuditPrefix, cohortRuleChangeBlocked, lockNewCohortTemplate, RuleConflict } from "../src/lib/preservice-rule-lock";
import { createTemplate, editTemplate, TemplateInputError } from "../src/lib/preservice-template-write";

const actor = { operatorName: "角色测试", operatorRole: "师训主管" };

async function setup(t: TestContext) {
  const temp = mkdtempSync(join(tmpdir(), "kt-template-test-"));
  const db = new PrismaClient({ datasourceUrl: "file:" + join(temp, "rules.db") });
  t.after(async () => { await db.$disconnect(); rmSync(temp, { recursive: true, force: true }); });
  await db.$executeRaw`CREATE TABLE PreServiceTemplate (id TEXT PRIMARY KEY, name TEXT UNIQUE,
    description TEXT, hasOpening BOOLEAN, passMode TEXT, pointsThreshold INTEGER, itemsJson TEXT,
    isDefault BOOLEAN, isActive BOOLEAN, createdBy TEXT, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    updatedAt DATETIME)`;
  await db.$executeRaw`CREATE TABLE ConfigAuditLog (id TEXT PRIMARY KEY, operatorName TEXT,
    operatorRole TEXT, summary TEXT, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP)`;
  await db.$executeRaw`CREATE TABLE Cohort (id TEXT PRIMARY KEY, templateId TEXT)`;
  await db.$executeRaw`CREATE TABLE TeacherProfile (id TEXT PRIMARY KEY, cohortId TEXT)`;
  await db.$executeRaw`CREATE TABLE PreServiceEnrollment (id TEXT PRIMARY KEY, cohortId TEXT)`;
  const original = await db.$transaction(tx => createTemplate(tx, {
    name: "原方案", description:"保留原解释", passMode:"points", hasOpening:false, pointsThreshold:38,
    items:DEFAULT_STANDARD_TEMPLATE_ITEMS,
  }, actor));
  const version = { id:original.id, expectedUpdatedAt:original.updatedAt.toISOString() };
  return { db, original, version };
}

test("一旦被期次引用，不能通过旧窗口改名、改说明或变更评分，复制才生成新标准", async t => {
  const {db, original, version} = await setup(t);
  await db.$executeRaw`INSERT INTO Cohort VALUES ('a', ${original.id})`;
  for (const patch of [{name:"改名"},{description:"改说明"},{pointsThreshold:0},{passMode:"none"},
    {items:DEFAULT_STANDARD_TEMPLATE_ITEMS.slice(0,1)},{hasOpening:true},{isActive:false,passMode:"none"}]) {
    await assert.rejects(db.$transaction(tx => editTemplate(tx, {...version,...patch}, actor)), /已有期次/);
  }
  const copy = await db.$transaction(tx => createTemplate(tx, {
    copyFromId:original.id, expectedUpdatedAt:version.expectedUpdatedAt, name:"下一期", pointsThreshold:40,
  }, actor));
  assert.notEqual(copy.id,original.id);
  assert.equal(copy.pointsThreshold,40);
  assert.equal(copy.hasOpening,false);
  assert.equal(copy.description,original.description);
  assert.equal(copy.itemsJson,original.itemsJson);
  assert.equal(copy.isDefault,false);
  assert.deepEqual(await db.preServiceTemplate.findUnique({where:{id:original.id}}), original);
  assert.equal(await db.cohort.count({where:{templateId:original.id}}),1);
  assert.equal(await db.cohort.count({where:{templateId:copy.id}}),0);
  assert.equal(await db.configAuditLog.count(),2);
});

test("复制与编辑均核对来源版本；不能静默省略错误评分项或覆盖同名原方案", async t => {
  const {db,original,version} = await setup(t);
  const copy = {copyFromId:original.id, expectedUpdatedAt:version.expectedUpdatedAt, name:"新标准"};
  await assert.rejects(db.$transaction(tx => createTemplate(tx, {...copy,name:original.name}, actor)), TemplateInputError);
  await assert.rejects(db.$transaction(tx => createTemplate(tx, {
    ...copy,items:[DEFAULT_STANDARD_TEMPLATE_ITEMS[0],DEFAULT_STANDARD_TEMPLATE_ITEMS[0]],
  }, actor)), TemplateInputError);
  const revised = await db.$transaction(tx => editTemplate(tx, {...version,passMode:"none"}, actor));
  assert.equal(revised.passMode,"none");
  await assert.rejects(db.$transaction(tx => editTemplate(tx, {...version,pointsThreshold:5}, actor)), RuleConflict);
  await assert.rejects(db.$transaction(tx => createTemplate(tx, copy, actor)), RuleConflict);
  await assert.rejects(db.$transaction(tx => editTemplate(tx, {id:original.id,pointsThreshold:5}, actor)), RuleConflict);
  assert.equal(await db.preServiceTemplate.count(),1);
});

test("有任何在籍或报名、已结营、已锁抽签均不能换方案或门槛，改日期不受牵连", async t => {
  const {db,original} = await setup(t);
  const current = {id:"a",status:"进行中",pointsThreshold:38,templateId:original.id,drawLocked:false};
  await db.$executeRaw`INSERT INTO Cohort VALUES ('a', ${original.id}),('b', ${original.id}),('c', ${original.id})`;
  await db.$executeRaw`INSERT INTO TeacherProfile VALUES ('p', 'b')`;
  await db.$executeRaw`INSERT INTO PreServiceEnrollment VALUES ('e', 'c')`;
  const other = await db.$transaction(tx => createTemplate(tx, {
    name:"其他",items:DEFAULT_STANDARD_TEMPLATE_ITEMS,pointsThreshold:16,
  }, actor));
  await db.$transaction(async tx => {
    for (const protectedRow of [{...current,id:"b"},{...current,id:"c"},{...current,status:"已结营"},{...current,drawLocked:true}]) {
      assert.ok(await cohortRuleChangeBlocked(tx,protectedRow,{pointsThreshold:0}));
      assert.ok(await cohortRuleChangeBlocked(tx,protectedRow,{templateId:other.id}));
      assert.ok(!await cohortRuleChangeBlocked(tx,protectedRow,{}));
      assert.ok(!await cohortRuleChangeBlocked(tx,protectedRow,{pointsThreshold:38,templateId:original.id}));
    }
    assert.ok(!await cohortRuleChangeBlocked(tx,current,{templateId:other.id,pointsThreshold:16}));
    assert.ok(await cohortRuleChangeBlocked(tx,current,{templateId:"missing"}));
    assert.ok(await cohortRuleChangeBlocked(tx,current,{templateId:null}));
    assert.ok(await cohortRuleChangeBlocked(tx,current,{pointsThreshold:-1}));
  });
});

test("停用方案不能再绑定新期，旧引用保留；操作记录失败则复制整体撤回", async t => {
  const {db,original,version} = await setup(t);
  await db.$executeRaw`INSERT INTO Cohort VALUES ('a', ${original.id})`;
  const inactive = await db.$transaction(tx => editTemplate(tx, {...version,isActive:false}, actor));
  assert.equal(inactive.itemsJson,original.itemsJson);
  assert.equal(await db.$transaction(tx => lockNewCohortTemplate(tx,original.id)),null);
  assert.equal(await db.cohort.count({where:{templateId:original.id}}),1);
  await db.$executeRaw`CREATE TRIGGER stop_audit BEFORE INSERT ON ConfigAuditLog BEGIN SELECT RAISE(ABORT, 'stop'); END`;
  await assert.rejects(db.$transaction(tx => createTemplate(tx,{
    name:"不可保存",copyFromId:original.id,expectedUpdatedAt:inactive.updatedAt.toISOString(),
  },actor)));
  assert.equal(await db.preServiceTemplate.count(),1);
  assert.deepEqual(await db.preServiceTemplate.findUnique({where:{id:original.id}}),inactive);
});

test("结营再重开的空期、撤回后仍有历史的班期也不能换规则；同名和无归属的旧记录不推断", async t => {
  const {db, original} = await setup(t);
  const current = {id:"a",status:"进行中",pointsThreshold:38,templateId:original.id,drawLocked:false};
  await db.$executeRaw`INSERT INTO Cohort VALUES ('a', ${original.id})`;
  await db.configAuditLog.create({data:{...actor,summary:cohortStatusAuditPrefix("a1")+"「第一期」已结营 → 进行中"}});
  assert.ok(!await cohortHasTrace(db,"a"));
  await db.configAuditLog.create({data:{...actor,summary:cohortStatusAuditPrefix("a")+"「第一期」已结营 → 进行中"}});
  assert.ok(await db.$transaction(tx => cohortRuleChangeBlocked(tx,current,{pointsThreshold:11})));
  assert.ok(!await cohortHasTrace(db,"a",false));
  await db.$executeRaw`CREATE TABLE FinalExamRecord (id TEXT, cohortId TEXT)`;
  await db.$executeRaw`INSERT INTO FinalExamRecord VALUES ('legacy',NULL), ('bound','b')`;
  await db.$executeRaw`CREATE TABLE PreServiceTrainerChange (cohortId TEXT)`;
  await db.$executeRaw`INSERT INTO PreServiceTrainerChange VALUES ('c'),('c')`;
  await db.$executeRaw`CREATE TABLE TrainerGateChange (cohortId TEXT)`;
  await db.$executeRaw`INSERT INTO TrainerGateChange VALUES ('d')`;
  await db.$executeRaw`CREATE TABLE TrainerGatePolicy (cohortId TEXT)`;
  await db.$executeRaw`INSERT INTO TrainerGatePolicy VALUES ('e')`;
  assert.deepEqual((await cohortTraceIds(db,false)).sort(),["b","c","d","e"]);
  assert.deepEqual((await cohortTraceIds(db)).sort(),["a","a1","b","c","d","e"]);
  assert.ok(await db.$transaction(tx => cohortRuleChangeBlocked(tx,{...current,id:"c"},{pointsThreshold:4})));
});

