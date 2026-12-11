import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { recordSensitiveAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "view_audit_logs")) {
      return NextResponse.json({ error: "无权查看敏感审计日志" }, { status: 403 });
    }

    const action = req.nextUrl.searchParams.get("action")?.trim() || "";
    const logs = await prisma.sensitiveAuditLog.findMany({
      where: action && action !== "all" ? { action } : undefined,
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ logs });
  } catch (err) {
    console.error("GET /api/audit error:", err);
    return NextResponse.json({ error: "加载敏感审计日志失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "export_reports")) {
      return NextResponse.json({ error: "无权记录报表导出行为" }, { status: 403 });
    }

    const body = await req.json();
    const action =
      body.action === "export_final_exam" ? "export_final_exam" : "export_analytics";
    const targetType = action === "export_final_exam" ? "final_exam" : "analytics";

    await recordSensitiveAudit({
      user,
      action,
      targetType,
      targetId: String(body.targetId || ""),
      targetName: String(body.targetName || ""),
      detail: String(body.detail || ""),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/audit error:", err);
    return NextResponse.json({ error: "写入导出审计失败" }, { status: 500 });
  }
}
