import test from "node:test";
import assert from "node:assert/strict";
import { staffGateway, verifiedStaffIdentity, eligibleStaff } from "../src/lib/staff-identity";
import { mayManageIdentity } from "../src/lib/staff-identity-service";
import { fixture } from "./staff-identity-fixture";

const supportsGateway = process.versions.node.startsWith("22.");
const { proof, env, now, verified, prepare } = fixture();

test("公司身份默认不接入，缺配置或开关矛盾时不回退旧网关", () => {
  assert.equal(staffGateway({ NODE_ENV: "test" }).mode, "off");
  for (const patch of [{ SSO_ENABLED: "false" }, { STAFF_IDENTITY_MODE: "other" },
    { STAFF_IDENTITY_PUBLIC_KEY: "" }, { STAFF_IDENTITY_ISSUER: "http://test.invalid/" }]) {
    assert.equal(staffGateway({ ...env, ...patch }).mode, "incomplete");
  }
  assert.equal(prepare.mode, supportsGateway ? "prepare" : "incomplete");
  assert.equal(verified.mode, supportsGateway ? "verified" : "incomplete");
});

if (!supportsGateway) {
  test("非 Node 22 不加载可选验签模块，正常解析旧登录配置并拒绝接入", () => {
    assert.equal(verifiedStaffIdentity(verified, null, "login", now), null);
    assert.equal(staffGateway({ NODE_ENV: "test", SSO_ENABLED: "false" }).mode, "off");
  });
  test("非 Node 22 即使配齐公钥也不能登记正式绑定", () => {
    assert.equal("trust" in prepare, false);
    assert.equal("trust" in verified, false);
  });
} else {
test("公司绑定和登录用途隔离，准备阶段不能登录；同一主体与工号变更无关", () => {
  const bind = proof("bind"), login = proof("login");
  const identity = verifiedStaffIdentity(prepare, bind, "bind", now);
  assert.ok(identity);
  assert.equal(verifiedStaffIdentity(prepare, login, "login", now), null);
  assert.equal(verifiedStaffIdentity(verified, bind, "login", now), null);
  assert.equal(verifiedStaffIdentity(verified, login, "bind", now), null);
  assert.equal(verifiedStaffIdentity(verified, login, "login", now)?.digest, identity.digest);
  assert.equal(verifiedStaffIdentity(verified, proof("login", { employee_code: "E02" }), "login", now)?.digest, identity.digest);
});

test("公司凭证必须来自固定发行方、公钥和受众，在有效期内且可核对工号", () => {
  const unrelated = fixture();
  assert.equal(verifiedStaffIdentity(verified, unrelated.proof("bind"), "bind", now), null);
  for (const fields of [{ iss: "https://other.invalid" }, { aud: "other" }, { sub: " " },
    { employee_code: "" }, { iat: now + 1 }, { exp: now }, { exp: now + 301 }]) {
    assert.equal(verifiedStaffIdentity(verified, proof("bind", fields), "bind", now), null);
  }
});

}

test("员工身份不混用新师激活，不自动包容未知岗位与停用账号", () => {
  const row = { id: "fixture", role: "trainer", rolesJson: '["trainer","mentor"]',
    isActive: true, employeeCode: "E01", teacherProfileId: null };
  assert.equal(eligibleStaff(row), true);
  for (const patch of [{ isActive: false }, { teacherProfileId: "linked" }, { role: "new_teacher" },
    { rolesJson: '["trainer","new_teacher"]' }, { rolesJson: "invalid" }, { employeeCode: "" }]) {
    assert.equal(eligibleStaff({ ...row, ...patch }), false);
  }
});

test("身份核对限定本人密码登录且有员工管理权的其他管理员", () => {
  const admin: Parameters<typeof mayManageIdentity>[0] = {
    id: "owner", authSource: "password", roles: ["sys_admin"], permissions: ["manage_users"],
  };
  assert.equal(mayManageIdentity(admin, "other"), true);
  assert.equal(mayManageIdentity(admin, admin.id), false);
  assert.equal(mayManageIdentity({ ...admin, permissions: [] }, "other"), false);
  assert.equal(mayManageIdentity({ ...admin, roles: ["training_lead"] }, "other"), false);
  assert.equal(mayManageIdentity({ ...admin, authSource: "sso" }, "other"), false);
});
