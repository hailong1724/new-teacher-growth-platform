import { NextRequest, NextResponse } from "next/server";
import { canAccessTeacher, getSessionUser, userHasPermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { savePdfFile, validatePdfBuffer } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "manage_teachers")) {
      return NextResponse.json({ error: "无权上传测评或面试 PDF 原件" }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const kindRaw = String(formData.get("kind") || "gpi");
    const kind = kindRaw === "interview" ? "interview" : "gpi";
    const teacherIdRaw = formData.get("teacherId");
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
        return NextResponse.json({ error: "无权为该新师上传附件" }, { status: 403 });
      }
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "请选择要上传的 PDF 文件" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const invalidMsg = validatePdfBuffer(buffer, file.name);
    if (invalidMsg) {
      return NextResponse.json({ error: invalidMsg }, { status: 400 });
    }

    const stored = await savePdfFile({
      buffer,
      originalName: file.name,
      teacherId: teacherId || undefined,
      kind,
    });

    return NextResponse.json(stored, { status: 201 });
  } catch (err) {
    console.error("POST /api/files/upload error:", err);
    return NextResponse.json({ error: "PDF 上传失败" }, { status: 500 });
  }
}
