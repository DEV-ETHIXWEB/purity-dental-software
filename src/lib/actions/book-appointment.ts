"use server";

import { after } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { createAppointment } from "@/lib/data/appointments";
import { getPatientById } from "@/lib/data/patients";
import { getWaitlistEntryById } from "@/lib/data/waitlist";
import { getProviderById } from "@/lib/data/providers";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { VISIT_NOTES_MAX, isPastBooking, slotTakenMessage } from "@/lib/booking";
import { notifyPatientVisit } from "@/lib/notify";
import { revalidateSchedules } from "@/lib/revalidate";
import { reportFailure } from "@/lib/report-failure";

export interface BookAppointmentResult {
  ok: boolean;
  error?: string;
  appointmentId?: string;
}

/**
 * Books a visit from a staff portal — the Dentist and Hygienist schedules and
 * the Receptionist's practice board.
 *
 * Until this existed, every staff-side "New Appointment" / "Book Appointment"
 * button was a link to a read-only day board: the front desk, whose whole job
 * is booking, could not create an appointment at all. Only the patient portal
 * could.
 *
 * Both `patientId` and `providerId` are re-read against the caller's own
 * organization before anything is written. `requireRole` proves who is asking,
 * not that the patient and clinician they named belong to the same practice —
 * without this, a crafted request could attach a visit to another tenant's
 * records. Same reasoning as `bookFromWaitlist`.
 */
export async function bookAppointment(params: {
  patientId: string;
  providerId: string;
  /** ISO instant. The client builds it from the practice-local date/time the user picked. */
  startTime: string;
  /** Chair time in minutes; clamped to something a real appointment could be. */
  durationMinutes: number;
  procedureType: string;
  notes?: string;
  /** The waitlist request this visit answers, which then leaves the list. */
  waitlistEntryId?: string;
}): Promise<BookAppointmentResult> {
  try {
    const session = await requirePermission("schedule.manage");
    const organizationId = session.user.organizationId;

    const [patient, provider] = await Promise.all([
      getPatientById(organizationId, params.patientId),
      getProviderById(organizationId, params.providerId),
    ]);
    if (!patient) return { ok: false, error: "That patient is not in this practice." };
    if (!provider) return { ok: false, error: "That provider is not available." };

    const procedureType = params.procedureType.trim();
    if (!procedureType) return { ok: false, error: "Pick what the visit is for." };

    const startTime = new Date(params.startTime);
    if (Number.isNaN(startTime.getTime())) {
      return { ok: false, error: "That date and time isn't valid." };
    }
    if (isPastBooking(startTime)) {
      return { ok: false, error: "That time has already passed. Choose a later one." };
    }

    const notes = params.notes?.trim() || undefined;
    if (notes && notes.length > VISIT_NOTES_MAX) {
      return { ok: false, error: `Keep the note under ${VISIT_NOTES_MAX} characters.` };
    }

    const minutes = Math.round(params.durationMinutes);
    if (!Number.isFinite(minutes) || minutes < 5 || minutes > 480) {
      return { ok: false, error: "Choose a length between 5 minutes and 8 hours." };
    }
    const endTime = new Date(startTime.getTime() + minutes * 60_000);

    if (params.waitlistEntryId) {
      const entry = await getWaitlistEntryById(organizationId, params.waitlistEntryId);
      // Booking someone else instead must not take the waiting patient off the list.
      if (entry?.patientId !== patient.id) params = { ...params, waitlistEntryId: undefined };
    }

    const booked = await createAppointment({
      organizationId,
      patientId: patient.id,
      providerId: provider.id,
      procedureType,
      startTime,
      endTime,
      notes,
      waitlistEntryId: params.waitlistEntryId,
    });
    if (!booked.ok) {
      return { ok: false, error: slotTakenMessage(booked.conflict, provider.name) };
    }
    const appointment = booked.value;

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "appointment.booked",
      resourceType: "Appointment",
      resourceId: appointment.id,
      metadata: { providerId: provider.id, patientId: patient.id, procedureType },
    });

    after(() => notifyPatientVisit(appointment.id, "booked"));
    revalidateSchedules();
    return { ok: true, appointmentId: appointment.id };
  } catch (error) {
    reportFailure("bookAppointment", error);
    return { ok: false, error: "Couldn't book this appointment. Please try again." };
  }
}
