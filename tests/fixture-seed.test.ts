import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, linkSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import { fixtureSeedUrl, requireEmptyFixture } from "../src/lib/fixture-seed";

function fixture(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "teacher-dashboard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, file: join(dir, "fixture.db") };
}

test("示例数据：未指定、普通数据库、其他协议及含参数的地址都拒绝", t => {
  const { file } = fixture(t);
  writeFileSync(file, "", { flag: "wx", mode: 0o600 });
  const url = "file:" + file;
  for (const value of [undefined, "", "file:./dev.db", "file:/tmp/dev.db", "postgresql://localhost/demo",
    url + "?mode=rwc", url + "#x", url.replace("/fixture.db", "/./fixture.db"), url.replace("fixture.db", "db.db")]) {
    assert.throws(() => fixtureSeedUrl(value), /拒绝写入/);
  }
  assert.equal(fixtureSeedUrl(url), "file:" + realpathSync(file));
});

test("示例数据：拒绝符号链接、硬链接和权限过宽的文件", t => {
  const { dir, file } = fixture(t);
  const other = join(dir, "unrelated.db");
  writeFileSync(other, "", { flag: "wx", mode: 0o600 });
  symlinkSync(other, file);
  const check = () => fixtureSeedUrl("file:" + file);
  assert.throws(check, /拒绝写入/);
  rmSync(file);
  linkSync(other, file);
  assert.throws(check, /拒绝写入/);
  rmSync(other);
  chmodSync(file, 0o644);
  assert.throws(check, /拒绝写入/);
});

test("示例数据：未知库、表不齐及任意一张表已有数据都拒绝", async t => {
  const { file } = fixture(t);
  writeFileSync(file, "", { flag: "wx", mode: 0o600 });
  const db = new PrismaClient({ datasourceUrl: fixtureSeedUrl("file:" + file) });
  try {
    const check = () => db.$transaction(requireEmptyFixture);
    await assert.rejects(check, /拒绝写入/);
    const tables = Object.values(Prisma.ModelName);
    for (const table of tables) {
      const name = Prisma.raw('"' + table + '"');
      await db.$executeRaw`CREATE TABLE ${name} (id INTEGER PRIMARY KEY)`;
    }
    await check();
    const last = Prisma.raw('"' + tables[tables.length - 1] + '"');
    await db.$executeRaw`INSERT INTO ${last} VALUES(7)`;
    await assert.rejects(check, /拒绝写入/);
    assert.equal((await db.$queryRaw<unknown[]>`SELECT 1 FROM ${last} WHERE id = 7`).length, 1);
  } finally {
    await db.$disconnect();
  }
});
