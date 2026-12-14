import assert from "node:assert/strict";
import test from "node:test";
import { arrangements, developmentSnapshot, elapsed, intervals, median, monthlyHistory, supportComparisons, trajectories } from "../src/lib/development";
import { projectInsights } from "../src/lib/project-insights";
import { dimensions, type EventFields } from "../src/lib/practice";
import type { DashboardTeacher } from "../src/lib/workbench";

const scope = { project:"双语故事", classRole:"主班" };
const course = "体验课", today = "2026-12-13";
function event(revision:number,kind:string,extra:Partial<EventFields> = {}): EventFields {
  return { ...scope, course, kind, revision, id:String(revision), occurredOn:today, relatedId:"",
    category:"", owner:"", dueDate:"", ...extra };
}
const observation = { dimension:"课堂组织", setting:"共同授课", level:"独立完成", date:today };
const teacher: DashboardTeacher = { ...scope, name:"示例", id:"a", stage:"项目试用期", mentorName:"",
  mentorId:null, onboardDate:"2026-12-01", mentorshipLogs:[], teachingMetrics:[], churnRecord:null, probationReview:null };

test("同能力按教学场景分组，待观察不作为进退依据，保留事实历史", () => {
  const groups = trajectories([
    { ...observation, date:"2026-12-09", level:"提示后完成" }, observation,
    { ...observation, date:"2026-12-10", level:"待观察" },
    { ...observation, date:"2026-12-12", setting:"模拟磨课", level:"待观察" },
    { ...observation, date:"2026-12-11", setting:"模拟磨课" },
  ]);
  assert.equal(groups.length,2);
  assert.equal(groups[0].previous?.level,"提示后完成");
  assert.equal(groups[0].history.length,3);
  assert.equal(groups[1].previous,undefined);
  assert.equal(groups[1].current.level,"待观察");
});

test("用时采用日历差，保留当天、排除倒序及不完整日期，支持偶数中位数", () => {
  assert.equal(elapsed(today,today),0);
  assert.equal(elapsed("2024-02-28","2024-03-01"),2);
  assert.equal(elapsed("2026-02-29",today),null);
  assert.equal(elapsed(today,"2026-10-02"),null);
  assert.equal(median([0,10,1,2]),1.5);
  assert.equal(median([]),null);
  const time = intervals("2026-12-01",{ ready:"2026-12-08", solo:"2026-12-04", stable:today });
  assert.equal(time["入职 → 独立授课"],3);
  assert.equal(time["建议试教 → 独立授课"],null);
  assert.equal(time["独立授课 → 稳定履职"],9);
  assert.equal(time["入职 → 稳定履职"],12);
});

test("按支持安排归并，反馈不算项目复查，已调整与重复复查分开计数", () => {
  const rows = [
    event(1,"安排支持",{category:"协调负荷"}),event(2,"导师反馈",{relatedId:"1", category:"已改善"}),
    event(3,"安排支持",{category:"接班回访",relatedId:"2"}),event(4,"导师反馈",{relatedId:"3", category:"仍需支持"}),
    event(5,"复查",{relatedId:"4",category:"仍需支持"}),event(6,"复查",{relatedId:"5",category:"已改善"}),
    event(7,"安排支持",{category:"联合听课"}),event(8,"导师反馈",{relatedId:"7",category:"已改善"}),
  ];
  assert.deepEqual(arrangements(rows.reverse()).map(a => a.result),["已调整","已改善","待复查"]);
});

test("同一人多场景按能力去重，跨项目、跨岗位、撤销、入职前和其他课型不混入", () => {
  const sample = { ...scope, dimension:"课堂组织", setting:"共同授课", level:"提示后完成", evidence:"不应返回" };
  const development = developmentSnapshot({
    ...scope, onboardDate:teacher.onboardDate,
    mentorshipLogs: [
      {courseLevel:course, logDate:today, observation:sample},
      {courseLevel:course, logDate:today, observation:{ ...sample, setting:"独立整课" }},
      {courseLevel:course, logDate:today, observation:{ ...sample, dimension:"班级经营",classRole:"配班" }},
      {courseLevel:course, logDate:"2026-11-30", observation:{ ...sample, dimension:"教学效果" }},
      {courseLevel:course, logDate:today, observation:{ ...sample, dimension:"教学专业",project:"其他" }},
    ],
    practiceEvents:[event(1,"建议独立试教",{ occurredOn:"2026-12-11" }),event(2,"首次独立授课"),
      event(3,"撤销",{ relatedId:"2" }),event(4,"首次独立授课",{ course:"S1" })],
  },today);
  assert.ok(!JSON.stringify(development).includes("不应返回"));
  const people = [{ ...teacher, development }, { ...teacher,id:"b",development:[] }, { ...teacher,id:"c" }];
  const view = projectInsights(people,course,today);
  assert.equal(view.total,2);
  assert.equal(view.recorded,1);
  assert.deepEqual(view.cards.map(c => c.rows.length),[1,1,0,0,0,1]);
  assert.equal(view.waitDays,2);
  assert.match(view.cards[1].rows[0].text,/已等 2 天/);
  assert.deepEqual(view.skills.map(s=>s.title).sort(),[...dimensions].sort());
  assert.deepEqual(view.skills.filter(s=>s.sample).map(s=>[s.title,s.sample]),[["课堂组织",1]]);
  assert.equal(view.times[2].days,null);
  assert.equal(projectInsights(people,"S1",today).times[2].days,12);
});

test("跨年按月末次观察，间隔月份不补值，待观察不沿用旧结论", () => {
  const group = trajectories([
    { ...observation, date:"2025-12-10", level:"提示后完成" },
    { ...observation, date:"2025-12-10", level:"需要示范或接手" },
    { ...observation, date:"2026-02-02", level:"提示后完成" },
    { ...observation, date:"2026-02-12" },
    { ...observation, date:"2026-12-10", level:"待观察" },
  ])[0];
  const now = monthlyHistory(group.history);
  assert.deepEqual(now.months.map(m => m.level), ["待观察","独立完成","提示后完成"]);
  assert.equal(now.assisted,1);
  assert.equal(now.change,undefined);
  const february = monthlyHistory(group.history.slice(1));
  assert.equal(february.change?.earlierDate,"2025-12-10");
  assert.equal(february.change?.level,"独立完成");
});

test("同场景跨月再次需要协助按人去重，跨场景、课型与待观察不计入", () => {
  const log = (logDate:string, level:string, setting = "共同授课", courseLevel = course) => ({
    logDate, courseLevel, observation: { ...scope, dimension:"课堂组织", setting, level },
  });
  const onboardDate = "2026-08-01";
  const rows = [
    log("2026-09-15","提示后完成"),log("2026-10-10","独立完成"),log(today,"提示后完成"),
    log("2026-09-15","需要示范或接手","片段教学"),log(today,"提示后完成","片段教学"),
    log("2026-09-15","提示后完成","模拟磨课"),log(today,"独立完成","模拟磨课"),
    log("2026-09-15","提示后完成","独立整课"),log(today,"待观察","独立整课"),
    log("2026-09-15","提示后完成","班级跟进","S1"),log(today,"提示后完成","班级跟进"),
  ];
  const development = developmentSnapshot({ ...scope, onboardDate, mentorshipLogs:rows, practiceEvents:[] },today);
  const view = projectInsights([{ ...teacher, onboardDate, development }],course,today);
  assert.deepEqual(view.monthly.map(c => c.rows.length),[1,1]);
  assert.match(view.monthly[0].rows[0].text,/共同授课.*2026-09-15.*片段教学/);
  assert.doesNotMatch(view.monthly[0].rows[0].text,/模拟磨课|独立整课|班级跟进/);
  assert.match(view.monthly[1].rows[0].text,/模拟磨课/);
});

test("安排前后比较排除同日、后续新安排及异场景，保留项目最后结论", () => {
  const plans = [
    event(1,"安排支持",{ occurredOn:"2026-10-01", category:"联合听课" }),
    event(2,"复查",{ relatedId:"1", occurredOn:"2026-10-10", category:"仍需支持" }),
    event(3,"复查",{ relatedId:"2", occurredOn:"2026-10-20", category:"已改善" }),
    event(4,"安排支持",{ occurredOn:"2026-12-01", category:"课堂练习" }),
  ];
  const groups = trajectories([
    { ...observation, date:"2026-09-10", level:"提示后完成" },
    { ...observation, date:"2026-10-01", level:"需要示范或接手" },
    { ...observation, date:"2026-10-17" },
    { ...observation, date:"2026-10-18", setting:"独立整课" },
    { ...observation, date:"2026-12-01", level:"需要示范或接手" },
    { ...observation, date:today, level:"待观察" },
  ]);
  const [recent,earlier] = supportComparisons(plans, groups);
  assert.deepEqual(recent.pairs,[]);
  assert.deepEqual(earlier.pairs,["课堂组织 · 共同授课　2026-09-10 提示后完成 → 2026-10-17 独立完成"]);
  assert.equal(earlier.title,"2026-10-01 安排联合听课 · 2026-10-20 项目复查已改善");
});

test("支持安排以最后有效项目复查判断，导师反馈和暂无机会不计改善",()=>{
  const practiceEvents=[event(1,"安排支持",{category:"联合听课"}),
    event(2,"导师反馈",{relatedId:"1",category:"已改善"}),
    event(3,"复查",{relatedId:"2",category:"暂无观察机会"}),
    event(4,"复查",{relatedId:"3",category:"已改善"}),
    event(5,"撤销",{relatedId:"4"})];
  const development=developmentSnapshot({...teacher,...scope,mentorshipLogs:[],practiceEvents},today);
  const [m]=projectInsights([{...teacher,development}],course,today).measures;
  assert.deepEqual([m.feedback,m.reviewed,m.unobserved,m.assessed,m.improved],[1,1,1,0,0]);
  assert.equal(arrangements(practiceEvents.slice(0,4))[0].result,"已改善");
});
