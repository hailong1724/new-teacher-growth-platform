import { currentExamScope, isAdmissionScore } from "./final-exam-score";
import { growthAccess } from "./growth";
import { courseState, courses, levels, type EventFields } from "./practice";
import { businessDate, isCalendarDate } from "./retention";

export const interactionProject = "宝贝素养";
export const interactionDimension = "课堂组织";
export const classroomLogTypes = ["线上督课", "线下督课", "带教观察"];
export const classroomSettings = ["共同授课", "独立整课"];
export const taughtKinds = ["首次真实授课", "首次独立授课", "首次持续带班"];
const rubricVersion = 1 as const;

type Profile = Parameters<typeof growthAccess>[1] & {
  classRole: string; onboardDate: string | null;
  cohortId: string | null; trainingRound: number;
  enrollments: Parameters<typeof currentExamScope>[0]["enrollments"];
  finalExams: (Parameters<typeof isAdmissionScore>[1] & { drawGroup: string; examRole: string })[];
  mentor: { name: string; project: string } | null;
};
type AssignmentChange = { occurredOn: string; project: string; classRole: string };
type Observation = {
  courseLevel: string; logDate: string; logType: string; scenarioSimulated: boolean;
  authorId: string; createdAt: Date;
  observation: { project: string; classRole: string; dimension: string; setting: string; level: string } | null;
};

export type DossierInteraction = {
  version: typeof rubricVersion;
  exam: { recordedOn: string } | null;
  classroom:
    | { state: "opportunity_unverified" }
    | { state: "awaiting_observation"; taughtOn: string }
    | { state: "observation_recorded"; observedOn: string; course: string; setting: string; level: string };
  mentor: string | null;
};

export function dossierInteractionVisible(user: Parameters<typeof growthAccess>[0], profile: Parameters<typeof growthAccess>[1]) {
  // 基础档案鉴权由调用方先做。培养交接权限不得被调岗接收的临时档案权限替代。
  const access = growthAccess(user, profile);
  return profile.project === interactionProject && access.active && access.staff;
}

export function buildDossierInteraction(
  t: Profile, change: AssignmentChange | undefined, practice: EventFields[],
  observations: Observation[], today: string,
): DossierInteraction {
  const matches = (row: { project: string; classRole: string }) =>
    row.project === t.project && row.classRole === t.classRole;
  // 归属只有业务日期。曾变更时不推定变更当日的事件属于新归属，也不把旧项目的证据投到新岗位。
  const inCurrentAssignment = (date: string) =>
    isCalendarDate(date) && date <= today && (!change ||
      (matches(change) && isCalendarDate(change.occurredOn) && date > change.occurredOn));
  // 此处是证据摘要，不使用录用流程为旧档保留的无报名兼容分支。
  const enrollments = t.enrollments.filter(row => row.cohortId === t.cohortId && row.round === t.trainingRound);
  const enrollment = enrollments.length === 1 ? enrollments[0] : undefined;
  const examScope = currentExamScope(t);
  const exam = t.finalExams.filter(mark =>
    !!enrollment && mark.createdAt >= enrollment.createdAt &&
    mark.drawGroup === interactionProject && mark.examRole === t.classRole &&
    inCurrentAssignment(businessDate(mark.createdAt)) && isAdmissionScore(examScope, mark),
  ).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  const canUseClassroom = (date: string) =>
    isCalendarDate(t.onboardDate) && date >= t.onboardDate && inCurrentAssignment(date);
  const byCourse = new Map<string, string>();
  for (const course of courses) {
    const { facts } = courseState(practice.filter(row => matches(row) && row.course === course));
    const first = facts.filter(fact => taughtKinds.includes(fact.kind) && canUseClassroom(fact.occurredOn))
      .map(fact => fact.occurredOn).sort()[0];
    if (first) byCourse.set(course, first);
  }
  const observed = observations.filter(log => {
    const obs = log.observation;
    const first = byCourse.get(log.courseLevel);
    return !!obs && !!first && matches(obs) && obs.dimension === interactionDimension &&
      !!log.authorId.trim() && !log.scenarioSimulated && classroomLogTypes.includes(log.logType) &&
      classroomSettings.includes(obs.setting) && levels.includes(obs.level) && obs.level !== "待观察" &&
      canUseClassroom(log.logDate) && log.logDate >= first;
  }).sort((a, b) => b.logDate.localeCompare(a.logDate) || b.createdAt.getTime() - a.createdAt.getTime())[0];
  const latestFirst = [...byCourse.values()].sort().at(-1);
  const classroom: DossierInteraction["classroom"] = observed?.observation
    ? { state: "observation_recorded", observedOn: observed.logDate, course: observed.courseLevel,
        setting: observed.observation.setting, level: observed.observation.level }
    : latestFirst ? { state: "awaiting_observation", taughtOn: latestFirst }
      : { state: "opportunity_unverified" };
  return {
    version: rubricVersion,
    exam: exam ? { recordedOn: businessDate(exam.createdAt) } : null,
    classroom,
    mentor: t.mentorId && t.mentor?.project === t.project ? t.mentor.name.trim() || null : null,
  };
}
