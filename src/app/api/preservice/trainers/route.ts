import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAssignTrainer, parseTrainerRequest } from "@/lib/preservice-trainer";
import { readTrainers, assignTrainer, staleTrainer, trainerStorageReady } from "@/lib/preservice-trainer-service";

function json(data:unknown, status=200) {
  return NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
const forbidden = () => json({error:"无权查看或调整此项安排。"},403);
const unavailable = () => json({error:"培训师安排暂不可用，请联系管理员完成系统升级。"},503);

export async function GET(req:NextRequest) {
  const user = await getSessionUser();
  if (!user) return json({error:"请先登录。"},401);
  const params = req.nextUrl.searchParams;
  const view = params.get("view") || "";
  const teacherId = params.get("teacherId")?.trim() || "";
  const page = Number(params.get("page") ?? "1");
  const pageSize = Number(params.get("pageSize") ?? "20");
  const filter = (key:string) => {
    const value = params.get(key)?.trim();
    return value && value !== "全部" ? value : undefined;
  };
  if (!["self","roster","mine","profile"].includes(view) || (view === "profile" && !teacherId) ||
      !Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    return json({error:"请核对查看范围或页码。"},400);
  }
  try {
    if (!await trainerStorageReady(prisma)) return unavailable();
    const result = await prisma.$transaction(tx => readTrainers(tx,user,{
      view,teacherId,page,pageSize,project:filter("project"),cohortId:filter("cohortId"),
    }), {isolationLevel:"Serializable"});
    return result ? json(result) : forbidden();
  } catch {
    return json({error:"培训师安排读取失败，请刷新重试。"},500);
  }
}

export async function POST(req:NextRequest) {
  const user = await getSessionUser();
  if (!user) return json({error:"请先登录。"},401);
  if (!canAssignTrainer(user)) return forbidden();
  const body = parseTrainerRequest(await req.json().catch(() => null));
  if (!body) return json({error:"请在同一期次、项目和班型内勾选 1 至 200 份不同的有效报名，核对培训师及原因。"},400);
  try {
    if (!await trainerStorageReady(prisma)) return unavailable();
  } catch { return unavailable(); }
  const results = [];
  for (const item of body.items) {
    try {
      const result = await prisma.$transaction(tx => assignTrainer(tx,user,item,body.trainerUserId,body.reason));
      results.push(result);
    } catch (err) {
      const conflict = err && typeof err === "object" && "code" in err &&
        ["P1008","P2002","P2025","P2034"].includes(String(err.code));
      results.push({enrollmentId:item.enrollmentId,status:"rejected",
        message:conflict ? staleTrainer : "未能确认保存结果，请刷新核对后重试。"});
    }
  }
  return json({results});
}

