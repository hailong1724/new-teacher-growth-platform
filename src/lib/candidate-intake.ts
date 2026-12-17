import { candidatePreviewInput, candidatePreviewMessages, PREVIEW_FIELD_LIMIT } from "./candidate-preview";

type Row = Record<string, unknown>;
export class CandidateInputError extends Error {}
const text = (value: unknown) => String(value ?? "").trim();
const missing = (value: unknown) => /^(?:|待补录|待补充|待测|未测|未录入|未填|未知|未提供|待核实|未评|待评|[-—])$/.test(text(value));

// Use the same aliases as the preview. No "first row wins" if the file contradicts itself.
export function candidateIdentities(rows: Row[]) {
  const refs = rows.map(row => candidatePreviewInput(row));
  const seen = new Set<string>(), repeated = new Set<string>();
  for (const {ids} of refs) for (const id of ids) {
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  return refs.map(({ids, names, hasAttachment}) => {
    const [code = ""] = ids, [name = ""] = names;
    const messages = candidatePreviewMessages;
    const reason = missing(code) ? messages.missing_id
      : missing(name) ? messages.missing_name
      : ids.length !== 1 ? messages.id_columns_conflict
      : names.length !== 1 ? messages.name_columns_conflict
      : code.length > PREVIEW_FIELD_LIMIT || name.length > PREVIEW_FIELD_LIMIT ? "编号或姓名过长，请核对单元格。"
      : repeated.has(code) ? messages.duplicate_in_selection
      : hasAttachment ? "不能用表格指定附件归属。请移除附件列，建档后在本人的档案内上传原件。"
      : "";
    return {code, name, reason};
  });
}

// The archive checkbox imports prior training records. It does not certify admission.
export function intakeStageError(row: Row): string {
  const stages = [row["当前阶段"], row["阶段"], row.stage].map(text).filter(Boolean);
  if (new Set(stages).size > 1 || stages.some(stage => !["待入营","职前培训中"].includes(stage)) ||
      [row["录用节点"], row.admissionGate, row["终试结论人"], row["终试时间"], row["终试备注"], row.onboardDate, row["入职日期"]].some(v => text(v)) ||
      [row["终试结论"], row.finalDecisionStatus].some(v => text(v) && text(v) !== "待定")) {
    return "建档只支持待入营或职前培训中，不能代填终试结论、审批或入职。往期资料也请先核对原始记录。";
  }
  return "";
}

export function triState(value: unknown, label: string): boolean | null {
  if (missing(value)) return null;
  if (/^(true|1|是|通过|有)$/i.test(text(value))) return true;
  if (/^(false|0|否|未通过|不通过|无)$/i.test(text(value))) return false;
  throw new CandidateInputError(label + "不能识别，请填是、否或留空。");
}

export function candidateBackground(row: Row) {
  const rawAge = row.age ?? row["年龄"];
  // As in the existing archive importer, zero for age/year denotes "not supplied" only.
  const age = missing(rawAge) ? 0 : Number(rawAge);
  if (!Number.isInteger(age) || age < 0 || age > 150 || typeof rawAge === "boolean") {
    throw new CandidateInputError("请核对年龄，未知可留空。");
  }
  const source = text(row["生源地"]);
  const isLocal = row.isLocal !== undefined ? triState(row.isLocal, "是否本地")
    : /^(本地|本地常住)$/.test(source) ? true
    : /^(外地|外地来京|非本地)$/.test(source) ? false : null;
  return {
    age, isLocal,
    hasCivilServicePlan: triState(row.hasCivilServicePlan ?? row["考公考研意向"], "考公考研意向"),
  };
}

function score(value: unknown): number | null {
  if (missing(value)) return null;
  if ((typeof value !== "number" && typeof value !== "string") || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text(value)) ||
      !Number.isFinite(Number(value)) || Number(value) > 10) {
    throw new CandidateInputError("GPI 分数请填 0 到 10 之间的数字，未测请留空，不要填 0。");
  }
  return Number(value);
}

function scores(raw: unknown, saved?: string): Record<string, number> {
  let previous = {};
  if (saved) {
    try { previous = JSON.parse(saved); }
    catch { throw new CandidateInputError("已有测评明细格式异常，请先核对原件。"); }
  }
  if (raw == null) return previous;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new CandidateInputError("请核对 GPI 分项明细。");
  const values: Record<string, number> = {...previous};
  for (const [key, value] of Object.entries(raw)) {
    const num = score(value);
    if (num !== null) values[key] = num;
  }
  return values;
}

export function importedAssessment(row: Row, date: (v: unknown) => string) {
  return candidateAssessment({
    firstInterviewer: row["初试官"], firstInterviewDate: date(row["初试日期"]),
    firstSubjectPass: row["初试功底通过"], firstLearningPass: row["初试学习通过"],
    firstPersonalityPass: row["初试气质通过"], firstExpressionPass: row["初试表达通过"],
    firstCulturePass: row["初试文化通过"], firstServicePass: row["初试服务通过"],
    firstInterviewNotes: row["初试评语"] || row["初复试备注"],
    secondInterviewer: row["复试官"], secondInterviewDate: date(row["复试日期"]),
    secondContent: row["复试内容"], secondForm: row["复试形式"], secondState: row["复试状态"],
    gpiRecommendation: row["GPI推荐等级"] || row["测评推荐等级"],
    gpiRiskLevel: row["心理风险等级"] || row["情绪适应评估"],
    gpiBaseScore: row["GPI基础分"], gpiStressScore: row["GPI抗压性"],
    gpiWillpowerScore: row["GPI意志力"], gpiEmpathyScore: row["GPI同理心"],
    gpiLearningScore: row["GPI敏锐学习"],
  });
}

// "Not observed" must not create a pass, a failure, a zero, an interviewer or an interview date.
// Omitted edits retain the original; explicit blank scores clear the field and its mirrored value.
export function candidateAssessment(row: Row, existing?: Row | null) {
  const value = (key: string) => row[key] === undefined ? existing?.[key] : row[key];
  const rating = (key: string) => missing(value(key)) ? "" : text(value(key));
  const fields = {
    firstInterviewer: text(value("firstInterviewer")), firstInterviewDate: text(value("firstInterviewDate")),
    firstSubjectPass: triState(value("firstSubjectPass"), "初试功底"),
    firstLearningPass: triState(value("firstLearningPass"), "初试学习"),
    firstPersonalityPass: triState(value("firstPersonalityPass"), "初试气质"),
    firstExpressionPass: triState(value("firstExpressionPass"), "初试表达"),
    firstCulturePass: triState(value("firstCulturePass"), "初试文化"),
    firstServicePass: triState(value("firstServicePass"), "初试服务"),
    firstInterviewNotes: text(value("firstInterviewNotes")),
    interviewPdfKey: text(value("interviewPdfKey")), interviewPdfName: text(value("interviewPdfName")),
    secondInterviewer: text(value("secondInterviewer")), secondInterviewDate: text(value("secondInterviewDate")),
    secondContent: rating("secondContent"), secondForm: rating("secondForm"), secondState: rating("secondState"),
    gpiPdfKey: text(value("gpiPdfKey")), gpiPdfName: text(value("gpiPdfName")),
    gpiRecommendation: rating("gpiRecommendation"), gpiRiskLevel: rating("gpiRiskLevel"),
    gpiBaseScore: score(value("gpiBaseScore")), gpiStressScore: score(value("gpiStressScore")),
    gpiWillpowerScore: score(value("gpiWillpowerScore")), gpiEmpathyScore: score(value("gpiEmpathyScore")),
    gpiLearningScore: score(value("gpiLearningScore")),
  };
  const risk = scores(row.gpiRiskDetails, text(existing?.gpiRiskDetailsJson));
  const comp = scores(row.gpiCompetency, text(existing?.gpiCompetencyJson));
  const values = scores(row.gpiValues, text(existing?.gpiValuesJson));
  for (const [key, name] of [
    ["gpiStressScore","抗压性"], ["gpiWillpowerScore","意志力"],
    ["gpiEmpathyScore","同理心"], ["gpiLearningScore","敏锐学习"],
  ] as const) {
    if (row[key] === undefined) continue;
    const num = fields[key];
    if (num !== null) comp[name] = num;
    else if (existing?.[key] != null) delete comp[name];
  }
  if (!existing && !Object.values(fields).some(v => v !== null && v !== "") &&
      ![risk,comp,values].some(map => Object.keys(map).length)) return null;
  return {...fields, gpiRiskDetailsJson: JSON.stringify(risk),
    gpiCompetencyJson: JSON.stringify(comp), gpiValuesJson: JSON.stringify(values)};
}

