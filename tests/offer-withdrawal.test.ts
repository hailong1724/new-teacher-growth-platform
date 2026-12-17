import test from "node:test";
import assert from "node:assert/strict";
import {
  canRecordOfferWithdrawal, hasPendingOffer, isDedicatedCandidateAccount, unusedPrehireBooking, withdrawalReason,
} from "../src/lib/offer-withdrawal";

test("招聘专员与主管需现有办档权限，不因其他管理权开放放弃登记", () => {
  for(const role of ["hr_lead","hr_specialist"]) {
    assert.equal(canRecordOfferWithdrawal({role,permissions:["manage_teachers"]}),true);
    assert.equal(canRecordOfferWithdrawal({role,permissions:[]}),false);
  }
  for(const role of ["director","sys_admin","new_teacher","training_lead"]) {
    assert.equal(canRecordOfferWithdrawal({role,permissions:["manage_teachers"]}),false);
  }
  assert.equal(canRecordOfferWithdrawal(null),false);
});

test("放弃不能替代延期、录用事实核验或正式离职", () => {
  const row={stage:"待入职",onboardDate:null,admissionGate:"approved"};
  assert.equal(hasPendingOffer(row),true);
  assert.equal(hasPendingOffer({...row,onboardDate:"2026-12-15"}),false);
  assert.equal(hasPendingOffer({...row,onboardDate:undefined}),false);
  assert.equal(hasPendingOffer({...row,stage:"岗前培训中"}),false);
  assert.equal(hasPendingOffer({...row,admissionGate:"hr"}),false);
  for (const x of [null,1,[],{},"　\u200b","\u0301","字".repeat(301)]) assert.equal(withdrawalReason(x),null);
  assert.equal(withdrawalReason(" 本人确认不入职。 "), "本人确认不入职。");
});

test("只有可核对的空白预排能释放，不把请假、签到、关营及异常数据当成空档", () => {
  const row={status:"在营",hasPassCard:false,attendanceJson:'{"day1":"待签到"}',camp:{status:"进行中"}};
  assert.equal(unusedPrehireBooking(row),true);
  assert.equal(unusedPrehireBooking({...row,attendanceJson:"{}"}),true);
  assert.equal(unusedPrehireBooking({...row,hasPassCard:true}),false);
  assert.equal(unusedPrehireBooking({...row,camp:{status:"已结营"}}),false);
  for(const attendanceJson of ["[]","null","",'{','{"day1":"已签到"}','{"day1":"请假"}','{"day1":null}']) {
    assert.equal(unusedPrehireBooking({...row,attendanceJson}),false);
  }
});

test("只有专属新师账号可停用，兼岗、员工与无法确认身份的账号不变", () => {
  const person={role:"new_teacher",rolesJson:'["new_teacher"]',mentorProfileId:null};
  assert.equal(isDedicatedCandidateAccount(person),true);
  assert.equal(isDedicatedCandidateAccount({...person,rolesJson:"[]"}),true);
  assert.equal(isDedicatedCandidateAccount({...person,rolesJson:'["new_teacher","director"]'}),false);
  assert.equal(isDedicatedCandidateAccount({...person,role:"sys_admin"}),false);
  assert.equal(isDedicatedCandidateAccount({...person,mentorProfileId:"合成导师"}),false);
  assert.equal(isDedicatedCandidateAccount({...person,rolesJson:"null"}),false);
});
