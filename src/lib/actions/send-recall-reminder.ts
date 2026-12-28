"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { sendMessage } from "@/lib/data/messaging";
import { notifyPatientMessage, notifyPatientRecall } from "@/lib/notify";
import {
  RECALL_REMINDER_ACTION,
  RECALL_REMINDER_COOLDOWN_DAYS,
  RECALL_REMINDER_COOLDOWN_MS,
  recallReminderBody,
} from "@/lib/recall-reminder";
import { reportFailure } from "@/lib/report-failure";

export interface SendRecallReminderResult {
  ok: boolean;
  error?: string;
  /** True when the send was refused because one went out recently. */
  alreadySent?: boolean;
}

/**
 * Reminds a patient that they are due back: a message in their Purity inbox
 * when they have a login, otherwise an email when the practice can send one.
 *
 * At most one per patient per week, checked against the audit trail so the
 * limit holds across reloads, tabs and staff.
 */
export async function sendRecallReminder(patientId: string): Promise<SendRecallReminderResult> {
  try {
    const session = await requirePermission("messaging.reply");
    const organizationId = session.user.organizationId;

    const patient = await prisma.patient.findFirst({
      where: { id: patientId, organizationId },
      select: {
        id: true,
        firstName: true,
        phone: true,
        email: true,
        canMessageCareTeam: true,
        user: { select: { isActive: true, passwordSetAt: true } },
      },
    });
    if (!patient) return { ok: false, error: "That patient is no longer in this practice." };

    const recent = await prisma.auditLog.findFirst({
      where: {
        organizationId,
        action: RECALL_REMINDER_ACTION,
        resourceId: patient.id,
        createdAt: { gte: new Date(Date.now() - RECALL_REMINDER_COOLDOWN_MS) },
      },
      select: { id: true },
    });
    if (recent) {
      return {
        ok: false,
        alreadySent: true,
        error: `${patient.firstName} was already reminded in the last ${RECALL_REMINDER_COOLDOWN_DAYS} days.`,
      };
    }

    const canSignIn = Boolean(patient.user?.isActive && patient.user.passwordSetAt);
    if (canSignIn) {
      await sendMessage({
        organizationId,
        patientId: patient.id,
        sender: "PROVIDER",
        senderUserId: session.user.id,
        body: recallReminderBody(patient.firstName, patient.canMessageCareTeam),
      });
      after(() => notifyPatientMessage(patient.id));
    } else if (!(await notifyPatientRecall(patient.id))) {
      // Nothing would reach them, so don't mark them as reminded.
      return {
        ok: false,
        error: `${patient.firstName} has no Purity login, so a message wouldn't reach them. Please call ${patient.phone ?? "them"}.`,
      };
    }

    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: RECALL_REMINDER_ACTION,
      resourceType: "Patient",
      resourceId: patient.id,
      metadata: { by: canSignIn ? "message" : "email" },
    });

    for (const portal of ["", "/hygienist", "/receptionist"]) {
      revalidatePath(`${portal}/dashboard`);
      revalidatePath(`${portal}/messages`);
    }
    revalidatePath("/patient/messages");
    return { ok: true };
  } catch (error) {
    reportFailure("sendRecallReminder", error);
    return { ok: false, error: "Couldn't send that reminder. Please try again." };
  }
}
