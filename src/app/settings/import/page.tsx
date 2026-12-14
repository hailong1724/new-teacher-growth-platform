"use client";

import React, { useState } from "react";
import * as XLSX from "xlsx";
import { CheckCircle2, Download, FileSpreadsheet, Link2, Upload } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { ROLES } from "@/lib/domain";
import { allowedImportKinds, type ImportKind } from "@/lib/rbac";

const IMPORT_LABELS: Record<ImportKind, string> = {
  candidates: "候选人 + GPI",
  metrics: "带班转化月报",
  churn: "离职名单",
  draw: "终试抽签表",
  judge: "评委打分表",
};

const TEMPLATE_EXAMPLES: Record<ImportKind, { filename: string; sheet: string; rows: Array<Record<string, unknown>> }> = {
  candidates: {
    filename: "候选人与GPI导入模板.xlsx",
    sheet: "候选人建档",
    rows: [
      {
        候选人编号: "C20261201",
        姓名: "王小雨",
        性别: "女",
        年龄: 24,
        电话: "13800138000",
        户籍: "北京海淀",
        居住区域: "海淀中关村",
        目标校区: "海淀中关村校区",
        毕业院校: "北京师范大学",
        学校标签: "指定师范类",
        学历: "本科",
        专业: "小学教育",
        专业类别: "教育师范",
        毕业年份: 2026,
        教资状态: "已持证",
        招聘渠道: "BOSS直聘",
        期望薪资: "10K-12K",
        考公考研意向: "否",
        报考项目: "宝贝素养",
        定岗: "主班",
        当前阶段: "待入营",
        GPI推荐等级: "强烈推荐",
        心理风险等级: "低",
        GPI基础分: 7.6,
        GPI抗压性: 7.2,
        GPI意志力: 7.5,
        GPI同理心: 8.6,
        GPI敏锐学习: 8.0,
        过往背景: "小学教育实习1年，擅长课堂游戏互动",
        沟通风格摘要: "积极热情，需注意前两周节奏把控（新师不可见）",
        初复试备注: "表达自然，亲和力强",
      },
    ],
  },
  churn: {
    filename: "历史离职名单导入模板.xlsx",
    sheet: "离职记录",
    rows: [
      {
        历史记录编号: "FY27-H001",
        姓名: "张示例",
        岗位: "宝贝素养",
        性别: "女",
        毕业院校: "北京语言大学",
        学校标签: "指定语言类",
        最高学历: "本科",
        是否优质学历: "是",
        毕业年份: 2026,
        持证情况: "无教资",
        入职日期: "2026-07-01",
        离职日期: "2026-07-25",
        在职天数: "25天",
        离职类别: "主动离职",
        一级离职原因: "通勤与地域因素",
        二级离职原因: "通勤距离较远",
        备注: "租房变动导致单程通勤超90分钟",
      },
    ],
  },
  metrics: {
    filename: "带班与转化月报导入模板.xlsx",
    sheet: "月度转化",
    rows: [
      {
        候选人编号: "C04523092",
        姓名: "林晓晴",
        月份: "2026-12",
        S1学员: 20,
        S2学员: 14,
        L1学员: 8,
        实到人次: 195, 应到人次: 200,
        成交人数: 97, 体验到课人数: 200,
        续班人数: 41, 应续班人数: 50,
        退班人数: 3, 可退班在读人数: 200,
        出勤率: 97.5,
        体验课转化率: 48.5,
        续班率: 82.0,
        退班率: 1.5,
        教学客诉: 0,
        服务客诉: 0,
        客诉摘要: "",
        家长反馈: "课堂节奏稳健，续班意愿提升",
      },
    ],
  },
  draw: {
    filename: "终试抽签名单导入模板.xlsx",
    sheet: "终试抽签",
    rows: [
      {
        候选人编号: "C20261201",
        姓名: "王小雨",
        性别: "女",
        年龄: 24,
        岗位: "宝贝素养",
        毕业院校: "北京师范大学",
        学校标签: "指定师范类",
        最高学历: "本科",
        专业: "小学教育",
        毕业年份: 2026,
      },
    ],
  },
  judge: {
    filename: "终试评委打分导入模板.xlsx",
    sheet: "评委打分",
    rows: [
      {
        候选人编号: "C04523092",
        姓名: "林晓晴",
        分组: "双语故事+宝贝素养",
        序号: 1,
        评委: "杜伊婷",
        岗位: "主班",
        教学内容: "优秀",
        教学形式: "合格",
        教学状态: "合格",
        等级: "B+",
        结果: "通过",
        综合评价: "互动自然，注意结尾总结",
      },
    ],
  },
};

export default function SettingsImportPage() {
  const { user, can } = useAuth();
  const allowedKinds = allowedImportKinds(can);
  if (!allowedKinds.length) return <SettingsNoAccess />;
  return <ImportForm key={[user?.id, ...allowedKinds].join(",")} allowedKinds={allowedKinds} />;
}

function ImportForm({ allowedKinds }: { allowedKinds: ImportKind[] }) {
  const { user } = useAuth();
  const [importType, setImportType] = useState<ImportKind>(allowedKinds[0]);
  const [previewRows, setPreviewRows] = useState<Array<Record<string, unknown>>>([]);
  const [fileName, setFileName] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [importing, setImporting] = useState(false);

  const handleDownloadTemplate = () => {
    const meta = TEMPLATE_EXAMPLES[importType];
    const ws = XLSX.utils.json_to_sheet(meta.rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, meta.sheet);
    XLSX.writeFile(wb, meta.filename);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setPreviewRows([]);
    setImportMsg("");
    const buf = await file.arrayBuffer();
    if (!input.isConnected || input.files?.[0] !== file) return;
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
            查看外部企业系统自动同步对接状态，或下载标准模板批量导入候选人/GPI/月报与历史离职记录。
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
              status: "待对接 API（当前由人力在线登记/导表）",
            },
            {
              name: "北森招聘 & GPI 测评同步",
              fields: "候选人建档 · 初复试评价 · GPI 39项与 PDF 解析",
              status: "支持 PDF 自动解析与 Excel 批量导入",
            },
            {
              name: "教务排课与企微质检同步",
              fields: "按月填写结果和机会数，百分比可留空。空白保留旧值，机会数 0 表示无机会",
              status: "待对接 API（当前支持标准月报批量导入）",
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

      {/* 标准模板下载与去重导入 */}
      <div className="card-surface p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            标准模板批量导入（按候选人编号/唯一键自动防重）
          </h2>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-3.5 py-1.5 rounded-xl bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> 下载当前类型标准模板 (.xlsx)
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          {allowedKinds.map(kind => (
            <button
              key={kind}
              type="button"
              aria-pressed={importType === kind}
              disabled={importing}
              onClick={() => {
                if (kind === importType) return;
                setImportType(kind);
                setFileName("");
                setPreviewRows([]);
                setImportMsg("");
              }}
              className={`p-3 rounded-xl border font-bold cursor-pointer transition-colors ${
                importType === kind
                  ? "bg-indigo-50 border-indigo-400 text-indigo-950"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {IMPORT_LABELS[kind]}
            </button>
          ))}
        </div>

        <label className="block border-2 border-dashed border-indigo-200 bg-indigo-50/20 rounded-2xl p-8 text-center hover:border-indigo-400 transition-colors cursor-pointer">
          <Upload className="w-6 h-6 text-indigo-600 mx-auto mb-2" />
          <div className="text-sm font-bold text-slate-800">
            {fileName ? `已选择：${fileName}（${previewRows.length} 行）` : "点击选择本地 Excel 文件"}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {importType === "churn"
              ? "仅导入历史统计，不关联在职档案或停号。请使用唯一且固定的历史记录编号，缺编号时按姓名、项目和入离职日去重。入职当天算第 1 天，离职日不得晚于今天。"
              : "支持 .xlsx / .xls / .csv 格式 · 优先按「候选人编号」精确匹配防重名误覆盖"}
          </div>
          <input
            key={importType}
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
