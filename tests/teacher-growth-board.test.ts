import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTeacherGrowthBoard,
  type TeacherGrowthBoardInput,
} from "../src/lib/teacher-growth-board";

const historicalCandidate: TeacherGrowthBoardInput = {
  id: "historical-1",
  name: "历史候选人",
  project: "双语故事",
  classRole: "主班",
  stage: "独立阶段",
  trainingRound: 1,
  finalDecisionStatus: "通过",
  onboardDate: "2026-07-08",
  finalExams: [
    {
      round: 1,
      judgeName: "评委甲",
      teachingContent: "优秀",
      teachingForm: "合格",
      teachingState: "合格",
      grade: "A",
      result: "通过",
      strengths: "语音清晰有感染力；互动自然",
      improvements: "课堂指令可以更简洁",
    },
    {
      round: 1,
      judgeName: "评委乙",
      teachingContent: "合格",
      teachingForm: "优秀",
      teachingState: "合格",
      grade: "A",
      result: "通过",
      strengths: "教具准备充分",
      improvements: "结尾复盘可更紧凑",
    },
  ],
  mentorshipLogs: [],
  teachingMetrics: [],
};

test("导入的历史候选人：汇总三个教学维度、亮点与提升方向，缺失的带教与授课数据不编造", () => {
  const board = buildTeacherGrowthBoard(historicalCandidate, "staff");

  assert.equal(board.audience, "staff");
  assert.equal(board.stageLabel, "独立阶段");
  assert.match(board.journeyGoal, /已进入独立带班阶段/);
  assert.match(board.dataSourcesLabel, /终试评委打分表/);
  assert.doesNotMatch(board.dataSourcesLabel, /导师带教记录|月度授课反馈/);

  assert.equal(board.dimensions.length, 4);
  assert.deepEqual(
    board.dimensions.slice(0, 3).map((item) => [item.label, item.ratingText, item.hasEvidence]),
    [
      ["教学内容", "优秀", true],
      ["教学形式", "优秀", true],
      ["教学状态", "合格", true],
    ]
  );
  const classroom = board.dimensions[3];
  assert.equal(classroom.label, "带班与课堂成长");
  assert.equal(classroom.hasEvidence, false);
  assert.match(classroom.detail, /暂未录入，待补充/);

  assert.ok(board.strengths.includes("语音清晰有感染力；互动自然"));
  assert.ok(board.strengths.includes("教具准备充分"));
  assert.ok(board.focusGaps.includes("课堂指令可以更简洁"));
  assert.ok(board.focusGaps.includes("结尾复盘可更紧凑"));
  assert.equal(board.regularizationChecklist.at(-1)?.done, true);
});

test("新师视角：不读取未公开的终试打分，不返回带教原始分或内部评语，并使用温和阶段文案", () => {
  const input: TeacherGrowthBoardInput = {
    id: "teacher-1",
    name: "新老师",
    stage: "职前淘汰",
    trainingRound: 1,
    finalDecisionStatus: "待定",
    preService: {
      totalPoints: 99,
      subjectTestScore: 80,
      first4WeeksFocus: "前 4 周重点练习课堂节奏",
      focusTagsJson: JSON.stringify(["课堂指令/CCQ清晰度", "淘汰风险"]),
    },
    finalExams: [
      {
        round: 1,
        judgeName: "内部评委",
        teachingContent: "优秀",
        teachingForm: "优秀",
        teachingState: "优秀",
        grade: "A",
        result: "不通过",
        strengths: "内部评语不应出现",
        improvements: "内部改进不应出现",
      },
    ],
    mentorshipLogs: [
      {
        logType: "磨课记录",
        score: 88.5,
        strengths: "导师夸赞导入自然",
        improvements: "课堂过渡再顺一些",
        logDate: "2026-12-01",
      },
    ],
    probationReview: {
      status: "待主管审批",
      mentorComment: "内部导师评价不应出现",
    },
  };

  const board = buildTeacherGrowthBoard(input, "teacher");
  const serialized = JSON.stringify(board);

  assert.equal(board.stageLabel, "本轮培训已结束");
  assert.doesNotMatch(serialized, /职前淘汰|淘汰风险/);
  assert.doesNotMatch(serialized, /内部评语不应出现|内部改进不应出现|内部导师评价不应出现/);
  assert.doesNotMatch(serialized, /88\.5|"score"/);
  assert.equal(board.dimensions[0].ratingText, "待终试评定");
  assert.equal(board.dimensions[0].hasEvidence, false);
  assert.match(board.dataSourcesLabel, /导师带教记录/);
  assert.match(board.dataSourcesLabel, /学科功底/);
  assert.doesNotMatch(board.dataSourcesLabel, /终试评委打分表/);
  assert.ok(board.strengths.includes("导师夸赞导入自然"));
  assert.ok(board.focusGaps.includes("课堂过渡再顺一些"));
  assert.ok(board.focusGaps.includes("课堂指令/CCQ清晰度"));
  assert.ok(!board.focusGaps.includes("内部改进不应出现"));

  const released = buildTeacherGrowthBoard(
    {
      ...input,
      examFeedback: [
        {
          round: 1,
          judgeName: "终试评委",
          grade: "A",
          teachingContent: "优秀",
          teachingForm: "合格",
          teachingState: "合格",
          strengths: "公开亮点：互动亲切",
          improvements: "公开建议：放慢语速",
        },
      ],
    },
    "teacher"
  );
  assert.equal(released.dimensions[0].ratingText, "优秀");
  assert.equal(released.dimensions[1].ratingText, "合格");
  assert.ok(released.strengths.includes("公开亮点：互动亲切"));
  assert.ok(released.focusGaps.includes("公开建议：放慢语速"));
  assert.match(released.dataSourcesLabel, /终试评委反馈/);
});

test("空档案与待录入阶段：如实返回暂未录入，不捏造合格或分数", () => {
  const pending = buildTeacherGrowthBoard(
    {
      id: "pending-1",
      name: "待录入新师",
      stage: "职前培训中",
      trainingRound: 1,
      preService: null,
      finalExams: [],
      mentorshipLogs: [],
      teachingMetrics: [],
    },
    "staff"
  );

  assert.equal(pending.dimensions.length, 4);
  for (const dimension of pending.dimensions) {
    assert.equal(dimension.hasEvidence, false);
    assert.match(dimension.detail, /暂未录入，待补充/);
  }
  assert.deepEqual(pending.strengths, []);
  assert.deepEqual(pending.focusGaps, []);
  assert.equal(pending.dataSourcesLabel, "基础档案");
  assert.doesNotMatch(JSON.stringify(pending), /优秀|合格/);
  assert.equal(pending.regularizationChecklist[0].current, true);
  assert.equal(pending.regularizationChecklist[0].done, false);
});

test("隐私与状态边界：新师端始终隐藏导师转正寄语与未公开终试，离退阶段不误判为已转正", () => {
  const regularizedTeacherView = buildTeacherGrowthBoard(
    {
      ...historicalCandidate,
      probationReview: {
        status: "已锁定",
        mentorRecommend: "建议转正",
        mentorComment: "内部寄语仅团队可见，不应泄露给新师端",
      },
    },
    "teacher"
  );
  assert.ok(!regularizedTeacherView.strengths.includes("内部寄语仅团队可见，不应泄露给新师端"));
  assert.doesNotMatch(JSON.stringify(regularizedTeacherView), /内部寄语/);
  // 新师端没有 examFeedback 时不读取 internal finalExams 的评分维度与通过状态
  assert.equal(regularizedTeacherView.dimensions[0].hasEvidence, false);

  const staffView = buildTeacherGrowthBoard(
    {
      ...historicalCandidate,
      probationReview: {
        status: "已锁定",
        mentorRecommend: "建议转正",
        mentorComment: "内部寄语仅团队可见，不应泄露给新师端",
      },
    },
    "staff"
  );
  assert.ok(staffView.strengths.includes("内部寄语仅团队可见，不应泄露给新师端"));

  const terminatedTeacher = buildTeacherGrowthBoard(
    {
      id: "ended-1",
      name: "未转正离任教师",
      stage: "试用期淘汰",
      onboardDate: "2026-06-01",
      finalDecisionStatus: "通过",
      probationReview: {
        status: "已锁定",
        mentorRecommend: "",
      },
      finalExams: [],
      mentorshipLogs: [],
      teachingMetrics: [],
    },
    "staff"
  );
  assert.equal(terminatedTeacher.regularizationChecklist.at(-1)?.done, false);
});
