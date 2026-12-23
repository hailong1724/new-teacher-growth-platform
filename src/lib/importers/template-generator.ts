import ExcelJS from "exceljs";

export const TEMPLATE_TYPES = [
  "monthly",
  "t1_rehearsal",
  "t2_parent_meeting",
  "t3_inspection",
] as const;

export type ImportTemplateType = (typeof TEMPLATE_TYPES)[number];

export function isTemplateType(value: unknown): value is ImportTemplateType {
  return (
    typeof value === "string" &&
    (TEMPLATE_TYPES as readonly string[]).includes(value)
  );
}

export function getTemplateFileName(type: ImportTemplateType): string {
  switch (type) {
    case "monthly":
      return "月报导入模板.xlsx";
    case "t1_rehearsal":
      return "批磨课互评表模板.xlsx";
    case "t2_parent_meeting":
      return "家长会课检评分表模板.xlsx";
    case "t3_inspection":
      return "新教师课检工作簿模板.xlsx";
  }
}

export const templateFileName = getTemplateFileName;

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFEFF6F2" },
};
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true };

function styleHeaderRow(row: ExcelJS.Row, columns: number) {
  row.font = HEADER_FONT;
  for (let c = 1; c <= columns; c++) {
    const cell = row.getCell(c);
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  }
}

function setWidths(sheet: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((width, idx) => {
    sheet.getColumn(idx + 1).width = width;
  });
}

function addInstructionSheet(workbook: ExcelJS.Workbook, lines: string[]) {
  const ws = workbook.addWorksheet("使用说明");
  ws.addRow(["填写说明"]);
  ws.getRow(1).font = { bold: true, size: 13 };
  for (const line of lines) ws.addRow([line]);
  setWidths(ws, [90]);
}

async function buildMonthlyTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "新教师成长管理平台";
  workbook.created = new Date();

  const ws = workbook.addWorksheet("月报导入");
  const headers = [
    "姓名",
    "编号",
    "月份",
    "S1学员",
    "S2学员",
    "L1学员",
    "教学客诉",
    "服务客诉",
    "体验课转化率",
    "成交人数",
    "体验到课人数",
    "续班率",
    "续班人数",
    "应续班人数",
    "退班率",
    "退班人数",
    "可退班在读人数",
    "出勤率",
    "实到人次",
    "应到人次",
    "带班课头数",
    "跑校区数",
    "通勤校区",
    "长续短率",
    "短续长率",
    "教学优质来源",
    "客诉摘要",
    "家长反馈",
  ];
  ws.addRow(headers);
  styleHeaderRow(ws.getRow(1), headers.length);
  ws.addRow([
    "示例新师",
    "DEMO001",
    "2026-11",
    20,
    15,
    8,
    0,
    0,
    "",
    5,
    10,
    "",
    12,
    15,
    "",
    1,
    30,
    "",
    56,
    60,
    6,
    2,
    "示例一校区、示例二校区",
    82.5,
    12.5,
    "imported",
    "",
    "",
  ]);
  setWidths(
    ws,
    headers.map((h) => Math.min(28, Math.max(11, h.length * 2 + 4)))
  );
  ws.views = [{ state: "frozen", ySplit: 1 }];
  addInstructionSheet(workbook, [
    "1. 请保留第一行表头名称，示例行可直接替换为真实数据。",
    "2. 姓名或编号至少填写一项；月份格式为 YYYY-MM。",
    "3. 带班课头数、跑校区数请填写非负整数；通勤校区可用顿号分隔多个校区（不超过 80 字）。",
    "4. 长续短率、短续长率请填写 0–100 的百分比数值。",
    "5. 教学优质来源仅可填写 imported、manual、rule 或留空。",
    "6. 四项转化/出勤率可填写原始人数（成交人数/体验到课人数等），系统会自动重算百分比。",
  ]);
  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

async function buildT1Template(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "新教师成长管理平台";
  workbook.created = new Date();

  const ws = workbook.addWorksheet("批磨课互评表");
  ws.addRow(["批磨课互评表（示例模板）"]);
  ws.mergeCells("A1:H1");
  ws.getRow(1).font = { bold: true, size: 14 };
  ws.addRow(["日期：2026-11-20", "", "", "项目：双语故事"]);
  ws.addRow(["评课人：示例评课人"]);
  ws.addRow([]);
  const header = [
    "磨课教师",
    "教学目标",
    "教学内容设计",
    "教具与板书设计",
    "教师语言准确性",
    "互动与课堂管理",
    "总分",
    "评价记录",
  ];
  ws.addRow(header);
  styleHeaderRow(ws.getRow(5), header.length);
  ws.addRow([
    "示例新师",
    16,
    15,
    14,
    16,
    15,
    76,
    "❤️优势：课堂节奏清晰，互动自然\n❤️建议：板书再精简一些",
  ]);
  ws.addRow([]);
  ws.addRow(["学习心得", "共同学习心得：本节磨课聚焦提问层次设计，表级心得单独留存，不复制到每位教师个人记录。", "", "", "", "", "", ""]);
  ws.mergeCells("B8:H10");
  ws.getCell("A8").font = { bold: true };
  setWidths(ws, [14, 12, 14, 16, 16, 16, 10, 44]);
  addInstructionSheet(workbook, [
    "1. 表头请保留磨课教师、5 项评分列、总分与评价记录列。",
    "2. 5 项评分每项满分 20 分，总分由系统按分项重新计算并核验。",
    "3. 评价记录建议使用「❤️优势：... ❤️建议：...」格式。",
    "4. 表级共同学习心得请填写在「学习心得」合并区域，不会复制到每位教师的个人心得。",
  ]);
  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

async function buildT2Template(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "新教师成长管理平台";
  workbook.created = new Date();

  const ws = workbook.addWorksheet("家长会课检评分表");
  ws.addRow(["家长会课检评分表（示例模板）"]);
  ws.mergeCells("A1:L1");
  ws.getRow(1).font = { bold: true, size: 14 };
  ws.addRow(["日期：2026-11-20", "", "", "校区：示例校区", "", "评课人：示例评课人"]);
  ws.addRow(["项目：双语故事"]);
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
  ws.addRow(header);
  styleHeaderRow(ws.getRow(4), header.length);
  ws.addRow([
    1,
    "示例新师",
    "优秀(20)",
    "优秀(15)",
    "优秀(15)",
    "优秀(10)",
    "优秀(25)",
    "优秀(15)",
    2,
    2,
    104,
    "优势：表达自然、节奏稳定；建议：时间控制再精准一些",
  ]);
  setWidths(ws, [8, 14, 16, 16, 12, 12, 14, 14, 14, 12, 10, 42]);
  addInstructionSheet(workbook, [
    "1. 主评分项 6 项共 100 分，附加项「现场感染力」「创新设计」各 2 分，合计 104 分；有效满分按 100 分计。",
    "2. 下拉档位填写示例：优秀(20)、合格(14)、待提升(8)，请填写模板允许的档位分值。",
    "3. 未听到或请假请在对应行填写「没听到」「请假」「缺席」「不打分」「去厕所」，系统不会记为 0 分。",
    "4. 日期请尽量填写 4 位年份，如「2026-10-22」；若只填「10.22 周四」，导入前需人工确认年份。",
    "5. 请勿新增、删除或挪动评分列，以免出现列错位。",
  ]);
  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

async function buildT3Template(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "新教师成长管理平台";
  workbook.created = new Date();

  const order = workbook.addWorksheet("考核顺序");
  const orderHeader = ["序号", "项目", "姓名", "导师", "课检阶段", "开始时间", "结束时间"];
  order.addRow(orderHeader);
  styleHeaderRow(order.getRow(1), orderHeader.length);
  order.addRow([1, "双语故事", "示例新师", "示例导师", "第1次课检", "09:00", "09:40"]);
  setWidths(order, [8, 14, 16, 14, 16, 12, 12]);

  const score = workbook.addWorksheet("评委-张老师");
  score.addRow(["日期：2026-11-20", "", "", "评课人：张老师"]);
  const groupRow = new Array(18).fill("");
  groupRow[5] = "磨课部分";
  groupRow[13] = "磨服部分";
  score.addRow(groupRow);
  score.mergeCells("F2:M2");
  score.mergeCells("N2:R2");
  score.getRow(2).font = { bold: true };

  const scoreHeader = [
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
  score.addRow(scoreHeader);
  styleHeaderRow(score.getRow(3), scoreHeader.length);
  score.addRow([
    1,
    "双语故事",
    "示例新师",
    "示例导师",
    "第1次课检",
    9,
    9,
    8,
    9,
    9,
    8,
    9,
    "优势：课堂节奏稳定；建议：提问后多留思考时间",
    9,
    8,
    9,
    "家校沟通自然亲切",
    "",
  ]);
  setWidths(score, [
    8, 12, 14, 12, 14, 12, 16, 12, 12, 12, 12, 12, 36, 14, 14, 16, 28, 14,
  ]);

  const feedback = workbook.addWorksheet("导师反馈");
  const feedbackHeader = ["姓名", "导师", "导师反馈"];
  feedback.addRow(feedbackHeader);
  styleHeaderRow(feedback.getRow(1), feedbackHeader.length);
  feedback.addRow([
    "示例新师",
    "示例导师",
    "反馈摘要：课堂准备充分，与家长沟通清晰，建议继续保持。",
  ]);
  setWidths(feedback, [16, 14, 56]);

  addInstructionSheet(workbook, [
    "1. 「考核顺序」表填写项目、姓名、导师、课检阶段与起止时间；午休等分隔行会自动跳过。",
    "2. 每位评委一个打分页签，页签名称或表头可写评委姓名；空白或全 0 分的评委页签会自动忽略。",
    "3. 磨课部分 7 项共 70 分，磨服部分 3 项共 30 分；若某位新师无磨服，请在 N:R 区域合并单元格填写「无磨服」，该行按 70 分制计算。",
    "4. 仅填写部分分项会标记为 partial_scored 并需确认；只填评语不填分数标记为 comment_only，不计入均分分母；请假/生病请假标记为 absent，不记 0 分。",
    "5. 「导师反馈」表可选，将用于预填每位新师的导师摘要反馈。",
  ]);

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/**
 * 使用 exceljs 动态生成标准导入模板 .xlsx Buffer。
 */
export async function generateImportTemplate(type: ImportTemplateType): Promise<Buffer> {
  switch (type) {
    case "monthly":
      return buildMonthlyTemplate();
    case "t1_rehearsal":
      return buildT1Template();
    case "t2_parent_meeting":
      return buildT2Template();
    case "t3_inspection":
      return buildT3Template();
  }
}

export const generateTemplate = generateImportTemplate;
export const buildImportTemplate = generateImportTemplate;
export const generateTemplateBuffer = generateImportTemplate;
export const createImportTemplate = generateImportTemplate;
export const generateWorkbookTemplate = generateImportTemplate;

export default generateImportTemplate;
