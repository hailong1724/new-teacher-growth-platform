import { businessDate, isCalendarDate } from "./retention";

// A stored day is already a calendar label. Only timestamps with an explicit
// offset represent an instant that needs converting to the business day.
export function mentorshipDay(value?: unknown, now = new Date()) {
  if (value === undefined || value === null || value === "") return businessDate(now);
  if (isCalendarDate(value)) return value;
  if (typeof value !== "string" || !isCalendarDate(value.slice(0, 10)) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return null;
  const stamp = new Date(value);
  return Number.isFinite(stamp.getTime()) ? businessDate(stamp) : null;
}
