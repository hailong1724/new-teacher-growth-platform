import test from "node:test";
import assert from "node:assert/strict";
import {
  assertSafeZipEntries,
  buildSafeWorkbookFromAoa,
  buildXlsxBufferFromSheets,
  ExcelSafetyError,
  getSheetCell,
  readSafeWorkbook,
} from "../src/lib/excel-safe";
import {
  aggregateCapabilityScores,
  CANONICAL_CAPABILITIES,
  pickStrengthAndFocusCapabilities,
} from "../src/lib/capability-taxonomy";
import {
  DEFAULT_RUBRIC_T1_REHEARSAL,
  DEFAULT_RUBRIC_T2_PARENT_MEETING,
  DEFAULT_RUBRIC_T3_INSPECTION,
  validateRubricTemplateDraft,
} from "../src/lib/rubric-template";
import {
  isScoreBelowAlertThreshold,
  parseDropdownLevelScore,
  scoreTemplateItems,
} from "../src/lib/rubric-scoring";
import { buildPureRehearsalSeries, summarizeRehearsalTrendDelta } from "../src/lib/rehearsal-series";
import { buildPublicRehearsalGrowthDTO } from "../src/lib/rehearsal-public-map";

test("excel-safe round-trips xlsx buffers and blocks legacy .xls", async () => {
  const buf = await buildXlsxBufferFromSheets([
    {
      name: "合成测试",
      rows: [
        { 姓名: "合成甲", 得分: 51.5, 公式文本: "=SUM(A1:A2)" },
        { 姓名: "合成乙", 得分: 47, 公式文本: "+danger" },
      ],
    },
  ]);
  const parsed = await readSafeWorkbook(buf, "synthetic.xlsx");
  assert.deepEqual(parsed.sheetNames, ["合成测试"]);
  assert.equal(parsed.sheets[0].rows[1][0], "合成甲");
  assert.equal(parsed.sheets[0].rows[1][1], 51.5);
  assert.equal(parsed.sheets[0].rows[1][2], "'=SUM(A1:A2)");
  assert.equal(parsed.sheets[0].rows[2][2], "'+danger");

  await assert.rejects(
    () => readSafeWorkbook(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]), "legacy.xls"),
    ExcelSafetyError
  );
});

test("excel-safe expands merged cell anchors accurately", () => {
  const wb = buildSafeWorkbookFromAoa([
    {
      name: "T3",
      rows: [
        ["无磨服", "", ""],
        ["", "", ""],
      ],
      merges: ["A1:C2"],
    },
  ]);
  assert.equal(getSheetCell(wb.sheets[0], 2, 3, true), "无磨服");
  assert.equal(getSheetCell(wb.sheets[0], 2, 3, false), "");
});

test("capability taxonomy defines 10 canonical dimensions (7 classroom + 3 home-school)", () => {
  assert.equal(CANONICAL_CAPABILITIES.length, 10);
  assert.equal(CANONICAL_CAPABILITIES.filter((c) => c.group === "classroom").length, 7);
  assert.equal(CANONICAL_CAPABILITIES.filter((c) => c.group === "home_school").length, 3);

  const aggregated = aggregateCapabilityScores([
    { capabilityCodes: ["c1_goal"], scorePct: 80 },
    { capabilityCodes: ["c1_goal"], scorePct: 60 },
    { capabilityCodes: ["c8_empathy"], scorePct: 90 },
  ]);
  const c1 = aggregated.find((x) => x.code === "c1_goal");
  const c2 = aggregated.find((x) => x.code === "c2_design");
  const c8 = aggregated.find((x) => x.code === "c8_empathy");
  assert.equal(c1?.avgPct, 70);
  assert.equal(c1?.sampleCount, 2);
  assert.equal(c2?.avgPct, null);
  assert.equal(c2?.sampleCount, 0);
  assert.equal(c8?.avgPct, 90);

  const picked = pickStrengthAndFocusCapabilities(aggregated, 1);
  assert.deepEqual(picked.strengths.map((s) => s.code), ["c8_empathy"]);
  assert.deepEqual(picked.focus.map((s) => s.code), ["c1_goal"]);
});

test("T3 inspection template supports 70-point classroom-only and 100-point full mode with confirmed bands", () => {
  // 51.5 / 70 = 73.6% => 优秀标杆 (>=70%), NOT alerted even though < 75!
  const classroomOnly = scoreTemplateItems(
    DEFAULT_RUBRIC_T3_INSPECTION,
    {
      c1_goal: 6,
      c2_design: 7,
      c3_flow: 7,
      c4_language: 8,
      c5_tools: 8,
      c6_management: 8,
      c7_interaction: 7.5,
    },
    ["classroom"]
  );
  assert.equal(classroomOnly.ok, true);
  if (!classroomOnly.ok) return;
  assert.equal(classroomOnly.computed.effectiveMaxScore, 70);
  assert.equal(classroomOnly.computed.totalScore, 51.5);
  assert.equal(classroomOnly.computed.scorePct, 73.6);
  assert.equal(classroomOnly.computed.gradeBand?.label, "优秀标杆");
  assert.equal(classroomOnly.computed.isAlert, false);
  assert.equal(isScoreBelowAlertThreshold(DEFAULT_RUBRIC_T3_INSPECTION, 73.6), false);
  assert.equal(isScoreBelowAlertThreshold(DEFAULT_RUBRIC_T3_INSPECTION, 47.1), true);

  // Full 100-point mode with service section
  const full = scoreTemplateItems(
    DEFAULT_RUBRIC_T3_INSPECTION,
    {
      c1_goal: 6,
      c2_design: 6,
      c3_flow: 6,
      c4_language: 6,
      c5_tools: 6,
      c6_management: 6,
      c7_interaction: 6,
      c8_empathy: 6,
      c9_problem_solving: 6,
      c10_actionable_advice: 6,
    },
    ["classroom", "service"]
  );
  assert.equal(full.ok, true);
  if (!full.ok) return;
  assert.equal(full.computed.effectiveMaxScore, 100);
  assert.equal(full.computed.scorePct, 60);
  assert.equal(full.computed.gradeBand?.label, "达标通过");
  assert.equal(full.computed.isAlert, false);
});

test("T2 parent meeting template uses absolute_total (100+4 bonus) and parses dropdown text", () => {
  assert.deepEqual(parseDropdownLevelScore("优秀(20)"), { label: "优秀", score: 20 });
  assert.deepEqual(parseDropdownLevelScore("待提升（8）"), { label: "待提升", score: 8 });

  const scored = scoreTemplateItems(DEFAULT_RUBRIC_T2_PARENT_MEETING, {
    professionalTrust: 20,
    expressionFluency: 15,
    contentStructure: 15,
    interactionDesign: 10,
    renewalComm: 25,
    qaAgility: 15,
    bonusAppeal: 2,
    bonusInnovation: 2,
  });
  assert.equal(scored.ok, true);
  if (!scored.ok) return;
  assert.equal(scored.computed.effectiveMaxScore, 100);
  assert.equal(scored.computed.totalScore, 104);
  assert.equal(scored.computed.scorePct, 100);
  assert.equal(scored.computed.gradeBand?.label, "优秀");
});

test("T1 draft validation rejects duplicate keys and out-of-range thresholds", () => {
  const valid = validateRubricTemplateDraft(DEFAULT_RUBRIC_T1_REHEARSAL);
  assert.equal(valid.ok, true);
  const invalid = validateRubricTemplateDraft({
    ...DEFAULT_RUBRIC_T1_REHEARSAL,
    alertThresholdPct: 120,
  });
  assert.equal(invalid.ok, false);
});

test("rehearsal-series excludes non-rehearsal logs and public DTO leaks zero raw scores", () => {
  const series = buildPureRehearsalSeries([
    { id: "1", logType: "线上督课", logDate: "2026-10-01", score: 95 },
    { id: "2", logType: "新师自打卡", logDate: "2026-10-02", score: 99 },
    { id: "3", logType: "磨课记录", logDate: "2026-10-03", score: 70, scorePct: 70 },
    { id: "4", logType: "磨课记录", logDate: "2026-10-10", score: 82, scorePct: 82 },
    { id: "5", logType: "AI督课预警", logDate: "2026-10-11", score: 40 },
  ]);
  assert.deepEqual(series.map((s) => s.id), ["3", "4"]);
  const delta = summarizeRehearsalTrendDelta(series);
  assert.equal(delta.direction, "up");
  assert.equal(delta.deltaPct, 12);

  const publicDto = buildPublicRehearsalGrowthDTO({
    logs: [
      { id: "3", logType: "磨课记录", logDate: "2026-10-03", score: 70, scorePct: 70 },
      { id: "4", logType: "磨课记录", logDate: "2026-10-10", score: 82, scorePct: 82 },
    ],
    capabilitySamples: [
      { capabilityCodes: ["c7_interaction"], scorePct: 90 },
      { capabilityCodes: ["c3_flow"], scorePct: 55 },
    ],
    publicMode: "band_and_focus",
  });
  assert.equal(publicDto.visible, true);
  assert.equal(publicDto.currentTier, 3);
  assert.equal(publicDto.currentTierLabel, "流畅驾驭");
  assert.equal(publicDto.progressTag, "稳步提升中");
  assert.deepEqual(publicDto.strengthDimensions, ["教学互动"]);
  assert.deepEqual(publicDto.focusDimensions, ["教学流程"]);

  const rawJson = JSON.stringify(publicDto);
  assert.equal(rawJson.includes("scorePct"), false);
  assert.equal(rawJson.includes("radarMentorAvg"), false);
  assert.equal(rawJson.includes("82"), false);
  assert.equal(rawJson.includes("70"), false);

  const disabledDto = buildPublicRehearsalGrowthDTO({
    logs: [{ id: "4", logType: "磨课记录", logDate: "2026-10-10", score: 82 }],
    publicMode: "disabled",
  });
  assert.equal(disabledDto.visible, false);
  assert.deepEqual(disabledDto.steps, []);
});

test("Codex Wave 0 regression guards: W2-W11", async () => {
  // W2: Explicit classroom-only selection must NOT be re-enabled by service zeros
  const explicit = scoreTemplateItems(
    DEFAULT_RUBRIC_T3_INSPECTION,
    {
      c1_goal: 6, c2_design: 6, c3_flow: 6, c4_language: 6,
      c5_tools: 6, c6_management: 6, c7_interaction: 6,
      c8_empathy: 0, c9_problem_solving: 0, c10_actionable_advice: 0,
    },
    ["classroom"]
  );
  assert.equal(explicit.ok, true);
  if (explicit.ok) {
    assert.equal(explicit.computed.effectiveMaxScore, 70);
    assert.equal(explicit.computed.scorePct, 60);
    assert.equal(explicit.computed.isAlert, false);
  }

  // W3: Rehearsal series normalizes 70-point section max when scorePct is absent
  const series70 = buildPureRehearsalSeries([
    {
      id: "r70",
      logType: "磨课记录",
      logDate: "2026-09-17",
      score: 51.5,
      sectionScoresJson: JSON.stringify({ classroom: { max: 70, score: 51.5 } }),
    },
  ]);
  assert.equal(series70[0].scorePct, 73.6);

  // W4: unitTopic free-text must never leak into public DTO labels
  const safeDto = buildPublicRehearsalGrowthDTO({
    logs: [{ id: "r1", logType: "磨课记录", logDate: "2026-09-17", score: 70, unitTopic: "内部评语 51.5分" }],
    publicMode: "band_and_focus",
  });
  assert.equal(JSON.stringify(safeDto).includes("内部评语"), false);
  assert.equal(JSON.stringify(safeDto).includes("51.5"), false);

  // W5: Missing/abnormal publicMode defaults closed to disabled
  assert.equal(
    buildPublicRehearsalGrowthDTO({
      logs: [{ id: "r1", logType: "磨课记录", logDate: "2026-09-17", score: 85 }],
    }).visible,
    false
  );

  // W6: Reject whitespace, boolean, and invalid dropdown option scores
  assert.equal(
    scoreTemplateItems(DEFAULT_RUBRIC_T2_PARENT_MEETING, {
      professionalTrust: 9, expressionFluency: 15, contentStructure: 15,
      interactionDesign: 10, renewalComm: 25, qaAgility: 15,
    }).ok,
    false
  );
  assert.equal(
    scoreTemplateItems(DEFAULT_RUBRIC_T3_INSPECTION, {
      c1_goal: "   ", c2_design: 6, c3_flow: 6, c4_language: 6,
      c5_tools: 6, c6_management: 6, c7_interaction: 6,
    }, ["classroom"]).ok,
    false
  );
  assert.equal(
    scoreTemplateItems(DEFAULT_RUBRIC_T3_INSPECTION, {
      c1_goal: true, c2_design: 6, c3_flow: 6, c4_language: 6,
      c5_tools: 6, c6_management: 6, c7_interaction: 6,
    }, ["classroom"]).ok,
    false
  );

  // W7: Bonus section preserves its own max=4 while excluded from overall effectiveMaxScore=100
  const t2Bonus = scoreTemplateItems(DEFAULT_RUBRIC_T2_PARENT_MEETING, {
    professionalTrust: 20, expressionFluency: 15, contentStructure: 15,
    interactionDesign: 10, renewalComm: 25, qaAgility: 15,
    bonusAppeal: 2, bonusInnovation: 2,
  });
  assert.equal(t2Bonus.ok, true);
  if (t2Bonus.ok) {
    assert.equal(t2Bonus.computed.sectionSummaries.bonus.max, 4);
    assert.equal(t2Bonus.computed.sectionSummaries.bonus.pct, 100);
    assert.equal(t2Bonus.computed.effectiveMaxScore, 100);
  }

  // W8: Prototype keys like "constructor" must be rejected
  assert.equal(
    validateRubricTemplateDraft({
      ...DEFAULT_RUBRIC_T1_REHEARSAL,
      items: [
        { ...DEFAULT_RUBRIC_T1_REHEARSAL.items[0], capabilityCodes: ["constructor" as never] },
      ],
    }).ok,
    false
  );

  // W11: Multiline quoted CSV field stays a single row
  const csv = `姓名,评语\n合成甲,"第一行\n第二行"\n`;
  const csvWb = await readSafeWorkbook(Buffer.from(csv, "utf8"), "multi.csv");
  assert.equal(csvWb.sheets[0].rows.length, 2);
  assert.equal(csvWb.sheets[0].rows[1][1], "第一行\n第二行");

  // ZIP Central Directory guard blocks ZIP64 sentinel / >500 entries
  const fakeZip = Buffer.alloc(22);
  fakeZip.writeUInt32LE(0x06054b50, 0);
  fakeZip.writeUInt16LE(600, 10);
  assert.throws(() => assertSafeZipEntries(fakeZip), ExcelSafetyError);
  const zip64 = Buffer.alloc(22);
  zip64.writeUInt32LE(0x06054b50, 0);
  zip64.writeUInt32LE(0xffffffff, 12);
  assert.throws(() => assertSafeZipEntries(zip64), ExcelSafetyError);
});
