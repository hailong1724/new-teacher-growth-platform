import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calcFiscalQuarter, classifyChurnWindow } from "@/lib/domain";
import { getSessionUser, userHasPermission } from "@/lib/auth";

/**
 * 试用期两步流转：
 * - step="mentor_submit": 导师填写带教评分与推荐意见，提交后状态变为「待主管审批」
 * - step="supervisor_approve": 项目主管在「待主管审批」状态终审并「已锁定」，锁定后不可再改
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const { teacherId, step } = body;
    if (!teacherId) return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });

    const existing = await prisma.probationReview.findUnique({ where: { teacherId } });
    if (existing?.status === "已锁定") {
      return NextResponse.json({ error: "该转正评估已审批锁定，不可修改" }, { status: 400 });
    }

    const config = (await prisma.systemConfig.findUnique({ where: { id: "default" } })) ?? {
      mentorWeight: 60,
      businessWeight: 20,
      dailyWeight: 20,
    };

    const today = new Date().toISOString().slice(0, 10);

    // Step 1: 导师提交
    if (step === "mentor_submit") {
      if (!["mentor", "executive"].includes(user.role)) {
        return NextResponse.json({ error: "请由带教导师提交带教评估" }, { status: 403 });
      }
      const mScore = Number(body.mentorScore) || 0;
      const bScore = existing?.businessScore ?? 0;
      const dScore = existing?.dailyScore ?? 0;
      const weightedTotal = Number(
        ((mScore * config.mentorWeight + bScore * config.businessWeight + dScore * config.dailyWeight) / 100).toFixed(1)
      );

      const review = await prisma.probationReview.upsert({
        where: { teacherId },
        update: {
          status: "待主管审批",
          mentorScore: mScore,
          weightedTotal,
          mentorRecommend: body.mentorRecommend || "建议转正",
          mentorComment: body.mentorComment || "",
          mentorSubmittedAt: today,
        },
        create: {
          teacherId,
          status: "待主管审批",
          mentorScore: mScore,
          businessScore: bScore,
          dailyScore: dScore,
          weightedTotal,
          mentorRecommend: body.mentorRecommend || "建议转正",
          mentorComment: body.mentorComment || "",
          mentorSubmittedAt: today,
          supervisorDecision: "待审批",
        },
      });
      return NextResponse.json({ review });
    }

    // Step 2: 项目主管终审并锁定
    if (step === "supervisor_approve") {
      if (!user || !userHasPermission(user, "approve_probation")) {
        return NextResponse.json({ error: "无权终审转正" }, { status: 403 });
      }
      if (!existing || existing.status !== "待主管审批") {
        return NextResponse.json(
          { error: "请等待带教导师先提交带教评估后再进行审批" },
          { status: 400 }
        );
      }

      const bScore = Number(body.businessScore ?? existing.businessScore) || 0;
      const dScore = Number(body.dailyScore ?? existing.dailyScore) || 0;
      const weightedTotal = Number(
        (
          (existing.mentorScore * config.mentorWeight +
            bScore * config.businessWeight +
            dScore * config.dailyWeight) /
          100
        ).toFixed(1)
      );

      const decision = body.supervisorDecision || "同意转正";
      const nextStatus = decision === "延期" ? "待主管审批" : "已锁定";

      const review = await prisma.probationReview.update({
        where: { teacherId },
        data: {
          status: nextStatus,
          businessScore: bScore,
          dailyScore: dScore,
          weightedTotal,
          supervisorDecision: decision,
          supervisorComment: body.supervisorComment || "",
          approvedBy: user.name,
          approvedAt: today,
          isExcellent: Boolean(body.isExcellent),
          reviewedAt: today,
        },
      });

      if (decision === "同意转正") {
        await prisma.teacherProfile.update({
          where: { id: teacherId },
          data: { stage: "独立阶段", isExcellent: Boolean(body.isExcellent) },
        });
      } else if (decision === "终止试用") {
        const teacher = await prisma.teacherProfile.update({
          where: { id: teacherId },
          data: { stage: "短期离职" },
        });
        const days = Math.max(7, (teacher.onboardWeeks || 4) * 7);
        const ob = teacher.onboardDate || today;
        const uKey = `${teacher.name}_${ob}_${today}`;
        await prisma.churnRecord.upsert({
          where: { uniqueKey: uKey },
          update: {
            rawReason: body.churnReason || "试用期考核未通过",
            leaveCategory: "被动离职",
            tenureDays: days,
            churnWindow: classifyChurnWindow(days),
          },
          create: {
            uniqueKey: uKey,
            teacherId,
            project: teacher.project,
            name: teacher.name,
            gender: teacher.gender,
            university: teacher.university,
            schoolTag: teacher.schoolTag,
            education: teacher.education,
            isHighQualityEdu: teacher.isHighQualityEdu,
            graduationYear: teacher.graduationYear,
            isUngraduated: teacher.isUngraduated,
            certStatus: teacher.certStatus,
            fiscalQuarter: calcFiscalQuarter(today),
            onboardDate: ob,
            leaveDate: today,
            tenureDays: days,
            churnWindow: classifyChurnWindow(days),
            rawReason: body.churnReason || "试用期考核未通过",
            leaveCategory: "被动离职",
            notes: body.supervisorComment || "",
          },
        });
      }

      return NextResponse.json({ review });
    }

    return NextResponse.json({ error: "无效的审批步骤" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/probation error:", err);
    return NextResponse.json({ error: "提交试用期评估失败" }, { status: 500 });
  }
}
