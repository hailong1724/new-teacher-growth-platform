"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Bell,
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
  Shield,
  Flame,
  KeyRound,
  Sliders,
  Database,
  FileSearch,
  Lock,
  ShieldCheck,
  Layers,
} from "lucide-react";
import { useAuth, AuthUser } from "./AuthContext";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { allowedImportKinds, PermissionKey } from "@/lib/rbac";
import { ROLES, RoleKey, WORKBENCH_ROLES } from "@/lib/domain";
import { CampusMark } from "./ui/Illustrations";
import { EmptyState, StatusBadge } from "./ui/Primitives";
import { ModalPortal } from "./ui/MotionPrimitives";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isVisible: (
    user: AuthUser,
    can: (perm: PermissionKey) => boolean,
    hasRole: (...roles: RoleKey[]) => boolean
  ) => boolean;
}

interface SettingsSubItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: PermissionKey;
  isVisible?: (can: (permission: PermissionKey) => boolean) => boolean;
}

const SETTINGS_SUB_ITEMS: SettingsSubItem[] = [
  {
    href: "/settings/rbac",
    label: "角色与权限管理",
    icon: Shield,
    permission: "manage_rbac",
  },
  {
    href: "/settings/users",
    label: "员工账号管理",
    icon: KeyRound,
    permission: "manage_users",
  },
  {
    href: "/settings/rules",
    label: "业务规则与提醒",
    icon: Sliders,
    permission: "manage_config",
  },
  {
    href: "/settings/import",
    label: "批量导入资料",
    icon: Database,
    permission: "import_data",
    isVisible: can => allowedImportKinds(can).length > 0,
  },
  {
    href: "/settings/audit",
    label: "隐私查看记录",
    icon: FileSearch,
    permission: "view_audit_logs",
  },
];

/** 各角色默认聚焦的核心导航（主导航区），其余可见项折叠进「更多视角」。 */
const ROLE_PRIMARY_NAV: Record<RoleKey, readonly string[]> = {
  principal: ["/", "/admissions", "/analytics"],
  director: ["/", "/admissions", "/analytics", "/teachers"],
  teaching_center_mgr: ["/", "/admissions", "/analytics", "/teachers", "/mentors"],
  project_manager: ["/", "/admissions", "/final-exam", "/mentors"],
  project_supervisor: ["/", "/admissions", "/final-exam", "/mentors"],
  hr_lead: ["/", "/admissions", "/teachers", "/analytics"],
  hr_specialist: ["/", "/admissions", "/teachers"],
  training_lead: ["/", "/preservice", "/final-exam", "/onboarding-camp"],
  training_specialist: ["/", "/preservice", "/final-exam", "/onboarding-camp"],
  trainer: ["/", "/preservice", "/final-exam", "/onboarding-camp"],
  mentor_supervisor: ["/", "/mentors", "/teachers"],
  mentor: ["/mentor", "/onboarding-camp"],
  new_teacher: ["/my-growth", "/onboarding-camp"],
  sys_admin: ["/", "/teachers", "/analytics"],
};

const PRE_ONBOARD_STAGES = new Set([
  "待入营", "职前培训中", "二培待分班", "待总监审批", "待人力核验", "待校长终审", "职前淘汰",
]);
const CAMP_ROLES = WORKBENCH_ROLES.filter(role => role !== "principal" && role !== "hr_specialist");

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "工作台",
    icon: LayoutDashboard,
    isVisible: (_u, _can, hasRole) => hasRole(...WORKBENCH_ROLES),
  },
  {
    href: "/teachers",
    label: "新师档案",
    icon: Users,
    isVisible: (_u, can, hasRole) =>
      hasRole(...WORKBENCH_ROLES) || can("manage_teachers"),
  },
  {
    href: "/preservice",
    label: "职前训练营",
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
      hasRole("principal", "director", "teaching_center_mgr", "project_manager", "project_supervisor", "mentor_supervisor", "training_lead", "training_specialist", "trainer"),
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
    href: "/mentors",
    label: "导师管理与分配",
    icon: UserCog,
    isVisible: (_u, can, hasRole) =>
      can("manage_mentors") ||
      hasRole("project_manager", "project_supervisor", "training_lead", "director", "teaching_center_mgr"),
  },
  {
    href: "/mentor",
    label: "导师带教",
    icon: HeartHandshake,
    isVisible: (_u, can, hasRole) => hasRole("mentor") || can("record_mentorship"),
  },
  {
    href: "/onboarding-camp",
    label: "岗前训练营",
    icon: Flame,
    isVisible: (user, can, hasRole) => {
      const onlyTeacher = hasRole("new_teacher") && !hasRole(...WORKBENCH_ROLES) && !hasRole("mentor");
      if (onlyTeacher && user.teacherStage && PRE_ONBOARD_STAGES.has(user.teacherStage)) return false;
      return hasRole(...CAMP_ROLES, "mentor", "new_teacher") || can("manage_onboarding_camp");
    },
  },
  {
    href: "/my-growth",
    label: "我的成长",
    icon: Sparkles,
    isVisible: (_u, _can, hasRole) => hasRole("new_teacher"),
  },
  {
    href: "/analytics",
    label: "人才分析",
    icon: BarChart3,
    isVisible: (_u, can) => can("view_analytics"),
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const pathname = usePathname();
  const router = useRouter();
  const { user, roleInfo, loading, can, hasRole, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(() => pathname.startsWith("/settings"));

  const [showNotifModal, setShowNotifModal] = useState(false);
  const [notifData, setNotifData] = useState<{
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
    todoTotalCount: number;
    badgeCount: number;
  }>({
    todos: [],
    notifications: [],
    unreadNotificationsCount: 0,
    todoTotalCount: 0,
    badgeCount: 0,
  });

  const [showPwdModal, setShowPwdModal] = useState(false);
  const minimumPassword = hasRole("new_teacher") ? 8 : 6;
  const [pwdForm, setPwdForm] = useState({ oldPassword: "", newPassword: "", confirmPassword: "" });
  const [pwdMsg, setPwdMsg] = useState("");
  const [pwdErr, setPwdErr] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);

  const fetchNotifications = React.useCallback(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && !d.error) {
          setNotifData({
            todos: d.todos || [],
            notifications: d.notifications || [],
            unreadNotificationsCount: d.unreadNotificationsCount || 0,
            todoTotalCount: d.todoTotalCount || 0,
            badgeCount: d.badgeCount || 0,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (pathname.startsWith("/settings")) {
      setSettingsOpen(true);
    }
  }, [pathname]);

  useEffect(() => {
    if (!user || pathname === "/login") return;
    fetchNotifications();
  }, [user, pathname, fetchNotifications]);

  const handleMarkNotificationRead = async (id: string, linkUrl: string) => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
    setShowNotifModal(false);
    fetchNotifications();
    if (linkUrl) router.push(linkUrl);
  };

  const handleMarkAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    fetchNotifications();
  };

  // 主导航（角色核心项）/「更多视角」折叠分组，登录信息加载前保持空数组以稳定 Hook 顺序
  const userRoles = user
    ? user.roles && user.roles.length > 0
      ? user.roles
      : [user.role]
    : [];
  const userProjects =
    user && user.projects && user.projects.length > 0
      ? user.projects
      : user && user.project
        ? [user.project]
        : [];
  const visibleNav = user
    ? NAV_ITEMS.filter((item) => item.isVisible(user, can, hasRole))
    : [];
  const visibleSettingsItems = user
    ? SETTINGS_SUB_ITEMS.filter((item) => item.isVisible?.(can) ?? can(item.permission))
    : [];
  const isSettingsActive = pathname.startsWith("/settings");

  const primaryHrefs = new Set(userRoles.flatMap((r) => ROLE_PRIMARY_NAV[r] ?? []));
  const primaryNavMatched = visibleNav.filter((item) => primaryHrefs.has(item.href));
  const primaryNav = primaryNavMatched.length > 0 ? primaryNavMatched : visibleNav;
  const secondaryNav =
    primaryNavMatched.length > 0
      ? visibleNav.filter((item) => !primaryHrefs.has(item.href))
      : [];
  const isSecondaryActive = secondaryNav.some((item) =>
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
  );

  const [moreOpen, setMoreOpen] = useState(() => isSecondaryActive);
  useEffect(() => {
    if (isSecondaryActive) setMoreOpen(true);
  }, [isSecondaryActive]);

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
      if (hasRole("new_teacher")) { await logout(); return; }
      setPwdMsg("密码已更新");
      setPwdForm({ oldPassword: "", newPassword: "", confirmPassword: "" });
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

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {primaryNav.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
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
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setMoreOpen((prev) => !prev)}
              aria-expanded={moreOpen}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm motion-safe:transition-colors group cursor-pointer ${
                isSecondaryActive ? "sidebar-group-active" : "sidebar-nav-item"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center motion-safe:transition-colors"
                  style={{
                    background: isSecondaryActive
                      ? "var(--sidebar-active-icon-bg)"
                      : "var(--sidebar-icon-bg)",
                    color: isSecondaryActive
                      ? "var(--sidebar-group-active-text)"
                      : "var(--sidebar-icon-color)",
                  }}
                >
                  <Layers className="w-4 h-4 shrink-0" />
                </div>
                <span className="truncate font-semibold text-[13px]">更多视角</span>
                <span
                  className="shrink-0 rounded-full px-1.5 text-[10px] font-extrabold tabular-nums"
                  style={{
                    background: "var(--sidebar-icon-bg)",
                    color: "var(--sidebar-icon-color)",
                  }}
                >
                  {secondaryNav.length}
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 opacity-70 motion-safe:transition-transform motion-safe:duration-200 ${
                  moreOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            <AnimatePresence initial={false}>
              {moreOpen && (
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
                    {secondaryNav.map((item) => {
                      const Icon = item.icon;
                      const active =
                        item.href === "/"
                          ? pathname === "/"
                          : pathname.startsWith(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          aria-current={active ? "page" : undefined}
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
                            <Icon className="w-3.5 h-3.5 shrink-0 opacity-90" />
                            <span className="truncate font-semibold text-[13px]">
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
                  </div>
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
                    {visibleSettingsItems.map((sub) => {
                      const SubIcon = sub.icon;
                      const active =
                        pathname === sub.href || pathname.startsWith(sub.href + "/");
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          aria-current={active ? "page" : undefined}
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
                            <span className="truncate font-semibold text-[13px]">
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
        <header className="sticky top-0 z-30 header-surface backdrop-blur-xl border-b px-2 sm:px-4 lg:px-6 py-3 flex items-center justify-between gap-2 motion-safe:transition-colors motion-safe:duration-200">
          <div className="flex min-w-0 items-center gap-2 md:flex-wrap">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="btn-secondary size-9 shrink-0 p-0 lg:hidden"
              aria-label="打开菜单"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="truncate text-xs font-bold text-secondary max-[360px]:sr-only md:hidden">{user.name}</span>
            <div className="hidden flex-wrap gap-2 md:flex">
              {userRoles.map((rk) => (
                <StatusBadge key={rk} label={ROLES[rk]?.label || rk} />
              ))}
            </div>
            {userProjects.length > 0 && (
              <span className="hidden md:inline wrap-anywhere text-xs text-secondary font-medium">
                管辖项目：{userProjects.join("、")}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                fetchNotifications();
                setShowNotifModal(true);
              }}
              aria-label="待办与通知中心"
              className="btn-secondary relative size-9 p-0"
            >
              <Bell className="w-4 h-4" />
              {notifData.badgeCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-(--danger-text) text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
                  {notifData.badgeCount > 99 ? "99+" : notifData.badgeCount}
                </span>
              )}
            </button>
            <ThemeSwitcher />
            <span className="hidden max-w-28 truncate text-xs font-semibold text-secondary md:inline">
              {user.name}
            </span>
            {user.authSource !== "sso" && (
              <button
                type="button"
                onClick={() => {
                  setPwdMsg("");
                  setPwdErr("");
                  setShowPwdModal(true);
                }}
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

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* 自助修改密码弹窗 */}
      <ModalPortal open={showPwdModal} onClose={() => setShowPwdModal(false)} maxWidth="max-w-sm">
        <form onSubmit={handleChangePassword} className="space-y-4">
          <h2 className="text-base font-extrabold text-(--page-text)">修改登录密码</h2>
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
              onClick={() => setShowPwdModal(false)}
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
              {notifData.badgeCount > 0 && (
                <span className="text-[11px] px-2 py-0.5 rounded-full surface-danger-soft font-bold">
                  {notifData.badgeCount} 项提醒
                </span>
              )}
            </div>
            {notifData.unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs text-brand hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" /> 全部标为已读
              </button>
            )}
          </div>

          <p className="text-xs text-secondary">
            这里汇总了需要你回应或确认的协作事项，点击任意条目可直接前往处理。
          </p>

          <div className="space-y-2">
            <div className="text-xs font-bold text-secondary">
              待你回应与处理 ({notifData.todos.length})
            </div>
            {notifData.todos.length === 0 ? (
              <EmptyState illustration="caught-up" compact title="当前管辖范围内暂无紧急待办事项" className="surface-subtle rounded-xl" />
            ) : (
              <div className="space-y-1.5">
                {notifData.todos.map((td) => (
                  <Link
                    key={td.id}
                    href={td.linkUrl}
                    onClick={() => setShowNotifModal(false)}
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
                      <span className="font-semibold truncate">{td.title}</span>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-(--border-subtle)">
            <div className="text-xs font-bold text-secondary">
              最新协作动态 ({notifData.notifications.length})
            </div>
            {notifData.notifications.length === 0 ? (
              <EmptyState illustration="caught-up" compact title="暂无站内推送消息" className="surface-subtle rounded-xl" />
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {notifData.notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleMarkNotificationRead(n.id, n.linkUrl)}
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
                      <span className="text-[10px] text-secondary shrink-0">
                        {String(n.createdAt).slice(0, 16).replace("T", " ")}
                      </span>
                    </div>
                    {n.body && <div className="text-[11px] text-secondary line-clamp-2">{n.body}</div>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}
