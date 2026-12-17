import { NextRequest, NextResponse } from "next/server";
import { validActivation } from "@/lib/activation";
import { TEACHER_PASSWORD_ERROR, validTeacherPassword } from "@/lib/auth";
import { normalizeRoles } from "@/lib/domain";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/security";

const invalid=()=>NextResponse.json({error:"账号或激活码无效，请核对最新邀请；如已过期，请联系账号管理员重新生成。"}, {status:400});

export async function POST(req:NextRequest) {
  try {
    const {username,code,password}=await req.json();
    if (typeof username!=="string" || typeof code!=="string") return invalid();
    if (!validTeacherPassword(password, code))
      return NextResponse.json({ error: TEACHER_PASSWORD_ERROR }, { status: 400 });
    const user=await prisma.user.findUnique({where:{username:username.trim()}});
    if (!user?.isActive || !normalizeRoles(user.rolesJson,user.role).includes("new_teacher") ||
        !validActivation(user.id,user.password,code.trim())) return invalid();
    const hashed=hashPassword(password);
    const changed=await prisma.$transaction(async tx=>{
      if (!validActivation(user.id,user.password,code.trim())) return false;
      const result=await tx.user.updateMany({
        where:{id:user.id,isActive:true,password:user.password,rolesJson:user.rolesJson,role:user.role},
        data:{password:hashed},
      });
      return result.count===1;
    });
    return changed ? NextResponse.json({ok:true}) : invalid();
  } catch {
    return invalid();
  }
}
