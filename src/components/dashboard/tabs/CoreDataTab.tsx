"use client";


import React from "react";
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
  className = "",
}: CoreDataTabProps) {
  const year = overview?.fiscalYear ?? fiscalYear;
  const targetRows =
    targets && targets.length > 0
      ? targets
      : overview?.hiringTargets?.projects ?? overview?.targets ?? [];

  if (loading && !overview) {
    return (
      <div className={`min-w-0 space-y-4 ${className}`}>
        {targetsError ? (
          <div
            role="alert"
            className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
          >
            <span className="min-w-0 leading-5">
              {targetsError} 当前不显示年度目标与缺口，这不代表目标为 0。
            </span>
            {onRetryTargets && (
              <button
                type="button"
                onClick={onRetryTargets}
                disabled={targetsLoading}
                className="btn-secondary min-h-9 shrink-0 px-3 text-xs font-semibold disabled:opacity-50"
              >
                {targetsLoading ? "正在重新加载…" : "重新加载"}
              </button>
            )}
          </div>
        ) : null}
        <LoadingCard label="正在加载核心经营数据…" />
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
          <ChartEmptyCard
            title="暂无核心经营数据"
            description="当前项目范围内还没有可汇总的数据。切换项目或稍后重新打开即可查看。"
            className="card-surface"
          />
        )}
        {targetsError && (
          <div
            role="alert"
            className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
          >
            <span className="min-w-0 leading-5">
              {targetsError} 当前不显示年度目标与缺口，这不代表目标为 0。
            </span>
            {onRetryTargets && (
              <button
                type="button"
                onClick={onRetryTargets}
                disabled={targetsLoading}
                className="btn-secondary min-h-9 shrink-0 px-3 text-xs font-semibold disabled:opacity-50"
              >
                {targetsLoading ? "正在重新加载…" : "重新加载"}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  const qualityRenewalData: QualityAndRenewalChartData =
    overview.qualityAndRenewal ?? {
      quality: overview.quality ?? null,
      renewal: overview.renewal ?? null,
    };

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
        {targetsError ? (
          <section className="card-surface min-w-0 space-y-3 p-4 sm:p-5" aria-label="年度招聘目标对比">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-(--page-text)">各项目招聘目标对比</h3>
              <p className="mt-0.5 text-xs leading-5 text-secondary">
                年度目标、实际入职与待补缺口会在加载成功后并排显示。
              </p>
            </div>
            <div
              role="alert"
              className="surface-danger-soft space-y-3 rounded-xl border p-3 text-xs font-semibold"
            >
              <p className="leading-5">
                {targetsError} 当前不显示目标与缺口，页面上的 0 不能当作真实目标数据；请重新加载确认。
              </p>
              {onRetryTargets && (
                <button
                  type="button"
                  onClick={onRetryTargets}
                  disabled={targetsLoading}
                  className="btn-secondary min-h-9 px-3 text-xs font-semibold disabled:opacity-50"
                >
                  {targetsLoading ? "正在重新加载…" : "重新加载"}
                </button>
              )}
            </div>
          </section>
        ) : targetsLoading && targetRows.length === 0 ? (
          <LoadingCard label="正在加载年度项目目标…" />
        ) : (
          <HiringTargetGroupChart rows={targetRows} fiscalYear={year} />
        )}

        <MonthlyFlowComboChart rows={overview.monthlyFlow ?? []} />
      </div>

      <QualityAndRenewalChart data={qualityRenewalData} />

      <RateComparisonGroupChart rows={overview.projectComparison ?? []} />
    </div>
  );
}
