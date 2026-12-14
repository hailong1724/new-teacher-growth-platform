import assert from "node:assert/strict";
import test from "node:test";
import { issueActivation, validActivation, pendingActivation } from "../src/lib/activation";
import { verifyPassword } from "../src/lib/security";

test("个人激活码绑定账号、仅存摘要，24 小时后及补发后失效",()=>{
  const now=Date.UTC(2026,11,14);
  const {stored,code,expiresAt}=issueActivation("one",now);
  assert.ok(!stored.includes(code));
  assert.ok(!verifyPassword(code,stored));
  assert.equal(expiresAt-now,86400000);
  assert.ok(validActivation("one",stored,code,expiresAt-1));
  assert.ok(!validActivation("one",stored,code,expiresAt));
  assert.ok(!validActivation("two",stored,code,now));
  assert.ok(!validActivation("one",pendingActivation,code,now));
  assert.ok(!validActivation("one",issueActivation("one",now).stored,code,now));
});
