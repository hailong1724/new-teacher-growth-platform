import { isCalendarDate } from "./retention";
import type { TerminalDossier } from "./terminal-dossier";

type Source = {
  terminalDossier?: TerminalDossier;
  stage: string;
  admissionGate?: string;
  pendingTransferProject?: string | null;
  hasActiveCamp?: boolean;
  onboardingSummary?: object | null;
};

type State = "current" | "done" | "idle";
function point(title: string, label: string, state: State = "idle") {
  return { title, label, state };
}

const approvalStages = ["待总监审批", "待人力核验", "待校长终审"];
const beforeApproval = ["待入营", "职前培训中", "二培待分班"];
const afterApproval = ["待入职", "岗前培训中", "项目试用期", "独立阶段"];

// 入职日期缺失时，不能把已有项目或离职记录的人写成尚未入职。
export function dossierStartLabel({ onboardDate, stage }: { onboardDate: string | null; stage: string }, today: string) {
  if (isCalendarDate(onboardDate) && onboardDate <= today) return "入职：" + onboardDate;
  if (!onboardDate && (beforeApproval.includes(stage) || approvalStages.includes(stage) || stage === "待入职")) {
    return "尚未入职";
  }
  return "入职日期待核对";
}

// 每个节点只概括自己的依据。当前阶段不是上一关办理完成的凭证。
export function dossierProgress(source: Source) {
  const { terminalDossier: report, stage } = source;
  if (!report) return null; // 不从历史评分、其他审批或项目阶段还原受限小结
  const current = report.status === "current" ? report : null;
  const before = beforeApproval.includes(stage);
  const waiting = approvalStages.includes(stage);
  const inProject = stage === "项目试用期" || stage === "独立阶段";
  const decision = current?.conclusion?.decision;

  const exam = point("职前与终试",
    decision ? "终试" + decision : !current || current.conclusionUnverified ? "待核对" : before ? stage : "结论未记录",
    decision === "通过" ? "done" : before ? "current" : "idle");
  const approved = source.admissionGate === "approved" && afterApproval.includes(stage);
  const approval = point("录用审批",
    source.pendingTransferProject ? "转岗待确认" : waiting ? stage : approved ? "已通过" :
    stage === "已放弃入职" ? "已放弃入职" : ["职前淘汰", "二培待分班"].includes(stage) ? "本轮已结束" :
    before ? "尚未开始" : "待核对",
    source.pendingTransferProject ? "idle" : waiting ? "current" : approved ? "done" : "idle");
  // 入营预约不等于入职、到课或结营，项目阶段也不证明已完成岗前营。
  const camp = point("岗前培训",
    stage === "岗前培训中" ? "培训中" : source.hasActiveCamp || source.onboardingSummary ? "有营期记录" :
    before || waiting ? "尚未开始" : "未记录",
    stage === "岗前培训中" ? "current" : "idle");
  const project = point("项目带教", inProject ? stage :
    before || waiting || stage === "待入职" || stage === "岗前培训中" ? "尚未开始" : "待核对",
    inProject ? "current" : "idle");
  return [exam, approval, camp, project];
}
