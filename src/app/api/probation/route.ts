import { withRoleProjects } from "@/lib/role-project-store";
import { confirmedScope } from "@/lib/role-projects";
import { qualityCheck, type QualityCheck } from "@/lib/quality";
import { teacherDepartureKey, validDeparture } from "@/lib/departure";
import { careerEntry } from "@/lib/career";
import { businessDate } from "@/lib/retention";
import { OFFER_WITHDRAWN } from "@/lib/offer-withdrawal";
import { probationDecisionVersion, reviewSnapshot } from "@/lib/probation-decision";
import { probationBlock, probationReviewVersion, probationSubmissionWindow, shiftProbationDate } from "@/lib/probation-schedule";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  CHURN_STAGES,
  ROLES,
  calcFiscalQuarter,
  calcTenureDays,
  classifyChurnWindow,
} from "@/lib/domain";
import {
  canAccessTeacher,
  canMentorTeacher,
  canSuperviseTeacherProject,
  getSessionUser,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { isSelfTeacherProfile } from "@/lib/self-teacher-profile";
import { deactivateTeacherAccount } from "@/lib/teacher-account";
import { notifyBusinessEvent } from "@/lib/notifications";

interface HistoryEntry {
  round: number;
  step: string;
  actor: string;
  actorRole: string;
  decision?: string;
  score?: number;
  comment: string;
  extendDays?: number;
  quality?: QualityCheck;
  at: string;
}

function parseHistory(raw?: string | null): HistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// 技术维护从一个已绑定账号核对一张单据。绝不把档案、分数、审批意见或历史交给账号页。
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (!userHasRole(user, "sys_admin") || !user.technicalPermissions?.includes("unlock_locked_records"))
      return NextResponse.json({ error: "无权核对锁定单据" }, { status: 403 });
    const accountId = req.nextUrl.searchParams.get("accountId");
    if (!accountId) return NextResponse.json({ error: "请选择一个已绑定的账号。" }, { status: 400 });
    const account = await prisma.user.findUnique({
      where: { id: accountId },
      select: { teacherProfile: { select: {
        id: true, name: true, project: true, candidateCode: true, probationReview: true,
      } } },
    });
    const teacher = account?.teacherProfile;
    if (!teacher) return NextResponse.json({ error: "账号绑定已变化，请刷新。" }, { status: 409 });
    const { probationReview: review, ...target } = teacher;
    return NextResponse.json({ target, locked: review?.status === "已锁定",
      ...(review?.status === "已锁定" ? { unlockVersion: probationDecisionVersion(review) } : {}) },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "暂时无法核对转正单，请稍后重试。" }, { status: 500 });
  }
}

/**
 * 试用期完整流转：
 * - step="mentor_submit": 导师提交/重提带教评分 -> 「待主管审批」
 * - step="supervisor_return": 主管退回导师重评 -> 「已退回重评」
 * - step="supervisor_approve": 主管终审（同意转正->已锁定 / 延期->延期观察中+天数 / 终止试用->已锁定+试用期淘汰）
 * - step="admin_unlock": 仅管理者/系统管理员留痕解锁「已锁定」单据
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const { teacherId, step } = body;
    if (!teacherId) return NextResponse.json({ error: "缺少 teacherId" }, { status: 400 });

    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId }, include:{churnRecord:{select:{id:true}}} });
    if (!teacher) return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });

    if (isSelfTeacherProfile(user, teacher))
      return NextResponse.json({ error: "本人的转正评估请交由带教导师和项目负责人办理。" }, { status: 403 });

    const existing = await prisma.probationReview.findUnique({ where: { teacherId } });
    const today = businessDate();
    const nowTime = new Date().toISOString().slice(0, 16).replace("T", " ");
    const actorRoleLabel = user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/");
    const history = parseHistory(existing?.reviewHistoryJson);
    const staleDecision = () => NextResponse.json(
      { error: "评估内容已变化，请保留审批意见，刷新核对导师最新评估后再处理。" }, { status: 409 }
    );

    if (teacher.stage === OFFER_WITHDRAWN) {
      return NextResponse.json({ error: "这份档案已登记放弃入职，不进入转正流程。" }, { status: 409 });
    }
    const blocked = probationBlock(teacher, today);
    const departed = teacher.churnRecord || CHURN_STAGES.some(stage => stage === teacher.stage);
    const mustRevert = () => NextResponse.json({error:"该新师已离职，如需更正请先撤销离职归档"}, {status:409});

    // 解锁已锁定评估
    if (step === "admin_unlock") {
      const technical = userHasRole(user, "sys_admin") && user.technicalPermissions?.includes("unlock_locked_records");
      if (!userHasPermission(user, "unlock_locked_records") || (!technical && !canAccessTeacher(user, teacher))) {
        return NextResponse.json({ error: "请联系总监、教管经理或系统管理员解锁" }, { status: 403 });
      }
      if (departed) return mustRevert();
      if (!existing || existing.status !== "已锁定") {
        return NextResponse.json({ error: "当前评估未处于已锁定状态" }, { status: 400 });
      }
      const maintenance = !canAccessTeacher(user, teacher) || body.accountId !== undefined;
      if (maintenance && (!technical || typeof body.accountId !== "string" ||
          body.unlockVersion !== probationDecisionVersion(existing))) {
        return NextResponse.json({ error: "请在账号页重新核对这张转正单。" }, { status: 409 });
      }
      const unlockReason = String(body.reason || "").trim();
      if (!unlockReason) {
        return NextResponse.json({ error: "解锁已锁定转正评估必须填写原因" }, { status: 400 });
      }

      const nextHistory: HistoryEntry[] = [
        ...history,
        {
          round: existing.round,
          step: "管理者留痕解锁",
          actor: user.name,
          actorRole: actorRoleLabel,
          comment: unlockReason,
          at: nowTime,
        },
      ];

      const review = await prisma.$transaction(async tx => {
        const review = await tx.probationReview.update({
          where: { teacherId, ...reviewSnapshot(existing),
            ...(maintenance ? { teacher: { is: { user: { is: { id: body.accountId } } } } } : {}),
          },
          data: {
            status: "待主管审批",
            supervisorDecision: "待审批",
            approvedAt:null, approvedBy:"", isExcellent:false, supervisorComment:"",
            reviewHistoryJson: JSON.stringify(nextHistory),
          },
        });

        if (teacher.stage === "独立阶段") {
          await tx.teacherProfile.update({
            where: { id: teacherId, updatedAt:teacher.updatedAt },
            data: { stage: "项目试用期", isExcellent:false, careerEvents:{ create:careerEntry(teacher,user.id,existing.id,"解锁终审",today,existing.approvedAt ?? "") } },
          });
        }

        await tx.configAuditLog.create({
          data: {
            operatorName: user.name,
            operatorRole: actorRoleLabel,
            summary: `解锁转正终审单：${teacher.name}（原因：${unlockReason}）`,
          },
        });

        return review;
      });
      return NextResponse.json({ review: { id: review.id, teacherId: review.teacherId, status: review.status } });
    }

    if (existing?.status === "已锁定") {
      return NextResponse.json({ error: "该转正评估已审批锁定，不可修改" }, { status: 400 });
    }

    const config = (await prisma.systemConfig.findUnique({ where: { id: "default" } })) ?? {
      mentorWeight: 60,
      businessWeight: 20,
      dailyWeight: 20,
    };

    // Step 1: 导师提交 / 退回重提 / 延期新一轮提交
    if (step === "mentor_submit") {
      if (!userHasPermission(user, "submit_probation") || !canMentorTeacher(user, teacher, "submit_probation")) {
        return NextResponse.json({ error: "无权代提交该新师的带教转正初评" }, { status: 403 });
      }
      if (departed) return mustRevert();
      if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
      if (existing?.status==="待复核")
        return NextResponse.json({error:"请先由复核人退回重评"}, {status:400});
      const window = probationSubmissionWindow(existing, today);
      if (window.state !== "open") {
        return NextResponse.json({ error: window.message, code: window.state }, { status: 409 });
      }
      if (body.reviewVersion !== undefined && body.reviewVersion !== probationReviewVersion(existing)) {
        return NextResponse.json({ error: "评估轮次或观察日期已更新，请先保留填写内容，刷新核对后再提交。" }, { status: 409 });
      }
      const mScore = body.mentorScore;
      if (typeof mScore !== "number" || !Number.isFinite(mScore) || mScore < 0 || mScore > 100)
        return NextResponse.json({error:"请明确填写 0 到 100 分的带教评分。"}, {status:400});
      if (body.mentorRecommend !== undefined && !["强烈推荐转正","建议转正","延期观察","不予转正"].includes(body.mentorRecommend))
        return NextResponse.json({error:"请选择导师推荐意见。"}, {status:400});
      // 评分列不可为空，待审批阶段不计算综合分，也不沿用上轮主管的成绩。
      const bScore = 0, dScore = 0, weightedTotal = 0;
      const currentRound = existing?.round ?? 1;
      const nextHistory: HistoryEntry[] = [
        ...history,
        {
          round: currentRound,
          step: existing?.status === "已退回重评" ? "导师重新提交" : existing?.status === "延期观察中" ? "延期满轮再提交" : "导师提交评估",
          actor: user.name,
          actorRole: actorRoleLabel,
          decision: body.mentorRecommend ?? "",
          score: mScore,
          comment: body.mentorComment || "",
          at: nowTime,
        },
      ];

      const review = await prisma.$transaction(async tx => {
        const current = await tx.teacherProfile.findUnique({where:{id:teacherId}});
        if (!current || current.updatedAt.getTime() !== teacher.updatedAt.getTime() ||
            current.mentorId !== teacher.mentorId || probationBlock(current, today)) return null;
        return tx.probationReview.upsert({
          where: {
            teacherId,
            ...(existing ? reviewSnapshot(existing) : { status: "草稿", round: 1 }),
          },
          update: {
            status: "待主管审批",
            mentorScore: mScore,
            businessScore: bScore, dailyScore: dScore,
            weightedTotal,
            mentorRecommend: body.mentorRecommend ?? "",
            mentorComment: body.mentorComment || "",
            mentorSubmittedAt: today,
            supervisorDecision: "待审批",
            approvedAt:null, approvedBy:"", isExcellent:false, supervisorComment:"",
            reviewHistoryJson: JSON.stringify(nextHistory),
          },
          create: {
            teacherId,
            status: "待主管审批",
            mentorScore: mScore,
            businessScore: bScore,
            dailyScore: dScore,
            weightedTotal,
            mentorRecommend: body.mentorRecommend ?? "",
            mentorComment: body.mentorComment || "",
            mentorSubmittedAt: today,
            supervisorDecision: "待审批",
            round: 1,
            reviewHistoryJson: JSON.stringify(nextHistory),
          },
        });
      });
      if (!review) return staleDecision();

      await notifyBusinessEvent({
        eventType: "probation_pending",
        title: `转正评估待终审：${teacher.name}（${teacher.project}）`,
        body: `导师 ${user.name} 已提交转正评估（建议：${body.mentorRecommend ?? ""}，得分 ${mScore}）`,
        linkUrl: `/teachers/${teacherId}?tab=probation`,
        severity: "info",
        targets: [
          { role: "project_supervisor", project: teacher.project },
          { role: "project_manager", project: teacher.project },
          { role: "director" },
        ],
        webhookLines: [
          `新师：${teacher.name}（${teacher.project}）`,
          `提交导师：${user.name} · 建议：${body.mentorRecommend ?? ""}`,
          "请项目主管及时前往详情页完成终审",
        ],
      });

      return NextResponse.json({ review });
    }

    // Step 1.5: 主管退回导师重评
    if (step === "supervisor_return") {
      if (
        !userHasPermission(user, "approve_probation") ||
        !canSuperviseTeacherProject(user, teacher)
      ) {
        return NextResponse.json({ error: "无权退回该项目新师的转正评估" }, { status: 403 });
      }
      const canReturn = existing?.status === "待主管审批" || (existing?.status === "待复核" &&
        userHasRole(user,"project_manager","teaching_center_mgr","director"));
      if (!existing || !canReturn) {
        return NextResponse.json({ error: "当前状态或角色不能退回重评" }, { status: 400 });
      }
      if (body.decisionVersion !== probationDecisionVersion(existing)) return staleDecision();
      const returnReason = String(body.supervisorComment || body.reason || "").trim();
      if (!returnReason) {
        return NextResponse.json({ error: "退回导师重评必须说明退回原因" }, { status: 400 });
      }
      const nextHistory: HistoryEntry[] = [
        ...history,
        {
          round: existing.round,
          step: "主管退回重评",
          actor: user.name,
          actorRole: actorRoleLabel,
          comment: returnReason,
          at: nowTime,
        },
      ];

      const review = await prisma.probationReview.update({
        where: { teacherId, ...reviewSnapshot(existing) },
        data: {
          status: "已退回重评",
          supervisorDecision: "退回重评",
          supervisorComment: returnReason,
          reviewHistoryJson: JSON.stringify(nextHistory),
        },
      });

      if (teacher.mentorId) {
        const mentorUser = await prisma.user.findFirst({
          where: { mentorProfileId: teacher.mentorId, isActive: true },
          select: { id:true, role:true, rolesJson:true, project:true, projectsJson:true },
        });
        if (mentorUser && (confirmedScope(await withRoleProjects(prisma,mentorUser))?.mentor.includes(teacher.project) ?? true)) {
          await notifyBusinessEvent({
            eventType: "probation_returned",
            title: `转正评估已退回重评：${teacher.name}`,
            body: `${user.name}退回说明：${returnReason}`,
            linkUrl: `/teachers/${teacherId}?tab=probation`,
            severity: "warning",
            targets: [{ userId: mentorUser.id }],
            webhookLines: [
              `新师：${teacher.name}（${teacher.project}）`,
              `操作主管：${user.name} · 退回原因：${returnReason}`,
            ],
          });
        }
      }

      return NextResponse.json({ review });
    }

    // Step 2: 项目主管终审（常规同意直接锁定；延期/终止试用/核查缺口或客诉若仅为单项目主管则进入待复核）
    if (step === "supervisor_approve" || step === "manager_review") {
      if (
        !userHasPermission(user, "approve_probation") ||
        !canSuperviseTeacherProject(user, teacher)
      ) {
        return NextResponse.json({ error: "无权终审该项目新师的转正评估" }, { status: 403 });
      }
      if (departed) return mustRevert();
      if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
      const isEscalatedActor = userHasRole(user, "project_manager", "teaching_center_mgr", "director");
      if (step === "manager_review" && !isEscalatedActor) {
        return NextResponse.json(
          { error: "仅项目经理、教学管理中心经理或总监可执行复核锁定" },
          { status: 403 }
        );
      }
      const allowedStatus = step === "manager_review" ? ["待复核", "待主管审批"] : ["待主管审批"];
      if (!existing || !allowedStatus.includes(existing.status)) {
        return NextResponse.json(
          { error: step === "manager_review" ? "该单据无需复核或未到复核节点" : "请等待带教导师提交评估后再进行审批" },
          { status: 400 }
        );
      }

      if (body.decisionVersion !== probationDecisionVersion(existing)) return staleDecision();
      const {businessScore:bScore, dailyScore:dScore}=body;
      if (![bScore,dScore].every(v=>typeof v==="number" && Number.isFinite(v) && v>=0 && v<=100))
        return NextResponse.json({error:"请明确填写授课转化分和项目日常分，范围为 0 至 100"}, {status:400});
      if (!["同意转正","延期","终止试用"].includes(body.supervisorDecision))
        return NextResponse.json({error:"请选择审批结论"}, {status:400});
      const weightedTotal = Number(
        (
          (existing.mentorScore * config.mentorWeight +
            bScore * config.businessWeight +
            dScore * config.dailyWeight) /
          100
        ).toFixed(1)
      );

      const decision = String(body.supervisorDecision);
      if (decision === "终止试用" && (teacher.stage !== "项目试用期" ||
          !validDeparture(teacher.onboardDate, today, today)))
        return NextResponse.json({error:"请核实试用阶段和实际入职日期"}, {status:400});
      const reports = await prisma.teachingMetrics.findMany({where:{teacherId}});
      const quality = qualityCheck(reports,teacher.onboardDate,existing,today);
      if (body.quality && JSON.stringify(body.quality)!==JSON.stringify(quality))
        return NextResponse.json({error:"月报或核查月份已变化，请刷新后重新核实"}, {status:409});
      const needsSecondReview = !isEscalatedActor && (decision !== "同意转正" || quality.needsReview);
      if (!needsSecondReview && quality.needsReview && (typeof body.supervisorComment!=="string" || !body.supervisorComment.trim()))
        return NextResponse.json({error:"请在审批意见中说明客诉或资料缺口的核实依据"}, {status:400});

      if (body.isExcellent !== undefined && typeof body.isExcellent !== "boolean") {
        return NextResponse.json({error:"请确认是否评为优秀新师"}, {status:400});
      }
      const extendDays = decision === "延期" ? body.extendDays : 0;
      if (decision === "延期" && (!Number.isInteger(extendDays) || extendDays < 7 || extendDays > 90)) {
        return NextResponse.json({error:"请明确填写 7 到 90 之间的整数延期天数。"}, {status:400});
      }
      const extendUntil = decision === "延期" ? shiftProbationDate(today, extendDays) : null;
      if (decision === "延期" && !extendUntil) {
        return NextResponse.json({ error: "请填写有效的整数延期天数，以便确定观察截止日。" }, { status: 400 });
      }
      const nextStatus = needsSecondReview
        ? "待复核"
        : decision === "延期"
          ? "延期观察中"
          : "已锁定";
      const nextRound = !needsSecondReview && decision === "延期" ? existing.round + 1 : existing.round;

      const nextHistory: HistoryEntry[] = [
        ...history,
        {
          round: existing.round,
          step: step === "manager_review" ? "项目经理/教管复核锁定" : needsSecondReview ? "主管初审提请复核" : "主管终审",
          actor: user.name,
          actorRole: actorRoleLabel,
          decision,
          score: weightedTotal,
          quality,
          comment: String(body.supervisorComment || ""),
          ...(extendDays > 0 ? { extendDays } : {}),
          at: nowTime,
        },
      ];

      const review = await prisma.$transaction(async tx => {
        const current = await tx.teacherProfile.findUnique({where:{id:teacherId}});
        if (!current || current.updatedAt.getTime() !== teacher.updatedAt.getTime() || probationBlock(current, today)) return null;
        const fresh = await tx.teachingMetrics.findMany({where:{teacherId}});
        if (JSON.stringify(qualityCheck(fresh,teacher.onboardDate,existing,today))!==JSON.stringify(quality)) return null;
        const review = await tx.probationReview.update({
          where: { teacherId, ...reviewSnapshot(existing) },
          data: {
            status: nextStatus,
            businessScore: bScore,
            dailyScore: dScore,
            weightedTotal,
            supervisorDecision: decision,
            supervisorComment: body.supervisorComment || "",
            approvedBy: needsSecondReview ? "" : user.name,
            approvedAt: needsSecondReview ? null : today,
            isExcellent: !needsSecondReview && decision === "同意转正" ? body.isExcellent === true : false,
            reviewedAt: today,
            extendDays,
            extendUntil,
            round: nextRound,
            reviewHistoryJson: JSON.stringify(nextHistory),
          },
        });

        if (needsSecondReview) return review;
        if (decision === "同意转正") {
          await tx.teacherProfile.update({
            where: { id: teacherId, updatedAt:teacher.updatedAt, stage:teacher.stage, project:teacher.project, classRole:teacher.classRole },
            data: { stage: "独立阶段", isExcellent: body.isExcellent === true,
              careerEvents:{ create:careerEntry(teacher,user.id,review.id,"转正",today) } },
          });
        } else if (decision === "终止试用") {
          const updatedTeacher = await tx.teacherProfile.update({
            where: { id: teacherId, updatedAt:teacher.updatedAt, stage:teacher.stage, project:teacher.project, classRole:teacher.classRole },
            data: { stage: "试用期淘汰", careerEvents:{ create:careerEntry(teacher,user.id,review.id,"试用期淘汰",today) } },
          });
          const ob = updatedTeacher.onboardDate!;
          const days = calcTenureDays(ob, today);
          await tx.churnRecord.create({
            data: {
              uniqueKey: teacherDepartureKey(teacherId),
              teacherId,
              project: updatedTeacher.project,
              name: updatedTeacher.name,
              gender: updatedTeacher.gender,
              university: updatedTeacher.university,
              schoolTag: updatedTeacher.schoolTag,
              education: updatedTeacher.education,
              isHighQualityEdu: updatedTeacher.isHighQualityEdu,
              graduationYear: updatedTeacher.graduationYear,
              isUngraduated: updatedTeacher.isUngraduated,
              certStatus: updatedTeacher.certStatus,
              fiscalQuarter: calcFiscalQuarter(today),
              onboardDate: ob,
              leaveDate: today,
              tenureDays: days,
              churnWindow: classifyChurnWindow(days),
              rawReason: typeof body.churnReason === "string" && body.churnReason.trim() || "终止试用，具体原因未填写",
              leaveReasonPrimary: "考核淘汰",
              leaveReasonSecondary: "",
              leaveCategory: "被动离职",
              notes: body.supervisorComment || "",
            },
          });
          await deactivateTeacherAccount(teacherId, tx);
        }

        return review;
      });

      if (!review) return NextResponse.json({error:"月报已变化，请刷新后重新核实"}, {status:409});
      if (needsSecondReview) {
        await notifyBusinessEvent({
          eventType: "probation_pending",
          title: `争议/特殊转正待复核：${teacher.name}（${teacher.project}）`,
          body: `项目主管 ${user.name} 意见：${decision}${quality.needsReview ? "（"+quality.period+" 月报需核实）" : ""}，请项目经理或教管中心复核锁定`,
          linkUrl: `/teachers/${teacherId}?tab=probation`,
          severity: "warning",
          targets: [
            { role: "project_manager", project: teacher.project },
            { role: "teaching_center_mgr" },
            { role: "director" },
          ],
        });
        return NextResponse.json({ review, pendingReview: true });
      }

      return NextResponse.json({ review });
    }

    return NextResponse.json({ error: "无效的审批步骤" }, { status: 400 });
  } catch (err) {
    if (err && typeof err==="object" && "code" in err && (err.code==="P2002" || err.code==="P2025"))
      return NextResponse.json({error:"审批记录已变化，请刷新后再试"},{status:409});
    console.error("POST /api/probation error:", err);
    return NextResponse.json({ error: "提交试用期评估失败" }, { status: 500 });
  }
}
