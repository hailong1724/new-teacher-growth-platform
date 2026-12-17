import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const candidate = (id, name, cohort, hasAttachment=false) => ({
  ids: id ? [id] : [], names: name ? [name] : [], cohorts: cohort ? [cohort] : [], hasAttachment,
});

function fileSnapshot(dir) {
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir,{withFileTypes:true}).flatMap(file=>file.isDirectory()
    ? fileSnapshot(join(dir,file.name))
    : [[join(dir,file.name),createHash("sha256").update(readFileSync(join(dir,file.name))).digest("hex")]]).sort();
}

export async function verifyCandidatePreview({ db, admin, supervisor, learner, base, storageDir }) {
  const path = "import/candidate-preview";
  const scoped = await db.user.findUniqueOrThrow({where:{username:"lisiqi"},select:{project:true}});
  assert.ok(scoped.project);
  const cohort = await db.cohort.findFirstOrThrow({select:{name:true,id:true}});
  const group = "R01-来源不明的批次-检查不建期";
  const fixturePerson = { stage:"待入营",gender:"女",age:25,hometown:"",university:"合成院校",schoolTag:"待补录",
    education:"本科",major:"合成专业",majorCategory:"待补录",graduationYear:2025,certStatus:"无教资",channel:"合成来源" };
  const visible = await db.teacherProfile.create({data:{
    ...fixturePerson,candidateCode:"R01-REAL-NUMBER-A",name:"R01分项目同名示例",project:scoped.project,cohortId:cohort.id,
  }});
  const outside = await db.teacherProfile.create({data:{
    ...fixturePerson,candidateCode:"R01-OUTSIDE-OF-SCOPE",name:"R01范围之外姓名",project:"R01-无此项目权限",
  }});
  const request={rows:[
    candidate(visible.candidateCode,visible.name,cohort.name),
    candidate(visible.candidateCode,"R01档案编号被填到别人行",group,true),
    candidate("R01-DIFFERENT-ID",visible.name),
    candidate("", "R01无编号行"),
    candidate(outside.candidateCode,outside.name),
    candidate("R01-PURELY-FUTURE","R01单一新候选",group),
    candidate("R01-IN-TWO-FILES","R01重复上传"),
    candidate("R01-IN-TWO-FILES","R01重复上传"),
  ]};
  const config = await db.systemConfig.findUniqueOrThrow({where:{id:"default"}});
  const currentRoles = JSON.parse(config.rolePermissionsJson || "{}");
  const snapshot = async () => ({
    teachers:await db.teacherProfile.findMany({orderBy:{id:"asc"}}),
    cohorts:await db.cohort.findMany({orderBy:{id:"asc"}}),
    assessments:await db.assessmentRecord.findMany({orderBy:{id:"asc"}}),
    users:await db.user.findMany({orderBy:{id:"asc"}}),
    enrollments:await db.preServiceEnrollment.findMany({orderBy:{id:"asc"}}),
    notifications:await db.notification.findMany({orderBy:{id:"asc"}}),
    audit:await db.configAuditLog.findMany({orderBy:{id:"asc"}}),
    attachments:fileSnapshot(storageDir),
  });
  try {
    await db.systemConfig.update({where:{id:"default"},data:{
      rolePermissionsJson:JSON.stringify({...currentRoles,project_supervisor:["import_data"]}),
    }});
    const before=await snapshot();
    const unauthenticated=await fetch(base + "/api/"+path,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(request)});
    assert.equal(unauthenticated.status,403);
    assert.equal(unauthenticated.headers.get("cache-control"),"private, no-store");
    await learner(path,"POST",request,403);
    await admin(path,"POST",{rows:[]},400);

    const report=await supervisor(path,"POST",request);
    const issues = i => report.rows.find(r=>r.index===i)?.issues ?? [];
    assert.equal(report.total,request.rows.length);
    assert.ok(issues(0).includes("existing_id"));
    for(const issue of ["id_identity_conflict","batch_conflict","attachment_unverified"]) assert.ok(issues(1).includes(issue),issue);
    assert.deepEqual(issues(2),["name_collision"]);
    assert.deepEqual(issues(3),["missing_id"]);
    assert.deepEqual(issues(4),[]);
    assert.deepEqual(issues(5),[]);
    assert.ok(issues(6).includes("duplicate_in_selection"));
    assert.ok(issues(7).includes("duplicate_in_selection"));
    assert.ok(!JSON.stringify(report).includes(outside.name) && !JSON.stringify(report).includes(outside.candidateCode));
    const wider=await admin(path,"POST",request);
    assert.ok(wider.rows.find(r=>r.index===4)?.issues.includes("existing_id"));
    assert.deepEqual(await supervisor(path,"POST",request),report);
    assert.deepEqual(await snapshot(),before);
  } finally {
    await db.systemConfig.update({where:{id:"default"},data:{rolePermissionsJson:config.rolePermissionsJson}});
  }
  console.log("PASS R01 候选人多表预检、范围隔离、重复与归属提示、档案/期次/附件/通知零写入");
}
