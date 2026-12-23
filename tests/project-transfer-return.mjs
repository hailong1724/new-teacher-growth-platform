import assert from "node:assert/strict";

// R07: use the real coach/supervisor APIs in the dashboard's disposable fixture.
export async function verifyProjectTransferReturn({db,session,training}) {
  const trainer = await session("lizhuang");
  const target = await session("wangxue");
  const outsider = await session("luyi");
  const originalSupervisor = await session("lisiqi");
  const director = await session("peiweisen");
  const {id:cohortId,drawLockedAt} = await db.cohort.findFirstOrThrow({where:{template:{passMode:"none"}}});
  const profile = id => db.teacherProfile.findUniqueOrThrow({where:{id}});
  const queue = async (actor,key,id) => (await actor("admissions"))[key].some(row=>row.id===id);
  const propose = (teacherId, extra={}, expected=200) => trainer("admissions","POST",{
    teacherId, gate:"trainer", decision:"通过", comment:"合成：当前轮已评", cohortId, trainingRound:1, ...extra,
  },expected);
  assert.equal((await db.systemConfig.findUnique({where:{id:"default"}}))?.webhookEnabled ?? false,false);
  const {id:templateId,createdAt,updatedAt,...template} = await db.teacherProfile.findFirstOrThrow();
  const prepare = async suffix => {
    const {id} = await db.teacherProfile.create({data:{
      ...template,candidateCode:"SYNTHETIC-R07-"+suffix,name:"合成 R07 "+suffix,project:"双语故事",stage:"待入营",
      trainingRound:1,cohortId:null,onboardDate:null,pendingTransferProject:"",
    }});
    await training("preservice","POST",{action:"batch_enroll",teacherIds:[id],cohortId});
    await trainer("final-exam","POST",{
      teacherId:id,cohortId,trainingRound:1,drawLockedAt,result: "通过", grade: "B+", teachingContent:"合格",teachingForm:"合格",teachingState:"优秀",
    },201);
    await propose(id,{suggestedTransferProject:"宝贝素养"});
    return id;
  };
  const decide = async (actor,id,accept,expected,extra={}) => actor("final-exam","PATCH",{
    teacherId:id,cohortId,trainingRound:1,action:accept?"accept_transfer":"reject_transfer",
    transferVersion:(await profile(id)).updatedAt.toISOString(),
    note:"合成：当前项目不接收", ...extra,
  },expected);
  const id = await prepare("RETURN");
  assert.equal(await queue(target,"transferConfirmQueue",id),true);
  assert.equal(await queue(outsider,"transferConfirmQueue",id),false);
  const before = await profile(id);
  const originalVersion = (await target("admissions")).transferConfirmQueue.find(row=>row.id===id).updatedAt;
  const examVersion = (await target("teachers?cohortId="+cohortId)).teachers.find(row=>row.id===id).updatedAt;
  assert.equal(originalVersion,before.updatedAt.toISOString());
  assert.equal(examVersion,originalVersion);
  const notificationEffects = name => db.notification.findMany({where:{
    OR:[{title:"跨项目转岗未接收："+name},{title:{startsWith:"跨项目接收已确认，待总监审批："+name}}],
  },select:{targetRole:true,targetProject:true},orderBy:{targetRole:"asc"}});
  await decide(outsider,id,false,403);
  await decide(originalSupervisor,id,false,403);
  await decide(target,id,false,409,{trainingRound:2});
  await decide(target,id,false,409,{transferVersion:undefined});
  assert.deepEqual(await profile(id),before);
  assert.deepEqual(await notificationEffects(before.name),[]);
  const rejected = await decide(target,id,false,200);
  assert.equal(rejected.accepted,false);
  const returned = await profile(id);
  assert.equal(returned.project,"双语故事");
  assert.equal(returned.stage,"职前培训中");
  assert.equal(returned.admissionGate,"trainer");
  assert.equal(returned.pendingTransferProject,"");
  assert.equal(returned.finalDecisionStatus,"待定");
  assert.match(returned.finalDecisionNote,/当前项目不接收/);
  assert.equal(await queue(target,"transferConfirmQueue",id),false);
  assert.equal(await queue(trainer,"trainerQueue",id),true);
  await decide(target,id,false,[400,409]);
  await decide(target,id,true,[400,409]);
  assert.deepEqual(await profile(id),returned);
  assert.deepEqual(await notificationEffects(returned.name),[
    {targetRole:"trainer",targetProject:"双语故事"},{targetRole:"training_lead",targetProject:""},
  ]);
  await propose(id,{suggestedTransferProject:"宝贝素养"});
  const replacement = await profile(id);
  const staleEffects = await notificationEffects(before.name);
  await decide(target,id,true,409,{transferVersion:originalVersion});
  await decide(target,id,false,409,{transferVersion:examVersion});
  assert.deepEqual(await notificationEffects(before.name),staleEffects);
  assert.deepEqual(await profile(id),replacement);
  await decide(target,id,false,200,{transferVersion:replacement.updatedAt.toISOString()});
  await propose(id);
  const reassessed = await profile(id);
  assert.equal(reassessed.project,"双语故事");
  assert.equal(reassessed.stage,"待总监审批");

  const accepted = await prepare("ACCEPT");
  await decide(target,accepted,true,200);
  const acceptedProfile = await profile(accepted);
  assert.equal(acceptedProfile.project,"宝贝素养");
  assert.equal(acceptedProfile.stage,"待总监审批");
  assert.deepEqual(await notificationEffects(acceptedProfile.name),[{targetRole:"director",targetProject:""}]);

  for (let i=0;i<3;i++) {
    const race = await prepare("RACE-"+i);
    const transferVersion = (await profile(race)).updatedAt.toISOString();
    const results = await Promise.all([
      decide(target,race,false,[200,400,409],{transferVersion}),
      decide(director,race,true,[200,400,409],{transferVersion}),
    ]);
    assert.equal(results.filter(r=>r.status===200).length,1,"exactly one response may succeed");
    const after = await profile(race);
    assert.equal(after.pendingTransferProject,"");
    const effects = await notificationEffects(after.name);
    if (results[0].status===200) {
      assert.deepEqual(effects.map(n=>n.targetRole),["trainer","training_lead"]);
      assert.equal(after.project,"双语故事");
      assert.equal(after.stage,"职前培训中");
    } else {
      assert.deepEqual(effects.map(n=>n.targetRole),["director"]);
      assert.equal(after.project,"宝贝素养");
      assert.equal(after.stage,"待总监审批");
    }
  }
  console.log("PASS R07 目标主管退回、越范围/旧轮拒绝、原培训师重判、同时接收退回仅一次生效");
}
