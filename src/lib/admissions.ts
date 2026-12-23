import { verifyDecisionOwner } from "./final-decision-owner-service";
import { permitsProject } from "./role-projects";
import { retireTrainer } from "./preservice-trainer-service";
import type { Prisma } from "@prisma/client";
import { entryError, examEntry } from "@/lib/exam-entry";
import { hasCurrentScore, missingScore, scoreEvidenceInclude } from "@/lib/final-exam-score";
import { profileChanges, careerEntry } from "./career";
import { businessDate } from "./retention";
import { prisma } from "@/lib/prisma";
import { ROLES } from "@/lib/domain";
import {
  SessionUser,
  canTrainTeacherProject,
  canAccessTeacher,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { deactivateTeacherAccount } from "@/lib/teacher-account";
import { notifyBusinessEvent } from "@/lib/notifications";

export type AdmissionGate = "trainer" | "director" | "hr" | "principal";
export type AdmissionDecision = "通过" | "二培" | "不通过" | "退回补资料" | "核验备注";

const hrDisputePrefix = "补件仍有疑问：";

// Both list and decision reads order events by createdAt, then id. A follow-up
// note updates the review version but does not resolve an outstanding request.
export function currentHrReview(t: {
  trainingRound: number; cohortId: string | null; hrVerifyNote: string; updatedAt: Date;
  enrollments: { id: string; round: number; cohortId: string }[];
  admissionApprovals: {
    id: string; gate: string; round: number; enrollmentId: string | null; decision: string; comment: string;
  }[];
}) {
  const enrollment = t.enrollments.find(e => e.round === t.trainingRound && e.cohortId === t.cohortId);
  const events = t.admissionApprovals.filter(a => a.gate === "hr");
  const current = events.filter(a => a.round === t.trainingRound &&
    (!a.enrollmentId || a.enrollmentId === enrollment?.id));
  const latest = current.at(-1);
  const action = current.findLast(a => a.decision === "退回补资料" || a.decision === "通过");
  // Pre-history legacy files may only have the system marker. Never carry a
  // previous round's review into a later one.
  const legacy = !events.length && t.hrVerifyNote.startsWith("待补资料：");
  return {
    hrReviewId: latest?.id ?? (legacy ? t.updatedAt.toISOString() : null),
    // The submitted HR approval, not the editable summary, is authoritative.
    hrDispute: action?.decision === "通过" && action.comment.startsWith(hrDisputePrefix)
      ? action.comment.slice(hrDisputePrefix.length).trim() || "请核对本轮人力核验说明"
      : null,
    pendingSupplement: action?.decision === "退回补资料" ? action.comment.trim() || "请核对补件记录"
      : legacy ? t.hrVerifyNote : null,
  };
}

export interface GateActionInput {
  teacherId: string;
  trainingRound?: number;
  cohortId?: string | null;
  gate: AdmissionGate;
  decision: AdmissionDecision;
  comment: string;
  finalClassRole?: string;
  suggestedTransferProject?: string;
  hrVerifyNote?: string;
  observedAt?: string;
  decisionVersion?: string;
  hrReviewId?: string | null;
  supplementResolution?: string;
  batch?: boolean;
}

export async function applyAdmissionGateDecision(
  user: SessionUser,
  input: GateActionInput
): Promise<{ ok: true; teacher: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const teacher = await prisma.teacherProfile.findUnique({
    where: { id: input.teacherId },
    include: {
      ...scoreEvidenceInclude,
      enrollments: { select: { ...scoreEvidenceInclude.enrollments.select, id: true } },
      admissionApprovals: {
        where: { gate: "hr" },
        select: { id: true, gate: true, round: true, enrollmentId: true, decision: true, comment: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
  });
  if (!teacher) {
    return { ok: false, status: 404, error: "候选人档案不存在" };
  }

  if (!canAccessTeacher(user, teacher) || (user.teacherProfileId === teacher.id && userHasRole(user, "new_teacher"))) {
    return { ok: false, status: 403, error: "无权审批此候选人" };
  }

  if (input.gate === "hr" ? !["通过", "退回补资料", "核验备注"].includes(input.decision)
    : !["通过", "不通过", "二培"].includes(input.decision)) {
    return { ok: false, status: 400, error: "此审批环节不支持人力核验操作" };
  }
  const stale = {ok:false, status:409, error:"学员状态已变化，请刷新后重试"} as const;
  if ((input.observedAt !== undefined && input.observedAt !== teacher.updatedAt.toISOString()) ||
      (input.trainingRound !== undefined && teacher.trainingRound !== input.trainingRound) ||
      (input.cohortId !== undefined && teacher.cohortId !== input.cohortId)) return stale;

  const config = await prisma.systemConfig.findUnique({ where: { id: "default" } });
  const maxRetrainRounds = config?.maxRetrainRounds ?? 1;
  const currentRound = teacher.trainingRound || 1;
  const today = businessDate();
  const actorRoleLabel = user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/");
  const cleanComment = String(input.comment || "").trim();

  const currentEnrollment = teacher.cohortId
    ? await prisma.preServiceEnrollment.findUnique({
        where: { uniqueKey: `${teacher.id}_${teacher.cohortId}_${currentRound}` },
      })
    : await prisma.preServiceEnrollment.findFirst({
        where: { teacherId: teacher.id, round: currentRound },
        orderBy: { createdAt: "desc" },
      });

  // 四个环节共用推进条件。补资料、备注、二培和否决不受缺评限制。
  const commitDecision = async (decision: AdmissionDecision,
    data: Prisma.TeacherProfileUncheckedUpdateInput, comment = cleanComment, suggestedTransferProject = "") => {
    if (decision === "通过" && !hasCurrentScore(teacher)) {
      return { ok: false, status: 400, error: missingScore } as const;
    }
    return prisma.$transaction(async tx => {
      if (input.gate === "trainer") {
        const error = await verifyDecisionOwner(tx,user,teacher,input);
        if (error) return error;
      }
      // 评分的增删改也锁定同一份档案；并发撤回评分后，旧页面不能继续推进。
      const claim = await tx.teacherProfile.updateMany({
        where: {
          id: teacher.id, stage: teacher.stage, admissionGate: teacher.admissionGate,
          cohortId: teacher.cohortId, trainingRound: currentRound, updatedAt: teacher.updatedAt,
        },
        data: {updatedAt:new Date()},
      });
      if (!claim.count) return stale;
      const approval = await tx.admissionApproval.create({data:{
        teacherId:teacher.id, enrollmentId:currentEnrollment?.id ?? null, round:currentRound,
        gate:input.gate, decision, comment, suggestedTransferProject,
        actorId:user.id, actorName:user.name, actorRole:actorRoleLabel,
      }});
      if (currentEnrollment && (input.gate === "trainer" || decision === "二培" || decision === "不通过")) {
        await tx.preServiceEnrollment.update({ where:{id:currentEnrollment.id}, data:{status:"完成"} });
        if (input.gate === "trainer") await retireTrainer(tx,teacher,user,"本轮职前培训结束",true);
      }
      if (decision === "不通过") await deactivateTeacherAccount(teacher.id, tx);
      const updated = await tx.teacherProfile.update({
        where: { id: teacher.id },
        data: input.gate === "principal" && decision === "通过"
          ? { ...data, careerEvents:{ create:careerEntry(teacher,user.id,approval.id,"录用",today) } }
          : data,
      });
      return { ok: true as const, teacher: updated as Record<string, unknown> };
    });
  };

  // 辅助：进入二培回流池
  const handleRetrain = async (gateLabel: string) => {
    if (currentRound > maxRetrainRounds) {
      return {
        ok: false as const,
        status: 400,
        error: `该学员已完成第 ${currentRound} 轮培养（系统上限二培 ${maxRetrainRounds} 次），本轮仅可执行「通过」或「不通过」`,
      };
    }
    if (!cleanComment) {
      return { ok: false as const, status: 400, error: "选择「二培」必须填写具体薄弱原因与复培建议" };
    }

    const updated = await commitDecision("二培", {
      stage: "二培待分班",
      campStatus: "已确认",
      trainingRound: currentRound + 1,
      specialExamOverride: false,
      specialExamOverrideReason: "",
      cohortId: null,
      drawOrder: null,
      admissionGate: "",
      pendingTransferProject: "",
      finalDecisionStatus: "二培",
      finalDecisionBy: user.name,
      finalDecisionNote: `${gateLabel}建议二培：${cleanComment}`,
      finalDecisionAt: today,
    });
    if (!updated.ok) return updated;

    await notifyBusinessEvent({
      eventType: "admission_retrain",
      title: `进入二培待分班：${teacher.name}（${teacher.project}）`,
      body: `${gateLabel} ${user.name} 意见：二培（${cleanComment}），请师训中心安排第 ${currentRound + 1} 轮分班`,
      linkUrl: "/preservice",
      severity: "warning",
      targets: [
        { role: "training_lead" },
        { role: "training_specialist" },
        { role: "trainer", project: teacher.project },
        { role: "teaching_center_mgr" },
      ],
      webhookLines: [
        `候选人：${teacher.name}（${teacher.project} · 第${currentRound}轮）`,
        `审批关口：${gateLabel}（${user.name}）→ 二培待分班`,
        `改进说明：${cleanComment}`,
      ],
    });

    return updated;
  };

  // 辅助：一票否决淘汰
  const handleReject = async (gateLabel: string) => {
    if (!cleanComment) {
      return { ok: false as const, status: 400, error: "选择「不通过」必须填写原因" };
    }

    const updated = await commitDecision("不通过", {
      stage: "职前淘汰",
      admissionGate: "rejected",
      pendingTransferProject: "",
      finalDecisionStatus: "不通过",
      finalDecisionBy: user.name,
      finalDecisionNote: `${gateLabel}否决：${cleanComment}`,
      finalDecisionAt: today,
    });
    if (!updated.ok) return updated;

    await notifyBusinessEvent({
      eventType: "admission_pending",
      title: `审批未通过：${teacher.name}（${teacher.project}）`,
      body: `${gateLabel} ${user.name} 否决（${cleanComment}），已归档至职前淘汰并停用账号`,
      linkUrl: `/teachers/${teacher.id}`,
      severity: "warning",
      targets: [
        { role: "training_lead" },
        { role: "trainer", project: teacher.project },
        { role: "hr_lead" },
        { role: "teaching_center_mgr" },
      ],
      skipWebhook: true,
    });

    return updated;
  };

  // Gate 1：培训师终试初判
  if (input.gate === "trainer") {
    if (!userHasPermission(user, "decide_final_exam") || !canTrainTeacherProject(user, teacher) ||
        !permitsProject(user,"decide_final_exam",teacher.project)) {
      return { ok: false, status: 403, error: "无权对该项目的候选人执行培训师终试初判" };
    }
    if (teacher.stage !== "职前培训中") {
      return { ok: false, status: 400, error: `当前阶段为「${teacher.stage}」，不可执行终试初判` };
    }
    if (teacher.pendingTransferProject || teacher.finalDecisionStatus !== "待定") return stale;
    if (!examEntry(teacher).eligible) return { ok: false, status: 400, error: entryError };
    if (input.decision === "二培") return handleRetrain("培训师终试");
    if (input.decision === "不通过") return handleReject("培训师终试");
    if (!cleanComment) {
      return { ok: false, status: 400, error: "培训师终试通过必须填写综合评价" };
    }

    const transferTarget = String(input.suggestedTransferProject || "").trim();
    const isCrossTransfer = Boolean(transferTarget && transferTarget !== teacher.project);

    if (isCrossTransfer) {
      const updated = await commitDecision("通过", {
        finalDecisionStatus: "待目标项目确认接收",
        pendingTransferProject: transferTarget,
        transferRequestedBy: user.name,
        transferRequestNote: cleanComment,
        finalDecisionBy: user.name,
        finalDecisionNote: cleanComment,
        finalDecisionAt: today,
        ...(input.finalClassRole ? { classRole: input.finalClassRole, careerEvents:profileChanges(teacher,user.id,{classRole:input.finalClassRole},"admission") } : {}),
      }, cleanComment, transferTarget);
      if (!updated.ok) return updated;
      await notifyBusinessEvent({
        eventType: "cross_transfer",
        title: `跨项目转岗待接收：${teacher.name}（${teacher.project} → ${transferTarget}）`,
        body: `培训师 ${user.name} 评价通过并建议转岗至「${transferTarget}」，请目标项目主管确认接收后进入总监审批`,
        linkUrl: "/admissions",
        severity: "warning",
        targets: [
          { role: "project_supervisor", project: transferTarget },
          { role: "project_manager", project: transferTarget },
          { role: "teaching_center_mgr" },
        ],
      });
      return updated;
    }

    const updated = await commitDecision("通过", {
      stage: "待总监审批",
      admissionGate: "director",
      finalDecisionStatus: "通过",
      pendingTransferProject: "",
      finalDecisionBy: user.name,
      finalDecisionNote: cleanComment,
      finalDecisionAt: today,
      ...(input.finalClassRole ? { classRole: input.finalClassRole, careerEvents:profileChanges(teacher,user.id,{classRole:input.finalClassRole},"admission") } : {}),
    });
    if (!updated.ok) return updated;

    await notifyBusinessEvent({
      eventType: "admission_pending",
      title: `待总监审批：${teacher.name}（${teacher.project}）`,
      body: `培训师 ${user.name} 终试初判通过（${cleanComment}），请部门总监审批`,
      linkUrl: "/admissions",
      severity: "urgent",
      targets: [{ role: "director" }],
      webhookLines: [
        `候选人：${teacher.name}（${teacher.project} · 第${currentRound}轮）`,
        `Gate 1 培训师（${user.name}）：通过 · ${cleanComment}`,
        "请总监前往「录用审批工作台」完成审批",
      ],
    });

    return updated;
  }

  // Gate 2：总监审批（裴维森）
  if (input.gate === "director") {
    if (!userHasPermission(user, "approve_admission_director")) {
      return { ok: false, status: 403, error: "无权执行部门总监录用审批" };
    }
    if (teacher.stage !== "待总监审批") {
      return { ok: false, status: 400, error: `当前阶段为「${teacher.stage}」，不在待总监审批状态` };
    }
    if (input.decision === "二培") return handleRetrain("总监审批");
    if (input.decision === "不通过") return handleReject("总监审批");

    const commentText = cleanComment || "总监审批通过";
    const updated = await commitDecision("通过", {
      stage: "待人力核验", admissionGate: "hr",
    }, commentText);
    if (!updated.ok) return updated;

    await notifyBusinessEvent({
      eventType: "admission_pending",
      title: `待人力核验提交校长：${teacher.name}（${teacher.project}）`,
      body: `总监 ${user.name} 已审批通过，请人力团队核验待入职资料后提交校长终审`,
      linkUrl: "/admissions",
      severity: "warning",
      targets: [{ role: "hr_lead" }, { role: "hr_specialist" }],
      webhookLines: [
        `候选人：${teacher.name}（${teacher.project}）`,
        `Gate 2 总监（${user.name}）：通过 · ${commentText}`,
        "请人力招聘团队核验后提交校长终审",
      ],
    });

    return updated;
  }

  // Gate 3：人力核验（韩芷晴辅助核验备注，王欣蕊主责提交校长；不设一票否决）
  if (input.gate === "hr") {
    if (teacher.stage !== "待人力核验") {
      return { ok: false, status: 400, error: `当前阶段为「${teacher.stage}」，不在待人力核验状态` };
    }
    if (input.decision === "不通过" || input.decision === "二培") {
      return {
        ok: false,
        status: 400,
        error: "人力核验不能直接决定录用结果，若资料或背调存疑请标记「退回补资料」或备注提交校长裁定",
      };
    }

    const review = currentHrReview(teacher);
    if (input.hrReviewId !== undefined && input.hrReviewId !== review.hrReviewId) return stale;
    const verifyNote = String(input.hrVerifyNote ?? cleanComment).trim();
    const nowTime = new Date().toISOString().slice(0, 16).replace("T", " ");

    if (input.decision === "核验备注") {
      if (!userHasPermission(user, "manage_teachers")) {
        return { ok: false, status: 403, error: "无权记录人力核验备注" };
      }
      if (!verifyNote) {
        return { ok: false, status: 400, error: "请填写人力核验情况或背调/材料核对备注" };
      }
      if (review.pendingSupplement && !teacher.admissionApprovals.length) {
        return { ok: false, status: 409, error: "旧档只有待补说明，请先用「标记补资料」核对原记录，或单独处理补件" };
      }
      const updated = await commitDecision("核验备注", {
        hrVerifiedBy: user.name, hrVerifiedAt: nowTime, hrVerifyNote: verifyNote,
      }, verifyNote);
      return updated;
    }

    if (input.decision === "退回补资料") {
      if (!userHasPermission(user, "manage_teachers")) {
        return { ok: false, status: 403, error: "无权记录人力核验情况" };
      }
      if (!verifyNote) {
        return { ok: false, status: 400, error: "请说明需要补充或核实的资料内容" };
      }
      const updated = await commitDecision("退回补资料", {
        hrVerifiedBy: user.name, hrVerifiedAt: nowTime, hrVerifyNote: "待补资料：" + verifyNote,
      }, verifyNote);
      return updated;
    }

    // 提交至校长（需 submit_admission_hr，专员可调用 verify_only 或由主管点提交）
    if (!userHasPermission(user, "submit_admission_hr") && !userHasRole(user, "director")) {
      return { ok: false, status: 403, error: "需人力招聘主管（王欣蕊）核验后提交校长终审" };
    }

    if (review.pendingSupplement) {
      if (input.batch || input.hrReviewId !== review.hrReviewId) {
        return { ok: false, status: 409, error: "本轮仍有待补资料，请刷新后单独核验并填写处理说明" };
      }
      if (!["已补齐", "仍有疑问"].includes(input.supplementResolution ?? "") || !verifyNote) {
        return { ok: false, status: 400, error: "请选择已补齐或仍有疑问，并填写本次核验说明" };
      }
    } else if (input.supplementResolution || (review.hrReviewId && input.hrReviewId !== review.hrReviewId)) {
      return stale;
    }
    const finalNote = review.pendingSupplement
      ? (input.supplementResolution === "仍有疑问" ? hrDisputePrefix : "补件已补齐：") + verifyNote
      : verifyNote || (review.hrReviewId && teacher.hrVerifyNote) || "";
    const updated = await commitDecision("通过", {
      stage: "待校长终审", admissionGate: "principal",
      hrVerifiedBy: user.name, hrVerifiedAt: nowTime, hrVerifyNote: finalNote,
    }, finalNote);
    if (!updated.ok) return updated;

    await notifyBusinessEvent({
      eventType: "admission_pending",
      title: `待校长终审确认：${teacher.name}（${teacher.project}）`,
      body: input.supplementResolution === "仍有疑问"
        ? "补件仍有疑问，请校长查看人力核验说明后裁定"
        : `人力 ${user.name} 已核验待入职资料，请校长做最终录用确认`,
      linkUrl: "/admissions",
      severity: "urgent",
      targets: [{ role: "principal" }],
      webhookLines: [
        `候选人：${teacher.name}（${teacher.project} · ${teacher.targetCampus || "待定校区"}）`,
        input.supplementResolution === "仍有疑问" ? "补件仍有疑问，请在录用审批中查看" : "人力核验意见已提交",
        "请校长前往「录用审批工作台」最终确认",
      ],
    });

    return updated;
  }

  // Gate 4：校长终审确认（毛成轶）
  if (input.gate === "principal") {
    if (!userHasPermission(user, "approve_admission_principal")) {
      return { ok: false, status: 403, error: "无权执行校长终审确认" };
    }
    if (teacher.stage !== "待校长终审") {
      return { ok: false, status: 400, error: `当前阶段为「${teacher.stage}」，不在待校长终审状态` };
    }
    const review = currentHrReview(teacher);
    if (review.hrDispute) {
      if (input.batch) return { ok: false, status: 409, error: "本轮人力核验仍有疑问，请单独打开候选人并裁定" };
      if (input.hrReviewId !== review.hrReviewId) {
        return { ok: false, status: 409, error: "请刷新并查看最新人力核验说明，再作裁定" };
      }
      if (!cleanComment) {
        return { ok: false, status: 400, error: "请填写对人力核验疑问的裁定说明" };
      }
    }
    if (input.decision === "二培") return handleRetrain("校长终审");
    if (input.decision === "不通过") return handleReject("校长终审");

    const commentText = cleanComment || "校长最终审批通过，准予入职";
    const updated = await commitDecision("通过", {
      stage: "待入职", admissionGate: "approved", poolExitDate: today,
    }, commentText);
    if (!updated.ok) return updated;

    await notifyBusinessEvent({
      eventType: "admission_pending",
      title: `录用审批全线通过：${teacher.name}（${teacher.project}）`,
      body: `校长 ${user.name} 已终审确认通过，可办理入职并分配带教导师`,
      linkUrl: `/teachers/${teacher.id}`,
      severity: "info",
      targets: [
        { role: "hr_lead" },
        { role: "hr_specialist" },
        { role: "mentor_supervisor" },
        { role: "project_supervisor", project: teacher.project },
        { role: "project_manager", project: teacher.project },
        { role: "teaching_center_mgr" },
      ],
      webhookLines: [
        `新师 ${teacher.name}（${teacher.project} · ${teacher.targetCampus || "待定校区"}）四级审批全部通过`,
        `Gate 4 校长（${user.name}）：通过`,
        "请人力办理入职并由导师主管匹配直属带教导师",
      ],
    });

    return updated;
  }

  return { ok: false, status: 400, error: "未知的审批关口" };
}
