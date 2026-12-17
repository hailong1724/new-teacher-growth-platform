import { createHash } from "node:crypto";
import type { ProbationReview } from "@prisma/client";

// The same status and round can recur after returning a review. Include the append-only
// history as well as the visible scores and comments, even when an identical form is resubmitted.
// Use exactly this snapshot in the conditional database write to cover a change after the read.
export function reviewSnapshot(r: ProbationReview) {
  return {
    id: r.id, status: r.status, round: r.round, extendUntil: r.extendUntil,
    mentorSubmittedAt: r.mentorSubmittedAt, mentorScore: r.mentorScore,
    mentorRecommend: r.mentorRecommend, mentorComment: r.mentorComment,
    businessScore: r.businessScore, dailyScore: r.dailyScore, weightedTotal: r.weightedTotal,
    supervisorDecision: r.supervisorDecision, supervisorComment: r.supervisorComment,
    isExcellent: r.isExcellent, extendDays: r.extendDays, reviewHistoryJson: r.reviewHistoryJson,
  };
}

export function probationDecisionVersion(r: ProbationReview) {
  return createHash("sha256").update(JSON.stringify([r.teacherId, reviewSnapshot(r)])).digest("hex");
}
