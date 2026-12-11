import { ROLES, RoleKey } from "./domain";

export type PermissionKey =
  | "manage_rbac"
  | "manage_users"
  | "manage_config"
  | "import_data"
  | "view_analytics"
  | "view_sensitive_gpi"
  | "export_reports"
  | "manage_teachers"
  | "manage_mentors"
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
    description: "开通员工登录账号、分配角色与重置密码",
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
    key: "view_analytics",
    label: "查看人才分析与经营总览",
    description: "访问经营看板、自由组合分析与固定追踪指标",
    category: "数据与分析",
  },
  {
    key: "view_sensitive_gpi",
    label: "查看 GPI 心理风险与追踪标签",
    description: "查看候选人 GPI 报告原稿、心理风险与关注提示",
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
    description: "新建候选人、在线补录 GPI 测评及办理入离职归档",
    category: "业务操作",
  },
  {
    key: "manage_mentors",
    label: "导师库维护与带教分配",
    description: "新增或调整带教导师档案、分配与更换新师导师",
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
  sys_admin: ["manage_rbac", "manage_users", "manage_config", "import_data", "export_reports"],
  executive: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "manage_teachers",
    "manage_mentors",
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
  ],
  mentor_supervisor: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "manage_mentors",
  ],
  project_supervisor: [
    "view_analytics",
    "view_sensitive_gpi",
    "export_reports",
    "approve_probation",
  ],
  trainer: [],
  mentor: [],
  new_teacher: [],
};

const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSIONS.map((p) => p.key);

export const LOCKED_ON: Partial<Record<RoleKey, PermissionKey[]>> = {
  sys_admin: ["manage_rbac", "manage_users", "manage_config"],
};

export const LOCKED_OFF: Partial<Record<RoleKey, PermissionKey[]>> = {
  executive: ["manage_rbac"],
  hr: ["manage_rbac"],
  training_ops: ["manage_rbac"],
  mentor_supervisor: ["manage_rbac"],
  project_supervisor: ["manage_rbac"],
  trainer: ["manage_rbac"],
  mentor: [
    "manage_rbac",
    "manage_users",
    "manage_config",
    "import_data",
    "view_analytics",
    "view_sensitive_gpi",
    "manage_teachers",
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
    for (const p of LOCKED_ON[role] || []) set.add(p);
    for (const p of LOCKED_OFF[role] || []) set.delete(p);

    result[role] = ALL_PERMISSION_KEYS.filter((k) => set.has(k));
  }
  return result;
}
