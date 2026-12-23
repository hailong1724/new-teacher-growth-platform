"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  PlusCircle,
  RefreshCw,
  Save,
  Sliders,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import {
  BentoCard,
  EmptyState,
  SelectField,
  StatusBadge,
} from "@/components/ui/Primitives";
import { CANONICAL_CAPABILITIES } from "@/lib/capability-taxonomy";
import { PROJECTS } from "@/lib/domain";
import { courses } from "@/lib/practice";
import type { RubricGradeBand, RubricItemDef, RubricSectionDef } from "@/lib/rubric-template";
import {
  displayGrowthTierLabel,
  displayRubricSceneLabel,
} from "@/lib/ui-copy";

interface RubricVersion {
  id: string;
  familyId?: string;
  familyCode?: string;
  familyName?: string;
  scene?: string;
  project?: string;
  version: number;
  isPublished?: boolean;
  createdBy?: string;
  createdAt?: string;
  gradeMode?: string;
  alertThresholdPct?: number;
  publicMode?: string;
  items?: RubricItemDef[] | null;
  sections?: RubricSectionDef[] | null;
  gradeBands?: RubricGradeBand[] | null;
  hydrated?: {
    items?: RubricItemDef[] | null;
    sections?: RubricSectionDef[] | null;
    gradeBands?: RubricGradeBand[] | null;
  } | null;
}

interface RubricFamily {
  id: string;
  code: string;
  name: string;
  scene: string;
  project: string;
  description?: string;
  isActive?: boolean;
  versionCount?: number;
  latestVersion?: RubricVersion | null;
  versions?: RubricVersion[];
}

interface RubricBinding {
  id?: string;
  scene: string;
  project: string;
  courseLevel: string;
  templateVersionId: string;
  templateVersion?: {
    id?: string;
    version?: number;
    family?: { name?: string; code?: string; scene?: string; project?: string } | null;
  } | null;
}

interface RubricTemplatesResponse {
  families?: RubricFamily[];
  defaultBindings?: RubricBinding[];
  error?: string;
}

const PUBLIC_MODE_OPTIONS = [
  { value: "disabled", label: "不向新师展示" },
  { value: "band_only", label: "仅展示成长阶梯" },
  { value: "band_and_focus", label: "展示成长阶梯与重点建议" },
] as const;

const CAPABILITY_LABEL: Record<string, string> = Object.fromEntries(
  CANONICAL_CAPABILITIES.map((item) => [item.code, item.label])
);

const CORE_PROJECTS: string[] = Array.from(new Set<string>([...PROJECTS]));

function itemsOf(version: RubricVersion | null | undefined): RubricItemDef[] {
  if (!version) return [];
  if (Array.isArray(version.items) && version.items.length > 0) return version.items;
  const hydratedItems = version.hydrated?.items;
  if (Array.isArray(hydratedItems) && hydratedItems.length > 0) return hydratedItems;
  return [];
}

function sectionsOf(version: RubricVersion | null | undefined): RubricSectionDef[] {
  if (!version) return [];
  if (Array.isArray(version.sections) && version.sections.length > 0) return version.sections;
  const hydratedSections = version.hydrated?.sections;
  if (Array.isArray(hydratedSections) && hydratedSections.length > 0) return hydratedSections;
  return [];
}

function bandsOf(version: RubricVersion | null | undefined): RubricGradeBand[] {
  if (!version) return [];
  if (Array.isArray(version.gradeBands) && version.gradeBands.length > 0) return version.gradeBands;
  const hydratedBands = version.hydrated?.gradeBands;
  if (Array.isArray(hydratedBands) && hydratedBands.length > 0) return hydratedBands;
  return [];
}

function versionsOf(family: RubricFamily | null | undefined): RubricVersion[] {
  if (!family) return [];
  if (Array.isArray(family.versions) && family.versions.length > 0) {
    return [...family.versions].sort((a, b) => b.version - a.version);
  }
  return family.latestVersion ? [family.latestVersion] : [];
}

function templateKind(family: RubricFamily): string {
  const code = `${family.code || ""} ${family.name || ""}`.toLowerCase();
  if (code.includes("t1") || code.includes("批磨课")) return "T1 批磨课互评";
  if (code.includes("t2") || code.includes("家长会")) return "T2 家长会课检";
  if (code.includes("t3") || code.includes("新教师课检")) return "T3 新教师课检";
  return "自定义模板";
}

function kindPriority(family: RubricFamily): number {
  const kind = templateKind(family);
  if (kind.startsWith("T1")) return 0;
  if (kind.startsWith("T2")) return 1;
  if (kind.startsWith("T3")) return 2;
  return 3;
}

function publicModeLabel(mode: string | null | undefined): string {
  const found = PUBLIC_MODE_OPTIONS.find((option) => option.value === mode);
  return found?.label ?? "不向新师展示";
}

function gradeModeLabel(mode: string | null | undefined): string {
  return mode === "absolute_total" ? "按总分分档" : "按得分率分档";
}

function formatTime(value: string | undefined): string {
  if (!value) return "";
  return value.slice(0, 10);
}

export default function SettingsRubricsPage() {
  const { user, loading: authLoading, can } = useAuth();
  const [families, setFamilies] = useState<RubricFamily[]>([]);
  const [bindings, setBindings] = useState<RubricBinding[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState("");

  const [selectedFamilyId, setSelectedFamilyId] = useState("");
  const [selectedVersionId, setSelectedVersionId] = useState("");

  const [publishFamilyId, setPublishFamilyId] = useState("");
  const [publishForm, setPublishForm] = useState<{
    alertThresholdPct: string;
    publicMode: string;
    bands: Array<{ min: string; label: string }>;
  }>({ alertThresholdPct: "60", publicMode: "disabled", bands: [] });
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");

  const [bindingScene, setBindingScene] = useState("rehearsal");
  const [bindingProject, setBindingProject] = useState("");
  const [bindingCourseLevel, setBindingCourseLevel] = useState("");
  const [bindingVersionId, setBindingVersionId] = useState("");
  const [bindingSaving, setBindingSaving] = useState(false);
  const [bindingError, setBindingError] = useState("");
  const [bindingSuccess, setBindingSuccess] = useState("");
  const pendingVersionRef = useRef("");

  const canManage = can("manage_rubric_templates");

  useEffect(() => {
    if (!user || !canManage) return;
    let active = true;
    setLoading(true);
    setLoadError("");
    fetch("/api/rubric-templates", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as RubricTemplatesResponse | null;
        if (!response.ok || !data) {
          throw new Error(data?.error || "暂时无法读取评分模板，请稍后重试。");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        const nextFamilies = (Array.isArray(data.families) ? data.families : []).sort((a, b) => {
          const diff = kindPriority(a) - kindPriority(b);
          if (diff !== 0) return diff;
          return a.name.localeCompare(b.name, "zh-CN");
        });
        setFamilies(nextFamilies);
        setBindings(Array.isArray(data.defaultBindings) ? data.defaultBindings : []);
        const pendingVersionId = pendingVersionRef.current;
        const pendingFamily = pendingVersionId
          ? nextFamilies.find((family) =>
              versionsOf(family).some((version) => version.id === pendingVersionId)
            )
          : null;
        if (pendingFamily && pendingVersionId) {
          pendingVersionRef.current = "";
          setSelectedFamilyId(pendingFamily.id);
          setSelectedVersionId(pendingVersionId);
        } else {
          setSelectedFamilyId((prev) => {
            if (prev && nextFamilies.some((family) => family.id === prev)) return prev;
            return nextFamilies[0]?.id ?? "";
          });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(
          error instanceof Error && error.message
            ? error.message
            : "暂时无法读取评分模板，请稍后重试。"
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, canManage, reloadKey]);

  const selectedFamily = useMemo(
    () => families.find((family) => family.id === selectedFamilyId) ?? families[0] ?? null,
    [families, selectedFamilyId]
  );
  const selectedVersions = useMemo(() => versionsOf(selectedFamily), [selectedFamily]);
  const selectedVersion = useMemo(
    () =>
      selectedVersions.find((version) => version.id === selectedVersionId) ??
      selectedVersions[0] ??
      null,
    [selectedVersions, selectedVersionId]
  );

  useEffect(() => {
    if (!selectedFamily) return;
    if (selectedVersions.some((version) => version.id === selectedVersionId)) return;
    setSelectedVersionId(selectedVersions[0]?.id ?? "");
  }, [selectedFamily, selectedVersions, selectedVersionId]);

  const publishFamily = useMemo(
    () => families.find((family) => family.id === publishFamilyId) ?? null,
    [families, publishFamilyId]
  );
  const publishLatest = useMemo(() => {
    if (!publishFamily) return null;
    return publishFamily.latestVersion ?? versionsOf(publishFamily)[0] ?? null;
  }, [publishFamily]);

  const bindingVersionOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    for (const family of families) {
      for (const version of versionsOf(family)) {
        if (version.isPublished === false) continue;
        const scene = version.scene ?? family.scene;
        if (scene !== bindingScene) continue;
        if (seen.has(version.id)) continue;
        seen.add(version.id);
        options.push({
          value: version.id,
          label: `${family.name} · 第 ${version.version} 版`,
        });
      }
    }
    return options;
  }, [families, bindingScene]);

  useEffect(() => {
    if (!bindingVersionId) return;
    if (bindingVersionOptions.some((option) => option.value === bindingVersionId)) return;
    setBindingVersionId("");
  }, [bindingVersionId, bindingVersionOptions]);

  const projectOptions = useMemo(() => {
    const values = new Set<string>(CORE_PROJECTS);
    for (const family of families) {
      if (family.project) values.add(family.project);
    }
    for (const binding of bindings) {
      if (binding.project) values.add(binding.project);
    }
    return Array.from(values);
  }, [families, bindings]);

  const openPublish = (family: RubricFamily) => {
    const latest = family.latestVersion ?? versionsOf(family)[0] ?? null;
    if (!latest) {
      setLoadError("该模板家族还没有可用的当前版本。");
      return;
    }
    setPublishFamilyId(family.id);
    setPublishError("");
    setPublishForm({
      alertThresholdPct: String(latest.alertThresholdPct ?? 60),
      publicMode: PUBLIC_MODE_OPTIONS.some((option) => option.value === latest.publicMode)
        ? String(latest.publicMode)
        : "disabled",
      bands: bandsOf(latest).map((band) => ({
        min: String(band.min),
        label: band.label,
      })),
    });
  };

  const handlePublish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!publishFamily || !publishLatest || publishing) return;
    setPublishError("");
    const threshold = Number(publishForm.alertThresholdPct);
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
      setPublishError("预警得分率线须为 0–100 之间的数字。");
      return;
    }
    if (publishForm.bands.length === 0) {
      setPublishError("至少需要保留一条分档线。");
      return;
    }
    const baseBands = bandsOf(publishLatest);
    const nextBands: RubricGradeBand[] = [];
    for (let index = 0; index < publishForm.bands.length; index += 1) {
      const draftBand = publishForm.bands[index];
      const min = Number(draftBand.min);
      const label = draftBand.label.trim();
      if (!Number.isFinite(min) || min < 0) {
        setPublishError(`第 ${index + 1} 条分档线的下限分数须为不小于 0 的数字。`);
        return;
      }
      if (!label) {
        setPublishError(`请填写第 ${index + 1} 条分档线的档位名称。`);
        return;
      }
      nextBands.push({
        ...(baseBands[index] ?? {}),
        min,
        label,
      });
    }
    const items = itemsOf(publishLatest);
    const sections = sectionsOf(publishLatest);
    if (items.length === 0 || sections.length === 0) {
      setPublishError("当前版本的评分项或分块内容不完整，无法发布新版本。");
      return;
    }
    setPublishing(true);
    try {
      const response = await fetch(
        `/api/rubric-templates/${encodeURIComponent(publishFamily.id)}/versions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items,
            sections,
            gradeBands: nextBands,
            gradeMode: publishLatest.gradeMode || "pct",
            alertThresholdPct: threshold,
            publicMode: publishForm.publicMode,
            isPublished: true,
          }),
        }
      );
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        version?: { id?: string; version?: number };
      };
      if (!response.ok) {
        setPublishError(data.error || "发布新版本失败，请核对后重试。");
        return;
      }
      const nextVersionNumber = data.version?.version ?? publishLatest.version + 1;
      setToast(
        `已为「${publishFamily.name}」发布第 ${nextVersionNumber} 版；历史评分仍保留旧版本，不会被改写。`
      );
      setPublishFamilyId("");
      if (data.version?.id) {
        pendingVersionRef.current = data.version.id;
      }
      setReloadKey((key) => key + 1);
    } catch {
      setPublishError("网络异常，暂时无法确认是否发布成功，请刷新后核对版本列表。");
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveBinding = async (event: React.FormEvent) => {
    event.preventDefault();
    if (bindingSaving) return;
    setBindingError("");
    setBindingSuccess("");
    if (!bindingVersionId) {
      setBindingError("请选择要绑定的已发布评分模板版本。");
      return;
    }
    setBindingSaving(true);
    try {
      const response = await fetch("/api/rubric-templates/bindings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scene: bindingScene,
          project: bindingProject,
          courseLevel: bindingCourseLevel,
          templateVersionId: bindingVersionId,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setBindingError(data.error || "保存模板默认绑定失败，请核对后重试。");
        return;
      }
      setBindingSuccess("默认绑定已保存，新记录会优先使用这个模板版本。");
      setReloadKey((key) => key + 1);
    } catch {
      setBindingError("网络异常，暂时无法确认是否保存成功，请稍后核对绑定列表。");
    } finally {
      setBindingSaving(false);
    }
  };

  const fillBinding = (binding: RubricBinding) => {
    setBindingError("");
    setBindingSuccess("");
    setBindingScene(binding.scene || "rehearsal");
    setBindingProject(binding.project || "");
    setBindingCourseLevel(binding.courseLevel || "");
    setBindingVersionId(binding.templateVersionId || "");
  };

  if (authLoading) {
    return (
      <PageWrapper className="py-12">
        <p role="status" className="text-center text-sm text-secondary">
          正在加载评分模板设置…
        </p>
      </PageWrapper>
    );
  }

  if (!canManage) return <SettingsNoAccess />;

  const detailItems = itemsOf(selectedVersion);
  const detailSections = sectionsOf(selectedVersion);
  const detailBands = bandsOf(selectedVersion);

  return (
    <PageWrapper className="space-y-5 text-(--page-text)">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
            <ClipboardList className="size-6 shrink-0 text-brand" aria-hidden="true" />
            评分模板设置
          </h1>
          <p className="mt-1 text-sm text-secondary">
            查看磨课与课检评分模板，发布新版本并设置场景默认绑定。
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReloadKey((key) => key + 1)}
          disabled={loading}
          className="btn-secondary inline-flex items-center gap-1.5 text-xs font-semibold disabled:opacity-50"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          {loading ? "刷新中…" : "刷新模板"}
        </button>
      </header>

      {toast && (
        <p
          role="status"
          className="surface-growth-soft flex items-start gap-2 rounded-xl border p-3 text-sm"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {toast}
        </p>
      )}

      {loadError && (
        <div
          role="alert"
          className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm"
        >
          <span className="flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="btn-secondary text-xs font-semibold"
          >
            重试
          </button>
        </div>
      )}

      {loading && families.length === 0 ? (
        <BentoCard as="section" ariaLabel="正在加载评分模板">
          <p role="status" className="py-10 text-center text-sm text-secondary">
            正在加载评分模板家族与默认绑定…
          </p>
        </BentoCard>
      ) : families.length === 0 ? (
        <BentoCard as="section" ariaLabel="暂无评分模板">
          <EmptyState
            illustration="garden"
            title="还没有可用的评分模板"
            description="系统初始化评分模板后，这里会显示 T1、T2、T3 与自定义模板家族。"
          />
        </BentoCard>
      ) : (
        <>
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <BentoCard
              as="section"
              ariaLabel="评分模板家族列表"
              padding="sm"
              className="min-w-0 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="text-sm font-bold">模板家族</h2>
                <span className="text-xs text-secondary">{families.length} 个</span>
              </div>
              <ul className="space-y-1.5">
                {families.map((family) => {
                  const active = family.id === (selectedFamily?.id ?? "");
                  const latest = family.latestVersion ?? versionsOf(family)[0] ?? null;
                  return (
                    <li key={family.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setSelectedFamilyId(family.id);
                          setSelectedVersionId(latest?.id ?? "");
                        }}
                        className={`w-full min-w-0 rounded-xl border p-3 text-left transition-colors ${
                          active
                            ? "surface-brand-soft border-(--brand-color)"
                            : "border-(--border-subtle) bg-(--surface-card) hover:bg-(--surface-hover)"
                        }`}
                      >
                        <span className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="break-words text-sm font-bold">{family.name}</span>
                          {family.isActive === false && <StatusBadge tone="neutral" label="已停用" />}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-secondary">
                          <StatusBadge tone="brand" label={templateKind(family)} />
                          <span>{displayRubricSceneLabel(family.scene)}</span>
                          <span>· {family.project || "全项目通用"}</span>
                        </span>
                        <span className="mt-1 block text-[11px] text-muted">
                          共 {versionsOf(family).length} 个版本
                          {latest ? ` · 当前第 ${latest.version} 版` : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </BentoCard>

            <div className="min-w-0 space-y-4">
              {selectedFamily && selectedVersion ? (
                <>
                  <BentoCard
                    as="section"
                    ariaLabel="当前版本详情"
                    padding="sm"
                    className="min-w-0 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="break-words text-base font-extrabold">
                            {selectedFamily.name}
                          </h2>
                          <StatusBadge tone="brand" label={templateKind(selectedFamily)} />
                          <StatusBadge
                            tone="neutral"
                            label={displayRubricSceneLabel(selectedFamily.scene)}
                          />
                          <StatusBadge
                            tone="neutral"
                            label={selectedFamily.project || "全项目通用"}
                          />
                        </div>
                        {selectedFamily.description && (
                          <p className="break-words text-xs leading-5 text-secondary">
                            {selectedFamily.description}
                          </p>
                        )}
                        <p className="break-words text-[11px] text-muted">
                          模板编码：{selectedFamily.code}
                          {selectedVersion.createdBy
                            ? ` · 第 ${selectedVersion.version} 版由 ${selectedVersion.createdBy} 发布`
                            : ""}
                          {selectedVersion.createdAt
                            ? ` · ${formatTime(selectedVersion.createdAt)}`
                            : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openPublish(selectedFamily)}
                        className="btn-primary-glow inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                      >
                        <PlusCircle className="size-4" aria-hidden="true" />
                        发布新版本
                      </button>
                    </div>

                    {selectedVersions.length > 1 && (
                      <SelectField
                        label="查看版本"
                        value={selectedVersion.id}
                        onChange={(event) => setSelectedVersionId(event.target.value)}
                        wrapperClassName="max-w-xs"
                        className="text-xs font-semibold"
                      >
                        {selectedVersions.map((version) => (
                          <option key={version.id} value={version.id}>
                            第 {version.version} 版
                            {version.id === selectedVersions[0]?.id ? " · 当前版本" : ""}
                          </option>
                        ))}
                      </SelectField>
                    )}

                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="surface-subtle rounded-xl border border-(--border-subtle) p-3">
                        <span className="block text-[11px] text-muted">分档方式</span>
                        <strong className="mt-0.5 block text-sm">
                          {gradeModeLabel(selectedVersion.gradeMode)}
                        </strong>
                      </div>
                      <div className="surface-subtle rounded-xl border border-(--border-subtle) p-3">
                        <span className="block text-[11px] text-muted">预警得分率线</span>
                        <strong className="mt-0.5 block text-sm tabular-nums">
                          {selectedVersion.alertThresholdPct ?? 60}%
                        </strong>
                      </div>
                      <div className="surface-subtle rounded-xl border border-(--border-subtle) p-3">
                        <span className="block text-[11px] text-muted">公开展示模式</span>
                        <strong className="mt-0.5 block text-sm">
                          {publicModeLabel(selectedVersion.publicMode)}
                        </strong>
                      </div>
                      <div className="surface-subtle rounded-xl border border-(--border-subtle) p-3">
                        <span className="block text-[11px] text-muted">版本状态</span>
                        <strong className="mt-0.5 block text-sm">
                          {selectedVersion.id === selectedVersions[0]?.id
                            ? "当前版本"
                            : `历史第 ${selectedVersion.version} 版`}
                          {selectedVersion.isPublished === false ? " · 未发布" : " · 已发布"}
                        </strong>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-bold text-(--page-text)">分块与分项满分</h3>
                      {detailSections.length === 0 ? (
                        <p className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
                          当前版本还没有分块配置。
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {detailSections.map((section) => {
                            const sectionItems = detailItems.filter(
                              (item) => item.section === section.key
                            );
                            const sectionMax = sectionItems
                              .filter((item) => !item.isBonus)
                              .reduce((sum, item) => sum + item.max, 0);
                            return (
                              <div
                                key={section.key}
                                className="rounded-xl border border-(--border-subtle) p-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                                    {section.label}
                                    {section.optional && (
                                      <StatusBadge tone="warm" label="可选分块" />
                                    )}
                                    {section.isBonus && (
                                      <StatusBadge tone="neutral" label="附加分块" />
                                    )}
                                  </span>
                                  <span className="text-[11px] font-semibold text-secondary">
                                    {sectionItems.length} 项 · 非附加满分 {sectionMax} 分
                                  </span>
                                </div>
                                <ul className="mt-2 space-y-2">
                                  {sectionItems.map((item) => {
                                    const capabilityLabels = (item.capabilityCodes || []).map(
                                      (code) => CAPABILITY_LABEL[code] || code
                                    );
                                    return (
                                      <li
                                        key={item.key}
                                        className="surface-subtle min-w-0 space-y-1.5 rounded-lg border border-(--border-subtle) p-2.5 text-xs"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="min-w-0 break-words font-semibold">
                                            {item.label}
                                          </span>
                                          <span className="shrink-0 font-bold tabular-nums text-brand">
                                            满分 {item.max} 分
                                            {item.isBonus ? " · 附加" : ""}
                                          </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1">
                                          <span className="text-[11px] text-muted">
                                            关联的 10 维能力标签：
                                          </span>
                                          {capabilityLabels.length > 0 ? (
                                            capabilityLabels.map((label) => (
                                              <span
                                                key={label}
                                                className="rounded-full border border-(--border-subtle) bg-(--surface-card) px-2 py-0.5 text-[11px] text-secondary"
                                              >
                                                {label}
                                              </span>
                                            ))
                                          ) : (
                                            <span className="text-[11px] text-muted">
                                              未关联能力维度
                                            </span>
                                          )}
                                        </div>
                                        {item.options && item.options.length > 0 && (
                                          <p className="text-[11px] leading-5 text-secondary">
                                            可选档位：{" "}
                                            {item.options
                                              .map((option) => `${option.label}（${option.score} 分）`)
                                              .join(" / ")}
                                          </p>
                                        )}
                                      </li>
                                    );
                                  })}
                                  {sectionItems.length === 0 && (
                                    <li className="text-[11px] text-muted">该分块下暂无评分项。</li>
                                  )}
                                </ul>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-bold text-(--page-text)">分档线</h3>
                      {detailBands.length === 0 ? (
                        <p className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
                          当前版本还没有配置分档线。
                        </p>
                      ) : (
                        <ul className="grid gap-2 sm:grid-cols-2">
                          {detailBands.map((band, index) => (
                            <li
                              key={`${band.min}-${band.label}-${index}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) px-3 py-2 text-xs"
                            >
                              <span className="font-semibold">
                                {selectedVersion.gradeMode === "absolute_total"
                                  ? `总分 ≥ ${band.min} 分`
                                  : `得分率 ≥ ${band.min}%`}
                              </span>
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span className="text-secondary">{band.label}</span>
                                {band.publicTier && (
                                  <StatusBadge
                                    tone="neutral"
                                    label={`新师端阶梯：${displayGrowthTierLabel(band.publicTier)}`}
                                  />
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </BentoCard>
                </>
              ) : (
                <BentoCard as="section" ariaLabel="模板详情">
                  <EmptyState
                    compact
                    illustration="compass"
                    title="请选择一个模板家族"
                    description="从左侧列表选择模板家族后，可查看当前版本详情并发布新版本。"
                  />
                </BentoCard>
              )}

              <BentoCard as="section" ariaLabel="默认绑定配置" padding="sm" className="min-w-0 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold">
                      <Sliders className="size-4 text-brand" aria-hidden="true" />
                      场景 / 项目默认绑定
                    </h2>
                    <p className="mt-0.5 text-xs leading-5 text-secondary">
                      新记录未手动选模板时，会优先使用对应场景、项目与课型的默认版本。
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSaveBinding} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <SelectField
                      label="场景"
                      value={bindingScene}
                      onChange={(event) => setBindingScene(event.target.value)}
                      className="text-xs font-semibold"
                    >
                      <option value="rehearsal">日常磨课</option>
                      <option value="inspection">综合课检</option>
                      <option value="parent_meeting">家长会课检</option>
                    </SelectField>
                    <SelectField
                      label="项目"
                      value={bindingProject}
                      onChange={(event) => setBindingProject(event.target.value)}
                      className="text-xs font-semibold"
                    >
                      <option value="">全项目通用</option>
                      {projectOptions.map((project) => (
                        <option key={project} value={project}>
                          {project}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      label="课型"
                      value={bindingCourseLevel}
                      onChange={(event) => setBindingCourseLevel(event.target.value)}
                      className="text-xs font-semibold"
                    >
                      <option value="">不区分课型</option>
                      {courses.map((course) => (
                        <option key={course} value={course}>
                          {course}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      label="绑定模板版本"
                      value={bindingVersionId}
                      onChange={(event) => setBindingVersionId(event.target.value)}
                      className="text-xs font-semibold"
                    >
                      <option value="">请选择已发布版本</option>
                      {bindingVersionOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  {bindingVersionOptions.length === 0 && (
                    <p className="surface-warm-soft rounded-xl border p-2.5 text-xs">
                      当前场景还没有已发布的模板版本，请先为对应模板发布版本。
                    </p>
                  )}
                  {bindingError && (
                    <p
                      role="alert"
                      className="surface-danger-soft flex items-start gap-1.5 rounded-xl border p-3 text-xs font-semibold"
                    >
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      {bindingError}
                    </p>
                  )}
                  {bindingSuccess && (
                    <p
                      role="status"
                      className="surface-growth-soft flex items-start gap-1.5 rounded-xl border p-3 text-xs font-semibold"
                    >
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      {bindingSuccess}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] leading-5 text-muted">
                      保存后会新增或更新该场景、项目与课型对应的默认绑定，不会改动已有记录。
                    </p>
                    <button
                      type="submit"
                      disabled={bindingSaving || bindingVersionOptions.length === 0}
                      className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      <Save className="size-4" aria-hidden="true" />
                      {bindingSaving ? "保存中…" : "保存默认绑定"}
                    </button>
                  </div>
                </form>

                <div className="space-y-2 border-t border-(--border-subtle) pt-3">
                  <h3 className="text-xs font-bold text-(--page-text)">当前默认绑定</h3>
                  {bindings.length === 0 ? (
                    <p className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
                      还没有配置默认绑定，新记录会使用评分模板家族当前版本。
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {bindings.map((binding) => (
                        <li
                          key={
                            binding.id ||
                            `${binding.scene}:${binding.project}:${binding.courseLevel}`
                          }
                          className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) p-3 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge
                                tone="brand"
                                label={displayRubricSceneLabel(binding.scene)}
                              />
                              <span className="font-semibold">
                                {binding.project || "全项目通用"}
                              </span>
                              <span className="text-secondary">
                                · {binding.courseLevel || "不区分课型"}
                              </span>
                            </div>
                            <p className="break-words text-[11px] text-secondary">
                              {binding.templateVersion?.family?.name || "评分模板"}
                              {binding.templateVersion?.version
                                ? ` · 第 ${binding.templateVersion.version} 版`
                                : ""}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => fillBinding(binding)}
                            className="btn-secondary shrink-0 text-[11px] font-semibold"
                          >
                            填入上方调整
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </BentoCard>
            </div>
          </div>
        </>
      )}

      <ModalPortal
        open={Boolean(publishFamilyId && publishFamily && publishLatest)}
        onClose={() => {
          if (!publishing) setPublishFamilyId("");
        }}
        maxWidth="max-w-xl"
      >
        {publishFamily && publishLatest && (
          <form onSubmit={handlePublish} className="space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-(--page-text)">
                发布「{publishFamily.name}」新版本
              </h2>
              <p className="mt-1 text-xs leading-5 text-secondary">
                基于当前第 {publishLatest.version} 版克隆评分项与分块，发布后生成第{" "}
                {publishLatest.version + 1} 版。
              </p>
            </div>

            <div className="surface-warm-soft space-y-1 rounded-xl border p-3 text-xs leading-5">
              <p className="font-bold">历史评分仍保留旧版本，不会被改写</p>
              <p>
                新版本只影响之后新录入的评分记录；已保存的旧记录仍按原版本分项、分档线与预警线展示。
              </p>
            </div>

            {publishError && (
              <p
                role="alert"
                className="surface-danger-soft flex items-start gap-1.5 rounded-xl border p-3 text-xs font-semibold"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {publishError}
              </p>
            )}

            <fieldset disabled={publishing} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="publish-alert-threshold"
                    className="mb-1.5 block text-sm font-medium text-secondary"
                  >
                    预警得分率线（0–100）
                  </label>
                  <input
                    id="publish-alert-threshold"
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={publishForm.alertThresholdPct}
                    onChange={(event) =>
                      setPublishForm({ ...publishForm, alertThresholdPct: event.target.value })
                    }
                    className="input-refined h-11 w-full px-3 text-sm tabular-nums"
                  />
                </div>
                <SelectField
                  label="公开展示模式"
                  value={publishForm.publicMode}
                  onChange={(event) =>
                    setPublishForm({ ...publishForm, publicMode: event.target.value })
                  }
                  className="text-sm font-semibold"
                >
                  {PUBLIC_MODE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SelectField>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-secondary">分档线设置</span>
                  <span className="text-[11px] text-muted">
                    当前按{gradeModeLabel(publishLatest.gradeMode)}，下限分数从高到低展示
                  </span>
                </div>
                <div className="space-y-2">
                  {publishForm.bands.map((band, index) => {
                    const baseBand = bandsOf(publishLatest)[index];
                    return (
                      <div
                        key={index}
                        className="grid gap-2 rounded-xl border border-(--border-subtle) p-2.5 sm:grid-cols-[7rem_minmax(0,1fr)]"
                      >
                        <div>
                          <label
                            htmlFor={`publish-band-min-${index}`}
                            className="mb-1 block text-[11px] font-semibold text-secondary"
                          >
                            下限分数
                          </label>
                          <input
                            id={`publish-band-min-${index}`}
                            type="number"
                            min={0}
                            step={0.5}
                            value={band.min}
                            onChange={(event) => {
                              const next = [...publishForm.bands];
                              next[index] = { ...next[index], min: event.target.value };
                              setPublishForm({ ...publishForm, bands: next });
                            }}
                            className="input-refined h-10 w-full px-2.5 text-sm tabular-nums"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`publish-band-label-${index}`}
                            className="mb-1 block text-[11px] font-semibold text-secondary"
                          >
                            档位名称
                            {baseBand?.publicTier
                              ? ` · 新师端阶梯：${displayGrowthTierLabel(baseBand?.publicTier)}`
                              : ""}
                          </label>
                          <input
                            id={`publish-band-label-${index}`}
                            type="text"
                            maxLength={40}
                            value={band.label}
                            onChange={(event) => {
                              const next = [...publishForm.bands];
                              next[index] = { ...next[index], label: event.target.value };
                              setPublishForm({ ...publishForm, bands: next });
                            }}
                            className="input-refined h-10 w-full px-2.5 text-sm"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </fieldset>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={publishing}
                onClick={() => setPublishFamilyId("")}
                className="btn-secondary rounded-xl px-4 py-2 text-sm disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={publishing}
                className="btn-primary-glow rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
              >
                {publishing ? "正在发布…" : "确认发布新版本"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>
    </PageWrapper>
  );
}
