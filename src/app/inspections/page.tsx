"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  Lock,
  PlusCircle,
  RefreshCw,
  Send,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { ModalPortal, PageWrapper } from "@/components/ui/MotionPrimitives";
import {
  BentoCard,
  EmptyState,
  SelectField,
  StatusBadge,
} from "@/components/ui/Primitives";
import {
  FilterToolbar,
  StandardListPage,
} from "@/components/ui/StandardListPage";
import {
  InspectionSessionDrawer,
  type InspectionSession,
} from "@/components/inspections/InspectionSessionDrawer";
import {
  InspectionScoreModal,
  type InspectionRubricTemplateOption,
  type InspectionScoreTeacher,
} from "@/components/inspections/InspectionScoreModal";
import {
  displayInspectionConclusionLabel,
  displayRubricSceneLabel,
} from "@/lib/ui-copy";
import type {
  RubricGradeBand,
  RubricItemDef,
  RubricSectionDef,
} from "@/lib/rubric-template";

interface MentorSummaryItem {
  sessionId: string;
  sessionTitle: string;
  inspectionDate: string;
  scene?: string;
  campus?: string;
  venue?: string;
  sessionStatus?: string;
  teacherId: string;
  teacherName: string;
  project?: string;
  conclusion?: string;
  mentorSummaryFeedback: string;
  feedbackPushedAt?: string | null;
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
  versions?: RawRubricVersion[] | null;
}

interface InspectionListResponse {
  error?: string;
  mode?: string;
  summaries?: MentorSummaryItem[];
  sessions?: InspectionSession[];
}

const INSPECTION_SCENES = ["inspection", "parent_meeting"] as const;

function flattenInspectionTemplates(families: RawRubricFamily[]): InspectionRubricTemplateOption[] {
  const out: InspectionRubricTemplateOption[] = [];
  const seen = new Set<string>();
  for (const family of families) {
    if (
      !family ||
      !INSPECTION_SCENES.includes((family.scene || "") as (typeof INSPECTION_SCENES)[number])
    ) {
      continue;
    }
    const versions = Array.isArray(family.versions) ? family.versions : [];
    for (const version of versions) {
      if (!version || !version.id || seen.has(version.id)) continue;
      if (version.isPublished === false) continue;
      const rawItems = version.items;
      const hydratedItems = version.hydrated?.items;
      const items = Array.isArray(rawItems) && rawItems.length > 0
        ? rawItems
        : Array.isArray(hydratedItems)
          ? hydratedItems
          : [];
      const rawSections = version.sections;
      const hydratedSections = version.hydrated?.sections;
      const sections = Array.isArray(rawSections) && rawSections.length > 0
        ? rawSections
        : Array.isArray(hydratedSections)
          ? hydratedSections
          : [];
      const rawBands = version.gradeBands;
      const hydratedBands = version.hydrated?.gradeBands;
      const gradeBands = Array.isArray(rawBands) && rawBands.length > 0
        ? rawBands
        : Array.isArray(hydratedBands)
          ? hydratedBands
          : [];
      if (items.length === 0 || sections.length === 0) continue;
      seen.add(version.id);
      const versionNumber = Number(version.version);
      out.push({
        id: version.id,
        familyId: family.id,
        familyCode: family.code,
        familyName: family.name,
        scene: family.scene,
        project: family.project,
        version: Number.isFinite(versionNumber) ? versionNumber : 1,
        isPublished: true,
        gradeMode: version.gradeMode,
        alertThresholdPct: version.alertThresholdPct,
        publicMode: version.publicMode,
        items,
        sections,
        gradeBands,
      });
    }
  }
  return out.sort((a, b) => {
    const sceneDiff = (a.scene === "inspection" ? 0 : 1) - (b.scene === "inspection" ? 0 : 1);
    if (sceneDiff !== 0) return sceneDiff;
    const familyDiff = (a.familyName || "").localeCompare(b.familyName || "", "zh-CN");
    if (familyDiff !== 0) return familyDiff;
    return b.version - a.version;
  });
}

function templateOptionLabel(template: InspectionRubricTemplateOption): string {
  const name = template.familyName || "评分模板";
  return `${name}${template.version > 1 ? ` · 第 ${template.version} 版` : ""}`;
}

function conclusionTone(conclusion: string | null | undefined): "success" | "warm" | "danger" | "neutral" {
  const label = displayInspectionConclusionLabel(conclusion);
  if (label === "通过") return "success";
  if (label === "待复检") return "warm";
  if (label === "暂未通过") return "danger";
  return "neutral";
}

function todayText(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function InspectionsPage() {
  const { user, loading: authLoading, can } = useAuth();
  const canViewDetail = can("view_quality_inspection_detail");
  const canEditRecord = can("import_quality_inspection");
  const canManageTemplates = can("manage_rubric_templates");
  const canCreateSession = canEditRecord || canManageTemplates;
  const canImportLink = canEditRecord || can("import_data");

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [viewMode, setViewMode] = useState<"detail" | "mentor_summary">("detail");
  const [sessions, setSessions] = useState<InspectionSession[]>([]);
  const [summaries, setSummaries] = useState<MentorSummaryItem[]>([]);
  const [templates, setTemplates] = useState<InspectionRubricTemplateOption[]>([]);
  const [teachers, setTeachers] = useState<InspectionScoreTeacher[]>([]);
  const [templatesError, setTemplatesError] = useState("");

  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerRefreshKey, setDrawerRefreshKey] = useState(0);
  const [scoreSession, setScoreSession] = useState<InspectionSession | null>(null);
  const [scoreOpen, setScoreOpen] = useState(false);

  const [newOpen, setNewOpen] = useState(false);
  const [newSaving, setNewSaving] = useState(false);
  const [newError, setNewError] = useState("");
  const [newForm, setNewForm] = useState({
    title: "",
    inspectionDate: todayText(),
    scene: "inspection",
    campus: "",
    venue: "",
    organizerName: "",
    templateVersionId: "",
  });

  const [toast, setToast] = useState("");
  const [query, setQuery] = useState("");
  const [sceneFilter, setSceneFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const load = () => {
    if (!user) return;
    setLoadError("");
    setLoading(true);
    fetch("/api/quality-inspections", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as InspectionListResponse | null;
        if (!response.ok || !data) {
          throw new Error(data?.error || "暂时无法读取课检信息，请稍后重试。");
        }
        return data;
      })
      .then((data) => {
        if (data.mode === "mentor_summary" || !canViewDetail) {
          setViewMode("mentor_summary");
          setSessions([]);
          setSummaries(Array.isArray(data.summaries) ? data.summaries : []);
        } else {
          setViewMode("detail");
          setSummaries([]);
          setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        }
      })
      .catch((error: unknown) => {
        setLoadError(
          error instanceof Error && error.message
            ? error.message
            : "暂时无法读取课检信息，请稍后重试。"
        );
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    if (!user) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, canViewDetail]);

  useEffect(() => {
    if (!user || !canCreateSession) return;
    let active = true;
    setTemplatesError("");
    Promise.all([
      fetch("/api/rubric-templates", { cache: "no-store" }).then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | { families?: RawRubricFamily[]; error?: string }
          | null;
        if (!response.ok || !data) {
          throw new Error(data?.error || "暂时无法读取评分模板。");
        }
        return flattenInspectionTemplates(Array.isArray(data.families) ? data.families : []);
      }),
      fetch("/api/teachers", { cache: "no-store" }).then(async (response) => {
        const data = (await response.json().catch(() => null)) as
          | {
              teachers?: Array<{ id?: string; name?: string; project?: string }>;
              error?: string;
            }
          | null;
        if (!response.ok || !data) {
          throw new Error(data?.error || "暂时无法读取新师名单。");
        }
        return (Array.isArray(data.teachers) ? data.teachers : [])
          .filter((item) => item && typeof item.id === "string" && item.id)
          .map((item) => ({
            id: String(item.id),
            name: String(item.name || "未命名新师"),
            project: String(item.project || ""),
          }));
      }),
    ])
      .then(([templateList, teacherList]) => {
        if (!active) return;
        setTemplates(templateList);
        setTeachers(teacherList);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setTemplatesError(
          error instanceof Error && error.message
            ? error.message
            : "暂时无法读取评分模板与新师名单。"
        );
      });
    return () => {
      active = false;
    };
  }, [user?.id, canCreateSession]);

  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId]
  );

  const statusOptions = useMemo(
    () => Array.from(new Set(sessions.map((session) => session.status || "已导入"))),
    [sessions]
  );
  const visibleSessions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return sessions.filter((session) => {
      if (sceneFilter !== "all" && (session.scene || "inspection") !== sceneFilter) return false;
      if (statusFilter !== "all" && (session.status || "已导入") !== statusFilter) return false;
      if (!needle) return true;
      return [session.title, session.campus, session.venue, session.inspectionDate]
        .some((value) => (value || "").toLowerCase().includes(needle));
    });
  }, [sessions, query, sceneFilter, statusFilter]);
  const visibleSummaries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return summaries.filter((item) => {
      if (sceneFilter !== "all" && (item.scene || "inspection") !== sceneFilter) return false;
      if (!needle) return true;
      return [item.teacherName, item.sessionTitle, item.project, item.mentorSummaryFeedback]
        .some((value) => (value || "").toLowerCase().includes(needle));
    });
  }, [summaries, query, sceneFilter]);
  const resetFilters = () => {
    setQuery("");
    setSceneFilter("all");
    setStatusFilter("all");
  };

  const sceneTemplates = useMemo(
    () => templates.filter((template) => template.scene === newForm.scene),
    [templates, newForm.scene]
  );

  const openNewSession = () => {
    setNewError("");
    const firstTemplate = templates.find((template) => template.scene === "inspection") || templates[0];
    setNewForm({
      title: "",
      inspectionDate: todayText(),
      scene: firstTemplate?.scene === "parent_meeting" ? "parent_meeting" : "inspection",
      campus: "",
      venue: "",
      organizerName: "",
      templateVersionId: firstTemplate?.id || "",
    });
    setNewOpen(true);
  };

  const handleCreateSession = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newSaving) return;
    setNewError("");
    const title = newForm.title.trim();
    if (!title) {
      setNewError("请填写课检场次名称。");
      return;
    }
    if (!newForm.inspectionDate) {
      setNewError("请选择课检日期。");
      return;
    }
    if (!newForm.templateVersionId) {
      setNewError("请选择本场课检使用的评分模板版本。");
      return;
    }
    setNewSaving(true);
    try {
      const response = await fetch("/api/quality-inspections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          inspectionDate: newForm.inspectionDate,
          scene: newForm.scene,
          campus: newForm.campus.trim(),
          venue: newForm.venue.trim(),
          organizerName: newForm.organizerName.trim(),
          templateVersionId: newForm.templateVersionId,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNewError(data.error || "新建课检场次失败，请核对后重试。");
        return;
      }
      setNewOpen(false);
      setToast("已创建在线课检场次，点开场次即可添加评委评分。");
      load();
    } catch {
      setNewError("网络异常，暂时无法确认是否创建成功，请稍后核对场次列表。");
    } finally {
      setNewSaving(false);
    }
  };

  if (authLoading) {
    return (
      <PageWrapper className="py-12">
        <p role="status" className="text-center text-sm text-secondary">
          正在加载课检中心…
        </p>
      </PageWrapper>
    );
  }

  return (
    <StandardListPage
      bare
      className="text-(--page-text)"
      header={{
        title: "课检中心",
        icon: <ClipboardCheck className="size-5 shrink-0 text-brand" aria-hidden="true" />,
        count: !loading && viewMode === "detail" ? visibleSessions.length : undefined,
        infoTip: "综合课检与家长会课检均在此汇总；点开场次可补充结论并推送导师反馈。带教导师仅看到已推送的反馈摘要，仅内部可见，新师不可见。",
        actions: (
          <>
            {canImportLink && (
              <Link
                href="/settings/import"
                className="btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold"
              >
                <FileSpreadsheet className="size-3.5" aria-hidden="true" />
                导入
              </Link>
            )}
            {canCreateSession && (
              <button
                type="button"
                onClick={openNewSession}
                className="btn-primary-glow inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
              >
                <PlusCircle className="size-3.5" aria-hidden="true" />
                新建场次
              </button>
            )}
          </>
        ),
      }}
      alerts={
        <>
          {toast && (
            <p
              role="status"
              className="surface-growth-soft flex items-center gap-2 rounded-xl border p-3 text-sm"
            >
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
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
              <button type="button" onClick={load} className="btn-secondary inline-flex items-center gap-1 text-xs font-semibold">
                <RefreshCw className="size-3.5" aria-hidden="true" />重试
              </button>
            </div>
          )}
        </>
      }
      toolbar={!loading && !loadError ? (
        <FilterToolbar
          onReset={resetFilters}
          resetActive={query.trim() !== "" || sceneFilter !== "all" || (viewMode === "detail" && statusFilter !== "all")}
        >
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="搜索课检场次"
            placeholder="搜索标题 / 校区 / 场地"
            className="input-refined h-8 w-full min-w-[180px] !py-0 text-xs sm:max-w-xs"
          />
          <select
            aria-label="按场景筛选"
            value={sceneFilter}
            onChange={(e) => setSceneFilter(e.target.value)}
            className="select-refined h-8 !w-auto !px-2.5 !py-0 text-xs font-medium"
          >
            <option value="all">全部场景</option>
            <option value="inspection">{displayRubricSceneLabel("inspection")}</option>
            <option value="parent_meeting">{displayRubricSceneLabel("parent_meeting")}</option>
          </select>
          {viewMode === "detail" && (
            <select
              aria-label="按场次状态筛选"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="select-refined h-8 !w-auto !px-2.5 !py-0 text-xs font-medium"
            >
              <option value="all">全部状态</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          )}
        </FilterToolbar>
      ) : undefined}
    >
      {loading ? (
        <BentoCard as="section" ariaLabel="正在加载课检信息">
          <p role="status" className="py-10 text-center text-sm text-secondary">
            正在加载课检场次与反馈摘要…
          </p>
        </BentoCard>
      ) : viewMode === "mentor_summary" ? (
        <section className="min-w-0 space-y-3" aria-label="已推送的课检反馈摘要">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">课检反馈摘要</h2>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-secondary">
              <Lock className="size-3.5" aria-hidden="true" />
              仅内部可见，新师不可见
            </span>
          </div>

          {visibleSummaries.length === 0 ? (
            <BentoCard as="section" ariaLabel="暂无已推送课检反馈">
              <EmptyState
                illustration="caught-up"
                title="暂无反馈"
              />
            </BentoCard>
          ) : (
            <div className="grid min-w-0 gap-2.5 lg:grid-cols-2">
              {visibleSummaries.map((item) => (
                <BentoCard
                  key={`${item.sessionId}:${item.teacherId}`}
                  padding="sm"
                  className="min-w-0 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-bold">{item.teacherName || "带教新师"}</h3>
                      <p className="mt-0.5 break-words text-xs text-secondary">
                        {item.sessionTitle}
                        {item.project ? ` · ${item.project}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge
                        tone={conclusionTone(item.conclusion)}
                        label={displayInspectionConclusionLabel(item.conclusion)}
                      />
                      <StatusBadge
                        tone="neutral"
                        label={displayRubricSceneLabel(item.scene || "inspection")}
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-muted">
                    {item.inspectionDate}
                    {item.campus || item.venue
                      ? ` · ${[item.campus, item.venue].filter(Boolean).join(" ")}`
                      : ""}
                    {item.feedbackPushedAt ? ` · 推送于 ${item.feedbackPushedAt}` : ""}
                  </p>
                  <p className="whitespace-pre-wrap break-words rounded-xl border border-(--border-subtle) bg-(--surface-subtle) p-3 text-xs leading-relaxed">
                    {item.mentorSummaryFeedback || "本次暂无文字反馈摘要。"}
                  </p>
                </BentoCard>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="min-w-0 space-y-2.5" aria-label="课检场次列表">
          {visibleSessions.length === 0 ? (
            <BentoCard as="section" ariaLabel="暂无课检场次">
              <EmptyState
                illustration="garden"
                title="暂无场次"
              />
            </BentoCard>
          ) : (
            <ul className="grid min-w-0 gap-2.5 lg:grid-cols-2">
              {visibleSessions.map((session) => {
                const records = session.records ?? [];
                const teacherCount =
                  session.teacherFeedback?.length ?? new Set(records.map((record) => record.teacherId)).size;
                const pushedCount = records.filter((record) => record.feedbackPushedAt).length;
                const selected = session.id === selectedSessionId && drawerOpen;
                return (
                  <li key={session.id} className="min-w-0">
                    <BentoCard
                      interactive
                      tone={selected ? "brand" : "default"}
                      padding="sm"
                      className="min-w-0"
                    >
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setSelectedSessionId(session.id);
                          setDrawerOpen(true);
                        }}
                        className="block w-full min-w-0 space-y-2 text-left"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="break-words text-sm font-bold text-(--page-text)">
                              {session.title}
                            </h3>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary">
                              <span className="inline-flex items-center gap-1">
                                <CalendarDays className="size-3.5" aria-hidden="true" />
                                {session.inspectionDate}
                              </span>
                              <span>{displayRubricSceneLabel(session.scene || "inspection")}</span>
                              {(session.campus || session.venue) && (
                                <span>{[session.campus, session.venue].filter(Boolean).join(" ")}</span>
                              )}
                            </p>
                          </div>
                          <StatusBadge
                            tone={
                              session.status === "已汇总推送"
                                ? "success"
                                : session.status === "草稿"
                                  ? "warm"
                                  : "brand"
                            }
                            label={session.status || "已导入"}
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <StatusBadge tone="neutral" label={`${records.length} 条评委记录`} />
                          <StatusBadge tone="neutral" label={`${teacherCount} 位新师`} />
                          {session.templateVersion?.family?.name && (
                            <StatusBadge
                              tone="brand"
                              label={`${session.templateVersion.family.name}${
                                session.templateVersion.version
                                  ? ` · 第 ${session.templateVersion.version} 版`
                                  : ""
                              }`}
                            />
                          )}
                          {pushedCount > 0 && (
                            <StatusBadge tone="success" label={`已推送 ${pushedCount} 条`} />
                          )}
                        </div>

                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
                          查看详情 →
                        </span>
                      </button>
                    </BentoCard>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <InspectionSessionDrawer
        open={drawerOpen}
        session={selectedSession}
        canEdit={canEditRecord}
        refreshKey={drawerRefreshKey}
        onClose={() => setDrawerOpen(false)}
        onChanged={() => {
          load();
        }}
        onAddScore={(session) => {
          setScoreSession(session);
          setScoreOpen(true);
        }}
      />

      {scoreSession && (
        <InspectionScoreModal
          open={scoreOpen}
          sessionId={scoreSession.id}
          sessionTitle={scoreSession.title}
          sessionTemplateVersionId={scoreSession.templateVersionId}
          teachers={teachers}
          templates={templates}
          onClose={() => {
            setScoreOpen(false);
            setScoreSession(null);
          }}
          onSaved={() => {
            setToast("已保存一条评委评分，场次统计正在刷新。");
            setDrawerRefreshKey((key) => key + 1);
            load();
          }}
        />
      )}

      <ModalPortal
        open={newOpen}
        onClose={() => {
          if (!newSaving) setNewOpen(false);
        }}
        maxWidth="max-w-lg"
      >
        {newOpen && (
          <form onSubmit={handleCreateSession} className="space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-(--page-text)">新建课检场次</h2>
            </div>
            {newError && (
              <p
                role="alert"
                className="surface-danger-soft flex items-start gap-1.5 rounded-xl border p-3 text-xs font-semibold"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {newError}
              </p>
            )}
            <fieldset disabled={newSaving} className="space-y-3">
              <div>
                <label htmlFor="new-inspection-title" className="mb-1.5 block text-sm font-medium text-secondary">
                  场次名称
                </label>
                <input
                  id="new-inspection-title"
                  type="text"
                  required
                  maxLength={120}
                  value={newForm.title}
                  onChange={(event) => setNewForm({ ...newForm, title: event.target.value })}
                  placeholder="例如：12 月新教师综合课检"
                  className="input-refined block w-full px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-inspection-date" className="mb-1.5 block text-sm font-medium text-secondary">
                    课检日期
                  </label>
                  <input
                    id="new-inspection-date"
                    type="date"
                    required
                    value={newForm.inspectionDate}
                    onChange={(event) => setNewForm({ ...newForm, inspectionDate: event.target.value })}
                    className="input-refined h-11 w-full px-3 text-sm"
                  />
                </div>
                <SelectField
                  label="课检场景"
                  value={newForm.scene}
                  onChange={(event) => {
                    const nextScene = event.target.value;
                    const nextTemplate =
                      templates.find((template) => template.scene === nextScene) || null;
                    setNewForm({
                      ...newForm,
                      scene: nextScene,
                      templateVersionId: nextTemplate?.id || "",
                    });
                  }}
                  className="text-sm font-semibold"
                >
                  <option value="inspection">综合课检</option>
                  <option value="parent_meeting">家长会课检</option>
                </SelectField>
              </div>
              <SelectField
                label="本场评分模板"
                value={newForm.templateVersionId}
                onChange={(event) => setNewForm({ ...newForm, templateVersionId: event.target.value })}
                className="text-sm font-semibold"
              >
                <option value="">请选择评分模板</option>
                {sceneTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {templateOptionLabel(template)}
                  </option>
                ))}
              </SelectField>
              {!templatesError && sceneTemplates.length === 0 && (
                <p className="surface-warm-soft rounded-xl border p-2.5 text-xs leading-5">
                  当前场景暂未读取到可用评分模板，请先到评分模板设置发布或检查权限。
                </p>
              )}
              {templatesError && (
                <p role="alert" className="surface-danger-soft rounded-xl border p-2.5 text-xs font-semibold">
                  {templatesError}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-inspection-campus" className="mb-1.5 block text-sm font-medium text-secondary">
                    校区（选填）
                  </label>
                  <input
                    id="new-inspection-campus"
                    type="text"
                    maxLength={80}
                    value={newForm.campus}
                    onChange={(event) => setNewForm({ ...newForm, campus: event.target.value })}
                    className="input-refined block w-full px-3 py-2 text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="new-inspection-venue" className="mb-1.5 block text-sm font-medium text-secondary">
                    场地（选填）
                  </label>
                  <input
                    id="new-inspection-venue"
                    type="text"
                    maxLength={80}
                    value={newForm.venue}
                    onChange={(event) => setNewForm({ ...newForm, venue: event.target.value })}
                    className="input-refined block w-full px-3 py-2 text-base sm:text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="new-inspection-organizer" className="mb-1.5 block text-sm font-medium text-secondary">
                  组织人（选填）
                </label>
                <input
                  id="new-inspection-organizer"
                  type="text"
                  maxLength={60}
                  value={newForm.organizerName}
                  onChange={(event) => setNewForm({ ...newForm, organizerName: event.target.value })}
                  className="input-refined block w-full px-3 py-2 text-base sm:text-sm"
                />
              </div>
            </fieldset>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={newSaving}
                onClick={() => setNewOpen(false)}
                className="btn-secondary rounded-xl px-4 py-2 text-sm disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={newSaving || !newForm.templateVersionId}
                className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                <Send className="size-4" aria-hidden="true" />
                {newSaving ? "正在创建…" : "创建课检场次"}
              </button>
            </div>
          </form>
        )}
      </ModalPortal>
    </StandardListPage>
  );
}
