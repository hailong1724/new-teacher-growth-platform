"use client";

import { Search } from "lucide-react";
import { SegmentedTabs } from "@/components/ui/Primitives";
import { CohortPicker } from "@/components/ui/CohortPicker";
import type { Period, PeriodStatus } from "./cohort-filter";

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

export function PeriodPicker({
  periods,
  selected,
  onSelect,
  projectFilter,
}: {
  periods: readonly Period[];
  selected: string;
  onSelect: (id: string) => void;
  projectFilter?: string | null;
}) {
  return (
    <CohortPicker
      cohorts={periods}
      value={selected}
      onChange={onSelect}
      allValue="全部"
      allLabel="全部职前批次"
      projectFilter={projectFilter}
    />
  );
}
