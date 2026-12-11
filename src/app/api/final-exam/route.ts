import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { evaluateFinalExamRule } from "@/lib/domain";
import { getSessionUser, userHasPermission } from "@/lib/auth";

/**
 * POST: 评委独立提交打分（强制绑定当前登录人，不自动推进最终状态；违例必须填特批理由）
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !["trainer", "training_ops", "project_supervisor", "mentor_supervisor", "executive"].includes(user.role)) {
      return NextResponse.json({ error: "无权提交终试评委打分" }, { status: 403 });
    }

    const body = await req.json();
    const {
      teacherId,
      drawGroup,
      drawOrder,
      examRole,
      teachingContent,
      teachingForm,
      teachingState,
      grade,
      result,
      transferProject,
      overrideReason,
      strengths,
      improvements,
    } = body;

    if (!teacherId) return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });

    const rule = evaluateFinalExamRule(teachingContent, teachingForm, teachingState);

    // 规则防呆：不符合通过标准但评委选了通过/转岗，必须填写特批理由
    if (!rule.passed && result !== "不通过" && !String(overrideReason || "").trim()) {
      return NextResponse.json(
        { error: "当前三项评级不符合通过标准，若需特批通过/转岗请填写特批理由" },
        { status: 400 }
      );
    }

    const record = await prisma.finalExamRecord.create({
      data: {
        teacherId,
        drawGroup: drawGroup || "素养综合组",
        drawOrder: Number(drawOrder) || 1,
        judgeName: user.name, // 强制使用当前登录评委姓名
        examRole: examRole || "主班",
        teachingContent,
        teachingForm,
        teachingState,
        rulePassed: rule.passed,
        grade: grade || (rule.passed ? "B+" : "C"),
        result: result || (rule.passed ? "通过" : "不通过"),
        transferProject: result === "跨项目转岗推荐" ? transferProject || null : null,
        overrideReason: String(overrideReason || "").trim(),
        strengths: strengths || "",
        improvements: improvements || "",
      },
    });

    return NextResponse.json({ record, rule }, { status: 201 });
  } catch (err) {
    console.error("POST /api/final-exam error:", err);
    return NextResponse.json({ error: "提交终试评分失败" }, { status: 500 });
  }
}

/**
 * PUT: 对指定期次执行一次性抽签并锁定（已锁定则禁止重抽）
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !["training_ops", "executive"].includes(user.role)) {
      return NextResponse.json({ error: "仅师训运营可执行终试抽签" }, { status: 403 });
    }

    const { cohortId } = await req.json();
    if (!cohortId) return NextResponse.json({ error: "请选择期次" }, { status: 400 });

    const cohort = await prisma.cohort.findUnique({ where: { id: cohortId } });
    if (!cohort) return NextResponse.json({ error: "期次不存在" }, { status: 404 });
    if (cohort.drawLocked) {
      return NextResponse.json(
        { error: `该期次已于 ${cohort.drawLockedAt || ""} 完成抽签并锁定，不可重复重抽` },
        { status: 400 }
      );
    }

    const candidates = await prisma.teacherProfile.findMany({
      where: { cohortId },
      include: { preService: true },
    });
    const eligible = candidates.filter(
      (c) => (c.preService?.totalPoints ?? 0) >= cohort.pointsThreshold
    );

    // Fisher-Yates shuffle once and persist
    const shuffled = [...eligible];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    for (let i = 0; i < shuffled.length; i++) {
      await prisma.teacherProfile.update({
        where: { id: shuffled[i].id },
        data: { drawOrder: i + 1 },
      });
    }

    const lockedAt = new Date().toISOString().replace("T", " ").slice(0, 16);
    await prisma.cohort.update({
      where: { id: cohortId },
      data: { drawLocked: true, drawLockedAt: lockedAt },
    });

    return NextResponse.json({ success: true, count: shuffled.length, lockedAt });
  } catch (err) {
    console.error("PUT /api/final-exam error:", err);
    return NextResponse.json({ error: "抽签锁定失败" }, { status: 500 });
  }
}

/**
 * PATCH: 汇总多评委意见后由师训/项目主管/导师主管综合拍板定岗与转岗
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "approve_probation")) {
      return NextResponse.json({ error: "无权综合拍板终试结论" }, { status: 403 });
    }

    const { teacherId, decision, finalProject, finalClassRole, note } = await req.json();
    if (!teacherId || !decision) {
      return NextResponse.json({ error: "缺少必填字段" }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {
      finalDecisionStatus: decision,
      finalDecisionBy: user.name,
      finalDecisionNote: note || "",
      finalDecisionAt: new Date().toISOString().slice(0, 10),
    };

    if (decision === "通过") {
      updateData.stage = "待入职";
      updateData.poolExitDate = new Date().toISOString().slice(0, 10);
      if (finalClassRole) updateData.classRole = finalClassRole;
    } else if (decision === "跨项目转岗") {
      updateData.stage = "待入职";
      updateData.poolExitDate = new Date().toISOString().slice(0, 10);
      if (finalProject) updateData.project = finalProject;
      if (finalClassRole) updateData.classRole = finalClassRole;
    } else if (decision === "不通过") {
      updateData.stage = "职前淘汰";
    }

    const teacher = await prisma.teacherProfile.update({
      where: { id: teacherId },
      data: updateData,
    });

    return NextResponse.json({ teacher });
  } catch (err) {
    console.error("PATCH /api/final-exam error:", err);
    return NextResponse.json({ error: "综合拍板失败" }, { status: 500 });
  }
}
