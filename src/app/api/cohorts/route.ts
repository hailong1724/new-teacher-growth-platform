import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !["training_ops", "executive"].includes(user.role)) {
      return NextResponse.json({ error: "仅师训运营或管理者可新建培训期次" }, { status: 403 });
    }
    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "请输入期次名称" }, { status: 400 });

    const created = await prisma.cohort.create({
      data: {
        name,
        businessLine: body.businessLine || "素养+素质",
        startDate: body.startDate || new Date().toISOString().slice(0, 10),
        endDate: body.endDate || new Date().toISOString().slice(0, 10),
        pointsThreshold: Number(body.pointsThreshold) || 50,
        status: "进行中",
      },
    });
    return NextResponse.json({ cohort: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/cohorts error:", err);
    return NextResponse.json({ error: "新建期次失败（名称可能重复）" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !["training_ops", "executive"].includes(user.role)) {
      return NextResponse.json({ error: "仅师训运营或管理者可变更期次状态" }, { status: 403 });
    }
    const { id, status } = await req.json();
    if (!id || !status) return NextResponse.json({ error: "参数不完整" }, { status: 400 });

    const updated = await prisma.cohort.update({
      where: { id },
      data: { status },
    });
    return NextResponse.json({ cohort: updated });
  } catch (err) {
    console.error("PATCH /api/cohorts error:", err);
    return NextResponse.json({ error: "更新期次状态失败" }, { status: 500 });
  }
}
