import { canAssignTrainer, canManageRoster } from "@/lib/preservice-trainer";
import { readDecisionGroups } from "@/lib/final-decision-owner-service";
import { reviewFor } from "@/lib/judge-review";
import { examEntry } from "@/lib/exam-entry";
import { NextRequest, NextResponse } from "next/server";
import { OFFER_WITHDRAWN } from "@/lib/offer-withdrawal";
import { prisma } from "@/lib/prisma";
import {
  buildTeacherWhereForUser,
  canAccessTeacher,
  canTrainTeacherProject,
  getSessionUser,
  getScopedProjects,
  hideOwnHandoffNotes,
  sanitizeTeacherForRole,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import {
  AdmissionDecision,
  AdmissionGate,
  applyAdmissionGateDecision,
  currentHrReview,
} from "@/lib/admissions";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const showSensitive = userHasPermission(user, "view_sensitive_gpi");

    const [teachers, config] = await Promise.all([
      prisma.teacherProfile.findMany({
        where: {
          ...buildTeacherWhereForUser(user),
          stage: {
            in: [
              "职前培训中",
              "二培待分班",
              "待总监审批",
              "待人力核验",
              "待校长终审",
              "待入职",
              OFFER_WITHDRAWN,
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
          admissionApprovals: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
    ]);

    const scope = getScopedProjects(user);
    const ready = new Set(teachers.filter(t => t.stage === "职前培训中" &&
      t.finalDecisionStatus === "待定" && !t.pendingTransferProject && examEntry(t).eligible).map(t => t.id));
    const own = (t: { id: string }) => user.teacherProfileId === t.id && userHasRole(user, "new_teacher");
    const hideEvaluation = <T extends object>(row: T) => ({
      ...row, trainerStageEval: "", trainerAttitudeEval: "", trainerSocialEval: "", first4WeeksFocus: "", focusTagsJson: "[]",
    });
    const visible = teachers
      .filter((t) => canAccessTeacher(user, t))
      .map((t) => {
        const { finalExams, hasCurrentScore, blindReviewLocked } = reviewFor(user, t);
        return sanitizeTeacherForRole(hideOwnHandoffNotes(user, {
          ...t, finalExams, hasCurrentScore, blindReviewLocked,
          ...currentHrReview(t),
          // Keep stage, points and history access, not the internal review packet, even for a mixed account.
          ...(own(t) ? {
            finalExams: [], admissionApprovals: [], assessment: null,
            hrVerifyNote: "", hrVerifiedBy: "", hrVerifiedAt: null, hrReviewId: null, pendingSupplement: null, hrDispute: null,
            transferRequestNote: "", finalDecisionNote: "",
            preService: t.preService ? hideEvaluation(t.preService) : null,
            enrollments: t.enrollments.map(e => ({ ...hideEvaluation(e), overrideReason: "" })),
            specialExamOverrideReason: "",
          } : {}),
        }), user.roles, user.permissions);
      });

    const actionable = visible.filter(t => !own(t));
    const trainerQueue = actionable.filter(t => ready.has(t.id) &&
      (!user.roleProjects || !userHasRole(user,"trainer") || canTrainTeacherProject(user,t) || canManageRoster(user)));
    const canManage = canAssignTrainer(user);
    const gate = trainerQueue.length && (userHasPermission(user,"decide_final_exam") || canManage) ?
      await prisma.$transaction(tx => readDecisionGroups(tx,user,{teacherIds:trainerQueue.map(t => t.id),manage:canManage}),
        {isolationLevel:"Serializable"}) : null;
    const decisions = new Map(gate?.groups.flatMap(g => g.rows.map(row => [row.teacherId,{
      enabled:g.enabled,ownerName:row.ownerName,decisionVersion:row.decisionVersion,
      canDecide:row.canDecide,observedAt:row.observedAt,
    }] as const)));
    const visibleHistory = visible.filter((t) =>
      ["待入职", OFFER_WITHDRAWN, "职前淘汰", "待总监审批", "待人力核验", "待校长终审"].includes(t.stage)
    );
    return NextResponse.json({
      trainerQueue: trainerQueue.map(t => {
        const info = decisions.get(t.id);
        const decisionOwner = info && info.observedAt === t.updatedAt.toISOString() ? info : undefined;
        const canDecide = gate?.storageReady === false
          ? userHasPermission(user,"decide_final_exam") && canTrainTeacherProject(user,t)
          : !!decisionOwner?.canDecide;
        return {...t,decisionOwner,canDecide};
      }),
      transferConfirmQueue: actionable.filter(t =>
        t.stage !== OFFER_WITHDRAWN && t.pendingTransferProject && (!scope || scope.includes(t.pendingTransferProject))
      ),
      directorQueue: actionable.filter((t) => t.stage === "待总监审批"),
      hrQueue: actionable.filter((t) => t.stage === "待人力核验"),
      principalQueue: actionable.filter((t) => t.stage === "待校长终审"),
      retrainPool: actionable.filter((t) => t.stage === "二培待分班"),
      history: visibleHistory.slice(0, 200),
      historyTotal: visibleHistory.length,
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
    const gate = (typeof body.gate === "string" ? body.gate : "") as AdmissionGate;
    const decision = (typeof body.decision === "string" ? body.decision : "") as AdmissionDecision;
    const comment = (typeof body.comment === "string" ? body.comment : "");
    const suggestedTransferProject = String(body.suggestedTransferProject || "");
    const finalClassRole = body.finalClassRole ? String(body.finalClassRole) : undefined;
    const hrVerifyNote = typeof body.hrVerifyNote === "string" ? body.hrVerifyNote : undefined;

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

    const batch = Array.isArray(body.teacherIds);
    if (batch && decision !== "通过") {
      return NextResponse.json(
        { error: "「二培」「不通过」「退回补资料」涉及重要决策，请逐人填写理由操作" },
        { status: 400 }
      );
    }

    const contextFor = (id: string) => ({
      observedAt: body.contexts?.[id] ? body.contexts[id].observedAt : body.observedAt,
      decisionVersion: body.contexts?.[id] ? body.contexts[id].decisionVersion : body.decisionVersion,
      hrReviewId: body.contexts?.[id] ? body.contexts[id].hrReviewId : body.hrReviewId,
      trainingRound: body.contexts?.[id]?.trainingRound ?? body.trainingRound,
      cohortId: body.contexts?.[id] ? body.contexts[id].cohortId : body.cohortId,
    });
    if (!batch) {
      const res = await applyAdmissionGateDecision(user, {
        teacherId: ids[0],
        ...contextFor(ids[0]),
        gate,
        decision,
        comment,
        finalClassRole,
        supplementResolution: body.supplementResolution,
        suggestedTransferProject,
        hrVerifyNote,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status });
      }
      return NextResponse.json({ success: true, teacher: res.teacher, processed: 1 });
    }

    // Preserve the existing stop-at-first-error contract. A one-person array
    // is still a batch; never use it to resolve an open supplement.
    const results: {
      teacherId: string;
      status: "success" | "skipped" | "failed" | "unattempted" | "unknown";
      reason?: string;
    }[] = ids.map(teacherId => ({ teacherId, status: "unattempted" }));
    let processed = 0;
    const seen = new Set<string>();
    for (const item of results) {
      const id = item.teacherId;
      if (seen.has(id)) {
        item.status = "skipped";
        item.reason = "重复选择，本次仅处理一次";
        continue;
      }
      seen.add(id);
      try {
        const res = await applyAdmissionGateDecision(user, {
          teacherId: id, ...contextFor(id), batch: true, gate, decision, comment, hrVerifyNote,
        });
        if (!res.ok) {
          item.status = res.status === 409 ? "skipped" : "failed";
          item.reason = res.error;
          return NextResponse.json(
            { error: `批量审批中断（已完成 ${processed} 人）：${res.error}`, processed, results },
            { status: res.status }
          );
        }
        item.status = "success";
        processed++;
      } catch (err) {
        console.error("POST /api/admissions batch error:", err);
        // The transaction might have committed before a notification failed.
        item.status = "unknown";
        item.reason = "结果未确认，请先核对审批记录";
        return NextResponse.json({ error: item.reason, processed, results }, { status: 500 });
      }
    }
    return NextResponse.json({ success: true, processed, results });
  } catch (err) {
    console.error("POST /api/admissions error:", err);
    return NextResponse.json({ error: "执行录用审批失败" }, { status: 500 });
  }
}
