// Only a synthetic SQLite/local-PDF drill. This script accepts no connection URLs, backup paths or credentials.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  constants, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const json = value => JSON.stringify(value);
const sqlite = (db, sql, readOnly = true, mode = "") =>
  execFileSync("sqlite3", ["-batch", "-bail", ...(readOnly ? ["-readonly"] : []), ...(mode ? [mode] : []), db, sql],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }).trim();

function inside(root, path) {
  const rel = relative(root, path);
  assert.ok(rel && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel), "path outside synthetic workspace");
  return path;
}

function plainTree(root) {
  const list = [];
  for (const file of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, file.name);
    assert.ok(file.isDirectory() || file.isFile(), "synthetic tree must not contain links or devices");
    list.push(...(file.isDirectory() ? plainTree(path) : [path]));
  }
  return list.sort();
}

function fixtureEnv(root) {
  const home = join(root, "home"), tmp = join(root, "tmp");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  mkdirSync(tmp, { recursive: true, mode: 0o700 });
  // Never pass through dotenv values, local key files, enterprise headers or proxy configuration.
  return {
    HOME: home, TMPDIR: tmp, PATH: [dirname(process.execPath), "/usr/bin", "/bin", "/usr/sbin"].join(":"),
    NEXT_TELEMETRY_DISABLED: "1", SSO_ENABLED: "false", ENABLE_DEMO_ACCOUNTS: "false",
    MENSHEN_API_KEY: "", MENSHEN_KEY_FILE: "", STORAGE_PROVIDER: "local",
  };
}

// Used only in clean app/fixture subprocesses. The synthetic server may use loopback, not remote integrations.
const loopbackGuard = String.raw`
const { Socket } = require("node:net");
const connect = Socket.prototype.connect;
Socket.prototype.connect = function(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const { path, host, hostname } = typeof first === "object" && first !== null
    ? first : { path: typeof first === "string" && !/^\d+$/.test(first) ? first : undefined,
                host: typeof args[1] === "string" ? args[1] : undefined };
  if (path || !["127.0.0.1", "::1", "localhost", undefined].includes(host || hostname)) {
    throw new Error("Synthetic restore only permits loopback TCP");
  }
  return connect.apply(this, args);
};
`;

function sandboxEntry() {
  const dir = realpathSync(process.cwd());
  assert.ok(basename(dir).startsWith("kt-restore-drill-"), "run node tests/restore-drill.mjs, not the internal flag");
  assert.equal(readFileSync(join(dir, ".synthetic-restore-drill"), "utf8"), "SQLite synthetic only\n");
  assert.ok(!readdirSync(dir).some(name => name.startsWith(".env")), "dotenv files are not allowed");
  return dir;
}

function instance(root, name) {
  const path = inside(root, join(root, name));
  mkdirSync(path, { mode: 0o700 });
  const uploads = join(path, "uploads");
  mkdirSync(uploads, { mode: 0o700 });
  return { path, uploads, db: join(path, "fixture.db"), app: join(path, "app") };
}

function copyRuntime(cleanWorkspace, target) {
  mkdirSync(target.app, { mode: 0o700 });
  cpSync(join(cleanWorkspace, ".next"), join(target.app, ".next"), {
    recursive: true, filter: p => p !== join(cleanWorkspace, ".next", "cache"),
  });
  copyFileSync(join(cleanWorkspace, "package.json"), join(target.app, "package.json"));
  copyFileSync(join(cleanWorkspace, "next.config.ts"), join(target.app, "next.config.ts"));
  symlinkSync(join(cleanWorkspace, "node_modules"), join(target.app, "node_modules"));
}

export function createDrill(root) {
  const work = sandboxEntry();
  inside(work, realpathSync(root));
  assert.deepEqual(readdirSync(root), []);
  const source = instance(root, "source"), target = instance(root, "target"), backup = instance(root, "backup");
  const simple = fixtureEnv(root);
  const envFor = location => ({
    ...simple, DATABASE_URL: "file:" + inside(root, location.db),
    SESSION_SECRET: randomBytes(32).toString("hex"), STORAGE_LOCAL_DIR: inside(root, location.uploads),
  });
  const from = envFor(source), to = envFor(target);
  assert.notEqual(from.SESSION_SECRET, to.SESSION_SECRET);
  for (const loc of [source, target]) copyRuntime(work, loc);
  return { work, source, target, backup, from, to, manifest: null };
}

export async function startFixture(env, cwd = process.cwd(), guard) {
  const portProbe = createServer().listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  const { port } = portProbe.address();
  await new Promise((done, fail) => portProbe.close(err => err ? fail(err) : done()));
  const base = "http://127.0.0.1:" + port;
  const cli = guard ? [process.execPath, ["--require", guard, join(cwd, "node_modules/next/dist/bin/next")]] :
    ["node_modules/.bin/next", []];
  const child = spawn(cli[0], [...cli[1], "start", "-H", "127.0.0.1", "-p", String(port)],
    { cwd, env, stdio: "inherit" });
  try {
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null || child.signalCode !== null) break;
      if (await fetch(base + "/login", { signal: AbortSignal.timeout(750) }).then(r => r.ok, () => false)) {
        return { child, base };
      }
      await delay(125);
    }
    throw new Error("synthetic application not ready");
  } catch (err) {
    await stopFixture(child);
    throw err;
  }
}

export async function stopFixture(child) {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exit = once(child, "exit");
    child.kill();
    await exit;
  }
}

async function login(base, username, password = "123456", status = 200) {
  const res = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: json({ username, password }),
  });
  assert.equal(res.status, status, "synthetic password login");
  return res.headers.get("set-cookie")?.split(";")[0];
}

async function role(base, cookie) {
  const res = await fetch(base + "/api/auth/me", { headers: { cookie } });
  assert.ok(res.ok);
  const result = await res.json();
  assert.deepEqual(result.demoAccounts, []);
  return result.user?.role ?? null;
}

export function pdf(tag) {
  const stream = "BT /F1 18 Tf 30 130 Td (KT synthetic restore " + tag + ") Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 180] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = Buffer.byteLength(out);
    out += (i + 1) + " 0 obj\n" + object + "\nendobj\n";
    return offset;
  });
  const xref = Buffer.byteLength(out), entries = offsets.map(n => String(n).padStart(10, "0") + " 00000 n \n");
  return Buffer.from(out + "xref\n0 6\n0000000000 65535 f \n" + entries.join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
}

async function preview(base, item, cookie, status = 200, download = false) {
  const params = new URLSearchParams({ teacherId: item.teacherId, kind: item.kind, download: download ? "1" : "0" });
  const res = await fetch(base + "/api/files?" + params, { headers: cookie ? { cookie } : {} });
  assert.equal(res.status, status);
  if (status !== 200) return;
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.match(res.headers.get("cache-control"), /private, no-store/);
  assert.ok(res.headers.get("content-disposition").startsWith(download ? "attachment;" : "inline;"));
  assert.equal(hash(Buffer.from(await res.arrayBuffer())), item.sha256);
}

export async function prepareSource(drill, base, db) {
  drill.sourceBase = base;
  const before = await db.systemConfig.findUniqueOrThrow({ where: { id: "default" } });
  assert.equal(before.webhookEnabled, false);
  assert.equal(before.webhookUrl, "");
  const hr = await login(base, "wangxinrui");
  const inScope = await db.teacherProfile.findFirstOrThrow({ where: { project: "双语故事" } });
  const outScope = await db.teacherProfile.findFirstOrThrow({ where: { project: "科学素养" } });
  const samples = [[inScope.id, "gpi"], [inScope.id, "interview"], [outScope.id, "gpi"]];
  const refs = [];
  for (const [index, [teacherId, kind]] of samples.entries()) {
    const bytes = pdf(String(index + 1));
    const form = new FormData();
    form.set("file", new Blob([bytes], { type: "application/pdf" }), "synthetic-" + (index + 1) + ".pdf");
    form.set("kind", kind);
    form.set("teacherId", teacherId);
    const upload = await fetch(base + "/api/files/upload", { method: "POST", headers: { cookie: hr }, body: form });
    assert.equal(upload.status, 201);
    const stored = await upload.json();
    const attach = await fetch(base + "/api/teachers/" + teacherId, { method: "PATCH",
      headers: { cookie: hr, "Content-Type": "application/json" },
      body: json({ action: "update_assessment", [kind + "PdfKey"]: stored.key, [kind + "PdfName"]: stored.name }),
    });
    assert.equal(attach.status, 200);
    const ref = { teacherId, kind, key: stored.key, sha256: hash(bytes) };
    await preview(base, ref, hr);
    refs.push(ref);
  }
  drill.samples = refs;
  drill.oldCookie = hr; // In memory only. Never place the source session key or cookies in the backup.
  console.log("RESTORE source: uploaded, bound and read 3 synthetic PDFs");
}

function manifestOf(location) {
  assert.equal(sqlite(location.db, "PRAGMA integrity_check;"), "ok");
  assert.equal(sqlite(location.db, "PRAGMA foreign_key_check;"), "");
  const tableNames = sqlite(location.db,
    "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;").split("\n");
  assert.ok(tableNames.length > 20 && tableNames.every(t => /^[A-Za-z_][A-Za-z_0-9]*$/.test(t)));
  const tables = Object.fromEntries(tableNames.map(table => [table, {
    count: Number(sqlite(location.db, 'SELECT COUNT(*) FROM "' + table + '";')),
    hash: hash(sqlite(location.db, 'SELECT * FROM "' + table + '" ORDER BY rowid;', true, "-quote")),
  }]));
  const files = plainTree(location.uploads).map(path => {
    const bytes = readFileSync(path);
    return { key: relative(location.uploads, path).split(sep).join("/"), bytes: bytes.length, sha256: hash(bytes) };
  });
  const refs = JSON.parse(sqlite(location.db, [
    'SELECT teacherId, \'gpi\' AS kind, gpiPdfKey AS key FROM AssessmentRecord WHERE gpiPdfKey <> \'\'',
    'UNION ALL SELECT teacherId, \'interview\' AS kind, interviewPdfKey AS key FROM AssessmentRecord WHERE interviewPdfKey <> \'\'',
    "ORDER BY teacherId, kind, key;",
  ].join("\n"), true, "-json") || "[]");
  for (const ref of refs) assert.ok(files.some(f => f.key === ref.key), "referenced synthetic PDF missing");
  return { tables, files, refs };
}

function copyUploads(from, to) {
  for (const p of plainTree(from.uploads)) {
    const dest = inside(to.uploads, join(to.uploads, relative(from.uploads, p)));
    mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
    copyFileSync(p, dest, constants.COPYFILE_EXCL);
  }
}

function verifyBundle(backup, manifest) {
  const actual = manifestOf(backup);
  assert.deepEqual(actual.refs, manifest.refs, "backup attachment references differ");
  assert.deepEqual(actual.files, manifest.files, "backup attachment bytes or keys differ");
  assert.deepEqual(actual.tables, manifest.tables, "backup SQLite rows differ");
}

function restoreInto(drill, target) {
  const manifest = JSON.parse(readFileSync(join(drill.backup.path, "manifest.json"), "utf8"));
  verifyBundle(drill.backup, manifest);
  assert.ok(!existsSync(target.db), "refusing to overwrite a database");
  assert.deepEqual(readdirSync(target.uploads), [], "refusing to overwrite uploads");
  mkdirSync(dirname(target.db), { recursive: true, mode: 0o700 });
  sqlite(target.db, ".restore " + json(drill.backup.db), false);
  copyUploads(drill.backup, target);
  verifyBundle(target, manifest);
}

export function takeAndRestoreSnapshot(drill) {
  const { source, target, backup } = drill;
  assert.notEqual(source.db, target.db);
  assert.notEqual(source.uploads, target.uploads);
  const t0 = performance.now();
  const manifest = manifestOf(source);
  assert.equal(manifest.refs.length, drill.samples.length);
  assert.equal(manifest.files.length, drill.samples.length);
  for (const sample of drill.samples) {
    assert.ok(manifest.refs.some(r => r.key === sample.key && r.kind === sample.kind && r.teacherId === sample.teacherId));
    assert.equal(manifest.files.find(f => f.key === sample.key)?.sha256, sample.sha256);
  }
  assert.ok(!existsSync(backup.db), "refusing to overwrite a backup");
  sqlite(source.db, ".backup " + json(backup.db));
  copyUploads(source, backup);
  writeFileSync(join(backup.path, "manifest.json"), json(manifest), { mode: 0o600, flag: "wx" });
  verifyBundle(backup, manifest);

  const broken = inside(backup.uploads, join(backup.uploads, manifest.files[0].key));
  const bytes = readFileSync(broken);
  try {
    const modified = Buffer.from(bytes);
    modified[modified.length - 1] ^= 1;
    writeFileSync(broken, modified);
    assert.throws(() => restoreInto(drill, target), /attachment bytes or keys differ/);
    assert.ok(!existsSync(target.db));
    assert.deepEqual(readdirSync(target.uploads), []);
  } finally {
    writeFileSync(broken, bytes);
  }
  const wrongKey = structuredClone(manifest);
  wrongKey.refs[0].key += "-missing";
  assert.throws(() => verifyBundle(backup, wrongKey), /attachment references differ/);
  restoreInto(drill, target);
  drill.manifest = manifest;
  const n = Object.values(manifest.tables).reduce((sum, t) => sum + t.count, 0);
  console.log("RESTORE compared", Object.keys(manifest.tables).length, "tables,", n, "rows,",
    manifest.refs.length, "PDF references and SHA-256,", Math.round(performance.now() - t0), "ms");
  console.log("RESTORE selected rows", json(Object.fromEntries(
    ["TeacherProfile","AdmissionApproval","User","ProbationReview","TeacherSupportTicket"].map(k => [k,manifest.tables[k].count]))));
  console.log("RESTORE rejected modified PDF bytes before writing target and rejected a misrecorded manifest key");
}

export async function verifyRestoredApp(drill, base) {
  assert.notEqual(base, drill.sourceBase, "restore must use a separate loopback address/port");
  assert.equal(await role(base, drill.oldCookie), null, "source cookie must not be accepted after session-key change");
  const forged = await fetch(base + "/api/auth/me", { headers: { "x-sso-user": "wangxinrui" } });
  assert.equal((await forged.json()).user, null, "SSO is disabled in the isolated drill");
  await login(base, "wangxinrui", "synthetic-incorrect-password", 401);

  const actors = [["peiweisen","director"], ["maochengyi","principal"], ["hanzhiqing","hr_specialist"],
    ["wangxinrui","hr_lead"], ["yundan","training_lead"], ["lisiqi","project_supervisor"],
    ["liujiayi","mentor"], ["linxiaoqing","new_teacher"], ["admin","sys_admin"]];
  const sessions = {};
  for (const [username, expected] of actors) {
    const cookie = await login(base, username);
    assert.equal(await role(base, cookie), expected);
    sessions[expected] = cookie;
  }
  for (const sample of drill.samples) await preview(base, sample, sessions.hr_lead, 200, true);
  const [local, , other] = drill.samples;
  await preview(base, local, sessions.project_supervisor);
  await preview(base, other, sessions.project_supervisor, 403);
  await preview(base, local, sessions.new_teacher, 403);
  await preview(base, local, sessions.sys_admin, 403);
  await preview(base, local, null, 401);

  const path = inside(drill.target.uploads, join(drill.target.uploads, local.key));
  try {
    renameSync(path, path + ".missing");
    await preview(base, local, sessions.hr_lead, 404);
  } finally {
    if (existsSync(path + ".missing")) renameSync(path + ".missing", path);
  }
  await preview(base, local, sessions.hr_lead);
  console.log("RESTORE target: 9 role logins, wrong password, source cookie/SSO rejection, PDFs/role/scope/missing checks");
}

export function verifyRollback(drill) {
  const root = dirname(drill.target.path);
  const rollback = instance(root, "rollback");
  restoreInto(drill, rollback);
  verifyBundle(drill.source, drill.manifest);
  console.log("RESTORE rollback: re-restored original manifest; business suite left source database and files unchanged");
}

function cleanCopy(from, to) {
  for (const name of ["src", "tests"]) {
    const src = join(from, name);
    assert.ok(lstatSync(src).isDirectory());
    // Read source/test files only, never fixture dumps/images/env or symlinks.
    for (const file of plainTree(src)) {
      if (!/\.(ts|tsx|css|mjs|js|json)$/.test(file) || basename(file).startsWith(".env")) continue;
      const dest = join(to, relative(from, file));
      mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
      copyFileSync(file, dest);
    }
  }
  for (const name of ["package.json","package-lock.json","tsconfig.json","next.config.ts",
    "next-env.d.ts","postcss.config.mjs","prisma/schema.prisma","prisma/seed.ts"]) {
    const file = join(from, name);
    assert.ok(lstatSync(file).isFile());
    const dest = join(to, name);
    mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
    copyFileSync(file, dest);
  }
  symlinkSync(join(from, "node_modules"), join(to, "node_modules"));
}

function run() {
  assert.equal(process.argv.length, 2, "This synthetic drill does not accept database, directory or account parameters.");
  const from = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
  const root = mkdtempSync(join(realpathSync(process.platform === "darwin" ? "/tmp" : tmpdir()), "kt-restore-drill-"));
  try {
    writeFileSync(join(root, ".synthetic-restore-drill"), "SQLite synthetic only\n", { mode: 0o600, flag: "wx" });
    cleanCopy(from, root);
    const guard = join(root, "loopback.cjs");
    writeFileSync(guard, loopbackGuard, { mode: 0o600, flag: "wx" });
    const env = { ...fixtureEnv(root), DATABASE_URL: "file:" + join(root, "build-never-seeded.db") };
    const next = join(root, "node_modules/next/dist/bin/next");
    execFileSync(process.execPath, ["--require", guard, next, "build"], { cwd: root, env, stdio: "inherit" });
    execFileSync(process.execPath, ["tests/dashboard-flow.mjs", "--restored-fixture", "--business-audit"],
      { cwd: root, env, stdio: "inherit" });
  } finally {
    assert.ok(basename(root).startsWith("kt-restore-drill-") && lstatSync(root).isDirectory());
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) run();
