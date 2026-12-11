import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import {
  COHORT_SCOPES,
  computeGpiDeepAnalysis,
  computePivotTable,
  discoverSignificantFactors,
  evaluateSavedMetrics,
  getDimensionCatalog,
} from "@/lib/analytics-engine";

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!userHasPermission(user, "view_analytics")) {
      return NextResponse.json({ error: "无权查看全局分析数据" }, { status: 403 });
    }

    const searchParams = req.nextUrl.searchParams;
    const dim1 = searchParams.get("dim1") || "gpi_stress_band";
    const dim2 = searchParams.get("dim2") || "";
    const scope = searchParams.get("scope") || "all_onboarded";

    const [teachers, churns, mentors, config, savedRules] = await Promise.all([
      prisma.teacherProfile.findMany({
        include: {
          assessment: true,
          preService: true,
          finalExams: { orderBy: { createdAt: "desc" }, take: 1 },
          probationReview: true,
          churnRecord: true,
          teachingMetrics: { orderBy: { period: "desc" }, take: 1 },
        },
      }),
      prisma.churnRecord.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.mentorProfile.findMany({
        include: { teachers: true },
      }),
      prisma.systemConfig.findUnique({ where: { id: "default" } }),
      prisma.savedAnalyticsMetric.findMany({ orderBy: { createdAt: "desc" } }),
    ]);

    const shortChurnDays = config?.shortChurnDays ?? 90;

    // 1. 端到端全链路漏斗
    const funnel = [
      { stage: "建档", count: teachers.length },
      {
        stage: "积分≥50",
        count: teachers.filter((t) => (t.preService?.totalPoints ?? 0) >= 50).length,
      },
      {
        stage: "终试通过",
        count: teachers.filter((t) =>
          ["待入职", "项目试用期", "独立阶段", "短期离职"].includes(t.stage)
        ).length,
      },
      {
        stage: "已入职",
        count: teachers.filter((t) =>
          ["项目试用期", "独立阶段", "短期离职"].includes(t.stage)
        ).length,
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
    const onboardedPool = teachers.filter((t) =>
      ["项目试用期", "独立阶段", "短期离职"].includes(t.stage)
    );
    const overallTrueShortCount = onboardedPool.filter((t) => t.stage === "短期离职").length;
    const overallTrueShortRate = onboardedPool.length
      ? Math.round((overallTrueShortCount / onboardedPool.length) * 100)
      : 0;

    const pivotResult = computePivotTable(teachers, dim1, dim2, scope);
    const discoveries = discoverSignificantFactors(teachers, scope);
    const gpiDeepAnalysis = computeGpiDeepAnalysis(teachers);
    const savedMetrics = evaluateSavedMetrics(teachers, savedRules);

    // 3. 数据沉淀成熟度与缺失字段审计
    const closedLoopCount = teachers.filter((t) =>
      ["独立阶段", "短期离职", "职前淘汰"].includes(t.stage)
    ).length;
    const incompleteTeachers = teachers
      .filter((t) => !["职前淘汰", "短期离职"].includes(t.stage))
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

    // 4. 跨项目横向对比
    const projectNames = Array.from(new Set(teachers.map((t) => t.project)));
    const projectComparison = projectNames.map((proj) => {
      const pTeachers = teachers.filter((t) => t.project === proj);
      const passed = pTeachers.filter((t) =>
        ["待入职", "项目试用期", "独立阶段", "短期离职"].includes(t.stage)
      ).length;
      const regularized = pTeachers.filter((t) => t.stage === "独立阶段").length;
      const pChurns = churns.filter((c) => c.project.includes(proj.slice(0, 2)));
      const pShort = pChurns.filter((c) => c.tenureDays <= shortChurnDays).length;
      const convs = pTeachers
        .map((t) => t.teachingMetrics[0]?.trialConversionRate)
        .filter((v): v is number => typeof v === "number" && v > 0);
      return {
        project: proj,
        total: pTeachers.length,
        passRate: pTeachers.length ? Math.round((passed / pTeachers.length) * 100) : 0,
        regularized,
        shortChurnCount: pShort,
        avgConversion: convs.length
          ? Number((convs.reduce((a, b) => a + b, 0) / convs.length).toFixed(1))
          : 0,
      };
    });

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

    // 7. 历史离职内部结构（无在职分母，仅作离职结构参考）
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
      const r = c.rawReason || "未注明";
      reasonMap[r] = (reasonMap[r] || 0) + 1;
    }
    const topReasons = Object.entries(reasonMap)
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);

    // 9. GPI 对比（核心 5 维摘要，与 gpiDeepAnalysis.core 一致）
    const gpiComparison = gpiDeepAnalysis.core.map((item) => ({
      dimension: item.dimension,
      retained: item.retainedAvg,
      churned: item.lostAvg,
    }));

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
      `【入职留存情况】目前系统里共有 ${onboardedPool.length} 位已入职新师，其中 ${shortChurnDays} 天内离职 ${overallTrueShortCount} 人，短期离职率为 ${overallTrueShortRate}%。`
    );
    if (discoveries.riskSignals.length > 0) {
      const topRisk = discoveries.riskSignals[0];
      dynamicInsights.push(
        `【重点风险提醒】在「${pivotResult.scopeLabel}」中，「${topRisk.label}」的新师流失偏高：共 ${topRisk.total} 人里流失 ${topRisk.negativeCount} 人（${topRisk.rate}%，是平均水平 ${topRisk.baselineRate}% 的 ${topRisk.lift} 倍）。`
      );
    }
    if (gpiDeepAnalysis.topPredictors.length > 0) {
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
        `【历史离职记录】之前导入的 ${churns.length} 条离职记录里，入职 ${shortChurnDays} 天内离开的占 ${Math.round(
          (shortChurnTotal / churns.length) * 100
        )}%，最容易流失的时间段是「${topWin.window}」（${topWin.count} 人）。`
      );
    }
    if (closedLoopCount < 100) {
      dynamicInsights.push(
        `【数据积累提示】目前走完全流程的新师有 ${closedLoopCount} 人（积累满 100 人后规律会更稳）；看到值得长期观察的特征，可以点「固定追踪」留到看板里。`
      );
    }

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
        sampleSizeWarning: closedLoopCount < 100,
      },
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
