"use server";

import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { startedOnTime, statusSteps } from "@/lib/appointment-status";
import { slotTakenMessage } from "@/lib/booking";
import { moveAppointmentTo } from "@/lib/data/appointments";
import { clinicTimeZone } from "@/lib/data/organization";
import { notifyPatientVisit } from "@/lib/notify";
import { revalidateSchedules } from "@/lib/revalidate";
import type { AppointmentStatus, Prisma } from "@/generated/prisma/client";
import { reportFailure } from "@/lib/report-failure";

export interface SetAppointmentStatusResult {
  ok: boolean;
  error?: string;
}

/** The times that go with each status. Stepping back clears what it undoes. */
function stampsFor(
  to: AppointmentStatus,
  visit: { startTime: Date; checkedInAt: Date | null; startedAt: Date | null },
): Prisma.AppointmentUpdateManyMutationInput {
  const now = new Date();
  switch (to) {
    case "CHECKED_IN":
      return { checkedInAt: visit.checkedInAt ?? now, startedAt: null };
    case "IN_PROGRESS":
      return { startedAt: visit.startedAt ?? now, completedAt: null, completedOnTime: null };
    case "COMPLETED":
      return { completedAt: now, completedOnTime: startedOnTime(visit.startTime, visit.startedAt) };
    case "SCHEDULED":
    case "CONFIRMED":
      return { checkedInAt: null, startedAt: null };
    default:
      return {};
  }
}

/**
 * Moves a visit along: confirm, check in, start, complete, cancel, no show, or
 * step back from any of those. `statusSteps` decides what is allowed, and the
 * schedule offers exactly the same list.
 */
export async function setAppointmentStatus(params: {
  appointmentId: string;
  to: AppointmentStatus;
}): Promise<SetAppointmentStatusResult> {
  try {
    const session = await requirePermission("schedule.manage");
    const { organizationId } = session.user;

    const visit = await prisma.appointment.findFirst({
      where: { id: params.appointmentId, organizationId },
      select: {
        id: true,
        status: true,
        providerId: true,
        patientId: true,
        startTime: true,
        endTime: true,
        checkedInAt: true,
        startedAt: true,
      },
    });
    if (!visit) return { ok: false, error: "That appointment no longer exists." };
    if (visit.status === params.to) return { ok: true };

    const timeZone = await clinicTimeZone(organizationId);
    if (!statusSteps(visit, timeZone).some((step) => step.to === params.to)) {
      return { ok: false, error: "That can't be done for this visit right now. Refresh to see where it stands." };
    }

    // These two had given their slot up, so it may have gone to someone else.
    if (visit.status === "CANCELLED" || visit.status === "NO_SHOW") {
      const restored = await moveAppointmentTo({ ...visit, organizationId, appointmentId: visit.id, status: params.to });
      if (!restored.ok) return { ok: false, error: slotTakenMessage(restored.conflict) };
    }

    // The old status is part of the match, so two people pressing at once can't both win.
    const updated = await prisma.appointment.updateMany({
      where: { id: visit.id, organizationId, status: { in: [visit.status, params.to] } },
      data: { status: params.to, ...stampsFor(params.to, visit) },
    });
    if (updated.count === 0) {
      return { ok: false, error: "Someone else just updated this visit. Refresh to see where it stands." };
    }

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: params.to === "CANCELLED" ? "appointment.cancelled" : "appointment.status_changed",
      resourceType: "Appointment",
      resourceId: visit.id,
      metadata: { from: visit.status, to: params.to, patientId: visit.patientId },
    });

    if (params.to === "CANCELLED") after(() => notifyPatientVisit(visit.id, "cancelled"));
    if (visit.status === "CANCELLED") after(() => notifyPatientVisit(visit.id, "booked"));
    revalidateSchedules();
    return { ok: true };
  } catch (error) {
    reportFailure("setAppointmentStatus", error);
    return { ok: false, error: "Couldn't update this visit. Please try again." };
  }
}
