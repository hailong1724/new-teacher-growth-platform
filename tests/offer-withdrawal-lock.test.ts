import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";

test("放弃入职须在锁齐全部预排后核对参与记录，名单变化时不释放", async t => {
  const dir = mkdtempSync(join(tmpdir(), "kt-prehire-"));
  const datasourceUrl = "file:" + join(dir, "check.db");
  const db = new PrismaClient({ datasourceUrl });
  t.after(async () => {
    await db.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  });
  execFileSync("node_modules/.bin/prisma", ["db","push","--skip-generate"], {
    env:{ NODE_ENV:"test", PATH:process.env.PATH, HOME:dir, DATABASE_URL:datasourceUrl, CHECKPOINT_DISABLE:"1" },
  });
  // 使用项目在测试进程内的单例入口，并在调用业务方法前确认绑定的是临时库。
  const slot = globalThis as { prisma?: PrismaClient };
  const previous = slot.prisma;
  slot.prisma = db;
  t.after(() => { slot.prisma = previous; });
  assert.equal((await import("../src/lib/prisma")).prisma, db);
  const { recordOfferWithdrawal } = await import("../src/lib/offer-withdrawal-service");
  const teacher = await db.teacherProfile.create({ data: {
    candidateCode:"A",name:"甲",gender:"-",age:22,hometown:"-",university:"-",schoolTag:"普通本科",
    education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,certStatus:"已持证",channel:"内推",
    project:"双语故事",stage:"待入职",admissionGate:"approved",mentorName:"预配导师",
  } });
  await db.admissionApproval.create({ data: { teacherId:teacher.id,gate:"principal",decision:"通过",
    round:teacher.trainingRound,actorName:"校长",actorId:"test",actorRole:"principal",comment:"测试" } });
  for (const id of ["b","a","c"]) {
    await db.onboardingCamp.create({ data: { id,name:id,startDate:"2025-01-01",endDate:"2025-01-10" } });
    if (id !== "c") await db.onboardingEnrollment.create({ data: { id,teacherId:teacher.id,campId:id,uniqueKey:id } });
  }
  const withdraw = () => recordOfferWithdrawal(teacher, {
    id:"hr",username:"hr",name:"招聘",role:"hr_specialist",roles:["hr_specialist"],project:"",projects:[],
    employeeCode:"",email:"",isActive:true,department:"",teacherProfileId:null,mentorProfileId:null,
    permissions:["manage_teachers"],authSource:"password",
  }, "本人明确放弃");
  // 用临时库触发器模拟等到最后一条预排写锁才可见的积分，不改出勤和状态。非 PG 并发替代。
  await db.$executeRaw`CREATE TRIGGER point_on_lock AFTER UPDATE OF status ON OnboardingEnrollment
    WHEN OLD.id = 'b' BEGIN
      INSERT INTO OnboardingPointLog (id,campId,teacherId,category,points,operatorName,logDate)
      VALUES ('sample',OLD.campId,OLD.teacherId,'作业完成',7,'师训','2025-01-02');
    END`;
  await assert.rejects(withdraw, /岗前积分或兑换记录/);
  await db.$executeRaw`DROP TRIGGER point_on_lock`;
  // 锁档案时刚多出一个新营期；不能直接取消此前没锁过的那条预排。
  await db.$executeRaw`CREATE TRIGGER new_booking AFTER UPDATE OF stage ON TeacherProfile BEGIN
    INSERT INTO OnboardingEnrollment (id,uniqueKey,campId,teacherId) VALUES ('c','c','c',OLD.id);
  END`;
  await assert.rejects(withdraw, /岗前预排已更新/);
  await db.$executeRaw`DROP TRIGGER new_booking`;
  assert.deepEqual(await db.teacherProfile.findUniqueOrThrow({where:{id:teacher.id}}), teacher);
  assert.equal(await db.onboardingEnrollment.count({where:{ status:"在营" }}), 2);
  assert.equal(await db.mentorAssignmentLog.count(), 0);
  assert.equal(await db.sensitiveAuditLog.count(), 0);
  assert.equal((await withdraw()).releasedBookings, 2);
  assert.equal(await db.onboardingEnrollment.count({where:{ status:"已取消预排" }}), 2);
  assert.equal(await db.mentorAssignmentLog.count(), 1);
  assert.equal(await db.sensitiveAuditLog.count(), 1);
});
