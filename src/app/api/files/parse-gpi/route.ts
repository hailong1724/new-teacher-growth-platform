import { NextRequest, NextResponse } from "next/server";
import { canAccessTeacher, getSessionUser, userHasPermission } from "@/lib/auth";
import { extractTextFromPdfBuffer, parseBeisenGpiText } from "@/lib/gpi-parser";
import { prisma } from "@/lib/prisma";
import { readPdfFile, savePdfFile, validatePdfBuffer } from "@/lib/storage";

/**
 * POST /api/files/parse-gpi
 * 支持上传 GPI PDF 并立即存储+解析回填 39 项明细，或传入已有 key 重新解析。
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "manage_teachers")) {
      return NextResponse.json({ error: "无权解析或录入 GPI 测评报告" }, { status: 403 });
    }

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      const file = fd.get("file");
      const teacherIdRaw = fd.get("teacherId");
      const teacherId = typeof teacherIdRaw === "string" ? teacherIdRaw.trim() : "";

      if (teacherId) {
        const teacher = await prisma.teacherProfile.findUnique({
          where: { id: teacherId },
          select: { id: true, project: true, mentorId: true, mentorName: true },
        });
        if (!teacher) {
          return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
        }
        if (!canAccessTeacher(user, teacher)) {
          return NextResponse.json({ error: "无权操作该新师附件" }, { status: 403 });
        }
      }

      if (!(file instanceof File)) {
        return NextResponse.json({ error: "请上传北森 GPI PDF 文件" }, { status: 400 });
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const invalidMsg = validatePdfBuffer(buf, file.name);
      if (invalidMsg) {
        return NextResponse.json({ error: invalidMsg }, { status: 400 });
      }

      const stored = await savePdfFile({
        buffer: buf,
        originalName: file.name,
        teacherId: teacherId || undefined,
        kind: "gpi",
      });
      const text = extractTextFromPdfBuffer(buf);
      const parsed = parseBeisenGpiText(text);

      return NextResponse.json({
        stored,
        parsed,
        matchedCount: parsed.matchedCount,
        warnings: parsed.warnings,
      });
    }

    const body = await req.json();
    const key = String(body.key || "").trim();
    if (!key) {
      return NextResponse.json({ error: "缺少待解析的 PDF 文件或存储键" }, { status: 400 });
    }
    const buf = await readPdfFile(key);
    if (!buf) {
      return NextResponse.json({ error: "找不到对应的 PDF 原件" }, { status: 404 });
    }
    const text = extractTextFromPdfBuffer(buf);
    const parsed = parseBeisenGpiText(text);
    return NextResponse.json({
      parsed,
      matchedCount: parsed.matchedCount,
      warnings: parsed.warnings,
    });
  } catch (err) {
    console.error("POST /api/files/parse-gpi error:", err);
    return NextResponse.json({ error: "GPI PDF 解析失败" }, { status: 500 });
  }
}
