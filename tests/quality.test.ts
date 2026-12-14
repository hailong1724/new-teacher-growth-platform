import assert from "node:assert/strict";
import test from "node:test";
import { qualityCheck, complaintStatus } from "../src/lib/quality";

const zero={period:"2026-12",teachingComplaints:0,serviceComplaints:0};
const date="2027-01-02", start="2026-10-20";
test("两项明确填零、部分漏填、缺月报和未入职分别判断",()=>{
  assert.equal(complaintStatus().label,"缺月报");
  assert.equal(complaintStatus({...zero,serviceComplaints:null}).label,"客诉漏填");
  assert.equal(qualityCheck([zero],start,null,date).needsReview,false);
  assert.equal(qualityCheck([zero],date,null,date).needsReview,true);
  assert.equal(qualityCheck([{...zero,period:"2026-11"}],start,null,date).label,"缺月报");
});
test("初审跨年，经理跨月复核和锁定后均保留初审月份，后来客诉截止锁定月",()=>{
  const initial=qualityCheck([zero],start,null,date);
  assert.equal(initial.period,"2026-12");
  const review={status:"待复核",reviewHistoryJson:JSON.stringify([{quality:initial}])};
  const reports=[zero,...["2027-01","2027-02","2027-03"].map(period=>({...zero,period,teachingComplaints:1,serviceComplaints:null}))];
  const check=qualityCheck(reports,start,review,"2027-02-20");
  assert.equal(check.period,"2026-12");
  assert.equal(check.needsReview,true);
  assert.deepEqual(check.later,["2027-01","2027-02"]);
  assert.deepEqual(qualityCheck(reports,start,{...review,status:"已锁定",approvedAt:"2027-02-20"},"2027-04-01"),check);
});
