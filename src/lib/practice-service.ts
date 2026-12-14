import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { growthAccess } from "./growth";
import { prisma } from "./prisma";
import { isCalendarDate } from "./retention";
import { canRecordPractice, courses, courseState, milestones, outcomes, projectLead, supports, type PracticeData } from "./practice";

type Teacher = {
  id: string; stage: string; mentorId: string | null; mentorName: string; project: string;
  classRole: string; onboardDate: string | null; assignmentLogs: { id: string }[];
};

export async function readPractice(t: Teacher, user: SessionUser, today: string): Promise<PracticeData> {
  const { self, write } = growthAccess(user, t);
  const [events, logs] = await Promise.all([
    prisma.practiceEvent.findMany({ where: { teacherId: t.id }, orderBy: { revision: "desc" },
      omit: { actorId: true, teacherId: true, createdAt: true } }),
    prisma.mentorshipLog.findMany({ where: { teacherId: t.id, observation: { isNot: null }, logType: { not: "新师自打卡" } },
      orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
      select: { courseLevel: true, logType:true, scenarioSimulated:true, logDate: true, authorName: true, observation: { omit: { logId: true } } } }),
  ]);
  return { today, self, mentor: write, lead: !self && projectLead(user, t.project),
    project: t.project, classRole: t.classRole, mentorName: t.mentorId ? t.mentorName : "",
    onboardDate: canRecordPractice(t.stage, t.onboardDate, today) ? t.onboardDate : null,
    assignmentId: self ? "" : t.assignmentLogs[0]?.id ?? "",
    revision: events[0]?.revision ?? 0, events,
    observations: logs.flatMap(l => l.observation ? [{ ...l.observation, course: l.courseLevel, date: l.logDate, author: l.authorName, rehearsal:l.scenarioSimulated || l.logType==="磨课记录" || l.observation.setting==="模拟磨课" }] : []),
  };
}

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const denied = () => fail("无权操作这项上岗或支持记录", 403);
const stale = () => fail("档案或上岗记录已变化，请刷新计划", 409);

export async function addPractice(tx: Prisma.TransactionClient, t: Teacher, user: SessionUser,
  body: Record<string, unknown>, today: string) {
  const { self, write: mentor } = growthAccess(user, t);
  const lead = projectLead(user, t.project);
  if (self || (!mentor && !lead) || !canRecordPractice(t.stage, t.onboardDate, today)) return denied();
  if (body.project !== t.project || body.classRole !== t.classRole ||
    body.assignmentId !== (t.assignmentLogs[0]?.id ?? "")) return stale();
  const str = (key: string) => typeof body[key] === "string" ? body[key].trim() : "";
  const kind = str("kind"), course = str("course"), detail = str("detail");
  const rows = await tx.practiceEvent.findMany({ where: { teacherId: t.id }, orderBy: { revision: "desc" } });
  const revision = rows[0]?.revision ?? 0;
  if (body.revision !== revision) return stale();
  const { task, facts } = courseState(rows.filter(e =>
    e.project === t.project && e.classRole === t.classRole && e.course === course));
  if (!courses.includes(course) || !detail || detail.length > 500) return fail("请选择课型并填写 1–500 字的事实或安排");
  const data = {
    teacherId: t.id, revision: revision + 1, actorId: user.id, actorName: user.name,
    project: t.project, classRole: t.classRole, course, kind, detail, occurredOn: today,
    owner: "", dueDate: "", category: "", relatedId: "",
  };
  if (milestones.includes(kind)) {
    if (kind === "建议独立试教" ? !mentor : !lead) return denied();
    if (facts.some(e => e.kind === kind)) return fail("本课型已有该节点，请先撤销错误记录", 409);
    data.occurredOn = str("occurredOn");
    if (!isCalendarDate(data.occurredOn) || data.occurredOn < t.onboardDate! || data.occurredOn > today)
      return fail("发生日期须在实际入职日与今天之间");
    if (kind === "首次持续带班") {
      data.category = str("category");
      if (!["新开班", "接替班"].includes(data.category)) return fail("请选择带班方式，临时代课不计入持续带班");
    }
    const dated = [...facts, data];
    const stable = dated.find(e => e.kind === "稳定履职");
    if (stable && dated.some(e => e.kind === "首次独立授课" && e.occurredOn > stable.occurredOn))
      return fail("稳定履职日期不能早于同课型首次独立授课");
    const first = dated.find(e => e.kind === "首次真实授课");
    if (first && dated.some(e => e.kind !== "建议独立试教" && e.occurredOn < first.occurredOn))
      return fail("实际履职日期不能早于首次真实授课");
  } else if (kind === "撤销") {
    const fact = facts.find(e => e.id === body.relatedId);
    if (!fact) return stale();
    if (fact.kind === "建议独立试教" ? !mentor : !lead) return denied();
    data.relatedId = fact.id;
    data.category = fact.kind;
  } else if (kind === "安排支持") {
    if (!lead) return denied();
    data.category = str("category");
    if (!supports.includes(data.category)) return fail("请选择支持类型");
    data.relatedId = task?.id ?? "";
    data.owner = str("owner");
    data.dueDate = str("dueDate");
    if (!["项目", "导师"].includes(data.owner) || (data.owner === "导师" && !t.mentorId))
      return fail("请指定项目或已分配的导师负责复查");
    if (!isCalendarDate(data.dueDate) || data.dueDate < today) return fail("复查日期不能早于今天");
  } else if (kind === "复查" || kind === "导师反馈") {
    if (!task || body.relatedId !== task.id) return stale();
    data.category = str("category");
    if (!outcomes.includes(data.category)) return fail("请选择本次变化");
    data.relatedId = task.id;
    if (kind === "导师反馈") {
      if (!mentor || task.owner !== "导师") return denied();
      data.owner = "项目";
      data.dueDate = today;
    } else {
      if (!lead || task.owner !== "项目") return denied();
      if (data.category !== "已改善") {
        data.dueDate = str("dueDate");
        if (!isCalendarDate(data.dueDate) || data.dueDate < today) return fail("请约定下次复查日期");
        data.owner = "项目";
      }
    }
  } else return fail("未知操作");
  await tx.practiceEvent.create({ data });
  return NextResponse.json({ revision: data.revision });
}
