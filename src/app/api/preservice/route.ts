import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calcPreServiceTotal } from "@/lib/domain";
import { getSessionUser } from "@/lib/auth";

function clamp(val: number, max: number): number {
  if (Number.isNaN(val)) return 0;
  return Math.max(0, Math.min(max, val));
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !["trainer", "training_ops", "executive"].includes(user.role)) {
      return NextResponse.json({ error: "仅师训或培训师可录入职前积分" }, { status: 403 });
    }

    const body = await req.json();
    const { teacherId } = body;
    if (!teacherId) return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });

    const existing = await prisma.preServiceScore.findUnique({ where: { teacherId } });

    const d1a = clamp(Number(body.day1Attendance ?? existing?.day1Attendance ?? 5), 5);
    const d1t = clamp(Number(body.day1Task ?? existing?.day1Task ?? 5), 5);
    const d1v = clamp(Number(body.day1Video ?? existing?.day1Video ?? 8), 10);
    const d2a = clamp(Number(body.day2Attendance ?? existing?.day2Attendance ?? 5), 5);
    const d2t = clamp(Number(body.day2Task ?? existing?.day2Task ?? 5), 5);
    const d2p = clamp(Number(body.day2Practice ?? existing?.day2Practice ?? 8), 10);
    const d2v = clamp(Number(body.day2Video ?? existing?.day2Video ?? 8), 10);
    const d3a = clamp(Number(body.day3Attendance ?? existing?.day3Attendance ?? 5), 5);

    const totalPoints = calcPreServiceTotal({
      day1Attendance: d1a,
      day1Task: d1t,
      day1Video: d1v,
      day2Attendance: d2a,
      day2Task: d2t,
      day2Practice: d2p,
      day2Video: d2v,
      day3Attendance: d3a,
    });

    const updated = await prisma.preServiceScore.upsert({
      where: { teacherId },
      update: {
        day1Attendance: d1a,
        day1Task: d1t,
        day1Video: d1v,
        day2Attendance: d2a,
        day2Task: d2t,
        day2Practice: d2p,
        day2Video: d2v,
        day3Attendance: d3a,
        totalPoints,
        subjectTestScore:
          body.subjectTestScore !== undefined && body.subjectTestScore !== ""
            ? clamp(Number(body.subjectTestScore), 100)
            : existing?.subjectTestScore,
        trainerStageEval: body.trainerStageEval ?? existing?.trainerStageEval ?? "",
        trainerAttitudeEval: body.trainerAttitudeEval ?? existing?.trainerAttitudeEval ?? "",
        trainerSocialEval: body.trainerSocialEval ?? existing?.trainerSocialEval ?? "",
        first4WeeksFocus: body.first4WeeksFocus ?? existing?.first4WeeksFocus ?? "",
      },
      create: {
        teacherId,
        day1Attendance: d1a,
        day1Task: d1t,
        day1Video: d1v,
        day2Attendance: d2a,
        day2Task: d2t,
        day2Practice: d2p,
        day2Video: d2v,
        day3Attendance: d3a,
        totalPoints,
        subjectTestScore: body.subjectTestScore ? clamp(Number(body.subjectTestScore), 100) : null,
        trainerStageEval: body.trainerStageEval ?? "",
        trainerAttitudeEval: body.trainerAttitudeEval ?? "",
        trainerSocialEval: body.trainerSocialEval ?? "",
        first4WeeksFocus: body.first4WeeksFocus ?? "",
      },
    });

    return NextResponse.json({ preService: updated });
  } catch (err) {
    console.error("PATCH /api/preservice error:", err);
    return NextResponse.json({ error: "更新职前积分失败" }, { status: 500 });
  }
}

/**
 * 批量表格式保存（培训师按天在全班表格里一次性保存）
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !["trainer", "training_ops", "executive"].includes(user.role)) {
      return NextResponse.json({ error: "无权批量保存积分" }, { status: 403 });
    }

    const { rows } = (await req.json()) as {
      rows: Array<Record<string, unknown>>;
    };
    if (!Array.isArray(rows)) {
      return NextResponse.json({ error: "参数格式错误" }, { status: 400 });
    }

    let saved = 0;
    for (const r of rows) {
      const teacherId = String(r.teacherId || "");
      if (!teacherId) continue;
      const existing = await prisma.preServiceScore.findUnique({ where: { teacherId } });
      const d1a = clamp(Number(r.day1Attendance ?? existing?.day1Attendance ?? 5), 5);
      const d1t = clamp(Number(r.day1Task ?? existing?.day1Task ?? 5), 5);
      const d1v = clamp(Number(r.day1Video ?? existing?.day1Video ?? 8), 10);
      const d2a = clamp(Number(r.day2Attendance ?? existing?.day2Attendance ?? 5), 5);
      const d2t = clamp(Number(r.day2Task ?? existing?.day2Task ?? 5), 5);
      const d2p = clamp(Number(r.day2Practice ?? existing?.day2Practice ?? 8), 10);
      const d2v = clamp(Number(r.day2Video ?? existing?.day2Video ?? 8), 10);
      const d3a = clamp(Number(r.day3Attendance ?? existing?.day3Attendance ?? 5), 5);

      const totalPoints = calcPreServiceTotal({
        day1Attendance: d1a,
        day1Task: d1t,
        day1Video: d1v,
        day2Attendance: d2a,
        day2Task: d2t,
        day2Practice: d2p,
        day2Video: d2v,
        day3Attendance: d3a,
      });

      await prisma.preServiceScore.upsert({
        where: { teacherId },
        update: {
          day1Attendance: d1a,
          day1Task: d1t,
          day1Video: d1v,
          day2Attendance: d2a,
          day2Task: d2t,
          day2Practice: d2p,
          day2Video: d2v,
          day3Attendance: d3a,
          totalPoints,
          subjectTestScore:
            r.subjectTestScore !== undefined && r.subjectTestScore !== "" && r.subjectTestScore !== null
              ? clamp(Number(r.subjectTestScore), 100)
              : existing?.subjectTestScore,
          trainerStageEval: r.trainerStageEval !== undefined ? String(r.trainerStageEval) : existing?.trainerStageEval ?? "",
          trainerAttitudeEval: r.trainerAttitudeEval !== undefined ? String(r.trainerAttitudeEval) : existing?.trainerAttitudeEval ?? "",
          trainerSocialEval: r.trainerSocialEval !== undefined ? String(r.trainerSocialEval) : existing?.trainerSocialEval ?? "",
          first4WeeksFocus: r.first4WeeksFocus !== undefined ? String(r.first4WeeksFocus) : existing?.first4WeeksFocus ?? "",
        },
        create: {
          teacherId,
          day1Attendance: d1a,
          day1Task: d1t,
          day1Video: d1v,
          day2Attendance: d2a,
          day2Task: d2t,
          day2Practice: d2p,
          day2Video: d2v,
          day3Attendance: d3a,
          totalPoints,
        },
      });
      saved++;
    }

    return NextResponse.json({ success: true, saved });
  } catch (err) {
    console.error("PUT /api/preservice error:", err);
    return NextResponse.json({ error: "批量保存失败" }, { status: 500 });
  }
}
