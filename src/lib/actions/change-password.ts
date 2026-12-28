"use server";

import { requireSession } from "@/lib/auth/authorize";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { RATE_LIMITS, clearRateLimit, hitRateLimit } from "@/lib/auth/rate-limit";
import { prisma } from "@/lib/prisma";
import { changePasswordSchema, type ChangePasswordInput } from "@/lib/validation/auth";
import { reportFailure } from "@/lib/report-failure";

export interface ChangePasswordResult {
  ok: boolean;
  /** Something other than one of the fields. */
  error?: string;
  fieldErrors?: Partial<Record<keyof ChangePasswordInput, string>>;
}

/**
 * Changes the signed-in person's own password.
 *
 * Asks for the current one, so an unlocked screen isn't enough to take over an
 * account, and signs them out everywhere else.
 */
export async function changeMyPassword(input: ChangePasswordInput): Promise<ChangePasswordResult> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: ChangePasswordResult["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof ChangePasswordInput;
      fieldErrors[field] ??= issue.message;
    }
    return { ok: false, fieldErrors };
  }

  try {
    const { user, sessionId } = await requireSession();
    const attempts = `change-password:${user.id}`;
    if (!(await hitRateLimit(attempts, RATE_LIMITS.changePassword))) {
      return { ok: false, error: "Too many attempts. Please wait 15 minutes and try again." };
    }
    const account = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { passwordHash: true },
    });
    if (!(await verifyPassword(parsed.data.currentPassword, account.passwordHash))) {
      return { ok: false, fieldErrors: { currentPassword: "That isn't your current password." } };
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash, passwordSetAt: new Date() } }),
      prisma.session.deleteMany({ where: { userId: user.id, id: { not: sessionId } } }),
      // A reset link still in someone's inbox shouldn't undo this.
      prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
    ]);
    await clearRateLimit(attempts);
    await writeAuditLog({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "auth.password_changed",
      resourceType: "User",
      resourceId: user.id,
    });
    return { ok: true };
  } catch (error) {
    reportFailure("changeMyPassword", error);
    return { ok: false, error: "Couldn't change your password. Please try again." };
  }
}
