import type { Prisma } from "@prisma/client";
import { parseStringListJson, type RoleKey } from "./domain";

type Store = Pick<Prisma.TransactionClient, "notification">;
type Scope = {
  id: string; roles: RoleKey[]; globalScope: boolean; ownTeacherId?: string | null;
  roleProjects?: import("./role-projects").RoleScope;
  scopedProjects: string[] | null; canHandleSupport: boolean;
};
const pageSize = 30;

// A personal target always wins over a role, even if a row carries both.
// Empty string is a legacy role broadcast, just like a null target.
function visibleTo(scope: Scope): Prisma.NotificationWhereInput {
  return {
    // 同一账号兼岗时，角色广播也不能把本人的评估意见或内部协助发回给新师。
    ...(scope.ownTeacherId && scope.roles.includes("new_teacher") ? { NOT: {
      eventType: { in: ["probation_pending", "probation_returned", "teaching_alert"] },
      linkUrl: { startsWith: `/teachers/${scope.ownTeacherId}?` },
    } } : {}),
    ...(!scope.canHandleSupport && { eventType: { not: "support_ticket" } }),
    OR: [
      { targetUserId: scope.id },
      {
        OR: [{ targetUserId: null }, { targetUserId: "" }],
        targetRole: { in: scope.roles.filter(r => !!r && (!scope.roleProjects || (r !== "trainer" && r !== "mentor"))) },
        ...(!scope.globalScope && { targetProject: { in: ["", ...(scope.scopedProjects ?? [])] } }),
      },
      ...(scope.roleProjects ? (["trainer","mentor"] as const).flatMap(role => {
        const projects = scope.roleProjects?.[role];
        return scope.roles.includes(role) && projects?.length ? [{
          OR: [{ targetUserId: null }, { targetUserId: "" }],
          targetRole: role, targetProject: { in: ["", ...projects] },
        }] : [];
      }) : []),
    ],
  };
}

// Read receipts are JSON text, so compare parsed user IDs rather than substrings.
// Scan only the visible broadcasts, in bounded batches without message content.
async function* broadcasts(db: Store, where: Prisma.NotificationWhereInput) {
  let after = "";
  for (;;) {
    const rows: { id: string; readByIdsJson: string }[] = await db.notification.findMany({
      where: { AND: [where, { OR: [{ targetUserId: null }, { targetUserId: "" }] }],
        ...(after && { id: { gt: after } }) },
      select: { id: true, readByIdsJson: true }, orderBy: { id: "asc" }, take: 250,
    });
    yield* rows;
    if (rows.length < 250) return;
    after = rows[rows.length - 1].id;
  }
}

export async function notificationPage(db: Store, scope: Scope, before?: string | null) {
  const where = visibleTo(scope);
  if (before && !await db.notification.findFirst({ where: { ...where, id: before }, select: { id: true } })) {
    return null;
  }
  const records = await db.notification.findMany({
    where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize + 1,
    ...(before && { cursor: { id: before }, skip: 1 }),
  });
  const notifications = records.slice(0, pageSize).map(n => ({
    id: n.id, eventType: n.eventType, title: n.title, body: n.body, severity: n.severity,
    linkUrl: n.eventType === "support_ticket" && n.linkUrl === "/" ? "/support" : n.linkUrl,
    isRead: n.targetUserId ? n.isRead : parseStringListJson(n.readByIdsJson).includes(scope.id),
    createdAt: n.createdAt,
  }));
  let unreadNotificationsCount = await db.notification.count({
    where: { ...where, targetUserId: scope.id, isRead: false },
  });
  for await (const row of broadcasts(db, where)) {
    if (!parseStringListJson(row.readByIdsJson).includes(scope.id)) unreadNotificationsCount++;
  }
  const nextBefore = records.length > pageSize ? notifications[pageSize - 1].id : null;
  return { notifications, nextBefore, unreadNotificationsCount };
}

export class ReceiptChanged extends Error {}

// Run inside a transaction. A concurrent broadcast acknowledgement must not be overwritten.
export async function markNotificationsRead(db: Store, scope: Scope, id: string | null) {
  const where = { ...visibleTo(scope), ...(id !== null && { id }) };
  const personal = await db.notification.updateMany({
    where: { ...where, targetUserId: scope.id, ...(id === null && { isRead: false }) }, data: { isRead: true },
  });
  let found = personal.count > 0;
  for await (const row of broadcasts(db, where)) {
    found = true;
    const readIds = parseStringListJson(row.readByIdsJson);
    if (readIds.includes(scope.id)) continue;
    const saved = await db.notification.updateMany({
      where: { ...where, id: row.id, readByIdsJson: row.readByIdsJson },
      data: { readByIdsJson: JSON.stringify([...readIds, scope.id]) },
    });
    if (saved.count !== 1) throw new ReceiptChanged();
  }
  return id === null || found;
}
