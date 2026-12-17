import type { DossierInteraction } from "./dossier-interaction";
import type { TerminalDossier } from "./terminal-dossier";
import { CHURN_STAGES } from "./domain";
import { OFFER_WITHDRAWN } from "./offer-withdrawal";
import { isCalendarDate } from "./retention";
import { validDeparture } from "./departure";
import { probationSubmissionWindow } from "./probation-schedule";

type Source = {
  stage: string;
  terminalDossier?: TerminalDossier;
  dossierInteraction?: DossierInteraction;
  pendingTransferProject?: string | null;
  onboardDate: string | null;
  churnRecord?: { leaveDate: string } | null;
  probationReview?: { status: string; extendUntil?: string | null } | null;
  offerReviewReason?: string;
  admissionGate?: string;
};

const followUp: Record<string, string> = {
  待总监审批: "总监审核录用申请",
  待人力核验: "人力核对录用材料",
  待校长终审: "校长确认录用结果",
  二培待分班: "师训团队安排下一期培训",
};

function reviewStep(review: Source["probationReview"], today: string) {
  switch (review?.status) {
    case "待主管审批": return "项目主管审核转正评估";
    case "待复核": return "等待管理团队复核转正意见";
    case "已退回重评": return "导师补充转正评估";
    case "延期观察中": {
      const timing = probationSubmissionWindow(review, today);
      return timing.state === "check_date" ? "观察截止日待核对"
        : timing.state === "waiting" ? `导师可从 ${timing.start} 起重报评估` : "导师可提交下一轮评估";
    }
    default: return null;
  }
}

// Only summarize facts already scoped by the dossier API. Never reassemble a
// decision from historical marks, or use edited/imported time as a class date.
export function dossierBrief(t: Source, today: string, ownProfile: boolean, canReadDeparture: boolean) {
  if (ownProfile || !t.terminalDossier) return null;
  const { stage, onboardDate, dossierInteraction: interaction } = t;
  const noPlan = "暂无已确认的后续安排";
  if (t.churnRecord || (CHURN_STAGES as readonly string[]).includes(stage)) {
    const leave = t.churnRecord?.leaveDate;
    if (!canReadDeparture) {
      return { fact: "已进入离职阶段", source: "离职归档详情仅向有权限的同事展示", next: noPlan };
    }
    return validDeparture(onboardDate, leave, today)
      ? { fact: "已登记离职", source: `离职归档 · ${leave}`, next: noPlan }
      : { fact: "近期记录待核对", source: "以人力核实的离职日期为准", next: noPlan };
  }
  if (stage === OFFER_WITHDRAWN) {
    return { fact: "已放弃入职", source: "放弃入职记录 · 不计入离职", next: noPlan };
  }
  if (t.pendingTransferProject) {
    return { fact: "转岗尚未确认", source: "原项目的记录不作为新项目结论", next: "等待接收项目确认" };
  }

  if (["岗前培训中", "项目试用期", "独立阶段"].includes(stage)) {
    if (!isCalendarDate(onboardDate) || onboardDate > today) {
      return { fact: "实际入职日期待核对", source: "有营期记录不代表已入职", next: "请人力核对到岗记录" };
    }
    const review = stage === "项目试用期" && reviewStep(t.probationReview, today);
    const classroom = interaction?.classroom;
    const mentor = interaction?.mentor?.trim();
    const validOn = (date: string) => isCalendarDate(date) && date >= onboardDate && date <= today;
    if (classroom?.state === "observation_recorded" && validOn(classroom.observedOn)) {
      return {
        fact: `${classroom.course}已有课堂组织观察`,
        source: `${classroom.setting} · ${classroom.observedOn}`,
        next: review || (mentor ? `建议导师 ${mentor} 复看学生回应` : noPlan),
      };
    }
    if (classroom?.state === "awaiting_observation" && validOn(classroom.taughtOn)) {
      return {
        fact: "已授课，课堂观察待补", source: `实际授课记录 · ${classroom.taughtOn}`,
        next: review || (mentor ? `建议导师 ${mentor} 补一次课堂观察` : "带教安排待核对"),
      };
    }
    return {
      fact: stage === "岗前培训中" ? "已入职，参训进度待核对" : "已入职，近期课堂变化待核对",
      source: `入职记录 · ${onboardDate}`, next: review || noPlan,
    };
  }

  const report = t.terminalDossier.status === "current" ? t.terminalDossier : null;
  const result = report?.conclusion;
  const next = stage === "待入职"
    ? t.offerReviewReason || onboardDate || t.admissionGate !== "approved" ? "招聘主管核对录用记录" : "人力核对实际到岗情况"
    : Object.hasOwn(followUp, stage) ? followUp[stage] : noPlan;
  if (report && result && !report.conclusionUnverified && isCalendarDate(result.date) && result.date <= today) {
    return {
      fact: `本轮终试：${result.decision}`, source: `${report.cohortName} · 第 ${report.round} 轮 · ${result.date} 记录`, next,
    };
  }
  return {
    fact: !report || report.conclusionUnverified || result ? "本轮终试待核对" : "暂无本轮终试结论",
    source: report ? `${report.cohortName} · 第 ${report.round} 轮` : "本期报名或归属尚未核实",
    next,
  };
}
