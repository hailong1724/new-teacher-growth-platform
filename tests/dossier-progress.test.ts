import assert from "node:assert/strict";
import test from "node:test";
import { dossierProgress, dossierStartLabel } from "../src/lib/dossier-progress";

const base = {
  stage: "待总监审批",
  terminalDossier: {
    status: "current" as const, round: 2, cohortName: "测试营", marks: [],
    conclusion: { decision: "通过", date: "2026-06-03" }, conclusionUnverified: false,
    points: 0, subjectTestScore: null,
  },
};
test("档案进度：正式终试与录用审批是两件事，不能只凭后续阶段补结论", () => {
  const rows = dossierProgress(base)!;
  assert.deepEqual(rows.map(s => [s.label, s.state]), [["终试通过", "done"], ["待总监审批", "current"], ["尚未开始", "idle"], ["尚未开始", "idle"]]);
  assert.equal(dossierProgress({ ...base, stage: "待入职" })![1].label, "待核对");
  assert.equal(dossierProgress({ ...base, stage: "待入职", admissionGate: "approved" })![1].state, "done");
  assert.equal(dossierProgress({ ...base, stage: "待人力核验", admissionGate: "approved" })![1].label, "待人力核验");
});
test("档案进度：没有查看权限不返回节点，归属/评分不清不能产生通过标记", () => {
  assert.equal(dossierProgress({ stage: "独立阶段" }), null);
  assert.equal(dossierProgress({ ...base, terminalDossier: { status: "unverified" } })![0].label, "待核对");
  const missing = { ...base.terminalDossier, conclusion: null };
  assert.equal(dossierProgress({ ...base, terminalDossier: missing })![0].label, "结论未记录");
  assert.equal(dossierProgress({ ...base, terminalDossier: { ...missing, conclusionUnverified: true } })![0].label, "待核对");
  assert.equal(dossierProgress({ ...base, stage:"二培待分班", terminalDossier: { ...missing, conclusion: { decision: "二培", date:"" } } })![0].state, "current");
});
test("档案进度：预约不等于培训，过往岗前记录不等于结营；离职、未知或放弃不推算当前关卡", () => {
  const booked = dossierProgress({ ...base, stage:"待入职", hasActiveCamp: true })!;
  assert.equal(booked[2].label, "有营期记录");
  assert.equal(booked[2].state, "idle");
  assert.equal(dossierProgress({ ...base, stage: "岗前培训中" })![2].state, "current");
  const working = dossierProgress({ ...base, stage: "项目试用期", onboardingSummary: {} })!;
  assert.equal(working[2].state, "idle");
  assert.equal(working[3].label, "项目试用期");
  for (const stage of ["常规离职", "已放弃入职", "未知"]) {
    const rows = dossierProgress({ ...base, stage, admissionGate:"approved" })!;
    assert.equal(rows.some(s => s.state === "current"), false);
    assert.notEqual(rows[1].state, "done");
  }
});

test("档案入职：缺日期不等于尚未入职，也不从项目阶段推算入职时间", () => {
  const label = (stage: string, onboardDate: string | null = null) =>
    dossierStartLabel({ stage, onboardDate }, "2026-12-16");
  assert.equal(label("待总监审批"), "尚未入职");
  assert.equal(label("项目试用期", "2026-06-07"), "入职：2026-06-07");
  assert.equal(label("项目试用期"), "入职日期待核对");
  assert.equal(label("常规离职"), "入职日期待核对");
  assert.equal(label("岗前培训中", "2026-02-30"), "入职日期待核对");
  assert.equal(label("独立阶段", "2027-01-15"), "入职日期待核对");
});
