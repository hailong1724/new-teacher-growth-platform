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
  | "unlock_locked_records";

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
  category: "系统治理" | "数据与分析" | "职前与录用审批" | "入职与带教转正";
}

export const PERMISSIONS: PermissionMeta[] = [
  {
    key: "manage_rbac",
    label: "角色与权限矩阵配置",
    description: "设置各角色菜单范围与敏感数据/操作权限开关",
    category: "系统治理",
  },
  {
    key: "manage_users",
    label: "员工账号与密码管理",
    description: "开通员工登录账号、配置多角色与管辖项目、启停用与重置密码",
    category: "系统治理",
  },
  {
    key: "manage_config",
    label: "系统规则与字典配置",
    description: "维护转正权重、二培上限、28+校区/项目/抽签组字典与 Webhook",
    category: "系统治理",
  },
  {
    key: "import_data",
    label: "历史数据批量导入",
    description: "在系统配置页上传 Excel 批量导入候选人、离职与月度转化数据",
    category: "系统治理",
  },
  {
    key: "view_audit_logs",
    label: "查看敏感数据访问与导出审计",
    description: "审计谁在何时查看了 GPI 明细、预览了 PDF 原件或导出了报表",
    category: "系统治理",
  },
  {
    key: "view_analytics",
    label: "查看人才分析与经营总览",
    description: "访问经营看板、自由组合分析与固定追踪指标",
    category: "数据与分析",
  },
  {
    key: "view_sensitive_gpi",
    label: "查看 GPI 心理风险与原件预览",
    description: "查看候选人 GPI 报告原稿、心理风险、PDF 预览与追踪提示",
    category: "数据与分析",
  },
  {
    key: "export_reports",
    label: "导出分析与考核报表 (.xlsx)",
    description: "下载经营分析工作簿与终试汇总 Excel",
    category: "数据与分析",
  },
  {
    key: "manage_teachers",
    label: "候选人建档 / GPI 补录 / 办理入职",
    description: "新建或编辑候选人档案、补录 GPI 与 PDF 上传及办理正式入职",
    category: "职前与录用审批",
  },
  {
    key: "process_churn",
    label: "正式离职归档与账号停用",
    description: "登记正式离职日期与标准化归因并自动停用对应新师账号（主管权责）",
    category: "职前与录用审批",
  },
  {
    key: "handle_support_tickets",
    label: "处理新师保密与匿名求助",
    description: "查看并回复新师发起的适应期保密/匿名工单（严格禁止反查匿名身份）",
    category: "入职与带教转正",
  },
  {
    key: "manage_preservice_templates",
    label: "职前培养方案模板 CRUD",
    description: "新增、修改、停用「标准开营版 / 精简直通版」等职前考核方案模板",
    category: "职前与录用审批",
  },
  {
    key: "manage_cohorts",
    label: "培训期次建班与分班撤回",
    description: "创建与编辑培训班期、待入营/二培批量分班及误拉撤回操作",
    category: "职前与录用审批",
  },
  {
    key: "approve_preservice_exception",
    label: "职前例外特批、退营淘汰与删班",
    description: "审批低分特批进终试、强制退营/淘汰恢复、删空班期及结营归档",
    category: "职前与录用审批",
  },
  {
    key: "score_preservice",
    label: "职前考勤打分、心得与请假审阅",
    description: "维护考勤任务积分、功底测、短板标签、点评心得及审批日常请假",
    category: "职前与录用审批",
  },
  {
    key: "draw_final_exam",
    label: "终试分组抽签、微调与重置",
    description: "按组执行终试抽签、顺位微调以及开考前重置抽签",
    category: "职前与录用审批",
  },
  {
    key: "judge_final_exam",
    label: "终试评委独立打分",
    description: "作为终试评委提交教学内容/形式/状态三维评级与优缺点意见",
    category: "职前与录用审批",
  },
  {
    key: "decide_final_exam",
    label: "Gate 1：培训师终试拍板",
    description: "结合职前与终试整体表现填写评价，拍板 通过 / 二培 / 不通过（一票否决）",
    category: "职前与录用审批",
  },
  {
    key: "approve_admission_director",
    label: "Gate 2：总监录用审批",
    description: "培训师通过后由学部总监二道把关，可一票否决（通过 / 二培 / 不通过）",
    category: "职前与录用审批",
  },
  {
    key: "submit_admission_hr",
    label: "Gate 3：人力待入职核验提交校长",
    description: "人力主管核验待入职资料无误后提交校长终审（可退回补资料）",
    category: "职前与录用审批",
  },
  {
    key: "approve_admission_principal",
    label: "Gate 4：校长最终录用审批",
    description: "校长执行入职前终极一票否决把关（通过 / 二培 / 不通过）",
    category: "职前与录用审批",
  },
  {
    key: "manage_mentors",
    label: "导师库维护、配对催办与协助消灯",
    description: "维护导师档案、分配改派新师导师、超期催办与协助亮灯消灯",
    category: "入职与带教转正",
  },
  {
    key: "manage_onboarding_camp",
    label: "岗前训练营统筹",
    description: "创建/管理岗前训练营、录积分、核销兑换及赛课组织",
    category: "入职与带教转正",
  },
  {
    key: "record_mentorship",
    label: "记录磨课与督课日志",
    description: "提交新师磨课、线上/线下督课评价、回复打卡疑问与轻协助选项",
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
    label: "维护月度带班与客诉数据",
    description: "录入或更新新师月度 S1/S2/L1 学员量、转化率、续班退班率及客诉",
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
    description: "核定授课转化/日常/客诉，执行转正锁定、延期或退回重评",
    category: "入职与带教转正",
  },
  {
    key: "unlock_locked_records",
    label: "已锁定转正单留痕解锁",
    description: "对误锁定的转正评估执行留痕解锁退回重审",
    category: "入职与带教转正",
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
  ],
  principal: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "approve_admission_principal",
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
  ],
  project_manager: [
    "manage_practice",
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "judge_final_exam",
    "manage_metrics",
    "approve_probation",
  ],
  project_supervisor: [
    "manage_practice",
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "judge_final_exam",
    "manage_metrics",
    "approve_probation",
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
  ],
  training_specialist: [
    "view_analytics",
    "view_sensitive_gpi",
    "manage_cohorts",
    "score_preservice",
    "draw_final_exam",
    "manage_onboarding_camp",
  ],
  trainer: [
    "score_preservice",
    "judge_final_exam",
    "decide_final_exam",
  ],
  mentor_supervisor: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "handle_support_tickets",
    "judge_final_exam",
    "manage_mentors",
    "manage_onboarding_camp",
  ],
  // 注：带教导师解开了 judge_final_exam 硬锁，支持按人授权参评；默认收回 manage_metrics 以减轻报表负担
  mentor: [
    "record_mentorship",
    "submit_probation",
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
