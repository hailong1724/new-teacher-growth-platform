import test from "node:test";
import assert from "node:assert/strict";
import { examEntry } from "../src/lib/exam-entry";

const record = {cohortId:"A", round:1, totalPoints:50, overrideReason:""};
const teacher = {
  cohortId:"A", trainingRound:1, cohort:{pointsThreshold:50, template:{passMode:"points"}},
  specialExamOverride:false, specialExamOverrideReason:"", preService:{totalPoints:80},
  enrollments:[record],
};

test("终试取本期本轮积分，达线含等号，免门槛期次不依赖积分", () => {
  const low = {...teacher,enrollments:[{...record,totalPoints:49}]};
  assert.deepEqual(examEntry(teacher),{eligible:true,points:50});
  assert.deepEqual(examEntry(low),{eligible:false,points:49});
  assert.ok(examEntry({...low,cohort:{pointsThreshold:50,template:{passMode:"none"}}}).eligible);
  assert.ok(!examEntry({...teacher,cohort:null}).eligible);
});
test("仅无任何报名记录的首轮旧档可回退到旧汇总", () => {
  assert.ok(examEntry({...teacher,enrollments:[]}).eligible);
  assert.ok(!examEntry({...teacher,trainingRound:2,enrollments:[]}).eligible);
  assert.ok(!examEntry({...teacher,trainingRound:2}).eligible);
  assert.ok(!examEntry({...teacher,cohortId:"B"}).eligible);
});
test("特批理由必须属于当前报名，调期、二培隔离旧特批", () => {
  const approved={...teacher,specialExamOverride:true,specialExamOverrideReason:"前期",
    enrollments:[{...record,totalPoints:0,overrideReason:"前期"}]};
  assert.ok(examEntry(approved).eligible);
  assert.ok(!examEntry({...approved,trainingRound:2,enrollments:[...approved.enrollments,
    {...record,round:2,totalPoints:0}]}).eligible);
  assert.ok(!examEntry({...approved,cohortId:"B",enrollments:[...approved.enrollments,
    {...record,cohortId:"B",totalPoints:0}]}).eligible);
});
