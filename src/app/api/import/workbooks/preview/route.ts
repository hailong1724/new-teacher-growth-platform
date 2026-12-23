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
import { normalizeProjectName } from "@/lib/import-parser";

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

/**
 * 依赖导师角色获得批磨课导入权限、但既无全局范围也无项目级管理角色时，
 * 视为导师受限范围（例如仅靠 mentor + trainer 兼岗）。此类账号每行都必须
 * 满足本人当前带教且同项目，不能借助 trainer 的项目范围越权导入。
 */
function isMentorRestrictedScope(user: SessionUser): boolean {
  if (hasGlobalTeacherScope(user, "import_data")) return false;
  if (userHasPermission(user, "import_data")) return false;
  if (!userHasRole(user, "mentor")) return false;
  if (userHasRole(user, "project_manager", "project_supervisor")) return false;
  return true;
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
  project?: string;
}

function projectKey(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return normalizeProjectName(raw).project || raw;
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
    matchStatus: "matched" | "ambiguous" | "unmatched" | "conflict";
    unmatched: boolean;
    matchError?: string;
  }>;
  matchedCount: number;
  unmatchedNames: string[];
  ambiguousNames: string[];
  conflictNames: string[];
  matchedTeacherIds: string[];
} {
  const { byName, byCode } = buildTeacherIndexes(teachers);
  const unmatchedNames: string[] = [];
  const ambiguousNames: string[] = [];
  const conflictNames: string[] = [];
  const matchedTeacherIds = new Set<string>();
  let matchedCount = 0;

  const enriched = rows.map((row) => {
    const displayName =
      normalizeTeacherName(row.teacherName ?? row.name ?? "") ||
      normalizeTeacherNameForMatch(row.teacherName ?? row.name ?? "") ||
      String(row.candidateCode ?? "").trim();
    const rawName = String(row.teacherName ?? row.name ?? "").trim();
    const rowProject = projectKey(row.project);
    let matches: ScopedTeacher[] = [];
    const code = String(row.candidateCode ?? "").trim();
    if (code) {
      const byCodeHit = byCode.get(code);
      if (!byCodeHit) {
        // 提供了编号但未命中时严禁回退按姓名匹配
        if (displayName && !unmatchedNames.includes(displayName)) unmatchedNames.push(displayName);
        return {
          ...row,
          matchStatus: "unmatched" as const,
          unmatched: true,
          matchError: `编号「${code}」未匹配到可操作范围内的新师档案。`,
        };
      }
      if (rawName && teacherNameKey(rawName) !== teacherNameKey(byCodeHit.name)) {
        const label = rawName || displayName;
        if (label && !conflictNames.includes(label)) conflictNames.push(label);
        return {
          ...row,
          matchStatus: "conflict" as const,
          unmatched: true,
          matchError: `编号「${code}」对应「${byCodeHit.name}」，与表中姓名「${rawName}」不一致。`,
        };
      }
      matches = [byCodeHit];
    } else if (rawName) {
      matches = byName.get(teacherNameKey(rawName)) ?? [];
      // 按姓名匹配时，若表格带项目列，必须同时约束项目一致
      if (rowProject) {
        matches = matches.filter((t) => projectKey(t.project) === rowProject);
      }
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
      ...(rowProject && !code
        ? { matchError: "可操作范围内未找到同名且同项目的新师档案。" }
        : {}),
    };
  });

  return {
    rows: enriched,
    matchedCount,
    unmatchedNames,
    ambiguousNames,
    conflictNames,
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
  if (isMentorRestrictedScope(user) && kind !== "t1_rehearsal") {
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
      const allTeachers = await loadScopedTeachers(user);
      const teachers = isMentorRestrictedScope(user)
        ? allTeachers.filter((t) => mentorCanAccessTeacher(user, t))
        : allTeachers;
      const matched = enrichRowsWithMatches(parsed.rows, teachers);
      if (
        user.teacherProfileId &&
        matched.matchedTeacherIds.includes(user.teacherProfileId)
      ) {
        return NextResponse.json(
          { error: "表格包含本人档案，不能通过导入维护本人记录，整单已拒绝。" },
          { status: 403 }
        );
      }
      let duplicateSession: {
        id: string;
        title: string;
        sessionDate: string;
        createdAt: Date;
      } | null = null;
      const scopedIds = teachers.map((t) => t.id);
      const globalScope = hasGlobalTeacherScope(user, "import_data");
      if (wb.fileHash && (globalScope || scopedIds.length > 0)) {
        duplicateSession = await prisma.rehearsalEvaluationSession.findFirst({
          where: {
            sourceFileHash: wb.fileHash,
            ...(globalScope
              ? {}
              : { logs: { some: { teacherId: { in: scopedIds } } } }),
          },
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
        conflictNames: matched.conflictNames,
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
      if (
        user.teacherProfileId &&
        matched.matchedTeacherIds.includes(user.teacherProfileId)
      ) {
        return NextResponse.json(
          { error: "表格包含本人档案，不能通过导入维护本人记录，整单已拒绝。" },
          { status: 403 }
        );
      }

      const orClauses: Prisma.QualityInspectionSessionWhereInput[] = [
        { sourceFileHash: wb.fileHash },
      ];
      if (parsed.sessionDate) {
        orClauses.push({
          scene: "parent_meeting",
          inspectionDate: parsed.sessionDate,
        });
      }
      const scopedIds = teachers.map((t) => t.id);
      const globalScope = hasGlobalTeacherScope(user, "import_data");
      const duplicateSession =
        globalScope || scopedIds.length > 0
          ? await prisma.qualityInspectionSession.findFirst({
              where: {
                OR: orClauses,
                ...(globalScope
                  ? {}
                  : { records: { some: { teacherId: { in: scopedIds } } } }),
              },
              select: {
                id: true,
                title: true,
                inspectionDate: true,
                scene: true,
                status: true,
                sourceFileHash: true,
                createdAt: true,
              },
            })
          : null;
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
        conflictNames: matched.conflictNames,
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
      if (
        user.teacherProfileId &&
        matched.matchedTeacherIds.includes(user.teacherProfileId)
      ) {
        return NextResponse.json(
          { error: "表格包含本人档案，不能通过导入维护本人记录，整单已拒绝。" },
          { status: 403 }
        );
      }

      const orClauses: Prisma.QualityInspectionSessionWhereInput[] = [
        { sourceFileHash: wb.fileHash },
      ];
      if (parsed.inspectionDate) {
        orClauses.push({
          scene: "inspection",
          inspectionDate: parsed.inspectionDate,
        });
      }
      const scopedIds = teachers.map((t) => t.id);
      const globalScope = hasGlobalTeacherScope(user, "import_data");
      const duplicateSession =
        globalScope || scopedIds.length > 0
          ? await prisma.qualityInspectionSession.findFirst({
              where: {
                OR: orClauses,
                ...(globalScope
                  ? {}
                  : { records: { some: { teacherId: { in: scopedIds } } } }),
              },
              select: {
                id: true,
                title: true,
                inspectionDate: true,
                scene: true,
                status: true,
                sourceFileHash: true,
                createdAt: true,
              },
            })
          : null;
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
        conflictNames: matched.conflictNames,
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
      conflictNames: matched.conflictNames,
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
