"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth/password";
import { createPasswordLink, findPasswordLink, needsBirthDate } from "@/lib/auth/password-links";
import { RATE_LIMITS, clearRateLimit, clientAddress, hitRateLimit } from "@/lib/auth/rate-limit";
import { writeAuditLog } from "@/lib/auth/audit-log";
import { emailConfigured, sendEmail } from "@/lib/email";
import { requestPasswordResetSchema, resetPasswordSchema } from "@/lib/validation/auth";
import { reportFailure } from "@/lib/report-failure";

/**
 * Choosing a password: asking for a reset link, then using that link or an
 * invitation from the practice (see `lib/auth/password-links.ts`).
 */

export type RequestPasswordResetResult =
  | { status: "success"; message: string }
  | { status: "error"; message: string };

export async function requestPasswordReset(
  formData: FormData,
): Promise<RequestPasswordResetResult> {
  const parsed = requestPasswordResetSchema.safeParse({
    email: String(formData.get("email") ?? ""),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }
  const { email } = parsed.data;

  try {
    // Don't send anyone to an inbox nothing will arrive in.
    if (!emailConfigured()) {
      return {
        status: "success",
        message:
          "Reset emails aren't set up here yet. Please contact the practice: a member of staff can give you a link to choose a new password.",
      };
    }

    const address = clientAddress(await headers());
    const allowed = await Promise.all([
      hitRateLimit(`reset:${email}`, RATE_LIMITS.resetAccount),
      hitRateLimit(`reset-address:${address}`, RATE_LIMITS.resetAddress),
    ]);

    // After the response, so the answer takes the same time and says the same
    // thing whether or not the account exists or the limit was reached.
    if (!allowed.includes(false)) {
      after(() => emailResetLink(email));
    }

    return {
      status: "success",
      message:
        "If an account exists for that email, we've sent a link to choose a new password. It works for 30 minutes.",
    };
  } catch (error) {
    reportFailure("requestPasswordReset", error);
    return {
      status: "error",
      message: "Password reset is temporarily unavailable. Please try again shortly.",
    };
  }
}

async function emailResetLink(email: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      isActive: true,
      organizationId: true,
      organization: { select: { name: true, phone: true } },
    },
  });
  if (!user?.isActive) return;

  const url = await createPasswordLink(user.id, "RESET");
  await sendEmail({
    to: email,
    subject: "Choose a new password",
    heading: "Choose a new password",
    paragraphs: [
      "Someone asked to reset the password for this account. If that was you, use the button below within 30 minutes.",
      "If it wasn't you, ignore this email. Your password stays the same.",
    ],
    action: { label: "Choose a new password", url },
    practice: user.organization,
  });
  await writeAuditLog({
    organizationId: user.organizationId,
    actorUserId: null,
    action: "auth.password_reset_requested",
    resourceType: "User",
    resourceId: user.id,
  });
}

export type ResetPasswordResult =
  | { status: "success"; message: string }
  | { status: "error"; message: string; fieldErrors?: Record<string, string> };

const LINK_UNUSABLE =
  "This link is invalid or has expired. Please ask for a new one.";

export async function resetPassword(
  formData: FormData,
): Promise<ResetPasswordResult> {
  const parsed = resetPasswordSchema.safeParse({
    token: String(formData.get("token") ?? ""),
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && !fieldErrors[field]) {
        fieldErrors[field] = issue.message;
      }
    }
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid input.",
      fieldErrors,
    };
  }

  try {
    const link = await findPasswordLink(parsed.data.token);
    if (!link) return { status: "error", message: LINK_UNUSABLE };

    if (needsBirthDate(link)) {
      const guesses = `invite-birth-date:${link.id}`;
      if (!(await hitRateLimit(guesses, RATE_LIMITS.inviteBirthDate))) {
        return {
          status: "error",
          message: "Too many wrong dates. Please ask the practice for a new link.",
        };
      }
      const onFile = link.user.patientProfile?.dateOfBirth.toISOString().slice(0, 10);
      if (!onFile || String(formData.get("dateOfBirth") ?? "") !== onFile) {
        const message = "That doesn't match the date of birth the practice has on file.";
        return { status: "error", message, fieldErrors: { dateOfBirth: message } };
      }
      await clearRateLimit(guesses);
    }

    const passwordHash = await hashPassword(parsed.data.password);

    // Claim the token atomically: the WHERE clause re-checks usedAt IS NULL
    // at the database level, so if two concurrent requests race for the same
    // token, only the first `updateMany` matches a row. Without this, both
    // earlier reads would see an unused token and it could be redeemed twice.
    const claimed = await prisma.passwordResetToken.updateMany({
      where: { id: link.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 0) return { status: "error", message: LINK_UNUSABLE };

    await prisma.$transaction([
      prisma.user.update({
        where: { id: link.userId },
        data: { passwordHash, passwordSetAt: new Date() },
      }),
      // A new password signs out everyone holding an older session.
      prisma.session.deleteMany({ where: { userId: link.userId } }),
    ]);

    await writeAuditLog({
      organizationId: link.user.organizationId,
      actorUserId: link.userId,
      action: link.user.passwordSetAt ? "auth.password_changed" : "auth.account_activated",
      resourceType: "User",
      resourceId: link.userId,
    });

    return {
      status: "success",
      message: "Your password is set. You can now sign in.",
    };
  } catch (error) {
    reportFailure("resetPassword", error);
    return {
      status: "error",
      message: "Password reset is temporarily unavailable. Please try again shortly.",
    };
  }
}
