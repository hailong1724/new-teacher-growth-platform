import { businessDate } from "@/lib/retention";
import { historyDepartureKey, validDeparture } from "@/lib/departure";
import { entryInclude, examEntry } from "@/lib/exam-entry";
import {measures, parseReport, protectedMonth} from "@/lib/month-report";
import { graduationYear } from "@/lib/hire-background";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  calcFiscalQuarter,
  calcTenureDays,
  classifyChurnWindow,
  evaluateFinalExamRule,
  isGraduationYearUngraduated,
} from "@/lib/domain";
import { canAccessTeacher, canImportType, getScopedProjects, getSessionUser, userHasPermission } from "@/lib/auth";
import { isImportKind } from "@/lib/rbac";
import { ensureNewTeacherAccount } from "@/lib/teacher-account";
import { notifyBusinessEvent } from "@/lib/notifications";

function excelDateToStr(val: unknown): string {
  if (!val) return "";
  if (typeof val === "number" && val > 30000) {
    const d = new Date(Math.round((val - 25569) * 86400 * 1000));
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : "";
  }
  return String(val).trim();
}

function historyDate(value: unknown) {
  const parts = excelDateToStr(value).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  return parts ? [parts[1], parts[2].padStart(2,"0"), parts[3].padStart(2,"0")].join("-") : "";
}

function textOr(val: unknown, fallback: string): string {
  const s = String(val ?? "").trim();
  return s || fallback;
}

function numOrZero(val: unknown): number {
  if (val === undefined || val === null || String(val).trim() === "") return 0;
  const n = Number(val);
  return Number.isNaN(n) ? 0 : n;
}

function optionalNum(val: unknown): number | null {
  if (val === undefined || val === null || String(val).trim() === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * 优先按候选人编号精确匹配；若无编号再按姓名匹配，遇重名拒绝模糊覆盖。
 */
async function resolveTeacherUnique(row: Record<string, unknown>) {
  const code = String(row["候选人编号"] || row["编号"] || row["candidateCode"] || "").trim();
  if (code) {
    const byCode = await prisma.teacherProfile.findUnique({ where: { candidateCode: code } });
    return { teacher: byCode, ambiguous: false };
  }
  const name = String(row["姓名"] || row["新师姓名"] || row["candidateName"] || row["name"] || "").trim();
  if (!name) return { teacher: null, ambiguous: false };
  const matches = await prisma.teacherProfile.findMany({ where: { name } });
  if (matches.length > 1) return { teacher: null, ambiguous: true };
  return { teacher: matches[0] ?? null, ambiguous: false };
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "无权执行批量数据导入" }, { status: 403 });
    }

    const body = await req.json();
    const { importType, rows } = (body ?? {}) as {
      importType: unknown;
      rows: Array<Record<string, unknown>>;
    };

    if (!isImportKind(importType)) {
      return NextResponse.json({ error: "未知的导入类型" }, { status: 400 });
    }
    if (!canImportType(user, importType)) {
      return NextResponse.json({ error: "当前账号无权导入该类型数据" }, { status: 403 });
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: "导入数据为空" }, { status: 400 });
    }

    let inserted = 0;
    let skipped = 0;
    let skippedInvalid = 0;
    const reviewRows: number[] = [];

    if (importType === "candidates") {
      const cohort = await prisma.cohort.findFirst({ orderBy: { createdAt: "desc" } });
      for (const r of rows) {
        const name = String(r["姓名"] || r["name"] || "").trim();
        if (!name) {
          skippedInvalid++;
          continue;
        }
        const code =
          String(r["候选人编号"] || r["编号"] || r["candidateCode"] || "").trim() ||
          `IMP${Date.now().toString().slice(-6)}${inserted}`;
        const dup = await prisma.teacherProfile.findUnique({ where: { candidateCode: code } });
        if (dup) {
          skipped++;
          continue;
        }

        const gradYear = graduationYear(r["毕业年份"] || r["毕业时间"]);
        const schoolTag = textOr(r["学校标签"], "待补录");
        const stage = textOr(r["当前阶段"] || r["阶段"], "待入营");
        const project = textOr(r["报考项目"] || r["项目"] || r["岗位"], "宝贝素养");
        const hasGpi =
          optionalNum(r["GPI基础分"]) !== null ||
          optionalNum(r["GPI抗压性"]) !== null ||
          Boolean(r["GPI推荐等级"]);

        const created = await prisma.teacherProfile.create({
          data: {
            candidateCode: code,
            name,
            gender: textOr(r["性别"], "女"),
            age: Number(r["年龄"]) || 23,
            phone: String(r["电话"] || r["手机号"] || "").trim(),
            email: String(r["邮箱"] || "").trim(),
            hometown: textOr(r["户籍"] || r["籍贯"], ""),
            isLocal: !String(r["生源地"] || "").includes("外地"),
            residenceArea: String(r["居住区域"] || r["居住地"] || "").trim(),
            targetCampus: String(r["目标校区"] || r["分配校区"] || "").trim(),
            university: textOr(r["毕业院校"], "待补充"),
            schoolTag,
            education: textOr(r["学历"] || r["最高学历"], "本科"),
            isHighQualityEdu: ["指定语言类", "指定师范类", "211", "双一流"].includes(schoolTag),
            major: String(r["专业"] || "").trim(),
            majorCategory: textOr(r["专业类别"], "待补录"),
            graduationYear: gradYear,
            isUngraduated: isGraduationYearUngraduated(gradYear),
            certStatus: textOr(r["教资状态"] || r["持证情况"], "无教资"),
            channel: textOr(r["招聘渠道"], "BOSS直聘"),
            expectedSalary: textOr(r["期望薪资"], "8K-10K"),
            hasCivilServicePlan: String(r["考公考研意向"] || "").includes("是"),
            priorBackground: String(
              r["过往背景"] || r["过往经历与特长"] || r["priorBackground"] || ""
            ).trim(),
            commStyleSummary: String(
              r["沟通风格摘要"] || r["脱敏沟通建议"] || r["commStyleSummary"] || ""
            ).trim(),
            stage,
            campStatus: stage === "待入营" ? "待确认" : "已报到",
            project,
            classRole: textOr(r["定岗"] || r["班型角色"], "主班"),
            cohortId: stage === "待入营" ? null : cohort?.id || null,
            ...(hasGpi
              ? {
                  assessment: {
                    create: {
                      firstInterviewer: textOr(r["初试官"], user.name),
                      firstInterviewDate: new Date().toISOString().slice(0, 10),
                      firstInterviewNotes: String(r["初复试备注"] || ""),
                      secondInterviewer: String(r["复试官"] || ""),
                      secondInterviewDate: new Date().toISOString().slice(0, 10),
                      gpiRecommendation: textOr(r["GPI推荐等级"], "比较推荐"),
                      gpiRiskLevel: textOr(r["心理风险等级"], "低"),
                      gpiBaseScore: optionalNum(r["GPI基础分"]) ?? 0,
                      gpiStressScore: optionalNum(r["GPI抗压性"]) ?? 0,
                      gpiWillpowerScore: optionalNum(r["GPI意志力"]) ?? 0,
                      gpiEmpathyScore: optionalNum(r["GPI同理心"]) ?? 0,
                      gpiLearningScore: optionalNum(r["GPI敏锐学习"]) ?? 0,
                      gpiRiskDetailsJson: "{}",
                      gpiCompetencyJson: "{}",
                      gpiValuesJson: "{}",
                    },
                  },
                }
              : {}),
          },
        });

        if (stage === "职前培训中") {
          await ensureNewTeacherAccount({
            id: created.id,
            candidateCode: created.candidateCode,
            name: created.name,
            project: created.project,
            email: created.email,
          });
        }
        inserted++;
      }
    } else if (importType === "churn") {
      const today = businessDate();
      for (const [index,r] of rows.entries()) {
        const name = String(r["姓名"] || r["name"] || "").trim();
        const ob = historyDate(r["入职日期"]);
        const lv = historyDate(r["离职日期"]);
        const project = textOr(r["岗位"] || r["项目"], "未填");
        const code = String(r["历史记录编号"] ?? "").trim();
        if (!name || !validDeparture(ob,lv,today)) {
          skippedInvalid++;
          reviewRows.push(index + 1);
          continue;
        }
        const uniqueKey = historyDepartureKey(code,name,project,ob,lv);
        const existing = await prisma.churnRecord.findUnique({where:{uniqueKey}});
        if (existing) {
          if (existing.name !== name || existing.project !== project || existing.onboardDate !== ob || existing.leaveDate !== lv) {
            skippedInvalid++;
            reviewRows.push(index + 1);
          } else skipped++;
          continue;
        }
        // 已有关联档案或旧格式记录时，交给导入人核对，不按姓名认领或覆盖。
        const overlap = await prisma.churnRecord.findFirst({
          where:{name, onboardDate:ob, leaveDate:lv, project,
            ...(code ? {NOT:{uniqueKey:{startsWith:"history:id:"}}} : {})},
          select:{id:true},
        });
        if (overlap) {
          skippedInvalid++;
          reviewRows.push(index + 1);
          continue;
        }
        const days = calcTenureDays(ob,lv);
        const gyRaw = Number(r["毕业时间"] || r["毕业年份"]);
        const gy = Number.isNaN(gyRaw) ? 0 : gyRaw;
        const pReason = String(r["一级离职原因"] || "").trim();
        const sReason = String(r["二级离职原因"] || "").trim();
        const rawReason = textOr(
          r["离职原因(原始)"] || r["离职原因"],
          [pReason, sReason].filter(Boolean).join(" · ") || "未注明"
        );

        await prisma.churnRecord.create({
          data: {
            uniqueKey,
            project,
            name,
            gender: textOr(r["性别"], "未填"),
            university: textOr(r["毕业院校"], "未填"),
            schoolTag: textOr(r["学校标签"], "未填"),
            education: textOr(r["最高学历"], "未填"),
            isHighQualityEdu: String(r["是否优质学历"] || "").includes("是"),
            graduationYear: gy,
            isUngraduated: gy > 0 ? isGraduationYearUngraduated(gy, ob || lv) : false,
            certStatus: textOr(r["持证情况"], "未填"),
            fiscalQuarter: String(r["项目周期"] || calcFiscalQuarter(lv || ob)).trim(),
            onboardDate: ob,
            leaveDate: lv,
            tenureDays: days,
            churnWindow: classifyChurnWindow(days),
            rawReason,
            leaveReasonPrimary: pReason,
            leaveReasonSecondary: sReason,
            leaveCategory: textOr(r["离职类别"], "未填"),
            notes: String(r["备注"] || "").trim(),
          },
        });
        inserted++;
      }
    } else if (importType === "draw") {
      const cohort = await prisma.cohort.findFirst({ orderBy: { createdAt: "desc" } });
      for (const r of rows) {
        const rawName = String(r["姓名"] || r["name"] || "").trim();
        if (!rawName) continue;
        const cleanName = rawName.replace(/^(双语故事|宝贝素养|宝贝素质)\s*/, "").trim();
        const code = String(r["候选人编号"] || r["编号"] || "").trim();
        const existing = code
          ? await prisma.teacherProfile.findUnique({ where: { candidateCode: code } })
          : await prisma.teacherProfile.findFirst({ where: { name: cleanName } });
        if (existing) {
          skipped++;
          continue;
        }
        await prisma.teacherProfile.create({
          data: {
            candidateCode: code || `IMP${Date.now().toString().slice(-6)}${inserted}`,
            name: cleanName,
            gender: textOr(r["性别"], "未填"),
            age: numOrZero(r["年龄"]),
            hometown: textOr(r["籍贯"], "未填"),
            university: textOr(r["毕业院校"], "待补录"),
            schoolTag: textOr(r["学校标签"], "待补录"),
            education: textOr(r["最高学历"], "待补录"),
            major: textOr(r["专业"], "待补录"),
            majorCategory: textOr(r["专业类别"], "待补录"),
            graduationYear: graduationYear(r["毕业年份"] || r["毕业时间"]),
            certStatus: "待核验",
            channel: "抽签导入",
            stage: "职前培训中",
            project: textOr(
              r["岗位"],
              rawName.includes("双语")
                ? "双语故事"
                : rawName.includes("宝贝")
                  ? "宝贝素养"
                  : "待分配"
            ),
            cohortId: cohort?.id || null,
          },
        });
        inserted++;
      }
    } else if (importType === "judge") {
      for (const r of rows) {
        const { teacher, ambiguous } = await resolveTeacherUnique(r);
        if (!teacher) {
          if (ambiguous) skippedInvalid++;
          else skipped++;
          continue;
        }
        const current = await prisma.teacherProfile.findUnique({where:{id:teacher.id},include:entryInclude});
        if (!current || !canAccessTeacher(user,current) || current.stage !== "职前培训中" ||
            current.finalDecisionStatus !== "待定" || !examEntry(current).eligible) {
          skippedInvalid++;
          continue;
        }
        const judgeName = String(r["评委"] || user.name).trim();
        const dup = await prisma.finalExamRecord.findFirst({
          where: { teacherId: teacher.id, judgeName, round: current.trainingRound },
        });
        if (dup) {
          skipped++;
          continue;
        }
        const c = String(r["教学内容"] || "合格");
        const f = String(r["教学形式"] || "合格");
        const s = String(r["教学状态"] || "合格");
        const rule = evaluateFinalExamRule(c, f, s);
        await prisma.finalExamRecord.create({
          data: {
            teacherId: teacher.id,
            round: current.trainingRound,
            drawGroup: String(r["分组"] || "导入终试组"),
            drawOrder: Number(r["序号"] || 1),
            judgeName,
            examRole: String(r["岗位"] || teacher.classRole),
            teachingContent: c,
            teachingForm: f,
            teachingState: s,
            rulePassed: rule.passed,
            grade: String(r["等级"] || "B+"),
            result: String(r["结果"] || (rule.passed ? "通过" : "不通过")),
            strengths: String(r["综合评价"] || ""),
          },
        });
        inserted++;
      }
    } else if (importType === "metrics") {
      const projects = getScopedProjects(user);
      for (const r of rows) {
        const { teacher, ambiguous } = await resolveTeacherUnique(r);
        if (!teacher) {
          if (ambiguous) skippedInvalid++;
          else skipped++;
          continue;
        }
        // 跨项目待接收档案可见，但接收方还不能导入原项目的月报。
        if (!canAccessTeacher(user, teacher) || (projects && !projects.includes(teacher.project))) {
          skippedInvalid++;
          continue;
        }
        const parsed=parseReport(r,true);
        if(!parsed.data){skippedInvalid++;continue;}
        const {period,data}=parsed;
        const uniqueKey=teacher.id+"_"+period;
        const saved=await prisma.$transaction(async tx=>{
          const review=await tx.probationReview.findUnique({where:{teacherId:teacher.id}});
          if(protectedMonth(review,period) && !userHasPermission(user,"unlock_locked_records")) return null;
          const prior=await tx.teachingMetrics.findUnique({where:{uniqueKey}});
          // 仅有百分比的新表不能悄悄覆盖已核实的原始人数。
          if(prior && measures.some(m=>prior[m.base]!=null && data[m.base]===null)) return null;
          return tx.teachingMetrics.upsert({where:{uniqueKey},update:data,create:{teacherId:teacher.id,period,uniqueKey,...data}});
        });
        if(!saved){skippedInvalid++;continue;}
        const teachingComplaints=data.teachingComplaints??0,serviceComplaints=data.serviceComplaints??0;
        const complaintSummary=saved.complaintSummary;
        if (teachingComplaints + serviceComplaints > 0) {
          await notifyBusinessEvent({
            eventType: "teaching_alert",
            title: `月度客诉亮灯：${teacher.name}（${teacher.project} · ${period}）`,
            body: `批量导入识别新增教学客诉 ${teachingComplaints} 次、服务客诉 ${serviceComplaints} 次${
              complaintSummary ? `：${complaintSummary}` : ""
            }`,
            linkUrl: `/teachers/${teacher.id}?tab=probation`,
            severity: "urgent",
            targets: [
              { role: "project_supervisor", project: teacher.project },
              { role: "mentor_supervisor" },
              { role: "teaching_center_mgr" },
              { role: "director" },
            ],
            webhookLines: [
              `新师：${teacher.name}（${teacher.project} · ${teacher.targetCampus || "未设校区"}）`,
              `周期 ${period}：教学客诉 ${teachingComplaints} 次 / 服务客诉 ${serviceComplaints} 次`,
              `说明：${complaintSummary || "请登录平台核查近3月客诉变化并协同整改"}`,
            ],
          });
        }
        inserted++;
      }
    }

    return NextResponse.json({
      success: true,
      inserted,
      skipped,
      skippedInvalid,
      reviewRows,
      message: importType === "churn"
        ? `历史离职新增 ${inserted} 条，重复跳过 ${skipped} 条，待核对 ${skippedInvalid} 条。` +
          (reviewRows.length ? "请核对日期、编号或已有同名记录，预览序号 " + reviewRows.slice(0,30).join("、") + (reviewRows.length>30 ? " 等" : "") : "")
        : `导入完成：新增/更新 ${inserted} 条，跳过重复或未匹配 ${skipped} 条${
        skippedInvalid > 0 ? `；另有 ${skippedInvalid} 条因资料不完整、重名、数值冲突或评审保护被跳过` : ""
      }`,
    });
  } catch (err) {
    console.error("POST /api/import error:", err);
    return NextResponse.json({ error: "Excel 数据入库失败" }, { status: 500 });
  }
}
