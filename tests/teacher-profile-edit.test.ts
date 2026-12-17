import assert from "node:assert/strict";
import test from "node:test";
import { changedProfileFields, profileVersionMatches } from "../src/lib/teacher-profile-edit";
import { parseBeisenGpiText } from "../src/lib/gpi-parser";

test("单改电话不写入学历、毕业年份、未填写的备考意向等显示占位值", () => {
  const initial={phone:"旧", education:"待补录", graduationYear:0, hasCivilServicePlan:"", classRole:"主班"};
  assert.deepEqual(changedProfileFields(initial, {...initial,phone:"新"}), {phone:"新"});
  assert.deepEqual(changedProfileFields(initial, {...initial,phone:""}), {phone:""});
  assert.deepEqual(changedProfileFields(initial, {...initial}), {});
});

test("基础资料拒绝漏传、过期或非字符串版本；同毫秒递增后旧版不再通过", () => {
  const before=new Date("2026-12-16T03:00:00.000Z");
  assert.equal(profileVersionMatches(before,before.toISOString()),true);
  for(const stale of [null,undefined,"",before,before.getTime(),new Date(before.getTime()-1).toISOString()]) {
    assert.equal(profileVersionMatches(before,stale),false);
  }
});

test("GPI PDF 的负数或无关评价不能变成正分或推荐结果", () => {
  assert.equal(parseBeisenGpiText("教师基础分-3").baseScore,undefined);
  assert.equal(parseBeisenGpiText("没有强烈推荐的理由").recommendation,"");
  assert.equal(parseBeisenGpiText("GPI推荐等级：强烈推荐").recommendation,"强烈推荐");
});

