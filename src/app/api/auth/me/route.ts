import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeRoles, parseStringListJson } from "@/lib/domain";

export async function GET() {
  const user = await getSessionUser();
  const enableDemo = process.env.ENABLE_DEMO_ACCOUNTS === "true";

  if (!enableDemo) {
    return NextResponse.json({ user, demoAccounts: [] });
  }

  const rawAccounts = await prisma.user.findMany({
    where: { isActive: true },
    select: {
      username: true,
      name: true,
      role: true,
      rolesJson: true,
      project: true,
      projectsJson: true,
      department: true,
    },
    orderBy: { createdAt: "asc" },
  });

  const demoAccounts = rawAccounts.map((a) => {
    const roles = normalizeRoles(a.rolesJson, a.role);
    const projects = parseStringListJson(a.projectsJson, a.project);
    return {
      username: a.username,
      name: a.name,
      role: roles[0],
      roles,
      project: projects[0] || "",
      projects,
      department: a.department,
    };
  });

  return NextResponse.json({ user: user ? { ...user, demo: true } : null, demoAccounts });
}
