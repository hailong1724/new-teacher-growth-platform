import { NextRequest, NextResponse } from "next/server";
import { buildTeacherWhereForUser, canAccessTeacher, getSessionUser, userHasPermission, userHasRole, type SessionUser } from "@/lib/auth";
import { developmentSnapshot } from "@/lib/development";
import { PROJECT_LEAD_ROLES } from "@/lib/domain";
import { growthAccess } from "@/lib/growth";
import { AssistantError, draftLog, writeBrief } from "@/lib/growth-assistant";
import { boardEvidence, personalEvidence } from "@/lib/growth-brief";
import { canRecordPractice, courses } from "@/lib/practice";
import { readPractice } from "@/lib/practice-service";
import { prisma } from "@/lib/prisma";
import { projectInsights } from "@/lib/project-insights";
import { businessDate, isCalendarDate } from "@/lib/retention";
import { resolveAnalyticsPopulation } from "@/lib/analytics-population";

export const maxDuration = 75;
const running = new Set<string>();
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const denied = () => fail("无权使用此范围的培养助手。", 403);

async function board(user: SessionUser, body: Record<string, unknown>, course: string, today: string) {
  const { project, role, month } = body;
  if (typeof project !== "string" || typeof role !== "string" || typeof month !== "string" ||
    (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))) throw new AssistantError("请核对看板筛选条件。", 400);
  if (!userHasRole(user, ...PROJECT_LEAD_ROLES) || !userHasPermission(user, "view_analytics") ||
    !user.projects.length || (project && !user.projects.includes(project))) throw new AssistantError("无权解读此项目。", 403);
  const filterText = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const cohortId = filterText(body.cohortId);
  const startDate = filterText(body.startDate);
  const endDate = filterText(body.endDate);
  const scope = filterText(body.scope) || filterText(body.populationScope) || filterText(body.cohortScope);
  if (startDate && !isCalendarDate(startDate)) throw new AssistantError("请核对看板筛选开始日期。", 400);
  if (endDate && !isCalendarDate(endDate)) throw new AssistantError("请核对看板筛选结束日期。", 400);
  if (scope && scope !== "all_onboarded" && scope !== "closed_only" && scope !== "full_lifecycle") {
    throw new AssistantError("请核对看板统计范围。", 400);
  }
  const people = await prisma.teacherProfile.findMany({
    where: { AND: [buildTeacherWhereForUser(user), {
      project: { in: project ? [project] : user.projects }, classRole: role || undefined,
      onboardDate: month ? { startsWith: month } : { not: null }, churnRecord: null,
    }] },
    select: {
      id: true, mentorId: true, stage: true, project: true, classRole: true, onboardDate: true,
      cohortId: true, createdAt: true,
      mentorshipLogs: {
        where: { courseLevel: course, observation: { isNot: null }, logType: { not: "新师自打卡" } },
        orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
        select: { courseLevel: true, logDate: true, observation: { select: {
          dimension: true, level: true, setting: true, project: true, classRole: true,
        } } },
      },
      practiceEvents: { where: { course }, select: {
        id: true, project: true, classRole: true, revision: true, course: true, kind: true,
        occurredOn: true, relatedId: true, owner: true, dueDate: true, category: true,
      } },
    },
  });
  const population = resolveAnalyticsPopulation(people, {
    project: project || undefined,
    cohortId: cohortId || undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    scope: scope || undefined,
  });
  const scoped = population.teachers
    .filter(t => growthAccess(user, t).staff && canRecordPractice(t.stage, t.onboardDate, today))
    .map(t => ({ onboardDate: t.onboardDate, development: developmentSnapshot(t, today) }));
  return boardEvidence(projectInsights(scoped, course, today));
}

async function generate(user: SessionUser, body: Record<string, unknown>, signal: AbortSignal) {
  const { kind, teacherId, course } = body;
  if (typeof course !== "string" || !courses.includes(course)) return fail("请选择课型。", 400);
  const today = businessDate();
  let evidence;
  if (kind === "board") {
    evidence = await board(user, body, course, today);
  } else {
    if ((kind !== "draft" && kind !== "personal") || typeof teacherId !== "string" || !teacherId)
      return fail("请核对请求。", 400);
    const t = await prisma.teacherProfile.findUnique({ where: { id: teacherId }, select: {
      id: true, stage: true, mentorId: true, mentorName: true, project: true, classRole: true, onboardDate: true,
      assignmentLogs: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { id: true } },
    } });
    if (!t || !canAccessTeacher(user, t)) return denied();
    const access = growthAccess(user, t);
    if (!access.staff || !access.active) return denied();
    if (kind === "draft") {
      if (!access.write) return denied();
      return NextResponse.json(await draftLog(course, typeof body.note === "string" ? body.note : "", signal));
    }
    const data = await readPractice(t, user, today);
    if (!data.mentor && !data.lead) return denied();
    evidence = personalEvidence(data, course);
  }
  // 只用服务端重算的事实。页面内容已过期时防止解读与当前名单错位。
  if (JSON.stringify(body.facts) !== JSON.stringify(evidence.map(e => e.fact)))
    return fail("记录或筛选范围已变化，请刷新后再生成。", 409);
  return NextResponse.json(await writeBrief(kind, course, evidence, signal));
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return fail("请先登录。", 401);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return fail("请提交 JSON。", 415);
  if (Number(req.headers.get("content-length")) > 24000) return fail("请求内容过长。", 413);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("请核对请求。", 400);
  if (running.has(user.id)) return fail("已有草稿正在生成，请稍后再试。", 429);
  running.add(user.id);
  try {
    return await generate(user, body, req.signal);
  } catch (e) {
    if (e instanceof AssistantError) return fail(e.message, e.status);
    return fail("暂时无法生成草稿，请稍后再试。", 500);
  } finally {
    running.delete(user.id);
  }
}
