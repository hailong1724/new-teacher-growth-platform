import { test } from "node:test";
import assert from "node:assert/strict";
import { deskAccess, isQueue } from "../src/lib/desk-guidance";
import { DEFAULT_ROLE_PERMISSIONS } from "../src/lib/rbac";
import { projectSession } from "../src/lib/role-projects";
import type { RoleKey } from "../src/lib/domain";

function desk(role: RoleKey) {
  return deskAccess({ roles: [role], permissions: DEFAULT_ROLE_PERMISSIONS[role] }, role);
}

test("专员可核对和补件，不引向求助、终审提交；主管有权限才显示", () => {
  assert.equal(desk("hr_specialist").manage, true);
  assert.equal(desk("hr_specialist").submit, false);
  assert.doesNotMatch(desk("hr_specialist").hrGuide, /求助|提交校长/);
  assert.match(desk("hr_specialist").hrGuide, /登记放弃入职/);
  assert.match(desk("hr_lead").hrGuide, /提交校长终审.*求助/);
  const restricted = deskAccess({ roles: ["hr_lead"], permissions: [] }, "hr_lead");
  assert.doesNotMatch(restricted.hrGuide, /求助|提交校长|办理入职/);
});

test("兼岗按当前工作台及已核对岗位权限展示，不借用另一岗位的权限", () => {
  const roles: RoleKey[] = ["trainer", "hr_specialist", "mentor_supervisor"];
  const user = { roles, ...projectSession({
    role: roles[0], rolesJson: JSON.stringify(roles), project: "甲", projectsJson: '["甲"]',
    roleProjectsJson: JSON.stringify({ revision: 1, trainer: [], mentor: [] }),
  }, DEFAULT_ROLE_PERMISSIONS) };
  assert.equal(deskAccess(user, "trainer").can("judge_final_exam"), false);
  assert.equal(deskAccess(user, "trainer").support, false);
  assert.equal(deskAccess(user, "hr_specialist").support, false);
  assert.equal(deskAccess(user, "mentor_supervisor").support, true);
  assert.equal(deskAccess(user, "mentor_supervisor").can("approve_probation"), false);
  assert.equal(deskAccess(user, "hr_lead").support, false);
});

test("审批只接受现有列表标识，不接受地址和写入动作", () => {
  for (const key of ["trainer", "transfer", "director", "hr", "principal", "retrain", "history"]) assert.ok(isQueue(key));
  for (const value of [null, undefined, "", "submit", "accept_transfer", "//invalid", "/teachers", "__proto__"]) {
    assert.equal(isQueue(value), false);
  }
});
