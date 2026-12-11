import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { ROLES } from "@/lib/domain";
import {
  DEFAULT_ROLE_PERMISSIONS,
  LOCKED_OFF,
  LOCKED_ON,
  PERMISSIONS,
  parseRolePermissions,
} from "@/lib/rbac";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }
    if (!userHasPermission(user, "manage_rbac")) {
      return NextResponse.json({ error: "仅系统管理员可查看角色权限矩阵" }, { status: 403 });
    }
    const config = await prisma.systemConfig.findUnique({ where: { id: "default" } });
    const rolePermissions = parseRolePermissions(config?.rolePermissionsJson);

    return NextResponse.json({
      permissionsCatalog: PERMISSIONS,
      rolePermissions,
      lockedOn: LOCKED_ON,
      lockedOff: LOCKED_OFF,
      canEdit: true,
    });
  } catch (err) {
    console.error("GET /api/rbac error:", err);
    return NextResponse.json({ error: "加载权限配置失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_rbac")) {
      return NextResponse.json({ error: "仅系统管理员可修改角色权限矩阵" }, { status: 403 });
    }

    const body = await req.json();
    const rawJson = body.reset
      ? JSON.stringify(DEFAULT_ROLE_PERMISSIONS)
      : JSON.stringify(body.rolePermissions || {});
    const normalized = parseRolePermissions(rawJson);
    const normalizedJson = JSON.stringify(normalized);

    await prisma.systemConfig.upsert({
      where: { id: "default" },
      update: { rolePermissionsJson: normalizedJson },
      create: { id: "default", rolePermissionsJson: normalizedJson },
    });

    await prisma.configAuditLog.create({
      data: {
        operatorName: user.name,
        operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
        summary: body.reset
          ? "将全部角色权限矩阵恢复为系统默认设置"
          : "更新了角色与权限矩阵（RBAC）",
      },
    });

    return NextResponse.json({ rolePermissions: normalized });
  } catch (err) {
    console.error("PATCH /api/rbac error:", err);
    return NextResponse.json({ error: "保存权限矩阵失败" }, { status: 500 });
  }
}
