import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { staffGateway } from "@/lib/staff-identity";
import { IdentityError, manageStaffIdentity, mayManageIdentity } from "@/lib/staff-identity-service";

const reply = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function handle(req: NextRequest, update: boolean) {
  try {
    const viewer = await getSessionUser();
    if (!viewer) return reply({ error: "请先登录。" }, 401);
    const userId = req.nextUrl.searchParams.get("userId") ?? "";
    if (!userId || userId.length > 128 || !mayManageIdentity(viewer, userId)) {
      return reply({ error: "请由其他有账号管理权限的系统管理员使用本人密码登录后核对。" }, 403);
    }
    const gateway = staffGateway();
    if (!update) return reply(await prisma.$transaction(tx => manageStaffIdentity(tx, gateway, viewer, userId)));
    if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") ?? "") ||
        (req.headers.has("sec-fetch-site") && req.headers.get("sec-fetch-site") !== "same-origin")) {
      return reply({ error: "请从员工账号页面操作。" }, 403);
    }
    const body = await req.json().catch(() => null);
    if (!body || !["bind", "remove"].includes(body.action) || body.confirmed !== true ||
        !Number.isSafeInteger(body.revision) || body.revision < 0) {
      return reply({ error: "请刷新并重新确认操作。" }, 400);
    }
    return reply(await prisma.$transaction(tx => manageStaffIdentity(tx, gateway, viewer, userId, {
      action: body.action, revision: body.revision, proof: body.proof,
    })));
  } catch (err) {
    if (err instanceof IdentityError) return reply({ error: err.message }, err.status);
    if (err && typeof err === "object" && "code" in err && ["P2002", "P2034", "P2025"].includes(String(err.code))) {
      return reply({ error: "账号或绑定已变化，请重新核对。" }, 409);
    }
    return reply({ error: "暂时无法确认公司身份，请重新查看状态。" }, 503);
  }
}

export const GET = (req: NextRequest) => handle(req, false);
export const PATCH = (req: NextRequest) => handle(req, true);
