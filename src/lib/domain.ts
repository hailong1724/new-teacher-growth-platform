export type RoleKey =
  | "sys_admin"
  | "executive"
  | "project_supervisor"
  | "mentor_supervisor"
  | "mentor"
  | "training_ops"
  | "trainer"
  | "hr"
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
  executive: {
    key: "executive",
    label: "机构管理者",
    shortLabel: "管理者",
    badgeColor: "bg-slate-900 text-white border-slate-800",
  },
  project_supervisor: {
    key: "project_supervisor",
    label: "项目主管",
    shortLabel: "项目主管",
    badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  mentor_supervisor: {
    key: "mentor_supervisor",
    label: "导师管理主管",
    shortLabel: "导师主管",
    badgeColor: "bg-violet-100 text-violet-800 border-violet-200",
  },
  mentor: {
    key: "mentor",
    label: "带教导师",
    shortLabel: "导师",
    badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
  },
  training_ops: {
    key: "training_ops",
    label: "师训运营",
    shortLabel: "师训",
    badgeColor: "bg-teal-100 text-teal-800 border-teal-200",
  },
  trainer: {
    key: "trainer",
    label: "业务培训师",
    shortLabel: "培训师",
    badgeColor: "bg-sky-100 text-sky-800 border-sky-200",
  },
  hr: {
    key: "hr",
    label: "人力 HRBP",
    shortLabel: "人力",
    badgeColor: "bg-rose-100 text-rose-800 border-rose-200",
  },
  new_teacher: {
    key: "new_teacher",
    label: "新教师",
    shortLabel: "新教师",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export const PROJECTS = [
  "双语故事",
  "宝贝素养",
  "宝贝素质全能",
  "人文素质全能",
  "科学素质全能",
  "双语一对一",
] as const;

export const STAGES = [
  "待入营",
  "职前培训中",
  "职前淘汰",
  "待入职",
  "项目试用期",
  "独立阶段",
  "短期离职",
] as const;

export type RubricLevel = "优秀" | "合格" | "不合格";

/**
 * 敏感信息（GPI 心理风险、高危短离画像标签）权限：
 * 仅人力、师训、导师主管、项目主管、机构管理者可见；
 * 新师绝对不可见，带教导师仅看具体带教建议，不贴“短离高危”标签。
 */
export function canViewSensitiveRisk(role: RoleKey): boolean {
  return [
    "hr",
    "training_ops",
    "mentor_supervisor",
    "project_supervisor",
    "executive",
  ].includes(role);
}

export function evaluateFinalExamRule(
  content: string,
  form: string,
  state: string
): { passed: boolean; reason: string } {
  const levels = [content, form, state];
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

export function getDefaultHomePath(role: RoleKey): string {
  if (role === "sys_admin") return "/settings/rbac";
  if (role === "new_teacher") return "/my-growth";
  if (role === "mentor") return "/mentor";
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
    onboardWeeks: number;
    hasCivilServicePlan: boolean;
    assessment?: { gpiRiskLevel: string; gpiStressScore: number } | null;
    preService?: { totalPoints: number } | null;
    matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
  },
  role?: RoleKey,
  allowSensitive?: boolean
): Array<{ label: string; severity: "high" | "medium" | "positive"; source?: "tracking" | "fact" }> {
  const canSeeSensitive = allowSensitive !== undefined ? allowSensitive : role ? canViewSensitiveRisk(role) : true;
  // 无敏感权限角色（如新师、导师）不展示“高危 / 心理风险 / 分析追踪”敏感标签
  if (!canSeeSensitive) {
    const safeBadges: Array<{
      label: string;
      severity: "high" | "medium" | "positive";
      source?: "tracking" | "fact";
    }> = [];
    if (
      role === "mentor" &&
      teacher.stage === "项目试用期" &&
      teacher.onboardWeeks >= 1 &&
      teacher.onboardWeeks <= 6
    ) {
      safeBadges.push({
        label: `接班适应期（第${teacher.onboardWeeks}周）`,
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
  if (teacher.assessment && teacher.assessment.gpiRiskLevel !== "低") {
    badges.push({
      label: `GPI心理风险:${teacher.assessment.gpiRiskLevel}`,
      severity: "high",
      source: "fact",
    });
  }
  if (teacher.preService && teacher.preService.totalPoints < 50) {
    badges.push({
      label: `积分不足50(${teacher.preService.totalPoints}分)`,
      severity: "high",
      source: "fact",
    });
  }
  if (teacher.isUngraduated) {
    badges.push({ label: "在校未毕业", severity: "medium", source: "fact" });
  }
  if (
    teacher.stage === "项目试用期" &&
    teacher.onboardWeeks >= 1 &&
    teacher.onboardWeeks <= 6
  ) {
    badges.push({
      label: `入职适应期(第${teacher.onboardWeeks}周)`,
      severity: "medium",
      source: "fact",
    });
  }
  if (teacher.hasCivilServicePlan) {
    badges.push({ label: "有考公/考研意向", severity: "medium", source: "fact" });
  }
  return badges;
}
