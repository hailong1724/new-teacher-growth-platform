import { isCalendarDate } from "./retention";

export function probationBlock(person: {stage: string; onboardDate?: string | null}, today: string) {
  if (!isCalendarDate(person.onboardDate) || person.onboardDate > today)
    return "尚未确认实际到岗日期。请先由人力核对入职记录，再办理转正。";
  if (person.stage !== "项目试用期") return "仅在项目试用期内可以办理转正。";
  return "";
}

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

// 新师只看已确认的进度和下一步，不把复核中的建议当作最终决定。
export function teacherReviewProgress(review: Schedule | null | undefined, stage: string, today: string) {
  if (review?.status === "已锁定") return stage === "独立阶段" ? "已通过转正评估" : "评估已结束，如有疑问请联系项目负责人。";
  if (review?.status === "待主管审批") return "导师已提交评估，等待项目主管审核。";
  if (review?.status === "待复核") return "项目已提交意见，等待负责人复核。";
  if (review?.status === "已退回重评") return "导师需要补充评估，你可以继续按计划练习。";
  if (review?.status === "延期观察中") {
    const timing = probationSubmissionWindow(review, today);
    if (timing.state === "waiting") return `观察至 ${review.extendUntil}，导师可从 ${timing.start} 起提交下一轮评估。`;
    if (timing.state === "open") return "观察期已结束，等待导师提交下一轮评估。";
    return "观察日期还需核对，请联系项目负责人。";
  }
  return stage === "项目试用期" ? "导师还未提交评估，可以一起确认近期的练习重点。" : "暂时没有转正评估记录。";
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
