import test from "node:test";
import assert from "node:assert/strict";
import { archiveNote, possibleMatches } from "../src/lib/record-quality";

const row = {id:"1",name:"示例",candidateCode:"A",project:"甲",phone:"13900000001",university:"某校",
  cohort:"往期",stage:"待入职",exams:2,opinions:2,history:true};
test("同名和有效手机号同时相符才提示核对，不丢失跨期、跨项目记录",()=>{
  const again = {...row,id:"2",candidateCode:"B",name:" 示 例 ",phone:"+86 139-0000-0001",project:"乙",history:false};
  const matches = possibleMatches([again,row,{...row,name:"另一人"},{...row,phone:"13900000002"}]);
  assert.deepEqual(matches,[[row,again]]);
  for (const phone of ["", "-", "未知","12345","00000000000","139****0001"]) {
    assert.equal(possibleMatches([{...row,phone},{...again,phone}]).length,0);
  }
});
test("评分、录用审批与到岗分开判断，分歧与缺凭据可同时标记",()=>{
  assert.match(archiveNote(row),/意见有分歧.*缺录用终审凭据/);
  assert.match(archiveNote({...row,stage:"职前培训中",exams:0,opinions:0}),/缺终试评分/);
  assert.match(archiveNote({...row,stage:"职前淘汰",opinions:1}),/未核验最终结果/);
});
