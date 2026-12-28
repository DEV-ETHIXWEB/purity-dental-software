import "server-only";
import { prisma } from "@/lib/prisma";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { hashPassword } from "@/lib/auth/password";
import { appUrl } from "@/lib/env";
import type { TokenPurpose } from "@/generated/prisma/client";

/**
 * Links that let someone choose their own password.
 *
 * The only way a password is ever set, so no admin or receptionist ever knows
 * someone else's. A RESET is asked for on the sign-in page and only ever goes
 * to that account's email. An INVITE is made by staff, for a new account or
 * someone locked out, and may be handed over on paper or read out, so it lasts
 * longer and a patient also has to confirm their date of birth.
 */

const LIFETIME_MS: Record<TokenPurpose, number> = {
  RESET: 30 * 60 * 1000,
  INVITE: 7 * 24 * 60 * 60 * 1000,
};

/** Makes a fresh link. Any earlier unused link for the same person stops working. */
export async function createPasswordLink(userId: string, purpose: TokenPurpose): Promise<string> {
  const rawToken = generateToken();
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
    prisma.passwordResetToken.create({
      data: {
        userId,
        purpose,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + LIFETIME_MS[purpose]),
      },
    }),
  ]);
  return `${appUrl()}/reset-password?token=${rawToken}`;
}

/** The link's token row, if it can still be used. */
export async function findPasswordLink(rawToken: string) {
  if (!rawToken) return null;
  const token = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    select: {
      id: true,
      userId: true,
      purpose: true,
      expiresAt: true,
      usedAt: true,
      user: {
        select: {
          role: true,
          isActive: true,
          organizationId: true,
          passwordSetAt: true,
          patientProfile: { select: { dateOfBirth: true } },
        },
      },
    },
  });
  if (!token || token.usedAt || token.expiresAt.getTime() <= Date.now() || !token.user.isActive) {
    return null;
  }
  return token;
}

/** Whether this link has to be backed by the patient's date of birth. */
export function needsBirthDate(token: { purpose: TokenPurpose; user: { role: string } }): boolean {
  return token.purpose === "INVITE" && token.user.role === "PATIENT";
}

/**
 * A stored password nobody can type, for an account waiting on its invitation.
 */
export function unusablePasswordHash(): Promise<string> {
  return hashPassword(generateToken());
}
