import { createHash } from "node:crypto";
import type { Prisma, TeacherProfile } from "@prisma/client";
import { canAccessTeacher, hasGlobalTeacherScope, type SessionUser } from "./auth";
import { examEntry } from "./exam-entry";
import { currentExamScope, inExamScope, scoreEvidenceInclude } from "./final-exam-score";

type DrawReader = Pick<Prisma.TransactionClient, "cohort" | "teacherProfile">;

export async function readDrawState(db: DrawReader, cohortId: string, user: SessionUser) {
  const cohort = await db.cohort.findUnique({
    where: { id: cohortId },
    select: { id: true, status: true, drawLocked: true, drawLockedAt: true,
      pointsThreshold: true, template: { select: { passMode: true } } },
  });
  if (!cohort) return null;
  const enrolled = await db.teacherProfile.findMany({
    where: { cohortId }, orderBy: { id: "asc" }, include: scoreEvidenceInclude,
  });
  const visible = enrolled.filter(t => canAccessTeacher(user,t));
  const list = visible.map(teacher => {
    const scope = currentExamScope(teacher);
    const currentMark = teacher.finalExams.some(mark => inExamScope(scope,mark));
    // Unknown ownership is not proof that the current exam hasn't started.
    const uncertainMark = !scope && teacher.finalExams.some(mark => mark.round === teacher.trainingRound);
    return { teacher, currentMark, uncertainMark, entry: examEntry(teacher) };
  });
  const drawVersion = createHash("sha256").update(JSON.stringify([
    cohort.id, cohort.status, cohort.drawLocked, cohort.drawLockedAt,
    cohort.pointsThreshold, cohort.template?.passMode ?? null,
    list.map(({ teacher: t, currentMark, uncertainMark, entry }) => [
      t.id,t.updatedAt,t.trainingRound,t.stage,t.drawOrder,t.drawGroup,t.finalDecisionStatus,
      t.pendingTransferProject,entry.eligible,entry.points,currentMark,uncertainMark,
    ]),
  ])).digest("hex");
  const wholeCohort = hasGlobalTeacherScope(user) || (enrolled.length > 0 && visible.length === enrolled.length);
  return { cohort, list, drawVersion, wholeCohort };
}

export class ExamDrawConflict extends Error {}

export function examWriteConflict(error: unknown) {
  return error instanceof ExamDrawConflict ||
    (!!error && typeof error === "object" && "code" in error &&
      ["P2025","P2034","P2028"].includes(String(error.code)));
}

export function claimExamProfile(
  tx: Prisma.TransactionClient,
  t: Pick<TeacherProfile,"id"|"cohortId"|"trainingRound"|"stage"|"finalDecisionStatus"|"updatedAt">,
  data: Prisma.TeacherProfileUpdateManyMutationInput = {},
) {
  return tx.teacherProfile.updateMany({
    where: {
      id:t.id, cohortId:t.cohortId, trainingRound:t.trainingRound,
      stage:t.stage, finalDecisionStatus:t.finalDecisionStatus, updatedAt:t.updatedAt,
    },
    data: { ...data, updatedAt:new Date(Math.max(Date.now(),t.updatedAt.getTime()+1)) },
  });
}
