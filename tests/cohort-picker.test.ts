import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCohortPickerSections,
  extractCohortQuarter,
  filterCohortsByProject,
  searchCohorts,
  type CohortPickerOption,
} from "../src/lib/cohort-picker";

const sampleCohorts: CohortPickerOption[] = [
  {
    id: "c-live-sci",
    name: "FY27Q2-科学直通班 · 专班",
    mode: "single",
    status: "进行中",
    startDate: "2026-06-15",
    endDate: "2026-06-19",
    projects: ["科学素养"],
  },
  {
    id: "c-live-multi",
    name: "FY27Q2-一期 · 联办",
    mode: "multi",
    status: "进行中",
    startDate: "2026-06-08",
    endDate: "2026-06-12",
    projects: ["双语故事", "宝贝素养"],
  },
  {
    id: "c-q1-09b",
    name: "FY27Q1-九期-科学素养 · 专班",
    mode: "single",
    status: "已结营",
    startDate: "2026-05-12",
    endDate: "2026-05-16",
    projects: ["科学素养"],
  },
  {
    id: "c-q1-09a",
    name: "FY27Q1-九期-宝贝素养 · 专班",
    mode: "single",
    status: "已结营",
    startDate: "2026-05-10",
    endDate: "2026-05-14",
    projects: ["宝贝素养"],
  },
  {
    id: "c-q4-old",
    name: "FY26Q4-二期 · 联办",
    mode: "multi",
    status: "已结营",
    startDate: "2026-02-01",
    endDate: "2026-02-05",
    projects: ["双语故事", "人文素养"],
  },
  {
    id: "c-cal-only",
    name: "春季种子营",
    mode: "multi",
    status: "已结营",
    startDate: "2025-11-10",
    endDate: "2025-11-14",
    projects: [],
  },
  {
    id: "c-nodate",
    name: "早期历史测试营",
    mode: "multi",
    status: "已结营",
  },
];

test("extractCohortQuarter: 优先提取 FY 财季并按倒序权重排列，支持公历与无日期兜底", () => {
  const q2 = extractCohortQuarter({ name: "FY27Q2-一期", startDate: "2026-06-08" });
  const q1 = extractCohortQuarter({ name: "FY27Q1-九期", startDate: "2026-05-12" });
  const q4 = extractCohortQuarter({ name: "FY26Q4-二期", startDate: "2026-02-01" });
  const cal = extractCohortQuarter({ name: "春季种子营", startDate: "2025-11-10" });
  const other = extractCohortQuarter({ name: "无日期批次" });

  assert.equal(q2.key, "FY27Q2");
  assert.equal(q2.label, "FY27 Q2");
  assert.equal(q1.key, "FY27Q1");
  assert.equal(q4.key, "FY26Q4");
  assert.ok(q2.sortKey > q1.sortKey && q1.sortKey > q4.sortKey);

  assert.equal(cal.key, "2025Q4");
  assert.equal(cal.label, "2025年 Q4");
  assert.ok(q4.sortKey > cal.sortKey);

  assert.equal(other.key, "other");
  assert.equal(other.label, "更早批次");
  assert.equal(other.sortKey, 0);
});

test("filterCohortsByProject: 全部放行，选定项目时严格隔离他项目专班并保留联办班", () => {
  assert.equal(filterCohortsByProject(sampleCohorts, "全部").length, sampleCohorts.length);

  const sciIds = filterCohortsByProject(sampleCohorts, "科学素养").map((c) => c.id);
  assert.deepEqual(sciIds, ["c-live-sci", "c-q1-09b", "c-cal-only", "c-nodate"]);

  const babyIds = filterCohortsByProject(sampleCohorts, "宝贝素养").map((c) => c.id);
  assert.deepEqual(babyIds, ["c-live-multi", "c-q1-09a", "c-cal-only", "c-nodate"]);
});

test("searchCohorts: 支持中文数字期号、日期及项目多关键词检索", () => {
  assert.deepEqual(
    searchCohorts(sampleCohorts, "9期").map((c) => c.id),
    ["c-q1-09b", "c-q1-09a"]
  );
  assert.deepEqual(
    searchCohorts(sampleCohorts, "九期 科学").map((c) => c.id),
    ["c-q1-09b"]
  );
  assert.deepEqual(
    searchCohorts(sampleCohorts, "2026年5月10日").map((c) => c.id),
    ["c-q1-09a"]
  );
  assert.deepEqual(
    searchCohorts(sampleCohorts, "fy26q4").map((c) => c.id),
    ["c-q4-old"]
  );
});

test("buildCohortPickerSections: 进行中置顶且历史按财季降序分组，150+期大列表可瞬间检索", () => {
  const sections = buildCohortPickerSections(sampleCohorts, { activeProject: "全部" });
  assert.deepEqual(
    sections.active.map((c) => c.id),
    ["c-live-sci", "c-live-multi"]
  );
  assert.deepEqual(
    sections.historyGroups.map((g) => g.key),
    ["FY27Q1", "FY26Q4", "2025Q4", "other"]
  );
  assert.equal(sections.historyGroups[0].items.length, 2);

  // 150 个历史批次压测
  const largeList: CohortPickerOption[] = Array.from({ length: 150 }, (_, idx) => {
    const n = idx + 1;
    const q = (idx % 4) + 1;
    const fy = 25 + Math.floor(idx / 50);
    return {
      id: `bulk-${n}`,
      name: `FY${fy}Q${q}-第${n}期 · 联办`,
      mode: "multi",
      status: n === 150 ? "进行中" : "已结营",
      startDate: "2026-01-01",
      projects: ["双语故事"],
    };
  });
  const largeSections = buildCohortPickerSections(largeList, { query: "第149期" });
  assert.equal(largeSections.active.length, 0);
  assert.equal(largeSections.matchedCount, 1);
  assert.equal(largeSections.historyGroups[0].items[0].id, "bulk-149");
});
