import { Prisma, PrismaClient } from "@prisma/client";
import { fixtureSeedUrl, requireEmptyFixture } from "../src/lib/fixture-seed";
import { hashPassword } from "../src/lib/security";
import { splitScoreIntoRubric } from "../src/lib/mentorship-rubric";
import { ensureDefaultRubricTemplates } from "../src/lib/rubric-bootstrap";
import {
  CAMPUSES,
  DEFAULT_LITE_TEMPLATE_ITEMS,
  DEFAULT_ONBOARDING_SCHEDULE,
  DEFAULT_REDEMPTION_WINDOWS,
  DEFAULT_STANDARD_TEMPLATE_ITEMS,
  DRAW_GROUPS,
  PROJECTS,
} from "../src/lib/domain";



function makeGpiJson(stress: number, willpower: number, empathy: number, learning: number, anxiety: number) {
  return {
    risk: JSON.stringify({
      "*抑郁": Number((anxiety * 0.6).toFixed(1)),
      "*焦虑": anxiety,
      "*反传统": 0.5,
      "*标新立异": 0.8,
      "*敏感多疑": Number((anxiety * 0.5).toFixed(1)),
      "*过度情绪化": Number((anxiety * 0.7).toFixed(1)),
      过度自信: 2.0,
      过度表现: 1.5,
      苛刻强迫: 1.0,
      孤僻冷漠: 0.5,
    }),
    competency: JSON.stringify({
      清晰化展示: Number(((empathy + 6.5) / 2).toFixed(1)),
      洞察的: 7.1,
      同理心: empathy,
      责任感: Number(((willpower + 5.8) / 2).toFixed(1)),
      结果驱动: Number(((stress + willpower) / 2).toFixed(1)),
      成功愿望: 5.8,
      抗压性: stress,
      意志力: willpower,
      积极期望: 7.5,
      乐观的: 8.2,
      支持性: 8.4,
      敏锐学习: learning,
    }),
    values: JSON.stringify({
      经济: 6.9,
      安全: 8.8,
      舒适生活: 7.4,
      同事关系: 7.2,
      传统: 4.5,
      利他: 6.8,
      认可: 5.5,
      成就: 6.1,
      权力: 4.0,
      自主: 3.8,
      专业: 5.2,
      挑战: Number((stress * 0.7).toFixed(1)),
    }),
  };
}

async function populate(prisma: Prisma.TransactionClient) {
  await requireEmptyFixture(prisma);

  await ensureDefaultRubricTemplates(prisma as unknown as Parameters<typeof ensureDefaultRubricTemplates>[0], "seed");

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
      summary: "初始化默认权重：导师 60% / 授课转化 20% / 项目日常 20%，标准积分门槛 50 分，默认二培上限 1 次",
    },
  });

  // 0.1 2026 年各项目年度目标（演练数据）
  const annualTargets = [
    {
      project: "双语故事",
      fiscalYear: 2026,
      hiringTargetCount: 42,
      currentStagePlanPct: 48,
      targetOnboardRate: 72,
      targetRetention90: 78,
      targetChurnRate: 18,
      yoyOnboardCount: 38,
      yoyRetention90: 74,
      yoyRenewalRate: 71,
      prevMonthRetention90: 76,
      prevPeriodLabel: "2026-11",
      updatedBy: "孙凤宇",
    },
    {
      project: "宝贝素养",
      fiscalYear: 2026,
      hiringTargetCount: 56,
      currentStagePlanPct: 52,
      targetOnboardRate: 75,
      targetRetention90: 80,
      targetChurnRate: 16,
      yoyOnboardCount: 50,
      yoyRetention90: 77,
      yoyRenewalRate: 73,
      prevMonthRetention90: 79,
      prevPeriodLabel: "2026-11",
      updatedBy: "王雪",
    },
    {
      project: "科学素养",
      fiscalYear: 2026,
      hiringTargetCount: 28,
      currentStagePlanPct: 45,
      targetOnboardRate: 70,
      targetRetention90: 76,
      targetChurnRate: 20,
      yoyOnboardCount: 24,
      yoyRetention90: 72,
      yoyRenewalRate: 68,
      prevMonthRetention90: 74,
      prevPeriodLabel: "2026-11",
      updatedBy: "杜伊婷",
    },
    {
      project: "人文素养",
      fiscalYear: 2026,
      hiringTargetCount: 24,
      currentStagePlanPct: 50,
      targetOnboardRate: 73,
      targetRetention90: 81,
      targetChurnRate: 15,
      yoyOnboardCount: 22,
      yoyRetention90: 79,
      yoyRenewalRate: 75,
      prevMonthRetention90: 80,
      prevPeriodLabel: "2026-11",
      updatedBy: "鲁艺",
    },
  ];
  for (const target of annualTargets) {
    await prisma.projectAnnualTarget.upsert({
      where: { project_fiscalYear: { project: target.project, fiscalYear: target.fiscalYear } },
      update: target,
      create: target,
    });
  }

  // 0. 职前培训方案模板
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
      description: "适用于单项目小批量补招：不开大营，直接随班跟课练课并参加终试抽签拍板",
      hasOpening: false,
      passMode: "none",
      pointsThreshold: 0,
      itemsJson: JSON.stringify(DEFAULT_LITE_TEMPLATE_ITEMS),
      isDefault: false,
      isActive: true,
      createdBy: "贠丹",
    },
  });

  // 1. 培训期次
  const cohort5 = await prisma.cohort.create({
    data: {
      name: "FY27Q1-五期",
      businessLine: "素养四项目",
      startDate: "2026-07-01",
      endDate: "2026-07-03",
      pointsThreshold: 50,
      status: "已结营",
      mode: "multi",
      projectsJson: JSON.stringify(PROJECTS),
      opsOwnerName: "付鑫",
      leadTrainersJson: JSON.stringify(["李壮", "高乐然", "祁琪", "宋晓滢"]),
      templateId: stdTemplate.id,
      drawLocked: true,
      drawLockedAt: "2026-07-02 13:05",
    },
  });

  const cohort6 = await prisma.cohort.create({
    data: {
      name: "FY27Q2-一期",
      businessLine: "双语故事+宝贝素养",
      startDate: "2026-08-19",
      endDate: "2026-08-21",
      pointsThreshold: 50,
      status: "进行中",
      mode: "multi",
      projectsJson: JSON.stringify(["双语故事", "宝贝素养"]),
      opsOwnerName: "付鑫",
      leadTrainersJson: JSON.stringify(["李壮", "高乐然"]),
      templateId: stdTemplate.id,
      drawLocked: false,
    },
  });

  const cohortLite = await prisma.cohort.create({
    data: {
      name: "FY27Q2-科学直通班",
      businessLine: "科学素养",
      startDate: "2026-09-02",
      endDate: "2026-09-04",
      pointsThreshold: 0,
      status: "进行中",
      mode: "single",
      projectsJson: JSON.stringify(["科学素养"]),
      opsOwnerName: "付鑫",
      leadTrainersJson: JSON.stringify(["祁琪"]),
      templateId: liteTemplate.id,
      drawLocked: false,
    },
  });

  // 2. 真实带教导师库 (9 位真实导师)
  const mentorList = [
    { name: "甘文慧", project: "宝贝素养", campus: "海淀中关村校区", level: "精英导师", specialty: "宝贝素养 / 低幼段磨课与课堂指令", maxCapacity: 3, status: "可带教" },
    { name: "陈美珊", project: "宝贝素养", campus: "朝阳望京校区", level: "精英导师", specialty: "宝贝素养 / 体验课转化与亲和力", maxCapacity: 3, status: "可带教" },
    { name: "王新宇", project: "宝贝素养", campus: "海淀五道口校区", level: "资深导师", specialty: "宝贝素养 / S1-S2 课堂互动", maxCapacity: 3, status: "可带教" },
    { name: "李佳颖", project: "宝贝素养", campus: "西城金融街校区", level: "资深导师", specialty: "宝贝素养 / 家校沟通与常规带班", maxCapacity: 3, status: "可带教" },
    { name: "王子一", project: "宝贝素养", campus: "朝阳大悦城校区", level: "认证导师", specialty: "宝贝素养 / 教学节奏打磨", maxCapacity: 2, status: "可带教" },
    { name: "石瑶", project: "宝贝素养", campus: "丰台科技园校区", level: "认证导师", specialty: "宝贝素养 / 配班到主班过渡", maxCapacity: 2, status: "可带教" },
    { name: "刘嘉翼", project: "双语故事", campus: "海淀中关村校区", level: "精英导师", specialty: "双语故事 / 英文绘本情景代入与 C 体系", maxCapacity: 4, status: "可带教" },
    { name: "祁琪", project: "科学素养", campus: "东城崇文门校区", level: "资深导师", specialty: "科学素养 / 科学实验启发引导", maxCapacity: 3, status: "可带教" },
    { name: "宋晓滢", project: "人文素养", campus: "西城金融街校区", level: "资深导师", specialty: "人文素养 / L1 大班文史深度拓展", maxCapacity: 3, status: "可带教" },
  ];
  const mentorMap: Record<string, string> = {};
  for (const m of mentorList) {
    const created = await prisma.mentorProfile.create({ data: m });
    mentorMap[m.name] = created.id;
  }

  // 3. 新教师全链路数据
  const teachersData = [
    {
      candidateCode: "C04523092",
      name: "林晓晴",
      gender: "女",
      age: 26,
      hometown: "北京",
      isLocal: true,
      university: "中国社会科学院大学",
      schoolTag: "双一流",
      education: "硕士",
      isHighQualityEdu: true,
      major: "英语笔译",
      majorCategory: "语言专业",
      graduationYear: 2026,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "BOSS直聘",
      expectedSalary: "12K-15K",
      hasCivilServicePlan: false,
      stage: "项目试用期",
      project: "双语故事",
      classRole: "主班",
      mentorName: "刘嘉翼",
      trainerName: "李壮",
      supervisorName: "李思齐",
      poolExitDate: "2026-07-03",
      onboardDate: "2026-07-08",
      onboardWeeks: 4,
      drawOrder: 4,
      finalDecisionStatus: "通过",
      finalDecisionBy: "李壮",
      cohortId: cohort5.id,
      priorBackground: "英语笔译硕士，曾有2年少儿绘本伴读与口语助教实践",
      commStyleSummary: "同理心与语言感染力强，初期控场易受低龄学员打断，建议先肯定优点再拆解指令口令",
      gpi: { rec: "比较推荐", risk: "低", base: 6.8, stress: 3.6, will: 4.1, emp: 9.0, learn: 6.6, anx: 2.0 },
      pre: { d1a: 5, d1t: 5, d1v: 9, d2a: 5, d2t: 5, d2p: 9, d2v: 9, d3a: 5, total: 52, test: 82, p1: 8, p2: 32, p3: 42, stage: "学习能力强，整体内容流畅；有第一视角模仿代入感强", att: "学习态度积极，抗压能力需实战观察", soc: "沟通顺畅，反馈及时", focus: "前4周重点：1.一对一互动意识与单独提问引导；2.接班初期做好突发课控情景模拟。" },
      exams: [
        { drawGroup: "双语故事", drawOrder: 4, judgeName: "李壮", examRole: "主班", c: "优秀", f: "合格", s: "合格", grade: "B+", result: "通过", str: "学习能力强，过渡流畅有情景设计；重点知识有单独提问", imp: "一对一互动意识较弱；重要知识点可以引导孩子回答" },
        { drawGroup: "双语故事", drawOrder: 4, judgeName: "李思齐", examRole: "主班", c: "合格", f: "合格", s: "合格", grade: "B+", result: "通过", str: "语音清晰自然，节奏把控较好", imp: "结尾复盘可以更紧凑" },
      ],
      logs: [
        { type: "磨课记录", level: "体验课", score: 86, str: "绘本情景导入自然，语音标准有感染力", imp: "课堂指令 check 需更明确，增加小组积分激励", sim: true, alert: false, author: "刘嘉翼", date: "2026-11-22" },
        { type: "线下督课", level: "S1", score: 78, str: "准备充分，板书清晰", imp: "班里2名低龄学员走神时控场略紧张，建议提前备好互动口令", sim: false, alert: true, assistType: "教研联合听课诊断", author: "刘嘉翼", date: "2026-11-25" },
        { type: "新师自打卡", level: "S1", score: null, str: "已完成今日出勤与磨课打卡", imp: "体验课末尾家长咨询时间不足，如何衔接比较好？", sim: false, alert: false, author: "林晓晴", date: "2026-11-26" },
      ],
      metrics: [
        { period: "2026-09", s1: 10, s2: 8, l1: 2, att: 94.0, conv: 35.0, ren: 70.0, ref: 4.0, tc: 1, sc: 0, cs: "9月首班节奏偏快引发1次家长教学反馈，已联合磨课调整", fb: "首月接班适应平稳" },
        { period: "2026-10", s1: 14, s2: 10, l1: 4, att: 95.5, conv: 39.0, ren: 75.0, ref: 3.0, tc: 0, sc: 0, cs: "", fb: "互动引导明显提升" },
        { period: "2026-11", s1: 18, s2: 12, l1: 6, att: 96.5, conv: 42.0, ren: 78.0, ref: 2.5, tc: 0, sc: 0, cs: "", fb: "家长普遍认可亲和力，个别反映互动提问不够均衡" },
      ],
      probation: { status: "待主管审批", mentorScore: 84, businessScore: 80, dailyScore: 90, rec: "建议转正", mComment: "教学基本功扎实，按前4周重点跟进后课控明显改善，建议如期转正。", supDec: "待审批", supComment: "", exc: false, submittedAt: "2026-11-25" },
    },
    {
      candidateCode: "C04523108",
      name: "周思瑶",
      gender: "女",
      age: 22,
      hometown: "北京密云",
      isLocal: true,
      university: "北京城市学院",
      schoolTag: "普通本科",
      education: "本科",
      isHighQualityEdu: false,
      major: "英语教育",
      majorCategory: "语言专业",
      graduationYear: 2027,
      isUngraduated: true,
      certStatus: "笔试已通过",
      channel: "BOSS直聘",
      expectedSalary: "6K-8K",
      hasCivilServicePlan: false,
      stage: "项目试用期",
      project: "宝贝素养",
      classRole: "配班",
      contractType: "劳务",
      mentorName: "陈美珊",
      trainerName: "高乐然",
      supervisorName: "王雪",
      poolExitDate: "2026-07-03",
      onboardDate: "2026-07-10",
      onboardWeeks: 3,
      drawOrder: 6,
      finalDecisionStatus: "通过",
      finalDecisionBy: "高乐然",
      cohortId: cohort5.id,
      priorBackground: "英语教育专业在校实习生，担任过校内儿童戏剧社团助教",
      commStyleSummary: "性格温和偏内向，需先建立安全感后再强化课堂音量与节奏控制",
      gpi: { rec: "比较推荐", risk: "中", base: 5.9, stress: 3.4, will: 3.8, emp: 7.8, learn: 6.2, anx: 4.8 },
      pre: { d1a: 5, d1t: 5, d1v: 8, d2a: 5, d2t: 5, d2p: 9, d2v: 9, d3a: 5, total: 51, test: 79, p1: 7, p2: 31, p3: 41, stage: "整体展课较熟练，沟通顺畅，课件操作偶发紧张", att: "态度认真，抗压偏弱", soc: "偏内向，需主动引导", focus: "前4周重点：1.教师语言流畅度与 class rules 课件衔接；2.排课节奏循序渐进。" },
      exams: [
        { drawGroup: "宝贝素养", drawOrder: 6, judgeName: "王雪", examRole: "配班", c: "合格", f: "合格", s: "合格", grade: "B", result: "通过", str: "整体展课较熟练，沟通较为顺畅", imp: "课堂节奏把控需进一步加强" },
        { drawGroup: "宝贝素养", drawOrder: 6, judgeName: "高乐然", examRole: "配班", c: "合格", f: "合格", s: "合格", grade: "B", result: "通过", str: "亲和力较好，配合度高", imp: "1.教师语言不够流畅；2.class rules 环节课件操作失误" },
      ],
      logs: [
        { type: "磨课记录", level: "体验课", score: 74, str: "教具准备充分，语气温柔", imp: "节奏偏慢，指令重复较多；已安排情景模拟演练", sim: true, alert: true, assistType: "主管协同排课/代课减负", autoReason: "督课/磨课评分低于75分", author: "陈美珊", date: "2026-11-12" },
      ],
      metrics: [
        { period: "2026-11", s1: 14, s2: 6, l1: 0, att: 93.0, conv: 28.5, ren: 65.0, ref: 5.0, tc: 1, sc: 1, cs: "家长反馈体验课衔接略生硬，课后家长群沟通延迟1天", fb: "配班协助认真，独立控场时声音偏小" },
      ],
      probation: null,
    },
    {
      candidateCode: "C04523115",
      name: "谢明轩",
      gender: "男",
      age: 25,
      hometown: "北京海淀",
      isLocal: true,
      university: "北京师范大学",
      schoolTag: "指定师范类",
      education: "本科",
      isHighQualityEdu: true,
      major: "小学教育",
      majorCategory: "教育师范",
      graduationYear: 2024,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "内推",
      expectedSalary: "10K-12K",
      hasCivilServicePlan: false,
      stage: "独立阶段",
      project: "宝贝素养",
      classRole: "主班",
      mentorName: "甘文慧",
      trainerName: "高乐然",
      supervisorName: "王雪",
      poolExitDate: "2026-07-03",
      onboardDate: "2026-07-06",
      onboardWeeks: 14,
      isExcellent: true,
      drawOrder: 2,
      finalDecisionStatus: "通过",
      finalDecisionBy: "高乐然",
      cohortId: cohort5.id,
      gpi: { rec: "强烈推荐", risk: "低", base: 8.2, stress: 7.8, will: 8.1, emp: 8.8, learn: 8.5, anx: 1.2 },
      pre: { d1a: 5, d1t: 5, d1v: 10, d2a: 5, d2t: 5, d2p: 10, d2v: 9, d3a: 5, total: 54, test: 90, p1: 9, p2: 36, p3: 45, stage: "说课环节熟练，亲和力极强，能及时进行小组加分", att: "学习能力强，抗压能力强", soc: "性格外向，快速融入团队", focus: "前4周重点：注意个别英文单词发音细节与加星奖励前的指令 check。" },
      exams: [
        { drawGroup: "宝贝素养", drawOrder: 2, judgeName: "王雪", examRole: "主班", c: "优秀", f: "优秀", s: "合格", grade: "A", result: "通过", str: "说课环节熟练，亲和力极强，互动自然", imp: "课堂指令部分的 check 需要再清晰一下" },
      ],
      logs: [
        { type: "磨课记录", level: "S2", score: 92, str: "课堂节奏明快，能熟练运用 ICQ 和 CCQ 辅助教学", imp: "可尝试增加拓展环节分层提问", sim: true, alert: false, author: "甘文慧", date: "2026-07-20" },
        { type: "线下督课", level: "S2", score: 94, str: "全班专注度高，家长满意度极高", imp: "已完全具备独立授课与带班续费能力", sim: true, alert: false, author: "甘文慧", date: "2026-08-25" },
      ],
      metrics: [
        { period: "2026-11", s1: 22, s2: 24, l1: 10, att: 98.5, conv: 62.0, ren: 91.5, ref: 0.0, fb: "家长群口碑极佳，多位老生推荐新生试听" },
      ],
      probation: { status: "已锁定", mentorScore: 95, businessScore: 92, dailyScore: 94, rec: "强烈推荐转正", mComment: "综合能力突出，教学控场与续班转化双优，推荐评为本期优秀新师。", supDec: "同意转正", supComment: "同意转正。", exc: true, submittedAt: "2026-09-25", approvedBy: "王雪", approvedAt: "2026-09-28" },
    },
    {
      candidateCode: "C04523129",
      name: "郭嘉宁",
      gender: "女",
      age: 24,
      hometown: "河北石家庄",
      isLocal: false,
      university: "北京第二外国语学院",
      schoolTag: "指定语言类",
      education: "本科",
      isHighQualityEdu: true,
      major: "翻译",
      majorCategory: "语言专业",
      graduationYear: 2026,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "BOSS直聘",
      expectedSalary: "10K",
      hasCivilServicePlan: false,
      stage: "待入职",
      project: "宝贝素养",
      classRole: "主班",
      mentorName: "",
      trainerName: "李壮",
      supervisorName: "王雪",
      poolExitDate: "2026-07-03",
      onboardDate: null,
      onboardWeeks: 0,
      drawOrder: 7,
      finalDecisionStatus: "跨项目转岗",
      finalDecisionBy: "李壮",
      finalDecisionNote: "原报双语故事，终试综合评定转入宝贝素养主班，待导师主管分配导师",
      cohortId: cohort5.id,
      gpi: { rec: "比较推荐", risk: "低", base: 7.1, stress: 6.4, will: 6.8, emp: 8.3, learn: 7.4, anx: 2.2 },
      pre: { d1a: 5, d1t: 5, d1v: 9, d2a: 5, d2t: 5, d2p: 9, d2v: 8, d3a: 5, total: 51, test: 87, p1: 9, p2: 34, p3: 44, stage: "低龄段表现力优于高段，亲和力强", att: "态度认真，接受转岗意愿高", soc: "沟通顺畅", focus: "由双语故事转岗至宝贝素养，前4周重点熟悉宝贝素养课件体系与低幼课控。" },
      exams: [
        { drawGroup: "双语故事", drawOrder: 7, judgeName: "李壮", examRole: "转岗评估", c: "合格", f: "优秀", s: "合格", grade: "B+", result: "跨项目转岗推荐", transferProject: "宝贝素养", str: "低龄亲和力突出，肢体动作丰富", imp: "高段逻辑展开偏弱，建议从双语故事转岗至宝贝素养" },
      ],
      logs: [],
      metrics: [],
      probation: null,
    },
    {
      candidateCode: "C04523142",
      name: "田雨菲",
      gender: "女",
      age: 21,
      hometown: "山东济南",
      isLocal: false,
      university: "河北外国语学院",
      schoolTag: "指定语言类",
      education: "本科",
      isHighQualityEdu: false,
      major: "商务英语",
      majorCategory: "语言专业",
      graduationYear: 2027,
      isUngraduated: true,
      certStatus: "无教资",
      channel: "校招",
      expectedSalary: "7K",
      hasCivilServicePlan: true,
      stage: "职前淘汰",
      project: "双语故事",
      classRole: "配班",
      mentorName: "",
      trainerName: "李壮",
      supervisorName: "李思齐",
      finalDecisionStatus: "不通过",
      cohortId: cohort5.id,
      gpi: { rec: "谨慎推荐", risk: "中", base: 4.8, stress: 3.1, will: 2.9, emp: 6.0, learn: 5.1, anx: 5.6 },
      pre: { d1a: 3, d1t: 5, d1v: 7, d2a: 3, d2t: 5, d2p: 8, d2v: 7, d3a: 5, total: 43, test: 66, p1: 6, p2: 26, p3: 34, stage: "讲解不熟练，略紧张", att: "Day1/Day2 上午请假，任务完成度一般", soc: "主动沟通较少", focus: "积分 43 分未达 50 分准入线，自动淘汰。" },
      exams: [],
      logs: [],
      metrics: [],
      probation: null,
    },
    {
      candidateCode: "C04523166",
      name: "国心语",
      gender: "女",
      age: 26,
      hometown: "北京朝阳",
      isLocal: true,
      university: "首都师范大学",
      schoolTag: "双一流",
      education: "硕士",
      isHighQualityEdu: true,
      major: "汉语言文学",
      majorCategory: "人文社科",
      graduationYear: 2025,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "智联",
      expectedSalary: "11K",
      hasCivilServicePlan: false,
      stage: "独立阶段",
      project: "人文素养",
      classRole: "主班",
      mentorName: "宋晓滢",
      trainerName: "宋晓滢",
      supervisorName: "鲁艺",
      poolExitDate: "2026-07-03",
      onboardDate: "2026-07-07",
      onboardWeeks: 13,
      isExcellent: true,
      drawOrder: 1,
      finalDecisionStatus: "通过",
      finalDecisionBy: "宋晓滢",
      cohortId: cohort5.id,
      gpi: { rec: "强烈推荐", risk: "低", base: 7.9, stress: 7.2, will: 7.6, emp: 8.5, learn: 8.1, anx: 1.5 },
      pre: { d1a: 5, d1t: 5, d1v: 9, d2a: 5, d2t: 5, d2p: 10, d2v: 9, d3a: 5, total: 53, test: 88, p1: 9, p2: 35, p3: 44, stage: "表现力强，流畅有感染力，结尾知识总结到位", att: "学习能力强，问题点及时调整", soc: "沟通顺畅，融入快", focus: "前4周重点：增加重点知识重复练习与特殊情况处理。" },
      exams: [
        { drawGroup: "人文素养", drawOrder: 1, judgeName: "宋晓滢", examRole: "主班", c: "优秀", f: "优秀", s: "合格", grade: "A", result: "通过", str: "表现力强，流畅有感染力；镜像问题关注度高；安全意识强", imp: "重点知识增加重复练习环节；增加单独提问" },
      ],
      logs: [
        { type: "线下督课", level: "L1", score: 91, str: "课堂节奏沉稳，人文拓展深度好", imp: "保持当前带班状态", sim: true, alert: false, author: "宋晓滢", date: "2026-08-18" },
      ],
      metrics: [
        { period: "2026-11", s1: 10, s2: 18, l1: 20, att: 97.5, conv: 58.0, ren: 89.0, ref: 1.0, fb: "学生反馈故事生动，家长续费意愿高" },
      ],
      probation: { status: "已锁定", mentorScore: 92, businessScore: 90, dailyScore: 93, rec: "强烈推荐转正", mComment: "人文素养功底深厚，带班稳定，推荐评优。", supDec: "同意转正", supComment: "批准转正。", exc: true, submittedAt: "2026-09-20", approvedBy: "鲁艺", approvedAt: "2026-09-22" },
    },
    {
      candidateCode: "C04523180",
      name: "伊若尘",
      gender: "女",
      age: 24,
      hometown: "北京丰台",
      isLocal: true,
      university: "北京工业大学",
      schoolTag: "211",
      education: "本科",
      isHighQualityEdu: true,
      major: "应用化学",
      majorCategory: "理工科",
      graduationYear: 2025,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "BOSS直聘",
      expectedSalary: "10K",
      hasCivilServicePlan: false,
      stage: "项目试用期",
      project: "科学素养",
      classRole: "主班",
      mentorName: "祁琪",
      trainerName: "祁琪",
      supervisorName: "杜伊婷",
      poolExitDate: "2026-07-03",
      onboardDate: "2026-07-12",
      onboardWeeks: 2,
      drawOrder: 3,
      finalDecisionStatus: "通过",
      finalDecisionBy: "祁琪",
      cohortId: cohort5.id,
      gpi: { rec: "比较推荐", risk: "低", base: 6.9, stress: 6.5, will: 6.7, emp: 7.4, learn: 7.9, anx: 1.8 },
      pre: { d1a: 5, d1t: 5, d1v: 8, d2a: 5, d2t: 5, d2p: 9, d2v: 9, d3a: 5, total: 51, test: 85, p1: 8, p2: 34, p3: 43, stage: "代入感强，肢体动作丰富，奖励机制明确", att: "学习态度认真，抗压较强", soc: "沟通顺畅", focus: "前4周重点：实验环节课程内容熟练度提升，加强启发式引导意识。" },
      exams: [
        { drawGroup: "科学素养", drawOrder: 3, judgeName: "杜伊婷", examRole: "主班", c: "合格", f: "合格", s: "合格", grade: "B", result: "通过", str: "代入感较强，肢体动作丰富；奖励机制明确及时", imp: "课程内容不够熟练，引导意识不强" },
      ],
      logs: [
        { type: "磨课记录", level: "体验课", score: 81, str: "实验演示安全规范，互动积极", imp: "实验原理用儿童语言转译还需打磨", sim: true, alert: false, author: "祁琪", date: "2026-11-10" },
      ],
      metrics: [
        { period: "2026-11", s1: 12, s2: 10, l1: 8, att: 95.5, conv: 45.0, ren: 76.0, ref: 2.0, fb: "孩子喜欢动手实验环节" },
      ],
      probation: null,
    },
    {
      candidateCode: "C04523201",
      name: "刘文静",
      gender: "女",
      age: 23,
      hometown: "北京通州",
      isLocal: true,
      university: "北京联合大学",
      schoolTag: "普通本科",
      education: "本科",
      isHighQualityEdu: false,
      major: "学前教育",
      majorCategory: "教育师范",
      graduationYear: 2026,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "BOSS直聘",
      expectedSalary: "8K",
      hasCivilServicePlan: false,
      stage: "职前培训中",
      project: "宝贝素养",
      classRole: "主班",
      mentorName: "",
      trainerName: "高乐然",
      supervisorName: "王雪",
      cohortId: cohort6.id,
      gpi: { rec: "比较推荐", risk: "低", base: 6.5, stress: 6.0, will: 6.2, emp: 8.1, learn: 6.8, anx: 2.1 },
      pre: { d1a: 5, d1t: 5, d1v: 8, d2a: 5, d2t: 5, d2p: 9, d2v: 9, d3a: 5, total: 51, test: 81, p1: 8, p2: 33, p3: 40, stage: "表现大方得体，具备一定幼教经验", att: "学习能力较强，抗压能力强", soc: "沟通顺畅", focus: "待终试考核，建议重点关注学员管理及授课流程规范。" },
      exams: [],
      logs: [],
      metrics: [],
      probation: null,
    },
    {
      candidateCode: "C04523209",
      name: "高景坤",
      gender: "男",
      age: 22,
      hometown: "河北保定",
      isLocal: false,
      university: "北京语言大学",
      schoolTag: "指定语言类",
      education: "本科",
      isHighQualityEdu: true,
      major: "英语",
      majorCategory: "语言专业",
      graduationYear: 2027,
      isUngraduated: true,
      certStatus: "无教资",
      channel: "校招",
      expectedSalary: "8K",
      hasCivilServicePlan: false,
      stage: "职前培训中",
      project: "双语故事",
      classRole: "配班",
      mentorName: "",
      trainerName: "李壮",
      supervisorName: "李思齐",
      cohortId: cohort6.id,
      gpi: { rec: "比较推荐", risk: "低", base: 6.1, stress: 4.2, will: 4.6, emp: 7.2, learn: 7.0, anx: 3.5 },
      pre: { d1a: 5, d1t: 5, d1v: 9, d2a: 5, d2t: 5, d2p: 9, d2v: 9, d3a: 5, total: 52, test: 84, p1: 8, p2: 35, p3: 41, stage: "英文发音标准，台风较稳", att: "态度积极，细节确认勤快", soc: "沟通顺畅", focus: "若终试通过，建议重点关注入职通勤与接班节奏。" },
      exams: [],
      logs: [],
      metrics: [],
      probation: null,
    },
    {
      candidateCode: "C04523215",
      name: "唐清欢",
      gender: "女",
      age: 22,
      hometown: "辽宁沈阳",
      isLocal: false,
      university: "北京语言大学",
      schoolTag: "指定语言类",
      education: "本科",
      isHighQualityEdu: true,
      major: "日语/英语双学位",
      majorCategory: "语言专业",
      graduationYear: 2027,
      isUngraduated: true,
      certStatus: "无教资",
      channel: "BOSS直聘",
      expectedSalary: "9K",
      hasCivilServicePlan: false,
      stage: "短期离职",
      project: "双语故事",
      classRole: "主班",
      mentorName: "刘嘉翼",
      trainerName: "李壮",
      supervisorName: "李思齐",
      poolExitDate: "2026-07-03",
      onboardDate: "2026-07-08",
      onboardWeeks: 3,
      drawOrder: 8,
      finalDecisionStatus: "通过",
      finalDecisionBy: "李壮",
      cohortId: cohort5.id,
      gpi: { rec: "比较推荐", risk: "中", base: 5.6, stress: 2.9, will: 3.1, emp: 7.0, learn: 6.5, anx: 5.2 },
      pre: { d1a: 5, d1t: 5, d1v: 8, d2a: 5, d2t: 5, d2p: 9, d2v: 8, d3a: 5, total: 50, test: 83, p1: 8, p2: 34, p3: 41, stage: "语音好，控场较弱", att: "学习能力尚可，抗压较弱", soc: "偏内向，遇到困难不主动沟通", focus: "压线50分通过，接替班初期需密切跟盯。" },
      exams: [
        { drawGroup: "双语故事", drawOrder: 8, judgeName: "李思齐", examRole: "主班", c: "合格", f: "合格", s: "合格", grade: "B", result: "通过", str: "发音准确，备课认真", imp: "控场偏弱，面对突发提问容易紧张" },
      ],
      logs: [
        { type: "线下督课", level: "体验课", score: 70, str: "英文表达流畅", imp: "首次带班遇到家长追问课程体系，课后情绪波动较大", sim: false, alert: true, author: "刘嘉翼", date: "2026-07-22" },
      ],
      metrics: [
        { period: "2026-07", s1: 8, s2: 0, l1: 0, att: 90.0, conv: 20.0, ren: 0, ref: 10.0, fb: "首次代课后因通勤与抗压问题提出离职" },
      ],
      probation: null,
      churn: {
        leaveDate: "2026-07-29",
        tenureDays: 21,
        window: "接替班窗口(15-60天)",
        rawReason: "通勤距离远+首次接班压力大",
        category: "主动离职",
        notes: "在校未毕业语言专业，刚进入接替班窗口期，家长反馈与通勤双重压力触发短离。",
      },
    },
  ];

  let linId = "";
  let liuWjId = "";
  let zhouSyId = "";
  for (const t of teachersData) {
    const gpiJson = makeGpiJson(t.gpi.stress, t.gpi.will, t.gpi.emp, t.gpi.learn, t.gpi.anx);
    const mentorId = t.mentorName ? mentorMap[t.mentorName] ?? null : null;
    const preScoresMap = {
      day1Attendance: t.pre.d1a,
      day1Task: t.pre.d1t,
      day1Video: t.pre.d1v,
      day2Attendance: t.pre.d2a,
      day2Task: t.pre.d2t,
      day2Practice: t.pre.d2p,
      day2Video: t.pre.d2v,
      day3Attendance: t.pre.d3a,
    };
    const admissionGate =
      ["独立阶段", "项目试用期", "待入职", "短期离职"].includes(t.stage)
        ? "approved"
        : t.stage === "职前淘汰"
          ? "rejected"
          : "trainer";
    const created = await prisma.teacherProfile.create({
      data: {
        candidateCode: t.candidateCode,
        name: t.name,
        gender: t.gender,
        age: t.age,
        hometown: t.hometown,
        isLocal: t.isLocal,
        university: t.university,
        schoolTag: t.schoolTag,
        education: t.education,
        isHighQualityEdu: t.isHighQualityEdu,
        major: t.major,
        majorCategory: t.majorCategory,
        graduationYear: t.graduationYear,
        isUngraduated: t.isUngraduated,
        certStatus: t.certStatus,
        channel: t.channel,
        expectedSalary: t.expectedSalary,
        hasCivilServicePlan: t.hasCivilServicePlan,
        stage: t.stage,
        campStatus: t.stage === "职前培训中" ? "已报到" : "已确认",
        trainingRound: 1,
        admissionGate,
        residenceArea: t.isLocal ? "海淀五道口" : "朝阳望京",
        targetCampus: t.project === "宝贝素养" ? "朝阳望京校区" : "海淀中关村校区",
        drawGroup: t.exams[0]?.drawGroup ?? t.project,
        project: t.project,
        classRole: t.classRole,
        contractType: (t as { contractType?: string }).contractType ?? "正式",
        mentorId,
        mentorName: t.mentorName,
        trainerName: t.trainerName,
        supervisorName: t.supervisorName,
        poolExitDate: t.poolExitDate ?? null,
        onboardDate: t.onboardDate ?? null,
        onboardWeeks: t.onboardWeeks ?? 0,
        isExcellent: t.isExcellent ?? false,
        drawOrder: (t as { drawOrder?: number }).drawOrder ?? null,
        finalDecisionStatus: (t as { finalDecisionStatus?: string }).finalDecisionStatus ?? "待定",
        finalDecisionBy: (t as { finalDecisionBy?: string }).finalDecisionBy ?? "",
        finalDecisionNote: (t as { finalDecisionNote?: string }).finalDecisionNote ?? "",
        priorBackground:
          (t as { priorBackground?: string }).priorBackground ??
          `${t.major}背景，具备 ${t.project} 教研基础培训记录`,
        commStyleSummary:
          (t as { commStyleSummary?: string }).commStyleSummary ??
          (t.gpi.stress >= 6
            ? "抗压适应较快，适合给明确挑战目标"
            : "细腻敏感型，前4周建议先鼓励建立信心再拆解课堂动作"),
        cohortId: t.cohortId,
        assessment: {
          create: {
            firstInterviewer: "王欣蕊",
            firstInterviewDate: "2026-06-18",
            firstInterviewNotes: `${t.project} | ${t.certStatus} | 家在${t.hometown} | 期望${t.expectedSalary}`,
            interviewPdfName: `${t.name}-初复试评价.pdf`,
            secondInterviewer: "马钰薇",
            secondInterviewDate: "2026-06-22",
            secondContent: "合格",
            secondForm: "合格",
            secondState: "合格",
            gpiPdfName: `${t.name}-GPI综合简版报告.pdf`,
            gpiRecommendation: t.gpi.rec,
            gpiRiskLevel: t.gpi.risk,
            gpiBaseScore: t.gpi.base,
            gpiStressScore: t.gpi.stress,
            gpiWillpowerScore: t.gpi.will,
            gpiEmpathyScore: t.gpi.emp,
            gpiLearningScore: t.gpi.learn,
            gpiRiskDetailsJson: gpiJson.risk,
            gpiCompetencyJson: gpiJson.competency,
            gpiValuesJson: gpiJson.values,
          },
        },
        preService: {
          create: {
            day1Attendance: t.pre.d1a,
            day1Task: t.pre.d1t,
            day1Video: t.pre.d1v,
            day2Attendance: t.pre.d2a,
            day2Task: t.pre.d2t,
            day2Practice: t.pre.d2p,
            day2Video: t.pre.d2v,
            day3Attendance: t.pre.d3a,
            totalPoints: t.pre.total,
            subjectTestName: `${t.project}功底测`,
            subjectTestScore: t.pre.test,
            focusTagsJson: JSON.stringify(
              t.pre.focus
                ? ["一对一互动与提问", "低龄学员控场节奏"]
                : ["课堂指令/CCQ清晰度"]
            ),
            subjectPart1: t.pre.p1,
            subjectPart2: t.pre.p2,
            subjectPart3: t.pre.p3,
            trainerStageEval: t.pre.stage,
            trainerAttitudeEval: t.pre.att,
            trainerSocialEval: t.pre.soc,
            first4WeeksFocus: t.pre.focus,
          },
        },
        finalExams: {
          create: t.exams.map((ex) => ({
            round: 1,
            drawGroup: ex.drawGroup,
            drawOrder: ex.drawOrder,
            judgeName: ex.judgeName,
            examRole: ex.examRole,
            teachingContent: ex.c,
            teachingForm: ex.f,
            teachingState: ex.s,
            rulePassed: ex.result !== "不通过",
            grade: ex.grade,
            result: ex.result,
            transferProject: (ex as { transferProject?: string }).transferProject ?? null,
            strengths: ex.str,
            improvements: ex.imp,
          })),
        },
        mentorshipLogs: {
          create: t.logs.map((l, idx) => {
            const extra = l as { assistType?: string; autoReason?: string };
            const scored = l.type !== "新师自打卡" && typeof l.score === "number";
            const unitTheme: Record<string, string> = {
              双语故事: "故事课",
              宝贝素养: "素养课",
              科学素养: "科学实验课",
              人文素养: "人文阅读课",
            };
            return {
              logType: l.type,
              courseLevel: l.level,
              unitTopic: scored ? `Unit ${idx + 1} ${unitTheme[t.project] ?? "课堂"}` : "",
              rubricScoresJson: scored ? JSON.stringify(splitScoreIntoRubric(l.score as number)) : "",
              studyReflection: scored
                ? "课后复盘：把今天的课堂节奏与提问停顿记下来，下次重点练习更清晰的课堂指令。"
                : "",
              score: l.score,
              strengths: l.str,
              improvements: l.imp,
              scenarioSimulated: l.sim,
              assistType: extra.assistType ?? "",
              autoAlertReason: extra.autoReason ?? "",
              isAlert: l.alert,
              alertStatus: l.alert ? "待处理" : "",
              authorName: l.author,
              authorRole: l.type === "新师自打卡" ? "新教师" : "导师",
              logDate: l.date,
            };
          }),
        },
        ...(t.probation
          ? {
              probationReview: {
                create: {
                  status: t.probation.status,
                  mentorScore: t.probation.mentorScore,
                  businessScore: t.probation.businessScore,
                  dailyScore: t.probation.dailyScore,
                  weightedTotal: Number(
                    (
                      t.probation.mentorScore * 0.6 +
                      t.probation.businessScore * 0.2 +
                      t.probation.dailyScore * 0.2
                    ).toFixed(1)
                  ),
                  mentorRecommend: t.probation.rec,
                  mentorComment: t.probation.mComment,
                  mentorSubmittedAt: t.probation.submittedAt ?? null,
                  supervisorDecision: t.probation.supDec,
                  supervisorComment: t.probation.supComment,
                  approvedBy: (t.probation as { approvedBy?: string }).approvedBy ?? "",
                  approvedAt: (t.probation as { approvedAt?: string }).approvedAt ?? null,
                  isExcellent: t.probation.exc,
                },
              },
            }
          : {}),
      },
    });

    await prisma.preServiceEnrollment.create({
      data: {
        uniqueKey: `${created.id}_${t.cohortId}_1`,
        teacherId: created.id,
        cohortId: t.cohortId,
        round: 1,
        status: t.stage === "职前培训中" ? "已入营" : "完成",
        scoresJson: JSON.stringify(preScoresMap),
        totalPoints: t.pre.total,
        subjectTestScore: t.pre.test,
        focusTagsJson: JSON.stringify(
          t.pre.focus ? ["一对一互动与提问", "低龄学员控场节奏"] : ["课堂指令/CCQ清晰度"]
        ),
        first4WeeksFocus: t.pre.focus,
        trainerStageEval: t.pre.stage,
        trainerAttitudeEval: t.pre.att,
        trainerSocialEval: t.pre.soc,
      },
    });

    if (t.name === "林晓晴") linId = created.id;
    if (t.name === "刘文静") liuWjId = created.id;
    if (t.name === "周思瑶") zhouSyId = created.id;

    for (const [metricIndex, m] of t.metrics.entries()) {
      const mExtra = m as { tc?: number; sc?: number; cs?: string };
      const classCount = 2 + ((metricIndex + t.name.length) % 4);
      const campusCount = (metricIndex + t.name.length) % 3 === 0 ? 2 : 1;
      await prisma.teachingMetrics.create({
        data: {
          uniqueKey: `${created.id}_${m.period}`,
          teacherId: created.id,
          period: m.period,
          s1Students: m.s1,
          s2Students: m.s2,
          l1Students: m.l1,
          classCount,
          campusCount,
          commuteCampuses: campusCount >= 2 ? "中关村 / 望京" : "",
          attendanceRate: m.att,
          longRenewalRate: Number((m.ren * 0.86).toFixed(1)),
          shortToLongRate: Number(Math.min(100, m.conv * 0.72 + 8).toFixed(1)),
          trialConversionRate: m.conv,
          renewalRate: m.ren,
          refundRate: m.ref,
          teachingComplaints: mExtra.tc ?? 0,
          serviceComplaints: mExtra.sc ?? 0,
          complaintSummary: mExtra.cs ?? "",
          parentFeedback: m.fb,
        },
      });
    }

    if (mentorId) {
      await prisma.mentorAssignmentLog.create({
        data: {
          teacherId: created.id,
          toMentorId: mentorId,
          toMentorName: t.mentorName,
          assignedBy: "马钰薇",
          reason: "终试通过后初始分配",
        },
      });
    }

    if (t.churn) {
      await prisma.churnRecord.create({
        data: {
          uniqueKey: `${t.name}_${t.onboardDate}_${t.churn.leaveDate}`,
          teacherId: created.id,
          project: t.project,
          name: t.name,
          gender: t.gender,
          university: t.university,
          schoolTag: t.schoolTag,
          education: t.education,
          isHighQualityEdu: t.isHighQualityEdu,
          graduationYear: t.graduationYear,
          isUngraduated: t.isUngraduated,
          certStatus: t.certStatus,
          fiscalQuarter: "FY27Q1",
          onboardDate: t.onboardDate ?? "2026-07-08",
          leaveDate: t.churn.leaveDate,
          tenureDays: t.churn.tenureDays,
          churnWindow: t.churn.window,
          rawReason: t.churn.rawReason,
          leaveCategory: t.churn.category,
          notes: t.churn.notes,
        },
      });
    }
  }

  // 4. 真实组织架构 24 员工账号（支持多角色、多项目、兼任映射）
  const users = [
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
    { username: "linxiaoqing", name: "林晓晴", role: "new_teacher", roles: ["new_teacher"], project: "双语故事", projects: ["双语故事"], employeeCode: "T0001", email: "linxiaoqing@company.local", department: "双语故事 · 试用期", teacherProfileId: linId },
    { username: "liuwenjing", name: "刘文静", role: "new_teacher", roles: ["new_teacher"], project: "宝贝素养", projects: ["宝贝素养"], employeeCode: "T0002", email: "liuwenjing@company.local", department: "宝贝素养 · 职前培训中", teacherProfileId: liuWjId },
  ];

  const defaultPasswordHash = hashPassword("123456");
  const userMap: Record<string, string> = {};

  for (const u of users) {
    const createdUser = await prisma.user.create({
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
        teacherProfileId: (u as { teacherProfileId?: string }).teacherProfileId ?? null,
        mentorProfileId: (u as { mentorProfileId?: string }).mentorProfileId ?? null,
      },
    });
    userMap[u.username] = createdUser.id;
  }

  // 4.1 职前直通班与四级审批链路演示候选人
  const liteJson = makeGpiJson(6.9, 7.1, 7.8, 8.0, 1.8);
  const wuXm = await prisma.teacherProfile.create({
    data: {
      candidateCode: "C04523801",
      name: "吴学萌",
      gender: "女",
      age: 24,
      hometown: "北京海淀",
      isLocal: true,
      university: "北京化工大学",
      schoolTag: "211",
      education: "本科",
      isHighQualityEdu: true,
      major: "材料科学与工程",
      majorCategory: "理工科",
      graduationYear: 2025,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "BOSS直聘",
      expectedSalary: "10K",
      stage: "职前培训中",
      campStatus: "已报到",
      trainingRound: 1,
      admissionGate: "trainer",
      cohortId: cohortLite.id,
      project: "科学素养",
      classRole: "主班",
      drawGroup: "科学素养",
      trainerName: "祁琪",
      supervisorName: "杜伊婷",
      targetCampus: "海淀中关村校区",
      priorBackground: "理工科实验背景，曾担任青少年科学营助教",
      commStyleSummary: "条理清晰，表达克制，建议在导入环节多放开肢体调动",
      assessment: {
        create: {
          firstInterviewer: "王欣蕊",
          firstInterviewDate: "2026-08-25",
          secondInterviewer: "马钰薇",
          secondInterviewDate: "2026-08-27",
          secondContent: "合格",
          secondForm: "合格",
          secondState: "合格",
          gpiRecommendation: "比较推荐",
          gpiRiskLevel: "低",
          gpiBaseScore: 7.4,
          gpiStressScore: 6.9,
          gpiWillpowerScore: 7.1,
          gpiEmpathyScore: 7.8,
          gpiLearningScore: 8.0,
          gpiRiskDetailsJson: liteJson.risk,
          gpiCompetencyJson: liteJson.competency,
          gpiValuesJson: liteJson.values,
        },
      },
    },
  });
  await prisma.preServiceEnrollment.create({
    data: {
      uniqueKey: `${wuXm.id}_${cohortLite.id}_1`,
      teacherId: wuXm.id,
      cohortId: cohortLite.id,
      round: 1,
      status: "已入营",
      scoresJson: JSON.stringify({ trial_prep: 10, mock_teach: 14 }),
      totalPoints: 24,
      subjectTestScore: 89,
      trainerStageEval: "实验演示规范，儿童语言转译流畅",
      first4WeeksFocus: "直通班随班练课重点关注 6-8 岁提问引导",
    },
  });

  // Gate 2 待总监审批样例：苏言（宝贝素养）
  const suYan = await prisma.teacherProfile.create({
    data: {
      candidateCode: "C04523802",
      name: "苏言",
      gender: "女",
      age: 24,
      hometown: "河北廊坊",
      isLocal: false,
      university: "天津师范大学",
      schoolTag: "指定师范类",
      education: "本科",
      isHighQualityEdu: true,
      major: "学前教育",
      majorCategory: "教育师范",
      graduationYear: 2026,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "BOSS直聘",
      expectedSalary: "9K",
      stage: "待总监审批",
      campStatus: "已确认",
      trainingRound: 1,
      admissionGate: "director",
      cohortId: cohort6.id,
      project: "宝贝素养",
      classRole: "主班",
      drawGroup: "宝贝素养",
      drawOrder: 1,
      trainerName: "高乐然",
      supervisorName: "王雪",
      targetCampus: "朝阳望京校区",
      finalDecisionStatus: "通过",
      finalDecisionBy: "高乐然",
      finalDecisionNote: "课堂亲和力突出，指令与节奏把控达标，建议进入总监复核",
      finalDecisionAt: "2026-08-21",
      assessment: {
        create: {
          firstInterviewer: "韩芷晴",
          firstInterviewDate: "2026-08-10",
          secondInterviewer: "马钰薇",
          secondInterviewDate: "2026-08-12",
          gpiRecommendation: "强烈推荐",
          gpiRiskLevel: "低",
          gpiBaseScore: 7.6,
          gpiStressScore: 6.4,
          gpiWillpowerScore: 6.7,
          gpiEmpathyScore: 8.6,
          gpiLearningScore: 7.5,
          gpiRiskDetailsJson: liteJson.risk,
          gpiCompetencyJson: liteJson.competency,
          gpiValuesJson: liteJson.values,
        },
      },
      preService: {
        create: {
          day1Attendance: 5,
          day1Task: 5,
          day1Video: 9,
          day2Attendance: 5,
          day2Task: 5,
          day2Practice: 9,
          day2Video: 9,
          day3Attendance: 5,
          totalPoints: 52,
          subjectTestScore: 88,
          trainerStageEval: "低幼控场和表情夸张度好，互动充分",
          first4WeeksFocus: "入职后巩固体验课结尾家长话术",
        },
      },
      finalExams: {
        create: [
          {
            round: 1,
            drawGroup: "宝贝素养",
            drawOrder: 1,
            judgeName: "高乐然",
            examRole: "主班",
            teachingContent: "优秀",
            teachingForm: "优秀",
            teachingState: "合格",
            rulePassed: true,
            grade: "A",
            result: "通过",
            strengths: "低幼课堂氛围带动强",
            improvements: "重点词汇板书再规范些",
          },
        ],
      },
    },
  });
  const suYanEnr = await prisma.preServiceEnrollment.create({
    data: {
      uniqueKey: `${suYan.id}_${cohort6.id}_1`,
      teacherId: suYan.id,
      cohortId: cohort6.id,
      round: 1,
      status: "完成",
      scoresJson: JSON.stringify({ day1Attendance: 5, day1Task: 5, day1Video: 9, day2Attendance: 5, day2Task: 5, day2Practice: 9, day2Video: 9, day3Attendance: 5 }),
      totalPoints: 52,
      subjectTestScore: 88,
      trainerStageEval: "低幼控场和表情夸张度好，互动充分",
    },
  });
  await prisma.admissionApproval.create({
    data: {
      teacherId: suYan.id,
      enrollmentId: suYanEnr.id,
      round: 1,
      gate: "trainer",
      decision: "通过",
      comment: "课堂亲和力突出，指令与节奏把控达标，建议进入总监复核",
      actorId: userMap["gaoleran"],
      actorName: "高乐然",
      actorRole: "新师培训师",
    },
  });

  // Gate 3 待人力核验样例：陆子昂（双语故事）
  const luZiAng = await prisma.teacherProfile.create({
    data: {
      candidateCode: "C04523803",
      name: "陆子昂",
      gender: "男",
      age: 25,
      hometown: "北京朝阳",
      isLocal: true,
      university: "北京外国语大学",
      schoolTag: "指定语言类",
      education: "硕士",
      isHighQualityEdu: true,
      major: "国际教育（英语）",
      majorCategory: "语言专业",
      graduationYear: 2026,
      isUngraduated: false,
      certStatus: "笔试已通过",
      channel: "内推",
      expectedSalary: "12K",
      stage: "待人力核验",
      campStatus: "已确认",
      trainingRound: 1,
      admissionGate: "hr",
      cohortId: cohort6.id,
      project: "双语故事",
      classRole: "主班",
      drawGroup: "双语故事",
      drawOrder: 2,
      trainerName: "李壮",
      supervisorName: "李思齐",
      targetCampus: "海淀中关村校区",
      finalDecisionStatus: "通过",
      finalDecisionBy: "李壮",
      finalDecisionNote: "英文故事演绎有戏剧张力，终试评定 A",
      finalDecisionAt: "2026-08-21",
      preService: {
        create: {
          day1Attendance: 5,
          day1Task: 5,
          day1Video: 10,
          day2Attendance: 5,
          day2Task: 5,
          day2Practice: 10,
          day2Video: 9,
          day3Attendance: 5,
          totalPoints: 54,
          subjectTestScore: 92,
          trainerStageEval: "语音语调极佳，C 体系绘本导入自然",
        },
      },
      finalExams: {
        create: [
          {
            round: 1,
            drawGroup: "双语故事",
            drawOrder: 2,
            judgeName: "李壮",
            examRole: "主班",
            teachingContent: "优秀",
            teachingForm: "优秀",
            teachingState: "优秀",
            rulePassed: true,
            grade: "A",
            result: "通过",
            strengths: "故事角色声线切换丰富，全英互动自然",
            improvements: "注意控时，留足学生复述时间",
          },
        ],
      },
    },
  });
  const luEnr = await prisma.preServiceEnrollment.create({
    data: {
      uniqueKey: `${luZiAng.id}_${cohort6.id}_1`,
      teacherId: luZiAng.id,
      cohortId: cohort6.id,
      round: 1,
      status: "完成",
      scoresJson: JSON.stringify({ day1Attendance: 5, day1Task: 5, day1Video: 10, day2Attendance: 5, day2Task: 5, day2Practice: 10, day2Video: 9, day3Attendance: 5 }),
      totalPoints: 54,
      subjectTestScore: 92,
      trainerStageEval: "语音语调极佳，C 体系绘本导入自然",
    },
  });
  await prisma.admissionApproval.createMany({
    data: [
      {
        teacherId: luZiAng.id,
        enrollmentId: luEnr.id,
        round: 1,
        gate: "trainer",
        decision: "通过",
        comment: "英文故事演绎有戏剧张力，终试评定 A",
        actorId: userMap["lizhuang"],
        actorName: "李壮",
        actorRole: "新师培训师",
      },
      {
        teacherId: luZiAng.id,
        enrollmentId: luEnr.id,
        round: 1,
        gate: "director",
        decision: "通过",
        comment: "英文底子好、表达有张力，同意转人力核验后报校长",
        actorId: userMap["peiweisen"],
        actorName: "裴维森",
        actorRole: "素养智学部总监",
      },
    ],
  });

  // Gate 4 待校长终审样例：周景行（人文素养）
  const zhouJingXing = await prisma.teacherProfile.create({
    data: {
      candidateCode: "C04523804",
      name: "周景行",
      gender: "男",
      age: 26,
      hometown: "山东青岛",
      isLocal: false,
      university: "中国人民大学",
      schoolTag: "双一流",
      education: "硕士",
      isHighQualityEdu: true,
      major: "中国古代文学",
      majorCategory: "人文社科",
      graduationYear: 2025,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "智联",
      expectedSalary: "11K",
      stage: "待校长终审",
      campStatus: "已确认",
      trainingRound: 1,
      admissionGate: "principal",
      cohortId: cohort6.id,
      project: "人文素养",
      classRole: "主班",
      drawGroup: "人文素养",
      drawOrder: 1,
      trainerName: "宋晓滢",
      supervisorName: "鲁艺",
      targetCampus: "西城金融街校区",
      hrVerifiedBy: "王欣蕊",
      hrVerifiedAt: "2026-08-22 10:30",
      hrVerifyNote: "学历/教资/背调与薪资确认无异常，请校长终审",
      finalDecisionStatus: "通过",
      finalDecisionBy: "宋晓滢",
      finalDecisionNote: "文史底蕴深，讲授深入浅出，试讲表现优异",
      finalDecisionAt: "2026-08-21",
      preService: {
        create: {
          day1Attendance: 5,
          day1Task: 5,
          day1Video: 9,
          day2Attendance: 5,
          day2Task: 5,
          day2Practice: 9,
          day2Video: 10,
          day3Attendance: 5,
          totalPoints: 53,
          subjectTestScore: 91,
          trainerStageEval: "人文知识迁移精准，板书有条理",
        },
      },
      finalExams: {
        create: [
          {
            round: 1,
            drawGroup: "人文素养",
            drawOrder: 1,
            judgeName: "宋晓滢",
            examRole: "主班",
            teachingContent: "优秀",
            teachingForm: "优秀",
            teachingState: "合格",
            rulePassed: true,
            grade: "A",
            result: "通过",
            strengths: "课堂引经据典自然不枯燥",
            improvements: "面对低段学生可多用贴近生活的比喻",
          },
        ],
      },
    },
  });
  const zhouEnr = await prisma.preServiceEnrollment.create({
    data: {
      uniqueKey: `${zhouJingXing.id}_${cohort6.id}_1`,
      teacherId: zhouJingXing.id,
      cohortId: cohort6.id,
      round: 1,
      status: "完成",
      scoresJson: JSON.stringify({ day1Attendance: 5, day1Task: 5, day1Video: 9, day2Attendance: 5, day2Task: 5, day2Practice: 9, day2Video: 10, day3Attendance: 5 }),
      totalPoints: 53,
      subjectTestScore: 91,
      trainerStageEval: "人文知识迁移精准，板书有条理",
    },
  });
  await prisma.admissionApproval.createMany({
    data: [
      {
        teacherId: zhouJingXing.id,
        enrollmentId: zhouEnr.id,
        round: 1,
        gate: "trainer",
        decision: "通过",
        comment: "文史底蕴深，讲授深入浅出，试讲表现优异",
        actorId: userMap["songxiaoying"],
        actorName: "宋晓滢",
        actorRole: "新师培训师/带教导师",
      },
      {
        teacherId: zhouJingXing.id,
        enrollmentId: zhouEnr.id,
        round: 1,
        gate: "director",
        decision: "通过",
        comment: "人文项目急需成熟男师资，审批通过",
        actorId: userMap["peiweisen"],
        actorName: "裴维森",
        actorRole: "素养智学部总监",
      },
      {
        teacherId: zhouJingXing.id,
        enrollmentId: zhouEnr.id,
        round: 1,
        gate: "hr",
        decision: "通过",
        comment: "学历/教资/背调与薪资确认无异常，请校长终审",
        actorId: userMap["wangxinrui"],
        actorName: "王欣蕊",
        actorRole: "人力招聘主管",
      },
    ],
  });

  // 二培待分班池样例：陈知微（科学素养，第2轮）
  const chenZhiWei = await prisma.teacherProfile.create({
    data: {
      candidateCode: "C04523805",
      name: "陈知微",
      gender: "女",
      age: 23,
      hometown: "北京石景山",
      isLocal: true,
      university: "首都师范大学",
      schoolTag: "双一流",
      education: "本科",
      isHighQualityEdu: true,
      major: "物理学",
      majorCategory: "理工科",
      graduationYear: 2026,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "校招",
      expectedSalary: "9K",
      stage: "二培待分班",
      campStatus: "已确认",
      trainingRound: 2,
      admissionGate: "",
      cohortId: null,
      project: "科学素养",
      classRole: "主班",
      drawGroup: "科学素养",
      trainerName: "祁琪",
      supervisorName: "杜伊婷",
      targetCampus: "东城崇文门校区",
      finalDecisionStatus: "二培",
      finalDecisionBy: "裴维森",
      finalDecisionNote: "总监审批建议二培：实验步骤与互动控时仍需再跟一轮打磨",
      finalDecisionAt: "2026-07-04",
      finalExams: {
        create: [
          {
            round: 1,
            drawGroup: "科学素养",
            drawOrder: 5,
            judgeName: "祁琪",
            examRole: "主班",
            teachingContent: "合格",
            teachingForm: "不合格",
            teachingState: "合格",
            rulePassed: false,
            grade: "B-",
            result: "待二培",
            strengths: "学科严谨度高",
            improvements: "实验道具分发时间失控，需要二培复练",
          },
        ],
      },
    },
  });
  const chenEnr = await prisma.preServiceEnrollment.create({
    data: {
      uniqueKey: `${chenZhiWei.id}_${cohort5.id}_1`,
      teacherId: chenZhiWei.id,
      cohortId: cohort5.id,
      round: 1,
      status: "完成",
      scoresJson: JSON.stringify({ day1Attendance: 5, day1Task: 5, day1Video: 8, day2Attendance: 5, day2Task: 5, day2Practice: 8, day2Video: 9, day3Attendance: 5 }),
      totalPoints: 50,
      subjectTestScore: 80,
      trainerStageEval: "原理讲解清楚，但实操演示节拍偏紧",
    },
  });
  await prisma.admissionApproval.create({
    data: {
      teacherId: chenZhiWei.id,
      enrollmentId: chenEnr.id,
      round: 1,
      gate: "director",
      decision: "二培",
      comment: "学科基础好但实操节拍偏紧，建议二培再打磨一周",
      actorId: userMap["peiweisen"],
      actorName: "裴维森",
      actorRole: "素养智学部总监",
    },
  });

  // 4.2 职前学员在线心得与请假样例（刘文静）
  if (liuWjId) {
    const liuWjEnr = await prisma.preServiceEnrollment.findFirst({
      where: { teacherId: liuWjId, cohortId: cohort6.id },
    });
    await prisma.preServiceSubmission.create({
      data: {
        teacherId: liuWjId,
        enrollmentId: liuWjEnr?.id ?? null,
        courseTitle: "开营与宝贝素养课堂指令观摩",
        dayLabel: "Day1",
        content: "今天重点梳理了 ICQ/CCQ 与低龄学员三步吸引注意力的口令，下午磨课发现自己发出指令前缺少停顿确认，明天演练会重点改正。",
      },
    });
    await prisma.leaveRequest.create({
      data: {
        teacherId: liuWjId,
        enrollmentId: liuWjEnr?.id ?? null,
        leaveDate: "2026-08-21",
        reason: "上午需回校领取毕业材料原件，下午正常返营参加终试演练",
        proofNote: "已附学校盖章说明，午休前返营",
        status: "待审批",
      },
    });
  }

  // 5. 历史离职样本（带 uniqueKey 防重）
  const historicalChurn = [
    { project: "双语故事", name: "陈*雨", gender: "男", university: "北京第二外国语学院", schoolTag: "指定语言类", education: "本科", hq: true, gy: 2026, ug: true, cert: "无教资", q: "FY26Q3", ob: "2025-12-01", lv: "2025-12-31", days: 30, reason: "健康原因", cat: "主动离职", notes: "语言类未毕业，接班初期通勤压力" },
    { project: "宝贝素养", name: "李*颖", gender: "女", university: "北京第二外国语学院", schoolTag: "指定语言类", education: "本科", hq: true, gy: 2026, ug: true, cert: "无教资", q: "FY26Q4", ob: "2026-03-01", lv: "2026-05-20", days: 80, reason: "个人学习", cat: "主动离职", notes: "在校备考/论文压力" },
    { project: "双语故事", name: "唐*怡", gender: "女", university: "北京语言大学", schoolTag: "指定语言类", education: "本科", hq: true, gy: 2026, ug: true, cert: "无教资", q: "FY26Q4", ob: "2026-03-14", lv: "2026-04-07", days: 24, reason: "通勤距离较远", cat: "主动离职", notes: "入职后两周内提出跑不了通勤" },
    { project: "宝贝素养", name: "荆*莉", gender: "女", university: "北京第二外国语学院", schoolTag: "指定语言类", education: "本科", hq: true, gy: 2025, ug: false, cert: "笔试已通过", q: "FY26Q4", ob: "2026-02-28", lv: "2026-05-31", days: 92, reason: "缺乏职业上升通道", cat: "主动离职", notes: "" },
    { project: "宝贝素养", name: "向*羽", gender: "女", university: "北京语言大学", schoolTag: "指定语言类", education: "本科", hq: true, gy: 2026, ug: true, cert: "无教资", q: "FY26Q4", ob: "2026-03-09", lv: "2026-08-18", days: 162, reason: "个人身体原因", cat: "主动离职", notes: "" },
    { project: "人文素养", name: "郝*盟", gender: "女", university: "北京城市学院", schoolTag: "普通本科", education: "本科", hq: false, gy: 2023, ug: false, cert: "已持证", q: "FY26Q3", ob: "2025-11-04", lv: "2025-11-11", days: 7, reason: "家庭原因", cat: "主动离职", notes: "入职1周即离职" },
    { project: "宝贝素养", name: "王*桐", gender: "女", university: "北京工业大学", schoolTag: "211", education: "本科", hq: true, gy: 2026, ug: true, cert: "笔试已通过", q: "FY26Q4", ob: "2026-03-16", lv: "2026-06-05", days: 81, reason: "个人学习", cat: "主动离职", notes: "未毕业应届生" },
    { project: "宝贝素养", name: "李*可", gender: "女", university: "成都理工大学", schoolTag: "双一流", education: "本科", hq: true, gy: 2026, ug: true, cert: "无教资", q: "FY26Q4", ob: "2026-03-23", lv: "2026-03-30", days: 7, reason: "个人学习", cat: "主动离职", notes: "未接班即短离" },
    { project: "宝贝素养", name: "臧*慧", gender: "女", university: "湖南工业大学", schoolTag: "普通本科", education: "本科", hq: false, gy: 2021, ug: false, cert: "无教资", q: "FY26Q4", ob: "2026-03-28", lv: "2026-04-07", days: 10, reason: "个人学习", cat: "主动离职", notes: "" },
    { project: "双语故事", name: "杨*璇", gender: "女", university: "首都师范大学", schoolTag: "双一流", education: "硕士", hq: true, gy: 2018, ug: false, cert: "无教资", q: "FY26Q4", ob: "2026-02-25", lv: "2026-07-25", days: 150, reason: "通勤距离较远", cat: "主动离职", notes: "暑假带班后压力较大" },
    { project: "宝贝素养", name: "李*玥", gender: "女", university: "重庆师范大学", schoolTag: "指定师范类", education: "本科", hq: true, gy: 2021, ug: false, cert: "已持证", q: "FY26Q4", ob: "2026-03-17", lv: "2026-05-12", days: 56, reason: "健康原因", cat: "主动离职", notes: "接替班窗口期课量负荷较大" },
    { project: "宝贝素养", name: "马*苒", gender: "女", university: "河北师范大学", schoolTag: "指定师范类", education: "本科", hq: true, gy: 2026, ug: true, cert: "无教资", q: "FY26Q4", ob: "2026-03-04", lv: "2026-06-11", days: 99, reason: "个人学习", cat: "主动离职", notes: "" },
    { project: "双语故事", name: "刘*轩", gender: "男", university: "东北师范大学", schoolTag: "211", education: "本科", hq: false, gy: 2022, ug: false, cert: "无教资", q: "FY26Q4", ob: "2026-03-16", lv: "2026-08-31", days: 168, reason: "对公司薪酬福利不满意", cat: "主动离职", notes: "通勤成本高" },
    { project: "宝贝素养", name: "郭*悦", gender: "女", university: "河南大学民生学院", schoolTag: "普通本科", education: "本科", hq: false, gy: 2019, ug: false, cert: "无教资", q: "FY26Q3", ob: "2025-10-23", lv: "2026-02-11", days: 111, reason: "部门协商一致离职", cat: "被动离职", notes: "考核未达预期" },
    { project: "人文素养", name: "邓*雯", gender: "女", university: "上海立信会计金融学院", schoolTag: "普通本科", education: "本科", hq: false, gy: 2026, ug: true, cert: "无教资", q: "FY26Q4", ob: "2026-01-27", lv: "2026-06-13", days: 137, reason: "个人学习", cat: "主动离职", notes: "" },
    { project: "双语故事", name: "赵*彤", gender: "女", university: "天津外国语大学", schoolTag: "指定语言类", education: "本科", hq: true, gy: 2027, ug: true, cert: "无教资", q: "FY27Q1", ob: "2026-06-15", lv: "2026-07-18", days: 33, reason: "首次接班压力大", cat: "主动离职", notes: "语言类未毕业" },
    { project: "宝贝素养", name: "吴*佳", gender: "女", university: "北京第二外国语学院", schoolTag: "指定语言类", education: "本科", hq: true, gy: 2027, ug: true, cert: "无教资", q: "FY27Q1", ob: "2026-06-20", lv: "2026-07-29", days: 39, reason: "个人学习", cat: "主动离职", notes: "兼顾学业困难" },
    { project: "科学素养", name: "宋*宇", gender: "男", university: "北京化工大学", schoolTag: "211", education: "本科", hq: true, gy: 2025, ug: false, cert: "已持证", q: "FY27Q1", ob: "2026-06-10", lv: "2026-08-24", days: 75, reason: "有更好的工作机会", cat: "主动离职", notes: "" },
  ];

  for (const c of historicalChurn) {
    const window =
      c.days <= 14
        ? "入职2周内"
        : c.days <= 60
        ? "接替班窗口(15-60天)"
        : c.days <= 120
        ? "试用中后期(61-120天)"
        : "转正后(>120天)";
    await prisma.churnRecord.create({
      data: {
        uniqueKey: `${c.name}_${c.ob}_${c.lv}`,
        project: c.project,
        name: c.name,
        gender: c.gender,
        university: c.university,
        schoolTag: c.schoolTag,
        education: c.education,
        isHighQualityEdu: c.hq,
        graduationYear: c.gy,
        isUngraduated: c.ug,
        certStatus: c.cert,
        fiscalQuarter: c.q,
        onboardDate: c.ob,
        leaveDate: c.lv,
        tenureDays: c.days,
        churnWindow: window,
        rawReason: c.reason,
        leaveCategory: c.cat,
        notes: c.notes,
      },
    });
  }

  // 6. Phase 1: 待入营候选人与私密适应求助工单样例
  const pendingJson = makeGpiJson(6.2, 6.4, 7.6, 7.1, 2.2);
  await prisma.teacherProfile.create({
    data: {
      candidateCode: "C04523901",
      name: "高诗雨",
      gender: "女",
      age: 23,
      phone: "13800138901",
      email: "gaoshiyu@example.com",
      hometown: "河北保定",
      residenceArea: "海淀清河",
      targetCampus: "海淀中关村校区",
      isLocal: false,
      university: "首都师范大学",
      schoolTag: "双一流",
      education: "本科",
      isHighQualityEdu: true,
      major: "小学教育",
      majorCategory: "教育师范",
      graduationYear: 2026,
      isUngraduated: false,
      certStatus: "已持证",
      channel: "BOSS直聘",
      expectedSalary: "8-10K",
      hasCivilServicePlan: false,
      stage: "待入营",
      campStatus: "待入营",
      project: "宝贝素养",
      classRole: "主班",
      contractType: "正式",
      drawGroup: "宝贝素养",
      trainerName: "高乐然",
      supervisorName: "王雪",
      assessment: {
        create: {
          firstInterviewer: "王欣蕊",
          firstInterviewDate: "2026-08-12",
          firstInterviewNotes: "沟通亲和力强，待排入下期训练营",
          secondInterviewer: "马钰薇",
          secondInterviewDate: "2026-08-14",
          secondContent: "合格",
          secondForm: "合格",
          secondState: "合格",
          gpiPdfName: "高诗雨-GPI报告.pdf",
          gpiRecommendation: "强烈推荐",
          gpiRiskLevel: "低",
          gpiBaseScore: 7.4,
          gpiStressScore: 6.2,
          gpiWillpowerScore: 6.4,
          gpiEmpathyScore: 7.6,
          gpiLearningScore: 7.1,
          gpiRiskDetailsJson: pendingJson.risk,
          gpiCompetencyJson: pendingJson.competency,
          gpiValuesJson: pendingJson.values,
        },
      },
    },
  });

  if (linId) {
    await prisma.teacherSupportTicket.create({
      data: {
        teacherId: linId,
        category: "首班紧张",
        content: "这周开始接 S1 正式班，课后和家长沟通续费与课堂反馈时有点紧张，希望 HR 或导师主管老师给一些话术与节奏建议。",
        hideFromMentor: true,
        isAnonymous: false,
        status: "待跟进",
      },
    });
    await prisma.teacherSupportTicket.create({
      data: {
        teacherId: linId,
        category: "代课/排课压力",
        content: "【匿名反馈示例】本周连续两天跨校区临时顶班，晚上备课时间被挤压，希望能适当控制前两周跨校区代课频次。",
        hideFromMentor: true,
        isAnonymous: true,
        status: "待跟进",
      },
    });
  }

  // 7. Phase 2: 分层追踪指标（2 官方全局 + 1 个人收藏）与站内初始消息通知
  await prisma.savedAnalyticsMetric.createMany({
    data: [
      {
        name: "抗压低且未毕业",
        dimension1: "gpi_stress_band",
        dimension2: "ungraduated",
        targetValue1: "低(<4分)",
        targetValue2: "在校未毕业",
        cohortScope: "all_onboarded",
        focusTarget: "churn",
        scope: "official",
        ownerId: userMap["peiweisen"] || "",
        note: "官方重点风控标签：低抗压且仍在校未毕业者需前4周高频稳心支持",
        createdBy: "裴维森",
      },
      {
        name: "教资持证且高抗压",
        dimension1: "cert_status",
        dimension2: "gpi_stress_band",
        targetValue1: "已持证",
        targetValue2: "高(≥7分)",
        cohortScope: "all_onboarded",
        focusTarget: "retention",
        scope: "official",
        ownerId: userMap["peiweisen"] || "",
        note: "官方高留存标杆画像：教资稳定且抗压达标，转正率显著高于平均水平",
        createdBy: "裴维森",
      },
      {
        name: "英语专业语言类观察（个人收藏）",
        dimension1: "major_category",
        dimension2: "",
        targetValue1: "语言专业",
        targetValue2: "",
        cohortScope: "all_onboarded",
        focusTarget: "churn",
        scope: "personal",
        ownerId: userMap["wangxue"] || "",
        note: "王雪个人对比观察视角，不外写全站新师风险标签",
        createdBy: "王雪",
      },
    ],
  });

  await prisma.notification.createMany({
    data: [
      {
        eventType: "admission_pending",
        title: "待总监审批：苏言（宝贝素养）",
        body: "培训师高乐然终试拍板通过，请总监裴维森二道把关。",
        linkUrl: "/admissions",
        severity: "urgent",
        targetRole: "director",
        targetProject: "",
      },
      {
        eventType: "admission_pending",
        title: "待人力核验提交校长：陆子昂（双语故事）",
        body: "总监裴维森已审批通过，请人力团队核验材料后提交校长。",
        linkUrl: "/admissions",
        severity: "warning",
        targetRole: "hr_lead",
        targetProject: "",
      },
      {
        eventType: "admission_pending",
        title: "待校长终审确认：周景行（人文素养）",
        body: "人力主管王欣蕊已核验材料无异常，请校长毛成轶做最终录用确认。",
        linkUrl: "/admissions",
        severity: "urgent",
        targetRole: "principal",
        targetProject: "",
      },
      {
        eventType: "admission_retrain",
        title: "二培待分班提醒：陈知微（科学素养）",
        body: "总监裴维森建议二培重打磨，请师训团队安排进入下期二培分班。",
        linkUrl: "/preservice",
        severity: "warning",
        targetRole: "training_lead",
        targetProject: "",
      },
      {
        eventType: "probation_pending",
        title: "转正评估待终审：林晓晴（双语故事）",
        body: "导师 刘嘉翼 已提交转正评估（建议：建议转正，得分 84），请双语故事项目主管及时终审。",
        linkUrl: linId ? `/teachers/${linId}?tab=probation` : "/",
        severity: "info",
        targetRole: "project_supervisor",
        targetProject: "双语故事",
      },
      {
        eventType: "teaching_alert",
        title: "动态上课预警：林晓晴（双语故事）",
        body: "刘嘉翼在「线下督课·S1」触发预警：班里低龄学员走神控场偏紧张，建议安排教研协助。",
        linkUrl: "/mentors",
        severity: "urgent",
        targetRole: "mentor_supervisor",
        targetProject: "",
      },
    ],
  });

  // 6. 岗前训练营（FY27 笃行·蓄力 · 秋季一期）
  const onboardingCamp = await prisma.onboardingCamp.create({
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

  // 6.1 林晓晴：笃行一队，累计 95 分，已兑换 PASS 卡，听课已确认，赛课 90.2 最佳展课奖
  await prisma.onboardingEnrollment.create({
    data: {
      uniqueKey: `${onboardingCamp.id}_${linId}`,
      campId: onboardingCamp.id,
      teacherId: linId,
      teamName: "笃行一队",
      attendanceJson: JSON.stringify({
        day1: "已签到",
        day2: "已签到",
        day3: "已签到",
        day4: "已签到",
      }),
      hasPassCard: true,
      status: "在营",
    },
  });
  const linPointLogs = [
    { category: "出勤打卡", points: 5, reason: "day1 出勤签到 +5", date: "2026-12-07" },
    { category: "出勤打卡", points: 5, reason: "day2 出勤签到 +5", date: "2026-12-08" },
    { category: "出勤打卡", points: 5, reason: "day3 出勤签到 +5", date: "2026-12-09" },
    { category: "出勤打卡", points: 5, reason: "day4 出勤签到 +5", date: "2026-12-10" },
    { category: "作业完成", points: 20, reason: "四天作业全部按时高质量提交", date: "2026-12-10" },
    { category: "学习质量", points: 20, reason: "进门测/出门测规范演练获评优秀", date: "2026-12-08" },
    { category: "课堂表现与游戏", points: 15, reason: "课堂游戏互动积极 + 周末入班听课导师确认", date: "2026-12-09" },
    { category: "导师磨课打分", points: 20, reason: "导师磨课评分优秀（刘嘉翼）", date: "2026-12-10" },
  ];
  for (const l of linPointLogs) {
    const attMatch = l.category === "出勤打卡" ? l.reason.match(/^day(\d+)/) : null;
    await prisma.onboardingPointLog.create({
      data: {
        uniqueKey: attMatch ? `att_${onboardingCamp.id}_${linId}_day${attMatch[1]}` : undefined,
        campId: onboardingCamp.id,
        teacherId: linId,
        teamName: "笃行一队",
        category: l.category,
        points: l.points,
        reason: l.reason,
        operatorName: "付鑫",
        logDate: l.date,
      },
    });
  }
  await prisma.onboardingRedemption.create({
    data: {
      campId: onboardingCamp.id,
      teacherId: linId,
      windowLabel: "第二次兑换窗口（Day3晚）",
      itemKey: "pass_card",
      itemName: "PASS 卡（结营必备）",
      quantity: 1,
      unitCost: 20,
      totalCost: 20,
      status: "已兑换",
      note: "结营通行证",
      operatorName: "付鑫",
    },
  });
  await prisma.observationTask.create({
    data: {
      campId: onboardingCamp.id,
      teacherId: linId,
      observeDate: "2026-12-12",
      campus: "海淀中关村校区",
      observedTeacher: "刘嘉翼",
      courseType: "常规课",
      reflection:
        "观摩 S1 常规课：导入用绘本情景切入自然，ICQ/CCQ 指令清晰；奖励贝壳即时发放调动了低龄学员状态。计划下周在自己班级复用积分激励口令。",
      status: "已确认",
      mentorComment: "观察细致，能抓住指令与激励两个关键点，落地计划可行。",
      confirmedBy: "刘嘉翼",
      confirmedAt: "2026-12-12",
    },
  });
  await prisma.contestScore.create({
    data: {
      campId: onboardingCamp.id,
      teacherId: linId,
      lessonTopic: "暑假课前3讲",
      judgeName: "李壮",
      demoScore: 91,
      serviceScore: 89,
      totalScore: 90.2,
      awardTag: "最佳展课奖",
      strengths: "8分钟展课节奏流畅，情景化导入与单独提问设计出色",
      improvements: "7分钟磨服环节续班逻辑可以再紧凑一些",
    },
  });

  // 6.2 周思瑶：蓄力二队，累计 45 分，未兑 PASS 卡，听课待完成，赛课 81.0
  await prisma.onboardingEnrollment.create({
    data: {
      uniqueKey: `${onboardingCamp.id}_${zhouSyId}`,
      campId: onboardingCamp.id,
      teacherId: zhouSyId,
      teamName: "蓄力二队",
      attendanceJson: JSON.stringify({
        day1: "已签到",
        day2: "已签到",
        day3: "已签到",
        day4: "待签到",
      }),
      hasPassCard: false,
      status: "在营",
    },
  });
  const zhouPointLogs = [
    { category: "出勤打卡", points: 5, reason: "day1 出勤签到 +5", date: "2026-12-07" },
    { category: "出勤打卡", points: 5, reason: "day2 出勤签到 +5", date: "2026-12-08" },
    { category: "出勤打卡", points: 5, reason: "day3 出勤签到 +5", date: "2026-12-09" },
    { category: "作业完成", points: 10, reason: "Day1/Day2 作业按时提交", date: "2026-12-08" },
    { category: "学习质量", points: 10, reason: "课堂管控笔记完整，出门测规范达标", date: "2026-12-09" },
    { category: "导师磨课打分", points: 10, reason: "导师磨课评分合格（陈美珊）", date: "2026-12-10" },
  ];
  for (const l of zhouPointLogs) {
    const attMatch = l.category === "出勤打卡" ? l.reason.match(/^day(\d+)/) : null;
    await prisma.onboardingPointLog.create({
      data: {
        uniqueKey: attMatch ? `att_${onboardingCamp.id}_${zhouSyId}_day${attMatch[1]}` : undefined,
        campId: onboardingCamp.id,
        teacherId: zhouSyId,
        teamName: "蓄力二队",
        category: l.category,
        points: l.points,
        reason: l.reason,
        operatorName: "付鑫",
        logDate: l.date,
      },
    });
  }
  await prisma.observationTask.create({
    data: {
      campId: onboardingCamp.id,
      teacherId: zhouSyId,
      observeDate: "2026-12-13",
      campus: "朝阳望京校区",
      observedTeacher: "陈美珊",
      courseType: "常规课",
      status: "待完成",
    },
  });
  await prisma.contestScore.create({
    data: {
      campId: onboardingCamp.id,
      teacherId: zhouSyId,
      lessonTopic: "暑假课前3讲",
      judgeName: "王雪",
      demoScore: 82,
      serviceScore: 79.5,
      totalScore: 81.0,
      awardTag: "",
      strengths: "教具准备充分，亲和力好，家长问答态度真诚",
      improvements: "展课音量与节奏需加强；磨服环节续班话术需再演练",
    },
  });
}

async function main() {
  // Validate before constructing a client; do not use a URL picked up from the project's .env.
  const client = new PrismaClient({ datasourceUrl: fixtureSeedUrl(process.env.DATABASE_URL) });
  try {
    await client.$transaction(populate, { timeout: 60_000 });
    console.log("已生成一次性测试数据。");
  } finally {
    await client.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
