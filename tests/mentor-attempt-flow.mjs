import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";

export async function verifyMentorAttempt({ base, db }) {
  const local = new URL(base);
  assert.equal(local.hostname, "127.0.0.1", "Use this check only on a disposable local fixture");
  const jdbc = db?._engineConfig?.overrideDatasources?.db?.url;
  if (jdbc !== undefined) assert.match(jdbc, /^file:\//);
  const login = async (username) => {
    const r = await fetch(base + "/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: "123456" }),
    });
    assert.equal(r.status, 200);
    return r.headers.get("set-cookie").split(";")[0];
  };
  const mentors = await db.user.findMany({
    where: { isActive: true, role: "mentor", mentorProfileId: { not: null } },
    select: { username: true, mentorProfileId: true },
  });
  const { id: teacherId, mentorId } = await db.teacherProfile.findFirstOrThrow({
    where: {
      mentorId: { in: mentors.map(user => user.mentorProfileId) },
      stage: { in: ["岗前培训中", "项目试用期", "独立阶段"] },
      onboardDate: { not: null },
    },
    select: { id: true, mentorId: true },
    orderBy: { id: "asc" },
  });
  const assigned = mentors.find(user => user.mentorProfileId === mentorId);
  const mentor = await login(assigned.username);
  const outsider = await login("wangxue");
  const tag = "合成快录-" + randomUUID();
  const payload = {
    teacherId, courseLevel: "体验课", logType: "线上督课", score: 70, improvements: tag,
    observation: { dimension: "课堂组织", setting: "共同授课", level: "提示后完成", evidence: "合成防重" },
  };
  const body = JSON.stringify(payload);
  const key = () => randomUUID() + "." + createHash("sha256").update(body).digest("hex");
  const post = (attempt, raw = body, cookie = mentor) => fetch(base + "/api/mentorship", {
    method: "POST", headers: { cookie, "Content-Type": "application/json", "X-Mentorship-Attempt": attempt }, body: raw,
  });
  const attempt = key();
  const race = await Promise.all([post(attempt), post(attempt)]);
  const [first, second] = await Promise.all(race.map(r => r.json()));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 201], [first.error, second.error].filter(Boolean).join(" / "));
  assert.equal(first.log.id, second.log.id);
  assert.equal((await post(attempt, JSON.stringify({ ...payload, strengths: "改成另一份" }))).status, 400);
  assert.equal((await post(attempt, body, outsider)).status, 403);
  assert.equal(await db.mentorshipLog.count({ where: { teacherId, improvements: tag } }), 1);
  assert.equal(await db.abilityObservation.count({ where: { logId: first.log.id } }), 1);
  const alertCount = () => db.notification.count({ where: { eventType: "teaching_alert", body: { contains: tag } } });
  assert.equal(await alertCount(), 4);
  const another = await post(key());
  assert.equal(another.status, 201);
  assert.notEqual((await another.json()).log.id, first.log.id);
  assert.equal(await db.mentorshipLog.count({ where: { teacherId, improvements: tag } }), 2);
  assert.equal(await alertCount(), 8);
  console.log("PASS 导师快录同次并发、原样重试及观察/站内提醒防重；不同次同文可各自保存");
}
