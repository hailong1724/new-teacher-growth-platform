import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canAssignTrainer } from "@/lib/preservice-trainer";
import { prisma } from "@/lib/prisma";
import { parseGateRequest } from "@/lib/final-decision-owner";
import { editGate, readDecisionGroups } from "@/lib/final-decision-owner-service";

function json(data: unknown, status = 200) {
  return NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
const denied = () => json({error:"无权查看或调整终试初判安排。"},403);

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return json({error:"请先登录。"},401);
  if (!canAssignTrainer(user) && !user.permissions.includes("decide_final_exam")) return denied();
  const cohortId = req.nextUrl.searchParams.get("cohortId")?.trim();
  if (!cohortId || cohortId.length > 160) return json({error:"请选择职前批次。"},400);
  try {
    const view = await prisma.$transaction(tx => readDecisionGroups(tx,user,{cohortId,manage:true}),
      {isolationLevel:"Serializable"});
    return view ? json(view) : denied();
  } catch {
    return json({error:"初判安排读取失败，请刷新重试。"},500);
  }
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return json({error:"请先登录。"},401);
  if (!canAssignTrainer(user)) return denied();
  const body = parseGateRequest(await req.json().catch(() => null));
  if (!body) return json({error:"请核对本期、本项目、本轮名单，填写原因并再次确认。"},400);
  try {
    const result = await prisma.$transaction(tx => editGate(tx,user,body));
    return result.ok ? json(result) : json({error:result.error},result.status);
  } catch (e) {
    const conflict = e && typeof e === "object" && "code" in e &&
      ["P1008","P2002","P2025","P2034"].includes(String(e.code));
    return conflict ? json({error:"名单或安排已变化，请刷新后核对。"},409)
      : json({error:"未能确认保存结果，请先刷新核对后再操作。"},500);
  }
}
