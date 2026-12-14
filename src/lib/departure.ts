import { isCalendarDate } from "./retention";

export function validDeparture(start: unknown, end: unknown, today: string) {
  return isCalendarDate(start) && isCalendarDate(end) && start <= end && end <= today;
}

// 档案与历史表使用不同的键空间。更正日期和姓名都不会改变人员身份。
export const teacherDepartureKey = (id: string) => "teacher:" + id;
export function historyDepartureKey(code: string, name: string, project: string, start: string, end: string) {
  return code ? "history:id:" + code : "history:row:" + JSON.stringify([name, project, start, end]);
}
