"use server";

import { after } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { invoiceNumber } from "@/lib/billing-format";
import { sendMessage } from "@/lib/data/messaging";
import { notifyPatientBill } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { reportFailure } from "@/lib/report-failure";

const REMINDER_ACTION = "invoice.reminded";
/** The same bill is worth chasing once a day at most. */
const COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * Reminds a patient about an unpaid bill: a message in their Purity inbox when
 * they have a login, otherwise an email when the practice can send one.
 */
export async function sendInvoiceReminder(invoiceId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { user } = await requirePermission("messaging.reply");
    const { organizationId } = user;
    const invoice = await prisma.invoice.findFirst({
      where: { id: invoiceId, organizationId },
      select: {
        id: true,
        invoiceSeq: true,
        status: true,
        patient: {
          select: {
            id: true,
            firstName: true,
            phone: true,
            canMessageCareTeam: true,
            user: { select: { isActive: true, passwordSetAt: true } },
          },
        },
      },
    });
    if (!invoice) return { ok: false, error: "Invoice not found." };
    if (invoice.status !== "PENDING" && invoice.status !== "OVERDUE") {
      return { ok: false, error: "This invoice no longer needs paying." };
    }

    const recent = await prisma.auditLog.findFirst({
      where: {
        organizationId,
        action: REMINDER_ACTION,
        resourceId: invoice.id,
        createdAt: { gte: new Date(Date.now() - COOLDOWN_MS) },
      },
      select: { id: true },
    });
    if (recent) return { ok: false, error: "A reminder for this invoice already went out in the last day." };

    const { patient } = invoice;
    const canSignIn = Boolean(patient.user?.isActive && patient.user.passwordSetAt);
    if (canSignIn) {
      const ask = patient.canMessageCareTeam ? "Reply here" : "Call us";
      await sendMessage({
        organizationId,
        patientId: patient.id,
        sender: "PROVIDER",
        senderUserId: user.id,
        body: `Hi ${patient.firstName}, invoice ${invoiceNumber(invoice)} is still due. You can see it under Bills. ${ask} if you have any questions.`,
      });
      after(() => notifyPatientBill(invoice.id, "due"));
    } else if (!(await notifyPatientBill(invoice.id, "due"))) {
      return {
        ok: false,
        error: `${patient.firstName} has no Purity login, so a message wouldn't reach them. Please call ${patient.phone ?? "them"}.`,
      };
    }

    await writeAuditLog({
      organizationId,
      actorUserId: user.id,
      action: REMINDER_ACTION,
      resourceType: "Invoice",
      resourceId: invoice.id,
      metadata: { by: canSignIn ? "message" : "email" },
    });
    return { ok: true };
  } catch (error) {
    reportFailure("sendInvoiceReminder", error);
    return { ok: false, error: "Couldn't send that reminder. Please try again." };
  }
}
