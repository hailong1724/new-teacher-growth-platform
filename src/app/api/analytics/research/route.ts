import { NextRequest, NextResponse } from "next/server";
import {getSessionUser,userHasPermission,getScopedProjects,hasGlobalTeacherScope} from "@/lib/auth";
import {prisma} from "@/lib/prisma";
import {businessDate} from "@/lib/retention";
import {preHireCoverage} from "@/lib/preservice-coverage";
import {readStudy,runStudy,realLogTypes} from "@/lib/research";

const fail=(error:string,status=400)=>NextResponse.json({error},{status});
async function access(){
  const user=await getSessionUser();
  if(!user || !userHasPermission(user,"view_analytics"))return null;
  const projects=hasGlobalTeacherScope(user)?null:getScopedProjects(user);
  if(!hasGlobalTeacherScope(user) && !projects?.length)return null;
  return {ownerId:user.id,where:projects?{project:{in:projects}}:{}};
}
export async function GET(){
  const a=await access();
  if(!a)return fail("无研究权限",403);
  const [plans,hires]=await Promise.all([
    prisma.researchPlan.findMany({where:{ownerId:a.ownerId},orderBy:{createdAt:"desc"},select:{id:true,name:true,config:true}}),
    prisma.careerEvent.findMany({where:{kind:"入职",teacher:a.where,...a.where},select:{project:true,classRole:true},distinct:["project","classRole"]}),
  ]);
  return NextResponse.json({plans:plans.map(p=>({...p,config:readStudy(JSON.parse(p.config))})).filter(p=>p.config),
    projects:[...new Set(hires.map(h=>h.project))],roles:[...new Set(hires.map(h=>h.classRole))]},
    {headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:NextRequest){
  const a=await access();
  if(!a)return fail("无研究权限",403);
  if(!req.headers.get("content-type")?.startsWith("application/json"))return fail("格式错误",415);
  const body=await req.json().catch(()=>null);
  const c=readStudy(body?.config);
  if(!c)return fail("请检查研究条件、观察期及起止月份");
  if(c.project && a.where.project && !a.where.project.in.includes(c.project))return fail("项目不在权限范围",403);
  if(body.action==="save"){
    const name=typeof body.name==="string"?body.name.trim():"";
    if(!name || name.length>60)return fail("请填写 1–60 字研究名称");
    const data={name,config:JSON.stringify(c)};
    if(body.id){
      if(typeof body.id!=="string")return fail("编号无效");
      const updated=await prisma.researchPlan.updateMany({where:{id:body.id,ownerId:a.ownerId},data});
      if(!updated.count)return fail("未找到研究",404);
      return NextResponse.json({id:body.id});
    }
    return NextResponse.json(await prisma.researchPlan.create({data:{...data,ownerId:a.ownerId},select:{id:true}}));
  }
  if(body.action!=="run")return fail("未知操作");
  if(c.axis==="preservice_evidence") {
    // 同时约束当前档案和首次入职项目；调岗不把原项目资料带到接收方。
    const people=await prisma.teacherProfile.findMany({where:{
      ...a.where,...(a.where.project?{careerEvents:{some:{kind:"入职",...a.where}}}:{})
    }, select:{
      stage:true,onboardDate:true,project:true,classRole:true,cohortId:true,trainingRound:true,
      churnRecord:{select:{leaveDate:true}},
      careerEvents:{where:{kind:{in:["入职","归属变更"]}},select:{kind:true,occurredOn:true,project:true,classRole:true}},
      enrollments:{select:{cohortId:true,round:true,status:true,createdAt:true,updatedAt:true}},
      finalExams:{select:{cohortId:true,round:true,createdAt:true,judgeId:true,judgeName:true,drawGroup:true,examRole:true,
        teachingContent:true,teachingForm:true,teachingState:true}},
      teachingMetrics:{select:{period:true,renewalCount:true,renewalBase:true}},
    }});
    return NextResponse.json(preHireCoverage(people,c,businessDate()),{headers:{"Cache-Control":"private, no-store"}});
  }
  const teachers=await prisma.teacherProfile.findMany({where:a.where,select:{
    stage:true,onboardDate:true,churnRecord:{select:{leaveDate:true}},
    probationReview:{select:{status:true,supervisorDecision:true,approvedAt:true,isExcellent:true}},
    careerEvents:{where:{kind:"入职",...a.where},take:1,orderBy:{id:"asc"},
      select:{hireMajor:true,graduateStatus:true,hireSchool:true,project:true,classRole:true}},
    mentorshipLogs:{
      where:{courseLevel:c.course,logType:{in:c.axis==="early" || c.goal==="sustained"?realLogTypes:[]},scenarioSimulated:false,
        observation:{is:{dimension:c.item,setting:c.setting,...a.where}}},
      select:{logDate:true,courseLevel:true,createdAt:true,logType:true,scenarioSimulated:true,
        observation:{select:{project:true,classRole:true,dimension:true,setting:true,level:true}}}
    },
    teachingMetrics:{select:{period:true,trialCount:true,trialBase:true,attendanceCount:true,attendanceBase:true,
      renewalCount:true,renewalBase:true,refundCount:true,refundBase:true}},
  }});
  return NextResponse.json(runStudy(teachers,c,businessDate()));
}
