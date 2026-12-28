"use server";

import { requirePermission } from "@/lib/auth/authorize";
import { getPatientById } from "@/lib/data/patients";
import { createInvoiceFromTreatment, type TreatmentLineItemInput } from "@/lib/data/billing";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { isSubmissionId } from "@/lib/submission-id";
import { prisma } from "@/lib/prisma";

export interface LogTreatmentResult {
  ok: boolean;
  error?: string;
}

/**
 * Server Action backing `LogTreatmentModal`'s "Send to Billing" button — the
 * Figma flow's "+Select Treatment Plan → +Services Send to billing" step.
 * Only Dentist/Hygienist/Admin log treatment (Receptionist doesn't perform
 * clinical procedures); the created Invoice is scoped to the signed-in
 * user's own organization regardless of what the client claims.
 *
 * `submissionId` is made once per opening of the window. If the same
 * submission arrives twice (a double click, a retry on a bad connection),
 * the second is reported as saved without raising a second invoice.
 */
export async function logTreatmentAndSendToBilling(
  patientId: string,
  lineItems: TreatmentLineItemInput[],
  notes: string,
  submissionId: string,
): Promise<LogTreatmentResult> {
  try {
    const session = await requirePermission("treatment.log");

    if (lineItems.length === 0) {
      return { ok: false, error: "Select at least one procedure." };
    }
    if (!isSubmissionId(submissionId)) {
      return { ok: false, error: "Please reload the page and try again." };
    }

    const patient = await getPatientById(session.user.organizationId, patientId);
    if (!patient) {
      return { ok: false, error: "Patient not found." };
    }

    const alreadySaved = () =>
      prisma.invoice.findFirst({
        where: { submissionId, organizationId: session.user.organizationId, patientId: patient.id },
        select: { id: true },
      });
    if (await alreadySaved()) return { ok: true };

    let invoice;
    try {
      invoice = await createInvoiceFromTreatment({
        organizationId: session.user.organizationId,
        patientId: patient.id,
        providerId: session.user.id,
        lineItems,
        notes,
        submissionId,
      });
    } catch (error) {
      // Its twin got in first: the unique `submissionId` turned this one away.
      if (await alreadySaved()) return { ok: true };
      throw error;
    }

    await writeAuditLog({
      organizationId: session.user.organizationId,
      actorUserId: session.user.id,
      action: "invoice.created_from_treatment",
      resourceType: "Invoice",
      resourceId: invoice.id,
    });

    return { ok: true };
  } catch {
    return { ok: false, error: "Something went wrong sending this to billing. Please try again." };
  }
}
