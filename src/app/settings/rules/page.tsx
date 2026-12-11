"use client";

import React, { useCallback, useEffect, useState } from "react";
import { History, Plus, Sliders, X } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { PROJECTS, ROLES } from "@/lib/domain";

interface AuditLog {
  id: string;
  operatorName: string;
  operatorRole: string;
  summary: string;
  createdAt: string;
}

export default function SettingsRulesPage() {
  const { user, can } = useAuth();
  const canEditConfig = can("manage_config");

  const [config, setConfig] = useState({
    mentorWeight: 60,
    businessWeight: 20,
    dailyWeight: 20,
    pointsThreshold: 50,
    shortChurnDays: 90,
    mentorOverdueDays: 7,
    projects: [...PROJECTS] as string[],
  });
  const [newProjectInput, setNewProjectInput] = useState("");
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [cfgMsg, setCfgMsg] = useState("");
  const [cfgErr, setCfgErr] = useState("");

  const loadConfig = useCallback(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d) => {
        if (d.config) {
          setConfig({
            mentorWeight: d.config.mentorWeight ?? 60,
            businessWeight: d.config.businessWeight ?? 20,
            dailyWeight: d.config.dailyWeight ?? 20,
            pointsThreshold: d.config.pointsThreshold ?? 50,
            shortChurnDays: d.config.shortChurnDays ?? 90,
            mentorOverdueDays: d.config.mentorOverdueDays ?? 7,
            projects:
              Array.isArray(d.config.projects) && d.config.projects.length > 0
                ? d.config.projects
                : [...PROJECTS],
          });
        }
        setAuditLogs(d.auditLogs || []);
      });
  }, []);

  useEffect(() => {
    if (!canEditConfig) return;
    loadConfig();
  }, [canEditConfig, loadConfig]);

  if (user && !canEditConfig) {
    return (
      <SettingsNoAccess title="当前角色无权访问业务规则与字典（请联系系统管理员处理或授权）" />
    );
  }

  const handleAddProject = () => {
    const trimmed = newProjectInput.trim();
    if (!trimmed) return;
    if (config.projects.includes(trimmed)) {
      setNewProjectInput("");
      return;
    }
    setConfig({ ...config, projects: [...config.projects, trimmed] });
    setNewProjectInput("");
  };

  const handleRemoveProject = (name: string) => {
    if (config.projects.length <= 1) return;
    setConfig({
      ...config,
      projects: config.projects.filter((p) => p !== name),
    });
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setCfgMsg("");
    setCfgErr("");
    const res = await fetch("/api/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (res.ok) {
      setCfgMsg("配置与业务字典已更新并全站生效");
      loadConfig();
    } else {
      setCfgErr(data.error || "保存失败");
    }
  };

  const weightSum =
    Number(config.mentorWeight) +
    Number(config.businessWeight) +
    Number(config.dailyWeight);

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            业务规则与字典
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            配置试用期评估权重、导师督办逾期与短离预警窗口、积分门槛，以及全站通用的业务项目下拉字典。
          </p>
        </div>
        {user && (
          <span className="text-xs px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
            当前身份：{user.name}（{ROLES[user.role]?.label || user.role}）
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form onSubmit={handleSaveConfig} className="lg:col-span-3 card-surface p-6 space-y-4">
          <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
            <Sliders className="w-5 h-5 text-indigo-600" />
            系统权重与业务规则配置
          </h2>

          <div className="space-y-4 text-sm">
            <div>
              <label className="block text-xs font-bold text-amber-900 mb-1">
                导师带教权重（%）
              </label>
              <input
                type="number"
                value={config.mentorWeight}
                onChange={(e) =>
                  setConfig({ ...config, mentorWeight: Number(e.target.value) })
                }
                className="input-refined w-full px-3 py-2 font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  授课转化（%）
                </label>
                <input
                  type="number"
                  value={config.businessWeight}
                  onChange={(e) =>
                    setConfig({ ...config, businessWeight: Number(e.target.value) })
                  }
                  className="input-refined w-full px-3 py-2 font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  项目日常（%）
                </label>
                <input
                  type="number"
                  value={config.dailyWeight}
                  onChange={(e) =>
                    setConfig({ ...config, dailyWeight: Number(e.target.value) })
                  }
                  className="input-refined w-full px-3 py-2 font-semibold"
                />
              </div>
            </div>

            <div className="text-xs">
              权重合计：
              <strong className={weightSum === 100 ? "text-emerald-700" : "text-rose-600"}>
                {weightSum}%
              </strong>
              {weightSum !== 100 && (
                <span className="ml-2 text-rose-600">（三项权重合计须等于 100%）</span>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  导师督办逾期（天）
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={config.mentorOverdueDays}
                  onChange={(e) =>
                    setConfig({ ...config, mentorOverdueDays: Number(e.target.value) })
                  }
                  className="input-refined w-full px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  短离预警窗口（天）
                </label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={config.shortChurnDays}
                  onChange={(e) =>
                    setConfig({ ...config, shortChurnDays: Number(e.target.value) })
                  }
                  className="input-refined w-full px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  训练营积分门槛（分）
                </label>
                <input
                  type="number"
                  min={1}
                  max={55}
                  value={config.pointsThreshold}
                  onChange={(e) =>
                    setConfig({ ...config, pointsThreshold: Number(e.target.value) })
                  }
                  className="input-refined w-full px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <label className="block text-xs font-bold text-slate-700">
                业务项目字典（全站下拉同步）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {config.projects.map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-900 border border-indigo-200 text-xs font-semibold"
                  >
                    {p}
                    {config.projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveProject(p)}
                        title={`移除 ${p}`}
                        className="text-indigo-500 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={newProjectInput}
                  onChange={(e) => setNewProjectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddProject();
                    }
                  }}
                  placeholder="输入新业务项目名称"
                  className="input-refined flex-1 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddProject}
                  className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> 添加项目
                </button>
              </div>
            </div>
          </div>

          {cfgErr && (
            <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
              {cfgErr}
            </div>
          )}
          {cfgMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold">
              {cfgMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={weightSum !== 100}
            className="btn-primary-glow w-full py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            保存配置
          </button>
        </form>

        <div className="lg:col-span-2 card-surface p-6 space-y-3">
          <h2 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" /> 配置与权限变更记录
          </h2>
          {auditLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              暂无配置变更记录
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
              {auditLogs.map((l) => (
                <div key={l.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div className="font-semibold text-slate-800">
                    {l.operatorName}（{l.operatorRole}）
                  </div>
                  <div className="text-slate-600 mt-1">{l.summary}</div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {l.createdAt.slice(0, 16).replace("T", " ")}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageWrapper>
  );
}
