// Copy an explicit release context. Never use git archive or copy the working directory wholesale.
import assert from "node:assert/strict";
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export function postgresSchema(sqlite) {
  const provider = /^(\s*datasource\s+db\s+\{\s*provider\s*=\s*)"sqlite"/m;
  assert.match(sqlite, provider, "release expects the canonical SQLite schema with env(DATABASE_URL)");
  assert.match(sqlite, /url\s*=\s*env\("DATABASE_URL"\)/);
  return sqlite.replace(provider, '$1"postgresql"');
}

const configFiles = [
  ".dockerignore", "Dockerfile", "package.json", "package-lock.json",
  "next.config.ts", "next-env.d.ts", "postcss.config.mjs", "tsconfig.json",
  "scripts/start-production.mjs",
];
const sourceCode = /\.(ts|tsx|js|css)$/;
const publicAsset = /\.(webp|png|svg|jpe?g|ico)$/i;
const secretMarker = /(?:sk-[A-Za-z0-9_-]{24,}|gh[pousr]_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----)/;

function regular(root, name) {
  const file = join(root, name);
  assert.equal(realpathSync(file), file, "release input must not link outside its named location: " + name);
  assert.ok(lstatSync(file).isFile(), "release input must be a regular file: " + name);
  return file;
}

export function prepareContext(repository, destination) {
  const root = realpathSync(repository);
  const dest = join(realpathSync(dirname(resolve(destination))), basename(destination));
  const rel = relative(root, dest);
  assert.ok(rel.startsWith(".."+sep) || isAbsolute(rel), "choose a new directory outside the repository");
  mkdirSync(dest, { mode: 0o700 });

  const copy = name => {
    const file = regular(root, name);
    assert.ok(!secretMarker.test(readFileSync(file, "utf8")), "potential secret marker in release input: " + name);
    const to = join(dest, name);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(file, to);
  };
  const allSources = directory => {
    const rootSource = join(root, directory);
    assert.equal(realpathSync(rootSource), rootSource, "source directory must not be a link");
    for (const entry of readdirSync(rootSource, { withFileTypes: true })) {
      const name = join(directory, entry.name);
      if (entry.name.startsWith(".") || /^(?:uploads|data|backups)$/i.test(entry.name)) continue;
      assert.ok(!entry.isSymbolicLink(), "link in release source: " + name);
      if (entry.isDirectory()) allSources(name);
      else if (entry.isFile() && (sourceCode.test(entry.name) || name === join("src","app","icon.svg"))) copy(name);
    }
  };
  for (const name of configFiles) copy(name);
  const lock = JSON.parse(readFileSync(regular(root, "package-lock.json"), "utf8"));
  assert.ok(Object.values(lock.packages).every(p => !p.resolved || new URL(p.resolved).origin === "https://registry.npmjs.org"),
    "only the public npm lockfile registry may be used for this build");
  const allPublic = directory => {
    const rootPublic = join(root, directory);
    let entries;
    try { entries = readdirSync(rootPublic, { withFileTypes: true }); } catch { return; }
    assert.equal(realpathSync(rootPublic), rootPublic, "public directory must not be a link");
    for (const entry of entries) {
      const name = join(directory, entry.name);
      if (entry.name.startsWith(".")) continue;
      assert.ok(!entry.isSymbolicLink(), "link in release public assets: " + name);
      if (entry.isDirectory()) allPublic(name);
      else if (entry.isFile() && publicAsset.test(entry.name)) {
        const file = regular(root, name);
        const to = join(dest, name);
        mkdirSync(dirname(to), { recursive: true });
        copyFileSync(file, to);
      }
    }
  };
  allSources("src");
  allPublic("public");
  const migrations = "prisma/postgresql/migrations";
  assert.equal(realpathSync(join(root, migrations)), join(root, migrations));
  copy(join(migrations, "migration_lock.toml"));
  let count = 0;
  for (const entry of readdirSync(join(root, migrations), { withFileTypes: true })) {
    if (entry.isFile() && entry.name === "migration_lock.toml") continue;
    assert.ok(entry.isDirectory() && /^\d{14}_[a-z0-9_]+$/.test(entry.name), "unexpected migration folder");
    copy(join(migrations, entry.name, "migration.sql"));
    count++;
  }
  assert.ok(count > 0 && /provider\s*=\s*"postgresql"/.test(readFileSync(join(dest, migrations, "migration_lock.toml"), "utf8")));
  writeFileSync(join(dest, "prisma/postgresql/schema.prisma"),
    postgresSchema(readFileSync(regular(root, "prisma/schema.prisma"), "utf8")), { flag: "wx" });
  return dest;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error("Usage: node scripts/prepare-postgres-release.mjs <new-dir-outside-repo>");
  const context = prepareContext(fileURLToPath(new URL("..", import.meta.url)), process.argv[2]);
  console.log("PostgreSQL release context:", context);
}
