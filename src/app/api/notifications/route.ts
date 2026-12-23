import { withRoleProjects } from "@/lib/role-project-store";
import { confirmedScope } from "@/lib/role-projects";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  canMentorTeacher,
  canSuperviseTeacherProject,
  getScopedProjects,
  getSessionUser,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
} from "@/lib/auth";
import { markNotificationsRead, notificationPage, ReceiptChanged } from "@/lib/notification-inbox";
import { mentorDirectory, mentorRecipient, formalAttendanceReason } from "@/lib/formal-mentorship";
import { verifiedRoster } from "@/lib/offer-withdrawal-service";
import { growthStages, growthSummary, needsFirstPractice } from "@/lib/growth";
import { awaitingReceipt } from "@/lib/class-handoff";
import { probationBlock, isMentorProbationDue } from "@/lib/probation-schedule";
import { canRecordPractice, practiceHref, practiceQueue, type EventFields } from "@/lib/practice";
import { supportTicketTaskState } from "@/lib/support-ticket";
import { businessDate, hasStarted } from "@/lib/retention";
import { notifyBusinessEvent, sendWebhookNotification } from "@/lib/notifications";

interface TodoItem {
  id: string;
  category: string;
  title: string;
  count: number;
  linkUrl: string;
  severity: "info" | "warning" | "urgent";
}

const practiceSelect = {
  id: true, mentorId: true, project: true, classRole: true, stage: true, onboardDate: true,
  practiceEvents: { select: {
    id: true, project: true, classRole: true, course: true, revision: true, kind: true,
    relatedId: true, occurredOn: true, category: true, owner: true, dueDate: true,
  } },
} as const;

function practiceTasks(
  teachers: Array<{
    id: string; mentorId: string | null; project: string; classRole: string; stage: string; onboardDate: string | null; practiceEvents: EventFields[];
  }>,
  owner: "导师" | "项目",
  today: string,
  directory?: Awaited<ReturnType<typeof mentorDirectory>>
) {
  return teachers.flatMap(t => {
    if (!canRecordPractice(t.stage, t.onboardDate, today)) return [];
    const tasks = practiceQueue(t.practiceEvents, t.project, t.classRole, today, !directory || !!mentorRecipient(directory, t));
    return tasks.filter(task => task.owner === owner).map(task => ({
      due: task.due, help: !!task.helpRequested, date: task.dueDate, linkUrl: practiceHref(t.id, task.course, task.handoffId),
    }));
  }).sort((a,b) => Number(b.due) - Number(a.due) || Number(b.help) - Number(a.help) || a.date.localeCompare(b.date) || a.linkUrl.localeCompare(b.linkUrl));
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }

    const globalScope = hasGlobalTeacherScope(user);
    const scopedProjects = getScopedProjects(user);
    const canHandleSupport = userHasPermission(user, "handle_support_tickets");
    const todos: TodoItem[] = [];
    const today = businessDate();
    const excludeSelf = userHasRole(user, "new_teacher") && user.teacherProfileId
      ? { id: { not: user.teacherProfileId } } : {};

    if (userHasPermission(user, "approve_probation")) {
      const review = userHasRole(user, "project_manager", "teaching_center_mgr", "director");
      const candidates = await prisma.probationReview.findMany({
        where: {
          status: { in: review ? ["待主管审批", "待复核"] : ["待主管审批"] },
          teacher: { ...excludeSelf, stage: "项目试用期", onboardDate: { lte: today }, churnRecord: null,
            ...(!globalScope && scopedProjects ? {project: {in: scopedProjects}} : {}) },
        },
        select: {teacher: {select: {id:true, stage:true, project:true, onboardDate:true}}},
        orderBy: [{mentorSubmittedAt:"asc"}, {teacherId:"asc"}],
      });
      const approvals = candidates.filter(({teacher}) =>
        !probationBlock(teacher, today) && canSuperviseTeacherProject(user, teacher));
      if (approvals.length) {
        todos.push({
          id: "todo-probation-pending", category: "转正审批",
          title: `有 ${approvals.length} 份转正评估等你${review ? "审批或复核" : "审批"}`,
          count: approvals.length,
          linkUrl: "/teachers/" + encodeURIComponent(approvals[0].teacher.id) + "?tab=probation",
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
          linkUrl: "/admissions?queue=transfer",
          severity: "warning",
        });
      }
    }

    if (
      userHasPermission(user, "approve_probation") ||
      userHasPermission(user, "manage_mentors")
    ) {
      const alertWhere = {
        isAlert: true, alertStatus: "待处理",
        teacher: { ...excludeSelf, ...(scopedProjects ? { project: { in: scopedProjects } } : {}) },
      };
      const alertCount = await prisma.mentorshipLog.count({ where: alertWhere });
      if (alertCount > 0) {
        todos.push({
          id: "todo-teaching-alerts",
          category: "带教协助",
          title: `有 ${alertCount} 条带教协助需要跟进`,
          count: alertCount,
          linkUrl: "/mentors?tab=alerts",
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
          linkUrl: "/admissions?queue=director",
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
          title: userHasPermission(user, "submit_admission_hr")
            ? `有 ${c} 位候选人待人力核验，确认后提交校长`
            : `有 ${c} 位候选人待核对资料，可补齐后交招聘主管`,
          count: c,
          linkUrl: "/admissions?queue=hr",
          severity: "warning",
        });
      }
    }

    // 终审通过只代表可以办理，不以预排推定到岗。沿用档案对本轮审批的校验。
    if (userHasRole(user, "hr_lead", "hr_specialist") && userHasPermission(user, "manage_teachers")) {
      const ready = await verifiedRoster(prisma, await prisma.teacherProfile.findMany({
        where: { ...excludeSelf, stage: { in: ["待入职", "岗前培训中"] }, onboardDate: null,
          admissionGate: "approved", churnRecord: null,
          ...(scopedProjects ? { project: { in: scopedProjects } } : {}) },
        select: { id: true, stage: true, onboardDate: true, admissionGate: true, trainingRound: true, pendingTransferProject: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }));
      if (ready.length) todos.push({
        id: "todo-hr-onboard", category: "办理入职", count: ready.length,
        title: `有 ${ready.length} 位新师已通过录用，请核实实际到岗后办理入职`,
        linkUrl: "/teachers/" + encodeURIComponent(ready[0].id) + "?tab=profile", severity: "info",
      });
    }

    if (userHasRole(user, "mentor_supervisor") && userHasPermission(user, "manage_mentors")) {
      const started = await prisma.teacherProfile.findMany({
        where: { ...excludeSelf, stage: { in: ["岗前培训中", "项目试用期"] },
          onboardDate: { lte: today }, mentorId: null, churnRecord: null,
          ...(scopedProjects ? { project: { in: scopedProjects } } : {}) },
        select: { stage: true, onboardDate: true },
      });
      const count = started.filter(t => hasStarted({ ...t, churnRecord: null }, today)).length;
      if (count) todos.push({
        id: "todo-mentor-assignment", category: "安排带教", count,
        title: `有 ${count} 位已入职新师还需安排导师`,
        linkUrl: "/mentors?tab=unassigned&stage=onboarded", severity: "warning",
      });
    }

    if (userHasPermission(user, "approve_admission_principal")) {
      const c = await prisma.teacherProfile.count({ where: { stage: "待校长终审" } });
      if (c > 0) {
        todos.push({
          id: "todo-gate4-principal",
          category: "校长终审确认",
          title: `有 ${c} 位候选人等校长确认录用`,
          count: c,
          linkUrl: "/admissions?queue=principal",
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
          linkUrl: "/preservice?tab=enrollment",
          severity: "warning",
        });
      }
    }

    if (userHasPermission(user, "score_preservice")) {
      const inbox = {
        teacher: {
          stage: "职前培训中",
          ...(user.roleProjects && !user.roles.some(r => r !== "trainer" && r !== "mentor" &&
            user.roleProjects?.byRole[r]?.includes("score_preservice"))
            ? { project: { in: user.roleProjects.trainer } }
            : globalScope ? {} : { project: { in: scopedProjects ?? [] } }),
          ...excludeSelf,
        },
        OR: [{ enrollmentId: null }, { enrollment: { status: "已入营" } }],
      };
      const [leaves, submissions] = await Promise.all([
        prisma.leaveRequest.count({ where: { ...inbox, status: "待审批" } }),
        prisma.preServiceSubmission.count({ where: { ...inbox, reviewedBy: "" } }),
      ]);
      const count = leaves + submissions;
      if (count > 0) {
        todos.push({
          id: "todo-preservice-inbox",
          category: "职前审阅",
          title: `有 ${leaves} 条请假待审批、${submissions} 篇心得待审阅`,
          count,
          linkUrl: "/preservice?tab=inbox",
          severity: "warning",
        });
      }
    }

    // 项目操作只覆盖本人负责的项目，兼任全局角色也不扩大上岗任务范围。
    if (userHasPermission(user, "manage_practice") && user.projects.length) {
      const teachers = await prisma.teacherProfile.findMany({
        where: {
          ...excludeSelf,
          project: { in: user.projects },
          stage: { in: growthStages },
          onboardDate: { lte: today },
          churnRecord: null,
          practiceEvents: { some: {} },
        },
        select: practiceSelect,
      });
      const ids = [...new Set(teachers.flatMap(t =>
        t.mentorId && t.practiceEvents.some(e => e.owner === "导师") ? [t.mentorId] : []))];
      const directory = ids.length ? await mentorDirectory(prisma, ids) : new Map();
      const tasks = practiceTasks(teachers, "项目", today, directory);
      const count = tasks.length;
      if (count > 0) {
        todos.push({
          id: "todo-project-practice",
          category: "上岗与支持",
          title: `有 ${count} 项试教、上岗回访或项目复查待处理`,
          count,
          linkUrl: tasks[0].linkUrl,
          severity: "warning",
        });
      }
    }

    if (canHandleSupport) {
      const states = await prisma.teacherSupportTicket.findMany({
        select: { status: true, replyToTeacher: true },
      });
      const ticketCount = states.filter(t => supportTicketTaskState(t) === "needs_reply").length;
      if (ticketCount > 0) {
        todos.push({
          id: "todo-support-tickets",
          category: "适应求助",
          title: `有 ${ticketCount} 条新师私密求助待回复`,
          count: ticketCount,
          linkUrl: "/support",
          severity: "urgent",
        });
      }
    }

    if (userHasRole(user, "new_teacher") && user.teacherProfileId) {
      const me = await prisma.teacherProfile.findUnique({
        where: { id: user.teacherProfileId, churnRecord: null }, select: practiceSelect,
      });
      if (me && canRecordPractice(me.stage, me.onboardDate, today)) {
        const pending = awaitingReceipt(me.practiceEvents, me.project, me.classRole);
        if (pending.length) todos.push({
          id: "todo-class-handoff", category: "班级交接", count: pending.length,
          title: `有 ${pending.length} 个班的交接内容等你查看`,
          linkUrl: practiceHref("", pending[0].start.course, pending[0].start.id),
          severity: "info",
        });
      }
      const count = await prisma.growthGoal.count({
        where: { teacherId: user.teacherProfileId, teacher: {stage: {in: growthStages}},
          status: { in: ["待练习", "继续练习"] } },
      });
      if (count) todos.push({
        id: "todo-my-practice", category: "我的练习", count,
        title: `有 ${count} 项练习可以继续`, linkUrl: "/my-growth?view=practice#growth-plan", severity: "info",
      });
    }

    if (userHasRole(user, "mentor")) {
      const menteeFilter = user.mentorProfileId
        ? { mentorId: user.mentorProfileId, ...(user.roleProjects ? { project: { in: user.roleProjects.mentor } } : {}) }
        : user.roleProjects ? { project: { in: [] } } : { mentorId: null, mentorName: user.name };

      const linked = user.mentorProfileId
        ? (await mentorDirectory(prisma, [user.mentorProfileId])).get(user.mentorProfileId) : null;
      const onlineFilter = { ...excludeSelf, mentorId: user.mentorProfileId,
        project: { in: linked?.userId === user.id ? linked.projects : [] } };

      // 与 /mentor 的成长计划一致，仅按当前绑定的导师档案匹配，不能凭同名认领交接。
      if (user.mentorProfileId) {
        const activeMentees = { ...onlineFilter, stage: { in: growthStages } };
        const mentees = await verifiedRoster(prisma, await prisma.teacherProfile.findMany({
          where: activeMentees, orderBy: {id: "asc"},
          select: {
            ...practiceSelect, admissionGate: true, trainingRound: true, pendingTransferProject: true,
            growthGoals: {select: {status: true, dueDate: true}},
            assignmentLogs: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { id: true } },
            handoffReceipts: {
              where: { mentorId: user.mentorProfileId, actorId: user.id },
              select: { mentorId: true, assignmentId: true },
            },
          },
        }));
        const plans = mentees.map(t => ({id: t.id, stage: t.stage, growthSummary: growthSummary(t, today)}));
        const handoffs = plans.filter(t => !t.growthSummary.received);
        const first = plans.filter(needsFirstPractice);
        const reviews = plans.filter(t => t.growthSummary.pending > 0);
        const pending = reviews.reduce((sum,t) => sum + t.growthSummary.pending, 0);
        const practice = practiceTasks(mentees, "导师", today);
        const planLink = (t: {id: string}) => `/teachers/${encodeURIComponent(t.id)}?tab=mentor#growth-plan`;
        if (handoffs.length) todos.push({
          id: "todo-mentor-handoff", category: "带教交接",
          title: `有 ${handoffs.length} 位新师待确认交接`, count: handoffs.length,
          linkUrl: planLink(handoffs[0]), severity: "warning",
        });
        if (first.length) todos.push({
          id: "todo-mentor-first-practice", category: "成长目标",
          title: `有 ${first.length} 位新师待安排首次练习`, count: first.length,
          linkUrl: planLink(first[0]), severity: "info",
        });
        if (pending) todos.push({
          id: "todo-mentor-verify", category: "成长目标",
          title: `有 ${pending} 项练习等你反馈`, count: pending, linkUrl: planLink(reviews[0]), severity: "info",
        });
        if (practice.length > 0) todos.push({
          id: "todo-mentor-practice", category: "带教支持",
          title: `有 ${practice.length} 项上岗支持等你反馈`, count: practice.length, linkUrl: practice[0].linkUrl, severity: "warning",
        });
      }

      const followUps = userHasPermission(user,"submit_probation") ? await prisma.probationReview.findMany({
        where: { status:{ in:["已退回重评","延期观察中"] }, teacher: { ...menteeFilter, ...excludeSelf, churnRecord:null,
          stage:"项目试用期", onboardDate:{lte:today} } },
        select: {status:true, extendUntil:true, teacher:{select:{id:true, mentorId:true, mentorName:true, project:true, stage:true, onboardDate:true}}},
        orderBy:[{mentorSubmittedAt:"asc"},{teacherId:"asc"}],
      }) : [];
      const actionable = followUps.filter(review => isMentorProbationDue(review,today) &&
        !probationBlock(review.teacher,today) && canMentorTeacher(user,review.teacher,"submit_probation"));
      const expired = actionable.filter(review => review.status === "延期观察中");
      if (expired.length) todos.push({
        id: "todo-mentor-extension", category: "观察期结束", count: expired.length,
        title: `有 ${expired.length} 位新师的观察期已结束，可以提交下一轮评估`,
        linkUrl: "/teachers/" + encodeURIComponent(expired[0].teacher.id) + "?tab=probation",
        severity: "info",
      });
      const retries = actionable.filter(review => review.status === "已退回重评");
      if (retries.length) {
        todos.push({
          id: "todo-mentor-returned", category: "转正重评",
          title: `有 ${retries.length} 份转正评估需要补充后重交`,
          count: retries.length, linkUrl: "/teachers/" + encodeURIComponent(retries[0].teacher.id) + "?tab=probation",
          severity: "warning",
        });
      }

      // 纯出勤不是问题。历史未入职打卡保留在档案，但不生成无法回复的待办。
      const questions = await prisma.mentorshipLog.findMany({
        where: { logType: "新师自打卡", mentorReply: "", improvements: { not: "" }, teacher: onlineFilter },
        select: { logDate: true, teacher: { select: {
          stage: true, onboardDate: true, churnRecord: { select: { id: true } },
        } } },
      });
      const unrepliedCheckins = questions.filter(q => !formalAttendanceReason(q.teacher, q.logDate, today)).length;
      if (unrepliedCheckins > 0) {
        todos.push({
          id: "todo-unreplied-checkins",
          category: "每日打卡",
          title: `名下新师有 ${unrepliedCheckins} 条打卡附言待回应`,
          count: unrepliedCheckins,
          linkUrl: "/mentor?focus=reply",
          severity: "info",
        });
      }
    }

    const page = await notificationPage(prisma, {
      id: user.id, roles: user.roles, ownTeacherId: user.teacherProfileId, roleProjects: user.roleProjects, globalScope, scopedProjects, canHandleSupport,
    }, req.nextUrl.searchParams.get("before"));
    if (!page) return NextResponse.json({ error: "请刷新后重新查看消息。" }, { status: 404 });
    const todoTotalCount = todos.reduce((sum, t) => sum + t.count, 0);

    return NextResponse.json({
      todos,
      ...page,
      todoTotalCount,
      badgeCount: page.unreadNotificationsCount + todoTotalCount,
    }, { headers: { "Cache-Control": "private, no-store" } });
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
    const markAll = body.markAll === true;
    if (!markAll && !id) return NextResponse.json({ error: "缺少通知 ID" }, { status: 400 });
    const scope = {
      id: user.id, roles: user.roles, ownTeacherId: user.teacherProfileId, roleProjects: user.roleProjects, globalScope: hasGlobalTeacherScope(user),
      scopedProjects: getScopedProjects(user), canHandleSupport: userHasPermission(user, "handle_support_tickets"),
    };
    const found = await prisma.$transaction(tx => markNotificationsRead(tx, scope, markAll ? null : id),
      { timeout: 30_000 });
    if (!found) return NextResponse.json({ error: "通知不存在或无权操作" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof ReceiptChanged) return NextResponse.json({ error: "消息已更新，请刷新后重试。" }, { status: 409 });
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
        select: { id:true, role:true, rolesJson:true, project:true, projectsJson:true },
      });

      const title = `导师带教记录超期催办：请 ${mentor.name} 老师尽快补交磨课/督课记录`;
      const bodyText = `${user.name} 发起督办提醒：以下新师带教记录已超周期未更新（${menteeLabel}），请前往工作台填写跟进。`;

      await notifyBusinessEvent({
        eventType: "mentor_overdue",
        title,
        body: bodyText,
        linkUrl: "/mentor",
        severity: "warning",
        targets: mentorUser && (confirmedScope(await withRoleProjects(prisma,mentorUser))?.mentor.includes(mentor.project) ?? true) ? [{ userId: mentorUser.id }] : [{ role: "mentor_supervisor" }],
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
