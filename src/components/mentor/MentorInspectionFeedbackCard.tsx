"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, ClipboardCheck, Lock, RefreshCw } from "lucide-react";
import { BentoCard, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import {
  displayInspectionConclusionLabel,
  displayRubricSceneLabel,
} from "@/lib/ui-copy";

export interface MentorInspectionSummaryItem {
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

interface MentorInspectionFeedbackCardProps {
  teacherId?: string;
  teacherName?: string;
  refreshKey?: string | number;
  className?: string;
}

interface RawSessionRecord {
  teacherId?: string;
  project?: string;
  conclusion?: string;
  mentorSummaryFeedback?: string;
  feedbackPushedAt?: string | null;
  teacher?: { id?: string; name?: string; project?: string } | null;
}

interface RawInspectionSession {
  id?: string;
  title?: string;
  inspectionDate?: string;
  scene?: string;
  campus?: string;
  venue?: string;
  status?: string;
  records?: RawSessionRecord[];
}

interface RawInspectionResponse {
  mode?: string;
  summaries?: MentorInspectionSummaryItem[];
  sessions?: RawInspectionSession[];
  error?: string;
}

function summariesFromSessions(sessions: RawInspectionSession[]): MentorInspectionSummaryItem[] {
  const seen = new Set<string>();
  const out: MentorInspectionSummaryItem[] = [];
  for (const session of sessions) {
    if (!session || !session.id) continue;
    for (const record of session.records ?? []) {
      if (!record || !record.teacherId) continue;
      if (!record.feedbackPushedAt || !record.mentorSummaryFeedback) continue;
      const key = `${session.id}:${record.teacherId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        sessionId: session.id,
        sessionTitle: session.title || "课检场次",
        inspectionDate: session.inspectionDate || "",
        scene: session.scene,
        campus: session.campus,
        venue: session.venue,
        sessionStatus: session.status,
        teacherId: record.teacherId,
        teacherName: record.teacher?.name || "",
        project: record.project || record.teacher?.project || "",
        conclusion: record.conclusion,
        mentorSummaryFeedback: record.mentorSummaryFeedback,
        feedbackPushedAt: record.feedbackPushedAt,
      });
    }
  }
  return out;
}

export function MentorInspectionFeedbackCard({
  teacherId,
  teacherName,
  refreshKey,
  className = "",
}: MentorInspectionFeedbackCardProps) {
  const [items, setItems] = useState<MentorInspectionSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetch("/api/quality-inspections", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as RawInspectionResponse | null;
        if (!response.ok || !data) {
          throw new Error(data?.error || "暂时无法读取课检反馈摘要，请稍后重试。");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data.summaries) && data.summaries.length > 0
          ? data.summaries
          : summariesFromSessions(Array.isArray(data.sessions) ? data.sessions : []);
        const visible = teacherId
          ? list.filter((item) => item.teacherId === teacherId)
          : list;
        setItems(visible);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setItems([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : "暂时无法读取课检反馈摘要，请稍后重试。"
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [teacherId, refreshKey, reloadKey]);

  return (
    <BentoCard
      as="section"
      ariaLabel="课检导师反馈摘要"
      padding="sm"
      className={`min-w-0 space-y-3 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-sm font-bold">
            <ClipboardCheck className="size-4 shrink-0 text-brand" aria-hidden="true" />
            课检导师反馈摘要
            {teacherName ? (
              <span className="text-xs font-medium text-secondary">· {teacherName}</span>
            ) : null}
          </h2>
          <p className="mt-0.5 text-[11px] leading-5 text-secondary">
            已推送到本人带教工作台的课检结论与带教建议，未推送或原始逐条评分不会显示。
          </p>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-secondary">
          <Lock className="size-3.5" aria-hidden="true" />
          仅内部可见，新师不可见
        </span>
      </div>

      {loading ? (
        <p role="status" className="surface-subtle rounded-xl border p-3 text-xs text-secondary">
          正在读取已推送的课检反馈摘要…
        </p>
      ) : error ? (
        <div
          role="alert"
          className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs"
        >
          <span className="flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="btn-secondary inline-flex items-center gap-1 text-xs font-semibold"
          >
            <RefreshCw className="size-3" aria-hidden="true" />重试
          </button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          compact
          illustration="caught-up"
          title="暂时没有已推送的课检反馈摘要"
          description="课检反馈推送到本工作台后会显示在这里；新师无法看到原始评分与内部反馈。"
        />
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={`${item.sessionId}:${item.teacherId}`}
              className="surface-subtle min-w-0 space-y-2 rounded-xl border border-(--border-subtle) p-3 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <strong className="break-words text-sm">
                    {item.teacherName || "带教新师"}
                  </strong>
                  <StatusBadge
                    tone="neutral"
                    label={displayRubricSceneLabel(item.scene || "inspection")}
                  />
                  <StatusBadge
                    tone={
                      displayInspectionConclusionLabel(item.conclusion) === "通过"
                        ? "success"
                        : displayInspectionConclusionLabel(item.conclusion) === "待复检"
                          ? "warm"
                          : "neutral"
                    }
                    label={displayInspectionConclusionLabel(item.conclusion)}
                  />
                </div>
                <span className="text-[11px] text-muted">
                  {item.inspectionDate}
                  {item.feedbackPushedAt ? ` · 推送于 ${item.feedbackPushedAt}` : ""}
                </span>
              </div>
              <div className="min-w-0 space-y-1">
                <p className="break-words text-xs font-semibold text-secondary">
                  {item.sessionTitle}
                  {item.campus || item.venue
                    ? ` · ${[item.campus, item.venue].filter(Boolean).join(" ")}`
                    : ""}
                </p>
                <p className="whitespace-pre-wrap break-words rounded-lg border border-(--border-subtle) bg-(--surface-card) p-2.5 text-xs leading-relaxed">
                  {item.mentorSummaryFeedback || "本次暂无文字反馈摘要。"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}

export default MentorInspectionFeedbackCard;
