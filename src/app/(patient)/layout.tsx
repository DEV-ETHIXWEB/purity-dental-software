import type { ReactNode } from "react";
import { PatientOnboarding } from "@/components/patient/PatientOnboarding";
import { IdleGuard } from "@/components/shell/IdleGuard";
import { PortalShell } from "@/components/shell/PortalShell";
import { patientShellConfig } from "@/components/shell/nav-config";
import { requirePortalRole } from "@/lib/auth/require-portal";
import { patientNotifications } from "@/lib/data/notifications";
import { getOrganization } from "@/lib/data/organization";
import { DEFAULT_CLINIC_TIMEZONE } from "@/lib/datetime";
import { prisma } from "@/lib/prisma";

/**
 * The frame around every patient page, and the check that decides who gets in:
 * `src/middleware.ts` only sees whether a session cookie exists.
 */
export default async function PatientPortalLayout({ children }: { children: ReactNode }) {
  const { user, idleMinutes } = await requirePortalRole("PATIENT");
  const [organization, account, patient] = await Promise.all([
    getOrganization(user.organizationId),
    // Asked here because every patient page passes through: a new patient sees the intro wherever they land.
    prisma.user.findUnique({ where: { id: user.id }, select: { onboardedAt: true } }),
    // A patient's photo is on their record, not their login.
    prisma.patient.findUnique({ where: { userId: user.id }, select: { id: true, photoUrl: true } }),
  ]);
  const timeZone = organization?.timezone ?? DEFAULT_CLINIC_TIMEZONE;
  const notifications = patient ? await patientNotifications(user.organizationId, patient.id, timeZone) : [];

  return (
    <>
      <PortalShell
        {...patientShellConfig(
          { name: user.name, avatarUrl: patient?.photoUrl ?? undefined, role: "Patient" },
          timeZone,
          notifications,
        )}
      >
        {children}
      </PortalShell>
      <IdleGuard idleMinutes={idleMinutes} />
      {/* Phones only; the component hides itself from `md` up. */}
      {account && account.onboardedAt === null && (
        <PatientOnboarding practiceName={organization?.name ?? "Purity"} />
      )}
    </>
  );
}
