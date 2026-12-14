import { examEntry } from "@/lib/exam-entry";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  canAccessTeacher,
  getSessionUser,
  getScopedProjects,
  hideOwnHandoffNotes,
  sanitizeTeacherForRole,
  userHasPermission,
} from "@/lib/auth";
import {
  AdmissionDecision,
  AdmissionGate,
  applyAdmissionGateDecision,
} from "@/lib/admissions";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const showSensitive = userHasPermission(user, "view_sensitive_gpi");

    const [teachers, config] = await Promise.all([
      prisma.teacherProfile.findMany({
        where: {
          stage: {
            in: [
              "职前培训中",
              "二培待分班",
              "待总监审批",
              "待人力核验",
              "待校长终审",
              "待入职",
              "职前淘汰",
            ],
          },
        },
        include: {
          cohort: { include: { template: true } },
          assessment: true,
          preService: true,
          enrollments: {
            include: { cohort: { include: { template: true } } },
            orderBy: { round: "asc" },
          },
          finalExams: { orderBy: [{ round: "desc" }, { createdAt: "desc" }] },
          admissionApprovals: { orderBy: { createdAt: "asc" } },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
    ]);

    const scope = getScopedProjects(user);
    const ready = new Set(teachers.filter(t => t.stage === "职前培训中" &&
      t.finalDecisionStatus === "待定" && !t.pendingTransferProject && examEntry(t).eligible).map(t => t.id));
    const visible = teachers
      .filter((t) => canAccessTeacher(user, t))
      .map((t) =>
        sanitizeTeacherForRole(
          hideOwnHandoffNotes(user, t) as unknown as Record<string, unknown>,
          user.roles,
          user.permissions
        ) as typeof t
      );

    return NextResponse.json({
      trainerQueue: visible.filter(
        (t) => ready.has(t.id)
      ),
      transferConfirmQueue: visible.filter(t =>
        t.pendingTransferProject && (!scope || scope.includes(t.pendingTransferProject))
      ),
      directorQueue: visible.filter((t) => t.stage === "待总监审批"),
      hrQueue: visible.filter((t) => t.stage === "待人力核验"),
      principalQueue: visible.filter((t) => t.stage === "待校长终审"),
      retrainPool: visible.filter((t) => t.stage === "二培待分班"),
      history: visible
        .filter((t) =>
          ["待入职", "职前淘汰", "待总监审批", "待人力核验", "待校长终审"].includes(t.stage)
        )
        .slice(0, 40),
      showSensitive,
      maxRetrainRounds: config?.maxRetrainRounds ?? 1,
    });
  } catch (err) {
    console.error("GET /api/admissions error:", err);
    return NextResponse.json({ error: "加载录用审批工作台失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const gate = String(body.gate || "") as AdmissionGate;
    const decision = String(body.decision || "") as AdmissionDecision;
    const comment = String(body.comment || "");
    const suggestedTransferProject = String(body.suggestedTransferProject || "");
    const finalClassRole = body.finalClassRole ? String(body.finalClassRole) : undefined;
    const hrVerifyNote = body.hrVerifyNote !== undefined ? String(body.hrVerifyNote) : undefined;

    if (!["trainer", "director", "hr", "principal"].includes(gate)) {
      return NextResponse.json({ error: "无效的审批关口 gate" }, { status: 400 });
    }
    if (!["通过", "二培", "不通过", "退回补资料", "核验备注"].includes(decision)) {
      return NextResponse.json({ error: "无效的审批结论" }, { status: 400 });
    }

    const ids: string[] = Array.isArray(body.teacherIds)
      ? body.teacherIds.map((x: unknown) => String(x)).filter(Boolean)
      : body.teacherId
        ? [String(body.teacherId)]
        : [];

    if (ids.length === 0) {
      return NextResponse.json({ error: "请选择需要审批的候选人" }, { status: 400 });
    }

    if (ids.length > 1 && decision !== "通过") {
      return NextResponse.json(
        { error: "「二培」「不通过」「退回补资料」涉及重要决策，请逐人填写理由操作" },
        { status: 400 }
      );
    }

    if (ids.length === 1) {
      const res = await applyAdmissionGateDecision(user, {
        teacherId: ids[0],
        trainingRound:body.trainingRound, cohortId:body.cohortId,
        gate,
        decision,
        comment,
        finalClassRole,
        suggestedTransferProject,
        hrVerifyNote,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status });
      }
      return NextResponse.json({ success: true, teacher: res.teacher, processed: 1 });
    }

    let processed = 0;
    for (const id of ids) {
      const res = await applyAdmissionGateDecision(user, {
        teacherId: id,
        gate,
        decision,
        comment,
        hrVerifyNote,
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: `批量审批在部分候选人中断（已完成 ${processed} 人）：${res.error}`, processed },
          { status: res.status }
        );
      }
      processed++;
    }

    return NextResponse.json({ success: true, processed });
  } catch (err) {
    console.error("POST /api/admissions error:", err);
    return NextResponse.json({ error: "执行录用审批失败" }, { status: 500 });
  }
}
