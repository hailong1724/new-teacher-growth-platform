import assert from "node:assert/strict";
import test from "node:test";
import { trainingRoster } from "../src/lib/preservice-roster";

const score = {
  totalPoints: 31, trainerStageEval: "课堂清晰", trainerAttitudeEval: "",
  trainerSocialEval: "", first4WeeksFocus: "关注互动",
};
const person = {
  id: "a", name: "学员甲", project: "科学", stage: "职前培训中", trainingRound: 2,
  cohortId: "b", finalDecisionNote: "", preService: null,
  enrollments: [
    { ...score, cohortId: "a", round: 1, status: "完成" },
    { ...score, cohortId: "b", round: 2, status: "已入营", totalPoints: 0 },
  ],
};

test("复训保留历史报名，积分与评价按期次隔离", () => {
  const [old] = trainingRoster([person], "a");
  assert.equal(old.status, "已完成");
  assert.equal(old.totalPoints, 31);
  const [live] = trainingRoster([person], "b");
  assert.equal(live.status, "在训");
  assert.equal(live.totalPoints, 0);
  assert.equal(trainingRoster([person], "全部").length, 2);
  assert.deepEqual(trainingRoster([person], "c"), []);
});

test("未通过与主动退出按记录区分，历史批次不显示本轮原因", () => {
  const dropped = { ...person, stage: "职前淘汰", finalDecisionNote: "未达门槛" };
  assert.equal(trainingRoster([dropped], "b")[0].status, "淘汰");
  const quit = { ...dropped, finalDecisionNote: "因个人原因主动退出" };
  assert.equal(trainingRoster([quit], "b")[0].status, "主动退出");
  assert.equal(trainingRoster([quit], "a")[0].reason, "");
});

test("兼容首轮旧档，调期记录保留原状态", () => {
  const legacy = { ...person, trainingRound: 1, enrollments: [], preService: score };
  assert.equal(trainingRoster([legacy], "b")[0].trainerStageEval, score.trainerStageEval);
  const moved = { ...person, enrollments: [{ ...person.enrollments[0], status: "请假调期" }] };
  assert.equal(trainingRoster([moved], "a")[0].status, "已调期");
  assert.equal(trainingRoster([moved], "b")[0].totalPoints, null);
});
