"use server";

import { after } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { createAppointment } from "@/lib/data/appointments";
import { getWaitlistEntryById } from "@/lib/data/waitlist";
import { getProviderById } from "@/lib/data/providers";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { minutesForProcedure } from "@/lib/appointment-options";
import { isPastBooking, slotTakenMessage } from "@/lib/booking";
import { notifyPatientVisit } from "@/lib/notify";
import { revalidateSchedules } from "@/lib/revalidate";
import { reportFailure } from "@/lib/report-failure";

export interface BookFromWaitlistResult {
  ok: boolean;
  error?: string;
}

/**
 * Books a waitlisted patient into the next open slot — backs the Schedule
 * board's "drag a waitlist entry onto the calendar" interaction (Figma flow:
 * Schedule/appointments → Waitlist drag n drop).
 *
 * `patientId` is deliberately NOT accepted from the caller: it's derived
 * from the org-scoped waitlist entry itself. Accepting it as a param would
 * let a crafted request book any organizationId-valid patient (not
 * necessarily the one actually on this waitlist entry) — see
 * `getWaitlistEntryById`. `providerId` likewise must be re-checked against
 * the org here since middleware/`requireRole` only proves who the *caller*
 * is, not that the clinician they're booking *into* belongs to the same
 * organization.
 */
export async function bookFromWaitlist(params: {
  waitlistEntryId: string;
  providerId: string;
  /** ISO instant. The length comes from what the patient is waiting for. */
  startTime: string;
}): Promise<BookFromWaitlistResult> {
  try {
    const session = await requirePermission("schedule.manage");

    const [entry, provider] = await Promise.all([
      getWaitlistEntryById(session.user.organizationId, params.waitlistEntryId),
      getProviderById(session.user.organizationId, params.providerId),
    ]);
    if (!entry) return { ok: false, error: "This waitlist entry no longer exists." };
    if (!provider) return { ok: false, error: "That provider is not available." };

    const startTime = new Date(params.startTime);
    if (Number.isNaN(startTime.getTime())) return { ok: false, error: "That isn't a valid time." };
    if (isPastBooking(startTime)) {
      return { ok: false, error: "That time has already passed. Choose a later one." };
    }
    const endTime = new Date(
      startTime.getTime() + minutesForProcedure(entry.requestedProcedure) * 60_000,
    );

    const booked = await createAppointment({
      organizationId: session.user.organizationId,
      patientId: entry.patientId,
      providerId: provider.id,
      procedureType: entry.requestedProcedure,
      startTime,
      endTime,
      waitlistEntryId: entry.id,
    });
    if (!booked.ok) {
      return { ok: false, error: slotTakenMessage(booked.conflict, provider.name) };
    }
    const appointment = booked.value;

    await writeAuditLog({
      organizationId: session.user.organizationId,
      actorUserId: session.user.id,
      action: "appointment.booked_from_waitlist",
      resourceType: "Appointment",
      resourceId: appointment.id,
    });

    after(() => notifyPatientVisit(appointment.id, "booked"));
    revalidateSchedules();
    return { ok: true };
  } catch (error) {
    reportFailure("bookFromWaitlist", error);
    return { ok: false, error: "Couldn't book this slot. Please try again." };
  }
}
