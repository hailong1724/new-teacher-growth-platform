// Run with node after a local build. Creates its own empty fixture; no existing DB, identity or endpoint.
import assert from "node:assert/strict";
import {randomBytes,scryptSync} from "node:crypto";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {execFileSync} from "node:child_process";
import {PrismaClient} from "@prisma/client";
import {startFixture,stopFixture} from "./restore-drill.mjs";

const root=mkdtempSync(join(tmpdir(),"kt-training-integrity-"));
const env={PATH:[dirname(process.execPath),"/usr/bin","/bin"].join(":"),HOME:root,TMPDIR:root,
  DATABASE_URL:"file:"+join(root,"fixture.db"),SESSION_SECRET:randomBytes(32).toString("hex"),
  NEXT_TELEMETRY_DISABLED:"1",SSO_ENABLED:"false",ENABLE_DEMO_ACCOUNTS:"false"};
const db=new PrismaClient({datasourceUrl:env.DATABASE_URL});
const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
const end=new Date(Date.parse(today)+3*86400000).toISOString().slice(0,10);
const project="双语故事";
let fixture;
try {
  execFileSync("node_modules/.bin/prisma",["db","push","--skip-generate"],{env});
  fixture=await startFixture(env);
  async function login(username,role,links={}) {
    const salt=randomBytes(16).toString("hex"),pass=randomBytes(18).toString("base64url");
    const password=["scrypt",salt,scryptSync(pass,salt,64).toString("hex")].join("$");
    const u=await db.user.create({data:{username,password,role,name:"合成"+username,...links}});
    const res=await fetch(fixture.base+"/api/auth/login",{method:"POST",body:JSON.stringify({username,password:pass})});
    assert.equal(res.status,200);
    const cookie=res.headers.get("set-cookie").split(";")[0];
    return Object.assign(async (path,body,expected=200,method=body?"POST":"GET")=>{
      const r=await fetch(fixture.base+"/api/"+path,{method,headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(body)});
      const d=await r.json();
      assert.ok([expected].flat().includes(r.status),path+" "+(body?.action||method)+" "+r.status+" "+(d.error||""));
      return d;
    },{id:u.id});
  }
  const lead=await login("lead","training_lead");
  const trainer=await login("trainer","trainer",{project});
  const {id:cohortId}=await db.cohort.create({data:{name:"原期",startDate:today,endDate:end}});
  const {id:teacherId,classRole}=await db.teacherProfile.create({data:{
    candidateCode:"A",name:"隔离新师",gender:"-",age:22,hometown:"-",university:"-",schoolTag:"普通本科",
    education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,certStatus:"已持证",channel:"内推",
    project,stage:"职前培训中",cohortId,trainingRound:1,admissionGate:"trainer",
  }});
  const me=await login("learner","new_teacher",{teacherProfileId:teacherId});
  const {id:enrollmentId}=await db.preServiceEnrollment.create({data:{teacherId,cohortId,round:1,uniqueKey:teacherId+"_"+cohortId+"_1"}});
  const assignment={enrollmentId,teacherId,cohortId,round:1,project,classRole,actorUserId:lead.id,actorName:"主管",reason:"原期"};
  await db.preServiceTrainerChange.create({data:{...assignment,revision:1,trainerUserId:trainer.id}});
  const items=[];
  for (const [kind,fields] of [["reflection",{courseTitle:"课程",content:"心得"}],["leave",{leaveDate:today,reason:"请假"}]]) {
    const body={action:"submit_"+kind,cohortId,trainingRound:1,idempotencyKey:"test-key-0001",...fields};
    const original=await me("preservice",body,201);
    const notifications=await db.notification.count();
    assert.ok(notifications>0);
    const retry=await me("preservice",body);
    assert.equal(retry.replayed,true);
    assert.equal(await db.notification.count(),notifications);
    await me("preservice",{...body,reason:"已改",content:"已改"},409);
    await me("preservice",{...body,trainingRound:2},409);
    items.push((original.submission||original.leave).id);
  }
  assert.equal(await db.preServiceSubmission.count(),1);
  assert.equal(await db.leaveRequest.count(),1);
  assert.equal(await db.notification.count({where:{targetRole:{notIn:["training_lead","training_specialist","trainer"]}}}),0);
  await db.cohort.update({where:{id:cohortId},data:{status:"已结营"}});
  await me("preservice",{action:"submit_leave",cohortId,trainingRound:1,leaveDate:today,reason:"新请假"},409);
  const pending=async actor=>(await actor("preservice")).closedPending;
  assert.deepEqual((await pending(trainer)).filter(i=>i.mine).map(i=>i.id).sort(),items.slice().sort());
  assert.equal((await pending(lead)).length,2);
  assert.equal((await pending(me)).length,0);
  await db.preServiceTrainerChange.create({data:{...assignment,revision:2,trainerUserId:null}});
  assert.equal((await pending(trainer)).filter(i=>i.mine).length,0);
  await lead("preservice",{action:"review_reflection",id:items[0],reviewerComment:"已看"});
  await lead("preservice",{action:"review_leave",id:items[1],status:"已批准"});
  assert.equal((await pending(lead)).length,0);
  const legacy=await db.leaveRequest.create({data:{teacherId,leaveDate:today,reason:"缺少原报名"}});
  await lead("preservice",{action:"review_leave",id:legacy.id,status:"已批准"},409);
  assert.equal((await lead("preservice")).leaveRequests.find(row=>row.id===legacy.id).enrollmentVerified,false);
  console.log("PASS 06–07 原单重试、改文冲突、错轮、结营入口、改派撤权和办结归零");
  await db.teacherProfile.update({where:{id:teacherId},data:{stage:"待入职"}});
  assert.equal((await me("teachers")).teachers[0].selfCheckin.canCheckin,false);
  const api="onboarding-camp";
  const {camp:{id:campId}}=await lead(api,{action:"create_camp",name:"岗前",startDate:today,endDate:end},201);
  const base={campId,teacherId};
  const attend={action:"mark_attendance",...base,dayKey:"day1",status:"已签到"};
  const award={action:"add_points",...base,category:"学习质量",points:7};
  const read=async()=>(await me(api)).enrollments[0];
  await lead(api,{action:"enroll_teachers",campId,teacherIds:[teacherId]},201);
  assert.match((await read()).participation,/仅预排/);
  await me(api,{...attend,status:undefined},400);
  await me(api,{...attend,status:["已签到"]},400);
  assert.equal((await read()).totalEarned,0);
  await me(api,attend); assert.equal((await read()).totalEarned,5);
  await me(api,attend); assert.equal((await read()).totalEarned,5);
  await me(api,{...attend,dayKey:"day2"},409);
  await lead(api,{...attend,status:"缺勤"},400);
  await lead(api,{...attend,status:"缺勤",reason:"核实缺勤"});
  assert.equal((await read()).totalEarned,0);
  await me(api,attend,409);
  await lead(api,{...attend,reason:"本人已到"});
  assert.equal((await read()).totalEarned,5);
  assert.match((await read()).participation,/待入职 · 已有参训/);
  assert.equal(await db.sensitiveAuditLog.count({where:{action:"camp_attendance"}}),3);
  assert.equal(await db.onboardingPointLog.count({where:{category:"出勤打卡"}}),3);
  await lead(api,award,201);
  await lead(api,{...award,category:"出勤打卡"},409);
  const task={action:"create_observation",...base,observedTeacher:"合成"};
  const {task:{id:taskId}}=await lead(api,task,201);
  const setStatus=status=>lead(api,{action:"update_camp",campId,status},200,"PATCH");
  await setStatus("已结营");
  await me(api,attend,409);
  await lead(api,award,409);
  await lead(api,task,409);
  await me(api,{action:"submit_observation_reflection",taskId,reflection:"新心得"},409);
  await me(api,{action:"redeem_item",...base,itemKey:"pass_card"},409);
  await lead(api,{...attend,status:"请假",reason:"核对原请假单"});
  assert.equal((await read()).totalEarned,7);
  assert.equal((await read()).teacherStage,"待入职");
  const log=await db.onboardingPointLog.findFirstOrThrow({where:{category:"学习质量"}});
  const del=api+"?type=point_log&id="+log.id;
  await lead(del,undefined,409,"DELETE");
  await lead(del,{reason:"更正原记录"},200,"DELETE");
  assert.equal(await db.sensitiveAuditLog.count({where:{action:"camp_correction"}}),1);
  await setStatus("进行中");
  await lead(api,award,201);
  await lead(api,{...attend,reason:"恢复原出勤"});
  assert.equal((await read()).totalEarned,12);
  assert.equal(await db.webhookDeliveryLog.count(),0);
  console.log("PASS 04/08–09 待入职、5→5→0→5、更正审计、结营只纠错、重开恢复、无外发");
} finally {
  if (fixture) await stopFixture(fixture.child);
  await db.$disconnect();
  rmSync(root,{recursive:true,force:true});
}
