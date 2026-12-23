import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  buildTeacherWhereForUser,
  getSessionUser,
  userHasPermission,
} from "@/lib/auth";
import {
  canAnalyzeTeacher,
  getAllowedAnalysisProjects,
} from "@/lib/teacher-summary-access";
import {
  buildAnalyticsInsight,
  buildTeacherInsight,
  classifyInsightIntent,
  maybePolishInsight,
} from "@/lib/ai-growth-insight";
import { businessDate } from "@/lib/retention";
import { PROJECTS, parseStringListJson } from "@/lib/domain";

const activeInsightRequests = new Set<string>();
const MAX_BODY_BYTES = 4096;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function parseIntent(value: unknown, question: string) {
  if (
    value === "overview" ||
    value === "issues" ||
    value === "commute_adaptation" ||
    value === "churn_patterns" ||
    value === "teaching_progress" ||
    value === "class_load" ||
    value === "hiring_progress"
  ) {
    return value;
  }
  return classifyInsightIntent(question);
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return json({ error: "请先登录。" }, 401);

  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return json({ error: "请按页面正常方式提交。" }, 415);
  }
  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return json({ error: "提交内容过长，请精简后再试。" }, 413);
  }

  if (activeInsightRequests.has(user.id)) {
    return json({ error: "正在生成中，请稍候再试。" }, 429);
  }
  activeInsightRequests.add(user.id);
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return json({ error: "提交内容过长，请精简后再试。" }, 413);
    }
    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return json({ error: "提交内容无法识别，请刷新页面后重试。" }, 400);
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return json({ error: "提交内容无法识别，请刷新页面后重试。" }, 400);
    }

    const scope = body.scope;
    if (scope !== "analytics" && scope !== "teacher") {
      return json({ error: "请选择要分析的范围。" }, 400);
    }

    if (scope === "analytics") {
      if (!userHasPermission(user, "view_analytics")) {
        return json({ error: "无权查看该范围的分析内容。" }, 403);
      }
      const config = await prisma.systemConfig.findUnique({
        where: { id: "default" },
        select: { projectsJson: true },
      });
      const configuredProjects = parseStringListJson(config?.projectsJson);
      const customProjects = configuredProjects.length ? configuredProjects : [...PROJECTS];
      const allowedProjects = getAllowedAnalysisProjects(user, customProjects);
      const requestedProject =
        typeof body.project === "string" ? body.project.trim() : "";
      const projectFilter = requestedProject || "全部";
      if (
        projectFilter !== "全部" &&
        !allowedProjects.includes(projectFilter)
      ) {
        return json({ error: "无权查看该项目的分析数据。" }, 403);
      }
      const targetProjects =
        projectFilter === "全部" ? allowedProjects : [projectFilter];

      const today = businessDate();
      const fiscalYear = Number(today.slice(0, 4));
      const [teachers, churns, targets] = await Promise.all([
        prisma.teacherProfile.findMany({
          where: {
            AND: [
              buildTeacherWhereForUser(user),
              { project: { in: targetProjects } },
            ],
          },
          select: {
            id: true,
            stage: true,
            project: true,
            onboardDate: true,
            churnRecord: {
              select: {
                leaveDate: true,
                leaveCategory: true,
                leaveReasonPrimary: true,
                leaveReasonSecondary: true,
                onboardDate: true,
                tenureDays: true,
              },
            },
            teachingMetrics: {
              orderBy: { period: "desc" },
              select: {
                period: true,
                trialConversionRate: true,
                classCount: true,
                campusCount: true,
                longRenewalRate: true,
                shortToLongRate: true,
              },
            },
            mentorshipLogs: {
              where: { logType: { not: "新师自打卡" } },
              select: {
                logType: true,
                logDate: true,
                observation: {
                  select: { dimension: true, setting: true, level: true },
                },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.churnRecord.findMany({
          where: { project: { in: targetProjects } },
          select: {
            project: true,
            onboardDate: true,
            leaveDate: true,
            leaveCategory: true,
            leaveReasonPrimary: true,
            leaveReasonSecondary: true,
            tenureDays: true,
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.projectAnnualTarget.findMany({
          where: {
            fiscalYear,
            project: { in: targetProjects },
          },
          select: {
            project: true,
            fiscalYear: true,
            hiringTargetCount: true,
            currentStagePlanPct: true,
            targetOnboardRate: true,
            targetRetention90: true,
            targetChurnRate: true,
            yoyOnboardCount: true,
            yoyRetention90: true,
            yoyRenewalRate: true,
            prevMonthRetention90: true,
            prevPeriodLabel: true,
          },
          orderBy: { project: "asc" },
        }),
      ]);

      const question =
        typeof body.question === "string" ? body.question : "";
      const rawStatus =
        typeof body.statusFilter === "string"
          ? body.statusFilter.trim()
          : typeof body.status === "string"
            ? body.status.trim()
            : "全部";
      const statusFilter =
        rawStatus === "在职新师" || rawStatus === "active"
          ? "在职新师"
          : rawStatus === "已离职新师" || rawStatus === "churned"
            ? "已离职新师"
            : "全部";
      const normalizedTeachers = teachers.map((teacher) => ({
        ...teacher,
        abilityObservations: teacher.mentorshipLogs.flatMap((log) =>
          log.observation ? [log.observation] : []
        ),
      }));
      const result = buildAnalyticsInsight({
        teachers: normalizedTeachers,
        churns,
        targets,
        intent: parseIntent(body.intent, question),
        statusFilter,
        projectLabel: projectFilter === "全部" ? "全部项目" : projectFilter,
        today,
        fiscalYear,
      });
      return json(await maybePolishInsight(result));
    }

    const teacherId =
      typeof body.teacherId === "string" ? body.teacherId.trim() : "";
    if (!teacherId) {
      return json({ error: "请选择要分析的新师。" }, 400);
    }
    const teacher = await prisma.teacherProfile.findUnique({
      where: { id: teacherId },
      select: {
        id: true,
        stage: true,
        project: true,
        mentorId: true,
        mentorName: true,
        pendingTransferProject: true,
        onboardDate: true,
        churnRecord: {
          select: { leaveDate: true, onboardDate: true },
        },
        mentorshipLogs: {
          where: { logType: { not: "新师自打卡" } },
          select: {
            logType: true,
            logDate: true,
            observation: {
              select: { dimension: true, setting: true, level: true },
            },
          },
        },
        onboardingEnrollments: {
          where: { status: { not: "已取消预排" } },
          select: { status: true, attendanceJson: true },
        },
        preService: {
          select: { totalPoints: true },
        },
        enrollments: {
          select: { status: true, totalPoints: true },
        },
        teachingMetrics: {
          orderBy: { period: "desc" },
          select: { period: true, trialConversionRate: true },
        },
      },
    });
    if (!teacher || !canAnalyzeTeacher(user, teacher)) {
      return json({ error: "无权查看该新师的分析内容。" }, 403);
    }
    const observations = teacher.mentorshipLogs.flatMap((log) =>
      log.observation ? [log.observation] : []
    );
    const result = buildTeacherInsight({
      teacher: {
        ...teacher,
        training: teacher.preService
          ? { points: teacher.preService.totalPoints }
          : null,
      },
      observations,
      today: businessDate(),
    });
    // 单人分析仅返回本地确定性汇总，不向外部模型发送个体精确指标
    return json(result);
  } catch {
    return json({ error: "暂时无法生成分析，请稍后再试。" }, 500);
  } finally {
    activeInsightRequests.delete(user.id);
  }
}
