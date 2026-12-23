/**
 * 全流程状态机驱动的演示库生成器（严禁指向 prisma/dev.db 或 prisma/isolated/*）。
 * 原则：单源时间轴 + 真实领域函数计算，确保 51 张表与全部角色工作台/分析接口零矛盾。
 * 用法：
 *   DATABASE_URL="file:/abs/path/to/demo-showcase.db" node_modules/.bin/tsx scripts/seed-demo-showcase.ts
 */
import { PrismaClient } from "@prisma/client";
import { resolve } from "node:path";
import {
  CAMPUSES,
  DEFAULT_LITE_TEMPLATE_ITEMS,
  DEFAULT_ONBOARDING_SCHEDULE,
  DEFAULT_REDEMPTION_WINDOWS,
  DEFAULT_STANDARD_TEMPLATE_ITEMS,
  DRAW_GROUPS,
  PROJECTS,
  calcDynamicPreServicePoints,
  calcTenureDays,
  classifyChurnWindow,
} from "../src/lib/domain";
import { teacherDepartureKey } from "../src/lib/departure";
import { OFFER_WITHDRAWAL_AUDIT, OFFER_WITHDRAWN } from "../src/lib/offer-withdrawal";
import { categories as TICKET_CATEGORIES, regularAnswers as ADAPT_ANSWERS, topics as ADAPT_TOPICS } from "../src/lib/adaptation";
import { hashPassword } from "../src/lib/security";
import { ensureDefaultRubricTemplates } from "../src/lib/rubric-bootstrap";
import { MENTORSHIP_RUBRIC_ITEMS } from "../src/lib/mentorship-rubric";
import { DEFAULT_RUBRIC_T2_PARENT_MEETING, DEFAULT_RUBRIC_T3_INSPECTION } from "../src/lib/rubric-template";

const TODAY = "2026-12-23";
const REPORT_MONTHS_ALL = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

function assertSafeTargetUrl(rawUrl: string | undefined): string {
  if (!rawUrl || !rawUrl.startsWith("file:")) {
    throw new Error("必须设置 DATABASE_URL 为 file:/绝对路径/xxx.db");
  }
  const filePath = resolve(rawUrl.slice(5));
  const forbidden = [
    resolve(process.cwd(), "prisma/dev.db"),
    resolve(process.cwd(), "prisma/isolated/archive.db"),
    resolve(process.cwd(), "prisma/isolated/pilot.db"),
  ];
  if (forbidden.includes(filePath)) {
    throw new Error(`拒绝写入受保护数据库：${filePath}`);
  }
  return `file:${filePath}`;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261224);
const randInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const round1 = (n: number) => Math.round(n * 10) / 10;

function addDays(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function atUtc(isoDate: string, hhmmss = "09:00:00"): Date {
  // 按北京时间 +08:00 转换为 UTC 时间，确保 businessDate() 与日历日完全对齐
  return new Date(`${isoDate}T${hhmmss}+08:00`);
}

function fiscalQuarterOf(isoDate: string): string {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7));
  if (m >= 6 && m <= 8) return `FY${String(y + 1).slice(2)}Q1`;
  if (m >= 9 && m <= 11) return `FY${String(y + 1).slice(2)}Q2`;
  if (m === 12) return `FY${String(y + 1).slice(2)}Q3`;
  if (m <= 2) return `FY${String(y).slice(2)}Q3`;
  return `FY${String(y).slice(2)}Q4`;
}

function monthsBetween(onboardDate: string, endDate: string): string[] {
  const startMonth = onboardDate.slice(0, 7);
  const endMonth = endDate.slice(0, 7);
  return REPORT_MONTHS_ALL.filter((m) => m >= startMonth && m <= endMonth);
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const SURNAMES = [
  "周", "吴", "郑", "王", "冯", "陈", "褚", "卫", "蒋", "沈", "韩", "杨",
  "朱", "秦", "许", "何", "吕", "张", "曹", "严", "华", "金", "魏", "陶",
  "姜", "戚", "谢", "邹", "喻", "柏", "窦", "苏", "潘", "葛", "范", "彭",
  "鲁", "韦", "马", "苗", "方", "任", "袁", "柳", "唐", "罗", "薛", "贺",
  "顾", "梁", "宋", "叶", "温", "程", "陆", "丁", "徐", "孟", "尹", "邵",
];
const GIVEN_NAMES = [
  "雨桐", "子涵", "思远", "明轩", "嘉宁", "悦琪", "欣怡", "宇航", "晨曦", "若溪",
  "致远", "诗涵", "浩然", "佳颖", "星辰", "安然", "奕凡", "书瑶", "俊杰", "语嫣",
  "天翊", "清禾", "景行", "知微", "乐安", "沐辰", "一诺", "锦程", "舒然", "初夏",
  "望舒", "泽宇", "可馨", "博闻", "曼青", "怀远", "映雪", "南风", "梓萌", "修远",
];

function buildNaturalUniqueNames(count: number, reserved: Set<string>): string[] {
  const candidates: string[] = [];
  for (const s of SURNAMES) {
    for (const g of GIVEN_NAMES) {
      const full = `${s}${g}`;
      if (!reserved.has(full)) candidates.push(full);
    }
  }
  const shuffled = shuffle(candidates);
  const picked: string[] = [];
  const usedSurnamesRecently: string[] = [];
  for (const name of shuffled) {
    if (picked.length >= count) break;
    const sur = name[0];
    // 防止连续 3 人同姓
    if (usedSurnamesRecently.slice(-2).includes(sur)) continue;
    picked.push(name);
    usedSurnamesRecently.push(sur);
  }
  if (picked.length < count) {
    for (const name of shuffled) {
      if (picked.length >= count) break;
      if (!picked.includes(name)) picked.push(name);
    }
  }
  return picked;
}

function makeGpi(stress: number, willpower: number, empathy: number, learning: number, anxiety: number) {
  return {
    gpiRiskDetailsJson: JSON.stringify({
      "*抑郁": round1(anxiety * 0.6),
      "*焦虑": round1(anxiety),
      "*反传统": 0.6,
      "*标新立异": 0.9,
      "*敏感多疑": round1(anxiety * 0.5),
      "*过度情绪化": round1(anxiety * 0.7),
      过度自信: 1.9,
      过度表现: 1.4,
      苛刻强迫: 1.1,
      孤僻冷漠: 0.6,
    }),
    gpiCompetencyJson: JSON.stringify({
      清晰化展示: round1((empathy + 6.8) / 2),
      洞察的: round1((learning + 6.5) / 2),
      同理心: round1(empathy),
      责任感: round1((willpower + 6.2) / 2),
      结果驱动: round1((stress + willpower) / 2),
      成功愿望: 6.4,
      抗压性: round1(stress),
      意志力: round1(willpower),
      积极期望: 7.4,
      乐观的: 7.8,
      支持性: 8.1,
      敏锐学习: round1(learning),
    }),
    gpiValuesJson: JSON.stringify({
      经济: 6.8,
      安全: 8.2,
      舒适生活: 7.1,
      同事关系: 7.6,
      传统: 4.8,
      利他: 7.2,
      认可: 6.0,
      成就: 6.6,
      权力: 4.1,
      自主: 4.5,
      专业: 6.9,
      挑战: round1(stress * 0.78),
    }),
  };
}

function buildStandardScores(targetMode: "pass" | "high" | "fail" | "in_progress") {
  if (targetMode === "high") {
    return {
      day1Attendance: 5,
      day1Task: 5,
      day1Video: 10,
      day2Attendance: 5,
      day2Task: 5,
      day2Practice: 10,
      day2Video: 10,
      day3Attendance: 5,
    };
  }
  if (targetMode === "fail") {
    return {
      day1Attendance: 5,
      day1Task: 4,
      day1Video: 6,
      day2Attendance: 5,
      day2Task: 4,
      day2Practice: 5,
      day2Video: 5,
      day3Attendance: 4,
    };
  }
  if (targetMode === "in_progress") {
    return {
      day1Attendance: 5,
      day1Task: 5,
      day1Video: 8,
      day2Attendance: 5,
      day2Task: 4,
      day2Practice: 7,
      day2Video: 7,
      day3Attendance: 0,
    };
  }
  const extra = randInt(0, 4);
  return {
    day1Attendance: 5,
    day1Task: 5,
    day1Video: Math.min(10, 8 + (extra >= 1 ? 1 : 0)),
    day2Attendance: 5,
    day2Task: 5,
    day2Practice: Math.min(10, 9 + (extra >= 2 ? 1 : 0)),
    day2Video: Math.min(10, 8 + (extra >= 3 ? 1 : 0)),
    day3Attendance: 5,
  };
}

function buildRubricScores(targetTotal: number) {
  const baseItem = targetTotal / 5;
  const scores: Record<string, number> = {};
  let sum = 0;
  MENTORSHIP_RUBRIC_ITEMS.forEach((item, idx) => {
    const val =
      idx === 4
        ? round1(Math.max(8, Math.min(20, targetTotal - sum)))
        : round1(Math.max(8, Math.min(20, baseItem + (idx % 2 === 0 ? 0.5 : -0.5))));
    scores[item.key] = val;
    sum += val;
  });
  return { scores, sum: round1(sum) };
}

const UNIVERSITIES = [
  { name: "北京师范大学", tag: "指定师范类", hq: true },
  { name: "首都师范大学", tag: "指定师范类", hq: true },
  { name: "华东师范大学", tag: "985", hq: true },
  { name: "北京外国语大学", tag: "指定语言类", hq: true },
  { name: "上海外国语大学", tag: "指定语言类", hq: true },
  { name: "北京化工大学", tag: "211", hq: true },
  { name: "北京林业大学", tag: "211", hq: true },
  { name: "中国传媒大学", tag: "双一流", hq: true },
  { name: "河北师范大学", tag: "普通本科", hq: false },
  { name: "北京联合大学", tag: "普通本科", hq: false },
  { name: "天津外国语大学", tag: "指定语言类", hq: true },
  { name: "北京语言大学", tag: "指定语言类", hq: true },
];

const MAJORS_BY_PROJECT: Record<string, Array<{ major: string; cat: string }>> = {
  双语故事: [
    { major: "英语教育", cat: "语言专业" },
    { major: "翻译（笔译）", cat: "语言专业" },
    { major: "学前教育", cat: "教育师范" },
  ],
  宝贝素养: [
    { major: "小学教育", cat: "教育师范" },
    { major: "学前教育", cat: "教育师范" },
    { major: "发展心理学", cat: "人文社科" },
  ],
  科学素养: [
    { major: "物理学", cat: "理工科" },
    { major: "材料科学与工程", cat: "理工科" },
    { major: "科学教育", cat: "教育师范" },
  ],
  人文素养: [
    { major: "汉语言文学", cat: "人文社科" },
    { major: "历史学", cat: "人文社科" },
    { major: "学科教学（语文）", cat: "教育师范" },
  ],
};

const CHANNELS = ["BOSS直聘", "内推", "校招", "智联", "公众号"] as const;
const CERT_STATUSES = ["已持证", "已持证", "已持证", "笔试已通过", "无教资"] as const;
const HOMETOWNS = ["北京", "河北廊坊", "河北保定", "天津", "山东济南", "河南郑州", "山西太原", "江苏南京"];
const CHURN_REASONS = [
  { primary: "工作负荷", secondary: "首班备课与排课负荷偏高", category: "工作强度与负荷", raw: "连续跨校区排课叠加首班备课压力较大" },
  { primary: "通勤与地点", secondary: "跨校区通勤耗时较长", category: "通勤与排课", raw: "往返单程超过 80 分钟，身体疲惫" },
  { primary: "个人规划", secondary: "读研/考公时间冲突", category: "个人学业与规划", raw: "准备研究生复试/公务员考试难以兼顾" },
  { primary: "岗位适配", secondary: "家校沟通与续费节奏不适应", category: "岗位匹配度", raw: "对周末上课及家长沟通节奏不太适应" },
  { primary: "薪酬福利", secondary: "转正前过渡期收入低于预期", category: "薪酬与待遇", raw: "实习期课时较少，过渡期收入与预期有差距" },
] as const;

const PROJECT_SUPERVISOR: Record<string, string> = {
  双语故事: "李思齐",
  宝贝素养: "王雪",
  科学素养: "杜伊婷",
  人文素养: "鲁艺",
};
const PROJECT_TRAINER: Record<string, string> = {
  双语故事: "李壮",
  宝贝素养: "高乐然",
  科学素养: "祁琪",
  人文素养: "宋晓滢",
};
const PROJECT_MENTORS: Record<string, string[]> = {
  双语故事: ["刘嘉翼"],
  宝贝素养: ["甘文慧", "陈美珊", "王新宇", "李佳颖", "王子一", "石瑶"],
  科学素养: ["祁琪"],
  人文素养: ["宋晓滢"],
};

function cohortKeyForOnboard(onboardDate: string): "c1" | "c2" | "c3" | "c4" {
  if (onboardDate < "2026-05-18") return "c1";
  if (onboardDate < "2026-07-08") return "c2";
  if (onboardDate < "2026-09-22") return "c3";
  return "c4";
}

async function main() {
  const datasourceUrl = assertSafeTargetUrl(process.env.DATABASE_URL);
  const prisma = new PrismaClient({ datasourceUrl });

  try {
    const existingUsers = await prisma.user.count();
    if (existingUsers > 0) {
      throw new Error("目标库非空，请先删除并重新执行 prisma db push 后再运行本脚本。");
    }

    // 1. V4 内置 T1 / T2 / T3 评分模板
    const rubricIds = await ensureDefaultRubricTemplates(
      prisma as unknown as Parameters<typeof ensureDefaultRubricTemplates>[0],
      "showcase"
    );
    const t1VersionId = rubricIds.rehearsal_t1_v1.versionId;
    const t2VersionId = rubricIds.parent_meeting_t2_v1.versionId;
    const t3VersionId = rubricIds.inspection_t3_v1.versionId;

    // 2. 系统配置（仅 4 个核心项目）
    await prisma.systemConfig.create({
      data: {
        id: "default",
        mentorWeight: 60,
        businessWeight: 20,
        dailyWeight: 20,
        pointsThreshold: 50,
        maxRetrainRounds: 1,
        shortChurnDays: 90,
        mentorOverdueDays: 7,
        mentorOverdueDaysLate: 14,
        projectsJson: JSON.stringify(PROJECTS),
        drawGroupsJson: JSON.stringify(DRAW_GROUPS),
        campusesJson: JSON.stringify(CAMPUSES),
      },
    });
    await prisma.configAuditLog.create({
      data: {
        operatorName: "裴维森",
        operatorRole: "素养智学部总监",
        summary: "初始化全流程演示配置：导师 60% / 授课转化 20% / 项目日常 20%，标准积分门槛 50 分",
      },
    });

    // 3. 2026 年度项目目标（完整基期，0 待补基期）
    const targets = [
      { project: "双语故事", fiscalYear: 2026, hiringTargetCount: 32, currentStagePlanPct: 75, targetOnboardRate: 68, targetRetention90: 74, targetChurnRate: 24, yoyOnboardCount: 28, yoyRetention90: 68.5, yoyRenewalRate: 74.0, prevMonthRetention90: 71.0, prevPeriodLabel: "2026-11", updatedBy: "孙凤宇" },
      { project: "宝贝素养", fiscalYear: 2026, hiringTargetCount: 36, currentStagePlanPct: 70, targetOnboardRate: 70, targetRetention90: 76, targetChurnRate: 22, yoyOnboardCount: 31, yoyRetention90: 70.0, yoyRenewalRate: 76.5, prevMonthRetention90: 72.5, prevPeriodLabel: "2026-11", updatedBy: "王雪" },
      { project: "科学素养", fiscalYear: 2026, hiringTargetCount: 28, currentStagePlanPct: 78, targetOnboardRate: 66, targetRetention90: 72, targetChurnRate: 26, yoyOnboardCount: 25, yoyRetention90: 67.0, yoyRenewalRate: 72.0, prevMonthRetention90: 70.0, prevPeriodLabel: "2026-11", updatedBy: "杜伊婷" },
      { project: "人文素养", fiscalYear: 2026, hiringTargetCount: 28, currentStagePlanPct: 80, targetOnboardRate: 69, targetRetention90: 75, targetChurnRate: 23, yoyOnboardCount: 24, yoyRetention90: 71.5, yoyRenewalRate: 77.5, prevMonthRetention90: 74.0, prevPeriodLabel: "2026-11", updatedBy: "鲁艺" },
    ];
    for (const t of targets) {
      await prisma.projectAnnualTarget.create({ data: t });
    }

    // 4. 培训方案模板与期次
    const stdTemplate = await prisma.preServiceTemplate.create({
      data: {
        name: "标准开营版（3天50分门槛）",
        description: "包含开营日+3天分段出勤/任务/演练/视频及试讲，总分>=50分取得终试抽签资格",
        hasOpening: true,
        passMode: "points",
        pointsThreshold: 50,
        itemsJson: JSON.stringify(DEFAULT_STANDARD_TEMPLATE_ITEMS),
        isDefault: true,
        isActive: true,
        createdBy: "贠丹",
      },
    });
    const liteTemplate = await prisma.preServiceTemplate.create({
      data: {
        name: "精简直通版（无开营培训）",
        description: "适用于单项目小批量补招：不开大营，直接随班跟课练课并参加终试抽签",
        hasOpening: false,
        passMode: "none",
        pointsThreshold: 0,
        itemsJson: JSON.stringify(DEFAULT_LITE_TEMPLATE_ITEMS),
        isDefault: false,
        isActive: true,
        createdBy: "贠丹",
      },
    });

    const cohortDefs = [
      { key: "c1", name: "FY26Q4-春招一期", startDate: "2026-03-02", endDate: "2026-03-04", status: "已结营", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, isLite: false, drawLocked: true },
      { key: "c2", name: "FY26Q4-春招二期", startDate: "2026-05-11", endDate: "2026-05-13", status: "已结营", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, isLite: false, drawLocked: true },
      { key: "c3", name: "FY27Q1-暑期一期", startDate: "2026-07-01", endDate: "2026-07-03", status: "已结营", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, isLite: false, drawLocked: true },
      { key: "c4", name: "FY27Q2-秋招一期", startDate: "2026-09-14", endDate: "2026-09-16", status: "已结营", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, isLite: false, drawLocked: true },
      { key: "c5", name: "FY27Q2-冬训一期", startDate: "2026-12-14", endDate: "2026-12-16", status: "进行中", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, isLite: false, drawLocked: false },
      { key: "c6", name: "FY27Q2-科学直通班", startDate: "2026-12-18", endDate: "2026-12-20", status: "进行中", mode: "single", projects: ["科学素养"], templateId: liteTemplate.id, isLite: true, drawLocked: false },
    ] as const;
    const cohortMap: Record<string, { id: string; startDate: string; endDate: string; name: string; isLite: boolean }> = {};
    for (const c of cohortDefs) {
      const row = await prisma.cohort.create({
        data: {
          name: c.name,
          businessLine: c.mode === "multi" ? "素养四项目" : c.projects[0],
          startDate: c.startDate,
          endDate: c.endDate,
          pointsThreshold: c.isLite ? 0 : 50,
          status: c.status,
          mode: c.mode,
          projectsJson: JSON.stringify(c.projects),
          opsOwnerName: "付鑫",
          leadTrainersJson: JSON.stringify(c.projects.map((p) => PROJECT_TRAINER[p])),
          templateId: c.templateId,
          drawLocked: c.drawLocked,
          drawLockedAt: c.drawLocked ? `${c.endDate} 14:00` : null,
        },
      });
      cohortMap[c.key] = { id: row.id, startDate: c.startDate, endDate: c.endDate, name: c.name, isLite: c.isLite };
    }

    // 5. 9 位导师库（9/9 均绑定真实账号，消除交接签收断链）
    const mentorDefs = [
      { name: "甘文慧", project: "宝贝素养", campus: "海淀中关村校区", level: "精英导师", specialty: "宝贝素养 / 低幼段磨课与课堂指令", maxCapacity: 6 },
      { name: "陈美珊", project: "宝贝素养", campus: "朝阳望京校区", level: "精英导师", specialty: "宝贝素养 / 体验课转化与亲和力", maxCapacity: 6 },
      { name: "王新宇", project: "宝贝素养", campus: "海淀五道口校区", level: "资深导师", specialty: "宝贝素养 / S1-S2 课堂互动", maxCapacity: 6 },
      { name: "李佳颖", project: "宝贝素养", campus: "西城金融街校区", level: "资深导师", specialty: "宝贝素养 / 家校沟通与常规带班", maxCapacity: 6 },
      { name: "王子一", project: "宝贝素养", campus: "朝阳大悦城校区", level: "认证导师", specialty: "宝贝素养 / 教学节奏打磨", maxCapacity: 6 },
      { name: "石瑶", project: "宝贝素养", campus: "丰台科技园校区", level: "认证导师", specialty: "宝贝素养 / 配班到主班过渡", maxCapacity: 6 },
      { name: "刘嘉翼", project: "双语故事", campus: "海淀中关村校区", level: "精英导师", specialty: "双语故事 / 英文绘本情景代入与 C 体系", maxCapacity: 18 },
      { name: "祁琪", project: "科学素养", campus: "东城崇文门校区", level: "资深导师", specialty: "科学素养 / 科学实验启发引导", maxCapacity: 18 },
      { name: "宋晓滢", project: "人文素养", campus: "西城金融街校区", level: "资深导师", specialty: "人文素养 / L1 大班文史深度拓展", maxCapacity: 18 },
    ];
    const mentorMap: Record<string, string> = {};
    for (const m of mentorDefs) {
      const row = await prisma.mentorProfile.create({ data: { ...m, status: "可带教" } });
      mentorMap[m.name] = row.id;
    }

    // 6. 25 个员工账号（含全部 9 位导师账号）
    const defaultPasswordHash = hashPassword("123456");
    const staffUsers = [
      { username: "admin", name: "系统管理员", role: "sys_admin", roles: ["sys_admin"], project: "", projects: [] as string[], employeeCode: "E0001", email: "admin@company.local", department: "数字化与IT运维" },
      { username: "maochengyi", name: "毛成轶", role: "principal", roles: ["principal"], project: "", projects: [] as string[], employeeCode: "E0002", email: "maochengyi@company.local", department: "校长室" },
      { username: "peiweisen", name: "裴维森", role: "director", roles: ["director"], project: "", projects: [] as string[], employeeCode: "E0003", email: "peiweisen@company.local", department: "素养智学部总监" },
      { username: "yueyuanyuan", name: "岳圆圆", role: "teaching_center_mgr", roles: ["teaching_center_mgr"], project: "", projects: [] as string[], employeeCode: "E0004", email: "yueyuanyuan@company.local", department: "教学管理中心" },
      { username: "sunfengyu", name: "孙凤宇", role: "project_manager", roles: ["project_manager"], project: "双语故事", projects: [...PROJECTS], employeeCode: "E0011", email: "sunfengyu@company.local", department: "素养项目部" },
      { username: "duyiting", name: "杜伊婷", role: "project_supervisor", roles: ["project_supervisor", "project_manager"], project: "科学素养", projects: ["科学素养", "宝贝素养"], employeeCode: "E0012", email: "duyiting@company.local", department: "素养低幼与科学项目部" },
      { username: "lisiqi", name: "李思齐", role: "project_supervisor", roles: ["project_supervisor"], project: "双语故事", projects: ["双语故事"], employeeCode: "E0101", email: "lisiqi@company.local", department: "双语故事项目组" },
      { username: "wangxue", name: "王雪", role: "project_supervisor", roles: ["project_supervisor"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "E0102", email: "wangxue@company.local", department: "宝贝素养项目组" },
      { username: "luyi", name: "鲁艺", role: "project_supervisor", roles: ["project_supervisor"], project: "人文素养", projects: ["人文素养"], employeeCode: "E0103", email: "luyi@company.local", department: "人文素养项目组" },
      { username: "wangxinrui", name: "王欣蕊", role: "hr_lead", roles: ["hr_lead"], project: "", projects: [] as string[], employeeCode: "E0201", email: "wangxinrui@company.local", department: "人力招聘组" },
      { username: "hanzhiqing", name: "韩芷晴", role: "hr_specialist", roles: ["hr_specialist"], project: "", projects: [] as string[], employeeCode: "E0202", email: "hanzhiqing@company.local", department: "人力招聘组" },
      { username: "yundan", name: "贠丹", role: "training_lead", roles: ["training_lead"], project: "", projects: [] as string[], employeeCode: "E0301", email: "yundan@company.local", department: "新师培训组" },
      { username: "fuxin", name: "付鑫", role: "training_specialist", roles: ["training_specialist"], project: "", projects: [] as string[], employeeCode: "E0302", email: "fuxin@company.local", department: "新师培训组" },
      { username: "mayuwei", name: "马钰薇", role: "mentor_supervisor", roles: ["mentor_supervisor"], project: "", projects: [] as string[], employeeCode: "E0303", email: "mayuwei@company.local", department: "新师导师管理组" },
      { username: "lizhuang", name: "李壮", role: "trainer", roles: ["trainer"], project: "双语故事", projects: ["双语故事"], employeeCode: "E0401", email: "lizhuang@company.local", department: "双语故事培训组" },
      { username: "gaoleran", name: "高乐然", role: "trainer", roles: ["trainer"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "E0402", email: "gaoleran@company.local", department: "宝贝素养培训组" },
      { username: "qiqi", name: "祁琪", role: "trainer", roles: ["trainer", "mentor"], project: "科学素养", projects: ["科学素养"], employeeCode: "E0403", email: "qiqi@company.local", department: "科学素养教研带教组", mentorProfileId: mentorMap["祁琪"] },
      { username: "songxiaoying", name: "宋晓滢", role: "trainer", roles: ["trainer", "mentor"], project: "人文素养", projects: ["人文素养"], employeeCode: "E0404", email: "songxiaoying@company.local", department: "人文素养教研带教组", mentorProfileId: mentorMap["宋晓滢"] },
      { username: "ganwenhui", name: "甘文慧", role: "mentor", roles: ["mentor"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "E0501", email: "ganwenhui@company.local", department: "宝贝素养导师组", mentorProfileId: mentorMap["甘文慧"] },
      { username: "chenmeishan", name: "陈美珊", role: "mentor", roles: ["mentor"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "E0502", email: "chenmeishan@company.local", department: "宝贝素养导师组", mentorProfileId: mentorMap["陈美珊"] },
      { username: "wangxinyu", name: "王新宇", role: "mentor", roles: ["mentor"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "E0503", email: "wangxinyu@company.local", department: "宝贝素养导师组", mentorProfileId: mentorMap["王新宇"] },
      { username: "lijiaying", name: "李佳颖", role: "mentor", roles: ["mentor"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "E0504", email: "lijiaying@company.local", department: "宝贝素养导师组", mentorProfileId: mentorMap["李佳颖"] },
      { username: "wangziyi", name: "王子一", role: "mentor", roles: ["mentor"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "E0505", email: "wangziyi@company.local", department: "宝贝素养导师组", mentorProfileId: mentorMap["王子一"] },
      { username: "shiyao", name: "石瑶", role: "mentor", roles: ["mentor"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "E0506", email: "shiyao@company.local", department: "宝贝素养导师组", mentorProfileId: mentorMap["石瑶"] },
      { username: "liujiayi", name: "刘嘉翼", role: "mentor", roles: ["mentor"], project: "双语故事", projects: ["双语故事"], employeeCode: "E0507", email: "liujiayi@company.local", department: "双语故事导师组", mentorProfileId: mentorMap["刘嘉翼"] },
    ];
    const userMap: Record<string, { id: string; name: string }> = {};
    const mentorUserByName: Record<string, { id: string; name: string }> = {};
    for (const u of staffUsers) {
      const row = await prisma.user.create({
        data: {
          username: u.username,
          password: defaultPasswordHash,
          name: u.name,
          role: u.role,
          rolesJson: JSON.stringify(u.roles),
          project: u.project,
          projectsJson: JSON.stringify(u.projects),
          employeeCode: u.employeeCode,
          email: u.email,
          isActive: true,
          department: u.department,
          mentorProfileId: u.mentorProfileId ?? null,
        },
      });
      userMap[u.username] = { id: row.id, name: row.name };
      if (u.mentorProfileId) mentorUserByName[u.name] = { id: row.id, name: row.name };
    }
    const trainerUserByProject: Record<string, { id: string; name: string }> = {
      双语故事: userMap.lizhuang,
      宝贝素养: userMap.gaoleran,
      科学素养: userMap.qiqi,
      人文素养: userMap.songxiaoying,
    };
    const supervisorUserByProject: Record<string, { id: string; name: string }> = {
      双语故事: userMap.lisiqi,
      宝贝素养: userMap.wangxue,
      科学素养: userMap.duyiting,
      人文素养: userMap.luyi,
    };

    // 7. 批磨课场次（按 4 个时间点建场，保证关联磨课记录的 logDate === sessionDate！）
    const REHEARSAL_DATES = ["2026-04-20", "2026-07-20", "2026-10-18", "2026-12-10"] as const;
    const rehearsalSessions: Record<string, Record<string, string>> = {};
    for (const project of PROJECTS) {
      rehearsalSessions[project] = {};
      for (const sessionDate of REHEARSAL_DATES) {
        const s = await prisma.rehearsalEvaluationSession.create({
          data: {
            title: `${fiscalQuarterOf(sessionDate)}-${project} 批磨课互评 (${sessionDate.slice(5)})`,
            sessionDate,
            project,
            reviewerName: PROJECT_MENTORS[project][0],
            importedBy: "贠丹",
            templateVersionId: t1VersionId,
            sessionReflection: `${project} 本轮集体磨课重点打磨教学指令清晰度、分层提问与课堂过渡衔接，整体课堂节奏明显提升。`,
          },
        });
        rehearsalSessions[project][sessionDate] = s.id;
      }
    }

    // 8. 课检场次（按入职周期分 4 场 T3 + 2 场 T2，确保每场只含当时在岗教师，且保留 1 场待汇总推送）
    const t3Configs = [
      { key: "spring", title: "FY26Q4-春招批次 新教师课检", inspectionDate: "2026-05-20", campus: "海淀中关村校区", status: "已汇总推送" },
      { key: "summer", title: "FY27Q1-暑期批次 新教师课检", inspectionDate: "2026-08-25", campus: "朝阳望京校区", status: "已汇总推送" },
      { key: "autumn", title: "FY27Q2-秋招批次 新教师课检", inspectionDate: "2026-11-18", campus: "西城金融街校区", status: "已汇总推送" },
      { key: "winter", title: "FY27Q2-冬季批次 新教师课检", inspectionDate: "2026-12-12", campus: "海淀中关村校区", status: "待汇总推送" },
    ] as const;
    const t3SessionMap: Record<string, { id: string; date: string; status: string }> = {};
    for (const cfg of t3Configs) {
      const s = await prisma.qualityInspectionSession.create({
        data: {
          title: cfg.title,
          inspectionDate: cfg.inspectionDate,
          campus: cfg.campus,
          venue: "教研室 A",
          scene: "inspection",
          templateVersionId: t3VersionId,
          organizerName: "岳圆圆",
          importedBy: "付鑫",
          status: cfg.status,
        },
      });
      t3SessionMap[cfg.key] = { id: s.id, date: cfg.inspectionDate, status: cfg.status };
    }

    const t2Configs = [
      { key: "autumn", title: "FY27Q2-双语与宝贝 家长会课检（11月）", inspectionDate: "2026-11-28", campus: "海淀中关村校区", status: "已汇总推送" },
      { key: "winter", title: "FY27Q2-双语与宝贝 家长会课检（12月）", inspectionDate: "2026-12-15", campus: "海淀五道口校区", status: "已汇总推送" },
    ] as const;
    const t2SessionMap: Record<string, { id: string; date: string; status: string }> = {};
    for (const cfg of t2Configs) {
      const s = await prisma.qualityInspectionSession.create({
        data: {
          title: cfg.title,
          inspectionDate: cfg.inspectionDate,
          campus: cfg.campus,
          venue: "家长会展厅 203",
          scene: "parent_meeting",
          templateVersionId: t2VersionId,
          organizerName: "岳圆圆",
          importedBy: "付鑫",
          status: cfg.status,
        },
      });
      t2SessionMap[cfg.key] = { id: s.id, date: cfg.inspectionDate, status: cfg.status };
    }

    // 9. 全量 150 位教师规划（4 项目均衡，严格覆盖全部生命周期与边缘流转）
    const benchmarkNames = ["高诗雨", "刘文静", "陈知微", "周景行", "郭嘉宁", "林晓晴", "谢明轩", "郑雨桐"];
    const reservedNames = new Set([
      ...staffUsers.map((u) => u.name),
      ...mentorDefs.map((m) => m.name),
      ...benchmarkNames,
    ]);
    const poolNames = buildNaturalUniqueNames(150, reservedNames);
    let nameIdx = 0;
    let seq = 1;

    const benchmarkIds: Record<string, string> = {};
    type CampCandidate = {
      id: string;
      name: string;
      project: string;
      mentorName: string;
      isGuo?: boolean;
      isLin?: boolean;
    };
    const autumnCampMembers: CampCandidate[] = [];
    const winterCampMembers: CampCandidate[] = [];
    let totalTeachers = 0;
    let leaveRequestsCreated = 0;
    let pendingAlertsTarget = 0;
    let resolvedAlertsTarget = 0;

    const independentDates = [
      "2026-03-10", "2026-03-22", "2026-04-08", "2026-04-20",
      "2026-05-18", "2026-06-05", "2026-06-22", "2026-07-08",
      "2026-07-20", "2026-08-18",
    ];
    const probationDates = [
      "2026-09-28", // idx 0: 秋季营已结营 + 待主管审批(转正)
      "2026-10-05", // idx 1: 秋季营已结营 + 待复核(2项) / 待主管审批(2项)
      "2026-10-16", // idx 2: 延期观察中(前 2 项目)
      "2026-10-24", // idx 3: 常规试用期
      "2026-11-12", // idx 4: 常规试用期
      "2026-11-26", // idx 5: 刚入职不足1月（已配导师已签收）
      "2026-12-20", // idx 6: 刚入职3天（前2项目待配导师，后2项目待导师签收）
    ];
    const shortChurnPlans = [
      { onboard: "2026-06-24", tenure: 12 }, // 2周内 -> 2026-07-05 离职
      { onboard: "2026-07-22", tenure: 14 }, // 2周内 -> 2026-08-04 离职
      { onboard: "2026-07-25", tenure: 38 }, // 15-60天 -> 2026-08-31 离职
      { onboard: "2026-08-12", tenure: 52 }, // 15-60天 -> 2026-10-02 离职
      { onboard: "2026-09-05", tenure: 76 }, // 61-120天(<=90天) -> 2026-11-19 离职
    ];
    const regularChurnPlans = [
      { onboard: "2026-05-20", leave: "2026-09-12", afterRegularize: true },  // 转正后离职(116天)
      { onboard: "2026-06-15", leave: "2026-12-06", afterRegularize: false }, // 试用后期常规离职(175天)
    ];

    for (let pIdx = 0; pIdx < PROJECTS.length; pIdx += 1) {
      const project = PROJECTS[pIdx];
      const trainer = PROJECT_TRAINER[project];
      const trainerUser = trainerUserByProject[project];
      const supervisor = PROJECT_SUPERVISOR[project];
      const supervisorUser = supervisorUserByProject[project];
      const mentors = PROJECT_MENTORS[project];
      const majors = MAJORS_BY_PROJECT[project];
      const activeCohortKey = project === "科学素养" ? "c6" : "c5";
      const nextTransferTarget = PROJECTS[(pIdx + 1) % PROJECTS.length];

      type SlotKind =
        | "independent"
        | "probation"
        | "onboarding_camp"
        | "short_churn"
        | "regular_churn"
        | "probation_fail"
        | "pending_onboard"
        | "director"
        | "hr"
        | "principal"
        | "preservice"
        | "transfer_pending"
        | "waiting_camp"
        | "retrain"
        | "preservice_fail"
        | "withdrawn";

      const slots: Array<{ kind: SlotKind; idx: number }> = [];
      for (let i = 0; i < 10; i += 1) slots.push({ kind: "independent", idx: i });
      for (let i = 0; i < 7; i += 1) slots.push({ kind: "probation", idx: i });
      slots.push({ kind: "onboarding_camp", idx: 0 });
      for (let i = 0; i < 5; i += 1) slots.push({ kind: "short_churn", idx: i });
      for (let i = 0; i < 2; i += 1) slots.push({ kind: "regular_churn", idx: i });
      slots.push({ kind: "probation_fail", idx: 0 });
      for (let i = 0; i < 2; i += 1) slots.push({ kind: "pending_onboard", idx: i });
      slots.push({ kind: "director", idx: 0 });
      slots.push({ kind: "hr", idx: 0 });
      slots.push({ kind: "principal", idx: 0 });
      for (let i = 0; i < 2; i += 1) slots.push({ kind: "preservice", idx: i });
      if (project === "双语故事" || project === "人文素养") {
        slots.push({ kind: "transfer_pending", idx: 0 });
      }
      if (project === "科学素养" || project === "双语故事") {
        slots.push({ kind: "waiting_camp", idx: 0 });
      }
      slots.push({ kind: "retrain", idx: 0 });
      slots.push({ kind: "preservice_fail", idx: 0 });
      slots.push({ kind: "withdrawn", idx: 0 });

      for (const slot of slots) {
        const currentSeq = seq++;
        const isGao = project === "科学素养" && slot.kind === "waiting_camp";
        const isLiuWj = project === "宝贝素养" && slot.kind === "preservice" && slot.idx === 0;
        const isChenZw = project === "科学素养" && slot.kind === "retrain";
        const isZhouJx = project === "人文素养" && slot.kind === "pending_onboard" && slot.idx === 0;
        const isGuoJn = project === "宝贝素养" && slot.kind === "onboarding_camp";
        const isLin = project === "双语故事" && slot.kind === "probation" && slot.idx === 0;
        const isXieMx = project === "宝贝素养" && slot.kind === "independent" && slot.idx === 0;
        const isZhengYt = project === "科学素养" && slot.kind === "short_churn" && slot.idx === 0;

        const name = isGao
          ? "高诗雨"
          : isLiuWj
            ? "刘文静"
            : isChenZw
              ? "陈知微"
              : isZhouJx
                ? "周景行"
                : isGuoJn
                  ? "郭嘉宁"
                  : isLin
                    ? "林晓晴"
                    : isXieMx
                      ? "谢明轩"
                      : isZhengYt
                        ? "郑雨桐"
                        : poolNames[nameIdx++];

        const candidateCode = `C2026${String(currentSeq).padStart(4, "0")}`;
        const phone = `139${String(10000000 + currentSeq * 7919).slice(0, 8)}`;
        const uni = isXieMx
          ? UNIVERSITIES[0]
          : isLin
            ? UNIVERSITIES[3]
            : UNIVERSITIES[(currentSeq + pIdx * 3) % UNIVERSITIES.length];
        const maj = majors[(currentSeq + slot.idx) % majors.length];
        const gender = isXieMx ? "男" : isLin || isLiuWj || isGao || isGuoJn || isZhengYt ? "女" : currentSeq % 4 === 0 ? "男" : "女";
        const ageChoices = [22, 23, 24, 25, 26, 27, 28, 29, 30];
        const age = isLin ? 26 : isXieMx ? 25 : isGuoJn ? 24 : ageChoices[(currentSeq * 3 + pIdx) % ageChoices.length];
        const education = isLin || isZhouJx ? "硕士" : currentSeq % 3 === 0 ? "硕士" : "本科";
        const isHighQualityEdu = uni.hq || education === "硕士";
        const channel = isXieMx ? "内推" : isLin ? "BOSS直聘" : CHANNELS[(currentSeq + pIdx) % CHANNELS.length];
        const certStatus = isXieMx || isLin || isZhouJx ? "已持证" : CERT_STATUSES[(currentSeq + slot.idx) % CERT_STATUSES.length];
        const hometown = isLin || isXieMx ? "北京" : HOMETOWNS[(currentSeq + pIdx * 2) % HOMETOWNS.length];
        const isLocal = hometown === "北京";
        const graduationYear = age <= 22 ? 2027 : age <= 24 ? 2026 : 2024;
        const isUngraduated = graduationYear >= 2027;
        const hasCivilServicePlan = slot.kind === "short_churn" ? currentSeq % 2 === 0 : currentSeq % 6 === 0;
        const classRole = isXieMx || isLin || isGuoJn ? "主班" : currentSeq % 3 === 0 ? "配班" : "主班";
        const contractType = isUngraduated ? "劳务" : "正式";
        const campus = CAMPUSES[(currentSeq + pIdx) % CAMPUSES.length];

        let stage = "职前培训中";
        let campStatus = "已报到";
        let trainingRound = 1;
        let admissionGate = "";
        let pendingTransferProject = "";
        let transferRequestedBy = "";
        let transferRequestNote = "";
        let onboardDate: string | null = null;
        let poolExitDate: string | null = null;
        let onboardWeeks = 0;
        let finalDecisionStatus = "待定";
        let finalDecisionAt: string | null = null;
        let isExcellent = false;
        let cohortKey: "c1" | "c2" | "c3" | "c4" | "c5" | "c6" = "c3";
        let mentorName = "";
        let mentorId: string | null = null;
        let shouldCreateHandoff = true;
        let hasEnrollment = true;
        let enrollStatus = "完成";
        let scoreMode: "pass" | "high" | "fail" | "in_progress" = "pass";
        let leaveDate: string | null = null;
        let churnInfo: { leaveDate: string; tenureDays: number; window: string; primary: string; secondary: string; category: string; raw: string } | null = null;
        let afterRegularizeChurn = false;

        if (slot.kind === "independent") {
          stage = "独立阶段";
          admissionGate = "approved";
          onboardDate = independentDates[slot.idx];
          cohortKey = cohortKeyForOnboard(onboardDate);
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = Math.max(12, Math.floor(calcTenureDays(onboardDate, TODAY) / 7));
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          isExcellent = isXieMx || slot.idx < 2;
          scoreMode = isExcellent ? "high" : "pass";
          mentorName = isXieMx ? "甘文慧" : mentors[slot.idx % mentors.length];
          mentorId = mentorMap[mentorName];
        } else if (slot.kind === "probation") {
          stage = "项目试用期";
          admissionGate = "approved";
          onboardDate = probationDates[slot.idx];
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = Math.max(1, Math.floor(calcTenureDays(onboardDate, TODAY) / 7));
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          // idx 6：前 2 项目待配导师（2026-12-20 入职 3 天），后 2 项目已配导师但待导师签收
          const isUnassignedDemo = slot.idx === 6 && pIdx < 2;
          const isPendingReceiptDemo = slot.idx === 6 && pIdx >= 2;
          if (!isUnassignedDemo) {
            mentorName = isLin ? "刘嘉翼" : mentors[slot.idx % mentors.length];
            mentorId = mentorMap[mentorName];
            shouldCreateHandoff = !isPendingReceiptDemo;
          }
        } else if (slot.kind === "onboarding_camp") {
          stage = "岗前培训中";
          admissionGate = "approved";
          onboardDate = "2026-12-19"; // c4 已结营后入职，正在参加 2026-12-21..24 冬季进行中营期
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = 1;
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          mentorName = isGuoJn ? "陈美珊" : mentors[0];
          mentorId = mentorMap[mentorName];
        } else if (slot.kind === "short_churn") {
          const plan = shortChurnPlans[slot.idx];
          const lDate = addDays(plan.onboard, plan.tenure - 1);
          const tenureDays = calcTenureDays(plan.onboard, lDate);
          const reason = isZhengYt ? CHURN_REASONS[0] : CHURN_REASONS[slot.idx % CHURN_REASONS.length];
          stage = "短期离职";
          admissionGate = "approved";
          onboardDate = plan.onboard;
          leaveDate = lDate;
          cohortKey = cohortKeyForOnboard(plan.onboard);
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = Math.max(1, Math.floor(tenureDays / 7));
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          mentorName = mentors[slot.idx % mentors.length];
          mentorId = mentorMap[mentorName];
          churnInfo = { leaveDate: lDate, tenureDays, window: classifyChurnWindow(tenureDays), ...reason };
        } else if (slot.kind === "regular_churn") {
          const plan = regularChurnPlans[slot.idx];
          const tenureDays = calcTenureDays(plan.onboard, plan.leave);
          const reason = CHURN_REASONS[(slot.idx + 2) % CHURN_REASONS.length];
          stage = "常规离职";
          admissionGate = "approved";
          onboardDate = plan.onboard;
          leaveDate = plan.leave;
          afterRegularizeChurn = plan.afterRegularize;
          cohortKey = cohortKeyForOnboard(plan.onboard);
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = Math.floor(tenureDays / 7);
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          mentorName = mentors[(slot.idx + 1) % mentors.length];
          mentorId = mentorMap[mentorName];
          churnInfo = { leaveDate: plan.leave, tenureDays, window: classifyChurnWindow(tenureDays), ...reason };
        } else if (slot.kind === "probation_fail") {
          const ob = "2026-07-12";
          const lDate = "2026-09-25"; // 76 天试用期终止
          const tenureDays = calcTenureDays(ob, lDate);
          stage = "试用期淘汰";
          admissionGate = "approved";
          onboardDate = ob;
          leaveDate = lDate;
          cohortKey = "c3";
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = Math.floor(tenureDays / 7);
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          mentorName = mentors[0];
          mentorId = mentorMap[mentorName];
          churnInfo = {
            leaveDate: lDate,
            tenureDays,
            window: classifyChurnWindow(tenureDays),
            primary: "试用期未达标",
            secondary: "课堂目标达成与家校沟通未通过转正复核",
            category: "岗位匹配度",
            raw: "经过两次延期观察与联听辅导，常规班教学与沟通仍未达独立带班要求",
          };
        } else if (slot.kind === "pending_onboard") {
          stage = "待入职";
          admissionGate = "approved";
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
        } else if (slot.kind === "director") {
          stage = "待总监审批";
          admissionGate = "director";
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
        } else if (slot.kind === "hr") {
          stage = "待人力核验";
          admissionGate = "hr";
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
        } else if (slot.kind === "principal") {
          stage = "待校长终审";
          admissionGate = "principal";
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
        } else if (slot.kind === "preservice") {
          stage = "职前培训中";
          admissionGate = "";
          cohortKey = activeCohortKey;
          enrollStatus = "已入营";
          // 每项目 idx=1 达线待终试初判（trainerQueue 非空！），idx=0 仍在训中
          scoreMode = slot.idx === 1 ? "pass" : "in_progress";
        } else if (slot.kind === "transfer_pending") {
          stage = "职前培训中";
          admissionGate = "";
          cohortKey = "c4";
          enrollStatus = "完成";
          finalDecisionStatus = "待目标项目确认接收";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          pendingTransferProject = nextTransferTarget;
          transferRequestedBy = trainer;
          transferRequestNote = `学科表达与控场更契合「${nextTransferTarget}」方向，建议目标项目接收。`;
        } else if (slot.kind === "waiting_camp") {
          stage = "待入营";
          campStatus = "已确认";
          hasEnrollment = false;
          cohortKey = activeCohortKey;
        } else if (slot.kind === "retrain") {
          stage = "二培待分班";
          campStatus = "已确认";
          trainingRound = 2; // 第 1 轮已结束进入二培待分班
          cohortKey = "c4";
          finalDecisionStatus = "二培";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          enrollStatus = "完成";
        } else if (slot.kind === "preservice_fail") {
          stage = "职前淘汰";
          admissionGate = "rejected";
          cohortKey = "c4";
          finalDecisionStatus = "不通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          enrollStatus = "完成";
          scoreMode = "fail";
        } else if (slot.kind === "withdrawn") {
          stage = OFFER_WITHDRAWN;
          admissionGate = "approved";
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
        }

        const cohort = cohortMap[cohortKey];
        const createdAtDate = addDays(cohort.startDate, -16);
        const hrVerified = ["principal", "pending_onboard", "independent", "probation", "onboarding_camp", "short_churn", "regular_churn", "probation_fail", "withdrawn"].includes(slot.kind);
        const stress = isXieMx
          ? 8.2
          : isLin
            ? 5.8
            : slot.kind === "short_churn" || slot.kind === "probation_fail"
              ? round1(3.0 + rng() * 1.4)
              : slot.kind === "independent"
                ? round1(6.6 + rng() * 2.0)
                : round1(5.2 + rng() * 2.4);
        const willpower = isXieMx
          ? 8.4
          : slot.kind === "short_churn" || slot.kind === "probation_fail"
            ? round1(3.4 + rng() * 1.5)
            : round1(5.8 + rng() * 2.5);
        const empathy = isLin ? 9.0 : isXieMx ? 8.8 : round1(6.8 + rng() * 2.2);
        const learning = isXieMx ? 8.6 : isLin ? 7.8 : round1(6.5 + rng() * 2.2);
        const anxiety = isXieMx
          ? 1.2
          : slot.kind === "short_churn" || slot.kind === "probation_fail"
            ? round1(5.5 + rng() * 2.0)
            : round1(1.4 + rng() * 2.4);
        const gpiBaseScore = round1((stress + willpower + empathy + learning) / 4);
        const gpiRiskLevel = anxiety >= 5.5 ? "高" : anxiety >= 3.5 ? "中" : "低";
        const gpiRec = gpiRiskLevel === "低" ? "强烈推荐" : "比较推荐";
        const gpiJson = makeGpi(stress, willpower, empathy, learning, anxiety);
        const hrDoneDate = addDays(cohort.endDate, 1);

        const teacher = await prisma.teacherProfile.create({
          data: {
            candidateCode,
            name,
            gender,
            age,
            phone,
            email: `${candidateCode.toLowerCase()}@demo.local`,
            hometown,
            isLocal,
            residenceArea: isLocal ? "海淀区" : "朝阳区",
            targetCampus: campus,
            university: uni.name,
            schoolTag: uni.tag,
            education,
            isHighQualityEdu,
            major: maj.major,
            majorCategory: maj.cat,
            graduationYear,
            isUngraduated,
            certStatus,
            channel,
            expectedSalary: education === "硕士" ? "12K-15K" : "8K-10K",
            hasCivilServicePlan,
            priorBackground: isLin
              ? "北京外国语大学英语笔译硕士，2 年少儿英文绘本伴读与口语助教实践经历。"
              : isXieMx
                ? "北京师范大学小学教育本科，持证上岗，具备 2 年校内社团主讲与暑期营带班经历。"
                : isGuoJn
                  ? "学前教育专业毕业，亲和力强，熟悉低幼段情景导入与游戏化课堂。"
                  : `${maj.major}${education}，具备少儿课堂辅导与小组带教实践经历。`,
            commStyleSummary: isLin
              ? "同理心与语言感染力强，初期控场易受低龄学员打断，建议先肯定闪光点再拆解指令口令。"
              : isLocal
                ? "沟通直接爽快，建议先肯定闪光点再拆解改进步骤。"
                : "态度踏实细致，跨城适应期建议重点关注通勤与生活节奏。",
            stage,
            campStatus,
            trainingRound,
            admissionGate,
            pendingTransferProject,
            transferRequestedBy,
            transferRequestNote,
            hrVerifiedBy: hrVerified ? "王欣蕊" : "",
            hrVerifiedAt: hrVerified ? `${hrDoneDate} 16:00` : null,
            hrVerifyNote: hrVerified ? "学历、教资与背调材料已核验齐备。" : "",
            project,
            classRole,
            contractType,
            mentorId,
            mentorName,
            trainerName: trainer,
            supervisorName: supervisor,
            poolExitDate,
            onboardDate,
            onboardWeeks,
            isExcellent,
            drawGroup: project,
            drawOrder: slot.kind === "retrain" ? null : slot.idx + 1,
            finalDecisionStatus,
            finalDecisionBy: finalDecisionStatus !== "待定" ? trainer : "",
            finalDecisionNote:
              finalDecisionStatus === "通过"
                ? "综合展课与学科功底达标，同意进入下一环节。"
                : finalDecisionStatus === "二培"
                  ? "互动节奏与指令复述仍需巩固，建议进入下一期二培打磨后复考。"
                  : finalDecisionStatus === "不通过"
                    ? "核心学科功底与课堂结构未达标，暂不予推进。"
                    : "",
            finalDecisionAt,
            cohortId: hasEnrollment && slot.kind !== "retrain" ? cohort.id : null,
            createdAt: atUtc(createdAtDate, "09:00:00"),
            assessment: {
              create: {
                firstInterviewer: "王欣蕊",
                firstInterviewDate: addDays(cohort.startDate, -14),
                firstSubjectPass: true,
                firstLearningPass: true,
                firstPersonalityPass: true,
                firstExpressionPass: true,
                firstCulturePass: true,
                firstServicePass: true,
                firstInterviewNotes: "结构化面试表达流畅，教学意愿强。",
                secondInterviewer: "马钰薇",
                secondInterviewDate: addDays(cohort.startDate, -9),
                secondContent: isXieMx ? "优秀" : "合格",
                secondForm: "合格",
                secondState: slot.kind === "independent" ? "优秀" : "合格",
                gpiPdfName: `${name}-GPI报告.pdf`,
                gpiRecommendation: gpiRec,
                gpiRiskLevel,
                gpiBaseScore,
                gpiStressScore: stress,
                gpiWillpowerScore: willpower,
                gpiEmpathyScore: empathy,
                gpiLearningScore: learning,
                ...gpiJson,
              },
            },
          },
        });

        totalTeachers += 1;
        if (isGao) benchmarkIds.gaoshiyu = teacher.id;
        if (isLiuWj) benchmarkIds.liuwenjing = teacher.id;
        if (isChenZw) benchmarkIds.chenzhiwei = teacher.id;
        if (isZhouJx) benchmarkIds.zhoujingxing = teacher.id;
        if (isGuoJn) benchmarkIds.guojianing = teacher.id;
        if (isLin) benchmarkIds.linxiaoqing = teacher.id;
        if (isXieMx) benchmarkIds.xiemingxuan = teacher.id;
        if (isZhengYt) benchmarkIds.zhengyutong = teacher.id;

        if (slot.kind === "probation" && slot.idx < 2) {
          autumnCampMembers.push({ id: teacher.id, name, project, mentorName, isLin });
        }
        if (slot.kind === "onboarding_camp") {
          winterCampMembers.push({ id: teacher.id, name, project, mentorName, isGuo: isGuoJn });
        }

        // PreServiceEnrollment + PreServiceScore + LeaveRequest + PreServiceSubmission + FinalExamRecord + AdmissionApproval
        if (hasEnrollment) {
          const isLiteCohort = cohort.isLite;
          const templateItems = isLiteCohort ? DEFAULT_LITE_TEMPLATE_ITEMS : DEFAULT_STANDARD_TEMPLATE_ITEMS;
          const scoreObj: Record<string, number> = isLiteCohort ? { prepMock: scoreMode === "fail" ? 6 : 10 } : buildStandardScores(scoreMode);
          const totalPts = calcDynamicPreServicePoints(templateItems, scoreObj);
          const subj1 = isLiteCohort ? 10 : isXieMx ? 10 : scoreMode === "fail" ? 6 : 8;
          const subj2 = isXieMx ? 38 : scoreMode === "fail" ? 22 : randInt(29, 36);
          const subj3 = isXieMx ? 46 : scoreMode === "fail" ? 33 : randInt(38, 45);
          const subjectTotal = subj1 + subj2 + subj3;

          const enrollment = await prisma.preServiceEnrollment.create({
            data: {
              // 严格遵循全系统统一键格式：${teacherId}_${cohortId}_${round}
              uniqueKey: `${teacher.id}_${cohort.id}_1`,
              teacherId: teacher.id,
              cohortId: cohort.id,
              round: 1,
              status: enrollStatus,
              actualArrivalDate: cohort.startDate,
              arrivalSource: "attendance",
              totalPoints: totalPts,
              subjectTestScore: subjectTotal,
              scoresJson: JSON.stringify(scoreObj),
              first4WeeksFocus: "聚焦课堂指令清晰度、分层提问与首月家校沟通节奏。",
              trainerStageEval: slot.kind === "preservice_fail" ? "课堂结构尚不稳定，建议先补齐基础教学流程。" : "课堂呈现自然，学习吸收较快。",
              trainerAttitudeEval: "出勤规范，复盘态度积极。",
              trainerSocialEval: "融入团队迅速，能主动与同伴互评。",
              createdAt: atUtc(cohort.startDate, "08:00:00"),
              updatedAt: atUtc(cohort.endDate, "18:00:00"),
            },
          });

          const stdForLegacyScore = isLiteCohort ? buildStandardScores("pass") : (scoreObj as Record<string, number>);
          const legacyTotal = isLiteCohort ? totalPts : totalPts;
          await prisma.preServiceScore.create({
            data: {
              teacherId: teacher.id,
              day1Attendance: isLiteCohort ? 0 : stdForLegacyScore.day1Attendance,
              day1Task: isLiteCohort ? 0 : stdForLegacyScore.day1Task,
              day1Video: isLiteCohort ? 0 : stdForLegacyScore.day1Video,
              day2Attendance: isLiteCohort ? 0 : stdForLegacyScore.day2Attendance,
              day2Task: isLiteCohort ? 0 : stdForLegacyScore.day2Task,
              day2Practice: isLiteCohort ? scoreObj.prepMock ?? 10 : stdForLegacyScore.day2Practice,
              day2Video: isLiteCohort ? 0 : stdForLegacyScore.day2Video,
              day3Attendance: isLiteCohort ? 0 : stdForLegacyScore.day3Attendance,
              totalPoints: legacyTotal,
              subjectTestScore: subjectTotal,
              subjectPart1: subj1,
              subjectPart2: subj2,
              subjectPart3: subj3,
              trainerStageEval: "学习能力强，整体内容衔接流畅。",
              trainerAttitudeEval: "积极主动，按时完成磨课任务。",
              trainerSocialEval: "沟通顺畅，乐于分享。",
              first4WeeksFocus: "1. 强化 ICQ/CCQ 指令；2. 优化课堂时间分配。",
            },
          });

          if (slot.kind === "preservice") {
            await prisma.preServiceSubmission.create({
              data: {
                teacherId: teacher.id,
                enrollmentId: enrollment.id,
                courseTitle: `${project} · Day1 课程复盘`,
                dayLabel: "Day1",
                content: "已完成开营日观摩笔记，梳理了课堂破冰、指令复述与加星激励 3 个关键环节。",
                reviewerComment: "观察细致，抓住课堂节奏核心，明天演练注意语速。",
                reviewedBy: trainer,
                reviewedAt: addDays(cohort.startDate, 1),
              },
            });
            if (isLiuWj || slot.idx === 0) {
              await prisma.preServiceSubmission.create({
                data: {
                  teacherId: teacher.id,
                  enrollmentId: enrollment.id,
                  courseTitle: `${project} · Day2 试讲反思`,
                  dayLabel: "Day2",
                  content: "完成了 10 分钟片段演练，导入部分互动活跃，希望老师帮忙看看过渡语是否可以再精简。",
                  reviewerComment: "",
                  reviewedBy: "",
                  reviewedAt: null,
                },
              });
            }
            if (isLiuWj || (project === "双语故事" && slot.idx === 0) || (project === "人文素养" && slot.idx === 0)) {
              const isPendingLeave = project === "双语故事" && slot.idx === 0;
              await prisma.leaveRequest.create({
                data: {
                  teacherId: teacher.id,
                  enrollmentId: enrollment.id,
                  leaveDate: addDays(cohort.startDate, 1),
                  reason: isLiuWj ? "学校毕业论文答辩材料现场确认，请假半天。" : isPendingLeave ? "就医复查，申请上午请假。" : "家庭临时事务请假 2 小时。",
                  proofNote: "已提交说明并与组长确认补学回放时间。",
                  status: isPendingLeave ? "待审批" : "已批准",
                  reviewerName: isPendingLeave ? "" : "贠丹",
                  reviewerNote: isPendingLeave ? "" : "同意请假，返营后完成回放打卡与补练。",
                  reviewedAt: isPendingLeave ? null : cohort.startDate,
                },
              });
              leaveRequestsCreated += 1;
            }
          }

          // 双评委 FinalExamRecord（绑定真实 judgeId、cohortId 与严格时间戳）
          const hasFinalExam = slot.kind !== "preservice";
          if (hasFinalExam) {
            const examJudges = [trainerUser, supervisorUser];
            for (let ji = 0; ji < examJudges.length; ji += 1) {
              const j = examJudges[ji];
              const isFail = slot.kind === "preservice_fail";
              const isTransfer = slot.kind === "transfer_pending";
              await prisma.finalExamRecord.create({
                data: {
                  teacherId: teacher.id,
                  round: 1,
                  drawGroup: project,
                  drawOrder: slot.idx + 1,
                  judgeName: j.name,
                  judgeId: j.id,
                  cohortId: cohort.id,
                  examRole: classRole,
                  teachingContent: isFail ? "待提升" : isXieMx || (slot.kind === "independent" && ji === 0) ? "优秀" : "合格",
                  teachingForm: isFail ? "合格" : isXieMx || slot.kind === "independent" ? "优秀" : "合格",
                  teachingState: isFail ? "待提升" : isXieMx || isZhouJx ? "优秀" : "合格",
                  rulePassed: !isFail,
                  grade: isFail ? "C" : isXieMx || (slot.kind === "independent" && ji === 0) ? "A" : "B+",
                  result: isFail ? "不通过" : isTransfer ? "跨项目转岗推荐" : "通过",
                  strengths: isFail ? "亲和力较好，愿意配合复盘。" : "情景代入自然，教学目标清晰。",
                  improvements: isFail ? "核心知识点讲解不够准确。" : isChenZw ? "课堂互动节奏与指令复述需进一步巩固。" : "结尾总结可更精炼。",
                  createdAt: atUtc(cohort.endDate, ji === 0 ? "10:00:00" : "10:30:00"),
                },
              });
            }
          }

          // 四级 AdmissionApproval 完整链：trainer -> director -> hr -> principal
          const trainerDecAt = atUtc(cohort.endDate, "15:00:00");
          const dirDecAt = atUtc(addDays(cohort.endDate, 1), "10:30:00");
          const hrDecAt = atUtc(addDays(cohort.endDate, 1), "16:00:00");
          const priDecAt = atUtc(addDays(cohort.endDate, 2), "11:00:00");

          if (slot.kind === "preservice_fail") {
            await prisma.admissionApproval.create({
              data: {
                teacherId: teacher.id,
                enrollmentId: enrollment.id,
                round: 1,
                gate: "trainer",
                decision: "不通过",
                comment: "核心知识点讲解与课堂结构未达标，不予进入录用流程。",
                actorId: trainerUser.id,
                actorName: trainerUser.name,
                actorRole: "培训师",
                createdAt: trainerDecAt,
              },
            });
          } else if (slot.kind === "retrain") {
            await prisma.admissionApproval.create({
              data: {
                teacherId: teacher.id,
                enrollmentId: enrollment.id,
                round: 1,
                gate: "trainer",
                decision: "通过",
                comment: "学科基础扎实，提交总监审批建议关注课堂控场。",
                actorId: trainerUser.id,
                actorName: trainerUser.name,
                actorRole: "培训师",
                createdAt: trainerDecAt,
              },
            });
            await prisma.admissionApproval.create({
              data: {
                teacherId: teacher.id,
                enrollmentId: enrollment.id,
                round: 1,
                gate: "director",
                decision: "二培",
                comment: "学科基础不错，建议进入下一期二培重点强化课堂控场与互动设计后再复试。",
                actorId: userMap.peiweisen.id,
                actorName: userMap.peiweisen.name,
                actorRole: "总监",
                createdAt: dirDecAt,
              },
            });
          } else if (slot.kind === "transfer_pending") {
            await prisma.admissionApproval.create({
              data: {
                teacherId: teacher.id,
                enrollmentId: enrollment.id,
                round: 1,
                gate: "trainer",
                decision: "通过",
                comment: transferRequestNote,
                suggestedTransferProject: nextTransferTarget,
                actorId: trainerUser.id,
                actorName: trainerUser.name,
                actorRole: "培训师",
                createdAt: trainerDecAt,
              },
            });
          } else if (slot.kind !== "preservice") {
            // Gate 1: trainer 通过
            await prisma.admissionApproval.create({
              data: {
                teacherId: teacher.id,
                enrollmentId: enrollment.id,
                round: 1,
                gate: "trainer",
                decision: "通过",
                comment: "终试双评委达标，推荐推进录用。",
                actorId: trainerUser.id,
                actorName: trainerUser.name,
                actorRole: "培训师",
                createdAt: trainerDecAt,
              },
            });
            // Gate 2: director 通过
            if (slot.kind !== "director") {
              await prisma.admissionApproval.create({
                data: {
                  teacherId: teacher.id,
                  enrollmentId: enrollment.id,
                  round: 1,
                  gate: "director",
                  decision: "通过",
                  comment: "终试综合评价良好，同意推进人力核验。",
                  actorId: userMap.peiweisen.id,
                  actorName: userMap.peiweisen.name,
                  actorRole: "总监",
                  createdAt: dirDecAt,
                },
              });
            }
            // Gate 3: hr 通过（待人力核验不写入）
            if (hrVerified) {
              await prisma.admissionApproval.create({
                data: {
                  teacherId: teacher.id,
                  enrollmentId: enrollment.id,
                  round: 1,
                  gate: "hr",
                  decision: "通过",
                  comment: "学历、教资与背调材料已核验齐备。",
                  actorId: userMap.wangxinrui.id,
                  actorName: userMap.wangxinrui.name,
                  actorRole: "招聘主管",
                  createdAt: hrDecAt,
                },
              });
            }
            // Gate 4: principal 通过 + CareerEvent("录用", source=principalApproval.id)
            if (slot.kind !== "director" && slot.kind !== "hr" && slot.kind !== "principal") {
              const priApproval = await prisma.admissionApproval.create({
                data: {
                  teacherId: teacher.id,
                  enrollmentId: enrollment.id,
                  round: 1,
                  gate: "principal",
                  decision: "通过",
                  comment: "资料齐备，批准录用入职。",
                  actorId: userMap.maochengyi.id,
                  actorName: userMap.maochengyi.name,
                  actorRole: "校长",
                  createdAt: priDecAt,
                },
              });
              await prisma.careerEvent.create({
                data: {
                  teacherId: teacher.id,
                  kind: "录用",
                  occurredOn: addDays(cohort.endDate, 2),
                  project,
                  classRole,
                  actorId: userMap.maochengyi.id,
                  source: priApproval.id,
                  createdAt: priDecAt,
                },
              });
            }
          }
        }

        // 已放弃入职：严格补齐 SensitiveAuditLog + CareerEvent("放弃入职")
        if (slot.kind === "withdrawn") {
          const wDate = addDays(cohort.endDate, 6);
          const audit = await prisma.sensitiveAuditLog.create({
            data: {
              operatorId: userMap.wangxinrui.id,
              operatorName: userMap.wangxinrui.name,
              operatorRole: "hr_lead",
              action: OFFER_WITHDRAWAL_AUDIT,
              targetId: teacher.id,
              targetType: "teacher",
              targetName: teacher.name,
              detail: "个人收到校内保研或本地院校录用通知，主动放弃本次入职机会。",
              createdAt: atUtc(wDate, "15:00:00"),
            },
          });
          await prisma.careerEvent.create({
            data: {
              teacherId: teacher.id,
              kind: OFFER_WITHDRAWN === "已放弃入职" ? "放弃入职" : OFFER_WITHDRAWN,
              occurredOn: wDate,
              project,
              classRole,
              actorId: userMap.wangxinrui.id,
              source: audit.id,
              createdAt: atUtc(wDate, "15:01:00"),
            },
          });
        }

        // MentorAssignmentLog + HandoffReceipt（9/9 导师均有账号，仅预留 2 位刚入职 3 天待签收）
        if (mentorId && mentorName && onboardDate) {
          const assignLog = await prisma.mentorAssignmentLog.create({
            data: {
              teacherId: teacher.id,
              fromMentor: "",
              toMentorId: mentorId,
              toMentorName: mentorName,
              assignedBy: "马钰薇",
              reason: "新师入职初始配对带教",
              createdAt: atUtc(onboardDate, "10:00:00"),
            },
          });
          const mentorUser = mentorUserByName[mentorName];
          if (mentorUser && shouldCreateHandoff) {
            await prisma.handoffReceipt.create({
              data: {
                teacherId: teacher.id,
                mentorId,
                assignmentId: assignLog.id,
                actorId: mentorUser.id,
                actorName: mentorUser.name,
                createdAt: atUtc(addDays(onboardDate, 1), "09:30:00"),
              },
            });
          }
        }

        // CareerEvent("入职")
        if (onboardDate) {
          await prisma.careerEvent.create({
            data: {
              teacherId: teacher.id,
              kind: "入职",
              occurredOn: onboardDate,
              project,
              classRole,
              actorId: userMap.wangxinrui.id,
              source: "onboard",
              hireMajor: maj.major,
              hireSchool: uni.name,
              hireGraduationYear: graduationYear,
              graduateStatus: isUngraduated ? "在校未毕业" : "已毕业",
              createdAt: atUtc(onboardDate, "09:00:00"),
            },
          });
        }

        // ProbationReview + CareerEvent("转正" / "试用期淘汰")
        let regularizedDate: string | null = null;
        if (slot.kind === "independent" || afterRegularizeChurn) {
          const ms = isXieMx ? 95 : randInt(86, 96);
          const bs = isXieMx ? 92 : randInt(82, 94);
          const ds = isXieMx ? 94 : randInt(88, 96);
          regularizedDate = addDays(onboardDate!, 86);
          const pr = await prisma.probationReview.create({
            data: {
              teacherId: teacher.id,
              status: "已锁定",
              mentorScore: ms,
              businessScore: bs,
              dailyScore: ds,
              weightedTotal: round1(ms * 0.6 + bs * 0.2 + ds * 0.2),
              mentorRecommend: isExcellent ? "强烈推荐转正" : "建议转正",
              mentorComment: isXieMx
                ? "综合能力突出，教学控场与续班转化双优，推荐评为本期优秀新师。"
                : "教学基本功扎实，家校沟通顺畅，达到独立带班标准。",
              mentorSubmittedAt: addDays(onboardDate!, 82),
              supervisorDecision: "同意转正",
              supervisorComment: isXieMx ? "表现优异，同意转正并纳入优秀新师案例。" : "复核通过，同意按期转正。",
              approvedBy: supervisor,
              approvedAt: regularizedDate,
              reviewedAt: regularizedDate,
              isExcellent,
            },
          });
          await prisma.careerEvent.create({
            data: {
              teacherId: teacher.id,
              kind: "转正",
              occurredOn: regularizedDate,
              project,
              classRole,
              actorId: supervisorUser.id,
              source: pr.id,
              createdAt: atUtc(regularizedDate, "16:00:00"),
            },
          });
        } else if (slot.kind === "probation_fail") {
          const pr = await prisma.probationReview.create({
            data: {
              teacherId: teacher.id,
              status: "已锁定",
              mentorScore: 62,
              businessScore: 58,
              dailyScore: 66,
              weightedTotal: round1(62 * 0.6 + 58 * 0.2 + 66 * 0.2),
              mentorRecommend: "不予转正",
              mentorComment: "经过辅导与两次延期观察，课堂目标达成与家校沟通仍未达到独立带班标准。",
              mentorSubmittedAt: addDays(leaveDate!, -4),
              supervisorDecision: "终止试用",
              supervisorComment: "复核确认未达试用期岗位要求，终止试用并妥善交接。",
              approvedBy: supervisor,
              approvedAt: leaveDate!,
              reviewedAt: leaveDate!,
              isExcellent: false,
            },
          });
          await prisma.careerEvent.create({
            data: {
              teacherId: teacher.id,
              kind: "试用期淘汰",
              occurredOn: leaveDate!,
              project,
              classRole,
              actorId: supervisorUser.id,
              source: pr.id,
              createdAt: atUtc(leaveDate!, "16:30:00"),
            },
          });
        } else if (slot.kind === "probation" && slot.idx === 0) {
          const ms = isLin ? 85 : randInt(80, 88);
          const bs = isLin ? 82 : randInt(78, 86);
          const ds = isLin ? 90 : randInt(84, 92);
          await prisma.probationReview.create({
            data: {
              teacherId: teacher.id,
              status: "待主管审批",
              mentorScore: ms,
              businessScore: bs,
              dailyScore: ds,
              weightedTotal: round1(ms * 0.6 + bs * 0.2 + ds * 0.2),
              mentorRecommend: "建议转正",
              mentorComment: "近两周磨课与课堂互动提升显著，建议转正进入独立阶段。",
              mentorSubmittedAt: "2026-12-20",
              supervisorDecision: "待审批",
            },
          });
        } else if (slot.kind === "probation" && slot.idx === 1) {
          const ms = 78;
          const bs = 74;
          const ds = 82;
          await prisma.probationReview.create({
            data: {
              teacherId: teacher.id,
              status: pIdx < 2 ? "待复核" : "待主管审批",
              mentorScore: ms,
              businessScore: bs,
              dailyScore: ds,
              weightedTotal: round1(ms * 0.6 + bs * 0.2 + ds * 0.2),
              mentorRecommend: pIdx < 2 ? "延期观察" : "建议转正",
              mentorComment: pIdx < 2 ? "课堂互动节奏稳定，家长沟通需再观察一次家长会后确认。" : "达到基础带班要求，提交主管复核。",
              mentorSubmittedAt: "2026-12-19",
              supervisorDecision: pIdx < 2 ? "延期观察" : "待审批",
            },
          });
        } else if (slot.kind === "probation" && slot.idx === 2 && pIdx < 2) {
          await prisma.probationReview.create({
            data: {
              teacherId: teacher.id,
              status: "延期观察中",
              mentorScore: 73,
              businessScore: 70,
              dailyScore: 79,
              weightedTotal: round1(73 * 0.6 + 70 * 0.2 + 79 * 0.2),
              mentorRecommend: "延期观察",
              mentorComment: "建议延期 14 天重点巩固大班控场与续班沟通节奏。",
              mentorSubmittedAt: "2026-12-14",
              supervisorDecision: "延期观察",
              supervisorComment: "同意延期观察 14 天，期满再评。",
              extendDays: 14,
              extendUntil: "2026-12-28",
            },
          });
        }

        // ChurnRecord + CareerEvent("离职") —— 严格使用 teacherDepartureKey
        if (churnInfo) {
          await prisma.churnRecord.create({
            data: {
              uniqueKey: teacherDepartureKey(teacher.id),
              teacherId: teacher.id,
              project,
              name,
              gender,
              university: uni.name,
              schoolTag: uni.tag,
              education,
              isHighQualityEdu,
              graduationYear,
              isUngraduated,
              certStatus,
              fiscalQuarter: fiscalQuarterOf(churnInfo.leaveDate),
              onboardDate: onboardDate!,
              leaveDate: churnInfo.leaveDate,
              tenureDays: churnInfo.tenureDays,
              churnWindow: churnInfo.window,
              rawReason: churnInfo.raw,
              leaveReasonPrimary: churnInfo.primary,
              leaveReasonSecondary: churnInfo.secondary,
              leaveCategory: churnInfo.category,
              notes: isZhengYt
                ? "典型早期负荷复盘案例：首两周跨校区代课叠加备课压力，已纳入排课护航改进参考。"
                : slot.kind === "probation_fail"
                  ? "试用期未通过转正复核，已按流程交接班级并归档。"
                  : "演示离职归档记录（含完整入离职日期与过程档案）",
            },
          });
          if (slot.kind !== "probation_fail") {
            await prisma.careerEvent.create({
              data: {
                teacherId: teacher.id,
                kind: "离职",
                occurredOn: churnInfo.leaveDate,
                project,
                classRole,
                actorId: userMap.wangxinrui.id,
                source: "churn",
                createdAt: atUtc(churnInfo.leaveDate, "18:00:00"),
              },
            });
          }
        }

        // PracticeEvent 履职里程碑（独立阶段必须闭环消除所有幽灵待办！）
        if (onboardDate && slot.kind === "independent") {
          const d = (offset: number) => {
            const val = addDays(onboardDate!, offset);
            return val > regularizedDate! ? regularizedDate! : val;
          };
          const events: Array<{ course: string; kind: string; offset: number; detail: string; category?: string; relatedIdx?: number }> = [
            { course: "体验课", kind: "建议独立试教", offset: 10, detail: "模拟磨课通过，建议进入真实体验课试教。" },
            { course: "体验课", kind: "首次真实授课", offset: 16, detail: "首次面对真实学员与家长完成体验课呈现。" },
            { course: "体验课", kind: "首次独立授课", offset: 24, detail: "已独立完成体验课并获得正向反馈。" },
            { course: "体验课", kind: "安排支持", offset: 26, category: "接班回访", detail: "体验课独立后安排一次听课回访。" },
            { course: "体验课", kind: "复查", offset: 30, category: "已改善", detail: "经回访核实，体验课呈现与家校沟通均稳定独立。", relatedIdx: 3 },
            { course: "S1", kind: "建议独立试教", offset: 26, detail: "S1 备课过关，安排真实班级试教。" },
            { course: "S1", kind: "首次真实授课", offset: 32, detail: "首次完成真实 S1 班级授课。" },
            { course: "S1", kind: "首次独立授课", offset: 40, detail: "独立完成整节 S1 常规课，课堂秩序稳定。" },
            { course: "S1", kind: "首次持续带班", offset: 54, detail: "连续四周独立带班，课后反馈按时完成。" },
            { course: "S1", kind: "稳定履职", offset: 76, detail: "续班、出勤与教学质量均达独立阶段标准。" },
            { course: "S1", kind: "安排支持", offset: 78, category: "接班回访", detail: "按规定安排接班后跟进回访。" },
            { course: "S1", kind: "复查", offset: 82, category: "已改善", detail: "经回访核实，课堂与家校沟通均稳定独立。", relatedIdx: 10 },
          ];
          const createdIds: string[] = [];
          for (let mi = 0; mi < events.length; mi += 1) {
            const ev = events[mi];
            const row = await prisma.practiceEvent.create({
              data: {
                teacherId: teacher.id,
                revision: mi + 1,
                project,
                classRole,
                course: ev.course,
                kind: ev.kind,
                occurredOn: d(ev.offset),
                detail: ev.detail,
                category: ev.category ?? "",
                owner: "", // 复查已闭环，无待处理 owner
                relatedId: ev.relatedIdx !== undefined ? createdIds[ev.relatedIdx] : "",
                actorId: supervisorUser.id,
                actorName: supervisor,
              },
            });
            createdIds.push(row.id);
          }
        } else if (onboardDate && (slot.kind === "probation" || slot.kind === "short_churn" || slot.kind === "regular_churn" || slot.kind === "probation_fail")) {
          const endDate = leaveDate ?? TODAY;
          const tenure = calcTenureDays(onboardDate, endDate);
          const list: Array<{ course: string; kind: string; date: string; detail: string }> = [];
          if (tenure >= 10) {
            list.push({ course: "体验课", kind: "建议独立试教", date: addDays(onboardDate, 6), detail: "试讲演练通过，安排真实体验课试教。" });
          }
          if (tenure >= 16) {
            list.push({ course: "体验课", kind: "首次真实授课", date: addDays(onboardDate, 12), detail: "完成首次真实课堂试教。" });
          }
          if (tenure >= 35) {
            list.push({ course: "S1", kind: "首次独立授课", date: addDays(onboardDate, 28), detail: "独立完成整节 S1 课程并完成复盘。" });
          }
          if (tenure >= 70 && (slot.kind === "regular_churn" || slot.kind === "probation")) {
            list.push({ course: "S1", kind: "首次持续带班", date: addDays(onboardDate, 52), detail: "持续独立带班并按时完成学情交接。" });
          }
          for (let mi = 0; mi < list.length; mi += 1) {
            const ev = list[mi];
            await prisma.practiceEvent.create({
              data: {
                teacherId: teacher.id,
                revision: mi + 1,
                project,
                classRole,
                course: ev.course,
                kind: ev.kind,
                occurredOn: ev.date > endDate ? endDate : ev.date,
                detail: ev.detail,
                actorId: supervisorUser.id,
                actorName: supervisor,
              },
            });
          }
        }

        // TeachingMetrics：所有 2026-11 及之前入职且当月在岗者 100% 覆盖 2026-11 月报（0 缺月报！）
        if (onboardDate && slot.kind !== "onboarding_camp" && !(slot.kind === "probation" && slot.idx === 6)) {
          const endMonthLimit = leaveDate ? (leaveDate < "2026-11-30" ? leaveDate : "2026-11-30") : "2026-11-30";
          const periods = monthsBetween(onboardDate, endMonthLimit);
          const isInd = slot.kind === "independent";
          const isLost = Boolean(churnInfo);
          const baseBoost = isXieMx ? 18 : isInd ? 10 : isLost ? -6 : 2;
          // 只取最近最多 3 个完整月（独立或转正离职），保持数据量紧凑且覆盖全部 2026-11 在岗人员
          const finalPeriods = periods.slice(-3);
          for (let mIdx = 0; mIdx < finalPeriods.length; mIdx += 1) {
            const period = finalPeriods[mIdx];
            const trialBase = randInt(16, 26);
            const trialCount = Math.min(trialBase, Math.max(0, Math.round((trialBase * (34 + baseBoost + mIdx * 2 + randInt(0, 10))) / 100)));
            const renewalBase = randInt(20, 32);
            const renewalCount = Math.min(renewalBase, Math.max(0, Math.round((renewalBase * (68 + Math.round(baseBoost * 0.7) + mIdx * 2 + randInt(0, 10))) / 100)));
            const refundBase = renewalBase;
            const refundCount = isXieMx ? 0 : Math.max(0, Math.round((refundBase * (isInd ? randInt(0, 3) : randInt(1, 5))) / 100));
            const attendanceBase = randInt(80, 120);
            const attendanceCount = Math.min(attendanceBase, Math.round((attendanceBase * (93 + rng() * 5.5)) / 100));
            const campusCount = (slot.idx + pIdx) % 3 === 0 ? 2 : 1;
            const longRenewalRate = round1(Math.min(96, Math.max(45, 68 + baseBoost * 0.8 + mIdx * 1.5 + rng() * 10)));
            const shortToLongRate = round1(Math.min(78, Math.max(25, 38 + baseBoost * 0.6 + mIdx * 2 + rng() * 12)));
            const hasComplaint = slot.kind === "probation" && slot.idx === 1 && period === "2026-11";
            await prisma.teachingMetrics.create({
              data: {
                uniqueKey: `${teacher.id}_${period}`,
                teacherId: teacher.id,
                period,
                s1Students: randInt(12, 24),
                s2Students: randInt(8, 20),
                l1Students: isInd ? randInt(4, 14) : randInt(0, 6),
                classCount: isInd ? randInt(6, 12) : randInt(3, 7),
                campusCount,
                commuteCampuses: campusCount > 1 ? `${campus}、${CAMPUSES[(currentSeq + 1) % CAMPUSES.length]}` : campus,
                attendanceCount,
                attendanceBase,
                attendanceRate: round1((attendanceCount / attendanceBase) * 100),
                trialCount,
                trialBase,
                trialConversionRate: round1((trialCount / trialBase) * 100),
                renewalCount,
                renewalBase,
                renewalRate: round1((renewalCount / renewalBase) * 100),
                refundCount,
                refundBase,
                refundRate: round1((refundCount / refundBase) * 100),
                longRenewalRate,
                shortToLongRate,
                qualitySource: "imported",
                teachingComplaints: hasComplaint ? 1 : 0,
                serviceComplaints: 0,
                complaintSummary: hasComplaint ? "首月课堂节奏略快，已复盘调整" : "",
                parentFeedback: isXieMx ? "家长群口碑极佳，多位老生主动推荐。" : "家长反馈互动自然、课堂氛围积极。",
              },
            });
          }
        }

        // MentorshipLog + AbilityObservation（严格落在 [onboardDate, endDate] 内，仅匹配日期的磨课绑 sessionId！）
        if (onboardDate && mentorName && shouldCreateHandoff && slot.kind !== "onboarding_camp") {
          const upperDate = regularizedDate ?? leaveDate ?? TODAY;
          const spanDays = Math.max(1, calcTenureDays(onboardDate, upperDate));
          if (spanDays >= 5) {
            const candidateOffsets = spanDays >= 60 ? [12, 34, 58] : spanDays >= 28 ? [10, 24] : [Math.min(5, spanDays - 1)];
            const obsPlans = [
              { dimension: "课堂组织", setting: "独立整课", level: isXieMx ? "稳定复现" : slot.kind === "independent" ? "独立完成" : "提示后完成", evidence: "课堂指令清晰，能合理分配小组发言与练习时间。" },
              { dimension: "教学效果", setting: "独立整课", level: isXieMx ? "稳定复现" : "独立完成", evidence: "整节课目标达成度高，随机抽问 4 名学员均能准确回应。" },
              { dimension: "家长沟通", setting: "课后跟进", level: slot.kind === "independent" ? "稳定复现" : "独立完成", evidence: "按“亮点+待提升+家庭小练”结构完成反馈，家长认可度高。" },
            ];
            const scoreProgression = isXieMx
              ? [82, 90, 95]
              : isLin
                ? [74, 82, 88]
                : slot.kind === "short_churn" || slot.kind === "probation_fail"
                  ? [64, 67, 68]
                  : slot.kind === "independent"
                    ? [78, 86, 92]
                    : [73, 81, 86];

            // 判断是否落在某个批磨课场次日期上
            const matchingRehearsalDate = REHEARSAL_DATES.find((rd) => rd >= onboardDate! && rd <= upperDate);
            for (let li = 0; li < candidateOffsets.length; li += 1) {
              const useRehearsal = li === 0 && Boolean(matchingRehearsalDate);
              const logDate = useRehearsal
                ? matchingRehearsalDate!
                : addDays(onboardDate, Math.min(candidateOffsets[li], spanDays - 1));
              const safeLogDate = logDate > upperDate ? upperDate : logDate < onboardDate ? onboardDate : logDate;
              const targetTotal = Math.min(98, scoreProgression[li] + (isXieMx || isLin || isZhengYt ? 0 : randInt(-3, 4)));
              const { scores, sum } = buildRubricScores(targetTotal);
              const obs = obsPlans[li % obsPlans.length];

              // 构造 14 条预警（9 已解除 + 5 待处理）满足双边 >= 5
              const isResolvedAlert =
                (slot.kind === "short_churn" && slot.idx === 0 && li === 0) || // 郑雨桐
                (slot.kind === "probation_fail" && li === 0) ||                // 4 人
                (slot.kind === "regular_churn" && slot.idx === 1 && li === 0);  // 4 人 => 共 9 已解除? Check exact:
              // Let's count carefully:
              // short_churn idx=0 => 4 teachers (1/project)
              // probation_fail => 4 teachers (1/project)
              // regular_churn idx=1 (first project only) => 1 teacher => total 9 已解除!
              const resolvedFlag =
                (slot.kind === "short_churn" && slot.idx === 0 && li === 0) ||
                (slot.kind === "probation_fail" && li === 0) ||
                (slot.kind === "regular_churn" && slot.idx === 1 && pIdx === 0 && li === 0);
              const pendingFlag =
                (slot.kind === "probation" && slot.idx === 1 && li === 0) || // 4 teachers (1/project)
                (slot.kind === "probation" && slot.idx === 2 && pIdx === 0 && li === 0); // 1 teacher => total 5 待处理!
              const isAlert = resolvedFlag || pendingFlag;
              if (resolvedFlag) resolvedAlertsTarget += 1;
              if (pendingFlag) pendingAlertsTarget += 1;

              await prisma.mentorshipLog.create({
                data: {
                  teacherId: teacher.id,
                  logType: useRehearsal ? "磨课记录" : "线下督课",
                  courseLevel: li === 0 ? "体验课" : "S1",
                  unitTopic: `${project} · 第 ${li + 2} 讲`,
                  rubricScoresJson: JSON.stringify(scores),
                  sectionScoresJson: JSON.stringify({ classroom: sum }),
                  templateVersionId: t1VersionId,
                  sessionId: useRehearsal ? rehearsalSessions[project][matchingRehearsalDate!] : null,
                  scorePct: sum,
                  score: sum,
                  strengths: "导入自然，能结合学员年龄特点设计趣味互动。",
                  improvements: isAlert ? "低龄学员走神时需强化口令节奏控制，建议适当减负。" : "可进一步丰富分层提问设计。",
                  scenarioSimulated: useRehearsal,
                  assistType: isAlert ? "教研联合听课诊断" : "",
                  autoAlertReason: isAlert ? "督课观察需协同支持" : "",
                  isAlert,
                  alertStatus: resolvedFlag ? "已解除" : pendingFlag ? "待处理" : "",
                  alertActionNote: resolvedFlag ? "已协同主管跟进并完成复盘调整" : "",
                  alertResolvedBy: resolvedFlag ? supervisor : "",
                  alertResolvedAt: resolvedFlag ? (addDays(safeLogDate, 3) <= upperDate ? addDays(safeLogDate, 3) : upperDate) : null,
                  authorName: mentorName,
                  authorRole: "导师",
                  logDate: safeLogDate,
                  createdAt: atUtc(safeLogDate, "17:00:00"),
                  observation: {
                    create: {
                      project,
                      classRole,
                      dimension: obs.dimension,
                      setting: useRehearsal ? "模拟磨课" : obs.setting,
                      level: obs.level,
                      evidence: obs.evidence,
                    },
                  },
                },
              });
            }

            if (isLin) {
              await prisma.mentorshipLog.create({
                data: {
                  teacherId: teacher.id,
                  logType: "新师自打卡",
                  courseLevel: "S1",
                  strengths: "已完成今日出勤与绘本导入自练。",
                  improvements: "体验课末尾家长咨询时间衔接希望再得到指导。",
                  mentorReply: "建议把最后 3 分钟互动拆成“学员展示 + 家长一对一邀约”，明天磨课我们现场过一遍。",
                  mentorReplyAt: "2026-12-19 20:15",
                  authorName: name,
                  authorRole: "新师",
                  logDate: "2026-12-19",
                  createdAt: atUtc("2026-12-19", "19:30:00"),
                },
              });
            }
          }
        }

        // V4 T3 新教师课检记录（按入职时间匹配当时在岗场次，绝不早于 onboardDate！）
        if (onboardDate && (slot.kind === "independent" || (slot.kind === "probation" && slot.idx <= 4) || slot.kind === "regular_churn" || slot.kind === "probation_fail")) {
          const upperDate = leaveDate ?? TODAY;
          const t3Target = t3Configs.find((cfg) => onboardDate! <= cfg.inspectionDate && cfg.inspectionDate <= upperDate &&
            ((slot.kind === "independent" && cfg.key === (onboardDate! < "2026-05-15" ? "spring" : onboardDate! < "2026-08-20" ? "summer" : "autumn")) ||
             (slot.kind === "probation" && cfg.key === (slot.idx <= 2 ? "autumn" : "winter")) ||
             ((slot.kind === "regular_churn" || slot.kind === "probation_fail") && cfg.key === "summer")));
          if (t3Target) {
            const sess = t3SessionMap[t3Target.key];
            const judges = [trainerUser, { id: userMap.yueyuanyuan.id, name: userMap.yueyuanyuan.name }];
            const numJudges = isXieMx || isLin || slot.idx < 2 ? 2 : 1;
            for (let ji = 0; ji < numJudges; ji += 1) {
              const j = judges[ji];
              const itemScores: Record<string, number> = {};
              let clsScore = 0;
              let svcScore = 0;
              for (const item of DEFAULT_RUBRIC_T3_INSPECTION.items) {
                const raw = isXieMx
                  ? round1(8.6 + rng() * 1.2)
                  : slot.kind === "independent"
                    ? round1(6.5 + rng() * 3.0)
                    : slot.kind === "probation_fail"
                      ? round1(4.2 + rng() * 2.2)
                      : round1(5.4 + rng() * 2.8);
                const clamped = Math.min(item.max, raw);
                itemScores[item.key] = clamped;
                if (item.section === "classroom") clsScore += clamped;
                else svcScore += clamped;
              }
              const total = round1(clsScore + svcScore);
              const conclusion = total >= 65 ? "通过" : "待复检";
              await prisma.qualityInspectionRecord.create({
                data: {
                  sessionId: sess.id,
                  teacherId: teacher.id,
                  judgeName: j.name,
                  judgeId: j.id,
                  project,
                  stageLabel: stage,
                  rowStatus: "scored",
                  hasServiceSection: true,
                  classroomScore: round1(clsScore),
                  classroomMax: 70,
                  serviceScore: round1(svcScore),
                  serviceMax: 30,
                  totalScore: total,
                  effectiveMaxScore: 100,
                  scorePct: total,
                  itemScoresJson: JSON.stringify(itemScores),
                  classroomStrengths: "教学目标明确，教具与板书层次分明。",
                  classroomImprovements: "小组互动时注意兼顾后排学员。",
                  serviceStrengths: "情感表达温暖真诚，家长信任度高。",
                  serviceImprovements: "课后家庭延伸建议可更具体到每日步骤。",
                  conclusion,
                  isPotentialModel: total >= 82,
                  mentorSummaryFeedback: sess.status === "已汇总推送" ? "整体表现稳步提升，已同步下周专项练习要点。" : "",
                  feedbackPushedAt: sess.status === "已汇总推送" ? addDays(sess.date, 1) : null,
                  createdAt: atUtc(sess.date, "14:00:00"),
                },
              });
            }
          }
        }

        // V4 T2 家长会课检（双语故事 + 宝贝素养）
        if ((project === "双语故事" || project === "宝贝素养") && ((slot.kind === "independent" && slot.idx < 6) || isLin)) {
          const sess = isLin ? t2SessionMap.winter : t2SessionMap.autumn;
          const itemScores: Record<string, number> = {};
          let total = 0;
          for (const item of DEFAULT_RUBRIC_T2_PARENT_MEETING.items) {
            let val: number;
            if (item.options && item.options.length > 0) {
              val = isXieMx || slot.idx < 3 ? item.options[0].score : item.options[1].score;
            } else {
              val = isXieMx || slot.idx < 3 ? 2 : 1;
            }
            itemScores[item.key] = val;
            total += val;
          }
          await prisma.qualityInspectionRecord.create({
            data: {
              sessionId: sess.id,
              teacherId: teacher.id,
              judgeName: userMap.yueyuanyuan.name,
              judgeId: userMap.yueyuanyuan.id,
              project,
              stageLabel: stage,
              rowStatus: "scored",
              hasServiceSection: true,
              classroomScore: total,
              classroomMax: 104,
              totalScore: total,
              effectiveMaxScore: 104,
              scorePct: round1(Math.min(100, (total / 104) * 100)),
              itemScoresJson: JSON.stringify(itemScores),
              classroomStrengths: "开场破冰自然，续费节点呈现逻辑清晰。",
              classroomImprovements: "答辩环节可补充具体学员成长案例。",
              serviceStrengths: "能及时回应家长顾虑，语气沉稳。",
              serviceImprovements: "建议提前准备高频问答卡。",
              conclusion: total >= 70 ? "通过" : "待复检",
              isPotentialModel: total >= 90,
              mentorSummaryFeedback: "家长会整体完成度高，已沉淀优秀片段供分享。",
              feedbackPushedAt: addDays(sess.date, 1),
              createdAt: atUtc(sess.date, "16:00:00"),
            },
          });
        }
      }
    }

    // 10. 7 个生命周期阶段的新师演示账号（密码统一 123456）
    const newTeacherAccounts = [
      { username: "gaoshiyu", name: "高诗雨", project: "科学素养", employeeCode: "T0001", department: "科学素养 · 待入营", profileId: benchmarkIds.gaoshiyu },
      { username: "liuwenjing", name: "刘文静", project: "宝贝素养", employeeCode: "T0002", department: "宝贝素养 · 职前培训中", profileId: benchmarkIds.liuwenjing },
      { username: "chenzhiwei", name: "陈知微", project: "科学素养", employeeCode: "T0003", department: "科学素养 · 二培待分班", profileId: benchmarkIds.chenzhiwei },
      { username: "zhoujingxing", name: "周景行", project: "人文素养", employeeCode: "T0004", department: "人文素养 · 待入职", profileId: benchmarkIds.zhoujingxing },
      { username: "guojianing", name: "郭嘉宁", project: "宝贝素养", employeeCode: "T0005", department: "宝贝素养 · 岗前培训中", profileId: benchmarkIds.guojianing },
      { username: "linxiaoqing", name: "林晓晴", project: "双语故事", employeeCode: "T0006", department: "双语故事 · 试用期", profileId: benchmarkIds.linxiaoqing },
      { username: "xiemingxuan", name: "谢明轩", project: "宝贝素养", employeeCode: "T0007", department: "宝贝素养 · 独立阶段", profileId: benchmarkIds.xiemingxuan },
    ];
    for (const acc of newTeacherAccounts) {
      await prisma.user.create({
        data: {
          username: acc.username,
          password: defaultPasswordHash,
          name: acc.name,
          role: "new_teacher",
          rolesJson: JSON.stringify(["new_teacher"]),
          project: acc.project,
          projectsJson: JSON.stringify([acc.project]),
          employeeCode: acc.employeeCode,
          email: `${acc.username}@company.local`,
          isActive: true,
          department: acc.department,
          teacherProfileId: acc.profileId,
        },
      });
    }

    // 11. 两期岗前训练营（秋季已结营对应项目试用期，冬季进行中对应岗前培训中！）
    const seedCamp = async (
      name: string,
      startDate: string,
      endDate: string,
      campStatus: "已结营" | "进行中",
      members: CampCandidate[]
    ) => {
      const camp = await prisma.onboardingCamp.create({
        data: {
          name,
          startDate,
          endDate,
          status: campStatus,
          opsOwnerName: "付鑫",
          scheduleJson: JSON.stringify(DEFAULT_ONBOARDING_SCHEDULE),
          redemptionWindowsJson: JSON.stringify(DEFAULT_REDEMPTION_WINDOWS),
        },
      });
      const days = [0, 1, 2, 3].map((d) => addDays(startDate, d));
      const enrollStatus = campStatus === "已结营" ? "已结营" : "在营";
      for (let i = 0; i < members.length; i += 1) {
        const m = members[i];
        const teamName = i % 2 === 0 ? "笃行一队" : "蓄力二队";
        const isClosed = campStatus === "已结营";
        const attendedCount = isClosed ? 4 : 3;
        const attendance: Record<string, string> = {
          day1: "已签到",
          day2: "已签到",
          day3: "已签到",
          day4: isClosed ? "已签到" : "待签到",
        };
        await prisma.onboardingEnrollment.create({
          data: {
            uniqueKey: `${camp.id}_${m.id}`,
            campId: camp.id,
            teacherId: m.id,
            teamName,
            attendanceJson: JSON.stringify(attendance),
            hasPassCard: isClosed || Boolean(m.isGuo),
            status: enrollStatus,
          },
        });
        for (let d = 0; d < attendedCount; d += 1) {
          await prisma.onboardingDailyRecord.create({
            data: {
              campId: camp.id,
              teacherId: m.id,
              trainingDate: days[d],
              attendanceStatus: "出勤",
              dailyComment: "参与互动积极，当日任务按时完成。",
              recordedBy: "付鑫",
            },
          });
          await prisma.onboardingPointLog.create({
            data: {
              uniqueKey: `att_${camp.id}_${m.id}_day${d + 1}`,
              campId: camp.id,
              teacherId: m.id,
              teamName,
              category: "出勤打卡",
              points: 5,
              reason: `day${d + 1} 出勤签到 +5`,
              operatorName: "付鑫",
              logDate: days[d],
            },
          });
        }
        await prisma.onboardingPointLog.create({
          data: {
            campId: camp.id,
            teacherId: m.id,
            teamName,
            category: "导师磨课打分",
            points: m.isLin ? 75 : m.isGuo ? 65 : 30,
            reason: m.isLin || m.isGuo ? "岗前磨课与作业表现优秀" : "岗前集中磨课表现达标",
            operatorName: "付鑫",
            logDate: days[attendedCount - 1],
          },
        });
        if (isClosed || m.isGuo) {
          await prisma.onboardingRedemption.create({
            data: {
              campId: camp.id,
              teacherId: m.id,
              windowLabel: "第二次兑换窗口（Day3晚）",
              itemKey: "pass_card",
              itemName: "PASS 卡（结营必备）",
              quantity: 1,
              unitCost: 20,
              totalCost: 20,
              status: "已兑换",
              operatorName: "付鑫",
            },
          });
        }
        await prisma.observationTask.create({
          data: {
            campId: camp.id,
            teacherId: m.id,
            observeDate: isClosed ? addDays(endDate, 1) : TODAY,
            campus: "海淀中关村校区",
            observedTeacher: m.mentorName || "刘嘉翼",
            courseType: "常规课",
            reflection: isClosed ? "观摩常规课后梳理了指令与激励环节，已用于首班实践。" : "",
            status: isClosed ? "已确认" : "待完成",
            mentorComment: isClosed ? "记录细致，可执行性强。" : "",
            confirmedBy: isClosed ? m.mentorName || "刘嘉翼" : "",
            confirmedAt: isClosed ? addDays(endDate, 2) : null,
          },
        });
        if (isClosed) {
          const demoScore = m.isLin ? 91 : randInt(80, 94);
          const serviceScore = m.isLin ? 89 : randInt(78, 92);
          await prisma.contestScore.create({
            data: {
              campId: camp.id,
              teacherId: m.id,
              lessonTopic: "寒假课前 3 讲",
              judgeName: PROJECT_TRAINER[m.project],
              judgeId: trainerUserByProject[m.project].id,
              demoScore,
              serviceScore,
              totalScore: round1(demoScore * 0.6 + serviceScore * 0.4),
              awardTag: m.isLin ? "最佳展课奖" : "",
              strengths: "展课流畅，亲和力强。",
              improvements: "可进一步精简过渡指令。",
            },
          });
        }
      }
    };

    await seedCamp("FY27 笃行·蓄力 · 秋季一期", "2026-10-09", "2026-10-12", "已结营", autumnCampMembers);
    await seedCamp("FY27 笃行·蓄力 · 冬季一期", "2026-12-21", "2026-12-24", "进行中", winterCampMembers);

    // 12. 成长目标（严格合法枚举）
    const addGoal = async (
      teacherId: string,
      title: string,
      practice: string,
      criterion: string,
      source: "导师观察" | "职前培训" | "终试反馈" | "岗前赛课",
      dueDate: string,
      status: "待练习" | "待验证" | "已达成",
      actorName: string
    ) => {
      const goal = await prisma.growthGoal.create({
        data: { teacherId, title, practice, criterion, source, dueDate, status },
      });
      await prisma.growthEvent.create({
        data: {
          goalId: goal.id,
          version: 1,
          action: "创建目标",
          actorId: userMap.mayuwei.id,
          actorName,
          note: "结合阶段评估与磨课记录共同约定。",
          dueDate,
        },
      });
      if (status === "已达成") {
        await prisma.growthEvent.create({
          data: {
            goalId: goal.id,
            version: 2,
            action: "确认达成",
            actorId: userMap.mayuwei.id,
            actorName,
            note: "连续两次督课稳定达标。",
            dueDate,
          },
        });
      }
    };

    await addGoal(benchmarkIds.zhoujingxing, "强化开场破冰与时间分配", "入职前完成 2 次 8 分钟片段试讲录音", "每讲导入严格控制在 2 分钟内", "终试反馈", "2027-01-08", "待练习", "鲁艺");
    await addGoal(benchmarkIds.guojianing, "打磨续班过渡话术", "复盘岗前观摩并整理 3 句衔接模板", "下周磨服模拟能自然切入课程进阶", "岗前赛课", "2026-12-30", "待练习", "陈美珊");
    await addGoal(benchmarkIds.linxiaoqing, "强化课堂指令复述（ICQ/CCQ）", "每周体验课前写好 3 条简短指令并录音复盘", "连续 2 次督课无重复混乱指令", "导师观察", "2026-12-10", "已达成", "刘嘉翼");
    await addGoal(benchmarkIds.linxiaoqing, "优化课后家校沟通反馈", "按“亮点-待改进-家庭练习”三段模板发送反馈", "本周 2 次家长沟通反馈自然清晰", "导师观察", "2026-12-28", "待验证", "刘嘉翼");
    await addGoal(benchmarkIds.xiemingxuan, "分层提问启发高阶思考", "为 S2 核心环节设计 2 组递进问题", "不同基础学员均有发言与反馈机会", "导师观察", "2026-05-20", "已达成", "甘文慧");
    await addGoal(benchmarkIds.xiemingxuan, "家长会答辩案例化表达", "沉淀 3 个学员进步案例卡片", "家长会问答能引用具体课堂事例", "岗前赛课", "2026-06-01", "已达成", "甘文慧");
    for (const m of [...autumnCampMembers, ...winterCampMembers]) {
      if (m.isLin || m.isGuo) continue;
      await addGoal(m.id, "完善课后学情交接记录", "每次授课后 24 小时内补齐课堂亮点与跟进要点", "连续两周无遗漏记录", "导师观察", "2026-12-30", "待练习", m.mentorName || "马钰薇");
    }

    // 13. 适应反馈（严格使用 src/lib/adaptation.ts 合法枚举 topics / regularAnswers / triggerKey！）
    await prisma.adaptationResponse.create({
      data: {
        teacherId: benchmarkIds.linxiaoqing,
        triggerKey: "start:2026-09-28:15",
        answeredOn: "2026-10-12",
        answer: ADAPT_ANSWERS[1], // "忙但能适应"
        topic: ADAPT_TOPICS[0],   // "备课与教学"
      },
    });
    await prisma.adaptationResponse.create({
      data: {
        teacherId: benchmarkIds.linxiaoqing,
        triggerKey: "start:2026-09-28:60",
        answeredOn: "2026-11-26",
        answer: ADAPT_ANSWERS[0], // "进展顺利"
        topic: ADAPT_TOPICS[2],   // "导师支持"
      },
    });
    for (const m of autumnCampMembers) {
      if (m.isLin) continue;
      await prisma.adaptationResponse.create({
        data: {
          teacherId: m.id,
          triggerKey: `start:2026-10-05:30`,
          answeredOn: "2026-11-04",
          answer: ADAPT_ANSWERS[0],
          topic: ADAPT_TOPICS[3], // "团队融入"
        },
      });
    }
    for (const m of winterCampMembers) {
      await prisma.adaptationResponse.create({
        data: {
          teacherId: m.id,
          triggerKey: "start:2026-12-19:3",
          answeredOn: "2026-12-21",
          answer: ADAPT_ANSWERS[1],
          topic: ADAPT_TOPICS[4], // "岗位预期"
        },
      });
    }

    // 14. 保密求助（12 条：7 已解决含可见回复 + 5 待跟进/跟进中，满足双边 >= 5，枚举严格对齐 categories）
    const activeProbTeachers = await prisma.teacherProfile.findMany({
      where: { stage: "项目试用期", id: { not: benchmarkIds.linxiaoqing } },
      take: 4,
      orderBy: { createdAt: "asc" },
    });
    const resolvedPool = await prisma.teacherProfile.findMany({
      where: { stage: "独立阶段" },
      take: 6,
      orderBy: { createdAt: "asc" },
    });
    await prisma.teacherSupportTicket.create({
      data: {
        teacherId: benchmarkIds.linxiaoqing,
        category: TICKET_CATEGORIES[0], // "备课与上课脱轨/缺听示范课"
        content: "开始接 S1 正式班后，课后家长咨询时间略紧，希望获取更简明的话术模板。",
        hideFromMentor: true,
        isAnonymous: false,
        status: "待跟进",
      },
    });
    await prisma.teacherSupportTicket.create({
      data: {
        teacherId: benchmarkIds.linxiaoqing,
        category: TICKET_CATEGORIES[1], // "代课/排课压力"
        content: "【匿名反馈】本周有两天跨校区连续排课，希望适当错开晚间备课高峰。",
        hideFromMentor: true,
        isAnonymous: true,
        status: "跟进中",
        handlerName: "马钰薇",
        handlerNote: "已联系教务排课组核对跨校区间距。",
      },
    });
    for (let i = 0; i < 3; i += 1) {
      await prisma.teacherSupportTicket.create({
        data: {
          teacherId: activeProbTeachers[i].id,
          category: TICKET_CATEGORIES[(i + 2) % TICKET_CATEGORIES.length],
          content: "希望在近期督课中获得更具体的节奏分配与家长沟通反馈建议。",
          hideFromMentor: true,
          isAnonymous: i === 2,
          status: i === 0 ? "跟进中" : "待跟进",
          handlerName: i === 0 ? "马钰薇" : "",
        },
      });
    }
    await prisma.teacherSupportTicket.create({
      data: {
        teacherId: benchmarkIds.zhengyutong,
        category: TICKET_CATEGORIES[1],
        content: "跨校区排课叠加备课任务较重，希望协助协调前两周节奏。",
        hideFromMentor: true,
        isAnonymous: false,
        status: "已解决",
        handlerName: "马钰薇",
        handlerNote: "已与项目主管沟通调整 1 个临时代课班。",
        replyToTeacher: "已帮你协调本周临时班次，先专注熟悉常规班节奏。",
        resolvedAt: "2026-07-02",
      },
    });
    for (let i = 0; i < resolvedPool.length; i += 1) {
      await prisma.teacherSupportTicket.create({
        data: {
          teacherId: resolvedPool[i].id,
          category: TICKET_CATEGORIES[i % TICKET_CATEGORIES.length],
          content: "适应期希望得到示范课录像与家长沟通要点梳理。",
          hideFromMentor: true,
          isAnonymous: false,
          status: "已解决",
          handlerName: "马钰薇",
          handlerNote: "已协调教研提供精选示范课链接并完成回访。",
          replyToTeacher: "已将对应年级的示范课与沟通参考发给你，后续有需要随时再来聊聊。",
          resolvedAt: addDays("2026-08-10", i * 5),
        },
      });
    }

    // 15. 固定分析指标 & 3 条专题探索研究方案（均通过 readStudy 校验）
    await prisma.savedAnalyticsMetric.createMany({
      data: [
        { name: "抗压低且未毕业", dimension1: "gpi_stress_band", dimension2: "ungraduated", targetValue1: "低(<4分)", targetValue2: "在校未毕业", cohortScope: "all_onboarded", focusTarget: "churn", scope: "official", ownerId: userMap.peiweisen.id, note: "官方重点关注组合：低抗压且在校未毕业新师", createdBy: "裴维森" },
        { name: "教资持证且高抗压", dimension1: "cert_status", dimension2: "gpi_stress_band", targetValue1: "已持证", targetValue2: "高(≥7分)", cohortScope: "all_onboarded", focusTarget: "retention", scope: "official", ownerId: userMap.peiweisen.id, note: "官方高留存标杆画像", createdBy: "裴维森" },
        { name: "语言专业观察", dimension1: "major_category", dimension2: "", targetValue1: "语言专业", targetValue2: "", cohortScope: "all_onboarded", focusTarget: "churn", scope: "personal", ownerId: userMap.wangxue.id, note: "个人对比视角", createdBy: "王雪" },
      ],
    });

    await prisma.researchPlan.createMany({
      data: [
        {
          ownerId: userMap.peiweisen.id,
          name: "90天留存 × 专业类别对比",
          config: JSON.stringify({
            goal: "exit", course: "体验课", item: "课堂组织", setting: "独立整课",
            axis: "hireMajor", anchor: "入职", days: 90, months: 3, minimum: 1,
            threshold: 70, operator: "≥", project: "", role: "", from: "", to: "", control: "其余组",
          }),
        },
        {
          ownerId: userMap.peiweisen.id,
          name: "转正优秀率 × 入职项目对比",
          config: JSON.stringify({
            goal: "award", course: "体验课", item: "课堂组织", setting: "独立整课",
            axis: "project", anchor: "入职", days: 90, months: 3, minimum: 1,
            threshold: 70, operator: "≥", project: "", role: "", from: "", to: "", control: "其余组",
          }),
        },
        {
          ownerId: userMap.peiweisen.id,
          name: "职前试讲与入职后表现证据核对",
          config: JSON.stringify({
            goal: "exit", course: "体验课", item: "课堂组织", setting: "独立整课",
            axis: "preservice_evidence", anchor: "入职", days: 90, months: 3, minimum: 1,
            threshold: 70, operator: "≥", project: "", role: "", from: "", to: "", control: "其余组",
          }),
        },
      ],
    });

    // 16. 动态聚合生成真实 Notification（数字与全部队列 100% 吻合！）
    const [dirCnt, hrCnt, priCnt, retCnt, transCnt, probPendCnt, alertPendCnt, leavePendCnt] = await Promise.all([
      prisma.teacherProfile.count({ where: { stage: "待总监审批" } }),
      prisma.teacherProfile.count({ where: { stage: "待人力核验" } }),
      prisma.teacherProfile.count({ where: { stage: "待校长终审" } }),
      prisma.teacherProfile.count({ where: { stage: "二培待分班" } }),
      prisma.teacherProfile.count({ where: { pendingTransferProject: { not: "" } } }),
      prisma.probationReview.count({ where: { status: { in: ["待主管审批", "待复核"] } } }),
      prisma.mentorshipLog.count({ where: { isAlert: true, alertStatus: "待处理" } }),
      prisma.leaveRequest.count({ where: { status: "待审批" } }),
    ]);

    const notifs = [
      dirCnt > 0 ? { eventType: "admission_pending", title: `待总监审批（${dirCnt} 人）`, body: "各项目终试双评委通过候选人已就绪。", linkUrl: "/admissions?queue=director", severity: "urgent", targetRole: "director", targetProject: "" } : null,
      hrCnt > 0 ? { eventType: "admission_pending", title: `待人力核验（${hrCnt} 人）`, body: "总监已审批通过，请人力团队核验提交校长。", linkUrl: "/admissions?queue=hr", severity: "warning", targetRole: "hr_lead", targetProject: "" } : null,
      priCnt > 0 ? { eventType: "admission_pending", title: `待校长终审（${priCnt} 人）`, body: "人力已完成核验，请校长做最终录用确认。", linkUrl: "/admissions?queue=principal", severity: "urgent", targetRole: "principal", targetProject: "" } : null,
      retCnt > 0 ? { eventType: "admission_retrain", title: `二培待分班（${retCnt} 人）`, body: "总监建议二培打磨后复考，请安排下期分班。", linkUrl: "/admissions?queue=retrain", severity: "warning", targetRole: "training_lead", targetProject: "" } : null,
      transCnt > 0 ? { eventType: "cross_transfer", title: `跨项目转岗待接收（${transCnt} 人）`, body: "培训师推荐跨项目转岗，请目标项目主管确认接收。", linkUrl: "/admissions?queue=transfer", severity: "warning", targetRole: "project_supervisor", targetProject: "" } : null,
      probPendCnt > 0 ? { eventType: "probation_pending", title: `转正复核待审批（${probPendCnt} 人）`, body: "试用期新师已提交转正评估等待主管或经理处理。", linkUrl: "/teachers?stage=项目试用期", severity: "info", targetRole: "project_supervisor", targetProject: "" } : null,
      alertPendCnt > 0 ? { eventType: "teaching_alert", title: `督课预警待跟进（${alertPendCnt} 条）`, body: "部分新师课堂控场需要教研与导师主管协同支持。", linkUrl: "/mentors", severity: "urgent", targetRole: "mentor_supervisor", targetProject: "" } : null,
      leavePendCnt > 0 ? { eventType: "preservice_leave", title: `职前请假待审批（${leavePendCnt} 条）`, body: "有在训请假申请等待审批。", linkUrl: "/preservice", severity: "info", targetRole: "training_lead", targetProject: "" } : null,
    ].filter((x) => x !== null);

    if (notifs.length > 0) {
      await prisma.notification.createMany({ data: notifs });
    }

    console.log(
      `Showcase demo DB seeded: ${totalTeachers} teachers, ${staffUsers.length + newTeacherAccounts.length} users (9 mentors + 7 new_teacher stages), 6 cohorts, 2 camps (1 closed + 1 active), ${leaveRequestsCreated} leave requests, alerts=${resolvedAlertsTarget} resolved/${pendingAlertsTarget} pending, ${notifs.length} dynamic notifications.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Seed showcase failed:", err);
  process.exit(1);
});
