import test from "node:test";
import assert from "node:assert/strict";
import {
  candidateAssessment, candidateBackground, candidateIdentities, importedAssessment, intakeStageError,
} from "../src/lib/candidate-intake";
import { parseBeisenGpiText } from "../src/lib/gpi-parser";
import { getTeacherRiskBadges } from "../src/lib/domain";

const date = (value: unknown) => String(value ?? "");
test("正式建档拒绝缺编号、同编号冲突和未核对的表内附件，不按姓名合并", () => {
  const ids = candidateIdentities([
    {姓名:"同名"}, {姓名:"合成甲", 编号:"A", candidateCode:"B"},
    {姓名:"合成乙", 候选人编号:"C"}, {姓名:"合成丙", 编号:" C "},
    {姓名:"合成丁", 编号:"D", gpiPdfKey:"未核对"},
    {姓名:"同名", candidateCode:"E"}, {姓名:"同名", 候选人编号:"F"},
    {姓名:"合成戊", name:"不一致",编号:"G"},
  ]);
  assert.deepEqual(ids.map(i => !!i.reason),[true,true,true,true,true,false,false,true]);
  assert.equal(ids[5].code,"E");
});

test("普通及往期资料均不能靠阶段、终试结论或录用节点直接入职", () => {
  for (const row of [
    {当前阶段:"待入职",批次状态:"已结营"}, {stage:"独立阶段"}, {终试结论:"通过"}, {录用节点:"approved"},
    {当前阶段:"待入营",阶段:"职前培训中"}, {入职日期:"2026-01-01"},
  ]) assert.ok(intakeStageError(row));
  assert.equal(intakeStageError({当前阶段:"职前培训中",批次状态:"已结营"}),"");
  assert.equal(intakeStageError({终试结论:"待定"}),"");
});

test("模板只填评语、复试官或上传原件，不补通过、推荐、低风险、零分和日期", () => {
  assert.equal(importedAssessment({姓名:"合成"},date),null);
  for (const item of [
    importedAssessment({初复试备注:"等待核对"},date),
    importedAssessment({复试官:"合成复试官"},date),
    candidateAssessment({interviewPdfName:"合成.pdf",interviewPdfKey:"合成"}),
  ]) {
    assert.ok(item);
    assert.deepEqual([item.firstSubjectPass,item.firstLearningPass,item.firstPersonalityPass,
      item.firstExpressionPass,item.firstCulturePass,item.firstServicePass],Array(6).fill(null));
    assert.deepEqual([item.secondContent,item.secondForm,item.secondState,item.firstInterviewer,
      item.firstInterviewDate,item.secondInterviewDate,item.gpiRiskLevel,item.gpiRecommendation],Array(8).fill(""));
    assert.deepEqual([item.gpiBaseScore,item.gpiStressScore,item.gpiWillpowerScore,
      item.gpiEmpathyScore,item.gpiLearningScore],Array(5).fill(null));
    assert.deepEqual(getTeacherRiskBadges({assessment:item, majorCategory:"待补录", stage:"待入营",
      onboardWeeks:0, hasCivilServicePlan:null, isUngraduated:false},"hr_lead",true),[]);
  }
});

test("模板、手建、后续补录：有分才记，保留真实零、明确未通过和已有观察", () => {
  const item = importedAssessment({初试功底通过:"否",初试学习通过:true,初试气质通过:"未评",
    复试内容:"不合格",GPI基础分:0,GPI抗压性:"0",GPI同理心:7.5,GPI意志力:"  ",测评推荐等级:"谨慎推荐"},date)!;
  assert.deepEqual([item.firstSubjectPass,item.firstLearningPass,item.firstPersonalityPass],[false,true,null]);
  assert.deepEqual([item.secondContent,item.gpiBaseScore,item.gpiWillpowerScore,item.gpiRecommendation],
    ["不合格",0,null,"谨慎推荐"]);
  const patched = candidateAssessment({firstInterviewNotes:"核对完毕"},item)!;
  assert.equal(patched.gpiStressScore,0);
  assert.equal(JSON.parse(patched.gpiCompetencyJson)["抗压性"],0);
  assert.equal(patched.firstSubjectPass,false);
  const cleared = candidateAssessment({gpiStressScore:null},patched)!;
  assert.equal(cleared.gpiStressScore,null);
  assert.equal(JSON.parse(cleared.gpiCompetencyJson)["抗压性"],undefined);
  assert.equal(cleared.gpiBaseScore,0);
  assert.equal(candidateAssessment({gpiLearningScore:"0"})?.gpiLearningScore,0);
  for (const value of ["非数字",false,-1,11,Infinity]) {
    assert.throws(() => candidateAssessment({gpiBaseScore:value}), /分数/);
  }
  assert.throws(() => importedAssessment({初试功底通过:"打分错误"},date), /初试功底/);
});

test("未提供年龄、考公意向或生源地不猜测；户籍不是生源地", () => {
  assert.deepEqual(candidateBackground({户籍:"北京"}), {age:0,isLocal:null,hasCivilServicePlan:null});
  assert.equal(candidateBackground({生源地:"外地"}).isLocal,false);
  assert.equal(candidateBackground({生源地:"本地"}).isLocal,true);
  assert.equal(candidateBackground({hasCivilServicePlan:"否"}).hasCivilServicePlan,false);
});

test("扫描件未识别、评级图例或矛盾文字不生成比较推荐与低风险", () => {
  for (const sample of ["", "强烈推荐 比较推荐 不推荐", "风险等级：高 风险等级：低"]) {
    const parsed = parseBeisenGpiText(sample);
    assert.deepEqual([parsed.recommendation,parsed.riskLevel],["",""]);
  }
  const actual = parseBeisenGpiText("推荐等级：比较推荐 心理风险等级：低 教师基础分：0");
  assert.deepEqual([actual.recommendation,actual.riskLevel,actual.baseScore],["比较推荐","低",0]);
});

