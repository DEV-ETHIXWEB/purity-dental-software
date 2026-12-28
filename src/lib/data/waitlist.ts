import "server-only";
import { prisma } from "@/lib/prisma";
import { PATIENT_SUMMARY_SELECT, type PatientSummary } from "@/lib/patient-format";
import type { WaitlistEntry } from "@/generated/prisma/client";

/** Patients waiting for an earlier or a first opening. Booking one removes its entry (see `createAppointment`). */

export type WaitlistEntryWithPatient = WaitlistEntry & { patient: PatientSummary };

const WITH_PATIENT = { patient: { select: PATIENT_SUMMARY_SELECT } } as const;

export async function listWaitlistEntries(organizationId: string): Promise<WaitlistEntryWithPatient[]> {
  return prisma.waitlistEntry.findMany({
    where: { organizationId },
    include: WITH_PATIENT,
    orderBy: { createdAt: "asc" },
  });
}

/** Scoped by organizationId so one practice can never reach another's waitlist by guessing an id. */
export async function getWaitlistEntryById(
  organizationId: string,
  id: string,
): Promise<WaitlistEntryWithPatient | null> {
  return prisma.waitlistEntry.findFirst({ where: { id, organizationId }, include: WITH_PATIENT });
}
