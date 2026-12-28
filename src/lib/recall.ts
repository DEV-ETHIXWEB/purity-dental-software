import type { PatientStatus } from "@/generated/prisma/client";

/**
 * When a patient is due back, worked out from their visits.
 *
 * "Due" and "Overdue" are what the badge colours look for, so those words have
 * to stay in the text.
 */

/** Patients show up as due this long before the date itself. */
export const RECALL_NOTICE_DAYS = 30;
const DAY_MS = 86_400_000;

export const RECALL_ON_TRACK = "On track";

/** How often a patient can be asked back. */
export const RECALL_MONTH_CHOICES = [3, 4, 6, 9, 12] as const;

export function recallDueDate(lastVisit: Date, recallMonths: number): Date {
  const due = new Date(lastVisit);
  const day = due.getUTCDate();
  due.setUTCDate(1);
  due.setUTCMonth(due.getUTCMonth() + recallMonths);
  // 31 August plus 6 months is 28 February, not 3 March.
  const lastDay = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, 0)).getUTCDate();
  due.setUTCDate(Math.min(day, lastDay));
  return due;
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

function spell(days: number): string {
  if (days < 14) return plural(days, "day");
  if (days < 60) return plural(Math.round(days / 7), "week");
  return plural(Math.round(days / 30), "month");
}

/** Null when there is nothing to go on: never seen here, or no longer an active patient. */
export function recallStatusFor(
  patient: {
    status: PatientStatus;
    recallMonths: number;
    lastVisitAt: Date | null;
    nextVisitAt: Date | null;
  },
  now: Date = new Date(),
): string | null {
  if (patient.status !== "ACTIVE" || !patient.lastVisitAt) return null;
  if (patient.nextVisitAt) return RECALL_ON_TRACK;
  const days = Math.floor(
    (recallDueDate(patient.lastVisitAt, patient.recallMonths).getTime() - now.getTime()) / DAY_MS,
  );
  if (days < 0) return `Overdue by ${spell(-days)}`;
  if (days === 0) return "Due today";
  if (days <= RECALL_NOTICE_DAYS) return `Due in ${spell(days)}`;
  return RECALL_ON_TRACK;
}
