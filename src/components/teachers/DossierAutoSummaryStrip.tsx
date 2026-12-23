import React from "react";
import type { CapabilityProfileItem } from "@/components/charts";
import type { QualityInspectionRecordView } from "@/components/teachers/CapabilityInspectionPanel";
import { InfoTip, StatusBadge } from "@/components/ui/Primitives";
import { displayInspectionConclusionLabel } from "@/lib/ui-copy";

export type DossierAutoSummaryStripProps = {
  preservicePoints?: number | null;
  subjectTestScore?: number | null;
  finalDecision?: string | null;
  first4WeeksFocus?: string | null;
  onboardingSummary?: {
    campName?: string;
    teamName?: string;
    hasPassCard?: boolean;
    totalEarned?: number;
    confirmedObservations?: number;
    contestAvgScore?: number | null;
  } | null;
  mentorshipLogs?: ReadonlyArray<{ logType?: string; logDate?: string }> | null;
  capabilityProfile?: ReadonlyArray<CapabilityProfileItem> | null;
  qualityInspectionRecords?: ReadonlyArray<QualityInspectionRecordView> | null;
  className?: string;
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function inspectionConclusionTone(
  label: string
): "success" | "warm" | "danger" | "neutral" {
  if (label === "通过") return "success";
  if (label === "待复检") return "warm";
  if (label === "暂未通过") return "danger";
  return "neutral";
}

function dateOnly(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  const matched = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return matched ? matched[1] : raw;
}

function CapabilityChip({
  item,
  tone,
}: {
  item: CapabilityProfileItem;
  tone: "strength" | "focus";
}) {
  const name =
    item.shortLabel ||
    item.label ||
    item.code ||
    (tone === "strength" ? "优势维度" : "待提升维度");
  const toneClass =
    tone === "strength" ? "surface-growth-soft" : "surface-warm-soft";
  return (
    <span
      className={`${toneClass} inline-flex max-w-full items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold`}
    >
      <span className="break-words">
        {tone === "strength" ? "优势：" : "待提升："}
        {name}
      </span>
    </span>
  );
}

export function DossierAutoSummaryStrip({
  preservicePoints,
  subjectTestScore,
  finalDecision,
  first4WeeksFocus,
  onboardingSummary,
  mentorshipLogs,
  capabilityProfile,
  qualityInspectionRecords,
  className = "",
}: DossierAutoSummaryStripProps) {
  const hasPreservicePoints = isFiniteNumber(preservicePoints);
  const hasSubjectTestScore = isFiniteNumber(subjectTestScore);
  const decisionLabel =
    typeof finalDecision === "string" && finalDecision.trim()
      ? finalDecision.trim()
      : "待评定";
  const focusText =
    typeof first4WeeksFocus === "string" ? first4WeeksFocus.trim() : "";

  const hasOnboarding = Boolean(onboardingSummary);
  const campLine = onboardingSummary
    ? [onboardingSummary.campName, onboardingSummary.teamName]
        .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
        .join(" · ") || "岗前集中营"
    : "";
  const totalEarnedValue =
    onboardingSummary && isFiniteNumber(onboardingSummary.totalEarned)
      ? onboardingSummary.totalEarned
      : null;
  const confirmedValue =
    onboardingSummary && isFiniteNumber(onboardingSummary.confirmedObservations)
      ? onboardingSummary.confirmedObservations
      : null;
  const contestAvgValue =
    onboardingSummary && isFiniteNumber(onboardingSummary.contestAvgScore)
      ? onboardingSummary.contestAvgScore
      : null;

  const mentorLogs = (Array.isArray(mentorshipLogs) ? mentorshipLogs : []).filter(
    (log) => Boolean(log) && log.logType !== "新师自打卡"
  );
  const mentorLogDates = mentorLogs
    .map((log) => (typeof log.logDate === "string" ? log.logDate.trim() : ""))
    .filter((date) => date.length > 0)
    .sort();
  const latestMentorLogDate = mentorLogDates.length
    ? mentorLogDates[mentorLogDates.length - 1]
    : null;

  const inspectionRecords = (Array.isArray(qualityInspectionRecords)
    ? qualityInspectionRecords
    : [])
    .filter(
      (record): record is QualityInspectionRecordView =>
        Boolean(record) &&
        record.rowStatus !== "absent" &&
        displayInspectionConclusionLabel(record.conclusion) !== "请假"
    )
    .slice()
    .sort((a, b) =>
      dateOnly(b.inspectionDate || b.createdAt).localeCompare(
        dateOnly(a.inspectionDate || a.createdAt)
      )
    );
  const latestInspection = inspectionRecords[0] ?? null;
  const latestConclusionLabel = latestInspection
    ? displayInspectionConclusionLabel(latestInspection.conclusion)
    : "";
  // 仅用于判断是否标记高潜模范，绝不向界面输出裸分。
  const latestScorePct =
    latestInspection && isFiniteNumber(latestInspection.scorePct)
      ? latestInspection.scorePct
      : null;
  const isPotentialModel =
    latestInspection?.detailLevel === "full" &&
    latestConclusionLabel === "通过" &&
    latestScorePct !== null &&
    latestScorePct >= 90;

  const scoredCapabilities = (Array.isArray(capabilityProfile) ? capabilityProfile : []).filter(
    (item): item is CapabilityProfileItem & { avgPct: number; sampleCount: number } =>
      Boolean(item) &&
      typeof item.sampleCount === "number" &&
      item.sampleCount > 0 &&
      typeof item.avgPct === "number" &&
      Number.isFinite(item.avgPct)
  );
  const strengths = scoredCapabilities
    .filter((item) => item.avgPct >= 80)
    .sort((a, b) => b.avgPct - a.avgPct)
    .slice(0, 2);
  const focuses = scoredCapabilities
    .filter((item) => item.avgPct < 80)
    .sort((a, b) => a.avgPct - b.avgPct)
    .slice(0, 2);

  return (
    <section
      aria-label="三段成长自动汇总"
      className={`card-surface min-w-0 space-y-2.5 p-3 sm:p-4 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2 className="text-sm font-bold text-(--page-text)">前序三段自动汇总</h2>
          <InfoTip
            label="汇总说明"
            content="由职前培训、岗前活动与日常带教自动归集，无需手工重复填报。"
          />
        </div>
        <StatusBadge
          tone="warm"
          label="仅内部可见，新师不可见"
          className="px-2 py-0.5 text-[11px]"
        />
      </div>

      <div className="grid min-w-0 grid-cols-1 divide-y divide-(--border-subtle) md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="min-w-0 space-y-2 py-2.5 md:px-3 md:py-0 md:first:pl-0">
          <h3 className="text-xs font-bold text-(--page-text)">职前与终试</h3>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <div className="min-w-0">
              <dt className="text-muted">积分</dt>
              <dd className="mt-0.5 break-words font-bold tabular-nums text-(--page-text)">
                {hasPreservicePoints ? `${preservicePoints} 分` : "待补充"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted">功底测</dt>
              <dd className="mt-0.5 break-words font-bold tabular-nums text-(--page-text)">
                {hasSubjectTestScore ? `${subjectTestScore} 分` : "待补充"}
              </dd>
            </div>
            <div className="col-span-2 min-w-0">
              <dt className="text-muted">终试</dt>
              <dd className="mt-0.5 break-words font-bold text-(--page-text)">
                {decisionLabel}
              </dd>
            </div>
          </dl>
          {focusText && (
            <div className="min-w-0 border-t border-(--border-subtle) pt-2">
              <p className="text-[11px] font-semibold text-muted">前4周重点</p>
              <p className="mt-0.5 line-clamp-3 break-words text-xs leading-relaxed text-secondary">
                {focusText}
              </p>
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-2 py-2.5 md:px-3 md:py-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-(--page-text)">岗前营</h3>
            {onboardingSummary?.hasPassCard && (
              <StatusBadge
                tone="success"
                label="已获 PASS 卡"
                className="px-2 py-0.5 text-[11px]"
              />
            )}
          </div>
          {hasOnboarding ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
              <div className="col-span-2 min-w-0">
                <dt className="text-muted">营期</dt>
                <dd className="mt-0.5 break-words font-bold text-(--page-text)">
                  {campLine}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted">积分</dt>
                <dd className="mt-0.5 font-bold tabular-nums text-(--page-text)">
                  {totalEarnedValue === null ? "待补充" : `${totalEarnedValue} 分`}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted">听课</dt>
                <dd className="mt-0.5 font-bold tabular-nums text-(--page-text)">
                  {confirmedValue === null ? "待补充" : `${confirmedValue} 次`}
                </dd>
              </div>
              <div className="col-span-2 min-w-0">
                <dt className="text-muted">赛课</dt>
                <dd className="mt-0.5 font-bold tabular-nums text-(--page-text)">
                  {contestAvgValue === null ? "—" : contestAvgValue}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="break-words text-xs leading-relaxed text-secondary">
              未参加岗前集中营（选配）
            </p>
          )}
        </div>

        <div className="min-w-0 space-y-2 py-2.5 md:px-3 md:py-0 md:last:pr-0">
          <h3 className="text-xs font-bold text-(--page-text)">带教与课检</h3>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <div className="min-w-0">
              <dt className="text-muted">带教</dt>
              <dd className="mt-0.5 font-bold tabular-nums text-(--page-text)">
                {mentorLogs.length} 次
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted">最近</dt>
              <dd className="mt-0.5 break-words font-bold tabular-nums text-(--page-text)">
                {latestMentorLogDate ?? "—"}
              </dd>
            </div>
          </dl>
          <div className="min-w-0 space-y-1 border-t border-(--border-subtle) pt-2">
            <p className="text-[11px] font-semibold text-muted">课检</p>
            {latestInspection ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge
                  tone={inspectionConclusionTone(latestConclusionLabel)}
                  label={latestConclusionLabel}
                  className="px-2 py-0.5 text-[11px]"
                />
                {isPotentialModel && (
                  <span className="surface-warm-soft inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold">
                    高潜模范
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted">暂未课检</p>
            )}
          </div>
          {(strengths.length > 0 || focuses.length > 0) && (
            <div className="flex min-w-0 flex-wrap gap-1.5 border-t border-(--border-subtle) pt-2">
              {strengths.map((item, index) => (
                <CapabilityChip
                  key={`strength-${item.code || item.label || index}`}
                  item={item}
                  tone="strength"
                />
              ))}
              {focuses.map((item, index) => (
                <CapabilityChip
                  key={`focus-${item.code || item.label || index}`}
                  item={item}
                  tone="focus"
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default DossierAutoSummaryStrip;
