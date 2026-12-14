import { EmptyState, InfoTip } from "@/components/ui/Primitives";
import Link from "next/link";
import { useState } from "react";
import type { monthlyRetention } from "@/lib/retention";

export type RetentionRows = ReturnType<typeof monthlyRetention>;

function heatColor(retention: number | null) {
  if (retention == null) return "var(--surface-subtle)";
  const alpha = 3 + retention * 0.2;
  return `color-mix(in oklab, var(--brand-color) ${alpha}%, var(--surface-card))`;
}

export function RetentionMatrix({ rows, asOf }: { rows: RetentionRows; asOf: string }) {
  const [selection, select] = useState<{ month: string; days: number }>();
  const row = rows.find(r => r.month === selection?.month);
  const window = row?.windows.find(w => w.days === selection?.days);

  return (
    <section className="card-surface min-w-0 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1"><h2 className="text-base font-bold text-(--page-text)">各入职月份留存率</h2>
          <InfoTip label="留存统计说明" content={
            <p>单元格内显示「留存比例（留存人数 / 已满观察期人数）」。入职当天算第 1 天，次日更新。仅统计去向可核实的新师，各列参考人数可能不同。</p>
          } />
        </div>
        <span className="text-xs text-muted">数据统计截至 {asOf} 零点</span>
      </div>
      <p className="text-sm text-secondary">看看不同月份入职的新师留下来多少；点击表格中的任意比例，可在下方查看人数构成与离职情况。</p>
      {!rows.length ? <EmptyState illustration="compass" title="暂无已确认入职的档案" /> : (
        <div className="max-h-96 overflow-auto rounded-xl border border-(--border-subtle)">
          <table className="w-full min-w-[620px] text-center text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-(--surface-subtle) text-secondary">
              <tr>
                <th scope="col" className="sticky left-0 bg-(--surface-subtle) px-3 py-3">入职月</th>
                <th scope="col">入职人数</th>
                {rows[0].windows.map(w => <th scope="col" key={w.days}>{w.days} 天</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.month} className="border-t border-(--border-subtle)">
                  <th scope="row" className="sticky left-0 bg-(--surface-card) px-3 text-(--page-text)">{r.month}</th>
                  <td>{r.total}</td>
                  {r.windows.map(w => (
                    <td key={w.days} className="p-1">
                      <button type="button"
                        aria-label={`${r.month} 入职，${w.days} 天留存 ${w.retention == null ? (w.unknown ? "待核对" : "观察中") : `${w.retention}%（${w.retained}/${w.sample}）`}`}
                        aria-pressed={row === r && w === window}
                        onClick={() => select({ month: r.month, days: w.days })}
                        className="min-h-14 w-full rounded-lg px-2 py-1 font-semibold text-(--page-text) cursor-pointer transition-shadow hover:ring-1 hover:ring-(--brand-color) aria-pressed:ring-2 aria-pressed:ring-(--brand-color)"
                        style={{ backgroundColor: heatColor(w.retention) }}>
                        {w.retention == null ? (w.unknown ? "待核对" : "观察中") : `${w.retention}%`}
                        {w.sample > 0 && <span className="mt-0.5 block text-[11px] font-normal">{w.retained} / {w.sample}</span>}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div aria-live="polite" className="text-xs leading-5 text-secondary">
        {row && window && (
          <p className="rounded-lg bg-(--brand-soft) px-3 py-2 text-brand">
            {row.month} 入职 {row.total} 人 · 第 {window.days} 天结束时留存 {window.retained} 人，
            期内离开 {window.left} 人，仍在观察 {window.pending} 人，离职日期待核对 {window.unknown} 人。
            <span className="mt-1 block">
              <Link href="/teachers" prefetch={false} className="font-semibold underline underline-offset-2">
                前往新师档案查看名单
              </Link>
              <span className="text-secondary">（档案页需另行筛选，不会自动带入月份和观察天数）</span>
            </span>
          </p>
        )}
      </div>
    </section>
  );
}
