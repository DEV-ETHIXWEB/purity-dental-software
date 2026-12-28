"use server";

import { requireRole } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { getPatientForUser } from "@/lib/data/patients";
import { MINIMUM_ONLINE_CENTS, onlinePaymentsEnabled, openCheckout } from "@/lib/payments";
import { prisma } from "@/lib/prisma";
import { revalidateBilling } from "@/lib/revalidate";
import { reportFailure } from "@/lib/report-failure";

export interface StartPaymentResult {
  ok: boolean;
  /** Stripe's checkout page, to send the browser to. */
  url?: string;
  /** Paid in another tab a moment ago. */
  alreadyPaid?: boolean;
  error?: string;
}

/** Starts an online payment for one of the signed-in patient's own unpaid invoices. */
export async function startInvoicePayment(invoiceId: string): Promise<StartPaymentResult> {
  try {
    const session = await requireRole(["PATIENT"]);
    if (!onlinePaymentsEnabled()) return { ok: false, error: "Online payment isn't available." };
    const patient = await getPatientForUser(session.user.id);
    if (!patient) return { ok: false, error: "No patient record is linked to this account." };

    const invoice = await prisma.invoice.findFirst({
      where: { id: invoiceId, patientId: patient.id, organizationId: session.user.organizationId },
    });
    if (!invoice) return { ok: false, error: "Invoice not found." };
    if (invoice.status === "PAID") return { ok: true, alreadyPaid: true };
    if (invoice.status !== "PENDING" && invoice.status !== "OVERDUE") {
      return { ok: false, error: "This invoice no longer needs paying." };
    }
    if (invoice.totalCents < MINIMUM_ONLINE_CENTS) {
      return { ok: false, error: "This amount is too small to pay online. Please pay at the practice." };
    }

    const checkout = await openCheckout(invoice);
    if ("alreadyPaid" in checkout) {
      revalidateBilling();
      return { ok: true, alreadyPaid: true };
    }

    await writeAuditLog({
      organizationId: session.user.organizationId,
      actorUserId: session.user.id,
      action: "invoice.payment_started",
      resourceType: "Invoice",
      resourceId: invoice.id,
    });
    return { ok: true, url: checkout.url };
  } catch (error) {
    reportFailure("Checkout", error);
    return { ok: false, error: "Couldn't open the payment page. Please try again in a moment." };
  }
}
