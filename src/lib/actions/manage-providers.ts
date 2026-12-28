"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/authorize";
import { prisma } from "@/lib/prisma";
import { unusablePasswordHash } from "@/lib/auth/password-links";
import { sendInvitation, type InvitationResult } from "@/lib/invitations";
import { isEmail } from "@/lib/validation/contact";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { hasPermission } from "@/lib/auth/permissions";
import { overridesForAssignedRole } from "@/lib/auth/staff-guard";
import type { UserRole } from "@/generated/prisma/client";
import { reportFailure } from "@/lib/report-failure";

/**
 * Front-desk management of clinical staff accounts — the "doctor" half of the
 * receptionist's "Doctor & patient management".
 *
 * Deliberately narrow: a receptionist can add a clinician, correct their
 * details, and switch them off when they leave. They cannot create another
 * receptionist or an admin, and never know anyone's password: a new clinician
 * gets a link to choose their own.
 */

interface ActionResult {
  ok: boolean;
  error?: string;
}

/** The only roles this screen may create — never RECEPTIONIST/ADMIN (privilege escalation) or PATIENT. */
const CLINICAL_ROLES = new Set<UserRole>(["DENTIST", "HYGIENIST"]);

export async function createProvider(input: {
  name: string;
  email: string;
  role: UserRole;
}): Promise<
  ActionResult & {
    invitation?: InvitationResult;
    /** True when the account starts with prescribing off — see `overridesForAssignedRole`. */
    prescribingOff?: boolean;
  }
> {
  try {
    const session = await requirePermission("providers.manage");

    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    if (name.length < 2) return { ok: false, error: "Enter the clinician's full name." };
    if (!isEmail(email)) return { ok: false, error: "Enter a valid email address." };
    if (!CLINICAL_ROLES.has(input.role)) return { ok: false, error: "Pick Dentist or Hygienist." };

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) return { ok: false, error: "An account already uses that email." };

    const overrides = overridesForAssignedRole(session.user, input.role);
    const created = await prisma.user.create({
      data: {
        organizationId: session.user.organizationId,
        name,
        email,
        role: input.role,
        permissionOverrides: Object.keys(overrides).length > 0 ? overrides : undefined,
        passwordHash: await unusablePasswordHash(),
      },
      select: { id: true },
    });

    await writeAuditLog({
      organizationId: session.user.organizationId,
      actorUserId: session.user.id,
      action: "provider.create",
      resourceType: "User",
      resourceId: created.id,
      metadata: { email, role: input.role },
    });

    revalidatePath("/receptionist/providers");
    return {
      ok: true,
      invitation: await sendInvitation(created.id),
      prescribingOff: overrides["prescriptions.manage"] === false,
    };
  } catch (error) {
    reportFailure("createProvider", error);
    return { ok: false, error: "Couldn't add that clinician. Please try again." };
  }
}

export async function updateProvider(input: {
  providerId: string;
  name: string;
  email: string;
}): Promise<ActionResult> {
  try {
    const session = await requirePermission("providers.manage");
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    if (name.length < 2) return { ok: false, error: "Enter the clinician's full name." };
    if (!isEmail(email)) return { ok: false, error: "Enter a valid email address." };

    const provider = await prisma.user.findFirst({
      where: {
        id: input.providerId,
        organizationId: session.user.organizationId,
        role: { in: ["DENTIST", "HYGIENIST"] },
      },
      select: { id: true, email: true, passwordSetAt: true },
    });
    if (!provider) return { ok: false, error: "Clinician not found." };

    // Password links go to the login email, so whoever can change it can take
    // the account over. Once a clinician is signed up that is an admin's call.
    if (email !== provider.email) {
      if (provider.passwordSetAt && !hasPermission(session.user, "staff.manage")) {
        return { ok: false, error: "Only an admin can change the login email of an account that's in use." };
      }
      await prisma.passwordResetToken.deleteMany({ where: { userId: provider.id, usedAt: null } });
    }

    const clash = await prisma.user.findFirst({
      where: { email, id: { not: provider.id } },
      select: { id: true },
    });
    if (clash) return { ok: false, error: "Another account already uses that email." };

    await prisma.user.update({ where: { id: provider.id }, data: { name, email } });
    await writeAuditLog({
      organizationId: session.user.organizationId,
      actorUserId: session.user.id,
      action: "provider.update",
      resourceType: "User",
      resourceId: provider.id,
      metadata: { email },
    });

    revalidatePath("/receptionist/providers");
    return { ok: true };
  } catch (error) {
    reportFailure("updateProvider", error);
    return { ok: false, error: "Couldn't save those changes. Please try again." };
  }
}

/**
 * Makes a fresh invitation for a clinician who hasn't set up their account.
 * Only then: a link into an account already in use is an admin's to give out.
 */
export async function resendProviderInvitation(
  providerId: string,
): Promise<ActionResult & { invitation?: InvitationResult }> {
  try {
    const session = await requirePermission("providers.manage");
    const provider = await prisma.user.findFirst({
      where: {
        id: providerId,
        organizationId: session.user.organizationId,
        role: { in: ["DENTIST", "HYGIENIST"] },
      },
      select: { id: true, isActive: true, passwordSetAt: true },
    });
    if (!provider) return { ok: false, error: "Clinician not found." };
    if (provider.passwordSetAt) {
      return { ok: false, error: "This account is already set up. An admin can send a new password link." };
    }
    if (!provider.isActive) return { ok: false, error: "Enable this account first." };

    const invitation = await sendInvitation(provider.id);
    await writeAuditLog({
      organizationId: session.user.organizationId,
      actorUserId: session.user.id,
      action: "provider.invited",
      resourceType: "User",
      resourceId: provider.id,
      metadata: { emailed: invitation.emailed },
    });
    return { ok: true, invitation };
  } catch (error) {
    reportFailure("resendProviderInvitation", error);
    return { ok: false, error: "Couldn't make that link. Please try again." };
  }
}

/** Visits still ahead of a clinician, so the front desk knows what switching them off leaves behind. */
export async function upcomingVisitCount(providerId: string): Promise<number> {
  const session = await requirePermission("providers.manage");
  return prisma.appointment.count({
    where: {
      organizationId: session.user.organizationId,
      providerId,
      startTime: { gte: new Date() },
      status: { in: ["SCHEDULED", "CONFIRMED"] },
    },
  });
}

export async function setProviderActive(providerId: string, isActive: boolean): Promise<ActionResult> {
  try {
    const session = await requirePermission("providers.manage");
    const provider = await prisma.user.findFirst({
      where: {
        id: providerId,
        organizationId: session.user.organizationId,
        role: { in: ["DENTIST", "HYGIENIST"] },
      },
      select: { id: true },
    });
    if (!provider) return { ok: false, error: "Clinician not found." };

    await prisma.user.update({
      where: { id: provider.id },
      data: { isActive, disabledAt: isActive ? null : new Date() },
    });

    // Switching an account off must end its live sessions, or the person
    // stays signed in until their cookie happens to expire.
    if (!isActive) {
      await prisma.session.deleteMany({ where: { userId: provider.id } });
    }

    await writeAuditLog({
      organizationId: session.user.organizationId,
      actorUserId: session.user.id,
      action: isActive ? "provider.enable" : "provider.disable",
      resourceType: "User",
      resourceId: provider.id,
    });

    revalidatePath("/receptionist/providers");
    return { ok: true };
  } catch (error) {
    reportFailure("setProviderActive", error);
    return { ok: false, error: "Couldn't update that account. Please try again." };
  }
}
