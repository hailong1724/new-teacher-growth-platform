import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { buildTeacherWhereForUser, canImportType, getSessionUser } from "@/lib/auth";
import {
  assessCandidatePreview, CANDIDATE_PREVIEW_LIMIT, validateCandidatePreview,
} from "@/lib/candidate-preview";
import { prisma } from "@/lib/prisma";

const noStore = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** Preview has a separate route and calls only read queries. Never delegate to the real importer. */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !canImportType(user, "candidates")) return json({ error: "当前账号无权检查候选人导入资料。" }, 403);
  const input = validateCandidatePreview(await req.json().catch(() => null));
  if (!input) return json({ error: `请按表格模板核对编号、姓名和批次，每次检查 1 到 ${CANDIDATE_PREVIEW_LIMIT} 行。` }, 400);

  try {
    const scoped = buildTeacherWhereForUser(user, "import_data") as Prisma.TeacherProfileWhereInput;
    const ids = [...new Set(input.rows.flatMap(row => row.ids.slice(0, 1)))];
    const names = [...new Set(input.rows.flatMap(row => row.names.slice(0, 1)))];
    const known = new Map<string, { candidateCode: string; name: string; cohort: { name: string } | null }>();
    // Stay below SQLite's bound parameters and keep the scope filter on every query.
    const batchSize = 200;
    for (let start = 0; start < Math.max(ids.length, names.length); start += batchSize) {
      const byId = ids.slice(start, start + batchSize);
      const byName = names.slice(start, start + batchSize);
      const records = await prisma.teacherProfile.findMany({
        where: {
          AND: [scoped, { OR: [
            ...(byId.length ? [{ candidateCode: { in: byId } }] : []),
            ...(byName.length ? [{ name: { in: byName } }] : []),
          ] }],
        },
        select: { candidateCode: true, name: true, cohort: { select: { name: true } } },
      });
      for (const row of records) known.set(row.candidateCode, row);
    }
    return json(assessCandidatePreview(input.rows, [...known.values()], input.selectedCohort));
  } catch {
    return json({ error: "这次没有完成检查，也没有写入任何资料。请稍后重试。" }, 500);
  }
}
