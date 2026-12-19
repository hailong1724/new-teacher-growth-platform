import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { buildTeacherWhereForUser, getSessionUser, userHasPermission } from "@/lib/auth";
import { examEntry } from "@/lib/exam-entry";
import { scoreEntryInclude } from "@/lib/final-exam-score";
import { examExportMatches, examExportSnapshot } from "@/lib/exam-export";
import { reviewFor } from "@/lib/judge-review";
import { recordSensitiveAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { OFFER_WITHDRAWAL_AUDIT } from "@/lib/offer-withdrawal";

function readBoundedInt(raw: string | null, fallback: number, min: number, max: number) {
  if (raw == null || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** 将 YYYY-MM-DD 按北京时间 (+08:00) 解释为当天起止时刻；非法日期返回 null 并忽略。 */
function readShanghaiDay(raw: string | null, endOfDay: boolean): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw?.trim() ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const localMidnight = Date.UTC(year, month - 1, day);
  const check = new Date(localMidnight);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const start = localMidnight - 8 * 60 * 60 * 1000;
  return new Date(endOfDay ? start + 24 * 60 * 60 * 1000 - 1 : start);
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "view_audit_logs")) {
      return NextResponse.json({ error: "无权查看敏感审计日志" }, { status: 403 });
    }

    const params = req.nextUrl.searchParams;
    const action = params.get("action")?.trim() || "";
    const page = readBoundedInt(params.get("page"), 1, 1, Number.MAX_SAFE_INTEGER);
    const pageSize = readBoundedInt(params.get("pageSize"), 50, 1, 200);
    const from = readShanghaiDay(params.get("from"), false);
    const to = readShanghaiDay(params.get("to"), true);
    const keyword = params.get("q")?.trim() || "";

    // 放弃说明只从候选人档案按招聘权限查询。
    const where: Prisma.SensitiveAuditLogWhereInput = {
      NOT: { action: OFFER_WITHDRAWAL_AUDIT },
      ...(action && action !== "all" ? { action } : {}),
    };
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }
    if (keyword) {
      where.OR = [
        { operatorName: { contains: keyword } },
        { targetName: { contains: keyword } },
        { targetId: { contains: keyword } },
        { detail: { contains: keyword } },
      ];
    }

    const [logs, total] = await Promise.all([
      prisma.sensitiveAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.sensitiveAuditLog.count({ where }),
    ]);

    return NextResponse.json({ logs, total, page, pageSize });
  } catch (err) {
    console.error("GET /api/audit error:", err);
    return NextResponse.json({ error: "加载敏感审计日志失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "export_reports")) {
      return NextResponse.json({ error: "无权记录报表导出行为" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (body?.action === "export_final_exam") {
      const { targetId, targetName, project, group, snapshot, viewerId } = body;
      if (![targetId, targetName, project, group, snapshot, viewerId].every(v => typeof v === "string" && v.trim())) {
        return NextResponse.json({ error: "请刷新后核对期次和名单。" }, { status: 400 });
      }
      const stale = () => NextResponse.json({ error: "当前可见名单或评分已变化，请刷新核对。" }, { status: 409 });
      if (user.id !== viewerId) return stale();
      const teachers = await prisma.teacherProfile.findMany({
        where: { AND: [buildTeacherWhereForUser(user), { cohortId: targetId }] },
        include: {
          ...scoreEntryInclude,
          cohort: { select: { ...scoreEntryInclude.cohort.select, name: true } },
          finalExams: true,
        },
      });
      const rows = teachers.filter(t => !["待入营", "二培待分班"].includes(t.stage) &&
        examEntry(t).eligible && examExportMatches(t, project, group)).map(t => {
        const { finalExams, blindReviewLocked } = reviewFor(user, t);
        return { ...t, examEntry: examEntry(t), blindReviewLocked, finalExams: finalExams.filter(ex => ex.isCurrent) };
      });
      if (!rows.length || rows[0].cohort?.name !== targetName || examExportSnapshot(rows) !== snapshot) return stale();
      await recordSensitiveAudit({
        user, action: "export_final_exam", targetType: "final_exam", targetId, targetName,
        detail: `申请导出终试评委汇总表（项目：${project}，考核组：${group}，当前可见 ${rows.length} 人）`,
        requirePersisted: true,
      });
      return NextResponse.json({ ok: true, targetId, count: rows.length });
    }
    const EXPORT_ACTION_TYPES: Record<
      "export_analytics" | "export_preservice" | "export_teachers",
      "analytics" | "preservice" | "teachers"
    > = {
      export_analytics: "analytics",
      export_preservice: "preservice",
      export_teachers: "teachers",
    };
    const actionKey: keyof typeof EXPORT_ACTION_TYPES | null =
      body?.action === "export_analytics" ||
      body?.action === "export_preservice" ||
      body?.action === "export_teachers"
        ? (body.action as keyof typeof EXPORT_ACTION_TYPES)
        : null;
    if (!actionKey) {
      return NextResponse.json({ error: "请核对导出类型。" }, { status: 400 });
    }
    await recordSensitiveAudit({
      user, action: actionKey, targetType: EXPORT_ACTION_TYPES[actionKey],
      targetId: String(body.targetId || ""),
      targetName: String(body.targetName || ""),
      detail: String(body.detail || ""),
      requirePersisted: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/audit error:", err);
    return NextResponse.json({ error: "写入导出审计失败" }, { status: 500 });
  }
}
