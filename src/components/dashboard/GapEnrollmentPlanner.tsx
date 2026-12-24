"use client";

import React, { useMemo, useState } from "react";
import { EmptyState, InfoTip, StatusBadge } from "@/components/ui/Primitives";
import type { GapEnrollmentPlan } from "@/lib/recruitment-planning";

type GapEnrollmentPlannerProps = {
  plan: GapEnrollmentPlan | null;
  fiscalYear?: number;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  canEditTargets?: boolean;
  onOpenTargetModal?: () => void;
};

type SimRow = {
  project: string;
  gap: number;
  exitRatePct: number | null;
  expectedTrainees: number | null;
  signedCount: number;
  enrolledCount: number;
  examinedCount: number;
  passedCount: number;
  simulated: boolean;
};

function displayNumber(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "—";
}

function displayRate(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `${value}%` : "—";
}

/**
 * 缺口与参培测算：展示各项目岗位缺口、漏斗人数与出池率。
 * 缺口与出池率可改做本地模拟（仅影响本页展示，不写入数据库）；
 * 输入框保留用户键入的原始文本，只在计算时做范围收敛。
 */
export function GapEnrollmentPlanner({
  plan,
  fiscalYear,
  loading = false,
  error = null,
  onRetry,
  canEditTargets = false,
  onOpenTargetModal,
}: GapEnrollmentPlannerProps) {
  // key = `${project}::gap` / `${project}::rate`，value 为输入框原始文本（undefined 表示未改动）。
  const [inputs, setInputs] = useState<Record<string, string>>({});

  const keyOf = (project: string, kind: "gap" | "rate") => `${project}::${kind}`;
  const hasOverrides = Object.keys(inputs).length > 0;

  const simulated = useMemo<SimRow[] | null>(() => {
    if (!plan) return null;
    return plan.rows.map((row) => {
      const gapText = inputs[keyOf(row.project, "gap")];
      const rateText = inputs[keyOf(row.project, "rate")];
      const gap =
        gapText === undefined
          ? row.gap
          : gapText.trim() === ""
            ? 0
            : Math.max(0, Math.round(Number(gapText)) || 0);
      const ratePct =
        rateText === undefined
          ? row.exitRatePct
          : rateText.trim() === "" || !Number.isFinite(Number(rateText))
            ? null
            : Math.min(100, Math.max(0, Number(rateText)));
      const expected =
        ratePct === null || ratePct <= 0
          ? gap <= 0
            ? 0
            : null
          : Math.ceil(gap / (ratePct / 100));
      return {
        project: row.project,
        gap,
        exitRatePct: ratePct,
        expectedTrainees: expected,
        signedCount: row.signedCount,
        enrolledCount: row.enrolledCount,
        examinedCount: row.examinedCount,
        passedCount: row.passedCount,
        simulated: gapText !== undefined || rateText !== undefined,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, inputs]);

  const totals = useMemo(() => {
    if (!simulated) return null;
    const totalGap = simulated.reduce((sum, row) => sum + row.gap, 0);
    const totalExamined = simulated.reduce((sum, row) => sum + row.examinedCount, 0);
    const totalPassed = simulated.reduce((sum, row) => sum + row.passedCount, 0);
    const expectedRows = simulated.filter((row) => row.expectedTrainees !== null);
    const totalExpected = expectedRows.reduce(
      (sum, row) => sum + (row.expectedTrainees ?? 0),
      0
    );
    const anyGapWithoutRate = simulated.some(
      (row) => row.gap > 0 && row.expectedTrainees === null
    );
    return {
      totalGap,
      weightedExitRatePct:
        totalExamined > 0 ? Math.round((totalPassed / totalExamined) * 1000) / 10 : null,
      totalExpected:
        expectedRows.length > 0 || !anyGapWithoutRate ? totalExpected : null,
    };
  }, [simulated]);

  const resetOverrides = () => setInputs({});

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <h2 className="text-sm font-bold text-(--page-text)">缺口与参培测算</h2>
        {fiscalYear != null && (
          <span className="text-xs font-semibold text-muted">{fiscalYear} 年</span>
        )}
        <InfoTip
          label="查看测算规则"
          align="left"
          content={
            <div className="space-y-1">
              <p>出池率 = 通过考核 ÷ 参加考核。</p>
              <p>预期参培 = ⌈岗位缺口 ÷ 出池率⌉。</p>
              <p>页面内修改数值仅做本地模拟，不写入数据库。</p>
            </div>
          }
        />
        {hasOverrides && (
          <>
            <StatusBadge tone="warm" label="模拟中" />
            <button
              type="button"
              onClick={resetOverrides}
              className="btn-secondary min-h-8 px-2.5 text-xs font-semibold"
            >
              还原
            </button>
          </>
        )}
      </div>
      {canEditTargets && onOpenTargetModal && (
        <button
          type="button"
          onClick={onOpenTargetModal}
          className="btn-secondary min-h-8 px-2.5 text-xs font-semibold"
        >
          维护目标
        </button>
      )}
    </div>
  );

  if (error) {
    return (
      <section className="card-surface min-w-0 space-y-2 p-4" aria-label="缺口与参培测算">
        {header}
        <div
          role="alert"
          className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
        >
          <span className="min-w-0 wrap-anywhere">{error}</span>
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
      </section>
    );
  }

  if (loading && !plan) {
    return (
      <section className="card-surface min-w-0 space-y-2 p-4" aria-label="缺口与参培测算">
        {header}
        <p role="status" className="py-6 text-center text-xs text-muted">
          正在加载测算数据…
        </p>
      </section>
    );
  }

  if (!plan || !simulated || !totals || plan.rows.length === 0) {
    return (
      <section className="card-surface min-w-0 space-y-2 p-4" aria-label="缺口与参培测算">
        {header}
        <EmptyState compact illustration="garden" title="暂无可测算的项目" />
      </section>
    );
  }

  const numericInput = (
    project: string,
    kind: "gap" | "rate",
    fallback: number | null,
    max: number,
    ariaLabel: string
  ) => {
    const key = keyOf(project, kind);
    const value = inputs[key] ?? (fallback == null ? "" : String(fallback));
    return (
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step={kind === "gap" ? 1 : 0.1}
        value={value}
        placeholder="—"
        aria-label={ariaLabel}
        onChange={(event) => {
          const next = event.target.value;
          setInputs((prev) => ({ ...prev, [key]: next }));
        }}
        className="input-refined h-8 w-20 px-2 text-right text-xs tabular-nums"
      />
    );
  };

  return (
    <section className="card-surface min-w-0 p-4" aria-label="缺口与参培测算">
      {header}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[720px] text-right text-xs">
          <thead className="text-muted">
            <tr className="border-b border-(--border-subtle)">
              <th scope="col" className="py-2 pr-3 text-left font-medium">项目</th>
              <th scope="col" className="px-2 py-2 font-medium">岗位缺口</th>
              <th scope="col" className="px-2 py-2 font-medium">签培</th>
              <th scope="col" className="px-2 py-2 font-medium">入培</th>
              <th scope="col" className="px-2 py-2 font-medium">考核</th>
              <th scope="col" className="px-2 py-2 font-medium">出池</th>
              <th scope="col" className="px-2 py-2 font-medium">出池率(%)</th>
              <th scope="col" className="py-2 pl-2 font-medium">预期参培</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-(--border-subtle)">
            {simulated.map((row) => {
              const rateFallback =
                inputs[keyOf(row.project, "rate")] === undefined
                  ? plan.rows.find((r) => r.project === row.project)?.exitRatePct ?? null
                  : null;
              const gapFallback =
                inputs[keyOf(row.project, "gap")] === undefined
                  ? plan.rows.find((r) => r.project === row.project)?.gap ?? 0
                  : null;
              return (
                <tr key={row.project} className="hover:bg-(--surface-hover)">
                  <th scope="row" className="py-2 pr-3 text-left">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-(--page-text)">
                      {row.project}
                      {row.simulated && (
                        <span className="surface-brand-soft rounded-full px-1.5 text-[10px] font-bold text-brand">
                          模拟
                        </span>
                      )}
                    </span>
                  </th>
                  <td className="px-2 py-2">
                    {numericInput(row.project, "gap", gapFallback, 9999, `${row.project}岗位缺口`)}
                  </td>
                  <td className="px-2 py-2 tabular-nums">{row.signedCount}</td>
                  <td className="px-2 py-2 tabular-nums">{row.enrolledCount}</td>
                  <td className="px-2 py-2 tabular-nums">{row.examinedCount}</td>
                  <td className="px-2 py-2 tabular-nums">{row.passedCount}</td>
                  <td className="px-2 py-2">
                    {numericInput(row.project, "rate", rateFallback, 100, `${row.project}出池率`)}
                  </td>
                  <td className="py-2 pl-2 font-semibold text-brand tabular-nums">
                    {row.expectedTrainees == null ? "—" : row.expectedTrainees}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-(--border-subtle) font-bold">
              <th scope="row" className="py-2 pr-3 text-left text-(--page-text)">合计</th>
              <td className="px-2 py-2 tabular-nums">{totals.totalGap}</td>
              <td className="px-2 py-2 tabular-nums">{plan.totals.totalSigned}</td>
              <td className="px-2 py-2 tabular-nums">{plan.totals.totalEnrolled}</td>
              <td className="px-2 py-2 tabular-nums">{plan.totals.totalExamined}</td>
              <td className="px-2 py-2 tabular-nums">{plan.totals.totalPassed}</td>
              <td className="px-2 py-2 tabular-nums">{displayRate(totals.weightedExitRatePct)}</td>
              <td className="py-2 pl-2 text-brand tabular-nums">
                {displayNumber(totals.totalExpected)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
