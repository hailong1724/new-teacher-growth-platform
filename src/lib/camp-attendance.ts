import { isCalendarDate } from "./retention";

type CampDates = { startDate:string; endDate:string };
type Slot = { dayKey:string; dateLabel?:string };

// 非连续自定义课表以实际日期为准，无法确定当天场次就不自签。
export function attendanceDate(camp:CampDates, slots:Slot[], dayKey:string) {
  if (!isCalendarDate(camp.startDate) || !isCalendarDate(camp.endDate)) return null;
  const dates = slots.map(slot => {
    const label = typeof slot.dateLabel === "string" ? slot.dateLabel.trim() : "";
    if (isCalendarDate(String(label))) return label;
    const n = /^day([1-9]\d{0,2})$/i.exec(slot.dayKey)?.[1];
    if (label && (!n || label.toLowerCase() !== "day" + n)) return null;
    if (!n && !(slots.length === 1 && camp.startDate === camp.endDate)) return null;
    return new Date(Date.parse(camp.startDate) + (Number(n || 1) - 1) * 86400000).toISOString().slice(0,10);
  });
  const day = dates[slots.findIndex(s => s.dayKey === dayKey)];
  if (!day || day < camp.startDate || day > camp.endDate ||
      dates.filter(date => date === day).length !== 1 || slots.filter(s => s.dayKey === dayKey).length !== 1) return null;
  return day;
}

export function participationLabel(onboardDate:string | null, stage:string, today:string,
    attendance:Record<string,string>, activity:boolean, scheduled:boolean) {
  const employed = isCalendarDate(onboardDate) && onboardDate <= today && ["岗前培训中","项目试用期","独立阶段"].includes(stage);
  const participated = activity || Object.values(attendance).includes("已签到");
  const booking = scheduled || Object.values(attendance).some(v => v !== "待签到");
  return [employed ? "已入职" : stage === "待入职" ? "待入职" : "入职情况待核对",
    participated ? "已有参训记录" : booking ? "已安排，参训待核对" : "仅预排"].join(" · ");
}

export function correctionBlock(net:number, active:{itemKey:string;totalCost:number}[]) {
  if (net < active.reduce((sum,r) => sum + r.totalCost,0))
    return "出勤积分已用于兑换，请先联系营期统筹核对兑换。原签到和积分均未改动。";
  if (net < 90 && active.some(r => r.itemKey === "yue_1v1"))
    return "更正后不符合已兑换的指导资格，请先核对兑换。原签到和积分均未改动。";
  return "";
}
