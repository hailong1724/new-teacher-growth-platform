import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasPermission, userHasRole } from "@/lib/auth";
import { TICKET_HANDLER_ROLES, resolveDynamicOnboardWeeks } from "@/lib/domain";
import { prisma } from "@/lib/prisma";
import { hasTeacherReply, isAnsweredClosure, keepReply, repeatsPriorReply, supportRequestFingerprint, supportRequestPayload, supportDeskHref, supportTicketTaskState, teacherTicketView, nextSupportTicketVersion, hasSupportSupplement } from "@/lib/support-ticket";
import { businessDate } from "@/lib/retention";
import { notifyBusinessEvent } from "@/lib/notifications";

/**
 * 新师私密适应求助通道 API：
 * - 新教师（new_teacher）：发起求助 & 查看本人求助和回复（不看 handlerNote 内部备注）
 * - 具备 handle_support_tickets 权限角色（招聘主管/导师主管/教管经理/总监）：查看与处理（默认对导师、项目主管及招聘专员保密）
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const canHandleAll = userHasPermission(user, "handle_support_tickets");
    const isNewTeacher = userHasRole(user, "new_teacher") && Boolean(user.teacherProfileId);

    // 个人成长页只取本人数据；兼具处理权限时也不混入工作台工单或内部备注。
    const mine = req.nextUrl.searchParams.get("mine") === "1";
    const privateResponse = { headers: { "Cache-Control": "private, no-store" } };
    if ((!canHandleAll || mine) && !isNewTeacher) {
      return NextResponse.json(
        { error: "私密适应求助通道仅对新教师本人及 HR/导师主管/管理者开放" },
        { status: 403 }
      );
    }

    const hasId = req.nextUrl.searchParams.has("id");
    const id = req.nextUrl.searchParams.get("id")?.trim() || "";
    const summary = !hasId && !mine && req.nextUrl.searchParams.get("summary") === "1";
    const missing = () => NextResponse.json({error:"找不到这条求助记录。"}, { ...privateResponse, status:404 });
    if (hasId && !id) return missing();
    if (summary && !canHandleAll) return NextResponse.json({error:"无权查看支持工作台。"}, { ...privateResponse,status:403 });
    if (summary) {
      const items = await prisma.teacherSupportTicket.findMany({select:{status:true,replyToTeacher:true}});
      return NextResponse.json({
        pendingCount:items.filter(t => supportTicketTaskState(t) === "needs_reply").length,
        totalCount:items.length,
      },privateResponse);
    }

    if (canHandleAll && !mine) {
      const tickets = await prisma.teacherSupportTicket.findMany({
        ...(hasId ? {where:{id},take:1} : {}),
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

      const projected = tickets.map((tk) => {
          const maskedTeacher = tk.isAnonymous
            ? {
                id: "",
                name: "匿名新教师",
                project: "",
                stage: "",
                mentorName: "已匿名保护",
                onboardDate: null,
                onboardWeeks: null,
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
      });
      if (hasId) return projected[0] ? NextResponse.json({ticket:projected[0]},privateResponse) : missing();
      return NextResponse.json({tickets:projected},privateResponse);
    }

    const myTickets = await prisma.teacherSupportTicket.findMany({
      where: { teacherId: user.teacherProfileId!, ...(hasId ? {id} : {}) },
      ...(hasId ? {take:1} : {}),
      orderBy: { createdAt: "desc" },
    });

    const own = myTickets.map(teacherTicketView);
    if (hasId) return own[0] ? NextResponse.json({ticket:own[0]},privateResponse) : missing();
    return NextResponse.json({tickets:own},privateResponse);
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

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "请检查求助内容后重试。" }, { status: 400 });
    }
    const payload = supportRequestPayload(body);
    if (!payload.content) {
      return NextResponse.json({ error: "请填写你想倾诉或求助的具体情况" }, { status: 400 });
    }

    const key = typeof body.idempotencyKey === "string" ? body.idempotencyKey : "";
    const token = key.match(/^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.([0-9a-f]{64})$/);
    const digest = createHash("sha256").update(supportRequestFingerprint(body)).digest();
    if (!token || !timingSafeEqual(digest, Buffer.from(token[2], "hex"))) {
      return NextResponse.json({ error: "无法核对这次发送，请检查草稿或刷新后重试。" }, { status: 400 });
    }

    // The opaque primary key is scoped to the authenticated teacher. The attempt itself
    // binds the immutable initial payload, independent of subsequent replies or privacy changes.
    const teacherId = user.teacherProfileId;
    const id = "request-" + createHash("sha256").update(JSON.stringify([teacherId, key])).digest("hex");
    let ticket;
    try {
      ticket = await prisma.teacherSupportTicket.create({
        data: {id,teacherId,...payload,status:"待跟进"},
      });
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
        const replay = await prisma.teacherSupportTicket.findFirst({
          where: {id,teacherId}, select: {id:true},
        });
        if (replay) return NextResponse.json({ticket:replay}, {headers:{"Cache-Control":"private, no-store"}});
      }
      throw err;
    }

    // 严格脱敏：通知与 Webhook 不包含工单具体倾诉正文，防止群聊或非授权查看泄露隐私
    const safeMsg = "有新教师发起适应期求助，请登录平台保密查看与跟进";
    await notifyBusinessEvent({
      eventType: "support_ticket",
      title: "新师适应期保密求助",
      body: safeMsg,
      linkUrl: supportDeskHref(ticket.id),
      webhookLinkUrl: "/",
      severity: "urgent",
      targets: TICKET_HANDLER_ROLES.map((role) => ({ role })),
      webhookLines: [
        "详情仅限招聘主管 / 导师主管 / 教管经理 / 总监登录平台保密查看，请及时跟进",
      ],
    });

    return NextResponse.json({ ticket:teacherTicketView(ticket) }, { status: 201, headers: {"Cache-Control":"private, no-store"} });
  } catch (err) {
    console.error("POST /api/support-tickets error:", err);
    return NextResponse.json({ error: "提交适应求助失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    if (!userHasPermission(user, "handle_support_tickets")) {
      return NextResponse.json({ error: "仅招聘主管、导师主管、教管经理或总监可处理求助工单" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) return NextResponse.json({ error: "请选择要处理的求助记录" }, { status: 400 });
    if ((body.status !== undefined && !["待跟进", "跟进中", "已解决"].includes(body.status)) ||
        (body.replyToTeacher !== undefined && typeof body.replyToTeacher !== "string") ||
        (body.handlerNote !== undefined && typeof body.handlerNote !== "string")) {
      return NextResponse.json({ error: "请核对跟进状态、回复和内部记录的内容" }, { status: 400 });
    }

    const ticket = await prisma.teacherSupportTicket.findUnique({ where: { id } });
    if (!ticket) return NextResponse.json({ error: "这条求助记录不存在" }, { status: 404 });
    const stale = () => NextResponse.json(
      { error: "求助记录已更新，请保留草稿，查看最新记录后核对。" }, { status: 409 }
    );
    if ((body.updatedAt !== undefined || hasSupportSupplement(ticket.content)) && body.updatedAt !== ticket.updatedAt.toISOString()) return stale();

    const wasClosed = isAnsweredClosure(ticket);
    const status = body.status ?? (wasClosed ? "已解决" : "跟进中");
    const reopening = wasClosed && status !== "已解决";
    // 省略回复表示保留本轮已发送的内容；显式清空不能绕过结案检查。
    const previous = ticket.replyToTeacher.trim();
    const submitted = body.replyToTeacher === undefined ? previous : body.replyToTeacher.trim();
    const reply = reopening && submitted === previous ? "" : hasTeacherReply(submitted) ? submitted : "";
    if (status === "已解决" && !reply) {
      return NextResponse.json({ error: "请先写下本轮给新师的回复。只有内部记录时，请保存为跟进中。" }, { status: 400 });
    }
    if (!reopening && !reply && hasTeacherReply(previous)) {
      return NextResponse.json({ error: "已有回复不能清空，请保留原回复或填写新的回复。" }, { status: 400 });
    }
    const changed = reply !== previous;
    const content = changed ? keepReply(ticket) : ticket.content;
    if (changed && repeatsPriorReply(content, reply)) {
      return NextResponse.json({ error: "请针对这次求助写一条新回复，不能沿用上次的答复。" }, { status: 400 });
    }
    // 仅做内部跟进或由他人确认结案时，保留公开回复的原署名。
    const handlerName = reply && !changed ? ticket.handlerName : user.name;
    const resolvedAt = status === "已解决" ? (wasClosed && ticket.resolvedAt ? ticket.resolvedAt : businessDate()) : null;
    if (!changed && status === ticket.status && (body.handlerNote ?? ticket.handlerNote) === ticket.handlerNote &&
        resolvedAt === ticket.resolvedAt) {
      return NextResponse.json({ ticket: ticket.isAnonymous ? { ...ticket, teacherId: "" } : ticket });
    }
    const updated = await prisma.teacherSupportTicket.update({
      where: { id, updatedAt: ticket.updatedAt, status: ticket.status },
      data: {
        status, content, handlerName, handlerNote: body.handlerNote, replyToTeacher: reply, resolvedAt,
        updatedAt:nextSupportTicketVersion(ticket.updatedAt),
      },
    });
    return NextResponse.json({ ticket: updated.isAnonymous ? { ...updated, teacherId: "" } : updated });
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "P2025") {
      return NextResponse.json({ error: "求助记录已更新，请重新打开核对。" }, { status: 409 });
    }
    console.error("PATCH /api/support-tickets error:", err);
    return NextResponse.json({ error: "更新求助工单失败" }, { status: 500 });
  }
}
