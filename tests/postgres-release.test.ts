import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { prepareContext, postgresSchema } from "../scripts/prepare-postgres-release.mjs";

const schema = `generator client {
  provider = "prisma-client-js"
}
datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}
model Demo {
  id Int @id
}
`;
const rootFiles = [".dockerignore", "Dockerfile", "package.json", "package-lock.json",
  "next.config.ts", "next-env.d.ts", "postcss.config.mjs", "tsconfig.json", "scripts/start-production.mjs"];

function temp(run: (root: string) => void) {
  const outer = mkdtempSync(join(tmpdir(), "kt-release-test-"));
  try {
    const root = join(outer, "fixture");
    mkdirSync(root);
    function write(path: string, text: string) {
      const dest = join(root, path);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, text);
    }
    for (const f of rootFiles) write(f, f.endsWith(".json") ? '{"packages":{}}' : "// synthetic\n");
    write("prisma/schema.prisma", schema);
    write("prisma/postgresql/migrations/migration_lock.toml", 'provider = "postgresql"\n');
    write("prisma/postgresql/migrations/20261215000100_init/migration.sql", 'CREATE TABLE "Demo" ("id" INTEGER PRIMARY KEY);\n');
    write("src/example.ts", "export const value = 1;\n");
    run(root);
  } finally {
    rmSync(outer, { recursive: true, force: true });
  }
}

test("生成 PostgreSQL schema，不改 SQLite 数据模型、默认连接或原文件", () => {
  assert.equal(postgresSchema(schema), schema.replace('provider = "sqlite"', 'provider = "postgresql"'));
  const canonical = readFileSync("prisma/schema.prisma", "utf8");
  assert.throws(() => postgresSchema(postgresSchema(canonical)), /canonical SQLite/);
  assert.equal(postgresSchema(canonical).replace('provider = "postgresql"', 'provider = "sqlite"'), canonical);
});

test("发布上下文用白名单，开发库、旧部署、环境配置、日志和附件都不复制", () => temp(root => {
  const blocked = [".env.production", "prisma/dev.db", "prisma/seed.ts", "data/uploads/secret.pdf",
    ".deploy/cloudrun/Dockerfile", ".deploy-backups/synthetic.db", "src/.env", "src/error.log",
    "src/random.svg", "src/secret.pdf", "src/data/pretend.ts"];
  for (const f of blocked) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), "synthetic test marker");
  }
  mkdirSync(join(root,"src/app"),{recursive:true});
  writeFileSync(join(root,"src/app/icon.svg"),"<svg></svg>");
  const artifact = prepareContext(root, join(dirname(root), "prepared"));
  for (const f of blocked) {
    assert.ok(existsSync(join(root, f)));
    assert.ok(!existsSync(join(artifact, f)), f);
  }
  assert.deepEqual(readdirSync(join(artifact, "src")).sort(), ["app", "example.ts"]);
  assert.equal(readFileSync(join(artifact,"src/app/icon.svg"),"utf8"),"<svg></svg>");
  assert.equal(readFileSync(join(root, "prisma/schema.prisma"), "utf8"), schema);
  assert.equal(readFileSync(join(artifact, "prisma/postgresql/schema.prisma"), "utf8"), postgresSchema(schema));
  assert.throws(() => prepareContext(root, join(root, "not-a-release")), /outside the repository/);
  assert.throws(() => prepareContext(root, artifact), /EEXIST/);
}));

test("不跟随源代码链接，不把疑似密钥或外部下载地址混入发布上下文", () => temp(root => {
  const outer = dirname(root), external = join(outer, "external.txt");
  writeFileSync(external, "synthetic outside file");
  const link = join(root, "src", "linked.ts");
  symlinkSync(external, link);
  assert.throws(() => prepareContext(root, join(outer, "link-target")), /link in release source/);
  rmSync(link);
  writeFileSync(join(root, "src", "fake-secret.ts"), 'export const sample = "sk-'+"0".repeat(25)+'";');
  assert.throws(() => prepareContext(root, join(outer, "secret-target")), /potential secret marker/);
  writeFileSync(join(root, "package-lock.json"),
    JSON.stringify({packages:{"node_modules/synthetic":{resolved:"https://example.invalid/package.tgz"}}}));
  assert.throws(() => prepareContext(root, join(outer, "registry-target")), /public npm lockfile registry/);
}));

test("发布入口在启动或连库前拒绝 SQLite、缺少密钥和相对附件目录", () => {
  const invoke = (env: Record<string,string>, rule: RegExp) => {
    const r = spawnSync(process.execPath, ["scripts/start-production.mjs"], {env:{NODE_ENV:"test", ...env},encoding:"utf8"});
    assert.notEqual(r.status,0);
    assert.match(r.stderr,rule);
  };
  invoke({DATABASE_URL:"file:./real-is-not-used.db"},/runtime PostgreSQL DATABASE_URL/);
  const fake = {DATABASE_URL:"postgresql://unused@127.0.0.1:1/not-opened"};
  invoke(fake,/SESSION_SECRET/);
  invoke({...fake,SESSION_SECRET:"a".repeat(32),STORAGE_LOCAL_DIR:"./data"},/absolute/);
  invoke({...fake,SESSION_SECRET:"a".repeat(32),STORAGE_PROVIDER:"cos",STORAGE_LOCAL_DIR:"/unused"},/only local/);
});

test("独立发布入口只允许显式核验的公司登录，检查附件目录并关闭演示账号展示", () => temp(root => {
  writeFileSync(join(root, "start-production.mjs"), readFileSync("scripts/start-production.mjs"));
  writeFileSync(join(root, "server.js"), 'console.log(process.env.ENABLE_DEMO_ACCOUNTS, process.env.SSO_ENABLED)');
  const invoke = (extra: Record<string,string | undefined>) => spawnSync(process.execPath, ["start-production.mjs"], {
    cwd:root, encoding:"utf8", env:{ NODE_ENV:"test",
      DATABASE_URL:"postgresql://unused@127.0.0.1:1/test", SESSION_SECRET:"a".repeat(36),
      STORAGE_LOCAL_DIR:root, ENABLE_DEMO_ACCOUNTS:"true", ...extra,
    },
  });
  const regular = invoke({});
  assert.equal(regular.status,0);
  assert.equal(regular.stdout.trim(),"false false");
  // This checks the startup flags only. staffGateway verifies the key and issuer in the app.
  for (const mode of ["prepare","verified"]) {
    const enabled = String(mode === "verified");
    const result = invoke({ STAFF_IDENTITY_MODE:mode, SSO_ENABLED:enabled,
      STAFF_IDENTITY_ISSUER:"https://fixture.invalid", STAFF_IDENTITY_AUDIENCE:"fixture",
      STAFF_IDENTITY_PUBLIC_KEY:"synthetic placeholder" });
    assert.equal(result.status,0);
    assert.equal(result.stdout.trim(),"false "+enabled);
  }
  for (const extra of [
    {SSO_ENABLED:"true"}, {SSO_ENABLED:"False"}, {SSO_ENABLED:"true", STAFF_IDENTITY_MODE:"prepare"},
    {SSO_ENABLED:"false",STAFF_IDENTITY_MODE:"verified"}, {SSO_ENABLED:"true",STAFF_IDENTITY_MODE:"verified"},
  ]) {
    const result=invoke(extra);
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/staff identity/);
  }
  for (const dir of [join(root,"missing"),join(root,"server.js"),root+" "]) {
    const result=invoke({STORAGE_LOCAL_DIR:dir});
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/STORAGE_LOCAL_DIR/);
    assert.equal(result.stdout,"");
  }
}));
