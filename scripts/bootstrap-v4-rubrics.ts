/**
 * 正式升级后幂等初始化 T1/T2/T3 三套内置评分模板家族、首版与默认场景绑定。
 * 用法：npx tsx scripts/bootstrap-v4-rubrics.ts
 */
import { PrismaClient } from "@prisma/client";
import { ensureDefaultRubricTemplates } from "../src/lib/rubric-bootstrap";

async function main() {
  const prisma = new PrismaClient();
  try {
    const initialized = await ensureDefaultRubricTemplates(prisma, "bootstrap");
    console.log("Initialized V4 rubric templates:", Object.keys(initialized).join(", "));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Failed to bootstrap V4 rubric templates:", err);
  process.exit(1);
});
