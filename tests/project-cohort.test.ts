import test from "node:test";
import assert from "node:assert/strict";
import {
  formatCohortMeta,
  getProjectToneIndex,
  groupByCohort,
  groupByProject,
} from "../src/lib/project-cohort";

test("核心项目固定映射到稳定色板，新增项目按哈希归入 4 或 5", () => {
  assert.equal(getProjectToneIndex("双语故事"), 0);
  assert.equal(getProjectToneIndex("宝贝素养"), 1);
  assert.equal(getProjectToneIndex("科学素养"), 2);
  assert.equal(getProjectToneIndex("人文素养"), 3);

  const customToneA = getProjectToneIndex("思维戏剧");
  const customToneB = getProjectToneIndex("思维戏剧");
  assert.equal(customToneA, customToneB);
  assert.ok(customToneA === 4 || customToneA === 5);
});

test("formatCohortMeta 清晰区分专班、联办与未分批次", () => {
  const single = formatCohortMeta({ name: "2026春第1期", mode: "single", status: "进行中" });
  assert.equal(single.modeLabel, "专班");
  assert.equal(single.shortLabel, "2026春第1期 · 专班");
  assert.equal(single.optionLabel, "2026春第1期 · 专班（进行中）");

  const multi = formatCohortMeta({ name: "2026夏第2期", mode: "multi", status: "已结营" });
  assert.equal(multi.modeLabel, "联办");
  assert.equal(multi.shortLabel, "2026夏第2期 · 联办");

  const empty = formatCohortMeta(null);
  assert.equal(empty.shortLabel, "未分批次");
});

test("groupByProject 按给定项目顺序归组并保留全部条目", () => {
  const items = [
    { id: 1, project: "科学素养" },
    { id: 2, project: "双语故事" },
    { id: 3, project: "自定义项目" },
    { id: 4, project: "双语故事" },
  ];
  const groups = groupByProject(items, (x) => x.project, ["双语故事", "宝贝素养", "科学素养"]);
  assert.deepEqual(
    groups.map((g) => [g.label, g.items.length]),
    [
      ["双语故事", 2],
      ["科学素养", 1],
      ["自定义项目", 1],
    ]
  );
});

test("groupByCohort 将进行中批次排前，未分批次始终放在最后", () => {
  const items = [
    { id: 1, cohort: null },
    { id: 2, cohort: { id: "c1", name: "2026春1期", mode: "multi", status: "已结营" } },
    { id: 3, cohort: { id: "c2", name: "2026夏1期", mode: "single", status: "进行中" } },
    { id: 4, cohort: { id: "c2", name: "2026夏1期", mode: "single", status: "进行中" } },
  ];
  const groups = groupByCohort(items, (x) => x.cohort);
  assert.deepEqual(
    groups.map((g) => [g.label, g.items.length]),
    [
      ["2026夏1期", 2],
      ["2026春1期", 1],
      ["未分批次", 1],
    ]
  );
});
