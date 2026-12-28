"use server";

import { requirePermission } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { unusablePasswordHash } from "@/lib/auth/password-links";
import { sendEmail } from "@/lib/email";
import { sendInvitation, type InvitationResult } from "@/lib/invitations";
import { patientFullName } from "@/lib/patient-format";
import { prisma } from "@/lib/prisma";
import { revalidatePatient } from "@/lib/revalidate";
import { isEmail } from "@/lib/validation/contact";
import { reportFailure } from "@/lib/report-failure";

export interface PatientAccessResult {
  ok: boolean;
  error?: string;
  invitation?: InvitationResult;
}

/**
 * Gives a patient a way into the patient portal: makes their login if they
 * have none, and sends a link to choose a password. For someone who already
 * signs in, it is how the front desk helps when they're locked out.
 */
export async function sendPatientAccess(input: {
  patientId: string;
  /** What they'll sign in with. */
  email: string;
}): Promise<PatientAccessResult> {
  try {
    const session = await requirePermission("patients.register");
    const { organizationId } = session.user;
    const email = input.email.trim().toLowerCase();
    if (!isEmail(email)) return { ok: false, error: "Enter a valid email address." };

    const patient = await prisma.patient.findFirst({
      where: { id: input.patientId, organizationId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        user: { select: { id: true, email: true, isActive: true, passwordSetAt: true } },
      },
    });
    if (!patient) return { ok: false, error: "Patient not found." };
    if (patient.user && !patient.user.isActive) return { ok: false, error: "Switch their login back on first." };

    const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (taken && taken.id !== patient.user?.id) {
      // Families often share an inbox, but each login needs its own.
      return { ok: false, error: "Another login already uses that email. Each person needs their own." };
    }

    const { user } = patient;
    let userId: string;
    if (user) {
      userId = user.id;
      if (user.email !== email) {
        await prisma.$transaction([
          prisma.user.update({ where: { id: user.id }, data: { email } }),
          prisma.session.deleteMany({ where: { userId: user.id } }),
        ]);
        if (user.passwordSetAt) await tellOldAddress(organizationId, user.email);
      }
    } else {
      const passwordHash = await unusablePasswordHash();
      userId = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { organizationId, name: patientFullName(patient), email, role: "PATIENT", passwordHash },
          select: { id: true },
        });
        // Only if nobody else made one a moment ago.
        const linked = await tx.patient.updateMany({
          where: { id: patient.id, userId: null },
          data: { userId: created.id, ...(patient.email ? {} : { email }) },
        });
        if (linked.count === 0) throw new Error("Patient already has a login");
        return created.id;
      });
    }

    const invitation = await sendInvitation(userId);
    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: "patient.access_sent",
      resourceType: "Patient",
      resourceId: patient.id,
      metadata: { emailed: invitation.emailed, loginEmailChanged: Boolean(user && user.email !== email) },
    });
    revalidatePatient(patient.id);
    return { ok: true, invitation };
  } catch (error) {
    reportFailure("sendPatientAccess", error);
    return { ok: false, error: "Couldn't set that up. Please try again." };
  }
}

/** So someone whose login email was changed without them asking finds out. */
async function tellOldAddress(organizationId: string, to: string): Promise<void> {
  const practice = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { name: true, phone: true },
  });
  await sendEmail({
    to,
    subject: "Your sign-in email was changed",
    heading: "Your sign-in email was changed",
    paragraphs: [
      `${practice.name} changed the email you use to sign in, so this address no longer works.`,
      "If you didn't ask for this, please call the practice.",
    ],
    practice,
  });
}

/** Switches a patient's login off or back on. Their record isn't touched. */
export async function setPatientAccess(input: {
  patientId: string;
  isActive: boolean;
}): Promise<PatientAccessResult> {
  try {
    const session = await requirePermission("patients.register");
    const { organizationId } = session.user;
    const isActive = Boolean(input.isActive);
    const patient = await prisma.patient.findFirst({
      where: { id: input.patientId, organizationId, userId: { not: null } },
      select: { id: true, userId: true },
    });
    if (!patient?.userId) return { ok: false, error: "This patient has no login." };

    await prisma.$transaction([
      prisma.user.update({
        where: { id: patient.userId },
        data: { isActive, disabledAt: isActive ? null : new Date() },
      }),
      ...(isActive ? [] : [prisma.session.deleteMany({ where: { userId: patient.userId } })]),
    ]);
    await writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      action: isActive ? "patient.access_on" : "patient.access_off",
      resourceType: "Patient",
      resourceId: patient.id,
    });
    revalidatePatient(patient.id);
    return { ok: true };
  } catch (error) {
    reportFailure("setPatientAccess", error);
    return { ok: false, error: "Couldn't change that. Please try again." };
  }
}
