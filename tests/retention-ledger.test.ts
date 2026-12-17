import test from "node:test";
import assert from "node:assert/strict";
import { businessDate, monthlyRetention, retentionLedger } from "../src/lib/retention";
import { careerCohort, unknownProject } from "../src/lib/career";
import { outcome, type DashboardTeacher } from "../src/lib/workbench";
import { OFFER_WITHDRAWN } from "../src/lib/offer-withdrawal";

const today = "2026-04-01";
const person = (id: string, fields: Partial<DashboardTeacher> = {}): DashboardTeacher => ({
  id, name: "同名新师", project: "甲", stage: "项目试用期", onboardDate: "2026-01-01",
  mentorId: null, mentorName: "", probationReview: null, mentorshipLogs: [],
  teachingMetrics: [], churnRecord: null, ...fields,
});
const exit = (id: string, leaveDate: string, onboardDate = "2026-01-01") =>
  person(id, { stage: "短期离职", churnRecord: { leaveDate }, onboardDate });
const ids = (rows: { id: string }[]) => rows.map(t => t.id);

test("20 位实际入职者：留存 12 / 15，提前离开未满期单列，放弃入职不在名单", () => {
  const retained = [...Array.from({ length: 11 }, (_, i) => person("r" + i)), exit("day91", today)];
  const left = [exit("day1", "2026-01-01"), exit("day44", "2026-02-13"), exit("day90", "2026-03-31")];
  const pending = [exit("early", "2026-01-03", "2026-01-02"),
    ...[3, 4, 5].map(n => person("p" + n, { onboardDate: "2026-01-0" + n }))];
  const rows = [...left, ...pending, ...retained, person("unknown", { stage: "常规离职" }),
    person("withdrawn", { stage: OFFER_WITHDRAWN }), person("future", { onboardDate: "2026-05-01" }),
    person("invalid", { onboardDate: "2026-02-30" }), person("missing", { onboardDate: null })];
  const { groups, byId, stats } = retentionLedger(rows, 90, today);
  assert.equal(byId.size, 20);
  assert.deepEqual(ids(groups.sample), ids([...left, ...retained]));
  assert.deepEqual(ids(groups.retained), ids(retained));
  assert.deepEqual(ids(groups.left), ids(left));
  assert.deepEqual(ids(groups.pending), ids(pending));
  assert.deepEqual(ids(groups.unknown), ["unknown"]);
  assert.equal(stats.retention, 80);
  assert.match(byId.get("early")!.reason, /已于 2026-01-03 离开.*未满/);
  assert.match(byId.get("day90")!.reason, /第 90 天离开/);
  assert.match(byId.get("day91")!.reason, /仍在职.*2026-04-01 离开/);
  // 同月不同日期，逐个观察期核对看板、名单、入职月份导出数据。
  const dashboard = outcome(rows, today);
  for (const w of monthlyRetention(rows, today)[0].windows) {
    const ledger = retentionLedger(rows, w.days, today);
    assert.deepEqual(ledger.stats, w);
    if (w.days <= 90) assert.deepEqual(dashboard.windows.find(x => x.days === w.days), w);
    for (const key of ["sample", "left", "retained", "pending", "unknown"] as const) {
      assert.equal(ledger.groups[key].length, w[key]);
    }
  }
});

test("同名、人数和百分比均相同，名单仍随实际档案身份与日期变化", () => {
  const a = retentionLedger([person("a"), exit("b", "2026-01-04"), person("c", { onboardDate: "2026-01-02" })], 90, today);
  const b = retentionLedger([person("a", { onboardDate: "2026-01-02" }), person("b"), exit("c", "2026-01-04")], 90, today);
  assert.deepEqual(a.stats, b.stats);
  assert.deepEqual(ids(a.groups.sample), ["a", "b"]);
  assert.deepEqual(ids(b.groups.sample), ["b", "c"]);
  assert.deepEqual(ids(b.groups.retained), ["b"]);
  assert.deepEqual(ids(b.groups.left), ["c"]);
  assert.deepEqual(ids(b.groups.pending), ["a"]);
  assert.equal(a.byId.get("a")?.group, "retained");
  assert.equal(b.byId.get("a")?.group, "pending");
});

test("提前离开先观察，上海零点后留存为真零；历史离职日期异常不展示成事实", () => {
  const before = businessDate(new Date("2026-03-31T15:59:59Z"));
  const after = businessDate(new Date("2026-03-31T16:00:00Z"));
  const early = [exit("early", "2026-01-07")];
  assert.equal(retentionLedger(early, 90, before).stats.retention, null);
  assert.equal(retentionLedger(early, 90, after).stats.retention, 0);
  const old = [exit("future", "2026-04-02"), exit("invalid", "2026-02-30"),
    exit("before", "2025-12-31"), person("missing", { stage: "试用期淘汰" })];
  const { groups, stats, byId } = retentionLedger(old, 90, after);
  assert.equal(stats.retention, null);
  assert.deepEqual(groups.sample, []);
  assert.deepEqual(ids(groups.unknown), ids(old));
  assert.deepEqual([...byId.values()].map(v => v.reason),
    ["离职日期晚于统计日", "离职日期无效", "离职日期早于入职日", "未记录离职日期"]);
  assert.doesNotMatch(retentionLedger(old, 90, before).byId.get("future")!.reason, /已于/);
});

test("当前项目按现归属，首聘复盘保留调岗前项目，缺首聘单列不猜测", () => {
  const hired = (hireProject?: string) => ({ hireProject, admission: undefined, regular: undefined,
    solo: undefined, assigned: undefined, stable: undefined, changes: [], practice: [] });
  const rows = [person("transfer", { project: "乙", career: hired("甲") }),
    person("missing", { project: "乙", career: hired() }), person("in", { project: "甲", career: hired("乙") })];
  const current = retentionLedger(rows.filter(t => t.project === "乙"), 90, today);
  const initial = (project: string) => careerCohort(rows, "2026-01", project, 90, today);
  assert.deepEqual(ids(current.groups.sample), ["transfer", "missing"]);
  assert.deepEqual(ids(initial("乙").metrics[0].rows), ["in"]);
  assert.deepEqual(ids(initial("甲").metrics[0].rows), ["transfer"]);
  assert.deepEqual(ids(initial(unknownProject).metrics[0].rows), ["missing"]);
  assert.equal(initial("").unassigned, 1);
});
