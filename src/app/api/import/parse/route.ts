import { NextRequest, NextResponse } from "next/server";
import { canImportType, getSessionUser, userHasPermission } from "@/lib/auth";
import { allowedImportKinds, isImportKind } from "@/lib/rbac";
import { EXCEL_LIMITS, ExcelSafetyError, readSafeWorkbook } from "@/lib/excel-safe";
import { parseWorkbookForImport } from "@/lib/import-parser";

const MAX_UPLOAD_REQUEST_BYTES = EXCEL_LIMITS.maxBytes + 1024 * 1024;

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  }

  // B3: 在解析 FormData 之前先行拦截无权限用户与超大请求体
  const hasAnyImportPermission = allowedImportKinds((p) => userHasPermission(user, p)).length > 0;
  if (!hasAnyImportPermission) {
    return NextResponse.json({ error: "当前账号没有表格导入权限。" }, { status: 403 });
  }
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_REQUEST_BYTES) {
    return NextResponse.json({ error: "上传文件超过 10MB 上限，请拆分后再试。" }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "请通过表单上传表格文件。" }, { status: 400 });
  }

  const importTypeRaw = String(formData.get("importType") || "").trim();
  if (!isImportKind(importTypeRaw)) {
    return NextResponse.json({ error: "不支持的导入类型。" }, { status: 400 });
  }
  if (!canImportType(user, importTypeRaw)) {
    return NextResponse.json({ error: "当前账号没有该类数据的导入权限。" }, { status: 403 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "请选择需要解析的表格文件。" }, { status: 400 });
  }
  if (file.size > EXCEL_LIMITS.maxBytes) {
    return NextResponse.json({ error: "上传文件超过 10MB 上限，请拆分后再试。" }, { status: 413 });
  }

  const defaultCohortName = String(formData.get("defaultCohortName") || "").trim() || undefined;
  const defaultProject = String(formData.get("defaultProject") || "").trim() || undefined;

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const wb = await readSafeWorkbook(buffer, file.name);
    const parsed = parseWorkbookForImport(wb, importTypeRaw, file.name, {
      defaultCohortName,
      defaultProject,
    });
    return NextResponse.json({
      ...parsed,
      fileHash: wb.fileHash,
    });
  } catch (err) {
    if (err instanceof ExcelSafetyError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: "无法读取这份表格，请检查文件格式后重试。" }, { status: 400 });
  }
}
