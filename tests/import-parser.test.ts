import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  cleanCandidateName,
  extractClassRoleHint,
  inferCohortMetaFromFilename,
  importedExamResult,
  normalizeExamResult,
  normalizeProjectName,
  parseWorkbookForImport,
  splitEvaluationComment,
} from "../src/lib/import-parser";
import { extractGpiNarrativeSummary, extractTextFromPdfBuffer } from "../src/lib/gpi-parser";

test("normalizeProjectName maps historical variants to canonical 4 projects", () => {
  assert.deepEqual(normalizeProjectName("宝贝素质全能"), {
    project: "宝贝素养",
    rawLabel: "宝贝素质全能",
  });
  assert.deepEqual(normalizeProjectName("双语一对一"), {
    project: "双语故事",
    rawLabel: "双语一对一",
  });
  assert.deepEqual(normalizeProjectName("人文素质"), {
    project: "人文素养",
    rawLabel: "人文素质",
  });
  assert.deepEqual(normalizeProjectName("科学素养"), {
    project: "科学素养",
    rawLabel: "",
  });
});

test("cleanCandidateName and extractClassRoleHint strip prefixes, roles, and English suffixes", () => {
  assert.equal(extractClassRoleHint("人文配班 任嘉宁"), "配班");
  assert.deepEqual(cleanCandidateName("人文配班 任嘉宁"), {
    name: "任嘉宁",
    projectHint: "人文素养",
    roleHint: "配班",
    rawProjectLabel: "人文配班",
  });
  assert.deepEqual(cleanCandidateName("郭慧芳Amy"), {
    name: "郭慧芳",
    projectHint: "",
    roleHint: "",
    rawProjectLabel: "",
  });
  assert.deepEqual(cleanCandidateName("【宝贝素养】郑文丽-职前培训&终试评价表"), {
    name: "郑文丽",
    projectHint: "宝贝素养",
    roleHint: "",
    rawProjectLabel: "",
  });
  assert.equal(cleanCandidateName("崔梓涵1").name, "崔梓涵");
  assert.equal(cleanCandidateName("达尼亚尔·阿不力米提").name, "达尼亚尔·阿不力米提");
});

test("inferCohortMetaFromFilename distinguishes single-project and multi-project cohorts", () => {
  assert.deepEqual(
    inferCohortMetaFromFilename("【新师】FY27Q1_九期_科学素养_终试考核顺序_抽签助手.xlsx"),
    {
      cohortName: "FY27Q1-九期-科学素养",
      projectHint: "科学素养",
      drawGroupHint: "科学素养",
      modeHint: "single",
    }
  );
  assert.deepEqual(
    inferCohortMetaFromFilename("【新师】FY27Q1_五期_双语故事_宝贝素养抽签_抽签助手.xlsx"),
    {
      cohortName: "FY27Q1-五期",
      projectHint: "",
      drawGroupHint: "双语故事+宝贝素养",
      modeHint: "multi",
    }
  );
  assert.equal(
    inferCohortMetaFromFilename("（已填）翟春潇老师评委打分表-【8】期人文素养老师.xls").cohortName,
    "FY27Q1-八期-人文素养"
  );
  assert.equal(
    inferCohortMetaFromFilename("618梁子琦老师评委打分表(1).xlsx").cohortName,
    "FY27Q1-三期"
  );
});

test("normalizeExamResult and splitEvaluationComment map historical outcomes cleanly", () => {
  assert.equal(normalizeExamResult("淘汰"), "不通过");
  assert.equal(normalizeExamResult("通过"), "通过");
  assert.equal(normalizeExamResult("建议跨项目转岗"), "跨项目转岗推荐");
  assert.deepEqual(
    splitEvaluationComment("优点：状态饱满 待改进：语言功底继续提升"),
    { strengths: "状态饱满", improvements: "语言功底继续提升" }
  );
});

test("parseWorkbookForImport parses draw assistant format", () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    { 序号: 1, 昵称: "🍀", 抽签时间: "2026-06-25 14:16:19", 抽中选项: "3", 姓名: "郭慧芳Amy" },
    { 序号: 2, 昵称: "多", 抽签时间: "2026-06-25 14:15:55", 抽中选项: "1", 姓名: "人文配班 李多" },
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "抽签记录");

  const parsed = parseWorkbookForImport(
    wb,
    "draw",
    "【新师】FY27Q1_四期_一对一_周中素质抽签_抽签助手.xlsx"
  );
  assert.equal(parsed.detectedCohort, "FY27Q1-四期");
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0]["姓名"], "郭慧芳");
  assert.equal(parsed.rows[0]["序号"], 3);
  assert.equal(parsed.rows[0]["报考项目"], "双语故事");
  assert.equal(parsed.rows[1]["姓名"], "李多");
  assert.equal(parsed.rows[1]["岗位"], "配班");
  assert.equal(parsed.rows[1]["报考项目"], "人文素养");
});

test("parseWorkbookForImport parses both judge-centric and candidate-centric rubric sheets", () => {
  const makeRubricSheet = (marks: { c: string; f: string; s: string; grade: string; res: string; comment: string } | null) =>
    XLSX.utils.aoa_to_sheet([
      ["教师岗位招聘【职前培训&终试】评价表", "", "", ""],
      ["项目", "等级", "评价等级标准", "标记"],
      ["教学内容", "优秀", "...", marks?.c === "优秀" ? "✅" : ""],
      ["", "合格", "...", marks?.c === "合格" ? "✓" : ""],
      ["", "不合格", "...", marks?.c === "不合格" ? "1" : ""],
      ["教学形式", "优秀", "...", marks?.f === "优秀" ? "✅" : ""],
      ["", "合格", "...", marks?.f === "合格" ? "✓" : ""],
      ["", "不合格", "...", marks?.f === "不合格" ? "1" : ""],
      ["教学状态", "优秀", "...", marks?.s === "优秀" ? "✅" : ""],
      ["", "合格", "...", marks?.s === "合格" ? "✓" : ""],
      ["", "不合格", "...", marks?.s === "不合格" ? "1" : ""],
      ["通过标准：...", "", "", ""],
      ["面试结果", "等级", marks?.grade || "", ""],
      ["", "结果", marks?.res || "", ""],
      ["综合评价", marks?.comment || "", "", ""],
    ]);

  // 1) Judge-centric file with blank sheet skipped
  const wbJudge = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wbJudge,
    makeRubricSheet({ c: "合格", f: "合格", s: "不合格", grade: "C", res: "淘汰", comment: "优点：仪态大方 待改进：语速过快" }),
    "人文素养 韩欣凝"
  );
  XLSX.utils.book_append_sheet(wbJudge, makeRubricSheet(null), "人文素养 空白人");

  const parsedJudge = parseWorkbookForImport(
    wbJudge,
    "judge",
    "（已填）翟春潇老师评委打分表-【8】期人文素养老师.xls"
  );
  assert.equal(parsedJudge.skippedBlankSheets, 1);
  assert.equal(parsedJudge.rows.length, 1);
  assert.equal(parsedJudge.rows[0]["职前批次"], "FY27Q1-八期-人文素养");
  assert.equal(parsedJudge.rows[0]["评委"], "翟春潇");
  assert.equal(parsedJudge.rows[0]["姓名"], "韩欣凝");
  assert.equal(parsedJudge.rows[0]["教学状态"], "不合格");
  assert.equal(parsedJudge.rows[0]["结果"], "不通过");
  assert.equal(parsedJudge.rows[0]["综合评价"], "仪态大方");
  assert.equal(parsedJudge.rows[0]["改进建议"], "语速过快");

  // 2) Candidate-centric file with judge sheets
  const wbCand = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wbCand,
    makeRubricSheet({ c: "优秀", f: "合格", s: "合格", grade: "A", res: "通过", comment: "课堂节奏好" }),
    "鲁艺老师打分"
  );
  const parsedCand = parseWorkbookForImport(wbCand, "judge", "人文素养 赵飞老师评委打分表.xlsx");
  assert.equal(parsedCand.rows.length, 1);
  assert.equal(parsedCand.rows[0]["评委"], "鲁艺");
  assert.equal(parsedCand.rows[0]["姓名"], "赵飞");
  assert.equal(parsedCand.rows[0]["报考项目"], "人文素养");
});

test("gpi-parser skips binary streams and extracts narrative summary cleanly", () => {
  const utf8Pdf = Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj << /Subtype /Image /Length 12 >>\nstream\n", "latin1"),
    Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0xfd, 0x80, 0x81, 0x82]),
    Buffer.from("\nendstream\n2 0 obj << /Length 28 >>\nstream\n(作答有效性：高) Tj\nendstream\n", "utf8"),
  ]);
  const txt = extractTextFromPdfBuffer(utf8Pdf);
  assert.ok(txt.includes("作答有效性：高"));
  assert.ok(!txt.includes("\x00\x01\x02"));

  const summary = extractGpiNarrativeSummary(
    "作答有效性：高\n工作执行 能推进目标形成产出\n协同合作 积极配合团队节奏\n"
  );
  assert.ok(summary.includes("作答有效性：高"));
  assert.ok(summary.includes("工作执行：能推进目标形成产出"));
});

test("标准评委打分表的三项横向表头不能误识别为未填写的竖版评价表", () => {
  const wb = XLSX.utils.book_new();
  const row = {
    职前批次: "合成期", 候选人编号: "audit-01", 姓名: "合成学员", 评委: "合成评委",
    教学内容: "优秀", 教学形式: "合格", 教学状态: "合格", 等级: "A", 结果: "通过",
  };
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([row]), "评委打分");
  const parsed = parseWorkbookForImport(wb, "judge", "评委打分表.xlsx");
  assert.equal(parsed.formatLabel, "标准平铺模板");
  assert.equal(parsed.skippedBlankSheets, 0);
  assert.deepEqual(parsed.rows, [row]);
});

test("竖版终试评分缺项、重复勾选不可自动补为合格", () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["教学内容", "优秀", "", "✓"], ["", "不合格", "", "✓"],
    ["教学形式", "合格", "", "✓"], ["教学状态", "合格", "", ""],
    ["综合评价", "填写了评语也不能当作已打分"],
  ]);
  XLSX.utils.book_append_sheet(wb, sheet, "合成学员");
  const parsed = parseWorkbookForImport(wb, "judge", "合成甲老师评委打分表.xlsx");
  assert.equal(parsed.rows.length, 1);
  const row = parsed.rows[0];
  assert.equal(row["教学内容"], "");
  assert.equal(row["教学形式"], "合格");
  assert.equal(row["教学状态"], "");
  assert.equal(row["结果"], "");
});

test("导入结论只接受明确的原始文字，不能按部分词语猜测", () => {
  for (const result of [undefined,null,1,["通过"],"","   ","不予通过","暂缓通过","建议通过待定","未确定是否通过","不建议转岗","跨项目","通过/不通过"]) {
    assert.equal(normalizeExamResult(result),"");
  }
  assert.equal(importedExamResult({"结果":" 通过 "}),"通过");
  assert.equal(importedExamResult({"结果":"通过","结果_1":"不通过"}),"");
  assert.equal(importedExamResult({"结果":"未通过"}),"不通过");
  assert.equal(importedExamResult({"结果":"跨项目转岗推荐"}),"跨项目转岗推荐");
});

test("竖版三项评分完整也不能替代结果，重复结果行不能取最后一行", () => {
  const book = XLSX.utils.book_new();
  const base = [["教学内容","优秀","","✓"],["教学形式","优秀","","✓"],["教学状态","合格","","✓"],["面试结果","等级","A"]];
  const variants = [[["","结果",""]],[["","结果","等待通过"]],[["","结果","不通过"],["","结果","通过"]],[["","结果","通过"]]];
  variants.forEach((extra,i)=>XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([...base,...extra]),"学员"+i));
  const parsed=parseWorkbookForImport(book,"judge","合成甲老师评委打分表.xlsx");
  assert.deepEqual(parsed.rows.map(importedExamResult),["","","","通过"]);
});
