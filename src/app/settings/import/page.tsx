"use client";

import React, { useState } from "react";
import * as XLSX from "xlsx";
import { CheckCircle2, FileSpreadsheet, Link2, Upload } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { ROLES } from "@/lib/domain";

export default function SettingsImportPage() {
  const { user, can } = useAuth();
  const canImportData = can("import_data");

  const [importType, setImportType] = useState<"churn" | "metrics" | "draw" | "judge">("churn");
  const [previewRows, setPreviewRows] = useState<Array<Record<string, unknown>>>([]);
  const [fileName, setFileName] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [importing, setImporting] = useState(false);

  if (user && !canImportData) {
    return (
      <SettingsNoAccess title="当前角色无权访问数据接入与导入（请联系系统管理员处理或授权）" />
    );
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setImportMsg("");
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
      defval: "",
    });
    setPreviewRows(json);
  };

  const handleImport = async () => {
    if (previewRows.length === 0) return;
    setImporting(true);
    const res = await fetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ importType, rows: previewRows }),
    });
    const data = await res.json();
    setImporting(false);
    setImportMsg(data.message || data.error || "导入完成");
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            数据接入与导入
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            查看外部企业系统自动同步对接状态，或使用过渡期 Excel 去重工具导入历史业务明细。
          </p>
        </div>
        {user && (
          <span className="text-xs px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
            当前身份：{user.name}（{ROLES[user.role]?.label || user.role}）
          </span>
        )}
      </div>

      {/* 外部系统自动同步对接位 */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
            <Link2 className="w-5 h-5 text-indigo-600" />
            外部企业系统自动同步（替代手工导表）
          </h2>
          <span className="text-xs text-slate-500">已预留数据字段映射，待开放内网 API 后自动流转</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {[
            {
              name: "eHR 人事系统同步",
              fields: "入职日期 · 合同类型 · 正式离职日期与原因",
              status: "待对接 API（当前由人力在线登记）",
            },
            {
              name: "北森招聘 & GPI 测评同步",
              fields: "候选人建档 · 初复试评价 · GPI 关键分值与 PDF",
              status: "待对接 API（当前由人力建档/补录）",
            },
            {
              name: "教务排课与企微质检同步",
              fields: "S1/S2/L1 学员量 · 体验课转化率 · 续班/退班率",
              status: "待对接 API（当前支持月度录入/导入）",
            },
          ].map((conn) => (
            <div
              key={conn.name}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5"
            >
              <div className="font-bold text-slate-900 text-sm">{conn.name}</div>
              <div className="text-slate-600">{conn.fields}</div>
              <div className="inline-block px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                {conn.status}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 历史冷启动 / 过渡期去重导入 */}
      <div className="card-surface p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            历史冷启动 / 过渡期去重导入
          </h2>
          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
            接口未通前过渡使用
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {[
            { k: "churn", label: "离职名单" },
            { k: "metrics", label: "带班转化月报" },
            { k: "draw", label: "终试抽签表" },
            { k: "judge", label: "评委打分表" },
          ].map((item) => (
            <button
              key={item.k}
              type="button"
              onClick={() => setImportType(item.k as typeof importType)}
              className={`p-3 rounded-xl border font-bold cursor-pointer transition-colors ${
                importType === item.k
                  ? "bg-indigo-50 border-indigo-400 text-indigo-950"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label className="block border-2 border-dashed border-indigo-200 bg-indigo-50/20 rounded-2xl p-8 text-center hover:border-indigo-400 transition-colors cursor-pointer">
          <Upload className="w-6 h-6 text-indigo-600 mx-auto mb-2" />
          <div className="text-sm font-bold text-slate-800">
            {fileName ? `已选择：${fileName}（${previewRows.length} 行）` : "点击选择本地 Excel 文件"}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            支持 .xlsx / .xls / .csv 格式 · 自动去重防重复入库
          </div>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {previewRows.length > 0 && (
          <div className="space-y-3">
            <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-48">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {Object.keys(previewRows[0]).slice(0, 6).map((col) => (
                      <th key={col} className="py-1.5 px-2 font-bold text-slate-600">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.slice(0, 3).map((r, i) => (
                    <tr key={i}>
                      {Object.keys(previewRows[0]).slice(0, 6).map((col) => (
                        <td key={col} className="py-1.5 px-2 text-slate-700 truncate max-w-[140px]">
                          {String(r[col] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={handleImport}
              disabled={importing}
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              {importing ? "正在导入..." : `确认去重导入（${previewRows.length} 行）`}
            </button>
          </div>
        )}

        {importMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {importMsg}
          </div>
        )}
      </div>
    </PageWrapper>
  );
}
