import "server-only";
import { prisma } from "@/lib/prisma";
import { createPasswordLink } from "@/lib/auth/password-links";
import { sendEmail } from "@/lib/email";

/**
 * How a new password link reached its owner. `link` is set only when it could
 * not be emailed, so the member of staff who asked for it can hand it over.
 */
export interface InvitationResult {
  emailed: boolean;
  link?: string;
}

/**
 * Sends someone a link to choose their password: a new account's first way in,
 * or a new one for a person who is locked out.
 */
export async function sendInvitation(userId: string): Promise<InvitationResult> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      email: true,
      role: true,
      passwordSetAt: true,
      organization: { select: { name: true, phone: true } },
    },
  });
  const link = await createPasswordLink(userId, "INVITE");
  const isNew = user.passwordSetAt === null;
  const practice = user.organization;

  const emailed = await sendEmail({
    to: user.email,
    subject: isNew ? `Set up your ${practice.name} account` : "Choose a new password",
    heading: isNew ? "Set up your account" : "Choose a new password",
    paragraphs: [
      isNew
        ? user.role === "PATIENT"
          ? `${practice.name} has set up online access for you. Choose a password to see your visits, bills and records.`
          : `${practice.name} has created an account for you. Choose a password to get started.`
        : `${practice.name} has sent you a link to choose a new password.`,
      ...(user.role === "PATIENT" ? ["You'll be asked for your date of birth to confirm it's you."] : []),
      "This link works once, for 7 days.",
    ],
    action: { label: isNew ? "Set up my account" : "Choose a new password", url: link },
    practice,
  });

  return emailed ? { emailed } : { emailed, link };
}
