import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { ROLES, parsePreServiceTemplateItems, parseStringListJson } from "@/lib/domain";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const cohorts = await prisma.cohort.findMany({
      include: {
        template: true,
        _count: { select: { teachers: true, enrollments: true } },
      },
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({
      cohorts: cohorts.map((c) => ({
        ...c,
        projects: parseStringListJson(c.projectsJson),
        leadTrainers: parseStringListJson(c.leadTrainersJson),
        template: c.template
          ? {
              ...c.template,
              items: parsePreServiceTemplateItems(c.template.itemsJson, []),
            }
          : null,
      })),
    });
  } catch (err) {
    console.error("GET /api/cohorts error:", err);
    return NextResponse.json({ error: "获取培训期次失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_cohorts")) {
      return NextResponse.json({ error: "无权新建培训期次" }, { status: 403 });
    }

    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "请输入期次名称" }, { status: 400 });

    const templateId = body.templateId ? String(body.templateId).trim() : null;
    const template = templateId
      ? await prisma.preServiceTemplate.findUnique({ where: { id: templateId } })
      : await prisma.preServiceTemplate.findFirst({ where: { isDefault: true } });

    const mode = body.mode === "single" ? "single" : "multi";
    const projects = Array.isArray(body.projects)
      ? body.projects.map((x: unknown) => String(x || "").trim()).filter(Boolean)
      : [];
    const leadTrainers = Array.isArray(body.leadTrainers)
      ? body.leadTrainers.map((x: unknown) => String(x || "").trim()).filter(Boolean)
      : [];
    const pointsThreshold =
      body.pointsThreshold !== undefined && body.pointsThreshold !== ""
        ? Number(body.pointsThreshold)
        : (template?.pointsThreshold ?? 50);

    const created = await prisma.cohort.create({
      data: {
        name,
        businessLine:
          String(body.businessLine || "").trim() ||
          (mode === "single" && projects.length > 0 ? projects.join("+") : "素养四项目"),
        startDate: body.startDate || new Date().toISOString().slice(0, 10),
        endDate: body.endDate || new Date().toISOString().slice(0, 10),
        pointsThreshold: Number.isFinite(pointsThreshold) ? pointsThreshold : 50,
        status: "进行中",
        mode,
        projectsJson: JSON.stringify(projects),
        opsOwnerName: String(body.opsOwnerName || user.name).trim(),
        leadTrainersJson: JSON.stringify(leadTrainers),
        templateId: template?.id ?? null,
      },
      include: { template: true },
    });

    return NextResponse.json({ cohort: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/cohorts error:", err);
    return NextResponse.json({ error: "新建期次失败（名称可能重复）" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "manage_cohorts")) {
      return NextResponse.json({ error: "无权变更培训期次" }, { status: 403 });
    }

    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) return NextResponse.json({ error: "缺少期次 ID" }, { status: 400 });

    const existing = await prisma.cohort.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "期次不存在" }, { status: 404 });

    if (
      body.status &&
      body.status !== existing.status &&
      body.status === "已结营" &&
      !userHasPermission(user, "approve_preservice_exception")
    ) {
      return NextResponse.json(
        { error: "结营归档需师训主管或教学管理中心经理确认" },
        { status: 403 }
      );
    }

    const projects =
      Array.isArray(body.projects)
        ? JSON.stringify(body.projects.map((x: unknown) => String(x || "").trim()).filter(Boolean))
        : existing.projectsJson;
    const leadTrainers =
      Array.isArray(body.leadTrainers)
        ? JSON.stringify(body.leadTrainers.map((x: unknown) => String(x || "").trim()).filter(Boolean))
        : existing.leadTrainersJson;

    const updated = await prisma.cohort.update({
      where: { id },
      data: {
        name: body.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
        businessLine:
          body.businessLine !== undefined ? String(body.businessLine).trim() : existing.businessLine,
        startDate: body.startDate !== undefined ? String(body.startDate) : existing.startDate,
        endDate: body.endDate !== undefined ? String(body.endDate) : existing.endDate,
        pointsThreshold:
          body.pointsThreshold !== undefined && Number.isFinite(Number(body.pointsThreshold))
            ? Math.max(0, Number(body.pointsThreshold))
            : existing.pointsThreshold,
        status: body.status !== undefined ? String(body.status) : existing.status,
        mode: body.mode !== undefined ? (body.mode === "single" ? "single" : "multi") : existing.mode,
        projectsJson: projects,
        opsOwnerName:
          body.opsOwnerName !== undefined ? String(body.opsOwnerName).trim() : existing.opsOwnerName,
        leadTrainersJson: leadTrainers,
        templateId: body.templateId !== undefined ? body.templateId || null : existing.templateId,
      },
      include: { template: true },
    });

    await prisma.configAuditLog.create({
      data: {
        operatorName: user.name,
        operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
        summary: `更新培训期次「${updated.name}」（状态：${updated.status}，达标分：${updated.pointsThreshold}）`,
      },
    });

    return NextResponse.json({ cohort: updated });
  } catch (err) {
    console.error("PATCH /api/cohorts error:", err);
    return NextResponse.json({ error: "更新期次失败（名称可能与其他期次重复）" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "approve_preservice_exception")) {
      return NextResponse.json({ error: "仅师训主管/教管经理可删除空班期" }, { status: 403 });
    }

    const id = req.nextUrl.searchParams.get("id") || "";
    if (!id) return NextResponse.json({ error: "缺少期次 ID" }, { status: 400 });

    const existing = await prisma.cohort.findUnique({
      where: { id },
      include: { _count: { select: { teachers: true, enrollments: true } } },
    });
    if (!existing) return NextResponse.json({ error: "期次不存在" }, { status: 404 });

    if (existing._count.teachers > 0 || existing._count.enrollments > 0) {
      return NextResponse.json(
        { error: "该期次下已有学员或参训记录，不可直接删除；请先撤回学员入班后再试" },
        { status: 400 }
      );
    }

    await prisma.cohort.delete({ where: { id } });
    await prisma.configAuditLog.create({
      data: {
        operatorName: user.name,
        operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
        summary: `删除空培训期次「${existing.name}」`,
      },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/cohorts error:", err);
    return NextResponse.json({ error: "删除期次失败" }, { status: 500 });
  }
}
