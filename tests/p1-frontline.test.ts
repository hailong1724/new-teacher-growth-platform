import assert from "node:assert/strict";
import test from "node:test";
import {
  TEACHING_RESOURCE_CATEGORIES,
  normalizeSupportNote,
  parseTeachingResources,
  reopenTicketAppend,
  supportTicketContent,
  validateTeachingResources,
  type TeachingResourceItem,
} from "../src/lib/growth-assistant";

const valid: TeachingResourceItem = {
  id: "r1",
  title: "S1 示范课合集",
  category: "示范课",
  project: "全部",
  url: "https://example.com/demo",
  desc: "入职首月必看",
};

test("教学资源校验：合法 https/http 保留，非 HTTP 协议一律拒绝", () => {
  const ok = validateTeachingResources([valid, { ...valid, id: "r2", url: "http://example.com/a" }]);
  assert.ok(ok.ok);
  if (ok.ok) assert.deepEqual(ok.items.map((r) => r.url), [valid.url, "http://example.com/a"]);
  for (const url of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://example.com/a",
    "//example.com/a",
    "example.com/a",
    "",
  ]) {
    const bad = validateTeachingResources([{ ...valid, url }]);
    assert.equal(bad.ok, false, url);
  }
});

test("教学资源校验：缺标题、超长标题/说明、非法分类拒绝，项目缺省为全部", () => {
  for (const bad of [
    [{ ...valid, title: "" }],
    [{ ...valid, title: "  " }],
    [{ ...valid, title: "长".repeat(61) }],
    [{ ...valid, desc: "长".repeat(121) }],
    [{ ...valid, category: "其他" }],
    [null],
    "not-an-array" as unknown as TeachingResourceItem[],
  ]) {
    assert.equal(validateTeachingResources(bad).ok, false);
  }
  const noProject = validateTeachingResources([{ ...valid, project: "" }]);
  assert.ok(noProject.ok);
  if (noProject.ok) assert.equal(noProject.items[0].project, "全部");
  assert.deepEqual(TEACHING_RESOURCE_CATEGORIES, ["示范课", "备课包", "家长沟通", "入职指引"]);
});

test("教学资源解析：损坏 JSON 与脏数据行被安全丢弃，缺 id 自动补齐", () => {
  assert.deepEqual(parseTeachingResources(undefined), []);
  assert.deepEqual(parseTeachingResources("not json"), []);
  assert.deepEqual(parseTeachingResources('{"a":1}'), []);
  assert.deepEqual(
    parseTeachingResources(JSON.stringify([valid, { ...valid, url: "javascript:alert(1)" }])),
    [valid]
  );
  const noId = validateTeachingResources([{ ...valid, id: "" }]);
  assert.ok(noId.ok);
  if (noId.ok) assert.ok(noId.items[0].id.length > 0);
});

test("心里话 note 边界：空/非字符串忽略，trim 后超 300 字拒绝", () => {
  for (const raw of [undefined, null, "", "   ", 42, { a: 1 }]) {
    const r = normalizeSupportNote(raw);
    assert.ok(r.ok);
    if (r.ok) assert.equal(r.note, "");
  }
  const ok = normalizeSupportNote("  哪节课最费力  ");
  assert.ok(ok.ok);
  if (ok.ok) assert.equal(ok.note, "哪节课最费力");
  assert.ok(normalizeSupportNote("字".repeat(300)).ok);
  assert.equal(normalizeSupportNote("字".repeat(301)).ok, false);
  // 首尾空白不计入长度
  assert.ok(normalizeSupportNote("  " + "字".repeat(300) + "  ").ok);
});

test("工单文案拼接：空 note 保持原固定语，非空 note 按新格式写入", () => {
  assert.equal(
    supportTicketContent("排课与负荷", ""),
    "希望获得「排课与负荷」方面的帮助，请在本页回复。"
  );
  assert.equal(
    supportTicketContent("排课与负荷", "周三连堂太多"),
    "希望获得「排课与负荷」方面的帮助：周三连堂太多"
  );
  assert.equal(reopenTicketAppend("2026-12-14", ""), "\n2026-12-14 新师申请继续协助。");
  assert.equal(
    reopenTicketAppend("2026-12-14", "希望听一节示范课"),
    "\n2026-12-14 新师补充：希望听一节示范课"
  );
});
