"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GraduationCap, ChevronDown, ChevronUp, LogIn } from "lucide-react";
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

export default function LoginPage() {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const [username, setUsername] = useState("");
  const [activating,setActivating]=useState(false);
  const [code,setCode]=useState("");
  const [activated,setActivated]=useState(false);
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
      .then((d) => setDemoAccounts(d.demoAccounts || []));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (activating) {
        const res=await fetch("/api/auth/activate",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({username,code,password}),
        });
        const data=await res.json();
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
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="card-surface p-7 lg:p-8 space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 flex items-center justify-center shadow-md">
              <GraduationCap className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">新教师成长管理平台</h1>
              <p className="text-xs text-slate-500 mt-0.5">素质素养事业线 · 账号安全登录</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {activated && <p role="status" className="text-sm text-teal-800">已设置个人密码，请使用新密码登录。</p>}
            {activating && <p className="text-sm text-slate-600">首次使用或重置密码时，请向账号管理员单独领取激活码。有效期为 24 小时。</p>}
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">登录账号</label>
              <input
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="请输入登录账号"
                className="input-refined w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            {activating && <label className="block text-xs font-semibold text-slate-600">个人激活码
              <input required autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value)}
                placeholder="粘贴个人激活码" className="input-refined mt-1.5 w-full px-3.5 py-2.5 text-sm"/>
            </label>}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">{activating ? "个人新密码（8 至 128 位，需含字母与数字）" : "密码"}</label>
              <input
                required
                type="password"
                autoComplete={activating?"new-password":"current-password"} minLength={activating ? 8 : undefined} maxLength={activating?128:undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码"
                className="input-refined w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary-glow w-full py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? "提交中…" : activating ? "确认设置个人密码" : "登录系统"}
            </button>
          </form>
          <button type="button" disabled={submitting} className="w-full text-sm font-semibold text-indigo-700"
            onClick={()=>{setActivating(!activating);setError("");setActivated(false);setCode("");setPassword("");}}>
            {activating?"返回账号登录":"新师首次激活或重置密码"}
          </button>

          {/* 仅在 ENABLE_DEMO_ACCOUNTS=true 环境显示测试账号快捷填入 */}
          {!activating && demoAccounts.length > 0 && (
            <div className="pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDemo(!showDemo)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-500 hover:text-indigo-600 cursor-pointer"
              >
                <span>演示测试账号快捷填入（初始密码均为 123456）</span>
                {showDemo ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showDemo && (
                <div className="mt-3 grid grid-cols-1 gap-1.5 max-h-64 overflow-y-auto pr-1">
                  {demoAccounts.map((acc) => {
                    const r = ROLES[acc.role];
                    return (
                      <button
                        key={acc.username}
                        type="button"
                        onClick={() => {
                          setUsername(acc.username);
                          setPassword("123456");
                        }}
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200/80 hover:border-indigo-300 hover:bg-indigo-50/50 text-left transition-colors cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            {acc.name}{" "}
                            <span className="font-mono font-normal text-slate-400">
                              ({acc.username})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">{acc.department}</div>
                        </div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap ${
                            r?.badgeColor || "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {r?.label || acc.role}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
