import test from "node:test";
import assert from "node:assert/strict";
import { nextPrompt, answersFor } from "../src/lib/adaptation";

const base:Parameters<typeof nextPrompt>[0]={
  project:"A",classRole:"主班",stage:"项目试用期",onboardDate:"2026-10-20",
  practiceEvents:[],adaptationResponses:[],supportTickets:[],
};
const event={project:"A",classRole:"主班",course:"体验课",kind:"首次持续带班",revision:1,
  id:"1",relatedId:"",category:"接替班",occurredOn:"2026-12-01",owner:"",dueDate:""};
const record={id:"a",triggerKey:"class:2026-12-01",answeredOn:"2026-12-02",answer:"跳过",topic:"",ticketId:""};

test("入职日为第一天，三天窗口过期不追发，未入职和离职不提问",()=>{
  const hire={...base,onboardDate:"2026-11-01"};
  assert.equal(nextPrompt(hire,"2026-11-02"),null);
  assert.ok(nextPrompt(hire,"2026-11-05")?.key.endsWith(":3"));
  assert.equal(nextPrompt(hire,"2026-11-06"),null);
  assert.ok(nextPrompt(hire,"2026-11-15")?.key.endsWith(":15"));
  for (const stage of ["待入职","已离职"]) assert.equal(nextPrompt({...hire,stage},"2026-11-15"),null);
  assert.equal(nextPrompt({...hire,onboardDate:null},"2026-11-15"),null);
});
test("同日独立课与接班合并，跳过不重复，带班满周另问一次",()=>{
  const t={...base,practiceEvents:[event,{...event,id:"2",kind:"首次独立授课",revision:2}]};
  assert.equal(nextPrompt(t,"2026-12-01"),null);
  assert.match(nextPrompt(t,"2026-12-02")!.title,/交接/);
  const skipped={...t,adaptationResponses:[record]};
  assert.equal(nextPrompt(skipped,"2026-12-03"),null);
  assert.match(nextPrompt(skipped,"2026-12-08")!.key,/:week$/);
  assert.equal(nextPrompt(skipped,"2026-12-11"),null);
});
test("撤销、异项目和异岗位不触发",()=>{
  for (const practiceEvents of [[event,{...event,id:"2",kind:"撤销",revision:2,relatedId:"1"}],
    [{...event,project:"B"}],[{...event,classRole:"助教"}]]) {
    assert.equal(nextPrompt({...base,practiceEvents},"2026-12-02"),null);
  }
});
test("仅本人记录的困难三天后复问，其他节点不覆盖，同日不追加",()=>{
  const t={...base,adaptationResponses:[{...record,answer:"有些吃力",topic:"导师支持"}]};
  assert.equal(nextPrompt(t,"2026-12-04"),null);
  t.adaptationResponses.unshift({...record,id:"b",triggerKey:"review:2",answeredOn:"2026-12-05"});
  assert.equal(nextPrompt(t,"2026-12-05"),null);
  const retry=nextPrompt(t,"2026-12-06")!;
  assert.equal(retry.key,"retry:a");
  assert.ok(answersFor(retry).includes("已缓解"));
  t.adaptationResponses.unshift({...record,id:"c",triggerKey:retry.key,answeredOn:"2026-12-06"});
  assert.equal(nextPrompt(t,"2026-12-09"),null);
});
test("工单结案优先于项目复查，观察后保留匿名方式，超期不补",()=>{
  const ticket={id:"t",category:"团队融入",isAnonymous:true,replyToTeacher:"已回复",status:"已解决",updatedAt:new Date("2026-12-01T18:00:00Z")};
  const t={...base,supportTickets:[ticket],practiceEvents:[{...event,kind:"复查"}]};
  assert.equal(nextPrompt(t,"2026-12-01")!.key,"review:1");
  const p=nextPrompt(t,"2026-12-02")!;
  assert.equal(p.ticketId,"t");
  assert.equal(nextPrompt(t,"2026-12-16"),null);
  const retry=nextPrompt({...t,adaptationResponses:[{...record,triggerKey:p.key,answer:"还需观察",topic:"团队融入"}]},"2026-12-05");
  assert.equal(retry?.anonymous,true);
  assert.equal(retry?.ticketId,"t");
});

test("空回复旧结案和跟进中的答复不发起结案复问，也不触发其后续追问",()=>{
  const t={id:"g",category:"团队融入",isAnonymous:true,updatedAt:new Date("2026-12-01T18:00:00Z")};
  const previous={...record,triggerKey:"reply:g:"+t.updatedAt.getTime(),answer:"还需观察",topic:"团队融入"};
  for (const ticket of [
    {...t,status:"已解决",replyToTeacher:"\u200b"},
    {...t,status:"跟进中",replyToTeacher:"已联系"},
  ]) {
    const profile={...base,supportTickets:[ticket]};
    assert.equal(nextPrompt(profile,"2026-12-02"),null);
    assert.equal(nextPrompt({...profile,adaptationResponses:[previous]},"2026-12-05"),null);
  }
});
