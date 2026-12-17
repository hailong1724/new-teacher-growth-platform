"use client";

import { useMemo, useState } from "react";
import { Search, Check } from "lucide-react";
import { ModalPortal } from "@/components/ui/MotionPrimitives";
import { SegmentedTabs } from "@/components/ui/Primitives";
import { findPeriods, type Period, type PeriodStatus } from "./cohort-filter";

export function PeriodSearch({ label, value, onChange }: {
  label: string; value: string; onChange: (q: string) => void;
}) {
  return (
    <label className="relative block min-w-0 max-w-full grow sm:max-w-sm">
      <Search className="absolute left-3 top-3 size-4 text-muted" aria-hidden="true" />
      <input type="search" aria-label={label} value={value} onChange={e => onChange(e.target.value)}
        placeholder="搜期名、期号、项目或起止日期"
        className="input-refined w-full min-w-0 rounded-xl py-2 pl-9 pr-3 text-sm" />
    </label>
  );
}

export function PeriodTabs({ value, onChange, matches }: {
  value: PeriodStatus; onChange: (value: PeriodStatus) => void; matches: readonly Period[];
}) {
  return (
    <SegmentedTabs<PeriodStatus> size="sm" value={value} onChange={onChange} ariaLabel="按期次状态筛选"
      options={([ "进行中", "已结营", "全部" ] as const).map(status => ({
        value: status, label: status,
        badge: status === "全部" ? matches.length : matches.filter(c => c.status === status).length,
      }))} />
  );
}

export function PeriodPicker({ periods, selected, onSelect }: {
  periods: readonly Period[]; selected: string; onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selectedRow = periods.find(c => c.id === selected);
  const matches = useMemo(() => open ? findPeriods(periods, query) : [], [periods, query, open]);
  const choose = (id: string) => { onSelect(id); setOpen(false); };
  return (
    <>
      <button type="button" aria-label="按职前批次筛选" aria-haspopup="dialog" aria-expanded={open}
        className="btn-secondary flex min-h-10 min-w-0 max-w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold"
        onClick={() => { setQuery(""); setOpen(true); }}>
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="wrap-anywhere">{selected === "全部" ? "全部职前批次" :
          selectedRow ? selectedRow.name + " · " + selectedRow.startDate : "期次待核对"}</span>
      </button>
      <ModalPortal open={open} onClose={() => setOpen(false)}>
        <div className="space-y-3">
          <h2 className="text-base font-bold">按职前批次筛选</h2>
          <PeriodSearch label="搜索职前批次" value={query} onChange={setQuery} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button type="button" className="btn-secondary rounded-xl px-3 py-2 font-semibold"
              aria-pressed={selected === "全部"} onClick={() => choose("全部")}>全部职前批次</button>
            <span role="status" className="text-secondary">匹配 {matches.length} 期 · 进行中优先</span>
          </div>
          <div className="max-h-[46dvh] space-y-1 overflow-y-auto overscroll-contain pr-1" key={query}>
            {!matches.length && <p className="p-3 text-sm text-secondary">未找到期次，请更换关键词。</p>}
            {matches.map(c => (
              <button type="button" key={c.id} aria-pressed={c.id === selected} onClick={() => choose(c.id)}
                className="flex w-full items-start justify-between gap-2 rounded-xl border border-(--border-subtle) p-3 text-left hover:bg-(--surface-hover) aria-pressed:bg-(--brand-soft)">
                <span className="min-w-0 space-y-1 text-xs wrap-anywhere">
                  <strong className="block text-sm">{c.name}</strong>
                  <span className="block text-secondary">{c.startDate} 至 {c.endDate}</span>
                  <span className="block text-secondary">{c.projects.join("、") || c.businessLine || "项目待核对"}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-xs">
                  {c.id === selected && <Check aria-hidden="true" className="size-4 text-brand" />}
                  {c.status}
                </span>
              </button>
            ))}
          </div>
          <div className="flex justify-end">
            <button type="button" className="btn-secondary rounded-xl px-3 py-2 text-xs" onClick={() => setOpen(false)}>取消</button>
          </div>
        </div>
      </ModalPortal>
    </>
  );
}

