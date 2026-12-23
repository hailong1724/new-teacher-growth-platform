"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { GLOBAL_SCOPE_ROLES, PROJECTS, PROJECT_LEAD_ROLES, TRAINING_OPS_ROLES } from "@/lib/domain";

export interface ProjectScopeContextValue {
  /** 业务数据筛选使用的项目值："全部" 表示查看当前有权限的全部项目。 */
  selectedProject: string;
  /** 实际生效的单项目（单项目锁定角色直接返回其唯一所属项目，其余同 selectedProject）。 */
  effectiveProject: string;
  setSelectedProject: (next: string) => void;
  availableProjects: string[];
  allProjectsLabel: string;
  isGlobalScope: boolean;
  isLockedSingle: boolean;
  canSwitch: boolean;
  showWorkspaceSwitcher: boolean;
  /** 用于识别是否已处于 AppShell 提供的真实全局空间内。 */
  hasProvider: boolean;
}

const DEFAULT_VALUE: ProjectScopeContextValue = {
  selectedProject: "全部",
  effectiveProject: "全部",
  setSelectedProject: () => {},
  availableProjects: [...PROJECTS],
  allProjectsLabel: "全部项目",
  isGlobalScope: true,
  isLockedSingle: false,
  canSwitch: false,
  showWorkspaceSwitcher: false,
  hasProvider: false,
};

const ProjectScopeContext = createContext<ProjectScopeContextValue>(DEFAULT_VALUE);

function storageKeyForUser(userId?: string | null) {
  return `kt_scope_project_${userId || "anon"}`;
}

export function ProjectScopeProvider({
  allProjects,
  projectsLoaded = true,
  children,
}: {
  allProjects: readonly string[];
  projectsLoaded?: boolean;
  children: React.ReactNode;
}) {
  const { user, hasRole } = useAuth();
  const [scopeState, setScopeState] = useState<{ ownerId: string; project: string }>({
    ownerId: "",
    project: "全部",
  });
  const restoredForRef = useRef<string | null>(null);

  const userRoles = useMemo(
    () => (user ? (user.roles && user.roles.length > 0 ? user.roles : [user.role]) : []),
    [user]
  );

  const isPersonalOnly = useMemo(
    () => userRoles.length > 0 && userRoles.every((r) => r === "new_teacher" || r === "mentor"),
    [userRoles]
  );

  // 纯 sys_admin（或仅兼新师/导师、无其他业务管理角色）不显示左侧全局项目切换器
  const isSysAdminOnly = useMemo(
    () =>
      userRoles.length > 0 &&
      userRoles.includes("sys_admin") &&
      userRoles.every((r) => r === "sys_admin" || r === "new_teacher" || r === "mentor"),
    [userRoles]
  );

  const isGlobalScope = Boolean(
    user &&
      (hasRole(...GLOBAL_SCOPE_ROLES, "sys_admin") ||
        // 培训运营 / 师训主管若兼全局角色已在上面涵盖；仅纯项目负责人或单科培训师按个人所属项目限定
        (hasRole(...TRAINING_OPS_ROLES) && !hasRole(...PROJECT_LEAD_ROLES)))
  );

  const userAssignedProjects = useMemo(() => {
    if (!user) return [];
    const raw =
      user.projects && user.projects.length > 0
        ? user.projects
        : user.project
          ? [user.project]
          : [];
    return Array.from(
      new Set(
        raw
          .map((p) => (p || "").trim())
          .filter((p) => p && p !== "待分配" && p !== "全部")
      )
    );
  }, [user]);

  const availableProjects = useMemo(() => {
    if (!user || isPersonalOnly) return [];
    if (isGlobalScope) {
      const merged = Array.from(
        new Set([
          ...(allProjects.length > 0 ? allProjects : PROJECTS),
          ...userAssignedProjects,
        ])
      ).filter((p) => p && p !== "待分配" && p !== "全部");
      return merged;
    }
    return userAssignedProjects;
  }, [user, isPersonalOnly, isGlobalScope, allProjects, userAssignedProjects]);

  const isLockedSingle = !isPersonalOnly && !isGlobalScope && availableProjects.length === 1;
  const canSwitch =
    !isPersonalOnly &&
    !isSysAdminOnly &&
    (isGlobalScope ? availableProjects.length > 0 : availableProjects.length > 1);
  const showWorkspaceSwitcher = !isPersonalOnly && !isSysAdminOnly && availableProjects.length > 0;
  const allProjectsLabel = isGlobalScope ? "全部项目" : "全部负责项目";

  const userId = user?.id || "";

  // 登录用户变化或首次挂载时，等待 /api/config 加载出最新 availableProjects 后再从 URL ?project= 或 sessionStorage 恢复
  useEffect(() => {
    if (typeof window === "undefined" || !userId || !projectsLoaded) return;
    if (restoredForRef.current === userId) return;
    restoredForRef.current = userId;

    if (!canSwitch) {
      setScopeState({ ownerId: userId, project: "全部" });
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const urlProject = params.get("project")?.trim() || "";
    const saved = window.sessionStorage.getItem(storageKeyForUser(userId)) || "";
    const candidate = urlProject || saved;
    if (candidate && candidate !== "全部" && availableProjects.includes(candidate)) {
      setScopeState({ ownerId: userId, project: candidate });
    } else {
      setScopeState({ ownerId: userId, project: "全部" });
    }
  }, [userId, projectsLoaded, canSwitch, availableProjects]);

  // 异步项目列表更新后校验：若原选定项目不在可用清单内则自动重置为全部
  useEffect(() => {
    if (!projectsLoaded || !userId || availableProjects.length === 0) return;
    if (scopeState.ownerId === userId && scopeState.project !== "全部") {
      if (!canSwitch || !availableProjects.includes(scopeState.project)) {
        setScopeState({ ownerId: userId, project: "全部" });
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(storageKeyForUser(userId));
        }
      }
    }
  }, [projectsLoaded, userId, availableProjects, canSwitch, scopeState]);

  const selectedProject =
    !userId || !canSwitch || scopeState.ownerId !== userId
      ? "全部"
      : scopeState.project || "全部";

  const effectiveProject = isLockedSingle ? availableProjects[0] : selectedProject;

  const setSelectedProject = useCallback(
    (next: string) => {
      if (!userId || !canSwitch) return;
      const clean = (next || "").trim();
      const normalized =
        !clean || clean === "全部" || !availableProjects.includes(clean)
          ? "全部"
          : clean;
      setScopeState({ ownerId: userId, project: normalized });
      if (typeof window !== "undefined") {
        const key = storageKeyForUser(userId);
        if (normalized === "全部") window.sessionStorage.removeItem(key);
        else window.sessionStorage.setItem(key, normalized);
      }
    },
    [userId, canSwitch, availableProjects]
  );

  const value = useMemo<ProjectScopeContextValue>(
    () => ({
      selectedProject,
      effectiveProject,
      setSelectedProject,
      availableProjects,
      allProjectsLabel,
      isGlobalScope,
      isLockedSingle,
      canSwitch,
      showWorkspaceSwitcher,
      hasProvider: true,
    }),
    [
      selectedProject,
      effectiveProject,
      setSelectedProject,
      availableProjects,
      allProjectsLabel,
      isGlobalScope,
      isLockedSingle,
      canSwitch,
      showWorkspaceSwitcher,
    ]
  );

  return (
    <ProjectScopeContext.Provider value={value}>
      {children}
    </ProjectScopeContext.Provider>
  );
}

export function useProjectScope() {
  return useContext(ProjectScopeContext);
}
