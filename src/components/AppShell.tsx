"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  LayoutDashboard,
  Users,
  ClipboardCheck,
  Award,
  HeartHandshake,
  Sparkles,
  BarChart3,
  GraduationCap,
  ChevronDown,
  ChevronRight,
  LogOut,
  UserCog,
  Menu,
  X,
  Settings,
  Shield,
  KeyRound,
  Sliders,
  Database,
} from "lucide-react";
import { useAuth, AuthUser } from "./AuthContext";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { PermissionKey } from "@/lib/rbac";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isVisible: (user: AuthUser, can: (perm: PermissionKey) => boolean) => boolean;
}

interface SettingsSubItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: PermissionKey;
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
    label: "业务规则与字典",
    icon: Sliders,
    permission: "manage_config",
  },
  {
    href: "/settings/import",
    label: "数据接入与导入",
    icon: Database,
    permission: "import_data",
  },
];

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "工作台",
    icon: LayoutDashboard,
    isVisible: (u) => !["new_teacher", "sys_admin", "mentor"].includes(u.role),
  },
  {
    href: "/teachers",
    label: "新师档案",
    icon: Users,
    isVisible: (u, can) =>
      [
        "executive",
        "project_supervisor",
        "mentor_supervisor",
        "training_ops",
        "trainer",
        "hr",
      ].includes(u.role) || can("manage_teachers"),
  },
  {
    href: "/preservice",
    label: "职前训练营",
    icon: ClipboardCheck,
    isVisible: (u) => ["executive", "training_ops", "trainer", "hr"].includes(u.role),
  },
  {
    href: "/final-exam",
    label: "终试考核",
    icon: Award,
    isVisible: (u) =>
      ["executive", "project_supervisor", "mentor_supervisor", "training_ops", "trainer"].includes(
        u.role
      ),
  },
  {
    href: "/mentors",
    label: "导师管理与分配",
    icon: UserCog,
    isVisible: (u, can) =>
      can("manage_mentors") || ["project_supervisor", "training_ops"].includes(u.role),
  },
  {
    href: "/mentor",
    label: "导师带教",
    icon: HeartHandshake,
    isVisible: (u) => u.role === "mentor",
  },
  {
    href: "/my-growth",
    label: "我的成长",
    icon: Sparkles,
    isVisible: (u) => u.role === "new_teacher",
  },
  {
    href: "/analytics",
    label: "人才分析",
    icon: BarChart3,
    isVisible: (_u, can) => can("view_analytics"),
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, roleInfo, loading, can, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(true);

  useEffect(() => {
    if (pathname.startsWith("/settings")) {
      setSettingsOpen(true);
    }
  }, [pathname]);

  if (pathname === "/login") {
    return <>{children}</>;
  }

  if (loading || !user || !roleInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        正在验证登录状态...
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.isVisible(user, can));
  const visibleSettingsItems = SETTINGS_SUB_ITEMS.filter((item) => can(item.permission));
  const isSettingsActive = pathname.startsWith("/settings");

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
              <GraduationCap
                className="w-5 h-5"
                style={{ color: "var(--sidebar-logo-icon)" }}
              />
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
              style={{ color: "var(--sidebar-sub)" }}
            >
              素质素养事业线
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 opacity-70 hover:opacity-100"
          style={{ color: "var(--sidebar-item-text)" }}
          aria-label="关闭菜单"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`relative flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm transition-colors group ${
                active ? "sidebar-nav-active" : "sidebar-nav-item"
              }`}
            >
              {active && (
                <motion.div
                  layoutId="sidebar-active-pill"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-xl sidebar-active-pill shadow-sm"
                />
              )}
              <div className="relative z-10 flex items-center gap-3 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors"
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
                className={`relative z-10 w-3.5 h-3.5 transition-transform ${
                  active ? "opacity-80" : "opacity-0 group-hover:opacity-60"
                }`}
              />
            </Link>
          );
        })}

        {visibleSettingsItems.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              aria-expanded={settingsOpen}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm transition-colors group cursor-pointer ${
                isSettingsActive ? "sidebar-group-active" : "sidebar-nav-item"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors"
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
                className={`w-4 h-4 opacity-70 transition-transform duration-200 ${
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
                  transition={{ duration: 0.2, ease: "easeInOut" }}
                  className="overflow-hidden"
                >
                  <div
                    className="ml-4 pl-3 mt-1 border-l space-y-1"
                    style={{ borderColor: "var(--sidebar-guide-border)" }}
                  >
                    {visibleSettingsItems.map((sub) => {
                      const SubIcon = sub.icon;
                      const active =
                        pathname === sub.href || pathname.startsWith(sub.href + "/");
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={() => setMobileOpen(false)}
                          className={`relative flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-colors group ${
                            active ? "sidebar-nav-active" : "sidebar-nav-item"
                          }`}
                        >
                          {active && (
                            <motion.div
                              layoutId="sidebar-active-pill"
                              transition={{ type: "spring", stiffness: 380, damping: 32 }}
                              className="absolute inset-0 rounded-xl sidebar-active-pill shadow-sm"
                            />
                          )}
                          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                            <SubIcon className="w-3.5 h-3.5 shrink-0 opacity-90" />
                            <span className="truncate font-semibold text-[13px]">
                              {sub.label}
                            </span>
                          </div>
                          <ChevronRight
                            className={`relative z-10 w-3 h-3 transition-transform ${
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
            style={{ background: "var(--sidebar-user-avatar)" }}
          >
            {user.name.slice(0, 1)}
          </div>
          <div className="min-w-0">
            <div
              className="text-xs font-semibold truncate"
              style={{ color: "var(--sidebar-title)" }}
            >
              {user.name} · {roleInfo.shortLabel}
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
    <div className="min-h-screen flex text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 sidebar-obsidian flex-col border-r sticky top-0 h-screen transition-colors duration-200">
        {sidebarBody}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs lg:hidden flex"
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
        <header className="sticky top-0 z-30 header-surface backdrop-blur-xl border-b px-4 lg:px-6 py-3 flex items-center justify-between gap-3 transition-colors duration-200">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600"
              aria-label="打开菜单"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span
              className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border ${roleInfo.badgeColor}`}
            >
              {roleInfo.label}
            </span>
            {user.project && (
              <span className="text-xs text-slate-500 font-medium">
                归属项目：{user.project}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeSwitcher />
            <span className="text-xs font-semibold text-slate-700 hidden sm:inline">
              {user.name}
            </span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white/80 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/50 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> 退出登录
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
