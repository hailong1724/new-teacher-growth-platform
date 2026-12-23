import { LEGACY_ROLE_ALIAS, ROLES, RoleKey } from "./domain";

export type PermissionKey =
  | "manage_rbac"
  | "manage_users"
  | "manage_config"
  | "import_data"
  | "view_audit_logs"
  | "view_analytics"
  | "view_sensitive_gpi"
  | "export_reports"
  | "manage_teachers"
  | "process_churn"
  | "handle_support_tickets"
  | "manage_preservice_templates"
  | "manage_cohorts"
  | "approve_preservice_exception"
  | "score_preservice"
  | "draw_final_exam"
  | "judge_final_exam"
  | "decide_final_exam"
  | "approve_admission_director"
  | "submit_admission_hr"
  | "approve_admission_principal"
  | "manage_mentors"
  | "manage_onboarding_camp"
  | "record_mentorship"
  | "manage_practice"
  | "manage_metrics"
  | "submit_probation"
  | "approve_probation"
  | "unlock_locked_records"
  | "import_rehearsal_delegate"
  | "import_quality_inspection"
  | "view_quality_inspection_detail"
  | "manage_rubric_templates";

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
  category: "系统治理" | "数据与分析" | "职前与录用审批" | "入职与带教转正";
}

export const PERMISSIONS: PermissionMeta[] = [
  {
    key: "manage_rbac",
    label: "角色与权限范围配置",
    description: "设置各岗位角色可查看的资料范围与操作开关",
    category: "系统治理",
  },
  {
    key: "manage_users",
    label: "员工账号与密码管理",
    description: "开通员工登录账号、配置岗位与负责项目、停启用与重置密码",
    category: "系统治理",
  },
  {
    key: "manage_config",
    label: "业务规则与提醒设置",
    description: "维护转正权重、再次培训上限、校区/项目选项及群通知提醒",
    category: "系统治理",
  },
  {
    key: "import_data",
    label: "历史数据批量导入",
    description: "批量导入全量往期候选人、离职记录与月度转化表",
    category: "系统治理",
  },
  {
    key: "view_audit_logs",
    label: "查看隐私资料访问记录",
    description: "查询测评原件预览、敏感信息访问与报表导出记录",
    category: "系统治理",
  },
  {
    key: "view_analytics",
    label: "查看人才分析与经营总览",
    description: "访问经营看板、自由条件分析与固定追踪指标",
    category: "数据与分析",
  },
  {
    key: "view_sensitive_gpi",
    label: "查看北森性格测评与原件预览",
    description: "查看候选人性格适应测评、沟通参考、PDF 原件预览与追踪提示",
    category: "数据与分析",
  },
  {
    key: "export_reports",
    label: "导出分析与考核报表",
    description: "下载经营分析工作簿与终试汇总表格",
    category: "数据与分析",
  },
  {
    key: "manage_teachers",
    label: "候选人建档、补录与办理入职",
    description: "新建或编辑候选人档案、上传测评原件及办理正式入职",
    category: "职前与录用审批",
  },
  {
    key: "process_churn",
    label: "离职归档与账号停用",
    description: "登记正式离职日期与原因，并同步停用对应新师账号",
    category: "职前与录用审批",
  },
  {
    key: "handle_support_tickets",
    label: "处理新师保密与匿名求助",
    description: "查看并回复新师发起的适应期保密或匿名求助（严格禁止反查匿名身份）",
    category: "入职与带教转正",
  },
  {
    key: "manage_preservice_templates",
    label: "职前培养方案管理",
    description: "新增、修改或停用「标准开营版 / 精简直通版」等职前考核方案",
    category: "职前与录用审批",
  },
  {
    key: "manage_cohorts",
    label: "培训期次建班与分班调整",
    description: "创建与编辑培训班期、待入营/二培批量分班及误操作撤回",
    category: "职前与录用审批",
  },
  {
    key: "approve_preservice_exception",
    label: "职前特批、退营与结营管理",
    description: "审批低分特批进终试、退营、恢复未通过档案、删空班期及结营归档",
    category: "职前与录用审批",
  },
  {
    key: "score_preservice",
    label: "职前考勤积分、心得与请假审阅",
    description: "维护考勤任务积分、学科功底测试、带教重点标签、点评心得及审批请假",
    category: "职前与录用审批",
  },
  {
    key: "draw_final_exam",
    label: "终试分组抽签与评分导入",
    description: "按组执行终试抽签、顺位调整、导入抽签与评委表及开考前重置",
    category: "职前与录用审批",
  },
  {
    key: "judge_final_exam",
    label: "终试评委独立打分",
    description: "作为终试评委提交教学内容/形式/状态三维评级与优缺点评语",
    category: "职前与录用审批",
  },
  {
    key: "decide_final_exam",
    label: "终试结果确认（培训师环节）",
    description: "结合职前与终试整体表现填写评价，决定通过、再次培训或暂不录用",
    category: "职前与录用审批",
  },
  {
    key: "approve_admission_director",
    label: "总监录用审批",
    description: "培训师确认通过后，由学部总监复核录用结果（通过 / 再次培训 / 暂不录用）",
    category: "职前与录用审批",
  },
  {
    key: "submit_admission_hr",
    label: "人力待入职核验提交",
    description: "人力主管核验待入职资料无误后提交校长终审，或退回补充资料",
    category: "职前与录用审批",
  },
  {
    key: "approve_admission_principal",
    label: "校长最终录用审批",
    description: "校长在入职前最终确认录用结果（通过 / 再次培训 / 暂不录用）",
    category: "职前与录用审批",
  },
  {
    key: "manage_mentors",
    label: "导师团队维护与带教配对",
    description: "维护导师档案、分配或改派新师导师，以及跟进协同支持提醒",
    category: "入职与带教转正",
  },
  {
    key: "manage_onboarding_camp",
    label: "岗前训练营统筹",
    description: "创建与管理岗前训练营、记录积分兑换及赛课组织",
    category: "入职与带教转正",
  },
  {
    key: "record_mentorship",
    label: "记录磨课与督课日志",
    description: "提交新师磨课、线上/线下督课评价、回复打卡疑问与选择协同支持",
    category: "入职与带教转正",
  },
  {
    key: "manage_practice",
    label: "确认上岗与安排支持",
    description: "项目主管或经理在管辖项目内记录实际上岗、安排支持和复查",
    category: "入职与带教转正",
  },
  {
    key: "manage_metrics",
    label: "维护与导入月度带班数据",
    description: "录入或导入新师月度在班学员量、转化率、续班退班率及客诉",
    category: "入职与带教转正",
  },
  {
    key: "submit_probation",
    label: "提交试用期带教初评",
    description: "填写导师带教评分与转正推荐意见并提交项目主管审批",
    category: "入职与带教转正",
  },
  {
    key: "approve_probation",
    label: "试用期转正终审与复核",
    description: "核定授课转化、日常表现与客诉，执行转正锁定、延期或退回重评",
    category: "入职与带教转正",
  },
  {
    key: "unlock_locked_records",
    label: "重新开放已锁定转正单",
    description: "对误锁定的转正评估重新开放并退回重审",
    category: "入职与带教转正",
  },
  {
    key: "import_rehearsal_delegate",
    label: "导入批磨课互评表",
    description: "上传并预览集体批磨课互评表（仅限本人带教或管辖项目范围内）",
    category: "入职与带教转正",
  },
  {
    key: "import_quality_inspection",
    label: "导入课检与家长会评分表",
    description: "上传多评委课检或家长会课检工作簿并推送导师反馈摘要",
    category: "入职与带教转正",
  },
  {
    key: "view_quality_inspection_detail",
    label: "查看课检原始明细",
    description: "查看多评委课检原始分项与评语（对新师隐藏，仅内部可见）",
    category: "入职与带教转正",
  },
  {
    key: "manage_rubric_templates",
    label: "维护评分模板与分档线",
    description: "新建或发布磨课、课检评分模板版本及项目默认绑定",
    category: "系统治理",
  },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleKey, PermissionKey[]> = {
  sys_admin: [
    "manage_rbac",
    "manage_users",
    "manage_config",
    "import_data",
    "view_audit_logs",
    "export_reports",
    "unlock_locked_records",
    "manage_onboarding_camp",
    "manage_rubric_templates",
  ],
  principal: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "approve_admission_principal",
    "view_quality_inspection_detail",
  ],
  director: [
    "view_audit_logs",
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "manage_teachers",
    "process_churn",
    "handle_support_tickets",
    "manage_preservice_templates",
    "manage_cohorts",
    "approve_preservice_exception",
    "score_preservice",
    "draw_final_exam",
    "judge_final_exam",
    "decide_final_exam",
    "approve_admission_director",
    "manage_mentors",
    "manage_metrics",
    "submit_probation",
    "approve_probation",
    "unlock_locked_records",
    "manage_onboarding_camp",
    "import_rehearsal_delegate",
    "import_quality_inspection",
    "view_quality_inspection_detail",
    "manage_rubric_templates",
  ],
  teaching_center_mgr: [
    "view_audit_logs",
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "handle_support_tickets",
    "manage_preservice_templates",
    "manage_cohorts",
    "approve_preservice_exception",
    "score_preservice",
    "draw_final_exam",
    "judge_final_exam",
    "manage_mentors",
    "approve_probation",
    "unlock_locked_records",
    "manage_onboarding_camp",
    "import_rehearsal_delegate",
    "import_quality_inspection",
    "view_quality_inspection_detail",
    "manage_rubric_templates",
  ],
  project_manager: [
    "manage_practice",
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "judge_final_exam",
    "manage_metrics",
    "approve_probation",
    "import_rehearsal_delegate",
    "import_quality_inspection",
    "view_quality_inspection_detail",
  ],
  project_supervisor: [
    "manage_practice",
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "judge_final_exam",
    "manage_metrics",
    "approve_probation",
    "import_rehearsal_delegate",
    "view_quality_inspection_detail",
  ],
  hr_lead: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "manage_teachers",
    "process_churn",
    "handle_support_tickets",
    "submit_admission_hr",
  ],
  hr_specialist: [
    "view_analytics",
    "view_sensitive_gpi",
    "manage_teachers",
  ],
  training_lead: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "manage_teachers",
    "manage_preservice_templates",
    "manage_cohorts",
    "approve_preservice_exception",
    "score_preservice",
    "draw_final_exam",
    "judge_final_exam",
    "manage_onboarding_camp",
    "import_rehearsal_delegate",
    "import_quality_inspection",
    "view_quality_inspection_detail",
    "manage_rubric_templates",
  ],
  training_specialist: [
    "view_analytics",
    "view_sensitive_gpi",
    "manage_cohorts",
    "score_preservice",
    "draw_final_exam",
    "manage_onboarding_camp",
    "import_quality_inspection",
    "view_quality_inspection_detail",
  ],
  trainer: [
    "score_preservice",
    "judge_final_exam",
    "decide_final_exam",
    "view_quality_inspection_detail",
  ],
  mentor_supervisor: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "handle_support_tickets",
    "judge_final_exam",
    "manage_mentors",
    "manage_onboarding_camp",
    "import_rehearsal_delegate",
    "import_quality_inspection",
    "view_quality_inspection_detail",
  ],
  // 注：带教导师解开了 judge_final_exam 硬锁，支持按人授权参评；默认收回 manage_metrics 以减轻报表负担
  mentor: [
    "record_mentorship",
    "submit_probation",
    "import_rehearsal_delegate",
  ],
  new_teacher: [],
};

export const IMPORT_PERMISSIONS = {
  candidates: "manage_teachers",
  metrics: "manage_metrics",
  churn: "manage_teachers",
  draw: "draw_final_exam",
  judge: "draw_final_exam",
} as const satisfies Record<string, PermissionKey>;

export type ImportKind = keyof typeof IMPORT_PERMISSIONS;

export function isImportKind(value: unknown): value is ImportKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(IMPORT_PERMISSIONS, value);
}

export function allowedImportKinds(can: (permission: PermissionKey) => boolean): ImportKind[] {
  return (Object.keys(IMPORT_PERMISSIONS) as ImportKind[]).filter(
    kind => can("import_data") || can(IMPORT_PERMISSIONS[kind])
  );
}

export function canRequestActivation(can: (permission: PermissionKey) => boolean): boolean {
  return can("manage_users") || can("manage_teachers") || can("manage_cohorts");
}

export function canIssueActivation(
  user: { permissions: PermissionKey[] },
  targetRoles: string[]
): boolean {
  return canRequestActivation(permission => user.permissions.includes(permission)) &&
    targetRoles.includes("new_teacher") &&
    (user.permissions.includes("manage_users") || targetRoles.length === 1);
}

const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSIONS.map((p) => p.key);

export const LOCKED_ON: Partial<Record<RoleKey, PermissionKey[]>> = {
  sys_admin: ["manage_rbac", "manage_users", "manage_config", "view_audit_logs"],
};

export const LOCKED_OFF: Partial<Record<RoleKey, PermissionKey[]>> = {
  principal: ["manage_rbac"],
  director: ["manage_rbac"],
  teaching_center_mgr: ["manage_rbac"],
  project_manager: ["manage_rbac"],
  project_supervisor: ["manage_rbac"],
  hr_lead: ["manage_rbac"],
  hr_specialist: ["manage_rbac", "manage_users", "process_churn", "handle_support_tickets"],
  training_lead: ["manage_rbac"],
  training_specialist: ["manage_rbac", "manage_users", "approve_preservice_exception", "manage_preservice_templates"],
  trainer: ["manage_rbac", "view_audit_logs"],
  mentor_supervisor: ["manage_rbac"],
  // 导师绝对禁止访问系统配置、GPI、分析及离职流程；但解除了 judge_final_exam 锁定，可按需开启
  mentor: [
    "manage_rbac",
    "manage_users",
    "manage_config",
    "import_data",
    "view_audit_logs",
    "view_analytics",
    "view_sensitive_gpi",
    "manage_teachers",
    "process_churn",
    "handle_support_tickets",
    "manage_preservice_templates",
    "manage_cohorts",
    "approve_preservice_exception",
    "score_preservice",
    "draw_final_exam",
    "decide_final_exam",
    "approve_admission_director",
    "submit_admission_hr",
    "approve_admission_principal",
    "manage_mentors",
    "approve_probation",
    "unlock_locked_records",
    "manage_onboarding_camp",
    "manage_metrics",
    "import_quality_inspection",
    "view_quality_inspection_detail",
    "manage_rubric_templates",
  ],
  new_teacher: [...ALL_PERMISSION_KEYS],
};

export function isPermissionLocked(role: RoleKey, perm: PermissionKey): "on" | "off" | null {
  if (LOCKED_ON[role]?.includes(perm)) return "on";
  if (LOCKED_OFF[role]?.includes(perm)) return "off";
  return null;
}

const VALID_ROLE_KEYS = Object.keys(ROLES) as RoleKey[];
for (const role of VALID_ROLE_KEYS) {
  if (role !== "project_manager" && role !== "project_supervisor" && role !== "new_teacher") {
    (LOCKED_OFF[role] ??= []).push("manage_practice");
  }
}

export function parseRolePermissions(jsonStr?: string | null): Record<RoleKey, PermissionKey[]> {
  let rawObj: Record<string, unknown> = {};
  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        rawObj = parsed as Record<string, unknown>;
      }
    } catch {
      rawObj = {};
    }
  }

  // 兼容旧配置键别名迁移（executive -> director, hr -> hr_lead, training_ops -> training_lead）
  for (const [legacyKey, targetRole] of Object.entries(LEGACY_ROLE_ALIAS)) {
    if (rawObj[legacyKey] && !rawObj[targetRole]) {
      rawObj[targetRole] = rawObj[legacyKey];
    }
  }

  const result = {} as Record<RoleKey, PermissionKey[]>;
  for (const role of VALID_ROLE_KEYS) {
    const base = Array.isArray(rawObj[role])
      ? (rawObj[role] as unknown[]).filter(
          (k): k is PermissionKey =>
            typeof k === "string" && ALL_PERMISSION_KEYS.includes(k as PermissionKey)
        )
      : [...DEFAULT_ROLE_PERMISSIONS[role]];

    const set = new Set<PermissionKey>(base);
    for (const p of LOCKED_ON[role] || []) set.add(p);
    for (const p of LOCKED_OFF[role] || []) set.delete(p);

    result[role] = ALL_PERMISSION_KEYS.filter((k) => set.has(k));
  }
  return result;
}

/**
 * 计算多角色用户合并后的有效权限集合（取并集）。
 */
export function computeEffectivePermissions(
  roles: RoleKey[],
  matrix: Record<RoleKey, PermissionKey[]>
): PermissionKey[] {
  const set = new Set<PermissionKey>();
  for (const r of roles) {
    for (const perm of matrix[r] || []) {
      set.add(perm);
    }
  }
  return ALL_PERMISSION_KEYS.filter((k) => set.has(k));
}
