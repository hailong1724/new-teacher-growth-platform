import { isAbsolute, join, dirname, basename } from "node:path";
import { lstatSync } from "node:fs";
import { needsReview, type ArchiveRow } from "./record-quality";

// 仅用于离线核对旧快照。应用页面、统计、人员核对均不再读取历史库。
export function readArchive(): (ArchiveRow & { phone: string })[] {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.startsWith("file:")) return [];
  const path = url.slice(5);
  if (basename(path) !== "pilot.db") return [];
  const dir = dirname(isAbsolute(path) ? path : join(process.cwd(), "prisma", path));
  if (basename(dir) !== "isolated") return [];
  const file = join(dir, "archive.db");
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.mode & 0o277) throw Error("历史索引权限不符");
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
  const db = new DatabaseSync(file, {readOnly:true});
  try {
    const entries = db.prepare("SELECT id, name, candidateCode, project, phone, university, cohort, stage, exams, opinions FROM ArchiveEntry ORDER BY rowid")
      .all() as (ArchiveRow & { phone: string })[];
    // Filter before project totals, HR search and duplicate grouping. The read-only
    // source is retained so a later reconciliation can use the original evidence.
    return entries.filter(row => !needsReview(row));
  } finally {
    db.close();
  }
}
