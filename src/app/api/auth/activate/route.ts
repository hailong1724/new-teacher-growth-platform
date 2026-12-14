import { NextRequest, NextResponse } from "next/server";
import { validActivation, retiredPassword } from "@/lib/activation";
import { normalizeRoles } from "@/lib/domain";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/security";

const invalid=()=>NextResponse.json({error:"账号或激活码无效，请联系账号管理员重新签发"}, {status:400});

export async function POST(req:NextRequest) {
  try {
    const {username,code,password}=await req.json();
    if (typeof username!=="string" || typeof code!=="string") return invalid();
    if (typeof password!=="string" || password.trim().length<12 || password.length>128 ||
        password===code.trim() || retiredPassword(password))
      return NextResponse.json({error:"请使用 12 至 128 位个人密码，不可使用激活码或旧统一口令"}, {status:400});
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
