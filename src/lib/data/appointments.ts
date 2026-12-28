import "server-only";
import { prisma } from "@/lib/prisma";
import type { Appointment, AppointmentStatus, Patient, Prisma, User } from "@/generated/prisma/client";
import {
  clinicDayKey,
  clinicStartOfDay,
  clinicStartOfNextDay,
  clinicStartOfWeek,
} from "@/lib/datetime";

/**
 * Real Prisma-backed appointment queries — replaces the fixed 2026-08-24
 * fixture week previously hardcoded in `src/lib/sample-data.ts`. "Today" and
 * "this week" here are the real server clock, not a frozen demo date, since
 * this is the data layer a production deploy actually runs on.
 *
 * Every query includes the related `patient` directly rather than making
 * callers build a separate id→patient lookup map — several consumers
 * (AppointmentListItem, ScheduleDayView, ScheduleBoard's drag-and-drop) are
 * Client Components that can't make their own async Prisma call, so the
 * resolved patient has to already be on the object by the time it crosses
 * the server→client boundary.
 */

export type AppointmentWithPatient = Appointment & { patient: Patient };
/** Practice-wide (Receptionist) views additionally need the provider's name — every provider, not just one. */
export type AppointmentWithPatientAndProvider = Appointment & { patient: Patient; provider: User };

/*
 * "Today" and "this week" are the PRACTICE's day, not the server's. These
 * queries used the process's local midnight, so a deploy in another region
 * sliced the day at the wrong instant: a 7pm New York booking fell outside
 * "today" and the Day view reported an empty schedule while the row existed.
 * See `lib/datetime.ts`.
 */

export async function appointmentsForProvider(
  organizationId: string,
  providerId: string,
): Promise<AppointmentWithPatient[]> {
  return prisma.appointment.findMany({
    where: { organizationId, providerId },
    include: { patient: true },
    orderBy: { startTime: "asc" },
  });
}

export async function todaysAppointmentsForProvider(
  organizationId: string,
  providerId: string,
  timeZone: string,
): Promise<AppointmentWithPatient[]> {
  const now = new Date();
  return prisma.appointment.findMany({
    where: {
      organizationId,
      providerId,
      startTime: { gte: clinicStartOfDay(now, timeZone), lt: clinicStartOfNextDay(now, timeZone) },
    },
    include: { patient: true },
    orderBy: { startTime: "asc" },
  });
}

/** All appointments for a single patient, most recent first — Receptionist's patient-profile appointment history tab. */
export async function appointmentsForPatient(
  organizationId: string,
  patientId: string,
): Promise<AppointmentWithPatientAndProvider[]> {
  return prisma.appointment.findMany({
    where: { organizationId, patientId },
    include: { patient: true, provider: true },
    orderBy: { startTime: "desc" },
  });
}

export async function practiceAppointments(organizationId: string): Promise<AppointmentWithPatientAndProvider[]> {
  return prisma.appointment.findMany({
    where: { organizationId },
    include: { patient: true, provider: true },
    orderBy: { startTime: "asc" },
  });
}

export async function todaysPracticeAppointments(
  organizationId: string,
  timeZone: string,
): Promise<AppointmentWithPatientAndProvider[]> {
  const now = new Date();
  return prisma.appointment.findMany({
    where: {
      organizationId,
      startTime: { gte: clinicStartOfDay(now, timeZone), lt: clinicStartOfNextDay(now, timeZone) },
    },
    include: { patient: true, provider: true },
    orderBy: { startTime: "asc" },
  });
}

interface Slot {
  organizationId: string;
  providerId: string;
  startTime: Date;
  endTime: Date;
}

/**
 * Runs `write` only if `slot` is free, and returns `null` if it isn't.
 *
 * The check and the write used to be separate queries, so two people booking
 * the same slot at the same moment could both see it free and both save. The
 * advisory lock makes bookings for one provider queue up behind each other
 * (other providers are unaffected), and Postgres drops it when the
 * transaction ends. Every write that puts an appointment on a provider's
 * schedule has to go through here, or it can slip past the queue.
 *
 * Two ranges overlap iff each starts before the other ends.
 */
async function writeIfSlotFree<T>(
  slot: Slot,
  movingAppointmentId: string | null,
  write: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T | null> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${slot.providerId}, 0))`;

      const conflict = await tx.appointment.findFirst({
        where: {
          organizationId: slot.organizationId,
          providerId: slot.providerId,
          status: { not: "CANCELLED" },
          startTime: { lt: slot.endTime },
          endTime: { gt: slot.startTime },
          // An appointment being moved always overlaps its own old row.
          ...(movingAppointmentId ? { id: { not: movingAppointmentId } } : {}),
        },
        select: { id: true },
      });
      return conflict ? null : write(tx);
    },
    // Long enough to wait out a queue on a busy morning rather than error.
    { maxWait: 5_000, timeout: 10_000 },
  );
}

/**
 * Create a real Appointment row — backs the staff New Appointment window, the
 * Schedule board's waitlist drag-and-drop and the Patient portal's booking
 * flow. Returns `null` when the provider is already booked at that time.
 */
export async function createAppointment(
  params: Slot & { patientId: string; procedureType: string },
): Promise<AppointmentWithPatient | null> {
  return writeIfSlotFree(params, null, (tx) =>
    tx.appointment.create({
      data: {
        organizationId: params.organizationId,
        patientId: params.patientId,
        providerId: params.providerId,
        procedureType: params.procedureType,
        startTime: params.startTime,
        endTime: params.endTime,
      },
      include: { patient: true },
    }),
  );
}

/** Move an existing appointment. False when the provider is already booked at that time. */
export async function moveAppointmentTo(
  params: Slot & { appointmentId: string; status?: AppointmentStatus },
): Promise<boolean> {
  const moved = await writeIfSlotFree(params, params.appointmentId, (tx) =>
    tx.appointment.update({
      where: { id: params.appointmentId, organizationId: params.organizationId },
      data: {
        startTime: params.startTime,
        endTime: params.endTime,
        providerId: params.providerId,
        status: params.status,
      },
      select: { id: true },
    }),
  );
  return moved !== null;
}

export interface TodaysVisitBreakdown {
  total: number;
  newCount: number;
  returningCount: number;
  /**
   * % of this provider's completed appointments in the last 30 days that
   * were `completedOnTime`. There's no real check-in/arrival timestamp
   * captured anywhere in the app yet (see the schema comment on
   * `Appointment.completedOnTime`), so this is only as accurate as that
   * best-effort field — a real DB aggregate, not a hardcoded UI number, but
   * not a precise punctuality measurement either. Null when there's no
   * completed-appointment data in the window to compute a rate from.
   */
  onTimePct: number | null;
}

/**
 * Today's appointment count for one provider, split into new vs. returning
 * patients (a patient counts as "new" if this is the earliest appointment
 * on record for them in the org), plus a rolling on-time rate. Backs the
 * Dashboard's "Today's visits" ring + New/Returning legend.
 */
export async function todaysVisitBreakdown(
  organizationId: string,
  providerId: string,
  timeZone: string,
): Promise<TodaysVisitBreakdown> {
  const now = new Date();

  const today = await prisma.appointment.findMany({
    where: {
      organizationId,
      providerId,
      status: { not: "CANCELLED" },
      startTime: { gte: clinicStartOfDay(now, timeZone), lt: clinicStartOfNextDay(now, timeZone) },
    },
    select: { patientId: true, startTime: true },
  });

  let newCount = 0;
  if (today.length > 0) {
    const patientIds = [...new Set(today.map((a) => a.patientId))];
    const earliestByPatient = await prisma.appointment.groupBy({
      by: ["patientId"],
      where: { organizationId, patientId: { in: patientIds } },
      _min: { startTime: true },
    });
    const earliestMap = new Map(earliestByPatient.map((e) => [e.patientId, e._min.startTime!.getTime()]));
    for (const appt of today) {
      if (appt.startTime.getTime() <= (earliestMap.get(appt.patientId) ?? Infinity)) newCount++;
    }
  }

  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const [onTimeCount, trackedCount] = await Promise.all([
    prisma.appointment.count({
      where: {
        organizationId,
        providerId,
        status: "COMPLETED",
        completedOnTime: true,
        startTime: { gte: thirtyDaysAgo, lte: now },
      },
    }),
    prisma.appointment.count({
      where: {
        organizationId,
        providerId,
        status: "COMPLETED",
        completedOnTime: { not: null },
        startTime: { gte: thirtyDaysAgo, lte: now },
      },
    }),
  ]);

  return {
    total: today.length,
    newCount,
    returningCount: today.length - newCount,
    onTimePct: trackedCount > 0 ? Math.round((onTimeCount / trackedCount) * 100) : null,
  };
}

/** Mon–Sun visit counts for the current week, scoped to one provider (Dentist/Hygienist dashboards). */
export async function weeklyVisitCounts(
  organizationId: string,
  providerId: string,
  timeZone: string,
): Promise<{ day: string; count: number }[]> {
  const monday = clinicStartOfWeek(new Date(), timeZone);
  const sunday = clinicStartOfWeek(new Date(monday.getTime() + 8 * 86_400_000), timeZone);

  const weekAppointments = await prisma.appointment.findMany({
    where: {
      organizationId,
      providerId,
      startTime: { gte: monday, lt: sunday },
    },
    select: { startTime: true },
  });

  const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const counts = new Array(7).fill(0);
  // Matched on practice-local calendar keys rather than a millisecond
  // division, so the 23- and 25-hour DST days still land in one bucket each.
  const dayKeys = Array.from({ length: 7 }, (_, i) =>
    clinicDayKey(new Date(monday.getTime() + i * 86_400_000 + 12 * 3_600_000), timeZone),
  );
  for (const appt of weekAppointments) {
    const index = dayKeys.indexOf(clinicDayKey(appt.startTime, timeZone));
    if (index >= 0) counts[index]++;
  }
  return labels.map((day, i) => ({ day, count: counts[i] }));
}
