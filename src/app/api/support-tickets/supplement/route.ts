import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, userHasRole } from "@/lib/auth";
import { TICKET_HANDLER_ROLES } from "@/lib/domain";
import { notifyBusinessEvent } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import {
  appendSupportSupplement, hasTeacherReply, nextSupportTicketVersion, supportDeskHref, teacherTicketView,
} from "@/lib/support-ticket";

const privateResponse = { headers: {"Cache-Control":"private, no-store"} };
const fail = (error: string, status: number) => NextResponse.json({error},{...privateResponse,status});
const missing = () => fail("找不到这条求助记录。",404);
const stale = () => fail("这条求助已更新，请刷新核对后再补充。",409);

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return fail("请先登录。",401);
    const teacherId = user.teacherProfileId;
    if (!teacherId || !userHasRole(user,"new_teacher")) return fail("仅新师本人可补充求助。",403);
    const body = await req.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const version = typeof body?.updatedAt === "string" ? body.updatedAt : "";
    const note = typeof body?.note === "string" ? body.note.trim() : "";
    if (!id) return missing();
    if (!hasTeacherReply(note) || note.length > 300) return fail("请填写 1 至 300 字的补充内容。",400);
    const original = await prisma.teacherSupportTicket.findFirst({where:{id,teacherId}});
    if (!original) return missing();
    if (version !== original.updatedAt.toISOString() || !["待跟进","跟进中"].includes(original.status)) return stale();
    const [updated] = await prisma.teacherSupportTicket.updateManyAndReturn({
      where:{id,teacherId,updatedAt:original.updatedAt,status:original.status},
      data:{
        content:appendSupportSupplement(original,note),
        status:"待跟进",replyToTeacher:"",handlerName:"",resolvedAt:null,
        updatedAt:nextSupportTicketVersion(original.updatedAt),
      },
    });
    if (!updated) return stale();
    await notifyBusinessEvent({
      eventType:"support_ticket",
      title:"新师补充了一条保密求助",
      body:"有一条求助新增了补充，请登录平台保密查看与跟进",
      linkUrl:supportDeskHref(id),skipWebhook:true,severity:"urgent",
      targets:TICKET_HANDLER_ROLES.map(role=>({role})),
    });
    return NextResponse.json({ticket:teacherTicketView(updated)},privateResponse);
  } catch (err) {
    console.error("POST /api/support-tickets/supplement error:",err);
    return fail("暂时无法确认补充是否成功，请先刷新核对。",500);
  }
}
