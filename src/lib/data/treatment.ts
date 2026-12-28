import "server-only";
import { prisma } from "@/lib/prisma";
import type { ClinicalNote, PerioChartEntry, TreatmentPlanItem } from "@/generated/prisma/client";

export async function treatmentPlanForPatient(
  organizationId: string,
  patientId: string,
): Promise<TreatmentPlanItem[]> {
  return prisma.treatmentPlanItem.findMany({
    where: { organizationId, patientId },
    orderBy: { createdAt: "asc" },
  });
}

/** A patient's perio readings, newest first. */
export async function perioReadings(organizationId: string, patientId: string): Promise<PerioChartEntry[]> {
  return prisma.perioChartEntry.findMany({
    where: { organizationId, patientId },
    orderBy: { chartedAt: "desc" },
    take: 6,
  });
}

export type ClinicalNoteWithAuthor = Pick<ClinicalNote, "id" | "body" | "createdAt"> & {
  author: { name: string } | null;
};

/** What clinicians have written about a patient, newest first. For staff only. */
export async function clinicalNotes(
  organizationId: string,
  patientId: string,
): Promise<ClinicalNoteWithAuthor[]> {
  return prisma.clinicalNote.findMany({
    where: { organizationId, patientId },
    select: { id: true, body: true, createdAt: true, author: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}
