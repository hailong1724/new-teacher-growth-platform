import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calcFiscalQuarter, classifyChurnWindow, evaluateFinalExamRule, isGraduationYearUngraduated } from "@/lib/domain";
import { getSessionUser, userHasPermission } from "@/lib/auth";

function excelDateToStr(val: unknown): string {
  if (!val) return "";
  if (typeof val === "number" && val > 30000) {
    const d = new Date(Math.round((val - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  return String(val).trim();
}

function parseTenureDays(val: unknown, ob: string, lv: string): number | null {
  const str = String(val || "");
  const m = str.match(/(\d+)\s*天/);
  if (m) return Number(m[1]);
  if (ob && lv) {
    const diff = Math.round(
      (new Date(lv).getTime() - new Date(ob).getTime()) / (1000 * 86400)
    );
    if (!Number.isNaN(diff) && diff >= 0) return diff;
  }
  return null;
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

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || !userHasPermission(user, "import_data")) {
      return NextResponse.json({ error: "无权执行批量数据导入" }, { status: 403 });
    }

    const body = await req.json();
    const { importType, rows } = body as {
      importType: "churn" | "draw" | "judge" | "metrics";
      rows: Array<Record<string, unknown>>;
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: "导入数据为空" }, { status: 400 });
    }

    let inserted = 0;
    let skipped = 0;
    let skippedInvalid = 0;

    if (importType === "churn") {
      for (const r of rows) {
        const name = String(r["姓名"] || r["name"] || "").trim();
        if (!name) continue;
        const ob = excelDateToStr(r["入职日期"]);
        const lv = excelDateToStr(r["离职日期"]);
        if (!ob || !lv) {
          skippedInvalid++;
          continue;
        }
        const uniqueKey = `${name}_${ob}_${lv}`;

        const exists = await prisma.churnRecord.findUnique({ where: { uniqueKey } });
        if (exists) {
          skipped++;
          continue;
        }

        const days = parseTenureDays(r["备注_1"] || r["备注"] || r["在职天数"], ob, lv);
        if (days === null) {
          skippedInvalid++;
          continue;
        }
        const gyRaw = Number(r["毕业时间"] || r["毕业年份"]);
        const gy = Number.isNaN(gyRaw) ? 0 : gyRaw;
        await prisma.churnRecord.create({
          data: {
            uniqueKey,
            project: textOr(r["岗位"], "未填"),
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
            rawReason: textOr(r["离职原因(原始)"] || r["离职原因"], "未注明"),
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
        const existing = await prisma.teacherProfile.findFirst({
          where: { name: cleanName },
        });
        if (existing) {
          skipped++;
          continue;
        }
        await prisma.teacherProfile.create({
          data: {
            candidateCode: `IMP${Date.now().toString().slice(-6)}${inserted}`,
            name: cleanName,
            gender: textOr(r["性别"], "未填"),
            age: numOrZero(r["年龄"]),
            hometown: textOr(r["籍贯"], "未填"),
            university: textOr(r["毕业院校"], "待补录"),
            schoolTag: textOr(r["学校标签"], "待补录"),
            education: textOr(r["最高学历"], "待补录"),
            major: textOr(r["专业"], "待补录"),
            majorCategory: textOr(r["专业类别"], "待补录"),
            graduationYear: numOrZero(r["毕业年份"] || r["毕业时间"]),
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
        const name = String(r["姓名"] || r["candidateName"] || "").trim();
        if (!name) continue;
        const teacher = await prisma.teacherProfile.findFirst({ where: { name } });
        if (!teacher) {
          skipped++;
          continue;
        }
        const judgeName = String(r["评委"] || user.name).trim();
        const dup = await prisma.finalExamRecord.findFirst({
          where: { teacherId: teacher.id, judgeName },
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
      for (const r of rows) {
        const name = String(r["姓名"] || r["新师姓名"] || "").trim();
        if (!name) continue;
        const teacher = await prisma.teacherProfile.findFirst({ where: { name } });
        if (!teacher) {
          skipped++;
          continue;
        }
        const period = String(r["月份"] || r["统计周期"] || new Date().toISOString().slice(0, 7)).trim();
        const uniqueKey = `${teacher.id}_${period}`;
        await prisma.teachingMetrics.upsert({
          where: { uniqueKey },
          update: {
            s1Students: Number(r["S1学员"] || r["S1"] || 0),
            s2Students: Number(r["S2学员"] || r["S2"] || 0),
            l1Students: Number(r["L1学员"] || r["L1"] || 0),
            attendanceRate: numOrZero(r["出勤率"]),
            trialConversionRate: Number(r["体验课转化率"] || 0),
            renewalRate: Number(r["续班率"] || 0),
            refundRate: Number(r["退班率"] || 0),
            parentFeedback: String(r["家长反馈"] || ""),
          },
          create: {
            uniqueKey,
            teacherId: teacher.id,
            period,
            s1Students: Number(r["S1学员"] || r["S1"] || 0),
            s2Students: Number(r["S2学员"] || r["S2"] || 0),
            l1Students: Number(r["L1学员"] || r["L1"] || 0),
            attendanceRate: numOrZero(r["出勤率"]),
            trialConversionRate: Number(r["体验课转化率"] || 0),
            renewalRate: Number(r["续班率"] || 0),
            refundRate: Number(r["退班率"] || 0),
            parentFeedback: String(r["家长反馈"] || ""),
          },
        });
        inserted++;
      }
    }

    return NextResponse.json({
      success: true,
      inserted,
      skipped,
      skippedInvalid,
      message: `导入完成：新增/更新 ${inserted} 条，跳过重复或未匹配 ${skipped} 条${
        skippedInvalid > 0 ? `；另有 ${skippedInvalid} 条因缺少必填日期或在职天数被跳过` : ""
      }`,
    });
  } catch (err) {
    console.error("POST /api/import error:", err);
    return NextResponse.json({ error: "Excel 数据入库失败" }, { status: 500 });
  }
}
