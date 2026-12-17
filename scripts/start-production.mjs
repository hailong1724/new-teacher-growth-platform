import { isAbsolute } from "node:path";

function validateRuntime() {
  const value = process.env.DATABASE_URL;
  let url;
  try { url = new URL(value); } catch { throw new Error("A runtime PostgreSQL DATABASE_URL is required."); }
  if (!["postgresql:", "postgres:"].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) {
    throw new Error("A runtime PostgreSQL DATABASE_URL is required.");
  }
  const key = process.env.SESSION_SECRET ?? "";
  if (key.trim() !== key || key.length < 32 || key.startsWith("ntgp-dev-")) {
    throw new Error("A non-development SESSION_SECRET of at least 32 characters is required.");
  }
  if (process.env.STORAGE_PROVIDER !== undefined && process.env.STORAGE_PROVIDER !== "local") {
    throw new Error("This image supports only local attachment storage.");
  }
  if (!isAbsolute(process.env.STORAGE_LOCAL_DIR ?? "")) {
    throw new Error("Set STORAGE_LOCAL_DIR to an absolute, separately mounted upload directory.");
  }
}

validateRuntime();
process.env.ENABLE_DEMO_ACCOUNTS = "false";
process.env.SSO_ENABLED ??= "false";
process.env.NEXT_TELEMETRY_DISABLED = "1";
await import("./server.js");
