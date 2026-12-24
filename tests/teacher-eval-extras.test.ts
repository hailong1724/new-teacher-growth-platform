import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_VIDEO_SEGMENTS,
  EMPTY_TEACHER_EVAL_EXTRAS,
  PRE_OFFER_CATEGORIES,
  normalizeTeacherEvalExtras,
  parseAiInterviewText,
  parseTeacherEvalExtras,
  parseTimecodeToSeconds,
  validateSafeVideoUrl,
} from "../src/lib/teacher-eval-extras";

test("性格标签独立保存，旧学位不作为标签", () => {
  assert.equal(parseTeacherEvalExtras('{"degree":"学士"}').personalityTag, undefined);
  assert.equal(parseTeacherEvalExtras('{"personalityTag":" 耐心细致 "}').personalityTag, "耐心细致");
});

test("档案保留学位与有效六维评分，缺失项不补零", () => {
  const dossierScores = { 发音标准: 4.5, 稳定性: 0, 课堂掌控性: 5, 逻辑清晰: 4, 家长沟通: 3, 大童适配: 2 };
  const result = parseTeacherEvalExtras(JSON.stringify({ degree: "学士", dossierScores }));
  assert.equal(result.degree, "学士");
  assert.deepEqual(result.dossierScores, dossierScores);
  assert.deepEqual(normalizeTeacherEvalExtras({
    dossierScores: { 稳定性: -1, 课堂掌控性: 6, 其他: 4, 家长沟通: 0 },
  }).dossierScores, { 家长沟通: 0 });
});

test("粘贴文本能识别六项分数、推荐结论、稳定性与摘要", () => {
  const parsed = parseAiInterviewText(`英语 93.8（良好）/普通话 80（中等）/行为能力 75.3（高）/沟通 89（高）/逻辑 79（高）/坚韧抗压 58（较高）
推荐结论：谨慎推荐
稳定性低：因读博离职
优势「表达清晰，互动自然」
不足「课堂节奏偏快」`);

  assert.equal(parsed.englishScore, 93.8);
  assert.equal(parsed.mandarinScore, 80);
  assert.equal(parsed.behaviorScore, 75.3);
  assert.equal(parsed.communicationScore, 89);
  assert.equal(parsed.logicScore, 79);
  assert.equal(parsed.resilienceScore, 58);
  assert.equal(parsed.recommendation, "谨慎推荐");
  assert.equal(parsed.stabilityFlag, true);
  assert.ok(parsed.stabilityNote?.includes("读博"));
  assert.ok(parsed.strengths?.includes("表达清晰"));
  assert.ok(parsed.watchSummary?.includes("课堂节奏偏快"));
});

test("冒号、空格写法与推荐标签不会互相误判", () => {
  const parsed = parseAiInterviewText(
    "英语: 88 普通话：77 行为能力 66 沟通 70 逻辑 72 坚韧抗压 60\n面试结论：不推荐"
  );
  assert.equal(parsed.englishScore, 88);
  assert.equal(parsed.mandarinScore, 77);
  assert.equal(parsed.behaviorScore, 66);
  assert.equal(parsed.communicationScore, 70);
  assert.equal(parsed.logicScore, 72);
  assert.equal(parsed.resilienceScore, 60);
  assert.equal(parsed.recommendation, "不推荐");

  assert.equal(parseAiInterviewText("推荐").recommendation, "推荐");
  assert.equal(
    parseAiInterviewText("图例：推荐 / 谨慎推荐 / 不推荐").recommendation,
    undefined
  );
  assert.equal(
    parseAiInterviewText("推荐：谨慎推荐").recommendation,
    "谨慎推荐"
  );
  assert.equal(
    parseAiInterviewText("推荐 谨慎推荐").recommendation,
    undefined
  );
});

test("视频链接只接受空值与 http/https 完整地址", () => {
  assert.deepEqual(validateSafeVideoUrl(""), { ok: true, value: "" });
  assert.deepEqual(validateSafeVideoUrl("  https://example.com/v.mp4  "), {
    ok: true,
    value: "https://example.com/v.mp4",
  });
  for (const bad of [
    "javascript:alert(1)",
    "data:text/html,hello",
    "/local/path",
    "file:///tmp/video.mp4",
    "ftp://example.com/v.mp4",
    "not a link",
  ]) {
    assert.equal(validateSafeVideoUrl(bad).ok, false, bad);
  }
  assert.equal(validateSafeVideoUrl(null as unknown as string).ok, false);
  assert.equal(validateSafeVideoUrl([] as unknown as string).ok, false);
});

test("时间码支持分秒与时分秒并拒绝越界片段", () => {
  assert.equal(parseTimecodeToSeconds("00:00"), 0);
  assert.equal(parseTimecodeToSeconds("01:10"), 70);
  assert.equal(parseTimecodeToSeconds("01:02:03"), 3723);
  assert.equal(parseTimecodeToSeconds("99:99"), null);
  assert.equal(parseTimecodeToSeconds("01:60"), null);
  assert.equal(parseTimecodeToSeconds("01:02:60"), null);
  assert.equal(parseTimecodeToSeconds("abc"), null);
  assert.equal(parseTimecodeToSeconds(""), null);
});

test("归一化会钳位分值、固定三环节顺序并清理非法字段", () => {
  const normalized = normalizeTeacherEvalExtras({
    aiInterview: {
      englishScore: -5,
      mandarinScore: 120,
      behaviorScore: "88.6",
      communicationScore: "不是分数",
      logicScore: 79.94,
      resilienceScore: 0,
      recommendation: "强烈推荐",
      stabilityFlag: true,
      strengths: "亮".repeat(5000),
    },
    videoReview: {
      videoUrl: "javascript:alert(1)",
      segments: [
        {
          kind: "答辩环节",
          startTime: "03:00",
          endTime: "04:00",
          clipUrl: "https://example.com/defense.mp4",
          contentSummary: "答辩内容",
        },
        {
          kind: "朗诵环节",
          startTime: "00:00",
          endTime: "01:10",
          clipUrl: "data:text/html,hello",
        },
      ],
    },
    preOfferChecks: [
      { id: "same", category: "稳定性", title: "确认到岗时间", done: true, note: "已确认" },
      { id: "same", category: "不存在的分类", title: "核验证书", done: false },
      { id: "", category: "资质核验", title: "   ", done: true },
    ],
  });

  assert.equal(normalized.aiInterview?.englishScore, 0);
  assert.equal(normalized.aiInterview?.mandarinScore, 100);
  assert.equal(normalized.aiInterview?.behaviorScore, 88.6);
  assert.equal(normalized.aiInterview?.communicationScore, null);
  assert.equal(normalized.aiInterview?.logicScore, 79.9);
  assert.equal(normalized.aiInterview?.resilienceScore, 0);
  assert.equal(normalized.aiInterview?.recommendation, "");
  assert.equal(normalized.aiInterview?.strengths?.length, 1200);
  assert.equal(normalized.videoReview?.videoUrl, "");
  assert.deepEqual(
    normalized.videoReview?.segments.map((segment) => segment.kind),
    ["朗诵环节", "展课环节", "答辩环节"]
  );
  assert.equal(normalized.videoReview?.segments[0].clipUrl, "");
  assert.equal(normalized.videoReview?.segments[1].clipUrl, "");
  assert.equal(
    normalized.videoReview?.segments[2].clipUrl,
    "https://example.com/defense.mp4"
  );
  assert.equal(normalized.preOfferChecks.length, 2);
  assert.equal(normalized.preOfferChecks[0].id, "same");
  assert.equal(normalized.preOfferChecks[1].id, "same-2");
  assert.equal(normalized.preOfferChecks[1].category, "其他");

  const banned = [
    "一票否决",
    "淘汰",
    "短离",
    "口径",
    "样本量",
    "留痕",
    "签发",
    "Gate 1–4",
    "视图 B",
    "幂等",
    "产能对比",
    "GPI心理风险",
    "API",
    "JSON",
  ];
  const serialized = JSON.stringify(normalized);
  for (const word of banned) {
    assert.equal(serialized.includes(word), false, `序列化内容不应出现：${word}`);
  }
});

test("默认结构与损坏配置都能安全回退", () => {
  assert.deepEqual(
    DEFAULT_VIDEO_SEGMENTS.map((segment) => segment.kind),
    ["朗诵环节", "展课环节", "答辩环节"]
  );
  assert.deepEqual(PRE_OFFER_CATEGORIES, [
    "稳定性",
    "学科功底",
    "资质核验",
    "课堂试讲",
    "其他",
  ]);
  assert.deepEqual(normalizeTeacherEvalExtras(null), EMPTY_TEACHER_EVAL_EXTRAS);
  assert.deepEqual(parseTeacherEvalExtras("not-json"), EMPTY_TEACHER_EVAL_EXTRAS);
  assert.deepEqual(parseTeacherEvalExtras(null), EMPTY_TEACHER_EVAL_EXTRAS);

  const roundTrip = parseTeacherEvalExtras(
    JSON.stringify({
      aiInterview: { englishScore: 90 },
      videoReview: {
        videoUrl: "https://example.com/v.mp4",
        segments: [{ kind: "展课环节", startTime: "01:00" }],
      },
      preOfferChecks: [{ category: "课堂试讲", title: "复核试讲录像", done: true }],
    })
  );
  assert.equal(roundTrip.aiInterview?.englishScore, 90);
  assert.equal(roundTrip.videoReview?.segments.length, 3);
  assert.equal(roundTrip.videoReview?.segments[1].kind, "展课环节");
  assert.equal(roundTrip.videoReview?.segments[1].startTime, "01:00");
  assert.equal(roundTrip.preOfferChecks[0].id, "check-1");

  // 拒绝内部空白/换行及缺少斜杠的协议写法
  assert.equal(validateSafeVideoUrl("ht\ttps://example.com").ok, false);
  assert.equal(validateSafeVideoUrl("https://example.com/a\nb").ok, false);
  assert.equal(validateSafeVideoUrl("https:example.com").ok, false);
});
