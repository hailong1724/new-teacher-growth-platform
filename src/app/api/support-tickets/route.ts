import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasRole } from "@/lib/auth";
import { resolveDynamicOnboardWeeks } from "@/lib/domain";
import { prisma } from "@/lib/prisma";
import { notifyBusinessEvent } from "@/lib/notifications";

/**
 * 新师私密适应求助通道 API：
 * - 新教师（new_teacher）：发起求助 & 查看本人求助和回复（不看 handlerNote 内部备注）
 * - 人力 HRBP / 导师主管 / 机构管理者：查看与处理全部求助工单（默认对带教导师及项目主管保密）
 */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const canHandleAll = userHasRole(user, "hr", "mentor_supervisor", "executive");
    const isNewTeacher = userHasRole(user, "new_teacher") && Boolean(user.teacherProfileId);

    if (!canHandleAll && !isNewTeacher) {
      return NextResponse.json(
        { error: "私密适应求助通道仅对新教师本人及 HR/导师主管/管理者开放" },
        { status: 403 }
      );
    }

    if (canHandleAll) {
      const tickets = await prisma.teacherSupportTicket.findMany({
        include: {
          teacher: {
            select: {
              id: true,
              name: true,
              project: true,
              stage: true,
              mentorName: true,
              onboardDate: true,
              onboardWeeks: true,
              targetCampus: true,
            },
          },
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      });

      return NextResponse.json({
        tickets: tickets.map((tk) => {
          const maskedTeacher = tk.isAnonymous
            ? {
                id: "",
                name: "匿名新教师",
                project: tk.teacher.project,
                stage: tk.teacher.stage,
                mentorName: "已匿名保护",
                onboardDate: null,
                onboardWeeks: resolveDynamicOnboardWeeks(tk.teacher),
                targetCampus: "",
              }
            : {
                ...tk.teacher,
                onboardWeeks: resolveDynamicOnboardWeeks(tk.teacher),
              };
          return {
            ...tk,
            teacherId: tk.isAnonymous ? "" : tk.teacherId,
            teacher: maskedTeacher,
          };
        }),
      });
    }

    const myTickets = await prisma.teacherSupportTicket.findMany({
      where: { teacherId: user.teacherProfileId! },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      tickets: myTickets.map((tk) => ({
        ...tk,
        handlerNote: "", // 内部跟进备注对新师隐藏
      })),
    });
  } catch (err) {
    console.error("GET /api/support-tickets error:", err);
    return NextResponse.json({ error: "加载适应求助通道失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    if (!userHasRole(user, "new_teacher") || !user.teacherProfileId) {
      return NextResponse.json({ error: "仅新教师本人可发起适应期求助" }, { status: 403 });
    }

    const body = await req.json();
    const category = String(body.category || "其他困惑").trim();
    const content = String(body.content || "").trim();
    const hideFromMentor = body.hideFromMentor !== false;
    const isAnonymous = Boolean(body.isAnonymous);

    if (!content) {
      return NextResponse.json({ error: "请填写你想倾诉或求助的具体情况" }, { status: 400 });
    }

    const ticket = await prisma.teacherSupportTicket.create({
      data: {
        teacherId: user.teacherProfileId,
        category,
        content,
        hideFromMentor,
        isAnonymous,
        status: "待跟进",
      },
    });

    // 严格脱敏：通知与 Webhook 不包含工单具体倾诉正文，防止群聊或非授权查看泄露隐私
    const safeMsg = `有新教师发起了「${category}」适应期求助，请登录平台保密查看与跟进`;
    await notifyBusinessEvent({
      eventType: "support_ticket",
      title: `新师适应期保密求助（${category}）`,
      body: safeMsg,
      linkUrl: "/",
      severity: "urgent",
      targets: [
        { role: "hr" },
        { role: "mentor_supervisor" },
        { role: "executive" },
      ],
      webhookLines: [
        `困惑分类：${category}`,
        "详情仅限 HRBP / 导师主管 / 管理者登录平台保密查看，请及时跟进",
      ],
    });

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err) {
    console.error("POST /api/support-tickets error:", err);
    return NextResponse.json({ error: "提交适应求助失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    if (!userHasRole(user, "hr", "mentor_supervisor", "executive")) {
      return NextResponse.json({ error: "仅 HRBP、导师主管或管理者可处理求助工单" }, { status: 403 });
    }

    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) return NextResponse.json({ error: "缺少工单 ID" }, { status: 400 });

    const nextStatus = ["待跟进", "跟进中", "已解决"].includes(String(body.status))
      ? String(body.status)
      : "跟进中";

    const updated = await prisma.teacherSupportTicket.update({
      where: { id },
      data: {
        status: nextStatus,
        handlerName: user.name,
        handlerNote:
          body.handlerNote !== undefined ? String(body.handlerNote) : undefined,
        replyToTeacher:
          body.replyToTeacher !== undefined ? String(body.replyToTeacher) : undefined,
        resolvedAt: nextStatus === "已解决" ? new Date().toISOString().slice(0, 10) : null,
      },
    });

    return NextResponse.json({ ticket: updated });
  } catch (err) {
    console.error("PATCH /api/support-tickets error:", err);
    return NextResponse.json({ error: "更新求助工单失败" }, { status: 500 });
  }
}
