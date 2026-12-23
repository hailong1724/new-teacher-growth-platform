"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { History, Layers, Plus, Send, Sliders, MessageCircle, X } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { BentoCard, SelectField, StatusBadge, TactileCheckbox } from "@/components/ui/Primitives";
import { displayRoleLabel } from "@/lib/ui-copy";
import { PROJECTS, CAMPUSES, DRAW_GROUPS, WEBHOOK_EVENT_LABELS } from "@/lib/domain";
import type { TeachingResourceItem } from "@/app/api/config/route";
import {
  applyModuleMode,
  DEFAULT_MODULE_FLAGS,
  normalizeModuleFlags,
  type ModuleFlags,
  type PlatformMode,
} from "@/lib/module-flags";

const TEACHING_RESOURCE_CATEGORIES = ["示范课", "备课包", "家长沟通", "入职指引"] as const;

const BEIJING_MIN_FMT = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatBeijingMinute(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16).replace("T", " ");
  return BEIJING_MIN_FMT.format(d).replace(/\//g, "-");
}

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
  const [savedConfig, setSavedConfig] = useState<typeof config | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  // 群提醒勾选顺序不影响设置。仅在比较时排序，不改变保存内容。
  const comparableConfig = (value: typeof config) =>
    JSON.stringify({ ...value, webhookEvents: [...value.webhookEvents].sort() });
  const hasUnsavedChanges = savedConfig !== null && comparableConfig(config) !== comparableConfig(savedConfig);
  const [newProjectInput, setNewProjectInput] = useState("");
  const [newDrawGroupInput, setNewDrawGroupInput] = useState("");
  const [newCampusInput, setNewCampusInput] = useState("");
  const [showBatchCampuses, setShowBatchCampuses] = useState(false);
  const [batchCampusesText, setBatchCampusesText] = useState("");
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>([]);
  const [configAuditTotal, setConfigAuditTotal] = useState(0);
  const [webhookLogsTotal, setWebhookLogsTotal] = useState(0);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [testWebhookResult, setTestWebhookResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [cfgMsg, setCfgMsg] = useState("");
  const [cfgErr, setCfgErr] = useState("");
  const [resources, setResources] = useState<TeachingResourceItem[]>([]);
  const [resourceDraft, setResourceDraft] = useState<Omit<TeachingResourceItem, "id">>({
    title: "",
    category: "示范课",
    project: "全部",
    url: "",
    desc: "",
  });
  const [editingResourceId, setEditingResourceId] = useState<string | null>(null);
  const [resourceMsg, setResourceMsg] = useState("");
  const [resourceErr, setResourceErr] = useState("");
  const [savingResources, setSavingResources] = useState(false);
  const [moduleFlags, setModuleFlags] = useState<ModuleFlags>({ ...DEFAULT_MODULE_FLAGS });
  const [savedModuleFlags, setSavedModuleFlags] = useState<ModuleFlags | null>(null);
  const [savingModuleFlags, setSavingModuleFlags] = useState(false);
  const [moduleFlagsMsg, setModuleFlagsMsg] = useState("");
  const [moduleFlagsErr, setModuleFlagsErr] = useState("");
  const moduleFlagsDirty =
    savedModuleFlags !== null &&
    JSON.stringify(moduleFlags) !== JSON.stringify(savedModuleFlags);
  const moduleFlagsDirtyRef = useRef(false);
  moduleFlagsDirtyRef.current = moduleFlagsDirty;

  const loadConfig = useCallback((scope: "all" | "config" | "resources" | "logs" = "all") => {
    return fetch("/api/config")
      .then(async r => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((d) => {
        if ((scope === "all" || scope === "config") && d.config) {
          const loaded = {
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
          };
          setConfig(loaded);
          setSavedConfig(loaded);
          // 仅全量加载或模块开关无未保存改动时才同步模块开关，避免覆盖用户草稿
          if (scope === "all" || !moduleFlagsDirtyRef.current) {
            const loadedFlags = normalizeModuleFlags(d.moduleFlags);
            setModuleFlags(loadedFlags);
            setSavedModuleFlags(loadedFlags);
          }
        }
        if (scope === "all" || scope === "resources") {
          const list = d.config?.teachingResources ?? d.teachingResources;
          if (Array.isArray(list)) setResources(list);
        }
        setAuditLogs(d.auditLogs || []);
        setWebhookLogs(d.webhookLogs || []);
        setConfigAuditTotal(Number(d.configAuditTotal) || 0);
        setWebhookLogsTotal(Number(d.webhookLogsTotal) || 0);
      })
      .catch(() => setCfgErr("暂时无法加载最新设置，请刷新页面核对。"));
  }, []);

  useEffect(() => {
    if (!canEditConfig) return;
    loadConfig();
  }, [canEditConfig, loadConfig]);

  if (user && !canEditConfig) {
    return (
      <SettingsNoAccess />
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
    setSavingConfig(true);
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (res.ok) {
        setSavedConfig(config);
        setCfgMsg("规则配置已保存并生效。");
        window.dispatchEvent(new Event("platform-config-changed"));
        await loadConfig("config");
      } else {
        setCfgErr(data.error?.replace(/字典/g, "选项") || "保存失败");
      }
    } catch {
      setCfgErr("暂时无法确认保存结果，请刷新页面核对。");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSelectModuleMode = (mode: PlatformMode) => {
    setModuleFlags(applyModuleMode(mode));
    setModuleFlagsMsg("");
    setModuleFlagsErr("");
  };

  const handleSaveModuleFlags = async () => {
    setModuleFlagsMsg("");
    setModuleFlagsErr("");
    setSavingModuleFlags(true);
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moduleFlags }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModuleFlagsErr(data.error || "保存失败，请稍后再试。");
        return;
      }
      const savedFlags = normalizeModuleFlags(data.moduleFlags);
      setModuleFlags(savedFlags);
      setSavedModuleFlags(savedFlags);
      setModuleFlagsMsg("平台运行模式与模块开关已保存，导航与入口已同步更新。");
      window.dispatchEvent(new Event("platform-config-changed"));
      await loadConfig("logs");
    } catch {
      setModuleFlagsErr("暂时无法确认保存结果，请刷新页面核对。");
    } finally {
      setSavingModuleFlags(false);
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
    setTestWebhookResult(null);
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
      const ok = res.ok && data.status === "sent";
      setTestWebhookResult({
        ok,
        text: ok
          ? "测试消息已发送，请在群聊中查看。"
          : "测试消息未发送，请检查机器人类型和接收地址。",
      });
      loadConfig("logs");
    } catch {
      setTestWebhookResult({ ok: false, text: "暂时无法确认发送结果，请查看群聊或稍后重试。" });
    } finally {
      setTestingWebhook(false);
    }
  };

  const weightSum =
    Number(config.mentorWeight) +
    Number(config.businessWeight) +
    Number(config.dailyWeight);

  const resetResourceDraft = () => {
    setResourceDraft({ title: "", category: "示范课", project: "全部", url: "", desc: "" });
    setEditingResourceId(null);
  };

  const handleUpsertResource = () => {
    setResourceErr("");
    setResourceMsg("");
    const title = resourceDraft.title.trim();
    const url = resourceDraft.url.trim();
    if (!title || title.length > 60) {
      setResourceErr("资源名称须为 1–60 字");
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      setResourceErr("链接必须以 http:// 或 https:// 开头");
      return;
    }
    if (resourceDraft.desc.trim().length > 120) {
      setResourceErr("一句话说明最多 120 字");
      return;
    }
    const item: TeachingResourceItem = {
      id: editingResourceId || `res-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title,
      category: resourceDraft.category,
      project: resourceDraft.project || "全部",
      url,
      desc: resourceDraft.desc.trim(),
    };
    setResources((prev) =>
      editingResourceId ? prev.map((r) => (r.id === editingResourceId ? item : r)) : [...prev, item]
    );
    resetResourceDraft();
    setResourceMsg("已加入待保存列表，点击「保存教学资源链接」后全站生效");
  };

  const handleEditResource = (r: TeachingResourceItem) => {
    setEditingResourceId(r.id);
    setResourceDraft({ title: r.title, category: r.category, project: r.project, url: r.url, desc: r.desc });
    setResourceErr("");
    setResourceMsg("");
  };

  const handleRemoveResource = (id: string) => {
    setResources((prev) => prev.filter((r) => r.id !== id));
    if (editingResourceId === id) resetResourceDraft();
    setResourceMsg("已从待保存列表移除，点击「保存教学资源链接」后全站生效");
  };

  const handleSaveResources = async () => {
    setResourceMsg("");
    setResourceErr("");
    let nextResources = resources;
    let mergedDraft = false;
    const draftTitle = resourceDraft.title.trim();
    const draftUrl = resourceDraft.url.trim();
    const draftDesc = resourceDraft.desc.trim();
    if (draftTitle || draftUrl || draftDesc) {
      if (!draftTitle || draftTitle.length > 60) {
        setResourceErr("草稿框中还有未添加到列表的内容：资源名称须为 1–60 字，请补全或清空后再保存。");
        return;
      }
      if (!/^https?:\/\//i.test(draftUrl)) {
        setResourceErr("草稿框中还有未添加到列表的内容：链接必须以 http:// 或 https:// 开头，请补全或清空后再保存。");
        return;
      }
      if (draftDesc.length > 120) {
        setResourceErr("草稿框中还有未添加到列表的内容：一句话说明最多 120 字，请修改或清空后再保存。");
        return;
      }
      const item: TeachingResourceItem = {
        id: editingResourceId || `res-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: draftTitle,
        category: resourceDraft.category,
        project: resourceDraft.project || "全部",
        url: draftUrl,
        desc: draftDesc,
      };
      nextResources = editingResourceId
        ? resources.map((r) => (r.id === editingResourceId ? item : r))
        : [...resources, item];
      mergedDraft = true;
    }

    setSavingResources(true);
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teachingResources: nextResources }),
      });
      const data = await res.json();
      if (res.ok) {
        const list = data.config?.teachingResources ?? data.teachingResources;
        if (Array.isArray(list)) setResources(list);
        else setResources(nextResources);
        if (mergedDraft) resetResourceDraft();
        setResourceMsg(
          mergedDraft
            ? "已将草稿框内容合并入列表并保存，新师现在可以查看。"
            : "教学资源链接已保存，新师现在可以查看。"
        );
        loadConfig("logs");
      } else {
        setResourceErr(data.error || "保存失败");
      }
    } finally {
      setSavingResources(false);
    }
  };

  return (
    <PageWrapper className="space-y-6 text-(--page-text)">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            业务规则与提醒配置
          </h1>
          <p className="text-sm text-secondary mt-1">
            设置试用期评分占比、带教跟进提醒和培训要求，管理项目、校区与群消息。
          </p>
        </div>
        {user && (
          <span className="text-xs px-3 py-1 rounded-full surface-subtle text-secondary font-semibold border border-(--border-subtle)">
            当前身份：{user.name}（{displayRoleLabel(user.role)}）
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 items-start lg:grid-cols-5 gap-6">
        <form onSubmit={handleSaveConfig} className="min-w-0 lg:col-span-3">
          <BentoCard>
            <fieldset disabled={savingConfig || !savedConfig} className="min-w-0 space-y-4">
              {hasUnsavedChanges && (
                <p role="status" className="surface-warm-soft sticky top-3 z-10 rounded-xl border p-3 text-sm font-semibold shadow-sm">
                  配置已修改，记得点击下方「保存规则配置」使其生效
                </p>
              )}
              <h2 className="font-extrabold text-(--page-text) flex items-center gap-2">
                <Sliders className="w-5 h-5 text-brand" />
                试用期评分与培训规则
              </h2>

              <div className="space-y-4 text-sm">
                <div>
                  <label className="block text-xs font-bold text-brand mb-1">
                    导师带教（%）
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
                    <label className="block text-xs font-semibold text-secondary mb-1">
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
                    <label className="block text-xs font-semibold text-secondary mb-1">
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
                  评分占比合计：
                  <strong className={weightSum === 100 ? "text-(--growth-text)" : "text-(--danger-text)"}>
                    {weightSum}%
                  </strong>
                  {weightSum !== 100 && (
                    <span className="ml-2 text-(--danger-text)">（三项评分占比合计须等于 100%）</span>
                  )}
                </div>

                <h3 className="border-t border-(--border-subtle) pt-4 font-bold">带教跟进提醒与稳定期窗口</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  {([
                    { key: "mentorOverdueDays", label: "前4周提醒周期（天）", min: 1, max: 60,
                      hint: "入职前 4 周，超过这个天数未交带教记录就会提醒导师。" },
                    { key: "mentorOverdueDaysLate", label: "第5周起提醒周期（天）", min: 1, max: 90,
                      hint: "从第 5 周起，天数越短，越早提醒导师补交记录。" },
                    { key: "shortChurnDays", label: "入职稳定期观察天数", min: 7, max: 365,
                      hint: "决定人才分析中统计入职后多少天内的离职情况。" },
                    { key: "pointsThreshold", label: "标准营达标积分（分）", min: 1, max: 55,
                      hint: "培训期次未单独设置时，按此分值判断积分是否达标（范围 1–55 分，上限 55 分）。" },
                    { key: "maxRetrainRounds", label: "最多可再次培训的次数", min: 0, max: 5,
                      hint: "限制每位新师再次参加培训的次数，填 0 表示不安排。" },
                  ] as const).map(({ key, label, min, max, hint }) => (
                    <label key={key} className="block text-xs font-semibold text-secondary">
                      {label}
                      <input type="number" min={min} max={max} value={config[key]}
                        onChange={e => setConfig({ ...config, [key]: Number(e.target.value) })}
                        className="input-refined mt-1 w-full px-3 py-2 text-sm font-bold" />
                      <span className="mt-1 block font-normal leading-relaxed text-muted">{hint}</span>
                    </label>
                  ))}
                </div>

                {/* 终试抽签分组选项 */}
                <div className="pt-2 border-t border-(--border-subtle) space-y-2.5">
                  <label className="block text-xs font-bold text-secondary">
                    终试抽签分组选项
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {config.drawGroups.map((g) => (
                      <span
                        key={g}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full surface-brand-soft text-xs font-semibold"
                      >
                        {g}
                        {config.drawGroups.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDrawGroup(g)}
                            title={`移除 ${g}`}
                            className="text-brand hover:text-(--danger-text) cursor-pointer"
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
                      className="input-refined min-w-0 flex-1 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddDrawGroup}
                      className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" /> 添加组别
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-(--border-subtle) space-y-2.5">
                  <label className="block text-xs font-bold text-secondary">
                    业务项目选项
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {config.projects.map((p) => (
                      <span
                        key={p}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full surface-brand-soft text-xs font-semibold"
                      >
                        {p}
                        {config.projects.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveProject(p)}
                            title={`移除 ${p}`}
                            className="text-brand hover:text-(--danger-text) cursor-pointer"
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
                      className="input-refined min-w-0 flex-1 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddProject}
                      className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" /> 添加项目
                    </button>
                  </div>
                </div>

                {/* 校区名称选项 */}
                <div className="pt-2 border-t border-(--border-subtle) space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-secondary">
                      校区名称选项（共 {config.campuses.length} 个）
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowBatchCampuses((v) => !v)}
                      className="text-xs font-semibold text-brand hover:underline cursor-pointer"
                    >
                      {showBatchCampuses ? "收起批量粘贴" : "+ 批量粘贴导入校区"}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-0.5">
                    {config.campuses.map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full surface-brand-soft text-xs font-semibold"
                      >
                        {c}
                        {config.campuses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveCampus(c)}
                            title={`移除 ${c}`}
                            className="text-brand hover:text-(--danger-text) cursor-pointer"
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
                      className="input-refined min-w-0 flex-1 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddCampus}
                      className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" /> 添加校区
                    </button>
                  </div>
                  {showBatchCampuses && (
                    <div className="p-3 rounded-xl surface-brand-soft space-y-2 text-xs">
                      <textarea
                        rows={3}
                        value={batchCampusesText}
                        onChange={(e) => setBatchCampusesText(e.target.value)}
                        placeholder="从 Excel 复制校区列直接粘贴到这里，支持换行、逗号或顿号分隔（自动去重追加）..."
                        className="input-refined w-full px-3 py-2 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowBatchCampuses(false)}
                          className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={handleBatchImportCampuses}
                          className="px-3 py-1 rounded-lg btn-primary-glow font-semibold cursor-pointer"
                        >
                          确认追加到校区列表
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                {/* 群机器人提醒 */}
                <div className="pt-4 border-t border-(--border-subtle) space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-(--page-text) flex items-center gap-1.5">
                      <MessageCircle className="w-4 h-4 text-brand" />
                      企业微信 / 钉钉群机器人提醒
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.webhookEnabled}
                        onChange={(e) =>
                          setConfig({ ...config, webhookEnabled: e.target.checked })
                        }
                      />
                      <span>自动发送群提醒</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div>
                      <SelectField label="机器人类型"
                        value={config.webhookPlatform}
                        onChange={(e) =>
                          setConfig({ ...config, webhookPlatform: e.target.value })
                        }
                        className="text-xs"
                      >
                        <option value="wecom">企业微信群机器人</option>
                        <option value="dingtalk">钉钉群机器人</option>
                        <option value="generic">通用群消息格式</option>
                      </SelectField>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-secondary mb-1">群机器人接收地址</label>
                      <div className="flex gap-2">
                        <input
                          value={config.webhookUrl}
                          onChange={(e) => setConfig({ ...config, webhookUrl: e.target.value })}
                          placeholder="粘贴群机器人的接收地址"
                          className="input-refined min-w-0 flex-1 px-3 py-2 font-mono text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={handleTestWebhook}
                          disabled={testingWebhook}
                          className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {testingWebhook ? "测试中..." : "发送测试消息"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {testWebhookResult && (
                    <div
                      role={testWebhookResult.ok ? "status" : "alert"}
                      className={`p-2 rounded-lg border text-xs font-semibold ${
                        testWebhookResult.ok ? "surface-growth-soft" : "surface-danger-soft"
                      }`}
                    >
                      {testWebhookResult.text}
                    </div>
                  )}

                  <div>
                    <div className="text-[11px] font-semibold text-secondary mb-1.5">
                      选择需要在群里提醒的事项。新师提交的适应求助正文默认保密，不会发进群聊。
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {Object.entries(WEBHOOK_EVENT_LABELS).map(([evKey, evLabel]) => {
                        const checked = config.webhookEvents.includes(evKey);
                        return (
                          <label
                            key={evKey}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer ${
                              checked
                                ? "surface-brand-soft border-(--brand-color) text-brand font-semibold"
                                : "surface-subtle border-(--border-subtle) text-secondary"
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
                <div role="alert" className="p-2.5 rounded-xl surface-danger-soft border text-xs font-semibold">
                  {cfgErr}
                </div>
              )}
              {cfgMsg && !hasUnsavedChanges && !cfgErr && (
                <div className="p-2.5 rounded-xl surface-growth-soft border text-xs font-semibold">
                  {cfgMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={weightSum !== 100}
                className="btn-primary-glow w-full py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? "保存中…" : "保存规则配置"}
              </button>
            </fieldset>
          </BentoCard>
        </form>

        <div className="min-w-0 lg:col-span-2 space-y-6">
          <BentoCard className="space-y-3">
            <h2 className="font-extrabold text-(--page-text) text-sm flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-brand" /> 最近群消息发送记录
              {webhookLogsTotal > webhookLogs.length && (
                <span className="text-[11px] font-normal text-muted">
                  最近 {webhookLogs.length} 条，共 {webhookLogsTotal} 条
                </span>
              )}
            </h2>
            {webhookLogs.length === 0 ? (
              <div className="py-5 text-center text-xs text-muted">
                暂无群消息发送记录
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
                {webhookLogs.map((wl) => (
                  <div key={wl.id} className="p-2.5 rounded-xl surface-subtle space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-(--page-text) truncate">{wl.eventType === "test_webhook" ? "群机器人测试消息" : wl.title}</span>
                      <StatusBadge className="shrink-0" tone={wl.status === "sent" ? "success" : "danger"}
                        label={wl.status === "sent" ? "已发送" : "未发送，请检查群设置"} />
                    </div>
                    <div className="text-[10px] text-muted">
                      {wl.platform === "wecom" ? "企业微信" : wl.platform === "dingtalk" ? "钉钉" : "通用群消息"} · {WEBHOOK_EVENT_LABELS[wl.eventType] || "群消息"} ·{" "}
                      {formatBeijingMinute(wl.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>

          <BentoCard className="space-y-3">
            <h2 className="font-extrabold text-(--page-text) text-sm flex items-center gap-2">
              <History className="w-4 h-4 text-secondary" /> 配置与权限变更记录
              {configAuditTotal > auditLogs.length && (
                <span className="text-[11px] font-normal text-muted">
                  最近 {auditLogs.length} 条，共 {configAuditTotal} 条
                </span>
              )}
            </h2>
            {auditLogs.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted">
                暂无配置变更记录
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {auditLogs.map((l) => (
                  <div key={l.id} className="p-3 rounded-xl surface-subtle text-xs">
                    <div className="font-semibold text-(--page-text)">
                      {l.operatorName}（{displayRoleLabel(l.operatorRole)}）
                    </div>
                    <div className="text-secondary mt-1">{l.summary
                      .replace(/角色与权限矩阵（RBAC）|角色权限矩阵/g, "角色权限")
                      .replace(/短离/g, "入职稳定期").replace(/导师督办/g, "带教跟进提醒")
                      .replace(/签发/g, "生成")}</div>
                    <div className="text-[11px] text-muted mt-1">
                      {formatBeijingMinute(l.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </BentoCard>
        </div>
      </div>

      {/* 平台运行模式与模块开关 */}
      <BentoCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-(--page-text) flex items-center gap-2">
            <Layers className="w-5 h-5 text-brand" />
            平台运行模式与模块开关
          </h2>
          <StatusBadge
            tone={moduleFlags.mode === "lightweight" ? "warm" : "success"}
            label={moduleFlags.mode === "lightweight" ? "轻量成长看板模式" : "全流程完整模式"}
          />
        </div>
        <p className="text-xs text-secondary">
          先选一种运行模式，再按需微调模块。保存后刷新页面即可看到导航与入口变化。
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={moduleFlags.mode === "full"}
            onClick={() => handleSelectModuleMode("full")}
            className={`rounded-xl border p-3 text-left motion-safe:transition-colors ${
              moduleFlags.mode === "full"
                ? "surface-brand-soft border-(--brand-color)"
                : "surface-subtle border-(--border-subtle)"
            }`}
          >
            <span className="block text-sm font-bold text-(--page-text)">
              全流程完整模式（默认）
            </span>
            <span className="mt-1 block text-xs leading-relaxed text-secondary">
              保留岗前训练营、求助处理台与全部过程管控，适合按完整流程运行的团队。
            </span>
          </button>
          <button
            type="button"
            aria-pressed={moduleFlags.mode === "lightweight"}
            onClick={() => handleSelectModuleMode("lightweight")}
            className={`rounded-xl border p-3 text-left motion-safe:transition-colors ${
              moduleFlags.mode === "lightweight"
                ? "surface-brand-soft border-(--brand-color)"
                : "surface-subtle border-(--border-subtle)"
            }`}
          >
            <span className="block text-sm font-bold text-(--page-text)">
              轻量成长看板模式（推荐先试跑）
            </span>
            <span className="mt-1 block text-xs leading-relaxed text-secondary">
              先收起岗前训练营等重流程，让新师聚焦成长看板，跑顺后再按需逐步开启。
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-(--border-subtle) pt-4 sm:grid-cols-2">
          <TactileCheckbox
            checked={moduleFlags.onboardingCamp}
            onChange={(checked) => setModuleFlags((prev) => ({ ...prev, onboardingCamp: checked }))}
            label="岗前训练营与积分"
            description="新师入职后的岗前训练营、积分与结营赛课。关闭后入口会收起，历史记录仍保留。"
          />
          <TactileCheckbox
            checked={moduleFlags.supportDesk}
            onChange={(checked) => setModuleFlags((prev) => ({ ...prev, supportDesk: checked }))}
            label="保密求助处理台"
            description="新师可匿名提交适应求助，由处理台统一跟进。"
          />
          <TactileCheckbox
            checked={moduleFlags.adaptationCheck}
            onChange={(checked) => setModuleFlags((prev) => ({ ...prev, adaptationCheck: checked }))}
            label="入职初期关怀卡"
            description="入职初期主动关怀提醒，帮助新师尽快适应。"
          />
          <TactileCheckbox
            checked={moduleFlags.advancedGovernance}
            onChange={(checked) => setModuleFlags((prev) => ({ ...prev, advancedGovernance: checked }))}
            label="终试初判指定等进阶管控"
            description="终试初判、指定评委等更严格的过程管控。"
          />
          <TactileCheckbox
            checked={moduleFlags.focusedNewTeacherMode}
            onChange={(checked) =>
              setModuleFlags((prev) => ({ ...prev, focusedNewTeacherMode: checked }))
            }
            label="新师端聚焦成长看板"
            description="新师首页只保留成长看板，减少无关入口。"
          />
          <TactileCheckbox
            checked={moduleFlags.probationReview}
            onChange={(checked) =>
              setModuleFlags((prev) => ({ ...prev, probationReview: checked }))
            }
            label="阶段评估与转正审批页签"
            description="关闭后档案详情页隐藏转正审批页签，仅保留成长与带教记录；历史审批数据完整保留，随时可重新开启。"
          />
        </div>

        {moduleFlagsErr && (
          <div role="alert" className="surface-danger-soft rounded-xl border p-2.5 text-xs font-semibold">
            {moduleFlagsErr}
          </div>
        )}
        {moduleFlagsMsg && !moduleFlagsDirty && !moduleFlagsErr && (
          <div role="status" className="surface-growth-soft rounded-xl border p-2.5 text-xs font-semibold">
            {moduleFlagsMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">
            {moduleFlagsDirty ? "模块开关有修改，保存后生效。" : "当前配置已是最新。"}
          </span>
          <button
            type="button"
            onClick={handleSaveModuleFlags}
            disabled={savingModuleFlags || !moduleFlagsDirty}
            className="btn-primary-glow rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {savingModuleFlags ? "保存中…" : "保存模块开关"}
          </button>
        </div>
      </BentoCard>

      {/* 新师教学资源快捷链接 */}
      <BentoCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-(--page-text) flex items-center gap-2">
            <Sliders className="w-5 h-5 text-brand" />
            新师教学资源快捷链接
          </h2>
          <span className="text-xs text-secondary">
            共 {resources.length} 条 · 保存后展示在新师端「今日与本周」的教学资源快捷入口
          </span>
        </div>
        <p className="text-xs text-secondary">
          添加示范课、备课包、家长沟通或入职指引链接。选择「全部项目」时所有新师可见，选择具体项目时仅对应项目的新师可见。
        </p>

        {resources.length > 0 && (
          <div className="space-y-2">
            {resources.map((r) => (
              <div
                key={r.id}
                className="p-3 rounded-xl surface-subtle text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 max-w-full space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full surface-brand-soft font-bold">
                      {r.category}
                    </span>
                    <span className="font-bold text-(--page-text)">{r.title}</span>
                    <span className="text-muted">{r.project === "全部" ? "全部项目" : r.project}</span>
                  </div>
                  <div className="text-secondary max-w-full truncate sm:max-w-xl">{r.url}</div>
                  {r.desc && <div className="text-secondary">{r.desc}</div>}
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEditResource(r)}
                    className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveResource(r.id)}
                    className="px-2.5 py-1 rounded-lg surface-danger-soft border hover:underline font-semibold cursor-pointer"
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="p-4 rounded-xl surface-brand-soft space-y-2.5 text-xs">
          <div className="font-bold text-brand">
            {editingResourceId ? "编辑资源链接" : "添加资源链接"}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={resourceDraft.title}
              maxLength={60}
              onChange={(e) => setResourceDraft({ ...resourceDraft, title: e.target.value })}
              placeholder="资源名称（≤60字），如：S1 示范课合集"
              className="input-refined min-w-0 px-3 py-2"
            />
            <SelectField aria-label="资源类别"
              value={resourceDraft.category}
              onChange={(e) =>
                setResourceDraft({
                  ...resourceDraft,
                  category: e.target.value as TeachingResourceItem["category"],
                })
              }
              className="text-xs font-semibold"
            >
              {TEACHING_RESOURCE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </SelectField>
            <SelectField aria-label="资源所属项目"
              value={resourceDraft.project}
              onChange={(e) => setResourceDraft({ ...resourceDraft, project: e.target.value })}
              className="text-xs font-semibold"
            >
              <option value="全部">全部项目</option>
              {config.projects.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </SelectField>
          </div>
          <input
            value={resourceDraft.url}
            onChange={(e) => setResourceDraft({ ...resourceDraft, url: e.target.value })}
            placeholder="https://...（仅支持 http/https 链接）"
            className="input-refined w-full px-3 py-2 font-mono text-[11px]"
          />
          <input
            value={resourceDraft.desc}
            maxLength={120}
            onChange={(e) => setResourceDraft({ ...resourceDraft, desc: e.target.value })}
            placeholder="一句话说明（选填，≤120字），如：入职首月必看的双语故事示范课"
            className="input-refined w-full px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            {editingResourceId && (
              <button
                type="button"
                onClick={resetResourceDraft}
                className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
              >
                取消编辑
              </button>
            )}
            <button
              type="button"
              onClick={handleUpsertResource}
              className="px-3 py-1.5 rounded-lg btn-primary-glow font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {editingResourceId ? "更新到列表" : "添加到列表"}
            </button>
          </div>
        </div>

        {resourceErr && (
          <div role="alert" className="p-2.5 rounded-xl surface-danger-soft border text-xs font-semibold">{resourceErr}</div>
        )}
        {resourceMsg && (
          <div className="p-2.5 rounded-xl surface-growth-soft border text-xs font-semibold">{resourceMsg}</div>
        )}

        <button
          type="button"
          onClick={handleSaveResources}
          disabled={savingResources}
          className="btn-primary-glow w-full sm:w-auto px-6 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
        >
          {savingResources ? "保存中..." : "保存教学资源链接"}
        </button>
      </BentoCard>
    </PageWrapper>
  );
}
