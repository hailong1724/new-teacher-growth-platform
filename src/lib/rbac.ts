import { ROLES, RoleKey } from "./domain";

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
  | "manage_cohorts"
  | "score_preservice"
  | "draw_final_exam"
  | "judge_final_exam"
  | "manage_mentors"
  | "record_mentorship"
  | "manage_metrics"
  | "submit_probation"
  | "approve_probation";

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
  category: "系统治理" | "数据与分析" | "业务操作";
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
    label: "系统规则与项目字典配置",
    description: "维护转正权重、督办天数、积分线与业务项目字典",
    category: "系统治理",
  },
  {
    key: "import_data",
    label: "历史数据批量导入",
    description: "在系统配置页上传 Excel 批量导入离职与考核记录",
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
    label: "候选人建档 / GPI 补录 / 入离职",
    description: "新建候选人、补录 GPI 与 PDF 上传及办理入离职归档",
    category: "业务操作",
  },
  {
    key: "manage_cohorts",
    label: "培训期次创建与结营归档",
    description: "新建职前训练营期次、配置积分线与结营归档",
    category: "业务操作",
  },
  {
    key: "score_preservice",
    label: "职前训练营打分与移交评价",
    description: "维护 Day1-Day3 出勤/任务/视频分、功底测与前 4 周带教重点",
    category: "业务操作",
  },
  {
    key: "draw_final_exam",
    label: "终试抽签与顺位锁定",
    description: "对达线学员执行一次性终试抽签并锁定顺位",
    category: "业务操作",
  },
  {
    key: "judge_final_exam",
    label: "终试评委独立打分",
    description: "作为终试评委提交教学内容/形式/状态评级与优缺点意见",
    category: "业务操作",
  },
  {
    key: "manage_mentors",
    label: "导师库维护与带教分配",
    description: "新增或调整带教导师档案、分配与更换新师导师",
    category: "业务操作",
  },
  {
    key: "record_mentorship",
    label: "记录磨课与督课日志",
    description: "提交新师磨课、线上/线下督课评价与动态预警",
    category: "业务操作",
  },
  {
    key: "manage_metrics",
    label: "维护月度带班与转化数据",
    description: "录入或更新新师月度 S1/S2/L1 学员量、转化率与续班退班率",
    category: "业务操作",
  },
  {
    key: "submit_probation",
    label: "提交试用期带教初评",
    description: "填写导师带教评分与转正推荐意见并提交项目主管审批",
    category: "业务操作",
  },
  {
    key: "approve_probation",
    label: "终试综合拍板与转正终审",
    description: "执行终试录用拍板与试用期转正终审锁定",
    category: "业务操作",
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
  ],
  executive: [
    "view_audit_logs",
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "manage_teachers",
    "manage_cohorts",
    "score_preservice",
    "draw_final_exam",
    "judge_final_exam",
    "manage_mentors",
    "record_mentorship",
    "manage_metrics",
    "submit_probation",
    "approve_probation",
  ],
  hr: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "manage_teachers",
  ],
  training_ops: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "manage_teachers",
    "manage_cohorts",
    "score_preservice",
    "draw_final_exam",
    "judge_final_exam",
  ],
  trainer: ["score_preservice", "judge_final_exam"],
  mentor_supervisor: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "judge_final_exam",
    "manage_mentors",
  ],
  project_supervisor: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "judge_final_exam",
    "manage_metrics",
    "approve_probation",
  ],
  mentor: ["record_mentorship", "manage_metrics", "submit_probation"],
  new_teacher: [],
};

const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSIONS.map((p) => p.key);

export const LOCKED_ON: Partial<Record<RoleKey, PermissionKey[]>> = {
  sys_admin: ["manage_rbac", "manage_users", "manage_config", "view_audit_logs"],
};

export const LOCKED_OFF: Partial<Record<RoleKey, PermissionKey[]>> = {
  executive: ["manage_rbac"],
  hr: ["manage_rbac"],
  training_ops: ["manage_rbac"],
  mentor_supervisor: ["manage_rbac"],
  project_supervisor: ["manage_rbac"],
  trainer: ["manage_rbac", "view_audit_logs"],
  mentor: [
    "manage_rbac",
    "manage_users",
    "manage_config",
    "import_data",
    "view_audit_logs",
    "view_analytics",
    "view_sensitive_gpi",
    "manage_teachers",
    "manage_cohorts",
    "score_preservice",
    "draw_final_exam",
    "judge_final_exam",
    "manage_mentors",
    "approve_probation",
  ],
  new_teacher: [...ALL_PERMISSION_KEYS],
};

export function isPermissionLocked(role: RoleKey, perm: PermissionKey): "on" | "off" | null {
  if (LOCKED_ON[role]?.includes(perm)) return "on";
  if (LOCKED_OFF[role]?.includes(perm)) return "off";
  return null;
}

const VALID_ROLE_KEYS = Object.keys(ROLES) as RoleKey[];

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

  const result = {} as Record<RoleKey, PermissionKey[]>;
  for (const role of VALID_ROLE_KEYS) {
    const base = Array.isArray(rawObj[role])
      ? (rawObj[role] as unknown[]).filter(
          (k): k is PermissionKey =>
            typeof k === "string" && ALL_PERMISSION_KEYS.includes(k as PermissionKey)
        )
      : [...DEFAULT_ROLE_PERMISSIONS[role]];

    const set = new Set<PermissionKey>(base);
    // 兼容旧配置库：如果某角色旧库未配置新增的默认业务权限，且该角色未显式开启其他业务新键，补充新键默认值
    for (const defKey of DEFAULT_ROLE_PERMISSIONS[role]) {
      if (
        [
          "view_audit_logs",
          "manage_cohorts",
          "score_preservice",
          "draw_final_exam",
          "judge_final_exam",
          "record_mentorship",
          "manage_metrics",
          "submit_probation",
        ].includes(defKey) &&
        !(Array.isArray(rawObj[role]) && rawObj[role].some((x) => x === defKey)) &&
        !rawObj[role]
      ) {
        set.add(defKey);
      }
    }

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
