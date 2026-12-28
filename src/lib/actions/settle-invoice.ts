"use server";

import { after } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { reopenPaidInvoice, settleInvoice, voidUnpaidInvoice } from "@/lib/data/billing";
import { isRecordablePaymentMethod, type RecordablePaymentMethod } from "@/lib/invoice-rules";
import { notifyPatientBill } from "@/lib/notify";
import { closeCheckout } from "@/lib/payments";
import { revalidateBilling } from "@/lib/revalidate";
import { reportFailure } from "@/lib/report-failure";

export interface InvoiceActionResult {
  ok: boolean;
  error?: string;
}

const CHANGED = "This invoice has already changed. Refresh to see where it stands.";

/** Records money the practice has taken. Patients pay through `start-payment.ts` instead. */
export async function markInvoicePaid(
  invoiceId: string,
  method: RecordablePaymentMethod,
): Promise<InvoiceActionResult> {
  try {
    const session = await requirePermission("billing.recordPayment");
    const { organizationId } = session.user;
    if (!isRecordablePaymentMethod(method)) return { ok: false, error: "Choose how it was paid." };

    // Before recording it, so the patient can't pay the same bill online as well.
    if (!(await closeCheckout(organizationId, invoiceId))) {
      return { ok: false, error: "The patient has just paid this online. Refresh to see it." };
    }
    const outcome = await settleInvoice({ organizationId, invoiceId, method });
    if (outcome === "not-found") return { ok: false, error: "Invoice not found." };
    if (outcome === "already-settled") return { ok: false, error: CHANGED };

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "invoice.marked_paid",
      resourceType: "Invoice",
      resourceId: invoiceId,
      metadata: { method },
    });
    after(() => notifyPatientBill(invoiceId, "paid"));
    revalidateBilling();
    return { ok: true };
  } catch (error) {
    reportFailure("markInvoicePaid", error);
    return { ok: false, error: "Couldn't mark this invoice as paid. Please try again." };
  }
}

/** Takes back a payment recorded by mistake. */
export async function undoInvoicePayment(invoiceId: string): Promise<InvoiceActionResult> {
  try {
    const session = await requirePermission("billing.recordPayment");
    const { organizationId } = session.user;
    if (!(await reopenPaidInvoice(organizationId, invoiceId))) return { ok: false, error: CHANGED };

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "invoice.payment_undone",
      resourceType: "Invoice",
      resourceId: invoiceId,
    });
    revalidateBilling();
    return { ok: true };
  } catch (error) {
    reportFailure("undoInvoicePayment", error);
    return { ok: false, error: "Couldn't undo this payment. Please try again." };
  }
}

/** Cancels an unpaid invoice raised by mistake. It stays on file, marked void. */
export async function voidInvoice(invoiceId: string): Promise<InvoiceActionResult> {
  try {
    const session = await requirePermission("billing.manage");
    const { organizationId } = session.user;
    if (!(await closeCheckout(organizationId, invoiceId))) {
      return { ok: false, error: "The patient has just paid this online. Refresh to see it." };
    }
    if (!(await voidUnpaidInvoice(organizationId, invoiceId))) return { ok: false, error: CHANGED };

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "invoice.voided",
      resourceType: "Invoice",
      resourceId: invoiceId,
    });
    revalidateBilling();
    return { ok: true };
  } catch (error) {
    reportFailure("voidInvoice", error);
    return { ok: false, error: "Couldn't void this invoice. Please try again." };
  }
}
