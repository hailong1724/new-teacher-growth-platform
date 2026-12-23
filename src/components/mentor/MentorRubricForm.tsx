"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import {
  ScoreStepper,
  SegmentedTabs,
  SelectField,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import { scoreTemplateItems } from "@/lib/rubric-scoring";
import type {
  RubricGradeBand,
  RubricItemDef,
  RubricScene,
  RubricSectionDef,
} from "@/lib/rubric-template";

export interface MentorRubricInitial {
  templateVersionId?: string | null;
  enabledSectionKeys?: string[];
  itemScores?: Record<string, number>;
}

export interface MentorRubricResult {
  templateVersionId: string | null;
  familyName: string;
  version: number;
  scene: RubricScene | null;
  enabledSectionKeys: string[];
  itemScores: Record<string, number>;
  complete: boolean;
  filledCount: number;
  requiredCount: number;
  totalScore: number | null;
  effectiveMaxScore: number | null;
  scorePct: number | null;
  gradeBandLabel: string | null;
  isAlert: boolean;
  alertThresholdPct: number | null;
  error: string;
  loading: boolean;
  available: boolean;
}

export interface MentorRubricFormProps {
  /** 编辑旧记录时传入已保存的模板版本、启用分块与分项得分。 */
  value?: MentorRubricInitial | null;
  onChange: (result: MentorRubricResult) => void;
  teacherProject?: string;
  preferredFamilyCode?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}

interface RawRubricVersion {
  id?: string;
  version?: number;
  isPublished?: boolean;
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

interface RawRubricFamily {
  id?: string;
  code?: string;
  name?: string;
  scene?: string;
  project?: string;
  isActive?: boolean;
  latestVersion?: RawRubricVersion | null;
  versions?: RawRubricVersion[] | null;
}

interface RubricVersionCandidate {
  id: string;
  familyId: string;
  familyCode: string;
  familyName: string;
  scene: RubricScene;
  project: string;
  version: number;
  gradeMode: "pct" | "absolute_total";
  alertThresholdPct: number;
  items: RubricItemDef[];
  sections: RubricSectionDef[];
  gradeBands: RubricGradeBand[];
}

function asItems(raw: RawRubricVersion): RubricItemDef[] {
  if (Array.isArray(raw.items) && raw.items.length > 0) return raw.items;
  const hydratedItems = raw.hydrated?.items;
  if (Array.isArray(hydratedItems) && hydratedItems.length > 0) return hydratedItems;
  return [];
}

function asSections(raw: RawRubricVersion): RubricSectionDef[] {
  if (Array.isArray(raw.sections) && raw.sections.length > 0) return raw.sections;
  const hydratedSections = raw.hydrated?.sections;
  if (Array.isArray(hydratedSections) && hydratedSections.length > 0) return hydratedSections;
  return [];
}

function asBands(raw: RawRubricVersion): RubricGradeBand[] {
  if (Array.isArray(raw.gradeBands) && raw.gradeBands.length > 0) return raw.gradeBands;
  const hydratedBands = raw.hydrated?.gradeBands;
  if (Array.isArray(hydratedBands) && hydratedBands.length > 0) return hydratedBands;
  return [];
}

function toCandidate(
  family: RawRubricFamily,
  raw: RawRubricVersion
): RubricVersionCandidate | null {
  const scene = family.scene;
  if (scene !== "rehearsal" && scene !== "inspection") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) return null;
  if (raw.isPublished === false) return null;
  const items = asItems(raw);
  const sections = asSections(raw);
  const gradeBands = asBands(raw);
  if (items.length === 0 || sections.length === 0 || gradeBands.length === 0) return null;
  const versionNumber = Number(raw.version);
  return {
    id,
    familyId: String(family.id ?? ""),
    familyCode: String(family.code ?? ""),
    familyName: String(family.name ?? "评分模板"),
    scene,
    project: String(family.project ?? "").trim(),
    version: Number.isFinite(versionNumber) ? versionNumber : 1,
    gradeMode: raw.gradeMode === "absolute_total" ? "absolute_total" : "pct",
    alertThresholdPct:
      typeof raw.alertThresholdPct === "number" && Number.isFinite(raw.alertThresholdPct)
        ? raw.alertThresholdPct
        : 60,
    items,
    sections,
    gradeBands,
  };
}

function buildCandidates(
  families: RawRubricFamily[],
  teacherProject: string,
  preferredFamilyCode: string,
  initialTemplateVersionId: string
): RubricVersionCandidate[] {
  const list: RubricVersionCandidate[] = [];
  const seen = new Set<string>();
  const add = (family: RawRubricFamily, version: RawRubricVersion) => {
    const candidate = toCandidate(family, version);
    if (!candidate || seen.has(candidate.id)) return;
    const templateProject = candidate.project;
    const isInitial = Boolean(initialTemplateVersionId) && candidate.id === initialTemplateVersionId;
    if (!isInitial && templateProject && teacherProject && templateProject !== teacherProject) return;
    seen.add(candidate.id);
    list.push(candidate);
  };

  for (const family of families) {
    if (!family || family.isActive === false) continue;
    const versions = Array.isArray(family.versions) ? family.versions.filter(Boolean) : [];
    const initialVersion = initialTemplateVersionId
      ? versions.find((item) => item.id === initialTemplateVersionId)
      : undefined;
    if (initialVersion) add(family, initialVersion);
    const latest = family.latestVersion ?? versions[0] ?? null;
    if (latest) {
      const published = latest.isPublished === false
        ? versions.find((item) => item.isPublished !== false)
        : latest;
      if (published) add(family, published);
    }
  }

  const priority = (item: RubricVersionCandidate): number => {
    if (preferredFamilyCode && item.familyCode === preferredFamilyCode) return 0;
    if (item.familyCode.includes("rehearsal_t1")) return 1;
    if (item.familyCode.includes("inspection_t3")) return 2;
    if (item.familyCode.includes("parent_meeting_t2")) return 3;
    return 4;
  };
  return list.sort((a, b) => {
    const diff = priority(a) - priority(b);
    if (diff !== 0) return diff;
    return b.version - a.version || a.familyName.localeCompare(b.familyName, "zh-CN");
  });
}

function sectionMax(items: RubricItemDef[], sectionKey: string): number {
  return items
    .filter((item) => item.section === sectionKey && !item.isBonus)
    .reduce((sum, item) => sum + item.max, 0);
}

export function MentorRubricForm({
  value,
  onChange,
  teacherProject = "",
  preferredFamilyCode = "rehearsal_t1_v1",
  disabled = false,
  compact = false,
  className = "",
}: MentorRubricFormProps) {
  const initialRef = useRef<MentorRubricInitial | null>(value ?? null);
  const preferredRef = useRef(preferredFamilyCode);
  preferredRef.current = preferredFamilyCode;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [templates, setTemplates] = useState<RubricVersionCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [enabledSections, setEnabledSections] = useState<string[]>([]);
  const [scores, setScores] = useState<Record<string, number | "">>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFetchError("");
    const initial = initialRef.current;
    const initialVersionId = String(initial?.templateVersionId ?? "").trim();
    fetch("/api/rubric-templates", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { families?: RawRubricFamily[]; error?: string }
          | null;
        if (!response.ok || !data) {
          throw new Error(data?.error || "暂时无法读取评分模板，请稍后重试。");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        const families = Array.isArray(data.families) ? data.families : [];
        const next = buildCandidates(
          families,
          teacherProject.trim(),
          preferredRef.current,
          initialVersionId
        );
        setTemplates(next);
        if (next.length === 0) {
          setSelectedVersionId("");
          return;
        }
        const matched = initialVersionId
          ? next.find((item) => item.id === initialVersionId)
          : undefined;
        const chosen = matched ?? next[0];
        const picked = chosen ?? next[0];
        setSelectedVersionId(picked.id);
        const optionalSectionKeys = picked.sections
          .filter((section) => section.optional)
          .map((section) => section.key);
        const savedEnabledKeys = matched ? initial?.enabledSectionKeys : undefined;
        const initialEnabled =
          matched && savedEnabledKeys && Array.isArray(savedEnabledKeys)
            ? savedEnabledKeys.filter((key) =>
                picked.sections.some((section) => section.key === key)
              )
            : optionalSectionKeys;
        const requiredSectionKeys = picked.sections
          .filter((section) => !section.optional)
          .map((section) => section.key);
        setEnabledSections(Array.from(new Set([...requiredSectionKeys, ...initialEnabled])));
        const savedScoreMap = matched ? initial?.itemScores : undefined;
        const nextScores: Record<string, number | ""> = {};
        for (const item of picked.items) {
          const saved = savedScoreMap ? savedScoreMap[item.key] : undefined;
          nextScores[item.key] =
            typeof saved === "number" && Number.isFinite(saved) ? saved : "";
        }
        setScores(nextScores);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setTemplates([]);
        setFetchError(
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
  }, [teacherProject, reloadKey]);

  const selected = useMemo(
    () => templates.find((item) => item.id === selectedVersionId) ?? null,
    [templates, selectedVersionId]
  );

  const activeSectionKeys = useMemo(() => {
    if (!selected) return [];
    const required = selected.sections
      .filter((section) => !section.optional)
      .map((section) => section.key);
    const optional = selected.sections
      .filter((section) => section.optional && enabledSections.includes(section.key))
      .map((section) => section.key);
    return Array.from(new Set([...required, ...optional]));
  }, [selected, enabledSections]);

  const computed = useMemo(() => {
    if (!selected) {
      return {
        complete: false,
        filledCount: 0,
        requiredCount: 0,
        itemScores: {} as Record<string, number>,
        totalScore: null as number | null,
        effectiveMaxScore: null as number | null,
        scorePct: null as number | null,
        gradeBandLabel: null as string | null,
        isAlert: false,
        error: "",
      };
    }
    const activeSet = new Set(activeSectionKeys);
    const activeItems = selected.items.filter((item) => activeSet.has(item.section));
    const requiredItems = activeItems.filter((item) => !item.isBonus);
    const numericScores: Record<string, number> = {};
    for (const item of activeItems) {
      const raw = scores[item.key];
      if (typeof raw === "number" && Number.isFinite(raw)) {
        numericScores[item.key] = raw;
      }
    }
    const filledCount = requiredItems.filter(
      (item) => typeof scores[item.key] === "number" && Number.isFinite(scores[item.key])
    ).length;
    const missing = requiredItems.filter(
      (item) => typeof scores[item.key] !== "number" || !Number.isFinite(scores[item.key])
    );
    if (missing.length > 0) {
      return {
        complete: false,
        filledCount,
        requiredCount: requiredItems.length,
        itemScores: numericScores,
        totalScore: null,
        effectiveMaxScore: null,
        scorePct: null,
        gradeBandLabel: null,
        isAlert: false,
        error: "",
      };
    }
    const result = scoreTemplateItems(selected, numericScores, activeSectionKeys);
    if (!result.ok) {
      return {
        complete: false,
        filledCount,
        requiredCount: requiredItems.length,
        itemScores: numericScores,
        totalScore: null,
        effectiveMaxScore: null,
        scorePct: null,
        gradeBandLabel: null,
        isAlert: false,
        error: result.error,
      };
    }
    return {
      complete: true,
      filledCount,
      requiredCount: requiredItems.length,
      itemScores: result.computed.itemScores,
      totalScore: result.computed.totalScore,
      effectiveMaxScore: result.computed.effectiveMaxScore,
      scorePct: result.computed.scorePct,
      gradeBandLabel: result.computed.gradeBand?.label ?? null,
      isAlert: result.computed.isAlert,
      error: "",
    };
  }, [selected, activeSectionKeys, scores]);

  useEffect(() => {
    const result: MentorRubricResult = {
      templateVersionId: selected?.id ?? null,
      familyName: selected?.familyName ?? "",
      version: selected?.version ?? 0,
      scene: selected?.scene ?? null,
      enabledSectionKeys: activeSectionKeys,
      itemScores: computed.itemScores,
      complete: Boolean(selected) && computed.complete,
      filledCount: computed.filledCount,
      requiredCount: computed.requiredCount,
      totalScore: computed.totalScore,
      effectiveMaxScore: computed.effectiveMaxScore,
      scorePct: computed.scorePct,
      gradeBandLabel: computed.gradeBandLabel,
      isAlert: computed.isAlert,
      alertThresholdPct: selected?.alertThresholdPct ?? null,
      error: computed.error,
      loading,
      available: templates.length > 0,
    };
    onChangeRef.current(result);
  }, [
    selected,
    activeSectionKeys,
    computed,
    loading,
    templates.length,
  ]);

  const selectTemplate = (nextId: string) => {
    const next = templates.find((item) => item.id === nextId);
    if (!next || next.id === selectedVersionId) return;
    setSelectedVersionId(next.id);
    setEnabledSections(next.sections.filter((section) => section.optional).map((section) => section.key));
    const nextScores: Record<string, number | ""> = {};
    for (const item of next.items) nextScores[item.key] = "";
    setScores(nextScores);
  };

  const toggleSection = (key: string, checked: boolean) => {
    if (!selected) return;
    const section = selected.sections.find((item) => item.key === key);
    if (!section || !section.optional) return;
    setEnabledSections((prev) => {
      const withRequired = new Set(
        selected.sections.filter((item) => !item.optional).map((item) => item.key)
      );
      for (const item of prev) withRequired.add(item);
      if (checked) withRequired.add(key);
      else withRequired.delete(key);
      return Array.from(withRequired);
    });
  };

  if (loading) {
    return (
      <section
        className={`surface-subtle rounded-xl border border-(--border-subtle) p-3 text-xs text-secondary ${className}`}
        aria-label="正在加载评分模板"
      >
        <p role="status">正在读取评分模板（T1 / T3）…</p>
      </section>
    );
  }

  if (fetchError) {
    return (
      <section
        className={`surface-danger-soft space-y-2 rounded-xl border p-3 text-xs ${className}`}
        aria-label="评分模板加载失败"
      >
        <p role="alert" className="flex items-start gap-1.5 font-semibold">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {fetchError}
        </p>
        <button
          type="button"
          onClick={() => setReloadKey((key) => key + 1)}
          className="btn-secondary inline-flex items-center gap-1 text-xs font-semibold"
        >
          <RefreshCw className="size-3" aria-hidden="true" />重新读取评分模板
        </button>
      </section>
    );
  }

  if (!selected) {
    return (
      <section
        className={`surface-warm-soft rounded-xl border p-3 text-xs leading-5 ${className}`}
        aria-label="暂无可用评分模板"
      >
        <p role="status">
          暂未读取到可用的评分模板。请到评分模板设置发布模板后，再回来按模板打分。
        </p>
      </section>
    );
  }

  const visibleSections = selected.sections.filter(
    (section) => !section.optional || activeSectionKeys.includes(section.key)
  );

  return (
    <section
      className={`space-y-3 ${compact ? "" : "rounded-xl border border-(--border-subtle) p-3"} ${className}`}
      aria-label="按评分模板打分"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-(--page-text) sm:text-sm">
            按评分模板打分
          </h3>
          <p className="mt-0.5 text-[11px] leading-5 text-secondary">
            T1 批磨课互评表 5 项共 100 分；T3 新教师课检表 10 项，可切换「本次含磨服」，按 70 分或 100 分计算。
          </p>
        </div>
        <StatusBadge
          tone="neutral"
          label={`${selected.familyName} · 第 ${selected.version} 版`}
        />
      </div>

      {templates.length > 1 && (
        <SegmentedTabs
          ariaLabel="选择评分模板"
          size="sm"
          value={selectedVersionId}
          onChange={selectTemplate}
          options={templates.map((item) => ({
            value: item.id,
            label: `${item.familyName}${item.version > 1 ? ` · 第 ${item.version} 版` : ""}`,
          }))}
        />
      )}

      {selected.sections.some((section) => section.optional) && (
        <div className="surface-subtle space-y-2 rounded-xl border border-(--border-subtle) p-3">
          {selected.sections
            .filter((section) => section.optional)
            .map((section) => {
              const checked = activeSectionKeys.includes(section.key);
              const maxScore = sectionMax(selected.items, section.key);
              const isService = section.key === "service";
              const title = isService
                ? `本次含磨服（${section.label}，共 ${maxScore} 分）`
                : section.isBonus
                  ? `计入${section.label}（附加分，共 ${maxScore} 分）`
                  : `计入${section.label}（共 ${maxScore} 分）`;
              const description = isService
                ? checked
                  ? "包含家校沟通 3 项，本次按磨课 70 分 + 磨服 30 分计算。"
                  : "取消后本次仅按磨课 7 项计分，有效满分 70 分。"
                : checked
                  ? "本次评分会计入该分块。"
                  : "取消后本次不评该分块，也不计入满分。";
              return (
                <TactileCheckbox
                  key={section.key}
                  checked={checked}
                  disabled={disabled}
                  onChange={(next) => toggleSection(section.key, next)}
                  label={title}
                  description={description}
                />
              );
            })}
        </div>
      )}

      <div className="space-y-3">
        {visibleSections.map((section) => {
          const items = selected.items.filter((item) => item.section === section.key);
          if (items.length === 0) return null;
          const maxScore = sectionMax(selected.items, section.key);
          return (
            <div
              key={section.key}
              className="space-y-2 rounded-xl border border-(--border-subtle) p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-(--page-text)">{section.label}</span>
                <span className="text-[11px] font-semibold text-secondary">
                  共 {items.length} 项 · 满分 {maxScore} 分
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((item) => {
                  const value = scores[item.key] ?? "";
                  if (item.options && item.options.length > 0) {
                    return (
                      <SelectField
                        key={item.key}
                        label={item.label}
                        value={value === "" ? "" : String(value)}
                        disabled={disabled}
                        onChange={(event) => {
                          const raw = event.target.value;
                          const next = raw === "" ? "" : Number(raw);
                          setScores((prev) => ({
                            ...prev,
                            [item.key]:
                              typeof next === "number" && Number.isFinite(next) ? next : "",
                          }));
                        }}
                        className="text-xs font-semibold"
                      >
                        <option value="">未评分</option>
                        {item.options.map((option) => (
                          <option key={`${option.label}-${option.score}`} value={option.score}>
                            {option.label}（{option.score} 分）
                          </option>
                        ))}
                      </SelectField>
                    );
                  }
                  return (
                    <ScoreStepper
                      key={item.key}
                      allowEmpty
                      preserveInput
                      disabled={disabled}
                      min={0}
                      max={item.max}
                      step={0.5}
                      label={<span className="text-xs">{item.label}</span>}
                      hint={`满分 ${item.max} 分${item.isBonus ? " · 附加" : ""}`}
                      placeholder="未评分"
                      value={value}
                      onChange={(next) =>
                        setScores((prev) => ({ ...prev, [item.key]: next }))
                      }
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="surface-card flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) px-3 py-2 text-xs">
        <span className="font-semibold text-secondary">
          分项合计（自动计算，不可手动改写）
        </span>
        {computed.complete && computed.totalScore !== null && computed.effectiveMaxScore !== null ? (
          <span className="flex flex-wrap items-center gap-2">
            <strong className="text-sm tabular-nums">
              合计 {computed.totalScore} / {computed.effectiveMaxScore} 分
            </strong>
            {computed.scorePct !== null && (
              <span className="text-secondary tabular-nums">得分率 {computed.scorePct}%</span>
            )}
            {computed.gradeBandLabel && (
              <StatusBadge tone={computed.isAlert ? "warm" : "success"} label={computed.gradeBandLabel} />
            )}
          </span>
        ) : (
          <span className="text-muted">
            已填 {computed.filledCount}/{computed.requiredCount} 项
          </span>
        )}
      </div>

      {computed.error && (
        <p
          role="alert"
          className="surface-danger-soft flex items-start gap-1.5 rounded-xl border p-2.5 text-xs font-semibold"
        >
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {computed.error}
        </p>
      )}

      {computed.complete && computed.isAlert && selected.alertThresholdPct !== null && (
        <p
          role="status"
          className="surface-warm-soft rounded-xl border p-2.5 text-xs leading-5"
        >
          本次得分率低于模板预警线 {selected.alertThresholdPct}%，保存后会提醒相关老师一起关注。
        </p>
      )}

      {computed.complete && !computed.isAlert && (
        <p className="flex items-center gap-1.5 text-[11px] text-secondary">
          <CheckCircle2 className="size-3.5 text-brand" aria-hidden="true" />
          分项已填齐，可保存记录。
        </p>
      )}
    </section>
  );
}

export default MentorRubricForm;
