// Isolated synthetic app, no developer DB or personally identifying data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

const root=realpathSync(mkdtempSync(join(tmpdir(),"kt-archive-")));
const dir=join(root,"isolated");
mkdirSync(dir,{mode:0o700});
const env={PATH:process.env.PATH,HOME:root,TMPDIR:root,DATABASE_URL:"file:"+join(dir,"pilot.db"),
  SESSION_SECRET:randomBytes(32).toString("hex"),SSO_ENABLED:"false",ENABLE_DEMO_ACCOUNTS:"false",
  NEXT_TELEMETRY_DISABLED:"1",MENSHEN_API_KEY:"",MENSHEN_KEY_FILE:""};
const db=new PrismaClient({datasourceUrl:env.DATABASE_URL});
let server;
try {
  execFileSync("node_modules/.bin/prisma",["db","push","--skip-generate"],{env});
  const file=join(dir,"archive.db");
  const archive=new DatabaseSync(file);
  archive.exec(`CREATE TABLE ArchiveEntry(id TEXT, name TEXT, candidateCode TEXT, project TEXT, phone TEXT,
    university TEXT, cohort TEXT, stage TEXT, exams INTEGER, opinions INTEGER);
    INSERT INTO ArchiveEntry VALUES
      ('1','模拟甲','A','双语故事','13900000001','甲校','一','待入职',2,2),
      ('2','模拟甲','B','科学素养','13900000001','乙校','二','职前培训中',0,0),
      ('3','模拟乙','C','科学素养','','乙校','二','职前培训中',0,0),
      ('4','模拟甲','E','双语故事','13900000001','甲校','三','职前淘汰',2,1),
      ('5','模拟甲','F','科学素养','13900000001','乙校','四','职前淘汰',1,1),
      ('6','模拟乙','G','科学素养','','乙校','二','职前淘汰',3,1),
      ('7','待核对甲','H','科学素养','','乙校','二','职前淘汰',3,2),
      ('8','待核对乙','I','双语故事','','乙校','二','待入职',2,1);`);
  assert.deepEqual({...archive.prepare("SELECT count(*) AS total,sum(exams=0 OR opinions>1 OR stage='待入职') AS flagged FROM ArchiveEntry").get()},
    {total:8,flagged:5});
  archive.close();
  chmodSync(file,0o400);
  const project="双语故事", salt=randomBytes(16).toString("hex"),secret=randomBytes(16).toString("hex");
  const password=["scrypt",salt,scryptSync(secret,salt,64).toString("hex")].join("$");
  const person=await db.teacherProfile.create({data:{candidateCode:"D",name:"模拟丙",gender:"-",age:23,hometown:"-",
    university:"-",schoolTag:"普通本科",education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,
    certStatus:"已持证",channel:"内推",project,stage:"待入职",admissionGate:"approved"}});
  server=await startFixture(env);
  const path="/api/record-quality";
  assert.equal((await fetch(server.base+path)).status,401);
  async function actor(role) {
    await db.user.create({data:{role,username:role,password,name:role,project,projectsJson:JSON.stringify([project])}});
    const login=await fetch(server.base+"/api/auth/login",{method:"POST",body:JSON.stringify({username:role,password:secret})});
    assert.equal(login.status,200);
    const cookie=login.headers.get("set-cookie").split(";")[0];
    return async (query="",status=200,body)=>{
      const res=await fetch(server.base+(query.startsWith("/") ? query : path+query),
        {headers:{cookie,"Content-Type":"application/json"},method:body?"POST":"GET",body:JSON.stringify(body)});
      assert.equal(res.status,status,role+" "+query);
      return res.json();
    };
  }
  const hr=await actor("hr_lead"), lead=await actor("project_supervisor"),staff=await actor("trainer");
  await staff("",403);
  await lead("?details=1",403);
  await lead("?project="+encodeURIComponent("科学素养"),403);
  const scoped=await lead();
  assert.equal(scoped.history,0);
  assert.equal(scoped.archive,undefined);
  assert.equal(scoped.matches,undefined);
  assert.equal(scoped.review,1);
  assert.equal(scoped.verified,0);
  const details="?details=1";
  const data=await hr(details);
  assert.equal(data.current,1);
  assert.equal(data.history,0);
  assert.equal(data.flagged,0);
  assert.equal(data.missingApproval,0);
  assert.equal(data.disputed,0);
  assert.equal(data.scored,0);
  assert.deepEqual(data.archive,[]);
  assert.deepEqual(data.matches,[]);
  assert.equal(JSON.stringify(data).includes("待核对甲"),false);
  assert.equal((await hr("?project="+encodeURIComponent("科学素养"))).history,0);
  assert.ok(!JSON.stringify(data).includes("13900000001"));
  const teachers=(await hr("/api/teachers")).teachers;
  assert.equal(teachers.length,1);
  assert.equal(teachers[0].bookingBlocked,true);
  // 即使姓名和手机号与旧库完全相同，也只核对试点库内的两次报名。
  const addCurrent = (candidateCode,project) => db.teacherProfile.create({data:{
    candidateCode,name:"模拟甲",phone:"13900000001",gender:"-",age:24,hometown:"-",university:"-",
    schoolTag:"普通本科",education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,
    certStatus:"已持证",channel:"内推",project,stage:"职前培训中"}});
  const first=await addCurrent("new-1",project);
  assert.deepEqual((await hr(details)).matches,[]);
  const second=await addCurrent("new-2","科学素养");
  const fresh=await hr(details);
  assert.equal(fresh.current,3);
  assert.equal(fresh.matches.length,1);
  assert.deepEqual(fresh.matches[0].records.map(r=>r.id).sort(),[first.id,second.id].sort());
  assert.ok(!JSON.stringify(fresh).includes("13900000001"));
  const choice={key:fresh.matches[0].key,version:"",decision:"同一人"};
  await lead("",403,choice);
  await hr("",400,{...choice,decision:"合并"});
  await hr("",200,choice);
  await hr("",409,{...choice,decision:"不同人"});
  const checked=(await hr(details)).matches[0];
  assert.equal(checked.decision,"同一人");
  await hr("",200,{...choice,version:checked.version,decision:"待核对"});
  assert.equal((await hr(details)).matches[0].decision,"待核对");
  assert.equal(await db.sensitiveAuditLog.count({where:{action:"review_identity"}}),2);
  assert.equal(await db.teacherProfile.count(),3);
  await db.admissionApproval.create({data:{teacherId:person.id,round:person.trainingRound,gate:"principal",
    decision:"通过",actorId:"test",actorName:"模拟",actorRole:"principal",comment:"演练"}});
  assert.equal((await hr()).verified,1);
  assert.equal((await hr()).review,0);
  chmodSync(file,0o600);
  assert.deepEqual((await hr(details)).archive,[],"试点不依赖旧档案文件及权限");
  console.log("PASS: archive isolation, scope, pending proof, review, correction, stale conflict and safe failure");
} finally {
  if(server) await stopFixture(server.child);
  await db.$disconnect();
  rmSync(root,{recursive:true,force:true});
}
