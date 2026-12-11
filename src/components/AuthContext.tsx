"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ROLES, RoleDefinition, RoleKey } from "@/lib/domain";
import { PermissionKey } from "@/lib/rbac";

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: RoleKey;
  roles: RoleKey[];
  project: string;
  projects: string[];
  employeeCode: string;
  email: string;
  isActive: boolean;
  department: string;
  teacherProfileId: string | null;
  mentorProfileId: string | null;
  permissions: PermissionKey[];
  authSource?: "sso" | "password";
}

interface AuthContextValue {
  user: AuthUser | null;
  roleInfo: RoleDefinition | null;
  loading: boolean;
  can: (perm: PermissionKey) => boolean;
  hasRole: (...roles: RoleKey[]) => boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  roleInfo: null,
  loading: true,
  can: () => false,
  hasRole: () => false,
  refresh: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      setUser(data.user || null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!loading && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [loading, user, pathname, router]);

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.replace("/login");
  };

  const can = useCallback(
    (perm: PermissionKey) => Boolean(user?.permissions?.includes(perm)),
    [user]
  );

  const hasRole = useCallback(
    (...targetRoles: RoleKey[]) => {
      if (!user) return false;
      const list = user.roles && user.roles.length > 0 ? user.roles : [user.role];
      return targetRoles.some((r) => list.includes(r));
    },
    [user]
  );

  const roleInfo = user ? ROLES[user.role] : null;

  return (
    <AuthContext.Provider value={{ user, roleInfo, loading, can, hasRole, refresh, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
