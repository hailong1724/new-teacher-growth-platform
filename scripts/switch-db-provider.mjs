#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const target = process.argv[2];
if (target !== "postgresql" && target !== "sqlite" && target !== "mysql") {
  console.error("Usage: node scripts/switch-db-provider.mjs <sqlite|postgresql|mysql>");
  process.exit(1);
}

const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");
const content = fs.readFileSync(schemaPath, "utf8");
const updated = content.replace(
  /(datasource\s+db\s*\{[\s\S]*?provider\s*=\s*")[^"]+(")/,
  `$1${target}$2`
);

if (content === updated) {
  console.log(`prisma/schema.prisma provider is already "${target}"`);
} else {
  fs.writeFileSync(schemaPath, updated, "utf8");
  console.log(`Switched prisma/schema.prisma datasource provider to "${target}". Run "npx prisma generate" next.`);
}
