"use client";

import React, { useState } from "react";
import * as XLSX from "xlsx";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { SettingsNoAccess } from "@/components/SettingsNoAccess";
import { PageWrapper } from "@/components/ui/MotionPrimitives";
import { BentoCard, SmoothDisclosure, StatusBadge } from "@/components/ui/Primitives";
import { displayRoleLabel } from "@/lib/ui-copy";
import { allowedImportKinds, type ImportKind } from "@/lib/rbac";

const IMPORT_LABELS: Record<ImportKind, string> = {
  candidates: "候选人与测评",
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
  const [importErr, setImportErr] = useState("");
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
    setImportErr("");
    try {
      const buf = await file.arrayBuffer();
      if (!input.isConnected || input.files?.[0] !== file) return;
      const wb = XLSX.read(buf, { type: "array" });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });
      if (!json.length) setImportErr("表格中没有可导入的资料，请检查第一张工作表。");
      setPreviewRows(json);
    } catch {
      if (input.isConnected && input.files?.[0] === file) {
        setImportErr("无法读取这份表格，请检查文件格式或重新下载模板。");
      }
    }
  };

  const handleImport = async () => {
    if (importing || previewRows.length === 0) return;
    setImporting(true);
    setImportMsg("");
    setImportErr("");
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ importType, rows: previewRows }),
      });
      const data = await res.json();
      if (!res.ok || data.error || data.success === false) {
        setImportErr(data.error || data.message || "导入失败，请核对表格后重试。");
      } else {
        setImportMsg(data.message || "导入完成");
      }
    } catch {
      setImportErr("未收到导入结果，请先核对已有资料，再决定是否重试。");
    } finally {
      setImporting(false);
    }
  };

  return (
    <PageWrapper className="space-y-6 text-(--page-text)">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            批量导入资料
          </h1>
          <p className="text-sm text-secondary mt-1">
            选择资料类型，下载对应的 Excel 模板。填好后上传，核对预览再确认导入。
          </p>
        </div>
        {user && <StatusBadge tone="neutral" label={`${user.name}（${displayRoleLabel(user.role)}）`} />}
      </div>

      <BentoCard className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-(--page-text) flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-(--growth-text)" />
            Excel 模板与上传
          </h2>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="btn-secondary text-xs font-semibold whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> 下载{IMPORT_LABELS[importType]}模板 (.xlsx)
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
                setImportErr("");
              }}
              className={`p-3 rounded-xl border font-bold cursor-pointer transition-colors ${
                importType === kind
                  ? "surface-brand-soft border-(--brand-color) text-brand"
                  : "bg-(--surface-card) border-(--border-subtle) text-secondary hover:bg-(--surface-hover)"
              }`}
            >
              {IMPORT_LABELS[kind]}
            </button>
          ))}
        </div>

        <label className="block border-2 border-dashed border-(--brand-color) surface-brand-soft rounded-2xl p-6 text-center focus-within:ring-2 focus-within:ring-(--brand-color) hover:bg-(--surface-hover) transition-colors cursor-pointer">
          <Upload className="w-6 h-6 text-brand mx-auto mb-2" />
          <div className="text-sm font-bold text-(--page-text)">
            {fileName ? `已选择：${fileName}（${previewRows.length} 行）` : "点击选择本地 Excel 文件"}
          </div>
          <div className="text-sm text-secondary mt-1">
            {importType === "churn"
              ? "仅导入历史统计，不关联在职档案或停号。请使用唯一且固定的历史记录编号，缺编号时按姓名、项目和入离职日去重。入职当天算第 1 天，离职日不得晚于今天。"
              : "支持 .xlsx / .xls / .csv 格式，优先按编号自动去重，请核对候选人编号。"}
          </div>
          {importType === "metrics" && (
            <span className="mt-2 block text-xs text-secondary">
              按月填写实际人数和应统计人数，百分比可留空。空白保留旧值，填 0 表示当月没有相应机会。
            </span>
          )}
          <input
            disabled={importing}
            key={importType}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {previewRows.length > 0 && (
          <div className="space-y-3">
            <div className="overflow-x-auto border border-(--border-subtle) rounded-xl max-h-48">
              <table className="w-full text-xs text-left">
                <caption className="p-2 text-left text-secondary">仅预览前 3 行、前 6 列数据</caption>
                <thead className="surface-subtle border-b border-(--border-subtle)">
                  <tr>
                    {Object.keys(previewRows[0]).slice(0, 6).map((col) => (
                      <th key={col} className="py-1.5 px-2 font-bold text-secondary">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--border-subtle)">
                  {previewRows.slice(0, 3).map((r, i) => (
                    <tr key={i}>
                      {Object.keys(previewRows[0]).slice(0, 6).map((col) => (
                        <td key={col} className="py-1.5 px-2 text-secondary truncate max-w-[140px]">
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
          <div role="status" className="p-3 rounded-xl surface-growth-soft border text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {importMsg}
          </div>
        )}
        {importErr && (
          <div role="alert" className="surface-danger-soft flex items-center gap-2 rounded-xl border p-3 text-sm">
            <AlertCircle aria-hidden className="size-4 shrink-0" /> {importErr}
          </div>
        )}
      </BentoCard>

      <SmoothDisclosure defaultOpen={false} summary="外部企业系统同步（规划中）" className="card-surface p-5">
        <p className="mt-3 text-sm leading-relaxed text-secondary">
          计划从人事、招聘和教务系统同步候选人与入职信息、测评资料和排课记录。目前请使用上方模板导入。
        </p>
      </SmoothDisclosure>
    </PageWrapper>
  );
}
