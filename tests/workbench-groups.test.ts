import test from "node:test";
import assert from "node:assert/strict";
import {
  matchesQueueFilter,
  PRIMARY_QUEUE_GROUPS,
  queueLabels,
  type QueueKey,
} from "../src/lib/workbench";

const allKeys = Object.keys(queueLabels) as QueueKey[];
const group = (key: string) => {
  const found = PRIMARY_QUEUE_GROUPS.find(g => g.key === key);
  assert.ok(found, `缺少大组 ${key}`);
  return found;
};

test("PRIMARY_QUEUE_GROUPS 覆盖除 all/mine/departed 单列之外的全部细项，且无遗漏无重复", () => {
  // all / mine / departed 是单列大组，各含 1 个成员
  assert.deepEqual(group("all").members, ["all"]);
  assert.deepEqual(group("mine").members, ["mine"]);
  assert.deepEqual(group("departed").members, ["departed"]);

  // 其余细项必须全部归入聚合大组，不遗漏、不重复。
  // waiting（待他人处理）是 mine 的互补状态键，不进入首屏大组。
  const ungrouped = ["all", "mine", "departed", "waiting"];
  const groupedMembers = ["support_group", "mentoring_group", "approval_group"]
    .flatMap(k => group(k).members);
  const expected = allKeys.filter(k => !ungrouped.includes(k));
  assert.deepEqual([...groupedMembers].sort(), [...new Set(groupedMembers)].sort());
  assert.deepEqual(groupedMembers.slice().sort(), expected.slice().sort());
  assert.equal(new Set(groupedMembers).size, groupedMembers.length);

  // 每个大组的成员都必须是合法 QueueKey
  for (const g of PRIMARY_QUEUE_GROUPS) {
    for (const m of g.members) {
      assert.ok(allKeys.includes(m), `大组 ${g.key} 含未知细项 ${m}`);
    }
  }

  // 大组 key 不与任何 QueueKey 字面量冲突（避免 matchesQueueFilter 的分支歧义）
  for (const g of PRIMARY_QUEUE_GROUPS) {
    assert.ok(!allKeys.includes(g.key as QueueKey) || g.members.length === 1,
      `大组 key ${g.key} 与细项同名但含多个成员`);
  }
});

test("matchesQueueFilter 对 6 个大组按任一成员命中", () => {
  const keys = new Set<QueueKey>(["assist", "unassigned", "approval", "all"]);
  assert.ok(matchesQueueFilter(keys, "all"));
  assert.ok(matchesQueueFilter(keys, "support_group"));
  assert.ok(matchesQueueFilter(keys, "mentoring_group"));
  assert.ok(matchesQueueFilter(keys, "approval_group"));
  assert.ok(!matchesQueueFilter(keys, "departed"));
  // mine 是大组单列：keys 不含 mine 时不应命中
  assert.ok(!matchesQueueFilter(keys, "mine"));
});

test("matchesQueueFilter 对 16 个细项精确匹配", () => {
  for (const key of allKeys) {
    const keys = new Set<QueueKey>([key]);
    assert.ok(matchesQueueFilter(keys, key), `细项 ${key} 应命中自身`);
    // 其他任意细项不应命中（除 all，all 在 buildQueue 中人人持有）
    for (const other of allKeys) {
      if (other === key || other === "all") continue;
      assert.ok(!matchesQueueFilter(keys, other),
        `细项 ${key} 的集合不应命中 ${other}`);
    }
  }
  // 大组聚合命中：集合只含一个成员也能命中所在大组
  assert.ok(matchesQueueFilter(new Set<QueueKey>(["verify"]), "mentoring_group"));
  assert.ok(matchesQueueFilter(new Set<QueueKey>(["recheck"]), "support_group"));
  assert.ok(matchesQueueFilter(new Set<QueueKey>(["transfer"]), "approval_group"));
  assert.ok(!matchesQueueFilter(new Set<QueueKey>(["verify"]), "support_group"));
  assert.ok(!matchesQueueFilter(new Set<QueueKey>(["recheck"]), "mentoring_group"));
});

test("departed 隔离：不混入 all / mine，也不参与其他大组匹配", () => {
  // buildQueue 产出的离职遗留行 keys 仅含 departed（见 workbench.test.ts 用例）
  const departedOnly = new Set<QueueKey>(["departed"]);
  assert.ok(matchesQueueFilter(departedOnly, "departed"));
  assert.ok(!matchesQueueFilter(departedOnly, "all"));
  assert.ok(!matchesQueueFilter(departedOnly, "mine"));
  assert.ok(!matchesQueueFilter(departedOnly, "support_group"));
  assert.ok(!matchesQueueFilter(departedOnly, "mentoring_group"));
  assert.ok(!matchesQueueFilter(departedOnly, "approval_group"));
  // 反向：在途行（含 all）不应命中 departed
  const activeRow = new Set<QueueKey>(["all", "mine", "assist"]);
  assert.ok(!matchesQueueFilter(activeRow, "departed"));
});

test("未知 filter 值不应匹配任何集合", () => {
  const keys = new Set<QueueKey>(["all", "assist"]);
  assert.ok(!matchesQueueFilter(keys, "not_a_real_filter"));
  assert.ok(!matchesQueueFilter(new Set<QueueKey>(), "all"));
});
