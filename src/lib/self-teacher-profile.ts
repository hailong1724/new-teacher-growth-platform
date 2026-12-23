import { isCalendarDate } from "./retention";

function ownProgress(value: unknown) {
  if (!value || typeof value !== "object" || !("status" in value)) return null;
  const status = value.status;
  if (typeof status !== "string") return null;
  const end = "extendUntil" in value ? value.extendUntil : null;
  return { status, extendUntil: status === "延期观察中" && isCalendarDate(end) ? end : null };
}

function ownFeedback(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const { id, teacherId, logType, courseLevel, strengths, improvements, mentorReply, mentorReplyAt,
    authorName, authorRole, logDate, createdAt } = value as Record<string, unknown>;
  const log = value as Record<string, unknown>;
  return { id, teacherId, logType, courseLevel,
    unitTopic: typeof log.unitTopic === "string" ? log.unitTopic : "",
    studyReflection: typeof log.studyReflection === "string" ? log.studyReflection : "",
    strengths, improvements, mentorReply, mentorReplyAt,
    authorName, authorRole, logDate, createdAt, score: null, isAlert: false, alertStatus: "",
    assistType: "", autoAlertReason: "", alertActionNote: "", alertResolvedBy: "", alertResolvedAt: null };
}

type ProfileViewer = {
  roles?: readonly string[];
  role?: string;
  teacherProfileId?: string | null;
};

export function isSelfTeacherProfile(viewer: ProfileViewer, profile: { id: string }): boolean {
  const roles = viewer.roles?.length ? viewer.roles : [viewer.role];
  return viewer.teacherProfileId === profile.id && roles.includes("new_teacher");
}

function replacePresent(source: Record<string, unknown>, fields: Record<string, unknown>) {
  return {
    ...source,
    ...Object.fromEntries(Object.entries(fields).filter(([key]) => Object.hasOwn(source, key))),
  };
}

function hideInternalTrainingAssessment(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return replacePresent(value as Record<string, unknown>, {
    trainerStageEval: "", trainerAttitudeEval: "", trainerSocialEval: "",
    overrideReason: "", day1Note: "", day2Note: "",
  });
}

// Apply to the response, after role-derived fields are attached. A staff role
// does not turn the linked teacher's own dossier into a staff review packet.
// Do not strip learning evidence marked as visible to the teacher.
export function selfTeacherProfile<T extends Record<string, unknown> & { id: string }>(
  viewer: ProfileViewer, profile: T,
): T {
  if (!isSelfTeacherProfile(viewer, profile)) return profile;
  const output = replacePresent(profile, {
    assessment: null, finalExams: [], admissionApprovals: [],
    probationReview: ownProgress(profile.probationReview),
    probationDecisionVersion: undefined, assignmentLogs: [],
    mentorshipLogs: Array.isArray(profile.mentorshipLogs) ? profile.mentorshipLogs.map(ownFeedback) : [],

    finalDecisionNote: "", finalDecisionBy: "",
    hrVerifyNote: "", hrVerifiedBy: "", hrVerifiedAt: null, hrReviewId: null,
    pendingSupplement: null, hrDispute: null,
    transferRequestNote: "", transferRequestedBy: "", specialExamOverrideReason: "",
    priorBackground: "", commStyleSummary: "",
    canWithdrawOffer: false, offerWithdrawal: null,
    matchedTrackingBadges: [],
    preService: hideInternalTrainingAssessment(profile.preService),
    enrollments: Array.isArray(profile.enrollments)
      ? profile.enrollments.map(hideInternalTrainingAssessment) : profile.enrollments,
  }) as Record<string, unknown>;
  // 阶段摘要与训练营原始明细绝不下发给新师本人，即使上层忘记提前移除也在这里兜底。
  delete output.onboardingEnrollments;
  delete output.contestScores;
  delete output.stageSummary;
  return output as T;
}
