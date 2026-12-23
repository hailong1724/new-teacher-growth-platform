import test from "node:test";
import assert from "node:assert/strict";
import { buildSafeWorkbookFromAoa } from "../src/lib/excel-safe";
import { CANDIDATE_PREVIEW_LIMIT, assessCandidatePreview, candidatePreviewInput, validateCandidatePreview } from "../src/lib/candidate-preview";
import { parseWorkbookForImport } from "../src/lib/import-parser";
import { planCandidateRow, summarizeCandidateBatches } from "../src/lib/candidate-import-batch";
import { getTeacherJourneyStep, teacherJourneySteps } from "../src/lib/teacher-journey";

test("candidate preview payload drops attachment paths and unnecessary personal data", () => {
  const row = candidatePreviewInput({
    候选人编号: "SYN-1", 编号: "SYN-2", candidateCode: "SYN-1", 姓名: "合成甲",
    职前批次: "合成一期", 期次: "合成二期", 电话: "0000", 邮箱: "synthetic@example.invalid",
    初试评语: "仅原表使用", gpiPdfKey: "immutable-example.pdf",
  });
  assert.deepEqual(row, {
    ids: ["SYN-1", "SYN-2"], names: ["合成甲"], cohorts: ["合成一期","合成二期"], hasAttachment: true,
  });
  assert.deepEqual(assessCandidatePreview([row], []).rows[0].issues.sort(),
    ["attachment_unverified", "batch_conflict", "id_columns_conflict"]);
  assert.equal(candidatePreviewInput({ 附件来源: "无法核实" }).hasAttachment, true);
  assert.equal(candidatePreviewInput({ 心得附件提示: "空" }).hasAttachment, false);
});

test("candidate preview flags exact repeats but does not equate same names to same identity", () => {
  const rows = [
    { 候选人编号: "A", 姓名: "同名", 职前批次: "一期" },
    { 候选人编号: "A", 姓名: "同名", 职前批次: "一期" },
    { 候选人编号: "B", 姓名: "同名", 职前批次: "二期" },
    { 姓名: "同名" },
    { 候选人编号: "C" },
    { 候选人编号: "D", 姓名: "干净行" },
  ].map(row => candidatePreviewInput(row));
  const result = assessCandidatePreview(rows,[{candidateCode:"A",name:"同名",cohort:{name:"一期"}}]);
  assert.deepEqual(result.rows.map(r=>r.index), [0,1,2,3,4]);
  assert.ok(result.rows[0].issues.includes("existing_id"));
  assert.ok(result.rows[1].issues.includes("duplicate_in_selection"));
  assert.deepEqual(result.rows[2].issues,["name_collision"]);
  assert.ok(result.rows[3].issues.includes("missing_id"));
  assert.ok(result.rows[4].issues.includes("missing_name"));
});

test("candidate preview retains actual sheet row numbers after spreadsheet blank rows", () => {
  const wb = buildSafeWorkbookFromAoa([
    {
      name: "候选人名单",
      rows: [["候选人编号", "姓名"], ["EX-01", "合成甲"], [], ["EX-02", "合成乙"]],
    },
  ]);
  const result=parseWorkbookForImport(wb,"candidates","合成清单.xlsx");
  assert.deepEqual(result.rowOrigins,[{sheet:"候选人名单",row:2},{sheet:"候选人名单",row:4}]);
  assert.equal(result.rows[1].候选人编号,"EX-02");
  assert.equal(Object.hasOwn(result.rows[0],"__rowNum__"),false);
});

test("candidate preview validates count, primitive fields and number of aliases", () => {
  const row={ids:[" A "],names:["合成甲"],cohorts:[],hasAttachment:false};
  assert.deepEqual(validateCandidatePreview({rows:[row],selectedCohort:"一期"}),{
    rows:[{...row,ids:["A"]}],selectedCohort:"一期",
  });
  for(const body of [
    {rows:[]}, {rows:Array(CANDIDATE_PREVIEW_LIMIT+1).fill(row)}, {rows:[{...row,hasAttachment:"false"}]},
    {rows:[{...row,ids:["1","2","3","4"]}]}, {rows:[{...row,names:["x".repeat(129)]}]},
    {rows:[row],selectedCohort:4},
  ]) assert.equal(validateCandidatePreview(body),null);
});

test("source batch cells stay independent from filename guesses and the latest selection", () => {
  const workbook = buildSafeWorkbookFromAoa([
    {
      name: "合成清单",
      rows: [
        ["候选人编号", "姓名", "职前批次"],
        ["SYN-BASE", "合成甲", ""],
        ["SYN-EXPLICIT", "合成乙", "表格一期"],
      ],
    },
  ]);
  const parsed = parseWorkbookForImport(workbook, "candidates", "科学七期.xlsx");
  assert.equal(parsed.detectedCohort, "FY27Q1-七期-科学素养");
  assert.equal(parsed.rows[0]["职前批次"], "");
  assert.equal(parsed.rows[1]["职前批次"], "表格一期");
  const plan = parsed.rows.map(row => planCandidateRow(row, "所选乙期", parsed.detectedCohort));
  assert.deepEqual(plan.map(row => row.issue), [null, "explicit_conflict"]);
  assert.deepEqual(summarizeCandidateBatches(plan), [{ cohortName: "所选乙期", count: 1 }]);
  assert.equal(planCandidateRow(parsed.rows[0], "", parsed.detectedCohort).cohortName, parsed.detectedCohort);
  assert.equal(planCandidateRow(parsed.rows[1], "", parsed.detectedCohort).cohortName, "表格一期");
  assert.equal(planCandidateRow({ 阶段: "职前培训中" }).issue, "missing_batch");
  assert.equal(planCandidateRow({ 阶段: "待入营" }).issue, null);
  assert.deepEqual(assessCandidatePreview(parsed.rows.map(row => candidatePreviewInput(row, parsed.detectedCohort)),[], "所选乙期").rows,
    [{index:1,issues:["batch_conflict"]}]);
});

test("growth journey distinguishes preparation, probation and independent status", () => {
  assert.equal(teacherJourneySteps[getTeacherJourneyStep("岗前培训中")!].subtitle, "录用与岗前");
  assert.equal(teacherJourneySteps[getTeacherJourneyStep("项目试用期")!].subtitle, "项目试用");
  assert.equal(teacherJourneySteps[getTeacherJourneyStep("独立阶段")!].subtitle, "独立阶段");
  assert.equal(getTeacherJourneyStep("录用后放弃入职"), null);
  assert.equal(getTeacherJourneyStep("职前淘汰"), null);
});
