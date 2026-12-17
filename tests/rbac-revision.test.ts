import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeRbacMatrix, rbacRevision } from "../src/lib/rbac-revision";
import { parseRolePermissions } from "../src/lib/rbac";

test("legacy and absent permission states get distinct stable read tokens", () => {
  assert.equal(rbacRevision(null), "uninitialized");
  assert.notEqual(rbacRevision("{}"), rbacRevision(null));
  assert.equal(rbacRevision("{}"), rbacRevision("{}"));
  assert.notEqual(rbacRevision("{}"), rbacRevision('{"trainer":[]}'));
  assert.match(rbacRevision("invalid"), /^legacy:/);
});

test("repeated identical rules receive new revisions without changing permissions or locks", () => {
  const matrix = parseRolePermissions(null);
  const a = encodeRbacMatrix(matrix);
  const b = encodeRbacMatrix(matrix);
  assert.notEqual(a.revision, b.revision);
  assert.equal(rbacRevision(a.raw), a.revision);
  assert.equal(rbacRevision(b.raw), b.revision);
  assert.deepEqual(parseRolePermissions(a.raw), matrix);
  assert.deepEqual(parseRolePermissions(b.raw), matrix);
});
