/**
 * 生成零无效统计、全阶段完整档案的全量演示库（严禁指向 prisma/dev.db 或 prisma/isolated/*）。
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
  calcTenureDays,
  classifyChurnWindow,
} from "../src/lib/domain";
import { hashPassword } from "../src/lib/security";
import { ensureDefaultRubricTemplates } from "../src/lib/rubric-bootstrap";
import { MENTORSHIP_RUBRIC_ITEMS } from "../src/lib/mentorship-rubric";
import { DEFAULT_RUBRIC_T2_PARENT_MEETING, DEFAULT_RUBRIC_T3_INSPECTION } from "../src/lib/rubric-template";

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

const rng = mulberry32(20261223);
const randInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const round1 = (n: number) => Math.round(n * 10) / 10;

function addDays(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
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

const SURNAMES = [
  "周", "吴", "郑", "王", "冯", "陈", "褚", "卫", "蒋", "沈", "韩", "杨",
  "朱", "秦", "许", "何", "吕", "张", "曹", "严", "华", "金", "魏", "陶",
  "姜", "戚", "谢", "邹", "喻", "柏", "窦", "苏", "潘", "葛", "范", "彭",
  "鲁", "韦", "马", "苗", "方", "任", "袁", "柳", "唐", "罗", "薛", "贺",
];
const GIVEN_NAMES = [
  "雨桐", "子涵", "思远", "明轩", "嘉宁", "悦琪", "欣怡", "宇航", "晨曦", "若溪",
  "致远", "诗涵", "浩然", "佳颖", "星辰", "安然", "奕凡", "书瑶", "俊杰", "语嫣",
  "天翊", "清禾", "景行", "知微", "乐安", "沐辰", "一诺", "锦程", "舒然", "初夏",
  "望舒", "泽宇", "可馨", "博闻", "曼青", "怀远", "映雪", "南风", "梓萌", "修远",
];

function buildUniqueNames(count: number, reserved: Set<string>): string[] {
  const out: string[] = [];
  const used = new Set(reserved);
  let si = 0;
  let gi = 0;
  while (out.length < count) {
    const candidate = `${SURNAMES[si % SURNAMES.length]}${GIVEN_NAMES[gi % GIVEN_NAMES.length]}`;
    gi += 1;
    if (gi % GIVEN_NAMES.length === 0) si += 1;
    if (!used.has(candidate)) {
      used.add(candidate);
      out.push(candidate);
    }
    if (si > SURNAMES.length * 4) {
      const fallback = `林新${out.length + 1}`;
      if (!used.has(fallback)) {
        used.add(fallback);
        out.push(fallback);
      }
    }
  }
  return out;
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

async function main() {
  const datasourceUrl = assertSafeTargetUrl(process.env.DATABASE_URL);
  const prisma = new PrismaClient({ datasourceUrl });
  const TODAY = "2026-12-23";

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

    // 2. 系统配置（仅 4 个核心项目，无杂项）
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
        summary: "初始化演示配置：导师 60% / 授课转化 20% / 项目日常 20%，标准积分门槛 50 分",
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
      { key: "c1", name: "FY26Q4-春招一期", startDate: "2026-03-02", endDate: "2026-03-04", status: "已结营", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, drawLocked: true },
      { key: "c2", name: "FY26Q4-春招二期", startDate: "2026-05-11", endDate: "2026-05-13", status: "已结营", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, drawLocked: true },
      { key: "c3", name: "FY27Q1-暑期一期", startDate: "2026-07-01", endDate: "2026-07-03", status: "已结营", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, drawLocked: true },
      { key: "c4", name: "FY27Q2-秋招一期", startDate: "2026-09-14", endDate: "2026-09-16", status: "已结营", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, drawLocked: true },
      { key: "c5", name: "FY27Q2-冬训一期", startDate: "2026-12-14", endDate: "2026-12-16", status: "进行中", mode: "multi", projects: PROJECTS, templateId: stdTemplate.id, drawLocked: false },
      { key: "c6", name: "FY27Q2-科学直通班", startDate: "2026-12-18", endDate: "2026-12-20", status: "进行中", mode: "single", projects: ["科学素养"], templateId: liteTemplate.id, drawLocked: false },
    ] as const;
    const cohortMap: Record<string, { id: string; startDate: string; endDate: string; name: string }> = {};
    for (const c of cohortDefs) {
      const row = await prisma.cohort.create({
        data: {
          name: c.name,
          businessLine: c.mode === "multi" ? "素养四项目" : c.projects[0],
          startDate: c.startDate,
          endDate: c.endDate,
          pointsThreshold: c.templateId === stdTemplate.id ? 50 : 0,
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
      cohortMap[c.key] = { id: row.id, startDate: c.startDate, endDate: c.endDate, name: c.name };
    }

    // 5. 9 位导师库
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

    // 6. 22 个管理 / 培训 / 导师员工账号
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
      { username: "liujiayi", name: "刘嘉翼", role: "mentor", roles: ["mentor"], project: "双语故事", projects: ["双语故事"], employeeCode: "E0504", email: "liujiayi@company.local", department: "双语故事导师组", mentorProfileId: mentorMap["刘嘉翼"] },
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

    // 7. 批磨课场次（4）+ 课检场次（4 T3 + 2 T2）
    const rehearsalSessions: Record<string, string> = {};
    for (const project of PROJECTS) {
      const s = await prisma.rehearsalEvaluationSession.create({
        data: {
          title: `FY27Q2-${project} 冬季批磨课互评`,
          sessionDate: "2026-12-10",
          project,
          reviewerName: PROJECT_MENTORS[project][0],
          importedBy: "贠丹",
          templateVersionId: t1VersionId,
          sessionReflection: `${project} 本轮集体磨课重点打磨教学指令清晰度、分层提问与课堂过渡衔接，整体课堂节奏明显提升。`,
        },
      });
      rehearsalSessions[project] = s.id;
    }

    const t3Sessions: Record<string, string> = {};
    for (const project of PROJECTS) {
      const s = await prisma.qualityInspectionSession.create({
        data: {
          title: `FY27Q2-${project} 新教师课检`,
          inspectionDate: "2026-12-12",
          campus: project === "宝贝素养" ? "朝阳望京校区" : "海淀中关村校区",
          venue: "教研室 A",
          scene: "inspection",
          templateVersionId: t3VersionId,
          organizerName: "岳圆圆",
          importedBy: "付鑫",
          status: "已汇总推送",
        },
      });
      t3Sessions[project] = s.id;
    }

    const t2Sessions: Record<string, string> = {};
    for (const project of ["双语故事", "宝贝素养"] as const) {
      const s = await prisma.qualityInspectionSession.create({
        data: {
          title: `FY27Q2-${project} 家长会课检`,
          inspectionDate: "2026-12-15",
          campus: project === "宝贝素养" ? "海淀五道口校区" : "海淀中关村校区",
          venue: "家长会展厅 203",
          scene: "parent_meeting",
          templateVersionId: t2VersionId,
          organizerName: "岳圆圆",
          importedBy: "付鑫",
          status: "已汇总推送",
        },
      });
      t2Sessions[project] = s.id;
    }

    // 8. 8 位具名标杆新师（7 个活跃阶段演示账号 + 1 位离职复盘样本）
    const benchmarkNames = ["高诗雨", "刘文静", "陈知微", "周景行", "郭嘉宁", "林晓晴", "谢明轩", "郑雨桐"];
    const reservedNames = new Set([
      ...staffUsers.map((u) => u.name),
      ...mentorDefs.map((m) => m.name),
      ...benchmarkNames,
    ]);
    const poolNames = buildUniqueNames(136, reservedNames);
    let nameIdx = 0;
    let seq = 1;

    const benchmarkIds: Record<string, string> = {};
    type SeededTeacher = {
      id: string;
      name: string;
      project: string;
      stage: string;
      mentorName: string;
      onboardDate: string | null;
      cohortKey: string;
      isGuo?: boolean;
      isLin?: boolean;
    };
    const probationForCamp: SeededTeacher[] = [];
    let totalTeachers = 0;
    let leaveRequestsCreated = 0;

    const independentDates = [
      "2026-03-10", "2026-03-22", "2026-04-08", "2026-04-20",
      "2026-05-18", "2026-06-05", "2026-06-22", "2026-07-08",
      "2026-07-20", "2026-08-18",
    ];
    const probationDates = [
      "2026-09-28", "2026-10-08", "2026-10-16", "2026-10-24",
      "2026-11-12", "2026-11-26", "2026-12-08",
    ];
    const shortChurnPlans = [
      { onboard: "2026-06-24", tenure: 12 }, // 2周内 -> 2026-07-05 离职
      { onboard: "2026-07-22", tenure: 14 }, // 2周内 -> 2026-08-04 离职
      { onboard: "2026-07-25", tenure: 38 }, // 15-60天 -> 2026-08-31 离职
      { onboard: "2026-08-12", tenure: 52 }, // 15-60天 -> 2026-10-02 离职
      { onboard: "2026-09-05", tenure: 76 }, // 61-120天(<=90天!) -> 2026-11-19 离职
    ];
    const regularChurnPlans = [
      { onboard: "2026-05-20", leave: "2026-09-12" },
      { onboard: "2026-06-15", leave: "2026-12-06" },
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

      type SlotKind =
        | "independent"
        | "probation"
        | "onboarding_camp"
        | "short_churn"
        | "regular_churn"
        | "pending_onboard"
        | "director"
        | "hr"
        | "principal"
        | "preservice"
        | "waiting_camp"
        | "retrain"
        | "preservice_fail"
        | "withdrawn";
      const slots: Array<{ kind: SlotKind; idx: number }> = [];
      for (let i = 0; i < 10; i += 1) slots.push({ kind: "independent", idx: i });
      if (project === "宝贝素养") {
        // 6 位试用期 + 1 位岗前培训中（郭嘉宁），仍计入 24 人入职且 90 天留存样本不变
        for (let i = 0; i < 6; i += 1) slots.push({ kind: "probation", idx: i });
        slots.push({ kind: "onboarding_camp", idx: 0 });
      } else {
        for (let i = 0; i < 7; i += 1) slots.push({ kind: "probation", idx: i });
      }
      for (let i = 0; i < 5; i += 1) slots.push({ kind: "short_churn", idx: i });
      for (let i = 0; i < 2; i += 1) slots.push({ kind: "regular_churn", idx: i });
      for (let i = 0; i < 3; i += 1) slots.push({ kind: "pending_onboard", idx: i });
      slots.push({ kind: "director", idx: 0 });
      slots.push({ kind: "hr", idx: 0 });
      slots.push({ kind: "principal", idx: 0 });
      if (project === "科学素养") {
        // 科学素养：2 位职前培训中 + 1 位待入营（高诗雨） + 1 位二培待分班（陈知微）
        for (let i = 0; i < 2; i += 1) slots.push({ kind: "preservice", idx: i });
        slots.push({ kind: "waiting_camp", idx: 0 });
        slots.push({ kind: "retrain", idx: 0 });
      } else if (project === "双语故事") {
        for (let i = 0; i < 3; i += 1) slots.push({ kind: "preservice", idx: i });
        slots.push({ kind: "waiting_camp", idx: 0 });
      } else {
        for (let i = 0; i < 3; i += 1) slots.push({ kind: "preservice", idx: i });
        slots.push({ kind: "retrain", idx: 0 });
      }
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
        let admissionGate = "";
        let onboardDate: string | null = null;
        let poolExitDate: string | null = null;
        let onboardWeeks = 0;
        let finalDecisionStatus = "待定";
        let finalDecisionAt: string | null = null;
        let isExcellent = false;
        let cohortKey: "c1" | "c2" | "c3" | "c4" | "c5" | "c6" = "c3";
        let mentorName = "";
        let mentorId: string | null = null;
        let hasEnrollment = true;
        let enrollStatus = "完成";
        let churnInfo: { leaveDate: string; tenureDays: number; window: string; primary: string; secondary: string; category: string; raw: string } | null = null;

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
          if (slot.idx < 6 || isLin) {
            mentorName = isLin ? "刘嘉翼" : mentors[slot.idx % mentors.length];
            mentorId = mentorMap[mentorName];
          }
        } else if (slot.kind === "onboarding_camp") {
          stage = "岗前培训中";
          admissionGate = "approved";
          onboardDate = "2026-12-06";
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = 3;
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          mentorName = "陈美珊";
          mentorId = mentorMap[mentorName];
        } else if (slot.kind === "short_churn") {
          const plan = shortChurnPlans[slot.idx];
          const leaveDate = addDays(plan.onboard, plan.tenure - 1);
          const tenureDays = calcTenureDays(plan.onboard, leaveDate);
          const reason = isZhengYt
            ? CHURN_REASONS[0]
            : CHURN_REASONS[slot.idx % CHURN_REASONS.length];
          stage = "短期离职";
          admissionGate = "approved";
          onboardDate = plan.onboard;
          cohortKey = cohortKeyForOnboard(plan.onboard);
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = Math.max(1, Math.floor(tenureDays / 7));
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          mentorName = mentors[slot.idx % mentors.length];
          mentorId = mentorMap[mentorName];
          churnInfo = { leaveDate, tenureDays, window: classifyChurnWindow(tenureDays), ...reason };
        } else if (slot.kind === "regular_churn") {
          const plan = regularChurnPlans[slot.idx];
          const tenureDays = calcTenureDays(plan.onboard, plan.leave);
          const reason = CHURN_REASONS[(slot.idx + 2) % CHURN_REASONS.length];
          stage = "常规离职";
          admissionGate = "approved";
          onboardDate = plan.onboard;
          cohortKey = cohortKeyForOnboard(plan.onboard);
          poolExitDate = cohortMap[cohortKey].endDate;
          onboardWeeks = Math.floor(tenureDays / 7);
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          mentorName = mentors[(slot.idx + 1) % mentors.length];
          mentorId = mentorMap[mentorName];
          churnInfo = { leaveDate: plan.leave, tenureDays, window: classifyChurnWindow(tenureDays), ...reason };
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
        } else if (slot.kind === "waiting_camp") {
          stage = "待入营";
          campStatus = "已确认";
          hasEnrollment = false;
          cohortKey = activeCohortKey;
        } else if (slot.kind === "retrain") {
          stage = "二培待分班";
          campStatus = "已报到";
          cohortKey = "c4";
          finalDecisionStatus = "二培";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          enrollStatus = "完成";
        } else if (slot.kind === "preservice_fail") {
          stage = "职前淘汰";
          cohortKey = "c4";
          finalDecisionStatus = "不通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
          enrollStatus = "退营";
        } else if (slot.kind === "withdrawn") {
          stage = "已放弃入职";
          admissionGate = "approved";
          cohortKey = "c4";
          poolExitDate = cohortMap[cohortKey].endDate;
          finalDecisionStatus = "通过";
          finalDecisionAt = cohortMap[cohortKey].endDate;
        }

        const cohort = cohortMap[cohortKey];
        const createdAtDate = addDays(cohort.startDate, -16);
        const stress = isXieMx
          ? 8.2
          : isLin
            ? 5.8
            : slot.kind === "short_churn"
              ? round1(3.0 + rng() * 1.4)
              : slot.kind === "independent"
                ? round1(6.6 + rng() * 2.0)
                : round1(5.2 + rng() * 2.4);
        const willpower = isXieMx
          ? 8.4
          : slot.kind === "short_churn"
            ? round1(3.4 + rng() * 1.5)
            : round1(5.8 + rng() * 2.5);
        const empathy = isLin ? 9.0 : isXieMx ? 8.8 : round1(6.8 + rng() * 2.2);
        const learning = isXieMx ? 8.6 : isLin ? 7.8 : round1(6.5 + rng() * 2.2);
        const anxiety = isXieMx
          ? 1.2
          : slot.kind === "short_churn"
            ? round1(5.5 + rng() * 2.0)
            : round1(1.4 + rng() * 2.4);
        const gpiBaseScore = round1((stress + willpower + empathy + learning) / 4);
        const gpiRiskLevel = anxiety >= 5.5 ? "高" : anxiety >= 3.5 ? "中" : "低";
        const gpiRec = gpiRiskLevel === "低" ? "强烈推荐" : "比较推荐";
        const gpiJson = makeGpi(stress, willpower, empathy, learning, anxiety);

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
            trainingRound: 1,
            admissionGate,
            hrVerifiedBy: ["hr", "principal", "pending_onboard", "independent", "probation", "onboarding_camp", "short_churn", "regular_churn", "withdrawn"].includes(slot.kind) ? "王欣蕊" : "",
            hrVerifiedAt: ["principal", "pending_onboard", "independent", "probation", "onboarding_camp", "short_churn", "regular_churn", "withdrawn"].includes(slot.kind) ? addDays(cohort.endDate, 2) : null,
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
            drawOrder: slot.idx + 1,
            finalDecisionStatus,
            finalDecisionBy: finalDecisionStatus !== "待定" ? trainer : "",
            finalDecisionNote:
              finalDecisionStatus === "通过"
                ? "综合展课与学科功底达标，同意进入下一环节。"
                : finalDecisionStatus === "二培"
                  ? "互动节奏与指令复述仍需巩固，建议进入下一期二培打磨后复考。"
                  : "",
            finalDecisionAt,
            cohortId: hasEnrollment ? cohort.id : null,
            createdAt: new Date(`${createdAtDate}T09:00:00.000Z`),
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

        if (isGuoJn || isLin || (slot.kind === "probation" && probationForCamp.filter((x) => x.project === project).length < 2)) {
          probationForCamp.push({ id: teacher.id, name, project, stage, mentorName, onboardDate, cohortKey, isGuo: isGuoJn, isLin });
        }

        // PreServiceEnrollment + PreServiceScore + LeaveRequest + PreServiceSubmission
        if (hasEnrollment) {
          const totalPts = isXieMx
            ? 55
            : slot.kind === "preservice_fail"
              ? 38
              : slot.kind === "preservice"
                ? randInt(34, 48)
                : randInt(50, 56);
          const enrollment = await prisma.preServiceEnrollment.create({
            data: {
              uniqueKey: `${cohort.id}_${teacher.id}_r1`,
              teacherId: teacher.id,
              cohortId: cohort.id,
              round: 1,
              status: enrollStatus,
              actualArrivalDate: cohort.startDate,
              arrivalSource: "attendance",
              totalPoints: totalPts,
              subjectTestScore: isXieMx ? 94 : slot.kind === "preservice_fail" ? 61 : randInt(78, 93),
              scoresJson: JSON.stringify({
                day1Attendance: 5,
                day1Task: 5,
                day1Video: 9,
                day2Attendance: 5,
                day2Task: 5,
                day2Practice: 9,
                day2Video: 8,
                day3Attendance: 5,
              }),
              first4WeeksFocus: "聚焦课堂指令清晰度、分层提问与首月家校沟通节奏。",
              trainerStageEval: slot.kind === "preservice_fail" ? "课堂结构尚不稳定，建议先补齐基础教学流程。" : "课堂呈现自然，学习吸收较快。",
              trainerAttitudeEval: "出勤规范，复盘态度积极。",
              trainerSocialEval: "融入团队迅速，能主动与同伴互评。",
            },
          });

          await prisma.preServiceScore.create({
            data: {
              teacherId: teacher.id,
              day1Attendance: 5,
              day1Task: 5,
              day1Video: 9,
              day2Attendance: 5,
              day2Task: 5,
              day2Practice: slot.kind === "preservice_fail" ? 3 : 9,
              day2Video: slot.kind === "preservice_fail" ? 4 : 8,
              day3Attendance: slot.kind === "preservice_fail" ? 2 : 5,
              totalPoints: totalPts,
              subjectTestScore: isXieMx ? 94 : slot.kind === "preservice_fail" ? 61 : randInt(78, 93),
              subjectPart1: 8,
              subjectPart2: 31,
              subjectPart3: isXieMx ? 46 : 42,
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

          // 双评委 FinalExamRecord（绑定真实 judgeId 与 cohortId）
          if (slot.kind !== "preservice") {
            const examJudges = [trainerUser, supervisorUser];
            for (let ji = 0; ji < examJudges.length; ji += 1) {
              const j = examJudges[ji];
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
                  teachingContent: slot.kind === "preservice_fail" ? "待提升" : isXieMx || (slot.kind === "independent" && ji === 0) ? "优秀" : "合格",
                  teachingForm: slot.kind === "preservice_fail" ? "合格" : isXieMx || slot.kind === "independent" ? "优秀" : "合格",
                  teachingState: slot.kind === "preservice_fail" ? "待提升" : isXieMx || isZhouJx ? "优秀" : "合格",
                  rulePassed: slot.kind !== "preservice_fail",
                  grade: slot.kind === "preservice_fail" ? "C" : isXieMx || (slot.kind === "independent" && ji === 0) ? "A" : "B+",
                  result: slot.kind === "preservice_fail" ? "不通过" : "通过",
                  strengths: slot.kind === "preservice_fail" ? "亲和力较好，愿意配合复盘。" : "情景代入自然，教学目标清晰。",
                  improvements: slot.kind === "preservice_fail" ? "核心知识点讲解不够准确。" : isChenZw ? "课堂互动节奏与指令复述需进一步巩固。" : "结尾总结可更精炼。",
                },
              });
            }
          }

          // AdmissionApproval（时间严格递进且 <= onboardDate）
          const dirDate = addDays(cohort.endDate, 1);
          const priDate = addDays(cohort.endDate, 2);
          if (slot.kind === "retrain") {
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
                actorRole: "director",
                createdAt: new Date(`${dirDate}T10:30:00.000Z`),
              },
            });
          } else {
            const needsDirector = ["independent", "probation", "onboarding_camp", "short_churn", "regular_churn", "pending_onboard", "hr", "principal", "withdrawn"].includes(slot.kind);
            const needsPrincipal = ["independent", "probation", "onboarding_camp", "short_churn", "regular_churn", "pending_onboard", "withdrawn"].includes(slot.kind);
            if (needsDirector) {
              await prisma.admissionApproval.create({
                data: {
                  teacherId: teacher.id,
                  enrollmentId: enrollment.id,
                  round: 1,
                  gate: "director",
                  decision: "通过",
                  comment: "终试双评委达标，同意推进录用流程。",
                  actorId: userMap.peiweisen.id,
                  actorName: userMap.peiweisen.name,
                  actorRole: "director",
                  createdAt: new Date(`${dirDate}T10:30:00.000Z`),
                },
              });
            }
            if (needsPrincipal) {
              await prisma.admissionApproval.create({
                data: {
                  teacherId: teacher.id,
                  enrollmentId: enrollment.id,
                  round: 1,
                  gate: "principal",
                  decision: "通过",
                  comment: "资料齐备，批准录用入职。",
                  actorId: userMap.maochengyi.id,
                  actorName: userMap.maochengyi.name,
                  actorRole: "principal",
                  createdAt: new Date(`${priDate}T14:00:00.000Z`),
                },
              });
            }
          }
        }

        // MentorAssignmentLog + HandoffReceipt（所有已分配导师的新师）
        if (mentorId && mentorName && onboardDate) {
          const assignLog = await prisma.mentorAssignmentLog.create({
            data: {
              teacherId: teacher.id,
              fromMentor: "",
              toMentorId: mentorId,
              toMentorName: mentorName,
              assignedBy: "马钰薇",
              reason: "新师入职初始配对带教",
              createdAt: new Date(`${onboardDate}T10:00:00.000Z`),
            },
          });
          const mentorUser = mentorUserByName[mentorName];
          if (mentorUser) {
            await prisma.handoffReceipt.create({
              data: {
                teacherId: teacher.id,
                mentorId,
                assignmentId: assignLog.id,
                actorId: mentorUser.id,
                actorName: mentorUser.name,
                createdAt: new Date(`${addDays(onboardDate, 1)}T09:30:00.000Z`),
              },
            });
          }
        }

        // CareerEvent（全部 96 位已入职写入入职事件 + 40 位独立阶段转正 + 28 位离职）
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
              createdAt: new Date(`${onboardDate}T09:00:00.000Z`),
            },
          });
        }

        // ChurnRecord + CareerEvent("离职")
        if (churnInfo) {
          const leaveMonth = Number(churnInfo.leaveDate.slice(5, 7));
          const fq = leaveMonth <= 8 ? "FY27Q1" : "FY27Q2";
          await prisma.churnRecord.create({
            data: {
              uniqueKey: `churn_${teacher.id}`,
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
              fiscalQuarter: fq,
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
                : "演示离职归档记录（含完整入离职日期）",
            },
          });
          await prisma.careerEvent.create({
            data: {
              teacherId: teacher.id,
              kind: "离职",
              occurredOn: churnInfo.leaveDate,
              project,
              classRole,
              actorId: userMap.wangxinrui.id,
              source: "churn",
              createdAt: new Date(`${churnInfo.leaveDate}T18:00:00.000Z`),
            },
          });
        }

        // ProbationReview + CareerEvent("转正")
        if (slot.kind === "independent") {
          const ms = isXieMx ? 95 : randInt(86, 96);
          const bs = isXieMx ? 92 : randInt(82, 94);
          const ds = isXieMx ? 94 : randInt(88, 96);
          const approvedAt = addDays(onboardDate!, 86);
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
              approvedAt,
              reviewedAt: approvedAt,
              isExcellent,
            },
          });
          await prisma.careerEvent.create({
            data: {
              teacherId: teacher.id,
              kind: "转正",
              occurredOn: approvedAt,
              project,
              classRole,
              actorId: supervisorUser.id,
              source: pr.id,
              createdAt: new Date(`${approvedAt}T16:00:00.000Z`),
            },
          });
        } else if (slot.kind === "probation" && slot.idx < 2) {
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
        }

        // PracticeEvent 履职里程碑
        if (slot.kind === "independent" && onboardDate) {
          const milestoneSpecs = [
            { kind: "建议独立试教", offset: 14, course: "体验课", detail: "模拟磨课通过，建议进入真实体验课试教。" },
            { kind: "首次真实授课", offset: 22, course: "体验课", detail: "首次面对真实学员与家长完成体验课呈现。" },
            { kind: "首次独立授课", offset: 36, course: "S1", detail: "独立完成整节 S1 常规课，课堂秩序稳定。" },
            { kind: "首次持续带班", offset: 54, course: "S1", detail: "连续四周独立带班，课后反馈按时完成。" },
            { kind: "稳定履职", offset: 84, course: "S1", detail: "续班、出勤与教学质量均达独立阶段标准。" },
          ];
          for (let mi = 0; mi < milestoneSpecs.length; mi += 1) {
            const spec = milestoneSpecs[mi];
            const date = addDays(onboardDate, spec.offset);
            const safeDate = date > "2026-12-20" ? "2026-12-20" : date;
            await prisma.practiceEvent.create({
              data: {
                teacherId: teacher.id,
                revision: mi + 1,
                project,
                classRole,
                course: spec.course,
                kind: spec.kind,
                occurredOn: safeDate,
                detail: spec.detail,
                actorId: supervisorUser.id,
                actorName: supervisor,
              },
            });
          }
        } else if (slot.kind === "probation" && onboardDate) {
          const probationSpecs = [
            { kind: "建议独立试教", offset: 6, course: "体验课", detail: "试讲演练已通过，安排首节体验课观察。" },
            { kind: "首次真实授课", offset: 12, course: "体验课", detail: "完成首次真实课堂试教，互动积极。" },
          ];
          if (slot.idx < 4) {
            probationSpecs.push({ kind: "首次独立授课", offset: 28, course: "S1", detail: "已独立完成整节 S1 课程并完成课后复盘。" });
          }
          for (let mi = 0; mi < probationSpecs.length; mi += 1) {
            const spec = probationSpecs[mi];
            const date = addDays(onboardDate, spec.offset);
            const safeDate = date > "2026-12-20" ? "2026-12-20" : date;
            await prisma.practiceEvent.create({
              data: {
                teacherId: teacher.id,
                revision: mi + 1,
                project,
                classRole,
                course: spec.course,
                kind: spec.kind,
                occurredOn: safeDate,
                detail: spec.detail,
                actorId: supervisorUser.id,
                actorName: supervisor,
              },
            });
          }
        }

        // TeachingMetrics（全部 10 位独立 + 4 位早期试用期 = 56 人，覆盖 2026-09/10/11）
        if (slot.kind === "independent" || (slot.kind === "probation" && slot.idx < 4)) {
          const periods = slot.kind === "independent" ? ["2026-09", "2026-10", "2026-11"] : ["2026-10", "2026-11"];
          const baseBoost = isXieMx ? 18 : slot.kind === "independent" ? 12 : 0;
          for (let mIdx = 0; mIdx < periods.length; mIdx += 1) {
            const period = periods[mIdx];
            const trialBase = randInt(16, 26);
            const trialCount = Math.min(trialBase, Math.round((trialBase * (34 + baseBoost + mIdx * 3 + randInt(0, 12))) / 100));
            const renewalBase = randInt(20, 32);
            const renewalCount = Math.min(renewalBase, Math.round((renewalBase * (68 + Math.round(baseBoost * 0.7) + mIdx * 2 + randInt(0, 10))) / 100));
            const refundBase = renewalBase;
            const refundCount = isXieMx ? 0 : Math.max(0, Math.round((refundBase * (slot.kind === "independent" ? randInt(0, 3) : randInt(1, 5))) / 100));
            const attendanceBase = randInt(80, 120);
            const attendanceCount = Math.min(attendanceBase, Math.round((attendanceBase * (93 + rng() * 5.5)) / 100));
            const campusCount = (slot.idx + pIdx) % 3 === 0 ? 2 : 1;
            const longRenewalRate = round1(Math.min(96, 68 + baseBoost * 0.8 + mIdx * 1.5 + rng() * 12));
            const shortToLongRate = round1(Math.min(78, 38 + baseBoost * 0.6 + mIdx * 2 + rng() * 16));
            await prisma.teachingMetrics.create({
              data: {
                uniqueKey: `${teacher.id}_${period}`,
                teacherId: teacher.id,
                period,
                s1Students: randInt(12, 24),
                s2Students: randInt(8, 20),
                l1Students: slot.kind === "independent" ? randInt(4, 14) : randInt(0, 6),
                classCount: slot.kind === "independent" ? randInt(6, 12) : randInt(3, 7),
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
                teachingComplaints: slot.kind === "probation" && slot.idx === 1 && mIdx === 0 ? 1 : 0,
                serviceComplaints: 0,
                complaintSummary: slot.kind === "probation" && slot.idx === 1 && mIdx === 0 ? "首月课堂节奏略快，已复盘调整" : "",
                parentFeedback: isXieMx ? "家长群口碑极佳，多位老生主动推荐。" : "家长反馈互动自然、课堂氛围积极。",
              },
            });
          }
        }

        // V4 T1 批磨课互评 + 导师日常督课 + 结构化 AbilityObservation + 自打卡回复
        if ((slot.kind === "independent" || slot.kind === "probation" || isZhengYt) && mentorName) {
          const scoreProgression = isXieMx ? [82, 90, 95] : isLin ? [74, 82, 88] : isZhengYt ? [68] : slot.kind === "independent" ? [78, 86, 92] : [72, 81, 86];
          const logDates = isZhengYt ? [addDays(onboardDate!, 5)] : isLin ? ["2026-10-18", "2026-11-15", "2026-12-10"] : ["2026-10-18", "2026-11-15", "2026-12-10"];
          const logCount = isZhengYt ? 1 : isLin || slot.kind === "independent" ? 3 : 2;
          const obsPlans = [
            { dimension: "课堂组织", setting: "模拟磨课", level: isXieMx ? "独立完成" : "提示后完成", evidence: "能在提醒后清晰复述指令并合理分配小组发言时间。" },
            { dimension: "教学效果", setting: "独立整课", level: isXieMx ? "稳定复现" : "独立完成", evidence: "整节课目标达成度高，随机抽问 4 名学员均能准确回应。" },
            { dimension: "家长沟通", setting: "课后跟进", level: "稳定复现", evidence: "按“亮点+待提升+家庭小练”结构完成反馈，家长认可度高。" },
          ];
          for (let li = 0; li < logCount; li += 1) {
            const targetTotal = Math.min(98, scoreProgression[li] + (isXieMx || isLin || isZhengYt ? 0 : randInt(-3, 4)));
            const { scores, sum } = buildRubricScores(targetTotal);
            const isAlert = isZhengYt || (slot.kind === "probation" && slot.idx === 1 && li === 0);
            const obs = obsPlans[li % obsPlans.length];
            const log = await prisma.mentorshipLog.create({
              data: {
                teacherId: teacher.id,
                logType: li === 0 || (isLin && li === 1) ? "磨课记录" : "线下督课",
                courseLevel: li === 0 ? "体验课" : "S1",
                unitTopic: `${project} · 第 ${li + 2} 讲`,
                rubricScoresJson: JSON.stringify(scores),
                sectionScoresJson: JSON.stringify({ classroom: sum }),
                templateVersionId: t1VersionId,
                sessionId: rehearsalSessions[project],
                scorePct: sum,
                score: sum,
                strengths: "导入自然，能结合学员年龄特点设计趣味互动。",
                improvements: isAlert ? "低龄学员走神时需强化口令节奏控制，建议适当减负。" : "可进一步丰富分层提问设计。",
                scenarioSimulated: true,
                assistType: isAlert ? "教研联合听课诊断" : "",
                autoAlertReason: isAlert ? "督课观察需协同支持" : "",
                isAlert,
                alertStatus: isAlert ? (isZhengYt ? "已解除" : "待处理") : "",
                alertActionNote: isZhengYt ? "已协同主管减负排课" : "",
                alertResolvedBy: isZhengYt ? supervisor : "",
                alertResolvedAt: isZhengYt ? addDays(onboardDate!, 8) : null,
                authorName: mentorName,
                authorRole: "导师",
                logDate: logDates[li],
                observation: {
                  create: {
                    project,
                    classRole,
                    dimension: obs.dimension,
                    setting: obs.setting,
                    level: obs.level,
                    evidence: obs.evidence,
                  },
                },
              },
            });
            void log;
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
              },
            });
          }
        }

        // V4 T3 新教师课检记录（56 位在岗教师，覆盖 10 个核心维度）
        if (slot.kind === "independent" || (slot.kind === "probation" && slot.idx < 4)) {
          const judges = [trainerUser, { id: userMap.yueyuanyuan.id, name: userMap.yueyuanyuan.name }];
          const numJudges = isXieMx || isLin || slot.idx < 3 ? 2 : 1;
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
                sessionId: t3Sessions[project],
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
                mentorSummaryFeedback: "整体表现稳步提升，已同步下周专项练习要点。",
                feedbackPushedAt: "2026-12-13",
              },
            });
          }
        }

        // V4 T2 家长会课检记录（双语故事 + 宝贝素养独立阶段 8 人 + 林晓晴）
        if (
          ((project === "双语故事" || project === "宝贝素养") && slot.kind === "independent" && slot.idx < 8) ||
          isLin
        ) {
          const itemScores: Record<string, number> = {};
          let total = 0;
          for (const item of DEFAULT_RUBRIC_T2_PARENT_MEETING.items) {
            let val: number;
            if (item.options && item.options.length > 0) {
              val = isXieMx || slot.idx < 4 ? item.options[0].score : item.options[1].score;
            } else {
              val = isXieMx ? 2 : slot.idx < 4 ? 2 : 1;
            }
            itemScores[item.key] = val;
            total += val;
          }
          await prisma.qualityInspectionRecord.create({
            data: {
              sessionId: t2Sessions[project],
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
              feedbackPushedAt: "2026-12-16",
            },
          });
        }
      }
    }

    // 9. 7 个生命周期阶段的新师演示账号（密码统一 123456）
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

    // 10. 岗前训练营（确保郭嘉宁与林晓晴均有完整亮眼数据）
    const camp = await prisma.onboardingCamp.create({
      data: {
        name: "FY27 笃行·蓄力 · 秋季一期",
        startDate: "2026-12-07",
        endDate: "2026-12-10",
        status: "进行中",
        opsOwnerName: "付鑫",
        scheduleJson: JSON.stringify(DEFAULT_ONBOARDING_SCHEDULE),
        redemptionWindowsJson: JSON.stringify(DEFAULT_REDEMPTION_WINDOWS),
      },
    });
    const campDays = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"];
    const uniqueCampMembers = Array.from(new Map(probationForCamp.map((t) => [t.id, t])).values());
    for (let i = 0; i < uniqueCampMembers.length; i += 1) {
      const t = uniqueCampMembers[i];
      const teamName = i % 2 === 0 ? "笃行一队" : "蓄力二队";
      const hasPass = Boolean(t.isLin || t.isGuo || i < 5);
      await prisma.onboardingEnrollment.create({
        data: {
          uniqueKey: `${camp.id}_${t.id}`,
          campId: camp.id,
          teacherId: t.id,
          teamName,
          attendanceJson: JSON.stringify({ day1: "已签到", day2: "已签到", day3: "已签到", day4: hasPass ? "已签到" : "待签到" }),
          hasPassCard: hasPass,
          status: "在营",
        },
      });
      for (let d = 0; d < campDays.length; d += 1) {
        await prisma.onboardingDailyRecord.create({
          data: {
            campId: camp.id,
            teacherId: t.id,
            trainingDate: campDays[d],
            attendanceStatus: d === 3 && !hasPass ? "请假" : "出勤",
            dailyComment: d === 3 && !hasPass ? "已提前报备请假并完成回放补学。" : "参与互动积极，当日任务按时完成。",
            recordedBy: "付鑫",
          },
        });
        await prisma.onboardingPointLog.create({
          data: {
            uniqueKey: `att_${camp.id}_${t.id}_day${d + 1}`,
            campId: camp.id,
            teacherId: t.id,
            teamName,
            category: "出勤打卡",
            points: 5,
            reason: `day${d + 1} 出勤签到 +5`,
            operatorName: "付鑫",
            logDate: campDays[d],
          },
        });
      }
      await prisma.onboardingPointLog.create({
        data: {
          campId: camp.id,
          teacherId: t.id,
          teamName,
          category: "导师磨课打分",
          points: t.isLin ? 75 : t.isGuo ? 65 : 25,
          reason: t.isLin ? "岗前磨课与作业表现优秀" : "岗前集中磨课表现达标",
          operatorName: "付鑫",
          logDate: "2026-12-10",
        },
      });
      if (hasPass) {
        await prisma.onboardingRedemption.create({
          data: {
            campId: camp.id,
            teacherId: t.id,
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
          teacherId: t.id,
          observeDate: "2026-12-12",
          campus: "海淀中关村校区",
          observedTeacher: t.mentorName || "刘嘉翼",
          courseType: "常规课",
          reflection: hasPass ? "观摩常规课后梳理了指令与激励闭环，准备在下周首班实践。" : "",
          status: hasPass ? "已确认" : "待完成",
          mentorComment: hasPass ? "记录细致，可执行性强。" : "",
          confirmedBy: hasPass ? t.mentorName || "刘嘉翼" : "",
          confirmedAt: hasPass ? "2026-12-13" : null,
        },
      });
      const demoScore = t.isLin ? 91 : t.isGuo ? 86 : randInt(80, 94);
      const serviceScore = t.isLin ? 89 : t.isGuo ? 84 : randInt(78, 92);
      await prisma.contestScore.create({
        data: {
          campId: camp.id,
          teacherId: t.id,
          lessonTopic: "寒假课前 3 讲",
          judgeName: PROJECT_TRAINER[t.project],
          judgeId: trainerUserByProject[t.project].id,
          demoScore,
          serviceScore,
          totalScore: round1(demoScore * 0.6 + serviceScore * 0.4),
          awardTag: t.isLin ? "最佳展课奖" : t.isGuo ? "最具潜力奖" : "",
          strengths: "展课流畅，亲和力强。",
          improvements: "可进一步精简过渡指令。",
        },
      });
    }

    // 11. 成长目标（严格使用合法状态 待练习 / 待验证 / 已达成 与合法来源）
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
    await addGoal(benchmarkIds.guojianing, "打磨续班过渡话术", "复盘岗前赛课录像并整理 3 句衔接模板", "下周磨服模拟能自然切入课程进阶", "岗前赛课", "2026-12-30", "待练习", "陈美珊");
    await addGoal(benchmarkIds.linxiaoqing, "强化课堂指令复述（ICQ/CCQ）", "每周体验课前写好 3 条简短指令并录音复盘", "连续 2 次督课无重复混乱指令", "导师观察", "2026-12-10", "已达成", "刘嘉翼");
    await addGoal(benchmarkIds.linxiaoqing, "优化课后家校沟通反馈", "按“亮点-待改进-家庭练习”三段模板发送反馈", "本周 2 次家长沟通反馈自然清晰", "导师观察", "2026-12-28", "待验证", "刘嘉翼");
    await addGoal(benchmarkIds.xiemingxuan, "分层提问启发高阶思考", "为 S2 核心环节设计 2 组递进问题", "不同基础学员均有发言与反馈机会", "导师观察", "2026-05-20", "已达成", "甘文慧");
    await addGoal(benchmarkIds.xiemingxuan, "家长会答辩案例化表达", "沉淀 3 个学员进步案例卡片", "家长会问答能引用具体课堂事例", "岗前赛课", "2026-06-01", "已达成", "甘文慧");

    for (const t of uniqueCampMembers) {
      if (t.isLin || t.isGuo) continue;
      await addGoal(t.id, "完善课后学情交接记录", "每次授课后 24 小时内补齐课堂亮点与跟进要点", "连续两周无遗漏记录", "导师观察", "2026-12-30", "待练习", t.mentorName || "马钰薇");
    }

    // 12. 适应反馈（林晓晴 2 条跨日期，其余营员各 1 条）
    await prisma.adaptationResponse.create({
      data: {
        teacherId: benchmarkIds.linxiaoqing,
        triggerKey: `week2_${benchmarkIds.linxiaoqing}`,
        answeredOn: "2026-10-12",
        answer: "首周有点紧张，准备再练一练课堂衔接。",
        topic: "首班适应",
      },
    });
    await prisma.adaptationResponse.create({
      data: {
        teacherId: benchmarkIds.linxiaoqing,
        triggerKey: `week6_${benchmarkIds.linxiaoqing}`,
        answeredOn: "2026-11-18",
        answer: "整体顺利，和导师配合很顺畅，节奏慢慢跟上了。",
        topic: "带教协同",
      },
    });
    for (const t of uniqueCampMembers) {
      if (t.isLin) continue;
      await prisma.adaptationResponse.create({
        data: {
          teacherId: t.id,
          triggerKey: `week2_${t.id}`,
          answeredOn: "2026-12-18",
          answer: "整体顺利，节奏慢慢跟上了。",
          topic: "首班适应",
        },
      });
    }

    // 13. 保密求助（含林晓晴实名 + 匿名，及离职案例郑雨桐已解决工单）
    await prisma.teacherSupportTicket.create({
      data: {
        teacherId: benchmarkIds.linxiaoqing,
        category: "首班紧张",
        content: "开始接 S1 正式班后，课后家长咨询时间略紧，希望获取更简明的话术模板。",
        hideFromMentor: true,
        isAnonymous: false,
        status: "待跟进",
      },
    });
    await prisma.teacherSupportTicket.create({
      data: {
        teacherId: benchmarkIds.linxiaoqing,
        category: "排课负荷",
        content: "【匿名反馈】本周有两天跨校区连续排课，希望适当错开晚间备课高峰。",
        hideFromMentor: true,
        isAnonymous: true,
        status: "待跟进",
      },
    });
    await prisma.teacherSupportTicket.create({
      data: {
        teacherId: benchmarkIds.zhengyutong,
        category: "排课负荷",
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

    await prisma.savedAnalyticsMetric.createMany({
      data: [
        { name: "抗压低且未毕业", dimension1: "gpi_stress_band", dimension2: "ungraduated", targetValue1: "低(<4分)", targetValue2: "在校未毕业", cohortScope: "all_onboarded", focusTarget: "churn", scope: "official", ownerId: userMap.peiweisen.id, note: "官方重点关注组合：低抗压且在校未毕业新师", createdBy: "裴维森" },
        { name: "教资持证且高抗压", dimension1: "cert_status", dimension2: "gpi_stress_band", targetValue1: "已持证", targetValue2: "高(≥7分)", cohortScope: "all_onboarded", focusTarget: "retention", scope: "official", ownerId: userMap.peiweisen.id, note: "官方高留存标杆画像", createdBy: "裴维森" },
        { name: "语言专业观察", dimension1: "major_category", dimension2: "", targetValue1: "语言专业", targetValue2: "", cohortScope: "all_onboarded", focusTarget: "churn", scope: "personal", ownerId: userMap.wangxue.id, note: "个人对比视角", createdBy: "王雪" },
      ],
    });

    await prisma.notification.createMany({
      data: [
        { eventType: "admission_pending", title: "待总监审批（4 人）", body: "各项目终试双评委通过候选人已就绪。", linkUrl: "/admissions?queue=director", severity: "urgent", targetRole: "director", targetProject: "" },
        { eventType: "admission_pending", title: "待人力核验（4 人）", body: "总监已审批通过，请人力团队核验提交校长。", linkUrl: "/admissions?queue=hr", severity: "warning", targetRole: "hr_lead", targetProject: "" },
        { eventType: "admission_pending", title: "待校长终审（4 人）", body: "人力已完成核验，请校长做最终录用确认。", linkUrl: "/admissions?queue=principal", severity: "urgent", targetRole: "principal", targetProject: "" },
        { eventType: "admission_retrain", title: "二培待分班：陈知微（科学素养）", body: "总监建议二培打磨后复考，请安排下期分班。", linkUrl: "/preservice", severity: "warning", targetRole: "training_lead", targetProject: "" },
        { eventType: "probation_pending", title: "转正复核待审批（8 人）", body: "各项目 2 位试用期新师已提交转正评估。", linkUrl: "/teachers?stage=项目试用期", severity: "info", targetRole: "project_supervisor", targetProject: "" },
        { eventType: "teaching_alert", title: "督课预警待跟进（4 条）", body: "部分新师课堂控场需要教研与导师主管协同支持。", linkUrl: "/mentors", severity: "urgent", targetRole: "mentor_supervisor", targetProject: "" },
        { eventType: "preservice_leave", title: "职前请假待审批（1 条）", body: "有 1 条在训请假申请等待审批。", linkUrl: "/preservice", severity: "info", targetRole: "training_lead", targetProject: "" },
      ],
    });

    console.log(
      `Showcase demo DB seeded: ${totalTeachers} teachers, ${staffUsers.length + newTeacherAccounts.length} users (7 new_teacher stages), 9 mentors, 6 cohorts, ${leaveRequestsCreated} leave requests.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Seed showcase failed:", err);
  process.exit(1);
});
