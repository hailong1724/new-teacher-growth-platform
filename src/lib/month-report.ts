import type { TeachingMetrics, ProbationReview } from "@prisma/client";
import { businessDate, isCalendarDate } from "./retention";

export const measures = [
  {id:"trial",title:"体验课转化率",count:"trialCount",base:"trialBase",rate:"trialConversionRate",hit:"成交人数",total:"体验到课人数"},
  {id:"renewal",title:"续班率",count:"renewalCount",base:"renewalBase",rate:"renewalRate",hit:"续班人数",total:"应续班人数"},
  {id:"refund",title:"退班率",count:"refundCount",base:"refundBase",rate:"refundRate",hit:"退班人数",total:"可退班在读人数"},
  {id:"attendance",title:"出勤率",count:"attendanceCount",base:"attendanceBase",rate:"attendanceRate",hit:"实到人次",total:"应到人次"},
] as const;
export const counts=[
  ["s1Students","S1学员"],["s2Students","S2学员"],["l1Students","L1学员"],
  ["teachingComplaints","教学客诉"],["serviceComplaints","服务客诉"],
] as const;
type Measure=typeof measures[number];
type Numeric=Measure["count"|"base"|"rate"]|typeof counts[number][0];
export type MonthData=Pick<TeachingMetrics,Numeric|"complaintSummary"|"parentFeedback"|"period"> & {
  classCount?: number | null;
  campusCount?: number | null;
  commuteCampuses?: string;
  longRenewalRate?: number | null;
  shortToLongRate?: number | null;
};
export function validMonth(period:string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(period);
}
// 业务日统一使用北京时间。异常月份只供有权限的人核对，不作为最新业绩。
export function monthState(period:string, today=businessDate()) {
  if(!validMonth(period) || period.startsWith("0000-")) return "invalid";
  const current=today.slice(0,7);
  return period>current?"future":period===current?"open":"closed";
}
export function reportedMonths<T extends {period:string}>(rows:T[],today:string) {
  return rows.filter(m=>["open","closed"].includes(monthState(m.period,today)));
}

export function protectedMonth(r:Pick<ProbationReview,"status"|"supervisorDecision"|"approvedAt">|null,period:string) {
  if (r?.status==="待复核") return true;
  return r?.status==="已锁定" && !(r.supervisorDecision==="同意转正" &&
    isCalendarDate(r.approvedAt) && period>r.approvedAt.slice(0,7));
}
export function displayRate(m:MonthData,d:Measure) {
  return m[d.base]===0 ? "无机会" : m[d.rate]==null ? "待补录" : m[d.rate]+"%";
}
export function monthForm(period:string, m?:MonthData) {
  const result:Record<string,string>={};
  for(const [k] of counts) result[k]=String(m?.[k]??"");
  for(const d of measures) {
    result[d.base]=String(m?.[d.base]??"");
    result[d.count]=String(m?.[d.count]??"");
    result[d.rate]=m?.[d.base]==null ? String(m?.[d.rate]??"") : "";
  }
  for(const key of ["classCount","campusCount","longRenewalRate","shortToLongRate"] as const) {
    const value=m?.[key];
    result[key]=value==null ? "" : String(value);
  }
  return {
    ...result,period,commuteCampuses:m?.commuteCampuses??"",
    complaintSummary:m?.complaintSummary??"",parentFeedback:m?.parentFeedback??"",
  } as Record<string,string>;
}
const blank=(v:unknown)=>v==null || (typeof v==="string" && !v.trim());
function read(v:unknown,rate=false) {
  if(blank(v)) return null;
  if(!["string","number"].includes(typeof v) || !/^\d+(\.\d+)?$/.test(String(v).trim())) return NaN;
  const n=Number(v);
  return rate ? (n<=100?n:NaN) : (Number.isInteger(n) && n<=2147483647?n:NaN);
}
// 空导入单元格保留旧值。手工编辑可以清空；人数成对更新，防止跨版本拼接。
export function parseReport(raw:Record<string,unknown>,sheet=false,today=businessDate()) {
  const period=String(sheet?raw["月份"]||raw["统计周期"]||"":raw.period??"").trim();
  const state=monthState(period,today);
  if(state==="invalid") return {error:"请填写有效月份 YYYY-MM"} as const;
  if(state==="future") return {error:"不能把未来月份作为实绩，请选择 "+today.slice(0,7)+" 或以前的月份。"} as const;
  const data:Partial<Omit<MonthData,"period">>={};
  for(const [k,title] of counts) {
    const value=sheet?raw[title]??raw[title.replace("学员","")]??raw[title+"次数"]:raw[k];
    if(sheet?blank(value):value===undefined) continue;
    const n=read(value);
    if(Number.isNaN(n)) return {error:title+"应为非负整数"};
    data[k]=n;
  }
  for(const d of measures) {
    const values=sheet?[raw[d.hit],raw[d.total],raw[d.title]]:[raw[d.count],raw[d.base],raw[d.rate]];
    if(values.every(v=>sheet?blank(v):v===undefined)) continue;
    const count=read(values[0]),base=read(values[1]),rate=read(values[2],true);
    if([count,base,rate].some(Number.isNaN)) return {error:d.title+"请填写非负整数人数或 0–100 的百分比"};
    if(base===null && count!==null || base!==null && base>0 && count===null ||
       base!==null && count!==null && count>base) return {error:d.title+"需要成对填写，结果不能超过机会数"};
    const calculated=base ? Number((100*count!/base).toFixed(2)):null;
    if(base!==null && rate!==null && (calculated===null || Math.abs(calculated-rate)>0.051))
      return {error:d.title+"与人数不一致，请核对"};
    data[d.count]=base===0?0:count;
    data[d.base]=base;
    data[d.rate]=base===null?rate:calculated;
  }
  for(const [key,label] of [["classCount","课头数"],["campusCount","跨校区数"]] as const) {
    const value=sheet?raw[label]??raw[key]:raw[key];
    if(sheet?blank(value):value===undefined) continue;
    const n=read(value);
    if(Number.isNaN(n)) return {error:label+"应为非负整数"};
    data[key]=n;
  }
  for(const [key,label] of [["longRenewalRate","长续班率"],["shortToLongRate","短续长率"]] as const) {
    const value=sheet?raw[label]??raw[key]:raw[key];
    if(sheet?blank(value):value===undefined) continue;
    const n=read(value,true);
    if(Number.isNaN(n)) return {error:label+"应为 0–100 之间的百分比"};
    data[key]=n;
  }
  {
    const value=sheet?raw["涉及校区"]??raw.commuteCampuses:raw.commuteCampuses;
    if(!(sheet?blank(value):value===undefined)) {
      if(value!==null && typeof value==="object") return {error:"涉及校区应为文本"};
      const text=String(value??"").trim();
      if(text.length>80) return {error:"涉及校区不能超过 80 字"};
      data.commuteCampuses=text;
    }
  }
  for(const [key,label] of [["complaintSummary","客诉摘要"],["parentFeedback","家长反馈"]] as const) {
    const val=sheet?raw[label]??(key==="complaintSummary"?raw["客诉具体情况"]:undefined):raw[key];
    if(sheet?blank(val):val===undefined) continue;
    data[key]=String(val??"").trim();
  }
  if(!Object.values(data).some(v=>v!=null && v!=="")) return {error:"请填写至少一项月报数据"};
  return {period,data};
}
