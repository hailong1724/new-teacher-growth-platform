import assert from "node:assert/strict";
import test from "node:test";
import { canImportType, validTeacherPassword, type SessionUser } from "../src/lib/auth";
import type { RoleKey } from "../src/lib/domain";
import {
  allowedImportKinds, canIssueActivation, computeEffectivePermissions, parseRolePermissions,
} from "../src/lib/rbac";

const matrix = parseRolePermissions();
function account(...roles: RoleKey[]): SessionUser {
  return {
    id: "operator", username: "operator", name: "测试操作员", roles, role: roles[0],
    permissions: computeEffectivePermissions(roles, matrix), isActive: true, authSource: "password",
    project: "", projects: [], department: "", employeeCode: "", email: "",
    teacherProfileId: null, mentorProfileId: null,
  };
}

test("新师密码：8 至 11 位需含字母和数字，12 至 128 位兼容长密码", () => {
  for (const value of ["short", "abc1234", "12345678", "abcdefghijk", " a1234567", "a1234567 ",
    " ".repeat(12), "a1".repeat(65), null, 12345678]) {
    assert.equal(validTeacherPassword(value), false);
  }
  for (const value of ["abc12345", "1234567890A", "a".repeat(12), "abcd0123456789abcdef", "b".repeat(128)]) {
    assert.equal(validTeacherPassword(value), true);
  }
});

test("激活码和已退役的统一口令即使满足长度与字符规则也不可用", () => {
  const code = "A1".repeat(16);
  assert.equal(validTeacherPassword(code, " " + code + " "), false);
  // 用合成口令模拟退役摘要命中，避免在测试中保存真实旧口令。
  const retired = "retired123";
  assert.equal(validTeacherPassword(retired, undefined, value => value === retired), false);
});

test("导入界面和接口按有效权限开放同一组类型，管理员也不能导入未知类型", () => {
  const all = ["candidates", "metrics", "churn", "draw", "judge"];
  const cases: [RoleKey[], string[]][] = [
    [["sys_admin"], all],
    [["hr_specialist"], ["candidates", "churn"]],
    [["training_specialist"], ["draw", "judge"]],
    [["project_supervisor"], ["metrics"]],
    [["project_manager"], ["metrics"]],
    [["trainer"], []],
    [["mentor"], []],
    [["new_teacher"], []],
    [["hr_lead", "project_manager"], ["candidates", "metrics", "churn"]],
  ];
  for (const [roles, expected] of cases) {
    const user = account(...roles);
    assert.deepEqual(allowedImportKinds(key => user.permissions.includes(key)), expected, roles.join(","));
    for (const kind of [...all, "unknown", "constructor", "__proto__"]) {
      assert.equal(canImportType(user, kind), expected.includes(kind), roles.join(",") + "/" + kind);
    }
  }
});

test("人力和师训只可签发单角色新师，管理员可签发兼任员工的新师", () => {
  for (const role of ["hr_specialist", "hr_lead", "training_specialist", "training_lead"] as const) {
    const user = account(role);
    assert.equal(canIssueActivation(user, ["new_teacher"]), true);
    assert.equal(canIssueActivation(user, ["new_teacher", "mentor"]), false);
    assert.equal(canIssueActivation(user, ["mentor", "new_teacher"]), false);
    assert.equal(canIssueActivation(user, ["new_teacher", "unknown"]), false);
    assert.equal(canIssueActivation(user, ["mentor"]), false);
  }
  assert.equal(canIssueActivation(account("project_supervisor"), ["new_teacher"]), false);
  assert.equal(canIssueActivation(account("sys_admin"), ["mentor", "new_teacher"]), true);
  assert.equal(canIssueActivation(account("sys_admin"), ["mentor"]), false);
});

test("总监默认不展示带教，兼任导师保留带教权限，专员账号管理硬锁保持生效", () => {
  assert.ok(!account("director").permissions.includes("record_mentorship"));
  assert.ok(account("director", "mentor").permissions.includes("record_mentorship"));
  const custom = parseRolePermissions(JSON.stringify({
    hr_specialist: ["manage_users"], training_specialist: ["manage_users"],
  }));
  assert.ok(!custom.hr_specialist.includes("manage_users"));
  assert.ok(!custom.training_specialist.includes("manage_users"));
});
