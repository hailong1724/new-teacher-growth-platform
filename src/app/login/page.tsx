"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown, KeyRound, LockKeyhole, UserRound } from "lucide-react";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { CampusMark } from "@/components/ui/Illustrations";
import { PROJECT_MASCOT_LIST } from "@/lib/illustrations";
import { StatusBadge } from "@/components/ui/Primitives";
import { useAuth } from "@/components/AuthContext";
import { ROLES, RoleKey, getDefaultHomePath } from "@/lib/domain";

interface DemoAccount {
  username: string;
  name: string;
  role: RoleKey;
  roles?: RoleKey[];
  project: string;
  department: string;
}

const welcomePanel = (
  <section className="hero-aurora flex flex-col justify-between rounded-none px-5 py-5 text-white shadow-none sm:px-9 lg:min-h-[608px] lg:px-10 lg:py-10">
    <div className="flex items-center gap-2.5">
      <CampusMark className="size-8 shrink-0 text-(--sidebar-logo-icon) lg:size-10" />
      <h1 className="text-sm font-bold sm:text-lg">
        新教师成长管理平台
        <span className="text-xs font-medium max-[355px]:block sm:text-sm">
          <span className="max-[355px]:hidden"> · </span>素质素养事业线
        </span>
      </h1>
    </div>
    <div className="mt-4 flex flex-col gap-3 sm:mt-6 lg:block">
      <p className="text-[clamp(0.95rem,4vw,1.2rem)] leading-relaxed font-semibold tracking-wide sm:text-xl lg:text-[1.875rem]">
        从第一堂磨课到独立登台，<br />记录每一次拔节生长。
      </p>
      <div
        aria-label="四大业务项目吉祥物欢迎你"
        className="mt-3 grid grid-cols-4 items-end gap-2 sm:gap-3 lg:mt-8"
      >
        {PROJECT_MASCOT_LIST.map((mascot) => (
          <figure key={mascot.label} className="flex min-w-0 flex-col items-center gap-1.5">
            <div className="flex aspect-[3/4] w-full items-end justify-center">
              <img
                src={mascot.src}
                alt={mascot.alt}
                width={mascot.width}
                height={mascot.height}
                decoding="async"
                fetchPriority="high"
                className="h-full w-auto max-w-full object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.28)]"
              />
            </div>
            <figcaption className="rounded-full bg-black/22 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-white/95 sm:text-xs">
              {mascot.label}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
    <ol className="mt-4 flex items-center justify-between rounded-full bg-black/20 px-3 py-2 text-xs font-medium sm:px-5 lg:text-sm">
      {["播种", "破土", "含苞", "绽放"].map((stage, i) => (
        <li key={stage} className="flex items-center gap-1.5 sm:gap-2">
          <span className="text-(--warm-soft) tabular-nums">0{i + 1}</span>
          {stage}
        </li>
      ))}
    </ol>
  </section>
);

export default function LoginPage() {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const [username, setUsername] = useState("");
  const [activating, setActivating] = useState(false);
  const [code, setCode] = useState("");
  const [activated, setActivated] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    if (user) {
      router.replace(getDefaultHomePath(user.roles && user.roles.length > 0 ? user.roles : user.role));
    }
  }, [user, router]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setDemoAccounts(d.demoAccounts || []))
      .catch(() => setDemoAccounts([]));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (activating) {
        const res = await fetch("/api/auth/activate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, code, password }),
        });
        const data = await res.json();
        setSubmitting(false);
        if (!res.ok) return setError(data.error || "激活失败");
        setActivated(true);
        setActivating(false);
        setCode("");
        setPassword("");
        return;
      }
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "登录失败");
        setSubmitting(false);
        return;
      }
      await refresh();
      const roles =
        Array.isArray(data.user.roles) && data.user.roles.length > 0
          ? (data.user.roles as RoleKey[])
          : ([data.user.role] as RoleKey[]);
      router.replace(getDefaultHomePath(roles));
    } catch {
      setError("网络异常，请重试");
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center px-3 py-4 sm:p-8">
      <div className="card-surface grid w-full max-w-lg overflow-hidden rounded-[1.6rem] bg-(--surface-card) lg:max-w-5xl lg:grid-cols-2">
        {welcomePanel}

        <section className="flex min-w-0 flex-col px-5 py-6 sm:px-10 sm:py-8 lg:px-14 lg:py-10">
          <div className="flex justify-end">
            <ThemeSwitcher />
          </div>
          <div className="my-auto pt-5 lg:py-8">
            <h2 className="text-2xl font-bold tracking-tight lg:text-3xl">
              {activating ? "设置个人密码" : "欢迎回来"}
            </h2>
            {!activating && (
              <p className="mt-2 text-sm leading-relaxed text-secondary">
                已有账号的同事请直接登录；新加入的老师可点击下方完成首次激活。
              </p>
            )}
            <form onSubmit={handleSubmit} className="mt-5 space-y-4 lg:mt-7 lg:space-y-5">
              {activated && (
                <p role="status" className="surface-growth-soft rounded-xl border p-3 text-sm">
                  已设置个人密码，请使用新密码登录。
                </p>
              )}
              {activating && (
                <p className="text-secondary text-sm leading-relaxed">
                  首次使用或忘记密码，请联系师训老师或 HR 领取一次性激活码。自生成起 24 小时内有效，请以最新邀请的截止时间为准。
                </p>
              )}
              {error && <p role="alert" className="surface-danger-soft rounded-xl border p-3 text-sm font-medium">{error}</p>}
              <label className="block text-sm font-semibold">
                登录账号
                <span className="relative mt-2 block">
                  <UserRound aria-hidden="true" className="text-secondary absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
                  <input
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="请输入登录账号"
                    className="input-refined h-12 w-full pr-3 pl-10 text-base font-normal sm:text-sm"
                  />
                </span>
              </label>
              {activating && (
                <label className="block text-sm font-semibold">
                  个人激活码
                  <span className="relative mt-2 block">
                    <KeyRound aria-hidden="true" className="text-secondary absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
                    <input
                      required
                      autoComplete="one-time-code"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="粘贴个人激活码"
                      className="input-refined h-12 w-full pr-3 pl-10 text-base font-normal sm:text-sm"
                    />
                  </span>
                </label>
              )}
              <label className="block text-sm font-semibold">
                {activating ? "设置个人密码（至少 8 位，需包含字母和数字）" : "密码"}
                <span className="relative mt-2 block">
                  <LockKeyhole aria-hidden="true" className="text-secondary absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
                  <input
                    required
                    type="password"
                    autoComplete={activating ? "new-password" : "current-password"}
                    minLength={activating ? 8 : undefined}
                    maxLength={activating ? 128 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="请输入密码"
                    className="input-refined h-12 w-full pr-3 pl-10 text-base font-normal sm:text-sm"
                  />
                </span>
              </label>
              <button type="submit" disabled={submitting}
                className="btn-primary-glow mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold">
                {submitting ? "提交中…" : activating ? "确认设置个人密码" : "进入工作台"}
                <ArrowRight aria-hidden="true" className="size-4" />
              </button>
            </form>
            <button type="button" disabled={submitting}
              className="text-brand mt-4 w-full cursor-pointer py-1 text-sm font-semibold underline-offset-4 hover:underline"
              onClick={() => {
                setActivating(!activating);
                setError("");
                setActivated(false);
                setCode("");
                setPassword("");
              }}>
              {activating ? "返回账号登录" : "新师首次激活或重置密码"}
            </button>
          </div>

          {/* 仅在 ENABLE_DEMO_ACCOUNTS=true 环境显示测试账号快捷填入 */}
          {!activating && demoAccounts.length > 0 && (
            <div className="mt-4 border-t border-(--border-subtle) pt-4">
              <button type="button" aria-expanded={showDemo} onClick={() => setShowDemo((open) => !open)}
                className="text-secondary flex w-full cursor-pointer items-center justify-between gap-1 text-left text-xs font-semibold hover:text-(--brand-text)">
                演示测试账号快捷填入（初始密码均为 123456）
                <ChevronDown aria-hidden="true" className={`size-4 shrink-0 motion-safe:transition-transform ${showDemo ? "rotate-180" : ""}`} />
              </button>
              {showDemo && (
                <div className="mt-3 grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto p-1">
                  {demoAccounts.map((acc) => (
                    <button key={acc.username} type="button"
                      onClick={() => {
                        setUsername(acc.username);
                        setPassword("123456");
                      }}
                      className="btn-secondary justify-between p-2.5 text-left">
                      <span className="min-w-0 text-xs font-bold wrap-anywhere">
                        {acc.name} <span className="text-secondary font-mono font-normal">({acc.username})</span>
                        <span className="text-secondary mt-1 block font-normal">{acc.department}</span>
                      </span>
                      <StatusBadge label={ROLES[acc.role]?.label || acc.role} className="shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
