import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getScopedProjects,
  getSessionUser,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { RoleKey, parseStringListJson } from "@/lib/domain";
import { notifyBusinessEvent, sendWebhookNotification } from "@/lib/notifications";

interface TodoItem {
  id: string;
  category: string;
  title: string;
  count: number;
  linkUrl: string;
  severity: "info" | "warning" | "urgent";
}

function isNotificationVisibleToUser(
  n: { targetUserId: string | null; targetRole: string; targetProject: string },
  user: { id: string; roles: RoleKey[] },
  globalScope: boolean,
  scopedProjects: string[] | null
): boolean {
  if (n.targetUserId) {
    return n.targetUserId === user.id;
  }
  if (!n.targetRole || !user.roles.includes(n.targetRole as RoleKey)) {
    return false;
  }
  if (!n.targetProject || globalScope) {
    return true;
  }
  return Boolean(scopedProjects && scopedProjects.includes(n.targetProject));
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }

    const globalScope = hasGlobalTeacherScope(user);
    const scopedProjects = getScopedProjects(user);
    const todos: TodoItem[] = [];

    if (userHasPermission(user, "approve_probation")) {
      const probWhere =
        !globalScope && scopedProjects
          ? { status: { in: ["待主管审批", "待复核"] }, teacher: { project: { in: scopedProjects } } }
          : { status: { in: ["待主管审批", "待复核"] } };
      const probCount = await prisma.probationReview.count({ where: probWhere });
      if (probCount > 0) {
        todos.push({
          id: "todo-probation-pending",
          category: "转正审批",
          title: `有 ${probCount} 位新师转正评估待终审`,
          count: probCount,
          linkUrl: "/",
          severity: "warning",
        });
      }

      const transferWhere =
        !globalScope && scopedProjects
          ? { pendingTransferProject: { in: scopedProjects } }
          : { pendingTransferProject: { not: "" } };
      const transferCount = await prisma.teacherProfile.count({ where: transferWhere });
      if (transferCount > 0) {
        todos.push({
          id: "todo-cross-transfer",
          category: "跨项目转岗",
          title: `有 ${transferCount} 位候选人待确认跨项目转岗接收`,
          count: transferCount,
          linkUrl: "/final-exam",
          severity: "warning",
        });
      }
    }

    if (
      userHasPermission(user, "approve_probation") ||
      userHasPermission(user, "manage_mentors")
    ) {
      const alertWhere =
        !globalScope && scopedProjects
          ? { isAlert: true, alertStatus: "待处理", teacher: { project: { in: scopedProjects } } }
          : { isAlert: true, alertStatus: "待处理" };
      const alertCount = await prisma.mentorshipLog.count({ where: alertWhere });
      if (alertCount > 0) {
        todos.push({
          id: "todo-teaching-alerts",
          category: "上课预警",
          title: `有 ${alertCount} 条动态上课预警待教研介入解除`,
          count: alertCount,
          linkUrl: "/mentors",
          severity: "urgent",
        });
      }
    }

    if (userHasPermission(user, "approve_admission_director")) {
      const c = await prisma.teacherProfile.count({ where: { stage: "待总监审批" } });
      if (c > 0) {
        todos.push({
          id: "todo-gate2-director",
          category: "总监录用审批",
          title: `有 ${c} 位候选人通过培训师终试，待您（总监）审批`,
          count: c,
          linkUrl: "/admissions",
          severity: "urgent",
        });
      }
    }

    if (userHasPermission(user, "submit_admission_hr") || userHasRole(user, "hr_specialist")) {
      const c = await prisma.teacherProfile.count({ where: { stage: "待人力核验" } });
      if (c > 0) {
        todos.push({
          id: "todo-gate3-hr",
          category: "人力待入职核验",
          title: `有 ${c} 位候选人待人力核验确认后提交校长`,
          count: c,
          linkUrl: "/admissions",
          severity: "warning",
        });
      }
    }

    if (userHasPermission(user, "approve_admission_principal")) {
      const c = await prisma.teacherProfile.count({ where: { stage: "待校长终审" } });
      if (c > 0) {
        todos.push({
          id: "todo-gate4-principal",
          category: "校长终审确认",
          title: `有 ${c} 位待入职新师待您（校长）最终确认`,
          count: c,
          linkUrl: "/admissions",
          severity: "urgent",
        });
      }
    }

    if (userHasPermission(user, "manage_cohorts")) {
      const retrainCount = await prisma.teacherProfile.count({ where: { stage: "二培待分班" } });
      if (retrainCount > 0) {
        todos.push({
          id: "todo-retrain-pool",
          category: "二培待分班",
          title: `有 ${retrainCount} 位进入二培池待重分配班期`,
          count: retrainCount,
          linkUrl: "/preservice",
          severity: "warning",
        });
      }
    }

    if (userHasPermission(user, "handle_support_tickets")) {
      const ticketCount = await prisma.teacherSupportTicket.count({
        where: { status: "待跟进" },
      });
      if (ticketCount > 0) {
        todos.push({
          id: "todo-support-tickets",
          category: "适应求助",
          title: `有 ${ticketCount} 条新师私密适应求助待跟进`,
          count: ticketCount,
          linkUrl: "/",
          severity: "urgent",
        });
      }
    }

    if (userHasRole(user, "mentor")) {
      const menteeFilter = user.mentorProfileId
        ? { OR: [{ mentorId: user.mentorProfileId }, { mentorName: user.name }] }
        : { mentorName: user.name };

      const returnedCount = await prisma.probationReview.count({
        where: { status: "已退回重评", teacher: menteeFilter },
      });
      if (returnedCount > 0) {
        todos.push({
          id: "todo-mentor-returned",
          category: "转正重评",
          title: `有 ${returnedCount} 份转正评估被主管退回重评`,
          count: returnedCount,
          linkUrl: "/mentor",
          severity: "warning",
        });
      }

      const unrepliedCheckins = await prisma.mentorshipLog.count({
        where: {
          logType: "新师自打卡",
          mentorReply: "",
          teacher: menteeFilter,
        },
      });
      if (unrepliedCheckins > 0) {
        todos.push({
          id: "todo-unreplied-checkins",
          category: "每日打卡",
          title: `名下新师有 ${unrepliedCheckins} 条自打卡待回应`,
          count: unrepliedCheckins,
          linkUrl: "/mentor",
          severity: "info",
        });
      }
    }

    const rawNotifications = await prisma.notification.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const visibleNotifications = rawNotifications
      .filter((n) => isNotificationVisibleToUser(n, user, globalScope, scopedProjects))
      .slice(0, 30)
      .map((n) => {
        const isRead = n.targetUserId
          ? n.isRead
          : parseStringListJson(n.readByIdsJson).includes(user.id);
        return {
          id: n.id,
          eventType: n.eventType,
          title: n.title,
          body: n.body,
          linkUrl: n.linkUrl,
          severity: n.severity,
          isRead,
          createdAt: n.createdAt,
        };
      });

    const unreadNotificationsCount = visibleNotifications.filter((n) => !n.isRead).length;
    const todoTotalCount = todos.reduce((sum, t) => sum + t.count, 0);

    return NextResponse.json({
      todos,
      notifications: visibleNotifications,
      unreadNotificationsCount,
      todoTotalCount,
      badgeCount: unreadNotificationsCount + todoTotalCount,
    });
  } catch (err) {
    console.error("GET /api/notifications error:", err);
    return NextResponse.json({ error: "加载通知中心失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const id = typeof body.id === "string" ? body.id.trim() : "";
    const markAll = Boolean(body.markAll);
    const globalScope = hasGlobalTeacherScope(user);
    const scopedProjects = getScopedProjects(user);

    const markRowRead = async (n: {
      id: string;
      targetUserId: string | null;
      readByIdsJson: string;
    }) => {
      if (n.targetUserId) {
        await prisma.notification.update({
          where: { id: n.id },
          data: { isRead: true },
        });
      } else {
        const readIds = parseStringListJson(n.readByIdsJson);
        if (!readIds.includes(user.id)) {
          readIds.push(user.id);
          await prisma.notification.update({
            where: { id: n.id },
            data: { readByIdsJson: JSON.stringify(readIds) },
          });
        }
      }
    };

    if (markAll) {
      const recent = await prisma.notification.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      const visible = recent.filter((n) =>
        isNotificationVisibleToUser(n, user, globalScope, scopedProjects)
      );
      for (const n of visible) {
        await markRowRead(n);
      }
      return NextResponse.json({ success: true });
    }

    if (!id) {
      return NextResponse.json({ error: "缺少通知 ID" }, { status: 400 });
    }
    const existing = await prisma.notification.findUnique({ where: { id } });
    if (
      !existing ||
      !isNotificationVisibleToUser(existing, user, globalScope, scopedProjects)
    ) {
      return NextResponse.json({ error: "通知不存在或无权操作" }, { status: 404 });
    }
    await markRowRead(existing);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("PATCH /api/notifications error:", err);
    return NextResponse.json({ error: "标记已读失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const body = await req.json();
    const action = String(body.action || "");

    if (action === "test_webhook") {
      if (!userHasPermission(user, "manage_config")) {
        return NextResponse.json({ error: "无权测试 Webhook 配置" }, { status: 403 });
      }
      const result = await sendWebhookNotification({
        eventType: "test_webhook",
        title: "新教师成长管理平台 · Webhook 连通性测试",
        lines: [
          `测试发起人：${user.name}`,
          `发送时间：${new Date().toISOString().slice(0, 19).replace("T", " ")}`,
          "群机器人通道连通正常，后续关键教学预警与待办将自动触达。",
        ],
        linkPath: "/settings/rules",
        forceTest: true,
        overrideUrl:
          typeof body.webhookUrl === "string" ? body.webhookUrl : undefined,
        overridePlatform:
          typeof body.webhookPlatform === "string" ? body.webhookPlatform : undefined,
      });
      return NextResponse.json(result);
    }

    if (action === "remind_overdue_mentor") {
      if (
        !userHasPermission(user, "manage_mentors") &&
        !userHasPermission(user, "approve_probation")
      ) {
        return NextResponse.json({ error: "无权发起导师超期催办" }, { status: 403 });
      }
      const mentorId = String(body.mentorId || "").trim();
      if (!mentorId) {
        return NextResponse.json({ error: "缺少 mentorId" }, { status: 400 });
      }
      const mentor = await prisma.mentorProfile.findUnique({ where: { id: mentorId } });
      if (!mentor) {
        return NextResponse.json({ error: "导师档案不存在" }, { status: 404 });
      }
      const menteeNames = Array.isArray(body.menteeNames)
        ? body.menteeNames.map((x: unknown) => String(x)).filter(Boolean)
        : [];
      const menteeLabel = menteeNames.length > 0 ? menteeNames.join("、") : "名下试用期新师";

      const mentorUser = await prisma.user.findFirst({
        where: { mentorProfileId: mentor.id, isActive: true },
        select: { id: true },
      });

      const title = `导师带教记录超期催办：请 ${mentor.name} 老师尽快补交磨课/督课记录`;
      const bodyText = `${user.name} 发起督办提醒：以下新师带教记录已超周期未更新（${menteeLabel}），请前往工作台填写跟进。`;

      await notifyBusinessEvent({
        eventType: "mentor_overdue",
        title,
        body: bodyText,
        linkUrl: "/mentor",
        severity: "warning",
        targets: mentorUser ? [{ userId: mentorUser.id }] : [{ role: "mentor_supervisor" }],
        webhookLines: [
          `待催办导师：${mentor.name}（${mentor.project}）`,
          `超期未记录新师：${menteeLabel}`,
          `催办人：${user.name}`,
        ],
      });

      return NextResponse.json({
        ok: true,
        notifiedUser: Boolean(mentorUser),
      });
    }

    return NextResponse.json({ error: "不支持的通知操作类型" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/notifications error:", err);
    return NextResponse.json({ error: "执行通知操作失败" }, { status: 500 });
  }
}
