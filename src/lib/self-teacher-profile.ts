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
  return replacePresent(profile, {
    assessment: null, finalExams: [], admissionApprovals: [],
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
  }) as T;
}
