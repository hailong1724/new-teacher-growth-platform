import type { SessionUser } from "./auth";
import {
  buildDossierInteraction, classroomLogTypes, classroomSettings, dossierInteractionVisible, interactionDimension,
  interactionProject, taughtKinds,
} from "./dossier-interaction";
import { prisma } from "./prisma";
import { businessDate } from "./retention";

type CurrentProfile = Parameters<typeof dossierInteractionVisible>[1] & { classRole: string; updatedAt: Date };

export async function readDossierInteraction(user: SessionUser, profile: CurrentProfile) {
  if (!dossierInteractionVisible(user, profile)) return null;
  const { id, project, classRole, updatedAt } = profile;
  // 在同一份当前档案投影下读事实。只选来源归属/日期/已有结构化项，不选原始材料和备注。
  const t = await prisma.teacherProfile.findUnique({
    where: { id, project, classRole, updatedAt },
    select: {
      id: true, project: true, classRole: true, stage: true, mentorId: true, onboardDate: true,
      cohortId: true, trainingRound: true,
      mentor: { select: { name: true, project: true } },
      enrollments: { select: { cohortId: true, round: true, status: true, createdAt: true, updatedAt: true } },
      finalExams: {
        where: { drawGroup: interactionProject, examRole: classRole },
        select: {
          drawGroup: true, examRole: true, round: true, createdAt: true, judgeName: true, cohortId: true,
          teachingContent: true, teachingForm: true, teachingState: true,
        },
      },
      careerEvents: { where: { kind: "归属变更" }, orderBy: { id: "desc" }, take: 1,
        select: { occurredOn: true, project: true, classRole: true } },
      practiceEvents: {
        where: { project, classRole, kind: { in: [...taughtKinds, "撤销"] } },
        select: { id: true, project: true, classRole: true, course: true, kind: true, relatedId: true,
          occurredOn: true, category: true, dueDate: true, owner: true, revision: true },
      },
      mentorshipLogs: {
        where: {
          scenarioSimulated: false, logType: { in: classroomLogTypes },
          observation: { is: { project, classRole, dimension: interactionDimension, setting: { in: classroomSettings } } },
        },
        select: { courseLevel: true, logDate: true, logType: true, scenarioSimulated: true, authorId: true, createdAt: true,
          observation: { select: { project: true, classRole: true, dimension: true, setting: true, level: true } } },
      },
    },
  });
  if (!t || !dossierInteractionVisible(user, t)) return null;
  return buildDossierInteraction(t, t.careerEvents[0], t.practiceEvents, t.mentorshipLogs, businessDate());
}
