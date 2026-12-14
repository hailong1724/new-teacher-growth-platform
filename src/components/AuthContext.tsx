"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { ROLES, RoleDefinition, RoleKey } from "@/lib/domain";
import { canRequestActivation, PermissionKey } from "@/lib/rbac";
import { ModalPortal } from "./ui/MotionPrimitives";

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
  teacherStage?: string | null;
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

type Activation = { name: string; username: string; code: string; expiresAt: number };

export function IssueActivationButton({ teacherProfileId, name }: { teacherProfileId: string; name: string }) {
  const { can } = useAuth();
  const [issuing, setIssuing] = useState(false);
  const [activation, setActivation] = useState<Activation | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  if (!canRequestActivation(can)) return null;

  const issue = async () => {
    if (issuing || activation || !window.confirm(
      `确认给「${name}」签发激活码？签发后，原密码、旧激活码和原有本地登录会话将失效。`
    )) return;
    setIssuing(true);
    setCopyStatus("");
    try {
      const response = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "issue_activation", teacherProfileId }),
      });
      const data = await response.json();
      if (!response.ok) return window.alert(data.error || "签发失败");
      setActivation(data);
    } catch {
      window.alert("未收到签发结果，请重新签发并仅使用最新的激活码。");
    } finally {
      setIssuing(false);
    }
  };

  const close = () => {
    setActivation(null);
    setCopyStatus("");
  };
  const copy = async () => {
    if (!activation) return;
    try {
      await navigator.clipboard.writeText(activation.code);
      setCopyStatus("激活码已复制");
    } catch {
      setCopyStatus("无法自动复制，请选中激活码手动复制");
    }
  };

  return (
    <>
      <button type="button" disabled={issuing || !!activation} onClick={issue}
        className="px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-semibold cursor-pointer disabled:opacity-50">
        {issuing ? "签发中…" : "签发激活码"}
      </button>
      {activation && createPortal(
        <ModalPortal open onClose={close} maxWidth="max-w-md">
          <div role="dialog" aria-modal="true" aria-label="新师个人激活码" className="space-y-4 text-sm text-slate-800">
            <h2 className="text-lg font-bold">新师个人激活码</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-2 break-all">
              <dt>姓名</dt><dd>{activation.name}</dd>
              <dt>登录账号</dt><dd className="font-mono select-all">{activation.username}</dd>
              <dt>一次性激活码</dt><dd className="font-mono font-bold text-indigo-800 select-all">{activation.code}</dd>
              <dt>有效期至</dt><dd>{new Date(activation.expiresAt).toLocaleString("zh-CN")}（24小时内有效）</dd>
            </dl>
            <p className="text-amber-800">仅本次展示，关闭弹窗后无法再次查看，请私下发给本人到登录页设置密码。</p>
            <p role="status">{copyStatus}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="rounded-lg border px-3 py-2">关闭</button>
              <button type="button" autoFocus onClick={copy} className="btn-primary-glow rounded-lg px-3 py-2">复制激活码</button>
            </div>
          </div>
        </ModalPortal>,
        document.body
      )}
    </>
  );
}
