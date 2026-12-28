"use server";

import { after } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { createInvoice, findSubmittedInvoice } from "@/lib/data/billing";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { CLINICAL_NOTE_MAX } from "@/lib/clinical-notes";
import { checkInvoice } from "@/lib/invoice-rules";
import { notifyPatientBill } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { revalidateBilling, revalidatePatient } from "@/lib/revalidate";
import { isSubmissionId } from "@/lib/submission-id";
import { reportFailure } from "@/lib/report-failure";

export interface LogTreatmentResult {
  ok: boolean;
  error?: string;
}

/**
 * Records treatment that was done: raises its invoice from the practice's
 * price list, and keeps what the clinician wrote as a clinical note. The note
 * never goes on the invoice, which the patient and the front desk can read.
 *
 * Only the choice of services comes from the browser; names and prices are
 * read here. `submissionId` is made once per opening of the window, so the
 * same submission arriving twice is reported as saved without a second bill.
 */
export async function logTreatmentAndSendToBilling(params: {
  patientId: string;
  services: { feeItemId: string; quantity: number; tooth?: string }[];
  insuranceCents: number;
  notes: string;
  submissionId: string;
}): Promise<LogTreatmentResult> {
  try {
    const session = await requirePermission("treatment.log");
    const { organizationId } = session.user;
    const { patientId, submissionId } = params;

    if (!Array.isArray(params.services) || params.services.length === 0) {
      return { ok: false, error: "Select at least one procedure." };
    }
    if (!isSubmissionId(submissionId)) {
      return { ok: false, error: "Please reload the page and try again." };
    }
    const notes = params.notes.trim();
    if (notes.length > CLINICAL_NOTE_MAX) {
      return { ok: false, error: `Keep the notes under ${CLINICAL_NOTE_MAX} characters.` };
    }

    const patient = await prisma.patient.findFirst({
      where: { id: patientId, organizationId },
      select: { id: true },
    });
    if (!patient) return { ok: false, error: "Patient not found." };
    if (await findSubmittedInvoice(organizationId, submissionId)) return { ok: true };

    const fees = new Map(
      (
        await prisma.feeItem.findMany({
          where: { organizationId, isActive: true, id: { in: params.services.map((s) => s.feeItemId) } },
        })
      ).map((fee) => [fee.id, fee]),
    );
    if (params.services.some((s) => !fees.has(s.feeItemId))) {
      return { ok: false, error: "The price list has changed. Please reload the page and try again." };
    }
    const checked = checkInvoice({
      insuranceCents: params.insuranceCents,
      lines: params.services.map((s) => {
        const fee = fees.get(s.feeItemId)!;
        return {
          description: fee.name,
          procedureCode: fee.procedureCode ?? undefined,
          tooth: s.tooth,
          quantity: s.quantity,
          unitPriceCents: fee.priceCents,
        };
      }),
    });
    if (!checked.ok) return { ok: false, error: checked.error };

    let invoice;
    try {
      invoice = await prisma.$transaction(async (tx) => {
        if (notes) {
          await tx.clinicalNote.create({
            data: { organizationId, patientId, authorId: session.user.id, body: notes },
          });
        }
        return createInvoice(tx, {
          organizationId,
          patientId,
          providerId: session.user.id,
          lines: checked.lines,
          insuranceCents: checked.insuranceCents,
          submissionId,
        });
      });
    } catch (error) {
      // Its twin got in first: the unique `submissionId` turned this one away.
      if (await findSubmittedInvoice(organizationId, submissionId)) return { ok: true };
      throw error;
    }

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "invoice.created_from_treatment",
      resourceType: "Invoice",
      resourceId: invoice.id,
    });

    after(() => notifyPatientBill(invoice.id, "new"));
    revalidateBilling();
    revalidatePatient(patientId);
    return { ok: true };
  } catch (error) {
    reportFailure("logTreatmentAndSendToBilling", error);
    return { ok: false, error: "Something went wrong sending this to billing. Please try again." };
  }
}
