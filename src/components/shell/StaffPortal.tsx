import type { ReactNode } from "react";
import { PermissionsProvider } from "@/components/auth/Permissions";
import { IdleGuard } from "@/components/shell/IdleGuard";
import { PortalShell } from "@/components/shell/PortalShell";
import { requirePortalRole } from "@/lib/auth/require-portal";
import { hasPermission, permissionListFor } from "@/lib/auth/permissions";
import { staffNotifications } from "@/lib/data/notifications";
import { clinicTimeZone } from "@/lib/data/organization";
import type { UserRole } from "@/generated/prisma/client";
import type { ShellConfig, ShellNotification, ShellUser } from "./types";

export interface StaffPortalProps {
  role: Exclude<UserRole, "PATIENT">;
  /** Where the bell's links go: this portal's own prefix. */
  basePath: string;
  config: (user: ShellUser, timeZone: string, notifications: ShellNotification[]) => ShellConfig;
  children: ReactNode;
}

const ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: "Admin",
  DENTIST: "Dentist",
  HYGIENIST: "Hygienist",
  RECEPTIONIST: "Receptionist",
  PATIENT: "Patient",
};

/**
 * The frame around every staff page, and the check that decides who gets in.
 *
 * `src/middleware.ts` only sees whether a session cookie exists; this looks
 * the session up and sends anyone in the wrong portal to their own.
 */
export async function StaffPortal({ role, basePath, config, children }: StaffPortalProps) {
  const { user, idleMinutes } = await requirePortalRole(role);
  const timeZone = await clinicTimeZone(user.organizationId);
  const notifications = await staffNotifications(user, basePath, timeZone);
  const shell = config(
    {
      name: user.name,
      avatarUrl: user.avatarUrl ?? undefined,
      role: ROLE_LABEL[user.role],
      presence: user.presence,
    },
    timeZone,
    notifications,
  );
  // An admin can open every portal, so give them a way back to their own.
  if (user.role === "ADMIN" && role !== "ADMIN") {
    shell.navItems = [...shell.navItems, { href: "/admin/dashboard", label: "Admin", icon: "team" }];
  }

  return (
    // What this person may do, for the client components that draw the
    // controls. Not inside `PortalShell`, which the patient portal shares.
    <PermissionsProvider permissions={permissionListFor(user)}>
      <PortalShell
        {...shell}
        messagesHref={hasPermission(user, "messaging.reply") ? shell.messagesHref : undefined}
      >
        {children}
      </PortalShell>
      <IdleGuard idleMinutes={idleMinutes} />
    </PermissionsProvider>
  );
}
