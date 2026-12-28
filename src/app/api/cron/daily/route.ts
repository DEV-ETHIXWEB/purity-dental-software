import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { clearExpired, markOverdueEverywhere, sendVisitReminders } from "@/lib/daily-jobs";
import { getEnv } from "@/lib/env";
import { reportFailure } from "@/lib/report-failure";

// Reminders go out a few at a time, so a busy practice needs a while.
export const maxDuration = 60;

/**
 * The once-a-day jobs: visit reminders, late invoices and clean-up. Started by
 * the host's scheduler (see `vercel.json`), which sends `CRON_SECRET`. Running
 * it twice in a day is harmless.
 */
export async function GET(request: Request) {
  const { CRON_SECRET } = getEnv();
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${CRON_SECRET}`);
  if (!CRON_SECRET || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  // One failing job must not stop the others.
  const jobs = { reminders: sendVisitReminders, overdue: markOverdueEverywhere, cleanup: clearExpired };
  const results: Record<string, number | "ok" | "failed"> = {};
  for (const [name, run] of Object.entries(jobs)) {
    try {
      results[name] = (await run()) ?? "ok";
    } catch (error) {
      reportFailure(`Daily job "${name}"`, error);
      results[name] = "failed";
    }
  }
  const failed = Object.values(results).includes("failed");
  return NextResponse.json(results, { status: failed ? 500 : 200 });
}
