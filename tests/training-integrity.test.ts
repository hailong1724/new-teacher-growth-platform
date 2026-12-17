import test from "node:test";
import assert from "node:assert/strict";
import { attendanceDate, participationLabel, correctionBlock } from "../src/lib/camp-attendance";
import { activeAssignmentScope } from "../src/lib/preservice-trainer";

const camp = {startDate:"2026-12-30",endDate:"2027-01-03"};
test("岗前本人只认明确日程，不把越界、重复或不明日期当成可签到日", () => {
  const schedule = [{dayKey:"day1",dateLabel:"Day1"},{dayKey:"day3"},{dayKey:"day6"}];
  assert.equal(attendanceDate(camp,schedule,"day1"),camp.startDate);
  assert.equal(attendanceDate(camp,schedule,"day3"),"2027-01-01");
  assert.equal(attendanceDate(camp,schedule,"day6"),null);
  assert.equal(attendanceDate(camp,[...schedule,{dayKey:"x",dateLabel:camp.startDate}],"day1"),null);
  assert.equal(attendanceDate(camp,[{dayKey:"day1",dateLabel:"2027-01-02"}],"day1"),"2027-01-02");
  assert.equal(attendanceDate(camp,[{dayKey:"day1",dateLabel:"2026-12-33"}],"day1"),null);
  assert.equal(attendanceDate(camp,[{dayKey:"day1"},{dayKey:"day1"}],"day1"),null);
});
test("预排、实际参训、入职三个事实不能相互替代", () => {
  const p = (signed:boolean,stage="待入职",onboard:string|null=null) =>
    participationLabel(onboard,stage,"2026-12-30",{day1:signed?"已签到":"待签到"},false,false);
  assert.equal(p(false),"待入职 · 仅预排");
  assert.equal(p(true),"待入职 · 已有参训记录");
  assert.equal(p(true,"岗前培训中","2026-12-28"),"已入职 · 已有参训记录");
  assert.match(p(true,"岗前培训中","2099-01-10"),/待核对/);
});
test("冲正不能让已兑换者透支、跌破指导资格", () => {
  assert.ok(correctionBlock(4,[{itemKey:"gift",totalCost:5}]));
  assert.ok(correctionBlock(89,[{itemKey:"yue_1v1",totalCost:30}]));
  assert.equal(correctionBlock(90,[{itemKey:"yue_1v1",totalCost:30}]),"");
});
test("结营只开放未办查询，不恢复原在训安排或已改期、转岗、错绑记录", () => {
  const e = {id:"1",uniqueKey:"t_c_1",teacherId:"t",cohortId:"c",round:1,status:"已入营",
    cohort:{status:"已结营"},teacher:{id:"t",stage:"职前培训中",cohortId:"c",trainingRound:1,
      project:"师训项目",classRole:"班主任",admissionGate:"trainer",pendingTransferProject:""}};
  assert.equal(activeAssignmentScope(e),null);
  assert.equal(activeAssignmentScope(e,true)?.enrollmentId,"1");
  for (const edit of [{id:"other"},{trainingRound:2},{cohortId:"new"},{pendingTransferProject:"B"},{stage:"待入职"}])
    assert.equal(activeAssignmentScope({...e,teacher:{...e.teacher,...edit}},true),null);
});
