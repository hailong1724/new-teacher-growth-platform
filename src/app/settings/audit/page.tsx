"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { FileSearch, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { EmptyState, StatusBadge } from "@/components/ui/Primitives";
import {
  FilterToolbar,
  StandardListPage,
  TablePaginationFooter,
} from "@/components/ui/StandardListPage";
import { displayAuditActionLabel, displayRoleLabel } from "@/lib/ui-copy";

interface AuditRow {
  id: string;
  operatorName: string;
  operatorRole: string;
  action: string;
  targetId: string;
  targetName: string;
  detail: string;
  createdAt: string;
}

// 报表和文件操作有独立的动作值，筛选时保留原值。
const reportActions: Record<string, string> = {
  preview_pdf: "预览或下载报告文件",
  export_analytics: "导出人才分析报表",
  export_final_exam: "导出终试打分汇总表",
  export_preservice: "导出职前训练营成绩表",
  export_teachers: "导出新师档案名单",
};

const PAGE_SIZE = 50;

const BEIJING_TIME_FMT = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function formatBeijingTime(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 19).replace("T", " ");
  return BEIJING_TIME_FMT.format(d).replace(/\//g, "-");
}

export default function SettingsAuditPage() {
  const { user, can } = useAuth();
  const canViewAudit = can("view_audit_logs");
  const [actionFilter, setActionFilter] = useState("all");
  const [keyword, setKeyword] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);

  const loadLogs = useCallback(async () => {
    if (!canViewAudit) return;
    const current = ++request.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        action: actionFilter,
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (searchTerm) params.set("q", searchTerm);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);
      const res = await fetch(`/api/audit?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.logs)) throw new Error();
      if (request.current !== current) return;
      const nextTotal = Number.isFinite(data.total) ? Number(data.total) : data.logs.length;
      const lastPage = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setLogs(data.logs);
      setTotal(nextTotal);
    } catch {
      if (request.current === current) setError("暂时无法加载记录，请点击刷新重试。");
    } finally {
      if (request.current === current) setLoading(false);
    }
  }, [canViewAudit, actionFilter, searchTerm, fromDate, toDate, page]);

  useEffect(() => {
    void loadLogs();
    return () => { request.current++; };
  }, [loadLogs]);

  useEffect(() => {
    const next = keyword.trim();
    const timer = window.setTimeout(() => {
      if (next === searchTerm) return;
      setSearchTerm(next);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keyword, searchTerm]);

  if (user && !canViewAudit) return <SettingsNoAccess />;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const applySearch = () => {
    setSearchTerm(keyword.trim());
    setPage(1);
  };
  const resetFilters = () => {
    setKeyword("");
    setSearchTerm("");
    setActionFilter("all");
    setFromDate("");
    setToDate("");
    setPage(1);
  };
  const resetActive =
    keyword.trim() !== "" || actionFilter !== "all" || fromDate !== "" || toDate !== "";

  return (
    <StandardListPage
      className="text-(--page-text)"
      header={{
        title: "操作记录",
        icon: <FileSearch className="size-5 shrink-0 text-brand" aria-hidden="true" />,
        count: total,
        infoTip: "按北京时间筛选测评访问、下载与导出记录。",
      }}
      toolbar={
        <FilterToolbar
          onReset={resetFilters}
          resetActive={resetActive}
          moreFiltersActiveCount={(fromDate ? 1 : 0) + (toDate ? 1 : 0)}
          moreFilters={
            <>
              <label htmlFor="audit-from" className="block space-y-1">
                <span className="font-semibold text-secondary">开始日期</span>
                <input
                  id="audit-from"
                  type="date"
                  value={fromDate}
                  onChange={e => { setFromDate(e.target.value); setPage(1); }}
                  className="input-refined h-8 w-full px-2.5 !py-0 text-xs"
                />
              </label>
              <label htmlFor="audit-to" className="block space-y-1">
                <span className="font-semibold text-secondary">截止日期</span>
                <input
                  id="audit-to"
                  type="date"
                  value={toDate}
                  onChange={e => { setToDate(e.target.value); setPage(1); }}
                  className="input-refined h-8 w-full px-2.5 !py-0 text-xs"
                />
              </label>
            </>
          }
          right={
            <button
              type="button"
              disabled={loading}
              onClick={loadLogs}
              aria-label="刷新"
              title="刷新"
              className="btn-secondary inline-flex h-8 items-center gap-1 px-2.5 text-xs font-semibold whitespace-nowrap"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
            </button>
          }
        >
          <input
            type="search"
            value={keyword}
            onChange={e => setKeyword(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                applySearch();
              }
            }}
            aria-label="搜索涉及人员、文件、操作人或操作明细"
            placeholder="搜索人员 / 文件 / 操作人 / 明细"
            className="input-refined h-8 w-full min-w-[180px] !py-0 text-xs sm:max-w-xs"
          />
          <select
            aria-label="操作类型"
            value={actionFilter}
            onChange={e => { setActionFilter(e.target.value); setPage(1); }}
            className="select-refined h-8 !w-auto !px-2.5 !py-0 text-xs font-medium"
          >
            <option value="all">全部动作</option>
            <option value="view_gpi">{displayAuditActionLabel("view_gpi")}</option>
            {Object.entries(reportActions).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </FilterToolbar>
      }
      footer={!loading && !error && logs.length > 0 ? (
        <TablePaginationFooter
          total={total}
          page={safePage}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          loading={loading}
          unitLabel="条"
        />
      ) : undefined}
    >
      {loading ? (
        <p className="py-12 text-center text-sm text-secondary">正在加载记录…</p>
      ) : error ? (
        <p className="surface-danger-soft m-4 rounded-xl p-3 text-sm" role="alert">{error}</p>
      ) : !logs.length ? (
        <EmptyState title="暂无记录" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-xs">
            <thead className="surface-subtle text-secondary">
              <tr>
                {["时间", "操作人", "角色", "动作", "对象", "明细"].map(title =>
                  <th key={title} scope="col" className="px-3 py-2.5">{title}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-(--border-subtle)">
              {logs.map(l => (
                <tr key={l.id} className="hover:bg-(--surface-hover)">
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-secondary">{formatBeijingTime(l.createdAt)}</td>
                  <td className="px-3 py-2.5 font-bold">{l.operatorName}</td>
                  <td className="px-3 py-2.5 text-secondary">{displayRoleLabel(l.operatorRole)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <StatusBadge label={reportActions[l.action] ?? displayAuditActionLabel(l.action)} />
                  </td>
                  <td className="px-3 py-2.5 font-semibold wrap-anywhere">{l.targetName || l.targetId || "—"}</td>
                  <td className="px-3 py-2.5 text-secondary wrap-anywhere">{l.detail || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </StandardListPage>
  );
}
