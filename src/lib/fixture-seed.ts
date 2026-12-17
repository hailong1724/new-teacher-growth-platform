import { Prisma } from "@prisma/client";
import { lstatSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, normalize } from "node:path";

function refuse(): never {
  throw new Error("拒绝写入：仅支持 dashboard-flow 新建的空白临时测试库。");
}

// dashboard-flow creates a private directory and a new file with wx/0600.
// The restore drill nests the source there, with TMPDIR set to its sibling tmp/.
export function fixtureSeedUrl(url: string | undefined): string {
  if (process.env.NODE_ENV === "production" || !url?.startsWith("file:")) refuse();
  const file = url.slice(5);
  if (!isAbsolute(file) || normalize(file) !== file || /[?#%\\\0]/.test(file) || basename(file) !== "fixture.db") refuse();
  const dir = dirname(file);
  const restoring = basename(dir) === "source";
  const root = restoring ? dirname(dir) : dir;
  if (!/^teacher-dashboard-[A-Za-z0-9]{6}$/.test(basename(root))) refuse();
  if (restoring) {
    if (tmpdir() !== join(root, "tmp") || dirname(root) !== join(process.cwd(), "tmp") ||
        !/^kt-restore-drill-[A-Za-z0-9]{6}$/.test(basename(process.cwd()))) refuse();
  } else if (dirname(root) !== tmpdir()) refuse();

  const parent = realpathSync(dirname(root));
  const expected = join(parent, basename(root), restoring ? "source" : "", "fixture.db");
  if (realpathSync(file) !== expected) refuse();
  for (const path of new Set([root, dir, file])) {
    const stat = lstatSync(path);
    if (stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) refuse();
    if (path === file ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory()) refuse();
  }
  return "file:" + expected;
}

// Inspect the exact Prisma schema, then load the fixture in the same transaction.
// Never erase or merge with existing data, even in a matching temporary directory.
export async function requireEmptyFixture(tx: Prisma.TransactionClient) {
  const objects = await tx.$queryRaw<{ name: string; type: string }[]>`
    SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view', 'trigger')
    AND name NOT GLOB 'sqlite_*'
  `;
  const tables = Object.values(Prisma.ModelName);
  if (objects.length !== tables.length ||
      tables.some(table => !objects.some(o => o.type === "table" && o.name === table))) refuse();
  for (const table of tables) {
    // Identifiers only from generated Prisma model constants; never interpolate database input.
    const name = Prisma.raw('"' + table + '"');
    if ((await tx.$queryRaw<unknown[]>`SELECT 1 FROM ${name} LIMIT 1`).length) refuse();
  }
}
