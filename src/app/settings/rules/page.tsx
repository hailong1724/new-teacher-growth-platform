"use client";

import React, { useCallback, useEffect, useState } from "react";
import { History, Plus, Send, Sliders, Webhook, X } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { PROJECTS, CAMPUSES, DRAW_GROUPS, ROLES, WEBHOOK_EVENT_LABELS } from "@/lib/domain";

interface AuditLog {
  id: string;
  operatorName: string;
  operatorRole: string;
  summary: string;
  createdAt: string;
}

interface WebhookLog {
  id: string;
  eventType: string;
  platform: string;
  title: string;
  status: string;
  responseCode: number | null;
  errorMessage: string;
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
    maxRetrainRounds: 1,
    shortChurnDays: 90,
    mentorOverdueDays: 7,
    mentorOverdueDaysLate: 14,
    projects: [...PROJECTS] as string[],
    drawGroups: [...DRAW_GROUPS] as string[],
    campuses: [...CAMPUSES] as string[],
    webhookEnabled: false,
    webhookPlatform: "wecom",
    webhookUrl: "",
    webhookEvents: Object.keys(WEBHOOK_EVENT_LABELS),
  });
  const [newProjectInput, setNewProjectInput] = useState("");
  const [newDrawGroupInput, setNewDrawGroupInput] = useState("");
  const [newCampusInput, setNewCampusInput] = useState("");
  const [showBatchCampuses, setShowBatchCampuses] = useState(false);
  const [batchCampusesText, setBatchCampusesText] = useState("");
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>([]);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [testWebhookMsg, setTestWebhookMsg] = useState("");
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
            maxRetrainRounds: d.config.maxRetrainRounds ?? 1,
            shortChurnDays: d.config.shortChurnDays ?? 90,
            mentorOverdueDays: d.config.mentorOverdueDays ?? 7,
            mentorOverdueDaysLate: d.config.mentorOverdueDaysLate ?? 14,
            projects:
              Array.isArray(d.config.projects) && d.config.projects.length > 0
                ? d.config.projects
                : [...PROJECTS],
            drawGroups:
              Array.isArray(d.config.drawGroups) && d.config.drawGroups.length > 0
                ? d.config.drawGroups
                : [...DRAW_GROUPS],
            campuses:
              Array.isArray(d.config.campuses) && d.config.campuses.length > 0
                ? d.config.campuses
                : [...CAMPUSES],
            webhookEnabled: Boolean(d.config.webhookEnabled),
            webhookPlatform: d.config.webhookPlatform || "wecom",
            webhookUrl: d.config.webhookUrl || "",
            webhookEvents:
              Array.isArray(d.config.webhookEvents)
                ? d.config.webhookEvents
                : Object.keys(WEBHOOK_EVENT_LABELS),
          });
        }
        setAuditLogs(d.auditLogs || []);
        setWebhookLogs(d.webhookLogs || []);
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

  const handleAddDrawGroup = () => {
    const trimmed = newDrawGroupInput.trim();
    if (!trimmed) return;
    if (config.drawGroups.includes(trimmed)) {
      setNewDrawGroupInput("");
      return;
    }
    setConfig({ ...config, drawGroups: [...config.drawGroups, trimmed] });
    setNewDrawGroupInput("");
  };

  const handleRemoveDrawGroup = (name: string) => {
    if (config.drawGroups.length <= 1) return;
    setConfig({
      ...config,
      drawGroups: config.drawGroups.filter((g) => g !== name),
    });
  };

  const handleAddCampus = () => {
    const trimmed = newCampusInput.trim();
    if (!trimmed) return;
    if (config.campuses.includes(trimmed)) {
      setNewCampusInput("");
      return;
    }
    setConfig({ ...config, campuses: [...config.campuses, trimmed] });
    setNewCampusInput("");
  };

  const handleRemoveCampus = (name: string) => {
    if (config.campuses.length <= 1) return;
    setConfig({
      ...config,
      campuses: config.campuses.filter((c) => c !== name),
    });
  };

  const handleBatchImportCampuses = () => {
    const tokens = batchCampusesText
      .split(/[\n,，、;；]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;
    const merged = Array.from(new Set([...config.campuses, ...tokens]));
    setConfig({ ...config, campuses: merged });
    setBatchCampusesText("");
    setShowBatchCampuses(false);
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
      setCfgMsg("配置与 Webhook 规则已更新并全站生效");
      loadConfig();
    } else {
      setCfgErr(data.error || "保存失败");
    }
  };

  const handleToggleWebhookEvent = (ev: string) => {
    setConfig((prev) => ({
      ...prev,
      webhookEvents: prev.webhookEvents.includes(ev)
        ? prev.webhookEvents.filter((k) => k !== ev)
        : [...prev.webhookEvents, ev],
    }));
  };

  const handleTestWebhook = async () => {
    setTestWebhookMsg("");
    setTestingWebhook(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_webhook",
          webhookUrl: config.webhookUrl,
          webhookPlatform: config.webhookPlatform,
        }),
      });
      const data = await res.json();
      if (data.status === "sent") {
        setTestWebhookMsg(`✓ 测试消息已发送（HTTP ${data.responseCode || 200}）`);
      } else {
        setTestWebhookMsg(`✗ 推送未成功：${data.errorMessage || data.status}`);
      }
      loadConfig();
    } finally {
      setTestingWebhook(false);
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

            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  前4周高频督办（天）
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
                  第5周起常规督办（天）
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={config.mentorOverdueDaysLate}
                  onChange={(e) =>
                    setConfig({ ...config, mentorOverdueDaysLate: Number(e.target.value) })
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
                  标准营积分门槛（分）
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={config.pointsThreshold}
                  onChange={(e) =>
                    setConfig({ ...config, pointsThreshold: Number(e.target.value) })
                  }
                  className="input-refined w-full px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  允许二培上限次数
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={config.maxRetrainRounds}
                  onChange={(e) =>
                    setConfig({ ...config, maxRetrainRounds: Number(e.target.value) })
                  }
                  className="input-refined w-full px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            {/* 终试抽签组别字典 */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <label className="block text-xs font-bold text-slate-700">
                终试抽签组别字典（同步终试考核抽签队列）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {config.drawGroups.map((g) => (
                  <span
                    key={g}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-50 text-violet-900 border border-violet-200 text-xs font-semibold"
                  >
                    {g}
                    {config.drawGroups.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveDrawGroup(g)}
                        title={`移除 ${g}`}
                        className="text-violet-500 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={newDrawGroupInput}
                  onChange={(e) => setNewDrawGroupInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddDrawGroup();
                    }
                  }}
                  placeholder="输入新抽签组别名称"
                  className="input-refined flex-1 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddDrawGroup}
                  className="px-3 py-1.5 rounded-xl border border-violet-200 bg-white hover:bg-violet-50 text-violet-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> 添加组别
                </button>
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

            {/* 校区字典（支持 28+ 校区批量粘贴） */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-700">
                  校区字典配置（共 {config.campuses.length} 个 · 支持 28+ 校区一键批量粘贴）
                </label>
                <button
                  type="button"
                  onClick={() => setShowBatchCampuses((v) => !v)}
                  className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                >
                  {showBatchCampuses ? "收起批量粘贴" : "+ 批量粘贴导入校区"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-0.5">
                {config.campuses.map((c) => (
                  <span
                    key={c}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 text-teal-900 border border-teal-200 text-xs font-semibold"
                  >
                    {c}
                    {config.campuses.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCampus(c)}
                        title={`移除 ${c}`}
                        className="text-teal-600 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={newCampusInput}
                  onChange={(e) => setNewCampusInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCampus();
                    }
                  }}
                  placeholder="输入单个校区名称"
                  className="input-refined flex-1 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddCampus}
                  className="px-3 py-1.5 rounded-xl border border-teal-200 bg-white hover:bg-teal-50 text-teal-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> 添加校区
                </button>
              </div>
              {showBatchCampuses && (
                <div className="p-3 rounded-xl bg-teal-50/50 border border-teal-200 space-y-2 text-xs">
                  <textarea
                    rows={3}
                    value={batchCampusesText}
                    onChange={(e) => setBatchCampusesText(e.target.value)}
                    placeholder="从 Excel 复制校区列直接粘贴到这里，支持换行、逗号或顿号分隔（自动去重追加）..."
                    className="input-refined w-full px-3 py-2 text-xs bg-white"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBatchCampuses(false)}
                      className="px-3 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleBatchImportCampuses}
                      className="px-3 py-1 rounded-lg bg-teal-600 text-white font-semibold cursor-pointer"
                    >
                      确认追加到校区列表
                    </button>
                  </div>
                </div>
              )}
            </div>
            {/* Webhook 群机器人推送配置 */}
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Webhook className="w-4 h-4 text-indigo-600" />
                  企微 / 钉钉群机器人 Webhook 推送配置
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.webhookEnabled}
                    onChange={(e) =>
                      setConfig({ ...config, webhookEnabled: e.target.checked })
                    }
                  />
                  <span>启用外部群机器人自动推送</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">机器人类型</label>
                  <select
                    value={config.webhookPlatform}
                    onChange={(e) =>
                      setConfig({ ...config, webhookPlatform: e.target.value })
                    }
                    className="input-refined w-full px-3 py-2"
                  >
                    <option value="wecom">企业微信群机器人</option>
                    <option value="dingtalk">钉钉群机器人</option>
                    <option value="generic">通用 JSON Webhook</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Webhook 地址</label>
                  <div className="flex gap-2">
                    <input
                      value={config.webhookUrl}
                      onChange={(e) => setConfig({ ...config, webhookUrl: e.target.value })}
                      placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
                      className="input-refined flex-1 px-3 py-2 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={handleTestWebhook}
                      disabled={testingWebhook}
                      className="px-3 py-2 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {testingWebhook ? "测试中..." : "测试推送"}
                    </button>
                  </div>
                </div>
              </div>

              {testWebhookMsg && (
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
                  {testWebhookMsg}
                </div>
              )}

              <div>
                <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
                  勾选触发群推送的业务节点（新师适应求助正文严格脱敏，不进群聊）：
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {Object.entries(WEBHOOK_EVENT_LABELS).map(([evKey, evLabel]) => {
                    const checked = config.webhookEvents.includes(evKey);
                    return (
                      <label
                        key={evKey}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer ${
                          checked
                            ? "bg-indigo-50 border-indigo-200 text-indigo-900 font-semibold"
                            : "bg-slate-50 border-slate-200 text-slate-600"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleWebhookEvent(evKey)}
                        />
                        <span>{evLabel}</span>
                      </label>
                    );
                  })}
                </div>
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

        <div className="lg:col-span-2 space-y-6">
          <div className="card-surface p-6 space-y-3">
            <h2 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
              <Webhook className="w-4 h-4 text-indigo-600" /> 最近 Webhook 推送投递日志
            </h2>
            {webhookLogs.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-400">
                暂无 Webhook 推送记录
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
                {webhookLogs.map((wl) => (
                  <div key={wl.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 truncate">{wl.title}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          wl.status === "sent"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {wl.status === "sent"
                          ? `成功 (${wl.responseCode || 200})`
                          : `失败 ${wl.errorMessage || ""}`}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {wl.platform} · {WEBHOOK_EVENT_LABELS[wl.eventType] || wl.eventType} ·{" "}
                      {wl.createdAt.slice(0, 16).replace("T", " ")}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-surface p-6 space-y-3">
            <h2 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" /> 配置与权限变更记录
            </h2>
            {auditLogs.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                暂无配置变更记录
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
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
      </div>
    </PageWrapper>
  );
}
