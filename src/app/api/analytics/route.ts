import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getScopedProjects,
  getSessionUser,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import {
  CLOSED_OUTCOME_STAGES,
  OFFICIAL_METRIC_ROLES,
  ONBOARDED_STAGES,
  PROJECTS,
  calcTenureDays,
} from "@/lib/domain";
import {
  COHORT_SCOPES,
  computeGpiDeepAnalysis,
  computePivotTable,
  discoverSignificantFactors,
  evaluateSavedMetrics,
  getDimensionCatalog,
} from "@/lib/analytics-engine";

function calcPositiveDaysBetween(
  startStr?: string | null,
  endStr?: string | null
): number | null {
  if (!startStr || !endStr) return null;
  const s = new Date(startStr).getTime();
  const e = new Date(endStr).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return null;
  const days = Math.round((e - s) / (1000 * 86400));
  return days > 0 ? days : null;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "view_analytics")) {
      return NextResponse.json({ error: "无权查看全局分析数据" }, { status: 403 });
    }

    const searchParams = req.nextUrl.searchParams;
    const dim1 = searchParams.get("dim1") || "gpi_stress_band";
    const dim2 = searchParams.get("dim2") || "";
    const scope = searchParams.get("scope") || "all_onboarded";
    const cohortIdFilter = searchParams.get("cohortId") || "全部";
    const projectFilter = searchParams.get("project") || "全部";
    const startDateFilter = (searchParams.get("startDate") || "").trim();
    const endDateFilter = (searchParams.get("endDate") || "").trim();

    const canSeeTickets = userHasPermission(user, "handle_support_tickets");
    const showSensitiveGpi = userHasPermission(user, "view_sensitive_gpi");

    const [
      allTeachers,
      allChurns,
      allMentors,
      cohorts,
      config,
      savedRules,
      allAlertLogs,
      allSupportTickets,
    ] = await Promise.all([
      prisma.teacherProfile.findMany({
        include: {
          cohort: true,
          assessment: true,
          preService: true,
          finalExams: { orderBy: { createdAt: "desc" }, take: 1 },
          probationReview: true,
          churnRecord: true,
          teachingMetrics: { orderBy: { period: "desc" } },
        },
      }),
      prisma.churnRecord.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.mentorProfile.findMany({
        include: { teachers: true },
      }),
      prisma.cohort.findMany({ orderBy: { startDate: "desc" } }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
      prisma.savedAnalyticsMetric.findMany({
        where: {
          OR: [{ scope: "official" }, { ownerId: user.id }],
        },
        orderBy: [{ scope: "asc" }, { createdAt: "desc" }],
      }),
      prisma.mentorshipLog.findMany({
        where: { isAlert: true },
        include: {
          teacher: {
            select: { project: true, cohortId: true, onboardDate: true, createdAt: true },
          },
        },
      }),
      canSeeTickets
        ? prisma.teacherSupportTicket.findMany({
            include: {
              teacher: {
                select: { project: true, cohortId: true, onboardDate: true, createdAt: true },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const shortChurnDays = config?.shortChurnDays ?? 90;
    const pointsThreshold = config?.pointsThreshold ?? 50;
    const onboardedSet = new Set<string>(ONBOARDED_STAGES);
    const closedSet = new Set<string>(CLOSED_OUTCOME_STAGES);

    const matchesTimeAndCohort = (item: {
      cohortId?: string | null;
      onboardDate?: string | null;
      createdAt: Date;
    }): boolean => {
      if (cohortIdFilter && cohortIdFilter !== "全部") {
        if (item.cohortId !== cohortIdFilter) return false;
      }
      const refDate = item.onboardDate || item.createdAt.toISOString().slice(0, 10);
      if (startDateFilter && refDate < startDateFilter) return false;
      if (endDateFilter && refDate > endDateFilter) return false;
      return true;
    };

    const isTrueShortChurnTeacher = (t: (typeof allTeachers)[number]) => {
      if (t.stage === "短期离职") return true;
      if (t.stage === "试用期淘汰") {
        const days =
          t.churnRecord?.tenureDays ??
          calcTenureDays(t.onboardDate, t.churnRecord?.leaveDate);
        return days > 0 ? days <= shortChurnDays : true;
      }
      return false;
    };

    const calcRegDaysList = (list: typeof allTeachers): number | null => {
      const days = list
        .filter((t) => t.stage === "独立阶段")
        .map((t) =>
          calcPositiveDaysBetween(
            t.onboardDate,
            t.probationReview?.approvedAt || t.probationReview?.reviewedAt
          )
        )
        .filter((d): d is number => d !== null);
      return days.length
        ? Math.round(days.reduce((a, b) => a + b, 0) / days.length)
        : null;
    };

    // Step A: 在做项目隔离前，先按时间/期次筛选计算全事业线均值基准（orgBenchmarks）
    const orgTimeFiltered = allTeachers.filter(matchesTimeAndCohort);
    const orgOnboardedPool = orgTimeFiltered.filter((t) => onboardedSet.has(t.stage));
    const orgPassedCount = orgTimeFiltered.filter(
      (t) => t.stage === "待入职" || onboardedSet.has(t.stage)
    ).length;
    const orgRegCount = orgTimeFiltered.filter((t) => t.stage === "独立阶段").length;
    const orgShortCount = orgOnboardedPool.filter(isTrueShortChurnTeacher).length;
    const orgConvs = orgTimeFiltered
      .map((t) => t.teachingMetrics[0]?.trialConversionRate)
      .filter((v): v is number => typeof v === "number" && v > 0);
    const orgBenchmarks = {
      orgTotal: orgTimeFiltered.length,
      orgOnboarded: orgOnboardedPool.length,
      orgPassRate: orgTimeFiltered.length
        ? Math.round((orgPassedCount / orgTimeFiltered.length) * 100)
        : 0,
      orgRegRate: orgOnboardedPool.length
        ? Math.round((orgRegCount / orgOnboardedPool.length) * 100)
        : 0,
      orgShortChurnRate: orgOnboardedPool.length
        ? Math.round((orgShortCount / orgOnboardedPool.length) * 100)
        : 0,
      orgAvgConversion: orgConvs.length
        ? Number((orgConvs.reduce((a, b) => a + b, 0) / orgConvs.length).toFixed(1))
        : 0,
      orgAvgDaysToRegularize: calcRegDaysList(orgTimeFiltered),
    };

    // Step B: 项目经理/项目主管分级数据隔离与筛选器过滤
    const isProjectScoped =
      !hasGlobalTeacherScope(user) && userHasRole(user, "project_manager", "project_supervisor");
    const scopedProjects = getScopedProjects(user) || [];

    const isProjectAllowed = (proj: string): boolean => {
      if (isProjectScoped && !scopedProjects.includes(proj)) return false;
      if (projectFilter && projectFilter !== "全部" && proj !== projectFilter) return false;
      return true;
    };

    const teachers = orgTimeFiltered.filter((t) => isProjectAllowed(t.project));

    const churns = allChurns.filter((c) => {
      if (!isProjectAllowed(c.project.trim())) return false;
      const refDate = c.onboardDate || c.leaveDate;
      if (startDateFilter && refDate < startDateFilter) return false;
      if (endDateFilter && refDate > endDateFilter) return false;
      return true;
    });

    const mentors = allMentors.filter((m) => isProjectAllowed(m.project));

    const alertLogs = allAlertLogs.filter(
      (al) =>
        isProjectAllowed(al.teacher.project) &&
        matchesTimeAndCohort({
          cohortId: al.teacher.cohortId,
          onboardDate: al.teacher.onboardDate,
          createdAt: al.teacher.createdAt,
        })
    );

    const supportTickets = allSupportTickets.filter(
      (tk) =>
        isProjectAllowed(tk.teacher.project) &&
        matchesTimeAndCohort({
          cohortId: tk.teacher.cohortId,
          onboardDate: tk.teacher.onboardDate,
          createdAt: tk.teacher.createdAt,
        })
    );

    // 1. 端到端全链路漏斗
    const funnel = [
      { stage: "建档", count: teachers.length },
      {
        stage: `积分≥${pointsThreshold}`,
        count: teachers.filter((t) => (t.preService?.totalPoints ?? 0) >= pointsThreshold)
          .length,
      },
      {
        stage: "终试通过",
        count: teachers.filter(
          (t) => t.stage === "待入职" || onboardedSet.has(t.stage)
        ).length,
      },
      {
        stage: "已入职",
        count: teachers.filter((t) => onboardedSet.has(t.stage)).length,
      },
      {
        stage: "已转正",
        count: teachers.filter((t) => t.stage === "独立阶段").length,
      },
      {
        stage: "优秀新师",
        count: teachers.filter((t) => t.isExcellent).length,
      },
    ];

    // 2. 动态多维探索、自动异常发现、GPI 深度归因与已固化指标评估
    const onboardedPool = teachers.filter((t) => onboardedSet.has(t.stage));
    const overallTrueShortCount = onboardedPool.filter(isTrueShortChurnTeacher).length;
    const overallTrueShortRate = onboardedPool.length
      ? Math.round((overallTrueShortCount / onboardedPool.length) * 100)
      : 0;

    const pivotResult = computePivotTable(teachers, dim1, dim2, scope, pointsThreshold);
    const discoveries = discoverSignificantFactors(teachers, scope, pointsThreshold);
    const rawGpiDeepAnalysis = computeGpiDeepAnalysis(teachers);
    const gpiDeepAnalysis = showSensitiveGpi
      ? rawGpiDeepAnalysis
      : {
          assessedCount: 0,
          retainedCount: 0,
          probationCount: 0,
          lostCount: 0,
          core: [],
          riskItems: [],
          competencies: [],
          values: [],
          topPredictors: [],
          byRecommendation: [],
          byRiskLevel: [],
        };
    const savedMetrics = evaluateSavedMetrics(teachers, savedRules, pointsThreshold);

    // 3. 数据沉淀成熟度与缺失字段审计
    const closedLoopCount = teachers.filter(
      (t) => closedSet.has(t.stage) || t.stage === "职前淘汰"
    ).length;
    const incompleteTeachers = teachers
      .filter((t) => !["职前淘汰", "短期离职", "常规离职", "试用期淘汰"].includes(t.stage))
      .map((t) => {
        const missing: string[] = [];
        if (!t.assessment) missing.push("GPI 测评");
        if (!t.preService?.subjectTestScore) missing.push("功底测成绩");
        if (t.stage === "项目试用期" && t.teachingMetrics.length === 0) {
          missing.push("月度带班转化");
        }
        if (["待入职", "项目试用期"].includes(t.stage) && !t.mentorName) {
          missing.push("带教导师分配");
        }
        return {
          id: t.id,
          name: t.name,
          stage: t.stage,
          project: t.project,
          missing,
        };
      })
      .filter((x) => x.missing.length > 0);

    const dataMaturity = {
      onboardedCount: onboardedPool.length,
      closedLoopCount,
      recommendedBenchmark: 100,
      progressPct: Math.min(100, Math.round((closedLoopCount / 100) * 100)),
      incompleteTeachers,
    };

    // 4. 跨项目横向对比（严格受 isProjectScoped 隔离限制）
    const projectNames = Array.from(new Set(teachers.map((t) => t.project)));
    const projectComparison = projectNames.map((proj) => {
      const pTeachers = teachers.filter((t) => t.project === proj);
      const pOnboarded = pTeachers.filter((t) => onboardedSet.has(t.stage));
      const passed = pTeachers.filter(
        (t) => t.stage === "待入职" || onboardedSet.has(t.stage)
      ).length;
      const regularized = pTeachers.filter((t) => t.stage === "独立阶段").length;
      const pChurns = churns.filter((c) => c.project.trim() === proj.trim());
      const pShort = pChurns.filter((c) => c.tenureDays <= shortChurnDays).length;
      const convs = pTeachers
        .map((t) => t.teachingMetrics[0]?.trialConversionRate)
        .filter((v): v is number => typeof v === "number" && v > 0);
      return {
        project: proj,
        total: pTeachers.length,
        passRate: pTeachers.length ? Math.round((passed / pTeachers.length) * 100) : 0,
        regularized,
        regRate: pOnboarded.length ? Math.round((regularized / pOnboarded.length) * 100) : 0,
        shortChurnCount: pShort,
        avgConversion: convs.length
          ? Number((convs.reduce((a, b) => a + b, 0) / convs.length).toFixed(1))
          : 0,
        avgDaysToRegularize: calcRegDaysList(pTeachers),
      };
    });

    // Step C: 高层核心经营指标：渠道有效转正率、平均转正上岗周期、预警与求助闭环率
    const channels = Array.from(new Set(teachers.map((t) => t.channel || "未注明")));
    const channelPerformance = channels
      .map((channel) => {
        const subset = teachers.filter((t) => (t.channel || "未注明") === channel);
        const enrolled = subset.filter((t) => t.stage !== "待入营").length;
        const onboardedList = subset.filter((t) => onboardedSet.has(t.stage));
        const regularized = subset.filter((t) => t.stage === "独立阶段").length;
        const shortChurn = onboardedList.filter(isTrueShortChurnTeacher).length;
        const convs = subset
          .map((t) => t.teachingMetrics[0]?.trialConversionRate)
          .filter((v): v is number => typeof v === "number" && v > 0);
        return {
          channel,
          total: subset.length,
          enrolled,
          onboarded: onboardedList.length,
          regularized,
          shortChurn,
          effectiveRegRate: subset.length
            ? Math.round((regularized / subset.length) * 100)
            : 0,
          avgConversion: convs.length
            ? Number((convs.reduce((a, b) => a + b, 0) / convs.length).toFixed(1))
            : 0,
        };
      })
      .sort((a, b) => b.total - a.total);

    // 近期教学/服务客诉重点追踪（近 3 个周期）与 28+ 校区维度概览
    const complaintHighlights = teachers
      .map((t) => {
        const recent = (t.teachingMetrics || []).slice(0, 3);
        const recent3mTeaching = recent.reduce((s, m) => s + (m.teachingComplaints || 0), 0);
        const recent3mService = recent.reduce((s, m) => s + (m.serviceComplaints || 0), 0);
        const recent3mTotal = recent3mTeaching + recent3mService;
        if (recent3mTotal <= 0) return null;
        const latestWithComplaint =
          recent.find((m) => (m.teachingComplaints || 0) + (m.serviceComplaints || 0) > 0) ||
          recent[0];
        return {
          id: t.id,
          name: t.name,
          project: t.project,
          targetCampus: t.targetCampus || "未设校区",
          stage: t.stage,
          period: latestWithComplaint?.period || "",
          teachingComplaints: recent3mTeaching,
          serviceComplaints: recent3mService,
          recent3mTotal,
          complaintSummary: latestWithComplaint?.complaintSummary || "",
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.recent3mTotal - a.recent3mTotal);

    const campusNames = Array.from(new Set(teachers.map((t) => t.targetCampus || "未设校区")));
    const campusSummary = campusNames
      .map((campus) => {
        const subset = teachers.filter((t) => (t.targetCampus || "未设校区") === campus);
        const cOnboarded = subset.filter((t) => onboardedSet.has(t.stage));
        const cReg = subset.filter((t) => t.stage === "独立阶段").length;
        const cShort = cOnboarded.filter(isTrueShortChurnTeacher).length;
        return {
          campus,
          total: subset.length,
          onboarded: cOnboarded.length,
          regularized: cReg,
          shortChurn: cShort,
          shortChurnRate: cOnboarded.length ? Math.round((cShort / cOnboarded.length) * 100) : 0,
        };
      })
      .sort((a, b) => b.total - a.total);

    const avgDaysToRegularize = calcRegDaysList(teachers);

    const alertTotal = alertLogs.length;
    const alertResolved = alertLogs.filter((l) => l.alertStatus === "已解除").length;
    const ticketTotal = canSeeTickets ? supportTickets.length : null;
    const ticketHandled = canSeeTickets
      ? supportTickets.filter((tk) => tk.status !== "待跟进").length
      : null;
    const ticketResolved = canSeeTickets
      ? supportTickets.filter((tk) => tk.status === "已解决").length
      : null;
    const interventionClosure = {
      alertTotal,
      alertResolved,
      alertClosureRate: alertTotal ? Math.round((alertResolved / alertTotal) * 100) : 100,
      ticketTotal,
      ticketHandled,
      ticketResolved,
      ticketClosureRate:
        ticketTotal !== null
          ? ticketTotal > 0
            ? Math.round(((ticketResolved || 0) / ticketTotal) * 100)
            : 100
          : null,
    };

    // 5. 跨财季趋势
    const quarters = Array.from(new Set(churns.map((c) => c.fiscalQuarter))).sort();
    const quarterTrend = quarters.map((q) => {
      const qRows = churns.filter((c) => c.fiscalQuarter === q);
      const qShort = qRows.filter((c) => c.tenureDays <= shortChurnDays).length;
      return {
        quarter: q,
        totalChurn: qRows.length,
        shortChurn: qShort,
        shortRate: qRows.length ? Math.round((qShort / qRows.length) * 100) : 0,
      };
    });

    // 6. 离职窗口期分布（历史离职结构）
    const windowOrder = [
      "入职2周内",
      "接替班窗口(15-60天)",
      "试用中后期(61-120天)",
      "转正后(>120天)",
    ];
    const windowCounts = windowOrder.map((w) => ({
      window: w,
      count: churns.filter((c) => c.churnWindow === w).length,
    }));

    // 7. 历史离职内部结构
    const schoolTags = Array.from(new Set(churns.map((c) => c.schoolTag || "普通本科")));
    const crossBySchool = schoolTags.map((tag) => {
      const subset = churns.filter((c) => (c.schoolTag || "普通本科") === tag);
      const shortSubset = subset.filter((c) => c.tenureDays <= shortChurnDays);
      const ungradSubset = subset.filter((c) => c.isUngraduated);
      const ungradShort = ungradSubset.filter((c) => c.tenureDays <= shortChurnDays);
      return {
        schoolTag: tag,
        totalChurn: subset.length,
        shortChurn: shortSubset.length,
        ungraduatedTotal: ungradSubset.length,
        ungraduatedShort: ungradShort.length,
        shortShareWithinChurn: subset.length
          ? Math.round((shortSubset.length / subset.length) * 100)
          : 0,
      };
    });

    // 8. 离职原因 TOP
    const reasonMap: Record<string, number> = {};
    for (const c of churns) {
      const r = c.leaveReasonSecondary || c.rawReason || "未注明";
      reasonMap[r] = (reasonMap[r] || 0) + 1;
    }
    const topReasons = Object.entries(reasonMap)
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);

    // 9. GPI 对比（受敏感权限控制）
    const gpiComparison = showSensitiveGpi
      ? gpiDeepAnalysis.core.map((item) => ({
          dimension: item.dimension,
          retained: item.retainedAvg,
          churned: item.lostAvg,
        }))
      : [];

    const shortChurnTotal = churns.filter((c) => c.tenureDays <= shortChurnDays).length;
    const ungradShortTotal = churns.filter(
      (c) => c.isUngraduated && c.tenureDays <= shortChurnDays
    ).length;

    const mentorSummary = mentors.map((m) => {
      const active = m.teachers.filter((t) => ["待入职", "项目试用期"].includes(t.stage)).length;
      const reg = m.teachers.filter((t) => t.stage === "独立阶段").length;
      return {
        name: m.name,
        project: m.project,
        active,
        maxCapacity: m.maxCapacity,
        regularized: reg,
      };
    });

    const dynamicInsights: string[] = [];
    dynamicInsights.push(
      `【入职留存情况】当前筛选范围共 ${onboardedPool.length} 位已入职新师，其中 ${shortChurnDays} 天内短期离职 ${overallTrueShortCount} 人，短期离职率为 ${overallTrueShortRate}%${
        avgDaysToRegularize !== null ? `；已转正平均上岗周期 ${avgDaysToRegularize} 天` : ""
      }。`
    );
    if (discoveries.riskSignals.length > 0) {
      const topRisk = discoveries.riskSignals[0];
      dynamicInsights.push(
        `【重点风险提醒】在「${pivotResult.scopeLabel}」中，「${topRisk.label}」的新师流失偏高：共 ${topRisk.total} 人里流失 ${topRisk.negativeCount} 人（${topRisk.rate}%，是平均水平 ${topRisk.baselineRate}% 的 ${topRisk.lift} 倍）。`
      );
    }
    if (showSensitiveGpi && gpiDeepAnalysis.topPredictors.length > 0) {
      const topGpi = gpiDeepAnalysis.topPredictors[0];
      const gapDesc =
        topGpi.category === "risk"
          ? `离职/淘汰均分 ${topGpi.lostAvg} vs 转正/优秀均分 ${topGpi.retainedAvg}`
          : `转正/优秀均分 ${topGpi.retainedAvg} vs 离职/淘汰均分 ${topGpi.lostAvg}`;
      dynamicInsights.push(
        `【GPI 报告对比】已统计 ${gpiDeepAnalysis.assessedCount} 份新师 GPI 报告，留下来的人和离开的人差距最大的一项是「${topGpi.dimension}」（${gapDesc}，相差 ${topGpi.absDiff} 分）。`
      );
    }
    if (churns.length > 0) {
      const topWin = [...windowCounts].sort((a, b) => b.count - a.count)[0];
      dynamicInsights.push(
        `【历史离职记录】当前范围 ${churns.length} 条离职记录中，入职 ${shortChurnDays} 天内离开占 ${Math.round(
          (shortChurnTotal / churns.length) * 100
        )}%，最高发时段为「${topWin.window}」（${topWin.count} 人）。`
      );
    }
    if (closedLoopCount < 100) {
      dynamicInsights.push(
        `【数据积累提示】目前走完全流程的新师有 ${closedLoopCount} 人（积累满 100 人后规律会更稳）；看到值得长期观察的特征，可以点「固定追踪」留到看板里。`
      );
    }

    const availableProjects = isProjectScoped
      ? scopedProjects
      : Array.from(
          new Set([
            ...PROJECTS,
            ...allTeachers.map((t) => t.project),
          ])
        );

    return NextResponse.json({
      summary: {
        totalTeachers: teachers.length,
        onboardedCount: onboardedPool.length,
        overallTrueShortRate,
        totalChurnRecords: churns.length,
        shortChurnTotal,
        shortShareWithinChurn: churns.length
          ? Math.round((shortChurnTotal / churns.length) * 100)
          : 0,
        ungradShortShare: shortChurnTotal
          ? Math.round((ungradShortTotal / shortChurnTotal) * 100)
          : 0,
        shortChurnDays,
        pointsThreshold,
        sampleSizeWarning: closedLoopCount < 100,
      },
      filters: {
        cohorts: cohorts.map((c) => ({ id: c.id, name: c.name, status: c.status })),
        availableProjects,
        isProjectScoped,
        scopedProjects,
      },
      orgBenchmarks,
      channelPerformance,
      complaintHighlights,
      campusSummary,
      avgDaysToRegularize,
      interventionClosure,
      canManageOfficialMetrics: userHasRole(user, ...OFFICIAL_METRIC_ROLES),
      dataMaturity,
      dimensionCatalog: getDimensionCatalog(),
      cohortScopes: Object.values(COHORT_SCOPES).map(({ key, label, shortLabel, description }) => ({
        key,
        label,
        shortLabel,
        description,
      })),
      pivotResult,
      discoveries,
      gpiDeepAnalysis,
      savedMetrics,
      funnel,
      projectComparison,
      quarterTrend,
      windowCounts,
      crossBySchool,
      topReasons,
      gpiComparison,
      mentorSummary,
      dynamicInsights,
    });
  } catch (err) {
    console.error("GET /api/analytics error:", err);
    return NextResponse.json({ error: "分析数据加载失败" }, { status: 500 });
  }
}
