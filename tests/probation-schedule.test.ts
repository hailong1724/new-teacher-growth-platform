import test from "node:test";
import assert from "node:assert/strict";
import { businessDate } from "../src/lib/retention";
import { teacherReviewProgress, isMentorProbationDue, probationReviewVersion, probationSubmissionWindow, shiftProbationDate } from "../src/lib/probation-schedule";

const extension = { status:"延期观察中", extendUntil:"2026-12-31", round:2 };

test("观察覆盖截止日，跨年时按北京时间次日零点开放", () => {
  for (const iso of ["2026-12-30T15:59:59.999Z", "2026-12-30T16:00:00.000Z","2026-12-31T15:59:59.999Z"]) {
    const now = businessDate(new Date(iso));
    assert.equal(probationSubmissionWindow(extension,now).state,"waiting",iso);
    assert.equal(isMentorProbationDue(extension,now),false);
  }
  const atMidnight = businessDate(new Date("2026-12-31T16:00:00.000Z"));
  assert.equal(atMidnight,"2027-01-01");
  assert.deepEqual(probationSubmissionWindow(extension,atMidnight),{state:"open",start:"2027-01-01"});
  assert.equal(isMentorProbationDue(extension,atMidnight),true);
});

test("缺失或非法日期的历史延期不可自动成为待办", () => {
  for (const extendUntil of [undefined,null,"","2026-02-29","2026-12-1","2026-12-01T00:00:00Z","9999-12-31"]) {
    const r={...extension,extendUntil};
    assert.equal(probationSubmissionWindow(r,"2027-01-02").state,"check_date");
    assert.equal(isMentorProbationDue(r,"2027-01-02"),false);
  }
});

test("普通退回和首次评估不受延期日期限制，已锁定与待复核不进导师待办", () => {
  for (const status of ["草稿","已退回重评"]) {
    const r={...extension,status};
    assert.equal(probationSubmissionWindow(r,"2026-12-25").state,"open");
    assert.equal(isMentorProbationDue(r,"2026-12-25"),true);
  }
  assert.equal(isMentorProbationDue(null,"2026-12-25"),true);
  for (const status of ["待复核","已锁定","待主管审批"]) {
    assert.equal(isMentorProbationDue({...extension,status},"2027-01-02"),false);
  }
  assert.notEqual(probationReviewVersion(extension),probationReviewVersion({...extension,round:3}));
  assert.notEqual(probationReviewVersion(extension),probationReviewVersion({...extension,extendUntil:null}));
});

test("延期按日历日计算，跨闰日、月界和夏令时所在日期不偏移", () => {
  assert.equal(shiftProbationDate("2028-02-22",7),"2028-02-29");
  assert.equal(shiftProbationDate("2027-03-07",7),"2027-03-14");
  assert.equal(shiftProbationDate("2027-10-29",7),"2027-11-05");
  assert.equal(shiftProbationDate("2026-12-31",30),"2027-01-30");
  for(const count of [NaN,Infinity,7.5,100_000_000]) assert.equal(shiftProbationDate("2026-12-31",count),null);
});

test("新师看到实际负责的下一步，未确认的延期和已过期的日期不再误导", () => {
  const progress = (status: string, now = "2026-12-30") =>
    teacherReviewProgress({...extension, status}, "项目试用期", now);
  assert.doesNotMatch(progress("待复核"), /2026|观察至/);
  assert.match(progress("待主管审批"), /项目主管/);
  assert.match(progress("已退回重评"), /导师需要补充/);
  assert.match(progress("延期观察中","2026-12-31"), /2027-01-01/);
  assert.match(progress("延期观察中","2027-01-01"), /观察期已结束/);
  assert.doesNotMatch(progress("已锁定"), /通过|已锁定/);
  assert.match(teacherReviewProgress({status:"已锁定"},"独立阶段","2027-01-01"), /已通过/);
});
