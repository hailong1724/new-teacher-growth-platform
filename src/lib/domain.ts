export type RoleKey =
  | "sys_admin"
  | "principal"
  | "director"
  | "teaching_center_mgr"
  | "project_manager"
  | "project_supervisor"
  | "hr_lead"
  | "hr_specialist"
  | "training_lead"
  | "training_specialist"
  | "trainer"
  | "mentor_supervisor"
  | "mentor"
  | "new_teacher";

export interface RoleDefinition {
  key: RoleKey;
  label: string;
  shortLabel: string;
  badgeColor: string;
}

export const ROLES: Record<RoleKey, RoleDefinition> = {
  sys_admin: {
    key: "sys_admin",
    label: "系统管理员",
    shortLabel: "管理员",
    badgeColor: "bg-blue-950 text-white border-blue-900",
  },
  principal: {
    key: "principal",
    label: "校长",
    shortLabel: "校长",
    badgeColor: "bg-slate-900 text-white border-slate-800",
  },
  director: {
    key: "director",
    label: "素养智学部总监",
    shortLabel: "总监",
    badgeColor: "bg-purple-900 text-white border-purple-800",
  },
  teaching_center_mgr: {
    key: "teaching_center_mgr",
    label: "教学管理中心经理",
    shortLabel: "教管经理",
    badgeColor: "bg-cyan-900 text-white border-cyan-800",
  },
  project_manager: {
    key: "project_manager",
    label: "项目经理",
    shortLabel: "项目经理",
    badgeColor: "bg-indigo-700 text-white border-indigo-600",
  },
  project_supervisor: {
    key: "project_supervisor",
    label: "项目主管",
    shortLabel: "项目主管",
    badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  hr_lead: {
    key: "hr_lead",
    label: "人力招聘主管",
    shortLabel: "招聘主管",
    badgeColor: "bg-rose-100 text-rose-800 border-rose-200",
  },
  hr_specialist: {
    key: "hr_specialist",
    label: "人力招聘专员",
    shortLabel: "招聘专员",
    badgeColor: "bg-pink-50 text-pink-700 border-pink-200",
  },
  training_lead: {
    key: "training_lead",
    label: "新师培训主管",
    shortLabel: "培训主管",
    badgeColor: "bg-teal-100 text-teal-800 border-teal-200",
  },
  training_specialist: {
    key: "training_specialist",
    label: "师训运营专员",
    shortLabel: "师训专员",
    badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  trainer: {
    key: "trainer",
    label: "新师培训师",
    shortLabel: "培训师",
    badgeColor: "bg-sky-100 text-sky-800 border-sky-200",
  },
  mentor_supervisor: {
    key: "mentor_supervisor",
    label: "新师导师主管",
    shortLabel: "导师主管",
    badgeColor: "bg-violet-100 text-violet-800 border-violet-200",
  },
  mentor: {
    key: "mentor",
    label: "带教导师",
    shortLabel: "导师",
    badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
  },
  new_teacher: {
    key: "new_teacher",
    label: "新教师",
    shortLabel: "新教师",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export const LEGACY_ROLE_ALIAS: Record<string, RoleKey> = {
  executive: "director",
  hr: "hr_lead",
  training_ops: "training_lead",
};

// 业务资料范围，不包含技术维护；导入、岗前营按原岗位授权分别校验。
export const GLOBAL_SCOPE_ROLES: RoleKey[] = [
  "principal",
  "director",
  "teaching_center_mgr",
  "hr_lead",
  "hr_specialist",
  "training_lead",
  "training_specialist",
  "mentor_supervisor",
];

export const LEADERSHIP_ROLES: RoleKey[] = ["principal", "director", "teaching_center_mgr"];
export const HR_ROLES: RoleKey[] = ["hr_lead", "hr_specialist"];
export const TRAINING_OPS_ROLES: RoleKey[] = ["training_lead", "training_specialist"];
export const PROJECT_LEAD_ROLES: RoleKey[] = ["project_manager", "project_supervisor"];
export const TICKET_HANDLER_ROLES: RoleKey[] = [
  "director",
  "teaching_center_mgr",
  "hr_lead",
  "mentor_supervisor",
];
export const OFFICIAL_METRIC_ROLES: RoleKey[] = [
  "director",
  "teaching_center_mgr",
  "hr_lead",
  "training_lead",
];
export const SENSITIVE_RISK_ROLES: RoleKey[] = [
  "principal",
  "director",
  "teaching_center_mgr",
  "project_manager",
  "project_supervisor",
  "hr_lead",
  "hr_specialist",
  "training_lead",
  "training_specialist",
  "mentor_supervisor",
];
export const WORKBENCH_ROLES: RoleKey[] = [
  "principal",
  "director",
  "teaching_center_mgr",
  "project_manager",
  "project_supervisor",
  "hr_lead",
  "hr_specialist",
  "training_lead",
  "training_specialist",
  "trainer",
  "mentor_supervisor",
];

export const PROJECTS = ["双语故事", "宝贝素养", "科学素养", "人文素养"] as const;

export const CAMPUSES = [
  "海淀中关村校区",
  "朝阳望京校区",
  "西城金融街校区",
  "东城崇文门校区",
  "丰台科技园校区",
  "通州运河校区",
] as const;

export const DRAW_GROUPS = [
  "双语故事",
  "宝贝素养",
  "科学素养",
  "人文素养",
  "素养综合组",
] as const;

export interface PreServiceTemplateItem {
  code: string;
  label: string;
  day: string;
  maxScore: number;
  defaultScore: number;
  category: "出勤" | "任务" | "演练" | "视频";
}

export const DEFAULT_STANDARD_TEMPLATE_ITEMS: PreServiceTemplateItem[] = [
  { code: "day1Attendance", label: "Day1 出勤", day: "Day1", maxScore: 5, defaultScore: 5, category: "出勤" },
  { code: "day1Task", label: "Day1 任务", day: "Day1", maxScore: 5, defaultScore: 5, category: "任务" },
  { code: "day1Video", label: "Day1 首次课视频", day: "Day1", maxScore: 10, defaultScore: 8, category: "视频" },
  { code: "day2Attendance", label: "Day2 出勤", day: "Day2", maxScore: 5, defaultScore: 5, category: "出勤" },
  { code: "day2Task", label: "Day2 任务", day: "Day2", maxScore: 5, defaultScore: 5, category: "任务" },
  { code: "day2Practice", label: "Day2 批课演练", day: "Day2", maxScore: 10, defaultScore: 8, category: "演练" },
  { code: "day2Video", label: "Day2 录课视频", day: "Day2", maxScore: 10, defaultScore: 8, category: "视频" },
  { code: "day3Attendance", label: "Day3 出勤", day: "Day3", maxScore: 5, defaultScore: 5, category: "出勤" },
];

export const DEFAULT_LITE_TEMPLATE_ITEMS: PreServiceTemplateItem[] = [
  { code: "prepMock", label: "考前线上自学/磨课准备", day: "考前", maxScore: 10, defaultScore: 10, category: "演练" },
];

export function parsePreServiceTemplateItems(
  raw?: string | null,
  fallback: PreServiceTemplateItem[] = DEFAULT_STANDARD_TEMPLATE_ITEMS
): PreServiceTemplateItem[] {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .map((item) => {
            const obj = item as Partial<PreServiceTemplateItem>;
            return {
              code: String(obj.code || "").trim(),
              label: String(obj.label || "").trim(),
              day: String(obj.day || "Day1").trim(),
              maxScore: Number(obj.maxScore) || 5,
              defaultScore: Number(obj.defaultScore) || 0,
              category: (obj.category || "任务") as PreServiceTemplateItem["category"],
            };
          })
          .filter((x) => x.code && x.label);
      }
    } catch {
      // ignore
    }
  }
  return fallback;
}

export function calcDynamicPreServicePoints(
  items: PreServiceTemplateItem[],
  scoresMap: Record<string, number>
): number {
  let sum = 0;
  for (const item of items) {
    const val = Number(scoresMap[item.code]);
    if (Number.isFinite(val)) {
      sum += Math.max(0, Math.min(item.maxScore, val));
    }
  }
  return Number(sum.toFixed(1));
}

export const PRESERVICE_FOCUS_TAGS: string[] = [
  "课堂指令/CCQ清晰度",
  "低龄学员控场节奏",
  "一对一互动与提问",
  "教具/课件衔接熟练度",
  "突发课堂情景应对",
  "核心知识复盘总结",
  "语音语调与台风自信",
  "抗压情绪与主动沟通",
];

export const MENTOR_QUICK_STRENGTHS: string[] = [
  "备课充分，课件与教具衔接流畅",
  "语音清晰有感染力，亲和力强",
  "课堂指令（ICQ/CCQ）明确，互动积极",
  "奖励机制及时，能关注到每位学员状态",
  "主动复盘并快速吸收上次改进建议",
];

export const MENTOR_QUICK_IMPROVEMENTS: string[] = [
  "需加强低龄段走神控场与口令切换",
  "重点知识需增加单独提问与复盘检查",
  "体验课结尾转化/家长沟通逻辑需打磨",
  "课堂时间分配前松后紧，需控好节奏",
  "遇到突发提问易紧张，建议情景模拟演练",
];

export const LEAVE_REASON_TAXONOMY: Record<string, string[]> = {
  工作负荷与适应: [
    "首月接班压力大",
    "代课压力太大",
    "排课密集负荷重",
    "备课与上课脱轨",
    "家长沟通/续费焦虑",
    "磨课考核要求不适应",
  ],
  通勤与地域因素: ["通勤距离较远", "校区调配不匹配", "租房/家庭居住变动"],
  个人学业与职业规划: ["在校论文/毕业答辩", "考公/考研/编制备考", "跨行/有其他工作机会", "缺乏职业上升预期"],
  薪酬与制度因素: ["薪酬与预期落差", "社保/劳务转正衔接问题"],
  健康与家庭原因: ["个人身体/健康原因", "家庭突发事务"],
  考核淘汰: ["职前积分/功底测未达标", "试用期磨课/转化未达标", "考勤/教学规范违纪"],
};

export const MENTOR_ASSIST_OPTIONS = [
  "需协调排课/校区负荷",
  "需协助处理教学/服务客诉",
  "需主管/HR协助沟通稳留",
  "需借资深老师/培训师旁听",
] as const;

export const SUPPORT_TICKET_CATEGORIES: string[] = [
  "代课/排课压力",
  "续班转化压力",
  "备课与上课脱轨/缺听示范课",
  "通勤压力",
  "预期落差与试用期节奏",
  "带教磨合",
  "团队融入",
  "个人学业",
  "其他困惑",
];

/**
 * 两段式督办周期：入职前 4 周高频跟盯，第 5 周起转常规频率。
 */
export function getMentorOverdueThresholdDays(
  onboardWeeks: number,
  earlyDays = 7,
  lateDays = 14
): number {
  return onboardWeeks <= 4 ? earlyDays : lateDays;
}

/**
 * 根据最新月度业务数据计算 0-100 授课转化建议分，供项目主管审批微调参考。
 */
export function calcRecommendedBusinessScore(
  metrics?: {
    trialConversionRate: number | null;
    renewalRate: number | null;
    attendanceRate: number | null;
    refundRate: number | null;
  } | null
): number | null {
  if (!metrics || metrics.trialConversionRate==null || metrics.attendanceRate==null || metrics.renewalRate==null || metrics.refundRate==null) return null;
  const convPart = Math.min(100, Math.max(0, (metrics.trialConversionRate / 55) * 100));
  const renPart = Math.min(100, Math.max(0, metrics.renewalRate));
  const attPart = Math.min(100, Math.max(0, metrics.attendanceRate));
  const penalty = Math.max(0, metrics.refundRate * 1.5);
  const raw = convPart * 0.45 + renPart * 0.35 + attPart * 0.2 - penalty;
  return Math.round(Math.min(100, Math.max(40, raw)));
}

export const STAGES = [
  "待入营",
  "职前培训中",
  "二培待分班",
  "待总监审批",
  "待人力核验",
  "待校长终审",
  "待入职",
  "已放弃入职",
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  "职前淘汰",
  "短期离职",
  "常规离职",
  "试用期淘汰",
] as const;

export const CHURN_STAGES = ["短期离职", "常规离职", "试用期淘汰"] as const;
export const ONBOARDED_STAGES = [
  "岗前培训中",
  "项目试用期",
  "独立阶段",
  "短期离职",
  "常规离职",
  "试用期淘汰",
] as const;
export const CLOSED_OUTCOME_STAGES = [
  "独立阶段",
  "短期离职",
  "常规离职",
  "试用期淘汰",
] as const;
export const LOSS_STAGES = [
  "职前淘汰",
  "短期离职",
  "常规离职",
  "试用期淘汰",
] as const;

export type RubricLevel = "优秀" | "合格" | "不合格";

/**
 * 解析 JSON 字符串数组，支持回退单值（用于多角色与多项目兼容）。
 */
export function parseStringListJson(raw?: string | null, fallbackItem?: string | null): string[] {
  const out: string[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const s = String(item || "").trim();
          if (s && !out.includes(s)) out.push(s);
        }
      }
    } catch {
      // ignore malformed json
    }
  }
  const fb = String(fallbackItem || "").trim();
  if (out.length === 0 && fb) {
    out.push(fb);
  }
  return out;
}

export function normalizeRoles(rolesJson?: string | null, primaryRole?: string | null): RoleKey[] {
  const valid = new Set(Object.keys(ROLES));
  const mapOne = (r: string): RoleKey | null => {
    const clean = r.trim();
    if (valid.has(clean)) return clean as RoleKey;
    if (LEGACY_ROLE_ALIAS[clean]) return LEGACY_ROLE_ALIAS[clean];
    return null;
  };
  const raw = parseStringListJson(rolesJson, primaryRole)
    .map(mapOne)
    .filter((r): r is RoleKey => Boolean(r));
  if (raw.length > 0) return Array.from(new Set(raw));
  const fb = mapOne(String(primaryRole || ""));
  return fb ? [fb] : ["new_teacher"];
}

/**
 * 根据入职日期实时计算在职天数（默认对比当前日期）。
 */
export function calcTenureDays(
  onboardDate?: string | null,
  endDate?: string | null
): number {
  if (!onboardDate) return 0;
  const start = new Date(onboardDate);
  if (Number.isNaN(start.getTime())) return 0;
  const end = endDate ? new Date(endDate) : new Date();
  const safeEnd = Number.isNaN(end.getTime()) ? new Date() : end;
  const diffDays = Math.floor((safeEnd.getTime() - start.getTime()) / (1000 * 86400));
  return Math.max(1, diffDays + 1);
}

/**
 * 根据入职日期实时计算入职第几周（最小第 1 周）。
 */
export function calcOnboardWeeks(
  onboardDate?: string | null,
  endDate?: string | null
): number {
  if (!onboardDate) return 0;
  const start = new Date(onboardDate);
  if (Number.isNaN(start.getTime())) return 0;
  const end = endDate ? new Date(endDate) : new Date();
  const safeEnd = Number.isNaN(end.getTime()) ? new Date() : end;
  const diffDays = Math.max(0, Math.floor((safeEnd.getTime() - start.getTime()) / (1000 * 86400)));
  return Math.max(1, Math.floor(diffDays / 7) + 1);
}

export function resolveDynamicOnboardWeeks(teacher: {
  stage: string;
  onboardDate?: string | null;
  onboardWeeks?: number;
  churnRecord?: { leaveDate?: string | null } | null;
}): number {
  if (!teacher.onboardDate) return teacher.onboardWeeks ?? 0;
  if ((CHURN_STAGES as readonly string[]).includes(teacher.stage)) {
    return calcOnboardWeeks(teacher.onboardDate, teacher.churnRecord?.leaveDate);
  }
  if (["岗前培训中", "项目试用期", "独立阶段"].includes(teacher.stage)) {
    return calcOnboardWeeks(teacher.onboardDate);
  }
  return teacher.onboardWeeks ?? 0;
}

/**
 * 离职三分类口径：
 * - 试用期内被动离职/终止试用 -> 试用期淘汰
 * - 入职天数 <= shortChurnDays -> 短期离职
 * - 入职天数 > shortChurnDays -> 常规离职
 */
export function classifyLeaveStage(params: {
  currentStage: string;
  tenureDays: number;
  leaveCategory: string;
  shortChurnDays: number;
}): "短期离职" | "常规离职" | "试用期淘汰" {
  if (params.currentStage === "项目试用期" && params.leaveCategory === "被动离职") {
    return "试用期淘汰";
  }
  if (params.tenureDays <= params.shortChurnDays) {
    return "短期离职";
  }
  return "常规离职";
}

/**
 * 敏感信息（GPI 心理风险、高危短离画像标签）权限：
 * 仅人力、师训、导师主管、项目主管、机构管理者可见；
 * 新师绝对不可见，带教导师仅看具体带教建议，不贴“短离高危”标签。
 */
export function canViewSensitiveRisk(roleOrRoles: RoleKey | RoleKey[]): boolean {
  const list = Array.isArray(roleOrRoles) ? roleOrRoles : [roleOrRoles];
  return list.some((r) => {
    const mapped = LEGACY_ROLE_ALIAS[r] || r;
    return SENSITIVE_RISK_ROLES.includes(mapped);
  });
}

export function isRubricLevel(value: unknown): value is RubricLevel {
  return value === "优秀" || value === "合格" || value === "不合格";
}

export function hasCompleteRubric(score: {
  teachingContent: unknown; teachingForm: unknown; teachingState: unknown;
}) {
  return isRubricLevel(score.teachingContent) && isRubricLevel(score.teachingForm) &&
    isRubricLevel(score.teachingState);
}

export function evaluateFinalExamRule(
  content: string,
  form: string,
  state: string
): { passed: boolean; reason: string } {
  const levels = [content, form, state];
  if (!levels.every(isRubricLevel)) {
    return { passed: false, reason: "请逐项选择教学内容、教学形式和教学状态的评价。" };
  }
  const failCount = levels.filter((l) => l === "不合格").length;
  const excellentCount = levels.filter((l) => l === "优秀").length;

  if (failCount === 0) {
    return { passed: true, reason: "三项均达合格及以上，符合通过标准" };
  }
  if (failCount === 1 && excellentCount >= 1) {
    return {
      passed: true,
      reason: "1项不合格但另两项含优秀，符合酌情通过标准",
    };
  }
  return {
    passed: false,
    reason:
      failCount > 1
        ? "不合格项超过1项，不符合通过标准"
        : "存在1项不合格且另两项无优秀，不符合通过标准",
  };
}

export function calcPreServiceTotal(p: {
  day1Attendance: number;
  day1Task: number;
  day1Video: number;
  day2Attendance: number;
  day2Task: number;
  day2Practice: number;
  day2Video: number;
  day3Attendance: number;
}): number {
  return Number(
    (
      p.day1Attendance +
      p.day1Task +
      p.day1Video +
      p.day2Attendance +
      p.day2Task +
      p.day2Practice +
      p.day2Video +
      p.day3Attendance
    ).toFixed(1)
  );
}

export function getDefaultHomePath(roleOrRoles: RoleKey | RoleKey[]): string {
  const list = Array.isArray(roleOrRoles) ? roleOrRoles : [roleOrRoles];
  const unique = Array.from(new Set(list));
  if (unique.length === 1) {
    if (unique[0] === "sys_admin") return "/settings/users";
    if (unique[0] === "new_teacher") return "/my-growth";
    if (unique[0] === "mentor") return "/mentor";
  }
  const hasWorkbench = unique.some((r) => WORKBENCH_ROLES.includes(r));
  if (hasWorkbench) return "/";
  if (unique.includes("mentor")) return "/mentor";
  if (unique.includes("sys_admin")) return "/settings/users";
  if (unique.includes("new_teacher")) return "/my-growth";
  return "/";
}

export function classifyChurnWindow(tenureDays: number): string {
  if (tenureDays <= 14) return "入职2周内";
  if (tenureDays <= 60) return "接替班窗口(15-60天)";
  if (tenureDays <= 120) return "试用中后期(61-120天)";
  return "转正后(>120天)";
}

/**
 * 按教育行业财年（6月1日起算新财年）根据日期计算 FYxxQx
 */
export function calcFiscalQuarter(dateStr?: string | null): string {
  const parsed = dateStr ? new Date(dateStr) : new Date();
  const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  let fy = year;
  let q = 4;
  if (month >= 6 && month <= 8) {
    fy = year + 1;
    q = 1;
  } else if (month >= 9 && month <= 11) {
    fy = year + 1;
    q = 2;
  } else if (month === 12) {
    fy = year + 1;
    q = 3;
  } else if (month <= 2) {
    fy = year;
    q = 3;
  } else {
    fy = year;
    q = 4;
  }
  return `FY${String(fy).slice(-2)}Q${q}`;
}

/**
 * 动态判断某毕业年份在参考日期时是否仍属于“在校未毕业”（按当年7月毕业季划界）
 */
export function isGraduationYearUngraduated(
  graduationYear: number,
  refDateStr?: string | null
): boolean {
  const parsed = refDateStr ? new Date(refDateStr) : new Date();
  const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const refYear = d.getFullYear();
  const refMonth = d.getMonth() + 1;
  if (graduationYear > refYear) return true;
  if (graduationYear < refYear) return false;
  return refMonth < 7;
}

export function getTeacherRiskBadges(
  teacher: {
    isUngraduated: boolean;
    majorCategory: string;
    stage: string;
    onboardDate?: string | null;
    onboardWeeks: number;
    hasCivilServicePlan: boolean | null;
    cohort?: { pointsThreshold?: number } | null;
    assessment?: { gpiRiskLevel: string; gpiStressScore: number | null } | null;
    preService?: { totalPoints: number } | null;
    matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
  },
  roleOrRoles?: RoleKey | RoleKey[],
  allowSensitive?: boolean,
  _defaultThreshold = 50
): Array<{ label: string; severity: "high" | "medium" | "positive"; source?: "tracking" | "fact" }> {
  const rolesList = roleOrRoles
    ? Array.isArray(roleOrRoles)
      ? roleOrRoles
      : [roleOrRoles]
    : [];
  const canSeeSensitive =
    allowSensitive !== undefined
      ? allowSensitive
      : rolesList.length > 0
        ? canViewSensitiveRisk(rolesList)
        : true;
  const effectiveWeeks = resolveDynamicOnboardWeeks(teacher);
  // 旧职前汇总可能来自其他期次，不能用于给个人添加风险标签。

  // 无敏感权限角色（如新师、导师）不展示“高危 / 心理风险 / 分析追踪”敏感标签
  if (!canSeeSensitive) {
    const safeBadges: Array<{
      label: string;
      severity: "high" | "medium" | "positive";
      source?: "tracking" | "fact";
    }> = [];
    if (
      rolesList.includes("mentor") &&
      teacher.stage === "项目试用期" &&
      effectiveWeeks >= 1 &&
      effectiveWeeks <= 6
    ) {
      safeBadges.push({
        label: `接班适应期（第${effectiveWeeks}周）`,
        severity: "medium",
        source: "fact",
      });
    }
    return safeBadges;
  }

  const badges: Array<{
    label: string;
    severity: "high" | "medium" | "positive";
    source?: "tracking" | "fact";
  }> = [];

  // 1. 动态关联来自 /analytics「重点追踪指标」的分析标签
  if (teacher.matchedTrackingBadges && teacher.matchedTrackingBadges.length > 0) {
    for (const m of teacher.matchedTrackingBadges) {
      badges.push({
        label: m.label,
        severity: m.severity,
        source: "tracking",
      });
    }
  }

  // 2. 客观事实与业务制度提醒（不做先入为主的“高危画像”预设）
  if (teacher.assessment && ["高","中"].includes(teacher.assessment.gpiRiskLevel)) {
    badges.push({
      label: `GPI心理风险:${teacher.assessment.gpiRiskLevel}`,
      severity: "high",
      source: "fact",
    });
  }
  if (teacher.isUngraduated) {
    badges.push({ label: "在校未毕业", severity: "medium", source: "fact" });
  }
  if (teacher.stage === "项目试用期" && effectiveWeeks >= 1 && effectiveWeeks <= 6) {
    badges.push({
      label: `入职适应期(第${effectiveWeeks}周)`,
      severity: "medium",
      source: "fact",
    });
  }
  if (teacher.hasCivilServicePlan) {
    badges.push({ label: "有考公/考研意向", severity: "medium", source: "fact" });
  }
  return badges;
}

// ============ 岗前训练营（FY27 笃行·蓄力 P1–P5） ============

export interface OnboardingScheduleDay {
  dayKey: string;
  title: string;
  theme: string;
  dateLabel: string;
  sessions: string[];
}

export const DEFAULT_ONBOARDING_SCHEDULE: OnboardingScheduleDay[] = [
  {
    dayKey: "day1",
    title: "播种·认知入门",
    theme: "理念导入、课程体系通识、导师双选分组",
    dateLabel: "Day1",
    sessions: ["理念导入", "课程体系通识", "导师双选分组"],
  },
  {
    dayKey: "day2",
    title: "破土·教学基础",
    theme: "儿童心理与课堂管控、进门测/出门测规范",
    dateLabel: "Day2",
    sessions: ["儿童心理与课堂管控", "进门测/出门测规范"],
  },
  {
    dayKey: "day3",
    title: "含苞·沟通转化",
    theme: "家校沟通技巧、家长会流程与续班逻辑",
    dateLabel: "Day3",
    sessions: ["家校沟通技巧", "家长会流程与续班逻辑"],
  },
  {
    dayKey: "day4",
    title: "绽放·赛课结营",
    theme: "暑假前3讲 8分钟展课 + 7分钟磨服赛课、积分兑换与结营颁奖",
    dateLabel: "Day4",
    sessions: ["暑假前3讲 8分钟展课 + 7分钟磨服赛课", "积分兑换与结营颁奖"],
  },
];

export interface OnboardingRedemptionItem {
  key: string;
  name: string;
  unitCost: number;
  minEarned: number;
  note: string;
}

export const ONBOARDING_REDEMPTION_CATALOG: OnboardingRedemptionItem[] = [
  { key: "pass_card", name: "PASS 卡（结营必备）", unitCost: 20, minEarned: 0, note: "每期结营必备通行证" },
  { key: "flower_set", name: "纪念耗材·鲜花（套）", unitCost: 20, minEarned: 0, note: "营期教具纪念耗材" },
  { key: "shell", name: "纪念耗材·贝壳（个）", unitCost: 2, minEarned: 0, note: "课堂激励小物件" },
  { key: "leaf", name: "纪念耗材·树叶（个）", unitCost: 2, minEarned: 0, note: "课堂激励小物件" },
  { key: "yue_1v1", name: "圆姐 1v1 指导资格", unitCost: 30, minEarned: 90, note: "累计总分满 90 分方可用 30 分兑换" },
];

export const DEFAULT_REDEMPTION_WINDOWS: string[] = [
  "第一次兑换窗口（Day2晚）",
  "第二次兑换窗口（Day3晚）",
  "第三次兑换窗口（结营前）",
];

export const ONBOARDING_POINT_CATEGORIES = [
  "出勤打卡",
  "作业完成",
  "学习质量",
  "课堂表现与游戏",
  "导师磨课打分",
] as const;

export const ONBOARDING_AWARD_TAGS = ["最佳展课奖", "最佳磨服奖", "最具潜力奖"] as const;

export const WEBHOOK_EVENT_LABELS: Record<string, string> = {
  teaching_alert: "自动亮灯 / 跨权限协助",
  support_ticket: "新师私密适应求助",
  checkin_question: "新师自打卡提问提醒",
  admission_pending: "录用审批（总监/人力/校长）待办",
  admission_retrain: "二培回流待分班提醒",
  preservice_leave: "职前在线请假审批",
  preservice_submission: "职前在线心得提交",
  cross_transfer: "跨项目转岗待接收",
  probation_pending: "转正评估待终审",
  probation_returned: "转正评估退回重评",
  mentor_overdue: "导师超期未交记录催办",
  onboarding_camp: "岗前训练营节点提醒",
};

export function parseWebhookEvents(raw?: string | null): string[] {
  const validKeys = new Set(Object.keys(WEBHOOK_EVENT_LABELS));
  if (!raw) return Object.keys(WEBHOOK_EVENT_LABELS);
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .map((x) => String(x || "").trim())
        .filter((x) => validKeys.has(x));
      return Array.from(new Set(cleaned));
    }
  } catch {
    // ignore
  }
  return Object.keys(WEBHOOK_EVENT_LABELS);
}
