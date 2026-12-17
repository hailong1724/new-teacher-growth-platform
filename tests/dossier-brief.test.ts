import assert from "node:assert/strict";
import test from "node:test";
import { dossierBrief } from "../src/lib/dossier-brief";

const today = "2026-12-16";
const report = {
  status: "current" as const, cohortName: "本期", round: 2, marks: [],
  points: 0, subjectTestScore: null, conclusionUnverified: false,
  conclusion: { decision: "通过", date: "2026-12-04" },
};
const pending = { terminalDossier: report, stage: "待总监审批", onboardDate: null };
const project = { ...pending, onboardDate: "2026-12-05", stage: "项目试用期" };
const brief = (t: Parameters<typeof dossierBrief>[0]) => dossierBrief(t, today, false, false)!;

test("本人、兼岗自档和无小结权限者都不生成内部摘要", () => {
  assert.equal(dossierBrief(project, today, true, true), null);
  assert.equal(dossierBrief({ ...pending, terminalDossier: undefined }, today, false, true), null);
});

test("有本期结论才显示批次和记录日，终试通过不是录用或到岗", () => {
  assert.deepEqual(brief(pending), {
    fact: "本轮终试：通过", source: "本期 · 第 2 轮 · 2026-12-04 记录", next: "总监审核录用申请",
  });
  const waiting = { ...pending, stage: "待入职", admissionGate: "approved" };
  assert.equal(brief(waiting).next, "人力核对实际到岗情况");
  assert.match(brief({ ...waiting, offerReviewReason: "待核对" }).next, /核对录用记录/);
  assert.doesNotMatch(brief({ ...pending, pendingTransferProject: "另一项目" }).fact, /通过/);
  assert.match(brief({ ...pending, terminalDossier: { status: "unverified" } }).fact, /待核对/);
  assert.match(brief({ ...pending, terminalDossier: { ...report, conclusion: null } }).fact, /暂无/);
  assert.match(brief({ ...pending, terminalDossier: { ...report, conclusion: { decision: "通过", date: "2027-01-01" } } }).fact, /待核对/);
});

test("岗前预排、未来入职、档案更新时间和普通带教流水不代替已确认的课堂观察", () => {
  assert.match(brief({ ...pending, stage: "岗前培训中" }).fact, /日期待核对/);
  assert.match(brief({ ...project, onboardDate: "2026-12-29" }).fact, /日期待核对/);
  const onlyHistory = { ...project, mentorshipLogs: [{ logDate: today }], updatedAt: today, trainerName: "此前的培训师" };
  assert.match(brief(onlyHistory).fact, /待核对/);
  assert.doesNotMatch(JSON.stringify(brief(onlyHistory)), /12-16|此前的培训师/);
  assert.match(brief(onlyHistory).next, /暂无已确认/);
});

test("真实课堂、待观察和已确认的本项目观察分开，实际日期不能早于入职或晚于今天", () => {
  const interaction = { version: 1 as const, exam: null, mentor: null,
    classroom: { state: "awaiting_observation" as const, taughtOn: "2026-12-10" } };
  const recorded = { ...interaction, mentor: "甲",
    classroom: { state: "observation_recorded" as const, observedOn: "2026-12-11", course: "体验课", setting: "共同授课", level: "内部等级" } };
  const waiting = brief({ ...project, dossierInteraction: interaction });
  assert.match(waiting.fact, /观察待补/);
  assert.match(waiting.next, /安排待核对/);
  const checked = brief({ ...project, dossierInteraction: recorded });
  assert.equal(checked.source, "共同授课 · 2026-12-11");
  assert.match(checked.next, /建议导师 甲/);
  assert.doesNotMatch(JSON.stringify(checked), /内部等级/);
  for (const observedOn of ["2026-12-03", "2026-12-17", "2026-11-31"]) {
    const badDate = { ...recorded, classroom: { ...recorded.classroom, observedOn } };
    assert.match(brief({ ...project, dossierInteraction: badDate }).fact, /待核对/);
  }
});

test("转正延期遵守北京时间次日，离职日期遵从原权限且离开后不再推荐跟进", () => {
  const review = { status: "延期观察中", extendUntil: today };
  const active = { ...project, probationReview: review };
  assert.match(brief(active).next, /2026-12-17/);
  assert.match(dossierBrief(active, "2026-12-17", false, false)!.next, /可提交/);
  const left = { ...active, stage: "短期离职", churnRecord: { leaveDate: "2026-12-13" } };
  assert.doesNotMatch(brief(left).source, /12-13/);
  assert.equal(brief(left).fact, "已进入离职阶段");
  assert.match(brief(left).source, /权限/);
  const incomplete = { ...left, churnRecord: { leaveDate: "2026-12-32" } };
  assert.match(dossierBrief(incomplete, today, false, true)!.fact, /待核对/);
  assert.match(dossierBrief(left, today, false, true)!.source, /12-13/);
  assert.match(brief(left).next, /暂无已确认/);
  assert.match(brief({ ...pending, stage: "已放弃入职" }).source, /不计入离职/);
});
