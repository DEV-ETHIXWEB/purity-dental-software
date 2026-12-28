import type { User, UserRole } from "@/generated/prisma/client";

/**
 * What the app shows about a clinician: enough to name them, draw their
 * avatar and pick them in a list.
 *
 * Always select these columns rather than including the whole `User`. These
 * rows reach the browser, patients' browsers included, and the full row also
 * carries permission overrides, notification settings and account state.
 */
export const PROVIDER_SELECT = {
  id: true,
  name: true,
  role: true,
  avatarUrl: true,
} as const;

export type Provider = Pick<User, keyof typeof PROVIDER_SELECT>;

/** The Team screen also needs the login email and whether the account works. */
export const TEAM_SELECT = {
  ...PROVIDER_SELECT,
  email: true,
  isActive: true,
  passwordSetAt: true,
} as const;

export type TeamMember = Pick<User, keyof typeof TEAM_SELECT>;

/** Whether this role treats patients. */
export function isClinician(role: UserRole): boolean {
  return role === "DENTIST" || role === "HYGIENIST";
}
