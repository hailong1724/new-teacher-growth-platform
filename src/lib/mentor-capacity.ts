import { onlineMentor } from "./formal-mentorship";
import type { Prisma } from "@prisma/client";

export const activeMentorStages = ["待入职", "岗前培训中", "项目试用期"];

export class MentorConflict extends Error {
  constructor(message = "带教安排已变化，请刷新后重新选择。", readonly status = 409) {
    super(message);
  }
}

async function lockMentorRow(tx: Prisma.TransactionClient, id: string) {
  const locked = await tx.$executeRaw`UPDATE "MentorProfile" SET "maxCapacity" = "maxCapacity" WHERE "id" = ${id}`;
  return locked === 1;
}

// SQLite 写事务和 PostgreSQL READ COMMITTED 均先取得同一导师的写锁，再独立查询余量。
// 不触发 Prisma @updatedAt，避免只争用名额就改变导师资料时间。改派按同一顺序锁两人。
export async function lockMentors(tx: Prisma.TransactionClient, ...ids: (string | null)[]) {
  for (const id of [...new Set(ids)].sort()) {
    if (!id) continue;
    if (!await lockMentorRow(tx, id)) throw new MentorConflict("导师已变更，请刷新后重新选择。");
  }
}

export function activeTrainees(tx: Prisma.TransactionClient, mentorId: string) {
  return tx.teacherProfile.count({ where: { mentorId, stage: { in: activeMentorStages } } });
}

export async function requireMentorSpace(tx: Prisma.TransactionClient, mentor: {id: string; maxCapacity: number}) {
  if (await activeTrainees(tx, mentor.id) >= mentor.maxCapacity) {
    throw new MentorConflict("这位导师的名额已满，请改选其他导师或先调整带教上限。");
  }
}

type ReversalPlacement =
  | { status: "unchanged" | "continued" }
  | { status: "waiting"; reason: string };

// 仅在撤销离职、重新占用一个带教名额时使用。调用方须在这个事务内完成恢复。
// 保留原有借调关系，不凭重名重新认领旧档。没有名额不能阻止纠正离职。
export async function mentorAfterChurnReversal(
  tx: Prisma.TransactionClient,
  teacher: { id: string; project: string; stage: string; mentorId: string | null },
  restoreStage: string,
): Promise<ReversalPlacement> {
  if (!activeMentorStages.includes(restoreStage) || activeMentorStages.includes(teacher.stage)) {
    return { status: "unchanged" };
  }
  const id = teacher.mentorId;
  if (!id || !await lockMentorRow(tx, id)) {
    return { status: "waiting", reason: "暂无可确认的导师" };
  }
  const mentor = await tx.mentorProfile.findUnique({
    where: { id }, select: { status: true, maxCapacity: true },
  });
  if (!mentor || ["暂停带教", "暂休", "停用"].includes(mentor.status)) {
    return { status: "waiting", reason: "原导师暂时无法带教" };
  }
  if (!await onlineMentor(tx, teacher)) {
    return { status: "waiting", reason: "原导师的员工身份或项目分工待核对" };
  }
  if (await activeTrainees(tx, id) >= mentor.maxCapacity) {
    return { status: "waiting", reason: "原导师带教人数已满" };
  }
  return { status: "continued" };
}
