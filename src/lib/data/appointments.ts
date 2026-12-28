import "server-only";
import { prisma, type Tx } from "@/lib/prisma";
import { SLOT_FREE_STATUSES, isClosedVisit } from "@/lib/appointment-status";
import { PROVIDER_SELECT, type Provider } from "@/lib/provider";
import { PATIENT_SUMMARY_SELECT, type PatientSummary } from "@/lib/patient-format";
import type { Appointment, AppointmentStatus, User } from "@/generated/prisma/client";
import {
  clinicDayKey,
  clinicStartOfDay,
  clinicStartOfNextDay,
  clinicStartOfWeek,
} from "@/lib/datetime";

/**
 * Appointment queries. "Today" and "this week" are the practice's day, not the
 * server's (see `lib/datetime.ts`).
 *
 * Every query brings the patient along, because the schedule components are
 * Client Components that can't look one up themselves.
 */

export type AppointmentWithPatient = Appointment & { patient: PatientSummary };
/** Practice-wide (Receptionist) views additionally need the provider's name — every provider, not just one. */
export type AppointmentWithPatientAndProvider = Appointment & {
  patient: PatientSummary;
  provider: Provider;
};

/** How far back a clinician's own calendar goes. Older visits are on each patient's record. */
const HISTORY_MS = 365 * 86_400_000;

/** One clinician's visits: the past year and everything ahead. */
export async function appointmentsForProvider(
  organizationId: string,
  providerId: string,
): Promise<AppointmentWithPatient[]> {
  return prisma.appointment.findMany({
    where: {
      organizationId,
      providerId,
      startTime: { gte: new Date(Date.now() - HISTORY_MS) },
    },
    include: { patient: { select: PATIENT_SUMMARY_SELECT } },
    orderBy: { startTime: "asc" },
  });
}

/** The clinician's most recent finished visit, for the dashboard. */
export async function lastCompletedVisit(
  organizationId: string,
  providerId: string,
): Promise<AppointmentWithPatient | null> {
  return prisma.appointment.findFirst({
    where: { organizationId, providerId, status: "COMPLETED" },
    include: { patient: { select: PATIENT_SUMMARY_SELECT } },
    orderBy: { startTime: "desc" },
  });
}

/** Visits in the weeks around today, for the dashboard's week strip. */
export async function visitsAroundToday(
  organizationId: string,
  providerId: string,
): Promise<AppointmentWithPatient[]> {
  const now = Date.now();
  return prisma.appointment.findMany({
    where: {
      organizationId,
      providerId,
      startTime: { gte: new Date(now - 28 * 86_400_000), lt: new Date(now + 91 * 86_400_000) },
    },
    include: { patient: { select: PATIENT_SUMMARY_SELECT } },
    orderBy: { startTime: "asc" },
  });
}

/** One clinician's visits on the practice day containing `day` (today unless told otherwise). */
export async function appointmentsForProviderOnDay(
  organizationId: string,
  providerId: string,
  timeZone: string,
  day: Date = new Date(),
): Promise<AppointmentWithPatient[]> {
  return prisma.appointment.findMany({
    where: {
      organizationId,
      providerId,
      startTime: { gte: clinicStartOfDay(day, timeZone), lt: clinicStartOfNextDay(day, timeZone) },
    },
    include: { patient: { select: PATIENT_SUMMARY_SELECT } },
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
    include: { patient: { select: PATIENT_SUMMARY_SELECT }, provider: { select: PROVIDER_SELECT } },
    orderBy: { startTime: "desc" },
  });
}

/** Past visits nobody has closed out yet, across the practice — see `isUnresolvedPastVisit`. */
export async function unresolvedPracticeVisits(organizationId: string): Promise<AppointmentWithPatient[]> {
  return prisma.appointment.findMany({
    where: {
      organizationId,
      endTime: { lt: new Date() },
      status: { in: ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"] },
    },
    include: { patient: { select: PATIENT_SUMMARY_SELECT } },
    orderBy: { startTime: "asc" },
  });
}

/** Every clinician's visits on the practice day containing `day` (today unless told otherwise). */
export async function practiceAppointmentsOnDay(
  organizationId: string,
  timeZone: string,
  day: Date = new Date(),
): Promise<AppointmentWithPatientAndProvider[]> {
  return prisma.appointment.findMany({
    where: {
      organizationId,
      startTime: { gte: clinicStartOfDay(day, timeZone), lt: clinicStartOfNextDay(day, timeZone) },
    },
    include: { patient: { select: PATIENT_SUMMARY_SELECT }, provider: { select: PROVIDER_SELECT } },
    orderBy: { startTime: "asc" },
  });
}

interface Slot {
  organizationId: string;
  providerId: string;
  patientId: string;
  startTime: Date;
  endTime: Date;
}

/** Whose diary already holds something at the time that was asked for. */
export type SlotConflict = "provider" | "patient";

export type SlotResult<T> = { ok: true; value: T } | { ok: false; conflict: SlotConflict };

/**
 * Runs `write` only if both the clinician and the patient are free.
 *
 * The check and the write used to be separate queries, so two people booking
 * the same slot at the same moment could both see it free and both save. The
 * advisory locks make bookings for one clinician or one patient queue up
 * behind each other, and Postgres drops them when the transaction ends. Every
 * write that puts an appointment on a schedule has to go through here, or it
 * can slip past the queue.
 *
 * Two ranges overlap iff each starts before the other ends.
 */
async function writeIfSlotFree<T>(
  slot: Slot,
  movingAppointmentId: string | null,
  write: (tx: Tx) => Promise<T>,
): Promise<SlotResult<T>> {
  return prisma.$transaction(
    async (tx): Promise<SlotResult<T>> => {
      // Always in the same order, so two bookings can't each hold the lock the other needs.
      for (const id of [slot.providerId, slot.patientId].sort()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
      }

      const clash = await tx.appointment.findFirst({
        where: {
          organizationId: slot.organizationId,
          OR: [{ providerId: slot.providerId }, { patientId: slot.patientId }],
          status: { notIn: SLOT_FREE_STATUSES },
          startTime: { lt: slot.endTime },
          endTime: { gt: slot.startTime },
          // An appointment being moved always overlaps its own old row.
          ...(movingAppointmentId ? { id: { not: movingAppointmentId } } : {}),
        },
        select: { providerId: true },
      });
      if (clash) {
        return { ok: false, conflict: clash.providerId === slot.providerId ? "provider" : "patient" };
      }
      return { ok: true, value: await write(tx) };
    },
    // Long enough to wait out a queue on a busy morning rather than error.
    { maxWait: 5_000, timeout: 10_000 },
  );
}

/**
 * Create a real Appointment row — backs the staff New Appointment window, the
 * Schedule board's waitlist drag-and-drop and the Patient portal's booking
 * flow. Refused when the clinician or the patient already has a visit then.
 */
export async function createAppointment(
  params: Slot & { procedureType: string; notes?: string; waitlistEntryId?: string },
): Promise<SlotResult<{ id: string }>> {
  return writeIfSlotFree(params, null, async (tx) => {
    // Taken off the waitlist and booked together, so neither can happen alone.
    if (params.waitlistEntryId) {
      await tx.waitlistEntry.delete({ where: { id: params.waitlistEntryId } });
    }
    return tx.appointment.create({
      data: {
        organizationId: params.organizationId,
        patientId: params.patientId,
        providerId: params.providerId,
        procedureType: params.procedureType,
        notes: params.notes,
        startTime: params.startTime,
        endTime: params.endTime,
      },
      select: { id: true },
    });
  });
}

/** Move an existing appointment, or put a cancelled one back. */
export async function moveAppointmentTo(
  params: Slot & { appointmentId: string; status?: AppointmentStatus },
): Promise<SlotResult<{ id: string }>> {
  return writeIfSlotFree(params, params.appointmentId, (tx) =>
    tx.appointment.update({
      where: { id: params.appointmentId, organizationId: params.organizationId },
      data: {
        startTime: params.startTime,
        endTime: params.endTime,
        providerId: params.providerId,
        status: params.status,
        // A new time earns its own reminder.
        reminderSentAt: null,
      },
      select: { id: true },
    }),
  );
}

export interface TodaysVisitBreakdown {
  total: number;
  newCount: number;
  returningCount: number;
  /**
   * % of this provider's completed appointments in the last 30 days where
   * treatment started within 15 minutes of the booked time. Null when no
   * completed visit in the window has a recorded start.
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

/** What a patient sees of their own visit. The team's note on it stays with the practice. */
const PATIENT_VISIT_SELECT = {
  id: true,
  procedureType: true,
  status: true,
  startTime: true,
  endTime: true,
  provider: { select: { id: true, name: true, role: true, avatarUrl: true } },
} as const;

export type PatientVisit = Pick<
  Appointment,
  "id" | "procedureType" | "status" | "startTime" | "endTime"
> & { provider: Pick<User, "id" | "name" | "role" | "avatarUrl"> };

/** The signed-in patient's own visits: still to come, soonest first, and past, latest first. */
export async function ownVisits(
  organizationId: string,
  patientId: string,
): Promise<{ upcoming: PatientVisit[]; past: PatientVisit[] }> {
  const visits = await prisma.appointment.findMany({
    where: { organizationId, patientId },
    select: PATIENT_VISIT_SELECT,
    orderBy: { startTime: "desc" },
  });
  const now = new Date();
  const isUpcoming = (visit: PatientVisit) => !isClosedVisit(visit.status) && visit.endTime > now;
  return { upcoming: visits.filter(isUpcoming).reverse(), past: visits.filter((v) => !isUpcoming(v)) };
}
