import { monthState, reportedMonths } from "@/lib/month-report";
import { isAnsweredClosure } from "@/lib/support-ticket";
import { complaintStatus, monthBefore } from "@/lib/quality";
import { validDeparture } from "@/lib/departure";
import { trainingEvidence } from "@/lib/preservice-evidence";
import { scoreEvidenceInclude } from "@/lib/final-exam-score";
import { buildTerminalDossier } from "@/lib/terminal-dossier";
import { OFFER_WITHDRAWN } from "@/lib/offer-withdrawal";
import { cohortComparison } from "@/lib/cohort-comparison";
import { businessDate, hasStarted, monthlyRetention, retentionAt } from "@/lib/retention";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  canAccessTeacher,
  getScopedProjects,
  getSessionUser,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import {
  CLOSED_OUTCOME_STAGES,
  calcTenureDays,
  classifyChurnWindow,
  OFFICIAL_METRIC_ROLES,
  ONBOARDED_STAGES,
  PROJECTS,
  parseStringListJson,
} from "@/lib/domain";
import {
  dualSideAverage,
  dualSideRate,
  resolveAnalyticsPopulation,
} from "@/lib/analytics-population";
import {
  ANALYTICS_DIMENSIONS,
  admissionCounts,
  hasGpiData,
  summarizeExam,
  meanConversion,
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
          cohort: { include: { template: { select: { passMode: true, itemsJson:true } } } },
          careerEvents: {
            where: { kind: { in: ["入职", "录用", "归属变更"] } }, orderBy: { id: "asc" },
            select: { kind: true, source: true, createdAt: true, priorProject: true, project: true,
              hireMajor: true, hireSchool: true, graduateStatus: true },
          },
          admissionApprovals: { where: { gate: { in: ["trainer", "principal"] } },
            select: { id: true, gate: true, enrollmentId: true, round: true, decision: true, createdAt: true } },
          assessment: true,
          preService: true,
          enrollments: { select: { ...scoreEvidenceInclude.enrollments.select,
            id: true, scoresJson: true, subjectTestScore: true } },
          finalExams: { select: { ...scoreEvidenceInclude.finalExams.select,
            id: true, grade: true, result: true, strengths: true, improvements: true } },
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
            select: {
              status: true, replyToTeacher: true,
              teacher: {
                select: { project: true, cohortId: true, onboardDate: true, createdAt: true },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const today = businessDate();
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
      const refDate = item.onboardDate || businessDate(item.createdAt);
      if (startDateFilter && refDate < startDateFilter) return false;
      if (endDateFilter && refDate > endDateFilter) return false;
      return true;
    };

    const calcRegDaysStats = (list: typeof allTeachers): { avg: number | null; sample: number } => {
      const days = list
        .filter((t) => t.stage === "独立阶段")
        .map((t) =>
          calcPositiveDaysBetween(
            t.onboardDate,
            t.probationReview?.approvedAt || t.probationReview?.reviewedAt
          )
        )
        .filter((d): d is number => d !== null);
      return {
        avg: days.length
          ? Math.round(days.reduce((a, b) => a + b, 0) / days.length)
          : null,
        sample: days.length,
      };
    };
    const conversionSampleSize = (list: typeof allTeachers): number => {
      let count = 0;
      for (const teacher of list) {
        const latestClosed = (Array.isArray(teacher.teachingMetrics)
          ? teacher.teachingMetrics
          : []
        ).find((month) => monthState(month.period, today) === "closed");
        if (
          latestClosed &&
          typeof latestClosed.trialConversionRate === "number" &&
          Number.isFinite(latestClosed.trialConversionRate)
        ) {
          count += 1;
        }
      }
      return count;
    };

    // Step A: 统一分析人群过滤（项目隔离前先按时间/期次筛选全事业线基准）
    const orgTimeFiltered = resolveAnalyticsPopulation(allTeachers, {
      cohortId: cohortIdFilter,
      startDate: startDateFilter,
      endDate: endDateFilter,
    }) as unknown as typeof allTeachers;
    for(const t of orgTimeFiltered) t.teachingMetrics=reportedMonths(t.teachingMetrics,today);
    const isStarted = (t: (typeof allTeachers)[number]) => hasStarted(t, today);
    const orgOnboardedPool = orgTimeFiltered.filter(isStarted);
    const orgPassedCount = admissionCounts(orgTimeFiltered, today).confirmed;
    const orgRegCount = orgOnboardedPool.filter((t) => t.stage === "独立阶段").length;
    const orgShortChurn = retentionAt(orgOnboardedPool, shortChurnDays, today);
    const orgRegDays = calcRegDaysStats(orgTimeFiltered);
    const orgBenchmarks = {
      orgTotal: orgTimeFiltered.length,
      orgOnboarded: orgOnboardedPool.length,
      orgPassRate: dualSideRate(
        orgPassedCount,
        orgTimeFiltered.length,
        orgTimeFiltered.length
          ? Math.round((orgPassedCount / orgTimeFiltered.length) * 100)
          : null
      ),
      orgRegRate: dualSideRate(
        orgRegCount,
        orgOnboardedPool.length,
        orgOnboardedPool.length
          ? Math.round((orgRegCount / orgOnboardedPool.length) * 100)
          : null
      ),
      orgShortChurnRate: dualSideRate(
        orgShortChurn.left,
        orgShortChurn.sample,
        orgShortChurn.lossRate
      ),
      orgAvgConversion: dualSideAverage(
        conversionSampleSize(orgTimeFiltered),
        meanConversion(orgTimeFiltered)
      ),
      orgAvgDaysToRegularize: dualSideAverage(orgRegDays.sample, orgRegDays.avg),
    };

    // Step B: 项目经理/项目主管分级数据隔离与筛选器过滤
    const isProjectScoped = !hasGlobalTeacherScope(user);
    const scopedProjects = getScopedProjects(user) || [];

    const isProjectAllowed = (proj: string): boolean => {
      if (isProjectScoped && !scopedProjects.includes(proj)) return false;
      if (projectFilter && projectFilter !== "全部" && proj !== projectFilter) return false;
      return true;
    };

    const projectFiltered = resolveAnalyticsPopulation(orgTimeFiltered, {
      project: projectFilter,
    }) as unknown as typeof allTeachers;
    const teachers = isProjectScoped
      ? projectFiltered.filter((t) => scopedProjects.includes(t.project))
      : projectFiltered;
    const scopePopulation = resolveAnalyticsPopulation(teachers, { scope }) as unknown as typeof allTeachers;
    // 仅经营总览的资料补充、客诉跟进使用可访问档案；分析分组与追踪不附人员名单。
    const followup = searchParams.get("details") === "followup"
      ? teachers.filter(t => canAccessTeacher(user, t)) : [];

    // 仅通过档案主键匹配期次；无关联的历史离职仍保留在全量历史分析中。
    const selectedIds = new Set(teachers.map(t => t.id));
    const scopedChurns = allChurns.filter((c) => {
      if (cohortIdFilter !== "全部" && (!c.teacherId || !selectedIds.has(c.teacherId))) return false;
      if (!isProjectAllowed(c.project.trim())) return false;
      const refDate = c.onboardDate || c.leaveDate;
      if (startDateFilter && refDate < startDateFilter) return false;
      if (endDateFilter && refDate > endDateFilter) return false;
      return true;
    });

    const churns = scopedChurns.flatMap(c => {
      if (!validDeparture(c.onboardDate, c.leaveDate, today)) return [];
      const tenureDays = calcTenureDays(c.onboardDate, c.leaveDate);
      return [{...c,tenureDays,churnWindow:classifyChurnWindow(tenureDays)}];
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

    const validTeachers = teachers.filter(t => !onboardedSet.has(t.stage) || isStarted(t));
    const analysisPool = validTeachers.map(t => {
      const lastChange = t.careerEvents.reduce<Date | undefined>((last, e) =>
        e.kind === "归属变更" && e.priorProject && e.project !== e.priorProject && (!last || e.createdAt > last)
          ? e.createdAt : last, undefined);
      const dossier = buildTerminalDossier(t, t.cohort?.name ?? "当前批次", lastChange);
      return { ...t, assessment: showSensitiveGpi ? t.assessment : null, training:trainingEvidence(t,lastChange), examSummary: summarizeExam(dossier) };
    });
    // 本期本轮累计录用与当前状态不是互斥分组。
    const admissions = admissionCounts(teachers, today);
    const funnel = [
      { stage: "建档", count: teachers.length },
      {
        stage: "本期可核定终试资格",
        count: analysisPool.filter(t => t.training.eligible===true).length,
      },
      { stage: "累计终审通过", count: admissions.confirmed },
      { stage: "已放弃入职", count: admissions.withdrawn },
      { stage: "待入职或已入职", count: admissions.pendingOrStarted },
      {
        stage: "已入职",
        count: teachers.filter(isStarted).length,
      },
      {
        stage: "当前独立阶段",
        count: teachers.filter((t) => isStarted(t) && t.stage === "独立阶段").length,
      },
      {
        stage: "档案标记优秀",
        count: teachers.filter((t) => t.isExcellent).length,
      },
    ];

    // 2. 动态多维探索、自动异常发现、GPI 深度归因与已固化指标评估
    const onboardedPool = teachers.filter(isStarted);
    const observation = retentionAt(onboardedPool, shortChurnDays, today);
    const overallTrueShortRate = dualSideRate(
      observation.left,
      observation.sample,
      observation.lossRate
    );
    const visibleDimension = (key:string) => showSensitiveGpi || !key.startsWith("gpi_");
    const pivotResult = computePivotTable(analysisPool, visibleDimension(dim1) ? dim1 : "project",
      visibleDimension(dim2) ? dim2 : "", scope, pointsThreshold);
    const discoveries = discoverSignificantFactors(analysisPool, scope, pointsThreshold);
    const gpiDeepAnalysis = computeGpiDeepAnalysis(showSensitiveGpi ? validTeachers : []);
    const allowedRules = savedRules.filter(r => showSensitiveGpi ||
      ![r.dimension1,r.dimension2].some(key=>key?.startsWith("gpi_")));
    const savedMetrics = evaluateSavedMetrics(analysisPool, allowedRules, pointsThreshold);

    // 3. 数据沉淀成熟度与缺失字段审计
    const closedLoopCount = onboardedPool.filter(
      (t) => closedSet.has(t.stage)
    ).length;
    const incompleteTeachers = followup
      .filter((t) => !["职前淘汰", "短期离职", "常规离职", "试用期淘汰", OFFER_WITHDRAWN].includes(t.stage))
      .map((t) => {
        const missing: string[] = [];
        if (onboardedSet.has(t.stage) && !isStarted(t)) missing.push("核对入职日期");
        if (showSensitiveGpi && !hasGpiData(t.assessment)) missing.push("GPI 测评");
        if (t.preService?.subjectTestScore == null) missing.push("功底测成绩");
        const period=monthBefore(today.slice(0,7));
        if (["项目试用期","独立阶段"].includes(t.stage) && !t.churnRecord && t.onboardDate && t.onboardDate.slice(0,7)<=period) {
          const status=complaintStatus(t.teachingMetrics.find(m=>m.period===period));
          if (!status.complete) missing.push(period+" "+status.label);
        }
        if (["岗前培训中", "项目试用期"].includes(t.stage) && !t.mentorName) {
          missing.push("带教导师分配");
        }
        return {
          id: t.id,
          name: t.name,
          candidateCode: t.candidateCode || "",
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
      const pOnboarded = pTeachers.filter(isStarted);
      const offers = admissionCounts(pTeachers, today);
      const regularized = pOnboarded.filter((t) => t.stage === "独立阶段").length;
      const pChurns = churns.filter((c) => c.project.trim() === proj.trim());
      const pShort = pChurns.filter((c) => c.tenureDays <= shortChurnDays).length;
      const pRegDays = calcRegDaysStats(pTeachers);
      return {
        project: proj,
        total: pTeachers.length,
        admissions: offers,
        onboarded: pOnboarded.length,
        passRate: dualSideRate(
          offers.confirmed,
          pTeachers.length,
          pTeachers.length ? Math.round((offers.confirmed / pTeachers.length) * 100) : null
        ),
        regularized,
        regRate: dualSideRate(
          regularized,
          pOnboarded.length,
          pOnboarded.length ? Math.round((regularized / pOnboarded.length) * 100) : null
        ),
        shortChurnCount: pShort,
        avgConversion: dualSideAverage(
          conversionSampleSize(pTeachers),
          meanConversion(pTeachers)
        ),
        avgDaysToRegularize: dualSideAverage(pRegDays.sample, pRegDays.avg),
      };
    });

    // Step C: 高层核心经营指标：渠道有效转正率、平均转正上岗周期、预警与求助闭环率
    const channels = Array.from(new Set(teachers.map((t) => t.channel || "未注明")));
    const channelPerformance = channels
      .map((channel) => {
        const subset = teachers.filter((t) => (t.channel || "未注明") === channel);
        const enrolled = subset.filter(t => t.enrollments.some(e => e.cohortId === t.cohortId &&
          e.round === t.trainingRound && ["已入营", "完成", "退营"].includes(e.status))).length;
        const onboardedList = subset.filter(isStarted);
        const regularized = onboardedList.filter((t) => t.stage === "独立阶段").length;
        const shortChurn = retentionAt(onboardedList, shortChurnDays, today).left;
        return {
          channel,
          total: subset.length,
          enrolled,
          onboarded: onboardedList.length,
          regularized,
          shortChurn,
          effectiveRegRate: dualSideRate(
            regularized,
            subset.length,
            subset.length ? Math.round((regularized / subset.length) * 100) : null
          ),
          avgConversion: dualSideAverage(
            conversionSampleSize(subset),
            meanConversion(subset)
          ),
        };
      })
      .sort((a, b) => b.total - a.total);

    // 近期教学/服务客诉重点追踪（近 3 个周期）与 28+ 校区维度概览
    const complaintHighlights = followup
      .map((t) => {
        const months=[0,1,2].map(i=>monthBefore(today.slice(0,7),i))
          .filter(m=>t.onboardDate && m>=t.onboardDate.slice(0,7));
        const recent=t.teachingMetrics.filter(m=>months.includes(m.period));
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
          teachingComplaints: recent.some(m=>m.teachingComplaints!=null) ? recent3mTeaching : null,
          serviceComplaints: recent.some(m=>m.serviceComplaints!=null) ? recent3mService : null,
          incomplete:months.length-recent.filter(m=>complaintStatus(m).complete).length,
          recent3mTotal,
          complaintSummary: latestWithComplaint?.complaintSummary || "",
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.recent3mTotal - a.recent3mTotal);

    const campusNames = Array.from(new Set(teachers.map((t) => t.targetCampus || "未设校区")));
    const allCampusSummaries = campusNames
      .map((campus) => {
        const subset = teachers.filter((t) => (t.targetCampus || "未设校区") === campus);
        const cOnboarded = subset.filter(isStarted);
        const cReg = cOnboarded.filter((t) => t.stage === "独立阶段").length;
        const campusWindow = retentionAt(cOnboarded, shortChurnDays, today);
        return {
          campus,
          total: subset.length,
          onboarded: cOnboarded.length,
          regularized: cReg,
          shortChurn: campusWindow.left,
          sample: campusWindow.sample,
          shortChurnRate: dualSideRate(
            campusWindow.left,
            campusWindow.sample,
            campusWindow.lossRate
          ),
        };
      })
      .sort((a, b) => b.total - a.total);
    // 将“未设校区”单独归类，不计入活跃校区数
    const campusSummary = allCampusSummaries.filter((cs) => cs.campus !== "未设校区");
    const unassignedCampusSummary =
      allCampusSummaries.find((cs) => cs.campus === "未设校区") ?? null;

    const dimensionOptions: Record<string, string[]> = {};
    for (const dim of ANALYTICS_DIMENSIONS) {
      if (!visibleDimension(dim.key)) continue;
      const values = new Set<string>();
      for (const item of analysisPool) {
        const val = dim.extract(item, pointsThreshold);
        if (val) values.add(val);
      }
      dimensionOptions[dim.key] = Array.from(values).sort((a, b) => a.localeCompare(b, "zh-CN"));
    }

    const regDaysStats = calcRegDaysStats(teachers);
    const avgDaysToRegularize = dualSideAverage(regDaysStats.sample, regDaysStats.avg);

    const alertTotal = alertLogs.length;
    const alertResolved = alertLogs.filter((l) => l.alertStatus === "已解除").length;
    const ticketTotal = canSeeTickets ? supportTickets.length : null;
    const ticketHandled = canSeeTickets
      ? supportTickets.filter((tk) => tk.status !== "待跟进").length
      : null;
    const ticketResolved = canSeeTickets
      ? supportTickets.filter(isAnsweredClosure).length
      : null;
    const interventionClosure = {
      alertTotal,
      alertResolved,
      alertClosureRate: dualSideRate(
        alertResolved,
        alertTotal,
        alertTotal ? Math.round((alertResolved / alertTotal) * 100) : null
      ),
      ticketTotal,
      ticketHandled,
      ticketResolved,
      ticketClosureRate:
        ticketTotal !== null
          ? dualSideRate(
              ticketResolved || 0,
              ticketTotal,
              ticketTotal > 0
                ? Math.round(((ticketResolved || 0) / ticketTotal) * 100)
                : null
            )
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
      const active = m.teachers.filter((t) => ["待入职", "岗前培训中", "项目试用期"].includes(t.stage)).length;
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
      `【入职留存】已入职 ${onboardedPool.length} 人，${observation.pending} 人观察中，${observation.unknown} 人离职日期待核实。` +
      (overallTrueShortRate !== null
        ? `已满 ${shortChurnDays} 天观察期的 ${observation.sample} 人中，${observation.left} 人在期内离开，短离率 ${overallTrueShortRate}%。`
        : observation.sample
          ? "观察期人数较少，暂不展示短离率。"
          : "暂无可统计的短离率。") +
      (avgDaysToRegularize !== null ? `当前独立阶段人员平均转正周期 ${avgDaysToRegularize} 天。` : "")
    );
    // 多维扫描结果只在探索区展示，未经复核不写入经营结论。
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
        `【数据积累提示】已入职且有转正或离职结果的档案共 ${closedLoopCount} 份，分组差异仅供探索；看到值得长期观察的特征，可以点「固定追踪」留到看板里。`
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
      comparison: cohortComparison(onboardedPool.map(t => ({
        ...t, careerEvents: t.careerEvents.filter(e => e.kind === "入职"),
      })), today, projectFilter),
      admissions,
      retentionByMonth: monthlyRetention(onboardedPool, today),
      summary: {
        asOf: today,
        shortChurnSample: observation.sample,
        shortChurnPending: observation.pending,
        shortChurnUnknown: observation.unknown,
        shortChurnObserved: observation.left,
        totalTeachers: teachers.length,
        onboardedCount: onboardedPool.length,
        overallTrueShortRate,
        totalChurnRecords: churns.length,
        unlinkedChurnRecords: churns.filter(c => !c.teacherId).length,
        invalidChurnRecords: scopedChurns.length - churns.length,
        shortChurnTotal,
        shortShareWithinChurn: dualSideRate(
          shortChurnTotal,
          churns.length,
          churns.length ? Math.round((shortChurnTotal / churns.length) * 100) : null
        ),
        ungradShortShare: dualSideRate(
          ungradShortTotal,
          shortChurnTotal,
          shortChurnTotal ? Math.round((ungradShortTotal / shortChurnTotal) * 100) : null
        ),
        shortChurnDays,
        pointsThreshold,
        sampleSizeWarning: closedLoopCount < 100,
      },
      appliedFilters: {
        project: projectFilter || "全部",
        cohortId: cohortIdFilter || "全部",
        startDate: startDateFilter || null,
        endDate: endDateFilter || null,
        scope,
        scopePopulationCount: scopePopulation.length,
      },
      filters: {
        cohorts: cohorts.map((c) => ({
          id: c.id,
          name: c.name,
          status: c.status,
          mode: c.mode,
          startDate: c.startDate,
          endDate: c.endDate,
          businessLine: c.businessLine,
          projects: parseStringListJson(c.projectsJson),
        })),
        availableProjects,
        isProjectScoped,
        scopedProjects,
      },
      orgBenchmarks,
      channelPerformance,
      complaintHighlights,
      campusSummary,
      unassignedCampusSummary,
      dimensionOptions,
      hasFollowupDetails: searchParams.get("details") === "followup",
      avgDaysToRegularize,
      interventionClosure,
      canManageOfficialMetrics: userHasRole(user, ...OFFICIAL_METRIC_ROLES),
      dataMaturity,
      dimensionCatalog: getDimensionCatalog().filter(d=>visibleDimension(d.key)),
      cohortScopes: Object.values(COHORT_SCOPES).map(({ key, label, shortLabel, description }) => ({
        key,
        label,
        shortLabel,
        description,
      })),
      pivotResult,
      discoveries,
      showSensitiveGpi,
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
