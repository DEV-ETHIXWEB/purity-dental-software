"use server";

import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/authorize";
import { moveAppointmentTo } from "@/lib/data/appointments";
import { getProviderById } from "@/lib/data/providers";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { isClosedVisit } from "@/lib/appointment-status";
import { isPastBooking, slotTakenMessage } from "@/lib/booking";
import { notifyPatientVisit } from "@/lib/notify";
import { revalidateSchedules } from "@/lib/revalidate";
import { reportFailure } from "@/lib/report-failure";

export interface MoveAppointmentResult {
  ok: boolean;
  error?: string;
}

/**
 * Drops an existing appointment into a different slot on the schedule board.
 *
 * The staff counterpart to `reschedulePatientAppointment`, and deliberately
 * not a reuse of it: that one is gated to the PATIENT role and re-resolves
 * the booking through the caller's own patient record, which is exactly the
 * scoping a receptionist moving someone else's visit must not have. This one
 * is org-scoped instead.
 *
 * Status is preserved, unlike the patient flow: a patient moving a visit
 * resets it to SCHEDULED so the practice re-confirms, but the practice moving
 * it *is* the confirmation. A visit that has started, finished or been called
 * off is history and stays where it is.
 *
 * Duration comes from the existing row rather than the caller, so dragging a
 * 90-minute crown into a new hour keeps it 90 minutes.
 *
 * `providerId` is optional and only the front desk sends it: the receptionist
 * board covers the whole practice, so moving a visit there can also mean
 * handing it to a different clinician. Omitted, the appointment keeps the
 * provider it had.
 */
export async function moveAppointment(params: {
  appointmentId: string;
  /** ISO instant for the new start. The board builds it from the slot's practice-local hour. */
  startTime: string;
  /** Reassign to this clinician. Omit to keep the current one. */
  providerId?: string;
}): Promise<MoveAppointmentResult> {
  try {
    const session = await requirePermission("schedule.manage");
    const organizationId = session.user.organizationId;

    const appointment = await prisma.appointment.findFirst({
      where: { id: params.appointmentId, organizationId },
      select: {
        id: true,
        patientId: true,
        providerId: true,
        status: true,
        startTime: true,
        endTime: true,
      },
    });
    if (!appointment) return { ok: false, error: "That appointment no longer exists." };
    if (isClosedVisit(appointment.status) || appointment.status === "IN_PROGRESS") {
      return { ok: false, error: "A visit that has started or finished can't be moved." };
    }

    const startTime = new Date(params.startTime);
    if (Number.isNaN(startTime.getTime())) {
      return { ok: false, error: "That isn't a valid time." };
    }

    // Re-read against this organisation rather than trusting the id off the
    // wire — same reasoning as `bookAppointment`.
    let providerId = appointment.providerId;
    if (params.providerId && params.providerId !== appointment.providerId) {
      const provider = await getProviderById(organizationId, params.providerId);
      if (!provider) return { ok: false, error: "That provider is not available." };
      providerId = provider.id;
    }

    const durationMs = appointment.endTime.getTime() - appointment.startTime.getTime();
    const endTime = new Date(startTime.getTime() + durationMs);

    if (
      startTime.getTime() === appointment.startTime.getTime() &&
      providerId === appointment.providerId
    ) {
      return { ok: true }; // Dropped back where it started.
    }

    const timeChanged = startTime.getTime() !== appointment.startTime.getTime();
    if (timeChanged && isPastBooking(startTime)) {
      return { ok: false, error: "That time has already passed. Choose a later one." };
    }

    const moved = await moveAppointmentTo({
      organizationId,
      appointmentId: appointment.id,
      patientId: appointment.patientId,
      providerId,
      startTime,
      endTime,
    });
    if (!moved.ok) return { ok: false, error: slotTakenMessage(moved.conflict) };

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "appointment.moved",
      resourceType: "Appointment",
      resourceId: appointment.id,
      metadata: {
        from: appointment.startTime.toISOString(),
        to: startTime.toISOString(),
        ...(providerId !== appointment.providerId
          ? { fromProviderId: appointment.providerId, toProviderId: providerId }
          : {}),
      },
    });

    after(() => notifyPatientVisit(appointment.id, "moved"));
    revalidateSchedules();

    return { ok: true };
  } catch (error) {
    reportFailure("moveAppointment", error);
    return { ok: false, error: "Couldn't move that appointment. Please try again." };
  }
}
