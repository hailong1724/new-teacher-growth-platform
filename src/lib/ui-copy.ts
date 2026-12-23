import { ROLES, type RoleKey } from "./domain";

const TEACHER_STAGE_LABELS: Record<string, string> = {
  待入营: "等待入营",
  职前培训中: "职前成长营进行中",
  二培待分班: "等待安排新一轮培训",
  待总监审批: "入职审核进行中",
  待人力核验: "入职审核进行中",
  待校长终审: "入职审核进行中",
  待入职: "准备入职",
  岗前培训中: "岗前成长营进行中",
  项目试用期: "带教成长期",
  独立阶段: "独立授课阶段",
  职前淘汰: "本轮培训已结束",
  试用期淘汰: "试用期已结束",
  短期离职: "已离职",
  常规离职: "已离职",
};

const STAFF_STAGE_LABELS: Record<string, string> = {
  职前淘汰: "职前未通过",
  试用期淘汰: "试用期未通过",
};

/**
 * 将数据库存储的阶段名称映射为更温暖、直观的界面展示文案；
 * 不改变筛选值、请求参数或数据库原始枚举。
 */
export function displayStageLabel(
  stage: string,
  audience: "teacher" | "staff" = "staff"
): string {
  const raw = (stage || "").trim();
  if (!raw) return "状态待更新";
  if (audience === "teacher") {
    return TEACHER_STAGE_LABELS[raw] || raw;
  }
  return STAFF_STAGE_LABELS[raw] || raw;
}

const ROLE_DISPLAY_ALIASES: Record<string, string> = {
  executive: "素养智学部总监",
  hr: "人力招聘主管",
  training_ops: "新师培训主管",
  hr_verify: "人力核验",
};

/**
 * 将内部角色英文键名映射为自然中文岗位称呼。
 */
export function displayRoleLabel(roleKey?: string | null): string {
  const key = (roleKey || "").trim();
  if (!key) return "团队成员";
  if (key in ROLES) {
    return ROLES[key as RoleKey].label;
  }
  return ROLE_DISPLAY_ALIASES[key] || key;
}

/**
 * 温和展示列表或卡片上的提示标签（如将“GPI心理风险:高”转为暖心关注提示），
 * 不改变底层统计或风险判断逻辑。
 */
export function displayRiskBadgeLabel(label: string): string {
  const raw = (label || "").trim();
  if (raw === "GPI心理风险:高") return "情绪与适应需重点关注";
  if (raw === "GPI心理风险:中") return "情绪与适应需关注";
  if (raw.startsWith("GPI心理风险:")) {
    return `适应状态关注：${raw.slice("GPI心理风险:".length).trim()}`;
  }
  return raw;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  review_identity: "核对参训人员身份",
  camp_correction: "岗前营记录更正",
  camp_attendance: "岗前营出勤登记与更正",
  view_gpi: "查看测评详情",
  preview_gpi_pdf: "在线预览测评报告",
  download_gpi_pdf: "下载测评报告",
  export_excel: "导出报表",
  export_analytics: "导出经营分析报表",
  export_final_exam: "导出终试评委汇总表",
  export_preservice: "导出职前训练营成绩表",
  export_teachers: "导出新师档案名单",
  unlock_probation: "重新开放转正审批",
  delete_metrics: "删除月度记录",
  delete_mentorship_log: "删除带教记录",
  delete_teacher: "删除未入职档案",
  revoke_churn: "撤销离职登记",
  update_churn: "更正离职信息",
  export_eval_brief: "打印/导出内部综合评估简报",
  update_eval_extras: "更新 AI 面试与视频审核记录",
};

/**
 * 将审计与隐私查看动作英文键映射为易懂的中文说明。
 */
export function displayAuditActionLabel(action: string): string {
  const key = (action || "").trim();
  return AUDIT_ACTION_LABELS[key] || "系统操作记录";
}

const GROWTH_TIER_LABELS: Record<string, string> = {
  "1": "起步探索",
  "2": "稳步进阶",
  "3": "流畅驾驭",
  "4": "示范标杆",
};

/**
 * 将成长层级数值映射为温和的成长阶段名称，仅用于展示层，不改变底层数值。
 */
export function displayGrowthTierLabel(tier: string | number | null | undefined): string {
  const raw = String(tier ?? "").trim();
  if (!raw) return "待评估";
  return GROWTH_TIER_LABELS[raw] || raw;
}

const INSPECTION_CONCLUSION_LABELS: Record<string, string> = {
  "通过": "通过",
  "待复检": "待复检",
  "暂未通过": "暂未通过",
  "不通过": "暂未通过",
  "未通过": "暂未通过",
  "请假": "请假",
  "缺席": "请假",
  pass: "通过",
  passed: "通过",
  recheck: "待复检",
  pending_recheck: "待复检",
  fail: "暂未通过",
  failed: "暂未通过",
  not_passed: "暂未通过",
  leave: "请假",
  absent: "请假",
};

/**
 * 将课检结论统一为温和中性的四档展示文案。
 */
export function displayInspectionConclusionLabel(val: string | null | undefined): string {
  const raw = String(val ?? "").trim();
  if (!raw) return "待确认";
  return INSPECTION_CONCLUSION_LABELS[raw] || raw;
}

const INSPECTION_ROW_STATUS_LABELS: Record<string, string> = {
  scored: "完整评分",
  partial_scored: "分项未填齐",
  comment_only: "仅文字反馈",
  absent: "请假/缺席",
};

/**
 * 将课检记录行状态映射为易懂的中文说明。
 */
export function displayInspectionRowStatusLabel(status: string | null | undefined): string {
  const raw = String(status ?? "").trim();
  if (!raw) return "待确认";
  return INSPECTION_ROW_STATUS_LABELS[raw] || raw;
}

const RUBRIC_SCENE_LABELS: Record<string, string> = {
  rehearsal: "日常磨课",
  inspection: "综合课检",
  parent_meeting: "家长会课检",
};

/**
 * 将评分模板场景英文键名映射为自然中文场景名称。
 */
export function displayRubricSceneLabel(scene: string | null | undefined): string {
  const raw = String(scene ?? "").trim();
  if (!raw) return "未设置场景";
  return RUBRIC_SCENE_LABELS[raw] || raw;
}

const QUALITY_SOURCE_LABELS: Record<string, string> = {
  imported: "表格导入",
  manual: "人工登记",
  rule: "规则生成",
};

/**
 * 将教学优质来源英文键名映射为易懂的中文来源说明。
 */
export function displayQualitySourceLabel(src: string | null | undefined): string {
  const raw = String(src ?? "").trim();
  if (!raw) return "未标注";
  return QUALITY_SOURCE_LABELS[raw] || raw;
}
