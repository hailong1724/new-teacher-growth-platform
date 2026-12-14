import { entryInclude, entryError, examEntry } from "@/lib/exam-entry";
import { profileChanges } from "@/lib/career";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ROLES, evaluateFinalExamRule } from "@/lib/domain";
import {
  canAccessTeacher,
  canSuperviseTeacherProject,
  getScopedProjects,
  getSessionUser,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { applyAdmissionGateDecision } from "@/lib/admissions";
import { notifyBusinessEvent } from "@/lib/notifications";

/**
 * POST: 评委独立提交或修改本人当轮打分（同轮同一评委仅保留 1 份记录，拍板后不可改）
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "judge_final_exam")) {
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

    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId }, include: entryInclude });
    if (!teacher) return NextResponse.json({ error: "候选人不存在" }, { status: 404 });
    if (!canAccessTeacher(user, teacher)) {
      return NextResponse.json({ error: "无权对该候选人提交终试评分" }, { status: 403 });
    }
    if (
      teacher.stage !== "职前培训中" ||
      !["待定", "待目标项目确认接收"].includes(teacher.finalDecisionStatus)
    ) {
      return NextResponse.json(
        { error: `该候选人已进入下一环节（${teacher.stage} / ${teacher.finalDecisionStatus}），不可再修改评委打分` },
        { status: 400 }
      );
    }

    if ((body.trainingRound !== undefined && teacher.trainingRound !== body.trainingRound) ||
        (body.cohortId !== undefined && teacher.cohortId !== body.cohortId))
      return NextResponse.json({error:"期次或轮次已变化，请刷新后重试"}, {status:409});
    if (!examEntry(teacher).eligible) return NextResponse.json({ error: entryError }, { status: 400 });
    const rule = evaluateFinalExamRule(teachingContent, teachingForm, teachingState);

    if (!rule.passed && result !== "不通过" && !String(overrideReason || "").trim()) {
      return NextResponse.json(
        { error: "当前三项评级不符合通过标准，若需特批通过/转岗请填写特批理由" },
        { status: 400 }
      );
    }

    const round = teacher.trainingRound || 1;
    const existingJudgeRecord = await prisma.finalExamRecord.findFirst({
      where: { teacherId, judgeName: user.name, round },
    });

    const payload = {
      round,
      drawGroup: drawGroup || teacher.drawGroup || teacher.project || "素养综合组",
      drawOrder: Number(drawOrder) || teacher.drawOrder || 1,
      examRole: examRole || teacher.classRole || "主班",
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
    };

    const record = existingJudgeRecord
      ? await prisma.finalExamRecord.update({
          where: { id: existingJudgeRecord.id },
          data: payload,
        })
      : await prisma.finalExamRecord.create({
          data: {
            teacherId,
            judgeName: user.name,
            ...payload,
          },
        });

    return NextResponse.json(
      { record, rule, updated: Boolean(existingJudgeRecord) },
      { status: existingJudgeRecord ? 200 : 201 }
    );
  } catch (err) {
    console.error("POST /api/final-exam error:", err);
    return NextResponse.json({ error: "提交终试评分失败" }, { status: 500 });
  }
}

/**
 * DELETE: 评委在拍板前删除本人误填评分记录
 */
export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "judge_final_exam")) {
      return NextResponse.json({ error: "无权删除终试评委打分" }, { status: 403 });
    }
    const id = req.nextUrl.searchParams.get("id") || "";
    if (!id) return NextResponse.json({ error: "缺少评分记录 ID" }, { status: 400 });

    const existing = await prisma.finalExamRecord.findUnique({
      where: { id },
      include: { teacher: true },
    });
    if (!existing) return NextResponse.json({ error: "评分记录不存在" }, { status: 404 });

    const isOwner = existing.judgeName === user.name;
    const isAdmin = userHasPermission(user, "approve_preservice_exception");
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "仅本人或师训主管可删除误录评分" }, { status: 403 });
    }
    if (
      existing.round !== existing.teacher.trainingRound ||
      existing.teacher.stage !== "职前培训中" ||
      existing.teacher.finalDecisionStatus !== "待定"
    ) {
      return NextResponse.json({ error: "候选人已拍板进入后续审批，不可删除评分" }, { status: 400 });
    }

    await prisma.finalExamRecord.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/final-exam error:", err);
    return NextResponse.json({ error: "删除终试评分失败" }, { status: 500 });
  }
}

/**
 * PUT: 分组抽签锁定 / 顺位微调 / 开考前重置抽签
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "draw_final_exam")) {
      return NextResponse.json({ error: "无权执行终试抽签或调整顺位" }, { status: 403 });
    }

    const body = await req.json();

    if (body.action === "reset_draw") {
      if (!userHasPermission(user, "approve_preservice_exception")) {
        return NextResponse.json({ error: "仅师训主管/教管经理可重置锁定抽签" }, { status: 403 });
      }
      const cohortId = String(body.cohortId || "").trim();
      if (!cohortId) return NextResponse.json({ error: "请选择期次" }, { status: 400 });

      const candidates = await prisma.teacherProfile.findMany({
        where: { cohortId, stage: "职前培训中" },
        include: { finalExams: true },
      });
      const hasExam = candidates.some((c) =>
        c.finalExams.some((ex) => ex.round === (c.trainingRound || 1))
      );
      if (hasExam) {
        return NextResponse.json(
          { error: "该期次已开始评委打分，不可重置抽签；请使用单个顺位微调" },
          { status: 400 }
        );
      }

      await prisma.teacherProfile.updateMany({
        where: { cohortId, stage: "职前培训中" },
        data: { drawOrder: null },
      });
      await prisma.cohort.update({
        where: { id: cohortId },
        data: { drawLocked: false, drawLockedAt: null },
      });
      await prisma.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary: `重置期次终试抽签锁定（cohortId=${cohortId}，原因：${body.reason || "排考调整"}）`,
        },
      });
      return NextResponse.json({ success: true });
    }

    if (body.action === "adjust_order") {
      const teacherId = String(body.teacherId || "").trim();
      const newOrder = Number(body.drawOrder);
      const newGroup = body.drawGroup ? String(body.drawGroup).trim() : undefined;
      const reason = String(body.reason || "").trim();

      if (!teacherId || !Number.isFinite(newOrder) || newOrder < 1 || !reason) {
        return NextResponse.json(
          { error: "顺位微调需指定有效顺位编号及调整理由" },
          { status: 400 }
        );
      }

      const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId }, include: entryInclude });
      if (!t) return NextResponse.json({ error: "学员不存在" }, { status: 404 });

      if (t.stage !== "职前培训中" || t.pendingTransferProject || !examEntry(t).eligible)
        return NextResponse.json({ error: entryError }, { status: 400 });
      const updated = await prisma.teacherProfile.update({
        where: { id: teacherId },
        data: {
          drawOrder: Math.round(newOrder),
          ...(newGroup ? { drawGroup: newGroup } : {}),
        },
      });

      await prisma.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary: `终试顺位微调：${t.name} 顺位 #${t.drawOrder ?? "-"} → #${updated.drawOrder}（组别：${updated.drawGroup}，原因：${reason}）`,
        },
      });

      return NextResponse.json({ success: true, teacher: updated });
    }

    const { cohortId, drawGroup } = body;
    if (!cohortId) return NextResponse.json({ error: "请选择期次" }, { status: 400 });

    const cohort = await prisma.cohort.findUnique({
      where: { id: cohortId },
      include: { template: true },
    });
    if (!cohort) return NextResponse.json({ error: "期次不存在" }, { status: 404 });
    if (cohort.drawLocked && !drawGroup) {
      return NextResponse.json(
        { error: `该期次已于 ${cohort.drawLockedAt || ""} 完成抽签并锁定，不可重复重抽` },
        { status: 400 }
      );
    }

    const candidates = await prisma.teacherProfile.findMany({
      where: {
        cohortId,
        stage: "职前培训中",
        ...(drawGroup && drawGroup !== "全部" && drawGroup !== "全部组别" ? { drawGroup } : {}),
      },
      include: entryInclude,
    });
    const eligible = candidates.filter(c => !c.pendingTransferProject &&
      c.finalDecisionStatus === "待定" && examEntry(c).eligible);
    if (!eligible.length) return NextResponse.json({error:"没有符合终试资格的待抽签学员"}, {status:400});

    const groupsMap = new Map<string, typeof eligible>();
    for (const c of eligible) {
      const grp = c.drawGroup || c.project || "素养综合组";
      const arr = groupsMap.get(grp) || [];
      arr.push(c);
      groupsMap.set(grp, arr);
    }

    let totalDrawn = 0;
    for (const [, groupList] of groupsMap.entries()) {
      const shuffled = [...groupList];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      for (let i = 0; i < shuffled.length; i++) {
        await prisma.teacherProfile.update({
          where: { id: shuffled[i].id },
          data: { drawOrder: i + 1 },
        });
        totalDrawn++;
      }
    }

    const lockedAt = new Date().toISOString().replace("T", " ").slice(0, 16);
    if (!cohort.drawLocked) {
      await prisma.cohort.update({
        where: { id: cohortId },
        data: { drawLocked: true, drawLockedAt: lockedAt },
      });
    }

    return NextResponse.json({
      success: true,
      count: totalDrawn,
      groups: Array.from(groupsMap.keys()),
      lockedAt,
    });
  } catch (err) {
    console.error("PUT /api/final-exam error:", err);
    return NextResponse.json({ error: "抽签锁定失败" }, { status: 500 });
  }
}

/**
 * PATCH:
 * 1) 偶发跨项目转岗目标项目主管确认接收 / 退回
 * 2) Gate 1 培训师综合拍板（通过 / 二培 / 不通过，或附带建议跨项目转岗）
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const { teacherId, action, decision, finalProject, finalClassRole, note } = body;
    if (!teacherId) {
      return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });
    }

    const existing = await prisma.teacherProfile.findUnique({ where: { id: teacherId }, include: entryInclude });
    if (!existing) return NextResponse.json({ error: "候选人不存在" }, { status: 404 });

    if (action === "accept_transfer" || action === "reject_transfer") {
      if (!userHasPermission(user, "approve_probation")) {
        return NextResponse.json({ error: "仅目标项目主管/经理或管理层可确认跨项目接收" }, { status: 403 });
      }
      if (!existing.pendingTransferProject) {
        return NextResponse.json({ error: "该学员当前无待确认的跨项目转岗请求" }, { status: 400 });
      }
      const targetProjects = getScopedProjects(user);
      const isGlobalMgr = userHasRole(user, "director", "teaching_center_mgr");
      if (
        !isGlobalMgr &&
        targetProjects &&
        !targetProjects.includes(existing.pendingTransferProject)
      ) {
        return NextResponse.json(
          { error: `仅「${existing.pendingTransferProject}」项目主管/经理或管理层可确认接收` },
          { status: 403 }
        );
      }

      if (existing.stage !== "职前培训中") {
        return NextResponse.json({ error: "当前阶段不可处理转岗" }, { status: 409 });
      }
      if (action === "accept_transfer") {
        if (!examEntry(existing).eligible) return NextResponse.json({ error: entryError }, { status: 400 });
        const teacher = await prisma.teacherProfile.update({
          where: { id: teacherId, updatedAt: existing.updatedAt, pendingTransferProject:existing.pendingTransferProject },
          data: {
            careerEvents:profileChanges(existing,user.id,{project:existing.pendingTransferProject},"accept_transfer"),
            project: existing.pendingTransferProject,
            pendingTransferProject: "",
            stage: "待总监审批",
            admissionGate: "director",
            finalDecisionStatus: "通过",
            finalDecisionBy: `${existing.finalDecisionBy || user.name} -> ${user.name}(接收)`,
            finalDecisionNote: [existing.finalDecisionNote, note ? `接收备注:${note}` : ""]
              .filter(Boolean)
              .join("；"),
            finalDecisionAt: new Date().toISOString().slice(0, 10),
          },
        });
        await notifyBusinessEvent({
          eventType: "admission_pending",
          title: `跨项目接收已确认，待总监审批：${existing.name}（→ ${teacher.project}）`,
          body: `${user.name} 已确认接收转入「${teacher.project}」，已进入 Gate 2 总监审批队列`,
          linkUrl: "/admissions",
          severity: "urgent",
          targets: [{ role: "director" }],
        });
        return NextResponse.json({ teacher, accepted: true });
      } else {
        const teacher = await prisma.teacherProfile.update({
          where: { id: teacherId, updatedAt: existing.updatedAt, pendingTransferProject:existing.pendingTransferProject },
          data: {
            stage: "职前培训中",
            admissionGate: "trainer",
            pendingTransferProject: "",
            finalDecisionStatus: "待定",
            finalDecisionNote: [
              existing.finalDecisionNote,
              `目标项目(${existing.pendingTransferProject})未接收:${note || "退回重新定夺"}`,
            ]
              .filter(Boolean)
              .join("；"),
          },
        });
        await notifyBusinessEvent({
          eventType: "cross_transfer",
          title: `跨项目转岗未接收：${existing.name}`,
          body: `${existing.pendingTransferProject} 未接收（${note || "退回原培训师"}），请重新拍板（保留/二培/不通过）`,
          linkUrl: "/final-exam",
          severity: "warning",
          targets: [
            { role: "trainer", project: existing.project },
            { role: "training_lead" },
          ],
        });
        return NextResponse.json({ teacher, accepted: false });
      }
    }

    if (!decision) {
      return NextResponse.json({ error: "缺少终试拍板结论" }, { status: 400 });
    }

    // 兼容旧版「跨项目转岗」和最新「通过 + 附带转岗」
    const normalizedDecision = decision === "跨项目转岗" ? "通过" : decision;
    const suggestedProj =
      decision === "跨项目转岗"
        ? String(finalProject || "")
        : finalProject && finalProject !== existing.project
          ? String(finalProject)
          : "";

    if (!["通过", "二培", "不通过"].includes(normalizedDecision)) {
      return NextResponse.json({ error: "终试拍板仅支持「通过 / 二培 / 不通过」" }, { status: 400 });
    }

    // 如果项目主管旧通道直接点拍板且未给 decide_final_exam，兜底核验
    if (!userHasPermission(user, "decide_final_exam") && !canSuperviseTeacherProject(user, existing)) {
      return NextResponse.json({ error: "无权执行 Gate 1 培训师终试拍板" }, { status: 403 });
    }

    const res = await applyAdmissionGateDecision(user, {
      teacherId,
      gate: "trainer",
      trainingRound:body.trainingRound, cohortId:body.cohortId,
      decision: normalizedDecision as "通过" | "二培" | "不通过",
      comment: String(note || ""),
      finalClassRole,
      suggestedTransferProject: suggestedProj,
    });

    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ teacher: res.teacher });
  } catch (err) {
    console.error("PATCH /api/final-exam error:", err);
    return NextResponse.json({ error: "终试拍板失败" }, { status: 500 });
  }
}
