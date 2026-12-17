// Run after npm run build. This exercise accepts no endpoint, real accounts or existing DB.
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

const root = mkdtempSync(join(tmpdir(), "kt-camp-receipt-"));
const env = { PATH:[dirname(process.execPath),"/usr/bin","/bin"].join(":"),HOME:root,TMPDIR:root,
  DATABASE_URL:"file:" + join(root,"fixture.db"),SESSION_SECRET:randomBytes(32).toString("hex"),
  NEXT_TELEMETRY_DISABLED:"1",SSO_ENABLED:"false",ENABLE_DEMO_ACCOUNTS:"false" };
const db=new PrismaClient({datasourceUrl:env.DATABASE_URL});
let fixture;
try {
  execFileSync("node_modules/.bin/prisma",["db","push","--skip-generate"],{env});
  fixture=await startFixture(env);
  const {id:campId}=await db.onboardingCamp.create({data:{name:"合成营",startDate:"2026-12-01",endDate:"2026-12-31"}});
  const profile = (code,stage="岗前培训中") => db.teacherProfile.create({data:{
    candidateCode:code,name:"合成"+code,gender:"-",age:22,hometown:"-",university:"-",schoolTag:"普通本科",
    education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,certStatus:"已持证",channel:"内推",
    project:"双语故事",stage,
  }});
  async function login(username,role,links={}) {
    const salt=randomBytes(16).toString("hex"), pass=randomBytes(18).toString("base64url");
    const password=["scrypt",salt,scryptSync(pass,salt,64).toString("hex")].join("$");
    const user=await db.user.create({data:{username,password,role,name:"合成"+username,...links}});
    const res=await fetch(fixture.base+"/api/auth/login",{method:"POST",body:JSON.stringify({username,password:pass})});
    assert.equal(res.status,200);
    const cookie=res.headers.get("set-cookie").split(";")[0];
    const call=async (body,expected=200) => {
      const res=await fetch(fixture.base+"/api/onboarding-camp?campId="+campId,{
        method:body?"POST":"GET",headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await res.json();
      assert.ok([expected].flat().includes(res.status),res.status+" "+(data.error||""));
      return data;
    };
    return Object.assign(call,{id:user.id});
  }
  const lead=await login("lead","training_lead");
  const x=await profile("甲"),y=await profile("乙"),z=await profile("丙","已放弃入职");
  const a=await login("learnerA","new_teacher",{teacherProfileId:x.id});
  const b=await login("learnerB","new_teacher",{teacherProfileId:y.id});
  const enroll=(teacherIds,status=201,teamName="第一组")=>lead({action:"enroll_teachers",campId,teacherIds,teamName},status);
  const counts=d=>[d.enrolled,d.unchanged,d.skipped,d.enrollments.length];
  const partial=await enroll([x.id,z.id,x.id]);
  assert.deepEqual(counts(partial),[1,0,1,1]);
  assert.ok(!JSON.stringify(partial).includes(z.id));
  assert.deepEqual(counts(await enroll([x.id,z.id],200,"不应改队")),[0,1,1,0]);
  assert.deepEqual(counts(await enroll([z.id],400)),[0,0,1,0]);
  assert.equal((await db.onboardingEnrollment.findFirstOrThrow({where:{teacherId:x.id}})).teamName,"第一组");
  assert.deepEqual((await Promise.all([enroll([y.id],[200,201]),enroll([y.id],[200,201])])).map(r=>r.enrolled).sort(),[0,1]);
  assert.equal(await db.onboardingEnrollment.count(),2);
  assert.equal((await db.teacherProfile.findUniqueOrThrow({where:{id:x.id}})).updatedAt.getTime(),x.updatedAt.getTime());
  console.log("PASS 新增、跳过、重复、全拒和并发回执；不回写原组别、阶段或时间戳");

  for (const [person,mark,awardTag] of [[x,0,""],[y,90,"最佳展课奖"]]) {
    await lead({action:"submit_contest_score",campId,teacherId:person.id,demoScore:mark,serviceScore:mark,awardTag},201);
  }
  for (const [student,other,mark,awards] of [[a,y,0,[]],[b,x,90,["最佳展课奖"]]]) {
    const data=await student();
    assert.equal(data.ownOnly,true);
    assert.deepEqual(data.personalLeaderboard,[]);
    assert.deepEqual(data.teamLeaderboard,[]);
    assert.equal(data.enrollments.length,1);
    assert.equal(data.enrollments[0].avgContestScore,mark);
    assert.deepEqual(data.enrollments[0].contestAwards,awards);
    assert.ok(!JSON.stringify(data).includes(other.id));
  }
  assert.equal((await lead()).personalLeaderboard.length,2);
  console.log("PASS 两名新师仅见本人真实分及明确奖项，不生成个人或战队名次；统筹仍可看全营");

  const create=async teacherId=>(await lead({action:"create_observation",campId,teacherId,observedTeacher:"合成示范课"},201)).task;
  const submit=(actor,id,status=200)=>actor({action:"submit_observation_reflection",taskId:id,reflection:"仅在任务内阅读的内容"},status);
  const first=await create(x.id);
  await submit(b,first.id,403);
  assert.equal((await submit(a,first.id)).recipient,"mentor_supervisor");
  await submit(a,first.id,409);
  const note=await db.notification.findFirstOrThrow();
  assert.equal(note.targetRole,"mentor_supervisor");
  assert.equal(note.targetUserId,null);
  assert.ok(!note.body.includes("仅在任务内阅读"));
  assert.equal(await db.notification.count(),1);
  const mentor=await db.mentorProfile.create({data:{name:"合成导师",project:"双语故事"}});
  const account=await login("mymentor","mentor",{mentorProfileId:mentor.id});
  await db.teacherProfile.update({where:{id:x.id},data:{mentorId:mentor.id,mentorName:mentor.name}});
  assert.equal((await submit(a,(await create(x.id)).id)).recipient,"mentor");
  assert.equal(await db.notification.count({where:{targetUserId:account.id}}),1);
  await db.user.update({where:{id:account.id},data:{isActive:false}});
  assert.equal((await submit(a,(await create(x.id)).id)).recipient,"mentor_supervisor");
  assert.equal(await db.notification.count({where:{targetRole:"mentor_supervisor"}}),2);
  assert.equal(await db.webhookDeliveryLog.count(),0);
  console.log("PASS 心得只提交一次；有导师、无导师及账号停用时，站内通知与回执一致，消息不带心得正文");
} finally {
  if (fixture) await stopFixture(fixture.child);
  await db.$disconnect();
  rmSync(root,{recursive:true,force:true});
}
