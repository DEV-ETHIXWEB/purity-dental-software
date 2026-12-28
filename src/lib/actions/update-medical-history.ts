"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { entriesError, parseEntries } from "@/lib/medical-history";
import { prisma } from "@/lib/prisma";
import { reportFailure } from "@/lib/report-failure";

export interface UpdateMedicalHistoryResult {
  ok: boolean;
  error?: string;
}

interface MedicalLists {
  medicalAlerts: string[];
  conditions: string[];
  medications: string[];
}

/** What changed, for the log: a removed allergy has to be traceable to a person. */
function listChanges(before: MedicalLists, after: MedicalLists) {
  const changes: Record<string, { added: string[]; removed: string[] }> = {};
  for (const key of ["medicalAlerts", "conditions", "medications"] as const) {
    const added = after[key].filter((e) => !before[key].includes(e));
    const removed = before[key].filter((e) => !after[key].includes(e));
    if (added.length > 0 || removed.length > 0) changes[key] = { added, removed };
  }
  return changes;
}

/**
 * Replaces a patient's allergies, conditions and current medicines.
 *
 * Open to all three staff roles through `clinical.manage`. The Figma legend
 * has clinicians viewing medical history only, but an allergy a patient
 * mentions in the chair has to be recordable by the person who heard it.
 *
 * `openedWith` is what the lists said when the form was opened. The save only
 * goes through if they still say that: otherwise two people editing at once
 * would leave the later save silently deleting the allergy the earlier one
 * had just added.
 */
export async function updateMedicalHistory(params: {
  patientId: string;
  medicalAlerts: string;
  conditions: string;
  medications: string;
  noKnownAllergies: boolean;
  openedWith: MedicalLists;
}): Promise<UpdateMedicalHistoryResult> {
  try {
    const session = await requirePermission("clinical.manage");
    const organizationId = session.user.organizationId;

    const next: MedicalLists = {
      medicalAlerts: parseEntries(params.medicalAlerts),
      conditions: parseEntries(params.conditions),
      medications: parseEntries(params.medications),
    };
    for (const list of Object.values(next)) {
      const error = entriesError(list);
      if (error) return { ok: false, error };
    }
    // Leaving allergies blank has to be a statement, not an oversight.
    if (next.medicalAlerts.length === 0 && params.noKnownAllergies !== true) {
      return { ok: false, error: "Add an allergy, or tick \"No known allergies\"." };
    }

    const { medicalAlerts, conditions, medications } = params.openedWith;
    const saved = await prisma.patient.updateMany({
      where: {
        id: params.patientId,
        organizationId,
        medicalAlerts: { equals: medicalAlerts },
        conditions: { equals: conditions },
        medications: { equals: medications },
      },
      data: { ...next, medicalReviewedAt: new Date() },
    });
    if (saved.count === 0) {
      return {
        ok: false,
        error: "Someone else has just updated this patient's history. Close this and open it again.",
      };
    }

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "patient.medical_history_updated",
      resourceType: "Patient",
      resourceId: params.patientId,
      metadata: listChanges(params.openedWith, next),
    });

    // The alerts show on profiles, schedules and dashboards in every portal.
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    reportFailure("updateMedicalHistory", error);
    return { ok: false, error: "Couldn't save the medical history. Please try again." };
  }
}
