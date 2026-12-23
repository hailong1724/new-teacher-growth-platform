import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { readSafeWorkbook } from "../src/lib/excel-safe";
import {
  parseDateTextValue,
  parseT1RehearsalWorkbook,
} from "../src/lib/importers/t1-rehearsal-parser";
import { parseT2ParentMeetingWorkbook } from "../src/lib/importers/t2-parent-meeting-parser";
import { parseT3InspectionWorkbook } from "../src/lib/importers/t3-inspection-parser";
import {
  parseMonthlyReportRow,
  parseMonthlyReportWorkbook,
} from "../src/lib/importers/monthly-report-parser";
import { generateImportTemplate } from "../src/lib/importers/template-generator";

async function buildWorkbook(
  sheets: Array<{ name: string; rows: unknown[][]; merges?: string[] }>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const spec of sheets) {
    const ws = wb.addWorksheet(spec.name);
    for (const row of spec.rows) {
      ws.addRow(row);
    }
    for (const ref of spec.merges ?? []) {
      ws.mergeCells(ref);
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

const T3_SCORE_HEADER = [
  "序号",
  "项目",
  "姓名",
  "导师",
  "课检阶段",
  "1.教学目标",
  "2.教学内容与设计",
  "3.教学流程",
  "4.教学语言",
  "5.教学工具",
  "6.课堂管理",
  "7.教学互动",
  "磨课评语",
  "8.情感表达能力",
  "9.解决问题能力",
  "10.建议可操作性",
  "磨服评语",
  "备注",
];

test("T1 批磨课：表级学习心得独立提取且不复制到个人，5 项重算与校验准确", async () => {
  const buf = await buildWorkbook([
    {
      name: "批磨课互评表",
      rows: [
        ["批磨课互评表"],
        ["日期：2026-11-20", "", "", "项目：双语故事"],
        ["评课人：合成评课人"],
        [],
        [
          "磨课教师",
          "教学目标",
          "教学内容设计",
          "教具与板书设计",
          "教师语言准确性",
          "互动与课堂管理",
          "总分",
          "评价记录",
        ],
        [
          "合成甲",
          18,
          17,
          16,
          19,
          18,
          88,
          "❤️优势：节奏清晰、互动自然\n❤️建议：板书再精简一些",
        ],
        ["合成乙", 15, 15, 15, 15, 15, 80, "优势：准备充分\n建议：语速放慢"],
        ["合成丙", 22, 15, 15, 15, 15, 82, "建议：控制时长"],
        [],
        [
          "学习心得",
          "共同学习心得：本节磨课聚焦提问层次设计。",
          "",
          "",
          "",
          "",
          "",
          "",
        ],
      ],
      merges: ["B10:H12"],
    },
  ]);
  const wb = await readSafeWorkbook(buf, "t1.xlsx");
  const parsed = parseT1RehearsalWorkbook(wb);

  assert.equal(parsed.kind, "t1_rehearsal");
  assert.equal(parsed.sessionDate, "2026-11-20");
  assert.equal(parsed.project, "双语故事");
  assert.equal(parsed.reviewerName, "合成评课人");
  assert.match(parsed.sessionReflection, /提问层次设计/);
  assert.equal(parsed.session.sessionReflection, parsed.sessionReflection);
  assert.equal(parsed.rows.length, 3);

  const good = parsed.rows[0];
  assert.equal(good.teacherName, "合成甲");
  assert.equal(good.totalScore, 88);
  assert.equal(good.scorePct, 88);
  assert.equal(good.strengths, "节奏清晰、互动自然");
  assert.equal(good.improvements, "板书再精简一些");
  assert.equal(good.studyReflection, "");
  assert.ok(!good.studyReflection.includes("提问层次"));
  assert.equal(good.valid, true);
  assert.equal(good.errors.length, 0);

  const mismatch = parsed.rows[1];
  assert.equal(mismatch.calculatedTotal, 75);
  assert.equal(mismatch.totalScore, 75);
  assert.equal(mismatch.declaredTotal, 80);
  assert.ok(mismatch.errors.some((e) => e.includes("总分") && /不一致|不符/.test(e)));
  assert.equal(mismatch.valid, false);
  assert.equal(mismatch.studyReflection, "");

  const overMax = parsed.rows[2];
  assert.ok(overMax.errors.some((e) => /教学目标/.test(e) && /超出|超过/.test(e)));
  assert.equal(overMax.valid, false);
  assert.ok(parsed.errors.some((e) => e.includes("第 7 行") && e.includes("总分")));
  // 任何教师个人行都不得复制表级学习心得
  for (const row of parsed.rows) {
    assert.equal(row.studyReflection, "");
  }
});

test("T2 家长会课检：下拉档位、104 分绝对总分、列错位、缺席与无年份日期确认", async () => {
  const header = [
    "序号",
    "教师姓名",
    "专业与信服",
    "表达与流畅",
    "内容结构",
    "互动设计",
    "续费沟通",
    "答辩应变",
    "现场感染力",
    "创新设计",
    "总分",
    "评语",
  ];
  const buf = await buildWorkbook([
    {
      name: "家长会课检评分表",
      rows: [
        ["家长会课检评分表"],
        ["日期：10.22 周四", "", "", "评课人：合成评委"],
        ["项目：双语故事"],
        header,
        [
          1,
          "合成甲",
          "优秀(20)",
          "优秀(15)",
          "优秀(15)",
          "优秀(10)",
          "优秀(25)",
          "优秀(15)",
          2,
          2,
          104,
          "优势：表达自然 建议：时间控制更稳",
        ],
        [2, "合成乙", "没听到", "", "", "", "", "", "", "", "", "未听到"],
        [3, "合成丙", "", "优秀(20)", "优秀(15)", "优秀(10)", "优秀(25)", "优秀(15)", 2, 2, 104, ""],
        [4, "合成丁", "优秀(9)", "优秀(15)", "优秀(15)", "优秀(10)", "优秀(25)", "优秀(15)", 0, 0, 100, ""],
      ],
    },
    { name: "使用说明", rows: [["请按模板填写"]] },
  ]);
  const wb = await readSafeWorkbook(buf, "t2.xlsx");
  const parsed = parseT2ParentMeetingWorkbook(wb);

  assert.equal(parsed.kind, "t2_parent_meeting");
  assert.equal(parsed.needsYearConfirmation, true);
  assert.equal(parsed.monthDay, "10-22");
  assert.equal(parsed.sessionDate, "");
  assert.ok(parsed.warnings.some((w) => w.includes("年份")));
  assert.ok(parsed.skippedSheets.includes("使用说明"));

  const good = parsed.rows.find((r) => r.teacherName === "合成甲");
  assert.ok(good);
  assert.equal(good.rowStatus, "scored");
  assert.equal(good.totalScore, 104);
  assert.equal(good.effectiveMaxScore, 100);
  assert.equal(good.scorePct, 100);
  assert.equal(good.gradeMode, "absolute_total");
  assert.equal(good.gradeBand, "优秀");
  assert.equal(good.maxScore, 104);
  assert.equal(good.valid, true);

  const absent = parsed.rows.find((r) => r.teacherName === "合成乙");
  assert.ok(absent);
  assert.equal(absent.rowStatus, "absent");
  assert.equal(absent.scorePct, null);
  assert.equal(absent.totalScore, null);
  assert.equal(absent.errors.length, 0);

  const shifted = parsed.rows.find((r) => r.teacherName === "合成丙");
  assert.ok(shifted);
  assert.equal(shifted.columnShifted, true);
  assert.equal(shifted.valid, false);
  assert.ok(shifted.errors.some((e) => e.includes("第 7 行") && /右移|错列/.test(e)));
  assert.ok(parsed.errors.some((e) => e.includes("第 7 行") && /右移|错列/.test(e)));

  const invalidOption = parsed.rows.find((r) => r.teacherName === "合成丁");
  assert.ok(invalidOption);
  assert.ok(invalidOption.errors.some((e) => e.includes("专业与信服") && /档位|分值/.test(e)));
  assert.equal(invalidOption.valid, false);

  // 传入 confirmedYear 后日期可解析
  const confirmed = parseT2ParentMeetingWorkbook(wb, { confirmedYear: 2026 });
  assert.equal(confirmed.needsYearConfirmation, false);
  assert.equal(confirmed.sessionDate, "2026-10-22");
});

test("T3 课检：70/100 混排、4 种行状态、空白评委页、顺序表容错与姓名中间点规范化", async () => {
  const buf = await buildWorkbook([
    {
      name: "考核顺序",
      rows: [
        ["序号", "项目", "姓名", "导师", "课检阶段", "开始时间", "结束时间"],
        [1, "双语故事", "艾力娜孜・艾克然木", "张导师", "第1次课检", "09:00", "09:40"],
        [1, "双语故事", "合成乙", "张导师", "第1次课检", "14:4500", "15:20"],
        ["", "", "午休", "", "", "12:00", "13:00"],
        [3, "双语故事", "合成丙", "李导师", "第1次课检", "16:00", "16:40"],
      ],
    },
    {
      name: "评委甲",
      rows: [
        ["日期：2026-11-20", "", "", "评课人：评委甲"],
        T3_SCORE_HEADER,
        [
          1,
          "双语故事",
          "艾力娜孜·艾克然木",
          "张导师",
          "第1次课检",
          9,
          9,
          8,
          9,
          9,
          8,
          9,
          "优势：表达亲切；建议：提问后等待",
          9,
          8,
          9,
          "家校沟通自然",
          "",
        ],
        [
          2,
          "双语故事",
          "合成乙",
          "张导师",
          "第1次课检",
          7,
          7,
          7,
          7,
          7,
          7,
          7,
          "",
          0,
          0,
          0,
          "",
          "无磨服",
        ],
        [3, "双语故事", "合成丙", "李导师", "第1次课检", 7, "", "", "", "", "", "", "", "", "", "", "", ""],
        [
          4,
          "双语故事",
          "合成丁",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "优势：教态自然，表达亲切",
          "",
          "",
          "",
          "",
          "",
        ],
        [5, "双语故事", "合成戊", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "生病请假"],
      ],
    },
    {
      name: "评委空白",
      rows: [
        ["日期：2026-11-20", "", "", "评课人：评委空白"],
        T3_SCORE_HEADER,
        [1, "双语故事", "合成己", "张导师", "第1次课检", 0, 0, 0, 0, 0, 0, 0, "", 0, 0, 0, "", ""],
      ],
    },
    {
      name: "导师反馈",
      rows: [
        ["姓名", "导师", "导师反馈"],
        ["艾力娜孜・艾克然木", "张导师", "反馈摘要：课堂很有亲和力。"],
      ],
    },
    { name: "使用说明", rows: [["请按说明填写"]] },
  ]);

  const wb = await readSafeWorkbook(buf, "t3.xlsx");
  const parsed = parseT3InspectionWorkbook(wb);

  assert.equal(parsed.kind, "t3_inspection");
  assert.equal(parsed.inspectionDate, "2026-11-20");
  // 午休行被跳过，重复序号被保留
  assert.equal(parsed.orderRows.length, 3);
  assert.ok(parsed.orderRows.every((r) => !r.teacherName.includes("午休")));
  assert.equal(parsed.orderRows[1].serial, 1);
  assert.equal(parsed.orderRows[1].startTime, "14:45");
  assert.equal(parsed.orderRows[0].teacherName, "艾力娜孜·艾克然木");
  // 空白/全 0 评委页被跳过
  assert.equal(parsed.skippedBlankSheets, 1);
  assert.equal(parsed.rows.some((r) => r.teacherName === "合成己"), false);

  const full = parsed.rows.find((r) => r.teacherName === "艾力娜孜·艾克然木");
  assert.ok(full);
  assert.equal(full.rowStatus, "scored");
  assert.equal(full.hasServiceSection, true);
  assert.equal(full.effectiveMaxScore, 100);
  assert.equal(full.classroomScore, 61);
  assert.equal(full.classroomMax, 70);
  assert.equal(full.serviceScore, 26);
  assert.equal(full.serviceMax, 30);
  assert.equal(full.totalScore, 87);
  assert.equal(full.scorePct, 87);
  assert.equal(full.mentorName, "张导师");
  assert.equal(full.stageLabel, "第1次课检");
  assert.match(full.mentorSummaryFeedback, /亲和力/);

  const noService = parsed.rows.find((r) => r.teacherName === "合成乙");
  assert.ok(noService);
  assert.equal(noService.hasServiceSection, false);
  assert.equal(noService.effectiveMaxScore, 70);
  assert.equal(noService.classroomScore, 49);
  assert.equal(noService.classroomMax, 70);
  assert.equal(noService.serviceScore, null);
  assert.equal(noService.scorePct, 70);
  assert.equal(noService.rowStatus, "scored");

  const partial = parsed.rows.find((r) => r.teacherName === "合成丙");
  assert.ok(partial);
  assert.equal(partial.rowStatus, "partial_scored");
  assert.equal(partial.scorePct, null);
  assert.ok(partial.errors.some((e) => e.includes("缺少分数")));

  const commentOnly = parsed.rows.find((r) => r.teacherName === "合成丁");
  assert.ok(commentOnly);
  assert.equal(commentOnly.rowStatus, "comment_only");
  assert.equal(commentOnly.scorePct, null);
  assert.match(commentOnly.comment, /教态自然/);
  assert.equal(commentOnly.errors.length, 0);

  const absent = parsed.rows.find((r) => r.teacherName === "合成戊");
  assert.ok(absent);
  assert.equal(absent.rowStatus, "absent");
  assert.equal(absent.absentReason, "生病请假");
  assert.equal(absent.scorePct, null);
  assert.equal(absent.errors.length, 0);
});

test("月报解析：5 个新列、qualitySource 白名单校验与模板 round-trip", async () => {
  const parsedRow = parseMonthlyReportRow(
    {
      姓名: "合成甲",
      编号: "M001",
      月份: "2026-11",
      S1学员: 20,
      带班课头数: 6,
      跑校区数: 2,
      通勤校区: "  示例一校区、示例二校区  ",
      长续短率: 82.5,
      短续长率: 12.5,
      教学优质来源: "manual",
    },
    { today: "2026-12-23" }
  );
  assert.equal(parsedRow.valid, true);
  assert.equal(parsedRow.name, "合成甲");
  assert.equal(parsedRow.candidateCode, "M001");
  assert.equal(parsedRow.classCount, 6);
  assert.equal(parsedRow.campusCount, 2);
  assert.equal(parsedRow.commuteCampuses, "示例一校区、示例二校区");
  assert.equal(parsedRow.longRenewalRate, 82.5);
  assert.equal(parsedRow.shortToLongRate, 12.5);
  assert.equal(parsedRow.qualitySource, "manual");
  assert.equal(parsedRow.data?.qualitySource, "manual");

  const badQuality = parseMonthlyReportRow(
    {
      姓名: "合成乙",
      月份: "2026-11",
      带班课头数: 3,
      教学优质来源: "admin",
    },
    { today: "2026-12-23" }
  );
  assert.equal(badQuality.valid, false);
  assert.ok(badQuality.errors.some((e) => e.includes("教学优质来源")));

  const wbBuf = await buildWorkbook([
    {
      name: "月报导入",
      rows: [
        [
          "姓名",
          "编号",
          "月份",
          "S1学员",
          "带班课头数",
          "跑校区数",
          "通勤校区",
          "长续短率",
          "短续长率",
          "教学优质来源",
        ],
        ["合成甲", "M001", "2026-11", 20, 6, 2, "示例一校区", 82.5, 12.5, "imported"],
        ["合成乙", "M002", "2026-11", 10, 3, 1, "示例一校区", 70, 10, "invalid-source"],
      ],
    },
  ]);
  const wb = await readSafeWorkbook(wbBuf, "monthly.xlsx");
  const parsed = parseMonthlyReportWorkbook(wb, { today: "2026-12-23" });
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].valid, true);
  assert.equal(parsed.rows[0].classCount, 6);
  assert.equal(parsed.rows[0].qualitySource, "imported");
  assert.equal(parsed.rows[1].valid, false);
  assert.ok(parsed.rows[1].errors.some((e) => e.includes("教学优质来源")));
  assert.ok(parsed.errors.some((e) => e.includes("第 3 行")));

  // 四种标准模板均可生成并被对应解析器 round-trip
  const t1Buf = await generateImportTemplate("t1_rehearsal");
  const t1 = parseT1RehearsalWorkbook(await readSafeWorkbook(t1Buf, "t1-template.xlsx"));
  assert.equal(t1.rows.length, 1);
  assert.equal(t1.rows[0].totalScore, 76);
  assert.match(t1.sessionReflection, /提问层次/);

  const t2Buf = await generateImportTemplate("t2_parent_meeting");
  const t2 = parseT2ParentMeetingWorkbook(
    await readSafeWorkbook(t2Buf, "t2-template.xlsx")
  );
  assert.equal(t2.needsYearConfirmation, false);
  assert.equal(t2.rows.length, 1);
  assert.equal(t2.rows[0].totalScore, 104);
  assert.equal(t2.rows[0].valid, true);

  const t3Buf = await generateImportTemplate("t3_inspection");
  const t3 = parseT3InspectionWorkbook(
    await readSafeWorkbook(t3Buf, "t3-template.xlsx")
  );
  assert.equal(t3.rows.length, 1);
  assert.equal(t3.rows[0].rowStatus, "scored");
  assert.equal(t3.rows[0].totalScore, 87);
  assert.equal(t3.rows[0].hasServiceSection, true);
  assert.match(t3.rows[0].mentorSummaryFeedback, /反馈摘要/);

  const monthlyBuf = await generateImportTemplate("monthly");
  const monthly = parseMonthlyReportWorkbook(
    await readSafeWorkbook(monthlyBuf, "monthly-template.xlsx"),
    { today: "2026-12-23" }
  );
  assert.equal(monthly.rows.length, 1);
  assert.equal(monthly.rows[0].valid, true);
  assert.equal(monthly.rows[0].classCount, 6);
  assert.equal(monthly.rows[0].qualitySource, "imported");
});

test("W8 日期校验：2026-02-29 非法，闰年按实际年份判定，无年份需确认", async () => {
  assert.equal(parseDateTextValue("2026-02-29"), null);
  assert.equal(parseDateTextValue("2026-02-29", 2026), null);
  assert.equal(parseDateTextValue("2024-02-29")?.sessionDate, "2024-02-29");
  assert.equal(parseDateTextValue("2月29日", 2026), null);
  assert.equal(parseDateTextValue("2月29日", 2024)?.sessionDate, "2024-02-29");
  const noYear = parseDateTextValue("10月22日");
  assert.equal(noYear?.needsYearConfirmation, true);
  assert.equal(noYear?.sessionDate, "");

  const buf = await buildWorkbook([
    {
      name: "批磨课互评表",
      rows: [
        ["批磨课互评表"],
        ["日期：2026-02-29", "", "", "项目：双语故事"],
        ["评课人：合成评课人"],
        [
          "磨课教师",
          "教学目标",
          "教学内容设计",
          "教具与板书设计",
          "教师语言准确性",
          "互动与课堂管理",
          "总分",
          "评价记录",
        ],
        ["合成甲", 18, 17, 16, 19, 18, 88, "优势：节奏清晰"],
      ],
    },
  ]);
  const wb = await readSafeWorkbook(buf, "t1-invalid-date.xlsx");
  const parsed = parseT1RehearsalWorkbook(wb);
  assert.equal(parsed.sessionDate, "");
  assert.ok(parsed.errors.some((e) => e.includes("日期") && e.includes("合法")));
});

test("W9 缺席误判与错页跳过：评语含没听到/请假不判缺席，越界分页签保留报错", async () => {
  const t2Header = [
    "序号",
    "教师姓名",
    "专业与信服",
    "表达与流畅",
    "内容结构",
    "互动设计",
    "续费沟通",
    "答辩应变",
    "现场感染力",
    "创新设计",
    "总分",
    "评语",
  ];
  const t2Buf = await buildWorkbook([
    {
      name: "家长会课检评分表",
      rows: [
        ["家长会课检评分表"],
        ["日期：2026-11-20", "", "", "评课人：合成评委"],
        ["项目：双语故事"],
        t2Header,
        [
          1,
          "合成甲",
          "优秀(20)",
          "优秀(15)",
          "优秀(15)",
          "优秀(10)",
          "优秀(25)",
          "优秀(15)",
          2,
          2,
          104,
          "优势：没听到家长提问也能及时回应；学生请假流程清晰，建议：继续保持",
        ],
      ],
    },
  ]);
  const t2Parsed = parseT2ParentMeetingWorkbook(
    await readSafeWorkbook(t2Buf, "t2-comment.xlsx")
  );
  const t2Row = t2Parsed.rows.find((r) => r.teacherName === "合成甲");
  assert.ok(t2Row);
  assert.equal(t2Row.rowStatus, "scored");
  assert.notEqual(t2Row.rowStatus, "absent");

  const t3Buf = await buildWorkbook([
    {
      name: "评委甲",
      rows: [
        ["日期：2026-11-20", "", "", "评课人：评委甲"],
        T3_SCORE_HEADER,
        [
          1,
          "双语故事",
          "合成甲",
          "张导师",
          "第1次课检",
          9,
          9,
          8,
          9,
          9,
          8,
          9,
          "优势：没听到家长提问也能回应；建议：学生请假流程清晰，继续保持",
          9,
          8,
          9,
          "家校沟通自然",
          "",
        ],
      ],
    },
    {
      name: "评委乙",
      rows: [
        ["日期：2026-11-20", "", "", "评课人：评委乙"],
        T3_SCORE_HEADER,
        [1, "双语故事", "合成乙", "张导师", "第1次课检", 99, "", "", "", "", "", "", "", "", "", "", "", ""],
      ],
    },
  ]);
  const t3Parsed = parseT3InspectionWorkbook(
    await readSafeWorkbook(t3Buf, "t3-errors.xlsx")
  );
  const t3CommentRow = t3Parsed.rows.find((r) => r.teacherName === "合成甲");
  assert.ok(t3CommentRow);
  assert.equal(t3CommentRow.rowStatus, "scored");
  assert.notEqual(t3CommentRow.rowStatus, "absent");

  const t3OverflowRow = t3Parsed.rows.find((r) => r.teacherName === "合成乙");
  assert.ok(t3OverflowRow);
  assert.equal(t3Parsed.skippedBlankSheets, 0);
  assert.ok(t3Parsed.identifiedSheets.includes("评委乙"));
  assert.ok(
    t3OverflowRow.errors.some((e) => e.includes("99") && /超出|超过/.test(e))
  );
  assert.ok(t3Parsed.errors.some((e) => e.includes("评委乙") && /超出|超过/.test(e)));
});
