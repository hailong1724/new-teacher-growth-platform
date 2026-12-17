import {isCalendarDate} from "./retention";
import {validMonth, measures, type MonthData} from "./month-report";

type Counts = Partial<MonthData> & {period:string; teachingComplaints:number|null; serviceComplaints:number|null};
type Review = {status:string; reviewedAt?:string|null; approvedAt?:string|null; reviewHistoryJson?:string|null};

export function monthBefore(period:string, offset=1) {
  const d=new Date(period+"-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth()-offset);
  return d.toISOString().slice(0,7);
}

export function complaintStatus(report?:Counts) {
  const teaching=report?.teachingComplaints, service=report?.serviceComplaints;
  const complete=teaching!=null && service!=null;
  const positive=(teaching??0)>0 || (service??0)>0;
  const label=!report?"缺月报":!complete?(positive?"已有客诉，部分漏填":"客诉漏填"):positive?"有客诉":"已填零客诉";
  return {complete,positive,label};
}

// 复核沿用本轮初审月份。旧单据缺少快照时仅用有日期依据的审批记录。
export function qualityCheck(reports:Counts[], onboard:string|null, review:Review|null|undefined, today:string) {
  let anchor=today;
  if (review && ["待复核","已锁定","延期观察中"].includes(review.status)) {
    let saved;
    try {
      const history=JSON.parse(review.reviewHistoryJson??"[]");
      if (Array.isArray(history)) saved=history.at(-1)?.quality?.anchor;
    } catch { /* 兼容旧审批 */ }
    const date=saved ?? review.reviewedAt ?? review.approvedAt;
    if (isCalendarDate(date) && date<=today) anchor=date;
  }
  const period=monthBefore(anchor.slice(0,7));
  const until=review?.status==="已锁定" && isCalendarDate(review.approvedAt) && review.approvedAt<=today ? review.approvedAt.slice(0,7) : today.slice(0,7);
  const applicable=isCalendarDate(onboard) && onboard.slice(0,7)<=period;
  const report=applicable ? reports.find(m=>m.period===period) : undefined;
  const status=complaintStatus(report);
  const later=reports.filter(m=>validMonth(m.period) && m.period>period && m.period<=until &&
    (!onboard || m.period>=onboard.slice(0,7)) && complaintStatus(m).positive)
    .map(m=>m.period).sort();
  const label=applicable?status.label:"无可核查入职月份";
  return {anchor,period,label,teaching:report?.teachingComplaints??null,service:report?.serviceComplaints??null,
    rates:report ? measures.map(m=>m.title+" "+(report[m.base]===0?"无机会":report[m.rate]==null?"待补录":report[m.rate]+"%")) : [],
    later,needsReview:!status.complete || status.positive || later.length>0};
}
export type QualityCheck=ReturnType<typeof qualityCheck>;
export function qualityText(q:QualityCheck) {
  return `${q.period} · ${q.label}（教学 ${q.teaching??"—"} / 服务 ${q.service??"—"}）`+
    (q.later?.length ? " · 后续有客诉 "+q.later.join("、") : "");
}
