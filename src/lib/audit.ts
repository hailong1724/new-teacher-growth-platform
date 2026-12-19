import { prisma } from "@/lib/prisma";
import { ROLES, RoleKey } from "@/lib/domain";

export type SensitiveAuditAction =
  | "view_gpi"
  | "preview_pdf"
  | "export_analytics"
  | "export_final_exam"
  | "export_preservice"
  | "export_teachers";

export async function recordSensitiveAudit(params: {
  user: { id: string; name: string; role: RoleKey; roles?: RoleKey[] };
  action: SensitiveAuditAction;
  targetType: "teacher" | "analytics" | "final_exam" | "preservice" | "teachers";
  targetId?: string;
  targetName?: string;
  detail?: string;
  requirePersisted?: boolean;
}): Promise<void> {
  try {
    const roleLabels = (params.user.roles && params.user.roles.length > 0
      ? params.user.roles
      : [params.user.role]
    )
      .map((r) => ROLES[r]?.shortLabel || r)
      .join(" / ");

    await prisma.sensitiveAuditLog.create({
      data: {
        operatorId: params.user.id,
        operatorName: params.user.name,
        operatorRole: roleLabels,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId || "",
        targetName: params.targetName || "",
        detail: params.detail || "",
      },
    });
  } catch (err) {
    if (params.requirePersisted) throw err;
    console.error("recordSensitiveAudit failed:", err);
  }
}
