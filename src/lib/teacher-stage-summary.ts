import type { StageSummaryAccess } from "./teacher-summary-access";

export interface StageSummary {
  preservice?: { points: number | null; finalDecision: string | null };
  onboarding?: { attendedDays: number | null; contestAverage: number | null };
  mentorship?: { logCount: number; latestLogDate: string | null };
}

type StageSummaryTeacher = {
  finalDecisionStatus?: string | null;
  training?: { points?: number | null } | null;
  finalExams?: Array<{
    isCurrent?: boolean;
    countsForAdmission?: boolean;
    result?: string | null;
  }>;
  onboardingEnrollments?: Array<{
    status?: string | null;
    attendanceJson?: string | null;
  }>;
  contestScores?: Array<{ totalScore?: number | null }>;
  mentorshipLogs?: Array<{ logType?: string | null; logDate?: string | null }>;
};

const CANCELLED_BOOKING = "已取消预排";

function parseAttendance(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

function attendedDaysFor(raw: unknown): number {
  const attendance = parseAttendance(raw);
  return Object.values(attendance).filter((value) => {
    if (typeof value !== "string") return false;
    const text = value.trim();
    return text === "已签到" || text.includes("已签") || text.includes("出勤");
  }).length;
}

function contestAverage(scores: StageSummaryTeacher["contestScores"]): number | null {
  const values = (scores ?? [])
    .map((score) => score.totalScore)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (values.length === 0) return null;
  return Number(
    (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)
  );
}

/**
 * 构造阶段摘要：未授权的阶段直接省略；真实 0 保留为 0，没有证据才返回 null。
 */
export function buildStageSummary(
  teacher: StageSummaryTeacher,
  access: StageSummaryAccess,
  blindReviewLocked: boolean
): StageSummary | undefined {
  const summary: StageSummary = {};
  const hasPreservice = access.preservicePoints || access.preserviceDecision;

  if (hasPreservice) {
    const points = access.preservicePoints ? teacher.training?.points ?? null : null;
    let finalDecision: string | null = null;
    if (access.preserviceDecision && !blindReviewLocked) {
      const official = (teacher.finalDecisionStatus ?? "").trim();
      if (official && official !== "待定") {
        finalDecision = official;
      } else {
        const validExams = (teacher.finalExams ?? []).filter(
          (exam) => exam.isCurrent && exam.countsForAdmission && typeof exam.result === "string" && exam.result.trim()
        );
        const results = Array.from(new Set(validExams.map((exam) => exam.result!.trim())));
        if (results.length === 1) {
          finalDecision = results[0];
        } else if (results.length > 1) {
          finalDecision = `评议中（${validExams.length} 份）`;
        }
      }
    }
    summary.preservice = { points, finalDecision };
  }

  if (access.onboarding) {
    const bookings = (teacher.onboardingEnrollments ?? []).filter(
      (enrollment) => enrollment.status !== CANCELLED_BOOKING
    );
    const attendedDays = bookings.length
      ? bookings.reduce(
          (sum, enrollment) => sum + attendedDaysFor(enrollment.attendanceJson),
          0
        )
      : null;
    summary.onboarding = {
      attendedDays,
      contestAverage: contestAverage(teacher.contestScores),
    };
  }

  if (access.mentorship) {
    const logs = (teacher.mentorshipLogs ?? []).filter(
      (log) => log.logType !== "新师自打卡"
    );
    const dates = logs
      .map((log) => (typeof log.logDate === "string" ? log.logDate.trim() : ""))
      .filter((date) => date.length > 0)
      .sort();
    summary.mentorship = {
      logCount: logs.length,
      latestLogDate: dates.length ? dates[dates.length - 1] : null,
    };
  }

  return Object.keys(summary).length > 0 ? summary : undefined;
}
