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
import { notifyBusinessEvent } from "@/lib/notifications";

/**
 * POST: 评委独立提交或修改本人打分（同一评委仅保留 1 份记录，拍板后不可再改）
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

    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
    if (!teacher) return NextResponse.json({ error: "候选人不存在" }, { status: 404 });
    if (!canAccessTeacher(user, teacher)) {
      return NextResponse.json({ error: "无权对该候选人提交终试评分" }, { status: 403 });
    }
    if (!["待定", "待目标项目确认接收"].includes(teacher.finalDecisionStatus)) {
      return NextResponse.json(
        { error: `该候选人已综合拍板（${teacher.finalDecisionStatus}），不可再修改评委打分` },
        { status: 400 }
      );
    }

    const rule = evaluateFinalExamRule(teachingContent, teachingForm, teachingState);

    if (!rule.passed && result !== "不通过" && !String(overrideReason || "").trim()) {
      return NextResponse.json(
        { error: "当前三项评级不符合通过标准，若需特批通过/转岗请填写特批理由" },
        { status: 400 }
      );
    }

    const existingJudgeRecord = await prisma.finalExamRecord.findFirst({
      where: { teacherId, judgeName: user.name },
    });

    const payload = {
      drawGroup: drawGroup || teacher.drawGroup || "素养综合组",
      drawOrder: Number(drawOrder) || teacher.drawOrder || 1,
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
 * PUT: 按考场/项目组（drawGroup）分组抽签并锁定；锁定后支持师训留痕微调顺位或组别
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "draw_final_exam")) {
      return NextResponse.json({ error: "无权执行终试抽签或调整顺位" }, { status: 403 });
    }

    const body = await req.json();

    // 锁定后欠缺考/替补顺位微调（必须留痕）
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

      const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!t) return NextResponse.json({ error: "学员不存在" }, { status: 404 });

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

    const cohort = await prisma.cohort.findUnique({ where: { id: cohortId } });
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
        ...(drawGroup && drawGroup !== "全部" ? { drawGroup } : {}),
      },
      include: { preService: true },
    });
    const eligible = candidates.filter(
      (c) =>
        (c.preService?.totalPoints ?? 0) >= cohort.pointsThreshold ||
        c.specialExamOverride === true
    );

    // 按 drawGroup 分组独立洗牌排 #1..#N
    const groupsMap = new Map<string, typeof eligible>();
    for (const c of eligible) {
      const grp = c.drawGroup || "素养综合组";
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
 * PATCH: 汇总多评委意见后综合拍板，或目标项目主管接收/拒绝跨项目转岗
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "approve_probation")) {
      return NextResponse.json({ error: "无权综合拍板或接收转岗" }, { status: 403 });
    }

    const body = await req.json();
    const { teacherId, action, decision, finalProject, finalClassRole, note } = body;
    if (!teacherId) {
      return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });
    }

    const existing = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
    if (!existing) return NextResponse.json({ error: "候选人不存在" }, { status: 404 });

    // 目标项目主管接收/拒绝跨项目转岗
    if (action === "accept_transfer" || action === "reject_transfer") {
      if (!existing.pendingTransferProject) {
        return NextResponse.json({ error: "该学员当前无待确认的跨项目转岗请求" }, { status: 400 });
      }
      const targetProjects = getScopedProjects(user);
      const isExec = userHasRole(user, "executive");
      if (
        !isExec &&
        targetProjects &&
        !targetProjects.includes(existing.pendingTransferProject)
      ) {
        return NextResponse.json(
          { error: `仅「${existing.pendingTransferProject}」项目主管或管理者可确认接收` },
          { status: 403 }
        );
      }

      if (action === "accept_transfer") {
        const teacher = await prisma.teacherProfile.update({
          where: { id: teacherId },
          data: {
            project: existing.pendingTransferProject,
            pendingTransferProject: "",
            stage: "待入职",
            poolExitDate: new Date().toISOString().slice(0, 10),
            finalDecisionStatus: "跨项目转岗",
            finalDecisionBy: `${existing.finalDecisionBy || user.name} -> ${user.name}(接收)`,
            finalDecisionNote: [existing.finalDecisionNote, note ? `接收备注:${note}` : ""]
              .filter(Boolean)
              .join("；"),
            finalDecisionAt: new Date().toISOString().slice(0, 10),
          },
        });
        return NextResponse.json({ teacher, accepted: true });
      } else {
        const teacher = await prisma.teacherProfile.update({
          where: { id: teacherId },
          data: {
            pendingTransferProject: "",
            finalDecisionStatus: "待定",
            finalDecisionNote: [
              existing.finalDecisionNote,
              `目标项目(${existing.pendingTransferProject})拒收:${note || "未说明"}`,
            ]
              .filter(Boolean)
              .join("；"),
          },
        });
        return NextResponse.json({ teacher, accepted: false });
      }
    }

    if (!decision) {
      return NextResponse.json({ error: "缺少综合拍板结论" }, { status: 400 });
    }
    if (!canSuperviseTeacherProject(user, existing)) {
      return NextResponse.json({ error: "无权对非管辖项目的候选人执行拍板" }, { status: 403 });
    }

    const today = new Date().toISOString().slice(0, 10);
    const updateData: Record<string, unknown> = {
      finalDecisionStatus: decision,
      finalDecisionBy: user.name,
      finalDecisionNote: note || "",
      finalDecisionAt: today,
    };

    if (decision === "通过") {
      updateData.stage = "待入职";
      updateData.poolExitDate = today;
      updateData.pendingTransferProject = "";
      if (finalClassRole) updateData.classRole = finalClassRole;
    } else if (decision === "跨项目转岗") {
      const targetProj = String(finalProject || "").trim();
      if (!targetProj) {
        return NextResponse.json({ error: "跨项目转岗必须指定目标项目" }, { status: 400 });
      }
      if (targetProj === existing.project) {
        updateData.stage = "待入职";
        updateData.poolExitDate = today;
        updateData.pendingTransferProject = "";
      } else {
        // 进入待目标项目确认接收态（暂不强行改写 project 或进入待入职）
        updateData.finalDecisionStatus = "待目标项目确认接收";
        updateData.pendingTransferProject = targetProj;
        updateData.transferRequestedBy = user.name;
        updateData.transferRequestNote = note || "";
      }
      if (finalClassRole) updateData.classRole = finalClassRole;
    } else if (decision === "不通过") {
      updateData.stage = "职前淘汰";
      updateData.pendingTransferProject = "";
    }

    const teacher = await prisma.teacherProfile.update({
      where: { id: teacherId },
      data: updateData,
    });

    if (decision === "跨项目转岗" && updateData.pendingTransferProject) {
      const targetProj = String(updateData.pendingTransferProject);
      await notifyBusinessEvent({
        eventType: "cross_transfer",
        title: `跨项目转岗待接收：${existing.name}（${existing.project} → ${targetProj}）`,
        body: `${user.name}推荐 ${existing.name} 跨项目转岗至「${targetProj}」，请前往终试工作台确认接收`,
        linkUrl: "/final-exam",
        severity: "warning",
        targets: [
          { role: "project_supervisor", project: targetProj },
          { role: "executive" },
        ],
        webhookLines: [
          `候选人：${existing.name}（原项目：${existing.project}）`,
          `目标项目：${targetProj} · 发起人：${user.name}`,
          "请目标项目主管前往终试工作台确认接收",
        ],
      });
    }

    return NextResponse.json({ teacher });
  } catch (err) {
    console.error("PATCH /api/final-exam error:", err);
    return NextResponse.json({ error: "综合拍板失败" }, { status: 500 });
  }
}
