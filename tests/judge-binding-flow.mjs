// Run after npm run build, using a disposable SQLite file and generated local-only login fixtures.
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

const root = mkdtempSync(join(tmpdir(), "judge-check-"));
const env = { PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(":"), HOME: root, TMPDIR: root,
  DATABASE_URL:"file:" + join(root, "fixture.db"), SESSION_SECRET: randomBytes(32).toString("hex"),
  NEXT_TELEMETRY_DISABLED:"1", SSO_ENABLED:"false", ENABLE_DEMO_ACCOUNTS:"false" };
const db = new PrismaClient({datasourceUrl:env.DATABASE_URL});
let fixture;
try {
  execFileSync("node_modules/.bin/prisma", ["db","push","--skip-generate"], {env});
  const dates = {startDate:"2026-12-01",endDate:"2026-12-31"};
  const cohort = await db.cohort.create({data:{...dates,name:"合成期",pointsThreshold:0}});
  const camp = await db.onboardingCamp.create({data:{...dates,name:"合成营"}});
  const project = "双语故事";
  const person = async (code,stage) => db.teacherProfile.create({data:{
    candidateCode:code,name:"合成"+code,gender:"-",age:22,hometown:"-",university:"-",schoolTag:"普通本科",
    education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,certStatus:"已持证",channel:"内推",
    project,stage,cohortId:cohort.id,
    enrollments:{create:{cohortId:cohort.id,uniqueKey:code+"-exam"}},
    onboardingEnrollments:{create:{campId:camp.id,uniqueKey:camp.id+"_"+code}},
    id:code,
  }});
  const t = await person("syn-judge","职前培训中");
  const enrolled = await person("syn-camp","岗前培训中");
  fixture = await startFixture(env);
  const sameName = "合成同名评委";
  async function as(username,role,scope=project,teacherProfileId=null) {
    const salt = randomBytes(16).toString("hex"), pass = randomBytes(18).toString("base64url");
    const password = ["scrypt",salt,scryptSync(pass,salt,64).toString("hex")].join("$");
    const user = await db.user.create({data:{username,password,role,project:scope,name:sameName,teacherProfileId}});
    const login = await fetch(fixture.base+"/api/auth/login", {method:"POST",body:JSON.stringify({username,password:pass})});
    assert.equal(login.status,200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const call = async (path,method="GET",body,expected=200) => {
      const res = await fetch(fixture.base+"/api/"+path,{method,headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await res.json();
      assert.ok([expected].flat().includes(res.status),path+" "+res.status+" "+(data.error||""));
      assert.ok(!JSON.stringify(data).includes('"judgeId":'),path+" should not return account IDs");
      return data;
    };
    return Object.assign(call,{id:user.id});
  }
  const a=await as("a","mentor_supervisor"), b=await as("b","mentor_supervisor");
  const owner=await as("owner","training_lead"), manager=await as("reviewer","project_manager");
  const outside=await as("other","trainer","人文素养"), self=await as("self","new_teacher",project,t.id);
  const hr=await as("hr","hr_specialist"), trainer=await as("trainer","trainer");
  const panel = async who => (await who("teachers?cohortId="+cohort.id)).teachers.find(p=>p.id===t.id);
  const rubric={result: "通过", grade: "B+", teachingContent:"优秀",teachingForm:"合格",teachingState:"优秀"};
  const post = (who,extra={},status=201) => who("final-exam","POST",{
    teacherId:t.id,cohortId:cohort.id,trainingRound:1,drawLockedAt:null,...rubric,...extra,
  },status);
  const del = (who, id, status) => who("final-exam?id="+id,"DELETE",undefined,status);
  await post(outside,{},403); await post(self,{},403); await post(hr,{},403);
  await post(a,{trainingRound:2},409); await post(a,{cohortId:"other"},409);
  await post(a,{teachingForm:""},400);
  const first=(await post(a,{strengths:"第一份"})).record;
  assert.ok((await panel(b)).blindReviewLocked);
  assert.equal((await panel(b)).finalExams[0].strengths,"");
  assert.equal((await b("teachers/"+t.id)).teacher.finalExams[0].strengths,"");
  const review = async who => (await who("admissions")).trainerQueue.find(p => p.id === t.id);
  assert.equal((await review(b)).finalExams[0].strengths,"");
  assert.equal((await review(manager)).finalExams[0].strengths,"第一份");
  assert.equal((await panel(manager)).finalExams[0].strengths,"第一份");
  assert.equal((await panel(trainer)).finalExams[0].strengths,"第一份");
  assert.deepEqual((await panel(self)).finalExams,[]);
  assert.deepEqual((await self("teachers/"+t.id)).teacher.finalExams,[]);
  assert.equal((await b("preservice")).teachers.find(r=>r.id===t.id).finalExams[0].strengths,undefined);
  await del(b,first.id,403);
  const second=(await post(b,{strengths:"第二份"})).record;
  assert.notEqual(first.id,second.id);
  assert.equal((await panel(b)).finalExams.filter(s=>s.isMine)[0].id,second.id);
  await db.user.update({where:{id:a.id},data:{name:"合成改名"}});
  assert.equal((await post(a,{strengths:"第一份更新"},200)).record.id,first.id);
  assert.equal(await db.finalExamRecord.count({where:{teacherId:t.id}}),2);
  assert.equal((await db.finalExamRecord.findUniqueOrThrow({where:{id:first.id}})).judgeName,sameName);
  await del(a,first.id,200); await del(owner,second.id,200);
  const old = await db.finalExamRecord.create({data:{teacherId:t.id,...rubric,judgeName:sameName,grade:"A",result:"通过"}});
  assert.match((await post(b,{},409)).error,/核对/);
  await del(b,old.id,403);
  assert.deepEqual(await db.finalExamRecord.findUniqueOrThrow({where:{id:old.id}}),old);
  assert.equal((await panel(b)).blindReviewLocked,true);
  assert.equal((await db.teacherProfile.findUniqueOrThrow({where:{id:t.id}})).stage,t.stage);
  console.log("PASS 终试同名、改名、本人、主管、范围、未绑定历史和新师本人可见性");

  const contest = (who,demoScore,serviceScore,status=201) => who("onboarding-camp","POST",{
    action:"submit_contest_score",campId:camp.id,teacherId:enrolled.id,demoScore,serviceScore,
  },status);
  const discard=(who,id,status)=>who("onboarding-camp?type=contest_score&id="+id,"DELETE",undefined,status);
  await contest(outside,10,10,403); await contest(self,10,10,403);
  for (const v of ["","  ",null,[],false,101,-1]) {
    await contest(manager,v,80,400); await contest(manager,90,v,400);
  }
  assert.equal(await db.contestScore.count(),0);
  const zero=(await contest(manager,0,"0")).score;
  assert.equal(zero.totalScore,0);
  await discard(trainer,zero.id,403);
  const peer=(await contest(trainer,100,100)).score;
  assert.notEqual(zero.id,peer.id);
  const list=await manager("onboarding-camp?campId="+camp.id);
  assert.equal(list.enrollments.find(e=>e.teacherId===enrolled.id).avgContestScore,50);
  assert.deepEqual(list.contestScores.filter(s=>s.isMine).map(s=>s.id),[zero.id]);
  await db.user.update({where:{id:manager.id},data:{name:"合成改名"}});
  assert.equal((await contest(manager,100,0)).score.id,zero.id);
  await Promise.all([contest(manager,100,0), contest(manager,100,0)]);
  assert.equal(await db.contestScore.count(),2);
  assert.equal((await db.contestScore.findUniqueOrThrow({where:{id:zero.id}})).totalScore,60);
  await discard(manager,zero.id,200); await discard(owner,peer.id,200);
  const unbound = await db.contestScore.create({data:{campId:camp.id,teacherId:enrolled.id,
    judgeName:sameName,demoScore:50,serviceScore:50,totalScore:50}});
  assert.match((await contest(trainer,10,10,409)).error,/核对/);
  await discard(trainer,unbound.id,403);
  assert.deepEqual(await db.contestScore.findUniqueOrThrow({where:{id:unbound.id}}),unbound);
  await db.onboardingCamp.update({where:{id:camp.id},data:{status:"已结营"}});
  await contest(manager,100,100,409);
  assert.equal((await db.teacherProfile.findUniqueOrThrow({where:{id:enrolled.id}})).stage,enrolled.stage);
  console.log("PASS 赛课双项空值、零值、同名、改名并发、删除边界、旧评分和结营后拦截");
} finally {
  if (fixture) await stopFixture(fixture.child);
  await db.$disconnect();
  rmSync(root,{recursive:true,force:true});
}
