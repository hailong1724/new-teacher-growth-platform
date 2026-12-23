import { claimOpenCohort } from "@/lib/cohort-lifecycle";
import { businessDate } from "@/lib/retention";
import { historyDepartureKey, validDeparture } from "@/lib/departure";
import { examEntry } from "@/lib/exam-entry";
import { currentExamScope, inExamScope, scoreEntryInclude } from "@/lib/final-exam-score";
import { measures, parseReport, protectedMonth } from "@/lib/month-report";
import { graduationYear } from "@/lib/hire-background";
import {
  cleanCandidateName,
  inferCohortMetaFromFilename,
  importedExamResult,
  normalizeProjectName,
  splitEvaluationComment,
} from "@/lib/import-parser";
import { NextRequest, NextResponse } from "next/server";
import { OFFER_WITHDRAWN } from "@/lib/offer-withdrawal";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  calcFiscalQuarter,
  calcTenureDays,
  classifyChurnWindow,
  evaluateFinalExamRule,
  isRubricLevel,
  isGraduationYearUngraduated,
} from "@/lib/domain";
import { type SessionUser, canAccessTeacher, canImportType, getScopedProjects, getSessionUser, userHasPermission } from "@/lib/auth";
import { isImportKind } from "@/lib/rbac";
import { candidateBatchMessages, candidateImportStage, planCandidateRow, summarizeCandidateBatches } from "@/lib/candidate-import-batch";
import { candidateBackground, candidateIdentities, CandidateInputError, importedAssessment, intakeStageError } from "@/lib/candidate-intake";
import { PREVIEW_FIELD_LIMIT } from "@/lib/candidate-preview";
import { ensureNewTeacherAccount } from "@/lib/teacher-account";
import { notifyBusinessEvent } from "@/lib/notifications";
import {
  normalizeMonthlyReportSheetRow,
  parseQualitySourceValue,
} from "@/lib/importers/monthly-report-parser";

interface ImportOptions {
  cohortName?: string;
  cohortId?: string;
  cohortStatus?: string;
  cohortMode?: string;
  cohortStartDate?: string;
  cohortEndDate?: string;
  defaultProject?: string;
  allowHistoricalJudge?: boolean;
}

const DEFAULT_TREND_TRAINERS: Record<string, string> = {
  双语故事: "李壮",
  宝贝素养: "高乐然",
  科学素养: "祁琪",
  人文素养: "宋晓滢",
};

function parsePositiveInt(val: unknown): number | null {
  if (val === undefined || val === null || String(val).trim() === "") return null;
  const n = Number(String(val).trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function appendPriorTag(base: string, rawProjectLabel: string): string {
  const trimmed = base.trim();
  if (!rawProjectLabel) return trimmed;
  const tag = `原始方向：${rawProjectLabel}`;
  if (trimmed.includes(tag)) return trimmed;
  return trimmed ? `${trimmed}；${tag}` : tag;
}

function candidateIdentity(row: Record<string, unknown>) {
  const code = String(row["候选人编号"] || row["编号"] || row["candidateCode"] || "").trim();
  const name = String(row["姓名"] || row["新师姓名"] || row["candidateName"] || row["name"] || "").trim();
  return { code, name };
}

// 月报沿用编号优先、全局同名待核对的规则。
async function resolveTeacherUnique(row: Record<string, unknown>) {
  const { code, name } = candidateIdentity(row);
  if (!code && !name) return { teacher: null, ambiguous: false };
  const matches = await prisma.teacherProfile.findMany({
    where: code ? { candidateCode: code } : { name }, take: 2,
  });
  return { teacher: matches.length === 1 ? matches[0] : null, ambiguous: matches.length > 1 };
}

type ExamImportResult = "duplicate" | "inserted" | { reason: string };
const examReview = (reason: string) => ({ reason });
const identityReview = "无法在当前可操作范围内唯一核对人员、项目和期次";
const examChangedReview = "档案或终试状态刚刚变化，请刷新后核对本行";
const phaseReview = "当前阶段、终试资格或归档选择需要核对";

function examImportContext(row: Record<string, unknown>, options?: ImportOptions) {
  const periods = new Set([row["职前批次"], row["期次"], row["批次"], options?.cohortName]
    .map(value => String(value ?? "").trim()).filter(Boolean));
  const rounds = new Set([row["培训轮次"], row["训练轮次"], row["轮次"], row.trainingRound]
    .map(value => String(value ?? "").trim()).filter(Boolean));
  const [cohortName = ""] = periods, [roundText] = rounds;
  const round = roundText === undefined ? null : /^\d+$/.test(roundText) ? Number(roundText) : NaN;
  if (periods.size > 1 || rounds.size > 1 ||
      (round !== null && (!Number.isSafeInteger(round) || round < 1 || !cohortName))) return null;
  return { cohortName, round };
}

function matchesExamImportRound(
  target: {trainingRound: number; enrollments: {round: number}[]},
  context: NonNullable<ReturnType<typeof examImportContext>>,
) {
  if (context.round !== null) return context.round === target.trainingRound;
  return target.trainingRound === 1 && target.enrollments.filter(e => e.round === 1).length <= 1;
}

function examImportClaim(target: {
  id: string; updatedAt: Date; cohortId: string | null; trainingRound: number;
  stage: string; finalDecisionStatus: string; pendingTransferProject: string; project: string;
}) {
  const {id, updatedAt, cohortId, trainingRound, stage, finalDecisionStatus, pendingTransferProject, project}=target;
  return {id, updatedAt, cohortId, trainingRound, stage, finalDecisionStatus, pendingTransferProject, project};
}

function examImportVersion(version: Date) {
  return new Date(Math.max(Date.now(), version.getTime() + 1));
}

async function runExamImportRow(fn: (tx: Prisma.TransactionClient) => Promise<ExamImportResult>): Promise<ExamImportResult> {
  try {
    return await prisma.$transaction(fn, { isolationLevel: "Serializable" });
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && ["P1008","P2002","P2025","P2034"].includes(String(err.code))) return examReview(examChangedReview);
    throw err;
  }
}

// 评分按本轮写入。批次线索必须一致，不能跨批次回退到全局姓名。
async function importJudgeRow(
  tx: Prisma.TransactionClient,
  user: SessionUser,
  r: Record<string, unknown>,
  options?: ImportOptions
) {
  const { code, name } = candidateIdentity(r);
  const context = examImportContext(r, options);
  if (!context || (!code && !name)) return examReview("缺少可核对身份，或期次与轮次填写有冲突");
  const { cohortName } = context;
  const matches = await tx.teacherProfile.findMany({
    where: {
      ...(code ? { candidateCode: code } : { name }),
      ...(cohortName ? { cohort: { name: cohortName } } : {}),
    },
    take: 2,
    include: {
      ...scoreEntryInclude,
      cohort: { select: { status: true, pointsThreshold: true, template: { select: { passMode: true } } } },
    },
  });
  const [current] = matches;
  const projects = getScopedProjects(user, "import_data");
  if (matches.length !== 1 || !canAccessTeacher(user, current, "import_data") ||
      (projects && !projects.includes(current.project)) || current.stage === OFFER_WITHDRAWN ||
      current.pendingTransferProject || (name && current.name !== name)) return examReview(identityReview);
  if (!matchesExamImportRound(current, context)) return examReview("请在确认目标期次后填写该档案当前的轮次");

  // 勾选归档只表示操作意图。是否已结营以本次事务查到的实际期次为准。
  const archived = current.cohort?.status === "已结营";
  if (!archived && (options?.allowHistoricalJudge || options?.cohortStatus === "已结营" ||
      current.stage !== "职前培训中" || current.finalDecisionStatus !== "待定" ||
      !examEntry(current).eligible)) return examReview(phaseReview);

  const field = (name: string) => {
    const value = r[name];
    return typeof value === "string" ? value.trim() : "";
  };
  const normalizedResult = importedExamResult(r);
  if (!normalizedResult) return examReview("请核对评委原表的结果栏，只填写一项明确结论（通过、不通过或跨项目转岗推荐）。");
  const judgeName = field("评委");
  const c = field("教学内容"), f = field("教学形式"), s = field("教学状态");
  const scope = currentExamScope(current);
  const createdAt = new Date();
  if (!scope || !inExamScope(scope, { round: current.trainingRound, createdAt }) ||
      !judgeName || judgeName === "评委" ||
      !isRubricLevel(c) || !isRubricLevel(f) || !isRubricLevel(s)) return examReview("无法核对本期本轮报名、评委或三项评分");
  const dup = await tx.finalExamRecord.findFirst({
    where: { teacherId: current.id, judgeName, round: scope.round, createdAt: scope.createdAt,
      OR: [{ cohortId: scope.cohortId }, { cohortId: null }] },
    select: { judgeId: true },
  });
  if (dup?.judgeId) return examReview("本期已有同名账号提交评分，请核对评委后再处理，未覆盖原评分");
  if (dup) return "duplicate";
  const rule = evaluateFinalExamRule(c, f, s);
  const rawComment = String(r["综合评价"] || "");
  const split = splitEvaluationComment(rawComment);
  const explicitImp = String(r["改进建议"] || r["待改进"] || "").trim();
  const roleInput = String(r["岗位"] || "").trim();
  const examRole = ["主班", "配班", "全能"].includes(roleInput) ? roleInput : current.classRole;

  const claim = await tx.teacherProfile.updateMany({
    where: examImportClaim(current),
    data: {updatedAt: examImportVersion(current.updatedAt)},
  });
  if (!claim.count) return examReview(examChangedReview);
  await tx.finalExamRecord.create({
    data: {
      teacherId: current.id,
      cohortId: scope.cohortId,
      round: current.trainingRound,
      createdAt,
      drawGroup: String(r["分组"] || current.drawGroup || "终试组"),
      drawOrder: parsePositiveInt(r["序号"]) ?? current.drawOrder ?? 1,
      judgeName,
      examRole,
      teachingContent: c,
      teachingForm: f,
      teachingState: s,
      rulePassed: rule.passed,
      grade: field("等级"),
      result: normalizedResult,
      strengths: explicitImp ? rawComment.trim() : split.strengths,
      improvements: explicitImp || split.improvements,
    },
  });
  return "inserted";
}

function excelDateToStr(val: unknown): string {
  if (!val) return "";
  if (typeof val === "number" && val > 30000) {
    const d = new Date(Math.round((val - 25569) * 86400 * 1000));
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : "";
  }
  return String(val).trim();
}

function historyDate(value: unknown) {
  const parts = excelDateToStr(value).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  return parts ? [parts[1], parts[2].padStart(2,"0"), parts[3].padStart(2,"0")].join("-") : "";
}

function textOr(val: unknown, fallback: string): string {
  const s = String(val ?? "").trim();
  return s || fallback;
}

function numOrZero(val: unknown): number {
  if (val === undefined || val === null || String(val).trim() === "") return 0;
  const n = Number(val);
  return Number.isNaN(n) ? 0 : n;
}

/**
 * 按期次名称查找或新建职前培训批次，并将新增项目合并进联办期次的项目列表。
 */
async function createCohortManager(createdCohorts: string[], client: Prisma.TransactionClient = prisma) {
  const cache = new Map<string, { id: string; status: string; mode: string; projectsJson: string }>();

  const findExisting = async (cohortName: string) => {
    const key = cohortName.trim();
    if (!key) return null;
    if (cache.has(key)) return cache.get(key)!;
    const found = await client.cohort.findUnique({
      where: { name: key },
      select: { id: true, status: true, mode: true, projectsJson: true },
    });
    if (found) cache.set(key, found);
    return found;
  };

  const findOrCreate = async (params: {
    cohortName: string;
    project?: string;
    status?: string;
    mode?: string;
    startDate?: string;
    endDate?: string;
  }) => {
    const name = params.cohortName.trim();
    if (!name) return null;
    const project = (params.project || "").trim();
    const existing = await findExisting(name);
    if (existing) {
      if (project && existing.mode === "multi") {
        let projects: string[] = [];
        try {
          projects = JSON.parse(existing.projectsJson);
        } catch {
          projects = [];
        }
        if (!projects.includes(project)) {
          const nextProjects = [...projects, project];
          const updated = await client.cohort.update({
            where: { id: existing.id },
            data: { projectsJson: JSON.stringify(nextProjects) },
            select: { id: true, status: true, mode: true, projectsJson: true },
          });
          cache.set(name, updated);
          return updated;
        }
      }
      return existing;
    }

    const inferred = inferCohortMetaFromFilename(name);
    const mode =
      params.mode === "single" || params.mode === "multi"
        ? params.mode
        : inferred.modeHint === "single" || inferred.projectHint
          ? "single"
          : "multi";
    const status = params.status === "已结营" ? "已结营" : "进行中";
    const projects = project ? [project] : inferred.projectHint ? [inferred.projectHint] : ["双语故事", "宝贝素养", "科学素养", "人文素养"];

    const template =
      (mode === "single"
        ? await client.preServiceTemplate.findFirst({ where: { passMode: "none", isActive: true } })
        : null) ||
      (await client.preServiceTemplate.findFirst({ where: { isDefault: true, isActive: true } })) ||
      (await client.preServiceTemplate.findFirst({ where: { isActive: true } }));

    const today = businessDate();
    const startDate = (params.startDate || "").trim() || today;
    const endDate = (params.endDate || "").trim() || startDate;
    const trainers = Array.from(
      new Set(projects.map((p) => DEFAULT_TREND_TRAINERS[p]).filter(Boolean))
    );

    const created = await client.cohort.create({
      data: {
        name,
        businessLine: mode === "single" ? projects[0] || "素养直通班" : "素养+素质",
        startDate,
        endDate,
        pointsThreshold: template?.passMode === "none" ? 0 : (template?.pointsThreshold ?? 50),
        status,
        mode,
        projectsJson: JSON.stringify(projects),
        opsOwnerName: "付鑫",
        leadTrainersJson: JSON.stringify(trainers),
        templateId: template?.id || null,
        drawLocked: status === "已结营",
        drawLockedAt: status === "已结营" ? `${endDate} 18:00` : null,
      },
      select: { id: true, status: true, mode: true, projectsJson: true },
    });
    cache.set(name, created);
    createdCohorts.push(name);
    return created;
  };

  return { findOrCreate };
}

async function importDrawRow(
  tx: Prisma.TransactionClient,
  user: SessionUser,
  r: Record<string, unknown>,
  createdCohorts: string[],
  inserted: number,
  options?: ImportOptions,
): Promise<ExamImportResult> {
  const context = examImportContext(r, options);
  const rawName = String(r["姓名"] || r["name"] || "").trim();
  const cleaned = cleanCandidateName(rawName);
  const drawOrder = parsePositiveInt(r["抽中选项"]) ?? parsePositiveInt(r["序号"]);
  if (!context?.cohortName || !cleaned.name || drawOrder === null) return examReview("请填写一致的期次、姓名与有效抽签顺位，核对轮次");
  const normProj = normalizeProjectName(
    String(r["报考项目"] || r["项目"] || r["岗位"] || cleaned.projectHint || options?.defaultProject || "")
  );
  const resolvedProject = normProj.project || "待分配";
  const drawGroup = String(r["分组"] || "").trim() || resolvedProject;
  const target = await tx.cohort.findUnique({
    where: {name:context.cohortName},
    include: {template:{select:{passMode:true}}},
  });
  const code = String(r["候选人编号"] || r["编号"] || r.candidateCode || "").trim();
  const matches = await tx.teacherProfile.findMany({
    where: code ? {candidateCode:code} : {name:cleaned.name, ...(target ? {cohortId:target.id} : {})},
    take: 2,
    include: { ...scoreEntryInclude, cohort:{select:{status:true,pointsThreshold:true,template:{select:{passMode:true}}}} },
  });
  const projects = getScopedProjects(user, "import_data");
  if (matches.length > 1) return examReview(identityReview);
  const [existing] = matches;
  if (existing) {
    if (!target || existing.cohortId !== target.id || existing.name !== cleaned.name ||
        (resolvedProject !== "待分配" && resolvedProject !== existing.project) ||
        !canAccessTeacher(user, existing, "import_data") || (projects && !projects.includes(existing.project)) ||
        existing.stage === OFFER_WITHDRAWN || existing.pendingTransferProject) return examReview(identityReview);
    if (!matchesExamImportRound(existing,context) || !currentExamScope(existing)) return examReview("请核对该档案当前报名并填写当前轮次");
    if (target.status !== "已结营" &&
        (existing.stage !== "职前培训中" || existing.finalDecisionStatus !== "待定" ||
         !examEntry(existing).eligible)) return examReview(phaseReview);
    const newGroup = existing.drawGroup === "素养综合组" && drawGroup !== "待分配" && drawGroup !== "素养综合组" ? drawGroup : null;
    if (existing.drawOrder !== null && existing.drawOrder !== drawOrder) return examReview("与现有顺位不一致，请核对抽签记录");
    if (existing.drawOrder !== null && !newGroup) return "duplicate";
    if (target.status !== "已结营" && target.drawLocked) return examReview("该期次抽签已锁定，请核对原抽签记录");
    const claim = await tx.teacherProfile.updateMany({
      where: {...examImportClaim(existing), drawOrder:existing.drawOrder, drawGroup:existing.drawGroup},
      data: { drawOrder, ...(newGroup ? {drawGroup:newGroup} : {}),updatedAt:examImportVersion(existing.updatedAt) },
    });
    return claim.count ? "inserted" : examReview(examChangedReview);
  }

  // Live draw rows can only act on qualified registered candidates. Keep the legacy
  // archive-only bootstrap when the operator has explicitly indicated a closed period.
  const archiveIntent = String(r["批次状态"] || options?.cohortStatus || "").trim() === "已结营";
  if ((target ? target.status !== "已结营" : !archiveIntent) || (context.round !== null && context.round !== 1) ||
      (projects && !projects.includes(resolvedProject)) ||
      intakeStageError(r) ||
      (!code && (projects || await tx.teacherProfile.count({where:{name:cleaned.name}})))) return examReview(identityReview);
  const manager = await createCohortManager(createdCohorts,tx);
  const closed = target || await manager.findOrCreate({
    cohortName:context.cohortName,
    project:resolvedProject !== "待分配" ? resolvedProject : undefined,
    status:"已结营",
    mode:String(r["批次模式"] || options?.cohortMode || "").trim(),
    startDate:excelDateToStr(r["批次开始日期"] || options?.cohortStartDate),
    endDate:excelDateToStr(r["批次结束日期"] || options?.cohortEndDate),
  });
  if (!closed || closed.status !== "已结营") return examReview(phaseReview);
  const created = await tx.teacherProfile.create({
    data: {
      candidateCode: code || `IMP${Date.now().toString().slice(-6)}${inserted}`,
      name: cleaned.name,
      gender: textOr(r["性别"], "未填"),
      age: numOrZero(r["年龄"]),
      hometown: textOr(r["籍贯"], "未填"),
      university: textOr(r["毕业院校"], "待补录"),
      schoolTag: textOr(r["学校标签"], "待补录"),
      education: textOr(r["学历"] || r["最高学历"], "待补录"),
      major: textOr(r["专业"], "待补录"),
      majorCategory: textOr(r["专业类别"], "待补录"),
      graduationYear: graduationYear(r["毕业年份"] || r["毕业时间"]),
      certStatus: "待核验",
      channel: "抽签导入",
      priorBackground: normProj.rawLabel ? `原始方向：${normProj.rawLabel}` : "",
      stage: textOr(r["当前阶段"], "职前培训中"),
      classRole: cleaned.roleHint || (["主班", "配班", "全能"].includes(String(r["岗位"] || "")) ? String(r["岗位"]) : "主班"),
      project: resolvedProject,
      drawGroup,
      drawOrder,
      cohortId:closed.id,
    },
  });
  await tx.preServiceEnrollment.create({data:{
    uniqueKey:`${created.id}_${closed.id}_1`,
    teacherId:created.id,cohortId:closed.id,round:1,status:"完成",
  }});
  return "inserted";
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "无权执行批量数据导入" }, { status: 403 });
    }

    const body = await req.json();
    const { importType, rows, options, candidateCohortHints } = (body ?? {}) as {
      importType: unknown;
      rows: Array<Record<string, unknown>>;
      options?: ImportOptions;
      candidateCohortHints?: unknown;
    };

    if (!isImportKind(importType)) {
      return NextResponse.json({ error: "未知的导入类型" }, { status: 400 });
    }
    if (!canImportType(user, importType)) {
      return NextResponse.json({ error: "当前账号无权导入该类型数据" }, { status: 403 });
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: "导入数据为空" }, { status: 400 });
    }

    let inserted = 0;
    let skipped = 0;
    let skippedInvalid = 0;
    const reviewRows: number[] = [];
    const reviewDetails: {row:number; reason:string}[] = [];
    const createdCohorts: string[] = [];
    const importedCandidateBatches: { cohortName: string; issue: null }[] = [];

    if (importType === "candidates") {
      if (rows.some(row => !row || typeof row !== "object" || Array.isArray(row)) ||
          (options?.cohortName !== undefined && typeof options.cohortName !== "string") ||
          (options?.cohortId !== undefined && typeof options.cohortId !== "string") ||
          (candidateCohortHints !== undefined && (
            !Array.isArray(candidateCohortHints) || candidateCohortHints.length !== rows.length ||
            candidateCohortHints.some(hint => typeof hint !== "string" || hint.length > PREVIEW_FIELD_LIMIT)
          ))) {
        return NextResponse.json({ error: "无法核对表格和目标期次，请重新选择。" }, { status: 400 });
      }
      const selectedCohort = options?.cohortName?.trim() ?? "";
      if (options?.cohortId) {
        const selected = await prisma.cohort.findUnique({ where: { id: options.cohortId }, select: { name: true } });
        if (selected?.name !== selectedCohort) {
          return NextResponse.json({ error: "所选期次已更名或移除。这次没有导入，请刷新页面后重新选择。" }, { status: 409 });
        }
      }

      const ids = candidateIdentities(rows);
      const projects = getScopedProjects(user, "import_data");
      const archival = options?.cohortStatus === "已结营" && options.allowHistoricalJudge === true;
      for (const [index, r] of rows.entries()) {
        const review = (reason: string) => {
          skippedInvalid++;
          reviewRows.push(index + 1);
          reviewDetails.push({ row: index + 1, reason });
        };
        const batch = planCandidateRow(r, selectedCohort, Array.isArray(candidateCohortHints) ? candidateCohortHints[index].trim() : "");
        if (batch.issue) {
          review(candidateBatchMessages[batch.issue]);
          continue;
        }
        const {code, name, reason} = ids[index];
        const issue = reason || intakeStageError(r);
        if (issue) {
          review(issue);
          continue;
        }

        const {cohortName} = batch;
        const stage = candidateImportStage(r);
        const normProj = normalizeProjectName(textOr(r["报考项目"] || r["项目"] || r["岗位"], options?.defaultProject || ""));
        const project = normProj.project || "待分配";
        if (projects && !projects.includes(project)) {
          review("请核对报考项目与可操作范围。");
          continue;
        }
        const gradYear = graduationYear(r["毕业年份"] || r["毕业时间"]);
        const schoolTag = textOr(r["学校标签"], "待补录");
        const campStatus = textOr(r["营内状态"], stage === "待入营" ? "待确认" : "已报到");
        if (stage === "待入营" ? !["待确认","已确认","爽约未到"].includes(campStatus) : campStatus !== "已报到") {
          review("请核对当前阶段和营内状态是否一致。");
          continue;
        }
        if ((archival && !cohortName) || (!archival && textOr(r["批次状态"], "") === "已结营") ||
            (archival && textOr(r["批次状态"], "已结营") !== "已结营") ||
            (stage === "职前培训中" && !archival && project === "待分配")) {
          review("请核对批次、报考项目和往期归档选项。正在培训的新师需明确项目。");
          continue;
        }

        const rowCohorts: string[] = [];
        try {
          const assessment = importedAssessment(r, excelDateToStr);
          const background = candidateBackground(r);
          const result = await prisma.$transaction(async tx => {
            const duplicate = await tx.teacherProfile.findUnique({
              where: {candidateCode:code}, select:{name:true,project:true,cohort:{select:{name:true}}},
            });
            if (duplicate) {
              if ((projects && !projects.includes(duplicate.project)) || duplicate.name !== name ||
                  (cohortName && duplicate.cohort && duplicate.cohort.name !== cohortName) ||
                  (normProj.project && duplicate.project !== project)) {
                throw new CandidateInputError("编号与现有资料无法核对，请确认姓名、期次和项目。没有合并或覆盖。");
              }
              return "duplicate";
            }
            const existing = cohortName ? await tx.cohort.findUnique({
              where:{name:cohortName}, select:{id:true,status:true},
            }) : null;
            if ((options?.cohortId && options.cohortId !== existing?.id) ||
                (existing && (archival || stage === "职前培训中") && (existing.status === "已结营") !== archival)) {
              throw new CandidateInputError("请核对期次和往期归档选项。已结营的期次须明确勾选归档，进行中的期次不能按往期导入。");
            }
            const cohort = cohortName ? await (await createCohortManager(rowCohorts,tx)).findOrCreate({
              cohortName, project:existing?.status === "已结营" ? "" : normProj.project,
              status: archival ? "已结营" : "进行中",
              mode: textOr(r["批次模式"], options?.cohortMode || ""),
              startDate: excelDateToStr(r["批次开始日期"] || options?.cohortStartDate),
              endDate: excelDateToStr(r["批次结束日期"] || options?.cohortEndDate),
            }) : null;
            if (cohort && stage === "职前培训中" && !archival && !await claimOpenCohort(tx,cohort.id)) {
              throw new CandidateInputError("本期已不能入营，请核对期次和往期归档选项。");
            }
            const created = await tx.teacherProfile.create({
              data: {
                candidateCode: code, name, ...background,
                gender: textOr(r["性别"], "待补录"),
                phone: textOr(r["电话"] || r["手机号"], ""),
                email: textOr(r["邮箱"], ""),
                hometown: textOr(r["户籍"] || r["籍贯"], ""),
                residenceArea: textOr(r["居住区域"] || r["居住地"], ""),
                targetCampus: textOr(r["目标校区"] || r["分配校区"], ""),
                university: textOr(r["毕业院校"], "待补录"),
                schoolTag,
                education: textOr(r["学历"] || r["最高学历"], "待补录"),
                isHighQualityEdu: ["指定语言类", "指定师范类", "211", "双一流"].includes(schoolTag),
                major: textOr(r["专业"], ""),
                majorCategory: textOr(r["专业类别"], "待补录"),
                graduationYear: gradYear,
                isUngraduated: isGraduationYearUngraduated(gradYear),
                certStatus: textOr(r["教资状态"] || r["持证情况"], "待补录"),
                channel: textOr(r["招聘渠道"], "待补录"),
                expectedSalary: textOr(r["期望薪资"], "待补录"),
                priorBackground: appendPriorTag(
                  textOr(r["过往背景"] || r["过往经历与特长"] || r["priorBackground"], ""), normProj.rawLabel
                ),
                commStyleSummary: textOr(r["沟通风格摘要"] || r["脱敏沟通建议"] || r["commStyleSummary"], ""),
                stage, campStatus, project,
                classRole: textOr(r["定岗"] || r["班型角色"], "主班"),
                trainerName: textOr(r["培训师"], ""),
                drawGroup: textOr(r["抽签分组"] || r["分组"], project),
                drawOrder: parsePositiveInt(r["抽签序号"] || r["序号"]),
                cohortId: cohort?.id ?? null,
                ...(assessment ? {assessment:{create:assessment}} : {}),
              },
            });
            if (cohort && stage === "职前培训中") {
              await tx.preServiceEnrollment.create({data:{
                uniqueKey: created.id + "_" + cohort.id + "_1", teacherId:created.id,
                cohortId:cohort.id, round:1, status:archival ? "完成" : "已入营",
              }});
              if (!archival) await ensureNewTeacherAccount(created,tx);
            }
            return "inserted";
          }, {isolationLevel:"Serializable"});
          if (result === "duplicate") {
            reviewDetails.push({row:index + 1, reason:"这个编号已建档，已跳过，原档案没有改动。"});
            skipped++;
            continue;
          }
          createdCohorts.push(...rowCohorts);
          importedCandidateBatches.push({cohortName,issue:null});
          inserted++;
        } catch (err) {
          if (err instanceof CandidateInputError) review(err.message);
          else if (err && typeof err === "object" && "code" in err &&
              ["P1008","P2002","P2025","P2034"].includes(String(err.code))) {
            review("编号或期次刚刚变化，这行未写入。请先核对是否已建档。");
          } else throw err;
        }
      }
    } else if (importType === "churn") {
      const today = businessDate();
      for (const [index,r] of rows.entries()) {
        const name = String(r["姓名"] || r["name"] || "").trim();
        const ob = historyDate(r["入职日期"]);
        const lv = historyDate(r["离职日期"]);
        const project = textOr(r["岗位"] || r["项目"], "未填");
        const code = String(r["历史记录编号"] ?? "").trim();
        if (!name || !validDeparture(ob,lv,today)) {
          skippedInvalid++;
          reviewRows.push(index + 1);
          continue;
        }
        const uniqueKey = historyDepartureKey(code,name,project,ob,lv);
        const existing = await prisma.churnRecord.findUnique({where:{uniqueKey}});
        if (existing) {
          if (existing.name !== name || existing.project !== project || existing.onboardDate !== ob || existing.leaveDate !== lv) {
            skippedInvalid++;
            reviewRows.push(index + 1);
          } else skipped++;
          continue;
        }
        // 已有关联档案或旧格式记录时，交给导入人核对，不按姓名认领或覆盖。
        const overlap = await prisma.churnRecord.findFirst({
          where:{name, onboardDate:ob, leaveDate:lv, project,
            ...(code ? {NOT:{uniqueKey:{startsWith:"history:id:"}}} : {})},
          select:{id:true},
        });
        if (overlap) {
          skippedInvalid++;
          reviewRows.push(index + 1);
          continue;
        }
        const days = calcTenureDays(ob,lv);
        const gyRaw = Number(r["毕业时间"] || r["毕业年份"]);
        const gy = Number.isNaN(gyRaw) ? 0 : gyRaw;
        const pReason = String(r["一级离职原因"] || "").trim();
        const sReason = String(r["二级离职原因"] || "").trim();
        const rawReason = textOr(
          r["离职原因(原始)"] || r["离职原因"],
          [pReason, sReason].filter(Boolean).join(" · ") || "未注明"
        );

        await prisma.churnRecord.create({
          data: {
            uniqueKey,
            project,
            name,
            gender: textOr(r["性别"], "未填"),
            university: textOr(r["毕业院校"], "未填"),
            schoolTag: textOr(r["学校标签"], "未填"),
            education: textOr(r["最高学历"], "未填"),
            isHighQualityEdu: String(r["是否优质学历"] || "").includes("是"),
            graduationYear: gy,
            isUngraduated: gy > 0 ? isGraduationYearUngraduated(gy, ob || lv) : false,
            certStatus: textOr(r["持证情况"], "未填"),
            fiscalQuarter: String(r["项目周期"] || calcFiscalQuarter(lv || ob)).trim(),
            onboardDate: ob,
            leaveDate: lv,
            tenureDays: days,
            churnWindow: classifyChurnWindow(days),
            rawReason,
            leaveReasonPrimary: pReason,
            leaveReasonSecondary: sReason,
            leaveCategory: textOr(r["离职类别"], "未填"),
            notes: String(r["备注"] || "").trim(),
          },
        });
        inserted++;
      }
    } else if (importType === "draw" || importType === "judge") {
      for (const [index, row] of rows.entries()) {
        const rowCohorts: string[] = [];
        const result = await runExamImportRow(tx => importType === "judge"
          ? importJudgeRow(tx,user,row,options)
          : importDrawRow(tx,user,row,rowCohorts,inserted,options));
        if (result === "inserted") {
          inserted++;
          createdCohorts.push(...rowCohorts);
        } else if (result === "duplicate") skipped++;
        else {
          skippedInvalid++;
          reviewRows.push(index + 1);
          reviewDetails.push({ row:index + 1, reason:result.reason });
        }
      }
    } else if (importType === "metrics") {
      const projects = getScopedProjects(user, "import_data");
      for (const [index,r] of rows.entries()) {
        const { teacher, ambiguous } = await resolveTeacherUnique(r);
        if (!teacher) {
          if (ambiguous) {
            skippedInvalid++;
            reviewRows.push(index + 1);
            reviewDetails.push({
              row: index + 1,
              reason: "重名或无法唯一核对新师，请补充工号或核对姓名后重试。",
            });
          } else skipped++;
          continue;
        }
        // 禁止兼岗账号通过批量导入修改本人月度业务数据
        if (user.teacherProfileId && user.teacherProfileId === teacher.id) {
          skippedInvalid++;
          reviewRows.push(index + 1);
          reviewDetails.push({
            row: index + 1,
            reason: "不能通过导入维护本人的月度业务数据，这一行没有写入。",
          });
          continue;
        }
        // 跨项目待接收档案可见，但接收方还不能导入原项目的月报。
        if (!canAccessTeacher(user, teacher, "import_data") || (projects && !projects.includes(teacher.project))) {
          skippedInvalid++;
          reviewRows.push(index + 1);
          reviewDetails.push({
            row: index + 1,
            reason: "不在可导入范围或项目不一致，这一行没有写入。",
          });
          continue;
        }
        const parsed=parseReport(normalizeMonthlyReportSheetRow(r),true);
        if(!parsed.data){
          skippedInvalid++;
          reviewRows.push(index+1);
          reviewDetails.push({row:index+1,reason:parsed.error});
          continue;
        }
        const qualityRaw = r["教学优质来源"] ?? r["优质来源"] ?? r.qualitySource;
        const quality = parseQualitySourceValue(qualityRaw);
        if (!quality.ok) {
          skippedInvalid++;
          reviewRows.push(index+1);
          reviewDetails.push({row:index+1,reason:quality.error || "教学优质来源填写不正确。"});
          continue;
        }
        const {period}=parsed;
        const data = {
          ...parsed.data,
          ...(quality.specified && quality.value ? { qualitySource: quality.value } : {}),
        };
        const uniqueKey=teacher.id+"_"+period;
        const saved=await prisma.$transaction(async tx=>{
          const review=await tx.probationReview.findUnique({where:{teacherId:teacher.id}});
          if(protectedMonth(review,period) && !userHasPermission(user,"unlock_locked_records")) return null;
          const prior=await tx.teachingMetrics.findUnique({where:{uniqueKey}});
          // 仅有百分比的新表不能悄悄覆盖已核实的原始人数。
          if(prior && measures.some(m=>prior[m.base]!=null && (data as Record<string, unknown>)[m.base]===null)) return null;
          return tx.teachingMetrics.upsert({where:{uniqueKey},update:data,create:{teacherId:teacher.id,period,uniqueKey,...data}});
        });
        if(!saved){
          skippedInvalid++;
          reviewRows.push(index+1);
          reviewDetails.push({
            row:index+1,
            reason:"该月份已受评审保护，或只有百分比会覆盖已核实的原始人数，这一行没有写入。",
          });
          continue;
        }
        const teachingComplaints=data.teachingComplaints??0,serviceComplaints=data.serviceComplaints??0;
        const complaintSummary=saved.complaintSummary;
        if (teachingComplaints + serviceComplaints > 0) {
          await notifyBusinessEvent({
            eventType: "teaching_alert",
            title: `月度客诉亮灯：${teacher.name}（${teacher.project} · ${period}）`,
            body: `批量导入识别新增教学客诉 ${teachingComplaints} 次、服务客诉 ${serviceComplaints} 次${
              complaintSummary ? `：${complaintSummary}` : ""
            }`,
            linkUrl: `/teachers/${teacher.id}?tab=probation`,
            severity: "urgent",
            targets: [
              { role: "project_supervisor", project: teacher.project },
              { role: "mentor_supervisor" },
              { role: "teaching_center_mgr" },
              { role: "director" },
            ],
            webhookLines: [
              `新师：${teacher.name}（${teacher.project} · ${teacher.targetCampus || "未设校区"}）`,
              `周期 ${period}：教学客诉 ${teachingComplaints} 次 / 服务客诉 ${serviceComplaints} 次`,
              `说明：${complaintSummary || "请登录平台核查近3月客诉变化并协同整改"}`,
            ],
          });
        }
        inserted++;
      }
    }

    return NextResponse.json({
      success: true,
      inserted,
      skipped,
      skippedInvalid,
      reviewRows,
      ...(reviewDetails.length ? {reviewDetails} : {}),
      createdCohorts,
      ...(importType === "candidates" ? { importedBatches: summarizeCandidateBatches(importedCandidateBatches) } : {}),
      message: importType === "judge"
        ? `评委打分新增 ${inserted} 条，重复跳过 ${skipped} 条，待核对 ${skippedInvalid} 条。` +
          (reviewRows.length ? "请按下方提示核对原表，预览序号 " +
            reviewRows.slice(0, 30).join("、") + (reviewRows.length > 30 ? " 等" : "") : "")
        : importType === "draw"
        ? `终试抽签写入 ${inserted} 条，重复跳过 ${skipped} 条，待核对 ${skippedInvalid} 条。` +
          (reviewRows.length ? "请核对期次、轮次、人员、项目、抽签状态和终试资格，预览序号 " +
            reviewRows.slice(0,30).join("、") + (reviewRows.length>30 ? " 等" : "") : "")
        : importType === "candidates"
        ? `候选人新增 ${inserted} 条，重复跳过 ${skipped} 条，另有 ${skippedInvalid} 条需要核对。`
        : importType === "churn"
        ? `历史离职新增 ${inserted} 条，重复跳过 ${skipped} 条，待核对 ${skippedInvalid} 条。` +
          (reviewRows.length ? "请核对日期、编号或已有同名记录，预览序号 " + reviewRows.slice(0,30).join("、") + (reviewRows.length>30 ? " 等" : "") : "")
        : `导入完成：新增/更新 ${inserted} 条，跳过重复或未匹配 ${skipped} 条${
        createdCohorts.length > 0 ? `；自动新建 ${createdCohorts.length} 个批次（${createdCohorts.join("、")}）` : ""
      }${
        skippedInvalid > 0 ? `；另有 ${skippedInvalid} 条因资料不完整、月份有误、重名、数值冲突或评审保护被跳过` : ""
      }`,
    });
  } catch (err) {
    console.error("POST /api/import error:", err);
    return NextResponse.json({ error: "Excel 数据入库失败" }, { status: 500 });
  }
}
