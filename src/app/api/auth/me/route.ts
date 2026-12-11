import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getSessionUser();
  const demoAccounts = await prisma.user.findMany({
    select: {
      username: true,
      name: true,
      role: true,
      project: true,
      department: true,
    },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ user, demoAccounts });
}
