import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import {
  buildTeacherWhereForUser,
  canAccessTeacher,
  getSessionUser,
  hasGlobalTeacherScope,
  userHasPermission,
  userHasRole,
  type SessionUser,
} from "@/lib/auth";
import type { PermissionKey } from "@/lib/rbac";
import {
  EXCEL_LIMITS,
  ExcelSafetyError,
  readSafeWorkbook,
} from "@/lib/excel-safe";
import { prisma } from "@/lib/prisma";
import { businessDate } from "@/lib/retention";
import { measures, protectedMonth } from "@/lib/month-report";
import { ensureDefaultRubricTemplates } from "@/lib/rubric-bootstrap";
import { scoreTemplateItems } from "@/lib/rubric-scoring";
import {
  DEFAULT_RUBRIC_T1_REHEARSAL,
  DEFAULT_RUBRIC_T2_PARENT_MEETING,
  DEFAULT_RUBRIC_T3_INSPECTION,
} from "@/lib/rubric-template";
import {
  normalizeTeacherName,
  parseT1RehearsalWorkbook,
  roundScore,
  teacherNameKey,
} from "@/lib/importers/t1-rehearsal-parser";
import {
  parseT2ParentMeetingWorkbook,
  type T2ParentMeetingRow,
} from "@/lib/importers/t2-parent-meeting-parser";
import {
  parseT3InspectionWorkbook,
  type T3InspectionRow,
} from "@/lib/importers/t3-inspection-parser";
import {
  parseMonthlyReportWorkbook,
  type ParsedMonthlyReportRow,
} from "@/lib/importers/monthly-report-parser";
import { normalizeProjectName } from "@/lib/import-parser";

type WorkbookImportKind =
  | "t1_rehearsal"
  | "t2_parent_meeting"
  | "t3_inspection"
  | "monthly";

const KIND_PERMISSIONS: Record<WorkbookImportKind, PermissionKey[]> = {
  monthly: ["manage_metrics", "import_data"],
  t1_rehearsal: ["import_rehearsal_delegate", "import_data"],
  t2_parent_meeting: ["import_quality_inspection", "import_data"],
  t3_inspection: ["import_quality_inspection", "import_data"],
};

function isWorkbookKind(value: unknown): value is WorkbookImportKind {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(KIND_PERMISSIONS, value)
  );
}

function canImportKind(user: SessionUser, kind: WorkbookImportKind): boolean {
  return KIND_PERMISSIONS[kind].some((perm) => userHasPermission(user, perm));
}

function hasAnyWorkbookPermission(user: SessionUser): boolean {
  return (Object.keys(KIND_PERMISSIONS) as WorkbookImportKind[]).some((kind) =>
    canImportKind(user, kind)
  );
}

/**
 * 依赖导师角色获得批磨课导入权限、但既无全局范围也无项目级管理角色时，
 * 视为导师受限范围（例如仅靠 mentor + trainer 兼岗）。
 */
function isMentorRestrictedScope(user: SessionUser): boolean {
  if (hasGlobalTeacherScope(user, "import_data")) return false;
  if (userHasPermission(user, "import_data")) return false;
  if (!userHasRole(user, "mentor")) return false;
  if (userHasRole(user, "project_manager", "project_supervisor")) return false;
  return true;
}

interface ScopedTeacher {
  id: string;
  name: string;
  candidateCode: string;
  project: string;
  stage: string;
  mentorId: string | null;
  mentorName: string;
  targetCampus: string;
}

async function loadScopedTeachers(user: SessionUser): Promise<ScopedTeacher[]> {
  const where = buildTeacherWhereForUser(user, "import_data") as Prisma.TeacherProfileWhereInput;
  return prisma.teacherProfile.findMany({
    where,
    select: {
      id: true,
      name: true,
      candidateCode: true,
      project: true,
      stage: true,
      mentorId: true,
      mentorName: true,
      targetCampus: true,
    },
    take: 5000,
  });
}

function buildTeacherIndex(teachers: ScopedTeacher[]) {
  const byName = new Map<string, ScopedTeacher[]>();
  const byCode = new Map<string, ScopedTeacher>();
  for (const teacher of teachers) {
    const key = teacherNameKey(teacher.name);
    if (key) {
      const list = byName.get(key) ?? [];
      list.push(teacher);
      byName.set(key, list);
    }
    if (teacher.candidateCode) byCode.set(teacher.candidateCode.trim(), teacher);
  }
  return { byName, byCode };
}

function projectKey(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return normalizeProjectName(raw).project || raw;
}

function resolveTeacherMatch(
  row: { teacherName?: string; name?: string; candidateCode?: string; project?: string },
  index: ReturnType<typeof buildTeacherIndex>
): {
  teacher: ScopedTeacher | null;
  ambiguous: boolean;
  conflict: boolean;
  displayName: string;
  matchError?: string;
} {
  const rawName = String(row.teacherName ?? row.name ?? "").trim();
  const displayName = normalizeTeacherName(rawName) || String(row.candidateCode ?? "").trim();
  const code = String(row.candidateCode ?? "").trim();
  if (code) {
    const hit = index.byCode.get(code);
    if (!hit) {
      // 编号未命中时严禁回退按姓名匹配
      return {
        teacher: null,
        ambiguous: false,
        conflict: false,
        displayName,
        matchError: `编号「${code}」未匹配到可操作范围内的新师档案。`,
      };
    }
    if (rawName && teacherNameKey(rawName) !== teacherNameKey(hit.name)) {
      return {
        teacher: null,
        ambiguous: false,
        conflict: true,
        displayName: rawName || displayName,
        matchError: `编号「${code}」对应「${hit.name}」，与表中姓名「${rawName}」不一致。`,
      };
    }
    return { teacher: hit, ambiguous: false, conflict: false, displayName: displayName || hit.name };
  }
  const key = teacherNameKey(rawName);
  let matches = key ? index.byName.get(key) ?? [] : [];
  const rowProject = projectKey(row.project);
  if (rowProject) {
    matches = matches.filter((t) => projectKey(t.project) === rowProject);
  }
  if (matches.length === 1) return { teacher: matches[0], ambiguous: false, conflict: false, displayName };
  if (matches.length > 1) return { teacher: null, ambiguous: true, conflict: false, displayName };
  return {
    teacher: null,
    ambiguous: false,
    conflict: false,
    displayName,
    ...(rowProject ? { matchError: "可操作范围内未找到同名且同项目的新师档案。" } : {}),
  };
}

function mentorCanAccessTeacher(user: SessionUser, teacher: ScopedTeacher): boolean {
  const mentorProjects =
    user.roleProjects?.mentor && user.roleProjects.mentor.length > 0
      ? user.roleProjects.mentor
      : user.projects && user.projects.length > 0
        ? user.projects
        : user.project
          ? [user.project]
          : [];
  if (mentorProjects.length === 0 || !mentorProjects.includes(teacher.project)) {
    return false;
  }
  if (user.mentorProfileId) {
    if (teacher.mentorId === user.mentorProfileId) return true;
    if (!teacher.mentorId && teacher.mentorName && teacher.mentorName === user.name) return true;
    return false;
  }
  return Boolean(teacher.mentorName && teacher.mentorName === user.name);
}

interface RowOverride {
  conclusion?: string;
  isPotentialModel?: boolean;
}

const ALLOWED_CONCLUSIONS = ["", "通过", "待复检", "暂未通过", "请假"];

function coerceBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    if (["true", "1", "是", "yes"].includes(text)) return true;
    if (["false", "0", "否", "no", ""].includes(text)) return false;
  }
  return undefined;
}

function normalizeOverrideObject(
  raw: Record<string, unknown>
): { ok: true; override: RowOverride } | { ok: false; error: string } {
  const override: RowOverride = {};
  if (Object.prototype.hasOwnProperty.call(raw, "conclusion")) {
    const val = raw.conclusion;
    if (typeof val !== "string") {
      return { ok: false, error: "课检结论须为文本。" };
    }
    const trimmed = val.trim();
    if (!ALLOWED_CONCLUSIONS.includes(trimmed)) {
      return {
        ok: false,
        error: "课检结论只能填写 通过、待复检、暂未通过、请假 或留空。",
      };
    }
    if (trimmed) override.conclusion = trimmed;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "isPotentialModel")) {
    const bool = coerceBoolean(raw.isPotentialModel);
    if (bool === undefined) {
      return { ok: false, error: "潜力标杆标记须为布尔值。" };
    }
    override.isPotentialModel = bool;
  }
  return { ok: true, override };
}

function parseRowOverrides(raw: FormDataEntryValue | null): {
  map: Map<string, RowOverride>;
  error?: string;
} {
  const map = new Map<string, RowOverride>();
  if (raw === null || raw === undefined) return { map };
  if (typeof raw !== "string") {
    return { map, error: "rowOverrides 须为 JSON 文本。" };
  }
  const text = raw.trim();
  if (!text) return { map };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { map, error: "rowOverrides 不是有效的 JSON。" };
  }

  const merge = (key: string, override: RowOverride) => {
    const existing = map.get(key) ?? {};
    map.set(key, { ...existing, ...override });
  };

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const normalized = normalizeOverrideObject(obj);
      if (!normalized.ok) continue;
      // 仅使用唯一的 `${sheetName}:${rowNumber}` 作为覆盖键，避免跨页签串行
      const rowNumber = obj.rowNumber ?? obj.row;
      const sheetName = typeof obj.sheetName === "string" ? obj.sheetName.trim() : "";
      const rowNumberText =
        rowNumber !== undefined && rowNumber !== null ? String(rowNumber).trim() : "";
      if (!sheetName || !rowNumberText) continue;
      merge(`${sheetName}:${rowNumberText}`, normalized.override);
    }
  } else if (parsed && typeof parsed === "object") {
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const compositeKey = key.trim();
      if (!/^[^:]+:\d+$/.test(compositeKey)) continue;
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const normalized = normalizeOverrideObject(value as Record<string, unknown>);
      if (!normalized.ok) continue;
      merge(compositeKey, normalized.override);
    }
  } else {
    return { map, error: "rowOverrides 须为数组或对象。" };
  }
  return { map };
}

function getOverrideForRow<T extends { rowNumber?: number; sheetName?: string; teacherName?: string; judgeName?: string }>(
  map: Map<string, RowOverride>,
  row: T
): RowOverride | undefined {
  if (!row.sheetName || row.rowNumber === undefined) return undefined;
  return map.get(`${row.sheetName}:${row.rowNumber}`);
}

function extractErrorList(messages: string[]): string[] {
  return messages.slice(0, 50);
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  }
  if (!hasAnyWorkbookPermission(user)) {
    return NextResponse.json({ error: "当前账号没有表格导入权限。" }, { status: 403 });
  }
  const maxRequestBytes = EXCEL_LIMITS.maxBytes + 1024 * 1024;
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > maxRequestBytes) {
    return NextResponse.json({ error: "上传文件超过 10MB 上限，请拆分后再试。" }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "请通过表单上传表格文件。" }, { status: 400 });
  }

  const kindRaw = String(
    formData.get("kind") || req.nextUrl?.searchParams?.get("kind") || ""
  ).trim();
  if (!isWorkbookKind(kindRaw)) {
    return NextResponse.json(
      { error: "不支持的导入类型，可选：t1_rehearsal、t2_parent_meeting、t3_inspection、monthly。" },
      { status: 400 }
    );
  }
  const kind = kindRaw;

  if (!canImportKind(user, kind)) {
    return NextResponse.json({ error: "当前账号没有该类型工作簿的导入权限。" }, { status: 403 });
  }
  if (isMentorRestrictedScope(user) && kind !== "t1_rehearsal") {
    return NextResponse.json(
      { error: "导师账号仅可导入本人带教新师的批磨课互评表。" },
      { status: 403 }
    );
  }

  const file = formData.get("file") ?? formData.get("workbook");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "请选择要提交的表格文件。" }, { status: 400 });
  }
  if (file.size > EXCEL_LIMITS.maxBytes) {
    return NextResponse.json({ error: "上传文件超过 10MB 上限，请拆分后再试。" }, { status: 413 });
  }

  const defaultProject = String(formData.get("defaultProject") || "").trim() || undefined;
  const confirmedYearRaw = String(formData.get("confirmedYear") || "").trim();
  const confirmedYear = /^\d{4}$/.test(confirmedYearRaw)
    ? Number(confirmedYearRaw)
    : undefined;
  if (confirmedYearRaw && confirmedYear === undefined) {
    return NextResponse.json({ error: "confirmedYear 须为 4 位年份。" }, { status: 400 });
  }
  const allowPartialRows = ["true", "1", "yes", "on"].includes(
    String(formData.get("allowPartialRows") || "").trim().toLowerCase()
  );
  const overridesParsed = parseRowOverrides(
    formData.get("rowOverrides") ?? formData.get("overrides")
  );
  if (overridesParsed.error) {
    return NextResponse.json({ error: overridesParsed.error }, { status: 400 });
  }
  const overrideMap = overridesParsed.map;

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const wb = await readSafeWorkbook(buffer, file.name);

    /* ------------------------------ T1 批磨课 ------------------------------ */
    if (kind === "t1_rehearsal") {
      const parsed = parseT1RehearsalWorkbook(wb, {
        fileName: file.name,
        defaultProject,
        confirmedYear,
      });
      if (parsed.needsYearConfirmation) {
        return NextResponse.json(
          {
            error: `日期「${parsed.dateRaw || parsed.monthDay}」缺少 4 位年份，请确认年份后提交。`,
            needsYearConfirmation: true,
            dateRaw: parsed.dateRaw,
            monthDay: parsed.monthDay,
          },
          { status: 400 }
        );
      }
      if (parsed.errors.length > 0) {
        return NextResponse.json(
          { error: "批磨课互评表存在校验错误，未写入任何数据。", errors: extractErrorList(parsed.errors) },
          { status: 400 }
        );
      }
      if (parsed.rows.length === 0) {
        return NextResponse.json({ error: "没有可导入的批磨课评分行。" }, { status: 400 });
      }

      const teachers = await loadScopedTeachers(user);
      const index = buildTeacherIndex(teachers);
      const mentorMode = isMentorRestrictedScope(user);
      const matches: ScopedTeacher[] = [];
      const unmatched: string[] = [];
      const ambiguous: string[] = [];
      const conflicts: string[] = [];

      for (const row of parsed.rows) {
        const resolved = resolveTeacherMatch(row, index);
        if (!resolved.teacher) {
          if (resolved.conflict) conflicts.push(resolved.displayName || row.teacherName);
          else if (resolved.ambiguous) ambiguous.push(resolved.displayName || row.teacherName);
          else unmatched.push(resolved.displayName || row.teacherName);
          continue;
        }
        const teacher = resolved.teacher;
        if (user.teacherProfileId && teacher.id === user.teacherProfileId) {
          return NextResponse.json(
            { error: "表格包含本人档案，不能通过导入维护本人记录，整单已拒绝。" },
            { status: 403 }
          );
        }
        if (mentorMode) {
          if (!mentorCanAccessTeacher(user, teacher)) {
            return NextResponse.json(
              { error: "导师账号仅可导入本人当前带教且同项目的新师，整单已拒绝。" },
              { status: 403 }
            );
          }
        } else if (!canAccessTeacher(user, teacher, "import_data")) {
          return NextResponse.json(
            { error: "存在不在可导入范围内的新师，整单已拒绝。" },
            { status: 403 }
          );
        }
        matches.push(teacher);
      }
      if (mentorMode) {
        const projectSet = new Set(matches.map((t) => t.project));
        if (projectSet.size > 1) {
          return NextResponse.json(
            { error: "导师账号仅可导入同一项目中本人当前带教的新师，整单已拒绝。" },
            { status: 403 }
          );
        }
      }
      if (
        unmatched.length > 0 ||
        ambiguous.length > 0 ||
        conflicts.length > 0 ||
        matches.length !== parsed.rows.length
      ) {
        return NextResponse.json(
          {
            error:
              conflicts.length > 0
                ? "存在编号与姓名不一致的新师，整单未写入，请核对编号与姓名后再提交。"
                : ambiguous.length > 0
                ? "存在重名或无法唯一核对的新师，整单未写入，请补充核对后再提交。"
                : "存在未匹配到新师档案的姓名，整单未写入，请核对姓名后再提交。",
            unmatchedNames: unmatched,
            ambiguousNames: ambiguous,
            conflictNames: conflicts,
          },
          { status: mentorMode ? 403 : 400 }
        );
      }

      const templateInfo = await ensureDefaultRubricTemplates(prisma, user.name);
      const templateVersionId = templateInfo[DEFAULT_RUBRIC_T1_REHEARSAL.code]?.versionId ?? null;

      const existing = await prisma.rehearsalEvaluationSession.findFirst({
        where: { sourceFileHash: wb.fileHash },
        select: { id: true },
      });
      if (existing) {
        return NextResponse.json({
          success: true,
          kind,
          duplicate: true,
          sessionId: existing.id,
          inserted: 0,
          skipped: parsed.rows.length,
          message: "该批磨课工作簿已导入过，重复提交未产生新记录。",
        });
      }

      const sessionDate =
        parsed.sessionDate || parsed.dateRaw || businessDate();
      const sessionProject =
        parsed.project || matches[0]?.project || "";
      const reviewerName = parsed.reviewerName || user.name;

      const txOutcome = await prisma.$transaction(async (tx) => {
        // 事务内再次查重，防止并发提交同一场次造成双写
        const concurrent = await tx.rehearsalEvaluationSession.findFirst({
          where: { sourceFileHash: wb.fileHash },
          select: { id: true },
        });
        if (concurrent) return { duplicateId: concurrent.id } as const;
        const created = await tx.rehearsalEvaluationSession.create({
          data: {
            title: parsed.title,
            sessionDate,
            project: sessionProject,
            reviewerName,
            importedBy: user.name,
            templateVersionId,
            sessionReflection: parsed.sessionReflection,
            sourceFileHash: wb.fileHash,
          },
        });
        for (let i = 0; i < parsed.rows.length; i++) {
          const row = parsed.rows[i];
          const teacher = matches[i];
          const computed = scoreTemplateItems(
            DEFAULT_RUBRIC_T1_REHEARSAL,
            row.itemScores
          );
          const rubricScoresJson = computed.ok
            ? computed.itemScoresJson
            : JSON.stringify(row.itemScores);
          const sectionScoresJson = computed.ok
            ? computed.sectionScoresJson
            : JSON.stringify({
                classroom: {
                  key: "classroom",
                  label: "磨课互评",
                  score: row.totalScore ?? 0,
                  max: 100,
                  pct: row.scorePct,
                },
              });
          await tx.mentorshipLog.create({
            data: {
              teacherId: teacher.id,
              logType: "磨课记录",
              courseLevel: "体验课",
              unitTopic: parsed.title,
              rubricScoresJson,
              sectionScoresJson,
              templateVersionId,
              sessionId: created.id,
              score: row.totalScore,
              scorePct: row.scorePct,
              isHistoricalImport: true,
              // 表级共同学习心得独立保存在场次，绝不复制到教师个人 studyReflection
              studyReflection: "",
              strengths: row.strengths,
              improvements: row.improvements,
              authorName: reviewerName,
              authorId: user.id,
              authorRole: "导师",
              logDate: sessionDate,
              isAlert: false,
              autoAlertReason: "",
            },
          });
        }
        return { created } as const;
      }, { isolationLevel: "Serializable" });
      if ("duplicateId" in txOutcome) {
        return NextResponse.json({
          success: true,
          kind,
          duplicate: true,
          sessionId: txOutcome.duplicateId,
          inserted: 0,
          skipped: parsed.rows.length,
          message: "该批磨课工作簿已导入过，重复提交未产生新记录。",
        });
      }
      const session = txOutcome.created;

      return NextResponse.json({
        success: true,
        kind,
        sessionId: session.id,
        sessionReflection: parsed.sessionReflection,
        inserted: parsed.rows.length,
        skipped: 0,
        warnings: parsed.warnings,
        message: `批磨课互评已导入 ${parsed.rows.length} 位教师，表级学习心得独立保存，未复制到新师个人记录。`,
      });
    }

    /* ------------------------- T2 / T3 课检工作簿 ------------------------- */
    if (kind === "t2_parent_meeting" || kind === "t3_inspection") {
      const isT2 = kind === "t2_parent_meeting";
      const parsed = isT2
        ? parseT2ParentMeetingWorkbook(wb, {
            fileName: file.name,
            defaultProject,
            confirmedYear,
          })
        : parseT3InspectionWorkbook(wb, {
            fileName: file.name,
            defaultProject,
            confirmedYear,
          });

      if (isT2) {
        const t2Parsed = parsed as ReturnType<typeof parseT2ParentMeetingWorkbook>;
        if (t2Parsed.needsYearConfirmation) {
          return NextResponse.json(
            {
              error: `日期「${t2Parsed.dateRaw || t2Parsed.monthDay}」缺少 4 位年份，请确认年份后提交。`,
              needsYearConfirmation: true,
              dateRaw: t2Parsed.dateRaw,
              monthDay: t2Parsed.monthDay,
            },
            { status: 400 }
          );
        }
        if (t2Parsed.dateError) {
          return NextResponse.json(
            { error: t2Parsed.dateError, errors: [t2Parsed.dateError] },
            { status: 400 }
          );
        }
        if (!t2Parsed.sessionDate) {
          return NextResponse.json(
            { error: "缺少可识别的课检日期，无法建立课检场次。" },
            { status: 400 }
          );
        }
        if (t2Parsed.errors.length > 0) {
          return NextResponse.json(
            { error: "家长会课检评分表存在校验错误，未写入任何数据。", errors: extractErrorList(t2Parsed.errors) },
            { status: 400 }
          );
        }
        if (t2Parsed.rows.length === 0) {
          return NextResponse.json({ error: "没有可导入的家长会课检评分行。" }, { status: 400 });
        }
      } else {
        const t3Parsed = parsed as ReturnType<typeof parseT3InspectionWorkbook>;
        if (t3Parsed.needsYearConfirmation) {
          return NextResponse.json(
            {
              error: `日期「${t3Parsed.dateRaw}」缺少 4 位年份，请确认年份后提交。`,
              needsYearConfirmation: true,
              dateRaw: t3Parsed.dateRaw,
            },
            { status: 400 }
          );
        }
        if (t3Parsed.dateError) {
          return NextResponse.json(
            { error: t3Parsed.dateError, errors: [t3Parsed.dateError] },
            { status: 400 }
          );
        }
        const hardErrors = t3Parsed.rows.flatMap((r) => r.hardErrors ?? []);
        if (hardErrors.length > 0 || t3Parsed.errors.length > 0 && t3Parsed.rows.length === 0) {
          return NextResponse.json(
            {
              error: "新教师课检工作簿存在硬性校验错误，未写入任何数据。",
              errors: extractErrorList(hardErrors.length ? hardErrors : t3Parsed.errors),
            },
            { status: 400 }
          );
        }
        const partialRows = t3Parsed.rows.filter((r) => r.rowStatus === "partial_scored");
        if (partialRows.length > 0 && !allowPartialRows) {
          return NextResponse.json(
            {
              error: `存在 ${partialRows.length} 行仅填写部分分项评分，请确认后再提交（allowPartialRows=true）。`,
              partialRows: partialRows.map((r) => ({
                sheetName: r.sheetName,
                rowNumber: r.rowNumber,
                teacherName: r.teacherName,
              })),
            },
            { status: 400 }
          );
        }
        if (t3Parsed.rows.length === 0) {
          return NextResponse.json({ error: "没有可导入的新教师课检评分行。" }, { status: 400 });
        }
      }

      const rows = isT2
        ? (parsed as ReturnType<typeof parseT2ParentMeetingWorkbook>).rows
        : (parsed as ReturnType<typeof parseT3InspectionWorkbook>).rows;

      const teachers = await loadScopedTeachers(user);
      const index = buildTeacherIndex(teachers);
      const matchedTeachers: ScopedTeacher[] = [];
      const unmatched: string[] = [];
      const ambiguous: string[] = [];
      const conflicts: string[] = [];
      for (const row of rows) {
        const resolved = resolveTeacherMatch(row, index);
        if (!resolved.teacher) {
          if (resolved.conflict) conflicts.push(resolved.displayName || row.teacherName);
          else if (resolved.ambiguous) ambiguous.push(resolved.displayName || row.teacherName);
          else unmatched.push(resolved.displayName || row.teacherName);
          continue;
        }
        if (user.teacherProfileId && resolved.teacher.id === user.teacherProfileId) {
          return NextResponse.json(
            { error: "表格包含本人档案，不能通过导入维护本人记录，整单已拒绝。" },
            { status: 403 }
          );
        }
        if (!canAccessTeacher(user, resolved.teacher, "import_data")) {
          return NextResponse.json(
            { error: "存在不在当前可导入范围内的新师，整单已拒绝。" },
            { status: 403 }
          );
        }
        matchedTeachers.push(resolved.teacher);
      }
      if (
        unmatched.length > 0 ||
        ambiguous.length > 0 ||
        conflicts.length > 0 ||
        matchedTeachers.length !== rows.length
      ) {
        return NextResponse.json(
          {
            error:
              conflicts.length > 0
                ? "存在编号与姓名不一致的新师，整单未写入，请核对编号与姓名后再提交。"
                : ambiguous.length > 0
                ? "存在重名或无法唯一核对的新师，整单未写入，请补充核对后再提交。"
                : "存在未匹配到新师档案的姓名，整单未写入，请核对姓名后再提交。",
            unmatchedNames: unmatched,
            ambiguousNames: ambiguous,
            conflictNames: conflicts,
          },
          { status: 400 }
        );
      }

      const scene = isT2 ? "parent_meeting" : "inspection";
      const sessionDate = isT2
        ? (parsed as ReturnType<typeof parseT2ParentMeetingWorkbook>).sessionDate
        : (parsed as ReturnType<typeof parseT3InspectionWorkbook>).inspectionDate ||
          (parsed as ReturnType<typeof parseT3InspectionWorkbook>).dateRaw ||
          businessDate();
      const matchedIds = matchedTeachers.map((t) => t.id);
      const globalScope = hasGlobalTeacherScope(user, "import_data");
      const duplicateWhere: Prisma.QualityInspectionSessionWhereInput = {
        OR: [{ sourceFileHash: wb.fileHash }, { scene, inspectionDate: sessionDate }],
        ...(globalScope
          ? {}
          : { records: { some: { teacherId: { in: matchedIds } } } }),
      };

      const existing = await prisma.qualityInspectionSession.findFirst({
        where: duplicateWhere,
        select: { id: true },
      });
      if (existing) {
        return NextResponse.json({
          success: true,
          kind,
          duplicate: true,
          sessionId: existing.id,
          inserted: 0,
          skipped: rows.length,
          message: "该课检工作簿已导入过，重复提交未产生新记录。",
        });
      }

      const templateCode = isT2
        ? DEFAULT_RUBRIC_T2_PARENT_MEETING.code
        : DEFAULT_RUBRIC_T3_INSPECTION.code;
      const templateInfo = await ensureDefaultRubricTemplates(prisma, user.name);
      const templateVersionId = templateInfo[templateCode]?.versionId ?? null;

      const txOutcome = await prisma.$transaction(async (tx) => {
        // 事务内再次按 sourceFileHash + scene + date 查重，防止并发双写
        const concurrent = await tx.qualityInspectionSession.findFirst({
          where: duplicateWhere,
          select: { id: true },
        });
        if (concurrent) return { duplicateId: concurrent.id } as const;
        const created = await tx.qualityInspectionSession.create({
          data: {
            title: parsed.title,
            inspectionDate: sessionDate,
            campus: parsed.campus || "",
            venue: parsed.venue || "",
            scene,
            templateVersionId,
            organizerName: parsed.organizerName || "",
            importedBy: user.name,
            status: "已导入",
            sourceFileHash: wb.fileHash,
          },
        });

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const teacher = matchedTeachers[i];
          const override = getOverrideForRow(overrideMap, row as T2ParentMeetingRow | T3InspectionRow);

          if (isT2) {
            const t2Row = row as T2ParentMeetingRow;
            const mainSum = ["professionalTrust", "expressionFluency", "contentStructure", "interactionDesign", "renewalComm", "qaAgility"]
              .reduce((sum, key) => {
                const val = t2Row.scores[key as keyof typeof t2Row.scores];
                return typeof val === "number" && Number.isFinite(val) ? sum + val : sum;
              }, 0);
            await tx.qualityInspectionRecord.create({
              data: {
                sessionId: created.id,
                teacherId: teacher.id,
                judgeName: t2Row.judgeName || "",
                judgeId: null,
                project: teacher.project || t2Row.project || "",
                stageLabel: "",
                rowStatus: t2Row.rowStatus,
                hasServiceSection: false,
                classroomScore: t2Row.totalScore !== null ? roundScore(mainSum) : null,
                classroomMax: 100,
                serviceScore: null,
                serviceMax: null,
                totalScore: t2Row.totalScore,
                effectiveMaxScore: t2Row.effectiveMaxScore,
                scorePct: t2Row.scorePct,
                itemScoresJson: JSON.stringify(t2Row.itemScores ?? t2Row.scores ?? {}),
                classroomStrengths: t2Row.strengths || "",
                classroomImprovements: t2Row.improvements || "",
                serviceStrengths: "",
                serviceImprovements: "",
                conclusion: override?.conclusion ?? "",
                isPotentialModel: override?.isPotentialModel ?? false,
                mentorSummaryFeedback: "",
              },
            });
          } else {
            const t3Row = row as T3InspectionRow;
            await tx.qualityInspectionRecord.create({
              data: {
                sessionId: created.id,
                teacherId: teacher.id,
                judgeName: t3Row.judgeName || "",
                judgeId: null,
                project: teacher.project || t3Row.project || "",
                stageLabel: t3Row.stageLabel || "",
                rowStatus: t3Row.rowStatus,
                hasServiceSection: t3Row.hasServiceSection,
                classroomScore: t3Row.classroomScore,
                classroomMax: t3Row.classroomMax ?? 70,
                serviceScore: t3Row.serviceScore,
                serviceMax: t3Row.serviceMax,
                totalScore: t3Row.totalScore,
                effectiveMaxScore: t3Row.effectiveMaxScore,
                scorePct: t3Row.scorePct,
                itemScoresJson: JSON.stringify(t3Row.itemScores ?? {}),
                classroomStrengths: t3Row.classroomStrengths || "",
                classroomImprovements: t3Row.classroomImprovements || "",
                serviceStrengths: t3Row.serviceStrengths || "",
                serviceImprovements: t3Row.serviceImprovements || "",
                conclusion: override?.conclusion ?? "",
                isPotentialModel: override?.isPotentialModel ?? false,
                mentorSummaryFeedback: t3Row.mentorSummaryFeedback || "",
              },
            });
          }
        }
        return { created } as const;
      }, { isolationLevel: "Serializable" });
      if ("duplicateId" in txOutcome) {
        return NextResponse.json({
          success: true,
          kind,
          duplicate: true,
          sessionId: txOutcome.duplicateId,
          inserted: 0,
          skipped: rows.length,
          message: "该课检工作簿已导入过，重复提交未产生新记录。",
        });
      }
      const session = txOutcome.created;

      return NextResponse.json({
        success: true,
        kind,
        sessionId: session.id,
        inserted: rows.length,
        skipped: 0,
        warnings: parsed.warnings,
        message: isT2
          ? `家长会课检已导入 ${rows.length} 条评委评分记录。`
          : `新教师课检已导入 ${rows.length} 条评委评分记录。`,
      });
    }

    /* ------------------------------- 月报 ------------------------------- */
    const parsed = parseMonthlyReportWorkbook(wb, {
      fileName: file.name,
      defaultQualitySource: "imported",
    });
    const teachers = await loadScopedTeachers(user);
    const index = buildTeacherIndex(teachers);
    let inserted = 0;
    let skipped = 0;
    let skippedInvalid = 0;
    const reviewRows: number[] = [];
    const reviewDetails: Array<{ row: number; reason: string }> = [];

    for (let i = 0; i < parsed.rows.length; i++) {
      const row = parsed.rows[i];
      const rowData = row.data;
      if (!row.valid || !rowData) {
        skippedInvalid++;
        reviewRows.push(row.rowNumber);
        reviewDetails.push({
          row: row.rowNumber,
          reason: row.errors.join("；") || "月报行校验失败",
        });
        continue;
      }
      const resolved = resolveTeacherMatch(row as ParsedMonthlyReportRow, index);
      if (!resolved.teacher) {
        if (resolved.conflict) {
          skippedInvalid++;
          reviewRows.push(row.rowNumber);
          reviewDetails.push({
            row: row.rowNumber,
            reason: resolved.matchError || "编号与姓名不一致，请核对后重试。",
          });
        } else if (resolved.ambiguous) {
          skippedInvalid++;
          reviewRows.push(row.rowNumber);
          reviewDetails.push({
            row: row.rowNumber,
            reason: "重名或无法唯一核对新师，请补充工号或核对姓名后重试。",
          });
        } else if (resolved.matchError) {
          skippedInvalid++;
          reviewRows.push(row.rowNumber);
          reviewDetails.push({
            row: row.rowNumber,
            reason: resolved.matchError,
          });
        } else {
          skipped++;
        }
        continue;
      }
      const teacher = resolved.teacher;
      if (user.teacherProfileId && user.teacherProfileId === teacher.id) {
        skippedInvalid++;
        reviewRows.push(row.rowNumber);
        reviewDetails.push({
          row: row.rowNumber,
          reason: "不能通过导入维护本人的月度业务数据，这一行没有写入。",
        });
        continue;
      }
      if (!canAccessTeacher(user, teacher, "import_data")) {
        skippedInvalid++;
        reviewRows.push(row.rowNumber);
        reviewDetails.push({
          row: row.rowNumber,
          reason: "不在可导入范围或项目不一致，这一行没有写入。",
        });
        continue;
      }

      const period = row.period;
      const data = {
        ...rowData,
        qualitySource: rowData.qualitySource || row.qualitySource || "imported",
      };
      const uniqueKey = `${teacher.id}_${period}`;
      const saved = await prisma.$transaction(async (tx) => {
        const review = await tx.probationReview.findUnique({
          where: { teacherId: teacher.id },
        });
        if (
          protectedMonth(review, period) &&
          !userHasPermission(user, "unlock_locked_records")
        ) {
          return null;
        }
        const prior = await tx.teachingMetrics.findUnique({ where: { uniqueKey } });
        // 仅有百分比的新表不能悄悄覆盖已核实的原始人数。
        if (
          prior &&
          measures.some(
            (m) => prior[m.base] != null && (data as Record<string, unknown>)[m.base] === null
          )
        ) {
          return null;
        }
        return tx.teachingMetrics.upsert({
          where: { uniqueKey },
          update: data,
          create: {
            teacherId: teacher.id,
            period,
            uniqueKey,
            ...data,
          },
        });
      });
      if (!saved) {
        skippedInvalid++;
        reviewRows.push(row.rowNumber);
        reviewDetails.push({
          row: row.rowNumber,
          reason: "该月份已受评审保护，或只有百分比会覆盖已核实的原始人数，这一行没有写入。",
        });
        continue;
      }
      inserted++;
    }

    return NextResponse.json({
      success: true,
      kind,
      inserted,
      updated: inserted,
      skipped,
      skippedInvalid,
      reviewRows,
      reviewDetails,
      errors: parsed.errors,
      warnings: parsed.warnings,
      message: `月报导入完成：新增/更新 ${inserted} 条，跳过 ${skipped} 条，另有 ${skippedInvalid} 条需要核对。`,
    });
  } catch (err) {
    if (err instanceof ExcelSafetyError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("POST /api/import/workbooks/commit error:", err);
    return NextResponse.json({ error: "Excel 数据入库失败" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
