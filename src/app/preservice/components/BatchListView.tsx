"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import { CompactStatStrip } from "@/components/ui/CompactStatStrip";
import { StatusBadge } from "@/components/ui/Primitives";

export type BatchListRow = {
  id: string;
  fiscalYear: string;
  name: string;
  dateRange: string;
  subjects: string;
  status: string;
};

export type BatchListStats = {
  totalBatches: number;
  totalParticipants: number;
  completed: number | null;
  active: number;
  participantNote: string;
};

type BatchListViewProps = {
  rows: readonly BatchListRow[];
  fiscalYears: readonly string[];
  yearFilter: string;
  phaseFilter: string;
  stats: BatchListStats;
  onYearFilterChange: (value: string) => void;
  onPhaseFilterChange: (value: string) => void;
  onEnterBatch: (batchId: string) => void;
  managementActions?: (batchId: string) => React.ReactNode;
};

export function BatchListView({
  rows,
  fiscalYears,
  yearFilter,
  phaseFilter,
  stats,
  onYearFilterChange,
  onPhaseFilterChange,
  onEnterBatch,
  managementActions,
}: BatchListViewProps) {
  return (
    <div className="min-w-0 space-y-3">
      <CompactStatStrip
        className="sm:grid-cols-4!"
        ariaLabel="职前培训总览"
        items={[
          { key: "batches", label: "总批次", value: stats.totalBatches, tone: "brand" },
          {
            key: "participants",
            label: "累计参培",
            value: stats.totalParticipants,
            infoTip: stats.participantNote,
          },
          {
            key: "completed",
            label: "累计出池",
            value: stats.completed == null ? "—" : stats.completed,
            tone: "success",
            infoTip: "已进入录用审批、待入职、岗前、试用、独立阶段或本轮完成",
          },
          {
            key: "active",
            label: "本期在营",
            value: stats.active,
            infoTip: "当前处于职前培训中的学员",
          },
        ]}
      />

      <section aria-label="培训批次列表" className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="select-refined h-8 !w-auto !py-0 text-xs"
            aria-label="财年"
            value={yearFilter}
            onChange={(event) => onYearFilterChange(event.target.value)}
          >
            <option value="全部">全部财年</option>
            {fiscalYears.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
          <select
            className="select-refined h-8 !w-auto !py-0 text-xs"
            aria-label="培养状态"
            value={phaseFilter}
            onChange={(event) => onPhaseFilterChange(event.target.value)}
          >
            <option value="全部">培养状态</option>
            {["未开始", "进行中", "已结营", "已归档"].map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className="card-surface min-h-[48vh] max-h-[calc(100vh-17rem)] overflow-auto">
          <table className="training-batches w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-(--surface-subtle) text-secondary">
              <tr className="[&>th]:whitespace-nowrap [&>th]:px-3 [&>th]:py-2">
                {["财年", "批次名称", "培养时间", "培养科目", "当前状态", "操作"].map(
                  (heading) => (
                    <th key={heading}>{heading}</th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-(--border-subtle)">
              {rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={managementActions ? undefined : () => onEnterBatch(row.id)}
                  className={(managementActions ? "" : "cursor-pointer ") + "hover:bg-(--surface-hover) [&>td]:px-3 [&>td]:py-2"}
                >
                  <td className="text-secondary">{row.fiscalYear}</td>
                  <td className="min-w-32 max-w-52 wrap-anywhere font-bold">{row.name}</td>
                  <td className="whitespace-nowrap tabular-nums">{row.dateRange}</td>
                  <td className="min-w-32 max-w-72 leading-5">{row.subjects}</td>
                  <td>
                    <StatusBadge
                      className="whitespace-nowrap"
                      label={row.status}
                      tone={
                        row.status === "进行中"
                          ? "success"
                          : row.status === "未开始"
                            ? "warm"
                            : "neutral"
                      }
                    />
                  </td>
                  <td>
                    {managementActions ? managementActions(row.id) : <button
                      type="button"
                      className="inline-flex items-center gap-1 whitespace-nowrap px-1 py-1 font-bold text-brand hover:underline"
                      onClick={(event) => {
                        event.stopPropagation();
                        onEnterBatch(row.id);
                      }}
                    >
                      {row.status === "已归档" ? "查看" : "进入管理"}
                      <ArrowRight className="size-3" aria-hidden="true" />
                    </button>}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-secondary">
                    暂无匹配批次
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
