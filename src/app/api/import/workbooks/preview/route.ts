import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import {
  buildTeacherWhereForUser,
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
import { parseT1RehearsalWorkbook } from "@/lib/importers/t1-rehearsal-parser";
import { parseT2ParentMeetingWorkbook } from "@/lib/importers/t2-parent-meeting-parser";
import { parseT3InspectionWorkbook } from "@/lib/importers/t3-inspection-parser";
import { parseMonthlyReportWorkbook } from "@/lib/importers/monthly-report-parser";
import { normalizeTeacherName, teacherNameKey } from "@/lib/importers/t1-rehearsal-parser";
import { normalizeTeacherNameForMatch } from "@/lib/importers/monthly-report-parser";

export type WorkbookImportKind =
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

function isMentorOnlyScope(user: SessionUser): boolean {
  const roles = user.roles && user.roles.length > 0 ? user.roles : [user.role];
  return (
    roles.includes("mentor") &&
    roles.every((role) => role === "mentor") &&
    !hasGlobalTeacherScope(user, "import_data") &&
    !userHasPermission(user, "import_data")
  );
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

function buildTeacherIndexes(teachers: ScopedTeacher[]) {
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

interface MatchableRow {
  teacherName?: string;
  name?: string;
  candidateCode?: string;
}

function enrichRowsWithMatches<T extends MatchableRow>(
  rows: T[],
  teachers: ScopedTeacher[]
): {
  rows: Array<T & {
    teacherId?: string;
    matchedTeacherName?: string;
    matchedProject?: string;
    matchedMentorName?: string;
    matchStatus: "matched" | "ambiguous" | "unmatched";
    unmatched: boolean;
  }>;
  matchedCount: number;
  unmatchedNames: string[];
  ambiguousNames: string[];
  matchedTeacherIds: string[];
} {
  const { byName, byCode } = buildTeacherIndexes(teachers);
  const unmatchedNames: string[] = [];
  const ambiguousNames: string[] = [];
  const matchedTeacherIds = new Set<string>();
  let matchedCount = 0;

  const enriched = rows.map((row) => {
    const displayName =
      normalizeTeacherName(row.teacherName ?? row.name ?? "") ||
      normalizeTeacherNameForMatch(row.teacherName ?? row.name ?? "");
    const rawName = String(row.teacherName ?? row.name ?? "").trim();
    let matches: ScopedTeacher[] = [];
    const code = String(row.candidateCode ?? "").trim();
    if (code) {
      const byCodeHit = byCode.get(code);
      if (byCodeHit) matches = [byCodeHit];
    }
    if (matches.length === 0 && rawName) {
      matches = byName.get(teacherNameKey(rawName)) ?? [];
    }

    if (matches.length === 1) {
      const teacher = matches[0];
      matchedCount++;
      matchedTeacherIds.add(teacher.id);
      return {
        ...row,
        teacherId: teacher.id,
        matchedTeacherName: teacher.name,
        matchedProject: teacher.project,
        matchedMentorName: teacher.mentorName,
        matchStatus: "matched" as const,
        unmatched: false,
      };
    }
    if (matches.length > 1) {
      if (rawName && !ambiguousNames.includes(rawName)) ambiguousNames.push(rawName);
      return {
        ...row,
        matchStatus: "ambiguous" as const,
        unmatched: true,
        matchError: "可操作范围内存在重名新师，请补充编号或人工核对。",
      };
    }
    if (rawName && !unmatchedNames.includes(rawName)) unmatchedNames.push(rawName);
    return {
      ...row,
      matchStatus: "unmatched" as const,
      unmatched: true,
    };
  });

  return {
    rows: enriched,
    matchedCount,
    unmatchedNames,
    ambiguousNames,
    matchedTeacherIds: [...matchedTeacherIds],
  };
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  }

  // 在解析 FormData 之前先校验权限和请求体大小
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
  if (isMentorOnlyScope(user) && kind !== "t1_rehearsal") {
    return NextResponse.json(
      { error: "导师账号仅可导入本人带教新师的批磨课互评表。" },
      { status: 403 }
    );
  }

  const file = formData.get("file") ?? formData.get("workbook");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "请选择需要预览的表格文件。" }, { status: 400 });
  }
  if (file.size > EXCEL_LIMITS.maxBytes) {
    return NextResponse.json({ error: "上传文件超过 10MB 上限，请拆分后再试。" }, { status: 413 });
  }

  const defaultProject = String(formData.get("defaultProject") || "").trim() || undefined;
  const confirmedYearRaw = String(formData.get("confirmedYear") || "").trim();
  const confirmedYear = /^\d{4}$/.test(confirmedYearRaw)
    ? Number(confirmedYearRaw)
    : undefined;

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const wb = await readSafeWorkbook(buffer, file.name);

    if (kind === "t1_rehearsal") {
      const parsed = parseT1RehearsalWorkbook(wb, {
        fileName: file.name,
        defaultProject,
        confirmedYear,
      });
      const teachers = await loadScopedTeachers(user);
      const matched = enrichRowsWithMatches(parsed.rows, teachers);
      let duplicateSession: {
        id: string;
        title: string;
        sessionDate: string;
        createdAt: Date;
      } | null = null;
      if (wb.fileHash) {
        duplicateSession = await prisma.rehearsalEvaluationSession.findFirst({
          where: { sourceFileHash: wb.fileHash },
          select: { id: true, title: true, sessionDate: true, createdAt: true },
        });
      }
      return NextResponse.json({
        kind,
        fileHash: wb.fileHash,
        title: parsed.title,
        sessionDate: parsed.sessionDate,
        dateRaw: parsed.dateRaw,
        monthDay: parsed.monthDay,
        needsYearConfirmation: parsed.needsYearConfirmation,
        project: parsed.project,
        reviewerName: parsed.reviewerName,
        sessionReflection: parsed.sessionReflection,
        session: parsed.session,
        rows: matched.rows,
        matchedCount: matched.matchedCount,
        unmatchedNames: matched.unmatchedNames,
        ambiguousNames: matched.ambiguousNames,
        errors: parsed.errors,
        warnings: parsed.warnings,
        skippedBlankSheets: parsed.skippedBlankSheets,
        skippedSheets: parsed.skippedSheets,
        duplicateSession,
        sessionMatchHint: duplicateSession ? "该文件已导入过同一场批磨课，提交时会自动去重。" : "",
        templateCode: parsed.templateCode,
        gradeMode: parsed.gradeMode,
        effectiveMaxScore: parsed.effectiveMaxScore,
      });
    }

    if (kind === "t2_parent_meeting") {
      const parsed = parseT2ParentMeetingWorkbook(wb, {
        fileName: file.name,
        defaultProject,
        confirmedYear,
      });
      const teachers = await loadScopedTeachers(user);
      const matched = enrichRowsWithMatches(parsed.rows, teachers);

      const orClauses: Prisma.QualityInspectionSessionWhereInput[] = [
        { sourceFileHash: wb.fileHash },
      ];
      if (parsed.sessionDate) {
        orClauses.push({
          scene: "parent_meeting",
          inspectionDate: parsed.sessionDate,
        });
      }
      const duplicateSession = await prisma.qualityInspectionSession.findFirst({
        where: { OR: orClauses },
        select: {
          id: true,
          title: true,
          inspectionDate: true,
          scene: true,
          status: true,
          sourceFileHash: true,
          createdAt: true,
        },
      });
      const sameFile = duplicateSession?.sourceFileHash === wb.fileHash;
      return NextResponse.json({
        kind,
        fileHash: wb.fileHash,
        title: parsed.title,
        sessionDate: parsed.sessionDate,
        inspectionDate: parsed.inspectionDate,
        dateRaw: parsed.dateRaw,
        dateText: parsed.dateText,
        monthDay: parsed.monthDay,
        needsYearConfirmation: parsed.needsYearConfirmation,
        project: parsed.project,
        reviewerName: parsed.reviewerName,
        campus: parsed.campus,
        venue: parsed.venue,
        organizerName: parsed.organizerName,
        session: parsed.session,
        sessionKey: parsed.sessionKey,
        rows: matched.rows,
        matchedCount: matched.matchedCount,
        unmatchedNames: matched.unmatchedNames,
        ambiguousNames: matched.ambiguousNames,
        errors: parsed.errors,
        warnings: parsed.warnings,
        skippedBlankSheets: parsed.skippedBlankSheets,
        skippedSheets: parsed.skippedSheets,
        sessionReflection: "",
        duplicateSession,
        duplicate: Boolean(sameFile),
        sessionMatchHint: duplicateSession
          ? sameFile
            ? "该文件已完整导入过，重复提交不会产生新记录。"
            : "已存在同场景同日期的课检场次，请核对是否为重复导入。"
          : "",
        templateCode: parsed.templateCode,
        gradeMode: parsed.gradeMode,
        effectiveMaxScore: parsed.effectiveMaxScore,
        maxScore: parsed.maxScore,
      });
    }

    if (kind === "t3_inspection") {
      const parsed = parseT3InspectionWorkbook(wb, {
        fileName: file.name,
        defaultProject,
        confirmedYear,
      });
      const teachers = await loadScopedTeachers(user);
      const matched = enrichRowsWithMatches(parsed.rows, teachers);

      const orClauses: Prisma.QualityInspectionSessionWhereInput[] = [
        { sourceFileHash: wb.fileHash },
      ];
      if (parsed.inspectionDate) {
        orClauses.push({
          scene: "inspection",
          inspectionDate: parsed.inspectionDate,
        });
      }
      const duplicateSession = await prisma.qualityInspectionSession.findFirst({
        where: { OR: orClauses },
        select: {
          id: true,
          title: true,
          inspectionDate: true,
          scene: true,
          status: true,
          sourceFileHash: true,
          createdAt: true,
        },
      });
      const sameFile = duplicateSession?.sourceFileHash === wb.fileHash;
      return NextResponse.json({
        kind,
        fileHash: wb.fileHash,
        title: parsed.title,
        sessionDate: parsed.inspectionDate,
        inspectionDate: parsed.inspectionDate,
        dateRaw: parsed.dateRaw,
        needsYearConfirmation: parsed.needsYearConfirmation,
        project: parsed.project,
        campus: parsed.campus,
        venue: parsed.venue,
        organizerName: parsed.organizerName,
        rows: matched.rows,
        orderRows: parsed.orderRows,
        feedbackRows: parsed.feedbackRows,
        matchedCount: matched.matchedCount,
        unmatchedNames: matched.unmatchedNames,
        ambiguousNames: matched.ambiguousNames,
        errors: parsed.errors,
        warnings: parsed.warnings,
        skippedBlankSheets: parsed.skippedBlankSheets,
        skippedSheets: parsed.skippedSheets,
        sessionReflection: "",
        duplicateSession,
        duplicate: Boolean(sameFile),
        sessionMatchHint: duplicateSession
          ? sameFile
            ? "该文件已完整导入过，重复提交不会产生新记录。"
            : "已存在同场景同日期的课检场次，请核对是否为重复导入。"
          : "",
        templateCode: parsed.templateCode,
        gradeMode: parsed.gradeMode,
        effectiveMaxScore: 100,
      });
    }

    // monthly
    const parsed = parseMonthlyReportWorkbook(wb, {
      fileName: file.name,
      defaultQualitySource: "imported",
    });
    const teachers = await loadScopedTeachers(user);
    const matched = enrichRowsWithMatches(parsed.rows, teachers);
    return NextResponse.json({
      kind,
      fileHash: wb.fileHash,
      sheetName: parsed.sheetName,
      rows: matched.rows,
      matchedCount: matched.matchedCount,
      unmatchedNames: matched.unmatchedNames,
      ambiguousNames: matched.ambiguousNames,
      errors: parsed.errors,
      warnings: parsed.warnings,
      needsYearConfirmation: false,
      sessionReflection: "",
      skippedBlankSheets: parsed.skippedBlankSheets,
      skippedSheets: parsed.skippedSheets,
    });
  } catch (err) {
    if (err instanceof ExcelSafetyError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("POST /api/import/workbooks/preview error:", err);
    return NextResponse.json({ error: "无法读取这份表格，请检查文件格式后重试。" }, { status: 400 });
  }
}

export const dynamic = "force-dynamic";
