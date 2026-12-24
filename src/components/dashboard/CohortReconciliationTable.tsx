"use client";

import React, { useMemo, useState } from "react";
import { EmptyState, InfoTip, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";
import { CohortBadge } from "@/components/ui/ScopeBadges";
import Link from "next/link";
import { ChevronDown, Download } from "lucide-react";
import {
  formatReconciliationCsv,
  type CohortReconciliationLedger,
  type CohortReconciliationRow,
  type ReconciliationQualityCheck,
} from "@/lib/recruitment-planning";

type CohortReconciliationTableProps = {
  ledger: CohortReconciliationLedger | null;
  qualityChecks: ReconciliationQualityCheck[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
};

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function rateText(rate: number | null | undefined): string {
  return typeof rate === "number" && Number.isFinite(rate) ? `${rate}%` : "—";
}

function exitRateTone(rate: number | null): string {
  if (rate == null) return "text-muted";
  if (rate >= 70) return "text-(--growth-text) font-semibold";
  if (rate >= 40) return "text-(--page-text) font-semibold";
  return "text-(--danger-text) font-semibold";
}

const MEMBER_TAG_TONES: Record<string, "danger" | "warm" | "brand" | "success" | "neutral"> = {
  已离职: "danger",
  放弃入职: "warm",
  终审未过: "danger",
  爽约: "neutral",
  退营: "warm",
  在岗: "success",
  待入职: "brand",
  审批中: "brand",
  在培: "brand",
  未通过: "danger",
  待入营: "neutral",
};

/**
 * 期次招培对账：按培训期次折叠展示项目明细，数字全部只读、由后端明细自动汇总。
 */
export function CohortReconciliationTable({
  ledger,
  qualityChecks,
  loading = false,
  error = null,
  onRetry,
}: CohortReconciliationTableProps) {
  // 默认展开最近 2 期（数据首次到达时设定一次）。
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const seeded = React.useRef<string | null>(null);
  const ledgerKey = ledger ? `${ledger.groups.length}:${ledger.groups[0]?.cohortId ?? ""}` : null;
  if (seeded.current !== ledgerKey) {
    seeded.current = ledgerKey;
    if (ledger && ledger.groups.length > 0) {
      setExpanded(new Set(ledger.groups.slice(0, 2).map((group) => group.cohortId)));
    }
  }

  const csvAll = useMemo(() => (ledger ? formatReconciliationCsv(ledger) : ""), [ledger]);

  const toggle = (cohortId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(cohortId)) next.delete(cohortId);
      else next.add(cohortId);
      return next;
    });
  };

  const exportAll = () => {
    if (!csvAll || !ledger) return;
    downloadCsv("期次招培对账.csv", csvAll);
  };

  const exportCohort = (event: React.MouseEvent, row: { cohortId: string; cohortName: string }) => {
    event.stopPropagation();
    if (!ledger) return;
    const csv = formatReconciliationCsv(ledger, row.cohortId);
    downloadCsv(`招培对账-${row.cohortName}.csv`, csv);
  };

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <h2 className="text-sm font-bold text-(--page-text)">期次招培对账</h2>
        {ledger && (
          <StatusBadge tone="neutral" label={`${ledger.groups.length}`} />
        )}
        <InfoTip
          label="查看对账规则"
          align="left"
          content={<p>由明细自动汇总，只读不可手改。</p>}
        />
      </div>
      {ledger && ledger.groups.length > 0 && (
        <button
          type="button"
          onClick={exportAll}
          className="btn-secondary inline-flex min-h-8 items-center gap-1 px-2.5 text-xs font-semibold"
        >
          <Download size={13} aria-hidden /> 导出全部 CSV
        </button>
      )}
    </div>
  );

  if (error) {
    return (
      <section className="card-surface min-w-0 space-y-2 p-4" aria-label="期次招培对账">
        {header}
        <div
          role="alert"
          className="surface-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold"
        >
          <span>{error}</span>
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

  if (loading && !ledger) {
    return (
      <section className="card-surface min-w-0 space-y-2 p-4" aria-label="期次招培对账">
        {header}
        <p role="status" className="py-6 text-center text-xs text-muted">
          正在加载对账数据…
        </p>
      </section>
    );
  }

  if (!ledger || ledger.groups.length === 0) {
    return (
      <section className="card-surface min-w-0 space-y-2 p-4" aria-label="期次招培对账">
        {header}
        <EmptyState compact illustration="garden" title="暂无可对账的期次" />
      </section>
    );
  }

  return (
    <section className="card-surface min-w-0 space-y-2 p-4" aria-label="期次招培对账">
      {header}
      <div className="space-y-1.5">
        {ledger.groups.map((group) => {
          const open = expanded.has(group.cohortId);
          const st = group.subtotal;
          return (
            <div key={group.cohortId} className="rounded-xl border border-(--border-subtle)">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl px-3 py-2 text-xs transition-colors">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${group.cohortName}明细`}
                  onClick={() => toggle(group.cohortId)}
                  className="flex min-h-9 min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg text-left transition-colors hover:bg-(--surface-hover) aria-expanded:bg-(--surface-subtle)"
                >
                  <ChevronDown
                    size={15}
                    aria-hidden
                    className={`shrink-0 text-brand transition-transform ${open ? "rotate-180" : ""}`}
                  />
                  <CohortBadge
                    name={group.cohortName}
                    mode={group.mode}
                    status={group.cohortStatus}
                    size="xs"
                  />
                  <span className="text-muted tabular-nums">
                    {group.startDate}~{group.endDate}
                  </span>
                  <span className="ml-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 text-secondary tabular-nums">
                    <span>签培 {st.signedCount}</span>
                    <span>参培 {st.attendedCount}</span>
                    <span>考核 {st.examinedCount}</span>
                    <span>通过 {st.passedCount}</span>
                    <span>入职 {st.onboardedCount}</span>
                    <span className={exitRateTone(st.exitRate)}>
                      {st.examinedCount === 0 ? "在培中" : rateText(st.exitRate)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(event) =>
                    exportCohort(event, {
                      cohortId: group.cohortId,
                      cohortName: group.cohortName,
                    })
                  }
                  className="btn-secondary inline-flex min-h-8 shrink-0 items-center gap-1 px-2 text-[11px] font-semibold"
                >
                  <Download size={12} aria-hidden /> CSV
                </button>
              </div>
              {open && (
                <div className="border-t border-(--border-subtle) px-3 py-2.5">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[860px] text-right text-xs">
                      <thead className="text-muted">
                        <tr className="border-b border-(--border-subtle)">
                          <th scope="col" className="py-2 pr-3 text-left font-medium">项目</th>
                          <th scope="col" className="px-2 py-2 font-medium">签培</th>
                          <th scope="col" className="px-2 py-2 font-medium">未到</th>
                          <th scope="col" className="px-2 py-2 font-medium">参培</th>
                          <th scope="col" className="px-2 py-2 font-medium">退营</th>
                          <th scope="col" className="px-2 py-2 font-medium">考核</th>
                          <th scope="col" className="px-2 py-2 font-medium">通过</th>
                          <th scope="col" className="px-2 py-2 font-medium">终审未过</th>
                          <th scope="col" className="px-2 py-2 font-medium">放弃入职</th>
                          <th scope="col" className="px-2 py-2 font-medium">入职</th>
                          <th scope="col" className="px-2 py-2 font-medium">离职</th>
                          <th scope="col" className="px-2 py-2 font-medium">二培</th>
                          <th scope="col" className="py-2 pl-2 font-medium">出池率</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-(--border-subtle)">
                        {group.rows.map((row: CohortReconciliationRow) => (
                          <tr key={row.project} className="hover:bg-(--surface-hover)">
                            <th scope="row" className="py-2 pr-3 text-left font-semibold text-(--page-text)">
                              {row.project}
                            </th>
                            <td className="px-2 py-2 tabular-nums">{row.signedCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.preQuitCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.attendedCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.postQuitCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.examinedCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.passedCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.principalRejectedCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.offerDeclinedCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.onboardedCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.postOnboardChurnCount}</td>
                            <td className="px-2 py-2 tabular-nums">{row.retrainCount}</td>
                            <td className={`py-2 pl-2 tabular-nums ${exitRateTone(row.exitRate)}`}>
                              {row.examinedCount === 0 ? "在培中" : rateText(row.exitRate)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-(--border-subtle) font-bold">
                          <th scope="row" className="py-2 pr-3 text-left text-(--page-text)">小计</th>
                          <td className="px-2 py-2 tabular-nums">{st.signedCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.preQuitCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.attendedCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.postQuitCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.examinedCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.passedCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.principalRejectedCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.offerDeclinedCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.onboardedCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.postOnboardChurnCount}</td>
                          <td className="px-2 py-2 tabular-nums">{st.retrainCount}</td>
                          <td className={`py-2 pl-2 tabular-nums ${exitRateTone(st.exitRate)}`}>
                            {st.examinedCount === 0 ? "在培中" : rateText(st.exitRate)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  {group.members.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5" role="group"
                      aria-label={`${group.cohortName}成员名单`}>
                      {group.members.map((member) => (
                        <Link
                          key={`${member.teacherId}-${member.project}`}
                          href={`/teachers/${member.teacherId}`}
                          prefetch={false}
                          className="surface-subtle inline-flex min-h-7 items-center gap-1 rounded-full border px-2 text-[11px] font-medium text-secondary transition-colors hover:border-(--brand-color) hover:text-brand"
                        >
                          {member.name}
                          <StatusBadge
                            tone={MEMBER_TAG_TONES[member.statusTag] ?? "neutral"}
                            label={member.statusTag}
                            className="!px-1.5 !py-0 text-[10px]"
                          />
                          {member.round >= 2 && (
                            <span className="text-[10px] font-bold text-(--warm-text)">二培</span>
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {qualityChecks.length > 0 && (
        <SmoothDisclosure
          className="border-t border-(--border-subtle) pt-2"
          summary={
            <span className="inline-flex items-center gap-1.5 text-sm text-secondary">
              数据异常核对
              <StatusBadge tone="warm" label={`${qualityChecks.length} 项`} />
            </span>
          }
        >
          <ul className="mt-2 space-y-1.5">
            {qualityChecks.map((check, index) => (
              <li
                key={`${check.cohortName}-${index}`}
                className={`rounded-xl border p-2.5 text-xs leading-5 ${
                  check.severity === "warn"
                    ? "surface-danger-soft border-(--danger-border) text-(--danger-text)"
                    : "surface-subtle border-(--border-subtle) text-secondary"
                }`}
              >
                <span className="font-semibold">{check.cohortName}</span>：{check.message}
              </li>
            ))}
          </ul>
        </SmoothDisclosure>
      )}
    </section>
  );
}
