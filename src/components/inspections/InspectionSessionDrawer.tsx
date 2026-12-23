"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  PlusCircle,
  RefreshCw,
  Send,
  Star,
} from "lucide-react";
import {
  BentoCard,
  EmptyState,
  SelectField,
  SlideDrawer,
  StatusBadge,
  TactileCheckbox,
} from "@/components/ui/Primitives";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { InspectionSummaryChart, type InspectionSummaryRecord } from "@/components/charts";
import {
  aggregateInspectionTeacherFeedback,
  type InspectionFeedbackRecord,
  type TeacherInspectionFeedbackAggregate,
} from "@/lib/inspection-feedback";
import {
  displayInspectionConclusionLabel,
  displayInspectionRowStatusLabel,
  displayRubricSceneLabel,
} from "@/lib/ui-copy";

export interface InspectionRecord {
  id: string;
  sessionId?: string;
  teacherId: string;
  judgeName?: string;
  project?: string;
  stageLabel?: string;
  rowStatus: string;
  hasServiceSection?: boolean;
  classroomScore?: number | null;
  classroomMax?: number | null;
  serviceScore?: number | null;
  serviceMax?: number | null;
  totalScore?: number | null;
  effectiveMaxScore?: number | null;
  scorePct?: number | null;
  itemScoresJson?: string;
  classroomStrengths?: string;
  classroomImprovements?: string;
  serviceStrengths?: string;
  serviceImprovements?: string;
  conclusion?: string;
  isPotentialModel?: boolean;
  mentorSummaryFeedback?: string;
  feedbackPushedAt?: string | null;
  createdAt?: string;
  teacher?: {
    id?: string;
    name?: string;
    project?: string;
    mentorId?: string | null;
  } | null;
}

export interface InspectionSession {
  id: string;
  title: string;
  inspectionDate: string;
  campus?: string;
  venue?: string;
  scene?: string;
  status?: string;
  organizerName?: string;
  importedBy?: string;
  templateVersionId?: string | null;
  templateVersion?: {
    id?: string;
    version?: number;
    itemsJson?: string | null;
    sectionsJson?: string | null;
    alertThresholdPct?: number | null;
    family?: { id?: string; name?: string; scene?: string; project?: string } | null;
  } | null;
  records?: InspectionRecord[];
  teacherFeedback?: TeacherInspectionFeedbackAggregate[];
}

export interface InspectionSessionDrawerProps {
  open: boolean;
  session: InspectionSession | null;
  canEdit: boolean;
  refreshKey?: number;
  onClose: () => void;
  onChanged?: () => void;
  onAddScore: (session: InspectionSession) => void;
}

const CONCLUSION_OPTIONS = ["通过", "待复检", "暂未通过", "请假"] as const;

const STATUS_LEGEND = ["scored", "partial_scored", "comment_only", "absent"] as const;

function rowStatusTone(status: string): "success" | "warm" | "brand" | "neutral" {
  if (status === "scored") return "success";
  if (status === "partial_scored") return "warm";
  if (status === "comment_only") return "brand";
  return "neutral";
}

function conclusionTone(conclusion: string | null | undefined): "success" | "warm" | "danger" | "neutral" {
  const label = displayInspectionConclusionLabel(conclusion);
  if (label === "通过") return "success";
  if (label === "待复检") return "warm";
  if (label === "暂未通过") return "danger";
  return "neutral";
}

interface InspectionRecordRowProps {
  sessionId: string;
  record: InspectionRecord;
  canEdit: boolean;
  onSaved: () => void;
}

function InspectionRecordRow({
  sessionId,
  record,
  canEdit,
  onSaved,
}: InspectionRecordRowProps) {
  const [conclusion, setConclusion] = useState(record.conclusion || "");
  const [isPotentialModel, setIsPotentialModel] = useState(Boolean(record.isPotentialModel));
  const [feedback, setFeedback] = useState(record.mentorSummaryFeedback || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const save = async () => {
    if (!canEdit || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch(
        `/api/quality-inspections/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recordId: record.id,
            conclusion,
            isPotentialModel,
            mentorSummaryFeedback: feedback,
          }),
        }
      );
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error || "保存这条评委记录失败，请稍后重试。");
        return;
      }
      setSuccess("已保存补充结论、潜力标杆标记与导师反馈摘要。");
      onSaved();
    } catch {
      setError("网络异常，暂时无法确认是否保存成功，请核对后再试。");
    } finally {
      setSaving(false);
    }
  };

  const scoreText =
    record.totalScore != null && record.effectiveMaxScore != null
      ? `${record.totalScore} / ${record.effectiveMaxScore} 分${
          record.scorePct != null ? ` · 得分率 ${record.scorePct}%` : ""
        }`
      : record.scorePct != null
        ? `得分率 ${record.scorePct}%`
        : "";

  const comments = [
    record.classroomStrengths ? `课堂亮点：${record.classroomStrengths}` : "",
    record.classroomImprovements ? `课堂建议：${record.classroomImprovements}` : "",
    record.serviceStrengths ? `磨服亮点：${record.serviceStrengths}` : "",
    record.serviceImprovements ? `磨服建议：${record.serviceImprovements}` : "",
  ].filter(Boolean);

  return (
    <div className="min-w-0 space-y-2.5 rounded-xl border border-(--border-subtle) bg-(--surface-card) p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <strong className="break-words text-xs text-(--page-text)">
            {record.judgeName || "未填写评委姓名"}
          </strong>
          <StatusBadge
            tone={rowStatusTone(record.rowStatus)}
            label={displayInspectionRowStatusLabel(record.rowStatus)}
          />
          {record.isPotentialModel && (
            <StatusBadge tone="success" label="潜力标杆" icon={<Star className="size-3" aria-hidden="true" />} />
          )}
        </div>
        <span className="text-[11px] text-muted">
          {record.feedbackPushedAt ? `已推送 ${record.feedbackPushedAt}` : "待推送"}
        </span>
      </div>

      <div className="surface-subtle space-y-1 rounded-lg border border-(--border-subtle) p-2.5">
        <p className="flex items-center gap-1 text-[11px] font-semibold text-secondary">
          <Lock className="size-3" aria-hidden="true" />仅内部可见，新师不可见
        </p>
        {scoreText && (
          <p className="font-semibold tabular-nums text-(--page-text)">
            评分：{scoreText}
            {record.hasServiceSection ? " · 含磨服" : ""}
          </p>
        )}
        {comments.length > 0 ? (
          <ul className="list-disc space-y-0.5 pl-4 text-secondary">
            {comments.map((item) => (
              <li key={item} className="break-words leading-5">
                {item}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">这条记录没有填写文字评语。</p>
        )}
      </div>

      {canEdit ? (
        <div className="space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <SelectField
              label={<span className="text-[11px]">课检结论（通过 / 待复检 / 暂未通过 / 请假）</span>}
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
          <div className="space-y-1">
            <label
              htmlFor={`mentor-feedback-${record.id}`}
              className="block text-[11px] font-semibold text-secondary"
            >
              导师反馈摘要（仅内部可见，新师不可见）
            </label>
            <textarea
              id={`mentor-feedback-${record.id}`}
              rows={3}
              maxLength={2000}
              disabled={saving}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              placeholder="写给带教导师看的课检摘要与后续带教建议，推送后带教导师可在导师工作台查看。"
              className="input-refined w-full px-2.5 py-2 text-xs"
            />
            <p className="text-[11px] leading-5 text-muted">
              留空时，推送会用本场聚合表现自动整理一份摘要给带教导师；新师始终看不到原始逐条打分。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              {error && (
                <p
                  role="alert"
                  className="surface-danger-soft flex items-start gap-1.5 rounded-lg border p-2 text-[11px] font-semibold"
                >
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              )}
              {success && (
                <p
                  role="status"
                  className="surface-growth-soft flex items-start gap-1.5 rounded-lg border p-2 text-[11px] font-semibold"
                >
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {success}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="btn-secondary ml-auto shrink-0 text-xs font-semibold disabled:opacity-50"
            >
              {saving ? "保存中…" : "保存这条记录"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <p className="text-[11px] text-secondary">
            课检结论：{displayInspectionConclusionLabel(record.conclusion)}
          </p>
          {record.mentorSummaryFeedback ? (
            <p className="whitespace-pre-wrap break-words rounded-lg border border-(--border-subtle) bg-(--surface-subtle) p-2.5 text-xs leading-relaxed">
              {record.mentorSummaryFeedback}
            </p>
          ) : (
            <p className="text-[11px] text-muted">尚未填写导师反馈摘要。</p>
          )}
        </div>
      )}
    </div>
  );
}

interface PushResultItem {
  teacherId?: string;
  teacherName?: string;
  notified?: boolean;
  reason?: string;
}

export function InspectionSessionDrawer({
  open,
  session,
  canEdit,
  refreshKey = 0,
  onClose,
  onChanged,
  onAddScore,
}: InspectionSessionDrawerProps) {
  const [detail, setDetail] = useState<InspectionSession | null>(session);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [pushTarget, setPushTarget] = useState<{ teacherId?: string; teacherName?: string } | null>(null);
  const [pushing, setPushing] = useState(false);
  const [pushError, setPushError] = useState("");
  const [pushResult, setPushResult] = useState<{
    pushedCount: number;
    skippedCount: number;
    results: PushResultItem[];
  } | null>(null);

  const sessionId = session?.id || "";

  const fetchDetail = async (quiet = false) => {
    if (!sessionId) return;
    if (!quiet) {
      setLoading(true);
      setLoadError("");
    }
    try {
      const response = await fetch(
        `/api/quality-inspections/${encodeURIComponent(sessionId)}`,
        { cache: "no-store" }
      );
      const data = (await response.json().catch(() => null)) as
        | { session?: InspectionSession; error?: string }
        | null;
      if (!response.ok || !data?.session) {
        if (!quiet) setLoadError(data?.error || "暂时无法读取本场课检明细。");
        return;
      }
      setDetail(data.session);
    } catch {
      if (!quiet) setLoadError("暂时无法刷新本场明细，先展示已加载的内容。");
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !sessionId) return;
    setDetail(session);
    setPushTarget(null);
    setPushResult(null);
    setPushError("");
    void fetchDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionId, refreshKey]);

  useEffect(() => {
    if (!open) {
      setPushTarget(null);
      setPushResult(null);
      setPushError("");
    }
  }, [open]);

  const current = detail ?? session;
  const records = useMemo(() => current?.records ?? [], [current]);
  const aggregates = useMemo(() => {
    const enriched = records.map((record) => ({
      ...record,
      teacherName: record.teacher?.name ?? "",
      project: record.project || record.teacher?.project || "",
    }));
    return aggregateInspectionTeacherFeedback(enriched as unknown as InspectionFeedbackRecord[]);
  }, [records]);

  const recordsByTeacher = useMemo(() => {
    const map = new Map<string, InspectionRecord[]>();
    for (const record of records) {
      const list = map.get(record.teacherId);
      if (list) list.push(record);
      else map.set(record.teacherId, [record]);
    }
    return map;
  }, [records]);

  const chartRecords = useMemo<InspectionSummaryRecord[]>(
    () =>
      records.map((record) => ({
        ...record,
        templateVersion: current?.templateVersion
          ? { itemsJson: current.templateVersion.itemsJson ?? null }
          : null,
      })),
    [records, current?.templateVersion]
  );

  const reload = () => {
    void fetchDetail(true).then(() => {
      onChanged?.();
    });
  };

  const openPush = (teacherId?: string, teacherName?: string) => {
    setPushError("");
    setPushResult(null);
    setPushTarget({ teacherId, teacherName });
  };

  const handlePush = async () => {
    if (!current || !pushTarget || pushing) return;
    setPushing(true);
    setPushError("");
    try {
      const response = await fetch(
        `/api/quality-inspections/${encodeURIComponent(current.id)}/push-feedback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            pushTarget.teacherId ? { teacherId: pushTarget.teacherId } : {}
          ),
        }
      );
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        pushedCount?: number;
        skippedCount?: number;
        results?: PushResultItem[];
      };
      if (!response.ok) {
        setPushError(data.error || "推送课检反馈失败，请稍后重试。");
        return;
      }
      setPushResult({
        pushedCount: typeof data.pushedCount === "number" ? data.pushedCount : 0,
        skippedCount: typeof data.skippedCount === "number" ? data.skippedCount : 0,
        results: Array.isArray(data.results) ? data.results : [],
      });
      await fetchDetail(true);
      onChanged?.();
    } catch {
      setPushError("网络异常，暂时无法确认推送结果，请稍后核对。");
    } finally {
      setPushing(false);
    }
  };

  const pushScopeText = pushTarget?.teacherName
    ? `将把「${pushTarget.teacherName}」的课检导师反馈摘要推送给其当前在带教导师。`
    : `将把本场 ${aggregates.length} 位参与课检新师的导师反馈摘要，分别推送给各自的当前在带教导师。`;

  return (
    <>
      <SlideDrawer
        open={open}
        onClose={onClose}
        maxWidth="max-w-3xl"
        title={current?.title || "课检场次详情"}
        subtitle={
          current
            ? [
                current.inspectionDate,
                displayRubricSceneLabel(current.scene || "inspection"),
                current.campus,
                current.venue,
              ]
                .filter(Boolean)
                .join(" · ")
            : ""
        }
        headerExtra={
          current ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge tone="neutral" label={current.status || "已导入"} />
              {current.templateVersion?.family?.name && (
                <StatusBadge
                  tone="brand"
                  label={`${current.templateVersion.family.name}${
                    current.templateVersion.version ? ` · 第 ${current.templateVersion.version} 版` : ""
                  }`}
                />
              )}
              <StatusBadge tone="warm" label="仅内部可见，新师不可见" />
            </div>
          ) : null
        }
        footer={
          current ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchDetail()}
                  disabled={loading}
                  className="btn-secondary inline-flex items-center gap-1 text-xs font-semibold disabled:opacity-50"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  {loading ? "刷新中…" : "刷新明细"}
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openPush()}
                    disabled={records.length === 0}
                    className="btn-secondary inline-flex items-center gap-1 text-xs font-semibold disabled:opacity-50"
                  >
                    <Send className="size-3.5" aria-hidden="true" />
                    一键推送导师反馈
                  </button>
                )}
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onAddScore(current)}
                  className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <PlusCircle className="size-4" aria-hidden="true" />
                  新增评委评分
                </button>
              )}
            </div>
          ) : null
        }
      >
        {!current ? (
          <EmptyState
            compact
            illustration="compass"
            title="还没有选择课检场次"
            description="请从课检中心列表选择一场课检查看详情。"
          />
        ) : (
          <div className="min-w-0 space-y-4">
            {loadError && (
              <div
                role="alert"
                className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
              >
                <span className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {loadError}
                </span>
                <button
                  type="button"
                  onClick={() => void fetchDetail()}
                  className="btn-secondary text-xs font-semibold"
                >
                  重试
                </button>
              </div>
            )}

            <BentoCard padding="sm" className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-(--page-text)">本场课检概览</h3>
                  <p className="mt-0.5 text-[11px] leading-5 text-secondary">
                    按多评委完整评分记录汇总分项均分与结论分布；仅文字反馈、分项未填齐或请假记录不拉低均分。
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-secondary">
                  <Lock className="size-3.5" aria-hidden="true" />仅内部可见，新师不可见
                </span>
              </div>
              <InspectionSummaryChart
                records={chartRecords}
                title="本场课检分项均分与结论分布"
                description="完整评分进入均分汇总；分项未填齐、仅文字反馈、请假/缺席按各自状态单列。"
              />
            </BentoCard>

            <section className="min-w-0 space-y-2" aria-label="按教师聚合的课检结果">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-(--page-text)">
                  按教师聚合 · {aggregates.length} 人 · {records.length} 条评委记录
                </h3>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {STATUS_LEGEND.map((status) => (
                    <StatusBadge
                      key={status}
                      tone={rowStatusTone(status)}
                      label={displayInspectionRowStatusLabel(status)}
                    />
                  ))}
                </div>
              </div>

              {records.length === 0 ? (
                <BentoCard padding="sm">
                  <EmptyState
                    compact
                    illustration="garden"
                    title="本场还没有评委记录"
                    description="可以点下方「新增评委评分」在线录入，或到导入页上传课检表格。"
                  />
                </BentoCard>
              ) : (
                <div className="space-y-3">
                  {aggregates.map((aggregate) => {
                    const teacherRecords = recordsByTeacher.get(aggregate.teacherId) ?? [];
                    const teacherName =
                      aggregate.teacherName || teacherRecords[0]?.teacher?.name || "未命名新师";
                    const project =
                      aggregate.project ||
                      teacherRecords[0]?.project ||
                      teacherRecords[0]?.teacher?.project ||
                      "";
                    return (
                      <BentoCard
                        key={aggregate.teacherId}
                        padding="sm"
                        as="article"
                        className="min-w-0 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h4 className="break-words text-sm font-bold text-(--page-text)">
                                {teacherName}
                              </h4>
                              {project && <StatusBadge tone="neutral" label={project} />}
                              {aggregate.isPotentialModel && (
                                <StatusBadge
                                  tone="success"
                                  label="潜力标杆"
                                  icon={<Star className="size-3" aria-hidden="true" />}
                                />
                              )}
                              {aggregate.isOnLeave && (
                                <StatusBadge tone="neutral" label={displayInspectionRowStatusLabel("absent")} />
                              )}
                              {aggregate.hasPartialWarning && (
                                <StatusBadge
                                  tone="warm"
                                  label={displayInspectionRowStatusLabel("partial_scored")}
                                />
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              {aggregate.conclusions.length > 0 ? (
                                aggregate.conclusions.map((conclusion) => (
                                  <StatusBadge
                                    key={conclusion}
                                    tone={conclusionTone(conclusion)}
                                    label={displayInspectionConclusionLabel(conclusion)}
                                  />
                                ))
                              ) : (
                                <StatusBadge
                                  tone="neutral"
                                  label={displayInspectionConclusionLabel("")}
                                />
                              )}
                              <span className="text-muted">
                                完整评分 {aggregate.scoredCount} · 分项未填齐 {aggregate.partialScoredCount} ·
                                仅文字反馈 {aggregate.commentOnlyCount} · 请假/缺席 {aggregate.absentCount}
                              </span>
                            </div>
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openPush(aggregate.teacherId, teacherName)}
                              className="btn-secondary inline-flex shrink-0 items-center gap-1 text-xs font-semibold"
                            >
                              <Send className="size-3.5" aria-hidden="true" />
                              推送 {teacherName} 的反馈
                            </button>
                          )}
                        </div>

                        <div className="surface-subtle grid gap-2 rounded-xl border border-(--border-subtle) p-2.5 text-[11px] sm:grid-cols-3">
                          <div>
                            <span className="block text-muted">综合平均得分率</span>
                            <strong className="tabular-nums">
                              {aggregate.overallAvgPct != null ? `${aggregate.overallAvgPct}%` : "—"}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-muted">磨课平均得分率</span>
                            <strong className="tabular-nums">
                              {aggregate.classroomAvgPct != null ? `${aggregate.classroomAvgPct}%` : "—"}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-muted">磨服平均得分率</span>
                            <strong className="tabular-nums">
                              {aggregate.serviceAvgPct != null ? `${aggregate.serviceAvgPct}%` : "—"}
                            </strong>
                          </div>
                        </div>

                        {(aggregate.strengths.length > 0 || aggregate.improvements.length > 0) && (
                          <div className="grid gap-2 text-xs sm:grid-cols-2">
                            <div className="rounded-xl border border-(--border-subtle) p-2.5">
                              <p className="mb-1 text-[11px] font-bold text-(--growth-text)">评委提到的亮点</p>
                              {aggregate.strengths.length > 0 ? (
                                <ul className="list-disc space-y-0.5 pl-4 text-secondary">
                                  {aggregate.strengths.map((item) => (
                                    <li key={item} className="break-words leading-5">{item}</li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="text-muted">暂未填写具体亮点。</p>
                              )}
                            </div>
                            <div className="rounded-xl border border-(--border-subtle) p-2.5">
                              <p className="mb-1 text-[11px] font-bold text-(--warm-text)">评委提到的待提升</p>
                              {aggregate.improvements.length > 0 ? (
                                <ul className="list-disc space-y-0.5 pl-4 text-secondary">
                                  {aggregate.improvements.map((item) => (
                                    <li key={item} className="break-words leading-5">{item}</li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="text-muted">暂未填写待提升项。</p>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-secondary">
                            逐条评委记录（补充结论、潜力标杆与导师反馈摘要）
                          </p>
                          <div className="space-y-2">
                            {teacherRecords.map((record) => (
                              <InspectionRecordRow
                                key={`${record.id}:${record.conclusion || ""}:${record.isPotentialModel ? "1" : "0"}:${record.mentorSummaryFeedback || ""}:${record.feedbackPushedAt || ""}`}
                                sessionId={current.id}
                                record={record}
                                canEdit={canEdit}
                                onSaved={reload}
                              />
                            ))}
                          </div>
                        </div>
                      </BentoCard>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </SlideDrawer>

      {pushTarget && (
      <div className="fixed inset-0 z-[120]">
        <ModalPortal
          open
          onClose={() => {
            if (!pushing) {
              setPushTarget(null);
              setPushResult(null);
              setPushError("");
            }
          }}
          maxWidth="max-w-md"
        >
        {pushTarget && (
          <div className="space-y-4">
            <h2 className="text-base font-extrabold text-(--page-text)">
              确认推送课检导师反馈？
            </h2>
            {/* 弹窗内容通过 ModalPortal 呈现，叠加在抽屉上层。 */}
            <p className="text-sm leading-relaxed text-secondary">{pushScopeText}</p>
            <div className="surface-subtle space-y-1 rounded-xl border p-3 text-xs text-secondary">
              <p>· 只推送给带教导师，新师本人不会收到原始逐条评分与内部反馈摘要。</p>
              <p>· 已有确认摘要时优先推送已填写内容；未填写时按本场完整评分自动整理摘要。</p>
              <p>· 推送后会生成站内提醒，历史评分记录不会被改写。</p>
            </div>

            {pushResult ? (
              <div className="space-y-2">
                <div
                  role="status"
                  className={`rounded-xl border p-3 text-xs font-semibold ${
                    pushResult.pushedCount > 0
                      ? "surface-growth-soft"
                      : "surface-warm-soft"
                  }`}
                >
                  已推送 {pushResult.pushedCount} 位带教导师
                  {pushResult.skippedCount > 0
                    ? `，${pushResult.skippedCount} 位暂未送达。`
                    : "。"}
                </div>
                {pushResult.results.some((item) => !item.notified) && (
                  <ul className="surface-subtle space-y-1 rounded-xl border p-3 text-xs">
                    {pushResult.results
                      .filter((item) => !item.notified)
                      .map((item, index) => (
                        <li key={`${item.teacherId || index}`} className="break-words text-secondary">
                          {item.teacherName || "未命名新师"}：{item.reason || "暂未找到当前在带教导师"}
                        </li>
                      ))}
                  </ul>
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setPushTarget(null);
                      setPushResult(null);
                      setPushError("");
                    }}
                    className="btn-primary-glow rounded-xl px-4 py-2 text-sm font-semibold"
                  >
                    完成
                  </button>
                </div>
              </div>
            ) : (
              <>
                {pushError && (
                  <p
                    role="alert"
                    className="surface-danger-soft flex items-start gap-1.5 rounded-xl border p-3 text-xs font-semibold"
                  >
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    {pushError}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={pushing}
                    onClick={() => {
                      setPushTarget(null);
                      setPushError("");
                    }}
                    className="btn-secondary rounded-xl px-4 py-2 text-sm disabled:opacity-50"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={pushing}
                    onClick={() => void handlePush()}
                    className="btn-primary-glow inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50"
                  >
                    <Send className="size-4" aria-hidden="true" />
                    {pushing ? "正在推送…" : "确认推送"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        </ModalPortal>
      </div>
      )}
    </>
  );
}

export default InspectionSessionDrawer;
