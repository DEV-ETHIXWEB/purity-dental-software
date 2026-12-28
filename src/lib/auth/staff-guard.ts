import type { UserRole } from "@/generated/prisma/client";
import {
  hasPermission,
  parseOverrides,
  roleHasByDefault,
  type PermissionKey,
} from "@/lib/auth/permissions";

/**
 * What someone holding `staff.manage` or `permissions.manage` may do to
 * *another account*, beyond holding the permission itself.
 *
 * Those two permissions can be handed to a non-admin (an office manager,
 * say). On their own they were enough to take over the practice: the holder
 * could set their own role to ADMIN, or reset the admin's password and sign
 * in as them. The rule here is that delegated access never reaches further
 * than the person it was delegated to: admin accounts are for admins, and
 * nobody hands out a permission they don't hold themselves.
 *
 * Pure functions, so the rules are testable without a session or a database.
 * Each returns a message to show, or `null` when the change is allowed.
 */

interface Account {
  id: string;
  role: UserRole;
  permissionOverrides?: unknown;
}

const ADMIN_ONLY = "Only an admin can do that to an admin account.";

/** Editing, resetting, activating or deactivating an existing account. */
export function refuseAccountChange(actor: Account, target: Account): string | null {
  if (actor.role === "ADMIN") return null;
  return target.role === "ADMIN" ? ADMIN_ONLY : null;
}

/**
 * Getting a password link for an existing account. The link may be shown to
 * whoever asked for it, so it must not be a way into prescribing for someone
 * who can't prescribe.
 */
export function refusePasswordLink(actor: Account, target: Account): string | null {
  const refused = refuseAccountChange(actor, target);
  if (refused) return refused;
  if (hasPermission(target, "prescriptions.manage") && !hasPermission(actor, "prescriptions.manage")) {
    return "This person can prescribe, so only an admin can send them a password link.";
  }
  return null;
}

/** Creating an account with `role`, or moving `target` to `role`. */
export function refuseRoleAssignment(
  actor: Account,
  role: UserRole,
  target?: Account,
): string | null {
  if (actor.role === "ADMIN") return null;
  if (role === "ADMIN") return "Only an admin can make someone an admin.";
  if (target?.id === actor.id) return "You can't change your own role.";
  return target ? refuseAccountChange(actor, target) : null;
}

/** Setting one permission override; `null` returns it to the role default. */
export function refusePermissionChange(
  actor: Account,
  target: Account,
  permission: PermissionKey,
  value: boolean | null,
): string | null {
  if (actor.role === "ADMIN") return null;
  if (target.id === actor.id) return "You can't change your own permissions.";
  const refused = refuseAccountChange(actor, target);
  if (refused) return refused;

  // Clearing a "denied" override can grant too, when the role holds it by default.
  const grants = value ?? roleHasByDefault(target.role, permission);
  if (grants && !hasPermission(actor, permission)) {
    return "You can only give permissions you hold yourself.";
  }
  return null;
}

/**
 * Overrides for an account being given `role` by `actor`.
 *
 * Prescribing comes with the DENTIST role, and the front desk can add
 * dentists and sees their temporary password. Without this, "receptionists
 * can't prescribe" would last exactly as long as it takes to add a dentist
 * account and sign in to it. So a clinician set up by someone who can't
 * prescribe starts with prescribing off, until an admin turns it on.
 */
export function overridesForAssignedRole(
  actor: Account,
  role: UserRole,
  existing?: unknown,
): Partial<Record<PermissionKey, boolean>> {
  const overrides = parseOverrides(existing);
  if (
    roleHasByDefault(role, "prescriptions.manage") &&
    overrides["prescriptions.manage"] === undefined &&
    !hasPermission(actor, "prescriptions.manage")
  ) {
    overrides["prescriptions.manage"] = false;
  }
  return overrides;
}
