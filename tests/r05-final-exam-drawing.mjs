import assert from "node:assert/strict";

// R05: This module runs only inside dashboard-flow's disposable, synthetic database.
export async function verifyExamDrawing({db,session,training,director}) {
  const trainer=await session("lizhuang"), mentor=await session("liujiayi");
  let counter=0;
  const day="2026-12-15";
  const createC=(title,status="进行中")=>db.cohort.create({data:{
    name:"R05 合成期次 "+title,startDate:day,endDate:"2026-12-22",pointsThreshold:0,status,
  }});
  const profile=id=>db.teacherProfile.findUniqueOrThrow({where:{id}});
  const marker=id=>db.cohort.findUniqueOrThrow({where:{id}});
  const {id,createdAt,updatedAt,...sample}=await db.teacherProfile.findFirstOrThrow();
  async function create(cohort,group="双语故事"){
    const suffix=++counter;
    const t=await db.teacherProfile.create({data:{
      ...sample,candidateCode:"SYN-R05-"+suffix,name:"R05 合成学员 "+suffix,
      project:"双语故事",drawGroup:group,drawOrder:null,stage:"待入营",
      cohortId:null,trainingRound:1,onboardDate:null,pendingTransferProject:"",
      specialExamOverride:false,specialExamOverrideReason:"",finalDecisionStatus:"待定",admissionGate:"",
    }});
    await training("preservice","POST",{action:"batch_enroll",teacherIds:[t.id],cohortId:cohort.id,rounds:{[t.id]:1}});
    return t.id;
  }
  const state=(c,actor=training,status=200)=>actor("final-exam?cohortId="+c.id,"GET",undefined,status);
  const put=(snapshot,extra={},status=200,actor=training)=>actor("final-exam","PUT",{
    cohortId:snapshot.cohortId,drawVersion:snapshot.drawVersion,...extra,
  },status);
  const reset={action:"reset_draw",reason:"合成演练，开考前调整"};
  const rubric={result: "通过", grade: "B+", teachingContent:"合格",teachingForm:"优秀",teachingState:"合格"};
  const score=(who,id,c,round,drawLockedAt,status=201)=>who("final-exam","POST",{
    teacherId:id,cohortId:c.id,trainingRound:round,drawLockedAt,...rubric,
  },status);
  const transfer=(id,from,to,status=200)=>training("preservice","POST",{
    action:"transfer_cohort",teacherId:id,sourceCohortId:from.id,cohortId:to.id,trainingRound:1,reason:"合成调期",
  },status);

  const A=await createC("原期");
  const B=await createC("现期");
  const t=await create(A);
  const other=await create(B,"科学素养");
  const another=await create(B);
  const historic=(await score(director,t,A,1,null)).record;
  assert.equal(historic.isMine,true);
  assert.ok(!("judgeId" in historic));
  const historicalRow=await db.finalExamRecord.findUniqueOrThrow({where:{id:historic.id}});
  const oldA=await state(A);
  await transfer(t,A,B);
  const initial=await state(B);
  await state(B,mentor,403);
  const withoutContext=await training("final-exam","PUT",{cohortId:B.id},409);
  assert.match(withoutContext.error,/刷新/);

  const drawPair=await Promise.all([
    put(initial,{drawGroup:"双语故事"},[200,409]),
    put(initial,{drawGroup:"双语故事"},[200,409]),
  ]);
  assert.deepEqual(drawPair.map(x=>x.status).sort(),[200,409]);
  assert.equal(drawPair.find(x=>x.status===200).data.count,2);
  assert.deepEqual([(await profile(t)).drawOrder,(await profile(another)).drawOrder].sort(),[1,2]);
  assert.equal((await profile(other)).drawOrder,null);
  const locked=await state(B);
  assert.equal(locked.drawLocked,true);
  await put(locked,{drawGroup:"双语故事"},409);
  await put(locked,{drawGroup:"科学素养"},409);
  await put(oldA,{action:"adjust_order",teacherId:t,trainingRound:1,drawOrder:99,reason:"合成旧期"},409);
  const beforeWrongRound=await profile(t);
  await put(locked,{action:"adjust_order",teacherId:t,trainingRound:2,drawOrder:98,reason:"合成错轮"},409);
  assert.equal((await profile(t)).drawOrder,beforeWrongRound.drawOrder);
  const resetPair=await Promise.all([put(locked,reset,[200,409]),put(locked,reset,[200,409])]);
  assert.deepEqual(resetPair.map(x=>x.status).sort(),[200,409]);
  assert.equal((await marker(B.id)).drawLocked,false);
  assert.equal((await profile(t)).drawOrder,null);
  assert.equal((await profile(other)).drawOrder,null);
  assert.deepEqual(await db.finalExamRecord.findUniqueOrThrow({where:{id:historic.id}}),historicalRow);
  assert.equal(await db.configAuditLog.count({where:{summary:{contains:"cohortId="+B.id}}}),1);

  const now=await state(B);
  await put(initial,{},409); // even an older unlocked page cannot pass after lock + reset
  await score(director,t,B,1,locked.drawLockedAt,409);
  await put(now,{});
  assert.equal((await profile(other)).drawOrder,1);
  const live=await state(B);
  const marked=(await score(director,t,B,1,live.drawLockedAt)).record;
  const scored=await state(B);
  await put(scored,reset,400);
  assert.equal((await marker(B.id)).drawLocked,true);
  const teacherCount=await db.finalExamRecord.count({where:{teacherId:t}});
  await put(scored,{action:"adjust_order",teacherId:t,trainingRound:1,drawOrder:4,reason:"合成顺位复核"});
  assert.equal((await profile(t)).drawOrder,4);
  assert.equal(await db.finalExamRecord.count({where:{teacherId:t}}),teacherCount);
  assert.equal((await db.finalExamRecord.findUniqueOrThrow({where:{id:marked.id}})).drawOrder,marked.drawOrder);

  const D=await createC("同批二轮");
  const retraining=await create(D);
  await score(trainer,retraining,D,1,null);
  const firstRound=await state(D);
  await trainer("admissions","POST",{
    teacherId:retraining,cohortId:D.id,trainingRound:1,gate:"trainer",decision:"二培",comment:"合成重返同批",
  });
  await training("preservice","POST",{action:"batch_enroll",teacherIds:[retraining],cohortId:D.id,rounds:{[retraining]:2}});
  assert.equal((await profile(retraining)).trainingRound,2);
  await put(firstRound,{},409);
  await score(trainer,retraining,D,1,null,409);
  await put(await state(D),{});
  const roundTwo=await state(D);
  await put(roundTwo,reset);

  // Same-version reset vs first score: neither stale form can mutate after the other commits.
  for(let i=0;i<3;i++){
    const race=await createC("评分重置并发 "+i);
    const candidate=await create(race);
    await put(await state(race));
    const snap=await state(race);
    const [cleared,grade]=await Promise.all([
      put(snap,reset,[200,400,409]),
      score(director,candidate,race,1,snap.drawLockedAt,[201,409]),
    ]);
    assert.equal(Number(cleared.status===200)+Number(grade.status===201),1);
    assert.equal((await marker(race.id)).drawLocked,grade.status===201);
    assert.equal(await db.finalExamRecord.count({where:{teacherId:candidate}}),Number(grade.status===201));
    const resetCount=await db.configAuditLog.count({where:{summary:{contains:"cohortId="+race.id}}});
    assert.equal(resetCount,Number(cleared.status===200));
  }
  const E=await createC("调期并发"), F=await createC("调入隔离");
  const relocating=await create(E);
  const start=await state(E);
  const both=await Promise.all([
    put(start,{},[200,409]),
    transfer(relocating,E,F,[200,409]),
  ]);
  assert.ok(both.some(x=>x.status===200));
  if(both[1].status!==200) await transfer(relocating,E,F);
  assert.equal((await profile(relocating)).cohortId,F.id);
  assert.equal((await profile(relocating)).drawOrder,null);
  await put(start,{action:"adjust_order",teacherId:relocating,trainingRound:1,drawOrder:9,reason:"合成旧期重放"},409);
  const closed=await createC("归档只读","已结营");
  await put(await state(closed),{},409);
  console.log("PASS R05 正常抽签/重置、锁定防重、同轮调期/新轮隔离、评分开考/调期并发及旧版零写");
}
