"use server";

import { after } from "next/server";
import { requireRole } from "@/lib/auth/authorize";
import { prisma } from "@/lib/prisma";
import { PATIENT_PROCEDURES, minutesForProcedure } from "@/lib/appointment-options";
import { createAppointment, moveAppointmentTo } from "@/lib/data/appointments";
import { nextOpenings, type DayOpenings } from "@/lib/data/openings";
import { getPracticeHours } from "@/lib/data/organization";
import { getProviderById } from "@/lib/data/providers";
import { getPatientForUser } from "@/lib/data/patients";
import { clinicDayKey } from "@/lib/datetime";
import { isDayKey } from "@/lib/practice-hours";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { notifyClinicianVisit, notifyPatientVisit } from "@/lib/notify";
import { revalidateSchedules } from "@/lib/revalidate";
import { reportFailure } from "@/lib/report-failure";

/**
 * Booking, moving and cancelling from the patient portal.
 *
 * A patient chooses only what the visit is for, who it is with and one of the
 * times on offer. How long it takes and whether the time is really free are
 * worked out here, from the same rules that produced the list they picked from.
 */

interface ActionResult {
  ok: boolean;
  error?: string;
}

const TIME_GONE = "That time is no longer available. Please pick another one.";

/** The signed-in patient, or an error to show. */
async function requirePatient() {
  const session = await requireRole(["PATIENT"]);
  const patient = await getPatientForUser(session.user.id);
  if (!patient) throw new Error("No patient record linked to this account.");
  return { session, organizationId: session.user.organizationId, patient };
}

/** A visit of the patient's own that hasn't started, so they may still change it. */
async function findChangeableVisit(organizationId: string, patientId: string, appointmentId: string) {
  const visit = await prisma.appointment.findFirst({
    where: { id: appointmentId, organizationId, patientId },
    select: { id: true, providerId: true, status: true, startTime: true, endTime: true },
  });
  if (!visit) return { error: "Appointment not found." } as const;
  if ((visit.status !== "SCHEDULED" && visit.status !== "CONFIRMED") || visit.startTime <= new Date()) {
    return { error: "This visit can no longer be changed online. Please call the practice." } as const;
  }
  return { visit } as const;
}

type OpeningsRequest =
  | { providerId: string; procedureType: string; fromDay?: string }
  | { appointmentId: string; fromDay?: string };

/** Free times, for a new visit or for moving an existing one. */
export async function listOpenings(
  request: OpeningsRequest,
): Promise<ActionResult & { days?: DayOpenings[] }> {
  try {
    const { organizationId, patient } = await requirePatient();
    const hours = await getPracticeHours(organizationId);
    const fromDay = request.fromDay && isDayKey(request.fromDay) ? request.fromDay : undefined;

    if ("appointmentId" in request) {
      const found = await findChangeableVisit(organizationId, patient.id, request.appointmentId);
      if (found.error !== undefined) return { ok: false, error: found.error };
      const { visit } = found;
      const days = await nextOpenings({
        organizationId,
        providerId: visit.providerId,
        patientId: patient.id,
        hours,
        durationMinutes: (visit.endTime.getTime() - visit.startTime.getTime()) / 60_000,
        fromDay,
        movingAppointmentId: visit.id,
      });
      return { ok: true, days };
    }

    const provider = await getProviderById(organizationId, request.providerId);
    if (!provider) return { ok: false, error: "That provider is not available." };
    const days = await nextOpenings({
      organizationId,
      providerId: provider.id,
      patientId: patient.id,
      hours,
      durationMinutes: minutesForProcedure(request.procedureType),
      fromDay,
    });
    return { ok: true, days };
  } catch (error) {
    reportFailure("listOpenings", error);
    return { ok: false, error: "Couldn't load open times. Please try again." };
  }
}

/** Whether `startTime` is one of the times on offer that day. */
async function isOffered(
  startTime: Date,
  search: Omit<Parameters<typeof nextOpenings>[0], "fromDay" | "maxDays">,
): Promise<boolean> {
  if (Number.isNaN(startTime.getTime())) return false;
  const dayKey = clinicDayKey(startTime, search.hours.timezone);
  const [day] = await nextOpenings({ ...search, fromDay: dayKey, maxDays: 1 });
  return day?.dayKey === dayKey && day.times.some((t) => t.getTime() === startTime.getTime());
}

/** Patient-portal "book a visit" flow — creates a real Appointment for the signed-in patient. */
export async function bookPatientAppointment(params: {
  providerId: string;
  procedureType: string;
  startTime: string;
}): Promise<ActionResult> {
  try {
    const { session, organizationId, patient } = await requirePatient();

    if (!(PATIENT_PROCEDURES as readonly string[]).includes(params.procedureType)) {
      return { ok: false, error: "Pick what the visit is for." };
    }
    // Client-supplied, so re-read against the caller's own organization.
    const provider = await getProviderById(organizationId, params.providerId);
    if (!provider) return { ok: false, error: "That provider is not available." };

    const startTime = new Date(params.startTime);
    const durationMinutes = minutesForProcedure(params.procedureType);
    const slot = {
      organizationId,
      patientId: patient.id,
      providerId: provider.id,
    };
    const hours = await getPracticeHours(organizationId);
    if (!(await isOffered(startTime, { ...slot, hours, durationMinutes }))) {
      return { ok: false, error: TIME_GONE };
    }

    const booked = await createAppointment({
      ...slot,
      procedureType: params.procedureType,
      startTime,
      endTime: new Date(startTime.getTime() + durationMinutes * 60_000),
    });
    if (!booked.ok) return { ok: false, error: TIME_GONE };
    const { id } = booked.value;

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "appointment.booked_by_patient",
      resourceType: "Appointment",
      resourceId: id,
    });

    after(() => Promise.all([notifyPatientVisit(id, "booked"), notifyClinicianVisit(id, "booked")]));
    revalidateSchedules();
    return { ok: true };
  } catch (error) {
    reportFailure("bookPatientAppointment", error);
    return { ok: false, error: "Couldn't book this appointment. Please try again." };
  }
}

/** Patient-portal "cancel" action — only a visit of their own that is still ahead. */
export async function cancelPatientAppointment(appointmentId: string): Promise<ActionResult> {
  try {
    const { session, organizationId, patient } = await requirePatient();

    const found = await findChangeableVisit(organizationId, patient.id, appointmentId);
    if (found.error !== undefined) return { ok: false, error: found.error };
    const { visit } = found;

    // Matched on the status just read, in case the practice checked them in meanwhile.
    const result = await prisma.appointment.updateMany({
      where: { id: visit.id, status: visit.status },
      data: { status: "CANCELLED" },
    });
    if (result.count === 0) {
      return { ok: false, error: "This visit has just changed. Please refresh and try again." };
    }

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "appointment.cancelled_by_patient",
      resourceType: "Appointment",
      resourceId: visit.id,
    });

    after(() =>
      Promise.all([notifyPatientVisit(visit.id, "cancelled"), notifyClinicianVisit(visit.id, "cancelled")]),
    );
    revalidateSchedules();
    return { ok: true };
  } catch (error) {
    reportFailure("cancelPatientAppointment", error);
    return { ok: false, error: "Couldn't cancel this appointment. Please try again." };
  }
}

/**
 * Move an existing upcoming appointment to a new slot. Kept separate from
 * cancel-then-rebook so the row (and its id, notes and history) survives the
 * change — and so a patient can't lose their slot if the rebook half failed.
 */
export async function reschedulePatientAppointment(params: {
  appointmentId: string;
  startTime: string;
}): Promise<ActionResult> {
  try {
    const { session, organizationId, patient } = await requirePatient();

    const found = await findChangeableVisit(organizationId, patient.id, params.appointmentId);
    if (found.error !== undefined) return { ok: false, error: found.error };
    const { visit } = found;

    const startTime = new Date(params.startTime);
    const durationMs = visit.endTime.getTime() - visit.startTime.getTime();
    const slot = { organizationId, patientId: patient.id, providerId: visit.providerId };
    const offered = await isOffered(startTime, {
      ...slot,
      hours: await getPracticeHours(organizationId),
      durationMinutes: durationMs / 60_000,
      movingAppointmentId: visit.id,
    });
    if (!offered) return { ok: false, error: TIME_GONE };

    const moved = await moveAppointmentTo({
      ...slot,
      appointmentId: visit.id,
      startTime,
      endTime: new Date(startTime.getTime() + durationMs),
      // Back to SCHEDULED: a previously confirmed visit needs re-confirming
      // by the practice once the patient moves it.
      status: "SCHEDULED",
    });
    if (!moved.ok) return { ok: false, error: TIME_GONE };

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "appointment.rescheduled_by_patient",
      resourceType: "Appointment",
      resourceId: visit.id,
      metadata: { from: visit.startTime.toISOString(), to: startTime.toISOString() },
    });

    after(() => Promise.all([notifyPatientVisit(visit.id, "moved"), notifyClinicianVisit(visit.id, "moved")]));
    revalidateSchedules();
    return { ok: true };
  } catch (error) {
    reportFailure("reschedulePatientAppointment", error);
    return { ok: false, error: "Couldn't move that appointment. Please try again." };
  }
}
