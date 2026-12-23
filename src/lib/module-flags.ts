export type PlatformMode = "full" | "lightweight";

export interface ModuleFlags {
  mode: PlatformMode;
  /** 岗前训练营与积分 */
  onboardingCamp: boolean;
  /** 保密求助处理台 */
  supportDesk: boolean;
  /** 入职初期关怀卡 */
  adaptationCheck: boolean;
  /** 终试初判指定等进阶管控 */
  advancedGovernance: boolean;
  /** 新师端聚焦成长看板 */
  focusedNewTeacherMode: boolean;
  /** 阶段评估与转正审批页签（默认收起） */
  probationReview: boolean;
}

export const DEFAULT_MODULE_FLAGS: ModuleFlags = {
  mode: "full",
  onboardingCamp: true,
  supportDesk: true,
  adaptationCheck: true,
  advancedGovernance: true,
  focusedNewTeacherMode: false,
  probationReview: false,
};

export const LIGHTWEIGHT_MODULE_FLAGS: ModuleFlags = {
  mode: "lightweight",
  onboardingCamp: false,
  supportDesk: false,
  adaptationCheck: false,
  advancedGovernance: false,
  focusedNewTeacherMode: true,
  probationReview: false,
};

const BOOLEAN_FLAG_KEYS = [
  "onboardingCamp",
  "supportDesk",
  "adaptationCheck",
  "advancedGovernance",
  "focusedNewTeacherMode",
  "probationReview",
] as const;

/** 读取已保存的模块开关；内容缺失或损坏时回退到完整模式，保持旧数据可用。 */
export function parseModuleFlags(raw?: string | null): ModuleFlags {
  if (!raw) return { ...DEFAULT_MODULE_FLAGS };
  try {
    return normalizeModuleFlags(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_MODULE_FLAGS };
  }
}

/** 按运行模式返回一组推荐开关，调用方可以在此基础上继续微调。 */
export function applyModuleMode(mode: PlatformMode): ModuleFlags {
  return mode === "lightweight"
    ? { ...LIGHTWEIGHT_MODULE_FLAGS }
    : { ...DEFAULT_MODULE_FLAGS };
}

/** 校验任意输入，只接受受支持的运行模式和明确的布尔开关。 */
export function normalizeModuleFlags(input: unknown): ModuleFlags {
  const source =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const mode: PlatformMode =
    source.mode === "lightweight" || source.mode === "full"
      ? source.mode
      : DEFAULT_MODULE_FLAGS.mode;
  const flags = applyModuleMode(mode);
  for (const key of BOOLEAN_FLAG_KEYS) {
    if (typeof source[key] === "boolean") flags[key] = source[key];
  }
  return flags;
}
