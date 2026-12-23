"use client";

import React, { useMemo } from "react";
import {
  ChurnWindowReasonChart,
  DemographicsDualPieChart,
  TenureDistributionChart,
} from "@/components/charts";
import { summarizeDemographics, summarizeTenureBuckets } from "@/lib/dashboard-insights";
import { validDeparture } from "@/lib/departure";
import { calcTenureDays, classifyChurnWindow } from "@/lib/domain";
import type { DashboardTeacher } from "@/lib/workbench";
import type { DashboardOverviewResponse } from "./CoreDataTab";

export type StabilityStructureTabProps = {
  overview?: DashboardOverviewResponse | null;
  teachers?: readonly DashboardTeacher[];
  today?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  className?: string;
};

const CHURN_WINDOWS = [
  "入职2周内",
  "接替班窗口(15-60天)",
  "试用中后期(61-120天)",
  "转正后(>120天)",
] as const;

function fallbackWindows(teachers: readonly DashboardTeacher[], today: string) {
  const counts = new Map<string, number>(CHURN_WINDOWS.map((window) => [window, 0]));
  for (const teacher of teachers) {
    const leaveDate = teacher.churnRecord?.leaveDate;
    if (!leaveDate || !validDeparture(teacher.onboardDate, leaveDate, today)) continue;
    const tenureDays = calcTenureDays(teacher.onboardDate, leaveDate);
    const window = classifyChurnWindow(tenureDays);
    if (counts.has(window)) counts.set(window, (counts.get(window) ?? 0) + 1);
  }
  return CHURN_WINDOWS.map((window) => ({ window, count: counts.get(window) ?? 0 }));
}

export function StabilityStructureTab({
  overview,
  teachers,
  today = "",
  loading = false,
  error = null,
  onRetry,
  className = "",
}: StabilityStructureTabProps) {
  const teacherList = useMemo(
    () => (Array.isArray(teachers) ? [...teachers] : []),
    [teachers]
  );

  const tenureBuckets = useMemo(() => {
    if (overview?.tenureBuckets) return overview.tenureBuckets;
    if (!today || teacherList.length === 0) return null;
    return summarizeTenureBuckets(teacherList, today);
  }, [overview?.tenureBuckets, teacherList, today]);

  const demographics = useMemo(() => {
    if (overview?.demographics) return overview.demographics;
    if (teacherList.length === 0) return null;
    return summarizeDemographics(teacherList);
  }, [overview?.demographics, teacherList]);

  const churnWindows = useMemo(() => {
    const overviewWindows = overview?.churnWindows;
    if (Array.isArray(overviewWindows) && overviewWindows.length > 0) {
      return overviewWindows;
    }
    if (!today || teacherList.length === 0) return [];
    return fallbackWindows(teacherList, today);
  }, [overview?.churnWindows, teacherList, today]);

  const churnReasons = overview?.churnReasons ?? [];

  if (loading && !overview && teacherList.length === 0) {
    return (
      <div
        role="status"
        className={`card-surface flex min-h-40 min-w-0 items-center justify-center p-6 text-sm text-secondary ${className}`}
      >
        正在整理队伍结构数据…
      </div>
    );
  }

  if (error && !overview && teacherList.length === 0) {
    return (
      <div
        role="alert"
        className={`surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold ${className}`}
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
    );
  }

  const summaryCards = [
    {
      label: "建档总数",
      value: tenureBuckets?.totalArchived,
      hint: "含尚未入职的档案",
    },
    {
      label: "已入职人数",
      value: tenureBuckets?.startedCount,
      hint: "已办理入职",
    },
    {
      label: "近 30 天离开",
      value: tenureBuckets?.leftLast30Days,
      hint: tenureBuckets?.recentLeftWithin30DaysOfJoin != null
        ? `其中入职 30 天内离开 ${tenureBuckets.recentLeftWithin30DaysOfJoin} 人`
        : "按离职日期统计",
    },
    {
      label: "优质学历人数",
      value: demographics?.highQualityEduCount,
      hint: "档案标记为优质学历",
    },
    {
      label: "档案优秀人数",
      value: demographics?.excellentCount,
      hint: "档案标记为优秀",
    },
  ];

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

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-(--page-text)">稳定性与队伍结构</h2>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            从在职时长、学历年龄与离职窗口三个角度了解当前新师队伍，提前关注需要支持的带教节点。
          </p>
        </div>
        <span className="surface-subtle inline-flex min-h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold text-secondary">
          按当前项目范围汇总
        </span>
      </div>

      <section
        aria-label="队伍结构摘要"
        className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5"
      >
        {summaryCards.map((card) => (
          <div key={card.label} className="card-surface min-w-0 p-3.5">
            <div className="text-xs font-semibold text-secondary">{card.label}</div>
            <div className="mt-1 text-2xl font-extrabold text-brand tabular-nums">
              {typeof card.value === "number" && Number.isFinite(card.value) ? card.value : "—"}
            </div>
            <div className="mt-1 text-[11px] leading-4 text-muted wrap-anywhere">{card.hint}</div>
          </div>
        ))}
      </section>

      <TenureDistributionChart data={tenureBuckets} />

      <DemographicsDualPieChart demographics={demographics} />

      <ChurnWindowReasonChart windows={churnWindows} reasons={churnReasons} />
    </div>
  );
}
