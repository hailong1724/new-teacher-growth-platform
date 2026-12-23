// Run after npm run build. One isolated app and SQLite database for all 30 business dates.
// Only the child process's JS clock moves. No application clock switch or host clock change.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { startFixture, stopFixture } from "./restore-drill.mjs";

const root = realpathSync(mkdtempSync(join(tmpdir(), "kt-month-")));
const env = { PATH:process.env.PATH, HOME:root, TMPDIR:root, DATABASE_URL:"file:" + join(root,"fixture.db"),
  SESSION_SECRET:randomBytes(32).toString("hex"), NEXT_TELEMETRY_DISABLED:"1", SSO_ENABLED:"false",
  ENABLE_DEMO_ACCOUNTS:"false", MENSHEN_API_KEY:"", MENSHEN_KEY_FILE:"" };
const db = new PrismaClient({ datasourceUrl:env.DATABASE_URL });
const date = day => new Date(Date.UTC(2027,0,23+day)).toISOString().slice(0,10);
const clock = join(root,"clock.cjs");
let server, day;
function advance(next) {
  day = next;
  writeFileSync(join(root,"day"),date(next));
}

try {
  advance(1);
  // Keep elapsed milliseconds inside each simulated day for session and request timing.
  writeFileSync(clock,`
    const fs = require("node:fs"), path = require("node:path");
    if (process.env.DATABASE_URL !== "file:" + path.join(__dirname, "fixture.db")) throw Error("fixture only");
    const Real = Date, start = Real.now();
    const now = () => Real.parse(fs.readFileSync(path.join(__dirname,"day"),"utf8")+"T04:00:00Z") + Real.now() - start;
    global.Date = new Proxy(Real, {
      get(target, key) { return key === "now" ? now : target[key]; },
      apply() { return new Real(now()).toString(); },
      construct(target, args, cls) { return Reflect.construct(target, args.length ? args : [now()], cls); },
    });
  `,{flag:"wx"});
  execFileSync("node_modules/.bin/prisma",["db","push","--skip-generate"],{env});
  server = await startFixture(env,process.cwd(),clock);
  const project = "双语故事";
  const salt = randomBytes(16).toString("hex"), secret = randomBytes(20).toString("hex");
  const password = ["scrypt",salt,scryptSync(secret,salt,64).toString("hex")].join("$");
  async function actor(username,role,links={}) {
    const user = await db.user.create({data:{username,password,role,name:"模拟"+username,project,
      projectsJson:JSON.stringify([project]),...links}});
    let cookie, loginDay;
    const send = async (path,body,expected=200,method=body?"POST":"GET") => {
      if (!cookie || day-loginDay>=5) {
        const login = await fetch(server.base+"/api/auth/login",{method:"POST",body:JSON.stringify({username,password:secret})});
        assert.equal(login.status,200,"login "+username);
        cookie = login.headers.get("set-cookie").split(";")[0];
        loginDay = day;
      }
      const res = await fetch(server.base+"/api/"+path,{method,headers:{cookie,"Content-Type":"application/json"},
        body:JSON.stringify(body)});
      const data = await res.json();
      assert.ok([expected].flat().includes(res.status), "D"+day+" "+username+" "+path+" "+res.status+" "+(data.error||""));
      return {...data, httpStatus:res.status};
    };
    return {user,send,async count(id) {
      return (await send("notifications")).todos.find(t=>t.id==="todo-"+id)?.count ?? 0;
    }};
  }
  const hr = await actor("招聘","hr_lead"), team = await actor("带教主管","mentor_supervisor");
  const lead = await actor("项目主管","project_supervisor"), director = await actor("负责人","director");
  const principal = await actor("校长","principal");
  async function teacher(name) {
    const person = await db.teacherProfile.create({data:{candidateCode:name==="学员丙" ? "FY27Q1-C" : name,name,gender:"-",age:23,hometown:"-",
      university:"-",schoolTag:"普通本科",education:"本科",major:"-",majorCategory:"艺术其他",graduationYear:2025,
      certStatus:"已持证",channel:"内推",project,stage:"待入职",admissionGate:"approved"}});
    await db.admissionApproval.create({data:{teacherId:person.id,round:person.trainingRound,gate:"principal",
      decision:"通过",actorId:principal.user.id,actorName:principal.user.name,actorRole:"principal",comment:"演练"}});
    const path = "teachers/"+person.id;
    return {id:person.id, path, growth:path+"/growth",
      onboard:()=>hr.send(path,{action:"onboard",onboardDate:date(day),graduateStatus:"往届",
        verifiedBackground:{majorCategory:person.majorCategory,schoolTag:person.schoolTag,graduationYear:person.graduationYear}},200,"PATCH"),
      async row() {return (await lead.send("teachers")).teachers.find(t=>t.id===person.id);}};
  }
  const a = await teacher("学员甲"), b = await teacher("学员乙"), c = await teacher("学员丙");
  const learner = await actor("学员甲","new_teacher",{teacherProfileId:a.id});
  async function coach(name) {
    const profile = await db.mentorProfile.create({data:{name,project}});
    return {...await actor(name,"mentor",{mentorProfileId:profile.id}),id:profile.id};
  }
  const first = await coach("导师甲"), next = await coach("导师乙");
  const assign = (t,m,previousMentorId=null) => team.send("mentors/assign",{
    teacherId:t.id,mentorId:m.id,previousMentorId,reason:"本月排班调整"});
  const receive = async (t,m) => {
    const {assignmentId} = await m.send(t.growth);
    await m.send(t.growth,{action:"receive",assignmentId});
    return assignmentId;
  };
  const practice = async (t,who,fields,expected=200) => {
    const {practice:p} = await who.send(t.growth);
    return who.send(t.growth,{action:"practice",course:"常规课",assignmentId:p.assignmentId,
      project,classRole:p.classRole,revision:p.revision,occurredOn:date(day),...fields},expected);
  };
  const statuses = results => results.map(r=>r.httpStatus).sort();
  const submit = (expected=200) => next.send("probation",{teacherId:a.id,step:"mentor_submit",
    mentorScore:86,mentorRecommend:"建议转正",mentorComment:"能独立组织课堂"},expected);
  const decide = async (who,step,supervisorDecision) => who.send("probation",{teacherId:a.id,
    decisionVersion:(await who.send(a.path)).teacher.probationDecisionVersion, step,supervisorDecision,
    extendDays:7,businessScore:82,dailyScore:87,supervisorComment:"已核对当月课堂观察和服务记录"});
  let assignmentId, goalId, handoffId, taskId;
  for (let n=1;n<=30;n++) {
    advance(n);
    assert.equal((await lead.send(a.growth)).today,date(n),"服务端业务日期");
    if (n===1) {
      await assign(a,first);
      await learner.send("mentorship",{logType:"新师自打卡"},409);
      assert.equal(await team.count("mentor-assignment"),0);
    }
    if (n===2) {
      await a.onboard();
      assert.equal(await team.count("mentor-assignment"),0);
      assert.equal(await first.count("mentor-handoff"),1);
    }
    if (n===3) {
      assignmentId = await receive(a,first);
      assert.equal(await first.count("mentor-first-practice"),1);
      await hr.send(c.path,{action:"decline_offer",confirmedByCandidate:true,reason:"本人明确放弃"},200,"PATCH");
      assert.equal(await db.churnRecord.count(),0);
    }
    if (n===4) {
      const goal = await first.send(a.growth,{action:"create",assignmentId,source:"导师观察",
        title:"简明指令",practice:"请学生复述",criterion:"能完整复述",dueDate:date(5)},201);
      goalId = goal.id;
      assert.equal(await learner.count("my-practice"),1);
    }
    if (n===5) {
      const submitPractice = () => learner.send(a.growth,{action:"submit",goalId,version:1,note:"已练习复述"},[200,409]);
      assert.deepEqual(statuses(await Promise.all([submitPractice(),submitPractice()])),[200,409]);
      assert.equal(await first.count("mentor-verify"),1);
    }
    if (n===6) {
      await assign(a,next,first.id);
      assert.equal(await first.count("mentor-verify"),0);
      assert.equal(await next.count("mentor-verify"),1);
      assert.equal((await a.row()).growthSummary.received,false);
      await first.send(a.growth,undefined,403);
      assignmentId = await receive(a,next);
    }
    if (n===7) {
      await next.send(a.growth,{action:"achieve",assignmentId,goalId,version:2,note:"复述完整"});
      assert.equal(await next.count("mentor-verify"),0);
      assert.equal((await learner.send(a.growth)).goals[0].events.length,3);
      console.log("PASS D01–07 提前配对、延期报到、放弃入职、换导师与重复提交练习");
    }
    if (n===8) {
      await practice(a,lead,{kind:"接班交接",category:"周末一班",progress:"第六课",promises:"周五反馈",
        issues:"补课安排",nextStep:"共同备课",owner:"导师",dueDate:date(12)});
      handoffId = (await learner.send(a.growth)).practice.events[0].id;
      assert.equal(await learner.count("class-handoff"),1);
    }
    if (n===9) {
      await practice(a,learner,{kind:"接班确认",relatedId:handoffId,category:"需要帮助",detail:"请一起备课"});
      assert.equal(await learner.count("class-handoff"),0);
      const request = (await a.row()).practiceQueue.find(q=>q.handoffId===handoffId);
      assert.equal(request.helpRequested,true);
      assert.equal(request.owner,"导师");
      assert.equal(request.due,false);
    }
    if (n===10) {
      await b.onboard();
      assert.equal(await team.count("mentor-assignment"),1);
      await assign(b,next);
      await receive(b,next);
      assert.equal((await b.row()).onboardDate,date(10));
    }
    if (n===11) {
      await practice(b,lead,{kind:"安排支持",category:"联合听课",owner:"导师",dueDate:date(12),detail:"观察课堂互动"});
      taskId = (await lead.send(b.growth)).practice.events[0].id;
      await practice(b,lead,{kind:"复查",relatedId:taskId,category:"已改善",detail:"导师在岗时不得代办"},403);
      assert.equal(await next.count("mentor-practice"),2);
      assert.equal(await lead.count("project-practice"),0);
    }
    if (n===12) {
      await team.send("mentors",{id:next.id,status:"暂停带教"},200,"PATCH");
      assert.equal(await next.count("mentor-practice"),0);
      assert.equal(await lead.count("project-practice"),2,"导师暂停时，班级交接和联合听课都需项目接手");
      for (const person of [a,b]) {
        const [item] = (await person.row()).practiceQueue;
        assert.equal(item.owner,"项目");
        assert.equal(item.due,true);
      }
      await practice(b,lead,{kind:"安排支持",category:"联合听课",owner:"导师",dueDate:date(14),detail:"另约"},400);
    }
    if (n===13) {
      await practice(b,lead,{kind:"复查",relatedId:taskId,category:"已改善",detail:"已完成联合听课"});
      assert.equal(await lead.count("project-practice"),1);
    }
    if (n===14) {
      await team.send("mentors",{id:next.id,status:"可带教"},200,"PATCH");
      assert.equal(await next.count("mentor-practice"),1);
      assert.equal(await lead.count("project-practice"),0);
      assert.equal((await a.row()).practiceQueue[0].due,true);
      assert.deepEqual((await b.row()).practiceQueue,[]);
    }
    if (n===15) {
      await practice(a,next,{kind:"接班反馈",relatedId:handoffId,detail:"一起备课后请项目确认"});
      assert.equal(await lead.count("project-practice"),1);
    }
    if (n===16) {
      await practice(a,lead,{kind:"接班回访",relatedId:handoffId,category:"已解决",detail:"已核实补课安排"});
      assert.equal(await lead.count("project-practice"),0);
      assert.equal((await a.row()).growthEvidence.taught,false);
      assert.equal((await a.row()).practiceQueue.some(q=>q.helpRequested),false);
      console.log("PASS D08–16 跨月接班、联合听课、导师暂停与恢复、延后回访");
    }
    if (n===17) {
      const {log} = await next.send("mentorship",{teacherId:a.id,logType:"带教观察",courseLevel:"常规课",
        score:70,strengths:"指令简明",improvements:"请安排联合听课"},201);
      assert.equal(await lead.count("teaching-alerts"),1);
      const resolve = (who,note) => who.send("mentorship",{action:"resolve_alert",id:log.id,alertActionNote:note},[200,409],"PATCH");
      const outcomes = await Promise.all([resolve(lead,"项目已陪课"),resolve(team,"导师团队已听课")]);
      assert.deepEqual(statuses(outcomes),[200,409],"只允许一位主管完成同一条协助");
      const saved = await db.mentorshipLog.findUniqueOrThrow({where:{id:log.id}});
      assert.equal(saved.alertActionNote,outcomes.find(r=>r.httpStatus===200).log.alertActionNote);
      assert.equal(await lead.count("teaching-alerts"),0);
      assert.equal(await team.count("teaching-alerts"),0);
    }
    if (n===18) {
      const {log} = await learner.send("mentorship",{logType:"新师自打卡",improvements:"怎样鼓励学生开口？"},201);
      assert.equal(await next.count("unreplied-checkins"),1);
      const reply = note => next.send("mentorship",{action:"reply_checkin",id:log.id,mentorReply:note},[200,409],"PATCH");
      const results = await Promise.all([reply("先和同桌练习"),reply("用一句话提示")]);
      assert.deepEqual(statuses(results),[200,409],"两个窗口不能互相覆盖打卡回复");
      assert.equal(await next.count("unreplied-checkins"),0);
      assert.equal((await learner.send("notifications")).notifications.filter(v=>v.eventType==="checkin_reply").length,1);
      const feedback = (await learner.send(a.path)).teacher.mentorshipLogs.find(l=>l.id===log.id);
      assert.equal(feedback.mentorReply,results.find(r=>r.httpStatus===200).log.mentorReply);
      assert.equal((await reply(feedback.mentorReply)).httpStatus,200);
      assert.equal((await learner.send("notifications")).notifications.filter(v=>v.eventType==="checkin_reply").length,1);
      const change = (text,expected) => next.send("mentorship",{action:"reply_checkin",id:log.id,
        mentorReply:text,previousReply:feedback.mentorReply,question:log.improvements},expected,"PATCH");
      await change("先同桌练习，再请自愿分享的同学发言",200);
      await change("另一窗口的旧稿",409);
      const corrected = (await learner.send(a.path)).teacher.mentorshipLogs.find(l=>l.id===log.id);
      assert.equal(corrected.mentorReply,"先同桌练习，再请自愿分享的同学发言");
      console.log("PASS D17–18 多人同时处理协助、重复回复打卡与新师通知");
    }
    if (n===19) {
      await practice(a,lead,{kind:"首次真实授课",detail:"实际完成一节课"});
      assert.equal((await a.row()).growthEvidence.taught,true);
      await submit();
      assert.equal(await lead.count("probation-pending"),1);
    }
    if (n===20) {
      await decide(lead,"supervisor_approve","延期");
      assert.equal(await lead.count("probation-pending"),0);
      assert.equal(await director.count("probation-pending"),1);
      assert.deepEqual((await learner.send(a.path)).teacher.probationReview,{status:"待复核",extendUntil:null});
    }
    if (n===21) {
      const {review} = await decide(director,"manager_review","延期");
      assert.equal(review.extendUntil,date(28));
      assert.equal(await director.count("probation-pending"),0);
    }
    if (n>=21 && n<=28) {
      assert.equal(await next.count("mentor-extension"),0);
      assert.equal((await learner.send(a.path)).teacher.probationReview.extendUntil,date(28));
      if (n===28) await submit(409);
    }
    if (n===29) {
      assert.equal(await next.count("mentor-extension"),1);
      await submit();
      assert.equal(await next.count("mentor-extension"),0);
      assert.equal(await lead.count("probation-pending"),1);
    }
    if (n===30) {
      // No January report in this fixture. The supervisor's approval still needs review.
      await decide(lead,"supervisor_approve","同意转正");
      assert.equal((await a.row()).stage,"项目试用期");
      assert.equal(await director.count("probation-pending"),1);
      await decide(director,"manager_review","同意转正");
      assert.equal(await director.count("probation-pending"),0);
      assert.equal(await lead.count("probation-pending"),0);
      assert.equal((await learner.send(a.path)).teacher.stage,"独立阶段");
      assert.equal((await b.row()).stage,"项目试用期");
      assert.equal(await db.churnRecord.count(),0);
      console.log("PASS D19–30 实际授课、延期复核、观察截止日、重报和最终审批");
    }
    assert.equal(await hr.count("hr-onboard"),n===1?3:n===2?2:n<10?1:0);
    if (n<10) assert.equal((await b.row()).onboardDate,null);
    if (n>=3) assert.equal((await db.teacherProfile.findUniqueOrThrow({where:{id:c.id}})).stage,"已放弃入职");
  }
  const path = "analytics/hiring-portrait";
  const other = await teacher("其他项目");
  await db.teacherProfile.update({where:{id:other.id},data:{candidateCode:"FY27Q2-X",project:"科学素养"}});
  const all = await lead.send(path);
  assert.deepEqual(all.batchOptions,["FY27Q1"]);
  assert.equal(all.sampleSummary.totalTeachers,3);
  assert.equal(all.sampleSummary.onboardedCount,2);
  const batch = await lead.send(path+"?batch=FY27Q1");
  assert.equal(batch.sampleSummary.totalTeachers,1);
  assert.equal(batch.evaluatedCount,0);
  assert.equal(batch.sampleSummary.onboardedCount,0);
  assert.equal(batch.sampleSummary.observedCount,0);
  assert.ok(!JSON.stringify(batch).includes("FY27Q1-C"));
  assert.equal((await lead.send(path+"?batch=FY27Q2")).sampleSummary.totalTeachers,0);
  await lead.send(path+"?batch=FY27Q2&project="+encodeURIComponent("科学素养"),undefined,403);
  await learner.send(path+"?batch=FY27Q1",undefined,403);
  console.log("PASS 按项目及批次隔离档案，未入职人员不计入留任");
  console.log("PASS 30 个连续业务日期 "+date(1)+" 至 "+date(30));
} finally {
  await stopFixture(server?.child);
  await db.$disconnect();
  rmSync(root,{recursive:true,force:true});
}
