import { canChangeStatus, parseStatusChange, readCohortImpact, statusAuditPrefix, validCohortDates } from "@/lib/cohort-lifecycle";
import { businessDate } from "@/lib/retention";
import { removeBatch } from "@/lib/batch-removal";
import { enrollList, preparePlan } from "@/lib/training-intake-server";
import { cohortHasTrace, cohortRuleChangeBlocked, lockNewCohortTemplate, RuleConflict } from "@/lib/preservice-rule-lock";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, userHasPermission } from "@/lib/auth";
import { ROLES, parsePreServiceTemplateItems, parseStringListJson } from "@/lib/domain";

const fail = (error:string, status:number) => NextResponse.json({error},{status});
const denied = () => fail("请由有整期管理和结营权限的负责人核对。",403);
const changed = () => fail("期次、名单或未办事项已变化，请重新核对。",409);
const dateError = () => fail("请填写有效的起止日期，结营日期不能早于开班日期。",400);

export async function GET(req:NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

    const removal = req.nextUrl.searchParams.get("removal");
    if (removal) {
      if (!canChangeStatus(user)) return denied();
      const preview = await prisma.$transaction(tx => removeBatch(tx,user,removal));
      return NextResponse.json(preview,{headers:{"Cache-Control":"private, no-store"}});
    }
    if (req.nextUrl.searchParams.has("impact")) {
      if (!canChangeStatus(user)) return denied();
      const id = req.nextUrl.searchParams.get("impact")?.trim();
      if (!id) return fail("请明确要核对的培训期次。",400);
      return await prisma.$transaction(async tx => {
        const cohort = await tx.cohort.findUnique({where:{id}});
        if (!cohort) return fail("期次不存在。",404);
        const impact = await readCohortImpact(tx,cohort,user);
        if (!impact) return denied();
        return NextResponse.json({impact},{headers:{"Cache-Control":"private, no-store"}});
      });
    }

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
    if (err instanceof RuleConflict) return fail(err.message,409);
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
    const startDate = body.startDate ?? businessDate();
    const endDate = body.endDate ?? startDate;
    if (!validCohortDates(startDate, endDate)) return dateError();
    const initialStatus = body.status ?? "进行中";
    if (!["未开始", "进行中", "已结营"].includes(initialStatus)) return fail("请核对培养状态。",400);
    if (initialStatus === "已结营" && !canChangeStatus(user)) return denied();

    const mode = body.mode === "single" ? "single" : "multi";
    const projects = Array.isArray(body.projects)
      ? body.projects.map((x: unknown) => String(x || "").trim()).filter(Boolean)
      : [];
    const leadTrainers = Array.isArray(body.leadTrainers)
      ? body.leadTrainers.map((x: unknown) => String(x || "").trim()).filter(Boolean)
      : [];
    const created = await prisma.$transaction(async tx => {
      await preparePlan(tx,templateId);
      const template = await lockNewCohortTemplate(tx,templateId);
      if (!template) throw new RuleConflict("方案已停用或不存在，请刷新后重新选择。");
      const pointsThreshold =
        body.pointsThreshold !== undefined && body.pointsThreshold !== ""
          ? Number(body.pointsThreshold)
          : template.pointsThreshold;

      if (!Number.isSafeInteger(pointsThreshold) || pointsThreshold < 0) throw new RuleConflict("请填写有效的非负整数门槛。");
      const cohort = await tx.cohort.create({
        data: {
          name,
          businessLine:
            String(body.businessLine || "").trim() ||
            (mode === "single" && projects.length > 0 ? projects.join("+") : "素养四项目"),
          startDate,
          endDate,
          pointsThreshold,
          status: initialStatus,
          mode,
          projectsJson: JSON.stringify(projects),
          opsOwnerName: String(body.opsOwnerName ?? user.name).trim(),
          leadTrainersJson: JSON.stringify(leadTrainers),
          templateId: template.id,
        },
        include: { template: true },
      });
      await enrollList(tx,user,cohort,body.intake);
      return cohort;
    }, { timeout: 60000, isolationLevel:"Serializable" });
    return NextResponse.json({ cohort: created }, { status: 201 });
  } catch (err) {
    if (err instanceof RuleConflict) return fail(err.message,409);
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") return fail("该期次名称已使用，请修改名称。",409);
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

    const changingStatus = body.status !== undefined;
    if (changingStatus && !canChangeStatus(user)) return denied();
    const transition = changingStatus ? parseStatusChange(body) : null;
    if (changingStatus && !transition) return fail("请重新核对期次、填写原因并确认操作。",400);

    return await prisma.$transaction(async tx => {
      // Serialize with new enrollments, transfers and the other supervisor's confirmation.
      const locked = await tx.cohort.updateMany({where:{id},data:{id}});
      if (locked.count !== 1) return fail("期次不存在。",404);
      const existing = await tx.cohort.findUniqueOrThrow({where:{id}});
      const operator = {
        operatorName:user.name,
        operatorRole:user.roles.map(r => ROLES[r]?.shortLabel || r).join("/"),
      };
      if (transition) {
        if (existing.status !== transition.expectedStatus) return changed();
        const impact = await readCohortImpact(tx,existing,user);
        if (!impact) return denied();
        if (impact.version !== transition.version) return changed();
        const cohort = await tx.cohort.update({
          where:{id,status:transition.expectedStatus}, data:{status:transition.status},
        });
        await tx.configAuditLog.create({data:{
          ...operator,
          summary: statusAuditPrefix(id) + "「" + existing.name + "」" + existing.status + " → " + transition.status +
            "；在训 " + impact.inTraining + " 人，其中终试待定 " + impact.undecided + " 人，待点评 " +
            impact.pendingReflections + " 份，待审请假 " + impact.pendingLeaves + " 份；原因：" + transition.reason,
        }});
        return NextResponse.json({cohort});
      }

      if (body.startTraining === true && existing.status !== "未开始") return changed();
      const startDate = body.startDate === undefined ? existing.startDate : body.startDate;
      const endDate = body.endDate === undefined ? existing.endDate : body.endDate;
      if (!validCohortDates(startDate,endDate,existing)) return dateError();
      await preparePlan(tx,body.templateId);
      if (await cohortRuleChangeBlocked(tx,existing,body)) {
        return fail("本期已有记录、已结营或所选方案不可用，不能更改方案和门槛。新期请另选方案。",409);
      }
      const list = (items:unknown) => Array.isArray(items)
        ? JSON.stringify(items.map(x => String(x || "").trim()).filter(Boolean)) : undefined;
      const cohort = await tx.cohort.update({
        where:{id},
        data:{
          status: body.startTraining === true ? "进行中" : undefined,
          name:body.name !== undefined ? String(body.name).trim() || existing.name : undefined,
          businessLine:body.businessLine !== undefined ? String(body.businessLine).trim() : undefined,
          startDate:body.startDate, endDate:body.endDate,
          pointsThreshold:body.pointsThreshold !== undefined ? Number(body.pointsThreshold) : undefined,
          mode:body.mode !== undefined ? (body.mode === "single" ? "single" : "multi") : undefined,
          projectsJson:list(body.projects), leadTrainersJson:list(body.leadTrainers),
          opsOwnerName:body.opsOwnerName !== undefined ? String(body.opsOwnerName).trim() : undefined,
          templateId:body.templateId !== undefined ? body.templateId || null : undefined,
        },
        include:{template:true},
      });
      await tx.configAuditLog.create({data:{
        ...operator, summary:`更新培训期次「${cohort.name}」（状态：${cohort.status}，达标分：${cohort.pointsThreshold}）`,
      }});
      await enrollList(tx,user,cohort,body.intake);
      return NextResponse.json({cohort});
    }, { timeout: 60000, isolationLevel:"Serializable" });
  } catch (err) {
    if (err instanceof RuleConflict) return fail(err.message,409);
    if (err && typeof err === "object" && "code" in err &&
        ["P2025","P2034","P2028"].includes(String(err.code))) return changed();
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") return fail("该期次名称已使用，请修改名称。",409);
    console.error("PATCH /api/cohorts error:", err);
    return NextResponse.json({ error: "更新期次失败（名称可能与其他期次重复）" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const changed = new Error("delete target changed");
  const history = new Error("cohort has history");
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "approve_preservice_exception")) {
      return NextResponse.json({ error: "仅师训主管/教管经理可删除空班期" }, { status: 403 });
    }

    const id = req.nextUrl.searchParams.get("id") || "";
    if (!id) return NextResponse.json({ error: "缺少期次 ID" }, { status: 400 });
    const confirmation = req.headers.get("x-batch-removal");
    if (confirmation !== null) {
      if (!canChangeStatus(user)) return denied();
      const mode = req.headers.get("x-batch-mode") ?? "";
      const legacy = req.headers.get("x-confirm-imported") === "yes";
      const result = await prisma.$transaction(tx => removeBatch(tx,user,id,{version:confirmation,mode,legacy}),
        {isolationLevel:"Serializable",timeout:60000});
      return NextResponse.json(result);
    }

    const existing = await prisma.cohort.findUnique({
      where: { id },
      include: { _count: { select: { teachers: true, enrollments: true } } },
    });
    if (!existing) return NextResponse.json({ error: "期次不存在" }, { status: 404 });
    const expectedName = req.nextUrl.searchParams.get("confirmedName");
    if (expectedName !== null && existing.name !== expectedName) throw changed;

    if (existing._count.teachers > 0 || existing._count.enrollments > 0) {
      return NextResponse.json(
        { error: "该期次下已有学员或参训记录，不可直接删除；请先撤回学员入班后再试" },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      // Lock the exact parent before rechecking. A concurrent reference must finish
      // before this check, or fail once the parent is deleted.
      const locked = await tx.cohort.updateMany({ where: { id, name: existing.name }, data: { id } });
      if (locked.count !== 1) throw changed;
      if (existing.drawLocked || await cohortHasTrace(tx, id, false)) throw history;
      const deleted = await tx.cohort.deleteMany({
        where: { id, name: existing.name, teachers: { none: {} }, enrollments: { none: {} } },
      });
      if (deleted.count !== 1) throw changed;
      await tx.configAuditLog.create({
        data: {
          operatorName: user.name,
          operatorRole: user.roles.map((r) => ROLES[r]?.shortLabel || r).join("/"),
          summary: `删除空培训期次「${existing.name}」`,
        },
      });
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof RuleConflict) return fail(err.message,409);
    if (err === history) return fail("本期仍有关联的历史记录，不能删除。",409);
    if (err === changed || (err instanceof Error && "code" in err && err.code === "P2034")) {
      return NextResponse.json({ error: "这项资料已变化，没有删除。请刷新列表后重新核对。" }, { status: 409 });
    }
    console.error("DELETE /api/cohorts error:", err);
    return NextResponse.json({ error: "删除期次失败" }, { status: 500 });
  }
}
