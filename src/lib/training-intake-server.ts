import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { ensureNewTeacherAccount } from "./teacher-account";
import { RuleConflict } from "./preservice-rule-lock";
import { permitsProject } from "./role-projects";
import { plans, validateList } from "./training-intake";
import { recordImports } from "./batch-removal";

export async function preparePlan(tx: Prisma.TransactionClient, id: string | null) {
  const plan = plans.find(p => p.id === id);
  if (!plan) return;
  const items = plan.scores.map((maxScore,i) => ({
    code:"trainingDay"+(i+1), day:"第"+(i+1)+"天", label:"第"+(i+1)+"天综合", category:"任务", maxScore, defaultScore:0,
  }));
  await tx.preServiceTemplate.upsert({
    where:{id:plan.id}, update:{},
    create:{id:plan.id,name:plan.name,pointsThreshold:plan.pointsThreshold,itemsJson:JSON.stringify(items)},
  });
}

export async function enrollList(tx: Prisma.TransactionClient, user: Parameters<typeof permitsProject>[0] & {name:string},
  cohort: {id:string;status:string;projectsJson:string}, matrix: unknown) {
  if (matrix === undefined) return;
  if (cohort.status !== "进行中") throw new RuleConflict("请在开营后导入名单。");
  let rows: string[][];
  try { rows = validateList(matrix, JSON.parse(cohort.projectsJson)).slice(1); }
  catch (e) { throw new RuleConflict(e instanceof Error ? e.message : "请核对名单。"); }
  const ids:string[] = [];
  for (const [i,[name,subject,gender,university,education,quality,certStatus]] of rows.entries()) {
    const project = subject.replace(/素养全能$/, "素养");
    const prefix = "第 "+(i+2)+" 行：";
    if (!permitsProject(user,"manage_cohorts",project)) throw new RuleConflict(prefix+"无该项目分班权限。");
    if (await tx.teacherProfile.findFirst({where:{name,project},select:{id:true}}))
      throw new RuleConflict(prefix+"已有同名同项目档案，请核对后通过学员分班处理。");
    const teacher = await tx.teacherProfile.create({data:{
      candidateCode:"C"+randomUUID(),name,project,gender,university,education,certStatus,
      isHighQualityEdu:quality==="是", schoolTag:"待补录",major:"待补录",majorCategory:"待补录",
      graduationYear:0,age:0,hometown:"待补录",channel:"待补录",expectedSalary:"待补录",
      stage:"职前培训中",campStatus:"已报到",cohortId:cohort.id,
      classRole:subject.endsWith("配班") ? "配班" : subject.includes("素养") ? "全能" : "主班",
    }});
    await tx.preServiceEnrollment.create({data:{uniqueKey:teacher.id+"_"+cohort.id+"_1",
      teacherId:teacher.id,cohortId:cohort.id,round:1,status:"已入营"}});
    await ensureNewTeacherAccount(teacher,tx);
    ids.push(teacher.id);
  }
  await recordImports(tx,ids,user.name);
}
