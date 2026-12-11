import { NextRequest, NextResponse } from "next/server";
import { canAccessTeacher, getSessionUser, userHasPermission } from "@/lib/auth";
import { recordSensitiveAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { readPdfFile } from "@/lib/storage";

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "view_sensitive_gpi")) {
      return NextResponse.json({ error: "无权访问敏感测评与面试原件" }, { status: 403 });
    }

    const teacherId = req.nextUrl.searchParams.get("teacherId")?.trim() || "";
    const kind = req.nextUrl.searchParams.get("kind") === "interview" ? "interview" : "gpi";
    const download = req.nextUrl.searchParams.get("download") === "1";

    if (!teacherId) {
      return NextResponse.json({ error: "缺少 teacherId 参数" }, { status: 400 });
    }

    const teacher = await prisma.teacherProfile.findUnique({
      where: { id: teacherId },
      include: { assessment: true },
    });
    if (!teacher) {
      return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
    }
    if (!canAccessTeacher(user, teacher)) {
      return NextResponse.json({ error: "无权查看该新师的 PDF 原件" }, { status: 403 });
    }

    const key =
      kind === "interview"
        ? teacher.assessment?.interviewPdfKey
        : teacher.assessment?.gpiPdfKey;
    const displayName =
      (kind === "interview"
        ? teacher.assessment?.interviewPdfName
        : teacher.assessment?.gpiPdfName) || `${teacher.name}-${kind}.pdf`;

    if (!key) {
      return NextResponse.json(
        { error: "该档案尚未上传真实 PDF 原件（当前仅为文件名占位）" },
        { status: 404 }
      );
    }

    const buffer = await readPdfFile(key);
    if (!buffer) {
      return NextResponse.json({ error: "PDF 原件文件不存在或不可读取" }, { status: 404 });
    }

    await recordSensitiveAudit({
      user,
      action: "preview_pdf",
      targetType: "teacher",
      targetId: teacher.id,
      targetName: teacher.name,
      detail: `${download ? "下载" : "在线预览"}${kind === "interview" ? "初复试评价" : "北森 GPI 报告"} PDF（${displayName}）`,
    });

    const encodedFilename = encodeURIComponent(displayName);
    const disposition = download ? "attachment" : "inline";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename*=UTF-8''${encodedFilename}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/files error:", err);
    return NextResponse.json({ error: "读取 PDF 原件失败" }, { status: 500 });
  }
}
