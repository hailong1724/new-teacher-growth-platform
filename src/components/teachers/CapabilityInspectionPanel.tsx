"use client";

import React, { useMemo } from "react";
import {
  CapabilityProfileChart,
  RehearsalTrendChart,
  formatChartPct,
  type CapabilityProfileItem,
  type RehearsalTrendPoint,
} from "@/components/charts";
import { EmptyState, StatusBadge } from "@/components/ui/Primitives";
import {
  buildPureRehearsalSeries,
  type RehearsalLogCandidate,
} from "@/lib/rehearsal-series";
import {
  displayInspectionConclusionLabel,
  displayInspectionRowStatusLabel,
  displayRubricSceneLabel,
} from "@/lib/ui-copy";

export type QualityInspectionRecordView = {
  id?: string;
  teacherId?: string;
  sessionId?: string;
  inspectionDate?: string;
  scorePct?: number | null;
  totalScore?: number | null;
  effectiveMaxScore?: number | null;
  classroomScore?: number | null;
  classroomMax?: number | null;
  serviceScore?: number | null;
  serviceMax?: number | null;
  conclusion?: string;
  rowStatus?: string;
  classroomStrengths?: string;
  classroomImprovements?: string;
  serviceStrengths?: string;
  serviceImprovements?: string;
  itemScoresJson?: string;
  mentorSummaryFeedback?: string;
  feedbackPushedAt?: string | null;
  judgeName?: string;
  sessionTitle?: string;
  scene?: string;
  createdAt?: string | Date | null;
  detailLevel?: "full" | "pushed_summary" | string;
};

export type CapabilityInspectionPanelProps = {
  capabilityProfile?: readonly CapabilityProfileItem[] | null;
  qualityInspectionRecords?: readonly QualityInspectionRecordView[] | null;
  mentorshipLogs?: readonly RehearsalLogCandidate[] | null;
  className?: string;
};

function toDateOnly(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  if (!raw) return "";
  const matched = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return matched ? matched[1] : "";
}

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isFullDetailRecord(record: QualityInspectionRecordView): boolean {
  if (record.detailLevel === "full") return true;
  if (record.detailLevel === "pushed_summary") return false;
  return (
    finiteNumber(record.scorePct) !== null ||
    finiteNumber(record.totalScore) !== null ||
    finiteNumber(record.classroomScore) !== null ||
    finiteNumber(record.serviceScore) !== null ||
    Boolean(
      record.classroomStrengths ||
        record.classroomImprovements ||
        record.serviceStrengths ||
        record.serviceImprovements ||
        record.judgeName ||
        record.scene ||
        record.sessionTitle
    )
  );
}

function conclusionTone(
  label: string
): "success" | "warm" | "danger" | "neutral" {
  if (label === "通过") return "success";
  if (label === "待复检") return "warm";
  if (label === "暂未通过") return "danger";
  return "neutral";
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function FeedbackBlock({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value?: string | null;
  tone?: "default" | "warm" | "growth";
}) {
  if (!hasText(value)) return null;
  const toneClass =
    tone === "warm"
      ? "surface-warm-soft"
      : tone === "growth"
        ? "surface-growth-soft"
        : "surface-subtle";
  return (
    <div className={`min-w-0 rounded-lg border p-2.5 ${toneClass}`}>
      <p className="text-[11px] font-semibold text-secondary">{label}</p>
      <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-(--page-text)">
        {value}
      </p>
    </div>
  );
}

function ScoreLine({
  label,
  score,
  max,
}: {
  label: string;
  score?: number | null;
  max?: number | null;
}) {
  const scoreValue = finiteNumber(score);
  const maxValue = finiteNumber(max);
  if (scoreValue === null && maxValue === null) return null;
  return (
    <span className="surface-subtle inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums text-secondary">
      <span>{label}</span>
      <span className="text-(--page-text)">
        {scoreValue === null ? "—" : Math.round(scoreValue * 10) / 10}
        {maxValue !== null ? ` / ${Math.round(maxValue * 10) / 10}` : ""}
      </span>
    </span>
  );
}

export function CapabilityInspectionPanel({
  capabilityProfile,
  qualityInspectionRecords,
  mentorshipLogs,
  className = "",
}: CapabilityInspectionPanelProps) {
  const rehearsalSeries = useMemo(
    () => buildPureRehearsalSeries(mentorshipLogs ?? []),
    [mentorshipLogs]
  );

  const trendPoints = useMemo<RehearsalTrendPoint[]>(
    () =>
      rehearsalSeries.map((point) => ({
        id: point.id,
        date: point.date,
        label: point.label,
        scorePct: point.scorePct,
        courseLevel: point.courseLevel,
        unitTopic: point.unitTopic,
      })),
    [rehearsalSeries]
  );

  const records = useMemo(() => {
    if (!Array.isArray(qualityInspectionRecords)) return [];
    return qualityInspectionRecords
      .filter((record): record is QualityInspectionRecordView => Boolean(record))
      .map((record, index) => ({
        record,
        index,
        date: toDateOnly(record.inspectionDate) || toDateOnly(record.createdAt),
      }))
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return a.index - b.index;
      })
      .map((item) => item.record);
  }, [qualityInspectionRecords]);

  const capabilityItems = Array.isArray(capabilityProfile)
    ? capabilityProfile
    : [];

  return (
    <section
      className={`min-w-0 space-y-4 ${className}`}
      aria-label="能力画像与课检反馈"
    >
      <div className="card-surface min-w-0 space-y-2 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-(--page-text)">
              能力画像与课检反馈
            </h2>
            <p className="mt-1 text-xs leading-5 text-secondary">
              内部团队用来了解新师 10 项核心能力表现、纯磨课走势与课检反馈；新师端不展示这里的裸分和课检明细。
            </p>
          </div>
          <StatusBadge tone="warm" label="仅内部可见，新师不可见" />
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
        <CapabilityProfileChart
          items={capabilityItems}
          initialView="bar"
          title="10 维核心能力达标画像"
          description="优质课堂 7 项与家校沟通 3 项分开配色；尚未评估的维度标记为待评，不按 0 分处理。"
        />
        <RehearsalTrendChart
          points={trendPoints}
          title="纯磨课得分率走势"
          description="仅统计磨课记录，已排除督课与打卡，按日期先后查看每次磨课的得分率变化。"
        />
      </div>

      <section
        className="card-surface min-w-0 space-y-3 p-4 sm:p-5"
        aria-label="课检与反馈记录"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-(--page-text)">
              课检与反馈记录
            </h3>
            <p className="mt-0.5 text-xs leading-5 text-secondary">
              按课检日期倒序展示。完整明细包含评分与分项反馈；若当前账号仅可查看导师已推送摘要，则只展示结论与摘要文字，不显示裸分。
            </p>
          </div>
          <StatusBadge tone="warm" label="仅内部可见，新师不可见" />
        </div>

        {records.length === 0 ? (
          <EmptyState
            compact
            illustration="caught-up"
            title="暂无课检与反馈记录"
            description="完成课检并导入或登记反馈后，这里会按日期展示每次课检的结论、得分与改进建议。"
          />
        ) : (
          <ol className="min-w-0 space-y-3">
            {records.map((record, index) => {
              const dateLabel =
                toDateOnly(record.inspectionDate) ||
                toDateOnly(record.createdAt) ||
                "待补充";
              const conclusionLabel = displayInspectionConclusionLabel(
                record.conclusion
              );
              const rowStatusLabel = displayInspectionRowStatusLabel(
                record.rowStatus
              );
              const fullDetail = isFullDetailRecord(record);
              const scorePct = finiteNumber(record.scorePct);
              const totalScore = finiteNumber(record.totalScore);
              const effectiveMax = finiteNumber(record.effectiveMaxScore);
              const pushedAt = toDateOnly(record.feedbackPushedAt);
              const sceneLabel = hasText(record.scene)
                ? displayRubricSceneLabel(record.scene)
                : "";
              const key = record.id || `${dateLabel}-${index}`;

              return (
                <li
                  key={key}
                  className="surface-subtle min-w-0 space-y-2.5 rounded-xl border p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <time className="text-sm font-bold tabular-nums text-(--page-text)">
                          {dateLabel}
                        </time>
                        <StatusBadge
                          tone={conclusionTone(conclusionLabel)}
                          label={conclusionLabel}
                        />
                        <span className="surface-subtle inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold text-secondary">
                          {rowStatusLabel}
                        </span>
                        {!fullDetail && (
                          <StatusBadge
                            tone="brand"
                            label="导师已推送摘要（不含裸分）"
                          />
                        )}
                      </div>
                      {(sceneLabel || hasText(record.sessionTitle)) && (
                        <p className="break-words text-xs text-secondary">
                          {[sceneLabel, record.sessionTitle]
                            .filter((item) => hasText(item))
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {fullDetail && scorePct !== null && (
                        <span className="surface-brand-soft inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold tabular-nums">
                          综合得分率 {formatChartPct(scorePct)}
                        </span>
                      )}
                      {fullDetail &&
                        totalScore !== null &&
                        effectiveMax !== null && (
                          <span className="surface-subtle inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums text-secondary">
                            总分 {Math.round(totalScore * 10) / 10} /{" "}
                            {Math.round(effectiveMax * 10) / 10}
                          </span>
                        )}
                    </div>
                  </div>

                  {fullDetail && (
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <ScoreLine
                        label="优质课堂"
                        score={record.classroomScore}
                        max={record.classroomMax}
                      />
                      <ScoreLine
                        label="家校沟通"
                        score={record.serviceScore}
                        max={record.serviceMax}
                      />
                      {hasText(record.judgeName) && (
                        <span className="text-[11px] text-muted">
                          课检评委：{record.judgeName}
                        </span>
                      )}
                    </div>
                  )}

                  {fullDetail ? (
                    <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                      <FeedbackBlock
                        label="优质课堂亮点"
                        value={record.classroomStrengths}
                        tone="growth"
                      />
                      <FeedbackBlock
                        label="优质课堂待改进"
                        value={record.classroomImprovements}
                        tone="warm"
                      />
                      <FeedbackBlock
                        label="家校沟通亮点"
                        value={record.serviceStrengths}
                        tone="growth"
                      />
                      <FeedbackBlock
                        label="家校沟通待改进"
                        value={record.serviceImprovements}
                        tone="warm"
                      />
                    </div>
                  ) : null}

                  <FeedbackBlock
                    label={
                      fullDetail
                        ? "导师总结反馈"
                        : "导师已推送摘要（不含裸分）"
                    }
                    value={record.mentorSummaryFeedback}
                  />

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                    {pushedAt ? (
                      <span>摘要推送时间：{pushedAt}</span>
                    ) : (
                      <span>尚未推送摘要</span>
                    )}
                    {!fullDetail && (
                      <span>当前仅展示已推送的结论与摘要文字</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </section>
  );
}

export default CapabilityInspectionPanel;
