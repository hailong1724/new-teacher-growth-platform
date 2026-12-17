import type { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "./auth";
import { signSessionToken } from "./security";

// 密码登录和本人改密必须使用相同的安全属性。公司身份请求不在这里换成密码会话。
export function setPasswordSession(req: NextRequest, response: NextResponse, id: string, tag: string) {
  response.cookies.set(SESSION_COOKIE, signSessionToken(id, tag), {
    httpOnly: true,
    sameSite: "lax",
    secure: req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}
