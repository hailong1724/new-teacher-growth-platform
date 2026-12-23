import { accessSync, constants, statSync } from "node:fs";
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
  const { SSO_ENABLED: enabled = "false", STAFF_IDENTITY_MODE: mode } = process.env;
  // Production must not enter the legacy header-based login path.
  const passwordOnly = enabled === "false" && mode === undefined;
  const gateway = (mode === "prepare" && enabled === "false") || (mode === "verified" && enabled === "true");
  const configured = ["STAFF_IDENTITY_ISSUER", "STAFF_IDENTITY_AUDIENCE", "STAFF_IDENTITY_PUBLIC_KEY"]
    .every(name => process.env[name]?.trim());
  if (!passwordOnly && !(gateway && configured)) {
    throw new Error("Check staff identity settings. Disable SSO or configure prepare/verified with the matching SSO_ENABLED value.");
  }
  const dir = process.env.STORAGE_LOCAL_DIR ?? "";
  if (!isAbsolute(dir) || dir !== dir.trim()) {
    throw new Error("Set STORAGE_LOCAL_DIR to an absolute, separately mounted upload directory.");
  }
  try {
    if (!statSync(dir).isDirectory()) throw new Error();
    accessSync(dir, constants.R_OK | constants.W_OK | constants.X_OK);
  } catch {
    throw new Error("STORAGE_LOCAL_DIR must be an existing directory with read, write and traversal access.");
  }
}

validateRuntime();
process.env.ENABLE_DEMO_ACCOUNTS = "false";
process.env.SSO_ENABLED ??= "false";
process.env.NEXT_TELEMETRY_DISABLED = "1";
await import("./server.js");
