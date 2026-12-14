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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState("");
  const [activation, setActivation] = useState<Activation | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  if (!canRequestActivation(can)) return null;

  const issue = async () => {
    if (issuing) return;
    setIssuing(true);
    setIssueError("");
    setCopyStatus("");
    try {
      const response = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "issue_activation", teacherProfileId }),
      });
      const data = await response.json();
      if (!response.ok) {
        setIssueError(data.error || "生成邀请激活码失败，请稍后重试");
        return;
      }
      setActivation(data);
      setConfirmOpen(false);
    } catch {
      setIssueError("未收到生成结果，请重新生成并仅使用最新的激活码。");
    } finally {
      setIssuing(false);
    }
  };

  const closeConfirm = () => {
    setConfirmOpen(false);
    setIssueError("");
  };

  const closeActivation = () => {
    setActivation(null);
    setCopyStatus("");
  };

  const copyCode = async () => {
    if (!activation) return;
    try {
      await navigator.clipboard.writeText(activation.code);
      setCopyStatus("激活码已复制");
    } catch {
      setCopyStatus("无法自动复制，请选中激活码手动复制");
    }
  };

  const copyInvitation = async () => {
    if (!activation) return;
    try {
      await navigator.clipboard.writeText(invitationText);
      setCopyStatus("完整欢迎指引已复制，可私信发给本人");
    } catch {
      setCopyStatus("无法自动复制，请选中预览文本手动复制");
    }
  };

  const loginUrl = typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";
  const invitationText = activation
    ? `${activation.name}老师你好！欢迎加入素质素养大家庭 🌱\n请使用以下信息登录「新教师成长管理平台」并设置个人密码（24小时内有效）：\n· 登录入口：${loginUrl}\n· 登录账号：${activation.username}\n· 一次性激活码：${activation.code}\n打开登录页点击底部「新师首次激活或重置密码」，按提示输入即可完成。`
    : "";

  return (
    <>
      <button
        type="button"
        disabled={issuing || !!activation}
        onClick={() => {
          setIssueError("");
          setConfirmOpen(true);
        }}
        className="btn-secondary !py-1.5 !px-3 text-xs font-semibold cursor-pointer disabled:opacity-50"
      >
        {issuing ? "生成中…" : "邀请新师激活"}
      </button>

      {confirmOpen && createPortal(
        <ModalPortal open onClose={closeConfirm} maxWidth="max-w-md">
          <div role="dialog" aria-modal="true" aria-label="邀请新师激活" className="space-y-4 text-sm">
            <h2 className="text-lg font-extrabold">邀请「{name}」激活个人账号</h2>
            <p className="text-secondary text-xs leading-relaxed">
              点击生成后，系统会创建一枚 24 小时有效的一次性激活码。请私信发给「{name}」，TA
              可在登录页自行设置个人密码（若之前设过密码，原密码与登录状态会同步失效）。
            </p>
            {issueError && (
              <div role="alert" className="p-2.5 rounded-xl surface-danger-soft text-xs font-semibold">
                {issueError}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeConfirm}
                className="btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                autoFocus
                onClick={issue}
                disabled={issuing}
                className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {issuing ? "生成中..." : "生成邀请激活码"}
              </button>
            </div>
          </div>
        </ModalPortal>,
        document.body
      )}

      {activation && createPortal(
        <ModalPortal open onClose={closeActivation} maxWidth="max-w-md">
          <div role="dialog" aria-modal="true" aria-label="新师激活邀请" className="space-y-4 text-sm">
            <h2 className="text-lg font-extrabold">激活邀请已生成</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-xs">
              <dt className="font-semibold text-secondary">姓名</dt>
              <dd className="break-all">{activation.name}</dd>
              <dt className="font-semibold text-secondary">登录账号</dt>
              <dd className="font-mono select-all break-all">{activation.username}</dd>
              <dt className="font-semibold text-secondary">一次性激活码</dt>
              <dd className="font-mono font-bold text-brand select-all break-all">{activation.code}</dd>
              <dt className="font-semibold text-secondary">有效期至</dt>
              <dd className="break-all">{new Date(activation.expiresAt).toLocaleString("zh-CN")}</dd>
            </dl>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-secondary">完整欢迎指引（可直接私信发送）：</p>
              <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed rounded-xl border border-(--border-subtle) surface-subtle p-3 font-sans">{invitationText}</pre>
            </div>
            <p className="p-2.5 rounded-xl surface-warm-soft text-xs font-semibold">
              仅本次展示，关闭弹窗后无法再次查看，建议直接复制下方完整欢迎指引私发给本人。
            </p>
            {copyStatus && (
              <p role="status" className="text-xs font-semibold surface-growth-soft rounded-lg p-2">
                {copyStatus}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeActivation}
                className="btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={copyCode}
                className="btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                仅复制激活码
              </button>
              <button
                type="button"
                autoFocus
                onClick={copyInvitation}
                className="btn-primary-glow px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                一键复制完整欢迎指引
              </button>
            </div>
          </div>
        </ModalPortal>,
        document.body
      )}
    </>
  );
}
