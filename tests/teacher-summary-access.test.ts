import assert from "node:assert/strict";
import test from "node:test";
import type { SessionUser } from "../src/lib/auth";
import { PROJECTS, normalizeRoles } from "../src/lib/domain";
import { parseRolePermissions } from "../src/lib/rbac";
import { projectSession } from "../src/lib/role-projects";
import {
  canAnalyzeTeacher,
  canSeeStageSummary,
  canSeeTerminalSummary,
  getAllowedAnalysisProjects,
} from "../src/lib/teacher-summary-access";

const matrix = parseRolePermissions(null);

function session(overrides: Partial<SessionUser> & {
  roles?: SessionUser["roles"];
}): SessionUser {
  const roles = overrides.roles ?? ["director"];
  return {
    id: "staff-1",
    username: "staff",
    name: "员工",
    role: roles[0],
    roles,
    project: "双语故事",
    projects: ["双语故事"],
    employeeCode: "",
    email: "",
    isActive: true,
    department: "",
    teacherProfileId: null,
    mentorProfileId: null,
    permissions: matrix.director,
    authSource: "password",
    ...overrides,
  };
}

function scopedSession(
  account: {
    role: string;
    rolesJson: string;
    project: string;
    projectsJson: string;
    roleProjectsJson: string;
  },
  config = matrix
): SessionUser {
  const roles = normalizeRoles(account.rolesJson, account.role);
  return {
    id: "scoped",
    username: "scoped",
    name: "兼岗员工",
    role: roles[0],
    roles,
    project: account.project,
    projects: JSON.parse(account.projectsJson) as string[],
    employeeCode: "",
    email: "",
    isActive: true,
    department: "",
    teacherProfileId: null,
    mentorProfileId: "m-1",
    ...projectSession(account, config),
    authSource: "password",
  };
}

const teacher = {
  id: "t-1",
  project: "双语故事",
  stage: "项目试用期",
  mentorId: null,
  mentorName: "",
  pendingTransferProject: "",
  finalDecisionStatus: "通过",
  finalExams: [],
};

test("终试摘要与档案详情同权：HR、本人、纯管理员与盲评锁定均不返回", () => {
  assert.equal(canSeeTerminalSummary(session({ roles: ["director"] }), teacher), true);
  assert.equal(
    canSeeTerminalSummary(session({ roles: ["training_lead"], permissions: matrix.training_lead }), teacher),
    true
  );
  assert.equal(
    canSeeTerminalSummary(session({ roles: ["hr_lead"], permissions: matrix.hr_lead }), teacher),
    false
  );
  assert.equal(
    canSeeTerminalSummary(session({ roles: ["hr_specialist"], permissions: matrix.hr_specialist }), teacher),
    false
  );
  assert.equal(
    canSeeTerminalSummary(
      session({ roles: ["director", "new_teacher"], teacherProfileId: teacher.id }),
      teacher
    ),
    false
  );
  assert.equal(
    canSeeTerminalSummary(
      session({ roles: ["sys_admin"], permissions: matrix.sys_admin }),
      teacher
    ),
    false
  );

  const trainer = session({
    roles: ["trainer"],
    projects: ["双语故事"],
    project: "双语故事",
    permissions: matrix.trainer,
  });
  assert.equal(canSeeTerminalSummary(trainer, teacher), true);
  assert.equal(canSeeTerminalSummary(trainer, { ...teacher, project: "人文素养" }), false);

  const blindJudge = session({
    roles: ["trainer"],
    projects: ["双语故事"],
    project: "双语故事",
    permissions: ["judge_final_exam"],
  });
  assert.equal(
    canSeeTerminalSummary(blindJudge, { ...teacher, finalDecisionStatus: "待定" }),
    false
  );
});

test("阶段摘要逐阶段授权：本人与普通新师关闭，盲评隐藏终试结论", () => {
  const selfDual = session({
    roles: ["director", "new_teacher"],
    teacherProfileId: teacher.id,
    permissions: [...matrix.director],
  });
  assert.deepEqual(canSeeStageSummary(selfDual, teacher), {
    preservicePoints: false,
    preserviceDecision: false,
    onboarding: false,
    mentorship: false,
  });

  const ordinary = session({
    roles: ["new_teacher"],
    teacherProfileId: teacher.id,
    permissions: ["view_analytics"],
  });
  assert.deepEqual(canSeeStageSummary(ordinary, teacher), {
    preservicePoints: false,
    preserviceDecision: false,
    onboarding: false,
    mentorship: false,
  });

  const director = session({ roles: ["director"] });
  assert.deepEqual(canSeeStageSummary(director, teacher), {
    preservicePoints: true,
    preserviceDecision: true,
    onboarding: true,
    mentorship: true,
  });

  const hr = session({ roles: ["hr_lead"], permissions: matrix.hr_lead });
  const hrAccess = canSeeStageSummary(hr, teacher);
  assert.equal(hrAccess.preserviceDecision, false);

  const blindJudge = session({
    roles: ["trainer"],
    projects: ["双语故事"],
    project: "双语故事",
    permissions: ["judge_final_exam", "score_preservice"],
  });
  assert.equal(
    canSeeStageSummary(blindJudge, { ...teacher, finalDecisionStatus: "待定" })
      .preserviceDecision,
    false
  );

  const mentor = session({
    roles: ["mentor"],
    mentorProfileId: "m-1",
    permissions: matrix.mentor,
  });
  const mentorAccess = canSeeStageSummary(mentor, { ...teacher, mentorId: "m-1" });
  assert.equal(mentorAccess.preserviceDecision, false);
  assert.equal(mentorAccess.mentorship, true);

  const admin = session({ roles: ["sys_admin"], permissions: matrix.sys_admin });
  assert.deepEqual(canSeeStageSummary(admin, teacher), {
    preservicePoints: false,
    preserviceDecision: false,
    onboarding: false,
    mentorship: false,
  });
});

test("分析项目严格按 view_analytics 岗位分项目隔离，不做角色项目并集", () => {
  assert.deepEqual(getAllowedAnalysisProjects(session({ roles: ["director"], permissions: [] })), []);

  const trainerMatrix = parseRolePermissions(null);
  trainerMatrix.trainer = [...trainerMatrix.trainer, "view_analytics"];
  const split = scopedSession(
    {
      role: "trainer",
      rolesJson: '["trainer","mentor"]',
      project: "甲",
      projectsJson: '["甲","乙"]',
      roleProjectsJson: '{"revision":1,"trainer":["甲"],"mentor":["乙"]}',
    },
    trainerMatrix
  );
  assert.deepEqual(getAllowedAnalysisProjects(split), ["甲"]);

  const bothMatrix = parseRolePermissions(null);
  bothMatrix.trainer = [...bothMatrix.trainer, "view_analytics"];
  bothMatrix.mentor = [...bothMatrix.mentor, "view_analytics"];
  const both = scopedSession(
    {
      role: "trainer",
      rolesJson: '["trainer","mentor"]',
      project: "甲",
      projectsJson: '["甲","乙"]',
      roleProjectsJson: '{"revision":1,"trainer":["甲"],"mentor":["乙"]}',
    },
    bothMatrix
  );
  assert.deepEqual(getAllowedAnalysisProjects(both).sort(), ["乙", "甲"].sort());

  const director = session({ roles: ["director"], projects: [], project: "" });
  assert.deepEqual(
    getAllowedAnalysisProjects(director),
    [...PROJECTS]
  );
});

test("单人分析权限：自岗本人、普通新师、仅目标项目接收主管与纯管理员均拒绝", () => {
  const ordinarySelf = session({
    roles: ["new_teacher"],
    teacherProfileId: teacher.id,
    permissions: ["view_analytics"],
  });
  assert.equal(canAnalyzeTeacher(ordinarySelf, teacher), false);

  const dualSelf = session({
    roles: ["director", "new_teacher"],
    teacherProfileId: teacher.id,
    project: "双语故事",
    projects: ["双语故事"],
  });
  assert.equal(canAnalyzeTeacher(dualSelf, teacher), false);

  const manager = session({
    roles: ["project_manager"],
    project: "甲",
    projects: ["甲"],
    permissions: matrix.project_manager,
  });
  const receivingOnly = {
    ...teacher,
    project: "乙",
    pendingTransferProject: "甲",
  };
  assert.equal(canAnalyzeTeacher(manager, receivingOnly), false);
  assert.equal(canAnalyzeTeacher(manager, { ...teacher, project: "甲" }), true);

  const admin = session({ roles: ["sys_admin"], permissions: matrix.sys_admin });
  assert.equal(canAnalyzeTeacher(admin, teacher), false);

  const mentor = session({
    roles: ["mentor"],
    mentorProfileId: "m-1",
    project: "双语故事",
    projects: ["双语故事"],
    permissions: matrix.mentor,
  });
  assert.equal(canAnalyzeTeacher(mentor, { ...teacher, mentorId: "m-1" }), true);
  assert.equal(canAnalyzeTeacher(mentor, { ...teacher, mentorId: "other" }), false);
});
