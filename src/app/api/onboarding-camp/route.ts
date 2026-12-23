import { attendanceDate, correctionBlock, participationLabel } from "@/lib/camp-attendance";
import { businessDate, isCalendarDate } from "@/lib/retention";
import { withRoleProjects } from "@/lib/role-project-store";
import { permitsProject, confirmedScope } from "@/lib/role-projects";
import { contestMark, judgeView } from "@/lib/judge-review";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { currentOfferReason, verifiedRoster } from "@/lib/offer-withdrawal-service";
import { pendingOnboarding, PREHIRE_BOOKING_CANCELLED } from "@/lib/offer-withdrawal";
import {
  canAccessTeacher,
  canMentorTeacher,
  getSessionUser,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { notifyBusinessEvent, sendWebhookNotification } from "@/lib/notifications";
import { computeEffectivePermissions, parseRolePermissions } from "@/lib/rbac";
import {
  DEFAULT_ONBOARDING_SCHEDULE,
  DEFAULT_REDEMPTION_WINDOWS,
  ONBOARDING_REDEMPTION_CATALOG,
  OnboardingScheduleDay,
  normalizeRoles,
} from "@/lib/domain";

const ELIGIBLE_STAGES = ["待入职", "岗前培训中", "项目试用期", "独立阶段"];

const ATTENDANCE_STATUSES = ["待签到", "已签到", "请假", "缺勤"];
const DAILY_ATTENDANCE_STATUSES = ["出勤", "请假", "迟到", "缺勤"];

class ActionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

async function lockBooking(tx: Prisma.TransactionClient, booking: { id: string; status: string; campId:string; teacherId: string }, historical = false) {
  // 与关营相同的锁顺序：先营期再报名。
  await lockCamp(tx, booking.campId, historical);
  if (booking.status !== (historical ? "已结营" : "在营") && booking.status !== PREHIRE_BOOKING_CANCELLED)
    throw new ActionError("营员安排已变化，请刷新后再操作。",409);
  if (booking.status === PREHIRE_BOOKING_CANCELLED) {
    throw new ActionError("这份预排已取消，不能再补记营期活动。", 409);
  }
  const locked = await tx.onboardingEnrollment.updateMany({
    where: { id: booking.id, status: booking.status },
    data: { status: booking.status },
  });
  if (!locked.count) throw new ActionError("营员安排已变化，请刷新后再操作。", 409);
  if (!historical) {
    const person = await tx.teacherProfile.findUniqueOrThrow({where:{id:booking.teacherId}});
    if (pendingOnboarding(person) && await currentOfferReason(tx,person))
      throw new ActionError("请人力核对本轮录用凭据后再登记营期活动。",409);
  }
}

async function lockCamp(tx:Prisma.TransactionClient, campId:string, historical = false) {
  const status = historical ? "已结营" : "进行中";
  const locked = await tx.onboardingCamp.updateMany({where:{id:campId,status}, data:{status}});
  if (!locked.count) throw new ActionError("营期已结束或状态有变化，请刷新核对。",409);
}

// 锁住营期再核对操作原因，过期页面不能在结营后无说明地改动历史。
async function correctionAudit(tx:Prisma.TransactionClient, actor:{id:string;name:string;role:string},
    campId:string, targetId:string, action:string, raw:unknown) {
  const camp = await tx.onboardingCamp.findUniqueOrThrow({where:{id:campId},select:{status:true}});
  const closed = camp.status === "已结营";
  await lockCamp(tx, campId, closed);
  const reason = typeof raw === "string" ? raw.trim() : "";
  if ((closed && !reason) || reason.length > 300)
    throw new ActionError("请核对营期，填写 300 字以内的更正原因。",409);
  return {operatorId:actor.id,operatorName:actor.name,operatorRole:actor.role,
    action:"camp_correction",targetType:"onboarding_camp",targetId:campId,
    detail:[action,targetId,camp.status,reason].filter(Boolean).join(" · ")};
}

function today(): string {
  return businessDate();
}

function isP2002(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

function parseSchedule(raw?: string | null): OnboardingScheduleDay[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (d): d is OnboardingScheduleDay =>
        Boolean(d) &&
        typeof d === "object" &&
        typeof (d as Record<string, unknown>).dayKey === "string" &&
        Boolean(String((d as Record<string, unknown>).dayKey).trim()) &&
        typeof (d as Record<string, unknown>).title === "string" &&
        Boolean(String((d as Record<string, unknown>).title).trim())
    );
  } catch {
    return [];
  }
}

/**
 * 校验前端提交的日程：未传则回落默认日程；传入则至少包含 1 个含 dayKey & title 的合法项。
 */
function normalizeSchedule(raw: unknown): OnboardingScheduleDay[] | null {
  if (raw === undefined || raw === null) return DEFAULT_ONBOARDING_SCHEDULE;
  if (!Array.isArray(raw)) return null;
  const valid = raw.filter(
    (d): d is OnboardingScheduleDay =>
      Boolean(d) &&
      typeof d === "object" &&
      typeof (d as Record<string, unknown>).dayKey === "string" &&
      Boolean(String((d as Record<string, unknown>).dayKey).trim()) &&
      typeof (d as Record<string, unknown>).title === "string" &&
      Boolean(String((d as Record<string, unknown>).title).trim())
  );
  return valid.length > 0 ? valid : null;
}

function parseAttendanceJson(raw?: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        out[k] = String(v ?? "");
      }
      return out;
    }
  } catch {
    // ignore malformed json
  }
  return {};
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const campIdParam = req.nextUrl.searchParams.get("campId") || "";

    const [camps, allTeachers, allEnrollments, allPointLogs, allRedemptions, allObservations, allContestScores, allDailyRecords] =
      await Promise.all([
        prisma.onboardingCamp.findMany({ orderBy: { startDate: "desc" } }),
        prisma.teacherProfile.findMany(),
        prisma.onboardingEnrollment.findMany({
          where: { status: { not: PREHIRE_BOOKING_CANCELLED } }, orderBy: { createdAt: "asc" },
        }),
        prisma.onboardingPointLog.findMany({ orderBy: { createdAt: "desc" } }),
        prisma.onboardingRedemption.findMany({ orderBy: { createdAt: "desc" } }),
        prisma.observationTask.findMany({ orderBy: { createdAt: "desc" } }),
        prisma.contestScore.findMany({ orderBy: { createdAt: "desc" } }),
        prisma.onboardingDailyRecord.findMany({ orderBy: [{ trainingDate: "desc" }, { createdAt: "desc" }] }),
      ]);

    const activeCamp =
      camps.find((c) => c.id === campIdParam) || camps[0] || null;
    const activeCampId = activeCamp?.id || "";

    const accessibleTeachers = await verifiedRoster(prisma,
      allTeachers.filter((t) => canAccessTeacher(user, t, "manage_onboarding_camp")));
    const teacherMap = new Map(accessibleTeachers.map((t) => [t.id, t]));

    const enrollments = allEnrollments
      .filter((e) => e.campId === activeCampId && teacherMap.has(e.teacherId))
      .map((e) => {
        const teacher = teacherMap.get(e.teacherId)!;
        const logs = allPointLogs.filter(
          (l) => l.campId === e.campId && l.teacherId === e.teacherId
        );
        const redemptions = allRedemptions.filter(
          (r) => r.campId === e.campId && r.teacherId === e.teacherId
        );
        const observations = allObservations.filter(
          (o) => o.campId === e.campId && o.teacherId === e.teacherId
        );
        const scores = allContestScores.filter(
          (s) => s.campId === e.campId && s.teacherId === e.teacherId
        );
        const dailyRecords = allDailyRecords.filter(
          (r) => r.campId === e.campId && r.teacherId === e.teacherId
        );

        const totalEarned = logs.reduce((sum, l) => sum + l.points, 0);
        const totalSpent = redemptions
          .filter((r) => r.status !== "已撤销")
          .reduce((sum, r) => sum + r.totalCost, 0);
        const availablePoints = totalEarned - totalSpent;
        const hasPassCard =
          e.hasPassCard ||
          redemptions.some((r) => r.itemKey === "pass_card" && r.status !== "已撤销");
        const confirmedObservations = observations.filter((o) => o.status === "已确认").length;
        const avgContestScore = scores.length
          ? Number(
              (scores.reduce((sum, s) => sum + s.totalScore, 0) / scores.length).toFixed(1)
            )
          : null;
        const contestAwards = Array.from(
          new Set(scores.map((s) => s.awardTag).filter(Boolean))
        );

        return {
          ...e,
          teacherName: teacher.name,
          teacherProject: teacher.project,
          teacherStage: teacher.stage,
          participation: participationLabel(teacher.onboardDate, teacher.stage, today(), parseAttendanceJson(e.attendanceJson),
            logs.some(l => l.category !== "出勤打卡" && l.points > 0) || scores.length > 0 ||
            observations.some(o => o.status !== "待完成"), observations.length > 0 || redemptions.length > 0 || logs.length > 0),
          mentorName: teacher.mentorName,
          attendance: parseAttendanceJson(e.attendanceJson),
          totalEarned,
          totalSpent,
          availablePoints,
          hasPassCard,
          confirmedObservations,
          avgContestScore,
          contestAwards,
          dailyRecords,
        };
      });

    // 新师只有自己的成绩时，没有比较对象。不要据此推断个人或所在队的全营排名。
    const ownOnly = userHasRole(user, "new_teacher") &&
      accessibleTeachers.every(t => t.id === user.teacherProfileId);
    const personalLeaderboard = ownOnly ? [] : enrollments
      .map((e) => ({
        teacherId: e.teacherId,
        teacherName: e.teacherName,
        teamName: e.teamName,
        project: e.teacherProject,
        totalEarned: e.totalEarned,
        totalSpent: e.totalSpent,
        availablePoints: e.availablePoints,
        hasPassCard: e.hasPassCard,
        confirmedObservations: e.confirmedObservations,
        avgContestScore: e.avgContestScore,
      }))
      .sort((a, b) => b.totalEarned - a.totalEarned);

    const teamMap = new Map<string, { totalEarned: number; memberCount: number }>();
    for (const e of ownOnly ? [] : enrollments) {
      const entry = teamMap.get(e.teamName) || { totalEarned: 0, memberCount: 0 };
      entry.totalEarned += e.totalEarned;
      entry.memberCount += 1;
      teamMap.set(e.teamName, entry);
    }
    const teamLeaderboard = Array.from(teamMap.entries())
      .map(([teamName, v]) => ({
        teamName,
        totalEarned: v.totalEarned,
        memberCount: v.memberCount,
        avgEarned: v.memberCount ? Number((v.totalEarned / v.memberCount).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.totalEarned - a.totalEarned);

    const enrolledIds = new Set(
      allEnrollments.filter((e) => e.campId === activeCampId).map((e) => e.teacherId)
    );
    const eligibleTeachers = accessibleTeachers
      .filter((t) => ELIGIBLE_STAGES.includes(t.stage) && !enrolledIds.has(t.id))
      .map((t) => ({
        id: t.id,
        name: t.name,
        project: t.project,
        stage: t.stage,
        mentorName: t.mentorName,
        targetCampus: t.targetCampus,
      }));

    const visible = (teacherId: string, campId: string) =>
      campId === activeCampId && teacherMap.has(teacherId);

    return NextResponse.json({
      camps,
      activeCamp,
      enrollments,
      ownOnly,
      personalLeaderboard,
      teamLeaderboard,
      eligibleTeachers,
      pointLogs: allPointLogs
        .filter((l) => visible(l.teacherId, l.campId))
        .map((l) => ({ ...l, teacherName: teacherMap.get(l.teacherId)?.name || "" })),
      redemptions: allRedemptions
        .filter((r) => visible(r.teacherId, r.campId))
        .map((r) => ({ ...r, teacherName: teacherMap.get(r.teacherId)?.name || "" })),
      observations: allObservations
        .filter((o) => visible(o.teacherId, o.campId))
        .map((o) => ({ ...o, teacherName: teacherMap.get(o.teacherId)?.name || "" })),
      contestScores: allContestScores
        .filter((s) => visible(s.teacherId, s.campId))
        .map((s) => ({ ...judgeView(s, user.id), teacherName: teacherMap.get(s.teacherId)?.name || "" })),
      dailyRecords: allDailyRecords
        .filter((r) => visible(r.teacherId, r.campId))
        .map((r) => ({ ...r, teacherName: teacherMap.get(r.teacherId)?.name || "" })),
      view: req.nextUrl.searchParams.get("view") || "default",
      redemptionCatalog: ONBOARDING_REDEMPTION_CATALOG,
      redemptionWindows: DEFAULT_REDEMPTION_WINDOWS,
    });
  } catch (err) {
    console.error("GET /api/onboarding-camp error:", err);
    return NextResponse.json({ error: "获取岗前训练营数据失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const action = String(body.action || "");
    const canManage = userHasPermission(user, "manage_onboarding_camp");

    // ---- create_camp ----
    if (action === "create_camp") {
      if (!canManage) {
        return NextResponse.json({ error: "无权创建岗前训练营" }, { status: 403 });
      }
      const name = String(body.name || "").trim();
      const startDate = String(body.startDate || "").trim();
      const endDate = String(body.endDate || "").trim();
      if (!name || !startDate || !endDate) {
        return NextResponse.json({ error: "营期名称、开营与结营日期必填" }, { status: 400 });
      }
      if (startDate > endDate) {
        return NextResponse.json({ error: "开营日期不能晚于结营日期" }, { status: 400 });
      }
      const schedule = normalizeSchedule(body.schedule);
      if (!schedule) {
        return NextResponse.json(
          { error: "营期日程至少需包含 1 个有效日程项（dayKey 与 title 必填）" },
          { status: 400 }
        );
      }
      const windows = Array.isArray(body.redemptionWindows)
        ? body.redemptionWindows
        : DEFAULT_REDEMPTION_WINDOWS;
      let camp;
      try {
        camp = await prisma.onboardingCamp.create({
          data: {
            name,
            startDate,
            endDate,
            status: body.status === "已结营" ? "已结营" : "进行中",
            opsOwnerName: String(body.opsOwnerName || user.name),
            scheduleJson: JSON.stringify(schedule),
            redemptionWindowsJson: JSON.stringify(windows),
          },
        });
      } catch (e) {
        if (isP2002(e)) {
          return NextResponse.json({ error: "营期名称已存在" }, { status: 400 });
        }
        throw e;
      }
      return NextResponse.json({ camp }, { status: 201 });
    }

    // ---- enroll_teachers ----
    if (action === "enroll_teachers") {
      if (!canManage) {
        return NextResponse.json({ error: "无权批量入营新师" }, { status: 403 });
      }
      const campId = String(body.campId || "");
      const teacherIds: string[] = Array.isArray(body.teacherIds)
        ? body.teacherIds.map((x: unknown) => String(x)).filter(Boolean)
        : [];
      const teamName = String(body.teamName || "笃行一队").trim() || "笃行一队";
      const camp = await prisma.onboardingCamp.findUnique({ where: { id: campId } });
      if (!camp) return NextResponse.json({ error: "营期不存在" }, { status: 404 });
      if (teacherIds.length === 0) {
        return NextResponse.json({ error: "请至少选择 1 位新师入营" }, { status: 400 });
      }

      const schedule = (() => {
        try {
          const parsed = JSON.parse(camp.scheduleJson) as Array<{ dayKey?: string }>;
          return Array.isArray(parsed) ? parsed : DEFAULT_ONBOARDING_SCHEDULE;
        } catch {
          return DEFAULT_ONBOARDING_SCHEDULE;
        }
      })();
      const defaultAttendance: Record<string, string> = {};
      for (const d of schedule) {
        if (d.dayKey) defaultAttendance[d.dayKey] = "待签到";
      }

      // 排营只登记培训关系，不能代替正式入职。与结营共用营期写锁。
      const results = await prisma.$transaction(async (tx) => {
        const active = await tx.onboardingCamp.updateMany({
          where: { id: campId, status: "进行中" },
          data: { status: "进行中" },
        });
        if (!active.count) return null;
        const rows = [];
        const selected = new Set(teacherIds);
        let unchanged = 0;
        for (const teacherId of selected) {
          const teacher = await tx.teacherProfile.findUnique({ where: { id: teacherId } });
          if (!teacher || !canAccessTeacher(user, teacher, "manage_onboarding_camp")) continue;
          if (!ELIGIBLE_STAGES.includes(teacher.stage)) continue;
          if (pendingOnboarding(teacher) && await currentOfferReason(tx, teacher)) continue;
          const uniqueKey = `${campId}_${teacherId}`;
          const existing = await tx.onboardingEnrollment.findUnique({ where: { uniqueKey } });
          if (existing) {
            // 重试不可改队，也不能把已经取消的预排恢复成在营。
            if (existing.campId === campId && existing.teacherId === teacherId && existing.status === "在营") unchanged++;
            continue;
          }
          // 与“放弃入职”串行核对；保持档案阶段及原时间戳不变。
          const claim = await tx.teacherProfile.updateMany({
            where: { id: teacherId, stage: teacher.stage, updatedAt: teacher.updatedAt },
            data: { updatedAt: teacher.updatedAt },
          });
          if (!claim.count) continue;
          rows.push(await tx.onboardingEnrollment.create({
            data: { uniqueKey, campId, teacherId, teamName, attendanceJson: JSON.stringify(defaultAttendance) },
          }));
        }
        return { enrollments: rows, enrolled: rows.length, unchanged, skipped: selected.size - rows.length - unchanged };
      });
      if (!results) return NextResponse.json({ error: "已结营的营期不能新增营员" }, { status: 400 });
      if (!results.enrolled && !results.unchanged) {
        return NextResponse.json({ ...results, error: `未新增营员，${results.skipped} 人未处理，请刷新核对名单和权限。` }, { status: 400 });
      }
      return NextResponse.json(results, { status: results.enrolled ? 201 : 200 });
    }

    // ---- mark_attendance ----
    if (action === "mark_attendance") {
      const campId = String(body.campId || "");
      const teacherId = String(body.teacherId || "");
      const dayKey = String(body.dayKey || "");
      const status = typeof body.status === "string" ? body.status : "";
      const camp = await prisma.onboardingCamp.findUnique({ where: { id: campId } });
      if (!camp) return NextResponse.json({ error: "营期不存在" }, { status: 404 });
      const historical = camp.status === "已结营";
      if (!dayKey) {
        return NextResponse.json({ error: "缺少签到日 dayKey" }, { status: 400 });
      }
      const schedule = parseSchedule(camp.scheduleJson);
      const validDayKeys = schedule.map((d) => d.dayKey);
      if (!validDayKeys.includes(dayKey)) {
        return NextResponse.json({ error: "无效的签到日程 dayKey" }, { status: 400 });
      }
      if (!ATTENDANCE_STATUSES.includes(status)) {
        return NextResponse.json({ error: "签到状态不合法" }, { status: 400 });
      }
      const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!teacher) return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });

      const isSelf =
        userHasRole(user, "new_teacher") && user.teacherProfileId === teacherId;
      if (isSelf && status !== "已签到") {
        return NextResponse.json({ error: "新师自助签到仅支持「已签到」状态" }, { status: 403 });
      }
      if (!canManage && !isSelf) {
        return NextResponse.json({ error: "无权为该新师签到" }, { status: 403 });
      }
      if (canManage && !canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
        return NextResponse.json({ error: "无权为该新师签到" }, { status: 403 });
      }

      const enrollment = await prisma.onboardingEnrollment.findUnique({
        where: { uniqueKey: `${campId}_${teacherId}` },
      });
      if (!enrollment) {
        return NextResponse.json({ error: "该新师尚未入营" }, { status: 404 });
      }

      const updated = await prisma.$transaction(async (tx) => {
        await lockBooking(tx, enrollment, historical);
        const current = await tx.onboardingCamp.findUniqueOrThrow({where:{id:campId}});
        if (current.scheduleJson !== camp.scheduleJson || current.startDate !== camp.startDate || current.endDate !== camp.endDate)
          throw new ActionError("日程已调整，请刷新核对。",409);
        const fresh = await tx.onboardingEnrollment.findUniqueOrThrow({where:{id:enrollment.id}});
        const attendance = parseAttendanceJson(fresh.attendanceJson);
        const prior = attendance[dayKey] || "待签到";
        const date = attendanceDate(current, schedule, dayKey);
        const reason = typeof body.reason === "string" ? body.reason.trim() : "";
        if (historical && (isSelf || prior === "待签到" || status === "待签到"))
          throw new ActionError("本期已结营，只能由营期统筹更正已有出勤。",409);
        if (isSelf && (date !== today() || !["待签到","已签到"].includes(prior)))
          throw new ActionError("仅开放当天的待签到日程，请联系营期统筹核对。",409);
        if (prior === status) return fresh;
        if (body.previousStatus != null && body.previousStatus !== prior)
          throw new ActionError("出勤已变化，请刷新核对。",409);
        if (prior === "待签到" && (!date || date > today()))
          throw new ActionError("日程未开放或日期待核对，请先核实课表。",409);
        if ((prior !== "待签到" || status !== "已签到" || date !== today()) && !reason)
          throw new ActionError("请填写补签或更正原因。");
        if (reason.length > 300) throw new ActionError("更正原因请控制在 300 字以内。");
        const logs = await tx.onboardingPointLog.findMany({where:{campId, teacherId}});
        const baseKey = `att_${campId}_${teacherId}_${dayKey}`;
        const correctionPrefix = "att_change:" + JSON.stringify([fresh.id,dayKey]) + ":";
        const credits = logs.filter(l => l.uniqueKey === baseKey || l.uniqueKey?.startsWith(correctionPrefix));
        const net = credits.reduce((sum,l) => sum + l.points,0);
        if (net !== (prior === "已签到" ? 5 : 0))
          throw new ActionError("原出勤与积分记录不一致，请联系营期统筹核对原始流水，未自动补分。",409);
        const points = (status === "已签到" ? 5 : 0) - net;
        if (points < 0) {
          const active = await tx.onboardingRedemption.findMany({where:{campId, teacherId, status:{not:"已撤销"}}});
          const block = correctionBlock(logs.reduce((sum,l) => sum + l.points, points), active);
          if (block) throw new ActionError(block,409);
        }
        attendance[dayKey] = status;
        const upd = await tx.onboardingEnrollment.update({
          where:{id:enrollment.id}, data:{attendanceJson:JSON.stringify(attendance)},
        });
        const detail = [date || "历史日程", schedule.find(d => d.dayKey === dayKey)?.title,
          prior + " → " + status, reason].filter(Boolean).join(" · ");
        if (points) await tx.onboardingPointLog.create({
          data:{
            uniqueKey: credits.length ? correctionPrefix + credits.length : baseKey, campId, teacherId,
            teamName:fresh.teamName, category:"出勤打卡", points, reason:detail,
            operatorName:user.name, logDate:today(),
          },
        });
        await tx.sensitiveAuditLog.create({data:{
          operatorId:user.id,operatorName:user.name,operatorRole:user.role,action:"camp_attendance",
          targetType:"onboarding_enrollment",targetId:fresh.id,detail:detail + " · 积分变化 " + points,
        }});
        return upd;
      });
      return NextResponse.json({ enrollment: updated });
    }

    // ---- add_points ----
    if (action === "add_points") {
      const campId = String(body.campId || "");
      const teacherId = String(body.teacherId || "");
      const category = String(body.category || "");
      const points = typeof body.points === "number" ? body.points : NaN;
      const reason = String(body.reason || "").trim();
      const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!teacher) return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
      const isMentor =
        userHasPermission(user, "record_mentorship") && canMentorTeacher(user, teacher);
      if (!canManage && !isMentor) {
        return NextResponse.json({ error: "无权录入营期积分（需营期统筹或带教导师）" }, { status: 403 });
      }
      if (!Number.isInteger(points) || points <= 0) {
        return NextResponse.json({ error: "积分必须为正整数" }, { status: 400 });
      }
      const validCategories = ["出勤打卡", "作业完成", "学习质量", "课堂表现与游戏", "导师磨课打分"];
      if (!validCategories.includes(category)) {
        return NextResponse.json({ error: "积分类别不合法" }, { status: 400 });
      }
      const enrollment = await prisma.onboardingEnrollment.findUnique({
        where: { uniqueKey: `${campId}_${teacherId}` },
      });
      if (!enrollment) {
        return NextResponse.json({ error: "该新师尚未入营" }, { status: 404 });
      }
      const log = await prisma.$transaction(async tx => {
        await lockBooking(tx, enrollment);
        if (category === "出勤打卡") throw new ActionError("请从课表与签到更正出勤，不能直接加出勤分。",409);
        return tx.onboardingPointLog.create({
          data: {
            campId,
            teacherId,
            teamName: enrollment.teamName,
            category,
            points,
            reason,
            operatorName: user.name,
            logDate: String(body.logDate || today()),
          },
        });
      });
      return NextResponse.json({ log }, { status: 201 });
    }

    // ---- redeem_item ----
    if (action === "redeem_item") {
      const campId = String(body.campId || "");
      const teacherId = String(body.teacherId || "");
      const itemKey = String(body.itemKey || "");
      const windowLabel = String(body.windowLabel || DEFAULT_REDEMPTION_WINDOWS[0]);
      const note = String(body.note || "").trim();
      const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!teacher) return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
      const isSelf =
        userHasRole(user, "new_teacher") && user.teacherProfileId === teacherId;
      if (!canManage && !isSelf) {
        return NextResponse.json({ error: "无权为该新师兑换积分商品" }, { status: 403 });
      }
      if (canManage && !canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
        return NextResponse.json({ error: "无权为该新师兑换积分商品" }, { status: 403 });
      }
      const item = ONBOARDING_REDEMPTION_CATALOG.find((i) => i.key === itemKey);
      if (!item) {
        return NextResponse.json({ error: "未知的兑换商品" }, { status: 400 });
      }
      let quantity = 1;
      if (itemKey !== "pass_card" && itemKey !== "yue_1v1") {
        const q = typeof body.quantity === "number" ? body.quantity : NaN;
        if (!Number.isInteger(q) || q < 1 || q > 99) {
          return NextResponse.json({ error: "兑换数量必须为 1-99 的整数" }, { status: 400 });
        }
        quantity = q;
      }

      const enrollment = await prisma.onboardingEnrollment.findUnique({
        where: { uniqueKey: `${campId}_${teacherId}` },
      });
      if (!enrollment) {
        return NextResponse.json({ error: "该新师尚未入营" }, { status: 404 });
      }

      const { redemption, totalEarned, availablePoints } = await prisma.$transaction(async (tx) => {
        // 先 touch enrollment 获取 SQLite 写锁，避免并发超兑
        await lockBooking(tx, enrollment);
        const [logs, redemptions] = await Promise.all([
          tx.onboardingPointLog.findMany({ where: { campId, teacherId } }),
          tx.onboardingRedemption.findMany({ where: { campId, teacherId } }),
        ]);
        const earned = logs.reduce((sum, l) => sum + l.points, 0);
        const activeRedemptions = redemptions.filter((r) => r.status !== "已撤销");
        const spent = activeRedemptions.reduce((sum, r) => sum + r.totalCost, 0);
        const available = earned - spent;
        const cost = item.unitCost * quantity;

        if (itemKey === "pass_card" && activeRedemptions.some((r) => r.itemKey === "pass_card")) {
          throw new ActionError("您已持有 PASS 卡，无需重复兑换");
        }
        if (itemKey === "yue_1v1" && activeRedemptions.some((r) => r.itemKey === "yue_1v1")) {
          throw new ActionError("您已兑换过圆姐 1v1 指导资格，请勿重复兑换");
        }
        if (earned < item.minEarned) {
          throw new ActionError(
            itemKey === "yue_1v1"
              ? "累计总积分满 90 分方可兑换圆姐 1v1 指导资格"
              : `累计总积分满 ${item.minEarned} 分方可兑换「${item.name}」`
          );
        }
        if (available < cost) {
          throw new ActionError(`可用积分不足：当前可用 ${available} 分，需 ${cost} 分`);
        }

        const created = await tx.onboardingRedemption.create({
          data: {
            campId,
            teacherId,
            windowLabel,
            itemKey,
            itemName: item.name,
            quantity,
            unitCost: item.unitCost,
            totalCost: cost,
            status: "已兑换",
            note,
            operatorName: user.name,
          },
        });
        if (itemKey === "pass_card") {
          await tx.onboardingEnrollment.update({
            where: { id: enrollment.id },
            data: { hasPassCard: true },
          });
        }
        return { redemption: created, totalEarned: earned, availablePoints: available };
      });

      if (itemKey === "yue_1v1") {
        await notifyBusinessEvent({
          eventType: "onboarding_camp",
          title: `圆姐 1v1 指导资格兑换：${teacher.name}`,
          body: `${teacher.name} 在岗前训练营累计 ${totalEarned} 分，已用 ${item.unitCost * quantity} 分兑换圆姐 1v1 指导资格，请安排指导时间。`,
          linkUrl: "/onboarding-camp",
          severity: "info",
          targets: [{ role: "teaching_center_mgr" }],
          webhookLines: [
            `新师：${teacher.name}（${teacher.project}）`,
            `累计积分 ${totalEarned}，本次消耗 ${item.unitCost * quantity} 分`,
            "请教学管理中心安排圆姐 1v1 指导档期",
          ],
        });
      }
      return NextResponse.json(
        { redemption, availablePoints: availablePoints - item.unitCost * quantity },
        { status: 201 }
      );
    }

    // ---- create_observation ----
    if (action === "create_observation") {
      const campId = String(body.campId || "");
      const teacherId = String(body.teacherId || "");
      const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!teacher) return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
      if (!canManage && !(userHasPermission(user, "record_mentorship") && canMentorTeacher(user, teacher))) {
        return NextResponse.json({ error: "无权创建周末入班听课任务" }, { status: 403 });
      }
      if (!canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
        return NextResponse.json({ error: "无权创建周末入班听课任务" }, { status: 403 });
      }
      const camp = await prisma.onboardingCamp.findUnique({ where: { id: campId } });
      if (!camp) return NextResponse.json({ error: "营期不存在" }, { status: 404 });
      const enrollment = await prisma.onboardingEnrollment.findUnique({
        where: { uniqueKey: `${campId}_${teacherId}` },
      });
      if (!enrollment) {
        return NextResponse.json({ error: "该新师尚未入营" }, { status: 400 });
      }
      const observeDate = String(body.observeDate || today());
      const observedTeacher = String(body.observedTeacher || "").trim();
      if (!observedTeacher) {
        return NextResponse.json({ error: "请填写被听课教师姓名" }, { status: 400 });
      }
      const task = await prisma.$transaction(async tx => {
        await lockBooking(tx, enrollment);
        return tx.observationTask.create({
          data: {
            campId,
            teacherId,
            observeDate,
            campus: String(body.campus || ""),
            observedTeacher,
            courseType: String(body.courseType || "常规课"),
            status: "待完成",
          },
        });
      });
      return NextResponse.json({ task }, { status: 201 });
    }

    // ---- submit_observation_reflection ----
    if (action === "submit_observation_reflection") {
      const taskId = String(body.taskId || "");
      const reflection = String(body.reflection || "").trim();
      if (!reflection) {
        return NextResponse.json({ error: "听课心得不能为空" }, { status: 400 });
      }
      const receipt = await prisma.$transaction(async tx => {
        const task = await tx.observationTask.findUnique({ where: { id: taskId }, include: {
          teacher: { select: { id: true, name: true, project: true, mentorId: true, mentorName: true } },
        } });
        if (!task) throw new ActionError("听课任务不存在", 404);
        const { teacher } = task;
        const isSelf = userHasRole(user, "new_teacher") && user.teacherProfileId === teacher.id;
        if ((!canManage && !isSelf) || !canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
          throw new ActionError("仅本人或负责该营员的营期统筹可提交听课心得", 403);
        }
        await lockCamp(tx, task.campId);
        const changed = await tx.observationTask.updateMany({
          where: { id: taskId, teacherId: teacher.id, status: "待完成" },
          data: { reflection, status: "待导师确认" },
        });
        if (!changed.count) throw new ActionError("该听课任务已提交心得或已完成确认，请刷新查看。", 409);
        const account = teacher.mentorId ? await tx.user.findUnique({
          where: { mentorProfileId: teacher.mentorId },
          select: { id: true, role: true, rolesJson: true, isActive: true, project:true, projectsJson:true },
        }) : null;
        let mentorId: string | null = null;
        if (account?.isActive && (confirmedScope(await withRoleProjects(tx,account))?.mentor.includes(teacher.project) ?? true) && account.id !== user.id && normalizeRoles(account.rolesJson, account.role).includes("mentor")) {
          const config = await tx.systemConfig.findUnique({ where: { id: "default" }, select: { rolePermissionsJson: true } });
          const permissions = computeEffectivePermissions(normalizeRoles(account.rolesJson, account.role),
            parseRolePermissions(config?.rolePermissionsJson));
          if (permissions.includes("record_mentorship") || permissions.includes("manage_onboarding_camp")) mentorId = account.id;
        }
        // 回执只说明站内待办去向，不承诺对方已读；旧状态值沿用，避免影响确认流程。
        const title = `听课心得待确认：${teacher.name} · ${task.observedTeacher}（${task.observeDate}）`;
        await tx.notification.create({ data: {
          eventType: "onboarding_camp", title, body: "请到岗前训练营查看并确认听课心得。",
          linkUrl: "/onboarding-camp", targetUserId: mentorId, targetRole: mentorId ? "" : "mentor_supervisor",
        } });
        return { task: await tx.observationTask.findUniqueOrThrow({ where: { id: taskId } }),
          recipient: mentorId ? "mentor" : "mentor_supervisor", title };
      });
      if (receipt.recipient === "mentor") {
        await sendWebhookNotification({ eventType: "onboarding_camp", title: receipt.title,
          lines: ["请到岗前训练营查看并确认听课心得。"], linkPath: "/onboarding-camp" });
      }
      return NextResponse.json({ task: receipt.task, recipient: receipt.recipient });
    }

    // ---- confirm_observation ----
    if (action === "confirm_observation") {
      const taskId = String(body.taskId || "");
      const mentorComment = String(body.mentorComment || "").trim();
      if (body.awardPoints !== undefined && typeof body.awardPoints !== "boolean") {
        return NextResponse.json({error:"请确认是否奖励积分"}, {status:400});
      }
      const awardPoints = body.awardPoints === true;
      const task = await prisma.observationTask.findUnique({ where: { id: taskId } });
      if (!task) return NextResponse.json({ error: "听课任务不存在" }, { status: 404 });
      const teacher = await prisma.teacherProfile.findUnique({ where: { id: task.teacherId } });
      if (!teacher) return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
      const isMentor =
        userHasPermission(user, "record_mentorship") && canMentorTeacher(user, teacher);
      if (!canManage && !isMentor) {
        return NextResponse.json({ error: "仅带教导师或营期统筹可确认听课任务" }, { status: 403 });
      }
      if (!canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
        return NextResponse.json({ error: "仅带教导师或营期统筹可确认听课任务" }, { status: 403 });
      }
      const updated = await prisma.$transaction(async (tx) => {
        await lockCamp(tx, task.campId);
        const upd = await tx.observationTask.updateMany({
          where: { id: taskId, status: "待导师确认" },
          data: {
            status: "已确认",
            mentorComment,
            confirmedBy: user.name,
            confirmedAt: today(),
          },
        });
        if (upd.count === 0) {
          throw new ActionError("该听课任务尚无心得提交或已完成确认");
        }
        if (awardPoints) {
          const enrollment = await tx.onboardingEnrollment.findUnique({
            where: { uniqueKey: `${task.campId}_${task.teacherId}` },
          });
          try {
            await tx.onboardingPointLog.create({
              data: {
                uniqueKey: `obs_${taskId}`,
                campId: task.campId,
                teacherId: task.teacherId,
                teamName: enrollment?.teamName || "",
                category: "课堂表现与游戏",
                points: 5,
                reason: "周末入班听课导师确认",
                operatorName: user.name,
                logDate: today(),
              },
            });
          } catch (e) {
            if (!isP2002(e)) throw e;
          }
        }
        return tx.observationTask.findUnique({ where: { id: taskId } });
      });
      return NextResponse.json({ task: updated });
    }

    // ---- submit_contest_score ----
    if (action === "submit_contest_score") {
      const campId = String(body.campId || "");
      const teacherId = String(body.teacherId || "");
      const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!teacher) return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
      if (user.teacherProfileId && teacherId === user.teacherProfileId) {
        return NextResponse.json({ error: "不能为自己的结营赛课打分" }, { status: 403 });
      }
      const canJudge =
        permitsProject(user, "manage_onboarding_camp", teacher.project) ||
        permitsProject(user, "judge_final_exam", teacher.project) ||
        (permitsProject(user, "record_mentorship", teacher.project) && (!user.roleProjects || canMentorTeacher(user, teacher))) ||
        permitsProject(user, "approve_probation", teacher.project);
      if (!canJudge || !canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
        return NextResponse.json({ error: "无权提交结营赛课评分" }, { status: 403 });
      }
      const camp = await prisma.onboardingCamp.findUnique({ where: { id: campId } });
      if (!camp) return NextResponse.json({ error: "营期不存在" }, { status: 404 });
      const enrollment = await prisma.onboardingEnrollment.findUnique({
        where: { uniqueKey: `${campId}_${teacherId}` },
      });
      if (!enrollment || enrollment.campId !== campId || enrollment.teacherId !== teacherId) {
        return NextResponse.json({ error: "该新师尚未入营" }, { status: 400 });
      }
      if (camp.status !== "进行中" || enrollment.status !== "在营") {
        return NextResponse.json({ error: "该营期已结束或营员不在营，不能再提交赛课评分。" }, { status: 409 });
      }
      const demoScore = contestMark(body.demoScore);
      const serviceScore = contestMark(body.serviceScore);
      if (demoScore === null || serviceScore === null) {
        return NextResponse.json({ error: "请分别填写展课和磨课服务分，分数须在 0–100 之间，可以填 0。" }, { status: 400 });
      }
      const totalScore = Number((demoScore * 0.6 + serviceScore * 0.4).toFixed(1));
      const awardTag = ["最佳展课奖", "最佳磨服奖", "最具潜力奖"].includes(String(body.awardTag))
        ? String(body.awardTag)
        : "";
      const judgeName = user.name.trim();
      if (!judgeName) return NextResponse.json({ error: "请先核对评委姓名" }, { status: 400 });
      const key = { campId, teacherId, judgeId: user.id };
      const marks = {
        lessonTopic: String(body.lessonTopic || "暑假课前3讲"),
        demoScore, serviceScore, totalScore, awardTag,
        strengths: String(body.strengths || ""),
        improvements: String(body.improvements || ""),
      };
      const score = await prisma.$transaction(async tx => {
        await lockBooking(tx, enrollment);
        const prior = await tx.contestScore.findUnique({ where: { campId_teacherId_judgeId: key } });
        if (!prior) {
          const legacy = await tx.contestScore.findMany({
            where: { campId, teacherId, judgeId: null }, select: { judgeName: true },
          });
          if (legacy.some(s => s.judgeName.trim() === judgeName)) {
            throw new ActionError("本营期已有同名的旧评分，请联系营期统筹核对，原评分未改动。", 409);
          }
        }
        return tx.contestScore.upsert({
          where: { campId_teacherId_judgeId: key },
          update: marks,
          create: { ...key, ...marks, judgeName },
        });
      });
      return NextResponse.json({ score: judgeView(score, user.id) }, { status: 201 });
    }

    // ---- upsert_daily_record ----
    if (action === "upsert_daily_record") {
      const campId = String(body.campId || "");
      const teacherId = String(body.teacherId || "");
      const trainingDate = String(body.trainingDate || "").trim();
      const attendanceStatus = String(body.attendanceStatus || "").trim();
      const dailyComment =
        typeof body.dailyComment === "string" ? body.dailyComment.trim() : "";
      if (!campId || !teacherId) {
        return NextResponse.json({ error: "缺少营期或新师信息" }, { status: 400 });
      }
      if (!isCalendarDate(trainingDate)) {
        return NextResponse.json({ error: "请填写有效的培训日期" }, { status: 400 });
      }
      if (!DAILY_ATTENDANCE_STATUSES.includes(attendanceStatus)) {
        return NextResponse.json({ error: "每日出勤状态不合法" }, { status: 400 });
      }
      if (dailyComment.length > 500) {
        return NextResponse.json({ error: "每日评语请控制在 500 字以内" }, { status: 400 });
      }
      const camp = await prisma.onboardingCamp.findUnique({ where: { id: campId } });
      if (!camp) return NextResponse.json({ error: "营期不存在" }, { status: 404 });
      const teacher = await prisma.teacherProfile.findUnique({ where: { id: teacherId } });
      if (!teacher) return NextResponse.json({ error: "新师档案不存在" }, { status: 404 });
      const isMentor =
        userHasPermission(user, "record_mentorship") && canMentorTeacher(user, teacher);
      const canManageDaily =
        canManage || isMentor || userHasPermission(user, "manage_teachers");
      if (!canManageDaily) {
        return NextResponse.json({ error: "无权维护岗前训练营每日记录" }, { status: 403 });
      }
      if (canManage && !isMentor && !canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
        return NextResponse.json({ error: "无权维护该新师的每日记录" }, { status: 403 });
      }
      const enrollment = await prisma.onboardingEnrollment.findUnique({
        where: { uniqueKey: `${campId}_${teacherId}` },
      });
      if (!enrollment || enrollment.status === PREHIRE_BOOKING_CANCELLED) {
        return NextResponse.json({ error: "该新师尚未入营" }, { status: 404 });
      }
      const dailyRecord = await prisma.onboardingDailyRecord.upsert({
        where: {
          campId_teacherId_trainingDate: { campId, teacherId, trainingDate },
        },
        update: {
          attendanceStatus,
          dailyComment,
          recordedBy: user.name,
        },
        create: {
          campId,
          teacherId,
          trainingDate,
          attendanceStatus,
          dailyComment,
          recordedBy: user.name,
        },
      });
      return NextResponse.json({ dailyRecord, record: dailyRecord });
    }

    return NextResponse.json({ error: "不支持的操作类型" }, { status: 400 });
  } catch (err) {
    if (err instanceof ActionError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/onboarding-camp error:", err);
    return NextResponse.json({ error: "岗前训练营操作失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const action = String(body.action || "");
    const canManage = userHasPermission(user, "manage_onboarding_camp");
    if (!canManage) {
      return NextResponse.json({ error: "无权执行该营期管理操作" }, { status: 403 });
    }

    // ---- update_camp ----
    if (action === "update_camp") {
      const campId = String(body.campId || "");
      const existing = await prisma.onboardingCamp.findUnique({ where: { id: campId } });
      if (!existing) return NextResponse.json({ error: "营期不存在" }, { status: 404 });
      if (body.status !== undefined && !["进行中", "已结营"].includes(body.status)) {
        return NextResponse.json({ error: "无效的营期状态" }, { status: 400 });
      }
      const nextStart =
        body.startDate !== undefined ? String(body.startDate) || existing.startDate : existing.startDate;
      const nextEnd =
        body.endDate !== undefined ? String(body.endDate) || existing.endDate : existing.endDate;
      if (nextStart > nextEnd) {
        return NextResponse.json({ error: "开营日期不能晚于结营日期" }, { status: 400 });
      }
      if (body.schedule !== undefined) {
        const schedule = normalizeSchedule(body.schedule);
        if (!schedule) {
          return NextResponse.json(
            { error: "营期日程至少需包含 1 个有效日程项（dayKey 与 title 必填）" },
            { status: 400 }
          );
        }
      }
      let camp;
      try {
        camp = await prisma.$transaction(async (tx) => {
          const updated = await tx.onboardingCamp.update({
            where: { id: campId },
            data: {
              name: body.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
              startDate: nextStart,
              endDate: nextEnd,
              status:
                body.status !== undefined
                  ? body.status === "已结营"
                    ? "已结营"
                    : "进行中"
                  : existing.status,
              opsOwnerName:
                body.opsOwnerName !== undefined ? String(body.opsOwnerName) : existing.opsOwnerName,
              scheduleJson:
                body.schedule !== undefined
                  ? JSON.stringify(normalizeSchedule(body.schedule))
                  : existing.scheduleJson,
            },
          });
          if (body.status && !hasGlobalTeacherScope(user,"manage_onboarding_camp")) {
            const members = await tx.teacherProfile.findMany({
              where: { onboardingEnrollments: { some: { campId, status: { not: PREHIRE_BOOKING_CANCELLED } } } },
              select: { id: true, project: true, mentorId: true, mentorName: true },
            });
            if (members.some(t => !canAccessTeacher(user, t, "manage_onboarding_camp"))) throw new Error("CAMP_SCOPE");
          }
          if (body.status === "已结营") {
            await tx.onboardingEnrollment.updateMany({
              where: { campId, status: "在营" },
              data: { status: "已结营" },
            });
            await tx.teacherProfile.updateMany({
              where: {
                stage: "岗前培训中",
                onboardDate: { not: null },
                NOT: { onboardDate: "" },
                onboardingEnrollments: {
                  some: { campId, status: "已结营" },
                  none: { status: "在营", camp: { status: "进行中" } },
                },
              },
              data: { stage: "项目试用期" },
            });
          } else if (body.status === "进行中") {
            // 重开营期仅恢复营员关系，不回退已进入试用期的新师。
            await tx.onboardingEnrollment.updateMany({ where: { campId, status: "已结营" }, data: { status: "在营" } });
          }
          return updated;
        });
      } catch (e) {
        if (e instanceof Error && e.message === "CAMP_SCOPE") {
          return NextResponse.json({ error: "营期含权限范围外的学员，无法变更状态" }, { status: 403 });
        }
        if (isP2002(e)) {
          return NextResponse.json({ error: "营期名称已存在" }, { status: 400 });
        }
        throw e;
      }
      return NextResponse.json({ camp });
    }

    // ---- revoke_redemption ----
    if (action === "revoke_redemption") {
      const redemptionId = String(body.redemptionId || "");
      const existing = await prisma.onboardingRedemption.findUnique({
        where: { id: redemptionId },
      });
      if (!existing) return NextResponse.json({ error: "兑换记录不存在" }, { status: 404 });
      if (existing.status === "已撤销") {
        return NextResponse.json({ error: "该兑换记录已撤销，请勿重复操作" }, { status: 400 });
      }
      const teacher = await prisma.teacherProfile.findUnique({where:{id:existing.teacherId}});
      if (!teacher || !canAccessTeacher(user, teacher, "manage_onboarding_camp")) return NextResponse.json({error:"无权撤销该兑换"}, {status:403});
      const redemption = await prisma.$transaction(async (tx) => {
        const audit = await correctionAudit(tx,user,existing.campId,redemptionId,"撤销兑换 · " + existing.totalCost + " 分",body.reason);
        const upd = await tx.onboardingRedemption.update({
          where: { id: redemptionId, status:existing.status },
          data: { status: "已撤销", operatorName: user.name },
        });
        await tx.sensitiveAuditLog.create({data:audit});
        // 重算 PASS 卡持有状态
        const remainingPass = await tx.onboardingRedemption.findFirst({
          where: {
            campId: existing.campId,
            teacherId: existing.teacherId,
            itemKey: "pass_card",
            status: { not: "已撤销" },
          },
        });
        await tx.onboardingEnrollment.updateMany({
          where: { uniqueKey: `${existing.campId}_${existing.teacherId}` },
          data: { hasPassCard: Boolean(remainingPass) },
        });
        return upd;
      });
      return NextResponse.json({ redemption });
    }

    return NextResponse.json({ error: "不支持的操作类型" }, { status: 400 });
  } catch (err) {
    if (err instanceof ActionError) return NextResponse.json({error:err.message},{status:err.status});
    console.error("PATCH /api/onboarding-camp error:", err);
    return NextResponse.json({ error: "更新岗前训练营失败" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const type = req.nextUrl.searchParams.get("type") || "";
    const reason = (await req.json().catch(() => null))?.reason;
    const id = req.nextUrl.searchParams.get("id") || "";
    if (!id) return NextResponse.json({ error: "缺少删除目标 id" }, { status: 400 });
    const canManage = userHasPermission(user, "manage_onboarding_camp");

    // ---- camp ----
    if (type === "camp") {
      if (!canManage) {
        return NextResponse.json({ error: "无权删除营期" }, { status: 403 });
      }
      const camp = await prisma.onboardingCamp.findUnique({ where: { id } });
      if (!camp) return NextResponse.json({ error: "营期不存在" }, { status: 404 });
      const [enrollCount, logCount, redemptionCount, observationCount, contestCount, dailyCount] =
        await Promise.all([
          prisma.onboardingEnrollment.count({ where: { campId: id } }),
          prisma.onboardingPointLog.count({ where: { campId: id } }),
          prisma.onboardingRedemption.count({ where: { campId: id } }),
          prisma.observationTask.count({ where: { campId: id } }),
          prisma.contestScore.count({ where: { campId: id } }),
          prisma.onboardingDailyRecord.count({ where: { campId: id } }),
        ]);
      if (
        enrollCount > 0 ||
        logCount > 0 ||
        redemptionCount > 0 ||
        observationCount > 0 ||
        contestCount > 0 ||
        dailyCount > 0
      ) {
        return NextResponse.json(
          { error: "该营期已有营员、积分、兑换、听课或赛课数据，禁止删除；请先清空或走结营归档" },
          { status: 400 }
        );
      }
      await prisma.onboardingCamp.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }

    // ---- point_log ----
    if (type === "point_log") {
      if (!canManage) {
        return NextResponse.json({ error: "无权删除积分流水" }, { status: 403 });
      }
      const log = await prisma.onboardingPointLog.findUnique({ where: { id } });
      if (!log) return NextResponse.json({ error: "积分流水不存在" }, { status: 404 });
      if (log.category === "出勤打卡" || log.uniqueKey?.startsWith("att_"))
        return NextResponse.json({error:"出勤流水保留原始记录，请在课表与签到中更正。"}, {status:409});
      if (log.teacherId) {
        const teacher = await prisma.teacherProfile.findUnique({ where: { id: log.teacherId } });
        if (teacher && !canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
          return NextResponse.json({ error: "无权删除非管辖项目的新师积分流水" }, { status: 403 });
        }
      }
      const failure = await prisma.$transaction(async (tx) => {
        const audit = await correctionAudit(tx,user,log.campId,id,"撤销误记积分 · " + log.points + " 分",reason);
        // 先 touch enrollment 获取 SQLite 写锁，避免并发兑换/删除导致积分透支
        const enrollment = await tx.onboardingEnrollment.findUnique({
          where: { uniqueKey: `${log.campId}_${log.teacherId}` },
        });
        if (enrollment) {
          await tx.onboardingEnrollment.update({
            where: { id: enrollment.id },
            data: { status: enrollment.status },
          });
        }
        const [logs, redemptions] = await Promise.all([
          tx.onboardingPointLog.findMany({
            where: { campId: log.campId, teacherId: log.teacherId },
          }),
          tx.onboardingRedemption.findMany({
            where: { campId: log.campId, teacherId: log.teacherId, status: { not: "已撤销" } },
          }),
        ]);
        const earnedAfter = logs
          .filter((l) => l.id !== id)
          .reduce((sum, l) => sum + l.points, 0);
        const spent = redemptions.reduce((sum, r) => sum + r.totalCost, 0);
        if (earnedAfter - spent < 0) {
          return "删除该流水将导致可用积分为负（积分已被兑换消耗），禁止删除";
        }
        if (redemptions.some((r) => r.itemKey === "yue_1v1") && earnedAfter < 90) {
          return "该新师已兑换圆姐 1v1 资格，删除后累计积分将低于 90 分门槛，禁止删除";
        }
        const del = await tx.onboardingPointLog.deleteMany({ where: { id } });
        if (del.count === 0) return "__NOT_FOUND__";
        await tx.sensitiveAuditLog.create({data:audit});
        return "";
      });
      if (failure === "__NOT_FOUND__") {
        return NextResponse.json({ error: "积分流水不存在" }, { status: 404 });
      }
      if (failure) {
        return NextResponse.json({ error: failure }, { status: 400 });
      }
      return NextResponse.json({ ok: true });
    }

    // ---- contest_score ----
    if (type === "contest_score") {
      const existing = await prisma.contestScore.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "赛课评分不存在" }, { status: 404 });
      const teacher = await prisma.teacherProfile.findUnique({ where: { id: existing.teacherId } });
      if (!teacher || !canAccessTeacher(user, teacher, "manage_onboarding_camp")) {
        return NextResponse.json({ error: "无权删除非管辖项目的赛课评分" }, { status: 403 });
      }
      const canJudgeDelete =
        userHasPermission(user, "manage_onboarding_camp") ||
        (existing.judgeId === user.id &&
          (userHasPermission(user, "judge_final_exam") ||
            userHasPermission(user, "record_mentorship") ||
            userHasPermission(user, "approve_probation")));
      if (!canJudgeDelete) {
        return NextResponse.json({ error: "仅评委本人或营期统筹可删除赛课评分" }, { status: 403 });
      }
      await prisma.$transaction(async tx => {
        const audit = await correctionAudit(tx,user,existing.campId,id,"撤销赛课评分",reason);
        await tx.contestScore.delete({where:{id}});
        await tx.sensitiveAuditLog.create({data:audit});
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "不支持的删除类型" }, { status: 400 });
  } catch (err) {
    if (err instanceof ActionError) return NextResponse.json({error:err.message},{status:err.status});
    console.error("DELETE /api/onboarding-camp error:", err);
    return NextResponse.json({ error: "删除失败" }, { status: 500 });
  }
}
