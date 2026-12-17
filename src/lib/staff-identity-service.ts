import { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { credentialTag } from "./security";
import { normalizeRoles } from "./domain";
import { computeEffectivePermissions, parseRolePermissions } from "./rbac";
import { eligibleStaff, type StaffAccount, type StaffGateway, verifiedStaffIdentity } from "./staff-identity";

type DB = Prisma.TransactionClient;
type Operator = Pick<SessionUser, "id" | "name">;
type Admin = Pick<SessionUser, "id" | "roles" | "permissions" | "authSource">;
const accountSelect = {
  id: true, isActive: true, name: true, role: true, rolesJson: true, teacherProfileId: true, employeeCode: true,
} as const;
const postgres = () => /^postgres(ql)?:/.test(process.env.DATABASE_URL ?? "");

async function storageReady(tx: DB) {
  const rows = postgres()
    ? await tx.$queryRaw<unknown[]>`SELECT 1 WHERE to_regclass('"StaffIdentityBinding"') IS NOT NULL`
    : await tx.$queryRaw<unknown[]>`SELECT 1 FROM sqlite_master WHERE type='table' AND name='StaffIdentityBinding'`;
  return rows.length > 0;
}

// 本地密码登录与公司身份分离：只读取最近一次密码变更或停用，不因绑定、兼岗调整而退出。
// 新令牌绑定本次核验的密码摘要，防止并发重置期间的旧密码登录拿到可用的新版本。
// 已升级的库兼容未受影响的旧令牌；缺表时只认新令牌，不允许无版本地更新员工密码。
export async function staffSessionTags(tx: DB, user: { id: string; password: string }) {
  const ready = await storageReady(tx);
  const cutoff = ready ? await tx.staffIdentityBinding.findFirst({
    where: { userId: user.id, event: { in: ["account_disabled", "password_changed", "password_reset"] } },
    orderBy: { revision: "desc" }, select: { revision: true, event: true },
  }) : null;
  const current = credentialTag(JSON.stringify(["staff", user.id, user.password, cutoff?.revision ?? 0]));
  return {
    current,
    accepts(tag?: string) {
      if (tag === current) return true;
      if (!ready) return false;
      if (!cutoff) return tag === undefined;
      return cutoff.event === "account_disabled" &&
        tag === credentialTag("staff-disabled:" + user.id + ":" + cutoff.revision);
    },
  };
}

async function nextRevision(tx: DB, userId: string) {
  const last = await tx.staffIdentityBinding.findFirst({
    where: { userId }, orderBy: { revision: "desc" }, select: { revision: true },
  });
  return (last?.revision ?? 0) + 1;
}

// 必须在已更新并锁定 User 的同一事务内追加；不清除现有公司绑定，也不保存任何凭据。
export async function recordStaffPasswordChange(tx: DB, userId: string, actor: Operator,
                                                event: "password_changed" | "password_reset") {
  if (!await storageReady(tx)) throw new IdentityError("员工账号资料尚未升级，暂时不能修改密码。", 503);
  await tx.staffIdentityBinding.create({ data: {
    userId, revision: await nextRevision(tx, userId), event, actorUserId: actor.id, actorName: actor.name,
  } });
}

// 即使有历史停用账号占用了工号，也要先核清，不能任选同名或首条。
async function soleCode(tx: DB, user: StaffAccount) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User"
    WHERE lower(trim("employeeCode")) = lower(${user.employeeCode}) LIMIT 2`;
  return rows.length === 1 && rows[0].id === user.id;
}

export async function resolveStaffLogin(tx: DB, gateway: StaffGateway, signed: string | null) {
  const identity = verifiedStaffIdentity(gateway, signed, "login");
  if (!identity) return null;
  const link = await tx.staffIdentityBinding.findUnique({ where: { activeDigest: identity.digest } });
  if (!link || link.event !== "bound" || link.userId !== link.activeUserId) return null;
  const user = await tx.user.findUnique({ where: { id: link.userId } });
  return user && eligibleStaff(user) && user.employeeCode === identity.code && await soleCode(tx, user) ? user : null;
}

export class IdentityError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}
const denied = () => new IdentityError("请由其他有账号管理权限的系统管理员使用本人密码登录后核对。", 403);
const changed = () => new IdentityError("账号或绑定已变化，请重新核对。");

export function mayManageIdentity(viewer: Admin, target: string) {
  return viewer.authSource === "password" && viewer.id !== target &&
    viewer.roles.includes("sys_admin") && viewer.permissions.includes("manage_users");
}

async function release(tx: DB, link: { userId: string; revision: number }, actor: Operator,
                       event: "removed" | "account_changed" | "account_deleted" | "account_disabled") {
  const { userId, revision } = link;
  const cleared = await tx.staffIdentityBinding.updateMany({
    where: { userId, revision, activeUserId: userId },
    data: { activeUserId: null, activeDigest: null },
  });
  if (cleared.count !== 1) throw changed();
  await tx.staffIdentityBinding.create({
    data: { userId, revision: await nextRevision(tx, userId), event, actorUserId: actor.id, actorName: actor.name },
  });
}

// 与员工管理的停用、变更和删除同一事务；恢复账号不自动恢复绑定。旧库缺表不影响原入口。
export async function reconcileStaffIdentity(tx: DB, before: StaffAccount, after: StaffAccount | null, actor: Operator) {
  if (after && eligibleStaff(after) && before.employeeCode === after.employeeCode) return;
  if (!await storageReady(tx)) return;
  const link = await tx.staffIdentityBinding.findUnique({ where: { activeUserId: before.id } });
  const disabled = after && before.isActive && !after.isActive &&
    !normalizeRoles(before.rolesJson, before.role).includes("new_teacher");
  if (link) {
    await release(tx, link, actor, disabled ? "account_disabled" : after ? "account_changed" : "account_deleted");
  } else if (disabled) {
    await tx.staffIdentityBinding.create({ data: {
      userId: before.id, revision: await nextRevision(tx, before.id), event: "account_disabled",
      actorUserId: actor.id, actorName: actor.name,
    } });
  }
}

type Change = { action: "bind" | "remove"; revision: number; proof?: unknown };

export async function manageStaffIdentity(tx: DB, gateway: StaffGateway, viewer: Admin, userId: string, change?: Change) {
  if (!mayManageIdentity(viewer, userId)) throw denied();
  if (!await storageReady(tx)) throw new IdentityError("公司身份资料暂未就绪，原登录方式不变。", 503);
  if (change && postgres()) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" IN (${Prisma.join([viewer.id, userId])}) ORDER BY "id" FOR UPDATE`;
  }
  const actor = await tx.user.findUnique({ where: { id: viewer.id }, select: accountSelect });
  if (!actor?.isActive) throw denied();
  const roles = normalizeRoles(actor.rolesJson, actor.role);
  const cfg = await tx.systemConfig.findUnique({ where: { id: "default" }, select: { rolePermissionsJson: true } });
  if (roles.includes("new_teacher") || !roles.includes("sys_admin") ||
      !computeEffectivePermissions(roles, parseRolePermissions(cfg?.rolePermissionsJson)).includes("manage_users")) throw denied();
  const user = await tx.user.findUnique({ where: { id: userId }, select: accountSelect });
  if (!user) throw changed();

  const history = await tx.staffIdentityBinding.findMany({
    where: { userId }, orderBy: { revision: "desc" }, take: 5,
    select: { revision: true, event: true, actorName: true, createdAt: true },
  });
  const previous = history[0];
  const revision = previous?.revision ?? 0;
  // 改密码只改变会话版本，不改变公司身份；有效绑定可能早于最近的密码操作。
  const active = await tx.staffIdentityBinding.findUnique({
    where: { activeUserId: userId }, select: { userId: true, revision: true, event: true },
  });
  const bound = active?.event === "bound" && active.userId === userId;
  const eligible = eligibleStaff(user) && await soleCode(tx, user);
  if (!change) return { mode: gateway.mode, bound, eligible, revision, history };
  if (revision !== change.revision) throw changed();
  if (change.action === "remove" && bound) {
    await release(tx, active, actor, "removed");
    return { ok: true };
  }
  if (change.action !== "bind" || bound || !eligible) throw changed();
  if (!("trust" in gateway)) throw new IdentityError("公司身份核验尚未接入。", 503);
  const identity = verifiedStaffIdentity(gateway, change.proof, "bind");
  if (!identity || identity.code !== user.employeeCode || (previous && identity.iat * 1000 <= previous.createdAt.getTime())) {
    throw new IdentityError("请核对员工工号，并使用公司最新的绑定凭证。");
  }
  const existing = await tx.staffIdentityBinding.findUnique({ where: { activeDigest: identity.digest } });
  if (existing) throw new IdentityError("公司身份已有绑定，请先核对原账号。");
  await tx.staffIdentityBinding.create({
    data: { userId, revision: revision + 1, activeUserId: userId, activeDigest: identity.digest,
      event: "bound", actorUserId: actor.id, actorName: actor.name },
  });
  return { ok: true };
}
