import test from "node:test";
import assert from "node:assert/strict";
import {columns, endFor, plans, subjects, validateList} from "../src/lib/training-intake";

test("培养方案的天数、跨月日期和满分一致",()=>{
  assert.deepEqual(plans.map(p=>p.scores.reduce((s,v)=>s+v,0)),[100,50]);
  assert.deepEqual(plans.map(p=>endFor("2026-12-30",p.id)),["2027-01-02","2027-01-01"]);
});
test("通识名单支持九个科目与原项目名，校验重复、表头、科目与优质学历",()=>{
  const row=["学员甲","科学素养","女","甲大学","本科","是","已持证"];
  assert.equal(subjects.length,9);
  for(const project of subjects) assert.equal(validateList([columns,[row[0],project,...row.slice(2)]],subjects).length,2);
  assert.deepEqual(validateList([columns,row],subjects)[1],row);
  assert.throws(()=>validateList([columns,row,row],subjects),/重复/);
  assert.throws(()=>validateList([columns,row],["双语故事"]),/项目/);
  assert.throws(()=>validateList([columns,[...row.slice(0,5),"未知","无教资"]],subjects),/优质学历/);
  assert.throws(()=>validateList([row],subjects),/表头/);
});
