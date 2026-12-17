// Run after npm run build. This exercise accepts no endpoint, real accounts or existing DB.
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

const root = mkdtempSync(join(tmpdir(), "kt-handoff-"));
const env = { PATH:[dirname(process.execPath),"/usr/bin","/bin"].join(":"),HOME:root,TMPDIR:root,
  DATABASE_URL:"file:" + join(root,"fixture.db"),SESSION_SECRET:randomBytes(32).toString("hex"),
  NEXT_TELEMETRY_DISABLED:"1",SSO_ENABLED:"false",ENABLE_DEMO_ACCOUNTS:"false" };
const db=new PrismaClient({datasourceUrl:env.DATABASE_URL});
let fixture;
try {
  execFileSync("node_modules/.bin/prisma",["db","push","--skip-generate"],{env});
  fixture=await startFixture(env);
  const profile = (code,stage="待入职") => db.teacherProfile.create({data:{
    candidateCode:code,name:"合成"+code,gender:"-",age:22,hometown:"-",university:"-",schoolTag:"普通本科",
    education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,certStatus:"已持证",channel:"内推",
    project:"双语故事",stage,admissionGate:"approved",
  }});
  async function login(username,role,links={}) {
    const salt=randomBytes(16).toString("hex"), pass=randomBytes(18).toString("base64url");
    const password=["scrypt",salt,scryptSync(pass,salt,64).toString("hex")].join("$");
    await db.user.create({data:{username,password,role,name:"合成"+username,...links}});
    const res=await fetch(fixture.base+"/api/auth/login",{method:"POST",body:JSON.stringify({username,password:pass})});
    assert.equal(res.status,200);
    const cookie=res.headers.get("set-cookie").split(";")[0];
    return async (path,method="GET",body,statuses=200) => {
      const res=await fetch(fixture.base+"/api/"+path,{
        method,headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await res.json();
      assert.ok([statuses].flat().includes(res.status),path+" "+res.status+" "+(data.error||""));
      return {status:res.status,...data};
    };
  }
  const hr=await login("operator","hr_specialist"), lead=await login("lead","mentor_supervisor");
  const old=await profile("old"), person=await profile("new"), race=await profile("race");
  const own=t=>login("self-"+t.candidateCode,"new_teacher",{teacherProfileId:t.id});
  const learner=await own(person), racing=await own(race);
  const path=t=>"teachers/"+t.id;
  const onboard={action:"onboard",onboardDate:"2025-01-02"};
  const decline={action:"decline_offer",confirmedByCandidate:true,reason:"本人明确放弃入职"};
  const final=t=>db.admissionApproval.create({data:{teacherId:t.id,gate:"principal",decision:"通过",round:t.trainingRound,
    actorName:"合成校长",actorId:"fixture",actorRole:"principal",comment:"隔离正例"}});
  const check={logType:"新师自打卡"};
  const note={...check,improvements:"合成附言"};
  const oldView=(await hr(path(old))).teacher;
  assert.match(oldView.offerReviewReason,/终审通过/);
  assert.equal(oldView.canWithdrawOffer,false);
  for(const op of [onboard,decline,{onboardDate:onboard.onboardDate}]) await hr(path(old),"PATCH",op,409);
  assert.deepEqual(await db.teacherProfile.findUniqueOrThrow({where:{id:old.id}}),old);
  assert.equal(await db.admissionApproval.count(),0);
  console.log("PASS 旧录用无凭据，两种操作及直接改日期均拦截，原档无改动");
  await final(person);await final(race);
  const offer=(await hr(path(person))).teacher;
  assert.equal(offer.offerReviewReason,"");assert.equal(offer.canWithdrawOffer,true);
  await learner("mentorship","POST",check,409);
  await Promise.all([racing("mentorship","POST",note,[401,403,409]),hr(path(race),"PATCH",decline)]);
  assert.equal((await db.teacherProfile.findUniqueOrThrow({where:{id:race.id}})).stage,"已放弃入职");
  assert.equal(await db.mentorshipLog.count(),0);
  console.log("PASS 待入职不能打卡，打卡与放弃并发无多余记录");
  const target=name=>db.mentorProfile.create({data:{name,project:"双语故事"}});
  const m=await target("在线"), n=await target("接手"), p=await target("非本项目");
  const assign=(to,status=200)=>lead("mentors/assign","POST",{teacherId:person.id,mentorId:to.id,reason:"合成"},status);
  const availability=async id=>(await lead("mentors")).mentors.find(x=>x.id===id);
  await assign(m,409);assert.deepEqual((await availability(m.id)).onlineProjects,[]);
  const staff=(row,project="双语故事")=>login("mentor-"+row.id,"mentor",{mentorProfileId:row.id,project});
  const mentor=await staff(m), next=await staff(n);
  await staff(p,"科学素养");await assign(p,409);
  await db.user.update({where:{mentorProfileId:m.id},data:{isActive:false}});
  await assign(m,409);assert.deepEqual((await availability(m.id)).onlineProjects,[]);
  await db.user.update({where:{mentorProfileId:m.id},data:{isActive:true}});
  assert.equal(await db.mentorAssignmentLog.count(),0);
  console.log("PASS 未关联、停用和非本项目导师均不能接手");
  await hr(path(person),"PATCH",onboard);
  await learner("mentorship","POST",note,409);
  await learner("mentorship","POST",{...check,logDate:"2025-01-01"},409);
  await learner("mentorship","POST",check,201);
  await assign(m);
  assert.equal((await availability(m.id)).activeMentees[0].handoffStatus,"待签收");
  const growth=path(person)+"/growth";
  const current=await mentor(growth);
  await mentor(growth,"POST",{action:"receive",assignmentId:current.assignmentId});
  assert.equal((await availability(m.id)).activeMentees[0].handoffStatus,"已签收");
  await db.user.update({where:{mentorProfileId:m.id},data:{project:"其他项目"}});
  assert.equal((await availability(m.id)).activeMentees[0].handoffStatus,"身份待关联");
  await mentor(growth,"POST",{action:"receive",assignmentId:current.assignmentId},[401,403]);
  await learner("mentorship","POST",note,409);
  await assign(n);
  assert.equal((await availability(n.id)).activeMentees[0].handoffStatus,"待签收");
  console.log("PASS 签收核对当前项目和身份，失去权限后旧记录保留但不算在线，改派另行签收");
  const pending=async()=> (await next("notifications")).todos.find(t=>t.id==="todo-unreplied-checkins")?.count || 0;
  assert.equal(await pending(),0);
  const result=await learner("mentorship","POST",note,201);
  assert.equal(await pending(),1);
  const inbox=await db.notification.findMany({where:{eventType:"checkin_question"}});
  assert.equal(inbox.length,1);
  assert.equal(inbox[0].targetUserId,(await db.user.findUniqueOrThrow({where:{mentorProfileId:n.id}})).id);
  assert.ok(!inbox[0].body.includes(note.improvements));
  const reply={action:"reply_checkin",id:result.log.id,mentorReply:"已收到"};
  await mentor("mentorship","PATCH",reply,[401,403]);await next("mentorship","PATCH",reply);
  assert.equal(await pending(),0);
  const notice=await db.notification.findFirstOrThrow({where:{eventType:"checkin_reply"}});
  assert.equal(notice.linkUrl,"/my-growth?reply="+result.log.id);
  assert.equal(notice.targetUserId,(await db.user.findUniqueOrThrow({where:{teacherProfileId:person.id}})).id);
  console.log("PASS 已入职可纯打卡，附言仅现任导师接收，回复直达本人对应记录");
} finally {
  if (fixture) await stopFixture(fixture.child);
  await db.$disconnect();
  rmSync(root,{recursive:true,force:true});
}
