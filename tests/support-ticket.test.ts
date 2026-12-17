import test from "node:test";
import assert from "node:assert/strict";
import { appendSupportSupplement, nextSupportTicketVersion, supportDeskHref, supportTicketTaskState, teacherSupportHref, teacherTicketView, hasTeacherReply, isAnsweredClosure, keepReply, repeatsPriorReply, sharedRequest, supportRequestFingerprint, supportRequestPayload, ticketStatusLabel } from "../src/lib/support-ticket";

test("只认给新师的可见文字，不把类型转换、空白和不可见控制符当作回复", () => {
  for (const value of [null, undefined, 0, true, [], {}, "", " \n\t　", "\u2800", "\u0301", "\u200b\u2060\u00ad\ufe0f\0"]) {
    assert.equal(hasTeacherReply(value), false);
  }
  for (const value of [" 明天一起备课 ", "收到\n请联系我", "👍"]) assert.equal(hasTeacherReply(value), true);
});

test("跟进与结案分开，未回复的历史结案显示等待回复", () => {
  const ticket = { status: "已解决", replyToTeacher: "稍后带你练习" };
  assert.equal(isAnsweredClosure(ticket), true);
  assert.equal(isAnsweredClosure({ ...ticket, status: "跟进中" }), false);
  const legacy = { ...ticket, replyToTeacher: "\u200b " };
  assert.equal(isAnsweredClosure(legacy), false);
  assert.equal(ticketStatusLabel(legacy), "等待回复");
  assert.equal(ticketStatusLabel(ticket), "已解决");
});

test("重开保留多行公开对话，内部备注不外发，分享原求助不附带历次答复", () => {
  const t = { content: "原求助", replyToTeacher: "第一行\r\n第二行", handlerNote: "内部备注" };
  const first = keepReply(t);
  assert.ok(first.includes("第一行") && first.includes("第二行") && !first.includes(t.handlerNote));
  assert.equal(repeatsPriorReply(first, " 第一行\u200b 第 二行 "), true);
  assert.equal(repeatsPriorReply(first, "这次请先试试新方案"), false);
  const second = keepReply({ content: first + "\n后续困难", replyToTeacher: "改用另一种方式" });
  assert.equal(sharedRequest(second), t.content);
  assert.equal(repeatsPriorReply(second, "改用另一种方式"), true);
  assert.equal(keepReply({ content: second, replyToTeacher: "" }), second);
});

test("一次发送的指纹绑定规范化正文和保密选项，不受公开回复、跟进和历史影响", () => {
  const request = {category:" 通勤压力 ",content:"  需要商量\u3000\n",hideFromMentor:false,isAnonymous:true};
  const payload = supportRequestPayload(request);
  assert.deepEqual(payload,{category:"通勤压力",content:"需要商量",hideFromMentor:false,isAnonymous:true});
  assert.equal(supportRequestFingerprint(request),supportRequestFingerprint(payload));
  assert.equal(supportRequestFingerprint(Object.assign({},payload,{handlerNote:"内部处理"})),supportRequestFingerprint(payload));
  assert.notEqual(supportRequestFingerprint({...payload,content:"希望换一个时间"}),supportRequestFingerprint(payload));
  assert.notEqual(supportRequestFingerprint({...payload,hideFromMentor:true}),supportRequestFingerprint(payload));
  assert.notEqual(supportRequestFingerprint({...payload,isAnonymous:false}),supportRequestFingerprint(payload));
});

test("解决按当前公开回复判断，补充在共享视图截断且可安全打开对应工单", () => {
  assert.equal(supportTicketTaskState({status:"已解决",replyToTeacher:""}),"needs_reply");
  assert.equal(supportTicketTaskState({status:"跟进中",replyToTeacher:"收到"}),"answered");
  assert.equal(supportTicketTaskState({status:"已解决",replyToTeacher:"收到"}),"closed");
  const bare = {content:"原求助",replyToTeacher:""};
  assert.equal(sharedRequest(appendSupportSupplement(bare,"不可分享的补充")),"原求助");
  const replied = appendSupportSupplement({...bare,replyToTeacher:"原回复"},"不可分享的补充");
  assert.equal(sharedRequest(replied),"原求助");
  assert.equal(repeatsPriorReply(replied,"原回复"),true);
  assert.equal(sharedRequest("原求助\n2026-12-15 新师补充：本人的回访"),"原求助");
  assert.equal(supportDeskHref("a/b?"),"/support?ticket=a%2Fb%3F");
  assert.equal(teacherSupportHref("a/b?"),"/my-growth?ticket=a%2Fb%3F");
  const now = new Date(Date.now()+1000);
  assert.equal(nextSupportTicketVersion(now).getTime(),now.getTime()+1);
  const visible = teacherTicketView({
    ...{id:"t", teacherId:"mine", category:"其他",content:replied, hideFromMentor:true,isAnonymous:true,
      status:"待跟进",replyToTeacher:"",resolvedAt:null,createdAt:now,updatedAt:now,
      handlerName:"某支持人员",handlerNote:"内部协助详情",internalKey:"synthetic"},
  });
  assert.equal(visible.handlerName,"");
  assert.equal(visible.handlerNote,"");
  assert.ok(!("internalKey" in visible));
});
