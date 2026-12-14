import type { Prisma } from "@prisma/client";
import { entryInclude, entryError, examEntry } from "@/lib/exam-entry";
import { profileChanges, careerEntry } from "./career";
import { businessDate } from "./retention";
import { prisma } from "@/lib/prisma";
import { ROLES } from "@/lib/domain";
import {
  SessionUser,
  canTrainTeacherProject,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { deactivateTeacherAccount } from "@/lib/teacher-account";
import { notifyBusinessEvent } from "@/lib/notifications";

export type AdmissionGate = "trainer" | "director" | "hr" | "principal";
export type AdmissionDecision = "通过" | "二培" | "不通过" | "退回补资料" | "核验备注";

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
}

export async function applyAdmissionGateDecision(
  user: SessionUser,
  input: GateActionInput
): Promise<{ ok: true; teacher: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const teacher = await prisma.teacherProfile.findUnique({
    where: { id: input.teacherId },
    include: entryInclude,
  });
  if (!teacher) {
    return { ok: false, status: 404, error: "候选人档案不存在" };
  }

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

  // 同时提交本轮结论、报名状态和档案，过期操作不产生孤立审批记录。
  const commitDecision = async (decision: "通过" | "二培" | "不通过",
    data: Prisma.TeacherProfileUncheckedUpdateInput, suggestedTransferProject = "") => {
    return prisma.$transaction(async tx => {
      const claim = await tx.teacherProfile.updateMany({
        where: {id:teacher.id, stage:teacher.stage, trainingRound:currentRound, updatedAt:teacher.updatedAt},
        data: {updatedAt:new Date()},
      });
      if (!claim.count) return null;
      await tx.admissionApproval.create({data:{
        teacherId:teacher.id, enrollmentId:currentEnrollment?.id ?? null, round:currentRound,
        gate:input.gate, decision, comment:cleanComment, suggestedTransferProject,
        actorId:user.id, actorName:user.name, actorRole:actorRoleLabel,
      }});
      if (currentEnrollment) await tx.preServiceEnrollment.update({
        where:{id:currentEnrollment.id}, data:{status:"完成"},
      });
      if (decision === "不通过") await deactivateTeacherAccount(teacher.id, tx);
      return tx.teacherProfile.update({where:{id:teacher.id},data});
    });
  };
  const stale = {ok:false, status:409, error:"学员状态已变化，请刷新后重试"} as const;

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
    if (!updated) return stale;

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

    return { ok: true as const, teacher: updated as unknown as Record<string, unknown> };
  };

  // 辅助：一票否决淘汰
  const handleReject = async (gateLabel: string) => {
    if (!cleanComment) {
      return { ok: false as const, status: 400, error: "一票否决「不通过」必须填写否决评价理由" };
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
    if (!updated) return stale;

    await notifyBusinessEvent({
      eventType: "admission_pending",
      title: `一票否决未通过：${teacher.name}（${teacher.project}）`,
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

    return { ok: true as const, teacher: updated as unknown as Record<string, unknown> };
  };

  // Gate 1：培训师终试拍板
  if (input.gate === "trainer") {
    if (!userHasPermission(user, "decide_final_exam") || !canTrainTeacherProject(user, teacher)) {
      return { ok: false, status: 403, error: "无权对该项目的候选人执行培训师终试拍板" };
    }
    if (teacher.stage !== "职前培训中") {
      return { ok: false, status: 400, error: `当前阶段为「${teacher.stage}」，不可执行终试拍板` };
    }
    if ((input.trainingRound !== undefined && teacher.trainingRound !== input.trainingRound) ||
        (input.cohortId !== undefined && teacher.cohortId !== input.cohortId) ||
        teacher.pendingTransferProject || teacher.finalDecisionStatus !== "待定") {
      return { ok: false, status: 409, error: "终试状态已变化，请刷新后重试" };
    }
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
      }, transferTarget);
      if (!updated) return stale;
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
      return { ok: true, teacher: updated as unknown as Record<string, unknown> };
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
    if (!updated) return stale;

    await notifyBusinessEvent({
      eventType: "admission_pending",
      title: `待总监审批：${teacher.name}（${teacher.project}）`,
      body: `培训师 ${user.name} 终试拍板通过（${cleanComment}），请总监裴维森二道把关`,
      linkUrl: "/admissions",
      severity: "urgent",
      targets: [{ role: "director" }],
      webhookLines: [
        `候选人：${teacher.name}（${teacher.project} · 第${currentRound}轮）`,
        `Gate 1 培训师（${user.name}）：通过 · ${cleanComment}`,
        "请总监前往「录用审批工作台」完成审批",
      ],
    });

    return { ok: true, teacher: updated as unknown as Record<string, unknown> };
  }

  // Gate 2：总监审批（裴维森）
  if (input.gate === "director") {
    if (!userHasPermission(user, "approve_admission_director")) {
      return { ok: false, status: 403, error: "无权执行 Gate 2 总监录用审批" };
    }
    if (teacher.stage !== "待总监审批") {
      return { ok: false, status: 400, error: `当前阶段为「${teacher.stage}」，不在待总监审批状态` };
    }
    if (input.decision === "二培") return handleRetrain("总监审批");
    if (input.decision === "不通过") return handleReject("总监审批");

    const commentText = cleanComment || "总监审批通过";
    await prisma.admissionApproval.create({
      data: {
        teacherId: teacher.id,
        enrollmentId: currentEnrollment?.id ?? null,
        round: currentRound,
        gate: "director",
        decision: "通过",
        comment: commentText,
        actorId: user.id,
        actorName: user.name,
        actorRole: actorRoleLabel,
      },
    });

    const updated = await prisma.teacherProfile.update({
      where: { id: teacher.id },
      data: {
        stage: "待人力核验",
        admissionGate: "hr",
      },
    });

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

    return { ok: true, teacher: updated as unknown as Record<string, unknown> };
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
        error: "人力核验阶段不设一票否决，若资料或背调存疑请标记「退回补资料」或备注提交校长裁定",
      };
    }

    const verifyNote = String(input.hrVerifyNote ?? cleanComment).trim();
    const nowTime = new Date().toISOString().slice(0, 16).replace("T", " ");

    if (input.decision === "核验备注") {
      if (!userHasPermission(user, "manage_teachers")) {
        return { ok: false, status: 403, error: "无权记录人力核验备注" };
      }
      if (!verifyNote) {
        return { ok: false, status: 400, error: "请填写人力核验情况或背调/材料核对备注" };
      }
      await prisma.admissionApproval.create({
        data: {
          teacherId: teacher.id,
          enrollmentId: currentEnrollment?.id ?? null,
          round: currentRound,
          gate: "hr",
          decision: "核验备注",
          comment: verifyNote,
          actorId: user.id,
          actorName: user.name,
          actorRole: actorRoleLabel,
        },
      });
      const updated = await prisma.teacherProfile.update({
        where: { id: teacher.id },
        data: {
          hrVerifiedBy: user.name,
          hrVerifiedAt: nowTime,
          hrVerifyNote: verifyNote,
        },
      });
      return { ok: true, teacher: updated as unknown as Record<string, unknown> };
    }

    if (input.decision === "退回补资料") {
      if (!userHasPermission(user, "manage_teachers")) {
        return { ok: false, status: 403, error: "无权记录人力核验情况" };
      }
      if (!verifyNote) {
        return { ok: false, status: 400, error: "请说明需要补充或核实的资料内容" };
      }
      await prisma.admissionApproval.create({
        data: {
          teacherId: teacher.id,
          enrollmentId: currentEnrollment?.id ?? null,
          round: currentRound,
          gate: "hr",
          decision: "退回补资料",
          comment: verifyNote,
          actorId: user.id,
          actorName: user.name,
          actorRole: actorRoleLabel,
        },
      });
      const updated = await prisma.teacherProfile.update({
        where: { id: teacher.id },
        data: {
          hrVerifiedBy: user.name,
          hrVerifiedAt: nowTime,
          hrVerifyNote: `待补资料：${verifyNote}`,
        },
      });
      return { ok: true, teacher: updated as unknown as Record<string, unknown> };
    }

    // 提交至校长（需 submit_admission_hr，专员可调用 verify_only 或由主管点提交）
    if (!userHasPermission(user, "submit_admission_hr") && !userHasRole(user, "director")) {
      return { ok: false, status: 403, error: "需人力招聘主管（王欣蕊）核验后提交校长终审" };
    }

    const finalNote = verifyNote || teacher.hrVerifyNote || "入职基础档案、教资与意向校区核验完整";
    await prisma.admissionApproval.create({
      data: {
        teacherId: teacher.id,
        enrollmentId: currentEnrollment?.id ?? null,
        round: currentRound,
        gate: "hr",
        decision: "通过",
        comment: finalNote,
        actorId: user.id,
        actorName: user.name,
        actorRole: actorRoleLabel,
      },
    });

    const updated = await prisma.teacherProfile.update({
      where: { id: teacher.id },
      data: {
        stage: "待校长终审",
        admissionGate: "principal",
        hrVerifiedBy: user.name,
        hrVerifiedAt: nowTime,
        hrVerifyNote: finalNote,
      },
    });

    await notifyBusinessEvent({
      eventType: "admission_pending",
      title: `待校长终审确认：${teacher.name}（${teacher.project}）`,
      body: `人力 ${user.name} 已核验待入职资料，请校长毛成轶做最终录用确认`,
      linkUrl: "/admissions",
      severity: "urgent",
      targets: [{ role: "principal" }],
      webhookLines: [
        `候选人：${teacher.name}（${teacher.project} · ${teacher.targetCampus || "待定校区"}）`,
        `Gate 3 人力核验（${user.name}）：${finalNote}`,
        "请校长毛成轶前往「录用审批工作台」最终确认",
      ],
    });

    return { ok: true, teacher: updated as unknown as Record<string, unknown> };
  }

  // Gate 4：校长终审确认（毛成轶）
  if (input.gate === "principal") {
    if (!userHasPermission(user, "approve_admission_principal")) {
      return { ok: false, status: 403, error: "无权执行 Gate 4 校长终审确认" };
    }
    if (teacher.stage !== "待校长终审") {
      return { ok: false, status: 400, error: `当前阶段为「${teacher.stage}」，不在待校长终审状态` };
    }
    if (input.decision === "二培") return handleRetrain("校长终审");
    if (input.decision === "不通过") return handleReject("校长终审");

    const commentText = cleanComment || "校长最终审批通过，准予入职";
    const updated = await prisma.$transaction(async tx => {
      const approval = await tx.admissionApproval.create({
        data: {
          teacherId: teacher.id,
          enrollmentId: currentEnrollment?.id ?? null,
          round: currentRound,
          gate: "principal",
          decision: "通过",
          comment: commentText,
          actorId: user.id,
          actorName: user.name,
          actorRole: actorRoleLabel,
        },
      });

      return tx.teacherProfile.update({
        where: { id: teacher.id, stage:teacher.stage, admissionGate:teacher.admissionGate, updatedAt:teacher.updatedAt },
        data: {
          stage: "待入职",
          admissionGate: "approved",
          poolExitDate: today,
          careerEvents:{ create:careerEntry(teacher,user.id,approval.id,"录用",today) },
        },
      });
    });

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

    return { ok: true, teacher: updated as unknown as Record<string, unknown> };
  }

  return { ok: false, status: 400, error: "未知的审批关口" };
}
