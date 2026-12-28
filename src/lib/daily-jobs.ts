import "server-only";
import { prisma } from "@/lib/prisma";
import { clinicDayKey } from "@/lib/datetime";
import { refreshOverdueInvoices } from "@/lib/data/billing";
import { notifyPatientVisit } from "@/lib/notify";
import { addDays, instantOnDay } from "@/lib/practice-hours";

const DAY_MS = 86_400_000;
/** Emails sent side by side, to stay inside a mail provider's limits. */
const BATCH = 5;

/** Emails tomorrow's patients, each visit once. Returns how many went out. */
export async function sendVisitReminders(now: Date = new Date()): Promise<number> {
  let sent = 0;
  const organizations = await prisma.organization.findMany({ select: { id: true, timezone: true } });
  for (const { id: organizationId, timezone } of organizations) {
    const tomorrow = addDays(clinicDayKey(now, timezone), 1);
    const visits = await prisma.appointment.findMany({
      where: {
        organizationId,
        status: { in: ["SCHEDULED", "CONFIRMED"] },
        reminderSentAt: null,
        startTime: {
          gte: instantOnDay(tomorrow, 0, timezone),
          lt: instantOnDay(addDays(tomorrow, 1), 0, timezone),
        },
        patient: { email: { not: null } },
      },
      select: { id: true },
    });
    for (let i = 0; i < visits.length; i += BATCH) {
      const results = await Promise.all(visits.slice(i, i + BATCH).map(({ id }) => remindOnce(id)));
      sent += results.filter(Boolean).length;
    }
  }
  return sent;
}

async function remindOnce(appointmentId: string): Promise<boolean> {
  // Claimed first, so two runs at once can't both write to the patient.
  const claimed = await prisma.appointment.updateMany({
    where: { id: appointmentId, reminderSentAt: null },
    data: { reminderSentAt: new Date() },
  });
  if (claimed.count === 0) return false;
  if (await notifyPatientVisit(appointmentId, "reminder")) return true;
  await prisma.appointment.updateMany({
    where: { id: appointmentId },
    data: { reminderSentAt: null },
  });
  return false;
}

/** Marks late invoices in every practice, for lists nobody has opened today. */
export async function markOverdueEverywhere(): Promise<void> {
  const organizations = await prisma.organization.findMany({ select: { id: true } });
  for (const { id } of organizations) await refreshOverdueInvoices(id);
}

/** Clears out sign-ins, links and attempt counters that no longer mean anything. */
export async function clearExpired(now: Date = new Date()): Promise<void> {
  await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.passwordResetToken.deleteMany({
    where: { expiresAt: { lt: new Date(now.getTime() - 7 * DAY_MS) } },
  });
  await prisma.rateLimit.deleteMany({
    where: { windowStart: { lt: new Date(now.getTime() - 2 * DAY_MS) } },
  });
}
