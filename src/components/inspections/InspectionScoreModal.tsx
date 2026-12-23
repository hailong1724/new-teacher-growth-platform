"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Lock } from "lucide-react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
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
  RubricSectionDef,
} from "@/lib/rubric-template";
import {
  displayInspectionConclusionLabel,
  displayInspectionRowStatusLabel,
  displayRubricSceneLabel,
} from "@/lib/ui-copy";

export interface InspectionRubricTemplateOption {
  id: string;
  familyId?: string;
  familyCode?: string;
  familyName?: string;
  scene?: string;
  project?: string;
  version: number;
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

export interface InspectionScoreTeacher {
  id: string;
  name: string;
  project?: string;
}

export interface InspectionScoreModalProps {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  sessionTitle?: string;
  sessionTemplateVersionId?: string | null;
  teachers?: InspectionScoreTeacher[];
  templates?: InspectionRubricTemplateOption[];
  onSaved: () => void;
}

interface RawTemplateFamily {
  id?: string;
  code?: string;
  name?: string;
  scene?: string;
  project?: string;
  versions?: Array<{
    id?: string;
    version?: number;
    isPublished?: boolean;
    items?: RubricItemDef[] | null;
    sections?: RubricSectionDef[] | null;
    gradeBands?: RubricGradeBand[] | null;
    hydrated?: {
      items?: RubricItemDef[] | null;
      sections?: RubricSectionDef[] | null;
      gradeBands?: RubricGradeBand[] | null;
    } | null;
    gradeMode?: string;
    alertThresholdPct?: number;
    publicMode?: string;
  }> | null;
}

const INSPECTION_SCENES = ["inspection", "parent_meeting"] as const;

const ROW_STATUS_OPTIONS: ReadonlyArray<{
  value: "scored" | "comment_only" | "absent";
  label: string;
}> = [
  { value: "scored", label: displayInspectionRowStatusLabel("scored") },
  { value: "comment_only", label: displayInspectionRowStatusLabel("comment_only") },
  { value: "absent", label: displayInspectionRowStatusLabel("absent") },
];

const CONCLUSION_OPTIONS = ["通过", "待复检", "暂未通过", "请假"] as const;

function versionItems(template: InspectionRubricTemplateOption): RubricItemDef[] {
  if (Array.isArray(template.items) && template.items.length > 0) return template.items;
  const hydratedItems = template.hydrated?.items;
  if (Array.isArray(hydratedItems) && hydratedItems.length > 0) return hydratedItems;
  return [];
}

function versionSections(template: InspectionRubricTemplateOption): RubricSectionDef[] {
  if (Array.isArray(template.sections) && template.sections.length > 0) return template.sections;
  const hydratedSections = template.hydrated?.sections;
  if (Array.isArray(hydratedSections) && hydratedSections.length > 0) return hydratedSections;
  return [];
}

function versionBands(template: InspectionRubricTemplateOption): RubricGradeBand[] {
  if (Array.isArray(template.gradeBands) && template.gradeBands.length > 0) return template.gradeBands;
  const hydratedBands = template.hydrated?.gradeBands;
  if (Array.isArray(hydratedBands) && hydratedBands.length > 0) return hydratedBands;
  return [];
}

function flattenTemplates(families: RawTemplateFamily[]): InspectionRubricTemplateOption[] {
  const out: InspectionRubricTemplateOption[] = [];
  const seen = new Set<string>();
  for (const family of families) {
    if (!family || !INSPECTION_SCENES.includes((family.scene || "") as (typeof INSPECTION_SCENES)[number])) {
      continue;
    }
    const versions = Array.isArray(family.versions) ? family.versions : [];
    for (const raw of versions) {
      if (!raw || !raw.id || seen.has(raw.id)) continue;
      if (raw.isPublished === false) continue;
      const rawItems = raw.items;
      const hydratedItems = raw.hydrated?.items;
      const items = Array.isArray(rawItems) && rawItems.length > 0
        ? rawItems
        : Array.isArray(hydratedItems)
          ? hydratedItems
          : [];
      const rawSections = raw.sections;
      const hydratedSections = raw.hydrated?.sections;
      const sections = Array.isArray(rawSections) && rawSections.length > 0
        ? rawSections
        : Array.isArray(hydratedSections)
          ? hydratedSections
          : [];
      const rawBands = raw.gradeBands;
      const hydratedBands = raw.hydrated?.gradeBands;
      const gradeBands = Array.isArray(rawBands) && rawBands.length > 0
        ? rawBands
        : Array.isArray(hydratedBands)
          ? hydratedBands
          : [];
      if (items.length === 0 || sections.length === 0) continue;
      seen.add(raw.id);
      out.push({
        id: raw.id,
        familyId: family.id,
        familyCode: family.code,
        familyName: family.name,
        scene: family.scene,
        project: family.project,
        version: Number.isFinite(Number(raw.version)) ? Number(raw.version) : 1,
        isPublished: true,
        gradeMode: raw.gradeMode,
        alertThresholdPct: raw.alertThresholdPct,
        publicMode: raw.publicMode,
        items,
        sections,
        gradeBands,
      });
    }
  }
  return out.sort((a, b) => {
    const sceneDiff = (a.scene === "inspection" ? 0 : 1) - (b.scene === "inspection" ? 0 : 1);
    if (sceneDiff !== 0) return sceneDiff;
    return b.version - a.version;
  });
}

function templateLabel(template: InspectionRubricTemplateOption): string {
  const name = template.familyName || "评分模板";
  return `${name}${template.version > 1 ? ` · 第 ${template.version} 版` : ""}`;
}

export function InspectionScoreModal({
  open,
  onClose,
  sessionId,
  sessionTitle,
  sessionTemplateVersionId,
  teachers,
  templates,
  onSaved,
}: InspectionScoreModalProps) {
  const [fetchedTemplates, setFetchedTemplates] = useState<InspectionRubricTemplateOption[]>([]);
  const [fetchedTeachers, setFetchedTeachers] = useState<InspectionScoreTeacher[]>([]);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState("");

  const [teacherId, setTeacherId] = useState("");
  const [judgeName, setJudgeName] = useState("");
  const [rowStatus, setRowStatus] = useState<"scored" | "comment_only" | "absent">("scored");
  const [templateVersionId, setTemplateVersionId] = useState("");
  const [enabledSections, setEnabledSections] = useState<string[]>([]);
  const [scores, setScores] = useState<Record<string, number | "">>({});
  const [classroomStrengths, setClassroomStrengths] = useState("");
  const [classroomImprovements, setClassroomImprovements] = useState("");
  const [serviceStrengths, setServiceStrengths] = useState("");
  const [serviceImprovements, setServiceImprovements] = useState("");
  const [conclusion, setConclusion] = useState("");
  const [isPotentialModel, setIsPotentialModel] = useState(false);
  const [mentorSummaryFeedback, setMentorSummaryFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const initializedTemplateRef = useRef("");

  const teacherList = useMemo(() => {
    if (Array.isArray(teachers) && teachers.length > 0) return teachers;
    return fetchedTeachers;
  }, [teachers, fetchedTeachers]);

  const templateList = useMemo(() => {
    const base = Array.isArray(templates) && templates.length > 0 ? templates : fetchedTemplates;
    return base
      .filter((template) => template && template.isPublished !== false)
      .filter((template) => INSPECTION_SCENES.includes((template.scene || "") as (typeof INSPECTION_SCENES)[number]))
      .map((template) => ({
        ...template,
        items: versionItems(template),
        sections: versionSections(template),
        gradeBands: versionBands(template),
      }))
      .filter((template) => (template.items?.length ?? 0) > 0 && (template.sections?.length ?? 0) > 0)
      .sort((a, b) => {
        const sceneDiff = (a.scene === "inspection" ? 0 : 1) - (b.scene === "inspection" ? 0 : 1);
        if (sceneDiff !== 0) return sceneDiff;
        return b.version - a.version;
      });
  }, [templates, fetchedTemplates]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const needTemplates = !Array.isArray(templates) || templates.length === 0;
    const needTeachers = !Array.isArray(teachers) || teachers.length === 0;
    if (!needTemplates && !needTeachers) return;
    setFetching(true);
    setFetchError("");
    const jobs: Promise<void>[] = [];
    if (needTemplates) {
      jobs.push(
        fetch("/api/rubric-templates", { cache: "no-store" })
          .then(async (response) => {
            const data = (await response.json().catch(() => null)) as
              | { families?: RawTemplateFamily[]; error?: string }
              | null;
            if (!response.ok || !data) {
              throw new Error(data?.error || "暂时无法读取评分模板。");
            }
            if (!active) return;
            setFetchedTemplates(flattenTemplates(Array.isArray(data.families) ? data.families : []));
          })
      );
    }
    if (needTeachers) {
      jobs.push(
        fetch("/api/teachers", { cache: "no-store" })
          .then(async (response) => {
            const data = (await response.json().catch(() => null)) as
              | {
                  teachers?: Array<{ id?: string; name?: string; project?: string }>;
                  error?: string;
                }
              | null;
            if (!response.ok || !data) {
              throw new Error(data?.error || "暂时无法读取新师名单。");
            }
            if (!active) return;
            const list = (Array.isArray(data.teachers) ? data.teachers : [])
              .filter((item) => item && typeof item.id === "string" && item.id)
              .map((item) => ({
                id: String(item.id),
                name: String(item.name || "未命名新师"),
                project: String(item.project || ""),
              }));
            setFetchedTeachers(list);
          })
      );
    }
    Promise.all(jobs)
      .catch((error: unknown) => {
        if (!active) return;
        setFetchError(error instanceof Error ? error.message : "暂时无法读取评分所需资料，请重试。");
      })
      .finally(() => {
        if (active) setFetching(false);
      });
    return () => {
      active = false;
    };
  }, [open, templates, teachers]);

  useEffect(() => {
    if (!open) {
      initializedTemplateRef.current = "";
      return;
    }
    initializedTemplateRef.current = "";
    setTeacherId("");
    setJudgeName("");
    setRowStatus("scored");
    setTemplateVersionId(sessionTemplateVersionId || "");
    setEnabledSections([]);
    setScores({});
    setClassroomStrengths("");
    setClassroomImprovements("");
    setServiceStrengths("");
    setServiceImprovements("");
    setConclusion("");
    setIsPotentialModel(false);
    setMentorSummaryFeedback("");
    setSubmitError("");
    setSaving(false);
  }, [open, sessionId, sessionTemplateVersionId]);

  const effectiveTemplateId = sessionTemplateVersionId || templateVersionId;

  useEffect(() => {
    if (!open) return;
    if (sessionTemplateVersionId) return;
    if (templateVersionId) {
      if (templateList.some((template) => template.id === templateVersionId)) return;
    }
    if (templateList.length > 0) {
      setTemplateVersionId(templateList[0].id);
    }
  }, [open, sessionTemplateVersionId, templateVersionId, templateList]);

  const selectedTemplate = useMemo(
    () => templateList.find((template) => template.id === effectiveTemplateId) ?? null,
    [templateList, effectiveTemplateId]
  );

  useEffect(() => {
    if (!open || !selectedTemplate) return;
    if (initializedTemplateRef.current === selectedTemplate.id) return;
    initializedTemplateRef.current = selectedTemplate.id;
    const sections = selectedTemplate.sections ?? [];
    const required = sections.filter((section) => !section.optional).map((section) => section.key);
    const optional = sections.filter((section) => section.optional).map((section) => section.key);
    setEnabledSections(Array.from(new Set([...required, ...optional])));
    const nextScores: Record<string, number | ""> = {};
    for (const item of selectedTemplate.items ?? []) nextScores[item.key] = "";
    setScores(nextScores);
  }, [open, selectedTemplate]);

  const activeSectionKeys = useMemo(() => {
    if (!selectedTemplate) return [];
    const sections = selectedTemplate.sections ?? [];
    const required = sections.filter((section) => !section.optional).map((section) => section.key);
    const optional = sections
      .filter((section) => section.optional && enabledSections.includes(section.key))
      .map((section) => section.key);
    return Array.from(new Set([...required, ...optional]));
  }, [selectedTemplate, enabledSections]);

  const computed = useMemo(() => {
    if (!selectedTemplate) {
      return { complete: false, filledCount: 0, requiredCount: 0, numericScores: {} as Record<string, number>, result: null as ReturnType<typeof scoreTemplateItems> | null };
    }
    const activeSet = new Set(activeSectionKeys);
    const items = selectedTemplate.items ?? [];
    const activeItems = items.filter((item) => activeSet.has(item.section));
    const requiredItems = activeItems.filter((item) => !item.isBonus);
    const numericScores: Record<string, number> = {};
    for (const item of activeItems) {
      const raw = scores[item.key];
      if (typeof raw === "number" && Number.isFinite(raw)) numericScores[item.key] = raw;
    }
    const filledCount = requiredItems.filter(
      (item) => typeof scores[item.key] === "number" && Number.isFinite(scores[item.key])
    ).length;
    const missing = requiredItems.filter(
      (item) => typeof scores[item.key] !== "number" || !Number.isFinite(scores[item.key])
    );
    if (missing.length > 0) {
      return { complete: false, filledCount, requiredCount: requiredItems.length, numericScores, result: null };
    }
    const result = scoreTemplateItems(
      {
        sections: selectedTemplate.sections ?? [],
        items: selectedTemplate.items ?? [],
        gradeBands: selectedTemplate.gradeBands ?? [],
        gradeMode: selectedTemplate.gradeMode === "absolute_total" ? "absolute_total" : "pct",
        alertThresholdPct:
          typeof selectedTemplate.alertThresholdPct === "number"
            ? selectedTemplate.alertThresholdPct
            : 60,
      },
      numericScores,
      activeSectionKeys
    );
    return {
      complete: result.ok,
      filledCount,
      requiredCount: requiredItems.length,
      numericScores,
      result,
    };
  }, [selectedTemplate, activeSectionKeys, scores]);

  const toggleSection = (key: string, checked: boolean) => {
    if (!selectedTemplate) return;
    const sections = selectedTemplate.sections ?? [];
    const section = sections.find((item) => item.key === key);
    if (!section || !section.optional) return;
    setEnabledSections((prev) => {
      const next = new Set(prev);
      for (const item of sections) {
        if (!item.optional) next.add(item.key);
      }
      if (checked) next.add(key);
      else next.delete(key);
      return Array.from(next);
    });
  };

  const selectedTeacher = teacherList.find((teacher) => teacher.id === teacherId) ?? null;
  const compatibleTemplates = useMemo(() => {
    if (sessionTemplateVersionId) return templateList;
    if (!selectedTeacher?.project) return templateList;
    return templateList.filter(
      (template) => !template.project || template.project === selectedTeacher.project
    );
  }, [sessionTemplateVersionId, selectedTeacher?.project, templateList]);

  useEffect(() => {
    if (!open || sessionTemplateVersionId) return;
    if (!teacherId) return;
    if (compatibleTemplates.length === 0) return;
    if (compatibleTemplates.some((template) => template.id === templateVersionId)) return;
    setTemplateVersionId(compatibleTemplates[0].id);
  }, [open, sessionTemplateVersionId, teacherId, compatibleTemplates, templateVersionId]);

  const hasServiceSection =
    Boolean(selectedTemplate?.sections?.some((section) => section.key === "service")) &&
    activeSectionKeys.includes("service");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSubmitError("");
    if (!teacherId) {
      setSubmitError("请选择参与课检的新师。");
      return;
    }
    if (rowStatus === "scored") {
      if (!selectedTemplate) {
        setSubmitError("请先选择评分模板版本。");
        return;
      }
      if (!computed.complete || !computed.result || !computed.result.ok) {
        const message =
          computed.result && !computed.result.ok
            ? computed.result.error
            : `请完整填写评分模板中的分项（当前已填 ${computed.filledCount}/${computed.requiredCount} 项）。`;
        setSubmitError(message);
        return;
      }
    }
    setSaving(true);
    try {
      const recordPayload: Record<string, unknown> = {
        teacherId,
        judgeName: judgeName.trim(),
        rowStatus,
        classroomStrengths: classroomStrengths.trim(),
        classroomImprovements: classroomImprovements.trim(),
        serviceStrengths:
          hasServiceSection || rowStatus !== "scored" ? serviceStrengths.trim() : "",
        serviceImprovements:
          hasServiceSection || rowStatus !== "scored" ? serviceImprovements.trim() : "",
        conclusion:
          conclusion || (rowStatus === "absent" ? "请假" : ""),
        isPotentialModel,
        mentorSummaryFeedback: mentorSummaryFeedback.trim(),
        hasServiceSection: rowStatus === "scored" ? hasServiceSection : false,
      };
      if (rowStatus === "scored" && selectedTemplate) {
        recordPayload.templateVersionId = selectedTemplate.id;
        recordPayload.itemScores = computed.numericScores;
        recordPayload.enabledSectionKeys = activeSectionKeys;
      }
      const response = await fetch("/api/quality-inspections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          templateVersionId: selectedTemplate?.id || sessionTemplateVersionId || undefined,
          record: recordPayload,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setSubmitError(data.error || "保存评委评分失败，请核对后重试。");
        return;
      }
      onSaved();
      onClose();
    } catch {
      setSubmitError("网络异常，暂时无法确认是否保存成功，请核对后再试。");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const sections = selectedTemplate?.sections ?? [];
  const visibleSections = sections.filter(
    (section) => !section.optional || activeSectionKeys.includes(section.key)
  );
  const items = selectedTemplate?.items ?? [];
  const computedOk = computed.result && computed.result.ok ? computed.result.computed : null;

  return (
    <div className="fixed inset-0 z-[120]">
      <ModalPortal open onClose={() => { if (!saving) onClose(); }} maxWidth="max-w-2xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-(--page-text)">新增一条评委评分</h2>
            <p className="mt-1 text-xs leading-5 text-secondary">
              {sessionTitle ? `场次：${sessionTitle} · ` : ""}
              按 T2 家长会课检 / T3 新教师课检模板在线补充评委评分；原始逐条评分仅内部可见，新师不可见。
            </p>
          </div>

          {fetchError && (
            <p
              role="alert"
              className="surface-danger-soft flex items-start gap-1.5 rounded-xl border p-3 text-xs font-semibold"
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {fetchError}
            </p>
          )}

          {fetching && (templateList.length === 0 || teacherList.length === 0) && (
            <p role="status" className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
              正在读取评分模板与新师名单…
            </p>
          )}

          <fieldset disabled={saving} className="min-w-0 space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label="参与课检的新师"
                value={teacherId}
                onChange={(event) => setTeacherId(event.target.value)}
                className="text-xs font-semibold"
              >
                <option value="">请选择新师</option>
                {teacherList.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {teacher.name}
                    {teacher.project ? ` · ${teacher.project}` : ""}
                  </option>
                ))}
              </SelectField>
              <div>
                <label
                  htmlFor="inspection-judge-name"
                  className="mb-1.5 block text-sm font-medium text-secondary"
                >
                  评委姓名
                </label>
                <input
                  id="inspection-judge-name"
                  type="text"
                  maxLength={60}
                  value={judgeName}
                  onChange={(event) => setJudgeName(event.target.value)}
                  placeholder="填写本次打分的评委姓名"
                  className="input-refined block w-full px-3 py-2 text-base sm:text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-secondary">评委记录状态</span>
              <SegmentedTabs<"scored" | "comment_only" | "absent">
                ariaLabel="评委记录状态"
                size="sm"
                value={rowStatus}
                onChange={(next) => setRowStatus(next)}
                options={ROW_STATUS_OPTIONS.map((option) => ({ ...option }))}
              />
              <p className="text-[11px] leading-5 text-muted">
                完整评分会计入均分；仅文字反馈与请假/缺席不计入均分，也不会按 0 分处理。
              </p>
            </div>

            {rowStatus === "scored" && (
              <div className="space-y-3">
                {sessionTemplateVersionId ? (
                  selectedTemplate ? (
                    <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 text-xs">
                      <span className="font-semibold text-secondary">
                        本场评分模板：{templateLabel(selectedTemplate)}
                      </span>
                      <StatusBadge
                        tone="neutral"
                        label={displayRubricSceneLabel(selectedTemplate.scene || "inspection")}
                      />
                    </div>
                  ) : (
                    <p className="surface-warm-soft rounded-xl border p-3 text-xs">
                      正在读取本场课检使用的评分模板…
                    </p>
                  )
                ) : (
                  <SelectField
                    label="评分模板"
                    value={effectiveTemplateId}
                    onChange={(event) => {
                      initializedTemplateRef.current = "";
                      setTemplateVersionId(event.target.value);
                    }}
                    className="text-xs font-semibold"
                    disabled={saving}
                  >
                    <option value="">请选择评分模板</option>
                    {compatibleTemplates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {templateLabel(template)} · {displayRubricSceneLabel(template.scene || "inspection")}
                      </option>
                    ))}
                  </SelectField>
                )}

                {selectedTemplate && sections.some((section) => section.optional) && (
                  <div className="surface-subtle space-y-2 rounded-xl border border-(--border-subtle) p-3">
                    {sections
                      .filter((section) => section.optional)
                      .map((section) => {
                        const checked = activeSectionKeys.includes(section.key);
                        const maxScore = items
                          .filter((item) => item.section === section.key && !item.isBonus)
                          .reduce((sum, item) => sum + item.max, 0);
                        const isService = section.key === "service";
                        const label = isService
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
                            disabled={saving}
                            onChange={(next) => toggleSection(section.key, next)}
                            label={label}
                            description={description}
                          />
                        );
                      })}
                  </div>
                )}

                {selectedTemplate && (
                  <div className="space-y-3">
                    {visibleSections.map((section) => {
                      const sectionItems = items.filter((item) => item.section === section.key);
                      if (sectionItems.length === 0) return null;
                      const maxScore = sectionItems
                        .filter((item) => !item.isBonus)
                        .reduce((sum, item) => sum + item.max, 0);
                      return (
                        <div
                          key={section.key}
                          className="space-y-2 rounded-xl border border-(--border-subtle) p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-(--page-text)">{section.label}</span>
                            <span className="text-[11px] font-semibold text-secondary">
                              共 {sectionItems.length} 项 · 满分 {maxScore} 分
                            </span>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {sectionItems.map((item) => {
                              const value = scores[item.key] ?? "";
                              if (item.options && item.options.length > 0) {
                                return (
                                  <SelectField
                                    key={item.key}
                                    label={item.label}
                                    value={value === "" ? "" : String(value)}
                                    disabled={saving}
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
                                    <option value="">未选择</option>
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
                                  disabled={saving}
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
                    <div className="surface-card flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) px-3 py-2 text-xs">
                      <span className="font-semibold text-secondary">分项合计（自动计算）</span>
                      {computedOk ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <strong className="text-sm tabular-nums">
                            合计 {computedOk.totalScore} / {computedOk.effectiveMaxScore} 分
                          </strong>
                          <span className="text-secondary tabular-nums">
                            得分率 {computedOk.scorePct}%
                          </span>
                          {computedOk.gradeBand?.label && (
                            <StatusBadge
                              tone={computedOk.isAlert ? "warm" : "success"}
                              label={computedOk.gradeBand.label}
                            />
                          )}
                        </span>
                      ) : (
                        <span className="text-muted">
                          已填 {computed.filledCount}/{computed.requiredCount} 项
                        </span>
                      )}
                    </div>
                    {computedOk?.isAlert && selectedTemplate.alertThresholdPct != null && (
                      <p className="surface-warm-soft rounded-xl border p-2.5 text-xs leading-5">
                        本次得分率低于模板预警线 {selectedTemplate.alertThresholdPct}%，保存后会进入关注提醒。
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="surface-subtle space-y-3 rounded-xl border p-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-secondary">
                <Lock className="size-3.5" aria-hidden="true" />
                仅内部可见，新师不可见
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="inspection-classroom-strengths" className="mb-1 block text-xs font-semibold text-secondary">
                    课堂亮点
                  </label>
                  <textarea
                    id="inspection-classroom-strengths"
                    rows={2}
                    maxLength={1000}
                    disabled={saving}
                    value={classroomStrengths}
                    onChange={(event) => setClassroomStrengths(event.target.value)}
                    className="input-refined w-full px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="inspection-classroom-improvements" className="mb-1 block text-xs font-semibold text-secondary">
                    课堂待提升
                  </label>
                  <textarea
                    id="inspection-classroom-improvements"
                    rows={2}
                    maxLength={1000}
                    disabled={saving}
                    value={classroomImprovements}
                    onChange={(event) => setClassroomImprovements(event.target.value)}
                    className="input-refined w-full px-2.5 py-2 text-xs"
                  />
                </div>
                {(hasServiceSection || rowStatus !== "scored") && (
                  <>
                    <div>
                      <label htmlFor="inspection-service-strengths" className="mb-1 block text-xs font-semibold text-secondary">
                        磨服亮点
                      </label>
                      <textarea
                        id="inspection-service-strengths"
                        rows={2}
                        maxLength={1000}
                        disabled={saving}
                        value={serviceStrengths}
                        onChange={(event) => setServiceStrengths(event.target.value)}
                        className="input-refined w-full px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="inspection-service-improvements" className="mb-1 block text-xs font-semibold text-secondary">
                        磨服待提升
                      </label>
                      <textarea
                        id="inspection-service-improvements"
                        rows={2}
                        maxLength={1000}
                        disabled={saving}
                        value={serviceImprovements}
                        onChange={(event) => setServiceImprovements(event.target.value)}
                        className="input-refined w-full px-2.5 py-2 text-xs"
                      />
                    </div>
                  </>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <SelectField
                  label={<span className="text-xs">课检结论（通过 / 待复检 / 暂未通过 / 请假）</span>}
                  value={conclusion}
                  disabled={saving}
                  onChange={(event) => setConclusion(event.target.value)}
                  className="text-xs font-semibold"
                >
                  <option value="">暂不填写</option>
                  {CONCLUSION_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {displayInspectionConclusionLabel(option)}
                    </option>
                  ))}
                </SelectField>
                <div className="flex items-end pb-1.5">
                  <TactileCheckbox
                    checked={isPotentialModel}
                    disabled={saving}
                    onChange={setIsPotentialModel}
                    label="潜力标杆"
                    description="标记为值得重点培养的新师"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="inspection-mentor-summary" className="mb-1 block text-xs font-semibold text-secondary">
                  导师反馈摘要（仅内部可见，新师不可见）
                </label>
                <textarea
                  id="inspection-mentor-summary"
                  rows={2}
                  maxLength={2000}
                  disabled={saving}
                  value={mentorSummaryFeedback}
                  onChange={(event) => setMentorSummaryFeedback(event.target.value)}
                  placeholder="选填；留空时推送会按本场聚合表现自动整理摘要给带教导师。"
                  className="input-refined w-full px-2.5 py-2 text-xs"
                />
              </div>
            </div>
          </fieldset>

          {submitError && (
            <p
              role="alert"
              className="surface-danger-soft flex items-start gap-1.5 rounded-xl border p-3 text-xs font-semibold"
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {submitError}
            </p>
          )}

          {saving && (
            <p role="status" className="flex items-center gap-1.5 text-xs text-secondary">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />正在保存这条评委评分…
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="btn-secondary rounded-xl px-4 py-2 text-sm disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-glow rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {saving ? "保存中…" : "保存评委评分"}
            </button>
          </div>
        </form>
      </ModalPortal>
    </div>
  );
}

export default InspectionScoreModal;
