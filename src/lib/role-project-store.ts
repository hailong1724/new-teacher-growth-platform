import type { Prisma } from "@prisma/client";
import { retainedScope } from "./role-projects";

type DB = Prisma.TransactionClient;
type Id = {id:string};
type Scoped<T> = T & {roleProjectsJson:string | null};

// 仅三项新功能均未迁移的旧库可继续原登录。新版库缺表、权限错误、查询失败一概不作无配置处理。
export async function roleProjectStorageReady(tx:DB): Promise<boolean> {
  const [row] = /^postgres(ql)?:/.test(process.env.DATABASE_URL ?? "")
    ? await tx.$queryRaw<{ready:boolean; upgraded:boolean}[]>`SELECT
      to_regclass('"RoleProjectPolicy"') IS NOT NULL AS ready,
      (to_regclass('"TrainerGatePolicy"') IS NOT NULL OR to_regclass('"TrainerGateChange"') IS NOT NULL
        OR to_regclass('"StaffIdentityBinding"') IS NOT NULL) AS upgraded`
    : await tx.$queryRaw<{ready:number; upgraded:number}[]>`SELECT
      EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='RoleProjectPolicy') AS ready,
      EXISTS(SELECT 1 FROM sqlite_master WHERE type='table'
        AND name IN ('TrainerGatePolicy','TrainerGateChange','StaffIdentityBinding')) AS upgraded`;
  if (!row || (!row.ready && row.upgraded)) throw new Error("员工岗位范围升级未完成。");
  return !!row.ready;
}

export function withRoleProjects<T extends Id>(tx: DB, rows: T[]): Promise<Scoped<T>[]>;
export function withRoleProjects<T extends Id>(tx: DB, row: T): Promise<Scoped<T>>;
export function withRoleProjects<T extends Id>(tx: DB, row: T | null): Promise<Scoped<T> | null>;
export async function withRoleProjects<T extends Id>(tx: DB, input: T[] | T | null) {
  if (input === null) return null;
  const rows = Array.isArray(input) ? input : [input];
  const list = rows.length && await roleProjectStorageReady(tx)
    ? await tx.roleProjectPolicy.findMany({where:{userId:{in:rows.map(item => item.id)}}}) : [];
  const byId = new Map(list.map(item => [item.userId,item.roleProjectsJson]));
  const scoped = rows.map(item => ({...item,roleProjectsJson:byId.get(item.id) ?? null}));
  return Array.isArray(input) ? scoped : scoped[0];
}

// 在持有 User 行写锁的账号更新事务内清理已撤销的分工，不因复职、加回项目而复活。
export async function afterAccountChange<T extends Id & {
  role:string; rolesJson:string; project:string; projectsJson:string; isActive:boolean; mentorProfileId:string | null;
}>(tx:DB, account:T, previousMentor:string | null) {
  const current = await withRoleProjects(tx,account);
  if (current.roleProjectsJson === null) return current;
  const roleProjectsJson = retainedScope(current,previousMentor !== account.mentorProfileId)!;
  await tx.roleProjectPolicy.update({
    where:{userId:account.id,roleProjectsJson:current.roleProjectsJson},data:{roleProjectsJson},
  });
  return {...account,roleProjectsJson};
}
