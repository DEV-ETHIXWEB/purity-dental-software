"use server";

import { after } from "next/server";
import { requireSession } from "@/lib/auth/authorize";
import { hasPermission } from "@/lib/auth/permissions";
import { notifyPatientMessage } from "@/lib/notify";
import { getPatientById } from "@/lib/data/patients";
import { sendMessage } from "@/lib/data/messaging";
import { reportFailure } from "@/lib/report-failure";

export interface SendMessageResult {
  ok: boolean;
  error?: string;
}

/**
 * Sends a message on a patient's conversation thread — backs both the
 * Hygienist "Communication tab" (staff → patient) and the Patient portal's
 * Messages page (patient → staff). Which `sender` value is allowed depends
 * on who's signed in: a PATIENT-role user may only send as PATIENT on their
 * own conversation; staff may only send as PROVIDER, and need
 * `messaging.reply` to do it.
 */
export async function sendPatientMessage(patientId: string, body: string): Promise<SendMessageResult> {
  const trimmed = body.trim();
  if (!trimmed) return { ok: false, error: "Message can't be empty." };
  if (trimmed.length > 4000) return { ok: false, error: "Please keep messages under 4,000 characters." };

  try {
    const session = await requireSession();
    const patient = await getPatientById(session.user.organizationId, patientId);
    if (!patient) return { ok: false, error: "Patient not found." };

    if (session.user.role === "PATIENT") {
      if (patient.userId !== session.user.id) {
        return { ok: false, error: "You can only message from your own account." };
      }
      /*
       * The front desk decides which patients get a direct line to the care
       * team (see `setMessagingAccess`). Checked here rather than only in the
       * UI because the Messages page hiding its composer stops a person, not
       * a POST to this action.
       *
       * Staff are not subject to it: the flag gates the patient side only.
       */
      if (!patient.canMessageCareTeam) {
        return {
          ok: false,
          error: "Messaging isn't enabled on your account. Please call the practice.",
        };
      }
      await sendMessage({
        organizationId: session.user.organizationId,
        patientId,
        sender: "PATIENT",
        body: trimmed,
      });
    } else {
      if (!hasPermission(session.user, "messaging.reply")) {
        return { ok: false, error: "You don't have permission to message patients." };
      }
      await sendMessage({
        organizationId: session.user.organizationId,
        patientId,
        sender: "PROVIDER",
        senderUserId: session.user.id,
        body: trimmed,
      });
      after(() => notifyPatientMessage(patientId));
    }

    return { ok: true };
  } catch (error) {
    reportFailure("sendPatientMessage", error);
    return { ok: false, error: "Couldn't send this message. Please try again." };
  }
}
