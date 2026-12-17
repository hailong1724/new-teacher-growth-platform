import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";

export function supportAttempt(body) {
  const payload = JSON.stringify([
    String(body.category || "其他困惑").trim(), String(body.content || "").trim(),
    body.hideFromMentor !== false, Boolean(body.isAnonymous),
  ]);
  return { ...body, idempotencyKey: randomUUID() + "." + createHash("sha256").update(payload).digest("hex") };
}

export async function verifyUxRepair({ db, session, admin, learner, director }) {
  const groupA = await db.cohort.findFirstOrThrow();
  const groupB = await db.cohort.create({ data:{name: "合成导入归属乙", startDate:"2026-12-01",endDate:"2026-12-31"} });
  const candidate = (key, extra={}) => ({候选人编号:"UX-"+key,姓名:"合成候选"+key,...extra});
  const six = [
    candidate("SELECTED"),
    candidate("CONFLICT", {职前批次: groupA.name}),
    candidate("EXPLICIT", {期次: groupB.name}),
    candidate("DOUBLE", {批次:groupA.name,期次:groupB.name}),
  ];
  const post = (rows, extra, actor=admin, expected=200) => actor("import","POST",{importType:"candidates",rows,...extra},expected);
  const get = key => db.teacherProfile.findUnique({where:{candidateCode:"UX-"+key}});
  const selected = {options:{cohortName:groupB.name,cohortId:groupB.id},candidateCohortHints:[groupA.name, "", "", ""]};
  await post(six,selected,learner,403);
  await post([candidate("PENDING")],{candidateCohortHints:[]},admin,400);
  await post([candidate("RENAMED")],{options:{cohortName:groupA.name,cohortId:groupB.id}},admin,409);
  assert.equal(await get("RENAMED"),null);
  const data = await post(six,selected);
  assert.equal(data.inserted,2);
  assert.deepEqual(data.reviewRows,[2,4]);
  assert.deepEqual(data.importedBatches,[{cohortName:groupB.name,count:2}]);
  for(const key of ["SELECTED","EXPLICIT"]) assert.equal((await get(key)).cohortId,groupB.id);
  for(const key of ["CONFLICT","DOUBLE"]) assert.equal(await get(key),null);
  const automatic = await post([
    candidate("PENDING"),
    candidate("ADVANCED-MISSING",{当前阶段:"已录用"}),
    candidate("FILENAME"),
    candidate("EXPLICIT-BEATS-FILENAME",{批次:groupB.name}),
  ],{candidateCohortHints:["","",groupA.name,groupA.name]});
  assert.equal(automatic.inserted,3);
  assert.deepEqual(automatic.reviewRows,[2]);
  assert.equal((await get("PENDING")).cohortId,null);
  assert.equal(await get("ADVANCED-MISSING"),null);
  assert.equal((await get("FILENAME")).cohortId,groupA.id);
  assert.equal((await get("EXPLICIT-BEATS-FILENAME")).cohortId,groupB.id);
  console.log("PASS 候选导入绑定实际期次：所选覆盖文件推测、表内冲突和缺期逐行拦截、实际归属回执、旧期次及越权拦截");

  const otherTeacher = await session("liuwenjing");
  const draft = supportAttempt({category:"首班紧张",content:"合成仅供防重检查-"+randomUUID(),isAnonymous:true});
  const create = (data, actor=learner, expected=[200,201]) => actor("support-tickets","POST",data,expected);
  const notices = () => db.notification.count({where:{eventType:"support_ticket"}});
  const noticesBefore = await notices();
  const results = await Promise.all([create(draft),create(draft)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,201]);
  const id = results[0].data.ticket.id;
  assert.equal(results[1].data.ticket.id,id);
  assert.equal(await db.teacherSupportTicket.count({where:{content:draft.content}}),1);
  assert.equal(await notices()-noticesBefore,4);
  await create({...draft,content:"不同正文"},learner,400);
  await create(draft,director,403);
  await director("support-tickets","PATCH",{id,status:"已解决",replyToTeacher:"合成回复",handlerNote:"仅内部证明"});
  const ack = await create(draft,learner,200);
  assert.deepEqual(ack,{ticket:{id}});
  assert.equal(await notices()-noticesBefore,4);
  const ownSecond = await create(draft,otherTeacher,201);
  assert.notEqual(ownSecond.ticket.id,id);
  assert.ok(!(await otherTeacher("support-tickets?mine=1")).tickets.some(t=>t.id===id));
  const fresh = await create(supportAttempt(draft),learner,201);
  assert.notEqual(fresh.ticket.id,id);
  assert.equal(await notices()-noticesBefore,12);
  console.log("PASS 私密求助同次并发和原样重试仅建单/通知一组，回复后最少回执、跨账号隔离、主动再次同文独立保存");

  const secondAdmin = await session("admin");
  await learner("rbac","GET",undefined,403);
  await learner("rbac","PATCH",{reset:true,revision:"synthetic"},403);
  const stored = await db.systemConfig.findUniqueOrThrow({where:{id:"default"}});
  const current = await admin("rbac");
  const role = "project_manager";
  const difference = (state, perm) => ({...state,[role]:state[role].includes(perm)
    ? state[role].filter(p=>p!==perm) : [...state[role],perm]});
  const auditWhere = { OR: [
    { summary: { startsWith: "更新了角色权限" } }, { summary: { startsWith: "将全部角色权限恢复为系统默认设置" } },
  ] };
  const relevantAudit = () => db.configAuditLog.count({where: auditWhere});
  const logBefore = await relevantAudit();
  try {
    const saved = await admin("rbac","PATCH",{revision:current.revision,rolePermissions:difference(current.rolePermissions,"manage_teachers")});
    assert.notEqual(saved.revision,current.revision);
    await secondAdmin("rbac","PATCH",{revision:current.revision,rolePermissions:difference(current.rolePermissions,"view_analytics")},409);
    await secondAdmin("rbac","PATCH",{revision:current.revision,reset:true},409);
    await secondAdmin("rbac","PATCH",{reset:true},409);
    assert.equal((await admin("rbac")).revision,saved.revision);
    assert.equal(await relevantAudit(),logBefore+1);
    const savedAudit = await db.configAuditLog.findFirstOrThrow({ where: auditWhere, orderBy: { createdAt: "desc" } });
    const direction = saved.rolePermissions[role].includes("manage_teachers") ? "新增" : "移除";
    assert.ok(savedAudit.summary.includes("项目经理 " + direction + "：候选人建档"));
    assert.ok(!savedAudit.summary.includes("查看人才分析"));

    const changeA = {revision:saved.revision,rolePermissions:difference(saved.rolePermissions,"view_analytics")};
    const changeB = {revision:saved.revision,reset:true};
    const parallel = await Promise.all([
      admin("rbac","PATCH",changeA,[200,409]),
      secondAdmin("rbac","PATCH",changeB,[200,409]),
    ]);
    assert.deepEqual(parallel.map(result=>result.status).sort(),[200,409]);
    const afterRace = await secondAdmin("rbac");
    assert.equal(await relevantAudit(),logBefore+2);
    await db.$executeRawUnsafe(`CREATE TRIGGER "KT_UX_FAIL_RBAC_LOG" BEFORE INSERT ON "ConfigAuditLog"
      WHEN NEW."summary" LIKE '更新了角色权限%' BEGIN SELECT RAISE(ABORT, 'SYNTHETIC ROLLBACK'); END;`);
    try {
      await admin("rbac","PATCH",{revision:afterRace.revision,rolePermissions:difference(afterRace.rolePermissions,"view_analytics")},500);
      assert.deepEqual(await admin("rbac"),afterRace);
      assert.equal(await relevantAudit(),logBefore+2);
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER "KT_UX_FAIL_RBAC_LOG"');
    }
  } finally {
    await db.systemConfig.update({where:{id:"default"},data:{rolePermissionsJson:stored.rolePermissionsJson}});
  }
  console.log("PASS 双管理员保存/恢复版本冲突、新旧权限不覆盖、并发只有一个成功、审计失败权限回滚");

  const exportRequest = {action:"export_analytics",targetName:"合成导出审计",detail:"合成范围"};
  await learner("audit","POST",exportRequest,403);
  const query = {where:{action:"export_analytics",targetName:exportRequest.targetName}};
  await db.$executeRawUnsafe(`CREATE TRIGGER "KT_UX_FAIL_ANALYSIS_LOG" BEFORE INSERT ON "SensitiveAuditLog"
    WHEN NEW."action" = 'export_analytics' BEGIN SELECT RAISE(ABORT, 'SYNTHETIC NO ACK'); END;`);
  try {
    await director("audit","POST",exportRequest,500);
    assert.equal(await db.sensitiveAuditLog.count(query),0);
  } finally {
    await db.$executeRawUnsafe('DROP TRIGGER "KT_UX_FAIL_ANALYSIS_LOG"');
  }
  assert.equal((await director("audit","POST",exportRequest)).ok,true);
  assert.equal(await db.sensitiveAuditLog.count(query),1);
  console.log("PASS 分析导出审计失败不确认、日志真实落盘才确认、无权限不开放");

  const roster = (await director("teachers")).teachers.filter(t => t.cohortId && t.examEntry.eligible &&
    !["待入营", "二培待分班"].includes(t.stage));
  const first = roster[0];
  assert.ok(first);
  const cohort = await db.cohort.findUniqueOrThrow({ where: { id: first.cohortId } });
  const rows = roster.filter(t => t.cohortId === cohort.id && t.project === first.project && t.drawGroup === first.drawGroup);
  const request = {
    action: "export_final_exam", viewerId: (await director("auth/me")).user.id, targetId: cohort.id, targetName: cohort.name,
    project: first.project, group: first.drawGroup || "默认组",
    snapshot: JSON.stringify(rows.map(t => [t.id, t.trainingRound, t.updatedAt, t.examEntry.points,
      Boolean(t.blindReviewLocked), t.finalExams.filter(ex => ex.isCurrent).map(e => e.id).sort(),
    ]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)),
  };
  const examQuery = { where: { action: request.action, targetId: cohort.id } };
  const prior = await db.sensitiveAuditLog.count(examQuery);
  await learner("audit", "POST", request, 403);
  await director("audit", "POST", { ...request, snapshot: "[]" }, 409);
  await director("audit", "POST", { ...request, targetName: "过期批次" }, 409);
  await db.$executeRawUnsafe(`CREATE TRIGGER "KT_UX_FAIL_EXAM_LOG" BEFORE INSERT ON "SensitiveAuditLog"
    WHEN NEW."action" = 'export_final_exam' BEGIN SELECT RAISE(ABORT, 'SYNTHETIC NO ACK'); END;`);
  try {
    await director("audit", "POST", request, 500);
    assert.equal(await db.sensitiveAuditLog.count(examQuery), prior);
  } finally {
    await db.$executeRawUnsafe('DROP TRIGGER "KT_UX_FAIL_EXAM_LOG"');
  }
  assert.deepEqual(await director("audit", "POST", request), { ok: true, targetId: cohort.id, count: rows.length });
  assert.equal(await db.sensitiveAuditLog.count(examQuery), prior + 1);
  const logged = await db.sensitiveAuditLog.findFirstOrThrow({ ...examQuery, orderBy: { createdAt: "desc" } });
  assert.ok(logged.detail.includes("当前可见 " + rows.length + " 人") && !logged.detail.includes(first.id));
  console.log("PASS 终试导出核对当前可见期次、项目、考核组和评分；记录失败、越权或旧名单均不确认");
}
