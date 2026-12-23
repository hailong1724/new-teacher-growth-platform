import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { allowedImportKinds } from "@/lib/rbac";
import { buildXlsxBufferFromSheets, ExcelSafetyError, type ExportSheetInput } from "@/lib/excel-safe";

const MAX_EXPORT_REQUEST_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录后再导出表格。" }, { status: 401 });
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_EXPORT_REQUEST_BYTES) {
    return NextResponse.json({ error: "导出请求体积过大，请缩小筛选范围后重试。" }, { status: 413 });
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json({ error: "无法读取导出请求。" }, { status: 400 });
  }
  if (Buffer.byteLength(rawText, "utf8") > MAX_EXPORT_REQUEST_BYTES) {
    return NextResponse.json({ error: "导出请求体积过大，请缩小筛选范围后重试。" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "导出请求格式不正确。" }, { status: 400 });
  }

  const record = body as { filename?: unknown; sheets?: unknown; isTemplate?: unknown };
  const isTemplate = record?.isTemplate === true;
  const canImportAny =
    allowedImportKinds((p) => userHasPermission(user, p)).length > 0 ||
    userHasPermission(user, "import_rehearsal_delegate") ||
    userHasPermission(user, "import_quality_inspection");

  if (isTemplate) {
    if (!canImportAny && !userHasPermission(user, "export_reports")) {
      return NextResponse.json({ error: "当前账号没有下载导入模板的权限。" }, { status: 403 });
    }
  } else if (!userHasPermission(user, "export_reports")) {
    return NextResponse.json({ error: "当前账号没有导出报表的权限。" }, { status: 403 });
  }

  const rawName = String(record?.filename || "导出报表.xlsx").trim() || "导出报表.xlsx";
  const filename =
    rawName
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\.xlsx$/i, "")
      .slice(0, 80) + ".xlsx";

  const sheets = record?.sheets;
  if (!Array.isArray(sheets) || sheets.length === 0) {
    return NextResponse.json({ error: "缺少可导出的工作表数据。" }, { status: 400 });
  }

  try {
    const normalized: ExportSheetInput[] = sheets.map((item, idx) => {
      const s = (item ?? {}) as { name?: unknown; rows?: unknown; headers?: unknown };
      const rows = Array.isArray(s.rows) ? (s.rows as Array<Record<string, unknown>>) : [];
      if (isTemplate && rows.length > 50) {
        throw new ExcelSafetyError("样表模板行数不能超过 50 行。");
      }
      return {
        name: String(s.name || `Sheet${idx + 1}`),
        rows,
        headers: Array.isArray(s.headers) ? s.headers.map((h) => String(h)) : undefined,
      };
    });
    const buffer = await buildXlsxBufferFromSheets(normalized, {
      maxTotalCells: isTemplate ? 1500 : undefined,
    });
    const encoded = encodeURIComponent(filename);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="export.xlsx"; filename*=UTF-8''${encoded}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof ExcelSafetyError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: "生成表格文件失败，请稍后重试。" }, { status: 500 });
  }
}
