// Run after npm run build. This exercise accepts no endpoint, real accounts or existing DB.
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

const root = mkdtempSync(join(tmpdir(), "kt-mentor-capacity-"));
const env = { PATH:[dirname(process.execPath),"/usr/bin","/bin"].join(":"),HOME:root,TMPDIR:root,
  DATABASE_URL:"file:" + join(root,"fixture.db"),SESSION_SECRET:randomBytes(32).toString("hex"),
  NEXT_TELEMETRY_DISABLED:"1",SSO_ENABLED:"false",ENABLE_DEMO_ACCOUNTS:"false" };
const db=new PrismaClient({datasourceUrl:env.DATABASE_URL});
let fixture;
try {
  execFileSync("node_modules/.bin/prisma",["db","push","--skip-generate"],{env});
  fixture=await startFixture(env);
  const profile = (code,stage="岗前培训中") => db.teacherProfile.create({data:{
    candidateCode:code,name:"合成"+code,gender:"-",age:22,hometown:"-",university:"-",schoolTag:"普通本科",
    education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,certStatus:"已持证",channel:"内推",
    project:"双语故事",stage,onboardDate:stage==="待入职"?null:"2026-01-01",
  }});
  async function login(username,role,links={}) {
    const salt=randomBytes(16).toString("hex"), pass=randomBytes(18).toString("base64url");
    const password=["scrypt",salt,scryptSync(pass,salt,64).toString("hex")].join("$");
    const user=await db.user.create({data:{username,password,role,name:"合成"+username,...links}});
    const res=await fetch(fixture.base+"/api/auth/login",{method:"POST",body:JSON.stringify({username,password:pass})});
    assert.equal(res.status,200);
    const cookie=res.headers.get("set-cookie").split(";")[0];
    return async (path,method,body,statuses) => {
      const res=await fetch(fixture.base+"/api/mentors"+path,{
        method,headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await res.json();
      assert.ok([statuses].flat().includes(res.status),res.status+" "+(data.error||""));
      return {status:res.status,...data};
    };
  }
  const a=await login("operator-a","mentor_supervisor"), b=await login("operator-b","director");
  const forbidden=await login("other","trainer",{project:"双语故事"});
  // 容量正例只使用有在岗导师身份、具备学员项目权限的隔离人员。
  const mentor=(suffix,maxCapacity=1,project="双语故事")=>db.mentorProfile.create({data:{
    name:"合成导师"+suffix,project,maxCapacity,
    user:{create:{
      username:"fixture-mentor-"+suffix, password:randomBytes(24).toString("hex"),
      name:"合成导师"+suffix, role:"mentor", project,
      projectsJson:JSON.stringify([...new Set([project,"双语故事"])]),
    }},
  }});
  const assign=(client,teacher,target,extra={},expected=200)=>client("/assign","POST",
    {teacherId:teacher.id,mentorId:target.id,...extra},expected);
  const patch=(target,body,expected)=>a("","PATCH",{id:target.id,...body},expected);
  const owner=async teacher=>(await db.teacherProfile.findUniqueOrThrow({where:{id:teacher.id}})).mentorId;
  for (let i=0;i<4;i++) {
    const m=await mentor("并发"+i);
    const x=await profile("甲"+i,"待入职"), y=await profile("乙"+i,"项目试用期");
    await assign(a,x,m,{},409);
    assert.equal(await owner(x),null);
    const principal=await db.user.findFirstOrThrow({where:{role:"director"}});
    await db.teacherProfile.update({where:{id:x.id},data:{admissionGate:"approved"}});
    await db.admissionApproval.create({data:{teacherId:x.id,round:x.trainingRound,gate:"principal",
      decision:"通过",actorId:principal.id,actorName:principal.name,actorRole:"principal",comment:"隔离测试"}});
    const statuses=await Promise.all([assign(a,x,m,{previousMentorId:null},[200,409]),assign(b,y,m,{previousMentorId:null},[200,409])]);
    assert.deepEqual(statuses.map(r=>r.status).sort(),[200,409]);
    assert.match(statuses.find(r=>r.status===409).error,/名额|已满/);
    const [won,lost]=statuses[0].status===200?[x,y]:[y,x];
    assert.equal(await owner(won),m.id);
    assert.equal(await owner(lost),null);
    assert.equal(await db.mentorAssignmentLog.count({where:{toMentorId:m.id}}),1);
    assert.equal((await db.mentorProfile.findUniqueOrThrow({where:{id:m.id}})).updatedAt.getTime(),m.updatedAt.getTime());
    assert.equal((await assign(b,won,m,{previousMentorId:null})).unchanged,true);
    assert.equal(await db.mentorAssignmentLog.count({where:{toMentorId:m.id}}),1);
    if (i) continue;
    const n=await mentor("新",1,"科学素养");
    await assign(forbidden,won,n,{},403);
    await assign(a,won,n,{previousMentorId:m.id},400);
    await assign(a,won,n,{previousMentorId:m.id,reason:"合成借调"});
    await assign(b,won,m,{previousMentorId:null,reason:"过期配对"},409);
    assert.equal(await owner(won),n.id);
    assert.equal((await db.mentorAssignmentLog.findFirstOrThrow({where:{toMentorId:n.id}})).reason,"[跨项目借调] 合成借调");
    await assign(b,lost,m);
    assert.equal(await owner(lost),m.id);
    await a("?id="+m.id,"DELETE",undefined,400);
  }
  console.log("PASS 两账号并发 × 4：最后一个名额仅成功一次、仅一条交接；旧页、同人重选、跨项目改派与释放");
  const target=await mentor("调整",2), first=await profile("初始"), second=await profile("补充");
  await assign(a,first,target);
  const both=await Promise.all([assign(b,second,target,{},[200,409]),patch(target,{maxCapacity:1},[200,409])]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const count=await db.teacherProfile.count({where:{mentorId:target.id}});
  assert.equal((await db.mentorProfile.findUniqueOrThrow({where:{id:target.id}})).maxCapacity,count);
  const stopped=await mentor("暂停");
  await patch(stopped,{status:"暂停带教"},200);
  await assign(a,await profile("暂停"),stopped,{},400);
  await assign(a,await profile("已离职","短期离职"),stopped,{},409);
  assert.equal(await db.mentorAssignmentLog.count({where:{toMentorId:stopped.id}}),0);
  console.log("PASS 下调上限与配对并发只生效一项、暂停导师及不在带教阶段不写入");
} finally {
  if (fixture) await stopFixture(fixture.child);
  await db.$disconnect();
  rmSync(root,{recursive:true,force:true});
}
