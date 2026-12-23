import assert from "node:assert/strict";
export async function verifyR05ImportBoundary({db, session, training}) {
  const archive = await db.cohort.create({data:{name:"合成R05已结营",status:"已结营",drawLocked:true,startDate:"2026-11-01",endDate:"2026-11-20"}});
  const template = await db.preServiceTemplate.findFirstOrThrow({where:{passMode:"none"}});
  const cohortA = await db.cohort.create({data:{name:"合成R05本期",templateId:template.id,startDate:"2026-12-01",endDate:"2026-12-20"}});
  const cohortB = await db.cohort.create({data:{name:"合成R05他期",templateId:template.id,startDate:"2026-12-02",endDate:"2026-12-22"}});
  const {id:_,createdAt:__,updatedAt:___,...profileFixture}=await db.teacherProfile.findFirstOrThrow();
  const make = async (code, cohort, round=1, project="双语故事", name=code) => {
    const p=await db.teacherProfile.create({data:{...profileFixture,candidateCode:code,name,project,stage:"职前培训中",finalDecisionStatus:"待定",pendingTransferProject:"",trainingRound:round,cohortId:cohort.id,drawOrder:null,drawGroup:"素养综合组"}});
    await db.preServiceEnrollment.create({data:{uniqueKey:`${p.id}_${cohort.id}_${round}`,teacherId:p.id,cohortId:cohort.id,round,status:cohort.status==="已结营"?"完成":"已入营"}});
    return p;
  };
  const p = await make("r05-active",cohortA);
  const row = (t,c,extra={}) => ({候选人编号:t.candidateCode,姓名:t.name,抽中选项:3,报考项目:t.project,...(c?{职前批次:c.name}:{}),...extra});
  const judge = (t,c,extra={}) => row(t,c,{评委:"合成评委",教学内容:"合格",教学形式:"优秀",教学状态:"合格",结果:"通过",...extra});
  const post = (actor,importType,rows,options) => actor("import","POST",{importType,rows,options});
  const unchanged = (t) => db.teacherProfile.findUniqueOrThrow({where:{id:t.id}});
  const wrong = await post(training,"draw",[row(p,cohortB)]);
  const wrongMissing = await post(training,"draw",[row(p,null)]);
  assert.deepEqual([wrong.inserted,wrongMissing.inserted],[0,0],"错期编号或无期次都不得修改顺位");
  assert.equal((await unchanged(p)).drawOrder,null);
  assert.deepEqual(wrong.reviewRows,[1]);
  assert.equal(wrong.reviewDetails[0].row,1);
  assert.match(wrong.reviewDetails[0].reason,/核对/);
  assert.ok(!wrong.reviewDetails[0].reason.includes(p.name));
  const b = await make("r05-second",cohortA,2);
  const ambiguousDraw = await post(training,"draw",[row(b,cohortA)]);
  const ambiguousJudge = await post(training,"judge",[judge(b,cohortA)]);
  assert.deepEqual([ambiguousDraw.inserted,ambiguousJudge.inserted],[0,0],"不推定旧表属于本轮");
  assert.deepEqual(ambiguousJudge.reviewRows,[1]);
  assert.equal((await post(training,"draw",[row(p,cohortA)])).inserted,1);
  assert.equal((await post(training,"draw",[row(p,cohortA)])).skipped,1);
  const firstVersion = await unchanged(p);
  const noResult = await post(training,"judge",[
    judge(p,cohortA,{结果:undefined,等级:"A"}),
    judge(p,cohortA,{结果:"  ",教学状态:"不合格",教学内容:"不合格"}),
    judge(p,cohortA,{结果:"待确认是否通过"}),
    judge(p,cohortA,{结果:["通过"]}),
    judge(p,cohortA,{结果:"通过",结果_1:"不通过"}),
  ]);
  assert.equal(noResult.inserted,0);
  assert.deepEqual(noResult.reviewRows,[1,2,3,4,5]);
  assert.ok(noResult.reviewDetails.every(d=>d.reason.includes("结果")));
  assert.equal(await db.finalExamRecord.count({where:{teacherId:p.id}}),0);
  assert.deepEqual(await unchanged(p),firstVersion);
  assert.equal((await post(training,"judge",[judge(p,cohortA)])).inserted,1);
  const stored = await db.finalExamRecord.findFirstOrThrow({where:{teacherId:p.id}});
  assert.equal(stored.result,"通过");
  assert.equal(stored.grade,"","不能根据三项评分代填等级");
  assert.equal((await post(training,"judge",[judge(p,cohortA)])).skipped,1);
  const concurrent = judge(p,cohortA,{评委:"合成并发评委"});
  const contenders = await Promise.all([post(training,"judge",[concurrent]),post(training,"judge",[concurrent])]);
  assert.equal(contenders.reduce((sum,x)=>sum+x.inserted,0),1);
  assert.equal(await db.finalExamRecord.count({where:{teacherId:p.id,judgeName:concurrent.评委}}),1);
  assert.equal((await post(training,"draw",[row(b,cohortA,{轮次:2})])).inserted,1);
  assert.equal((await post(training,"judge",[judge(b,cohortA,{轮次:2})])).inserted,1);
  const h = await make("r05-old",archive);
  assert.equal((await post(training,"draw",[row(h,archive)])).inserted,1);
  assert.equal((await post(training,"judge",[judge(h,archive)],{allowHistoricalJudge:true})).inserted,1);
  const mixed = await post(training,"judge",[
    judge(h,archive,{评委:"缺结论",结果:null}),
    judge(h,archive,{评委:"明确未通过",等级:"B",结果:"未通过"}),
    judge(h,archive,{评委:"建议转岗",结果:"建议跨项目转岗"}),
  ],{allowHistoricalJudge:true});
  assert.deepEqual([mixed.inserted,mixed.reviewRows],[2,[1]]);
  const decisions = await db.finalExamRecord.findMany({where:{teacherId:h.id},select:{judgeName:true,result:true}});
  assert.deepEqual(Object.fromEntries(decisions.map(r=>[r.judgeName,r.result])),
    {"合成评委":"通过","明确未通过":"不通过","建议转岗":"跨项目转岗推荐"});
  assert.equal((await unchanged(h)).finalDecisionStatus,"待定");
  const duplicateSame1 = await make("r05-name1",cohortA,1,"双语故事","合成同名");
  const duplicateSame2 = await make("r05-name2",cohortA,1,"双语故事","合成同名");
  assert.equal((await post(training,"draw",[{姓名:"合成同名",职前批次:cohortA.name,序号:5}])).inserted,0);
  assert.equal((await unchanged(duplicateSame1)).drawOrder,null);
  assert.equal((await unchanged(duplicateSame2)).drawOrder,null);
  const otherProject = await make("r05-other",cohortA,1,"科学素养");
  assert.equal((await post(training,"draw",[row(otherProject,cohortA,{报考项目:"双语故事"})])).inserted,0);
  const locked = await make("r05-locked",cohortB);
  await db.cohort.update({where:{id:cohortB.id},data:{drawLocked:true}});
  assert.equal((await post(training,"draw",[row(locked,cohortB)])).inserted,0);
  assert.equal((await unchanged(locked)).drawOrder,null);
  const unregistered = {name:"尚未入营",candidateCode:"r05-no-profile",project:"双语故事"};
  assert.equal((await post(training,"draw",[row(unregistered,cohortA)])).inserted,0);
  assert.equal(await db.teacherProfile.count({where:{candidateCode:unregistered.candidateCode}}),0);
  const archiveNew = {name:"历史档案待补",candidateCode:"r05-archive-creation",project:"双语故事"};
  assert.equal((await post(training,"draw",[row(archiveNew,archive)])).inserted,1);
  const config = await db.systemConfig.findUniqueOrThrow({where:{id:"default"}});
  const roles = JSON.parse(config.rolePermissionsJson || "{}");
  await db.systemConfig.update({where:{id:"default"},data:{rolePermissionsJson:JSON.stringify({...roles,trainer:["draw_final_exam"]})}});
  const scoped = await session("lizhuang");
  assert.equal((await post(scoped,"draw",[row(otherProject,cohortA)])).inserted,0);
  assert.equal((await post(scoped,"judge",[judge(otherProject,cohortA)])).inserted,0);
  assert.equal((await unchanged(otherProject)).drawOrder,null);
  await db.systemConfig.update({where:{id:"default"},data:{rolePermissionsJson:config.rolePermissionsJson}});
  console.log("PASS R05 批量抽签和评分不跨期跨轮跨项目，保留明确历史补录");
}
