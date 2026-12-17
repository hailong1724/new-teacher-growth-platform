import { NextRequest, NextResponse } from "next/server";
import { canAccessTeacher, getSessionUser, type SessionUser } from "@/lib/auth";
import { ROLES, type RoleKey } from "@/lib/domain";
import type { PermissionKey } from "@/lib/rbac";
import { permitsProject } from "@/lib/role-projects";
import { isSelfTeacherProfile } from "@/lib/self-teacher-profile";
import { prisma } from "@/lib/prisma";
import {
  parseTeacherEvalExtras,
  normalizeTeacherEvalExtras,
  validateSafeVideoUrl,
} from "@/lib/teacher-eval-extras";

type Context = { params: Promise<{ id: string }> };

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };
const SELF_VISIBILITY_ERROR = "该内部评估资料仅团队可见，暂不支持个人查看";
const NO_ACCESS_ERROR = "无权查看或操作该候选人的内部评估资料";
const NO_EDIT_ERROR = "当前账号无权修改该候选人的内部评估资料";

const EDIT_PERMISSIONS: readonly PermissionKey[] = [
  "manage_teachers",
  "decide_final_exam",
  "approve_probation",
  "approve_admission_director",
  "approve_admission_principal",
  "manage_preservice_templates",
];

// 机评原文只向敏感信息查看人或本项目有候选人管理/终试/录用审批权限的角色展开。
const AI_VIEW_PERMISSIONS: readonly PermissionKey[] = [
  "view_sensitive_gpi",
  "manage_teachers",
  "decide_final_exam",
  "approve_admission_director",
  "approve_admission_principal",
];

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}

function hasProjectPermission(
  user: SessionUser,
  project: string,
  keys: readonly PermissionKey[]
): boolean {
  return keys.some((key) => permitsProject(user, key, project));
}

function isSelfAccess(user: SessionUser, teacher: { id: string }): boolean {
  return (
    (Boolean(user.teacherProfileId) && user.teacherProfileId === teacher.id) ||
    isSelfTeacherProfile(user, teacher)
  );
}

function formatOperatorRole(user: SessionUser): string {
  const roles: RoleKey[] =
    user.roles && user.roles.length > 0 ? user.roles : [user.role];
  return roles.map((role) => ROLES[role]?.shortLabel || role).join(" / ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validateUrlInput(value: unknown) {
  if (typeof value !== "string") {
    return { ok: false as const, error: "视频链接格式无效" };
  }
  return validateSafeVideoUrl(value);
}

const teacherSelect = {
  id: true,
  name: true,
  project: true,
  pendingTransferProject: true,
  mentorId: true,
  mentorName: true,
} as const;

export async function GET(_req: NextRequest, context: Context) {
  const user = await getSessionUser();
  if (!user) return error("请先登录", 401);
  const { id } = await context.params;
  const teacher = await prisma.teacherProfile.findUnique({ where: { id }, select: teacherSelect });
  if (!teacher) return error("未找到该候选人", 404);
  if (isSelfAccess(user, teacher)) return error(SELF_VISIBILITY_ERROR, 403);
  if (!canAccessTeacher(user, teacher)) return error(NO_ACCESS_ERROR, 403);

  const config = await prisma.systemConfig.findUnique({
    where: { id: `teacher_eval:${id}` },
    select: { teachingResourcesJson: true },
  });
  let extras = parseTeacherEvalExtras(config?.teachingResourcesJson);
  if (!hasProjectPermission(user, teacher.project, AI_VIEW_PERMISSIONS)) {
    extras = { ...extras, aiInterview: null };
  }
  const canEdit = hasProjectPermission(user, teacher.project, EDIT_PERMISSIONS);
  return NextResponse.json({ extras, canEdit }, { headers: NO_STORE_HEADERS });
}

export async function PATCH(req: NextRequest, context: Context) {
  const user = await getSessionUser();
  if (!user) return error("请先登录", 401);
  const { id } = await context.params;
  const teacher = await prisma.teacherProfile.findUnique({ where: { id }, select: teacherSelect });
  if (!teacher) return error("未找到该候选人", 404);
  if (isSelfAccess(user, teacher)) return error(SELF_VISIBILITY_ERROR, 403);
  if (!canAccessTeacher(user, teacher)) return error(NO_ACCESS_ERROR, 403);
  if (!hasProjectPermission(user, teacher.project, EDIT_PERMISSIONS)) {
    return error(NO_EDIT_ERROR, 403);
  }

  const body = await req.json().catch(() => null);
  if (!isRecord(body)) return error("提交内容无效", 400);
  const payload = isRecord(body.extras) ? body.extras : body;

  const videoReview = payload.videoReview;
  if (videoReview != null) {
    if (!isRecord(videoReview)) return error("视频信息格式无效", 400);
    if (videoReview.videoUrl != null) {
      const checked = validateUrlInput(videoReview.videoUrl);
      if (!checked.ok) return error(checked.error, 400);
    }
    const segments = videoReview.segments;
    if (segments != null) {
      if (!Array.isArray(segments)) return error("视频环节格式无效", 400);
      for (const segment of segments) {
        if (!isRecord(segment)) continue;
        if (segment.clipUrl == null) continue;
        const checked = validateUrlInput(segment.clipUrl);
        if (!checked.ok) return error(checked.error, 400);
      }
    }
  }

  const configId = `teacher_eval:${id}`;
  const existingConfig = await prisma.systemConfig.findUnique({
    where: { id: configId },
    select: { teachingResourcesJson: true },
  });
  const existing = parseTeacherEvalExtras(existingConfig?.teachingResourcesJson);
  const merged: Record<string, unknown> = { ...existing, ...payload };
  const canViewAi = hasProjectPermission(user, teacher.project, AI_VIEW_PERMISSIONS);
  // 没有机评查看权限的编辑人只改视频与清单，不能覆盖或清空既有 AI 机评。
  if (!canViewAi) merged.aiInterview = existing.aiInterview;

  const extras = normalizeTeacherEvalExtras({
    ...merged,
    updatedAt: new Date().toISOString(),
    updatedBy: user.name,
  });
  const teachingResourcesJson = JSON.stringify(extras);
  await prisma.systemConfig.upsert({
    where: { id: configId },
    create: { id: configId, teachingResourcesJson },
    update: { teachingResourcesJson },
  });

  // 修改记录用于回溯，不阻塞已经完成的保存结果。
  try {
    await prisma.sensitiveAuditLog.create({
      data: {
        operatorId: user.id,
        operatorName: user.name,
        operatorRole: formatOperatorRole(user),
        action: "update_eval_extras",
        targetType: "teacher",
        targetId: teacher.id,
        targetName: teacher.name,
        detail: "更新候选人内部补充评估资料",
      },
    });
  } catch {
    // 记录失败不阻塞本次保存结果。
  }

  return NextResponse.json(
    { extras: canViewAi ? extras : { ...extras, aiInterview: null } },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(req: NextRequest, context: Context) {
  const user = await getSessionUser();
  if (!user) return error("请先登录", 401);
  const { id } = await context.params;
  const teacher = await prisma.teacherProfile.findUnique({ where: { id }, select: teacherSelect });
  if (!teacher) return error("未找到该候选人", 404);
  if (isSelfAccess(user, teacher)) return error(SELF_VISIBILITY_ERROR, 403);
  if (!canAccessTeacher(user, teacher)) return error(NO_ACCESS_ERROR, 403);

  const body = await req.json().catch(() => null);
  if (!isRecord(body) || body.action !== "print_brief") return error("操作无效", 400);

  try {
    await prisma.sensitiveAuditLog.create({
      data: {
        operatorId: user.id,
        operatorName: user.name,
        operatorRole: formatOperatorRole(user),
        action: "export_eval_brief",
        targetType: "teacher",
        targetId: teacher.id,
        targetName: teacher.name,
        detail: "打印或导出候选人内部综合评估简报",
      },
    });
  } catch {
    return error("评估简报暂时无法导出，请稍后重试", 500);
  }

  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
