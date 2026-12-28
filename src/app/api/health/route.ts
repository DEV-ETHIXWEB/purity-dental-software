import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { reportFailure } from "@/lib/report-failure";

/**
 * Whether the app and its database are up, for an uptime monitor.
 *
 * Answers 503 when the database can't be reached, because then nobody can sign
 * in. Says nothing about why: that goes to the server's log.
 */
export async function GET() {
  let database: "ok" | "unreachable" = "unreachable";

  try {
    await prisma.$queryRaw`SELECT 1`;
    database = "ok";
  } catch (error) {
    reportFailure("Health check", error);
  }

  const status = database === "ok" ? "ok" : "degraded";

  return NextResponse.json(
    {
      status,
      database,
      timestamp: new Date().toISOString(),
    },
    { status: status === "ok" ? 200 : 503 },
  );
}
