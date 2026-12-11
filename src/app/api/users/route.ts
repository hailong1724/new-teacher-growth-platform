import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { ROLES, RoleKey } from "@/lib/domain";

const SAFE_USER_SELECT = {
  id: true,
  username: true,
  name: true,
  role: true,
  project: true,
  department: true,
  teacherProfileId: true,
  mentorProfileId: true,
  createdAt: true,
} as const;

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!userHasPermission(user, "manage_users")) {
      return NextResponse.json({ error: "无权管理员工账号" }, { status: 403 });
    }
    const users = await prisma.user.findMany({
      select: SAFE_USER_SELECT,
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ users });
  } catch (err) {
    console.error("GET /api/users error:", err);
    return NextResponse.json({ error: "加载员工账号列表失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!userHasPermission(user, "manage_users")) {
      return NextResponse.json({ error: "无权新建员工账号" }, { status: 403 });
    }

    const body = await req.json();
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    const name = String(body.name || "").trim();
    const role = String(body.role || "").trim() as RoleKey;
    const project = String(body.project || "").trim();
    const department = String(body.department || "").trim();

    if (!username || !name || !ROLES[role]) {
      return NextResponse.json({ error: "账号、姓名和角色不能为空" }, { status: 400 });
    }
    if (password.length < 4) {
      return NextResponse.json({ error: "初始密码长度至少 4 位" }, { status: 400 });
    }

    const dup = await prisma.user.findUnique({ where: { username } });
    if (dup) {
      return NextResponse.json({ error: `登录账号「${username}」已存在` }, { status: 400 });
    }

    let mentorProfileId: string | null = null;
    if (role === "mentor") {
      const mentor = await prisma.mentorProfile.findUnique({ where: { name } });
      if (mentor) {
        const occupied = await prisma.user.findUnique({
          where: { mentorProfileId: mentor.id },
        });
        if (!occupied) {
          mentorProfileId = mentor.id;
        }
      }
    }

    const created = await prisma.user.create({
      data: {
        username,
        password,
        name,
        role,
        project,
        department,
        mentorProfileId,
      },
      select: SAFE_USER_SELECT,
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/users error:", err);
    return NextResponse.json({ error: "新建员工账号失败" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!userHasPermission(user, "manage_users")) {
      return NextResponse.json({ error: "无权修改员工账号" }, { status: 403 });
    }

    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "缺少账号 ID" }, { status: 400 });
    }

    const data: Record<string, string> = {};
    if (body.name !== undefined && String(body.name).trim()) {
      data.name = String(body.name).trim();
    }
    if (body.role !== undefined && ROLES[String(body.role) as RoleKey]) {
      data.role = String(body.role);
    }
    if (body.project !== undefined) {
      data.project = String(body.project || "").trim();
    }
    if (body.department !== undefined) {
      data.department = String(body.department || "").trim();
    }
    if (body.password !== undefined && String(body.password) !== "") {
      if (String(body.password).length < 4) {
        return NextResponse.json({ error: "新密码长度至少 4 位" }, { status: 400 });
      }
      data.password = String(body.password);
    }

    const updated = await prisma.user.update({
      where: { id },
      data,
      select: SAFE_USER_SELECT,
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error("PATCH /api/users error:", err);
    return NextResponse.json({ error: "更新员工账号失败" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!userHasPermission(user, "manage_users")) {
      return NextResponse.json({ error: "无权删除员工账号" }, { status: 403 });
    }
    if (!user) {
      return NextResponse.json({ error: "请先登录" }, { status: 401 });
    }

    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "缺少账号 ID" }, { status: 400 });
    }
    if (id === user.id) {
      return NextResponse.json({ error: "不能删除当前登录账号" }, { status: 400 });
    }

    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/users error:", err);
    return NextResponse.json({ error: "删除员工账号失败" }, { status: 500 });
  }
}
