import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import { lockMentors, MentorConflict, mentorAfterChurnReversal } from "../src/lib/mentor-capacity";

const departed = { id: "t", project: "双语故事", stage: "短期离职", mentorId: "m" };

function fixture({ status = "可带教", active = 1, maximum = 2, lockCount = 1, linked = true } = {}) {
  const steps: string[] = [];
  const tx = {
    async $executeRaw(_sql: TemplateStringsArray, id: string) {
      steps.push("lock:" + id);
      return lockCount;
    },
    $queryRaw: async () => [{ ready: false, upgraded: false }],
    systemConfig: { findUnique: async () => null },
    user: { findMany: async () => linked ? [{
      id: "employee", isActive: true, role: "mentor", rolesJson: "[]", project: departed.project,
      projectsJson: "[]", mentorProfileId: "m", mentorProfile: { status }, teacherProfileId: null,
    }] : [] },
    mentorProfile: {
      async findUnique({ where }: { where: { id: string } }) {
        steps.push("read:" + where.id);
        return { status, maxCapacity: maximum };
      },
    },
    teacherProfile: {
      async count({ where }: { where: { mentorId: string; stage: { in: string[] } } }) {
        steps.push("count:" + where.mentorId);
        assert.deepEqual(where.stage.in, ["待入职", "岗前培训中", "项目试用期"]);
        return active;
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { tx, steps };
}

test("撤销离职：先锁原导师再重新核对状态和人数；空位可继续，满员和历史超额进待配", async () => {
  for (const stage of ["项目试用期", "岗前培训中"]) {
    for (const active of [1, 2, 3]) {
      const { tx, steps } = fixture({ active });
      const result = await mentorAfterChurnReversal(tx, departed, stage);
      assert.equal(result.status, active < 2 ? "continued" : "waiting");
      if (result.status === "waiting") assert.match(result.reason, /已满/);
      assert.deepEqual(steps, ["lock:m", "read:m", "count:m"]);
    }
  }
});

test("暂停、暂休和停用都不占用带教名额，无导师编号时不凭姓名恢复", async () => {
  for (const status of ["暂停带教", "暂休", "停用"]) {
    const { tx, steps } = fixture({ status, active: 0 });
    assert.equal((await mentorAfterChurnReversal(tx, departed, "项目试用期")).status, "waiting");
    assert.deepEqual(steps, ["lock:m", "read:m"]);
  }
  const { tx, steps } = fixture();
  assert.equal((await mentorAfterChurnReversal(tx, { ...departed, mentorId: null }, "项目试用期")).status, "waiting");
  assert.deepEqual(steps, []);
});

test("没有原导师记录时允许先恢复待配；普通分配仍拒绝导师缺失", async () => {
  const { tx, steps } = fixture({ lockCount: 0 });
  assert.equal((await mentorAfterChurnReversal(tx, departed, "岗前培训中")).status, "waiting");
  assert.deepEqual(steps, ["lock:m"]);
  await assert.rejects(lockMentors(tx, "m"), MentorConflict);
});

test("恢复独立阶段或本已占位不多算一人，不重置原有关联", async () => {
  const { tx, steps } = fixture({ active: 2 });
  assert.equal((await mentorAfterChurnReversal(tx, departed, "独立阶段")).status, "unchanged");
  assert.equal((await mentorAfterChurnReversal(tx, { ...departed, stage: "岗前培训中" }, "项目试用期")).status, "unchanged");
  assert.deepEqual(steps, []);
});

test("原导师无有效关联，即便有名额也先恢复在岗，待重新分配", async () => {
  const { tx } = fixture({ linked: false });
  const result = await mentorAfterChurnReversal(tx, departed, "项目试用期");
  assert.equal(result.status, "waiting");
  if (result.status === "waiting") assert.match(result.reason, /员工身份/);
});

test("数据库错误不得当作满员丢失原导师；普通改派继续按升序去重锁定", async () => {
  const { tx, steps } = fixture();
  await lockMentors(tx, "z", "m", null, "z");
  assert.deepEqual(steps, ["lock:m", "lock:z"]);
  const broken = { $executeRaw: async () => { throw new Error("db unavailable"); } } as unknown as Prisma.TransactionClient;
  await assert.rejects(mentorAfterChurnReversal(broken, departed, "项目试用期"), /db unavailable/);
});
