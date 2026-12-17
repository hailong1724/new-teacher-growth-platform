import { createHash, randomUUID } from "node:crypto";

export function rbacRevision(raw: string | null): string {
  if (raw === null) return "uninitialized";
  try {
    const revision = JSON.parse(raw)?._revision;
    if (typeof revision === "string" && /^[a-f0-9-]{36}$/.test(revision)) return revision;
  } catch {
    // Existing malformed rows can still be opened and deliberately repaired.
  }
  return "legacy:" + createHash("sha256").update(raw).digest("hex");
}

export function encodeRbacMatrix(matrix: Record<string, unknown>): { raw: string; revision: string } {
  const revision = randomUUID();
  return { raw: JSON.stringify({ ...matrix, _revision: revision }), revision };
}
