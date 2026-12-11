"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileSearch, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";

interface AuditRow {
  id: string;
  operatorId: string;
  operatorName: string;
  operatorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  targetName: string;
  detail: string;
  createdAt: string;
}

const ACTION_LABELS: Record<string, { label: string; style: string }> = {
  view_gpi: {
    label: "查看 GPI 详情",
    style: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  preview_pdf: {
    label: "预览 / 下载 PDF 原件",
    style: "bg-amber-50 text-amber-800 border-amber-200",
  },
  export_analytics: {
    label: "导出人才分析工作簿",
    style: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  export_final_exam: {
    label: "导出终试打分汇总表",
    style: "bg-teal-50 text-teal-800 border-teal-200",
  },
};

export default function SettingsAuditPage() {
  const { user, can } = useAuth();
  const canViewAudit = can("view_audit_logs");
  const [actionFilter, setActionFilter] = useState("all");
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(
    (action = actionFilter) => {
      if (!canViewAudit) return;
      setLoading(true);
      fetch(`/api/audit?action=${encodeURIComponent(action)}`)
        .then((r) => r.json())
        .then((d) => {
          setLogs(d.logs || []);
        })
        .finally(() => setLoading(false));
    },
    [canViewAudit, actionFilter]
  );

  useEffect(() => {
    loadLogs(actionFilter);
  }, [actionFilter, loadLogs]);

  if (user && !canViewAudit) {
    return (
      <SettingsNoAccess title="当前角色无权查看敏感数据访问与导出审计日志" />
    );
  }

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <FileSearch className="w-6 h-6 text-indigo-600" />
            敏感数据访问与导出审计
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            追踪记录全站对北森 GPI 心理测评详情的查看、PDF 原件在线预览/下载以及 Excel 报表导出操作。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="input-refined px-3 py-1.5 text-xs font-semibold"
          >
            <option value="all">全部操作类型</option>
            <option value="view_gpi">查看 GPI 详情</option>
            <option value="preview_pdf">预览 / 下载 PDF 原件</option>
            <option value="export_analytics">导出人才分析工作簿</option>
            <option value="export_final_exam">导出终试打分汇总表</option>
          </select>
          <button
            type="button"
            onClick={() => loadLogs(actionFilter)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新
          </button>
        </div>
      </div>

      <div className="card-surface overflow-x-auto">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">加载敏感审计记录中...</div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">暂无匹配的敏感操作审计记录</div>
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-bold">
                <th className="py-3 px-4">时间</th>
                <th className="py-3 px-4">操作人</th>
                <th className="py-3 px-4">角色</th>
                <th className="py-3 px-4">操作类型</th>
                <th className="py-3 px-4">目标对象</th>
                <th className="py-3 px-4">操作明细</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => {
                const meta = ACTION_LABELS[l.action] || {
                  label: l.action,
                  style: "bg-slate-100 text-slate-700 border-slate-200",
                };
                return (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {l.createdAt.slice(0, 19).replace("T", " ")}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                      {l.operatorName}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {l.operatorRole}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.style}`}
                      >
                        {meta.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                      {l.targetName || l.targetId || "-"}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{l.detail || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </PageWrapper>
  );
}
