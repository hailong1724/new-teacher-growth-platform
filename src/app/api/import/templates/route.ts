import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import type { PermissionKey } from "@/lib/rbac";
import {
  generateImportTemplate,
  getTemplateFileName,
  isTemplateType,
  type ImportTemplateType,
} from "@/lib/importers/template-generator";

const TEMPLATE_PERMISSIONS: Record<ImportTemplateType, PermissionKey[]> = {
  monthly: ["manage_metrics", "import_data"],
  t1_rehearsal: ["import_rehearsal_delegate", "import_data"],
  t2_parent_meeting: ["import_quality_inspection", "import_data"],
  t3_inspection: ["import_quality_inspection", "import_data"],
};

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录后再下载导入模板。" }, { status: 401 });
  }

  const typeRaw = String(req.nextUrl?.searchParams?.get("type") || "").trim();
  if (!isTemplateType(typeRaw)) {
    return NextResponse.json(
      { error: "不支持的模板类型，可选：monthly、t1_rehearsal、t2_parent_meeting、t3_inspection。" },
      { status: 400 }
    );
  }

  const allowed = TEMPLATE_PERMISSIONS[typeRaw].some((perm) =>
    userHasPermission(user, perm)
  );
  if (!allowed) {
    return NextResponse.json({ error: "当前账号没有下载该导入模板的权限。" }, { status: 403 });
  }

  try {
    const buffer = await generateImportTemplate(typeRaw);
    const filename = getTemplateFileName(typeRaw);
    const encoded = encodeURIComponent(filename);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="template.xlsx"; filename*=UTF-8''${encoded}`,
        "Cache-Control": "no-store",
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    console.error("GET /api/import/templates error:", err);
    return NextResponse.json({ error: "生成导入模板失败，请稍后重试。" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
