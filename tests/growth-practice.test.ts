import test from "node:test";
import assert from "node:assert/strict";
import { practiceExample, orderedPractice } from "../src/lib/growth-practice";

test("内部评价仅用于匹配公开练习示例，未匹配时不复制原话", () => {
  const sample = practiceExample("内部备注：提问后没有追问");
  assert.ok(sample?.practice.includes("学生"));
  assert.ok(sample?.criterion && sample.title);
  assert.doesNotMatch(JSON.stringify(sample), /内部备注|没有追问/);
  assert.equal(practiceExample("仅供内部研判"), undefined);
  assert.match(practiceExample("接班时先了解教学进度")!.title, /接班/);
});

test("新师优先看要做的练习，导师优先看已提交的练习，已结束的目标单独显示", () => {
  const items = [
    {status:"已达成",dueDate:"2026-12-01"},
    {status:"待验证",dueDate:"2026-12-03"},
    {status:"待练习",dueDate:"2026-12-22"},
    {status:"继续练习",dueDate:"2026-12-17"},
    {status:"已撤回",dueDate:"2026-12-04"},
  ];
  assert.deepEqual(orderedPractice(items,true),[items[3],items[2],items[1]]);
  assert.deepEqual(orderedPractice(items,false),[items[1],items[3],items[2]]);
});
