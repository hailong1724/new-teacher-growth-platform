import test from "node:test";
import assert from "node:assert/strict";
import { parseRolePermissions } from "../src/lib/rbac";
import { practiceQueue, projectLead, courseState, type EventFields } from "../src/lib/practice";
import { buildQueue, type DashboardTeacher } from "../src/lib/workbench";

const project = "双语故事", classRole = "主班", today = "2026-12-13";
const event = (revision: number, kind: string, changes: Partial<EventFields> = {}): EventFields => ({
  id: String(revision), project, classRole, course: "常规课", kind, relatedId: "", revision,
  occurredOn: today, category: "", owner: "", dueDate: "", ...changes,
});
test("跨课型、跨项目与换岗不混算，撤销后原来的等待状态恢复", () => {
  const rows = [event(1,"建议独立试教"), event(2,"首次独立授课",{ course:"体验课" }),
    event(3,"首次独立授课",{ project:"其他" }), event(4,"首次独立授课",{ classRole:"配班" })];
  const queue = practiceQueue(rows, project, classRole, today);
  assert.deepEqual(queue.map(e => [e.course, e.waiting, e.visit]), [["体验课", false, true], ["常规课", true, false]]);
  rows.push(event(5,"首次独立授课"), event(6,"撤销",{ relatedId: "5" }));
  assert.deepEqual(practiceQueue(rows, project, classRole, today), queue);
  assert.equal(courseState([event(1, "首次真实授课")]).waiting, false);
});

test("同一人不同课型的项目协调和导师复查能同时筛到，只显示一次", () => {
  const events = [event(1, "建议独立试教"), event(2, "安排支持", {
    course: "体验课", category: "联合听课", owner: "导师", dueDate: today })];
  const t: DashboardTeacher = {
    id:"a", project, name:"新师", stage:"独立阶段", onboardDate:"2026-08-01",
    mentorshipLogs:[], mentorId:"b", mentorName:"导师", teachingMetrics:[], probationReview:null,
    churnRecord:null, practiceQueue: practiceQueue(events, project, classRole, today),
  };
  const opts = { projects:[project], role:"project_supervisor" as const, today, early:7, late:14,
    manageMentors:false, approve:false, managePractice:true };
  const rows = buildQueue([t], opts);
  assert.equal(rows.length,1);
  for (const k of ["support","mine","waiting","opportunity","recheck"] as const) assert.ok(rows[0].keys.has(k));
  assert.ok(!buildQueue([t], { ...opts, managePractice:false })[0].keys.has("mine"));
  assert.equal(buildQueue([{ ...t, stage:"已离职" }], opts).length, 0);
});

test("上岗权限由项目角色及管辖范围决定，单独授予月报权限不能写入", () => {
  const roles = parseRolePermissions();
  const user = { roles: ["project_supervisor" as const], permissions: roles.project_supervisor, projects:[project] };
  assert.ok(projectLead(user,project));
  assert.ok(!projectLead(user,"其他"));
  assert.ok(!projectLead({ ...user, permissions:["manage_metrics"] },project));
  assert.ok(!projectLead({ ...user, roles:["mentor"] },project));
  assert.ok(!parseRolePermissions('{"mentor":["manage_practice"]}').mentor.includes("manage_practice"));
});

test("已完成排课协调不抵扣上岗回访，导师反馈后还需项目确认，后续新接班再触发", () => {
  const rows = [event(1,"首次独立授课"), event(2,"安排支持",{ category:"协调负荷" }),
    event(3,"复查",{ relatedId:"2", category:"已改善" })];
  assert.equal(courseState(rows).visit,true);
  rows.push(event(4,"安排支持",{ category:"接班回访" }),event(5,"导师反馈",{ relatedId:"4",category:"已改善" }));
  assert.equal(courseState(rows).visit,true);
  rows.push(event(6,"复查",{ relatedId:"5",category:"已改善" }));
  assert.equal(courseState(rows).visit,false);
  rows.push(event(7,"首次持续带班"));
  assert.equal(courseState(rows).visit,true);
});

test("同一课型的两个班与听课各自跟进，交接和回执都不能代替授课", () => {
  const rows = [
    event(1, "安排支持", {owner:"导师", category:"联合听课", dueDate:today}),
    event(2, "接班交接", {owner:"导师", category:"周六班", dueDate:today}),
    event(3, "接班交接", {owner:"项目", category:"周日班", dueDate:"2027-01-01"}),
    event(4, "接班确认", {relatedId:"2", category:"需要帮助"}),
    event(5, "接班回访", {relatedId:"3", category:"已解决", course:"体验课"}),
  ];
  assert.equal(courseState(rows).task?.id, "1");
  assert.deepEqual(courseState(rows).facts, []);
  const queue = () => practiceQueue([...rows].reverse(), project, classRole, today);
  assert.equal(queue().length, 3);
  assert.equal(queue().filter(item => item.due).length, 2);
  assert.ok(!JSON.stringify(queue()).includes("周六班"));
  rows.push(event(6, "接班反馈", {relatedId:"2", owner:"项目", dueDate:today}));
  assert.equal(queue().filter(item => item.owner === "项目").length, 2);
  rows.push(event(7, "接班回访", {relatedId:"2", category:"已解决"}));
  assert.equal(queue().length, 2);
  assert.equal(queue().some(item => item.handoffId === "3"), true);
});

test("接班确认不替代上岗回访，单班回访只结束相应班级的任务", () => {
  const rows = [event(1, "首次独立授课"), event(2, "接班交接", {owner:"项目", category:"A班", dueDate:today}),
    event(3, "接班确认", {relatedId:"2", category:"已了解"}),
    event(4, "接班回访", {relatedId:"2", category:"继续跟进", owner:"项目", dueDate:"2027-01-01"})];
  assert.equal(practiceQueue(rows,project,classRole,today).length, 2);
  assert.equal(practiceQueue(rows,project,classRole,today).some(e => e.due), false);
  rows.push(event(5, "接班回访", {relatedId:"2", category:"已解决"}));
  assert.deepEqual(practiceQueue(rows,project,classRole,today), practiceQueue(rows.slice(0,1),project,classRole,today));
});

test("导师暂停时普通支持和接班任务都交项目接手，恢复后只返还未处理的安排", () => {
  const task = event(1,"安排支持",{owner:"导师",category:"联合听课",dueDate:today});
  const handoff = event(2,"接班交接",{owner:"导师",category:"周末一班",dueDate:today});
  const rows = [task,handoff];
  const queue = (online: boolean) => practiceQueue(rows,project,classRole,today,online);
  assert.deepEqual(queue(false).map(item=>item.owner),["项目","项目"]);
  assert.ok(queue(false).every(item=>item.due));
  assert.deepEqual(queue(true).map(item=>item.owner),["导师","导师"]);
  rows.push(event(3,"复查",{relatedId:task.id,category:"已改善"}));
  assert.deepEqual(queue(true).map(item=>item.handoffId),[handoff.id]);
});

test("接班求助按班保留到项目确认，暂停带教不丢失，也不提前算到期", () => {
  const rows = [event(1,"接班交接",{owner:"导师",category:"甲班",dueDate:"2027-01-02"}),
    event(2,"接班交接",{owner:"项目",category:"乙班",dueDate:"2027-01-01"}),
    event(3,"接班确认",{relatedId:"1",category:"需要帮助"})];
  const queue = (online=true) => practiceQueue(rows,project,classRole,today,online);
  assert.deepEqual(queue().map(t=>[t.handoffId,!!t.helpRequested,t.due]),[["1",true,false],["2",false,false]]);
  assert.equal(queue(false)[0].owner,"项目");
  assert.ok(queue(false)[0].helpRequested);
  rows.push(event(4,"接班反馈",{relatedId:"1",owner:"项目",dueDate:today}));
  assert.ok(queue()[0].helpRequested);
  rows.push(event(5,"接班回访",{relatedId:"1",category:"已解决"}));
  assert.ok(!queue().some(t=>t.helpRequested));
});
