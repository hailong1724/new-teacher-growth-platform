import test from "node:test";
import assert from "node:assert/strict";
import { captureBackground, graduationYear } from "../src/lib/hire-background";
import { cohortComparison } from "../src/lib/cohort-comparison";

const today="2026-12-13";
const profile={majorCategory:"甲类",schoolTag:"待补录",graduationYear:2026};
const approved={status:"已锁定",supervisorDecision:"同意转正",approvedAt:"2026-02-01",isExcellent:true};
function member(first:boolean) {
  return {onboardDate:"2026-01-01",stage:first?"短期离职":"独立阶段",
    churnRecord:first?{leaveDate:"2026-03-31"}:null,
    careerEvents:[{project:"A",hireMajor:first?"甲类":"乙类",hireSchool:null,graduateStatus:"往届"}],
    probationReview:{...approved,isExcellent:first}};
}

test("入职背景需单独核实，拒绝过时档案与非法身份，毕业年不推断应届",()=>{
  assert.equal(graduationYear(""),0);
  assert.equal(graduationYear("2026"),2026);
  assert.equal(captureBackground(profile,{})?.hireMajor,null);
  assert.equal(captureBackground(profile,{graduateStatus:"未确认"}) ,null);
  assert.equal(captureBackground(profile,{verifiedBackground:{...profile,graduationYear:2025}}),null);
  assert.deepEqual(captureBackground(profile,{verifiedBackground:profile}),{
    hireMajor:"甲类",hireSchool:null,hireGraduationYear:2026,graduateStatus:null});
});

test("短离与审批优秀使用独立分母，同人可转正后再离职，组合与缺失单列",()=>{
  const list=Array.from({length:10},(_,i)=>member(i<5));
  const report=cohortComparison([...list,{...member(true),careerEvents:[],probationReview:null}],today);
  assert.equal(report.noHire,1);
  assert.equal(report.exits.size,11);
  assert.equal(report.awards.size,10);
  assert.equal(report.exits.axes[0].missing,1);
  for(const group of [report.exits,report.awards]) {
    assert.equal(group.axes[2].rows.length,0);
    assert.equal(group.axes[1].rows.length,0);
    assert.equal(group.axes[3].rows.length,2);
    const row=group.axes[0].rows.find(r=>r.label==="甲类")!;
    assert.deepEqual([row.hits,row.total,row.restHits,row.rest,row.gap],[5,5,0,5,100]);
  }
  assert.equal(cohortComparison(list.slice(1),today).exits.axes[0].rows.length,0);
  assert.equal(cohortComparison(list,today,"B").unmatched,10);
});

test("日期异常、审批解锁、未满期及离职后审批都不补成反例",()=>{
  const report=cohortComparison([{...member(true),churnRecord:null,probationReview:null},
    {...member(true),probationReview:{...approved,status:"待主管审批"}},
    {...member(false),onboardDate:"2026-12-01"},
    {...member(true),probationReview:{...approved,approvedAt:"2026-04-01"}}],today);
  assert.deepEqual([report.unknown,report.pending,report.exits.size,report.awards.size],[1,1,2,0]);
});

test("比例差在原始人数相除后统一取整",()=>{
  const list=Array.from({length:12},(_,i)=>member(i<6));
  list.forEach((t,i)=>{t.probationReview.isExcellent=[0,1,6].includes(i);});
  const rows=cohortComparison(list,today).awards.axes[0].rows;
  assert.deepEqual(rows.map(r=>r.gap).sort((a,b)=>a-b),[-16.7,16.7]);
});
