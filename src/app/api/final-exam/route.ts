import { permitsProject } from "@/lib/role-projects";
import { judgeView } from "@/lib/judge-review";
import { entryError, examEntry } from "@/lib/exam-entry";
import { claimExamProfile, ExamDrawConflict, examWriteConflict, readDrawState } from "@/lib/final-exam-drawing";
import {
  currentExamScope, hasCurrentScore, inExamScope, missingScore, scoreEntryInclude, scoreEvidenceInclude,
} from "@/lib/final-exam-score";
import { profileChanges } from "@/lib/career";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ROLES, evaluateFinalExamRule, hasCompleteRubric } from "@/lib/domain";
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

class UnverifiedJudge extends Error {}

function stale() {
  return NextResponse.json({ error: "评分或学员状态已变化，请刷新后重试" }, { status: 409 });
}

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

    const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId }, include: {
      ...scoreEntryInclude,
      cohort: { select: { ...scoreEntryInclude.cohort.select, drawLockedAt: true } },
    } });
    if (!teacher) return NextResponse.json({ error: "候选人不存在" }, { status: 404 });
    if (user.teacherProfileId && teacherId === user.teacherProfileId) {
      return NextResponse.json({ error: "不能为自己的终试打分" }, { status: 403 });
    }
    if (!canAccessTeacher(user, teacher) || !permitsProject(user,"judge_final_exam",teacher.project)) {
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

    if (typeof body.cohortId !== "string" || body.cohortId !== teacher.cohortId ||
        body.trainingRound !== teacher.trainingRound || !teacher.cohort ||
        body.drawLockedAt !== teacher.cohort.drawLockedAt) return stale();
    if (!examEntry(teacher).eligible) return NextResponse.json({ error: entryError }, { status: 400 });
    const scope = currentExamScope(teacher);
    if (!scope) return NextResponse.json({ error: "报名与评分批次无法确认，请先核对调期记录" }, { status: 409 });
    if (!user.name.trim() || user.name.trim() === "评委" ||
        !hasCompleteRubric({ teachingContent, teachingForm, teachingState })) {
      return NextResponse.json({ error: "请核对评委姓名，并为教学内容、形式和状态各选择一项评级" }, { status: 400 });
    }
    if (!["通过", "不通过", "跨项目转岗推荐"].includes(result)) {
      return NextResponse.json({ error: "请明确选择评委建议，三项评级仅供参考" }, { status: 400 });
    }
    if ((grade != null && !["", "A", "B+", "B", "B-", "C"].includes(grade)) ||
        (examRole != null && !["", "主班", "配班", "转岗评估"].includes(examRole))) {
      return NextResponse.json({ error: "请核对等级和建议岗位" }, { status: 400 });
    }
    const target = typeof transferProject === "string" ? transferProject.trim() : "";
    if (result === "跨项目转岗推荐" && (!target || target === teacher.project)) {
      return NextResponse.json({ error: "请选择与当前项目不同的转入项目" }, { status: 400 });
    }
    const reason = typeof overrideReason === "string" ? overrideReason.trim() : "";
    const rule = evaluateFinalExamRule(teachingContent, teachingForm, teachingState);

    if (!rule.passed && result !== "不通过" && !reason) {
      return NextResponse.json(
        { error: "当前三项评级不符合通过标准，若需特批通过/转岗请填写特批理由" },
        { status: 400 }
      );
    }

    const payload = {
      round: scope.round,
      drawGroup: teacher.drawGroup || teacher.project || "素养综合组",
      drawOrder: teacher.drawOrder || 1,
      examRole: examRole || "",
      teachingContent,
      teachingForm,
      teachingState,
      rulePassed: rule.passed,
      grade: grade || "",
      result,
      transferProject: result === "跨项目转岗推荐" ? target : null,
      overrideReason: reason,
      strengths: strengths || "",
      improvements: improvements || "",
    };

    const createdAt = new Date();
    if (!inExamScope(scope, { round: scope.round, createdAt })) return stale();
    const saved = await prisma.$transaction(async tx => {
      if (!(await claimExamProfile(tx, teacher)).count) return null;
      const key = { teacherId, cohortId: scope.cohortId, round: scope.round, judgeId: user.id };
      const existing = await tx.finalExamRecord.findUnique({
        where: { teacherId_cohortId_round_judgeId: key },
      });
      if (existing && !inExamScope(scope, existing)) throw new ExamDrawConflict();
      if (!existing) {
        const legacy = await tx.finalExamRecord.findMany({
          where: { teacherId, judgeId: null, round: scope.round, createdAt: scope.createdAt,
            OR: [{ cohortId: scope.cohortId }, { cohortId: null }] },
          select: { judgeName: true },
        });
        if (legacy.some(e => e.judgeName.trim() === user.name.trim())) throw new UnverifiedJudge();
      }
      const record = existing
        ? await tx.finalExamRecord.update({ where: { id: existing.id }, data: payload })
        : await tx.finalExamRecord.create({
            data: { teacherId, cohortId: scope.cohortId, judgeId: user.id, judgeName: user.name.trim(), createdAt, ...payload },
          });
      return { record: judgeView(record, user.id), rule, updated: !!existing };
    });
    if (!saved) return stale();
    return NextResponse.json(saved, { status: saved.updated ? 200 : 201 });
  } catch (err) {
    if (err instanceof UnverifiedJudge) return NextResponse.json({
      error: "本期已有同名的旧评分，无法确认是否由你提交。请联系师训主管核对，原评分未改动。",
    }, { status: 409 });
    if (examWriteConflict(err) || (err instanceof Error && "code" in err && err.code === "P2002")) return stale();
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
    if (
      !user ||
      (!userHasPermission(user, "judge_final_exam") &&
        !userHasPermission(user, "approve_preservice_exception"))
    ) {
      return NextResponse.json({ error: "无权删除终试评委打分" }, { status: 403 });
    }
    const id = req.nextUrl.searchParams.get("id") || "";
    if (!id) return NextResponse.json({ error: "缺少评分记录 ID" }, { status: 400 });

    const existing = await prisma.finalExamRecord.findUnique({
      where: { id },
      include: { teacher: { include: scoreEntryInclude } },
    });
    if (!existing) return NextResponse.json({ error: "评分记录不存在" }, { status: 404 });

    const isOwner = existing.judgeId === user.id;
    const isAdmin = userHasPermission(user, "approve_preservice_exception");
    const canDeleteAsOwner = isOwner &&
      permitsProject(user, "judge_final_exam", existing.teacher.project);
    const canDeleteAsAdmin = isAdmin &&
      permitsProject(user, "approve_preservice_exception", existing.teacher.project);
    if ((!canDeleteAsOwner && !canDeleteAsAdmin) || !canAccessTeacher(user, existing.teacher)) {
      return NextResponse.json({ error: "仅本人或师训主管可删除误录评分" }, { status: 403 });
    }
    if (
      !inExamScope(currentExamScope(existing.teacher), existing) ||
      existing.teacher.stage !== "职前培训中" ||
      existing.teacher.finalDecisionStatus !== "待定"
    ) {
      return NextResponse.json({ error: "只能在进入审批前删除本期本轮评分" }, { status: 400 });
    }

    const deleted = await prisma.$transaction(async tx => {
      if (!(await claimExamProfile(tx, existing.teacher)).count) return false;
      await tx.finalExamRecord.delete({ where: { id } });
      return true;
    });
    if (!deleted) return stale();
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (examWriteConflict(err)) return stale();
    console.error("DELETE /api/final-exam error:", err);
    return NextResponse.json({ error: "删除终试评分失败" }, { status: 500 });
  }
}

/**
 * GET: read the exact cohort/schedule an operator is about to act on.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "draw_final_exam"))
      return NextResponse.json({ error: "无权查看抽签准备状态" }, { status: 403 });
    const cohortId = req.nextUrl.searchParams.get("cohortId")?.trim();
    if (!cohortId) return NextResponse.json({ error: "请选择期次" }, { status: 400 });
    const state = await readDrawState(prisma,cohortId,user);
    if (!state) return NextResponse.json({ error: "期次不存在" }, { status: 404 });
    const { cohort, drawVersion } = state;
    return NextResponse.json({
      cohortId:cohort.id, status:cohort.status, drawLocked:cohort.drawLocked,
      drawLockedAt:cohort.drawLockedAt, drawVersion, canManageDraw:state.wholeCohort,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "暂时无法查看抽签状态，请刷新重试" }, { status: 500 });
  }
}

const drawError = (error: string, status: number) => NextResponse.json({error},{status});
const drawChanged = () => drawError("期次、名单或抽签状态已变化，请刷新后重新确认",409);

/**
 * PUT: once per open cohort (all groups or one selected group), adjustment, or pre-scoring reset.
 */
export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "draw_final_exam"))
      return drawError("无权执行终试抽签或调整顺位",403);

    const body = await req.json();
    const action = body.action ?? "draw";
    if (!["draw","reset_draw","adjust_order"].includes(action)) return drawError("无法识别抽签操作",400);
    if (action === "reset_draw" && !userHasPermission(user, "approve_preservice_exception"))
      return drawError("仅师训主管或教学管理中心经理可重置抽签",403);

    const cohortId = typeof body.cohortId === "string" ? body.cohortId.trim() : "";
    if (!cohortId || typeof body.drawVersion !== "string") return drawChanged();
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (action === "reset_draw" && !reason) return drawError("请填写重置原因",400);
    const newOrder = Number(body.drawOrder);
    const group = typeof body.drawGroup === "string" ? body.drawGroup.trim() : "";
    if (action === "adjust_order" && (!body.teacherId || !Number.isInteger(newOrder) || newOrder < 1 ||
        newOrder > 2147483647 || !reason || !Number.isInteger(body.trainingRound))) {
      return drawError("顺位微调需指定当前轮次、有效顺位和调整原因",400);
    }

    return await prisma.$transaction(async tx => {
      const state = await readDrawState(tx,cohortId,user);
      if (!state) return drawError("期次不存在",404);
      const {cohort,list,wholeCohort} = state;
      if (state.drawVersion !== body.drawVersion) return drawChanged();
      if (cohort.status !== "进行中") return drawError("已结束的期次不可抽签、重置或微调",409);
      const operatorName = user.name;
      const operatorRole = user.roles.map(r=>ROLES[r]?.shortLabel || r).join("/");
      const live = list.filter(({teacher})=>teacher.stage === "职前培训中");

      if (action === "adjust_order") {
        const match = live.find(item=>item.teacher.id === body.teacherId);
        if (!match) return drawChanged();
        const {teacher:t,entry} = match;
        if (t.trainingRound !== body.trainingRound) return drawChanged();
        if (t.pendingTransferProject || !entry.eligible) return drawError(entryError,400);
        const updated = await claimExamProfile(tx,t,{
          drawOrder:newOrder, ...(group ? {drawGroup:group} : {}),
        });
        if (updated.count!==1) throw new ExamDrawConflict();
        await tx.configAuditLog.create({data:{operatorName,operatorRole,
          summary:`终试顺位微调：${t.name}，期次=${cohort.id}，第${t.trainingRound}轮，#${t.drawOrder ?? "-"} → #${newOrder}，组别：${group || t.drawGroup}，原因：${reason}`,
        }});
        return NextResponse.json({success:true});
      }

      if (!wholeCohort) return drawError("你当前只能微调可管理范围内的学员，不能更改整期抽签状态",403);
      const where = {id:cohort.id,status:cohort.status,pointsThreshold:cohort.pointsThreshold,
        drawLocked:cohort.drawLocked,drawLockedAt:cohort.drawLockedAt};
      if (action === "reset_draw") {
        if (!cohort.drawLocked) return drawChanged();
        if (list.some(t=>t.uncertainMark))
          return drawError("本期评分归属有待核对，暂不能重置抽签",409);
        if (list.some(t=>t.currentMark))
          return drawError("该期次已开始评委打分，不可重置抽签；如需调整，请微调单个顺位",400);
        if ((await tx.cohort.updateMany({where,data:{drawLocked:false,drawLockedAt:null}})).count!==1)
          throw new ExamDrawConflict();
        // Claim even still-blank live rows so an initial score can't slip between check and reset.
        for (const {teacher:t} of live) {
          if ((await claimExamProfile(tx,t,{drawOrder:null})).count!==1) throw new ExamDrawConflict();
        }
        await tx.configAuditLog.create({data:{operatorName,operatorRole,
          summary:`重置期次终试抽签锁定（cohortId=${cohortId}，原因：${reason}）`,
        }});
        return NextResponse.json({success:true});
      }

      if (cohort.drawLocked) return drawError("该期抽签已锁定。不能重抽某一组；请在开考前重置，或微调单个顺位",409);
      if (list.some(t=>t.uncertainMark))
        return drawError("本期评分归属有待核对，暂不能抽签",409);
      if (list.some(t=>t.currentMark))
        return drawError("该期次已开始评委打分，不可重新抽签；如需调整，请微调单个顺位",400);
      const filtered = group !== "" && group !== "全部" && group !== "全部组别";
      const eligible = live.filter(({teacher:t,entry})=>!t.pendingTransferProject &&
        t.finalDecisionStatus === "待定" && entry.eligible &&
        (!filtered || (t.drawGroup || t.project || "素养综合组") === group));
      if (!eligible.length) return drawError("没有符合终试资格的待抽签学员",400);

      const groups = new Map<string,typeof eligible>();
      for (const item of eligible) {
        const groupName = item.teacher.drawGroup || item.teacher.project || "素养综合组";
        const members = groups.get(groupName) ?? [];
        members.push(item); groups.set(groupName,members);
      }
      const orders = new Map<string,number>();
      for (const members of groups.values()) {
        const mixed = [...members];
        for(let i=mixed.length-1;i>0;i--){
          const j=Math.floor(Math.random()*(i+1));
          [mixed[i],mixed[j]]=[mixed[j],mixed[i]];
        }
        mixed.forEach((item,i)=>orders.set(item.teacher.id,i+1));
      }
      const lockedAt = new Date().toISOString();
      if ((await tx.cohort.updateMany({where,data:{drawLocked:true,drawLockedAt:lockedAt}})).count!==1)
        throw new ExamDrawConflict();
      // Claim the entire live snapshot: drawing one group still locks this cohort. Only chosen groups get orders.
      for (const {teacher:t} of live) {
        const order=orders.get(t.id);
        if ((await claimExamProfile(tx,t,order === undefined ? {} : {drawOrder:order})).count!==1)
          throw new ExamDrawConflict();
      }
      return NextResponse.json({success:true,count:eligible.length,groups:[...groups.keys()],lockedAt});
    },{isolationLevel:"Serializable",timeout:10000});
  } catch (err) {
    if (examWriteConflict(err)) return drawChanged();
    console.error("PUT /api/final-exam error:", err);
    return drawError("抽签操作未完成，请刷新后重试",500);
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

    const existing = await prisma.teacherProfile.findUnique({ where: { id: teacherId }, include: scoreEvidenceInclude });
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
      if ((body.trainingRound !== undefined && existing.trainingRound !== body.trainingRound) ||
          (body.cohortId !== undefined && existing.cohortId !== body.cohortId)) return stale();
      // A same-round request can be withdrawn and proposed again to the same project.
      // Require the version rendered by the reviewer; the guarded update below handles races after this read.
      if (body.transferVersion !== existing.updatedAt.toISOString()) return NextResponse.json(
        { error: "转岗申请或学员资料已变化，请刷新后重新确认" }, { status: 409 }
      );
      if (action === "accept_transfer") {
        if (!examEntry(existing).eligible) return NextResponse.json({ error: entryError }, { status: 400 });
        if (!hasCurrentScore(existing)) return NextResponse.json({ error: missingScore }, { status: 400 });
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
          body: `${user.name} 已确认接收转入「${teacher.project}」，等待总监审批`,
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
          body: `${existing.pendingTransferProject} 未接收（${note || "退回原培训师"}），请重新评定（保留/二培/不通过）`,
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
      return NextResponse.json({ error: "请选择终试结论" }, { status: 400 });
    }

    // 兼容旧版「跨项目转岗」和最新「通过 + 附带转岗」
    const normalizedDecision = decision === "跨项目转岗" ? "通过" : decision;
    const project = typeof finalProject === "string" ? finalProject.trim() : "";
    const suggestedProj = project !== existing.project ? project : "";
    if ((decision === "跨项目转岗" && !suggestedProj) || (finalProject != null && typeof finalProject !== "string")) {
      return NextResponse.json({ error: "转岗须明确选择不同的目标项目" }, { status: 400 });
    }

    if (!["通过", "二培", "不通过"].includes(normalizedDecision)) {
      return NextResponse.json({ error: "终试结论仅支持「通过 / 二培 / 不通过」" }, { status: 400 });
    }

    // 如果项目主管旧通道直接点拍板且未给 decide_final_exam，兜底核验
    if (!userHasPermission(user, "decide_final_exam") && !canSuperviseTeacherProject(user, existing)) {
      return NextResponse.json({ error: "无权提交培训师的终试结论" }, { status: 403 });
    }

    const res = await applyAdmissionGateDecision(user, {
      teacherId,
      gate: "trainer",
      trainingRound:body.trainingRound, cohortId:body.cohortId,
      observedAt:body.observedAt, decisionVersion:body.decisionVersion,
      decision: normalizedDecision as "通过" | "二培" | "不通过",
      comment: typeof note === "string" ? note : "",
      finalClassRole,
      suggestedTransferProject: suggestedProj,
    });

    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ teacher: res.teacher });
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "P2025") return stale();
    console.error("PATCH /api/final-exam error:", err);
    return NextResponse.json({ error: "提交终试结论失败" }, { status: 500 });
  }
}
