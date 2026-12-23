import { growthSummary } from "../src/lib/growth";
import test from "node:test";
import assert from "node:assert/strict";
import { followUpPage, buildQueue, outcome, previousMonth, supervisionDelay, type DashboardTeacher } from "../src/lib/workbench";

const t: DashboardTeacher = {
  id: "1", name: "测试新师", project: "科学素养", stage: "项目试用期", onboardDate: "2026-01-01",
  mentorId: "2", mentorName: "测试导师", probationReview: null, mentorshipLogs: [],
  teachingMetrics: [], churnRecord: null,
};
const opts = { projects: [t.project], role: "project_supervisor" as const, approve: true,
  manageMentors: false, early: 7, late: 14, today: "2026-04-01" };

test("主管能看见待复核，但只有经理视角且具有审批权限才是本人事项", () => {
  const review = { ...t, probationReview: { status: "待复核" } };
  assert.ok(!buildQueue([review], opts)[0].keys.has("mine"));
  assert.ok(buildQueue([review], { ...opts, role: "project_manager" })[0].keys.has("mine"));
  assert.ok(!buildQueue([review], { ...opts, role: "project_manager", approve: false })[0].keys.has("mine"));
  assert.ok(buildQueue([{ ...t, probationReview: { status: "待主管审批" } }], opts)[0].keys.has("mine"));
});

test("仅接收方有跨项目接收待办，其他项目档案不会混入", () => {
  const transfer = { ...t, stage: "职前培训中", pendingTransferProject: "双语故事" };
  assert.equal(buildQueue([transfer], opts).length, 0);
  const rows = buildQueue([t, transfer], { ...opts, projects: ["双语故事"] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].actions[0].href, "/admissions?queue=transfer&candidate=1");
});

test("本人打卡不刷新带教日期，多条提醒按人去重，保留待本人和待他人两种状态", () => {
  const alert = { logType: "磨课记录", logDate: "2026-03-01", isAlert: true, alertStatus: "待处理" };
  const rows = buildQueue([{ ...t, mentorshipLogs: [
    { ...alert, logType: "新师自打卡", logDate: opts.today, isAlert: false }, alert, alert,
  ] }], opts);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, alert.logDate);
  assert.deepEqual(rows[0].actions.map(a => a.key), ["assist", "overdue"]);
  assert.ok(rows[0].keys.has("waiting") && rows[0].keys.has("mine"));
  assert.equal(supervisionDelay("2026-03-25", 4, 7, 14, opts.today), false);
  assert.equal(supervisionDelay("2026-03-24", 4, 7, 14, opts.today), true);
  assert.equal(supervisionDelay("2026-03-24", 5, 7, 14, opts.today), false);
});

test("入职月份跨年对比，留存、转正周期与最新月报取各自证据", () => {
  assert.equal(previousMonth("2026-01"), "2025-12");
  const data = outcome([t, { ...t, stage: "岗前培训中", onboardDate: null },
    { ...t, stage: "短期离职", churnRecord: { leaveDate: "2026-01-28" } },
    { ...t, stage: "独立阶段", probationReview: { status: "已锁定", approvedAt: "2026-03-01" },
      teachingMetrics: [{ teachingComplaints: 1, serviceComplaints: 0, period: "2026-03", trialConversionRate: 0 }] },
  ], opts.today);
  assert.equal(data.started.length, 3);
  assert.equal(data.windows[1].retention, 100);
  assert.equal(data.windows[4].retention, 66.7);
  assert.equal(data.days, 59);
  assert.equal(data.complaints.length, 1);
});


test("交接按当前指派生效，目标按人入队，待验证与到期可重合", () => {
  const input = {
    mentorId: t.mentorId, assignmentLogs: [{ id: "new" }],
    handoffReceipts: [{ mentorId: "2", assignmentId: "old" }],
    growthGoals: [
      { status: "待验证", dueDate: opts.today }, { status: "继续练习", dueDate: "2026-04-04" },
      { status: "已达成", dueDate: "2026-01-02" }, { status: "已撤回", dueDate: "2026-01-01" },
    ],
  };
  const plan = growthSummary(input, opts.today);
  assert.deepEqual(plan, { received: false, open: 2, pending: 1, due: 1, completed: 1, nextDate: opts.today });
  const person = { ...t, growthSummary: plan };
  const [row] = buildQueue([person], opts);
  assert.ok((["handoff", "due", "verify", "waiting"] as const).every(k => row.keys.has(k)));
  assert.ok(!row.keys.has("mine"));
  assert.equal(row.actions.find(a => a.key === "verify")?.href, "/teachers/1?tab=mentor");
  assert.equal(buildQueue([{ ...person, stage: "独立阶段" }], opts).length, 1);
  assert.equal(buildQueue([{ ...person, stage: "独立阶段", growthSummary: { ...plan, open: 0, pending: 0, due: 0 } }], opts).length, 0);
  assert.equal(buildQueue([{ ...person, stage: "已离职" }], opts).length, 0);
  assert.equal(buildQueue([{ ...person, project: "外部", pendingTransferProject: t.project }], opts)[0].keys.has("verify"), false);
});

test("离职遗留只保留未结协助，按离职日停止计时，结案后退出清单",()=>{
  const alert={logType:"带教观察",logDate:"2026-01-10",isAlert:true,alertStatus:"待处理"};
  const former={...t,id:"former",stage:"短期离职",churnRecord:{leaveDate:"2026-01-14"},
    probationReview:{status:"待主管审批"},mentorshipLogs:[alert]};
  const rows=buildQueue([t,former],opts);
  assert.equal(rows.filter(r=>r.keys.has("all")).length,1);
  const item=rows.find(r=>r.keys.has("departed"))!;
  assert.deepEqual([...item.keys],["departed"]);
  assert.equal(item.tenure,14);
  assert.deepEqual(item.actions.map(a=>a.key),["assist"]);
  assert.equal(buildQueue([{...former,churnRecord:{leaveDate:"2099-01-01"}}],opts)[0].tenure,null);
  assert.equal(buildQueue([{...former,mentorshipLogs:[{...alert,alertStatus:"已处理"}]}],opts).length,0);
});

test("同月客诉覆盖排除当月新入职与离职，漏填可同时有已知客诉",()=>{
  const zero={period:"2026-03",teachingComplaints:0,serviceComplaints:0,trialConversionRate:null};
  const view=outcome([t,{...t,id:"2",teachingMetrics:[{...zero,period:"2026-04"},{...zero,serviceComplaints:null,teachingComplaints:2}]},
    {...t,id:"3",teachingMetrics:[zero]},{...t,id:"4",onboardDate:opts.today},{...t,id:"5",churnRecord:{leaveDate:"2026-03-15"}}],opts.today);
  assert.equal(view.reports,1);
  assert.equal(view.expected.length,3);
  assert.deepEqual(view.complaints.map(x=>x.id),["2"]);
  assert.deepEqual(view.gaps.map(x=>x.id),["1","2"]);
});

test("导师接收后尚无练习时项目能看到，安排后或已有达成记录时不重复提醒", () => {
  const plan = {received:true, open:0, completed:0, due:0, pending:0};
  const has = (status: Partial<typeof plan>) => buildQueue([{...t, growthSummary:{...plan,...status}}],opts)[0].keys.has("firstPractice");
  assert.equal(has({}),true);
  assert.equal(has({received:false}),false);
  assert.equal(has({open:1}),false);
  assert.equal(has({completed:1}),false);
  assert.equal(buildQueue([{...t,stage:"待入职",mentorId:null,bookingBlocked:true}],opts).length,0);
});

test("两班同课型时，项目动作定位到本人负责的交接单，按约定日期排序", () => {
  const entry = { course: "常规课", owner: "项目", label: "班级回访", waiting: false, due: true, visit: false };
  const practiceQueue = [
    { ...entry, owner:"导师", dueDate:"2026-03-29", handoffId:"mentor" },
    { ...entry, dueDate:"2026-03-30", handoffId:"class/a?x", handoffNumber:9 },
  ];
  const [row] = buildQueue([{...t, practiceQueue}], {...opts, managePractice:true});
  const links = row.actions.filter(a => ["recheck","support"].includes(a.key));
  assert.equal(links.length,2);
  assert.equal(new URL(links.find(a => a.mine)!.href,"http://localhost").searchParams.get("handoff"),"class/a?x");
  assert.match(links.find(a => !a.mine)!.href,/handoff=mentor/);
  assert.equal(new URL(links[0].href,"http://localhost").hash,"#practice");
});

test("同为待我处理，今天和已到期的回访按约定日排在未来事项之前", () => {
  const item = (id:string, date:string) => ({...t, id, practiceQueue:[{
    course:"常规课", label:"班级回访", owner:"项目", due:date<=opts.today, dueDate:date, visit:false, waiting:false,
  }]});
  const rows = buildQueue([item("以后","2026-04-10"),item("今天",opts.today),item("之前","2026-03-29")],
    {...opts, managePractice:true});
  assert.deepEqual(rows.map(r => r.teacher.id), ["之前","今天","以后"]);
});

test("长名单按当前筛选分页，调整项目或关键词回到首页，返回档案列表时恢复原页", () => {
  const roster = Array.from({length:33}, (_,i) => i + 1);
  const saved = {scope:"全部", page:3};
  const third = followUpPage(roster, "全部", saved);
  assert.deepEqual(third.items,[21,22,23,24,25,26,27,28,29,30]);
  assert.equal(third.totalPages,4);
  assert.equal(followUpPage(roster,"另一个项目",saved).page,1);
  assert.deepEqual(followUpPage(roster.slice(0,12),"全部",saved).items,[11,12]);
  assert.deepEqual(followUpPage([], "全部",saved).items,[]);
  assert.equal(followUpPage(roster,"全部",{scope:"全部",page:NaN}).page,1);
});

test("实际入职日期未核实的新师不标为待首次带教", () => {
  for (const onboardDate of [null,"2026-02-30","2027-01-01"]) {
    const row = buildQueue([{...t,onboardDate}],opts)[0];
    assert.equal(row.keys.has("overdue"),false);
  }
  assert.equal(buildQueue([t],opts)[0].keys.has("overdue"),true);
});

test("项目需协助包含接班求助，同人只列一次，不改变导师负责事项的权限",()=>{
  const task={course:"常规课",owner:"导师",dueDate:"2026-04-10",due:false,visit:false,waiting:false,
    label:"接班需协助",handoffId:"one",helpRequested:true};
  const rows=buildQueue([t,{...t,id:"help",practiceQueue:[task,{...task,handoffId:"two"}]}],{...opts,managePractice:true});
  assert.equal(rows[0].teacher.id,"help");
  assert.equal(rows.filter(r=>r.keys.has("assist")).length,1);
  assert.ok(!rows[0].keys.has("mine"));
  assert.equal(rows[0].practice.length,2);
  assert.ok(!rows[0].actions.some(a=>a.label==="处理协助"));
});
