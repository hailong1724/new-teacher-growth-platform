import assert from "node:assert/strict";
import test from "node:test";
import { AssistantError, draftLog, parseBrief, parseDraft, validateNote, writeBrief } from "../src/lib/growth-assistant";
import { boardEvidence, personalEvidence } from "../src/lib/growth-brief";
import type { PracticeData, PracticeRecord } from "../src/lib/practice";
import { projectInsights } from "../src/lib/project-insights";

const course = "体验课";
const date = "2026-12-13";
const observation = { dimension:"课堂组织", setting:"共同授课", level:"提示后完成", evidence:"提示后示范分组" };
const draft = { strengths:"示范到位", improvements:"", observation };
const sample = { ...observation, course, date, project:"项目甲", classRole:"主班", author:"导师姓名" };
const fact = { fact: "课堂组织 · 共同授课　2026-12-13 提示后完成" };

test("快录只接收白名单字段，拒绝多余评分、错误能力和空白返回", () => {
  assert.deepEqual(parseDraft(draft), draft);
  for (const bad of [{ ...draft, score:85 }, { ...draft, observation:{ ...observation, level:"已转正" } },
    { ...draft, observation:{ ...observation, isAlert:true } }, { strengths:" ", improvements:"", observation:null }])
    assert.throws(() => parseDraft(bad), AssistantError);
  for (const bad of ["", "a".repeat(1201), "虚构电话 13800000000", "a@b.com", "https://example.org"])
    assert.throws(() => validateNote(bad), AssistantError);
});

test("建议必须引用本次系统事实，拒绝重复、缺失、模型自填数字或考核结论", () => {
  const one = { ref:1, suggestion:"建议下次请新师独立示范分组" };
  assert.deepEqual(parseBrief({ items:[one] }, [fact]), [{ ...fact, suggestion:one.suggestion }]);
  for (const bad of [[], [one, one], [{ ...one, ref:2 }], [{ ...one, ref:0 }], [{ ...one, fact:"新结论" }],
    [{ ...one, suggestion:"考核已通过" }], [{ ...one, suggestion:"安排了4人" }],
    [{ ...one, suggestion:"留存率80%" }], [{ ...one, suggestion:"共2人待复查" }]]) {
    assert.throws(() => parseBrief({ items:bad }, [fact]), AssistantError);
  }
  // 正常教学建议中的数字应放行（护栏只拦统计口径与审批结论）
  const teaching = { ref:1, suggestion:"建议提问后等待5秒再点名" };
  assert.deepEqual(parseBrief({ items:[teaching] }, [fact]), [{ ...fact, suggestion:teaching.suggestion }]);
});

test("只用本项目岗位和课型入职后的结构事实，隔离原文、撤销和导师反馈", () => {
  const event = (revision:number, kind:string, props:Partial<PracticeRecord> = {}):PracticeRecord => ({
    project:sample.project, classRole:sample.classRole, occurredOn:date, course, id:String(revision), kind,
    detail:"内部描述", actorName:"项目人员", owner:"", category:"", relatedId:"", revision, dueDate:"", ...props,
  });
  const data:PracticeData = {
    ...sample, today:date, self:false, mentor:true, lead:false, onboardDate:"2026-09-01", revision:4,
    assignmentId:"内部编号", mentorName:"导师姓名",
    observations:[sample, { ...sample, date:"2026-10-01", level:"需要示范或接手" },
      { ...sample, course:"常规课", level:"独立完成" }, { ...sample, classRole:"配班", level:"稳定复现" },
      { ...sample, project:"项目乙", level:"独立完成" }, { ...sample, date:"2026-08-31", dimension:"班级经营" }],
    events:[event(1,"首次独立授课"), event(2,"撤销",{ relatedId:"1" }),
      event(3,"安排支持",{ category:"接班回访" }),
      event(4,"导师反馈",{ category:"已改善", relatedId:"3", owner:"项目", dueDate:date })],
  };
  assert.deepEqual(personalEvidence(data, course).map(e=>e.fact), [
    "课堂组织 · 共同授课　2 个月有记录，其中 2 个月的最后一次观察需要协助。2026-10-01 需要示范或接手 → 2026-12-13 提示后完成",
    "2026-12-13 安排接班回访 · 待复查", "导师已反馈，待项目确认 · 项目复查日期 2026-12-13",
  ]);
  assert.deepEqual(personalEvidence(data, "S1"), []);
});

test("项目提要只使用看板统计，支持复查与实际名单口径一致", () => {
  const person = { onboardDate:"2026-09-01", name:"敏感姓名", development:[
    { course, dates:{}, latest:[sample], waiting:false, support:[
      { type:"联合听课", date, result:"仍需支持", reviewedOn:date }, { type:"联合听课", date, result:"待复查" },
    ] },
  ] };
  const evidence = boardEvidence(projectInsights([person], course, date));
  assert.ok(!JSON.stringify(evidence).includes("姓名"));
  assert.ok(evidence.some(e => e.metric === "课堂组织"));
  assert.ok(!evidence.some(e => e.metric === "需要教学支持"));
  assert.match(evidence.find(e => e.metric === "联合听课")!.fact, /安排 2 次，项目已复查 1 次，其中已改善 0 次，待复查 1 次/);
  assert.deepEqual(boardEvidence(projectInsights([person], "S1", date)), []);
});

test("网关限定双模型，截断和上游故障不会返回半成品或服务端报错正文", async t => {
  const original = process.env.MENSHEN_API_KEY;
  process.env.MENSHEN_API_KEY = "local-test-only";
  t.after(() => {
    if (original === undefined) delete process.env.MENSHEN_API_KEY;
    else process.env.MENSHEN_API_KEY = original;
  });
  const calls:string[] = [];
  let mode = "stop";
  t.mock.method(global, "fetch", async (url:string, init:RequestInit) => {
    assert.equal(url, "https://menshen.xdf.cn/v1/chat/completions");
    assert.equal(init.redirect, "error");
    const body = JSON.parse(String(init.body));
    assert.equal(body.enable_thinking, body.model === "qwen3.8-flash" ? false : undefined);
    calls.push(body.model);
    if (mode === "error") return new Response("private upstream error", {status:401});
    const content = JSON.stringify(body.model === "deepseek-v4.1-flash" ? draft : { items:[{ref:1,suggestion:"观察后续分组表现"}] });
    const model = body.model === "deepseek-v4.1-flash" ? "deepseek-v4-1-flash-261017" : body.model;
    return Response.json({ model, choices:[{ finish_reason:mode, message:{content} }] });
  });
  const { signal } = new AbortController();
  assert.deepEqual(await draftLog(course, "虚构分组", signal), { model:"deepseek-v4-1-flash-261017", draft });
  assert.equal((await writeBrief("personal", course,[fact],signal)).items[0].fact, fact.fact);
  mode = "length";
  await assert.rejects(writeBrief("board", course,[fact],signal),/未获得完整/);
  mode = "error";
  await assert.rejects(draftLog(course,"虚构",signal),/模型服务暂不可用/);
  assert.deepEqual(calls,["deepseek-v4.1-flash","qwen3.8-flash","qwen3.8-flash","deepseek-v4.1-flash"]);
});

test("跨月提要保留早前协助记录，项目只收到去重人数和名单入口", () => {
  const observations = ["07","08","09","10","11","12"].map((m,i) => ({
    ...sample, date:"2026-"+m+"-01", level:i === 0 || i === 5 ? "提示后完成" : "独立完成",
  }));
  const data:PracticeData = {
    ...sample, observations, events:[], today:date, self:false, mentor:true, lead:false, onboardDate:"2026-07-01",
    revision:0, assignmentId:"内部编号", mentorName:"导师姓名",
  };
  const [row] = personalEvidence(data, course);
  assert.match(row.fact,/6 个月有记录，其中 2 个月.*2026-07-01.*2026-12-01/);
  assert.doesNotMatch(row.fact,/2026-08-01|导师姓名|示范分组/);
  const change = { dimension:sample.dimension, setting:sample.setting, earlierDate:"2026-07-01", earlierLevel:"提示后完成", date, level:sample.level };
  const development = [{ course, latest:[sample], dates:{}, waiting:false, support:[], changes:[change] }];
  const board = boardEvidence(projectInsights([{ ...data, development }],course,date));
  assert.deepEqual(board.find(item => item.metric === "跨月需要协助"),{ metric:"跨月需要协助", fact:"跨月需要协助 1 人" });
  assert.doesNotMatch(JSON.stringify(board),/2026-|导师姓名|示范分组|内部编号/);
});
