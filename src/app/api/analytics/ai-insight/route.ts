import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  buildTeacherWhereForUser,
  canMentorTeacher,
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
import { businessDate, hasStarted, isCalendarDate } from "@/lib/retention";
import { PROJECTS, parseStringListJson } from "@/lib/domain";
import { buildStaffGrowthExtras } from "@/lib/teacher-growth-board";
import { displayInspectionConclusionLabel } from "@/lib/ui-copy";
import {
  MIN_GROUP_SIZE,
  SAFE_ANALYTICS_DIMENSIONS,
  checkDualSideSample,
  resolveAnalyticsPopulation,
} from "@/lib/analytics-population";

type RawInspectionRecord = {
  conclusion?: string | null;
  rowStatus?: string | null;
  scorePct?: number | null;
  isPotentialModel?: boolean | null;
  session?: { inspectionDate?: string | null } | null;
};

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

    const rawScope = typeof body.scope === "string" ? body.scope.trim() : "";
    const isPopulationScope = (value: string): value is "all_onboarded" | "closed_only" | "full_lifecycle" =>
      value === "all_onboarded" || value === "closed_only" || value === "full_lifecycle";
    const scope =
      rawScope === "analytics" || rawScope === "teacher"
        ? rawScope
        : isPopulationScope(rawScope)
          ? "analytics"
          : "";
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
      const canViewQualityDetail = userHasPermission(
        user,
        "view_quality_inspection_detail"
      );

      const today = businessDate();
      const fiscalYear = Number(today.slice(0, 4));
      const readFilterString = (value: unknown): string =>
        typeof value === "string" ? value.trim() : "";
      const cohortIdFilter = readFilterString(body.cohortId);
      const startDateFilter = readFilterString(body.startDate);
      const endDateFilter = readFilterString(body.endDate);
      const scopeFilter =
        readFilterString(body.populationScope) ||
        readFilterString(body.cohortScope) ||
        readFilterString(body.analyticsScope) ||
        (isPopulationScope(rawScope) ? rawScope : "");
      if (startDateFilter && !isCalendarDate(startDateFilter)) {
        return json({ error: "开始日期格式不正确。" }, 400);
      }
      if (endDateFilter && !isCalendarDate(endDateFilter)) {
        return json({ error: "结束日期格式不正确。" }, 400);
      }
      if (
        scopeFilter &&
        scopeFilter !== "all_onboarded" &&
        scopeFilter !== "closed_only" &&
        scopeFilter !== "full_lifecycle"
      ) {
        return json({ error: "统计范围不正确。" }, 400);
      }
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
            cohortId: true,
            education: true,
            schoolTag: true,
            channel: true,
            createdAt: true,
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
                score: true,
                scorePct: true,
                rubricScoresJson: true,
                sectionScoresJson: true,
                templateVersionId: true,
                templateVersion: { include: { family: true } },
                observation: {
                  select: { dimension: true, setting: true, level: true },
                },
              },
            },
            ...(canViewQualityDetail
              ? {
                  qualityInspectionRecords: {
                    orderBy: { createdAt: "desc" as const },
                    include: {
                      session: {
                        include: {
                          templateVersion: { include: { family: true } },
                        },
                      },
                    },
                  },
                }
              : {}),
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.churnRecord.findMany({
          where: { project: { in: targetProjects } },
          select: {
            teacherId: true,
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
      const population = resolveAnalyticsPopulation(teachers, {
        project: projectFilter,
        cohortId: cohortIdFilter,
        startDate: startDateFilter,
        endDate: endDateFilter,
        scope: scopeFilter,
      });
      const populationIds = new Set(population.map((teacher) => teacher.id));
      const scopedChurns = churns.filter((churn) => {
        if (churn.project && !targetProjects.includes(churn.project.trim())) return false;
        if (cohortIdFilter && cohortIdFilter !== "全部") {
          if (!churn.teacherId || !populationIds.has(churn.teacherId)) return false;
        }
        const refDate = churn.onboardDate || churn.leaveDate;
        if (startDateFilter && refDate < startDateFilter) return false;
        if (endDateFilter && refDate > endDateFilter) return false;
        return true;
      });
      const normalizedTeachers = population.teachers.map((teacher) => {
        const rawInspections: RawInspectionRecord[] = canViewQualityDetail
          ? (((teacher as { qualityInspectionRecords?: RawInspectionRecord[] })
              .qualityInspectionRecords ?? []) as RawInspectionRecord[])
          : [];
        const staffExtras = buildStaffGrowthExtras(
          {
            id: String(teacher.id ?? ""),
            mentorshipLogs: teacher.mentorshipLogs as never,
            qualityInspectionRecords: (canViewQualityDetail
              ? rawInspections
              : []) as never,
          },
          {
            includeQualityInspectionDetail: canViewQualityDetail,
            includePushedQualitySummary: canViewQualityDetail,
          }
        );
        return {
          ...teacher,
          abilityObservations: teacher.mentorshipLogs.flatMap((log) =>
            log.observation ? [log.observation] : []
          ),
          capabilityProfile: staffExtras.capabilityProfile,
          ...(canViewQualityDetail
            ? {
                qualityInspectionRecords: rawInspections.map((record) => ({
                  conclusion: record.conclusion ?? null,
                  rowStatus: record.rowStatus ?? null,
                  scorePct:
                    typeof record.scorePct === "number" ? record.scorePct : null,
                  inspectionDate: record.session?.inspectionDate ?? null,
                  isPotentialModel:
                    record.isPotentialModel === true ||
                    (displayInspectionConclusionLabel(record.conclusion) ===
                      "通过" &&
                      typeof record.scorePct === "number" &&
                      record.scorePct >= 90),
                })),
              }
            : {}),
        };
      });
      const result = buildAnalyticsInsight({
        teachers: normalizedTeachers,
        churns: scopedChurns,
        targets,
        intent: parseIntent(body.intent, question),
        statusFilter,
        projectLabel: projectFilter === "全部" ? "全部项目" : projectFilter,
        today,
        fiscalYear,
      });
      // 仅 5 类有限枚举维度可输出分组对比，且每组必须通过双边样本量保护（目标组 ≥5 且补集 ≥5）。
      const groupComparisons = SAFE_ANALYTICS_DIMENSIONS.map((dimension) => {
        const buckets = new Map<
          string,
          { count: number; started: number; regularized: number }
        >();
        for (const teacher of population.teachers) {
          const label = dimension.extract(teacher) || "未填写";
          const bucket = buckets.get(label) ?? { count: 0, started: 0, regularized: 0 };
          bucket.count += 1;
          if (hasStarted(teacher as never, today)) {
            bucket.started += 1;
            if (teacher.stage === "独立阶段") bucket.regularized += 1;
          }
          buckets.set(label, bucket);
        }
        const total = population.length;
        const rows = Array.from(buckets.entries())
          .map(([label, bucket]) => {
            // 双边保护按各指标实际分母判断（组内人数 / 已入职人数），而不是只看全量建档人数。
            const startedAllowed = checkDualSideSample(bucket.started, bucket.count);
            const regularizedAllowed = checkDualSideSample(bucket.regularized, bucket.count);
            const allowed = startedAllowed || regularizedAllowed;
            return {
              label,
              count: bucket.count,
              allowed,
              suppressed: !allowed,
              startedRate: startedAllowed
                ? Number(((bucket.started / bucket.count) * 100).toFixed(1))
                : null,
              regularizedRate: regularizedAllowed
                ? Number(((bucket.regularized / bucket.count) * 100).toFixed(1))
                : null,
            };
          })
          .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "zh-CN"));
        return {
          key: dimension.key,
          label: dimension.label,
          total,
          suppressedCount: rows.filter((row) => row.suppressed).length,
          rows,
        };
      });
      const response = await maybePolishInsight(result);
      return json({
        ...response,
        minGroupSize: MIN_GROUP_SIZE,
        safeDimensions: SAFE_ANALYTICS_DIMENSIONS.map((d) => ({
          key: d.key,
          label: d.label,
        })),
        groupComparisons,
        populationMeta: {
          totalCount: population.totalCount,
          count: population.count,
          filters: population.filters,
        },
      });
    }

    const teacherId =
      typeof body.teacherId === "string" ? body.teacherId.trim() : "";
    if (!teacherId) {
      return json({ error: "请选择要分析的新师。" }, 400);
    }
    const canViewQualityDetail = userHasPermission(
      user,
      "view_quality_inspection_detail"
    );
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
            score: true,
            scorePct: true,
            rubricScoresJson: true,
            sectionScoresJson: true,
            templateVersionId: true,
            templateVersion: { include: { family: true } },
            observation: {
              select: { dimension: true, setting: true, level: true },
            },
          },
        },
        qualityInspectionRecords: {
          orderBy: { createdAt: "desc" },
          include: {
            session: {
              include: {
                templateVersion: { include: { family: true } },
              },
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
    const isAssignedMentor = canMentorTeacher(user, teacher);
    const staffExtras = buildStaffGrowthExtras(
      {
        id: teacher.id,
        mentorshipLogs: teacher.mentorshipLogs as never,
        qualityInspectionRecords: teacher.qualityInspectionRecords as never,
      },
      {
        includeQualityInspectionDetail: canViewQualityDetail,
        includePushedQualitySummary: canViewQualityDetail || isAssignedMentor,
      }
    );
    const inspectionViews = staffExtras.qualityInspectionRecords;
    const nonAbsentInspections = inspectionViews
      .filter(
        (view) =>
          view.rowStatus !== "absent" &&
          displayInspectionConclusionLabel(view.conclusion) !== "请假"
      )
      .slice()
      .sort((a, b) =>
        String(b.inspectionDate || "").localeCompare(String(a.inspectionDate || ""))
      );
    const detailLevel: "full" | "pushed_summary" = canViewQualityDetail
      ? "full"
      : "pushed_summary";
    const latestInspection = nonAbsentInspections[0] ?? null;
    const qualityInspectionSummary =
      inspectionViews.length === 0
        ? null
        : {
            totalCount: inspectionViews.length,
            scoredCount: nonAbsentInspections.filter(
              (view) => view.rowStatus === "scored"
            ).length,
            passCount: nonAbsentInspections.filter(
              (view) =>
                displayInspectionConclusionLabel(view.conclusion) === "通过"
            ).length,
            recheckCount: nonAbsentInspections.filter(
              (view) =>
                displayInspectionConclusionLabel(view.conclusion) === "待复检"
            ).length,
            latestConclusion: latestInspection
              ? latestInspection.conclusion
              : null,
            latestDate: latestInspection?.inspectionDate || null,
            isPotentialModel:
              detailLevel === "full" &&
              latestInspection !== null &&
              displayInspectionConclusionLabel(latestInspection.conclusion) ===
                "通过" &&
              typeof latestInspection.scorePct === "number" &&
              latestInspection.scorePct >= 90,
            detailLevel,
          };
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
      qualityInspectionSummary,
      capabilityProfile: staffExtras.capabilityProfile,
    });
    // 单人分析仅返回本地确定性汇总，不向外部模型发送个体精确指标
    return json(result);
  } catch {
    return json({ error: "暂时无法生成分析，请稍后再试。" }, 500);
  } finally {
    activeInsightRequests.delete(user.id);
  }
}
