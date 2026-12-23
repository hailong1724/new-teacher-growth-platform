"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FileSearch, RefreshCw, Search } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { BentoCard, EmptyState, SelectField, StatusBadge } from "@/components/ui/Primitives";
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

  if (user && !canViewAudit) return <SettingsNoAccess />;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const applySearch = () => {
    setSearchTerm(keyword.trim());
    setPage(1);
  };

  return (
    <PageWrapper className="space-y-6 text-(--page-text)">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
          <FileSearch className="size-6 text-brand" />隐私资料查看与操作记录
        </h1>
        <p className="mt-1 text-sm text-secondary">查看测评资料的访问、下载和报表导出情况。可按操作类型、日期范围和关键词检索，结果分页展示。</p>
      </header>
      <BentoCard padding="none">
        <div className="space-y-3 border-b border-(--border-subtle) p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" value={keyword}
              onChange={e => {
                setKeyword(e.target.value);
                if (!e.target.value.trim()) {
                  setSearchTerm("");
                  setPage(1);
                }
              }}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applySearch();
                }
              }}
              aria-label="搜索涉及人员、文件、操作人或操作明细" placeholder="搜索涉及人员、文件、操作人或操作明细"
              className="input-refined min-w-0 flex-auto basis-64 px-3 py-2.5" />
            <button type="button" onClick={applySearch} className="btn-secondary whitespace-nowrap">
              <Search className="size-4" /> 搜索
            </button>
            <SelectField aria-label="操作类型" value={actionFilter}
              onChange={e => { setActionFilter(e.target.value); setPage(1); }}>
              <option value="all">全部操作类型</option>
              <option value="view_gpi">{displayAuditActionLabel("view_gpi")}</option>
              {Object.entries(reportActions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </SelectField>
            <button type="button" disabled={loading} onClick={loadLogs} className="btn-secondary whitespace-nowrap">
              <RefreshCw className="size-4" /> 刷新
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="audit-from" className="flex min-w-0 flex-col gap-1 font-semibold text-secondary">
              开始日期
              <input id="audit-from" type="date" value={fromDate}
                onChange={e => { setFromDate(e.target.value); setPage(1); }}
                className="input-refined px-3 py-2 text-xs" />
            </label>
            <label htmlFor="audit-to" className="flex min-w-0 flex-col gap-1 font-semibold text-secondary">
              截止日期
              <input id="audit-to" type="date" value={toDate}
                onChange={e => { setToDate(e.target.value); setPage(1); }}
                className="input-refined px-3 py-2 text-xs" />
            </label>
            <span className="text-secondary">按北京时间筛选，留空表示不限。</span>
          </div>
        </div>
        {loading ? (
          <p className="py-12 text-center text-sm text-secondary">正在加载记录…</p>
        ) : error ? (
          <p className="surface-danger-soft m-4 rounded-xl p-3 text-sm" role="alert">{error}</p>
        ) : !logs.length ? (
          <EmptyState title="暂无匹配的操作记录" description={searchTerm || actionFilter !== "all" || fromDate || toDate ? "试试其他关键词、日期范围或操作类型。" : undefined} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-xs">
                <thead className="surface-subtle text-secondary">
                  <tr>{["时间", "操作人", "角色", "操作类型", "涉及人员 / 文件", "操作明细"].map(title =>
                    <th key={title} scope="col" className="px-4 py-3">{title}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-(--border-subtle)">
                  {logs.map(l => (
                    <tr key={l.id} className="hover:bg-(--surface-hover)">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-secondary">{formatBeijingTime(l.createdAt)}</td>
                      <td className="px-4 py-3 font-bold">{l.operatorName}</td>
                      <td className="px-4 py-3 text-secondary">{displayRoleLabel(l.operatorRole)}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge label={reportActions[l.action] ?? displayAuditActionLabel(l.action)} />
                      </td>
                      <td className="px-4 py-3 font-semibold wrap-anywhere">{l.targetName || l.targetId || "—"}</td>
                      <td className="px-4 py-3 text-secondary wrap-anywhere">{l.detail || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border-subtle) px-4 py-3 text-xs text-secondary">
              <span>第 {safePage} / {totalPages} 页 · 共 {total} 条</span>
              <div className="flex items-center gap-1.5">
                <button type="button" disabled={loading || safePage <= 1}
                  onClick={() => setPage(prev => Math.max(1, prev - 1))}
                  className="btn-secondary inline-flex items-center gap-1 px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40">
                  <ChevronLeft className="size-3.5" /> 上一页
                </button>
                <button type="button" disabled={loading || safePage >= totalPages}
                  onClick={() => setPage(prev => Math.min(totalPages, prev + 1))}
                  className="btn-secondary inline-flex items-center gap-1 px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40">
                  下一页 <ChevronRight className="size-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </BentoCard>
    </PageWrapper>
  );
}
