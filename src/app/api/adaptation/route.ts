import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { categories, answersFor, nextPrompt, topics } from "@/lib/adaptation";
import { getSessionUser, userHasRole } from "@/lib/auth";
import { TICKET_HANDLER_ROLES } from "@/lib/domain";
import { notifyBusinessEvent } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { hasTeacherReply, keepReply, nextSupportTicketVersion, supportDeskHref } from "@/lib/support-ticket";
import { businessDate } from "@/lib/retention";

import { normalizeSupportNote, reopenTicketAppend, supportTicketContent } from "@/lib/growth-assistant";

const fail=(error:string,status:number)=>NextResponse.json({error},{status});
const stale=()=>fail("回访已更新，请刷新后查看。",409);
async function identity() {
  const user=await getSessionUser();
  if (!user) return fail("请先登录",401);
  return userHasRole(user,"new_teacher") && user.teacherProfileId ? user.teacherProfileId : fail("仅新教师本人可用",403);
}
async function context(db:Prisma.TransactionClient,id:string,today:string) {
  const t=await db.teacherProfile.findUnique({where:{id},select:{
    stage:true,onboardDate:true,project:true,classRole:true,
    practiceEvents:{select:{id:true,revision:true,kind:true,course:true,occurredOn:true,project:true,
      classRole:true,relatedId:true,owner:true,category:true,dueDate:true}},
    adaptationResponses:{orderBy:{answeredOn:"desc"},select:{id:true,triggerKey:true,answeredOn:true,answer:true,topic:true,ticketId:true}},
    supportTickets:{orderBy:{updatedAt:"desc"},select:{id:true,category:true,status:true,isAnonymous:true,updatedAt:true,replyToTeacher:true}},
  }});
  return t ? nextPrompt(t,today) : null;
}
export async function GET() {
  const id=await identity();
  if (typeof id!=="string") return id;
  return NextResponse.json({prompt:await context(prisma,id,businessDate())},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:NextRequest) {
  const teacherId=await identity();
  if (typeof teacherId!=="string") return teacherId;
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail("请求格式错误",415);
  const body=await req.json().catch(()=>null);
  if (!body || typeof body.key!=="string") return fail("请核对回访内容",400);
  const checkedNote=normalizeSupportNote(body.note);
  if (!checkedNote.ok) return fail("补充说明最多 300 字，请精简后再发送。",400);
  const note=checkedNote.note;
  const today=businessDate();
  try {
    const result=await prisma.$transaction(async tx=>{
      const prompt=await context(tx,teacherId,today);
      if (!prompt || prompt.key!==body.key) return stale();
      const {answer,share}=body;
      const options=answersFor(prompt);
      if (![...options,"跳过"].includes(answer) || !["private","anonymous","named","reopen"].includes(share))
        return fail("请选择反馈方式",400);
      const need=["有些吃力","需要帮助","仍有困难"].includes(answer);
      const topic=need ? prompt.topic || body.topic : answer==="还需观察" ? prompt.topic || "" : "";
      if (need && !topics.includes(topic)) return fail("请选择困难类型",400);
      if ((!need && share!=="private") || (answer==="需要帮助" && share==="private") ||
          (share!=="private" && Boolean(prompt.ticketId)!==(share==="reopen")))
        return fail("请确认求助范围",400);
      let ticketId="",notify=false;
      if (share!=="private") {
        const previous=prompt.ticketId ? await tx.teacherSupportTicket.findFirst({where:{id:prompt.ticketId,teacherId}}) : null;
        const category=previous?.category ?? categories[topics.indexOf(topic)];
        const isAnonymous=previous?.isAnonymous ?? (share==="anonymous");
        const open=await tx.teacherSupportTicket.findFirst({where:{
          teacherId,category,isAnonymous,hideFromMentor:true,status:{not:"已解决"},
        }});
        if (open) {
          if (note || previous || hasTeacherReply(open.replyToTeacher)) {
            const changed=await tx.teacherSupportTicket.updateMany({
              where:{id:open.id,teacherId,status:{not:"已解决"},updatedAt:open.updatedAt},
              data:{content:keepReply(open)+reopenTicketAppend(today,note),replyToTeacher:"",resolvedAt:null,
                updatedAt:nextSupportTicketVersion(open.updatedAt)},
            });
            if (!changed.count) return stale();
            notify=true;
          }
          ticketId=open.id;
        } else if (previous) {
          const changed=await tx.teacherSupportTicket.updateMany({
            where:{id:previous.id,teacherId,status:"已解决",updatedAt:previous.updatedAt},
            data:{status:"待跟进",resolvedAt:null,hideFromMentor:true,
              content:keepReply(previous)+reopenTicketAppend(today,note),replyToTeacher:"",
              updatedAt:nextSupportTicketVersion(previous.updatedAt)},
          });
          if (!changed.count) return stale();
          ticketId=previous.id;
          notify=true;
        } else {
          const ticket=await tx.teacherSupportTicket.create({data:{teacherId,category,
            isAnonymous,hideFromMentor:true,content:supportTicketContent(topic,note)}});
          ticketId=ticket.id;
          notify=true;
        }
      }
      await tx.adaptationResponse.create({data:{teacherId,triggerKey:prompt.key,answer,answeredOn:today,topic,ticketId}});
      return { notify, linked:!!ticketId, ticketId };
    });
    if (result instanceof NextResponse) return result;
    if (result.notify) await notifyBusinessEvent({eventType:"support_ticket",title:"适应期求助待跟进",
      body:"请进入保密求助工作台查看。",linkUrl:supportDeskHref(result.ticketId),targets:TICKET_HANDLER_ROLES.map(role=>({role})),skipWebhook:true});
    return NextResponse.json({linked:result.linked,...(result.ticketId ? {ticketId:result.ticketId} : {})},
      {headers:{"Cache-Control":"private, no-store"}});
  } catch(e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2002","P2034"].includes(e.code)) return stale();
    return fail("暂时无法确认提交结果，请刷新查看",500);
  }
}
