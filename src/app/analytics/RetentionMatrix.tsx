import { useState } from "react";
import type { monthlyRetention } from "@/lib/retention";

export type RetentionRows = ReturnType<typeof monthlyRetention>;

export function RetentionMatrix({ rows, asOf }: { rows: RetentionRows; asOf: string }) {
  const [selection, select] = useState<{ month: string; days: number }>();
  const row = rows.find(r => r.month === selection?.month);
  const window = row?.windows.find(w => w.days === selection?.days);

  return (
    <section className="card-surface min-w-0 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900">各入职月份留存率</h2>
        <span className="text-xs text-slate-500">截至 {asOf} 零点 · 北京时间</span>
      </div>
      <details className="text-xs text-slate-500">
        <summary className="cursor-pointer font-semibold text-teal-800 hover:underline">口径与样本说明</summary>
        <p className="mt-1 leading-5">
          分数为期末在职人数 / 已满观察期且结果可核实的人数。入职当天算第 1 天，次日更新。
          同一行各列的样本量可能不同，点击单元格查看构成。
        </p>
      </details>
      {!rows.length ? <p className="py-4 text-center text-sm text-slate-500">暂无已确认入职的档案</p> : (
        <div className="max-h-96 overflow-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[620px] text-center text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className="sticky left-0 bg-slate-50 px-3 py-3">入职月</th>
                <th scope="col">入职人数</th>
                {rows[0].windows.map(w => <th scope="col" key={w.days}>{w.days} 天</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.month} className="border-t border-slate-100">
                  <th scope="row" className="sticky left-0 bg-white px-3 text-slate-800">{r.month}</th>
                  <td>{r.total}</td>
                  {r.windows.map(w => (
                    <td key={w.days} className="p-1">
                      <button type="button"
                        aria-pressed={row === r && w === window}
                        onClick={() => select({ month: r.month, days: w.days })}
                        className="min-h-14 w-full rounded-lg px-2 py-1 font-semibold text-slate-800 hover:ring-1 hover:ring-indigo-400 aria-pressed:ring-2 aria-pressed:ring-indigo-600"
                        style={{ backgroundColor: w.retention == null ? "#f8fafc" : `rgba(13,148,136,${0.03 + w.retention * 0.002})` }}>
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
      <div aria-live="polite" className="text-xs leading-5 text-slate-600">
        {row && window && (
          <p className="rounded-lg bg-indigo-50 px-3 py-2 text-indigo-950">
            {row.month} 入职 {row.total} 人 · 第 {window.days} 天结束时留存 {window.retained} 人，
            期内离开 {window.left} 人，仍在观察 {window.pending} 人，离职日期待核对 {window.unknown} 人。
          </p>
        )}
      </div>
    </section>
  );
}
