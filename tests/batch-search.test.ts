import assert from "node:assert/strict";
import test from "node:test";
import { batchChanges, findPeriods, reflectionScope, rulesLocked, type Period } from "../src/app/preservice/cohort-filter";

const past: Period = {
  id: "old", name: "FY26Q1-第三期", startDate:"2025-06-23",endDate:"2025-06-25",
  projects:["宝贝素养", "科学素养"],businessLine:"综合",status:"已结营",
};
const now = { ...past, id:"live", name:"FY27Q1-第03期", startDate:"2026-06-23", endDate:"2026-06-26", status:"进行中" };
const other = { ...now, id:"other", name:"FY27-第十三期", projects:["人文素养"] };
const all = [past, now, other];
const ids = (query: string) => findPeriods(all,query).map(c => c.id);

test("期次筛选：进行中在前，输入不被重排，跨年同简称按起止日期、项目和年份检索", () => {
  assert.deepEqual(ids(""),["live","other","old"]);
  assert.deepEqual(ids("今日无此项目"),[]);
  assert.deepEqual(ids("3期"),["live","old"]);
  assert.deepEqual(ids("第３期　宝贝 2025/06"),["old"]);
  assert.deepEqual(ids("三期 2026-06-26"),["live"]);
  assert.deepEqual(ids("三期 2026年6月26日"),["live"]);
  assert.deepEqual(ids("2026年6月 第十三期"),["other"]);
  assert.deepEqual(ids("FY27q1"),["live"]);
  assert.deepEqual(ids("人文 13期"),["other"]);
  assert.deepEqual(all.map(c => c.id),["old","live","other"]);
});

test("期次筛选：大列表最后一期仍然可搜，不按显示数量截断", () => {
  const list = Array.from({length:120}, (_,i) => ({...now, id:String(i), name:"第" + (i+1) + "期"}));
  assert.deepEqual(findPeriods(list,"第120期").map(c => c.id),["119"]);
  assert.equal(findPeriods(list,"第十一期").length,1);
});

test("我负责：未指定项目或期次时不沿用之前筛选；明确给定的深链不自动扩大范围", () => {
  const scope = (s:string) => reflectionScope(new URLSearchParams(s));
  assert.equal(scope("cohortId=one"),null);
  assert.deepEqual(scope("view=my-reflections"),{cohortId:"全部",project:"全部"});
  assert.deepEqual(scope("view=my-reflections&project=人文素养&cohortId=two"),{cohortId:"two",project:"人文素养"});
  assert.deepEqual(scope("view=my-reflections&cohortId=gone"),{cohortId:"gone",project:"全部"});
});

test("只编辑结营日期：不代填历史项目、运营、模板，不解锁分数，未变字段不提交", () => {
  const fields = {...now,templateId:null,projects:[],opsOwnerName:"",pointsThreshold:0,mode:"multi" as const};
  assert.deepEqual(batchChanges(fields,fields,false),{});
  assert.deepEqual(batchChanges(fields,{...fields,endDate:"2026-06-27"},false),{endDate:"2026-06-27"});
  assert.deepEqual(batchChanges(fields,{...fields,templateId:"x",pointsThreshold:70},true),{});
  assert.deepEqual(batchChanges(fields,{...fields,templateId:"x",pointsThreshold:70},false),{templateId:"x",pointsThreshold:70});
  const a = {...fields,projects:["人文", "双语"]};
  assert.deepEqual(batchChanges(a,{...a,projects:["双语","人文"]},false),{});
});

test("在训、在籍、已用、锁定或已结营均不能改标准；仅空的进行中期次开放", () => {
  const blank = {...now,_count:{teachers:0,enrollments:0}};
  assert.equal(rulesLocked(blank),false);
  assert.equal(rulesLocked(now),true);
  assert.equal(rulesLocked({...blank,drawLocked:true}),true);
  assert.equal(rulesLocked({...blank,rulesProtected:true}),true);
  assert.equal(rulesLocked({...blank,status:"已结营"}),true);
  assert.equal(rulesLocked({...blank,_count:{teachers:1,enrollments:0}}),true);
  assert.equal(rulesLocked({...blank,_count:{teachers:0,enrollments:1}}),true);
});

