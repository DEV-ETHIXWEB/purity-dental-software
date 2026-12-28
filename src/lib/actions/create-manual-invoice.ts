"use server";

import { after } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { createInvoice, findSubmittedInvoice } from "@/lib/data/billing";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { isClinician } from "@/lib/provider";
import { INVOICE_NOTES_MAX, checkInvoice, type InvoiceLineInput } from "@/lib/invoice-rules";
import { notifyPatientBill } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { revalidateBilling, revalidatePatient } from "@/lib/revalidate";
import { isSubmissionId } from "@/lib/submission-id";
import { reportFailure } from "@/lib/report-failure";

export interface CreateManualInvoiceResult {
  ok: boolean;
  error?: string;
  invoiceId?: string;
}

/**
 * "New Invoice": a patient and items typed in directly, not tied to a logged
 * treatment. The same submission arriving twice returns the first invoice.
 */
export async function createManualInvoiceAction(params: {
  patientId: string;
  lines: InvoiceLineInput[];
  insuranceCents: number;
  notes: string;
  submissionId: string;
}): Promise<CreateManualInvoiceResult> {
  try {
    const session = await requirePermission("billing.manage");
    const { organizationId } = session.user;
    const { submissionId } = params;

    if (!isSubmissionId(submissionId)) {
      return { ok: false, error: "Please reload the page and try again." };
    }
    const patient = await prisma.patient.findFirst({
      where: { id: params.patientId, organizationId },
      select: { id: true },
    });
    if (!patient) return { ok: false, error: "Select a patient." };

    const checked = checkInvoice(params);
    if (!checked.ok) return { ok: false, error: checked.error };
    const notes = params.notes.trim();
    if (notes.length > INVOICE_NOTES_MAX) {
      return { ok: false, error: `Keep the notes under ${INVOICE_NOTES_MAX} characters.` };
    }

    const existing = await findSubmittedInvoice(organizationId, submissionId);
    if (existing) return { ok: true, invoiceId: existing.id };

    let invoice;
    try {
      invoice = await prisma.$transaction((tx) =>
        createInvoice(tx, {
          organizationId,
          patientId: patient.id,
          providerId: isClinician(session.user.role) ? session.user.id : null,
          lines: checked.lines,
          insuranceCents: checked.insuranceCents,
          notes,
          submissionId,
        }),
      );
    } catch (error) {
      const twin = await findSubmittedInvoice(organizationId, submissionId);
      if (twin) return { ok: true, invoiceId: twin.id };
      throw error;
    }

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "invoice.created_manual",
      resourceType: "Invoice",
      resourceId: invoice.id,
    });

    after(() => notifyPatientBill(invoice.id, "new"));
    revalidateBilling();
    revalidatePatient(patient.id);
    return { ok: true, invoiceId: invoice.id };
  } catch (error) {
    reportFailure("createManualInvoiceAction", error);
    return { ok: false, error: "Something went wrong creating this invoice. Please try again." };
  }
}
