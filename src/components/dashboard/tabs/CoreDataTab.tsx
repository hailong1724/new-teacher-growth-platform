"use client";


import React from "react";
import { Pencil } from "lucide-react";
import {
  ChartEmptyCard,
  FunnelConversionChart,
  HiringTargetGroupChart,
  MonthlyFlowComboChart,
  QualityAndRenewalChart,
  RateComparisonGroupChart,
  type FunnelChartData,
  type HiringTargetChartRow,
  type MonthlyFlowChartRow,
  type QualityAndRenewalChartData,
  type QualityChartData,
  type RateComparisonProjectRow,
  type RenewalChartData,
  type TenureBucketsLike,
  type DemographicsLike,
} from "@/components/charts";

export type ProjectComparisonOverviewRow = RateComparisonProjectRow & {
  total?: number;
  onboarded?: number;
  regularized?: number;
  hiringTarget?: number;
  actualOnboarded?: number;
  hiringGap?: number;
};

export type DashboardTodoCounts = {
  pendingProbationApprovals?: number;
  pendingMentorAlerts?: number;
  unassignedMentors?: number;
  pendingOnboarding?: number;
  pendingSupportTickets?: number;
  total?: number;
};

export type DashboardOverviewResponse = {
  asOf?: string;
  fiscalYear?: number;
  project?: string;
  allowedProjects?: string[];
  targetProjects?: string[];
  isProjectLocked?: boolean;
  funnel?: FunnelChartData | null;
  hiringTargets?: {
    fiscalYear?: number;
    projects?: HiringTargetChartRow[];
    totalTarget?: number;
    totalActualOnboarded?: number;
    totalGap?: number;
  } | null;
  targets?: HiringTargetChartRow[];
  monthlyFlow?: MonthlyFlowChartRow[];
  tenureBuckets?: TenureBucketsLike | null;
  qualityAndRenewal?: QualityAndRenewalChartData | null;
  quality?: QualityChartData | null;
  renewal?: RenewalChartData | null;
  demographics?: DemographicsLike | null;
  churnWindows?: Array<{ window: string; count: number }>;
  churnReasons?: Array<{ reason: string; count: number }>;
  projectComparison?: ProjectComparisonOverviewRow[];
  todoCounts?: DashboardTodoCounts;
  todos?: DashboardTodoCounts;
};

export type CoreDataTabProps = {
  overview?: DashboardOverviewResponse | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  fiscalYear?: number;
  /** 年度目标接口单独返回的项目目标行，缺失时回退到 overview 中的目标汇总。 */
  targets?: readonly HiringTargetChartRow[] | null;
  targetsError?: string | null;
  targetsLoading?: boolean;
  onRetryTargets?: () => void;
  /** 校长决策首屏模式：仅保留漏斗与招聘目标两张核心图。 */
  compact?: boolean;
  /** 单项目负责场景下隐藏跨项目对比图。 */
  hideProjectComparison?: boolean;
  canEditTargets?: boolean;
  onOpenTargetModal?: () => void;
  hiringSummary?: { totalGap: number; totalTarget: number; totalActualOnboarded: number } | null;
  className?: string;
};

function LoadingCard({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="card-surface flex min-h-40 min-w-0 items-center justify-center p-6 text-sm text-secondary"
    >
      {label}
    </div>
  );
}

function TargetErrorBanner({
  targetsError,
  targetsLoading,
  onRetryTargets,
}: {
  targetsError: string;
  targetsLoading: boolean;
  onRetryTargets?: () => void;
}) {
  return (
    <div
      role="alert"
      className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
    >
      <span className="min-w-0 leading-5">{targetsError}（不代表目标为 0）</span>
      {onRetryTargets && (
        <button
          type="button"
          onClick={onRetryTargets}
          disabled={targetsLoading}
          className="btn-secondary min-h-9 shrink-0 px-3 text-xs font-semibold disabled:opacity-50"
        >
          {targetsLoading ? "加载中…" : "重新加载"}
        </button>
      )}
    </div>
  );
}

export function CoreDataTab({
  overview,
  loading = false,
  error = null,
  onRetry,
  fiscalYear,
  targets,
  targetsError = null,
  targetsLoading = false,
  onRetryTargets,
  compact = false,
  hideProjectComparison = false,
  canEditTargets = false,
  onOpenTargetModal,
  hiringSummary = null,
  className = "",
}: CoreDataTabProps) {
  const year = overview?.fiscalYear ?? fiscalYear;
  const targetRows =
    targets && targets.length > 0
      ? targets
      : overview?.hiringTargets?.projects ?? overview?.targets ?? [];
  const showTargetAction = canEditTargets && !targetsError && Boolean(onOpenTargetModal);

  const targetAction = showTargetAction ? (
    <button
      type="button"
      onClick={onOpenTargetModal}
      aria-label={
        hiringSummary
          ? `维护目标，当前总缺口 ${hiringSummary.totalGap} 人`
          : "维护目标"
      }
      className="btn-secondary inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold"
    >
      <Pencil size={12} aria-hidden /> 维护目标
    </button>
  ) : null;

  const targetChart = targetsError ? (
    <TargetErrorBanner
      targetsError={targetsError}
      targetsLoading={targetsLoading}
      onRetryTargets={onRetryTargets}
    />
  ) : targetsLoading && targetRows.length === 0 ? (
    <LoadingCard label="加载中…" />
  ) : (
    <div className="relative min-w-0">
      <HiringTargetGroupChart
        rows={targetRows}
        fiscalYear={year}
        className={targetAction ? "[&>div:first-child]:pr-24" : ""}
      />
      {targetAction && (
        <div className="absolute right-4 top-4 z-10 sm:right-5 sm:top-5">
          {targetAction}
        </div>
      )}
    </div>
  );

  if (loading && !overview) {
    return (
      <div className={`min-w-0 space-y-4 ${className}`}>
        {targetsError ? (
          <TargetErrorBanner
            targetsError={targetsError}
            targetsLoading={targetsLoading}
            onRetryTargets={onRetryTargets}
          />
        ) : null}
        <LoadingCard label="加载中…" />
      </div>
    );
  }

  if (!overview) {
    return (
      <div className={`min-w-0 space-y-4 ${className}`}>
        {error ? (
          <div
            role="alert"
            className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
          >
            <span className="min-w-0 leading-5">{error}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="btn-secondary min-h-9 shrink-0 px-3 text-xs font-semibold"
              >
                重新加载
              </button>
            )}
          </div>
        ) : (
          <ChartEmptyCard title="暂无核心数据" className="card-surface" />
        )}
        {targetsError && (
          <TargetErrorBanner
            targetsError={targetsError}
            targetsLoading={targetsLoading}
            onRetryTargets={onRetryTargets}
          />
        )}
      </div>
    );
  }

  const qualityRenewalData: QualityAndRenewalChartData =
    overview.qualityAndRenewal ?? {
      quality: overview.quality ?? null,
      renewal: overview.renewal ?? null,
    };

  if (compact) {
    return (
      <div className={`min-w-0 space-y-4 ${className}`}>
        {error && (
          <div
            role="alert"
            className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
          >
            <span className="min-w-0 leading-5">{error}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="btn-secondary min-h-9 shrink-0 px-3 text-xs font-semibold"
              >
                重新加载
              </button>
            )}
          </div>
        )}
        <FunnelConversionChart funnel={overview.funnel ?? null} />
        {targetChart}
      </div>
    );
  }

  return (
    <div className={`min-w-0 space-y-4 ${className}`}>
      {error && (
        <div
          role="alert"
          className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
        >
          <span className="min-w-0 leading-5">{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="btn-secondary min-h-9 shrink-0 px-3 text-xs font-semibold"
            >
              重新加载
            </button>
          )}
        </div>
      )}

      <FunnelConversionChart funnel={overview.funnel ?? null} />

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        {targetChart}
        <MonthlyFlowComboChart rows={overview.monthlyFlow ?? []} />
      </div>

      <QualityAndRenewalChart data={qualityRenewalData} />

      {!hideProjectComparison && (overview.projectComparison?.length ?? 0) > 1 && (
        <RateComparisonGroupChart rows={overview.projectComparison ?? []} />
      )}
    </div>
  );
}
