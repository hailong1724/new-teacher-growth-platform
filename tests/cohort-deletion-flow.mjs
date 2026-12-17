import assert from "node:assert/strict";

export async function verifyCohortDeletion({ db, training, learner }) {
  const makeCohort = (name, templateId) => db.cohort.create({
    data: { name, startDate: "2026-12-01", endDate: "2026-12-31", templateId },
  });
  const remove = (as, path, target, status, confirmedName = target.name) =>
    as(path + "?" + new URLSearchParams({ id: target.id, confirmedName }), "DELETE", undefined, status);
  const audit = (name) => db.configAuditLog.count({ where: { summary: "删除空培训期次「" + name + "」" } });

  const period = await makeCohort("合成待核对空期");
  const renamed = "合成改名空期";
  await db.cohort.update({ where: { id: period.id }, data: { name: renamed } });
  await remove(learner, "cohorts", period, 403);
  await remove(training, "cohorts", period, 409);
  assert.equal(await audit(period.name), 0);
  assert.equal(await audit(renamed), 0);
  assert.equal((await db.cohort.findUniqueOrThrow({ where: { id: period.id } })).name, renamed);
  await remove(training, "cohorts", period, 200, renamed);
  assert.equal(await db.cohort.findUnique({ where: { id: period.id } }), null);
  assert.equal(await audit(renamed), 1);
  await remove(training, "cohorts", period, 404, renamed);
  assert.equal(await audit(renamed), 1);

  const teacher = await db.teacherProfile.findFirstOrThrow({ select: { id: true } });
  const occupied = await makeCohort("合成已关联期");
  const enrollment = await db.preServiceEnrollment.create({ data: {
    uniqueKey: "synthetic-conditional-delete:" + occupied.id, teacherId: teacher.id, cohortId: occupied.id,
  } });
  await remove(training, "cohorts", occupied, 400);
  assert.equal(await audit(occupied.name), 0);
  assert.equal((await db.preServiceEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).cohortId, occupied.id);

  const template = await db.preServiceTemplate.create({ data: { name: "合成拟删除模板" } });
  const used = await makeCohort("合成使用方案期", template.id);
  await remove(learner, "preservice/templates", template, 403);
  await remove(training, "preservice/templates", template, 400);
  assert.equal((await db.cohort.findUniqueOrThrow({ where: { id: used.id } })).templateId, template.id);
  const builtin = await db.preServiceTemplate.findFirstOrThrow({ where: { isDefault: true } });
  await remove(training, "preservice/templates", builtin, 400);
  const unused = await db.preServiceTemplate.create({ data: { name: "合成可删除模板" } });
  await remove(training, "preservice/templates", unused, 200);
  assert.equal(await db.preServiceTemplate.findUnique({ where: { id: unused.id } }), null);
}
