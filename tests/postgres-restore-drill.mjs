/** Synthetic only. Run with the built release directory and local PostgreSQL bin directory.
 * No existing data directory, credentials, endpoint or .env is accepted.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { once } from "node:events";
import { cpSync, copyFileSync, readFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { basename, dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pdf, stopFixture } from "./restore-drill.mjs";

assert.equal(process.argv.length, 4, "Expected built release directory and PostgreSQL bin directory");
const release = realpathSync(process.argv[2]), bin = realpathSync(process.argv[3]);
const schema = join(release, "prisma/postgresql/schema.prisma");
assert.ok(!readdirSync(release).some(f => f.startsWith(".env")));
assert.ok(existsSync(join(release,".next/standalone/server.js")), "Build the clean standalone release first");
assert.ok(existsSync(join(release,"node_modules/@prisma/client/package.json")), "Use the release client");
const { PrismaClient } = createRequire(join(release, "package.json"))("@prisma/client");
const root = mkdtempSync(join(realpathSync("/tmp"), "kt-pg-test-"));
const app = join(root, "app"), control = join(bin, "pg_ctl");
const env = {
  PATH:[dirname(process.execPath),bin,"/usr/bin","/bin"].join(":"), HOME:root, TMPDIR:root,
  NEXT_TELEMETRY_DISABLED:"1", PRISMA_HIDE_UPDATE_MESSAGE:"1",
};
// Private Unix socket, no TCP database listener. Only the test cluster can answer this URL.
const connect = role => "postgresql://"+role+"@localhost:5432/postgres?host="+encodeURIComponent(root);
const pg = (exe, args) => execFileSync(exe, args, {cwd:root, env, stdio:"pipe", timeout:60000});
const prisma = args => execFileSync(process.execPath, [join(release,"node_modules/prisma/build/index.js"),...args],
  { cwd:root, env:{...env,DATABASE_URL:connect("rehearsal")}, timeout:60000, stdio:"pipe" });
const random = () => randomBytes(32).toString("hex");
const password = random(), salt = random();
const credentials = { username:"fixture-hr", password };
const stored = ["scrypt",salt,scryptSync(password,salt,64).toString("hex")].join("$");
const bytes = pdf("postgres");
let teacherId, oldSession;

async function migrate() {
  prisma(["migrate","deploy","--schema",schema]);
  prisma(["migrate","deploy","--schema",schema]);
  prisma(["migrate","diff","--from-schema-datasource",schema,"--to-schema-datamodel",schema,"--exit-code"]);
  const db = new PrismaClient({datasourceUrl:connect("rehearsal")});
  try {
    const migrations = await db.$queryRawUnsafe('SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
    assert.deepEqual(migrations.map(row=>row.migration_name).sort(),
      readdirSync(join(dirname(schema),"migrations")).filter(name=>/^\d{14}_/.test(name)).sort());
    assert.equal(await db.user.count(),0);
    assert.equal(await db.teacherProfile.count(),0);
    const tables = await db.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'");
    console.log("PostgreSQL application tables:",tables.length);
    await db.$executeRawUnsafe("CREATE ROLE kt_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE");
    await db.$executeRawUnsafe("GRANT USAGE ON SCHEMA public TO kt_app");
    await db.$executeRawUnsafe("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO kt_app");
    await db.$executeRawUnsafe('REVOKE ALL ON "_prisma_migrations" FROM kt_app');
    await db.$executeRawUnsafe("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO kt_app");
    await db.user.create({data:{username:credentials.username, password:stored, role:"hr_lead", name:"演练人力"}});
    console.log("PASS empty database, migrations", migrations.length, "repeat deploy, schema comparison and separate app role");
  } finally { await db.$disconnect(); }
}

async function exercise(dir, restored) {
  const probe = createServer().listen(0,"127.0.0.1");
  await once(probe,"listening");
  const port = String(probe.address().port);
  await new Promise(resolve => probe.close(resolve));
  const base = "http://127.0.0.1:"+port;
  const server = spawn(process.execPath,["start-production.mjs"], {
    cwd:app, env:{...env, PORT:port,HOSTNAME:"127.0.0.1",NODE_ENV:"production",
      SESSION_SECRET:random(), DATABASE_URL:connect("kt_app"), STORAGE_LOCAL_DIR:join(dir,"uploads")},
    stdio:["ignore","ignore","inherit"],
  });
  const request = async (path,status,session,body,method=body?"POST":"GET") => {
    const form = body instanceof FormData;
    const res = await fetch(base+path,{method,redirect:"error",signal:AbortSignal.timeout(10000),
      headers:{...(session?{cookie:session}:{}),...(body&&!form?{"Content-Type":"application/json"}:{})},
      body:form?body:JSON.stringify(body)});
    assert.equal(res.status,status,method+" "+path+" returned "+res.status);
    return res;
  };
  try {
    for (let i=0;i<100;i++) {
      assert.equal(server.exitCode,null,"release server stopped");
      if (await fetch(base+"/api/auth/me",{signal:AbortSignal.timeout(2000)}).catch(()=>null)) break;
      await delay(100);
    }
    assert.match((await request("/icon.svg",200)).headers.get("content-type"),/image\/svg/);
    const anonymous = await (await request("/api/auth/me",200,oldSession)).json();
    assert.deepEqual(anonymous.demoAccounts,[]);
    assert.equal(anonymous.user,null);
    const login = await request("/api/auth/login",200,null,credentials);
    const session = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(session);
    assert.equal((await (await request("/api/auth/me",200,session)).json()).user.role,"hr_lead");
    if (!restored) {
      oldSession=session;
      const created=await (await request("/api/teachers",201,session,{
        name:"演练档案",candidateCode:"FY27Q1-TEST",project:"双语故事",graduationYear:2025,
      })).json();
      teacherId=created.teacher.id;
      const form=new FormData();
      form.set("teacherId",teacherId);
      form.set("kind","interview");
      form.set("file",new Blob([bytes],{type:"application/pdf"}),"test.pdf");
      const item=await (await request("/api/files/upload",201,session,form)).json();
      await request("/api/teachers/"+teacherId,200,session,
        {action:"update_assessment",interviewPdfKey:item.key,interviewPdfName:item.name},"PATCH");
    }
    const summary=await (await request("/api/analytics/hiring-portrait?batch=FY27Q1",200,session)).json();
    assert.equal(summary.sampleSummary.totalTeachers,1);
    assert.equal(summary.sampleSummary.onboardedCount,0);
    const file="/api/files?teacherId="+teacherId+"&kind=interview";
    await request(file,401);
    assert.deepEqual(Buffer.from(await (await request(file,200,session)).arrayBuffer()),bytes);
    console.log("PASS",restored?"restored with rotated session key, prior session rejected,":"source",
      "login, batch, access and exact attachment bytes");
  } finally { await stopFixture(server); }
}

async function run(dir,restored) {
  const data = join(dir,"cluster");
  if (!restored) {
    mkdirSync(dir, {mode:0o700});
    mkdirSync(join(dir,"uploads"));
    pg(join(bin,"initdb"),["-D",data,"-U","rehearsal","--auth-local=trust","--auth-host=reject","--encoding=UTF8","--locale=C"]);
  }
  try {
    pg(control,["-D",data,"-w","-l",join(root,"server.log"),"-o","-c listen_addresses='' -k "+root,"start"]);
  } catch (error) {
    if (existsSync(join(root,"server.log"))) {
      console.error(readFileSync(join(root,"server.log"),"utf8").split("\n").filter(s=>/FATAL|DETAIL/.test(s)).slice(-3));
    }
    throw error;
  }
  try {
    if (!restored) await migrate();
    await exercise(dir,restored);
  } finally {
    pg(control,["-D",data,"-w","-m","fast","stop"]);
  }
}

const source=join(root,"source"),target=join(root,"target");
try {
  cpSync(join(release,".next/standalone"),app,{recursive:true,verbatimSymlinks:true});
  cpSync(join(release,".next/static"),join(app,".next/static"),{recursive:true});
  copyFileSync(join(release,"scripts/start-production.mjs"),join(app,"start-production.mjs"));
  for (const path of readdirSync(app,{recursive:true})) {
    assert.ok(!/(^|\/)(\.env[^/]*|seed\.ts|uploads|[^/]+\.(db|sqlite|pdf|pem|key|log))$/i.test(path),"unexpected release file: "+path);
  }
  await run(source,false);
  // cpSync creates new directories using the process umask. Keep the restored cluster private.
  const mask = process.umask(0o077);
  try {
    cpSync(source,target,{recursive:true,errorOnExist:true,force:false});
  } finally { process.umask(mask); }
  await run(target,true);
} finally {
  // Never remove a cluster whose shutdown could not be confirmed.
  if (basename(root).startsWith("kt-pg-test-") && ![source,target].some(dir=>existsSync(join(dir,"cluster/postmaster.pid"))))
    rmSync(root,{recursive:true,force:true});
}
