import { isCalendarDate } from "./retention";

type Schedule = { status: string; extendUntil?: string | null; round?: number };

// 日期仅存年月日。用 UTC 对日历标签做日期运算，不取服务器或浏览器的本地时区。
export function shiftProbationDate(day: string, days: number): string | null {
  if (!isCalendarDate(day) || !Number.isSafeInteger(days)) return null;
  const target = new Date(Date.parse(day) + days * 86_400_000);
  const result = Number.isFinite(target.getTime()) ? target.toISOString().slice(0, 10) : null;
  return isCalendarDate(result) ? result : null;
}

// D04：观察包含截止日期，北京时间次日零点才可提下一轮。
export function probationSubmissionWindow(review: Schedule | null | undefined, today: string) {
  if (review?.status !== "延期观察中") return { state: "open" } as const;
  const end = review.extendUntil;
  const start = isCalendarDate(end) ? shiftProbationDate(end, 1) : null;
  if (!start || !isCalendarDate(today)) return {
    state: "check_date",
    message: "这条延期记录的观察截止日还需核对，请联系项目负责人确认后再提交。",
  } as const;
  if (today < start) return {
    state: "waiting", start,
    message: `目前仍在延期观察中。请于 ${start} 起重新提交评估（北京时间）。`,
  } as const;
  return { state: "open", start } as const;
}

// 导师待办只列可办理的评估，不将观察中的记录当作漏交。
export function isMentorProbationDue(review: Schedule | null | undefined, today: string) {
  return !review || ["草稿", "已退回重评"].includes(review.status) ||
    (review.status === "延期观察中" && probationSubmissionWindow(review, today).state === "open");
}

// 旧页面不能误把上一轮草稿提交给新一轮；不把客户端状态当作日期或权限来源。
export function probationReviewVersion(review: Schedule | null | undefined) {
  return JSON.stringify([review?.status ?? "草稿", review?.round ?? 1, review?.extendUntil ?? null]);
}
