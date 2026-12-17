import { calcDynamicPreServicePoints, parsePreServiceTemplateItems } from "./domain";
import { examEntry } from "./exam-entry";
import { currentExamScope } from "./final-exam-score";

type Registration = Parameters<typeof examEntry>[0];
type History = Parameters<typeof currentExamScope>[0];
type Source = Omit<Registration, "enrollments"|"cohort"> & {
  stage: string;
  pendingTransferProject: string;
  cohort: {pointsThreshold:number;template:{passMode:string;itemsJson:string}|null}|null;
  enrollments: Array<Registration["enrollments"][number] & History["enrollments"][number] &
    {scoresJson:string;subjectTestScore:number|null}>;
};

// 此处只解释本轮记录，不改变报名、抽签、审批规则，也不把旧汇总或系统预填当作实际观察。
function recordedPoints(json:string, itemsJson:string, total:number) {
  try {
    const scores = JSON.parse(json);
    const items = parsePreServiceTemplateItems(itemsJson, []);
    if (!scores || typeof scores!=="object" || Array.isArray(scores) || !items.length ||
        new Set(items.map(i=>i.code)).size!==items.length || Object.keys(scores).length!==items.length ||
        !items.every(i=>Number.isFinite(scores[i.code]) && scores[i.code]>=0 && scores[i.code]<=i.maxScore) ||
        calcDynamicPreServicePoints(items,scores)!==total) return null;
    return total;
  } catch { return null; }
}
export function trainingEvidence(t:Source, lastChange?:Date) {
  const current=t.enrollments.filter(e=>e.cohortId===t.cohortId && e.round===t.trainingRound);
  const e=current[0], mode=t.cohort?.template?.passMode, line=t.cohort?.pointsThreshold;
  const unknown={points:null,subject:null,threshold:"待核验",entry:"待核验",eligible:null};
  if (current.length!==1 || !currentExamScope(t) || t.pendingTransferProject ||
      ["待入营","二培待分班"].includes(t.stage) || (lastChange && e.createdAt<=lastChange)) return unknown;
  const subject=Number.isFinite(e.subjectTestScore) ? e.subjectTestScore : null;
  if (!t.cohort?.template || (mode!=="points" && mode!=="none")) return {...unknown,subject};
  const points=recordedPoints(e.scoresJson,t.cohort.template.itemsJson,e.totalPoints);
  const {eligible}=examEntry(t);
  if(mode==="none") return {points,subject,threshold:"本期免积分门槛",entry:"本期免积分门槛",eligible};
  const override=t.specialExamOverride && !!e.overrideReason.trim();
  if(line===undefined || !Number.isSafeInteger(line) || line<0 || points==null) {
    return {...unknown,points,subject,...(override && eligible?{entry:"本轮特批",eligible}: {})};
  }
  const threshold=(points>=line?"达到本期 ":"低于本期 ")+line+" 分线";
  const entry=eligible?(points>=line?"本轮积分达线":"本轮特批"):"暂未取得资格";
  return {points,subject,threshold,entry,eligible};
}
export type TrainingEvidence = ReturnType<typeof trainingEvidence>;
