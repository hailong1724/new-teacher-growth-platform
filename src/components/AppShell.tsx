"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Bell,
  Check,
  CheckCheck,
  LayoutDashboard,
  Users,
  ClipboardCheck,
  Award,
  HeartHandshake,
  Sparkles,
  BarChart3,
  CircleAlert,
  TriangleAlert,
  Info,
  ChevronDown,
  ChevronRight,
  LogOut,
  UserCog,
  Menu,
  X,
  Settings,
  Flame,
  KeyRound,
  Sliders,
  Database,
  FileSearch,
  Lock,
  ShieldCheck,
  LifeBuoy,
  FolderKanban,
  ClipboardList,
} from "lucide-react";
import { useAuth, AuthUser } from "./AuthContext";
import { ProjectScopeProvider, useProjectScope } from "./ProjectScopeContext";
import { ListVisits } from "./dashboard/ListVisit";
import { reopenWorkItem } from "./useWorkItemNavigation";
import {
  activeNavHref,
  homeNavLabel,
  notificationIndicator,
  splitNavByRolePriority,
} from "@/lib/shell-navigation";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { PermissionKey } from "@/lib/rbac";
import { PROJECTS, ROLES, RoleKey, WORKBENCH_ROLES } from "@/lib/domain";
import { getProjectToneIndex } from "@/lib/project-cohort";
import { CampusMark } from "./ui/Illustrations";
import { EmptyState, InfoTip, StatusBadge } from "./ui/Primitives";
import { ModalPortal } from "./ui/MotionPrimitives";
import { ProjectBadge } from "./ui/ScopeBadges";
import { DEFAULT_MODULE_FLAGS, normalizeModuleFlags, type ModuleFlags } from "@/lib/module-flags";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isVisible: (
    user: AuthUser,
    can: (perm: PermissionKey) => boolean,
    hasRole: (...roles: RoleKey[]) => boolean,
    moduleFlags: ModuleFlags
  ) => boolean;
}

interface SettingsSubItem {
  href: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: PermissionKey;
  isVisible?: (can: (permission: PermissionKey) => boolean) => boolean;
}

const SETTINGS_SUB_ITEMS: SettingsSubItem[] = [
  {
    href: "/settings/users",
    label: "员工账号与权限",
    icon: KeyRound,
    permission: "manage_users",
    isVisible: can => can("manage_users") || can("manage_rbac"),
  },
  {
    href: "/settings/rules",
    label: "业务规则与提醒",
    icon: Sliders,
    permission: "manage_config",
  },
  {
    href: "/settings/rubrics",
    label: "评分模板",
    hint: "维护日常磨课、家长会课检与综合课检的评分项目与版本。",
    icon: ClipboardList,
    permission: "manage_rubric_templates",
  },
  {
    href: "/settings/audit",
    label: "隐私查看记录",
    icon: FileSearch,
    permission: "view_audit_logs",
  },
  {
    href: "/settings/import",
    label: "历史数据批量导入",
    hint: "仅用于冷启动或历史整批补录；日常导入请直接在新师档案、职前训练营、终试考核、导师管理页操作。",
    icon: Database,
    permission: "import_data",
  },
];

/** 业务流主导航顺序（供导航渲染与测试静态校验）。 */
export const NAV_ORDER = [
  "/",
  "/preservice",
  "/final-exam",
  "/admissions",
  "/onboarding-camp",
  "/mentors",
  "/mentor",
  "/teachers",
  "/inspections",
  "/analytics",
  "/support",
  "/my-growth",
] as const;

/** 各角色默认聚焦的核心工作权重（按角色日常高频顺序排列），其余可见项展开在「关联协查」。 */
export const ROLE_PRIMARY_NAV: Record<RoleKey, readonly string[]> = {
  principal: ["/", "/admissions", "/analytics"],
  director: ["/", "/preservice", "/mentors", "/teachers", "/analytics"],
  teaching_center_mgr: ["/", "/preservice", "/mentors", "/teachers", "/analytics"],
  training_lead: ["/", "/preservice", "/final-exam"],
  training_specialist: ["/", "/preservice", "/final-exam"],
  trainer: ["/", "/preservice", "/final-exam"],
  mentor_supervisor: ["/", "/mentors", "/teachers", "/support"],
  project_manager: ["/", "/mentors", "/teachers", "/final-exam"],
  project_supervisor: ["/", "/mentors", "/teachers", "/final-exam"],
  hr_lead: ["/", "/admissions", "/teachers", "/analytics"],
  hr_specialist: ["/", "/admissions", "/teachers"],
  mentor: ["/mentor"],
  new_teacher: ["/my-growth"],
  sys_admin: ["/", "/teachers"],
};

const PRE_ONBOARD_STAGES = new Set([
  "待入营", "职前培训中", "二培待分班", "待总监审批", "待人力核验", "待校长终审", "职前淘汰",
]);
const CAMP_ROLES = WORKBENCH_ROLES.filter(
  role => role !== "principal" && role !== "hr_specialist" && role !== "hr_lead"
);

const BEIJING_TIME_FORMAT = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatBeijingTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16).replace("T", " ");
  return BEIJING_TIME_FORMAT.format(date).replace(/\//g, "-").replace(/(\s)24:/, "$100:");
}

const EMPTY_PWD_FORM = { oldPassword: "", newPassword: "", confirmPassword: "" };

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "新师数据看板",
    icon: LayoutDashboard,
    isVisible: (_u, _can, hasRole) => hasRole(...WORKBENCH_ROLES),
  },
  {
    href: "/preservice",
    label: "职前培训",
    icon: ClipboardCheck,
    isVisible: (_u, can, hasRole) =>
      can("score_preservice") ||
      can("manage_cohorts") ||
      can("manage_preservice_templates") ||
      hasRole("director", "teaching_center_mgr", "training_lead", "training_specialist", "trainer", "hr_lead", "hr_specialist"),
  },
  {
    href: "/final-exam",
    label: "终试考核",
    icon: Award,
    isVisible: (_u, can, hasRole) =>
      can("judge_final_exam") ||
      can("draw_final_exam") ||
      can("decide_final_exam") ||
      hasRole("director", "teaching_center_mgr", "project_manager", "project_supervisor", "mentor_supervisor", "training_lead", "training_specialist", "trainer"),
  },
  {
    href: "/admissions",
    label: "录用审批",
    icon: ShieldCheck,
    isVisible: (_u, can, hasRole) =>
      can("decide_final_exam") ||
      can("approve_admission_director") ||
      can("submit_admission_hr") ||
      can("approve_admission_principal") ||
      hasRole("hr_specialist", "training_lead", "teaching_center_mgr", "project_manager", "project_supervisor"),
  },
  {
    href: "/onboarding-camp",
    label: "岗前训练营",
    icon: Flame,
    isVisible: (user, can, hasRole, moduleFlags) => {
      if (!moduleFlags.onboardingCamp) return false;
      const onlyTeacher = hasRole("new_teacher") && !hasRole(...WORKBENCH_ROLES) && !hasRole("mentor");
      if (onlyTeacher && user.teacherStage && PRE_ONBOARD_STAGES.has(user.teacherStage)) return false;
      return hasRole(...CAMP_ROLES, "mentor", "new_teacher") || can("manage_onboarding_camp");
    },
  },
  {
    href: "/mentors",
    label: "导师带教管理",
    icon: UserCog,
    isVisible: (_u, can, hasRole) =>
      can("manage_mentors") ||
      hasRole("project_manager", "project_supervisor", "training_lead", "director", "teaching_center_mgr"),
  },
  {
    href: "/mentor",
    label: "导师工作台",
    icon: HeartHandshake,
    isVisible: (_u, can, hasRole) => hasRole("mentor") || can("record_mentorship"),
  },
  {
    href: "/teachers",
    label: "新师档案",
    icon: Users,
    isVisible: (_u, can, hasRole) =>
      hasRole(...WORKBENCH_ROLES) || can("manage_teachers"),
  },
  {
    href: "/inspections",
    label: "课检中心",
    icon: ClipboardList,
    isVisible: (_u, can) =>
      can("view_quality_inspection_detail") ||
      can("import_quality_inspection") ||
      can("record_mentorship"),
  },
  {
    href: "/analytics",
    label: "人才分析",
    icon: BarChart3,
    isVisible: (_u, can) => can("view_analytics"),
  },
  {
    href: "/support",
    label: "求助处理台",
    icon: LifeBuoy,
    isVisible: (_u, can, _hasRole, moduleFlags) =>
      can("handle_support_tickets") && moduleFlags.supportDesk,
  },
  {
    href: "/my-growth",
    label: "我的成长",
    icon: Sparkles,
    isVisible: (_u, _can, hasRole) => hasRole("new_teacher"),
  },
];

/**
 * 左侧栏顶部的「业务项目空间切换器」：
 * - 有权看多项目或全部项目时，作为顶层一级开关，选定后联动右侧全站所有模块；
 * - 单项目主管/培训师仅展示锁定项目徽标，强化权限边界清晰感。
 */
function SidebarProjectSwitcher({ onSelected }: { onSelected?: () => void }) {
  const {
    selectedProject,
    effectiveProject,
    setSelectedProject,
    availableProjects,
    allProjectsLabel,
    isLockedSingle,
    canSwitch,
    showWorkspaceSwitcher,
  } = useProjectScope();
  const [open, setOpen] = useState(false);
  const boxRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!showWorkspaceSwitcher) return null;

  const isAll = selectedProject === "全部";
  const displayName = isLockedSingle
    ? effectiveProject
    : isAll
      ? allProjectsLabel
      : selectedProject;
  const displayTone =
    isLockedSingle || !isAll ? getProjectToneIndex(displayName) : null;

  if (!canSwitch) {
    return (
      <div
        className="px-3 pt-3 pb-1 border-b"
        style={{ borderColor: "var(--sidebar-border)" }}
      >
        <div
          className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2"
          style={{
            background: "var(--sidebar-user-bg)",
            borderColor: "var(--sidebar-user-border)",
          }}
        >
          <div className="min-w-0">
            <div
              className="text-[10px] font-semibold tracking-wide"
              style={{ color: "var(--sidebar-sub)" }}
            >
              当前项目空间
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
              {displayTone !== null && (
                <span
                  aria-hidden="true"
                  className={`size-2 shrink-0 rounded-full project-dot-${displayTone}`}
                />
              )}
              <span
                className="truncate text-xs font-bold"
                style={{ color: "var(--sidebar-title)" }}
              >
                {displayName}
              </span>
            </div>
          </div>
          <span
            className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              background: "var(--sidebar-icon-bg)",
              color: "var(--sidebar-sub)",
            }}
          >
            专属
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      className="relative px-3 pt-3 pb-2 border-b"
      style={{ borderColor: "var(--sidebar-border)" }}
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="切换全局业务项目空间"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full rounded-xl border px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer motion-safe:transition-colors hover:border-(--brand-color)"
        style={{
          background: "var(--sidebar-user-bg)",
          borderColor: "var(--sidebar-user-border)",
        }}
      >
        <div className="min-w-0 flex-1">
          <div
            className="text-[10px] font-semibold flex items-center gap-1"
            style={{ color: "var(--sidebar-sub)" }}
          >
            <FolderKanban className="size-3 shrink-0 opacity-80" aria-hidden="true" />
            <span>业务项目空间</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
            {displayTone !== null ? (
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full project-dot-${displayTone}`}
              />
            ) : (
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-(--brand-color)"
              />
            )}
            <span
              className="truncate text-xs font-bold"
              style={{ color: "var(--sidebar-title)" }}
            >
              {displayName}
            </span>
          </div>
        </div>
        <ChevronDown
          className={`size-4 shrink-0 opacity-75 motion-safe:transition-transform ${
            open ? "rotate-180" : ""
          }`}
          style={{ color: "var(--sidebar-item-text)" }}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="选择业务项目空间"
          className="absolute left-3 right-3 top-[calc(100%-2px)] z-50 rounded-xl border border-(--card-border) bg-(--surface-card) p-1.5 shadow-xl text-(--page-text)"
        >
          <button
            type="button"
            role="option"
            aria-selected={isAll}
            onClick={() => {
              setSelectedProject("全部");
              setOpen(false);
              onSelected?.();
            }}
            className={`w-full rounded-lg px-2.5 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
              isAll
                ? "surface-brand-soft font-bold"
                : "text-(--page-text) hover:bg-(--surface-hover)"
            }`}
          >
            <div className="min-w-0">
              <div className="truncate font-semibold">{allProjectsLabel}</div>
              <div className="text-[10px] text-secondary truncate">
                汇总全部可见项目新师与数据
              </div>
            </div>
            {isAll && <Check className="size-3.5 shrink-0 text-brand" aria-hidden="true" />}
          </button>

          <div className="my-1 border-t border-(--border-subtle)" />
          <div className="px-2 py-0.5 text-[10px] font-semibold text-muted">
            进入单个项目空间
          </div>

          <div className="space-y-0.5 max-h-56 overflow-y-auto">
            {availableProjects.map((proj) => {
              const active = selectedProject === proj;
              const tone = getProjectToneIndex(proj);
              return (
                <button
                  key={proj}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedProject(proj);
                    setOpen(false);
                    onSelected?.();
                  }}
                  className={`w-full rounded-lg px-2.5 py-1.5 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    active
                      ? "surface-brand-soft font-bold"
                      : "text-(--page-text) hover:bg-(--surface-hover)"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <span
                      aria-hidden="true"
                      className={`size-2 shrink-0 rounded-full project-dot-${tone}`}
                    />
                    <span className="truncate">{proj}</span>
                  </span>
                  {active && <Check className="size-3.5 shrink-0 text-brand" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** 顶栏当前项目微标（当全局已切入单项目或手机端收起侧栏时提示当前视野）。 */
function HeaderProjectIndicator({name}: {name: string}) {
  const { selectedProject, effectiveProject, setSelectedProject, canSwitch, isLockedSingle } =
    useProjectScope();

  if (effectiveProject === "全部") return <span className="truncate text-xs font-bold text-secondary max-[360px]:sr-only md:hidden">{name}</span>;

  // 锁定单项目的桌面端已在侧栏明确显示，仅移动端需要顶栏微标；
  // 多项目切入单项目时，桌面与移动端均展示并支持一键切回全部。
  const showOnDesktop = !isLockedSingle && selectedProject !== "全部";

  return (
    <span
      className={`inline-flex items-center gap-1 ${showOnDesktop ? "" : "lg:hidden"}`}
    >
      <ProjectBadge project={effectiveProject} size="xs" />
      {canSwitch && selectedProject !== "全部" && (
        <button
          type="button"
          onClick={() => setSelectedProject("全部")}
          title="返回全部项目"
          aria-label="返回全部项目"
          className="inline-flex size-5 items-center justify-center rounded-full border border-(--border-subtle) bg-(--surface-card) text-secondary hover:border-(--brand-color) hover:text-brand cursor-pointer"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const pathname = usePathname();
  const router = useRouter();
  const { user, roleInfo, loading, can, hasRole, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isSettingsActive = pathname === "/settings" || pathname.startsWith("/settings/");
  const [settingsOpen, setSettingsOpen] = useState(isSettingsActive);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [moduleFlags, setModuleFlags] = useState<ModuleFlags>({ ...DEFAULT_MODULE_FLAGS });
  const [configProjects, setConfigProjects] = useState<string[]>([...PROJECTS]);
  const [configLoadedFor, setConfigLoadedFor] = useState<string | null>(null);

  const [showNotifModal, setShowNotifModal] = useState(false);
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifMutating, setNotifMutating] = useState(false);
  const [notifError, setNotifError] = useState("");
  const notifRequest = React.useRef(0);
  const [inbox, setNotifData] = useState<{
    owner: typeof user;
    nextBefore: string | null;
    todos: Array<{
      id: string;
      category: string;
      title: string;
      count: number;
      linkUrl: string;
      severity: "info" | "warning" | "urgent";
    }>;
    notifications: Array<{
      id: string;
      eventType: string;
      title: string;
      body: string;
      linkUrl: string;
      severity: string;
      isRead: boolean;
      createdAt: string;
    }>;
    unreadNotificationsCount: number;
  }>({
    owner: null,
    nextBefore: null,
    todos: [],
    notifications: [],
    unreadNotificationsCount: 0,
  });

  // Never display, or append to, a previous account’s results after switching accounts/roles.
  const notifData = inbox.owner === user ? inbox : {
    todos: [], notifications: [], unreadNotificationsCount: 0, nextBefore: null,
  };
  const hasCachedNotif =
    inbox.owner === user && (notifData.todos.length > 0 || notifData.notifications.length > 0);
  const totalTodoCount = notifData.todos.reduce(
    (sum, td) => sum + (Number.isFinite(td.count) ? td.count : 0),
    0
  );
  const indicator = inbox.owner === user
    ? notificationIndicator(notifData.unreadNotificationsCount, notifData.todos.length) : null;

  const [showPwdModal, setShowPwdModal] = useState(false);
  const minimumPassword = hasRole("new_teacher") ? 8 : 6;
  const [pwdForm, setPwdForm] = useState({ ...EMPTY_PWD_FORM });
  const [pwdMsg, setPwdMsg] = useState("");
  const [pwdErr, setPwdErr] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);

  const openPwdModal = () => {
    setPwdForm({ ...EMPTY_PWD_FORM });
    setPwdMsg("");
    setPwdErr("");
    setShowPwdModal(true);
  };
  const closePwdModal = () => {
    setShowPwdModal(false);
    setPwdForm({ ...EMPTY_PWD_FORM });
    setPwdMsg("");
    setPwdErr("");
  };

  const fetchNotifications = React.useCallback(async (before?: string, silent = false) => {
    const request = ++notifRequest.current;
    if (!silent) setNotifBusy(true);
    setNotifError("");
    try {
      const query = before ? `?before=${encodeURIComponent(before)}` : "";
      const response = await fetch("/api/notifications" + query, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Array.isArray(data.notifications) || !Array.isArray(data.todos) ||
          !Number.isSafeInteger(data.unreadNotificationsCount) || data.unreadNotificationsCount < 0) throw new Error();
      if (request !== notifRequest.current) return;
      setNotifData(previous => ({
        ...data, owner: user,
        notifications: before && previous.owner === user && previous.nextBefore === before
          ? [...previous.notifications, ...data.notifications] : data.notifications,
      }));
    } catch {
      if (request === notifRequest.current) setNotifError("消息暂时没能加载，请刷新后再试。");
    } finally {
      if (request === notifRequest.current) setNotifBusy(false);
    }
  }, [user]);

  useEffect(() => {
    if (isSettingsActive) setSettingsOpen(true);
  }, [pathname, isSettingsActive]);

  // 加载模块开关与项目列表，并监听平台配置变更事件实时刷新。
  useEffect(() => {
    const userId = user?.id;
    if (!userId) {
      setModuleFlags({ ...DEFAULT_MODULE_FLAGS });
      setConfigLoadedFor(null);
      return;
    }
    let cancelled = false;
    const loadConfig = () => {
      fetch("/api/config", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (!cancelled && data) {
            setModuleFlags(normalizeModuleFlags(data.moduleFlags));
            if (Array.isArray(data.projects) && data.projects.length > 0) {
              setConfigProjects(data.projects);
            }
          }
        })
        .catch(() => {
          // 保留默认完整模式，避免设置接口暂时不可用时影响导航。
        })
        .finally(() => {
          if (!cancelled) setConfigLoadedFor(userId);
        });
    };
    loadConfig();
    window.addEventListener("platform-config-changed", loadConfig);
    return () => {
      cancelled = true;
      window.removeEventListener("platform-config-changed", loadConfig);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user || pathname === "/login") return;
    void fetchNotifications();
    const refresh = () => { void fetchNotifications(undefined, true); };
    window.addEventListener("work-items-changed", refresh);
    return () => {
      notifRequest.current++;
      window.removeEventListener("work-items-changed", refresh);
    };
  }, [user, pathname, fetchNotifications]);

  const markRead = async (body: { id: string } | { markAll: true }, linkUrl?: string) => {
    if (notifMutating) return;
    const request = ++notifRequest.current;
    setNotifMutating(true);
    setNotifError("");
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error();
      if (request !== notifRequest.current) return;
      if ("id" in body) setShowNotifModal(false);
      void fetchNotifications(undefined, true);
      if (linkUrl) {
        reopenWorkItem(linkUrl);
        router.push(linkUrl);
      }
    } catch {
      if (request === notifRequest.current) {
        setNotifError("暂时无法确认已读状态，请刷新后再试。");
      }
    } finally {
      if (request === notifRequest.current) {
        setNotifMutating(false);
      }
    }
  };

  // 按当前角色的工作权重分组并排序：上方「核心工作」，下方「关联协查」（全部展开不折叠）
  const userRoles = user
    ? user.roles && user.roles.length > 0
      ? user.roles
      : [user.role]
    : [];
  const homeLabel = homeNavLabel(userRoles);
  const visibleNav = user
    ? NAV_ITEMS.filter((item) => item.isVisible(user, can, hasRole, moduleFlags)).map((item) =>
        item.href === "/" ? { ...item, label: homeLabel } : item
      )
    : [];
  const visibleSettingsItems = user
    ? SETTINGS_SUB_ITEMS.filter((item) => item.isVisible?.(can) ?? can(item.permission))
    : [];
  const activeHref = activeNavHref(pathname, visibleNav);
  // 旧书签 /settings/rbac 仍指向员工账号与权限页，避免直达时侧栏无高亮。
  const activeSetting =
    pathname === "/settings/rbac" && visibleSettingsItems.some((item) => item.href === "/settings/users")
      ? "/settings/users"
      : activeNavHref(pathname, visibleSettingsItems);

  const { primary: primaryNav, secondary: secondaryNav } = splitNavByRolePriority(
    visibleNav,
    userRoles,
    ROLE_PRIMARY_NAV
  );
  const isSecondaryActive = secondaryNav.some((item) => item.href === activeHref);
  const secondaryExpanded = secondaryOpen;
  useEffect(() => {
    if (isSecondaryActive) setSecondaryOpen(true);
  }, [isSecondaryActive, pathname]);

  if (pathname === "/login") {
    return <>{children}</>;
  }

  if (loading || !user || !roleInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-secondary">
        正在验证登录状态...
      </div>
    );
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg("");
    setPwdErr("");
    if (pwdForm.newPassword.length < minimumPassword) {
      setPwdErr(`新密码长度不能少于 ${minimumPassword} 位`);
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdErr("两次输入的新密码不一致");
      return;
    }
    setPwdSaving(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          oldPassword: pwdForm.oldPassword,
          newPassword: pwdForm.newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwdErr(data.error || "修改密码失败");
        return;
      }
      setPwdMsg("密码已更新。其他设备需用新密码重新登录，公司登录不受影响。");
      setPwdForm({ oldPassword: "", newPassword: "", confirmPassword: "" });
    } catch {
      setPwdErr("未收到修改结果，请先用新密码重新登录核对。");
    } finally {
      setPwdSaving(false);
    }
  };

  const sidebarBody = (
    <>
      <div
        className="px-5 py-5 border-b flex items-center justify-between"
        style={{ borderColor: "var(--sidebar-border)" }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-xl p-[1px]"
            style={{ background: "var(--sidebar-logo-frame)" }}
          >
            <div
              className="w-full h-full rounded-[11px] flex items-center justify-center"
              style={{ background: "var(--sidebar-logo-inner)" }}
            >
              <CampusMark className="size-7 text-(--sidebar-logo-icon)" />
            </div>
          </div>
          <div>
            <div
              className="font-bold text-sm leading-tight"
              style={{ color: "var(--sidebar-title)" }}
            >
              新教师成长管理平台
            </div>
            <div
              className="text-[11px] mt-0.5"
              style={{ color: "color-mix(in oklab, var(--sidebar-sub) 80%, var(--sidebar-title))" }}
            >
              素质素养事业线
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 hover:bg-(--sidebar-item-hover-bg)"
          style={{ color: "var(--sidebar-item-text)" }}
          aria-label="关闭菜单"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <SidebarProjectSwitcher onSelected={() => setMobileOpen(false)} />

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {secondaryNav.length > 0 && (
          <div
            className="px-3.5 pt-1 pb-0.5 text-[11px] font-bold tracking-wide"
            style={{ color: "var(--sidebar-sub)" }}
          >
            核心工作
          </div>
        )}
        {primaryNav.map((item) => {
          const Icon = item.icon;
          const active = item.href === activeHref;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={() => setMobileOpen(false)}
              className={`relative flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm motion-safe:transition-colors group ${
                active ? "sidebar-nav-active" : "sidebar-nav-item"
              }`}
            >
              {active && (
                <motion.div
                  layoutId={reduce ? undefined : "sidebar-active-pill"}
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-xl sidebar-active-pill"
                />
              )}
              <div className="relative z-10 flex items-center gap-3 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center motion-safe:transition-colors"
                  style={{
                    background: active
                      ? "var(--sidebar-active-icon-bg)"
                      : "var(--sidebar-icon-bg)",
                    color: active
                      ? "var(--sidebar-active-icon-color)"
                      : "var(--sidebar-icon-color)",
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                </div>
                <span className="truncate font-semibold text-[13px]">
                  {item.label}
                </span>
              </div>
              <ChevronRight
                className={`relative z-10 w-3.5 h-3.5 motion-safe:transition-transform ${
                  active ? "opacity-80" : "opacity-0 group-hover:opacity-60"
                }`}
              />
            </Link>
          );
        })}

        {secondaryNav.length > 0 && (
          <div
            className="mt-2 pt-2 border-t space-y-0.5"
            style={{ borderColor: "var(--sidebar-border)" }}
          >
            <button
              type="button"
              onClick={() => setSecondaryOpen((prev) => !prev)}
              aria-expanded={secondaryExpanded}
              className="w-full flex items-center justify-between px-3.5 py-1.5 rounded-lg text-[11px] font-bold tracking-wide cursor-pointer hover:bg-(--sidebar-item-hover-bg)"
              style={{ color: "var(--sidebar-sub)" }}
            >
              <span>关联协查</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <span>{secondaryNav.length}</span>
                <ChevronDown
                  className={`size-3.5 motion-safe:transition-transform ${
                    secondaryExpanded ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>
            <AnimatePresence initial={false}>
              {secondaryExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.18, ease: "easeInOut" }}
                  className="overflow-hidden space-y-0.5"
                >
                  {secondaryNav.map((item) => {
                    const Icon = item.icon;
                    const active = item.href === activeHref;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setMobileOpen(false)}
                        className={`relative flex items-center justify-between px-3.5 py-2 rounded-xl text-sm motion-safe:transition-colors group ${
                          active ? "sidebar-nav-active" : "sidebar-nav-item"
                        }`}
                      >
                        {active && (
                          <motion.div
                            layoutId={reduce ? undefined : "sidebar-active-pill"}
                            transition={{ type: "spring", stiffness: 380, damping: 32 }}
                            className="absolute inset-0 rounded-xl sidebar-active-pill"
                          />
                        )}
                        <div className="relative z-10 flex items-center gap-3 min-w-0">
                          <div
                            className="w-7 h-7 rounded-lg flex items-center justify-center motion-safe:transition-colors"
                            style={{
                              background: active
                                ? "var(--sidebar-active-icon-bg)"
                                : "var(--sidebar-icon-bg)",
                              color: active
                                ? "var(--sidebar-active-icon-color)"
                                : "var(--sidebar-icon-color)",
                            }}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0 opacity-90" />
                          </div>
                          <span className="truncate font-medium text-[13px]">
                            {item.label}
                          </span>
                        </div>
                        <ChevronRight
                          className={`relative z-10 w-3 h-3 motion-safe:transition-transform ${
                            active ? "opacity-80" : "opacity-0 group-hover:opacity-60"
                          }`}
                        />
                      </Link>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {visibleSettingsItems.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              aria-expanded={settingsOpen}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm motion-safe:transition-colors group cursor-pointer ${
                isSettingsActive ? "sidebar-group-active" : "sidebar-nav-item"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center motion-safe:transition-colors"
                  style={{
                    background: isSettingsActive
                      ? "var(--sidebar-active-icon-bg)"
                      : "var(--sidebar-icon-bg)",
                    color: isSettingsActive
                      ? "var(--sidebar-group-active-text)"
                      : "var(--sidebar-icon-color)",
                  }}
                >
                  <Settings className="w-4 h-4 shrink-0" />
                </div>
                <span className="truncate font-semibold text-[13px]">系统管理</span>
              </div>
              <ChevronDown
                className={`w-4 h-4 opacity-70 motion-safe:transition-transform motion-safe:duration-200 ${
                  settingsOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            <AnimatePresence initial={false}>
              {settingsOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.2, ease: "easeInOut" }}
                  className="overflow-hidden"
                >
                  <div
                    className="ml-4 pl-3 mt-1 border-l space-y-1"
                    style={{ borderColor: "var(--sidebar-guide-border)" }}
                  >
                    {visibleSettingsItems.length >= 2 && (
                      <Link
                        href="/settings"
                        aria-current={pathname === "/settings" ? "page" : undefined}
                        onClick={() => setMobileOpen(false)}
                        className={`relative flex items-center justify-between px-3 py-2 rounded-xl text-sm motion-safe:transition-colors group ${
                          pathname === "/settings" ? "sidebar-nav-active" : "sidebar-nav-item"
                        }`}
                      >
                        {pathname === "/settings" && (
                          <motion.div
                            layoutId={reduce ? undefined : "sidebar-active-pill"}
                            transition={{ type: "spring", stiffness: 380, damping: 32 }}
                            className="absolute inset-0 rounded-xl sidebar-active-pill"
                          />
                        )}
                        <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                          <Settings className="w-3.5 h-3.5 shrink-0 opacity-90" />
                          <span className="truncate font-semibold text-[13px]">
                            设置中心总览
                          </span>
                        </div>
                        <ChevronRight
                          className={`relative z-10 w-3 h-3 motion-safe:transition-transform ${
                            pathname === "/settings" ? "opacity-80" : "opacity-0 group-hover:opacity-60"
                          }`}
                        />
                      </Link>
                    )}
                    {visibleSettingsItems.map((sub) => {
                      const SubIcon = sub.icon;
                      const active = sub.href === activeSetting;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          aria-current={active ? "page" : undefined}
                          aria-description={sub.hint}
                          title={sub.hint}
                          onClick={() => setMobileOpen(false)}
                          className={`relative flex items-center justify-between px-3 py-2 rounded-xl text-sm motion-safe:transition-colors group ${
                            active ? "sidebar-nav-active" : "sidebar-nav-item"
                          }`}
                        >
                          {active && (
                            <motion.div
                              layoutId={reduce ? undefined : "sidebar-active-pill"}
                              transition={{ type: "spring", stiffness: 380, damping: 32 }}
                              className="absolute inset-0 rounded-xl sidebar-active-pill"
                            />
                          )}
                          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                            <SubIcon className="w-3.5 h-3.5 shrink-0 opacity-90" />
                            <span className="block truncate font-semibold text-[13px]">
                              {sub.label}
                            </span>
                          </div>
                          <ChevronRight
                            className={`relative z-10 w-3 h-3 motion-safe:transition-transform ${
                              active ? "opacity-80" : "opacity-0 group-hover:opacity-60"
                            }`}
                          />
                        </Link>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </nav>

      <div
        className="p-4 m-3 rounded-2xl border"
        style={{
          background: "var(--sidebar-user-bg)",
          borderColor: "var(--sidebar-user-border)",
        }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0"
            style={{ background: "var(--sidebar-user-avatar)", boxShadow: "inset 0 0 0 2rem rgb(0 0 0 / 22%)" }}
          >
            {user.name.slice(0, 1)}
          </div>
          <div className="min-w-0">
            <div
              className="text-xs font-semibold truncate"
              style={{ color: "var(--sidebar-title)" }}
            >
              {user.name} · {userRoles.map((r) => ROLES[r]?.shortLabel || r).join("/")}
            </div>
            <div
              className="text-[11px] truncate"
              style={{ color: "var(--sidebar-item-text)" }}
            >
              {user.department}
            </div>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <ProjectScopeProvider
      allProjects={configProjects}
      projectsLoaded={Boolean(user?.id && configLoadedFor === user.id)}
    >
      <div className="min-h-screen flex text-(--page-text)">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 sidebar-obsidian flex-col border-r sticky top-0 h-screen motion-safe:transition-colors motion-safe:duration-200">
        {sidebarBody}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-(--scrim) backdrop-blur-xs lg:hidden flex"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-64 sidebar-obsidian flex flex-col h-full border-r"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarBody}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 header-surface backdrop-blur-xl border-b px-2 sm:px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 motion-safe:transition-colors motion-safe:duration-200">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="btn-secondary size-9 shrink-0 p-0 lg:hidden"
              aria-label="打开菜单"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="hidden flex-wrap gap-2 md:flex">
              {userRoles.map((rk) => (
                <StatusBadge key={rk} label={ROLES[rk]?.label || rk} />
              ))}
            </div>
            {user?.demo && (
              <span className="inline-flex shrink-0 items-center gap-1">
                <StatusBadge tone="warm" label="演示环境" className="!py-0.5 !px-2 !text-[11px]" />
                <InfoTip
                  label="演示环境说明"
                  align="left"
                  content="请只使用模拟资料。页面数字仅供演练，请勿用于业务汇报。"
                />
              </span>
            )}
            <HeaderProjectIndicator name={user.name}/>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                void fetchNotifications(undefined, hasCachedNotif);
                setShowNotifModal(true);
              }}
              aria-label="待办与通知中心"
              aria-description={indicator?.label}
              title={indicator?.label}
              className="btn-secondary relative size-9 p-0"
            >
              <Bell className="w-4 h-4" />
              {indicator?.number ? (
                <span aria-hidden="true" className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-(--danger-text) text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
                  {indicator.number}
                </span>
              ) : indicator?.dot && (
                <span aria-hidden="true" className="absolute -top-1 -right-1 size-3 rounded-full bg-(--warm-color) ring-2 ring-(--surface-card)" />
              )}
            </button>
            <ThemeSwitcher />
            <span className="hidden max-w-28 truncate text-xs font-semibold text-secondary md:inline">
              {user.name}
            </span>
            {user.authSource !== "sso" && (
              <button
                type="button"
                onClick={openPwdModal}
                className="btn-secondary size-9 p-0 text-xs font-semibold sm:w-auto sm:px-2.5"
              >
                <Lock className="w-3.5 h-3.5" /><span className="sr-only sm:not-sr-only">改密</span>
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="btn-secondary size-9 p-0 text-xs font-semibold hover:border-(--danger-border) hover:bg-(--danger-soft) hover:text-(--danger-text) sm:w-auto sm:px-3"
            >
              <LogOut className="w-3.5 h-3.5" /><span className="sr-only sm:not-sr-only">退出登录</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-5 lg:px-7 lg:py-4 max-w-[1440px] w-full mx-auto">
          <ListVisits>{children}</ListVisits>
        </main>
      </div>

      {/* 自助修改密码弹窗 */}
      <ModalPortal open={showPwdModal} onClose={closePwdModal} maxWidth="max-w-sm">
        <form onSubmit={handleChangePassword} className="space-y-4">
          <h2 className="text-base font-extrabold text-(--page-text)">修改登录密码</h2>
          <p className="text-xs text-secondary">修改后保留当前登录，其他设备需用新密码重新登录。公司登录不受影响。</p>
          {pwdErr && (
            <div role="alert" className="p-2.5 rounded-xl surface-danger-soft text-xs font-semibold">
              {pwdErr}
            </div>
          )}
          {pwdMsg && (
            <div role="status" className="p-2.5 rounded-xl surface-growth-soft text-xs font-semibold">
              {pwdMsg}
            </div>
          )}
          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="oldPassword" className="block font-semibold text-secondary mb-1">原密码</label>
              <input
                id="oldPassword"
                autoComplete="current-password"
                required
                type="password"
                value={pwdForm.oldPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, oldPassword: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="newPassword" className="block font-semibold text-secondary mb-1">
                {hasRole("new_teacher") ? "新密码（8 至 128 位，需含字母与数字）" : "新密码（至少 6 位）"}
              </label>
              <input
                id="newPassword"
                autoComplete="new-password"
                required
                type="password"
                minLength={minimumPassword}
                maxLength={hasRole("new_teacher") ? 128 : undefined}
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="confirmPassword" className="block font-semibold text-secondary mb-1">确认新密码</label>
              <input
                id="confirmPassword"
                autoComplete="new-password"
                required
                type="password"
                minLength={minimumPassword}
                maxLength={hasRole("new_teacher") ? 128 : undefined}
                value={pwdForm.confirmPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closePwdModal}
              className="btn-secondary px-4 py-2 rounded-xl text-xs font-semibold"
            >
              关闭
            </button>
            <button
              type="submit"
              disabled={pwdSaving}
              className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              {pwdSaving ? "提交中..." : "确认修改"}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* 站内待办与消息通知中心 */}
      <ModalPortal open={showNotifModal} onClose={() => setShowNotifModal(false)} maxWidth="max-w-lg">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border-subtle) pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Bell className="w-4 h-4 text-brand" />
              <h2 className="text-base font-extrabold text-(--page-text)">站内待办与消息中心</h2>
            </div>
            {notifData.unreadNotificationsCount > 0 && (
              <button
                type="button"
                disabled={notifMutating}
                onClick={() => markRead({ markAll: true })}
                className="text-xs text-brand hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" /> 全部动态标为已读
              </button>
            )}
          </div>

          <p className="text-xs text-secondary">
            点击待办前往处理。铃铛数字只表示未读消息，读完消息不会完成待办。
          </p>

          {notifError && <p role="alert" className="surface-danger-soft rounded-lg p-2 text-xs">
            {notifError} <button type="button" className="underline" onClick={() => fetchNotifications()}>刷新消息</button>
          </p>}
          {notifBusy && !hasCachedNotif && <p role="status" className="text-xs text-muted">正在更新消息…</p>}

          <div className="space-y-2">
            <div className={`text-xs font-bold flex flex-wrap items-center gap-2 ${
              notifData.unreadNotificationsCount === 0 && totalTodoCount > 0 ? "text-(--warm-text)" : "text-secondary"
            }`}>
              <span>
                待办{indicator && `（${notifData.todos.length} 类 · 共 ${totalTodoCount} 件）`}
              </span>
              {notifData.unreadNotificationsCount === 0 && totalTodoCount > 0 && (
                <span className="rounded-full border border-(--warm-border) bg-(--warm-soft) px-2 py-0.5 text-[10px] font-bold text-(--warm-text)">
                  仍有待处理事项
                </span>
              )}
            </div>
            {notifData.todos.length === 0 ? (
              !notifError && !notifBusy && <EmptyState illustration="caught-up" compact title="目前没有待办事项" className="surface-subtle rounded-xl" />
            ) : (
              <div className="space-y-1.5">
                {notifData.todos.map((td) => (
                  <Link
                    key={td.id}
                    href={td.linkUrl}
                    onNavigate={() => {
                      setShowNotifModal(false);
                      reopenWorkItem(td.linkUrl);
                    }}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs hover:border-current motion-safe:transition-colors ${
                      td.severity === "urgent"
                        ? "surface-danger-soft"
                        : td.severity === "warning"
                          ? "surface-warm-soft"
                          : "surface-brand-soft"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {td.severity === "urgent" ? (
                        <CircleAlert aria-label="紧急" className="size-4 shrink-0" />
                      ) : td.severity === "warning" ? (
                        <TriangleAlert aria-label="注意" className="size-4 shrink-0" />
                      ) : (
                        <Info aria-label="提示" className="size-4 shrink-0" />
                      )}
                      <span className="px-2 py-0.5 rounded bg-(--surface-card) font-bold shrink-0">
                        {td.category}
                      </span>
                      <span className="min-w-0 font-semibold leading-5 wrap-anywhere">{td.title}</span>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-(--border-subtle)">
            <div className="text-xs font-bold text-secondary">
              协作动态{indicator && `（已显示 ${notifData.notifications.length} 条 · 共 ${notifData.unreadNotificationsCount} 条未读）`}
            </div>
            {notifData.notifications.length === 0 ? (
              !notifError && !notifBusy && <EmptyState illustration="caught-up" compact title="暂无站内推送消息" className="surface-subtle rounded-xl" />
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {notifData.notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    disabled={notifMutating && !n.isRead}
                    onClick={() => {
                      if (n.isRead) {
                        setShowNotifModal(false);
                        if (n.linkUrl) {
                          reopenWorkItem(n.linkUrl);
                          router.push(n.linkUrl);
                        }
                        return;
                      }
                      void markRead({ id: n.id }, n.linkUrl);
                    }}
                    className={`w-full text-left p-3 rounded-xl border text-xs hover:border-current motion-safe:transition-colors cursor-pointer space-y-1 ${
                      n.isRead
                        ? "bg-(--surface-card) border-(--border-subtle) text-secondary"
                        : "surface-brand-soft text-(--page-text)"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold flex items-center gap-1.5 min-w-0 truncate">
                        {!n.isRead && (
                          <span className="shrink-0 text-[11px] text-(--danger-text)">未读</span>
                        )}
                        <span className="truncate">{n.title}</span>
                      </span>
                      <span className="text-[10px] text-secondary shrink-0 tabular-nums">
                        {formatBeijingTime(n.createdAt)}
                      </span>
                    </div>
                    {n.body && <div className="text-[11px] text-secondary line-clamp-2">{n.body}</div>}
                  </button>
                ))}
                {notifData.nextBefore && <button type="button" className="btn-secondary w-full text-xs"
                  disabled={notifBusy} onClick={() => fetchNotifications(notifData.nextBefore ?? undefined)}>
                  加载更早消息
                </button>}
              </div>
            )}
          </div>
        </div>
      </ModalPortal>
      </div>
    </ProjectScopeProvider>
  );
}
