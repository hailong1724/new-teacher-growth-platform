import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {supportAttempt} from "./ux-repair-flow.mjs";

// Called by the isolated dashboard runner; never as a standalone server/DB script.
export async function verifySupportTaskLoop({db,session,director,learner,admin,hr,supervisor}) {
  const other = await session("liuwenjing");
  const mentor = await session("liujiayi");
  assert.equal((await db.systemConfig.findUnique({where:{id:"default"}}))?.webhookEnabled ?? false,false);
  const noticeRows = linkUrl => db.notification.findMany({where:{eventType:"support_ticket",linkUrl}});
  const token = randomUUID();
  const text = "合成求助原文 "+token;
  const supplemental = "合成补充情况 "+token;
  const note = "仅合成处理人可见 "+token;
  const publicReply = "先陪你试着准备这节课。";
  const body = supportAttempt({category:"备课",content:text,isAnonymous:true});
  const first = (await learner("support-tickets","POST",body,201)).ticket;
  const replay = (await learner("support-tickets","POST",body,[200,201])).data.ticket;
  assert.equal(replay.id,first.id);
  assert.equal(await db.teacherSupportTicket.count({where:{id:first.id}}),1);
  const linkUrl="/support?ticket="+encodeURIComponent(first.id);
  const openingNotices=await noticeRows(linkUrl);
  assert.ok(openingNotices.length>0);
  assert.ok(openingNotices.every(row=>![text, token].some(value=>JSON.stringify(row).includes(value))));
  assert.equal(await db.notification.count({where:{eventType:"support_ticket",linkUrl,body:{contains:token}}}),0);
  const detail = "support-tickets?id="+encodeURIComponent(first.id);
  const mine = "support-tickets?mine=1&id="+encodeURIComponent(first.id);
  const missing = "support-tickets?mine=1&id="+encodeURIComponent("synthetic-missing-"+token);
  const own = async ()=>(await learner(mine)).ticket;
  const handler = async ()=> (await director(detail)).ticket;
  const patch=(actor,version,body,status=200)=>actor("support-tickets","PATCH",{id:first.id,updatedAt:version,...body},status);
  const follow=(actor,version,status)=>actor("support-tickets/supplement","POST",{id:first.id,updatedAt:version,note:supplemental},status);
  const firstView=await handler();
  assert.equal(firstView.id,first.id);
  assert.equal(firstView.teacherId,"");
  if (firstView.teacher) {
    assert.ok(!firstView.teacher.id && !firstView.teacher.project);
    assert.equal(firstView.teacher.name,"匿名新教师");
  }
  assert.equal((await hr(detail)).ticket.id,first.id);
  for (const name of ["yueyuanyuan", "mayuwei"]) {
    assert.equal((await (await session(name))(detail)).ticket.id,first.id);
  }
  const station = await director("notifications");
  assert.ok(station.todos.some(task => task.id === "todo-support-tickets" && task.linkUrl === "/support"));
  const directorNotice = openingNotices.find(row => row.targetRole === "director");
  assert.ok(station.notifications.some(item => item.id === directorNotice.id && item.linkUrl === linkUrl));
  const config = await db.systemConfig.findUniqueOrThrow({where:{id:"default"}});
  const rbac = await admin("rbac");
  try {
    await admin("rbac","PATCH",{revision:rbac.revision,rolePermissions:{
      ...rbac.rolePermissions, director:rbac.rolePermissions.director.filter(p=>p!=="handle_support_tickets"),
    }});
    assert.ok(!(await director("notifications")).notifications.some(n => n.eventType==="support_ticket"));
    await director("notifications","PATCH",{id:directorNotice.id},404);
    await director("notifications","PATCH",{markAll:true});
    assert.equal((await db.notification.findUniqueOrThrow({where:{id:directorNotice.id}})).readByIdsJson,directorNotice.readByIdsJson);
    await director(detail,"GET",undefined,403);
  } finally {
    await db.systemConfig.update({ where:{id:"default"}, data:{rolePermissionsJson:config.rolePermissionsJson} });
  }
  await mentor(detail,"GET",undefined,403);
  await admin(detail,"GET",undefined,403);
  await director(mine,"GET",undefined,403);
  const foreign=await other(mine,"GET",undefined,404);
  assert.deepEqual(foreign,await other(missing,"GET",undefined,404));
  await mentor(mine,"GET",undefined,403);
  await follow(other,firstView.updatedAt,404);
  await follow(mentor,firstView.updatedAt,403);
  await follow(admin,firstView.updatedAt,403);
  assert.equal((await own()).id,first.id);

  const internal=(await patch(director,firstView.updatedAt,{status:"跟进中",handlerNote:note})).ticket;
  assert.equal(internal.handlerNote,note);
  await patch(director,internal.updatedAt,{status:"已解决"},400);
  const replied=(await patch(hr,internal.updatedAt,{status:"跟进中",replyToTeacher:publicReply})).ticket;
  const repliedOwn=await own();
  assert.equal(repliedOwn.replyToTeacher,publicReply);
  assert.ok(!repliedOwn.handlerName && !repliedOwn.handlerNote);
  assert.ok(!JSON.stringify(repliedOwn).includes(note));

  const simultaneous = await Promise.all([
    follow(learner,replied.updatedAt,[200,409]), follow(learner,replied.updatedAt,[200,409]),
  ]);
  assert.deepEqual(simultaneous.map(result=>result.status).sort(),[200,409]);
  const pending=await own();
  assert.equal(pending.status,"待跟进");
  assert.equal(pending.replyToTeacher,"");
  assert.equal(pending.resolvedAt??null,null);
  assert.notEqual(pending.updatedAt,replied.updatedAt);
  // Public conversation may be rendered in a separate array or preserved in the existing thread.
  assert.ok(JSON.stringify(pending).includes(publicReply));
  assert.ok(JSON.stringify(pending).includes(supplemental));
  const snapshot=await db.teacherSupportTicket.findUniqueOrThrow({where:{id:first.id}});
  const followNotices=await noticeRows(linkUrl);
  assert.equal(followNotices.length,openingNotices.length * 2);
  const rolesFor = rows => rows.map(row=>row.targetRole).sort();
  assert.deepEqual(rolesFor(followNotices),rolesFor([...openingNotices,...openingNotices]));
  assert.ok(followNotices.every(row=>![text,supplemental,note,publicReply,token].some(value=>JSON.stringify(row).includes(value))));
  await follow(learner,replied.updatedAt,409);
  assert.deepEqual(await db.teacherSupportTicket.findUniqueOrThrow({where:{id:first.id}}),snapshot);
  assert.equal((await noticeRows(linkUrl)).length,followNotices.length);
  await patch(director,replied.updatedAt,{status:"已解决",replyToTeacher:publicReply},409);
  await director("support-tickets","PATCH",{id:first.id,status:"已解决",replyToTeacher:"另一条回应不能在没有核对版本时提交"},409);
  await patch(director,pending.updatedAt,{status:"已解决",handlerNote:note},400);
  await patch(director,pending.updatedAt,{status:"已解决",replyToTeacher:publicReply},400);
  const closed=(await patch(hr,pending.updatedAt,{status:"已解决",replyToTeacher:"这次按你补充的情况调整安排。"})).ticket;
  assert.equal(closed.status,"已解决");
  await follow(learner,closed.updatedAt,409);
  assert.equal((await own()).status,"已解决");

  const named = (await learner("support-tickets","POST",supportAttempt({
    category:"备课",content:"允许主管看到的原始合成情况 "+token,hideFromMentor:false,
  }),201)).ticket;
  const privateExtra = "只发给支持组的补充 "+token;
  const followShared = (await learner("support-tickets/supplement","POST",{
    id:named.id,updatedAt:named.updatedAt,note:privateExtra,
  })).ticket;
  assert.ok(followShared.content.includes(privateExtra));
  const fromProfile = (await supervisor("teachers/"+named.teacherId)).teacher.supportTickets.find(row=>row.id===named.id);
  assert.equal(fromProfile.content,named.content);
  assert.equal(fromProfile.handlerNote,"");
  assert.equal(fromProfile.replyToTeacher,"");
  const ownProfile = (await learner("teachers/"+named.teacherId)).teacher.supportTickets.find(row=>row.id===first.id);
  assert.equal(ownProfile.handlerName,"");
  assert.equal(ownProfile.handlerNote,"");
  assert.equal(ownProfile.replyToTeacher,"这次按你补充的情况调整安排。");

  const mixedRow=await db.user.findUniqueOrThrow({where:{username:"liuwenjing"}});
  const ownMixed=(await other("support-tickets","POST",supportAttempt({
    category:"备课",content:"合成兼岗本人求助 "+token,isAnonymous:true,
  }),201)).ticket;
  try {
    await db.user.update({where:{id:mixedRow.id},data:{rolesJson:JSON.stringify(["new_teacher","director"])}});
    assert.equal((await other(detail)).ticket.id,first.id);
    assert.equal((await other("support-tickets?mine=1&id="+encodeURIComponent(ownMixed.id))).ticket.id,ownMixed.id);
    assert.deepEqual(await other(mine,"GET",undefined,404), await other(missing,"GET",undefined,404));
  } finally {
    await db.user.update({where:{id:mixedRow.id},data:{rolesJson:mixedRow.rolesJson}});
  }
  console.log("PASS 求助闭环：精确工单范围、匿名和兼职隔离、待跟进补充、旧回复归档、过期拦截和脱敏通知");
}

