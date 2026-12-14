import assert from "node:assert/strict";
import test from "node:test";
import { computeGpiDeepAnalysis, discoverSignificantFactors, type TeacherAnalyticsInput } from "../src/lib/analytics-engine";

function group(name:string, stage:string, size:number, value=20):TeacherAnalyticsInput[] {
  return Array.from({length:size},(_,i)=>({
    id:name+stage+i, name, stage, project:"甲", schoolTag:"", education:"", majorCategory:name,
    isUngraduated:false, certStatus:"", channel:"", isLocal:true, mentorName:"", isExcellent:true,
    preService:null, finalExams:[], teachingMetrics:[],
    assessment:{gpiBaseScore:value, gpiStressScore:50,gpiWillpowerScore:50,gpiEmpathyScore:50,gpiLearningScore:50,
      gpiRecommendation:"比较推荐",gpiRiskLevel:"低",gpiRiskDetailsJson:"{}",
      gpiCompetencyJson:JSON.stringify({完整:value,稀疏:i===0?undefined:value}),gpiValuesJson:"{}"},
  }));
}

test("阶段探索剔除缺失资料，组内与对照各需五人，不将平局或单组列为发现",()=>{
  const a=group("甲类","常规离职",5), b=group("乙类","独立阶段",5);
  const missing=group("待补录","项目试用期",8);
  for (const list of [[...a,...b.slice(1),...missing],[...b,...a.slice(1)],b,
    [...b,...group("丙类","独立阶段",5)]]) {
    const result=discoverSignificantFactors(list,"all_onboarded");
    assert.deepEqual(result.riskSignals,[]);
    assert.deepEqual(result.strengthSignals,[]);
  }
  const result=discoverSignificantFactors([...a,...b,...missing],"all_onboarded");
  const row=result.riskSignals.find(s=>s.dimension1==="major_category" && !s.dimension2)!;
  assert.deepEqual([row.total,row.negativeCount,row.otherTotal,row.otherCount,row.gap],[5,5,5,0,100]);
  assert.equal(result.strengthSignals[0].regularized,5);
});

test("优秀标记不会导致离职者同时进入独立组，单项不足五人隐藏，真实零分保留",()=>{
  const a=group("甲","独立阶段",5,0), b=group("乙","短期离职",5,60);
  const report=computeGpiDeepAnalysis([...a,...b,...group("丙","项目试用期",1)]);
  assert.deepEqual([report.retainedCount,report.lostCount,report.probationCount],[5,5,1]);
  assert.equal(report.core[0].retainedAvg,0);
  assert.equal(report.core[0].probationAvg,null);
  assert.deepEqual(report.competencies.map(c=>c.dimension),["完整"]);
  assert.equal(report.topPredictors[0].diff,-60);
  assert.equal(report.topPredictors[0].lostN,5);
});

test("缺一组或样本不足时不返回分差和推荐",()=>{
  const a=group("甲","独立阶段",5);
  for(const list of [[],a,[...a,...group("乙","常规离职",4)]]) {
    const report=computeGpiDeepAnalysis(list);
    assert.deepEqual(report.core,[]);
    assert.deepEqual(report.competencies,[]);
    assert.deepEqual(report.topPredictors,[]);
  }
});
